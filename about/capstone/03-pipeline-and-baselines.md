# 03 — Pipeline, No-Leakage Checklist & Baselines (Criteria 3, 4, 5)

## Feature Engineering Rationale

Training pipeline runs offline outside this repo; runtime deployment reproduces the exact transformed feature contracts in pure Python (`backend/engine.py`):

- **`eoq_regressor` (6 `f64` features):** `stock_ratio`, `daily_burn`, `lead_time_days`, `lt_variance_days`, `supplier_otd`, `unit_cost`. Captures inventory coverage vs. demand velocity, lead-time pressure, and vendor reliability.
- **`delay_regressor_v2` & `late_classifier` (12 `f64` features):** `lead_time_days`, `shipping_mode_code`, `daily_burn`, `unit_cost`, `order_month`, `order_dayofweek`, `order_hour`, `cat_otd`, `region_otd`, `Market`, `Order Region`, `Category Name`. Combines schedule/mode features with calendar effects and historical category/region OTD encodings.
- **Zero-ML-Dep Parity:** Fitted `OrdinalEncoder` indices and OTD lookup maps are stored as plain Python dicts (`MARKET_CODES`, `REGION_CODES`, `CATEGORY_CODES`, `CAT_OTD_MAP`, `REGION_OTD_MAP`), eliminating `joblib`/`scikit-learn`/`pandas`/`numpy` at runtime.
- **Domain Calibration:** `_calibrate_for_dataco` maps industrial PC hardware ranges into DataCo's active split support with clamped `burn_scale` `[1.0, 60.0]` and `lt_scale` `[1.0, 35.0]`.

## No-Leakage Checklist

Verify every box against the external training script before submission:

- [ ] Train/test split (`144,415` / `36,104`) performed **before** computing any target encodings or fitting encoders.
- [ ] `cat_otd_map`, `region_otd_map`, and `global_otd_mean` fitted **exclusively on the training split** (no test-set rows).
- [ ] `OrdinalEncoder` (`handle_unknown="use_encoded_value"`, `unknown_value=-1`) fitted **exclusively on the training split**.
- [ ] No post-outcome columns (e.g., actual `Days for shipping (real)`, `Delivery Status`, or final invoice timestamps) included in `late_classifier` or `delay_regressor_v2` inputs.
- [ ] `[TODO: confirm whether split was random or chronological; explain why if random]`
- [ ] Final reported metrics evaluated **once** on the untouched test split (`n = 36,104`).
- [ ] `[TODO: confirm cross-validation strategy / hyperparameter search used strictly on training fold]`

## Baseline & Model Comparison (Same Test Split, `n = 36,104`)

### 1. `eoq_regressor` (Regression)

| Model | MAE | RMSE | R² | Notes |
| --- | --- | --- | --- | --- |
| Naive Baseline (mean/median) | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste exact value]` | Constant predictor |
| Model A (e.g. Ridge / Linear) | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste model name]` |
| **Final (`eoq_regressor.dll`)** | **`0.0608`** | **`0.137`** | **`0.9996`** | `rf_25_d8` → Rust `-O2` (`MaxErr: 1.07e-14`) |

### 2. `delay_regressor_v2` (Regression)

| Model | MAE (days) | RMSE | R² | Notes |
| --- | --- | --- | --- | --- |
| Naive Baseline (mean/median) | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste exact value]` | Constant predictor |
| Model A (e.g. Linear / Ridge) | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste model name]` |
| **Final (`delay_regressor_v2.dll`)** | **`0.9833`** | **`1.2667`** | **`0.2926`** | `rf_25_d8` → Rust `-O2` (`MaxErr: 4.44e-16`) |

### 3. `late_classifier` (Binary Classification)

| Model | ROC-AUC | Accuracy | Precision | Recall | F1 | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Naive Baseline (majority class) | `0.5000` | `[TODO: paste exact value]` | `[TODO: paste]` | `[TODO: paste]` | `[TODO: paste]` | Always predicts majority |
| Model A (e.g. Logistic Regression) | `[TODO: paste exact value]` | `[TODO: paste exact value]` | `[TODO: paste]` | `[TODO: paste]` | `[TODO: paste]` | `[TODO: paste model name]` |
| **Final (`late_classifier.dll`)** | **`0.7926`** | **`72.10%`** | `[TODO: paste]` | `[TODO: paste]` | **`0.69`** | `rf_clf_50_d12` → Rust `-O2` (`MaxErr: 2.22e-16`) |
