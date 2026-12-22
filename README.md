# KRYON — PC Hardware & Silicon Procurement Command System

KRYON helps **Procurement Operators (`L2-OPERATOR`)** and **Supply Chain Directors (`L4-COMMAND`)** decide purchase order (PO) sizing, delivery delay triage, and **`$250,000` L4 CapEx approval gating** across hardware and silicon SKUs.

- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS 4 (Obsidian Dark & Parchment Light themes)
- **Backend:** Python 3.12+ (`Robyn 0.88.0` + `msgspec 0.23.0` + embedded `redb 0.6.0` encrypted with **AES-256-GCM**)
- **Inference:** 3 compiled native Rust `-O2` DLLs in `kryon_rust_models/` (`4.29 MB` total) loaded via stdlib `ctypes.CDLL` — **zero Python ML dependencies** in `backend/.venv`

---

## Documentation Index

- **Model Card:** [MODEL_CARD.md](MODEL_CARD.md)
- **Tutorial (`about/tutorial/`):**
  - [01-setup-and-run.md](about/tutorial/01-setup-and-run.md) — setup, ports, LAN/Wi-Fi hosting, firewall rules
  - [02-using-kryon.md](about/tutorial/02-using-kryon.md) — A–Z app walkthrough, RBAC, `$250K` L4 gate, exports, reset
  - [03-swapping-models.md](about/tutorial/03-swapping-models.md) — C ABI contract, feature order, swapping DLLs / Linux `.so`
- **Architecture (`about/architecture/`):**
  - [01-system-overview.md](about/architecture/01-system-overview.md) — stack, directory layout, WebSocket sync & `StrictMode` fix
  - [02-native-rust-inference.md](about/architecture/02-native-rust-inference.md) — portable `-O2` rationale and all 3 benchmark sets
  - [03-security-and-persistence.md](about/architecture/03-security-and-persistence.md) — AES-256-GCM `KRY1` envelopes, PBKDF2-SHA256, RBAC, concurrency
- **Capstone Rubric Docs (`about/capstone/`):**
  - [01-problem-and-kpis.md](about/capstone/01-problem-and-kpis.md) — user, decision, KPI targets, scope boundaries
  - [02-eda-and-data-quality.md](about/capstone/02-eda-and-data-quality.md) — DataCo source, quality audit & EDA placeholders
  - [03-pipeline-and-baselines.md](about/capstone/03-pipeline-and-baselines.md) — feature pipeline, no-leakage checklist, baseline tables
  - [04-explainability-and-responsible-ai.md](about/capstone/04-explainability-and-responsible-ai.md) — global/local explanations (`KRY-5090-FE`), fairness, privacy, limits
  - [05-business-impact-and-error-costs.md](about/capstone/05-business-impact-and-error-costs.md) — measured engineering gains & cost-of-wrong-call table

---

## Default Seed Credentials

On first boot (when the `users` table in `redb` is empty), Kryon seeds two accounts using salted **PBKDF2-HMAC-SHA256** (`200,000` iterations, 16-byte random salt, verified via `hmac.compare_digest`). No plaintext passwords are stored in `redb` or returned by any API.

| Username / Email | Password | Operator | ID | Role / Approval Tier |
| --- | --- | --- | --- | --- |
| `operator@kryon.sys` | `Kryon#2026` | Elena Rostova | `OP-04` | `L4-COMMAND` (L4 CapEx Approver — `≥ $250K` PO gate) |
| `buyer@kryon.sys` | `KryonBuy#2026` | Marcus Chen | `OP-07` | `L2-OPERATOR` (Standard Operator / Buyer — strictly below `$250K`) |

### Self-Service Registration (`Create Account`)

New operators can register from **Create an account** on `/login` (`POST /api/v1/auth/register`). Self-registered accounts are persisted into the encrypted `users` table with a fresh 16-byte random salt and receive **`L2-OPERATOR`** (`maxApprovalUsd: 250000`).

> **Security Note:** These seeded credentials (`Kryon#2026`, `KryonBuy#2026`) are for local dev/demo use only. Rotate or remove them before any public deployment.

---

## Encryption at Rest (`redb` + AES-256-GCM)

All serialized `msgspec` records in `backend/data/kryon.redb` are encrypted with **AES-256-GCM** (`b"KRY1" + 12B nonce + ciphertext/tag`):

1. **Production:** Set `KRYON_DB_KEY` to a 64-character hex string (or base64url-encoded 32-byte key).
2. **Local Dev:** If unset, Kryon generates a 256-bit key on first boot at `backend/.kryon.key` (git-ignored).

Legacy unencrypted `.redb` files are migrated automatically to a fresh encrypted file on boot.

---

## Quick Start & Reproducibility

### 1. Backend Environment (4 packages, zero ML deps)

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Pinned `backend/requirements.txt`: `robyn==0.88.0`, `msgspec==0.23.0`, `redb==0.6.0`, `cryptography==51.0.1`. (Linux / WSL: run `bash scripts/setup_linux.sh` and supply matching `.so` binaries in `kryon_rust_models/`.)

### 2. Frontend Dependencies & Build

```powershell
npm install
npm run build
```

### 3. Run Both Servers

```powershell
# Backend (port 8080) + Vite dev server (port 5173) on localhost and Wi-Fi LAN
python runner.py --all
```

- **Frontend:** http://localhost:5173/ (or `http://<LAN-IP>:5173/`)
- **Backend API:** http://localhost:8080 (or `http://<LAN-IP>:8080`)
- **OpenAPI Docs:** http://localhost:8080/docs

Other commands:

```powershell
python runner.py                    # Backend only
python runner.py --prod             # Backend + serve dist/ on port 4173
python runner.py --detect-only --all
backend\.venv\Scripts\python.exe -m py_compile backend\app.py backend\engine.py backend\models.py backend\storage.py runner.py
backend\.venv\Scripts\python.exe tests\e2e_test.py
```

---

## Credits & Attribution

- **Training Dataset:** *DataCo SMART SUPPLY CHAIN FOR BIG DATA ANALYSIS* (`DataCoSupplyChainDataset.csv`, `180,519` rows) by Shashwat Tiwari on Kaggle — https://www.kaggle.com/datasets/shashwatwork/dataco-smart-supply-chain-for-big-data-analysis (`[TODO: paste exact Kaggle dataset licence]`).
- **Runtime Libraries:** `robyn`, `msgspec`, `redb`, `cryptography`, `react`, `react-router-dom`, `framer-motion`, `lucide-react`, `tailwindcss`, `vite`, `typescript`.
- **External Training & Tooling:** The 3 Rust DLLs were trained offline in a separate environment (`scikit-learn` RandomForest models trained on DataCo, then compiled to portable `-O2` Rust `cdylib` binaries) so runtime deployment requires zero Python ML libraries. Code, documentation, and verification scripts were developed with AI-assisted coding tooling and reviewed against live local execution.
