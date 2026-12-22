import type {
  ApiConfig,
  ApiLogEntry,
  ApiResponse,
  EngineHealthStatus,
  HumanInsight,
  LedgerItem,
  MlPrediction,
  SimulationResponse,
  SkuFeatureVector,
  WsTelemetryDelta,
} from '../types/kryon';
import { fmtNum, fmtUsd } from '../utils/format';

const STORAGE_KEY = 'kryon_api_config_v8';

const resolveDefaultApiUrls = (): { baseUrl: string; wsUrl: string } => {
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (envBase) {
    const wsProto = envBase.startsWith('https://') ? 'wss://' : 'ws://';
    const hostPart = envBase.replace(/^https?:\/\//, '');
    return { baseUrl: envBase, wsUrl: `${wsProto}${hostPart}/ws/telemetry` };
  }
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    const wsProto = proto === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return {
      baseUrl: `${proto}//${host}:8080`,
      wsUrl: `${wsProto}//${host}:8080/ws/telemetry`,
    };
  }
  return {
    baseUrl: 'http://localhost:8080',
    wsUrl: 'ws://localhost:8080/ws/telemetry',
  };
};

const isLoopbackUrl = (url: string): boolean =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url) ||
  /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);

const _INITIAL_URLS = resolveDefaultApiUrls();

export const DEFAULT_API_CONFIG: ApiConfig = {
  mode: 'LIVE',
  baseUrl: _INITIAL_URLS.baseUrl,
  wsUrl: _INITIAL_URLS.wsUrl,
  authToken: '',
  timeoutMs: 8000,
  autoFallbackToMock: false,
};

/** Feature vector extraction for native Rust inference endpoints. */
export function extractSkuInferenceFeatures(sku: LedgerItem): SkuFeatureVector {
  const ltVar = parseFloat(String(sku.ltVariance).replace(/[^0-9.-]/g, '')) || 0;
  const dailyBurn =
    sku.burnRate14d && sku.burnRate14d.length >= 2
      ? Math.max(
          1,
          Math.round(
            (sku.burnRate14d[0] - sku.burnRate14d[sku.burnRate14d.length - 1]) /
              (sku.burnRate14d.length - 1)
          )
        )
      : 6;
  return {
    stockRatio: Number((sku.stock / Math.max(1, sku.reorderPoint)).toFixed(2)),
    dailyBurn,
    leadTimeDays: sku.leadTimeDays,
    ltVarianceDays: ltVar,
    supplierOtd: sku.reliability,
    unitCost: sku.unitCost,
    batchQty: sku.batchQty,
  };
}

export interface EngineInferenceResult {
  verdict: 'EXPEDITE_AIR' | 'QUEUE_PO' | 'L4_CAPEX_GATE' | 'HOLD_NOMINAL';
  riskScore: number;
  recommendedEoq: number;
}

