#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
VENV_DIR="${ROOT_DIR}/.venv-linux"
REQ_FILE="${ROOT_DIR}/backend/requirements.txt"

if ! command -v python3 >/dev/null 2>&1; then
  echo "[Kryon Setup] ERROR: python3 not found. Install Python 3.12 or newer." >&2
  exit 1
fi

PY_CHECK="$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
PY_OK="$(python3 -c 'import sys; print(1 if sys.version_info >= (3, 12) else 0)')"
if [[ "${PY_OK}" != "1" ]]; then
  echo "[Kryon Setup] ERROR: Python 3.12+ is required (redb wheel requirement); detected Python ${PY_CHECK}." >&2
  exit 1
fi
echo "[Kryon Setup] Using python3 ${PY_CHECK} ($(command -v python3))"

if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
  echo "[Kryon Setup] Creating virtual environment at ${VENV_DIR} ..."
  python3 -m venv "${VENV_DIR}"
else
  echo "[Kryon Setup] Reusing existing virtual environment at ${VENV_DIR}"
fi

VENV_PY="${VENV_DIR}/bin/python"

echo "[Kryon Setup] Upgrading pip and wheel ..."
"${VENV_PY}" -m pip install --upgrade pip wheel

echo "[Kryon Setup] Installing backend dependencies from backend/requirements.txt ..."
if ! "${VENV_PY}" -m pip install --only-binary=:all: -r "${REQ_FILE}"; then
  echo "[Kryon Setup] Prebuilt wheel unavailable for one or more packages; falling back to standard install ..."
  "${VENV_PY}" -m pip install -r "${REQ_FILE}"
fi

echo "[Kryon Setup] Verifying runtime imports inside .venv-linux ..."
PYTHONPATH="${ROOT_DIR}:${ROOT_DIR}/backend" "${VENV_PY}" -c \
  "import robyn, msgspec, redb, models, storage, engine; print('[Kryon Setup] Imports OK (robyn, msgspec, redb, models, storage, engine)')"

echo "[Kryon Setup] Compiling backend modules ..."
"${VENV_PY}" -m py_compile "${ROOT_DIR}"/backend/*.py

cat <<'EOF'

========================================================================
 KRYON // LINUX ENVIRONMENT READY
 Start full stack : ./scripts/start.sh --all
 Run E2E tests    : .venv-linux/bin/python tests/e2e_test.py
========================================================================
EOF
