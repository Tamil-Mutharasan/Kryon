# 03 — Security and Persistence

## Encryption at Rest (`backend/storage.py`)

Every serialized `msgspec` payload written into `backend/data/kryon.redb` is encrypted using **AES-256-GCM** (`cryptography.hazmat.primitives.ciphers.aead.AESGCM`).

Envelope layout:

```text
[ 4 bytes: b"KRY1" ] [ 12 bytes: random nonce ] [ ciphertext + 16-byte GCM tag ]
```

Tables stored in `kryon.redb`:
- `ledger` (`skuId` → encrypted SKU record)
- `shipments` (`shipmentId` → encrypted shipment record)
- `suppliers` (`supplierId` → encrypted supplier record)
- `hubs` (`hubId` → encrypted hub record)
- `metrics` (`"current"` → encrypted time-series snapshot)
- `audit_log` (zero-padded seq key → encrypted event, bounded to latest `120`)
- `idempotency` (idempotency key → encrypted `{seq, status, body}`, bounded to latest `256`)
- `sessions` (token → encrypted `{token, operator, createdAt}`)
- `alerts_meta` (`"state"` and `"events"` → encrypted alert ack/snooze map and latest `50` events)
- `users` (lowercase username → encrypted `{username, salt, passwordHash, operator}`)

Note: the `redb` B-tree lookup keys (such as the lowercase username string or SKU ID) remain unencrypted for `O(log N)` lookups. Every value payload is ciphertext. Raw byte scan of `backend/data/kryon.redb` during the final audit confirmed:
- `212,992` bytes scanned
- `0` plaintext matches for passwords, `passwordHash`, `maxApprovalUsd`, full names, or SKU titles
- `119` `KRY1` AES-256-GCM envelopes present

### Key Management

`_load_or_create_db_key()` resolves the 256-bit key in this order:
1. `KRYON_DB_KEY` environment variable (64-char hex or base64url-encoded 32-byte key).
2. `backend/.kryon.key` (git-ignored; created automatically on first boot with `os.urandom(32)` and `chmod 0o600` on POSIX).

If legacy unencrypted JSON values are detected on startup, `_migrate_plaintext_if_needed()` reads them into memory, deletes the old file, creates a fresh encrypted `.redb` file, and rewrites all rows as `KRY1` envelopes so no old plaintext bytes survive in copy-on-write freelist pages. If a file cannot be decrypted with the current key, it logs a warning and recreates from seed.

## Password Hashing and Auth Flow

- **Hashing:** `hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 200_000)` with a fresh 16-byte random hex salt (`secrets.token_hex(16)`) per user.
- **Verification:** Constant-time `hmac.compare_digest`. Missing usernames still run a dummy PBKDF2 hash to reduce timing differences.
- **Error hygiene:** Failed logins return `401 {"error": "Invalid username or password"}` regardless of whether the user exists.
- **No secret leakage:** `salt` and `passwordHash` are never returned by `/api/v1/auth/login`, `/api/v1/auth/register`, or `/api/v1/auth/session`.
- **Sessions:** `POST /api/v1/auth/login` and `POST /api/v1/auth/register` issue `kry_<secrets.token_urlsafe(32)>` tokens stored in the encrypted `sessions` table. `POST /api/v1/auth/logout` deletes the token immediately (subsequent checks return `401`).

## RBAC on the `≥ $250,000` L4 Approval Gate

Enforced server-side in `backend/app.py` on both `POST /api/v1/orders/:id/action` and `POST /api/v1/orders/bulk`:

| Caller | Payload | HTTP Status | Behavior |
| --- | --- | --- | --- |
| No token | `APPROVE_PO ≥ $250,000` | `401` | Rejected (`Authentication required`) |
| Invalid / revoked token | Any action | `401` | Rejected (`Session expired or invalid`) |
| `L2-OPERATOR` (`buyer@kryon.sys` or self-registered) | `APPROVE_PO ≥ $250,000` | `403` | Rejected (`L4-COMMAND clearance required`) |
| `L4-COMMAND` (`operator@kryon.sys`) | `APPROVE_PO ≥ $250,000`, missing `l4Reason` | `422` | Rejected (reason required) |
| `L4-COMMAND` (`operator@kryon.sys`) | `APPROVE_PO ≥ $250,000`, with `l4Reason` | `200` | Advances PO to `ISSUED`, logs audit entry |

Self-registration (`POST /api/v1/auth/register`) always assigns `L2-OPERATOR` (`maxApprovalUsd: 250000`). Protected read/export/simulation endpoints (`GET /api/v1/state`, `POST /api/v1/engine/simulate`, `GET /api/v1/export/ledger`, `GET /api/v1/export/audit`) return `401` without a valid Bearer token.

## Concurrency and Idempotency

All write transactions execute inside `threading.RLock()` and `with self.db.begin_write():`:

- **`Idempotency-Key`:** Attached by `kryonApi.ts` on mutating `POST` requests (`orders`, `orders/:id/action`, `orders/bulk`, `logistics/reroute`, `simulator/commit`). Replaying the same key returns the cached HTTP status and JSON body directly from the encrypted `idempotency` table without re-running the mutation or bumping `version`.
- **`If-Match` Optimistic Locking:** Each SKU record carries a monotonic `version` integer. Sending a stale `If-Match: "<old>"` header (or stale body `version`) raises `ConflictError` and returns `409 Conflict` instead of silently overwriting concurrent edits.
- **Strict PO Transitions:** `ALLOWED_PO_TRANSITIONS` prevents illegal stage skips. `GRN_RECEIVED` checks `grnReceivedPoId != next_po_id` before adding `batchQty` to `stock` so stock cannot be double-received.
- **Read-Only Simulation & Exports:** `POST /api/v1/engine/simulate` and `/api/v1/export/*` never acquire a write transaction and never increment `data_seq`.
