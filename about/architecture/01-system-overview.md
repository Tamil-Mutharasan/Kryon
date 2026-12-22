# 01 — System Overview

KRYON is a PC hardware and silicon procurement command console with a thin Python backend, an encrypted embedded database, and compiled native Rust inference binaries.

```text
React 19 + TypeScript + Vite (port 5173)
        │  REST (JSON + Bearer token) + WS /ws/telemetry
        ▼
Robyn 0.88.0 + msgspec 0.23.0 (port 8080)
        ├──► backend/storage.py  ──► redb 0.6.0 (AES-256-GCM encrypted kryon.redb)
        └──► backend/engine.py   ──► ctypes.CDLL ──► kryon_rust_models/*.dll (Rust -O2)
```

## Runtime Dependencies

Backend (`backend/requirements.txt` — zero ML packages):
- `robyn==0.88.0` — HTTP + WebSocket server backed by a Rust/Actix runtime
- `msgspec==0.23.0` — fast JSON encoding/decoding and struct definitions
- `redb==0.6.0` — single-file embedded ACID B-tree store
- `cryptography==51.0.1` — AES-256-GCM encryption at rest

Frontend (`package.json`):
- `react` 19, `react-dom` 19, `react-router-dom` 7, `lucide-react`, `framer-motion`
- Vite 6, TypeScript 5.7, Tailwind CSS 4

## Directory Layout

| Path | Responsibility |
| --- | --- |
| `backend/app.py` | Robyn routes, CORS, auth/RBAC guards, CSV/JSON exports, `/ws/telemetry` |
| `backend/storage.py` | Thread-safe `redb` store, AES-256-GCM envelopes, PBKDF2 auth, PO lifecycle, audit log, idempotency |
| `backend/engine.py` | `ctypes.CDLL` bindings for the 3 Rust DLLs, DataCo scaling, lookup maps, What-If simulator |
| `backend/models.py` | `msgspec.Struct` schemas and JSON encode/decode helpers |
| `kryon_rust_models/` | `eoq_regressor.dll`, `delay_regressor_v2.dll`, `late_classifier.dll` |
| `src/services/kryonApi.ts` | Live-only REST client (`Idempotency-Key`, `If-Match`, Bearer token), export downloader, WS client |
| `src/context/KryonContext.tsx` | Live backend state, session validation, WS invalidation + 5s polling fallback, undo stack |
| `src/pages/` | `LoginPage`, `DashboardPage`, `LedgerPage`, `LogisticsPage`, `SuppliersPage`, `SettingsPage` |
| `src/components/` | `TopNav`, `AppLayout`, `LedgerInspector`, `DitheredArtifactCanvas`, `ClothTear`, `CommandPalette`, `FpsMonitor`, `Primitives` |
| `runner.py` | Stdlib-only cross-platform launcher (Windows / WSL / native Linux) |

## Why This Stack

- **Robyn + sync `def` handlers:** Handles HTTP and WebSockets in one process with low overhead. No separate Celery, Redis, or Gunicorn layer.
- **`msgspec`:** Faster JSON serialization than stdlib `json` with strict struct definitions in `backend/models.py`.
- **`redb`:** Embedded transactional key-value store in a single file (`backend/data/kryon.redb`). Survives restarts without installing Postgres or running a DB daemon.
- **No Python ML libraries:** Moving inference into 3 compiled Rust DLLs removed `scikit-learn`, `joblib`, `numpy`, `scipy`, `pandas`, and `m2cgen` from `backend\.venv`. Cold boot is faster, memory footprint is smaller, and single-row latency dropped from ~13.5 ms to under 1 µs inside the DLL.
- **Live-only frontend:** All `MOCK` fallback paths were removed from `kryonApi.ts`. Backend REST and WebSocket URLs are resolved dynamically from `window.location.hostname` (port `8080`, matching `http`/`https` and `ws`/`wss`, or overridden via `VITE_API_BASE_URL`) so LAN phones and tablets connect without editing config. If the backend stops, the UI surfaces an explicit offline banner and **Retry Sync** button rather than showing stale fake records. Only UI preferences (`kryon_theme`, `kryon_filter_mode`, `kryon_sound`, `kryon_volume`, `kryon_row_density`) and the active session token live in `localStorage`.

## Real-Time Sync and `StrictMode` WebSocket Cleanup

Every mutating write inside `KryonStore` increments a monotonic `data_seq` counter and records `last_event_scope` (`ledger`, `shipments`, `alerts`, `audit`, `all`).

1. `/ws/telemetry` polls `store.get_sync_status()` every `0.5s`. When `seq` changes, it broadcasts `{"type":"invalidate","seq":...,"scope":...,"ts":...}`.
2. Every `7.5s`, it emits a live stock tick (`{"type":"delta",...}`), throttled on disk to at most one write every `4.0s` across all connected clients.
3. The frontend (`KryonContext.tsx`) refetches only the invalidated slice on `invalidate` events. If the socket drops, it switches to a `5s` poll against `GET /api/v1/sync/status` while reconnecting with exponential backoff (`1s` → `30s`).

### Avoiding the `StrictMode` Handshake Warning (`src/services/kryonApi.ts`)

In React dev mode, `StrictMode` mounts, immediately unmounts, and remounts. Calling `ws.close()` while `ws.readyState === WebSocket.CONNECTING` prints:
`WebSocket connection to 'ws://localhost:8080/ws/telemetry' failed: WebSocket is closed before the connection is established.`

`connectTelemetryWs` avoids this by keeping a local `socket` reference per connection:
- Cleanup sets `closed = true`, clears any retry timer, and detaches `onmessage`, `onerror`, and `onclose`.
- If `socket.readyState === WebSocket.CONNECTING`, cleanup does not call `socket.close()` immediately. Instead it assigns a one-shot `socket.onopen` that detaches itself and closes `socket` silently once the handshake finishes.
- If `socket.readyState === WebSocket.OPEN`, it closes right away.
- The active `onopen` handler also checks `if (closed)` and closes immediately if cancellation raced with the handshake.
