"""msgspec.Struct schemas matching frontend contracts in src/types/kryon.ts."""

from __future__ import annotations

from typing import Any
import msgspec


class AuditEvent(msgspec.Struct):
    ts: str
    msg: str


class LedgerItem(msgspec.Struct):
    id: str
    name: str
    category: str
    supplier: str
    origin: str
    shipFromHub: str
    stock: int
    reorderPoint: int
    safetyStock: int
    batchQty: int
    unitCost: float
    leadTimeDays: int
    ltVariance: str
    riskScore: int
    status: str
    reliability: float
    burnRate14d: list[int]
    rationale: str
    auditHistory: list[AuditEvent]
    version: int = 1
    poLifecycle: str = "NONE"
    poId: str | None = None
    l4Reason: str | None = None
    backupSplitPct: int = 0


class ShipmentItem(msgspec.Struct):
    id: str
    mode: str
    cargo: str
    carrier: str
    from_hub: str = msgspec.field(name="from")
    to: str = "AUS"
    altFrom: str = "AUS"
    sku: str = ""
    etaVariance: str = "+0h 00m"
    status: str = "On Schedule"
    rerouted: bool = False
    temp: str = "19.0°C"
    humidity: str = "40% RH"
    progress: float = 0.0


class HubNode(msgspec.Struct):
    id: str
    name: str
    x: int
    y: int
    coords: str
    status: str


class SupplierItem(msgspec.Struct):
    id: str
    name: str
    region: str
    tier: str
    otd: float
    otdTrend6m: list[float]
    defectPpm: int
    ltVariance: str
    activePOs: int


class MetricPoint(msgspec.Struct):
    label: str
    volume: int
    safety: int
    savings: float


class LoginRequest(msgspec.Struct):
    email: str = ""
    password: str = ""


class OperatorInfo(msgspec.Struct):
    id: str
    name: str
    email: str
    clearance: str


class LoginResponse(msgspec.Struct):
    token: str
    operator: OperatorInfo


class OrderActionRequest(msgspec.Struct):
    action: str = "APPROVE_PO"
    qty: int | None = None
    stage: str | None = None
    l4Reason: str | None = None
    backupSplitPct: int | None = None
    stock: int | None = None
    delta: int | None = None
    version: int | None = None


class BulkOrderActionRequest(msgspec.Struct):
    ids: list[str]
    action: str = "APPROVE_PO"


class RerouteRequest(msgspec.Struct):
    id: str
    mode: str = "AUTO"


class SimulatorCommitRequest(msgspec.Struct):
    id: str
    rpt: int
    batch: int
    version: int | None = None


class InferenceFeatures(msgspec.Struct):
    stockRatio: float = 1.0
    dailyBurn: float = 6.0
    leadTimeDays: float = 14.0
    ltVarianceDays: float = 0.0
    supplierOtd: float = 95.0
    unitCost: float = 100.0
    batchQty: int = 100
    defectPpm: float = 90.0
    shippingModeCode: int = 1


class InferRequest(msgspec.Struct):
    skuId: str = ""
    features: InferenceFeatures | None = None


class BatchInferRequest(msgspec.Struct):
    count: int = 0


class InferenceResult(msgspec.Struct):
    recommendedEoq: int
    predictedDelayDays: float
    lateRiskPct: float
    lateRiskLevel: str
    modelVersion: str
    verdict: str
    riskScore: int
    inferenceUs: float


class EngineHealthStatus(msgspec.Struct):
    model_version: str
    feature_schema_hash: str
    p99_inference_us: int
    fallback_active: bool
    drift_status: str
    metrics: dict[str, Any] | None = None


class WsTelemetryDelta(msgspec.Struct):
    skuId: str
    ts: str
    stock: int | None = None
    burnDelta: int | None = None
    riskScore: int | None = None
    status: str | None = None
    version: int | None = None


encoder = msgspec.json.Encoder()
decoder = msgspec.json.Decoder()


def dumps_json(obj: Any) -> str:
    """Fast msgspec JSON serialization to UTF-8 str."""
    return encoder.encode(obj).decode("utf-8")


def loads_json(raw: str | bytes | None) -> Any:
    """Safe msgspec JSON parsing."""
    if not raw:
        return {}
    if isinstance(raw, str):
        return decoder.decode(raw.encode("utf-8"))
    return decoder.decode(raw)
