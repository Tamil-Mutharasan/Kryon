# 02 — Native Rust Inference

All ML inference runs inside three compiled Rust shared libraries in `kryon_rust_models/`, loaded once at backend boot via Python stdlib `ctypes.CDLL`. No Python ML packages exist in `backend\.venv` (`robyn==0.88.0`, `msgspec==0.23.0`, `redb==0.6.0`, `cryptography==51.0.1` only).

## Loaded Binaries and C Exports

| Binary | Size (Bytes) | Features (`d`) | Exported Symbols |
| --- | --- | --- | --- |
| `eoq_regressor.dll` | `340,480` (332 KB) | `6` `f64` | `eoq_regressor_predict_one`, `eoq_regressor_predict_batch` |
| `delay_regressor_v2.dll` | `1,686,016` (1.60 MB) | `12` `f64` | `delay_regressor_v2_predict_one`, `delay_regressor_v2_predict_batch` |
| `late_classifier.dll` | `2,262,528` (2.15 MB) | `12` `f64` | `late_classifier_predict_proba_one`, `late_classifier_predict_one`, `late_classifier_predict_batch` |

`backend/engine.py` explicitly sets `argtypes` and `restype` for all 7 functions using `ctypes.POINTER(ctypes.c_double)`, `ctypes.c_size_t`, `ctypes.c_double`, and `ctypes.c_ubyte`. Inputs are passed as contiguous `ctypes.c_double` arrays—no `numpy` conversion.

At boot, `KryonInferenceEngine._load_and_bind()` runs a single warm-up call against each DLL so `p99_inference_us` reports a real measured latency immediately.

## Why Portable `-O2` Instead of Max `-O3`

The initial `-O3` builds used `#[inline(always)]`, `lto = "fat"`, and `target-cpu = "native"`. That bloated the generated tree-function binaries to **8.74 MB**, took **367.3s** to compile, and tied binaries to the build machine's CPU ISA.

Switching to portable **`-O2`** (no forced inlining, no fat LTO, generic target) cut total binary size by **51%** (`8.74 MB` → `4.29 MB`), cut compile time by **3.2x** (`367.3s` → `116.0s`), and produced binaries smaller than the original `.joblib` files (`4.29 MB` vs `5.40 MB`) that run on any x86_64 Windows host.

## Benchmark Set 1 — Binary Size & Compile Time (`.joblib` vs `-O3` vs Portable `-O2`)

| Model | `.joblib` Size | `-O3` `.dll` Size | `-O3` Compile | `-O2` `.dll` Final | `-O2` Compile |
| --- | --- | --- | --- | --- | --- |
| `delay_regressor_v2` | `2,318,183 B` | `3,228,672 B` | `166.56s` | `1,686,016 B` | `42.68s` |
| `eoq_regressor` | `369,850 B` | `513,536 B` | `20.35s` | `340,480 B` | `2.39s` |
| `late_classifier` | `2,707,789 B` | `4,998,656 B` | `180.41s` | `2,262,528 B` | `70.90s` |
| **Total** | **`5.40 MB`** | **`8.74 MB`** | **`367.3s`** | **`4.29 MB`** | **`116.0s`** |

## Benchmark Set 2 — Direct DLL Inference vs Original `sklearn` (`-O2`, `N=10,000`, `float64`)

Original `sklearn` single-row calls paid ~13.5 ms of joblib thread-pool dispatch overhead before evaluating the trees. The native Rust DLLs execute synchronously in-process with zero dispatch overhead and float64 parity down to machine epsilon.

| Model | 1-Row `sklearn` | 1-Row Rust `-O2` | 1-Row Speedup | Batch `sklearn` (/row) | Batch Rust `-O2` (/row) | Batch Speedup | `MaxErr` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `delay_regressor_v2` | `13,535.97 µs` | `0.597 µs` | **22,687.8x** | `1.3450 µs` | `0.2416 µs` | **5.6x** | `4.44e-16` |
| `eoq_regressor` | `13,553.40 µs` | `0.264 µs` | **51,393.1x** | `1.3508 µs` | `0.0317 µs` | **42.6x** | `1.07e-14` |
| `late_classifier` | `13,563.66 µs` | `0.975 µs` | **13,916.7x** | `1.3627 µs` | `0.5170 µs` | **2.6x** | `2.22e-16` |

