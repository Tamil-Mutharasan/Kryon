# 02 — EDA & Data Quality (Criterion 2)

> Note: Raw CSV and offline training notebooks are stored outside this deployment repo so the production workspace remains lean. Fill each `[TODO: ...]` item directly from the training script output—do not estimate or fabricate counts.

## Dataset Source

- **Dataset Name:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS*
- **File:** `DataCoSupplyChainDataset.csv`
- **Rows Used:** `180,519` (`144,415` train / `36,104` test)
- **Author / Source:** Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis
- **Licence:** `[TODO: paste exact licence from Kaggle page]`
- **Date Range Covered:** `[TODO: paste min/max order date from training script]`

## Data Quality Audit

| Check | Result | Handling Applied |
| --- | --- | --- |
| Total columns (raw) | `[TODO: paste exact column count]` | Selected 6 features (EOQ) and 12 features (delay/late) |
| Missing values per used column | `[TODO: paste exact counts from df.isna().sum()]` | `[TODO: document drop vs impute strategy]` |
| Duplicate rows | `[TODO: paste df.duplicated().sum()]` | `[TODO: document keep/drop decision]` |
| Whitespace quirks in categoricals | Confirmed in encoder categories: `"US Center "`, `"West of USA "`, `"South of  USA "`, `"Cameras "` | Preserved verbatim in `REGION_CODES` / `CATEGORY_CODES` in `backend/engine.py` |
| Outliers (cost, qty, shipping days) | `[TODO: paste min/p1/p99/max summary stats]` | Runtime clamping in `_calibrate_for_dataco` (`burn` `[1, 60]`, `lt` `[1, 35]`, `cost` `[10, 4000]`) |

## Target Variables & Class Balance

- **`eoq_regressor` target:** `[TODO: paste exact target formula/column, mean, std, min, max]`
- **`delay_regressor_v2` target:** `[TODO: paste exact target column e.g. Days for shipping (real) - scheduled, mean, std, min, max]`
- **`late_classifier` target (`Late_delivery_risk`):**
  - Class `0` (On-Time): `[TODO: paste count and %]`
  - Class `1` (Late): `[TODO: paste count and %]`
  - Observed global OTD mean saved in training bundle: **`45.31%`** (`GLOBAL_OTD_MEAN = 45.31` in `backend/engine.py`)

## Top 3–5 EDA Insights

1. `[TODO: paste insight #1 — e.g., late-delivery rate by Shipping Mode (Standard Class vs First Class / Same Day)]`
2. `[TODO: paste insight #2 — e.g., order volume and late rate by Market / Order Region]`
3. `[TODO: paste insight #3 — e.g., category-level OTD variance (note: backend maps Computers=48.08%, Consumer Electronics=45.21%, Electronics=44.71%, Accessories=42.82%, Cameras=38.59%)]`
4. `[TODO: paste insight #4 — e.g., temporal patterns by order_month / order_dayofweek / order_hour]`
5. `[TODO: paste insight #5 — e.g., correlation between unit cost, item quantity, and delivery delay]`
