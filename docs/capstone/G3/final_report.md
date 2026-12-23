# G3 — KRYON Final Report (Client-Facing Summary)

- **Project:** KRYON — Autonomous Silicon & PC Hardware Procurement Command Console
- **Repository:** https://github.com/Tamil-Mutharasan/Kryon
- **Solo Developer:** Tamil Mutharasan D
- **Milestone:** G3 — Final Delivery & Client Pitch (Weeks 6–7 | 60 marks)

---

## 1. Executive Summary

KRYON helps **Procurement Managers (`L2-OPERATOR`)** and **Supply Chain Directors (`L4-COMMAND`)** replace manual spreadsheet triage with a real-time, encrypted procurement command console. It unifies inventory visibility, BOM dependency blast-radius tracking, freight corridor rerouting, read-only disruption simulations, and **hard `$250,000` CapEx RBAC approval gating**.

Instead of deploying heavy Python ML runtimes into production, KRYON executes 3 trained DataCo models (`eoq_regressor.dll`, `delay_regressor_v2.dll`, `late_classifier.dll`) as portable `-O2` native Rust shared libraries (`4.29 MB` combined) loaded via Python stdlib `ctypes.CDLL` — cutting single-row inference latency by **13,917×–51,393×** and eliminating Python ML packages from `backend/.venv`.

---

## 2. System Delivered

| Layer | Technology | Key Production Guarantee |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript 5, Vite 6, Tailwind CSS 4 | 5 operational views (`Dashboard`, `Ledger`, `Logistics`, `Suppliers`, `Settings`), Obsidian/Parchment themes, responsive mobile/tablet/desktop, dynamic LAN host resolution |
| **API & Real-Time** | Python 3.12+, Robyn `0.88.0`, `msgspec` `0.23.0` | `31` REST/WebSocket routes, `/ws/telemetry` live delta updates + `5s` polling fallback, `Idempotency-Key` & `If-Match` (`409 Conflict`) |
| **Inference Engine** | `backend/engine.py` + 3 native Rust `-O2` DLLs | Zero Python ML deps in `backend/.venv`, schema hash `0x9A4F2C18`, clamped DataCo calibration (`burn_scale [1,60]`, `lt_scale [1,35]`), finite output guarantees |
| **Persistence & Security** | `redb` `0.6.0` + `cryptography` `51.0.1` | **AES-256-GCM** (`KRY1` envelopes, `0` plaintext value leaks audited), salted **PBKDF2-HMAC-SHA256** (`200,000` iters), constant-time checks, `$250K` `L4-COMMAND` RBAC gate (`401`/`403`/`422`/`200`) |

---

## 3. Model Performance & Engineering Results

Consistent with `MODEL_CARD.md` and `backend/engine.py` (offline hold-out re-run cells remain `PENDING_RUN` until executed in an external offline ML environment):

| Model Binary | Embedded Reference Metrics | Direct 1-Row DLL Speedup (`-O2`) | Parity `MaxErr` |
| --- | --- | ---: | ---: |
| `eoq_regressor.dll` | R² **`0.9996`**, MAE **`0.0608`**, RMSE **`0.137`** | **`51,393.1×`** (`0.264 µs`) | `1.07e-14` |
| `delay_regressor_v2.dll` | MAE **`0.9833`d**, RMSE **`1.2667`**, R² **`0.2926`** | **`22,687.8×`** (`0.597 µs`) | `4.44e-16` |
| `late_classifier.dll` | ROC-AUC **`0.7926`**, F1 **`0.69`**, Acc **`72.10%`** | **`13,916.7×`** (`0.975 µs`) | `2.22e-16` |

- **Live HTTP P99 (`/api/v1/engine/health`):** `23,565 µs` → **`408 µs`** (`428 µs` audit run, **~58× faster**).
- **Live What-If Simulation (`/api/v1/engine/simulate`):** `11,620 µs` → **`158.9 µs`** (`226.0 µs` audit run, **73× faster**, strictly read-only).
- **Verified E2E Audit:** `24/24` checks passed; `npm run build` and `py_compile` exit `0`.

---

## 4. Key Limitations & Risks

1. **Retail-to-Silicon Domain Shift:** DataCo contains retail orders, not proprietary wafer/GPU contracts. Runtime clamping protects active splits, but enterprise deployment requires retraining on real ERP PO history.
2. **Low Delay R² (`0.2926`):** External disruptions (strikes, customs holds, fab yield drops) are unobserved in DataCo; predictions act as directional risk cues paired with live vendor `ltVariance`.
3. **Offline Verification Items Open:** Dataset licence verification (`[PENDING_VERIFY]`), offline baseline/hold-out/fairness re-run cells (`PENDING_RUN`), demo credential rotation before public hosting, and Linux `.so` compilation for non-Windows hosts.
4. **Live Public Deployment:** `PENDING_URL` — runs verified on `localhost` and same-Wi-Fi LAN (`0.0.0.0:5173` / `:8080`).

---

## 5. Recommended Next Steps

1. Retrain the 3 models on anonymized internal PO/GRN history using the exact C export ABI (`about/tutorial/03-swapping-models.md`).
2. Run a 30-day shadow pilot measuring actual operator triage time, avoided stockout days, and false-positive expedite rate to replace assumption slots in `business_impact_quantification.md`.
3. Rotate demo credentials, configure `KRYON_DB_KEY` via secret manager, compile Linux `.so` binaries, and host behind TLS reverse proxy.

