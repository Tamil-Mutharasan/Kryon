# G3 — 5-Minute Executive Pitch Script & Live Demo Flow

- **Presenter:** Tamil Mutharasan D (solo developer)
- **Target Duration:** `5:00` (strictly business outcomes, recommendations, live proof, and error costs — **not** just ML scores)

---

## Minute-by-Minute Script

### `[0:00 – 0:45]` 1. The Business Problem (No Jargon)
> *"When a $1,820 GPU or a CoWoS silicon wafer hits a supplier bottleneck, procurement teams don't lose money because they lack spreadsheets — they lose money because they find out **too late**, order **too little**, or approve a **$327,000 purchase order** without checking downstream impact.*
>
> *I built **KRYON** to give Procurement Managers and Supply Chain Directors one fast, encrypted command console that answers three daily questions before cash leaves the bank: **How much should we order? Will it arrive late? And who is allowed to sign off?***"

### `[0:45 – 1:45]` 2. Live Recommendation & Walkthrough Demo
*(Open KRYON at `http://localhost:5173/` — already authenticated as `L4-COMMAND` or start at `/login` briefly to show blank non-autofilled auth.)*

1. **Overview (`/dashboard`, 15s):** Point out the live `WS · JUST NOW` sync badge, on-hand inventory valuation, **Working Capital & Excess Stock** strip (`> 90d` supply), and red **Priority Anomaly Feed**.
2. **Ledger & PO Inspector (`/ledger`, 20s):** Click **`KRY-5090-FE`** (`GeForce RTX 5090 32GB GDDR7`, `180 × $1,820 = $327,600` base / `$368,550` landed). Highlight:
   - Live PO lifecycle (`PO-2026-1831`: `DRAFT → ISSUED → IN_TRANSIT → GRN_RECEIVED → MATCHED_3WAY`)
   - **Dependency Blast-Radius** (upstream components at risk)
   - **Dual-Source Split-PO** (`100/0` → `70/30` → `50/50`) showing live blended cost & OTD%
3. **Read-Only What-If Simulation (`/api/v1/engine/simulate`, 15s):** Expand **What-If Disruption Simulator** → click **`Demand Surge (+40%)`** (or drag OTD Drop / Added Lead Time). Show instant live Rust DLL output (`ML EOQ 63 → 83 u`, `~160–226 µs`, **zero database mutation**).
4. **Hard `$250,000` CapEx RBAC Gate (15s):** Click **`L4 Approve PO`** to show the inline **`L4 AUTHORIZATION GATE (≥ $250,000)`** requiring a structured `l4Reason`. Explain: *"If a standard `L2-OPERATOR` buyer sends this same API call directly, the server rejects it with `HTTP 403` — the guardrail lives in the backend, not just the UI."* *(Do NOT commit during rehearsal if keeping demo state clean.)*

### `[1:45 – 2:45]` 3. Why Native Rust + Zero Python ML Dependencies Matters
> *"Most ML demos ship a giant Python runtime that takes milliseconds per call and drags in gigabytes of dependencies. In KRYON, all three trained models are compiled into **4.29 MB of portable `-O2` Rust DLLs** called via Python stdlib `ctypes.CDLL`.*
>
> *That cut What-If simulation latency from **11.6 ms down to ~159 µs (73× faster)**, cut `/health` P99 latency by **~58×**, and left our production backend with **only 4 packages** — `robyn`, `msgspec`, `redb`, and `cryptography`. Zero `scikit-learn`, `numpy`, or `pandas` in production."*

### `[2:45 – 3:55]` 4. Cost of Wrong Calls & Risk Discipline
> *"In silicon supply chains, errors are asymmetric — accuracy alone hides the risk that hurts most:*
> - ***False Negative (predicting On-Time when a lot arrives Late):*** *Lines stop, emergency air freight hits, and flagship SKUs are blocked downstream. Cost is **High**.*
> - ***False Positive (false late alarm):*** *You expedite or pull a buffer slightly early. Cost is **bounded** to the freight delta.*
> - *That is why we tune thresholds using a **cost-weighted objective (`5×FN + FP`)**, layer **vendor lead-time variance** next to ML delay output, keep **humans in the loop** for every PO, and enforce **AES-256-GCM encryption** at rest plus **PBKDF2-SHA256** authentication across `redb`."*

### `[3:55 – 4:40]` 5. Honest Caveats & Quantified Value Formula
> *"To be transparent: our shipped models were trained on the public **DataCo** retail benchmark (`180,519` rows), not proprietary wafer contracts. Delay $R^2$ is **`0.2926`**, so we use it as a directional risk signal rather than an exact ETA, and our business value formula explicitly separates verified speedups from pilot assumptions:*
> *Avoided stockout days + avoided rush shipments + freed excess capital − false-positive expedites.*
> *Every approval, override, split-PO, and reroute writes to an encrypted, exportable audit log."*

### `[4:40 – 5:00]` 6. Executive Recommendation & Close
> *"My recommendation: **adopt KRYON in a 30-day shadow pilot** — connect internal PO/GRN exports, measure triage time and stockout days against real ERP data, retrain the 3 Rust binaries offline, and swap them into `kryon_rust_models/` with zero backend code changes. Thank you — happy to walk through any layer of the code."*

---

## Pre-Demo Verification Checklist

- [ ] Both servers running (`python runner.py --all`) → Frontend `:5173`, Backend `:8080` (`engine=rust-native-v2`).
- [ ] `GET http://localhost:8080/api/v1/engine/health` returns `fallback_active: false`.
- [ ] Know demo creds: `operator@kryon.sys` / `Kryon#2026` (`L4-COMMAND`) and `buyer@kryon.sys` / `KryonBuy#2026` (`L2-OPERATOR`).
- [ ] Keep `recordings/kryon-a-z-walkthrough/kryon_az_walkthrough_1080p60.mp4` handy as a fallback if live demo Wi-Fi hiccups.