/** Format backend ML inference response into plain-English guidance for operators. */
export function formatHumanInsight(sku: LedgerItem, pred?: MlPrediction | null): HumanInsight | null {
  if (!pred) return null;
  const stockRatio = sku.stock / Math.max(1, sku.reorderPoint);
  const delayTxt = `+${pred.predictedDelayDays.toFixed(1)}d predicted delay`;
  const lateTxt =
    typeof pred.lateRiskPct === 'number'
      ? ` · ${pred.lateRiskPct.toFixed(1)}% late risk (${pred.lateRiskLevel || 'MEDIUM'})`
      : '';
  const latTxt = pred.inferenceUs > 0 ? ` (${pred.inferenceUs} µs)` : '';

  if (pred.verdict === 'EXPEDITE_AIR') {
    return {
      tone: 'critical',
      headline: 'Urgent Air-Freight Restock Recommended',
      summary: `Inventory is down to ${fmtNum(sku.stock)} units (${Math.round(stockRatio * 100)}% of target) with ${delayTxt}${lateTxt} from ${sku.supplier}. Backend ML recommends ${fmtNum(pred.recommendedEoq)} units via air freight; current staged batch is ${fmtNum(sku.batchQty)} units (${fmtUsd(sku.batchQty * sku.unitCost)} base)${latTxt}.`,
    };
  }
  if (pred.verdict === 'QUEUE_PO') {
    return {
      tone: 'warning',
      headline: 'Schedule Replenishment Order Soon',
      summary: `Stock has dipped below the ${fmtNum(sku.reorderPoint)}-unit target (${delayTxt}${lateTxt}). Backend ML recommends ordering ${fmtNum(pred.recommendedEoq)} units; current staged batch is ${fmtNum(sku.batchQty)} units (${fmtUsd(sku.batchQty * sku.unitCost)} base)${latTxt}.`,
    };
  }
  if (pred.verdict === 'L4_CAPEX_GATE') {
    return {
      tone: 'warning',
      headline: 'Manager Sign-Off Needed Before Dispatch',
      summary: `This staged batch totals ${fmtUsd(sku.batchQty * sku.unitCost)} (ML EOQ suggestion: ${fmtNum(pred.recommendedEoq)} units, ${delayTxt}${lateTxt}), exceeding the automatic purchase limit. Review budget impact before L4 approval${latTxt}.`,
    };
  }
  return {
    tone: 'good',
    headline: 'Healthy Inventory Buffer',
    summary: `Coverage is healthy at ${fmtNum(sku.stock)} units with ${sku.reliability}% OTD from ${sku.supplier} (${delayTxt}${lateTxt}; ML EOQ baseline: ${fmtNum(pred.recommendedEoq)} units)${latTxt}.`,
  };
}
export class KryonConflictError extends Error {
  status = 409;
  constructor(message = 'SKU updated elsewhere — refresh to sync') {
    super(message);
    this.name = 'KryonConflictError';
  }
}

