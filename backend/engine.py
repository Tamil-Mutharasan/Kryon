"""Kryon native Rust ML inference engine via stdlib ctypes.CDLL (zero Python ML deps).

Loads the 3 compiled native binaries strictly from kryon_rust_models/:
  - kryon_rust_models/eoq_regressor.dll       (6 f64 features)
      ["stock_ratio", "daily_burn", "lead_time_days", "lt_variance_days", "supplier_otd", "unit_cost"]
  - kryon_rust_models/delay_regressor_v2.dll  (12 f64 features)
      ["lead_time_days", "shipping_mode_code", "daily_burn", "unit_cost",
       "order_month", "order_dayofweek", "order_hour", "cat_otd", "region_otd",
       "Market", "Order Region", "Category Name"]
  - kryon_rust_models/late_classifier.dll     (12 f64 features)
      same 12-feature DataCo vector as delay_regressor_v2.dll
"""

from __future__ import annotations

from collections import deque
import ctypes
from datetime import datetime
import math
from pathlib import Path
import re
import threading
import time
from typing import Any

RUST_MODELS_DIR = Path(__file__).resolve().parent.parent / "kryon_rust_models"
EOQ_DLL_PATH = RUST_MODELS_DIR / "eoq_regressor.dll"
DELAY_V2_DLL_PATH = RUST_MODELS_DIR / "delay_regressor_v2.dll"
LATE_CLF_DLL_PATH = RUST_MODELS_DIR / "late_classifier.dll"

FEATURE_SCHEMA_HASH = "0x9A4F2C18"
MODEL_VERSION = "rust-native-v2"
L4_CAPEX_THRESHOLD_USD = 250_000.0
GLOBAL_OTD_MEAN = 45.31

AIR_HUBS = frozenset(("SZX", "TPE", "ICN", "MUC", "PEN", "NRT", "LAX", "AUS"))

# Exact OrdinalEncoder integer indices matching the compiled DataCo-trained Rust binaries.
MARKET_CODES: dict[str, float] = {
    "Africa": 0.0,
    "Europe": 1.0,
    "LATAM": 2.0,
    "Pacific Asia": 3.0,
    "USCA": 4.0,
}

REGION_CODES: dict[str, float] = {
    "Canada": 0.0,
    "Caribbean": 1.0,
    "Central Africa": 2.0,
    "Central America": 3.0,
    "Central Asia": 4.0,
    "East Africa": 5.0,
    "East of USA": 6.0,
    "Eastern Asia": 7.0,
    "Eastern Europe": 8.0,
    "North Africa": 9.0,
    "Northern Europe": 10.0,
    "Oceania": 11.0,
    "South America": 12.0,
    "South Asia": 13.0,
    "South of  USA ": 14.0,
    "Southeast Asia": 15.0,
    "Southern Africa": 16.0,
    "Southern Europe": 17.0,
    "US Center ": 18.0,
    "West Africa": 19.0,
    "West Asia": 20.0,
    "West of USA ": 21.0,
    "Western Europe": 22.0,
}

CATEGORY_CODES: dict[str, float] = {
    "Accessories": 0.0,
    "Cameras ": 8.0,
    "Computers": 13.0,
    "Consumer Electronics": 14.0,
    "Electronics": 16.0,
    "Video Games": 46.0,
}

CAT_OTD_MAP: dict[str, float] = {
    "Accessories": 42.82,
    "Cameras ": 38.59,
    "Computers": 48.08,
    "Consumer Electronics": 45.21,
    "Electronics": 44.71,
    "Video Games": 46.80,
}

REGION_OTD_MAP: dict[str, float] = {
    "Canada": 49.41,
    "Caribbean": 47.30,
    "Central Africa": 39.94,
    "Central America": 45.23,
    "Central Asia": 43.82,
    "East Africa": 44.25,
    "East of USA": 44.92,
    "Eastern Asia": 46.43,
}

