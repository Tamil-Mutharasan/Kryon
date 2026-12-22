# 01 — Problem Definition & KPIs (Criterion 1)

## Named User & Decision

- **Primary Users:**
  - **Procurement Operator (`L2-OPERATOR`):** Reviews SKU stock/burn rates, runs What-If disruption simulations, stages purchase orders, configures `70/30` dual-source splits, and receives inbound goods (`GRN_RECEIVED`).
  - **Supply Chain Director (`L4-COMMAND`):** Reviews high-value CapEx orders (`≥ $250,000`), approves or rejects L4 releases with a documented reason code (`l4Reason`), and monitors supplier concentration risk.
- **Core Business Decision:**
  1. How many units to order for each hardware SKU (`recommendedEoq` vs staged `batchQty`).
  2. Which SKUs/corridors need air-freight expediting or rerouting based on delay and late-delivery risk.
  3. Whether a PO `≥ $250,000` should pass the L4 CapEx approval gate.

## Baseline vs. Numeric KPI Targets

| KPI | Baseline (Pre-Rust / Unassisted) | Target | Current Status |
| --- | --- | --- | --- |
| 1-row DLL inference latency | `13,535–13,564 µs` (`sklearn` joblib overhead) | `< 10 µs` | **Met:** `0.264–0.975 µs` (`-O2` DLL) |
| Live `/api/v1/engine/infer` latency | `5,134.7 µs` | `< 1,000 µs` | **Met:** `195.0–197.8 µs` |
| Live `/api/v1/engine/simulate` latency | `11,620 µs` | `< 1,000 µs` | **Met:** `158.9–226.0 µs` (`73x` on initial refactor) |
| Live `/api/v1/engine/health` P99 | `23,565 µs` | `< 1,000 µs` | **Met:** `408–428 µs` |
| Runtime Python ML dependencies | `scikit-learn`, `joblib`, `numpy`, etc. | `0` ML packages | **Met:** 4 packages only (`robyn`, `msgspec`, `redb`, `cryptography`) |
| `eoq_regressor` accuracy | `[TODO: paste naive baseline MAE/R²]` | R² `≥ 0.95` | **Met on DataCo test split:** R² `0.9996`, MAE `0.0608` |
| `delay_regressor_v2` MAE | `[TODO: paste naive mean/median MAE]` | `< 1.0` day | **Met on DataCo test split:** MAE `0.9833` days |
| `late_classifier` ROC-AUC | `0.50` (random chance) | `≥ 0.75` | **Met on DataCo test split:** ROC-AUC `0.7926` |
| `late_classifier` Recall (Late class `1`) | `[TODO: paste baseline recall]` | `[TODO: set target, e.g. ≥ 0.70]` | `[TODO: paste test recall from training script]` |
| Stockout avoidance / expedited spend | `[TODO: paste manual baseline %]` | `[TODO: set pilot target]` | Simulated in What-If & EOQ policy tools |

## Scope Boundaries

### In Scope
- Encrypted single-node operational console (`redb` + AES-256-GCM) with real-time WebSocket updates.
- 3 DataCo-trained ML models compiled to portable `-O2` Rust DLLs (`eoq_regressor`, `delay_regressor_v2`, `late_classifier`).
- RBAC enforcement for the `$250,000` L4 approval gate, `Idempotency-Key` replay, `If-Match` optimistic locking, BOM blast-radius, dual-source Split-PO, and CSV/JSON exports.

### Out of Scope
- Live ERP/EDI connectors (SAP, NetSuite, Odoo).
- Multi-region active-active database replication or SSO/SAML/MFA.
- Fully automated PO release without human approval.
- Direct training inside the production runtime (`backend/.venv` stays ML-dependency-free).
