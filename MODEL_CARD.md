# KRYON Model Card

Summary of the 3 compiled native Rust inference binaries shipped in `kryon_rust_models/` (`4.29 MB` total, portable `-O2`, zero Python ML dependencies at runtime).

---

## 1. Model Overview

| Model Binary | Task | Size (`-O2`) | Input (`f64`) | Output | C Exports |
| --- | --- | --- | --- | --- | --- |
| `eoq_regressor.dll` | Regression | `340,480 B` (332 KB) | `6` features | Order quantity (rescaled to Kryon units) | `eoq_regressor_predict_one`, `eoq_regressor_predict_batch` |
| `delay_regressor_v2.dll` | Regression | `1,686,016 B` (1.60 MB) | `12` features | Delivery delay in days (rescaled) | `delay_regressor_v2_predict_one`, `delay_regressor_v2_predict_batch` |
| `late_classifier.dll` | Binary Classification | `2,262,528 B` (2.15 MB) | `12` features | Late-delivery probability (`0.0–1.0`) & class (`0/1`) | `late_classifier_predict_proba_one`, `late_classifier_predict_one`, `late_classifier_predict_batch` |

Runtime engine version: `rust-native-v2` (feature schema hash `0x9A4F2C18`). Loaded once at boot via Python stdlib `ctypes.CDLL` in `backend/engine.py`.

---

## 2. Intended Use & Out-of-Scope Uses

### Intended Use
- Decision support for **Procurement Operators (`L2-OPERATOR`)** and **Supply Chain Directors (`L4-COMMAND`)** reviewing PC hardware and silicon SKUs inside KRYON.
- Estimating relative replenishment quantity (`recommendedEoq`), expected delivery delay (`predictedDelayDays`), and late-delivery risk (`lateRiskPct` / `LOW` `< 35%`, `MEDIUM` `35–65%`, `HIGH` `> 65%`).
- Read-only **What-If Disruption Simulation** (`POST /api/v1/engine/simulate`) to preview directional sensitivity under demand spikes, OTD drops, and port/fab lead-time delays.

### Out-of-Scope Uses
- Fully autonomous purchase-order release without human review (especially `≥ $250,000` CapEx orders, which require `L4-COMMAND` sign-off and a reason code).
- Direct use as calibrated financial forecasts or audited accounting reserves without retraining on proprietary enterprise ERP/PO history.
- High-stakes safety, medical, legal, credit, or employment decisions.
- Direct scoring of raw uncalibrated industrial magnitudes without passing through `_calibrate_for_dataco` in `backend/engine.py`.

---

## 3. Input Feature Contracts

### `eoq_regressor.dll` (`6` `f64` features)
1. `stock_ratio` (clamped `[0.25, 1.85]`)
2. `daily_burn` (`[1.0, 60.0] -> [1.0, 5.0]`)
3. `lead_time_days` (`[1.0, 35.0] -> [1.0, 6.0]`)
4. `lt_variance_days` (`[0.0, 20.0] -> [0.0, 4.0]`)
5. `supplier_otd` (`[70.0, 99.9] -> [40.0, 95.0]`)
6. `unit_cost` (`[10.0, 4000.0] -> [10.0, 1500.0]`)

### `delay_regressor_v2.dll` & `late_classifier.dll` (`12` `f64` features)
1. `lead_time_days` (scaled `[1.0, 6.0]`)
2. `shipping_mode_code` (clamped `[0.0, 3.0]`)
3. `daily_burn` (scaled `[1.0, 5.0]`)
4. `unit_cost` (scaled `[10.0, 1500.0]`)
5. `order_month` (`1.0–12.0`)
6. `order_dayofweek` (`0.0–6.0`)
7. `order_hour` (`0.0–23.0`)
8. `cat_otd` (from `CAT_OTD_MAP`, fallback `GLOBAL_OTD_MEAN = 45.31`)
9. `region_otd` (from `REGION_OTD_MAP`, fallback `GLOBAL_OTD_MEAN = 45.31`)
10. `market_code` (`MARKET_CODES`, unknown `-1.0`)
11. `region_code` (`REGION_CODES`, unknown `-1.0`)
12. `category_code` (`CATEGORY_CODES`, unknown `-1.0`)

---

## 4. Training Data

- **Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`DataCoSupplyChainDataset.csv`, `180,519` rows)
- **Author / Source:** Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis
- **Dataset Licence:** `[TODO: paste exact licence listed on Kaggle dataset page]`
- **Train / Test Split:** `144,415` train rows / `36,104` test rows (80/20 split; `[TODO: paste split method — random vs temporal, stratification, random_state]`).

---

## 5. Evaluation Metrics

