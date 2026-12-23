# G3 — Week 5 Peer Code Review Notes

- **Milestone:** Week 5 Peer Review (feeding into G3 Final Delivery)
- **Solo Developer:** Tamil Mutharasan D
- **Note:** Complete both sections below during Week 5 — never fabricate reviewer names or findings.

---

## Part A — Outgoing Review (Reviewing Another Team's Repository)

| Field | Entry |
| --- | --- |
| **Reviewed Repo / Team** | `[PENDING_W5]` |
| **Reviewer** | Tamil Mutharasan D |
| **Review Date** | `[PENDING_W5]` |
| **PR / Commit Reviewed** | `[PENDING_W5]` |

| # | Area (ML / Backend / Security / UI / Docs) | Severity | Observation & Actionable Suggestion |
| :---: | --- | :---: | --- |
| 1 | `[area]` | `[High/Med/Low]` | `[specific file:line + constructive fix]` |
| 2 | `[area]` | `[High/Med/Low]` | `[specific file:line + constructive fix]` |
| 3 | `[area]` | `[High/Med/Low]` | `[specific file:line + constructive fix]` |

---

## Part B — Incoming Review on KRYON & Pre-Ship Fixes

| Field | Entry |
| --- | --- |
| **Reviewer(s)** | `[PENDING_W5]` |
| **Review Date** | `[PENDING_W5]` |
| **Repo Commit Reviewed** | `[PENDING_W5]` |

| # | File / Layer | Severity | Issue Raised | Pre-Ship Fix Applied | Verification |
| :---: | --- | :---: | --- | --- | --- |
| 1 | `[path]` | `[High/Med/Low]` | `[issue]` | `[fix / commit]` | `[PASS/OPEN]` |
| 2 | `[path]` | `[High/Med/Low]` | `[issue]` | `[fix / commit]` | `[PASS/OPEN]` |
| 3 | `[path]` | `[High/Med/Low]` | `[issue]` | `[fix / commit]` | `[PASS/OPEN]` |

---

## Self-Audit Fixes Already Completed Ahead of Ship (Repo-Verified)

- **L4 CapEx RBAC enforcement (`backend/app.py`, `backend/engine.py`):** Fixed authorization gap so `APPROVE_PO ≥ $250,000` strictly enforces `L4-COMMAND` (`403` for `L2-OPERATOR`, `401` unauth, `422` missing `l4Reason`), and aligned `triggersL4Gate` to `>= 250_000.0`.
- **Extreme input clamping (`backend/engine.py`):** Clamped `burn_scale` `[1.0, 60.0]` and `lt_scale` `[1.0, 35.0]` to prevent unbounded EOQ / `NaN` outputs.
- **StrictMode WebSocket teardown (`src/services/kryonApi.ts`):** Deferred close until `onopen` when still `CONNECTING` to eliminate dev console warnings.
- **Duplicate Saved Views block (`src/pages/LedgerPage.tsx`):** Removed duplicate JSX accidentally nested inside category depth header.