HUB_TO_DATACO_GEO: dict[str, tuple[str, str]] = {
    "SZX": ("Pacific Asia", "Eastern Asia"),
    "TPE": ("Pacific Asia", "Eastern Asia"),
    "ICN": ("Pacific Asia", "Eastern Asia"),
    "NRT": ("Pacific Asia", "Eastern Asia"),
    "PEN": ("Pacific Asia", "Southeast Asia"),
    "SIN": ("Pacific Asia", "Southeast Asia"),
    "MUC": ("Europe", "Western Europe"),
    "RTM": ("Europe", "Western Europe"),
    "LAX": ("USCA", "West of USA "),
    "AUS": ("USCA", "US Center "),
}

CATEGORY_TO_DATACO_CAT: dict[str, str] = {
    "GPU": "Computers",
    "CPU": "Computers",
    "STORAGE": "Computers",
    "NETWORK": "Computers",
    "VRAM": "Electronics",
    "MEMORY": "Electronics",
    "FOUNDRY": "Electronics",
    "SUBSTRATE": "Electronics",
    "POWER": "Consumer Electronics",
    "THERMAL": "Consumer Electronics",
    "CHASSIS": "Consumer Electronics",
}

MODEL_METRICS: dict[str, Any] = {
    "dataset": "DataCoSupplyChainDataset.csv",
    "rows_used": 180519,
    "eoq_regressor": {"r2": 0.9996, "mae": 0.0608, "rmse": 0.137, "model_type": "rust_native_dll"},
    "delay_regressor_v2": {"mae": 0.9833, "rmse": 1.2667, "r2": 0.2926, "model_type": "rust_native_dll"},
    "late_classifier": {"accuracy": 0.721, "f1": 0.69, "roc_auc": 0.7926, "model_type": "rust_native_dll"},
}


def _safe_float(value: Any, default: float = 0.0, lo: float | None = None, hi: float | None = None) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        v = default
    if not math.isfinite(v):
        v = default
    if lo is not None:
        v = max(lo, v)
    if hi is not None:
        v = min(hi, v)
    return v


def _parse_lt_variance(value: Any) -> float:
    if isinstance(value, (int, float)):
        return _safe_float(value, 0.0, -30.0, 60.0)
    match = re.search(r"-?\d+(?:\.\d+)?", str(value))
    return _safe_float(match.group(0), 0.0, -30.0, 60.0) if match else 0.0


def _lin_map(value: float, in_lo: float, in_hi: float, out_lo: float, out_hi: float) -> float:
    """Smooth clamped linear projection between Kryon industrial scale and DataCo training domain."""
    if in_hi <= in_lo:
        return out_lo
    t = max(0.0, min(1.0, (value - in_lo) / (in_hi - in_lo)))
    return out_lo + t * (out_hi - out_lo)


def _calibrate_for_dataco(
    stock_ratio: float,
    daily_burn: float,
    lead_time_days: float,
    lt_var_days: float,
    supplier_otd: float,
    unit_cost: float,
    shipping_mode_code: float,
) -> dict[str, float]:
    cal_stock_ratio = _safe_float(stock_ratio, 1.0, 0.25, 1.85)
    clamped_burn = _safe_float(daily_burn, 1.0, 1.0, 60.0)
    clamped_lt = _safe_float(lead_time_days, 1.0, 1.0, 35.0)
    cal_burn = _lin_map(clamped_burn, 1.0, 60.0, 1.0, 5.0)
    cal_lt = _lin_map(clamped_lt, 1.0, 35.0, 1.0, 6.0)
    cal_lt_var = _lin_map(lt_var_days, 0.0, 20.0, 0.0, 4.0)
    cal_otd = _lin_map(supplier_otd, 70.0, 99.9, 40.0, 95.0)
    cal_cost = _lin_map(unit_cost, 10.0, 4000.0, 10.0, 1500.0)
    cal_ship = _safe_float(shipping_mode_code, 1.0, 0.0, 3.0)
    return {
        "stock_ratio": cal_stock_ratio,
        "daily_burn": cal_burn,
        "lead_time_days": cal_lt,
        "lt_variance_days": cal_lt_var,
        "supplier_otd": cal_otd,
        "unit_cost": cal_cost,
        "shipping_mode_code": cal_ship,
        "burn_scale": clamped_burn / max(0.1, cal_burn),
        "lt_scale": clamped_lt / max(1.0, cal_lt),
    }


