# G3 — Hold-out Evaluation, Rust Parity & Explainability

- **Milestone:** G3 — Final Delivery & Client Pitch (Weeks 6–7 | 60 marks)
- **Models:** `kryon_rust_models/{eoq_regressor.dll, delay_regressor_v2.dll, late_classifier.dll}` (`rust-native-v2`, schema `0x9A4F2C18`)

---

## 1. Untouched Hold-out Test Results vs. Naive Baseline

Offline training/evaluation CSVs are not stored inside this deployment repository. Hold-out cells stay marked `PENDING_RUN` until populated once from the untouched test split:

| Task / Model | Naive Baseline (Test) | Final Model (Test) | Repo-Embedded Reference (`backend/engine.py`) |
| --- | --- | --- | --- |
| **`eoq_regressor.dll`** (`6 × f64`) | MAE: `PENDING_RUN` · RMSE: `PENDING_RUN` | MAE: `PENDING_RUN` · RMSE: `PENDING_RUN` · R²: `PENDING_RUN` | R² **`0.9996`**, MAE **`0.0608`**, RMSE **`0.137`** |
| **`delay_regressor_v2.dll`** (`12 × f64`) | MAE: `PENDING_RUN` · RMSE: `PENDING_RUN` | MAE: `PENDING_RUN` · RMSE: `PENDING_RUN` · R²: `PENDING_RUN` | MAE **`0.9833`d**, RMSE **`1.2667`**, R² **`0.2926`** |
| **`late_classifier.dll`** (`12 × f64`) | ROC-AUC: `0.5000` (majority) · F1: `PENDING_RUN` | ROC-AUC: `PENDING_RUN` · PR-AUC: `PENDING_RUN` · Prec: `PENDING_RUN` · Rec: `PENDING_RUN` · F1: `PENDING_RUN` · Acc: `PENDING_RUN` | ROC-AUC **`0.7926`**, F1 **`0.69`**, Acc **`72.10%`** |

### Confusion Matrix (`late_classifier`, Untouched Test Split, threshold `0.50`)

| | Predicted On-Time (`0`) | Predicted Late (`1`) |
| --- | :---: | :---: |
| **Actual On-Time (`0`)** | `TN = PENDING_RUN` | `FP = PENDING_RUN` |
| **Actual Late (`1`)** | `FN = PENDING_RUN` | `TP = PENDING_RUN` |

Cost-weighted threshold (`FN:FP = 5:1`, tuned on validation split only): `PENDING_RUN`.

---

## 2. Offline-to-Rust Native DLL Parity Verification

Verified directly against the compiled `-O2` Rust DLLs (`N = 10,000` float64 rows vs. original `sklearn` estimators; documented in `about/architecture/02-native-rust-inference.md`):

| Binary | Size (`-O2`) | 1-Row `sklearn` → Rust | 1-Row Speedup | Batch (/row) | `MaxErr` (Float64 Parity) |
| --- | ---: | --- | ---: | --- | ---: |
| `eoq_regressor.dll` | `340,480 B` | `13,553.40 µs` → `0.264 µs` | **`51,393.1×`** | `1.3508` → `0.0317 µs` (`42.6×`) | **`1.07e-14`** |
| `delay_regressor_v2.dll` | `1,686,016 B` | `13,535.97 µs` → `0.597 µs` | **`22,687.8×`** | `1.3450` → `0.2416 µs` (`5.6×`) | **`4.44e-16`** |
| `late_classifier.dll` | `2,262,528 B` | `13,563.66 µs` → `0.975 µs` | **`13,916.7×`** | `1.3627` → `0.5170 µs` (`2.6×`) | **`2.22e-16`** |

Machine-epsilon parity (`≤ 1.07e-14`) confirms the compiled Rust DLLs reproduce the exact decision-tree logic of the offline models with zero runtime Python ML dependencies.

---

## 3. Global Feature Importance

| Rank | `eoq_regressor` (`6` features) | `delay_regressor_v2` (`12` features) | `late_classifier` (`12` features) |
| :---: | --- | --- | --- |
| 1 | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| 2 | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| 3 | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| 4 | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| 5 | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |

*(Fill directly from offline training/evaluation output `feature_importances_rf`.)*

---

## 4. Local Explanation Example — `KRY-5090-FE` (Verified Live)

Captured from live backend audit (`POST /api/v1/engine/infer`, **`195.0 µs`**, `engine=rust-native-v2`):

