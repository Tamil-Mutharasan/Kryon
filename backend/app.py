"""Kryon Procurement Backend — Robyn (sync def endpoints) + msgspec + encrypted redb + native Rust DLLs.

Run from project root:
    python backend/app.py
"""

from __future__ import annotations

import asyncio
import csv
from datetime import datetime, timezone
import io
import os
from pathlib import Path
import re
import socket
import sys
import time
from typing import Any

# Ensure sibling imports work whether launched from repo root or backend/.
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from robyn import ALLOW_CORS, Request, Response, Robyn, WebSocketDisconnect

from engine import AIR_HUBS, KryonInferenceEngine
from models import dumps_json, loads_json
from storage import ConflictError, KryonStore, NotFoundError, ValidationError

app = Robyn(__file__)

_LAN_ORIGIN_RE = re.compile(
    r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?$",
    re.IGNORECASE,
)


def _detect_lan_ip() -> str | None:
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


def _allow_origin_for(request: Request | None) -> str:
    if request is None:
        return "*"
    origin = _get_header(request, "Origin")
    if origin and _LAN_ORIGIN_RE.match(origin):
        return origin
    return "*"


# Enable CORS for Vite dev/preview servers and same-Wi-Fi LAN origins.
ALLOW_CORS(
    app,
    origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173", "*"],
    headers=["Content-Type", "Authorization", "Idempotency-Key", "If-Match"],
)

store = KryonStore()
engine = KryonInferenceEngine()

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key, If-Match",
    "Access-Control-Expose-Headers": "Content-Disposition",
    "Vary": "Origin",
}


def _json_response(payload: Any, status_code: int = 200, request: Request | None = None) -> Response:
    hdrs = dict(CORS_HEADERS)
    hdrs["Access-Control-Allow-Origin"] = _allow_origin_for(request)
    return Response(
        status_code=status_code,
        headers=hdrs,
        description=dumps_json(payload),
    )


def _get_header(request: Request, name: str) -> str | None:
    headers = getattr(request, "headers", None) or {}
    target = name.lower()
    if hasattr(headers, "items"):
        for k, v in headers.items():
            if str(k).lower() == target:
                return str(v)
    return None


def _get_bearer_token(request: Request) -> str | None:
    raw = _get_header(request, "Authorization")
    if not raw:
        return None
    if raw.lower().startswith("bearer "):
        return raw[7:].strip() or None
    return raw.strip() or None


def _parse_if_match(request: Request, body: dict[str, Any]) -> int | None:
    raw = _get_header(request, "If-Match")
    if raw:
        m = re.search(r"\d+", raw)
        if m:
            return int(m.group(0))
    if isinstance(body.get("version"), int):
        return int(body["version"])
    return None


def _parse_json_body(request: Request) -> tuple[dict[str, Any] | None, Response | None]:
    try:
        parsed = loads_json(request.body)
    except Exception:
        return None, _json_response({"error": "Invalid JSON request body."}, status_code=400)
    if not isinstance(parsed, dict):
        return None, _json_response({"error": "JSON body must be an object."}, status_code=400)
    return parsed, None


# ---------------------------------------------------------------------------
# 14 REST / WS ROUTES
# ---------------------------------------------------------------------------

@app.options("/api/v1/*")
def cors_preflight(request: Request) -> Response:
    hdrs = dict(CORS_HEADERS)
    hdrs["Access-Control-Allow-Origin"] = _allow_origin_for(request)
    return Response(status_code=204, headers=hdrs, description="")


