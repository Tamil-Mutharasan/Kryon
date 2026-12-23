# Solo Ownership Matrix & 7-Week Sprint Plan (G1)

- **Solo Developer:** Tamil Mutharasan D
- **Project:** KRYON — https://github.com/Tamil-Mutharasan/Kryon
- **Challenge Brief:** AI Educator Capstone Challenge Brief v1.2

---

## 1. Solo Ownership Matrix

Because KRYON is built by a single developer, explicit domain ownership ensures full coverage across offline ML, native inference, security, frontend, QA, and documentation.

| Workstream | Owner | Key Repo Paths | Primary Verification Gate |
| --- | --- | --- | --- |
| **ML Data, EDA & Evaluation** | Tamil Mutharasan D | `docs/capstone/G2/*`, `docs/capstone/G3/holdout_evaluation_and_explainability.md` | Strict no-leakage train/val/test split, naive baselines, cost-matched metrics |
| **Native Rust Inference Integration** | Tamil Mutharasan D | `kryon_rust_models/{eoq_regressor,delay_regressor_v2,late_classifier}.dll`, `backend/engine.py` | Zero Python ML deps in `backend/.venv`, finite outputs, DataCo calibration & clamping |
| **Backend API, Auth, RBAC & Persistence** | Tamil Mutharasan D | `backend/app.py`, `backend/storage.py`, `backend/models.py`, `backend/requirements.txt` | AES-256-GCM `KRY1` envelopes, PBKDF2-SHA256, `$250K` `L4-COMMAND` RBAC, `If-Match` / `Idempotency-Key` |
| **Frontend Command Console & UX** | Tamil Mutharasan D | `src/pages/*`, `src/components/*`, `src/services/kryonApi.ts`, `src/context/KryonContext.tsx` | `npm run build` (`tsc -b && vite build`), live WS sync, responsive layout, Obsidian/Parchment themes |
| **QA, Benchmarking & Testing** | Tamil Mutharasan D | `tests/e2e_test.py`, `py_compile`, live LAN/WS probes, DLL parity audit | End-to-end API/RBAC/persistence pass + zero console errors |
| **Documentation, Demo & Pitch** | Tamil Mutharasan D | `README.md`, `MODEL_CARD.md`, `about/*`, `docs/capstone/*`, `recordings/kryon-a-z-walkthrough/kryon_az_walkthrough_1080p60.mp4` | Clean-clone reproducibility, accurate citations, zero fabricated metrics |

---

## 2. Week 1–7 Sprint Plan

Aligned with AI Educator Capstone Challenge Brief v1.2 checkpoints: **G1 (W2)**, **G2 (W4)**, **Peer Review (W5)**, **Ship / MVP (W6)**, and **Live Demo / Pitch (W7)**.

| Week | Milestone | Focus & Deliverables | Exit Criteria |
| --- | --- | --- | --- |
| **Week 1** | Discovery & Architecture | Frame procurement problem, select DataCo dataset, design Robyn + `msgspec` + `redb` + React architecture, define 3-model contracts (`6` and `12` `f64` features) and `$250K` L4 CapEx rule. | Architecture blueprint locked; API schemas defined in `backend/models.py` and `src/types/kryon.ts`. |
| **Week 2** | **G1 — Kickoff & Problem Sign-off** *(10 marks)* | Finalize `G1/README.md`, `project_charter.md`, `solo_roles_and_sprint_plan.md`, and `task_board.md`; set KPI baselines/targets, cost-matched metric definitions, and DataCo licence verification flags. | G1 docs signed off; scope boundary and out-of-scope rules frozen. |
| **Week 3** | Core Build & Data Pipeline | Build React UI console (`Login`, `Dashboard`, `Ledger`, `Logistics`, `Suppliers`, `Settings`), Robyn backend, encrypted `redb` persistence (`KRY1`), PBKDF2-SHA256 auth, and live WebSocket telemetry. | Live frontend↔backend CRUD works over REST + WebSockets; zero mock fallbacks. |
| **Week 4** | **G2 — Mid-project Review** *(30 marks)* | Complete DataCo EDA & data quality report, validation strategy, baseline comparison tables across all 3 tasks (marking unrun offline checks `PENDING_RUN`), and log unannounced W4 client change request in `change_request_log.md`. | All G2 docs ready for review; W4 change request scoped and re-planned. |
| **Week 5** | **Peer Review & Hardening** | Conduct peer review of another team's repo + receive incoming review on KRYON; record findings in `docs/capstone/G3/peer_review_notes.md`; harden RBAC (`403` for `L2-OPERATOR` at `≥ $250K`), DataCo clamping, `StrictMode` WS cleanup, and responsive/LAN layouts. | All High/Critical peer-review items resolved; `tests/e2e_test.py` passes cleanly. |
| **Week 6** | **Ship / MVP & G3 Docs** | Verify portable `-O2` Rust DLL deployment (`4.29 MB`, zero Python ML deps), run full audit & `npm run build`, finalize all G3 docs (`holdout_evaluation_and_explainability.md`, `business_impact_quantification.md`, `model_card.md`, `final_report.md`, `reproducibility_and_live_mvp.md`). | Clean-clone reproducible MVP verified; `recordings/kryon-a-z-walkthrough/kryon_az_walkthrough_1080p60.mp4` (`1920×1080`, `60 fps`) linked in `README.md`. |
| **Week 7** | **Live Demo / Pitch** *(G3: 60 marks w/ W6)* | Rehearse 5-minute executive pitch (`pitch_5min_script.md`), run live demo flow (`/api/v1/engine/simulate` + `$250K` L4 CapEx gate), and prepare individual code walkthrough using `code_qa_prep.md`. | Confident 5-minute business-focused demo + code Q&A readiness. |

---

## 3. Solo-Team Mentor Sign-off Note

- **Team Structure:** **Solo team** — Tamil Mutharasan D (`100%` of design, ML integration, backend/Rust inference binding, frontend UI, QA, and documentation commits).
- **Balanced Git Commits Criterion:** Because there is only one contributor, multi-author commit balance does not apply; commit history should instead demonstrate steady, incremental progress across all layers (UI, backend/security, Rust inference integration, tests, and capstone documentation).
- **Peer Review Criterion (Week 5):** To satisfy peer review as a solo developer, Tamil Mutharasan D will (a) review another team's repository and (b) request an external/peer review of KRYON, logging both incoming feedback and pre-ship fixes in [`docs/capstone/G3/peer_review_notes.md`](../G3/peer_review_notes.md).
- **Mentor Sign-off:** `[PENDING_MENTOR_SIGN_OFF]` — *Name / Date*

---

## 4. Solo Risk Mitigations

- **Single point of failure (time):** Keep production runtime strictly decoupled from offline training so runtime demos stay stable even while offline G2/G3 evaluations are re-run.
- **Unannounced Week 4 change request:** `backend/engine.py` isolates calibration/rules from HTTP routing and `redb` schemas, and `docs/capstone/G2/change_request_log.md` structures impact sizing and diffs.
- **Metric honesty risk:** Never hand-enter estimated ML scores. Unrun offline checks stay explicitly tagged `PENDING_RUN` until populated from actual offline training/evaluation runs.

