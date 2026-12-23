# KRYON — Project Charter (G1: Kickoff & Problem Sign-off)

- **Project:** KRYON — Autonomous Silicon & PC Hardware Procurement Command Console
- **Repository:** https://github.com/Tamil-Mutharasan/Kryon
- **Team / Solo Owner:** Tamil Mutharasan D
- **Milestone:** G1 — Kickoff & Problem Sign-off (Week 2 | 10 marks)
- **Challenge Brief:** AI Educator Capstone Challenge Brief v1.2 (solo track)

---

## 1. Problem Statement

Hardware and silicon procurement teams manage high-unit-cost components (GPUs, CoWoS interposer wafers, GDDR7/HBM3E memory, substrates, cooling assemblies, and power hardware) across long global lead times (`7–24+` days) and multi-tier suppliers. Making replenishment decisions from static spreadsheets creates three recurring failure modes:

1. **Reactive ordering:** Critical SKUs drop below safety floor before purchase orders (POs) are raised, halting downstream finished-SKU assembly.
2. **Unquantified delay risk:** Late shipments and vendor OTD slips are spotted after ETAs slip, forcing expensive air-freight expedites.
3. **Unchecked high-value approvals:** Large POs can be committed without consistent CapEx guardrails, audit trails, or dual-source risk visibility.

KRYON replaces ad-hoc procurement triage with a fast, encrypted web console backed by 3 native compiled Rust inference binaries (`eoq_regressor.dll`, `delay_regressor_v2.dll`, `late_classifier.dll`) and strict `$250,000` role-based approval controls.

---

## 2. Named Users & Personas

| Persona | Role ID in KRYON | Seeded Demo Account | Primary Needs | Approval Authority |
| --- | --- | --- | --- | --- |
| **Procurement Manager / Supply Chain Ops** | `L2-OPERATOR` | `buyer@kryon.sys` (Marcus Chen, `OP-07`) | Triage critical SKUs, review ML EOQ & delay predictions, run What-If disruption simulations, stage POs, adjust stock, reroute delayed shipments, manage dual-source splits | Strictly `< $250,000` (`HTTP 403` at `≥ $250,000`) |
| **Supply Chain Director / Executive Approver** | `L4-COMMAND` | `operator@kryon.sys` (Elena Rostova, `OP-04`) | Approve or reject `≥ $250,000` CapEx POs with mandatory `l4Reason`, audit operator activity, monitor supplier concentration & working-capital exposure | Unlimited (satisfies `$250,000` L4 gate) |

*(Self-registered accounts created via `/login` → `POST /api/v1/auth/register` default to `L2-OPERATOR` with `maxApprovalUsd: 250000`.)*

---

## 3. Exact Decisions Supported

1. **EOQ Order Quantity Sizing (`eoq_regressor.dll`, `6 × f64` features):** Recommends calibrated replenishment quantity (`recommendedEoq`, minimum `20` units) using `stock_ratio`, `daily_burn`, `lead_time_days`, `lt_variance_days`, `supplier_otd`, and `unit_cost`.
2. **Delivery Delay Estimation (`delay_regressor_v2.dll`, `12 × f64` features):** Predicts expected shipping delay in days (`predictedDelayDays`) to surface early ETA slippage alongside known vendor lead-time variance.
3. **Late-Delivery Risk Classification (`late_classifier.dll`, `12 × f64` features):** Scores probability of late delivery (`lateRiskPct`, banded as `LOW < 35%`, `MEDIUM 35–65%`, `HIGH > 65%`) to prioritize expedites and dual-source splits.
4. **`$250,000` CapEx Approval Gating (deterministic RBAC rule):** Any PO approval where `batchQty × unitCost ≥ $250,000` is blocked server-side for `L2-OPERATOR` (`HTTP 403`), requires a valid `L4-COMMAND` session (`401` if unauthenticated), and requires a structured `l4Reason` code (`422` if omitted).
5. **What-If Disruption Simulation (`POST /api/v1/engine/simulate`):** Stress-tests any SKU across demand spike (`-30%` to `+100%`), supplier OTD drop (`0%` to `25%`), and added lead time (`0` to `30` days) read-only without mutating `redb`.

---

## 4. Scope Boundary

### In Scope
- Full-stack KRYON web MVP: React 19 + TypeScript + Vite 6 + Tailwind CSS 4 frontend (`Login`, `Dashboard`, `Ledger`, `Logistics`, `Suppliers`, `Settings`).
- Backend REST + WebSocket service: Python 3.12 + Robyn `0.88.0` + `msgspec` `0.23.0` + encrypted `redb` `0.6.0` (`AES-256-GCM` `KRY1` envelopes).
- Salted `PBKDF2-HMAC-SHA256` (`200,000` iterations) authentication, Bearer session revocation, and server-side RBAC.
- Native Rust `-O2` DLL inference loaded via stdlib `ctypes.CDLL` with zero Python ML dependencies in `backend/.venv`.
- PO lifecycle state machine (`NONE → DRAFT / PENDING_L4 → ISSUED → IN_TRANSIT → GRN_RECEIVED → MATCHED_3WAY`), double-receipt guard, dual-source split-PO, BOM blast-radius links, immutable bounded audit log, 10-step undo, and CSV/JSON exports.
- Automated API + RBAC + persistence verification (`tests/e2e_test.py`).
- Capstone documentation covering G1, G2, and G3 under `docs/capstone/`.