@app.post("/api/v1/auth/login")
def auth_login(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    email = str(body.get("username") or body.get("email") or "").strip().lower()
    password = str(body.get("password", ""))
    if not email or not password:
        return _json_response({"error": "Invalid username or password"}, status_code=401)
    operator = store.verify_credentials(email, password)
    if operator is None:
        return _json_response({"error": "Invalid username or password"}, status_code=401)
    return _json_response(store.create_session(operator, log_audit=True))


@app.post("/api/v1/auth/register")
def auth_register(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    raw_user = str(body.get("username") or body.get("email") or "")
    raw_pw = str(body.get("password") or "")
    full_name = str(body.get("fullName") or "")
    role_title = str(body.get("roleTitle") or "")
    try:
        operator = store.register_user(
            username=raw_user,
            password=raw_pw,
            full_name=full_name,
            role_title=role_title,
        )
    except ConflictError as exc:
        return _json_response({"error": str(exc)}, status_code=409)
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=400)
    return _json_response(store.create_session(operator, log_audit=True), status_code=201)


@app.get("/api/v1/state")
def get_full_state(request: Request) -> Response:
    token = _get_bearer_token(request)
    if not store.get_session(token):
        return _json_response({"error": "Authentication required."}, status_code=401)
    routes = store.get_routes()
    return _json_response(
        {
            "ledger": store.get_ledger(),
            "shipments": routes["shipments"],
            "hubs": routes["hubs"],
            "suppliers": store.get_suppliers(),
            "metrics": store.get_metrics(),
            "auditLog": store.get_audit_log(),
            "alertsState": store.get_alerts_state(),
            "sync": store.get_sync_status(),
        }
    )


@app.get("/api/v1/auth/session")
def auth_session(request: Request) -> Response:
    token = _get_bearer_token(request)
    sess = store.get_session(token)
    if not sess:
        return _json_response({"error": "Session expired or invalid."}, status_code=401)
    return _json_response({"token": sess["token"], "operator": sess["operator"]})


@app.post("/api/v1/auth/logout")
def auth_logout(request: Request) -> Response:
    token = _get_bearer_token(request)
    revoked = store.delete_session(token)
    return _json_response({"ok": True, "revoked": revoked})


@app.get("/api/v1/sync/status")
def sync_status(request: Request) -> Response:
    return _json_response(store.get_sync_status())


@app.get("/api/v1/audit")
def get_audit(request: Request) -> Response:
    return _json_response({"entries": store.get_audit_log()})


@app.get("/api/v1/alerts/state")
def get_alerts_state(request: Request) -> Response:
    return _json_response(store.get_alerts_state())


@app.post("/api/v1/alerts/ack")
def alerts_ack(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    try:
        return _json_response(store.ack_alert(str(body.get("id", "")).strip()))
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)


@app.post("/api/v1/alerts/snooze")
def alerts_snooze(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    try:
        dur = int(body.get("durationMs", 3_600_000))
    except (TypeError, ValueError):
        return _json_response({"error": "durationMs must be an integer."}, status_code=422)
    try:
        return _json_response(store.snooze_alert(str(body.get("id", "")).strip(), dur))
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)


@app.post("/api/v1/alerts/clear")
def alerts_clear(request: Request) -> Response:
    return _json_response(store.clear_dismissed_alerts())


@app.post("/api/v1/alerts/simulate")
def alerts_simulate(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    sku = str(body.get("sku", "KRY-5090-FE")).strip() or "KRY-5090-FE"
    severity = "critical" if body.get("severity") != "info" else "info"
    msg = str(
        body.get("message", "Alert: Shenzhen air-cargo slot constraint added +1.8d lead time.")
    ).strip()
    return _json_response(store.push_decision_event(sku, severity, msg))


@app.post("/api/v1/state/undo")
def state_undo(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    try:
        return _json_response(store.apply_undo(body))
    except NotFoundError as exc:
        return _json_response({"error": str(exc)}, status_code=404)
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)


@app.post("/api/v1/dev/reset")
def dev_reset(request: Request) -> Response:
    return _json_response(store.reset_db())


@app.get("/api/v1/health")
def health(request: Request) -> Response:
    return _json_response(
        {
            "status": "NOMINAL",
            "sla": 99.94,
            "uptimeSec": int(time.time() - store.started_at),
            "engine": engine.get_health(),
        }
    )


@app.get("/api/v1/metrics")
def get_metrics(request: Request) -> Response:
    qp = getattr(request, "query_params", None) or {}
    shift = str(qp.get("shift", "A")) if hasattr(qp, "get") else "A"
    rng = str(qp.get("range", "7D")) if hasattr(qp, "get") else "7D"
    return _json_response(store.get_metrics(shift=shift, rng=rng))


@app.get("/api/v1/ledger")
def get_ledger(request: Request) -> Response:
    return _json_response({"items": store.get_ledger()})


@app.post("/api/v1/orders")
def create_order(request: Request) -> Response:
    idem = _get_header(request, "Idempotency-Key")
    cached = store.get_cached_response(idem)
    if cached:
        return _json_response(cached[1], status_code=cached[0])
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    try:
        created = store.create_order(body)
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)
    store.set_cached_response(idem, 200, created)
    return _json_response(created)


@app.post("/api/v1/orders/:id/action")
def order_action(request: Request) -> Response:
    idem = _get_header(request, "Idempotency-Key")
    cached = store.get_cached_response(idem)
    if cached:
        return _json_response(cached[1], status_code=cached[0])

    sku_id = str(request.path_params.get("id", ""))
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    action = str(body.get("action", "APPROVE_PO"))
    expected_version = _parse_if_match(request, body)

    # Enforce RBAC for L4 CapEx PO approvals (>= $250,000).
    token = _get_bearer_token(request)
    sess = store.get_session(token) if token else None
    if token and sess is None:
        return _json_response({"error": "Session expired or invalid."}, status_code=401)
    if action == "APPROVE_PO":
        sku_rec = store.get_sku(sku_id)
        if sku_rec is not None:
            try:
                eff_qty = int(body["qty"]) if body.get("qty") is not None else int(sku_rec.get("batchQty", 0))
            except (TypeError, ValueError):
                return _json_response({"error": "qty must be an integer."}, status_code=422)
            batch_total = eff_qty * float(sku_rec.get("unitCost", 0.0))
            if batch_total >= 250_000.0:
                if sess is None:
                    return _json_response({"error": "Authentication required for L4 approvals (>= $250,000)."}, status_code=401)
                clearance = str(sess.get("operator", {}).get("clearance", ""))
                if clearance != "L4-COMMAND":
                    return _json_response(
                        {"error": f"L4-COMMAND clearance required to approve POs >= $250,000 (your role: {clearance})."},
                        status_code=403,
                    )

    try:
        result = store.apply_order_action(
            sku_id=sku_id,
            action=action,
            qty=body.get("qty"),
            stage=body.get("stage"),
            l4_reason=body.get("l4Reason"),
            backup_split_pct=body.get("backupSplitPct"),
            stock=body.get("stock"),
            delta=body.get("delta"),
            expected_version=expected_version,
        )
    except NotFoundError as exc:
        return _json_response({"error": str(exc)}, status_code=404)
    except ConflictError as exc:
        return _json_response({"error": str(exc)}, status_code=409)
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)

    store.set_cached_response(idem, 200, result)
    return _json_response(result)