### Reported Metrics (Test Split, `n = 36,104`)

| Model | Model Family | Key Metrics | Detailed Metrics (Required Beyond Accuracy) |
| --- | --- | --- | --- |
| `eoq_regressor` | RandomForestRegressor (`rf_25_d8`) → Rust `-O2` | R² **`0.9996`**, MAE **`0.0608`**, RMSE **`0.137`** | `[TODO: paste baseline MAE/RMSE and residual quantiles from training script]` |
| `delay_regressor_v2` | RandomForestRegressor (`rf_25_d8`) → Rust `-O2` | MAE **`0.9833` days**, RMSE **`1.2667`**, R² **`0.2926`** | `[TODO: paste naive mean/median baseline MAE and max error from training script]` |
| `late_classifier` | RandomForestClassifier (`rf_clf_50_d12`) → Rust `-O2` | ROC-AUC **`0.7926`**, Accuracy **`72.10%`**, F1 **`0.69`** | Precision: `[TODO: paste exact value]` · Recall: `[TODO: paste exact value]` · PR-AUC: `[TODO: paste exact value]` |

### `late_classifier` Confusion Matrix (Test Split, `n = 36,104`, threshold `0.50`)

| | Predicted On-Time (`0`) | Predicted Late (`1`) |
| --- | --- | --- |
| **Actual On-Time (`0`)** | `TN = [TODO: paste exact value]` | `FP = [TODO: paste exact value]` |
| **Actual Late (`1`)** | `FN = [TODO: paste exact value]` | `TP = [TODO: paste exact value]` |

### Numeric Parity (Compiled Rust `-O2` DLL vs Original `sklearn`, `N = 10,000`)

- `eoq_regressor`: `MaxErr = 1.07e-14` (`51,393.1x` 1-row speedup)
- `delay_regressor_v2`: `MaxErr = 4.44e-16` (`22,687.8x` 1-row speedup)
- `late_classifier`: `MaxErr = 2.22e-16` (`13,916.7x` 1-row speedup)

Full benchmark tables: [about/architecture/02-native-rust-inference.md](about/architecture/02-native-rust-inference.md).

---

## 6. Fairness, Domain Shift & Limitations

- **Retail-to-Industrial Domain Shift:** DataCo records retail orders (lower unit prices, short delivery windows of ~1–6 days, small unit quantities). KRYON manages high-value semiconductor & PC hardware SKUs (`$14.80–$1,940+`, `7–24+` day lead times). Without scaling, industrial inputs saturate outer tree leaves. `_calibrate_for_dataco` projects inputs into DataCo's active split ranges and clamps `burn_scale` to `[1.0, 60.0]` and `lt_scale` to `[1.0, 35.0]` to prevent extreme or `NaN`/`Inf` blowups.
- **Delay Regressor R² (`0.2926`):** Delivery delay variance contains unmeasured factors (port strikes, customs holds, fab yield drops). Treat `predictedDelayDays` as a directional risk signal rather than an exact ETA.
- **Category & Region Fallbacks:** KRYON hubs/categories map deterministically to exact fitted DataCo strings (including trailing whitespace on US regions like `"US Center "`). Unseen categories/regions fall back to `GLOBAL_OTD_MEAN = 45.31` and ordinal code `-1.0`.
- **Regional Bias Note:** DataCo historical OTD rates differ by market/region (`[TODO: paste subgroup ROC-AUC, Recall, and FPR across Market / Order Region / Category Name]`).

---

## 7. Privacy & Security

- **Encryption at Rest:** All serialized `msgspec` payloads stored in `backend/data/kryon.redb` are encrypted with **AES-256-GCM** (`KRY1` + 12-byte random nonce + ciphertext/tag). Verified in final audit: `212,992` bytes scanned, `0` plaintext value leaks, `119` `KRY1` envelopes.
- **Authentication:** Salted **PBKDF2-HMAC-SHA256** (`200,000` iterations, 16-byte random salt per user), constant-time `hmac.compare_digest` checks, zero `salt`/`passwordHash` returned by any API.
- **RBAC:** PO approvals `≥ $250,000` require a valid `L4-COMMAND` session (`401` unauthenticated, `403` for `L2-OPERATOR`, `422` without `l4Reason`).
- **Dataset Privacy:** DataCo is a public anonymized supply-chain benchmark dataset; KRYON stores no customer PII in the ML feature vector.
- **Note on Keys & Demo Creds:** `redb` B-tree lookup keys (e.g., lowercase username, SKU ID) remain unencrypted for indexing. Local demo seed credentials (`Kryon#2026`, `KryonBuy#2026`) must be rotated before public deployment.
