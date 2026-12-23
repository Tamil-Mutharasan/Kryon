# G2 — Offline Baseline & Model Comparison (All 3 Tasks)

- **Status:** `PENDING_RUN` *(raw `DataCoSupplyChainDataset.csv` and offline Python ML libraries are intentionally excluded from this zero-ML-dependency deployment repository)*
- **Rule:** Evaluate **all** candidate models for each task on the **exact same validation split** and reserve the hold-out test split strictly for G3. Never fabricate missing numbers.

---

## 1. Task A — `eoq_regressor` (Order Quantity Regression)

- **Features (`6 × f64`):** `stock_ratio`, `daily_burn`, `lead_time_days`, `lt_variance_days`, `supplier_otd`, `unit_cost`
- **Data Note:** DataCo does not natively contain warehouse `stock_ratio` or `lt_variance_days`; populate rows below from the original offline EOQ target/training run.

| Model | Family | MAE (units) | RMSE (units) | R² | Delta vs. Naive Baseline |
| --- | --- | ---: | ---: | ---: | --- |
| `naive_mean` | DummyRegressor (`mean`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | Baseline |
| `naive_median` | DummyRegressor (`median`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | Baseline |
| `ridge` | Scaled Linear (`Ridge`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `rf_25_d8` | RandomForestRegressor (`n=25, d=8`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `hist_gbr` | HistGradientBoostingRegressor | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |

## 2. Task B — `delay_regressor_v2` (Delivery Delay Regression)

- **Target:** `Days for shipping (real) - Days for scheduled shipping`
- **Features (`12 × f64`):** `lead_time_days`, `shipping_mode_code`, `daily_burn`, `unit_cost`, `order_month`, `order_dayofweek`, `order_hour`, `cat_otd`, `region_otd`, `Market`, `Order Region`, `Category Name`

| Model | Family | MAE (days) | RMSE (days) | R² | Delta vs. Naive Baseline |
| --- | --- | ---: | ---: | ---: | --- |
| `naive_mean` | DummyRegressor (`mean`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | Baseline |
| `naive_median` | DummyRegressor (`median`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | Baseline |
| `ridge` | Scaled Linear (`Ridge`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `rf_25_d8` | RandomForestRegressor (`n=25, d=8`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `hist_gbr` | HistGradientBoostingRegressor | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |

## 3. Task C — `late_classifier` (Late-Delivery Binary Classification)

- **Target:** `Late_delivery_risk` (`0` = On-Time, `1` = Late)
- **Features (`12 × f64`):** Same 12-feature DataCo vector as `delay_regressor_v2`
- **Requirement:** Report **ROC-AUC, PR-AUC, Precision, Recall, F1, Accuracy**, and **cost-weighted threshold (`FN:FP = 5:1`)** — never accuracy alone.

| Model | Family | ROC-AUC | PR-AUC | Precision | Recall | F1 | Accuracy | Weighted Cost (`5×FN + FP`) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `naive_majority` | DummyClassifier (`most_frequent`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `naive_stratified` | DummyClassifier (`stratified`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `logistic_regression` | Scaled Linear (`LogisticRegression`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `rf_clf_50_d12` | RandomForestClassifier (`n=50, d=12`) | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |
| `hist_gbc` | HistGradientBoostingClassifier | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` | `PENDING_RUN` |

---

## 4. Reference Deployed Constants (Embedded in `backend/engine.py`)

Listed strictly for traceability to the 3 compiled native Rust DLLs shipped in `kryon_rust_models/` (originally trained offline outside this repo on `180,519` rows; **not** a re-run validation split inside this repo):

| Deployed Binary | R² | MAE | RMSE | Accuracy | F1 | ROC-AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `eoq_regressor.dll` | `0.9996` | `0.0608` | `0.137` | — | — | — |
| `delay_regressor_v2.dll` | `0.2926` | `0.9833` | `1.2667` | — | — | — |
| `late_classifier.dll` | — | — | — | `0.7210` | `0.69` | `0.7926` |

## 5. Exact What-to-Populate Instructions

When running offline in a separate ML environment (never inside `backend/.venv`):
1. Confirm exact split method (temporal `70/15/15` recommended) and `random_state`.
2. Fill every `PENDING_RUN` cell above from the **validation** split output (keep the **hold-out test** split strictly for G3).
3. Record delta vs. naive baseline (`naive_median` / `naive_mean` for regression; `naive_majority` for classification).
4. Record the chosen probability threshold from the validation `5×FN + FP` cost curve.