@app.post("/api/v1/orders/bulk")
def orders_bulk(request: Request) -> Response:
    idem = _get_header(request, "Idempotency-Key")
    cached = store.get_cached_response(idem)
    if cached:
        return _json_response(cached[1], status_code=cached[0])
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    raw_ids = body.get("ids")
    if not isinstance(raw_ids, list):
        return _json_response({"error": "ids must be a list of SKU strings."}, status_code=422)
    ids = [str(x) for x in raw_ids]
    action = str(body.get("action", "APPROVE_PO"))

    token = _get_bearer_token(request)
    sess = store.get_session(token) if token else None
    if token and sess is None:
        return _json_response({"error": "Session expired or invalid."}, status_code=401)
    if action == "APPROVE_PO":
        needs_l4 = False
        for sid in ids:
            rec = store.get_sku(sid)
            if rec and int(rec.get("batchQty", 0)) * float(rec.get("unitCost", 0.0)) >= 250_000.0:
                needs_l4 = True
                break
        if needs_l4:
            if sess is None:
                return _json_response({"error": "Authentication required for L4 bulk approvals (>= $250,000)."}, status_code=401)
            clearance = str(sess.get("operator", {}).get("clearance", ""))
            if clearance != "L4-COMMAND":
                return _json_response(
                    {"error": f"L4-COMMAND clearance required for bulk POs >= $250,000 (your role: {clearance})."},
                    status_code=403,
                )

    try:
        result = store.apply_bulk_action(ids, action)
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)
    store.set_cached_response(idem, 200, result)
    return _json_response(result)