const makeIdempotencyKey = (): string => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `kry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

const isIdempotentMutatingPath = (method: string, path: string): boolean => {
  if (method !== 'POST') return false;
  return (
    path.startsWith('/api/v1/orders') ||
    path.startsWith('/api/v1/logistics/reroute') ||
    path.startsWith('/api/v1/simulator/commit')
  );
};

export interface WsTelemetryHandlers {
  onDelta: (delta: WsTelemetryDelta) => void;
  onInvalidate?: (scope: string, seq: number, ts: string) => void;
  onStatus?: (state: 'OPEN' | 'RECONNECTING' | 'FALLBACK' | 'CLOSED') => void;
}

/**
 * Lightweight WebSocket delta-patch client with exponential backoff (1s → 30s)
 * and deterministic teardown on logout/unmount/mode switch.
 */
export function connectTelemetryWs(wsUrl: string, handlers: WsTelemetryHandlers): () => void {
  if (typeof WebSocket === 'undefined' || !wsUrl) {
    handlers.onStatus?.('FALLBACK');
    return () => {};
  }
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;
  let attempt = 0;

  const clearRetry = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const connect = () => {
    if (closed) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(wsUrl);
      ws = socket;
    } catch {
      handlers.onStatus?.('FALLBACK');
      return;
    }

    socket.onopen = () => {
      if (closed) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // ignore
        }
        return;
      }
      attempt = 0;
      handlers.onStatus?.('OPEN');
    };

    socket.onmessage = (evt) => {
      if (closed) return;
      try {
        const raw = JSON.parse(String(evt.data)) as Partial<WsTelemetryDelta>;
        if (!raw || typeof raw.ts !== 'string') return;
        if (raw.type === 'invalidate' && typeof raw.seq === 'number') {
          handlers.onInvalidate?.(raw.scope || 'all', raw.seq, raw.ts);
          return;
        }
        if (raw.type === 'hello') {
          return;
        }
        if (typeof raw.skuId === 'string') {
          handlers.onDelta({
            type: 'delta',
            skuId: raw.skuId,
            stock: typeof raw.stock === 'number' ? raw.stock : undefined,
            burnDelta: typeof raw.burnDelta === 'number' ? raw.burnDelta : undefined,
            riskScore: typeof raw.riskScore === 'number' ? raw.riskScore : undefined,
            status: raw.status,
            version: typeof raw.version === 'number' ? raw.version : undefined,
            ts: raw.ts,
          });
        }
      } catch {
        // Ignore malformed WS frames.
      }
    };

    socket.onerror = () => {
      // onclose handles reconnect backoff / fallback.
    };

    socket.onclose = () => {
      if (ws === socket) ws = null;
      if (closed) {
        handlers.onStatus?.('CLOSED');
        return;
      }
      const delayMs = Math.min(30_000, 1000 * Math.pow(2, attempt));
      attempt += 1;
      handlers.onStatus?.(attempt >= 2 ? 'FALLBACK' : 'RECONNECTING');
      clearRetry();
      retryTimer = window.setTimeout(connect, delayMs);
    };
  };

  connect();

  return () => {
    closed = true;
    clearRetry();
    if (ws) {
      const socket = ws;
      ws = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.CONNECTING) {
        // Defer close until handshake opens so React StrictMode doesn't emit a browser warning.
        socket.onopen = () => {
          socket.onopen = null;
          try {
            socket.close();
          } catch {
            // ignore
          }
        };
      } else {
        socket.onopen = null;
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.close();
          } catch {
            // ignore
          }
        }
      }
    }
    handlers.onStatus?.('CLOSED');
  };
}

export interface RequestOptions {
  ifMatchVersion?: number;
  idempotencyKey?: string;
}

export interface KryonApiClient {
  getConfig: () => ApiConfig;
  setConfig: (next: ApiConfig) => void;
  request: <T>(
    method: 'GET' | 'POST' | 'WS',
    path: string,
    payload?: unknown,
    mockHandler?: () => T,
    opts?: RequestOptions
  ) => Promise<ApiResponse<T>>;
  auth: {
    register: (payload: {
      fullName: string;
      username: string;
      password: string;
      roleTitle?: string;
    }) => Promise<ApiResponse<{ token: string; operator: { id: string; name: string; email: string; clearance: string } }>>;
  };
  engine: {
    health: () => Promise<ApiResponse<EngineHealthStatus>>;
    inferSku: (sku: LedgerItem) => Promise<ApiResponse<MlPrediction>>;
    batchScore: (ledger: LedgerItem[]) => Promise<ApiResponse<MlPrediction[]>>;
    simulate: (params: {
      skuId: string;
      demandSpikePct: number;
      otdDropPct: number;
      extraLeadTimeDays: number;
    }) => Promise<ApiResponse<SimulationResponse>>;
  };
  downloadExport: (kind: 'ledger' | 'audit', format: 'csv' | 'json') => Promise<string>;
}

export function createKryonApi(onLog?: (entry: ApiLogEntry) => void): KryonApiClient {
  const getConfig = (): ApiConfig => {
    const defaults = resolveDefaultApiUrls();
    const onLanHost =
      typeof window !== 'undefined' &&
      Boolean(window.location?.hostname) &&
      !['localhost', '127.0.0.1'].includes(window.location.hostname);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ApiConfig>;
        const useSavedBase =
          typeof parsed.baseUrl === 'string' &&
          parsed.baseUrl.length > 0 &&
          !(onLanHost && isLoopbackUrl(parsed.baseUrl));
        const useSavedWs =
          typeof parsed.wsUrl === 'string' &&
          parsed.wsUrl.length > 0 &&
          !(onLanHost && isLoopbackUrl(parsed.wsUrl));
        return {
          ...DEFAULT_API_CONFIG,
          ...parsed,
          baseUrl: useSavedBase ? parsed.baseUrl! : defaults.baseUrl,
          wsUrl: useSavedWs ? parsed.wsUrl! : defaults.wsUrl,
          mode: 'LIVE',
          autoFallbackToMock: false,
        };
      }
    } catch {
      // Fallback to dynamically resolved LIVE config.
    }
    return {
      ...DEFAULT_API_CONFIG,
      baseUrl: defaults.baseUrl,
      wsUrl: defaults.wsUrl,
    };
  };

  const getActiveToken = (cfg: ApiConfig): string => {
    if (cfg.authToken) return cfg.authToken;
    try {
      const raw = localStorage.getItem('kryon_session');
      if (raw) {
        const sess = JSON.parse(raw) as { token?: string } | null;
        if (sess?.token) return sess.token;
      }
    } catch {
      // ignore
    }
    return '';
  };

  const setConfig = (next: ApiConfig) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...next, mode: 'LIVE', autoFallbackToMock: false })
      );
    } catch {
      // Ignore storage error.
    }
  };

  const request = async <T,>(
    method: 'GET' | 'POST' | 'WS',
    path: string,
    payload?: unknown,
    _mockHandler?: () => T,
    opts?: RequestOptions
  ): Promise<ApiResponse<T>> => {
    const cfg = getConfig();
    const start = performance.now();
    const timestamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
    const token = getActiveToken(cfg);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    if (isIdempotentMutatingPath(method, path)) {
      headers['Idempotency-Key'] = opts?.idempotencyKey || makeIdempotencyKey();
    }
    if (typeof opts?.ifMatchVersion === 'number') {
      headers['If-Match'] = `"${opts.ifMatchVersion}"`;
    }

    if (method === 'WS') {
      throw new Error('Use connectTelemetryWs for WebSocket routes.');
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), cfg.timeoutMs || 8000);
    try {
      const res = await fetch(`${cfg.baseUrl}${path}`, {
        method,
        headers,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      const latencyMs = Math.round(performance.now() - start);
      if (res.status === 409) {
        onLog?.({ latencyMs, source: 'LIVE_ERR', timestamp, endpoint: path, method, status: 409, error: 'Conflict' });
        throw new KryonConflictError();
      }
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        const errMsg = errBody.error || `HTTP ${res.status}`;
        onLog?.({
          latencyMs,
          source: 'LIVE_ERR',
          timestamp,
          endpoint: path,
          method,
          status: res.status,
          error: errMsg,
        });
        throw new Error(errMsg);
      }
      const data = (await res.json()) as T;
      const meta = {
        latencyMs,
        source: 'LIVE' as const,
        timestamp,
        endpoint: path,
        method,
        status: res.status,
      };
      onLog?.({ ...meta, payload });
      return { data, meta };
    } catch (err) {
      window.clearTimeout(timer);
      if (err instanceof KryonConflictError) throw err;
      const msg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? `Backend timeout (${cfg.timeoutMs || 8000}ms)`
            : err.message
          : 'Network error';
      onLog?.({
        latencyMs: Math.round(performance.now() - start),
        source: 'LIVE_ERR',
        timestamp,
        endpoint: path,
        method,
        status: 503,
        error: msg,
      });
      throw new Error(msg);
    }
  };

  /** Native compiled Rust DLL inference client (`kryon_rust_models/*.dll`). */
  const engine = {
    health: () => request<EngineHealthStatus>('GET', '/api/v1/engine/health'),
    inferSku: (sku: LedgerItem) => {
      const features = extractSkuInferenceFeatures(sku);
      return request<MlPrediction>('POST', '/api/v1/engine/infer', {
        skuId: sku.id,
        features,
      });
    },
    batchScore: (ledger: LedgerItem[]) =>
      request<MlPrediction[]>('POST', '/api/v1/engine/batch', { count: ledger.length }),
    simulate: (params: {
      skuId: string;
      demandSpikePct: number;
      otdDropPct: number;
      extraLeadTimeDays: number;
    }) => request<SimulationResponse>('POST', '/api/v1/engine/simulate', params),
  };

  const downloadExport = async (kind: 'ledger' | 'audit', format: 'csv' | 'json'): Promise<string> => {
    const cfg = getConfig();
    const token = getActiveToken(cfg);
    const res = await fetch(`${cfg.baseUrl}/api/v1/export/${kind}?format=${format}`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || `Export failed (HTTP ${res.status})`);
    }
    const cd = res.headers.get('Content-Disposition') || '';
    const match = cd.match(/filename="([^"]+)"/i);
    const fallbackName = `kryon-${kind}-${new Date().toISOString().slice(0, 10)}.${format}`;
    const filename = match ? match[1] : fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
  };

  const auth = {
    register: (payload: {
      fullName: string;
      username: string;
      password: string;
      roleTitle?: string;
    }) =>
      request<{ token: string; operator: { id: string; name: string; email: string; clearance: string } }>(
        'POST',
        '/api/v1/auth/register',
        payload
      ),
  };

  return { getConfig, setConfig, request, auth, engine, downloadExport };
}