### Out of Scope
- Live ERP/SAP/NetSuite EDI connectors or automated bank payment execution.
- Fully autonomous PO release without human approval (especially `≥ $250,000`).
- Online auto-retraining from live `redb` transactions (retraining stays offline).
- LLM/RAG chatbot features (explicitly excluded to keep runtime minimal and deterministic).
- Python ML runtime packages (`scikit-learn`, `numpy`, `scipy`, `pandas`, `joblib`) inside production `backend/.venv`.
- Public cloud multi-tenant SaaS billing or SSO/SAML integration.

---

## 5. Business KPIs (Baseline vs. Targets)

> **Important Note:** Targets marked *(assumption pending G2/pilot measurement)* are planning targets, **not** measured enterprise savings. Verified runtime engineering metrics come directly from repository benchmarks (`about/architecture/02-native-rust-inference.md`).

| KPI | Baseline | Numeric Target | Status / Evidence Source |
| --- | --- | --- | --- |
| **Inference P99 latency (`/api/v1/engine/health`)** | `23,565 µs` (Python RF baseline) | `< 1,000 µs` | **Verified:** `408 µs` (`428 µs` final audit) |
| **What-If simulation latency (`/api/v1/engine/simulate`)** | `11,620 µs` (Python RF baseline) | `< 500 µs` | **Verified:** `158.9 µs` (`226.0 µs` final audit) |
| **Production Python ML dependencies** | `5+` (`sklearn`, `joblib`, `numpy`, `scipy`, `pandas`) | `0` ML packages | **Verified:** 4 packages only in `backend/requirements.txt` |
| **Native model binary footprint** | `5.40 MB` (`.joblib`) | `< 5.0 MB` | **Verified:** `4.29 MB` (`-O2` Rust DLLs) |
| **Unauthorized `≥ $250K` PO approval rate** | Manual / unenforced | `0%` | **Verified:** Hard `403`/`401`/`422` RBAC enforcement |
| **Operator triage time per critical SKU** | `PENDING_RUN` *(assumption: ~10–15 min manual spreadsheet)* | `< 2 min` end-to-end | Assumption pending G2/pilot timing study |
| **Stockout days on critical hardware SKUs** | `PENDING_RUN` *(pending enterprise ERP baseline)* | `-15%` to `-25%` QoQ | Assumption pending G2/pilot measurement |
| **Excess working capital (`> 90d` supply / `> 1.5× RPT`)** | `PENDING_RUN` *(live demo ledger displays trapped $)* | `-10%` to `-15%` QoQ | Assumption pending G2/pilot measurement |
| **Late-delivery SLA misses caught before arrival** | `PENDING_RUN` *(anchored to G2 majority baseline)* | Improve recall vs. naive baseline at cost-tuned threshold | Evaluated offline in G2/G3 |

---

## 6. Cost-Matched Evaluation Metrics (All 3 ML Tasks)

Accuracy alone is rejected for supply-chain risk because missing a late shipment (False Negative) halts assembly lines, while a false alarm (False Positive) causes a bounded expedite/buffer cost.

| Task / Model | Primary Metrics | Secondary / Cost-Matched Check | Why This Metric Matches Business Cost |
| --- | --- | --- | --- |
| **`eoq_regressor.dll`** (Regression) | **MAE**, **RMSE** | $R^2$, residual quantiles, comparison vs. mean/median baseline | Linear unit error (MAE) tracks average over/under-order units; RMSE penalizes extreme errors that trigger major stockouts or excess capital lockup. |
| **`delay_regressor_v2.dll`** (Regression) | **MAE (days)**, **RMSE (days)** | $R^2$, under-prediction tail error, comparison vs. mean/median baseline | Directly expressed in days of schedule slip; under-predicting large delays drives line-down costs. |
| **`late_classifier.dll`** (Binary Classification) | **Precision**, **Recall**, **F1**, **ROC-AUC** | **Cost-weighted threshold sweep** (`FN:FP = 5:1` / `3:1` line-down vs. expedite delta) + PR-AUC + Confusion Matrix | Separates costly missed late shipments (FN) from cheaper false-alarm expedites (FP); accuracy alone is misleading under class imbalance. |

---

## 7. DataCo Data Access Summary

- **Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`DataCoSupplyChainDataset.csv`, `180,519` rows)
- **Author / Source:** Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis
- **Presence in Repo:** Raw CSV is **not** committed to this repository to keep deployment lean and avoid redistributing third-party data.
- **Licence Verification Flag:** `[PENDING_VERIFY]` — verify exact licence wording on Kaggle before public redistribution or commercial use.
- **Privacy Posture:** Public anonymized supply-chain benchmark dataset; no real customer PII or proprietary enterprise contracts enter ML feature vectors.
- **Runtime Seed Data:** The live app seeds 20 synthetic PC hardware SKUs, 10 hubs, 10 shipments, 8 suppliers, and 2 demo accounts into AES-256-GCM encrypted `backend/data/kryon.redb` on first boot (demo/evaluation only; rotate credentials before public deployment).

