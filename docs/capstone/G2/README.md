# G2 — Mid-project Review (Week 4 | 30 Marks)

- **Project:** KRYON — Autonomous Silicon & PC Hardware Procurement Command Console
- **Repository:** https://github.com/Tamil-Mutharasan/Kryon
- **Solo Developer:** Tamil Mutharasan D
- **Challenge Brief:** AI Educator Capstone Challenge Brief v1.2 (solo track)

---

## Review Summary

G2 documents the DataCo dataset quality audit, strict zero-leakage validation strategy, baseline vs. ML model comparison tables across **all 3 procurement tasks**, and the template for logging the unannounced Week 4 client change request:

- **Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`180,519` rows; licence marked `[PENDING_VERIFY]`).
- **Leakage Control:** Chronological temporal split (`70 / 15 / 15`) recommended by default; post-outcome columns dropped; `OrdinalEncoder` and OTD target encodings fitted strictly on the training split only.
- **Metrics Honesty:** Raw DataCo CSV and offline Python ML libraries are intentionally excluded from this production deployment repository, so unrun validation/test cells are explicitly marked **`PENDING_RUN`**. Embedded constants already shipped in `backend/engine.py` are clearly separated as deployed reference values.

---

## Deliverables Index

| File | Description |
| --- | --- |
| [eda_data_quality_report.md](eda_data_quality_report.md) | DataCo source & licence verification flag, missing values/duplicates/outliers, confirmed trailing-space quirks, leakage columns dropped, and feature engineering |
| [validation_strategy.md](validation_strategy.md) | Temporal vs. random split rationale, strict train/val/hold-out separation, leakage checklist, and metric-to-business-cost mapping |
| [baseline_comparison.md](baseline_comparison.md) | Structured naive baseline vs. 2+ ML model comparison tables across all 3 tasks (`eoq_regressor`, `delay_regressor_v2`, `late_classifier`) |
| [change_request_log.md](change_request_log.md) | Template for the unannounced Week 4 client change request (impact sizing, re-plan, diff log) |

