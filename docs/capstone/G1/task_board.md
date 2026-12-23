# KRYON Capstone Task Board (G1)

Standalone, stand-up-ready Kanban board aligned with shipped repository features and remaining G2/G3 execution items.

- **Owner:** Tamil Mutharasan D (solo track)
- **Repository:** https://github.com/Tamil-Mutharasan/Kryon
- **Last Synced Against Repo:** `2026-12-23`

---

## Backlog

| ID | Task | Milestone | Notes |
| --- | --- | :---: | --- |
| `G2-DATA-02` | Confirm exact licence wording on DataCo Kaggle page and replace `[PENDING_VERIFY]` flags | G2 | Check Kaggle dataset page before public redistribution |
| `G2-CR-01` | Log and execute the unannounced Week 4 client change request | G2 | Record inside `docs/capstone/G2/change_request_log.md` |
| `G3-REV-01` | Review another team's repo + capture incoming KRYON peer review & fixes | G3 | Record inside `docs/capstone/G3/peer_review_notes.md` |
| `G3-BIZ-01` | Plug confirmed pilot freight/stockout/holding-cost rates into value formula | G3 | Update `docs/capstone/G3/business_impact_quantification.md` |
| `G3-URL-01` | Deploy public MVP (optional/if required) and replace `PENDING_URL` slot | G3 | Update `docs/capstone/G3/reproducibility_and_live_mvp.md` |
| `G3-DRILL-01` | Time-box 5-minute pitch rehearsal with live `/api/v1/engine/simulate` + `$250K` L4 gate | G3 | Use `docs/capstone/G3/pitch_5min_script.md` & `code_qa_prep.md` |
| `OPS-FUT-01` | *(Post-capstone)* Build Linux `.so` variants of the 3 Rust models for container/VPS hosting | Post | Keep identical C export signatures |
| `OPS-FUT-02` | *(Post-capstone)* Scheduled offline retraining to refresh `CAT_OTD_MAP` / `REGION_OTD_MAP` | Post | Keep production `backend/.venv` zero-ML-dep |

---

## In Progress

| ID | Task | Milestone | Notes |
| --- | --- | :---: | --- |
| `G2-RUN-01` | Populate offline EDA, validation baselines, hold-out metrics, feature importances & fairness slices from external offline training environment | G2 / G3 | Replace `PENDING_RUN` cells across G2 & G3 docs using actual training-script output |
| `G1-SIGN-01` | Obtain mentor sign-off on solo-team status note (commits & peer review) | G1 | Update `[PENDING_MENTOR_SIGN_OFF]` in `solo_roles_and_sprint_plan.md` |
| `G3-SUB-01` | Run final clean-clone smoke check before submission | G3 | Follow `docs/capstone/G3/reproducibility_and_live_mvp.md` |

---

## Blocked

| ID | Blocker | Impact | Unblock Action |
| --- | --- | --- | --- |
| `G2-METRICS-01` | `DataCoSupplyChainDataset.csv` and Python ML packages (`pandas`, `numpy`, `scikit-learn`) are intentionally absent from this zero-ML-dep deployment repo | Offline `PENDING_RUN` cells remain unfilled until run externally | Run evaluation in a separate offline ML environment (never inside `backend/.venv`) and paste real outputs |

---

## Done

| ID | Completed Deliverable | Milestone | Verified Evidence |
| --- | --- | :---: | --- |
| `G1-DOC-01` | `G1/README.md`, `project_charter.md`, `solo_roles_and_sprint_plan.md`, `task_board.md` | G1 | Present in `docs/capstone/G1/` |
| `G2-DOC-01` | `G2/README.md`, `eda_data_quality_report.md`, `validation_strategy.md`, `baseline_comparison.md`, `change_request_log.md` | G2 | Present in `docs/capstone/G2/` |
| `G3-DOC-01` | All 8 G3 docs (`README.md`, holdout/explainability, business impact, model card, final report, pitch script, code Q&A, peer review, reproducibility) | G3 | Present in `docs/capstone/G3/` |
| `MVP-FE-01` | React 19 + TypeScript + Vite 6 + Tailwind CSS 4 console (`Login`, `Dashboard`, `Ledger`, `Logistics`, `Suppliers`, `Settings`) | MVP | `npm run build` (`tsc -b && vite build`) exit `0` |
| `MVP-BE-01` | Robyn `0.88.0` + `msgspec` `0.23.0` server (`31` REST/WS routes), `/ws/telemetry`, `5s` poll fallback, `Idempotency-Key`, `If-Match` `409` | MVP | `py_compile` exit `0` + live probes |
| `MVP-SEC-01` | AES-256-GCM (`KRY1`) encryption on `redb` `0.6.0` (`119` envelopes, `0` plaintext leaks), salted `PBKDF2-HMAC-SHA256` (`200k` iters), `/api/v1/auth/register` | MVP | Security & audit suite passed |
| `MVP-RBAC-01` | Hard server-side `$250,000` CapEx approval gate (`401` unauth, `403` `L2-OPERATOR`, `422` missing `l4Reason`, `200` `L4-COMMAND`) | MVP | Verified on single & bulk PO actions |
| `MVP-ML-01` | 3 portable `-O2` native Rust DLLs (`4.29 MB` total) bound via stdlib `ctypes.CDLL` in `backend/engine.py`; zero Python ML deps in `backend/.venv` | MVP | `24/24` final audit checks passed |
| `MVP-SIM-01` | Read-only What-If Disruption Simulator (`POST /api/v1/engine/simulate`) inside `LedgerInspector.tsx` (`~158.9–226.0 µs`, zero DB mutation) | MVP | Live smoke verified (`seq` unchanged) |
| `MVP-OPS-01` | PO state machine (`DRAFT→ISSUED→IN_TRANSIT→GRN_RECEIVED→MATCHED_3WAY`), atomic `GRN_RECEIVED` stock increment, dual-source split-PO, BOM blast-radius, undo, audit log, CSV/JSON exports | MVP | `tests/e2e_test.py` |
| `MVP-LAN-01` | Same-Wi-Fi LAN hosting (`0.0.0.0`, dynamic host resolution in `src/services/kryonApi.ts`) + responsive mobile/tablet/desktop alignment | MVP | `localhost` & LAN HTTP/WS verified |
| `MVP-DEMO-01` | Full `1920 × 1080` `60 fps` A–Z walkthrough video with audio (`recordings/kryon-a-z-walkthrough/kryon_az_walkthrough_1080p60.mp4`, `92.98 MiB`) linked in `README.md` | G3 | Verified `ffprobe` + uncropped frames + audio |

