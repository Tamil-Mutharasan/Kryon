# 05 — Business Impact & Error Costs (Criterion 9)

## Measured Engineering Gains (Verified Locally)

All numbers below match [about/architecture/02-native-rust-inference.md](../architecture/02-native-rust-inference.md):

### Direct Binary Size & Compile Time

| Build | Total Size | Total Compile Time | Notes |
| --- | --- | --- | --- |
| Original `.joblib` (`sklearn`) | `5.40 MB` | — | Required Python ML stack (`scikit-learn`, `joblib`, `numpy`, `scipy`) |
| Rust `-O3` (`#[inline(always)]`, fat LTO, native CPU) | `8.74 MB` | `367.3s` | Bloated, non-portable across CPUs |
| **Rust `-O2` Portable (Shipped)** | **`4.29 MB`** | **`116.0s`** | **51% smaller than `-O3`**, **21% smaller than `.joblib`**, portable x86_64 |

### Direct DLL Inference (`N = 10,000` rows, `float64`)

| Model | 1-Row `sklearn` → Rust `-O2` | 1-Row Speedup | Batch `sklearn` → Rust `-O2` (/row) | Batch Speedup | `MaxErr` |
| --- | --- | --- | --- | --- | --- |
| `eoq_regressor` | `13,553.40 µs` → `0.264 µs` | **51,393.1x** | `1.3508 µs` → `0.0317 µs` | **42.6x** | `1.07e-14` |
| `delay_regressor_v2` | `13,535.97 µs` → `0.597 µs` | **22,687.8x** | `1.3450 µs` → `0.2416 µs` | **5.6x** | `4.44e-16` |
| `late_classifier` | `13,563.66 µs` → `0.975 µs` | **13,916.7x** | `1.3627 µs` → `0.5170 µs` | **2.6x** | `2.22e-16` |

### Live End-to-End HTTP (`engine=rust-native-v2`)

| Endpoint | Before (Python RF) | After Refactor | Speedup | Final Audit Run |
| --- | --- | --- | --- | --- |
| `GET /api/v1/engine/health` P99 | `23,565 µs` | **`408 µs`** | **~58x** | **`428 µs`** |
| `POST /api/v1/engine/infer` (`KRY-5090-FE`) | `5,134.7 µs` | **`197.8 µs`** | **~26x** | **`195.0 µs`** |
| `POST /api/v1/engine/batch` (`20` SKUs) | `207.7 µs/SKU` | **`42.1 µs/SKU`** | **~4.9x** | **`43.9 µs/SKU`** |
| `POST /api/v1/engine/simulate` | `11,620 µs` | **`158.9 µs`** | **73x** | **`226.0 µs`** (read-only) |

## Operational & Working-Capital Assumptions

Use these concrete inputs from your own pilot or case study (do not present placeholders as measured savings):

- **Expedited air-freight premium vs. sea freight:** `[TODO: paste $ or % premium per shipment]`
- **Average line-down / stockout penalty per day on flagship GPU SKUs:** `[TODO: paste $/day estimate]`
- **Annual holding cost % for excess stock (`> 90` days supply):** `[TODO: paste %, e.g. 18–25%]`
- **Built-in KRYON financial guardrails (already live):**
  - `$250,000` L4 CapEx gate prevents `L2-OPERATOR` accounts from releasing large POs (`403`).
  - **Working Capital & Excess Stock** strip flags trapped inventory (`> 90` days supply or `> 1.5x` reorder point).
  - **Supplier Concentration** flags any vendor `> 25%` of total valuation and offers 1-click **Mitigate (Split-PO)**.
  - **BOM Blast-Radius** quantifies downstream finished-SKU build value at risk before approving component orders.

## Cost of Wrong Call

| Model / Decision | Error Type | Operational Consequence | Relative Severity | KRYON Mitigation |
| --- | --- | --- | --- | --- |
| `late_classifier` | **False Positive** (predicts Late, arrives On-Time) | Unnecessary air-freight expedite or early safety pre-buy; extra freight + cash tied up | Low–Medium (bounded freight delta) | `L4` gate for `≥ $250K`; What-If lets operator compare delay vs. expedite cost |
| `late_classifier` | **False Negative** (predicts On-Time, arrives Late) | Missed buffer, assembly line stall, downstream BOM blockages (e.g., `KRY-CWOS-L` / `KRY-G7-32G` blocking `KRY-5090-FE`) | **High** (line-down + lost margin) | Prefer higher recall threshold when safety stock `<` floor; `70/30` dual-source split |
| `eoq_regressor` | **Over-order** | Excess working capital locked up (`> 90d` supply), depreciation/storage cost on fast-aging GPUs | Medium | Excess-capital strip on Dashboard + `OVERRIDE_QTY` stepper + `$250K` L4 gate |
| `eoq_regressor` | **Under-order** | Repeated stockouts, extra emergency freight shipments, lost assembly throughput | **High** | Safety-floor indicator + BOM blast-radius warning + `GRN_RECEIVED` stock tracking |
| `delay_regressor_v2` | **Under-predicts delay** | PO arrives after safety floor is exhausted | **High** | Rules layer uses `max(lt_var, pred_delay)` so known vendor variance is never masked |
| `delay_regressor_v2` | **Over-predicts delay** | Buffers inflated slightly; higher holding cost | Low–Medium | Operator reviews live `ltVariance` alongside predicted delay in `LedgerInspector` |

## Estimated Net Impact Formula

```text
Net Monthly Value = (Avoided Stockout Days × $/day)
                  + (Avoided Rush Shipments × Rush Premium)
                  + (Reduced Excess Capital × Monthly Holding Rate)
                  - (False-Positive Expedites × Freight Delta)
```

Fill in pilot inputs here once collected: `[TODO: paste monthly net estimate and sensitivity range]`.
