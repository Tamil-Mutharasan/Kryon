"""Self-contained End-to-End (E2E) Automated Tester for Kryon.

Runs the REAL `backend/app.py` server subprocess against an isolated temporary `redb`
database (leaving `backend/data/kryon.redb` completely untouched), kills & restarts
the process mid-suite to verify true disk persistence, and prints a structured pass/fail
table with before/after `stock` and `version` values.

Run from project root:
    backend\\.venv\\Scripts\\python.exe tests\\e2e_test.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
BACKEND_APP = BACKEND_DIR / "app.py"
PROD_DB = BACKEND_DIR / "data" / "kryon.redb"
PORT = int(os.getenv("KRYON_E2E_PORT", "18080"))
BASE = f"http://127.0.0.1:{PORT}"

results: list[tuple[str, str, str]] = []


def record(flow: str, passed: bool, detail: str) -> None:
    results.append((flow, "PASS" if passed else "FAIL", detail))
    if not passed:
        raise AssertionError(f"{flow}: {detail}")


def http_json(
    method: str,
    path: str,
    body: Any = None,
    headers: dict[str, str] | None = None,
    timeout: float = 10.0,
) -> tuple[int, dict[str, Any]]:
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    data = None
    if isinstance(body, (bytes, bytearray)):
        data = body
    elif body is not None:
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(f"{BASE}{path}", data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="ignore")
        try:
            return exc.code, json.loads(raw)
        except Exception:
            return exc.code, {"raw": raw}


def start_backend(db_path: Path) -> subprocess.Popen[str]:
    env = os.environ.copy()
    env["KRYON_DB_PATH"] = str(db_path)
    env["KRYON_PORT"] = str(PORT)
    env["PYTHONUNBUFFERED"] = "1"
    proc = subprocess.Popen(
        [sys.executable, str(BACKEND_APP)],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    deadline = time.time() + 25.0
    while time.time() < deadline:
        if proc.poll() is not None:
            out = proc.stdout.read() if proc.stdout else ""
            raise RuntimeError(f"Backend exited early ({proc.returncode}):\n{out}")
        try:
            st, _ = http_json("GET", "/api/v1/health", timeout=1.5)
            if st == 200:
                return proc
        except Exception:
            time.sleep(0.25)
    stop_backend(proc)
    raise RuntimeError("Backend did not become healthy within 25s.")


def stop_backend(proc: subprocess.Popen[str]) -> None:
    if proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=6)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def read_redb_sku(db_path: Path, sku_id: str) -> dict[str, Any] | None:
    """Read directly from redb on disk (only call when backend process is stopped)."""
    sys.path.insert(0, str(BACKEND_DIR))
    from storage import KryonStore  # noqa: E402

    st = KryonStore(db_path)
    try:
        return st.get_sku(sku_id)
    finally:
        del st


def main() -> int:
    tmp_dir = Path(tempfile.mkdtemp(prefix="kryon_e2e_"))
    tmp_db = tmp_dir / "kryon_e2e.redb"
    proc: subprocess.Popen[str] | None = None
    created_sku_id = "KRY-E2E1-RQ"

    try:
        print(f"[E2E] Isolated DB: {tmp_db}")
        print(f"[E2E] Starting real backend on {BASE} ...")
        proc = start_backend(tmp_db)

        # 1. Auth checks
        st, d = http_json("POST", "/api/v1/auth/login", {"email": "operator@kryon.sys", "password": ""})
        record("Auth: empty password rejected", st == 401, f"HTTP {st} ({d.get('error')})")

        st, d = http_json("POST", "/api/v1/auth/login", {"email": "operator@kryon.sys", "password": "wrong"})
        record("Auth: invalid password rejected", st == 401, f"HTTP {st}")

        st, d = http_json("POST", "/api/v1/auth/login", {"email": "operator@kryon.sys", "password": "Kryon#2026"})
        record("Auth: valid L4 login", st == 200 and "token" in d, f"HTTP {st}, op={d.get('operator', {}).get('id')}")

        # 2. Initial seed & ML health
        st, led = http_json("GET", "/api/v1/ledger")
        items = led.get("items", [])
        record("Seed: 20 SKUs loaded", st == 200 and len(items) == 20, f"HTTP {st}, count={len(items)}")

        st, routes = http_json("GET", "/api/v1/logistics/routes")
        record(
            "Seed: 10 hubs & 10 shipments",
            st == 200 and len(routes.get("hubs", [])) == 10 and len(routes.get("shipments", [])) == 10,
            f"HTTP {st}, hubs={len(routes.get('hubs', []))}, ships={len(routes.get('shipments', []))}",
        )

        st, eh = http_json("GET", "/api/v1/engine/health")
        record(
            "ML Engine: live RF & p99 > 0",
            st == 200 and eh.get("fallback_active") is False and int(eh.get("p99_inference_us", 0)) > 0,
            f"model={eh.get('model_version')}, p99_us={eh.get('p99_inference_us')}, fallback={eh.get('fallback_active')}",
        )

        # Confirm removed AI route stays 404
        st, _ = http_json("POST", "/api/v1/ai/chat", {"message": "hi"})
        record("Removed AI route returns 404", st == 404, f"HTTP {st}")

        # 3. Create new SKU
        st, created = http_json(
            "POST",
            "/api/v1/orders",
            {
                "id": created_sku_id,
                "name": "E2E Test NVLink Bridge",
                "category": "NETWORK",
                "supplier": "Foxconn Precision PCG",
                "stock": 12,
                "reorderPoint": 60,
                "safetyStock": 30,
                "batchQty": 80,
                "unitCost": 199.0,
            },
            headers={"Idempotency-Key": "e2e-create-1"},
        )
        record(
            "Create SKU (POST /api/v1/orders)",
            st == 200 and created.get("id") == created_sku_id and created.get("stock") == 12,
            f"id={created.get('id')}, stock={created.get('stock')}, v={created.get('version')}",
        )

        # 4. OVERRIDE_QTY & SPLIT_PO
        st, ov = http_json(
            "POST",
            f"/api/v1/orders/{created_sku_id}/action",
            {"action": "OVERRIDE_QTY", "qty": 100},
            headers={"If-Match": '"1"'},
        )
        record(
            "Override Qty (batchQty=100)",
            st == 200 and ov["item"]["batchQty"] == 100 and ov["version"] == 2,
            f"batchQty={ov.get('item', {}).get('batchQty')}, v=1->{ov.get('version')}",
        )

        st, sp = http_json(
            "POST",
            f"/api/v1/orders/{created_sku_id}/action",
            {"action": "SPLIT_PO", "backupSplitPct": 30},
            headers={"If-Match": f'"{ov["version"]}"'},
        )
        record(
            "Split PO (backupSplitPct=30)",
            st == 200 and sp["backupSplitPct"] == 30 and sp["version"] == 3,
            f"split={sp.get('backupSplitPct')}%, v=2->{sp.get('version')}",
        )

        # 5. Manual ADJUST_STOCK (+ve, abs, negative rejected)
        st_neg, d_neg = http_json(
            "POST",
            f"/api/v1/orders/{created_sku_id}/action",
            {"action": "ADJUST_STOCK", "delta": -50},
            headers={"If-Match": f'"{sp["version"]}"'},
        )
        record(
            "ADJUST_STOCK rejects negative stock",
            st_neg == 422,
            f"HTTP {st_neg} ({d_neg.get('error')})",
        )

        st_adj, adj = http_json(
            "POST",
            f"/api/v1/orders/{created_sku_id}/action",
            {"action": "ADJUST_STOCK", "delta": 15},
            headers={"If-Match": f'"{sp["version"]}"'},
        )
        record(
            "ADJUST_STOCK (+15 u: 12 -> 27)",
            st_adj == 200 and adj["stock"] == 27 and adj["version"] == 4,
            f"stock=12->{adj.get('stock')}, v=3->{adj.get('version')}",
        )

        # Also test OVERRIDE_QTY on a SKU with NO poId (regression check for KeyError: 'poId')
        st_lcp, d_lcp = http_json(
            "POST",
            "/api/v1/orders/KRY-LCP-140/action",
            {"action": "OVERRIDE_QTY", "qty": 2000},
            headers={"If-Match": '"1"'},
        )
        record(
            "OVERRIDE_QTY on no-PO SKU (no 500)",
            st_lcp == 200 and d_lcp.get("poId") is None,
            f"HTTP {st_lcp}, poId={d_lcp.get('poId')}, v=1->{d_lcp.get('version')}",
        )

        # 6. Full PO Lifecycle + >= $250K L4 Gate + GRN_RECEIVED stock increment
        st_5090_pre, d_5090_pre = http_json("GET", "/api/v1/ledger")
        k5090 = next(i for i in d_5090_pre["items"] if i["id"] == "KRY-5090-FE")
        pre_stock = int(k5090["stock"])
        pre_ver = int(k5090["version"])
        batch_qty = int(k5090["batchQty"])

        st_no_l4, d_no_l4 = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "APPROVE_PO", "qty": batch_qty},
            headers={"If-Match": f'"{pre_ver}"'},
        )
        record(
            "L4 gate blocks >=$250K without reason",
            st_no_l4 == 422,
            f"HTTP {st_no_l4} ({d_no_l4.get('error')})",
        )

        st_iss, iss = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "APPROVE_PO", "qty": batch_qty, "l4Reason": "Expedite Assembly"},
            headers={"If-Match": f'"{pre_ver}"', "Idempotency-Key": "e2e-5090-issue"},
        )
        record(
            "PO Lifecycle: DRAFT -> ISSUED (L4)",
            st_iss == 200 and iss["poLifecycle"] == "ISSUED",
            f"v={pre_ver}->{iss.get('version')}, poId={iss.get('poId')}",
        )

        # Duplicate Idempotency-Key replay
        st_rep, rep = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "APPROVE_PO", "qty": batch_qty, "l4Reason": "Expedite Assembly"},
            headers={"If-Match": f'"{pre_ver}"', "Idempotency-Key": "e2e-5090-issue"},
        )
        record(
            "Idempotency replay returns cached result",
            st_rep == 200 and rep["version"] == iss["version"] and rep["poId"] == iss["poId"],
            f"HTTP {st_rep}, v={rep.get('version')} == {iss.get('version')}",
        )

        # Stale If-Match check
        st_stale, d_stale = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "PO_STAGE", "stage": "IN_TRANSIT"},
            headers={"If-Match": '"1"'},
        )
        record(
            "Stale If-Match returns 409 Conflict",
            st_stale == 409,
            f"HTTP {st_stale} ({d_stale.get('error')})",
        )

        st_tr, tr = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "PO_STAGE", "stage": "IN_TRANSIT"},
            headers={"If-Match": f'"{iss["version"]}"'},
        )
        record(
            "PO Lifecycle: ISSUED -> IN_TRANSIT",
            st_tr == 200 and tr["poLifecycle"] == "IN_TRANSIT",
            f"v={iss['version']}->{tr.get('version')}, stock={tr.get('stock')}",
        )

        st_grn, grn = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "PO_STAGE", "stage": "GRN_RECEIVED"},
            headers={"If-Match": f'"{tr["version"]}"'},
        )
        expected_stock = pre_stock + batch_qty
        record(
            "PO GRN_RECEIVED increments stock by batchQty",
            st_grn == 200 and grn["poLifecycle"] == "GRN_RECEIVED" and grn["stock"] == expected_stock,
            f"stock={pre_stock}+{batch_qty}={grn.get('stock')} (status={grn.get('newStatus')}), v={tr['version']}->{grn.get('version')}",
        )

        st_m3, m3 = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "PO_STAGE", "stage": "MATCHED_3WAY"},
            headers={"If-Match": f'"{grn["version"]}"'},
        )
        record(
            "PO Lifecycle: GRN_RECEIVED -> MATCHED_3WAY",
            st_m3 == 200 and m3["poLifecycle"] == "MATCHED_3WAY",
            f"v={grn['version']}->{m3.get('version')}, stock={m3.get('stock')}",
        )

        st_lock, d_lock = http_json(
            "POST",
            "/api/v1/orders/KRY-5090-FE/action",
            {"action": "PO_STAGE", "stage": "ISSUED"},
            headers={"If-Match": f'"{m3["version"]}"'},
        )
        record(
            "MATCHED_3WAY locks further transitions",
            st_lock == 422,
            f"HTTP {st_lock} ({d_lock.get('error')})",
        )

        # 7. Shipment reroute
        st_rr, rr = http_json(
            "POST",
            "/api/v1/logistics/reroute",
            {"id": "SHP-9043-PC", "mode": "AUTO"},
            headers={"Idempotency-Key": "e2e-reroute-9043"},
        )
        record(
            "Shipment reroute (SHP-9043-PC)",
            st_rr == 200 and rr["status"] == "Rerouted",
            f"status={rr.get('status')}, corridor={rr.get('newCorridor')}",
        )

        # 8. Kill & restart REAL backend process and verify direct redb persistence
        print("[E2E] Stopping backend to inspect redb directly & test restart survival ...")
        stop_backend(proc)
        proc = None

        disk_5090 = read_redb_sku(tmp_db, "KRY-5090-FE")
        disk_e2e = read_redb_sku(tmp_db, created_sku_id)
        record(
            "Direct redb check: KRY-5090-FE stock & stage",
            disk_5090 is not None
            and disk_5090["stock"] == expected_stock
            and disk_5090["poLifecycle"] == "MATCHED_3WAY"
            and disk_5090["version"] == m3["version"],
            f"stock={disk_5090['stock'] if disk_5090 else None}, stage={disk_5090['poLifecycle'] if disk_5090 else None}, v={disk_5090['version'] if disk_5090 else None}",
        )
        record(
            "Direct redb check: created SKU persisted",
            disk_e2e is not None and disk_e2e["stock"] == 27 and disk_e2e["batchQty"] == 100 and disk_e2e["backupSplitPct"] == 30,
            f"stock={disk_e2e['stock'] if disk_e2e else None}, batch={disk_e2e['batchQty'] if disk_e2e else None}, split={disk_e2e['backupSplitPct'] if disk_e2e else None}%",
        )

        print(f"[E2E] Restarting real backend on {BASE} ...")
        proc = start_backend(tmp_db)

        _, led_after = http_json("GET", "/api/v1/ledger")
        k5090_after = next((i for i in led_after["items"] if i["id"] == "KRY-5090-FE"), None)
        e2e_after = next((i for i in led_after["items"] if i["id"] == created_sku_id), None)
        _, routes_after = http_json("GET", "/api/v1/logistics/routes")
        shp_after = next((s for s in routes_after["shipments"] if s["id"] == "SHP-9043-PC"), None)

        record(
            "Post-restart API: KRY-5090-FE survived",
            k5090_after is not None and k5090_after["stock"] == expected_stock and k5090_after["poLifecycle"] == "MATCHED_3WAY",
            f"stock={k5090_after['stock'] if k5090_after else None}, v={k5090_after['version'] if k5090_after else None}",
        )
        record(
            "Post-restart API: created SKU & stock survived",
            e2e_after is not None and e2e_after["stock"] == 27 and e2e_after["batchQty"] == 100,
            f"stock={e2e_after['stock'] if e2e_after else None}, v={e2e_after['version'] if e2e_after else None}",
        )
        record(
            "Post-restart API: rerouted shipment survived",
            shp_after is not None and shp_after["rerouted"] is True and shp_after["status"] == "Rerouted",
            f"status={shp_after['status'] if shp_after else None}, eta={shp_after['etaVariance'] if shp_after else None}",
        )

        # Print formatted table
        print("\n" + "=" * 100)
        print(f"{'FLOW':<48} | {'STAT':<4} | DETAIL")
        print("-" * 100)
        for flow, stat, detail in results:
            print(f"{flow:<48} | {stat:<4} | {detail}")
        print("=" * 100)
        print(f"TOTAL: {len(results)} PASSED, 0 FAILED (production DB untouched: {PROD_DB.exists()})")
        return 0
    finally:
        if proc is not None:
            stop_backend(proc)
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
