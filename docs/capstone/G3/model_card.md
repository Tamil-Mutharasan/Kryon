# G3 — KRYON Model Card (All 3 Native Rust Models)

- **Engine Version:** `rust-native-v2` (feature schema hash `0x9A4F2C18`)
- **Runtime Artifacts:** `kryon_rust_models/{eoq_regressor.dll, delay_regressor_v2.dll, late_classifier.dll}` (`4.29 MB` total, portable `-O2`)
- **Binding:** Python stdlib `ctypes.CDLL` inside `backend/engine.py` (zero Python ML dependencies in `backend/.venv`)

---

## 1. Model Suite Summary

| Binary | Task | Size (`-O2`) | Input (`f64`) | Output | C Exports |
| --- | --- | --- | :---: | --- | --- |
| `eoq_regressor.dll` | Regression | `340,480 B` (332 KB) | `6` features | Rescaled EOQ units (`≥ 20`) | `eoq_regressor_predict_one`, `eoq_regressor_predict_batch` |
| `delay_regressor_v2.dll` | Regression | `1,686,016 B` (1.60 MB) | `12` features | Rescaled delay days (`≥ 0.0`) | `delay_regressor_v2_predict_one`, `delay_regressor_v2_predict_batch` |
| `late_classifier.dll` | Binary Classification | `2,262,528 B` (2.15 MB) | `12` features | Late probability (`0–1`) & class (`0/1`) | `late_classifier_predict_proba_one`, `late_classifier_predict_one`, `late_classifier_predict_batch` |

---

## 2. Intended Use & Out-of-Scope Uses

### Intended Use
- Decision support for **Procurement Managers (`L2-OPERATOR`)** and **Supply Chain Directors (`L4-COMMAND`)** managing PC hardware and silicon replenishment.
- Relative EOQ sizing, delivery-delay triage, late-risk banding (`LOW < 35%`, `MEDIUM 35–65%`, `HIGH > 65%`), and read-only What-If stress testing (`POST /api/v1/engine/simulate`).

### Out-of-Scope Uses
- Fully autonomous PO release without human approval (especially `≥ $250,000` CapEx orders).
- Audited accounting/financial reserve forecasting without retraining on enterprise ERP/PO history.
- Safety-critical, medical, legal, credit, or employment decisions.
- Uncalibrated raw scoring bypassing `_calibrate_for_dataco` in `backend/engine.py`.

---

## 3. Training Data & Feature Contracts

- **Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`DataCoSupplyChainDataset.csv`, `180,519` rows; Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis)
- **Licence:** `[PENDING_VERIFY]` (check Kaggle dataset page before public redistribution).
- **Split:** `144,415` train / `36,104` test documented in root `MODEL_CARD.md`; exact split type/seed verification flagged `PENDING_VERIFY`.

**`eoq_regressor.dll` (`6 × f64`):** `stock_ratio` `[0.25, 1.85]`, `daily_burn` `[1, 60]→[1, 5]`, `lead_time_days` `[1, 35]→[1, 6]`, `lt_variance_days` `[0, 20]→[0, 4]`, `supplier_otd` `[70, 99.9]→[40, 95]`, `unit_cost` `[10, 4000]→[10, 1500]`.

**`delay_regressor_v2.dll` & `late_classifier.dll` (`12 × f64`):** `lead_time_days`, `shipping_mode_code` `[0, 3]`, `daily_burn`, `unit_cost`, `order_month`, `order_dayofweek`, `order_hour`, `cat_otd` (fallback `45.31`), `region_otd` (fallback `45.31`), `market_code` (unknown `-1`), `region_code` (unknown `-1`), `category_code` (unknown `-1`).

---

## 4. Metrics & Runtime Efficiency

| Model | Repo-Embedded Metrics (`backend/engine.py`) | Offline G2/G3 Re-run | 1-Row DLL Latency | Parity `MaxErr` |
| --- | --- | --- | ---: | ---: |
| `eoq_regressor.dll` | R² **`0.9996`**, MAE **`0.0608`**, RMSE **`0.137`** | `PENDING_RUN` | **`0.264 µs`** (`51,393.1×`) | `1.07e-14` |
| `delay_regressor_v2.dll` | MAE **`0.9833`d**, RMSE **`1.2667`**, R² **`0.2926`** | `PENDING_RUN` | **`0.597 µs`** (`22,687.8×`) | `4.44e-16` |
| `late_classifier.dll` | ROC-AUC **`0.7926`**, F1 **`0.69`**, Acc **`72.10%`** | Prec / Rec / PR-AUC / CM: `PENDING_RUN` | **`0.975 µs`** (`13,916.7×`) | `2.22e-16` |

- **Memory / Dependency Efficiency:** Total binary size **`4.29 MB`** (`21%` smaller than `5.40 MB` `.joblib`). No `numpy`, `pandas`, `scikit-learn`, or `scipy` loaded into the backend process; inputs pass via contiguous `ctypes.c_double` arrays.
- **Live HTTP P99 (`/api/v1/engine/health`):** **`408 µs`** (`428 µs` in final audit) vs. `23,565 µs` Python RF baseline.

---

## 5. Limitations

- **Domain Shift:** DataCo retail orders ≠ industrial PC hardware / wafer fabrication; runtime clamping (`burn_scale [1, 60]`, `lt_scale [1, 35]`) prevents saturation and `NaN`/`Inf` outputs.
- **Low Delay R² (`0.2926`):** Unobserved disruptions (strikes, customs holds, fab yield drops) drive residual error.
- **Windows DLL Binaries:** Currently shipped as x86_64 `.dll`; Linux hosting requires compiling equivalent `.so` libraries with identical C export signatures (`about/tutorial/03-swapping-models.md`).

---

## 6. Monitoring & Retraining Plan

| Signal | Where Observed | Drift / Action Trigger | Response |
| --- | --- | --- | --- |
| **Inference P99 latency** | `GET /api/v1/engine/health` & Settings → Engine Health | P99 `> 2,000 µs` sustained | Inspect host contention, DLL load, and request batch size |
| **Fallback / Schema mismatch** | `fallback_active` & `0x9A4F2C18` | `fallback_active == true` | Refuse silent mock output; alert operator and verify DLLs |
| **Prediction / OTD Drift** | Offline compare of predicted delay/late vs. actual `GRN_RECEIVED` arrivals | Supplier OTD shifts `> ±5%` or recall drops below target | Retrain offline in isolated ML env, verify parity, swap `.dll`/`.so` |
| **Subgroup Disparity** | Periodic audit by Market / Order Region / Category | FPR/Recall gap widens beyond policy tolerance | Re-tune thresholds per risk tier or add vendor-specific features |

