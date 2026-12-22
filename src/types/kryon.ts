export type ThemeMode = 'dark' | 'light';

export type FilterModeId =
  | 'PAPER_HALFTONE'
  | 'CRIMSON_NOIR'
  | 'SIGNAL_RED'
  | 'THERMAL_ENGRAVE';

export type Model3DId =
  | 'rtx5090'
  | 'ddr5_ram'
  | 'cpu_die'
  | 'nvme_gen5'
  | 'turbo_fan'
  | 'atx_psu'
  | 'rack_4u'
  | 'vapor_cooler'
  | 'freighter_jet'
  | 'cargo_vessel'
  | 'sat_globe'
  | 'wafer_300mm'
  | 'euv_optics'
  | 'cowos_robot'
  | 'data_hypercube'
  | 'auth_vault'
  | 'optic_helix'
  | 'decision_tree'
  | 'forest_grid'
  | 'arena_slab';

export type HardwareCategory =
  | 'GPU'
  | 'VRAM'
  | 'FOUNDRY'
  | 'SUBSTRATE'
  | 'CPU'
  | 'MEMORY'
  | 'POWER'
  | 'THERMAL'
  | 'STORAGE'
  | 'NETWORK'
  | 'CHASSIS';

export type OrderStatus =
  | 'Optimal'
  | 'Restock Alert'
  | 'In Transit'
  | 'Pending Approval'
  | 'Critical';

export type FreightStatus =
  | 'On Schedule'
  | 'Delayed'
  | 'Critical Delay'
  | 'Customs Hold'
  | 'Rerouted';

export type OrderActionType = 'APPROVE_PO' | 'FLAG_AUDIT' | 'OVERRIDE_QTY' | 'ADJUST_STOCK';
export type PoLifecycleStage =
  | 'NONE'
  | 'DRAFT'
  | 'PENDING_L4'
  | 'ISSUED'
  | 'IN_TRANSIT'
  | 'GRN_RECEIVED'
  | 'MATCHED_3WAY';
export type L4ReasonCode =
  | 'Expedite Assembly'
  | 'Yield Drop Hedge'
  | 'Contract Pre-Buy'
  | 'Manual Override';
export type ShiftKey = 'A' | 'B' | 'C';
export type TimeRange = '24H' | '7D' | '30D';
export type ApiMode = 'MOCK' | 'LIVE';

export interface FilterPreset {
  id: FilterModeId;
  label: string;
  bgHex: string;
  fgRgb: [number, number, number];
  echoRgb: [number, number, number];
  textOnStage: string;
  starColor: string;
}

export interface ModelOption {
  id: Model3DId;
  label: string;
}

export interface CompiledModelSlot {
  id: string;
  name: string;
  runtime: string;
  depth: number;
  trees: number;
  features: number;
  dtype: string;
  latencyMs: number;
  active: boolean;
  endpoint: string;
  desc: string;
}

export interface SkuFeatureVector {
  stockRatio: number;
  dailyBurn: number;
  leadTimeDays: number;
  ltVarianceDays: number;
  supplierOtd: number;
  unitCost: number;
  batchQty: number;
}

export interface DecisionTreeEvalResult {
  activeNodes: string[];
  traceStr: string;
  verdict: 'EXPEDITE_AIR' | 'QUEUE_PO' | 'L4_CAPEX_GATE' | 'HOLD_NOMINAL';
  riskScore: number;
  recommendedEoq: number;
}

export interface TickerItem {
  skuId: string;
  sym: string;
  price: string;
  delta: string;
  up: boolean;
}

export type AuditLogCategory = 'PO' | 'LOGISTICS' | 'POLICY' | 'OVERRIDE';
export type RowDensity = 'comfortable' | 'compact';

export interface ImmutableAuditEntry {
  id: number;
  ts: string;
  category: AuditLogCategory;
  entityId: string;
  action: string;
  detail: string;
  actor: string;
}

export interface AuditEvent {
  ts: string;
  msg: string;
}

export interface LedgerItem {
  id: string;
  name: string;
  category: HardwareCategory;
  supplier: string;
  origin: string;
  shipFromHub: string;
  stock: number;
  reorderPoint: number;
  safetyStock: number;
  batchQty: number;
  unitCost: number;
  leadTimeDays: number;
  ltVariance: string;
  riskScore: number;
  status: OrderStatus;
  reliability: number;
  burnRate14d: number[];
  rationale: string;
  treeTrace?: string;
  poLifecycle?: PoLifecycleStage;
  poId?: string;
  grnReceivedPoId?: string;
  l4Reason?: string;
  backupSplitPct?: number;
  version?: number;
  auditHistory: AuditEvent[];
}

export interface MetricPoint {
  label: string;
  volume: number;
  safety: number;
  savings: number;
}