@app.get("/api/v1/logistics/routes")
def logistics_routes(request: Request) -> Response:
    return _json_response(store.get_routes())


@app.post("/api/v1/logistics/reroute")
def logistics_reroute(request: Request) -> Response:
    idem = _get_header(request, "Idempotency-Key")
    cached = store.get_cached_response(idem)
    if cached:
        return _json_response(cached[1], status_code=cached[0])
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    shipment_id = str(body.get("id", "")).strip()
    if not shipment_id:
        return _json_response({"error": "Shipment id is required."}, status_code=422)
    try:
        result = store.reroute_shipment(shipment_id)
    except NotFoundError as exc:
        return _json_response({"error": str(exc)}, status_code=404)
    store.set_cached_response(idem, 200, result)
    return _json_response(result)


@app.get("/api/v1/suppliers")
def get_suppliers(request: Request) -> Response:
    return _json_response({"suppliers": store.get_suppliers()})


@app.post("/api/v1/simulator/commit")
def simulator_commit(request: Request) -> Response:
    idem = _get_header(request, "Idempotency-Key")
    cached = store.get_cached_response(idem)
    if cached:
        return _json_response(cached[1], status_code=cached[0])
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    expected_version = _parse_if_match(request, body)
    try:
        rpt = int(body.get("rpt", 100))
        batch = int(body.get("batch", 100))
    except (TypeError, ValueError):
        return _json_response({"error": "rpt and batch must be integers."}, status_code=422)
    try:
        result = store.commit_policy(
            sku_id=str(body.get("id", "")).strip(),
            rpt=rpt,
            batch=batch,
            expected_version=expected_version,
        )
    except NotFoundError as exc:
        return _json_response({"error": str(exc)}, status_code=404)
    except ConflictError as exc:
        return _json_response({"error": str(exc)}, status_code=409)
    except ValidationError as exc:
        return _json_response({"error": str(exc)}, status_code=422)
    store.set_cached_response(idem, 200, result)
    return _json_response(result)


@app.get("/api/v1/engine/health")
def engine_health(request: Request) -> Response:
    return _json_response(engine.get_health())


@app.post("/api/v1/engine/infer")
def engine_infer(request: Request) -> Response:
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    sku_id = str(body.get("skuId", "")).strip()
    raw_feats = body.get("features")
    if isinstance(raw_feats, dict):
        try:
            feats = {
                "stock_ratio": float(raw_feats.get("stockRatio", 1.0)),
                "daily_burn": float(raw_feats.get("dailyBurn", 6.0)),
                "lead_time_days": float(raw_feats.get("leadTimeDays", 14.0)),
                "lt_variance_days": float(raw_feats.get("ltVarianceDays", 0.0)),
                "supplier_otd": float(raw_feats.get("supplierOtd", 95.0)),
                "unit_cost": float(raw_feats.get("unitCost", 100.0)),
                "batch_qty": float(raw_feats.get("batchQty", 100.0)),
                "defect_ppm": float(raw_feats.get("defectPpm", 95.0)),
                "shipping_mode_code": float(raw_feats.get("shippingModeCode", 1)),
                "market": str(raw_feats.get("market", "Pacific Asia")),
                "order_region": str(raw_feats.get("orderRegion", "Eastern Asia")),
                "category_name": str(raw_feats.get("categoryName", "Electronics")),
            }
        except (TypeError, ValueError):
            return _json_response({"error": "features fields must be numeric."}, status_code=422)
        return _json_response(engine.score_features(feats))

    sku = store.get_sku(sku_id)
    if sku is None:
        return _json_response({"error": f"SKU {sku_id} not found"}, status_code=404)
    ppm = store.defect_ppm_by_supplier.get(sku["supplier"], 95.0)
    return _json_response(engine.score_sku(sku, defect_ppm=ppm))


