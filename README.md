<div align="center">

<!-- Animated Wave Header -->
<img width="100%" src="public/header-banner.svg" alt="KRYON Header Banner" />

<br />

<!-- Brand Mark -->
<img src="public/logo.png" alt="KRYON Emblem" width="88" />

<br />

<!-- Animated Typing Subtitle -->
<a href="https://github.com/Tamil-Mutharasan/Kryon">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=18&duration=3200&pause=1100&color=EF4444&center=true&vCenter=true&width=760&lines=Zero+Python+ML+Deps+%E2%80%A2+3+Native+Rust+-O2+DLLs+(4.29+MB);Robyn+0.88+%2B+msgspec+%2B+AES-256-GCM+Encrypted+redb;What-If+Disruption+Simulator+%2B+Dual-Source+Split-PO;Hard+%24250%2C000+L4+CapEx+RBAC+Gate+%2B+Real-Time+WebSockets" alt="KRYON Capabilities" />
</a>

<br />

<!-- Primary Tech Badges -->
<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0b0d12" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
</p>
<p>
  <img src="https://img.shields.io/badge/Python-3.12+-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/Robyn-0.88.0-F59E0B?style=for-the-badge&logo=rust&logoColor=0b0d12" alt="Robyn" />
  <img src="https://img.shields.io/badge/redb-AES--256--GCM-10B981?style=for-the-badge&logo=databricks&logoColor=white" alt="Encrypted redb" />
  <img src="https://img.shields.io/badge/Native_Rust_DLLs-4.29_MB-DC2626?style=for-the-badge&logo=rust&logoColor=white" alt="Native Rust ML" />
</p>

<br />

<!-- Quick Navigation -->
<p>
  <a href="#-live-walkthrough"><strong>Demo</strong></a> •
  <a href="#-at-a-glance"><strong>At a Glance</strong></a> •
  <a href="#-system-architecture"><strong>Architecture</strong></a> •
  <a href="#-native-rust-ml-engine"><strong>Rust ML Engine</strong></a> •
  <a href="#-documentation-hub"><strong>Docs</strong></a> •
  <a href="#-quick-start--reproducibility"><strong>Quick Start</strong></a> •
  <a href="#-security--credentials"><strong>Security</strong></a>
</p>

</div>

---

**KRYON** is a full-stack autonomous command console built for **Procurement Operators (`L2-OPERATOR`)** and **Supply Chain Directors (`L4-COMMAND`)** to run purchase order (PO) sizing, delivery delay triage, disruption simulations, and **`$250,000` L4 CapEx approval gating** across PC hardware and silicon SKUs.

## 🎬 Live Walkthrough

<div align="center">
  <img src="public/kryon-demo.gif" alt="KRYON End-to-End Walkthrough — Login, Overview, Ledger, What-If ML Simulator, L4 CapEx Gate, Logistics, Suppliers, and Settings" width="100%" />
  <br />
  <sub><em>1920 × 1080 real capture · Login → Overview &amp; Telemetry → Ledger &amp; PO State Machine → What-If ML Simulator → $250K L4 Gate → Logistics → Suppliers → Settings (rust-native-v2)</em></sub>
</div>

---

## ⚡ At a Glance

<div align="center">

| ⚙️ Native ML Footprint | 📦 Python ML Deps | 🔐 Storage Security | 🚀 `/simulate` Speedup | 🛡️ CapEx Gate |
| :---: | :---: | :---: | :---: | :---: |
| **`4.29 MB`** | **`0`** | **`AES-256-GCM`** | **`73×` Faster** | **`≥ $250,000`** |
| 3 portable `-O2` Rust DLLs | Pure `ctypes.CDLL` | `KRY1` envelopes in `redb` | Read-only live sandbox | Hard RBAC `L4-COMMAND` |

</div>

---

## ✨ Core Capabilities

<table>
<tr>
<td width="50%" valign="top">

