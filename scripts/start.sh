#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SETUP_LINUX="${ROOT_DIR}/scripts/setup_linux.sh"

RUN_ALL=0
RUN_PROD=0
DETECT_ONLY=0
PORT="${KRYON_PORT:-8080}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --all)
      RUN_ALL=1
      shift
      ;;
    --prod)
      RUN_PROD=1
      RUN_ALL=1
      shift
      ;;
    --detect-only)
      DETECT_ONLY=1
      shift
      ;;
    --port)
      PORT="${2:?--port requires a value}"
      shift 2
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/start.sh [--all] [--prod] [--port PORT] [--detect-only]

Options:
  --all          Launch backend + Vite dev server (http://localhost:5173)
  --prod         Launch backend + serve dist/ via vite preview (implies --all)
  --port PORT    Backend port (default: 8080 or $KRYON_PORT)
  --detect-only  Print detected runtime banner without starting servers
EOF
      exit 0
      ;;
    *)
      echo "[Kryon] Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

detect_runtime() {
  if [[ -n "${KRYON_FORCE_RUNTIME:-}" ]]; then
    echo "${KRYON_FORCE_RUNTIME}"
    return
  fi

  local os arch kern
  os="$(uname -s)"
  arch="$(uname -m)"
  kern="$(uname -r)"

  case "${os}" in
    MINGW*|MSYS*|CYGWIN*)
      echo "windows"
      return
      ;;
    Linux)
      if [[ -e /proc/sys/fs/binfmt_misc/WSLInterop ]] || echo "${kern}" | grep -qiE 'microsoft|wsl'; then
        echo "wsl"
        return
      fi
      if [[ "${arch}" == "x86_64" ]]; then
        echo "native-linux"
        return
      fi
      echo "linux-${arch}"
      return
      ;;
    *)
      echo "unknown-${os}"
      return
      ;;
  esac
}

can_import_backend_deps() {
  local pybin="$1"
  "${pybin}" -c "import robyn, msgspec, redb" >/dev/null 2>&1
}

RUNTIME="$(detect_runtime)"
PYTHON_BIN=""
MODE_LABEL="backend-only"
if [[ "${RUN_PROD}" -eq 1 ]]; then
  MODE_LABEL="full-stack (prod dist/)"
elif [[ "${RUN_ALL}" -eq 1 ]]; then
  MODE_LABEL="full-stack (dev)"
fi

case "${RUNTIME}" in
  native-linux)
    export KRYON_RUNTIME="native-linux"
    if [[ -x "${ROOT_DIR}/.venv-linux/bin/python" ]]; then
      PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python"
    elif command -v python3 >/dev/null 2>&1 && can_import_backend_deps "python3"; then
      PYTHON_BIN="$(command -v python3)"
    else
      if [[ "${DETECT_ONLY}" -eq 1 ]]; then
        PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python (pending setup)"
      elif [[ -x "${SETUP_LINUX}" ]]; then
        echo "[Kryon] Bootstrapping native Linux venv via scripts/setup_linux.sh ..."
        bash "${SETUP_LINUX}"
        PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python"
      else
        echo "[Kryon] Missing .venv-linux/bin/python and required packages (robyn, msgspec, redb)." >&2
        echo "[Kryon] Run scripts/setup_linux.sh (or create .venv-linux and pip install -r backend/requirements.txt)." >&2
        exit 1
      fi
    fi
    ;;

  wsl)
    export KRYON_RUNTIME="wsl"
    if [[ -x "${ROOT_DIR}/.venv-linux/bin/python" ]]; then
      PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python"
    else
      if [[ "${DETECT_ONLY}" -eq 1 ]]; then
        PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python (pending setup)"
      elif [[ -x "${SETUP_LINUX}" ]]; then
        echo "[Kryon] Bootstrapping WSL venv via scripts/setup_linux.sh ..."
        bash "${SETUP_LINUX}"
        PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python"
      else
        echo "[Kryon] Missing .venv-linux/bin/python for WSL." >&2
        echo "[Kryon] Run scripts/setup_linux.sh (or create .venv-linux and pip install -r backend/requirements.txt)." >&2
        exit 1
      fi
    fi
    ;;

  windows)
    export KRYON_RUNTIME="windows"
    if [[ -x "${ROOT_DIR}/.venv/Scripts/python.exe" ]]; then
      PYTHON_BIN="${ROOT_DIR}/.venv/Scripts/python.exe"
    elif [[ -x "${ROOT_DIR}/backend/.venv/Scripts/python.exe" ]]; then
      PYTHON_BIN="${ROOT_DIR}/backend/.venv/Scripts/python.exe"
    else
      PYTHON_BIN="missing (.venv/Scripts/python.exe or backend/.venv/Scripts/python.exe)"
      if [[ "${DETECT_ONLY}" -eq 0 ]]; then
        echo "[Kryon] Missing Windows virtualenv python (.venv/Scripts/python.exe or backend/.venv/Scripts/python.exe)." >&2
        exit 1
      fi
    fi
    ;;

  *)
    export KRYON_RUNTIME="${RUNTIME}"
    if [[ -x "${ROOT_DIR}/.venv-linux/bin/python" ]]; then
      PYTHON_BIN="${ROOT_DIR}/.venv-linux/bin/python"
    elif command -v python3 >/dev/null 2>&1; then
      PYTHON_BIN="$(command -v python3)"
    else
      echo "[Kryon] No suitable Python runtime found for ${RUNTIME}." >&2
      exit 1
    fi
    ;;
esac

export KRYON_PORT="${PORT}"

LAN_IP=""
if command -v hostname >/dev/null 2>&1; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
fi

cat <<EOF
========================================================================
 KRYON // UNIFIED LAUNCHER
 Runtime   : ${KRYON_RUNTIME}
 Python    : ${PYTHON_BIN}
 Inference : kryon_rust_models/*.dll (ctypes)
 Mode      : ${MODE_LABEL}
 Backend   : Local:   http://localhost:${PORT}
EOF
if [[ -n "${LAN_IP}" ]]; then
  echo "             Network: http://${LAN_IP}:${PORT}"
fi
if [[ "${RUN_PROD}" -eq 1 ]]; then
  echo " Frontend  : Local:   http://localhost:4173 (vite preview dist/)"
  [[ -n "${LAN_IP}" ]] && echo "             Network: http://${LAN_IP}:4173"
elif [[ "${RUN_ALL}" -eq 1 ]]; then
  echo " Frontend  : Local:   http://localhost:5173 (vite dev)"
  [[ -n "${LAN_IP}" ]] && echo "             Network: http://${LAN_IP}:5173"
fi
echo "========================================================================"

if [[ "${DETECT_ONLY}" -eq 1 ]]; then
  exit 0
fi

cd "${ROOT_DIR}"

FRONTEND_PID=""
cleanup() {
  if [[ -n "${FRONTEND_PID}" ]] && kill -0 "${FRONTEND_PID}" >/dev/null 2>&1; then
    kill "${FRONTEND_PID}" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

if [[ "${RUN_ALL}" -eq 1 ]]; then
  if [[ "${RUN_PROD}" -eq 1 ]]; then
    if [[ ! -d "${ROOT_DIR}/dist" ]]; then
      echo "[Kryon] dist/ not found — run 'npm run build' first." >&2
      exit 1
    fi
    npx vite preview --host 0.0.0.0 --port 4173 &
  else
    npm run dev &
  fi
  FRONTEND_PID="$!"
fi

exec "${PYTHON_BIN}" "${ROOT_DIR}/backend/app.py"