@app.post("/api/v1/engine/batch")
def engine_batch(request: Request) -> Response:
    skus = store.get_ledger()
    results = engine.score_batch(skus, defect_ppm_by_supplier=store.defect_ppm_by_supplier)
    return _json_response(results)


@app.post("/api/v1/engine/simulate")
def engine_simulate(request: Request) -> Response:
    token = _get_bearer_token(request)
    if not store.get_session(token):
        return _json_response({"error": "Authentication required."}, status_code=401)
    body, err = _parse_json_body(request)
    if err:
        return err
    assert body is not None
    sku_id = str(body.get("skuId", "")).strip()
    if not sku_id:
        return _json_response({"error": "skuId is required."}, status_code=422)
    sku = store.get_sku(sku_id)
    if sku is None:
        return _json_response({"error": f"SKU {sku_id} not found"}, status_code=404)
    try:
        demand_spike = float(body.get("demandSpikePct", 0.0))
        otd_drop = float(body.get("otdDropPct", 0.0))
        extra_lt = float(body.get("extraLeadTimeDays", 0.0))
    except (TypeError, ValueError):
        return _json_response(
            {"error": "demandSpikePct, otdDropPct, and extraLeadTimeDays must be numeric."},
            status_code=422,
        )
    ppm = store.defect_ppm_by_supplier.get(sku.get("supplier", ""), 95.0)
    mode_code = 1 if sku.get("shipFromHub") in AIR_HUBS else 0
    result = engine.simulate_sku_disruption(
        sku,
        defect_ppm=ppm,
        shipping_mode_code=mode_code,
        demand_spike_pct=demand_spike,
        otd_drop_pct=otd_drop,
        extra_lead_time_days=extra_lt,
    )
    return _json_response(result)


