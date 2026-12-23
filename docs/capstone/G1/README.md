# G1 — Kickoff & Problem Sign-off (Week 2 | 10 Marks)

- **Project:** KRYON — Autonomous Silicon & PC Hardware Procurement Command Console
- **Repository:** https://github.com/Tamil-Mutharasan/Kryon
- **Solo Developer:** Tamil Mutharasan D
- **Challenge Brief:** AI Educator Capstone Challenge Brief v1.2 (solo track)

---

## Sign-off Summary

G1 locks the problem statement, named users, decision boundaries, cost-matched evaluation metrics, and 7-week solo execution plan before deeper modeling and hardening:

- **Users:** Procurement Managers (`L2-OPERATOR`, strictly `< $250,000`) and Supply Chain Directors (`L4-COMMAND`, unlimited CapEx approval gate).
- **Decisions Supported:** EOQ order sizing (`eoq_regressor.dll`), delivery delay forecasting (`delay_regressor_v2.dll`), late-delivery risk scoring (`late_classifier.dll`), and hard `$250,000` CapEx approval gating.
- **Metrics Chosen:** MAE/RMSE (regression) and Precision/Recall/F1/ROC-AUC/cost-weighted threshold (classification) — never accuracy alone.
- **Scope Discipline:** Production runtime (`backend/.venv`) stays strictly zero-Python-ML-dependency (`robyn`, `msgspec`, `redb`, `cryptography` only).

---

## Deliverables Index

| File | Description |
| --- | --- |
| [project_charter.md](project_charter.md) | Named personas, exact decisions supported, scope boundary, business KPIs (assumption targets clearly marked), cost-matched metrics, and DataCo access summary |
| [solo_roles_and_sprint_plan.md](solo_roles_and_sprint_plan.md) | Solo ownership matrix, Week 1–7 sprint plan (W2 G1, W4 G2, W5 Peer Review, W6 Ship/MVP, W7 Live Demo/Pitch), and mentor sign-off note for solo-team criteria |
| [task_board.md](task_board.md) | Standalone stand-up-ready Kanban board (`Backlog`, `In Progress`, `Blocked`, `Done`) aligned with shipped KRYON features and remaining G2/G3 work |

