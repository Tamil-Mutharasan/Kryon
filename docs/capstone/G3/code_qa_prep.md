# G3 — Individual Code Q&A Prep Sheet

Use this sheet to explain every layer of KRYON cleanly during live grading / technical Q&A.

---

## 1. Backend Flow — `Robyn` + `msgspec` + `redb`
- **Q: How does a request flow through the backend?**
  - `backend/app.py` defines synchronous `def` Robyn `0.88.0` handlers (`31` REST + WS routes) running on Actix. Request/response JSON is decoded/encoded via `msgspec` `0.23.0` (`backend/models.py`). State mutations acquire `threading.RLock` inside `backend/storage.py`, write into embedded `redb` `0.6.0` (`backend/data/kryon.redb`), bump `data_seq`, append to the bounded `audit_log` (max `120` entries), and notify `/ws/telemetry` clients to refresh.
- **Q: How do you stop double-submissions or stale overwrites?**
  - Mutating `POST` routes cache responses by `Idempotency-Key` in an encrypted `idempotency` table (bounded to latest `256` keys). SKU mutations validate `If-Match` against `item.version` and return **`HTTP 409 Conflict`** on mismatch.
- **Q: What happens on `GRN_RECEIVED`?**
  - Transitioning `IN_TRANSIT → GRN_RECEIVED` atomically increments on-hand `stock += int(batchQty)` inside the `redb` write transaction, bumps `version`, logs the stock delta in `audit_log`, and enforces strict stage order to prevent double-receipts.

## 2. Native Rust DLL Bridge — `backend/engine.py`
- **Q: How do you run ML models with zero Python ML packages?**
  - `KryonInferenceEngine._load_and_bind()` loads 3 compiled `-O2` Rust DLLs (`eoq_regressor.dll`, `delay_regressor_v2.dll`, `late_classifier.dll`) once at boot via Python stdlib `ctypes.CDLL`, binds explicit `argtypes`/`restype` for all 7 C symbols, and passes contiguous `ctypes.c_double` buffers — zero `numpy`, `pandas`, or `scikit-learn`.
- **Q: Why does `_calibrate_for_dataco` exist?**
  - DataCo contains retail scales (short lead times, low prices). Without linear mapping, PC hardware inputs (`$1,820`, `18d` lead time) saturate outer tree leaves. `_calibrate_for_dataco` maps inputs into active splits and clamps `burn_scale` to `[1.0, 60.0]` and `lt_scale` to `[1.0, 35.0]` to prevent extreme or `NaN`/`Inf` outputs.
- **Q: Why `-O2` portable instead of `-O3`?**
  - `-O3` with forced inlining & fat LTO produced `8.74 MB` non-portable binaries in `367.3s`. Portable `-O2` cut size **51%** (`4.29 MB`, smaller than `5.40 MB` `.joblib`) and compile time **3.2×** (`116.0s`) with machine-epsilon parity (`MaxErr ≤ 1.07e-14`).
- **Q: How do you prove `/api/v1/engine/simulate` is read-only?**
  - It reads live SKU/supplier records from `redb`, runs baseline and stressed vectors through the 3 DLLs, computes deltas, and returns — never calling a write transaction or bumping `data_seq`.

## 3. Offline ML Pipeline & Leakage Prevention
- **Q: How do you prevent target leakage?**
  - Drop post-outcome columns (`Days for shipping (real)`, `Delivery Status`, `Late_delivery_risk`, `shipping date (DateOrders)`, `Order Status`, profit/sales fields). Split **chronologically** (`70/15/15`) **before** fitting `OrdinalEncoder` or computing `cat_otd`, `region_otd`, and `global_otd_mean`. Sweep cost-weighted thresholds (`5×FN + FP`) strictly on validation, never on the untouched hold-out test set.
- **Q: Why keep trailing spaces like `"US Center "` and `"Cameras "` in `backend/engine.py`?**
  - The raw DataCo CSV contains trailing/double spaces in categorical strings (`"US Center "`, `"West of USA "`, `"South of  USA "`, `"Cameras "`). Preserving them verbatim ensures exact hash/code parity with the compiled Rust encoders.

## 4. Security, Encryption & RBAC — `backend/storage.py` & `backend/app.py`
- **Q: How is data encrypted at rest?**
  - Every `msgspec` value payload written to `redb` passes through `AESGCM` (`AES-256-GCM`) with magic header `b"KRY1"`, a fresh 12-byte random nonce, and authentication tag. Key loads from `KRYON_DB_KEY` env var or auto-generated git-ignored `backend/.kryon.key`. Caveat: `redb` B-tree lookup keys remain plaintext for indexing.
- **Q: How are passwords stored and checked?**
  - Salted `PBKDF2-HMAC-SHA256` (`200,000` iterations, 16-byte random salt per user), verified with constant-time `hmac.compare_digest`. API responses strip `salt` and `passwordHash`.
- **Q: How is the `$250,000` CapEx RBAC gate enforced?**
  - Server-side inside `backend/app.py` for **both** single (`/api/v1/orders/:id/action`) and bulk (`/api/v1/orders/bulk`) `APPROVE_PO` requests: unauthenticated → `401`, `L2-OPERATOR` at `≥ $250,000` → **`403`**, missing `l4Reason` → `422`, valid `L4-COMMAND` with reason → `200`.

## 5. React Frontend Flow — `src/`
- **Q: How does the frontend talk to the backend over localhost AND Wi-Fi LAN?**
  - `src/services/kryonApi.ts` derives API and WebSocket URLs dynamically from `window.location.hostname` (port `8080`, `ws://`/`wss://`), with optional `VITE_API_BASE_URL` override. Zero hardcoded `localhost` breaks phone testing.
- **Q: How does real-time sync work without mock fallbacks?**
  - `KryonContext.tsx` connects to `/ws/telemetry` (`invalidate` events trigger instant refetch; `5s` polling fallback if WS drops; exponential backoff `1s → 30s`). If the backend is unreachable, it shows an honest `OFFLINE` banner with retry — never silently swapping in fake data.
- **Q: How did you fix React StrictMode WebSocket warnings?**
  - On cleanup while `readyState === WebSocket.CONNECTING`, `kryonApi.ts` avoids calling `ws.close()` prematurely — instead setting a cancelled flag and closing cleanly inside a one-shot `onopen`.

