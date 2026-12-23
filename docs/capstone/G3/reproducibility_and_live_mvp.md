# G3 — Reproducibility Checklist & Live MVP Verification

- **Repository:** https://github.com/Tamil-Mutharasan/Kryon (branch `main`)
- **Live Deployed URL:** `PENDING_URL` *(currently verified on `localhost` and same-Wi-Fi LAN)*

---

## 1. Dependency Pinning Audit (Existing Repo Files — Unmodified)

| File | Pinning Status | Exact Notes |
| --- | :---: | --- |
| `backend/requirements.txt` | **Exact-pinned** | `robyn==0.88.0`, `msgspec==0.23.0`, `redb==0.6.0`, `cryptography==51.0.1` — zero Python ML packages. |
| `package.json` | **Ranges (`^` / `~`) — flagged** | Uses caret/tilde ranges (`react: ^19.0.0`, `vite: ^6.2.0`, `typescript: ~5.7.2`, etc.). Not edited per docs-only scope. |
| `package-lock.json` | **Lockfile present** | Guarantees deterministic installs when running **`npm ci`** instead of `npm install`. |
| `kryon_rust_models/*.dll` | **Committed binaries** | `eoq_regressor.dll` (`340,480 B`), `delay_regressor_v2.dll` (`1,686,016 B`), `late_classifier.dll` (`2,262,528 B`). Windows x86_64 `.dll` only; Linux needs matching `.so` builds. |

---

## 2. Clean-Clone Reproduction Steps (Zero Python ML Deps)

### Step 1 — Clone & Backend Venv (Python 3.12+)
```powershell
git clone https://github.com/Tamil-Mutharasan/Kryon.git
cd Kryon
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```
Confirm no ML libraries exist:
```powershell
backend\.venv\Scripts\python.exe -m pip list
```

### Step 2 — Frontend Install (Use `npm ci` for Lockfile Determinism) & Build
```powershell
npm ci
npm run build
```

### Step 3 — Launch Full Stack (Localhost + Same-Wi-Fi LAN)
```powershell
python runner.py --all
```
- Frontend: `http://localhost:5173/` (Network: `http://<LAN-IP>:5173/`)
- Backend: `http://localhost:8080` (Network: `http://<LAN-IP>:8080`)
- OpenAPI Docs: `http://localhost:8080/docs`

### Step 4 — Offline ML Evaluation (Keep Strictly Separate)
Raw `DataCoSupplyChainDataset.csv` and offline ML libraries are intentionally excluded from `backend/.venv`. To reproduce offline DataCo metrics later, create a **separate** venv outside `backend/.venv` (never pollute production runtime), obtain DataCo from Kaggle, and record real numbers in `docs/capstone/G2/baseline_comparison.md` and `docs/capstone/G3/holdout_evaluation_and_explainability.md`.

---

## 3. Live MVP Smoke-Test Checklist

- [ ] **Healthcheck & Rust Engine:** `GET http://localhost:8080/api/v1/engine/health` returns `200`, `model_version: "rust-native-v2"`, `feature_schema_hash: "0x9A4F2C18"`, `fallback_active: false`.
- [ ] **Auth (Negative):** Empty/wrong password on `POST /api/v1/auth/login` returns `401`.
- [ ] **Auth (`L2-OPERATOR`):** Sign in with `buyer@kryon.sys` / `KryonBuy#2026` → returns Bearer token (`kry_...`) with zero `salt`/`passwordHash`.
- [ ] **Auth (`L4-COMMAND`):** Sign in with `operator@kryon.sys` / `Kryon#2026` → enters `/dashboard` cleanly with live `WS · JUST NOW`.
- [ ] **Read-Only Simulation (`POST /api/v1/engine/simulate`):** Open `KRY-5090-FE` → What-If Disruption Simulator → `Demand Surge (+40%)` → returns non-zero `eoqDelta`, `inferenceUs`, and `triggersL4Gate` without mutating `data_seq`.
- [ ] **`$250,000` CapEx RBAC Gate:**
  - Unauthenticated `APPROVE_PO` on `KRY-5090-FE` → **`401`**
  - `L2-OPERATOR` `APPROVE_PO` on `KRY-5090-FE` (`≥ $250K`) → **`403`**
  - `L4-COMMAND` `APPROVE_PO` without `l4Reason` → **`422`**
  - `L4-COMMAND` `APPROVE_PO` with `l4Reason: "Expedite Assembly"` → **`200`**
- [ ] **Automated E2E Suite:**
  ```powershell
  backend\.venv\Scripts\python.exe tests\e2e_test.py
  ```
- [ ] **Reset Demo State (optional):** `Settings → Reset Backend DB` (`POST /api/v1/dev/reset`) restores clean seeded state in encrypted `redb`.
- [ ] **Live Deployment URL:** `PENDING_URL` *(update once hosted publicly; rotate demo credentials and set `KRYON_DB_KEY` first)*.