def _export_response(filename: str, content_type: str, body: str) -> Response:
    return Response(
        status_code=200,
        headers={
            "Content-Type": content_type,
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key, If-Match",
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
        description=body,
    )


@app.get("/api/v1/export/ledger")
def export_ledger(request: Request) -> Response:
    token = _get_bearer_token(request)
    if not store.get_session(token):
        return _json_response({"error": "Authentication required."}, status_code=401)
    qp = getattr(request, "query_params", None) or {}
    fmt = str(qp.get("format", "csv")).lower() if hasattr(qp, "get") else "csv"
    if fmt not in ("csv", "json"):
        return _json_response({"error": "format must be 'csv' or 'json'."}, status_code=422)
    items = store.get_ledger()
    date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if fmt == "json":
        return _export_response(
            f"kryon-ledger-{date_str}.json",
            "application/json; charset=utf-8",
            dumps_json({"exportedAt": datetime.now(timezone.utc).isoformat(), "count": len(items), "items": items}),
        )
    buf = io.StringIO()
    writer = csv.writer(buf, quoting=csv.QUOTE_MINIMAL)
    writer.writerow(
        [
            "SKU ID",
            "Component",
            "Category",
            "Supplier",
            "Origin",
            "Ship-From Hub",
            "Stock",
            "Reorder Point",
            "Safety Floor",
            "Batch Qty",
            "Unit Cost",
            "Lead Time Days",
            "LT Variance",
            "Reliability OTD%",
            "Risk Score",
            "Status",
            "PO ID",
            "PO Lifecycle",
            "Backup Split %",
            "Version",
        ]
    )
    for i in items:
        writer.writerow(
            [
                i.get("id", ""),
                i.get("name", ""),
                i.get("category", ""),
                i.get("supplier", ""),
                i.get("origin", ""),
                i.get("shipFromHub", ""),
                i.get("stock", 0),
                i.get("reorderPoint", 0),
                i.get("safetyStock", 0),
                i.get("batchQty", 0),
                i.get("unitCost", 0),
                i.get("leadTimeDays", 0),
                i.get("ltVariance", ""),
                i.get("reliability", 0),
                i.get("riskScore", 0),
                i.get("status", ""),
                i.get("poId") or "",
                i.get("poLifecycle") or "NONE",
                i.get("backupSplitPct", 0),
                i.get("version", 1),
            ]
        )
    return _export_response(f"kryon-ledger-{date_str}.csv", "text/csv; charset=utf-8", buf.getvalue())


@app.get("/api/v1/export/audit")
def export_audit(request: Request) -> Response:
    token = _get_bearer_token(request)
    if not store.get_session(token):
        return _json_response({"error": "Authentication required."}, status_code=401)
    qp = getattr(request, "query_params", None) or {}
    fmt = str(qp.get("format", "csv")).lower() if hasattr(qp, "get") else "csv"
    if fmt not in ("csv", "json"):
        return _json_response({"error": "format must be 'csv' or 'json'."}, status_code=422)
    entries = store.get_audit_log()
    date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if fmt == "json":
        return _export_response(
            f"kryon-audit-{date_str}.json",
            "application/json; charset=utf-8",
            dumps_json({"exportedAt": datetime.now(timezone.utc).isoformat(), "count": len(entries), "entries": entries}),
        )
    buf = io.StringIO()
    writer = csv.writer(buf, quoting=csv.QUOTE_MINIMAL)
    writer.writerow(["ID", "Timestamp", "Category", "Entity ID", "Action", "Actor", "Detail"])
    for e in entries:
        writer.writerow(
            [
                e.get("id", ""),
                e.get("ts", ""),
                e.get("category", ""),
                e.get("entityId", ""),
                e.get("action", ""),
                e.get("actor", ""),
                e.get("detail", ""),
            ]
        )
    return _export_response(f"kryon-audit-{date_str}.csv", "text/csv; charset=utf-8", buf.getvalue())


@app.websocket("/ws/telemetry")
async def ws_telemetry(websocket) -> None:
    last_seq = store.get_sync_status()["seq"]
    tick_elapsed = 0.0
    try:
        while True:
            await asyncio.sleep(0.5)
            tick_elapsed += 0.5

            sync = store.get_sync_status()
            if sync["seq"] != last_seq:
                last_seq = sync["seq"]
                await websocket.send_text(
                    dumps_json(
                        {
                            "type": "invalidate",
                            "seq": sync["seq"],
                            "scope": sync["scope"],
                            "ts": sync["ts"],
                        }
                    )
                )

            if tick_elapsed >= 7.5:
                tick_elapsed = 0.0
                delta = store.tick_random_delta()
                delta["type"] = "delta"
                await websocket.send_text(dumps_json(delta))
    except WebSocketDisconnect:
        return
    except Exception:
        return


@ws_telemetry.on_connect
def ws_connect(websocket) -> str:
    sync = store.get_sync_status()
    return dumps_json({"type": "hello", "seq": sync["seq"], "scope": "all", "ts": sync["ts"]})


@ws_telemetry.on_close
def ws_close(websocket) -> str:
    return ""


if __name__ == "__main__":
    port = int(os.getenv("KRYON_PORT", "8080"))
    lan_ip = _detect_lan_ip()
    print(f"[Kryon Backend] Local:   http://localhost:{port} (engine={engine.get_health()['model_version']})", flush=True)
    if lan_ip:
        print(f"[Kryon Backend] Network: http://{lan_ip}:{port}", flush=True)
    app.start(host="0.0.0.0", port=port)
