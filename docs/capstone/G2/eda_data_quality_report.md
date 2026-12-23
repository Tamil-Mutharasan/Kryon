# G2 — EDA & Data Quality Report

- **Milestone:** G2 — Mid-project Review (Week 4 | 30 marks)
- **Status:** `PENDING_RUN` *(raw `DataCoSupplyChainDataset.csv` and offline Python ML packages are intentionally absent from this zero-ML-dependency deployment repository)*

---

## 1. Dataset Source & Licence

- **Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`DataCoSupplyChainDataset.csv`, `180,519` rows)
- **Author / Source:** Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis
- **Encoding Note:** DataCo CSV files typically require `latin1` encoding when loaded offline.
- **Licence:** `[PENDING_VERIFY]` — confirm exact licence wording on the Kaggle dataset page before public redistribution or commercial use.
- **Date Range Covered:** `PENDING_RUN` *(record min/max `order date (DateOrders)` from offline EDA)*

---

## 2. Structural & Quality Checks

| Check | Repo-Verified Fact | Offline EDA Value | Handling Applied |
| --- | --- | --- | --- |
| Row count | `180,519` (`MODEL_METRICS["rows_used"]` in `backend/engine.py`) | `PENDING_RUN` | Expected `180,519` rows |
| Column count (raw) | Raw CSV schema | `PENDING_RUN` | Selected `6` features (EOQ) & `12` features (delay/late) |
| Missing values | Per-column nonzero counts | `PENDING_RUN` | Drop rows missing target/date; document any imputation |
| Duplicate rows | Exact row duplicates | `PENDING_RUN` | Document keep/drop rationale |
| **Trailing / double whitespace quirks** | Confirmed in `backend/engine.py`: `"US Center "`, `"West of USA "`, `"South of  USA "`, `"Cameras "` | **Verified** | Preserved verbatim in `REGION_CODES` / `CATEGORY_CODES` |
| Numeric outliers | `min / p01 / median / p99 / max / mean / std` | `PENDING_RUN` | Runtime clamping in `_calibrate_for_dataco` (`burn [1,60]`, `lt [1,35]`, `cost [10,4000]`) |
| Class balance (`Late_delivery_risk`) | Global OTD mean stored in `backend/engine.py` = **`45.31%`** (`GLOBAL_OTD_MEAN`) | `PENDING_RUN` (exact `0`/`1` counts) | Use Precision/Recall/F1/ROC-AUC/cost-weighted threshold, not accuracy alone |

---

## 3. Leakage Columns to Drop

These post-outcome or future-information columns must **never** enter predictor matrices:

- `Days for shipping (real)` *(defines delay target; unknown at order time)*
- `Delivery Status` *(post-delivery outcome label)*
- `Late_delivery_risk` *(classification target itself)*
- `shipping date (DateOrders)` *(actual dispatch timestamp after ordering)*
- `Order Status` *(final fulfillment state)*
- `Order Item Profit Ratio`, `Order Profit Per Order`, `Benefit per order`, `Sales per customer` *(post-order financial outcomes)*

---

## 4. Domain-Driven Feature Engineering & Runtime Parity

Matches the exact feature contracts bound in `backend/engine.py` for the 3 compiled Rust DLLs:

### `delay_regressor_v2.dll` & `late_classifier.dll` (`12 × f64` features)
1. `lead_time_days` — scheduled shipping days (`Days for scheduled shipping`).
2. `shipping_mode_code` — ordinal shipping tier (`0–3`: Same Day, First Class, Second Class, Standard Class).
3. `daily_burn` — order quantity velocity (`Order Item Quantity`).
4. `unit_cost` — unit product price (`Order Item Product Price`).
5. `order_month` (`1–12`), `order_dayofweek` (`0–6`), `order_hour` (`0–23`) — calendar & intraday cutoff signals derived from `order date (DateOrders)`.
6. `cat_otd` — training-split historical on-time delivery rate per `Category Name` (fallback: `GLOBAL_OTD_MEAN = 45.31%`). Verified repo constants include `Computers = 48.08%`, `Consumer Electronics = 45.21%`, `Electronics = 44.71%`, `Accessories = 42.82%`, `Cameras  = 38.59%`.
7. `region_otd` — training-split historical on-time delivery rate per `Order Region` (fallback: `GLOBAL_OTD_MEAN = 45.31%`). Verified repo constants include `Canada = 49.41%`, `Caribbean = 47.30%`, `Eastern Asia = 46.43%`, `Central Africa = 39.94%`.
8. `Market`, `Order Region`, `Category Name` — ordinal codes fitted strictly on the training split (`unknown_value = -1.0`), preserving exact DataCo whitespace quirks.

### `eoq_regressor.dll` (`6 × f64` features)
- `stock_ratio`, `daily_burn`, `lead_time_days`, `lt_variance_days`, `supplier_otd`, `unit_cost`
- **Domain-Gap Note:** DataCo does not natively supply warehouse `stock_ratio` or `lt_variance_days`. At runtime, `_calibrate_for_dataco` smoothly maps industrial PC hardware ranges into DataCo's active split support with clamped `burn_scale` `[1.0, 60.0]` and `lt_scale` `[1.0, 35.0]`.

---

## 5. Offline Population Note

To replace `PENDING_RUN` values without polluting production `backend/.venv`, run EDA in an **isolated external ML environment** against a local copy of `DataCoSupplyChainDataset.csv` and paste verified outputs into this table and `baseline_comparison.md`.