## Benchmark Set 3 — Live End-to-End HTTP (`/api/v1/engine/*`, `engine=rust-native-v2`)

Includes Robyn HTTP handling, `msgspec` serialization, `redb` lookup, DataCo scaling, and all 3 models:

| Endpoint | Before (Python RF) | After Refactor | Speedup | Final Audit Run | Notes |
| --- | --- | --- | --- | --- | --- |
| `GET /api/v1/engine/health` P99 | `23,565 µs` | **`408 µs`** | **~58x** | **`428 µs`** | `fallback_active=false` |
| `POST /api/v1/engine/infer` (`KRY-5090-FE`) | `5,134.7 µs` | **`197.8 µs`** | **~26x** | **`195.0 µs`** | `eoq=135`, `delay=2.7d`, `late=58.5%` |
| `POST /api/v1/engine/batch` (`20` SKUs) | `207.7 µs/SKU` | **`42.1 µs/SKU`** | **~4.9x** | **`43.9 µs/SKU`** | Contiguous row-major `c_double` buffer |
| `POST /api/v1/engine/simulate` | `11,620 µs` | **`158.9 µs`** | **73x** | **`226.0 µs`** | `+40%` demand, `-10%` OTD, `+7d` LT; read-only (`seq 6==6`) |

## Direct DLL Smoke-Test Outputs

Verified via `ctypes.CDLL` directly from `kryon_rust_models/`:
- `eoq_regressor_predict_one` → `5.962943251033229`
- `delay_regressor_v2_predict_one` → `1.0704496606270288`
- `late_classifier_predict_proba_one` → `0.6004439386190721`
- `late_classifier_predict_one` → `1`

## Calibration, Clamping, and Edge-Case Safety

The models were trained on the **DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS** dataset (`DataCoSupplyChainDataset.csv`, `180,519` rows; Shashwat Tiwari on Kaggle: https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis). Reported metrics: EOQ R² `0.9996`, Delay MAE `0.9833` days, Late Classifier Accuracy `72.10%` / ROC-AUC `0.7926`. To keep industrial hardware SKUs inside active tree splits rather than outer saturated leaves, `_calibrate_for_dataco` in `backend/engine.py` maps inputs smoothly:

- `stock_ratio`: clamped `[0.25, 1.85]`
- `daily_burn`: clamped to `[1.0, 60.0]` for `burn_scale`, then mapped `[1.0, 60.0] -> [1.0, 5.0]`
- `lead_time_days`: clamped to `[1.0, 35.0]` for `lt_scale`, then mapped `[1.0, 35.0] -> [1.0, 6.0]`
- `lt_variance_days`: mapped `[0.0, 20.0] -> [0.0, 4.0]`
- `supplier_otd`: mapped `[70.0, 99.9] -> [40.0, 95.0]`
- `unit_cost`: mapped `[10.0, 4000.0] -> [10.0, 1500.0]`
- `shipping_mode_code`: clamped `[0.0, 3.0]`

Output rescaling:
- `recommendedEoq = max(20, round(raw_eoq * burn_scale * lt_scale))`
- `predictedDelayDays = round(max(0.0, raw_delay * (lt_scale / 2.5)), 2)`
- `lateRiskPct = round(raw_prob * 100.0, 1)` (`LOW` `< 35%`, `MEDIUM` `35–65%`, `HIGH` `> 65%`)

Clamping `burn_scale` and `lt_scale` prevents extreme or `Inf`/`NaN` inputs from producing unbounded EOQ outputs. Unknown categories or regions fall back cleanly to `GLOBAL_OTD_MEAN` (`45.31`) and ordinal code `-1.0`. Empty batch requests (`[]`) return `[]` without invoking any DLL.
