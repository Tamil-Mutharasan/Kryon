# G3 — Business Impact Quantification & Error Cost Matrix

- **Milestone:** G3 — Final Delivery & Client Pitch (Weeks 6–7 | 60 marks)
- **Project:** KRYON — Solo Developer: Tamil Mutharasan D

---

## 1. Verified Engineering & Runtime Gains

All figures below are directly measured on this repository (`about/architecture/02-native-rust-inference.md`):

| Metric | Python `sklearn` Baseline | Shipped Portable `-O2` Rust DLLs | Verified Improvement |
| --- | ---: | ---: | --- |
| Total model size | `5.40 MB` (`.joblib`) | **`4.29 MB`** (3 DLLs) | **21% smaller** than `.joblib` (`51%` smaller than `-O3`) |
| Compile time (`-O3` vs `-O2`) | — | `116.0s` (vs. `367.3s` `-O3`) | **3.2× faster** portable builds |
| Production Python ML deps | `5+` packages | **`0`** (`4` core web/db/crypto deps only) | Eliminates ML dependency bloat & cold-start risk |
| `GET /api/v1/engine/health` P99 | `23,565 µs` | **`408 µs`** (`428 µs` audit) | **~58× lower P99 latency** |
| `POST /api/v1/engine/infer` (`KRY-5090-FE`) | `5,134.7 µs` | **`197.8 µs`** (`195.0 µs` audit) | **~26× faster** single-SKU scoring |
| `POST /api/v1/engine/batch` (`20` SKUs) | `207.7 µs/SKU` | **`42.1 µs/SKU`** (`43.9 µs/SKU` audit) | **~4.9× faster** full-ledger scoring |
| `POST /api/v1/engine/simulate` | `11,620 µs` | **`158.9 µs`** (`226.0 µs` audit) | **73× faster** read-only stress tests |

---

## 2. Operational Business Value Model (Formula + Explicit Assumptions)

No fictional dollar savings are claimed as historical facts. Plug confirmed pilot inputs into the formula below to compute monthly net ROI:

```text
Net Monthly Value = (Hours Saved per Month × Blended Operator Rate)
                  + (Avoided Stockout Days × Line-Down Cost / Day)
                  + (Avoided Rush Shipments × Air-vs-Sea Freight Delta)
                  + (Reduced Excess Working Capital × Annual Holding Rate / 12)
                  - (False-Positive Expedites × Air-vs-Sea Freight Delta)
```

| Value Lever | Mechanism in KRYON | Explicit Assumption Input (Fill with Pilot Data) | Measurement Source |
| --- | --- | --- | --- |
| **1. Operator Time Saved** | Single console replaces manual spreadsheets across `Ledger`, `BOM Blast-Radius`, `Logistics`, and live `What-If` (`~160–226 µs` per simulation). | `PENDING_RUN` (baseline min/SKU vs. post-KRYON min/SKU × SKUs/month × $/hr) | Time-motion pilot |
| **2. Stockout & Line-Down Reduction** | `eoq_regressor.dll` + safety-floor bar + BOM `BLK`/`DEP` flags surface critical parts before assembly halts (e.g., `KRY-CWOS-L` / `KRY-G7-32G` blocking `KRY-5090-FE`). | `PENDING_RUN` ($/day line-down penalty × avoided stockout days) | ERP downtime log |
| **3. Excess Working-Capital Reduction** | Dashboard excess-stock strip highlights SKUs `> 90d` supply or `> 1.5× RPT`, reducing trapped cash on depreciating silicon. | `PENDING_RUN` (annual holding/depreciation rate, typically 18–25% industry assumption) | Finance carrying-cost policy |
| **4. SLA / Late-Delivery Mitigation** | `late_classifier.dll` + `delay_regressor_v2.dll` + `70/30` Dual-Source Split-PO + `$250,000` `L4-COMMAND` RBAC gate catch high-risk spend before release. | `PENDING_RUN` (air-vs-sea expedite delta × net avoided rush shipments) | Freight forwarder quotes |
| **5. Unauthorized Spend Risk** | Hard `HTTP 403` blocks `L2-OPERATOR` from releasing `≥ $250,000` POs without `L4-COMMAND` sign-off and `l4Reason`. | `100%` policy compliance enforced by server | `tests/e2e_test.py` RBAC test |

---

## 3. False Positive vs. False Negative Cost Matrix

| Model / Decision | Error Type | Operational Impact | Relative Cost | KRYON Built-in Mitigation |
| --- | --- | --- | --- | --- |
| **`late_classifier`** | **False Positive** (predicts Late, arrives On-Time) | Unnecessary air-freight expedite or slightly early PO buffer; bounded freight delta & extra short-term cash tied up | **Low–Medium** (`1×` reference cost) | `$250K` L4 gate catches large buffers; operator checks What-If before expediting |
| **`late_classifier`** | **False Negative** (predicts On-Time, arrives Late) | Missed safety buffer, emergency rush fee, assembly stall, downstream BOM stoppage across flagship SKUs | **High** (`3×–5×`+ reference cost) | Validation threshold tuned via `5×FN + FP`; Dual-Source Split-PO (`70/30`, `50/50`) |
| **`eoq_regressor`** | **Over-order** | Cash locked in excess inventory (`> 90d` supply), GPU depreciation & storage risk | **Medium** | Excess working-capital alert strip + `OVERRIDE_QTY` stepper + `$250K` L4 gate |
| **`eoq_regressor`** | **Under-order** | Frequent stockouts, duplicate shipping charges, lost assembly output | **High** | Safety-floor datum + BOM blast-radius chip + `GRN_RECEIVED` stock increment |
| **`delay_regressor_v2`** | **Under-predicts delay** | Shipment arrives after safety floor drains | **High** | Decision rule layers vendor `ltVariance` alongside predicted delay |
| **`delay_regressor_v2`** | **Over-predicts delay** | Slightly conservative buffers / carrying cost | **Low–Medium** | Raw predicted delay shown alongside live vendor OTD in `LedgerInspector` |

---

## 4. Illustrative Financial Check (Demo Ledger Fact — Not Enterprise Forecast)

On KRYON's seeded demo ledger, `KRY-5090-FE` (`180 × $1,820.00 = $327,600` base; `$368,550` landed estimate) automatically triggers the **`L4-COMMAND` CapEx Gate** (`≥ $250,000`). Under `+40%` demand / `-10%` OTD / `+7d` lead-time stress, `POST /api/v1/engine/simulate` forecasts `+61` EOQ units (**`+$111,020`** base order exposure) in **`226.0 µs`** without mutating the database — giving directors immediate cost visibility *before* committing capital.