### 🦀 Zero-Dependency Native Rust Inference
- Runs `eoq_regressor.dll`, `delay_regressor_v2.dll`, and `late_classifier.dll` via Python stdlib `ctypes.CDLL` with contiguous `c_double` buffers.
- No `scikit-learn`, `numpy`, `scipy`, `pandas`, or `joblib` in `backend/.venv`.
- Single-SKU (`/api/v1/engine/infer`), full-ledger batch (`/api/v1/engine/batch`), and live health monitoring (`/api/v1/engine/health`).

</td>
<td width="50%" valign="top">

### 🧪 What-If Disruption Simulator
- Interactive sliders in the Ledger Inspector for **Demand Spike** (`-30%` to `+100%`), **Supplier OTD Drop** (`0%` to `25%`), and **Added Lead-Time Days** (`0` to `30d`).
- Executes read-only simulations (`POST /api/v1/engine/simulate`) through all 3 Rust DLLs without mutating `redb`.
- Flags `Triggers L4 Gate` automatically when simulated PO value crosses `$250,000`.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 📋 Procurement Ledger & PO Lifecycle
- Strict state machine: `NONE → DRAFT / PENDING_L4 → ISSUED → IN_TRANSIT → GRN_RECEIVED → MATCHED_3WAY` with double-receipt protection.
- **Dual-Source Split-PO** (`0%`–`50%` backup supplier split) with exact quantity summation and live blended cost/OTD calculation.
- BOM blast-radius jump chips, print-ready HTML PO vouchers, saved views, and full keyboard triage (`1–5`, `/`, `⌘K`, `j`/`k`, `a`, `⌘Z`, `?`).

</td>
<td width="50%" valign="top">

### 📡 Real-Time Ops, LAN Access & Resilience
- Live WebSocket telemetry (`/ws/telemetry`) with automatic `5s` polling fallback and exponential backoff reconnects (`1s → 30s`).
- **Obsidian Dark** & **Parchment Light** editorial themes, responsive layouts across phone/tablet/desktop, and same-Wi-Fi LAN hosting (`0.0.0.0`).
- `Idempotency-Key` caching, `If-Match` optimistic locking (`409 Conflict`), 10-step persisted Undo, searchable Audit Log, and CSV/JSON exports.

</td>
</tr>
</table>

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph Client["🖥️ Frontend — React 19 + Vite 6 + Tailwind 4"]
        UI["Obsidian / Parchment UI<br/>Dashboard • Ledger • Logistics • Suppliers"]
        WSClient["WebSocket + Polling Client<br/>Dynamic LAN Host Resolution"]
    end

    subgraph Server["⚡ Backend — Python 3.12 + Robyn 0.88 + msgspec"]
        API["REST API & RBAC Guard<br/>$250K L4 Gate • If-Match • Idempotency"]
        WSHub["/ws/telemetry<br/>Live Delta Broadcaster"]
        Engine["engine.py<br/>Pure-Python Scaling & Clamping"]
    end

    subgraph Native["🦀 Native ML — Zero Python ML Deps"]
        DLL1["eoq_regressor.dll"]
        DLL2["delay_regressor_v2.dll"]
        DLL3["late_classifier.dll"]
    end

    subgraph Storage["🔐 Encrypted Persistence"]
        REDB[("redb 0.6.0<br/>AES-256-GCM (KRY1)<br/>PBKDF2-SHA256 Auth")]
    end

    UI <-->|JSON / Bearer Token| API
    WSClient <-->|Live Invalidate / Ticks| WSHub
    API --> Engine
    Engine -->|ctypes.CDLL + f64 buffer| DLL1 & DLL2 & DLL3
    API <-->|msgspec + KRY1 Envelopes| REDB
    WSHub -.-> API

    style Client fill:#0f172a,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
    style Server fill:#1e1b4b,stroke:#f59e0b,stroke-width:2px,color:#f8fafc
    style Native fill:#450a0a,stroke:#ef4444,stroke-width:2px,color:#f8fafc
    style Storage fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#f8fafc
