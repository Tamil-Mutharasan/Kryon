# 03 — Swapping Models

KRYON runs with **zero Python ML dependencies**. `backend\.venv` only installs `robyn==0.88.0`, `msgspec==0.23.0`, `redb==0.6.0`, and `cryptography==51.0.1`. There is no `scikit-learn`, `joblib`, `scipy`, `pandas`, `m2cgen`, or `numpy` in the runtime environment.

You can retrain and recompile the three Rust model binaries in a separate training environment, then drop them into `kryon_rust_models/` and restart the backend—no application code changes required as long as the ABI and feature contracts stay the same.

## Files in `kryon_rust_models/`

| File | Feature Count | Input Type | Role |
| --- | --- | --- | --- |
| `eoq_regressor.dll` | `6` | `f64` | Order quantity regression |
| `delay_regressor_v2.dll` | `12` | `f64` | Delivery delay (days) regression |
| `late_classifier.dll` | `12` | `f64` | Late-delivery probability (`0.0–1.0`) and class (`0/1`) |

Keep no `.rs`, `.json`, `.joblib`, or `.pkl` files in `kryon_rust_models/`.

## Required C Exports (ABI Contract)

`backend/engine.py` binds these exact symbol names and signatures with `ctypes.CDLL`:

```c
// eoq_regressor.dll (d = 6)
double eoq_regressor_predict_one(const double* x, size_t d);
void   eoq_regressor_predict_batch(const double* x, double* out, size_t n, size_t d);

// delay_regressor_v2.dll (d = 12)
double delay_regressor_v2_predict_one(const double* x, size_t d);
void   delay_regressor_v2_predict_batch(const double* x, double* out, size_t n, size_t d);

// late_classifier.dll (d = 12)
double  late_classifier_predict_proba_one(const double* x, size_t d);
uint8_t late_classifier_predict_one(const double* x, size_t d);
void    late_classifier_predict_batch(const double* x, double* out, size_t n, size_t d);
```

Batch inputs (`x`) are row-major contiguous `f64` arrays of length `n * d`. Output buffers (`out`) are pre-allocated `f64` arrays of length `n`. `late_classifier_predict_batch` writes probabilities in `[0.0, 1.0]`.

## Feature Order and Scaling (`backend/engine.py`)

Training dataset: **DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS** (`DataCoSupplyChainDataset.csv`, `180,519` rows) by Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis

Because the runtime has no pickled encoders, pure-Python scaling and lookup tables live in `backend/engine.py`:

### `eoq_regressor` (6 `f64` features)
1. `stock_ratio` — clamped `[0.25, 1.85]`
2. `daily_burn` — linearly mapped `[1.0, 60.0] -> [1.0, 5.0]`
3. `lead_time_days` — linearly mapped `[1.0, 35.0] -> [1.0, 6.0]`
4. `lt_variance_days` — linearly mapped `[0.0, 20.0] -> [0.0, 4.0]`
5. `supplier_otd` — linearly mapped `[70.0, 99.9] -> [40.0, 95.0]`
6. `unit_cost` — linearly mapped `[10.0, 4000.0] -> [10.0, 1500.0]`

### `delay_regressor_v2` and `late_classifier` (12 `f64` features)
1. `lead_time_days` (scaled `[1.0, 6.0]`)
2. `shipping_mode_code` (clamped `[0.0, 3.0]`)
3. `daily_burn` (scaled `[1.0, 5.0]`)
4. `unit_cost` (scaled `[10.0, 1500.0]`)
5. `order_month` (`1.0–12.0`)
6. `order_dayofweek` (`0.0–6.0`)
7. `order_hour` (`0.0–23.0`)
8. `cat_otd` (from `CAT_OTD_MAP`, fallback `GLOBAL_OTD_MEAN = 45.31`)
9. `region_otd` (from `REGION_OTD_MAP`, fallback `GLOBAL_OTD_MEAN = 45.31`)
10. `market_code` (from `MARKET_CODES`, unknown `-1.0`)
11. `region_code` (from `REGION_CODES`, unknown `-1.0`)
12. `category_code` (from `CATEGORY_CODES`, unknown `-1.0`)

If you retrain with different category orderings, different target scales, or a new DataCo/internal dataset, update `MARKET_CODES`, `REGION_CODES`, `CATEGORY_CODES`, `CAT_OTD_MAP`, `REGION_OTD_MAP`, `GLOBAL_OTD_MEAN`, `_calibrate_for_dataco`, and `MODEL_METRICS` in `backend/engine.py`.

## Swap Procedure

1. Stop the running backend so Windows releases the DLL file handles.
2. Replace one or more files in `kryon_rust_models/`:
   - `eoq_regressor.dll`
   - `delay_regressor_v2.dll`
   - `late_classifier.dll`
3. Restart the backend (`python runner.py --all`).
4. Verify the new binaries load and return finite values:

```powershell
backend\.venv\Scripts\python.exe -c "import sys; sys.path.insert(0,'backend'); from engine import KryonInferenceEngine; e=KryonInferenceEngine(); print(e.get_health())"
```

If any binary is missing, `KryonInferenceEngine` raises `FileNotFoundError` at startup instead of falling back to fake numbers.

## Deploying on Linux

Compile the exact same three Rust crates on Linux (x86_64) as `cdylib` targets to produce:
- `eoq_regressor.so`
- `delay_regressor_v2.so`
- `late_classifier.so`

Place them in `kryon_rust_models/` and change the three `*.dll` suffixes in `backend/engine.py` (`EOQ_DLL_PATH`, `DELAY_V2_DLL_PATH`, `LATE_CLF_DLL_PATH`) to `.so` (or select by `sys.platform`). Everything else (`ctypes.CDLL`, `c_double`, `c_size_t`, `c_ubyte`, `robyn`, `msgspec`, `redb`, `cryptography`) works identically on Linux.