export interface HubNode {
  id: string;
  name: string;
  x: number;
  y: number;
  coords: string;
  status: 'Nominal' | 'Strike Delay' | 'Bottleneck' | 'Yield Alert';
}

export interface ShipmentItem {
  id: string;
  mode: 'AIR' | 'SEA';
  cargo: string;
  carrier: string;
  from: string;
  to: string;
  altFrom: string;
  sku: string;
  etaVariance: string;
  status: FreightStatus;
  rerouted: boolean;
  temp: string;
  humidity: string;
  progress: number;
}

export interface SupplierItem {
  id: string;
  name: string;
  region: string;
  tier: string;
  otd: number;
  otdTrend6m: number[];
  defectPpm: number;
  ltVariance: string;
  activePOs: number;
}

export interface DecisionEvent {
  id: number;
  ts: string;
  lastTsMs?: number;
  sku: string;
  severity: 'critical' | 'info';
  message: string;
  count?: number;
}

export interface ApiEndpointContract {
  method: 'GET' | 'POST' | 'WS';
  path: string;
  desc: string;
  response: string;
}

export interface ApiConfig {
  mode: ApiMode;
  baseUrl: string;
  wsUrl: string;
  authToken: string;
  timeoutMs: number;
  autoFallbackToMock: boolean;
}

export interface ApiRequestMeta {
  latencyMs: number;
  source: 'MOCK' | 'LIVE' | 'LIVE_ERR';
  timestamp: string;
  endpoint: string;
  method: string;
  status: number;
}

export interface ApiLogEntry extends ApiRequestMeta {
  payload?: unknown;
  error?: string;
}

export interface ApiResponse<T> {
  data: T;
  meta: ApiRequestMeta;
}

export interface AuthSession {
  token: string;
  operator: {
    id: string;
    name: string;
    email: string;
    clearance: string;
  };
}

export interface ReorderSimulatorState {
  simSkuId: string;
  demandSurge: number;
  ltDelay: number;
  bufferMult: number;
}

export interface ToastItem {
  id: number;
  message: string;
  dedupeKey?: string;
  count?: number;
  undoId?: number;
}

export interface HumanInsight {
  tone: 'critical' | 'warning' | 'good';
  headline: string;
  summary: string;
}

export interface WsTelemetryDelta {
  type?: 'delta' | 'invalidate' | 'hello';
  skuId?: string;
  stock?: number;
  burnDelta?: number;
  riskScore?: number;
  status?: OrderStatus;
  version?: number;
  seq?: number;
  scope?: string;
  ts: string;
}

export interface MetricsPayload {
  shift: ShiftKey;
  range: TimeRange;
  onHandValuation: number;
  qtdPoolM: number;
  accuracyPct: string;
  cycleHrs: string;
  criticalCount: number;
  pendingPoCount: number;
  delayedShipmentsCount: number;
  excessCapitalTotal: number;
  excessCapitalCount: number;
  topExcessSkuId: string | null;
  seq: number;
  series: MetricPoint[];
}

export interface AlertsStatePayload {
  ackedAlerts: string[];
  snoozedAlerts: Record<string, number>;
  decisionFeed: DecisionEvent[];
}

export interface MlPrediction {
  id: string;
  recommendedEoq: number;
  predictedDelayDays: number;
  lateRiskPct?: number;
  lateRiskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  modelVersion?: string;
  verdict: 'EXPEDITE_AIR' | 'QUEUE_PO' | 'L4_CAPEX_GATE' | 'HOLD_NOMINAL';
  riskScore: number;
  inferenceUs: number;
}

export interface MlModelMetrics {
  dataset?: string;
  rows_used?: number;
  eoq_regressor?: { r2?: number; mae?: number; rmse?: number; model_type?: string };
  delay_regressor_v2?: { mae?: number; rmse?: number; r2?: number; model_type?: string };
  late_classifier?: { accuracy?: number; f1?: number; roc_auc?: number; model_type?: string };
}

export interface SimulationScenarioResult {
  recommendedEoq: number;
  predictedDelayDays: number;
  lateRiskPct: number;
  lateRiskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  estimatedOrderValue: number;
  triggersL4Gate: boolean;
}

export interface SimulationResponse {
  skuId: string;
  baseline: SimulationScenarioResult;
  simulated: SimulationScenarioResult;
  deltas: {
    eoqDelta: number;
    delayDeltaDays: number;
    lateRiskDeltaPct: number;
    valueDelta: number;
  };
  inferenceUs: number;
}

export interface EngineHealthStatus {
  model_version: string;
  feature_schema_hash: string;
  p99_inference_us: number;
  fallback_active: boolean;
  drift_status: 'NOMINAL' | 'DRIFT_WATCH' | 'DEGRADED';
  metrics?: MlModelMetrics;
}
