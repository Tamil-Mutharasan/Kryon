# 01 — Setup and Run

Requirements:
- Python 3.12+ (Windows currently runs 3.14.6 in `backend\.venv`)
- Node.js 18+ and npm
- Compiled model binaries in `kryon_rust_models/`:
  - `eoq_regressor.dll`
  - `delay_regressor_v2.dll`
  - `late_classifier.dll`

No Python ML libraries are needed. `backend/requirements.txt` contains only four packages:

```text
robyn==0.88.0
msgspec==0.23.0
redb==0.6.0
cryptography==51.0.1
```

## Fresh Backend Setup (Windows PowerShell)

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --upgrade pip
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

First boot creates:
- `backend/.kryon.key` (256-bit AES-GCM key, git-ignored; skipped if `KRYON_DB_KEY` is set)
- `backend/data/kryon.redb` (encrypted database, seeded once when empty)

## Fresh Backend Setup (Linux / WSL)

```bash
bash scripts/setup_linux.sh
```

`scripts/setup_linux.sh` creates `.venv-linux` and installs `backend/requirements.txt`. Linux requires `.so` builds of the three Rust binaries instead of Windows `.dll` files.

## Fresh Frontend Setup

```powershell
npm install
```

Build check:

```powershell
npm run build
```

This runs `tsc -b && vite build` and writes the production bundle to `dist/`.

## Ports

| Service | Default Port | URL |
| --- | --- | --- |
| Frontend (Vite dev) | `5173` | http://localhost:5173 |
| Frontend (Vite preview `--prod`) | `4173` | http://localhost:4173 |
| Backend API (Robyn) | `8080` | http://localhost:8080 |
| OpenAPI Docs | `8080` | http://localhost:8080/docs |
| WebSocket telemetry | `8080` | `ws://localhost:8080/ws/telemetry` |

## Starting Both Servers

Use `runner.py` (stdlib only, auto-detects Windows / WSL / native Linux and selects the right venv):

```powershell
# Backend (8080) + Vite dev server (5173)
python runner.py --all

# Backend (8080) + production dist/ preview (4173)
python runner.py --prod

# Backend only (8080)
python runner.py

# Check detected runtime and Python binary without starting
python runner.py --detect-only --all
```

Platform wrappers:
- Windows PowerShell: `.\scripts\start.ps1 -All`
- Linux / WSL / Git Bash: `./scripts/start.sh --all`

Override backend port with `--port <PORT>` or `KRYON_PORT`.

## Manual Start (Separate Terminals)

Terminal 1 — backend:

```powershell
backend\.venv\Scripts\python.exe backend\app.py
```

Terminal 2 — frontend:

```powershell
npm run dev
```

## Same-Wi-Fi LAN Access (Phone & Multi-Device)

`runner.py`, Vite (`server.host = true`, `preview.host = true`), and Robyn (`0.0.0.0:8080`) all bind on the local network. The frontend dynamically derives the backend API and WebSocket URLs from `window.location.hostname` (port `8080`, `ws://` for `http://` and `wss://` for `https://`), with an optional `VITE_API_BASE_URL` env var override.

1. Connect your phone/tablet to the same Wi-Fi network as the host machine.
2. Start KRYON with `python runner.py --all` (or `--prod`).
3. Read the `Network:` URLs printed in the startup banner:
   - Frontend: `http://<LAN-IP>:5173` (or `:4173` for `--prod`)
   - Backend API: `http://<LAN-IP>:8080`
4. Open `http://<LAN-IP>:5173` in your phone's browser.

If the phone times out connecting on Windows, allow inbound TCP ports `5173` and `8080` on the **Private** network profile in Windows Defender Firewall (run PowerShell as Administrator):

```powershell
New-NetFirewallRule -DisplayName "KRYON Frontend (5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "KRYON Backend (8080)" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
```

## Quick Health Check

```powershell
backend\.venv\Scripts\python.exe -m py_compile backend\app.py backend\engine.py backend\models.py backend\storage.py runner.py
curl http://127.0.0.1:8080/api/v1/engine/health
```

Expected: HTTP `200` with `"model_version": "rust-native-v2"` and `"fallback_active": false`.