```

---

## 🦀 Native Rust ML Engine

All three models were trained offline on the **DataCo Smart Supply Chain** dataset (`180,519` rows) and compiled into portable `-O2` Rust `cdylib` binaries (`4.29 MB` combined).

| Model Binary | Task | Reported Metric | Feature Contract | Runtime Binding |
| :--- | :--- | :--- | :---: | :--- |
| **`eoq_regressor.dll`** | Optimal PO Quantity (EOQ) | **$R^2 = 0.9996$** | `6 × f64` | `ctypes.CDLL` |
| **`delay_regressor_v2.dll`** | Delivery Delay Forecasting | **MAE `0.9833` days** | `12 × f64` | `ctypes.CDLL` |
| **`late_classifier.dll`** | Late Delivery Risk Scoring | **ROC-AUC `0.7926`** · F1 `0.69` · Acc `72.10%` | `12 × f64` | `ctypes.CDLL` |

> [!TIP]
> **Measured Performance Gains:** Direct 1-row DLL inference runs **`22,688×–51,393×`** faster than Python ML runtimes, translating to **`~26×`** faster `/infer`, **`~58×`** lower `/health` P99 latency, and **`73×`** faster `/simulate` calls. Full benchmark tables live in [02-native-rust-inference.md](about/architecture/02-native-rust-inference.md).

---

## 📚 Documentation Hub

| Section | Document | Highlights |
| :--- | :--- | :--- |
| 🧠 **Model Card** | [MODEL_CARD.md](MODEL_CARD.md) | Model specs, metrics, feature contracts, limits & fairness |
| 📘 **Tutorial** | [01-setup-and-run.md](about/tutorial/01-setup-and-run.md) | Setup, ports, same-Wi-Fi LAN hosting, firewall rules |
| 📘 **Tutorial** | [02-using-kryon.md](about/tutorial/02-using-kryon.md) | Page-by-page walkthrough, RBAC, `$250K` L4 gate, exports, reset |
| 📘 **Tutorial** | [03-swapping-models.md](about/tutorial/03-swapping-models.md) | C ABI contract, feature ordering, swapping DLLs / Linux `.so` |
| 🏛️ **Architecture** | [01-system-overview.md](about/architecture/01-system-overview.md) | Stack rationale, directory layout, WebSocket & `StrictMode` fix |
| 🏛️ **Architecture** | [02-native-rust-inference.md](about/architecture/02-native-rust-inference.md) | Portable `-O2` rationale, binary sizes & all 3 benchmark sets |
| 🏛️ **Architecture** | [03-security-and-persistence.md](about/architecture/03-security-and-persistence.md) | AES-256-GCM `KRY1` envelopes, PBKDF2-SHA256, RBAC, locking |
| 🎓 **Capstone** | [01-problem-and-kpis.md](about/capstone/01-problem-and-kpis.md) | Named users, core decisions, KPI targets & scope |
| 🎓 **Capstone** | [02-eda-and-data-quality.md](about/capstone/02-eda-and-data-quality.md) | DataCo dataset audit, whitespace quirks & EDA breakdown |
| 🎓 **Capstone** | [03-pipeline-and-baselines.md](about/capstone/03-pipeline-and-baselines.md) | Feature pipeline, no-leakage checklist & baseline comparison |
| 🎓 **Capstone** | [04-explainability-and-responsible-ai.md](about/capstone/04-explainability-and-responsible-ai.md) | Local `KRY-5090-FE` walkthrough, fairness, privacy & limits |
| 🎓 **Capstone** | [05-business-impact-and-error-costs.md](about/capstone/05-business-impact-and-error-costs.md) | Quantified speedups, working-capital impact & error-cost matrix |

---

## 🚀 Quick Start & Reproducibility

### 1. Backend Environment *(4 packages, zero ML deps)*

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Pinned `backend/requirements.txt`: `robyn==0.88.0`, `msgspec==0.23.0`, `redb==0.6.0`, `cryptography==51.0.1`.  
*(Linux / WSL: run `bash scripts/setup_linux.sh` and provide matching `.so` binaries in `kryon_rust_models/`.)*

### 2. Frontend Dependencies & Production Build

```powershell
npm install
npm run build
```

### 3. Launch Both Servers (Localhost + Same-Wi-Fi LAN)

```powershell
python runner.py --all
```

| Service | Local URL | LAN / Phone URL |
| :--- | :--- | :--- |
| **Frontend UI** | `http://localhost:5173/` | `http://<LAN-IP>:5173/` |
| **Backend API** | `http://localhost:8080` | `http://<LAN-IP>:8080` |
| **OpenAPI Docs** | `http://localhost:8080/docs` | `http://<LAN-IP>:8080/docs` |

