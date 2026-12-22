"""Cross-platform zero-dependency launcher for Kryon.

Uses only Python's standard library to detect the runtime environment
(native-linux / wsl / windows / other), select the right virtualenv Python,
export KRYON_RUNTIME, and launch the backend,
full-stack dev/prod servers, or E2E test suite cleanly.

Examples:
    python runner.py
    python runner.py --all
    python runner.py --prod
    python runner.py --test
    python runner.py --detect-only --all
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import platform
import shutil
import signal
import socket
import subprocess
import sys
import time

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_APP = ROOT_DIR / "backend" / "app.py"
E2E_SCRIPT = ROOT_DIR / "tests" / "e2e_test.py"
SETUP_LINUX = ROOT_DIR / "scripts" / "setup_linux.sh"


def _is_wsl() -> bool:
    if Path("/proc/sys/fs/binfmt_misc/WSLInterop").exists():
        return True
    rel = platform.release().lower()
    return "microsoft" in rel or "wsl" in rel


def detect_runtime() -> tuple[str, str]:
    """Return (runtime_name, warning_or_empty)."""
    forced = os.getenv("KRYON_FORCE_RUNTIME", "").strip().lower()
    if forced:
        return forced, ""

    if sys.platform == "win32":
        return "windows", ""

    if sys.platform == "linux":
        if _is_wsl():
            return "wsl", ""
        arch = platform.machine().lower()
        if arch in ("x86_64", "amd64"):
            return "native-linux", ""
        return "other", f"Detected non-x86_64 Linux ({arch}); falling back to best available Python."

    return "other", f"Detected unsupported/other platform ({sys.platform} / {platform.machine()}); falling back to best available Python."


def _can_import_backend_deps(pybin: str) -> bool:
    try:
        res = subprocess.run(
            [pybin, "-c", "import robyn, msgspec, redb"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=10,
            check=False,
        )
        return res.returncode == 0
    except Exception:
        return False


def _get_python_version(pybin: str) -> str:
    try:
        res = subprocess.run(
            [pybin, "-c", "import platform; print(platform.python_version())"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "unknown"


def resolve_python(runtime: str, detect_only: bool) -> str | None:
    """Resolve the best supported Python executable for the detected runtime."""
    linux_venv = ROOT_DIR / ".venv-linux" / "bin" / "python"
    win_backend_venv = ROOT_DIR / "backend" / ".venv" / "Scripts" / "python.exe"
    win_root_venv = ROOT_DIR / ".venv" / "Scripts" / "python.exe"

    if runtime in ("native-linux", "wsl"):
        if linux_venv.exists():
            return str(linux_venv)
        if _can_import_backend_deps(sys.executable):
            return sys.executable
        if detect_only:
            return None
        if SETUP_LINUX.exists() and shutil.which("bash"):
            print("[Kryon] .venv-linux not found — running scripts/setup_linux.sh ...", flush=True)
            res = subprocess.run(["bash", str(SETUP_LINUX)], cwd=str(ROOT_DIR), check=False)
            if res.returncode == 0 and linux_venv.exists():
                return str(linux_venv)
        return None

    if runtime == "windows":
        if win_backend_venv.exists():
            return str(win_backend_venv)
        if win_root_venv.exists():
            return str(win_root_venv)
        if _can_import_backend_deps(sys.executable):
            return sys.executable
        return None

    # Other platforms (macOS / ARM Linux)
    candidates: list[str] = []
    if linux_venv.exists():
        candidates.append(str(linux_venv))
    candidates.append(sys.executable)
    for name in ("python3", "python"):
        found = shutil.which(name)
        if found and found not in candidates:
            candidates.append(found)
    for cand in candidates:
        if _can_import_backend_deps(cand):
            return cand
    return None


def _terminate_proc(proc: subprocess.Popen[bytes] | subprocess.Popen[str]) -> None:
    if proc.poll() is not None:
        return
    try:
        if sys.platform == "win32":
            # Ensure child trees (npm.cmd -> node -> vite) terminate cleanly without orphans.
            subprocess.run(
                ["taskkill", "/T", "/F", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=3)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def _detect_lan_ip() -> str | None:
    """Detect primary LAN/Wi-Fi IPv4 address without sending network traffic."""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        sock.close()
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return None


def _print_banner(
    runtime: str,
    pybin: str | None,
    pyver: str,
    mode_label: str,
    port: int,
    run_all: bool,
    run_prod: bool,
) -> None:
    lan_ip = _detect_lan_ip()
    print("=" * 72)
    print(" KRYON // CROSS-PLATFORM RUNNER")
    print(f" Runtime   : {runtime}")
    if pybin:
        print(f" Python    : {pybin} (v{pyver})")
    else:
        print(" Python    : NOT FOUND (missing supported venv / deps)")
    print(" Inference : kryon_rust_models/*.dll (ctypes)")
    print(f" Mode      : {mode_label}")
    print(f" Backend   : Local:   http://localhost:{port}")
    if lan_ip:
        print(f"             Network: http://{lan_ip}:{port}")
    if run_prod:
        print(" Frontend  : Local:   http://localhost:4173 (vite preview dist/)")
        if lan_ip:
            print(f"             Network: http://{lan_ip}:4173")
    elif run_all:
        print(" Frontend  : Local:   http://localhost:5173 (vite dev)")
        if lan_ip:
            print(f"             Network: http://{lan_ip}:5173")
    print("=" * 72, flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Cross-platform launcher for Kryon.")
    parser.add_argument("--all", action="store_true", help="Start backend + Vite dev server (5173).")
    parser.add_argument("--prod", action="store_true", help="Start backend + serve dist/ via vite preview (4173).")
    parser.add_argument("--port", type=int, default=int(os.getenv("KRYON_PORT", "8080")), help="Backend port (default 8080).")
    parser.add_argument("--test", action="store_true", help="Run tests/e2e_test.py with the selected Python.")
    parser.add_argument("--detect-only", action="store_true", help="Print detection banner without starting processes.")
    args = parser.parse_args()

    run_prod = bool(args.prod)
    run_all = bool(args.all or run_prod)
    mode_label = (
        "e2e-test"
        if args.test
        else "full-stack (prod dist/)"
        if run_prod
        else "full-stack (dev)"
        if run_all
        else "backend-only"
    )

    runtime, warning = detect_runtime()
    if warning:
        print(f"[Kryon] WARNING: {warning}", file=sys.stderr, flush=True)

    pybin = resolve_python(runtime, detect_only=args.detect_only)
    pyver = _get_python_version(pybin) if pybin else "n/a"

    _print_banner(runtime, pybin, pyver, mode_label, args.port, run_all, run_prod)

    if args.detect_only:
        return 0 if pybin else 1

    if not pybin:
        print("[Kryon] ERROR: Could not locate a Python runtime with robyn, msgspec, and redb.", file=sys.stderr)
        if runtime in ("native-linux", "wsl"):
            print("[Kryon] Run: bash scripts/setup_linux.sh", file=sys.stderr)
        elif runtime == "windows":
            print("[Kryon] Create backend\\.venv and run: backend\\.venv\\Scripts\\pip install -r backend\\requirements.txt", file=sys.stderr)
        else:
            print("[Kryon] Install backend/requirements.txt into your active Python 3.12+ environment.", file=sys.stderr)
        return 1

    child_env = os.environ.copy()
    child_env["KRYON_RUNTIME"] = runtime
    child_env["KRYON_PORT"] = str(args.port)

    if args.test:
        if not E2E_SCRIPT.exists():
            print(f"[Kryon] ERROR: Test script not found at {E2E_SCRIPT}", file=sys.stderr)
            return 1
        res = subprocess.run([pybin, str(E2E_SCRIPT)], cwd=str(ROOT_DIR), env=child_env, check=False)
        return int(res.returncode)

    if not BACKEND_APP.exists():
        print(f"[Kryon] ERROR: Backend entrypoint not found at {BACKEND_APP}", file=sys.stderr)
        return 1

    procs: list[subprocess.Popen[bytes]] = []
    shutting_down = False

    def handle_signal(_signum: int, _frame: object) -> None:
        nonlocal shutting_down
        if shutting_down:
            return
        shutting_down = True
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, handle_signal)

    try:
        if run_all:
            if run_prod:
                if not (ROOT_DIR / "dist").is_dir():
                    print("[Kryon] ERROR: dist/ not found. Run 'npm run build' first.", file=sys.stderr)
                    return 1
                npx_bin = shutil.which("npx.cmd" if sys.platform == "win32" else "npx") or shutil.which("npx")
                if not npx_bin:
                    print("[Kryon] ERROR: 'npx' not found in PATH. Install Node.js to serve dist/.", file=sys.stderr)
                    return 1
                fe_proc = subprocess.Popen(
                    [npx_bin, "vite", "preview", "--host", "0.0.0.0", "--port", "4173"],
                    cwd=str(ROOT_DIR),
                    env=child_env,
                    shell=(sys.platform == "win32"),
                )
            else:
                npm_bin = shutil.which("npm.cmd" if sys.platform == "win32" else "npm") or shutil.which("npm")
                if not npm_bin:
                    print("[Kryon] ERROR: 'npm' not found in PATH. Install Node.js to run the frontend dev server.", file=sys.stderr)
                    return 1
                fe_proc = subprocess.Popen(
                    [npm_bin, "run", "dev"],
                    cwd=str(ROOT_DIR),
                    env=child_env,
                    shell=(sys.platform == "win32"),
                )
            procs.append(fe_proc)

        be_proc = subprocess.Popen([pybin, str(BACKEND_APP)], cwd=str(ROOT_DIR), env=child_env)
        procs.append(be_proc)

        while True:
            for p in procs:
                rc = p.poll()
                if rc is not None:
                    return int(rc)
            time.sleep(0.3)
    except KeyboardInterrupt:
        print("\n[Kryon] Shutting down child processes ...", flush=True)
        return 0
    finally:
        for p in reversed(procs):
            _terminate_proc(p)


if __name__ == "__main__":
    raise SystemExit(main())