def _risk_level_from_pct(pct: float) -> str:
    if pct < 35.0:
        return "LOW"
    if pct <= 65.0:
        return "MEDIUM"
    return "HIGH"


class KryonInferenceEngine:
    """Native compiled Rust DLL inference engine (zero Python ML dependencies)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._latencies_us: deque[float] = deque(maxlen=256)
        self.model_version: str = MODEL_VERSION
        self.fallback_active = False
        self._load_and_bind()

    def _require_dll(self, path: Path) -> ctypes.CDLL:
        if not path.is_file():
            raise FileNotFoundError(f"[KryonEngine] Required native Rust binary missing: {path}")
        return ctypes.CDLL(str(path))

    def _load_and_bind(self) -> None:
        self._eoq_lib = self._require_dll(EOQ_DLL_PATH)
        self._delay_lib = self._require_dll(DELAY_V2_DLL_PATH)
        self._late_lib = self._require_dll(LATE_CLF_DLL_PATH)

        dbl_ptr = ctypes.POINTER(ctypes.c_double)

        self._eoq_one = self._eoq_lib.eoq_regressor_predict_one
        self._eoq_one.argtypes = [dbl_ptr, ctypes.c_size_t]
        self._eoq_one.restype = ctypes.c_double
        self._eoq_batch = self._eoq_lib.eoq_regressor_predict_batch
        self._eoq_batch.argtypes = [dbl_ptr, dbl_ptr, ctypes.c_size_t, ctypes.c_size_t]
        self._eoq_batch.restype = None

        self._delay_one = self._delay_lib.delay_regressor_v2_predict_one
        self._delay_one.argtypes = [dbl_ptr, ctypes.c_size_t]
        self._delay_one.restype = ctypes.c_double
        self._delay_batch = self._delay_lib.delay_regressor_v2_predict_batch
        self._delay_batch.argtypes = [dbl_ptr, dbl_ptr, ctypes.c_size_t, ctypes.c_size_t]
        self._delay_batch.restype = None

        self._late_proba_one = self._late_lib.late_classifier_predict_proba_one
        self._late_proba_one.argtypes = [dbl_ptr, ctypes.c_size_t]
        self._late_proba_one.restype = ctypes.c_double
        self._late_cls_one = self._late_lib.late_classifier_predict_one
        self._late_cls_one.argtypes = [dbl_ptr, ctypes.c_size_t]
        self._late_cls_one.restype = ctypes.c_ubyte
        self._late_batch = self._late_lib.late_classifier_predict_batch
        self._late_batch.argtypes = [dbl_ptr, dbl_ptr, ctypes.c_size_t, ctypes.c_size_t]
        self._late_batch.restype = None

        # Warm all 3 native DLLs once so p99_inference_us reflects real native latency immediately at boot.
        dummy_6 = (ctypes.c_double * 6)(0.44, 1.33, 3.43, 0.68, 84.5, 686.0)
        dummy_12 = (ctypes.c_double * 12)(3.43, 1.0, 1.33, 686.0, 12.0, 1.0, 14.0, 48.08, 46.43, 3.0, 7.0, 13.0)
        t0 = time.perf_counter_ns()
        _ = self._eoq_one(dummy_6, 6)
        _ = self._delay_one(dummy_12, 12)
        _ = self._late_proba_one(dummy_12, 12)
        warm_us = (time.perf_counter_ns() - t0) / 1000.0
        self._record_latency(max(1.0, warm_us))

    def _build_12_row(self, f: dict[str, Any], cal: dict[str, float]) -> list[float]:
        market = str(f.get("market") or "Pacific Asia")
        region = str(f.get("order_region") or "Eastern Asia")
        category = str(f.get("category_name") or "Electronics")
        base_cat_otd = CAT_OTD_MAP.get(category, GLOBAL_OTD_MEAN)
        base_region_otd = REGION_OTD_MAP.get(region, GLOBAL_OTD_MEAN)
        otd_drop = _safe_float(f.get("otd_drop_pct"), 0.0, 0.0, 25.0)
        cat_otd = max(34.0, base_cat_otd - otd_drop * 0.6)
        region_otd = max(40.0, base_region_otd - otd_drop * 0.4)
        return [
            cal["lead_time_days"],
            cal["shipping_mode_code"],
            cal["daily_burn"],
            cal["unit_cost"],
            _safe_float(f.get("order_month"), 1.0, 1.0, 12.0),
            _safe_float(f.get("order_dayofweek"), 0.0, 0.0, 6.0),
            _safe_float(f.get("order_hour"), 12.0, 0.0, 23.0),
            cat_otd,
            region_otd,
            MARKET_CODES.get(market, -1.0),
            REGION_CODES.get(region, -1.0),
            CATEGORY_CODES.get(category, -1.0),
        ]

    def extract_features(
        self,
        sku: dict[str, Any],
        defect_ppm: float = 95.0,
        shipping_mode_code: int = 1,
        now_dt: datetime | None = None,
    ) -> dict[str, Any]:
        reorder_pt = max(1.0, float(sku.get("reorderPoint", 1)))
        stock = float(sku.get("stock", 0))
        burn_series = sku.get("burnRate14d") or []
        if len(burn_series) >= 2:
            daily_burn = max(1.0, (float(burn_series[0]) - float(burn_series[-1])) / (len(burn_series) - 1))
        else:
            daily_burn = 6.0

        hub = str(sku.get("shipFromHub", "TPE")).upper()
        market, order_region = HUB_TO_DATACO_GEO.get(hub, ("Pacific Asia", "Eastern Asia"))
        kryon_cat = str(sku.get("category", "VRAM")).upper()
        dataco_cat = CATEGORY_TO_DATACO_CAT.get(kryon_cat, "Electronics")
        dt = now_dt or datetime.now()

        return {
            "stock_ratio": round(stock / reorder_pt, 4),
            "daily_burn": round(daily_burn, 4),
            "lead_time_days": float(sku.get("leadTimeDays", 14)),
            "lt_variance_days": _parse_lt_variance(sku.get("ltVariance", 0.0)),
            "supplier_otd": float(sku.get("reliability", 95.0)),
            "unit_cost": float(sku.get("unitCost", 100.0)),
            "batch_qty": float(sku.get("batchQty", 100)),
            "defect_ppm": float(defect_ppm),
            "shipping_mode_code": float(shipping_mode_code),
            "order_month": float(dt.month),
            "order_dayofweek": float(dt.weekday()),
            "order_hour": float(dt.hour),
            "market": market,
            "order_region": order_region,
            "category_name": dataco_cat,
        }

    def _apply_rules(
        self,
        stock_ratio: float,
        lt_var: float,
        daily_burn: float,
        supplier_otd: float,
        unit_cost: float,
        batch_qty: float,
        pred_delay: float,
    ) -> tuple[str, int]:
        batch_total = unit_cost * batch_qty
        effective_delay = max(lt_var, pred_delay)

        if batch_total >= L4_CAPEX_THRESHOLD_USD and stock_ratio < 1.05:
            return (
                "L4_CAPEX_GATE",
                min(99, max(65, round(74 + max(0.0, 1.05 - stock_ratio) * 28 + effective_delay * 1.6))),
            )
        if stock_ratio <= 0.65:
            if effective_delay >= 2.0:
                return (
                    "EXPEDITE_AIR",
                    min(99, round(86 + (0.65 - stock_ratio) * 18 + effective_delay * 1.5)),
                )
            return (
                "QUEUE_PO",
                min(89, round(70 + (0.65 - stock_ratio) * 22 + (5 if daily_burn > 15 else 0))),
            )
        if batch_total > 50_000 and stock_ratio < 1.05:
            return (
                "L4_CAPEX_GATE",
                min(78, round(58 + (1.05 - stock_ratio) * 28 + (6 if supplier_otd < 95 else 0))),
            )
        return (
            "HOLD_NOMINAL",
            max(8, min(48, round(36 - (stock_ratio - 0.65) * 24 + (100.0 - supplier_otd)))),
        )

    def _record_latency(self, us: float) -> None:
        with self._lock:
            self._latencies_us.append(us)

    def score_features(self, feats: dict[str, Any]) -> dict[str, Any]:
        """Score a single feature dict via the 3 native Rust DLLs."""
        t0 = time.perf_counter_ns()
        dt = datetime.now()

        stock_ratio = _safe_float(feats.get("stock_ratio"), 1.0, 0.0, 100.0)
        daily_burn = _safe_float(feats.get("daily_burn"), 6.0, 0.1, 100_000.0)
        lead_time_days = _safe_float(feats.get("lead_time_days"), 14.0, 0.0, 365.0)
        lt_var_days = _safe_float(feats.get("lt_variance_days"), 0.0, -30.0, 60.0)
        supplier_otd = _safe_float(feats.get("supplier_otd"), 95.0, 0.0, 100.0)
        unit_cost = _safe_float(feats.get("unit_cost"), 100.0, 0.01, 1_000_000.0)
        batch_qty = _safe_float(feats.get("batch_qty"), 120.0, 1.0, 1_000_000.0)
        shipping_mode_code = _safe_float(feats.get("shipping_mode_code"), 1.0, 0.0, 3.0)

        cal = _calibrate_for_dataco(
            stock_ratio=stock_ratio,
            daily_burn=daily_burn,
            lead_time_days=lead_time_days,
            lt_var_days=lt_var_days,
            supplier_otd=supplier_otd,
            unit_cost=unit_cost,
            shipping_mode_code=shipping_mode_code,
        )
        enriched = {
            **feats,
            "order_month": feats.get("order_month", dt.month),
            "order_dayofweek": feats.get("order_dayofweek", dt.weekday()),
            "order_hour": feats.get("order_hour", dt.hour),
        }

        x6 = (ctypes.c_double * 6)(
            cal["stock_ratio"],
            cal["daily_burn"],
            cal["lead_time_days"],
            cal["lt_variance_days"],
            cal["supplier_otd"],
            cal["unit_cost"],
        )
        row12 = self._build_12_row(enriched, cal)
        x12 = (ctypes.c_double * 12)(*row12)

        raw_eoq = _safe_float(self._eoq_one(x6, 6), 1.0, 0.1, 100_000.0)
        raw_delay = _safe_float(self._delay_one(x12, 12), 0.0, 0.0, 180.0)
        late_prob = _safe_float(self._late_proba_one(x12, 12), 0.0, 0.0, 1.0)

        recommended_eoq = max(20, int(round(raw_eoq * cal["burn_scale"] * cal["lt_scale"])))
        predicted_delay = round(max(0.0, raw_delay * (cal["lt_scale"] / 2.5)), 2)
        late_risk_pct = round(late_prob * 100.0, 1)
        late_risk_level = _risk_level_from_pct(late_risk_pct)

        verdict, risk_score = self._apply_rules(
            stock_ratio=stock_ratio,
            lt_var=lt_var_days,
            daily_burn=daily_burn,
            supplier_otd=supplier_otd,
            unit_cost=unit_cost,
            batch_qty=batch_qty,
            pred_delay=predicted_delay,
        )

        elapsed_us = (time.perf_counter_ns() - t0) / 1000.0
        self._record_latency(max(1.0, elapsed_us))

        return {
            "recommendedEoq": recommended_eoq,
            "predictedDelayDays": predicted_delay,
            "lateRiskPct": late_risk_pct,
            "lateRiskLevel": late_risk_level,
            "modelVersion": self.model_version,
            "verdict": verdict,
            "riskScore": int(risk_score),
            "inferenceUs": round(elapsed_us, 1),
        }

    def score_sku(
        self,
        sku: dict[str, Any],
        defect_ppm: float = 95.0,
        shipping_mode_code: int = 1,
    ) -> dict[str, Any]:
        feats = self.extract_features(
            sku,
            defect_ppm=defect_ppm,
            shipping_mode_code=shipping_mode_code,
            now_dt=datetime.now(),
        )
        return self.score_features(feats)

    def simulate_sku_disruption(
        self,
        sku: dict[str, Any],
        defect_ppm: float = 95.0,
        shipping_mode_code: int = 1,
        demand_spike_pct: float = 0.0,
        otd_drop_pct: float = 0.0,
        extra_lead_time_days: float = 0.0,
    ) -> dict[str, Any]:
        """Read-only What-If disruption simulation across all 3 native Rust DLLs."""
        t0 = time.perf_counter_ns()
        demand_spike = _safe_float(demand_spike_pct, 0.0, -30.0, 100.0)
        otd_drop = _safe_float(otd_drop_pct, 0.0, 0.0, 25.0)
        extra_lt = _safe_float(extra_lead_time_days, 0.0, 0.0, 30.0)

        base_feats = self.extract_features(
            sku,
            defect_ppm=defect_ppm,
            shipping_mode_code=shipping_mode_code,
            now_dt=datetime.now(),
        )
        sim_feats = {
            **base_feats,
            "daily_burn": round(max(0.1, float(base_feats["daily_burn"]) * (1.0 + demand_spike / 100.0)), 4),
            "supplier_otd": round(max(0.0, float(base_feats["supplier_otd"]) - otd_drop), 4),
            "lead_time_days": round(float(base_feats["lead_time_days"]) + extra_lt, 4),
            "lt_variance_days": round(float(base_feats["lt_variance_days"]) + extra_lt * 0.6, 4),
            "otd_drop_pct": otd_drop,
        }

        unit_cost = float(base_feats["unit_cost"])
        base_raw = self.score_features(base_feats)
        sim_raw = self.score_features(sim_feats)

        def _pack(res: dict[str, Any]) -> dict[str, Any]:
            est_val = round(float(res["recommendedEoq"]) * unit_cost, 2)
            return {
                "recommendedEoq": int(res["recommendedEoq"]),
                "predictedDelayDays": float(res["predictedDelayDays"]),
                "lateRiskPct": float(res["lateRiskPct"]),
                "lateRiskLevel": str(res["lateRiskLevel"]),
                "estimatedOrderValue": est_val,
                "triggersL4Gate": est_val >= L4_CAPEX_THRESHOLD_USD,
            }

        baseline = _pack(base_raw)
        simulated = _pack(sim_raw)
        elapsed_us = round((time.perf_counter_ns() - t0) / 1000.0, 1)

        return {
            "skuId": str(sku.get("id", "")),
            "baseline": baseline,
            "simulated": simulated,
            "deltas": {
                "eoqDelta": simulated["recommendedEoq"] - baseline["recommendedEoq"],
                "delayDeltaDays": round(simulated["predictedDelayDays"] - baseline["predictedDelayDays"], 2),
                "lateRiskDeltaPct": round(simulated["lateRiskPct"] - baseline["lateRiskPct"], 1),
                "valueDelta": round(simulated["estimatedOrderValue"] - baseline["estimatedOrderValue"], 2),
            },
            "inferenceUs": elapsed_us,
        }

    def score_batch(
        self,
        skus: list[dict[str, Any]],
        defect_ppm_by_supplier: dict[str, float] | None = None,
    ) -> list[dict[str, Any]]:
        n = len(skus)
        if n == 0:
            return []

        t0 = time.perf_counter_ns()
        now_dt = datetime.now()
        feats_list = [
            self.extract_features(
                sku,
                defect_ppm=(defect_ppm_by_supplier or {}).get(sku.get("supplier", ""), 95.0),
                shipping_mode_code=1 if sku.get("shipFromHub") in AIR_HUBS else 0,
                now_dt=now_dt,
            )
            for sku in skus
        ]
        cal_list = [
            _calibrate_for_dataco(
                stock_ratio=f["stock_ratio"],
                daily_burn=f["daily_burn"],
                lead_time_days=f["lead_time_days"],
                lt_var_days=f["lt_variance_days"],
                supplier_otd=f["supplier_otd"],
                unit_cost=f["unit_cost"],
                shipping_mode_code=f["shipping_mode_code"],
            )
            for f in feats_list
        ]

        flat_6: list[float] = []
        flat_12: list[float] = []
        for f, c in zip(feats_list, cal_list):
            flat_6.extend(
                [
                    c["stock_ratio"],
                    c["daily_burn"],
                    c["lead_time_days"],
                    c["lt_variance_days"],
                    c["supplier_otd"],
                    c["unit_cost"],
                ]
            )
            flat_12.extend(self._build_12_row(f, c))

        x6_buf = (ctypes.c_double * (n * 6))(*flat_6)
        x12_buf = (ctypes.c_double * (n * 12))(*flat_12)
        out_eoq = (ctypes.c_double * n)()
        out_delay = (ctypes.c_double * n)()
        out_late = (ctypes.c_double * n)()

        self._eoq_batch(x6_buf, out_eoq, n, 6)
        self._delay_batch(x12_buf, out_delay, n, 12)
        self._late_batch(x12_buf, out_late, n, 12)

        total_us = (time.perf_counter_ns() - t0) / 1000.0
        per_sku_us = round(total_us / n, 1)
        self._record_latency(max(1.0, per_sku_us))

        results: list[dict[str, Any]] = []
        for idx, (sku, f, c) in enumerate(zip(skus, feats_list, cal_list)):
            raw_eoq = _safe_float(out_eoq[idx], 1.0, 0.1, 100_000.0)
            raw_delay = _safe_float(out_delay[idx], 0.0, 0.0, 180.0)
            raw_prob = _safe_float(out_late[idx], 0.0, 0.0, 1.0)
            recommended_eoq = max(20, int(round(raw_eoq * c["burn_scale"] * c["lt_scale"])))
            predicted_delay = round(max(0.0, raw_delay * (c["lt_scale"] / 2.5)), 2)
            late_risk_pct = round(raw_prob * 100.0, 1)
            late_risk_level = _risk_level_from_pct(late_risk_pct)
            verdict, risk_score = self._apply_rules(
                stock_ratio=f["stock_ratio"],
                lt_var=f["lt_variance_days"],
                daily_burn=f["daily_burn"],
                supplier_otd=f["supplier_otd"],
                unit_cost=f["unit_cost"],
                batch_qty=f.get("batch_qty", recommended_eoq),
                pred_delay=predicted_delay,
            )
            results.append(
                {
                    "id": sku.get("id", ""),
                    "recommendedEoq": recommended_eoq,
                    "predictedDelayDays": predicted_delay,
                    "lateRiskPct": late_risk_pct,
                    "lateRiskLevel": late_risk_level,
                    "modelVersion": self.model_version,
                    "verdict": verdict,
                    "riskScore": int(risk_score),
                    "inferenceUs": per_sku_us,
                }
            )
        return results

    def get_health(self) -> dict[str, Any]:
        with self._lock:
            samples = sorted(self._latencies_us)
        p99_us = int(round(samples[min(len(samples) - 1, int(len(samples) * 0.99))])) if samples else 0
        return {
            "model_version": self.model_version,
            "feature_schema_hash": FEATURE_SCHEMA_HASH,
            "p99_inference_us": p99_us,
            "fallback_active": self.fallback_active,
            "drift_status": "NOMINAL",
            "metrics": MODEL_METRICS,
        }