<details>
<summary><strong>🛠️ Additional Runner, Syntax Check & E2E Test Commands</strong></summary>

```powershell
# Backend server only
python runner.py

# Backend + built frontend preview (port 4173)
python runner.py --prod

# Print detected Local & LAN URLs without launching
python runner.py --detect-only --all

# Verify Python bytecode compilation
backend\.venv\Scripts\python.exe -m py_compile backend\app.py backend\engine.py backend\models.py backend\storage.py runner.py

# Run automated end-to-end suite (auth, PO lifecycle, RBAC, redb persistence)
backend\.venv\Scripts\python.exe tests\e2e_test.py
```

</details>

---

## 🔐 Security & Credentials

On first boot (when the encrypted `users` table in `redb` is empty), KRYON seeds two demo accounts hashed with salted **PBKDF2-HMAC-SHA256** (`200,000` iterations, 16-byte random salt, constant-time `hmac.compare_digest`). No plaintext passwords are stored or returned.

| Username / Email | Password | Operator | ID | Role & Approval Tier |
| :--- | :--- | :--- | :---: | :--- |
| `operator@kryon.sys` | `Kryon#2026` | Elena Rostova | `OP-04` | 🛡️ **`L4-COMMAND`** — Unlimited CapEx approval (`≥ $250K` gate) |
| `buyer@kryon.sys` | `KryonBuy#2026` | Marcus Chen | `OP-07` | 🔹 **`L2-OPERATOR`** — Standard buyer (strictly `< $250K`) |

New users can self-register via **Create an account** on `/login` (`POST /api/v1/auth/register`) and are automatically assigned **`L2-OPERATOR`** (`maxApprovalUsd: 250000`).

> [!CAUTION]
> The seeded demo passwords (`Kryon#2026`, `KryonBuy#2026`) are strictly for local development and evaluation. Rotate or remove them before any public or production deployment.

<details>
<summary><strong>🔒 Encryption at Rest (<code>redb</code> + AES-256-GCM <code>KRY1</code> Envelopes)</strong></summary>

All serialized `msgspec` records across all `redb` tables in `backend/data/kryon.redb` are encrypted using **AES-256-GCM** (`b"KRY1" + 12-byte nonce + ciphertext/tag`):

1. **Production:** Set `KRYON_DB_KEY` to a 64-character hex string (or base64url-encoded 32-byte key).
2. **Local Dev:** If unset, KRYON generates a 256-bit key on first boot at `backend/.kryon.key` (git-ignored).
3. **Migration:** Legacy unencrypted `.redb` files are automatically migrated to encrypted envelopes on startup.

</details>

---

## 🤝 Credits & Attribution

- **Training Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`DataCoSupplyChainDataset.csv`, `180,519` rows) by Shashwat Tiwari on [Kaggle](https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis).
- **Runtime Stack:** `robyn`, `msgspec`, `redb`, `cryptography`, `react`, `react-router-dom`, `framer-motion`, `lucide-react`, `tailwindcss`, `vite`, `typescript`.
- **Offline Training & Tooling:** The 3 Rust DLLs were trained offline in a separate environment (`scikit-learn` RandomForest models compiled to portable `-O2` Rust `cdylib` binaries) so runtime deployment needs zero Python ML packages. Code, documentation, and verification scripts were built with AI-assisted coding tools and verified against live execution.

<br />

<div align="center">
  <img width="100%" src="public/footer-banner.svg" alt="KRYON Footer Wave" />
</div>