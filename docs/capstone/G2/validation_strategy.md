# G2 — Validation Strategy & Leakage Prevention

- **Milestone:** G2 — Mid-project Review (Week 4 | 30 marks)
- **Project:** KRYON — Solo Developer: Tamil Mutharasan D

---

## 1. Split Strategy Justification (Time-Based vs. Random)

Because DataCo includes order timestamps (`order date (DateOrders)`), the recommended evaluation protocol is a **chronological (time-based) 70 / 15 / 15 split**:

| Split | Share | Purpose |
| --- | :---: | --- |
| **Train** | `70%` | Fit `OrdinalEncoder`, compute `cat_otd` / `region_otd` / `global_otd_mean`, fit all candidate models |
| **Validation** | `15%` | Select winning model per task and tune cost-weighted classification threshold (`FN:FP` sweep) |
| **Hold-out Test** | `15%` | **Untouched until G3 final evaluation**; never used for tuning, feature selection, or target encoding |

**Why time-based beats random shuffling:**
- Real procurement forecasts **future** orders from **past** performance. Random shuffling lets orders from the same week or disruption event sit in both train and test, overstating generalization.
- Root `MODEL_CARD.md` notes a `144,415 / 36,104` (`80/20`) split from the original external training run; confirming whether that original split was random or temporal (and its seed) remains `[PENDING_VERIFY]`.

---

## 2. Strict Train / Validation / Hold-out Separation & Leakage Checklist

- [ ] Drop all post-outcome columns (`Days for shipping (real)`, `Delivery Status`, `Late_delivery_risk`, `shipping date (DateOrders)`, `Order Status`, profit/sales post-order fields) before constructing feature matrices.
- [ ] Perform train / validation / hold-out split **before** fitting any encoder or computing target statistics.
- [ ] Compute `cat_otd_map`, `region_otd_map`, and `global_otd_mean` **exclusively on the training split**.
- [ ] Fit `OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1.0)` **exclusively on the training split**.
- [ ] Sweep the cost-weighted decision threshold (`5×FN + FP`) **exclusively on the validation split**.
- [ ] Evaluate the **untouched hold-out test split once** for G3 final reporting.
- [x] Runtime scalers/clamping in `backend/engine.py` are fixed deterministic constants — zero test-time fitting or peeking.
- [ ] `[PENDING_VERIFY]` Confirm exact split logic and CV seed in the external offline training script that produced the 3 shipped Rust DLLs.

---

## 3. Metric-to-Business-Cost Mapping

| Model | Evaluation Metrics | Business Cost Driver | Operational Guardrail / Rule |
| --- | --- | --- | --- |
| **`eoq_regressor.dll`** | **MAE (units)**, **RMSE (units)**, $R^2$ | Over-order traps working capital (`> 90d` supply); under-order triggers repeated stockouts & rush freight. | Hard `$250,000` `L4-COMMAND` CapEx gate blocks oversized POs from `L2-OPERATOR` (`HTTP 403`). |
| **`delay_regressor_v2.dll`** | **MAE (days)**, **RMSE (days)**, $R^2$ | Each unpredicted delay day risks line-down assembly stops; RMSE penalizes severe tail errors. | Rule layer pairs `predictedDelayDays` with vendor `ltVariance` so known vendor slip is never masked. |
| **`late_classifier.dll`** | **ROC-AUC**, **PR-AUC**, **Precision**, **Recall**, **F1**, **Confusion Matrix**, **Weighted Cost** | **FN** (missed late shipment) → line-down/stockout penalty; **FP** (false alarm) → bounded air-freight expedite or early buffer. | UI bands: `LOW < 35%`, `MEDIUM 35–65%`, `HIGH > 65%`; tune threshold to minimize `5×FN + FP` (configurable). |

---

## 4. Candidate Models Compared on Identical Validation Splits

- **Regression (`eoq_regressor` & `delay_regressor_v2`):** `naive_mean`, `naive_median`, `ridge` (scaled linear), `rf_25_d8` (matches shipped Rust RF family), `hist_gbr`
- **Classification (`late_classifier`):** `naive_majority`, `naive_stratified`, `logistic_regression` (scaled linear), `rf_clf_50_d12` (matches shipped Rust RF family), `hist_gbc`