- **SKU:** `KRY-5090-FE` — GeForce RTX 5090 32GB GDDR7 (`GPU` → `"Computers"`, hub `SZX` → `("Pacific Asia", "Eastern Asia")`, unit cost `$1,820.00`, supplier Foxconn Precision PCG `94.2%` OTD, lead time `18d`, variance `+3.4d`).
- **Baseline Predictions:**
  - `recommendedEoq`: **`135` units** (rescaled via clamped `burn_scale` & `lt_scale`)
  - `predictedDelayDays`: **`2.7d`**
  - `lateRiskPct`: **`58.5%`** → **`MEDIUM`** (`35–65%` band)
  - `verdict`: **`L4_CAPEX_GATE`** (rule layer combines ML signal with `$250,000` CapEx threshold)
- **What-If Sensitivity (`POST /api/v1/engine/simulate`, `226.0 µs`, read-only `seq 6==6`):**
  - Scenario: `+40%` demand spike, `-10%` supplier OTD, `+7d` added lead time
  - Output deltas: `eoqDelta = +61 units`, `delayDeltaDays = +0.01d`, `lateRiskDeltaPct = +8.0%`, `valueDelta = +$111,020.00`
- **UI Transparency:** `LedgerInspector.tsx` renders raw ML predictions (`ML EOQ`, `Pred Delay`, `Late Risk %`) separately from staged `batchQty` and the plain-English action banner so operators can inspect model output vs. business rule independently.

---

## 5. Fairness & Subgroup Check (Markets & Categories)

Historical DataCo training OTD means already present in `backend/engine.py` vary noticeably across geographies and categories (e.g., `Canada = 49.41%`, `Eastern Asia = 46.43%`, `Central Africa = 39.94%`; `Computers = 48.08%`, `Cameras  = 38.59%`). Because of that disparity, subgroup metrics must be monitored before relying on automated routing:

| Slice | `n` | Accuracy | ROC-AUC | Recall (Late=`1`) | FPR |
| --- | --- | --- | --- | --- | --- |
| Market: `Pacific Asia` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| Market: `Europe` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| Market: `USCA` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| Market: `LATAM` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| Market: `Africa` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| Category: `Computers` / `Electronics` / `Consumer Electronics` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |

---

## 6. Data Privacy, Security & Responsible AI Controls

- **Encryption at Rest:** All `msgspec` payloads stored inside `backend/data/kryon.redb` are encrypted with **AES-256-GCM** (`KRY1` + 12-byte random nonce + tag). Verified in final audit: `212,992` bytes scanned, **`0` plaintext value leaks**, **`119` `KRY1` envelopes**.
- **Authentication:** Salted **PBKDF2-HMAC-SHA256** (`200,000` iterations, 16-byte random salt per user), constant-time `hmac.compare_digest` verification, Bearer token revocation on logout, zero password hashes returned over HTTP.
- **RBAC Accountability:** Every PO approval `≥ $250,000` requires `L4-COMMAND` (`403` for `L2-OPERATOR`, `401` unauth) plus mandatory `l4Reason` (`422` if missing).
- **No PII in ML Vectors:** Features are strictly SKU/order/logistics quantities, unit prices, timestamps, and coarse geographic/category codes.
- **Caveat:** `redb` B-tree lookup keys (e.g., lowercase username, SKU ID) remain unencrypted for indexing. Demo seed credentials (`Kryon#2026`, `KryonBuy#2026`) are for local evaluation only and must be rotated before public deployment.

---

## 7. Known Limitations

1. **Retail-to-Silicon Domain Shift:** DataCo captures retail orders (~1–6d lead times), whereas KRYON manages high-value semiconductor hardware (`$14.80–$1,940+`, `7–24+` day lead times). Smooth linear scaling + clamping (`burn_scale [1, 60]`, `lt_scale [1, 35]`) prevents leaf saturation but cannot substitute for real enterprise PO history.
2. **Modest Delay Regressor R² (`0.2926`):** Real-world disruptions (port strikes, customs holds, wafer allocation cuts) are unobserved in DataCo columns.
3. **Static OTD Lookup Maps:** `CAT_OTD_MAP`, `REGION_OTD_MAP`, and `GLOBAL_OTD_MEAN = 45.31` require periodic offline retraining to adapt to vendor drift.
4. **Human-in-the-Loop Mandate:** KRYON surfaces predictions and guardrails; humans remain accountable for PO approvals, freight reroutes, and split-PO decisions.

