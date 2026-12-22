import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FILTER_MODES } from '../data/mockData';
import {
  connectTelemetryWs,
  createKryonApi,
  KryonConflictError,
  type KryonApiClient,
} from '../services/kryonApi';
import { readStorage, writeStorage } from '../utils/format';
import { kryonAudio } from '../utils/kryonAudio';
import type {
  AlertsStatePayload,
  ApiConfig,
  ApiLogEntry,
  AuditEvent,
  AuthSession,
  DecisionEvent,
  FilterModeId,
  FreightStatus,
  HubNode,
  ImmutableAuditEntry,
  LedgerItem,
  MetricsPayload,
  MlPrediction,
  Model3DId,
  OrderActionType,
  OrderStatus,
  PoLifecycleStage,
  RowDensity,
  ShiftKey,
  ShipmentItem,
  SupplierItem,
  ThemeMode,
  TimeRange,
  ToastItem,
} from '../types/kryon';

const MAX_UNDO_ENTRIES = 10;
const MAX_AUDIT_LOG = 120;
const DEDUPE_WINDOW_MS = 60_000;
const SNOOZE_1H_MS = 3_600_000;

type UndoPatch =
  | {
      id: number;
      label: string;
      kind: 'sku_action';
      skuId: string;
      prevStatus: OrderStatus;
      prevBatchQty: number;
      prevPoLifecycle?: PoLifecycleStage;
      prevPoId?: string;
      prevL4Reason?: string;
      prevStock?: number;
      prevGrnReceivedPoId?: string;
      prevAuditHistory: AuditEvent[];
    }
  | {
      id: number;
      label: string;
      kind: 'po_stage';
      skuId: string;
      prevStatus: OrderStatus;
      prevPoLifecycle?: PoLifecycleStage;
      prevPoId?: string;
      prevStock?: number;
      prevGrnReceivedPoId?: string;
      prevAuditHistory: AuditEvent[];
    }
  | {
      id: number;
      label: string;
      kind: 'split_pct';
      skuId: string;
      prevSplitPct: number;
    }
  | {
      id: number;
      label: string;
      kind: 'adjust_stock';
      skuId: string;
      prevStock: number;
      prevStatus: OrderStatus;
      prevRiskScore: number;
      prevAuditHistory: AuditEvent[];
    }
  | {
      id: number;
      label: string;
      kind: 'bulk_action';
      items: Array<{
        skuId: string;
        prevStatus: OrderStatus;
        prevPoLifecycle?: PoLifecycleStage;
        prevPoId?: string;
      }>;
    }
  | {
      id: number;
      label: string;
      kind: 'reroute';
      shipmentId: string;
      prevRerouted: boolean;
      prevStatus: FreightStatus;
      prevEtaVariance: string;
    }
  | {
      id: number;
      label: string;
      kind: 'policy_commit';
      skuId: string;
      prevReorderPoint: number;
      prevBatchQty: number;
    };

interface KryonContextValue {
  session: AuthSession | null;
  loginTransition: { active: boolean; pendingSession: AuthSession | null };
  logoutTransition: { active: boolean };
  handleLogin: (s: AuthSession) => void;
  handleTransitionMidpoint: (onNavigate?: () => void) => void;
  handleTransitionComplete: () => void;
  logout: () => void;
  handleLogoutMidpoint: () => void;
  handleLogoutComplete: () => void;
  theme: ThemeMode;
  setTheme: React.Dispatch<React.SetStateAction<ThemeMode>>;
  filterMode: FilterModeId;
  setFilterMode: React.Dispatch<React.SetStateAction<FilterModeId>>;
  autoRotateFilter: boolean;
  setAutoRotateFilter: React.Dispatch<React.SetStateAction<boolean>>;
  artifact: Model3DId;
  setArtifact: React.Dispatch<React.SetStateAction<Model3DId>>;
  reducedMotion: boolean;
  setReducedMotion: React.Dispatch<React.SetStateAction<boolean>>;
  showFps: boolean;
  setShowFps: React.Dispatch<React.SetStateAction<boolean>>;
  soundEnabled: boolean;
  setSoundEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  soundVolume: number;
  setSoundVolume: React.Dispatch<React.SetStateAction<number>>;
  handleToggleSound: () => void;
  dataLoading: boolean;
  backendError: string | null;
  wsConnected: boolean;
  retrySync: () => Promise<void>;
  ledger: LedgerItem[];
  shipments: ShipmentItem[];
  hubs: HubNode[];
  suppliers: SupplierItem[];
  metrics: MetricsPayload | null;
  activeShift: ShiftKey;
  setActiveShift: React.Dispatch<React.SetStateAction<ShiftKey>>;
  activeRange: TimeRange;
  setActiveRange: React.Dispatch<React.SetStateAction<TimeRange>>;
  mlPredictions: Record<string, MlPrediction>;
  selectedSkuId: string | null;
  setSelectedSkuId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedStatuses: OrderStatus[];
  setSelectedStatuses: React.Dispatch<React.SetStateAction<OrderStatus[]>>;
  supplierFilter: string | null;
  setSupplierFilter: React.Dispatch<React.SetStateAction<string | null>>;
  streamActive: boolean;
  setStreamActive: React.Dispatch<React.SetStateAction<boolean>>;
  lastSyncMs: number;
  markSynced: () => void;
  decisionFeed: DecisionEvent[];
  ackedAlerts: string[];
  snoozedAlerts: Record<string, number>;
  ackAlert: (alertId: string) => void;
  snoozeAlert1h: (alertId: string) => void;
  clearDismissedAlerts: () => void;
  injectAnomaly: () => void;
  handleOrderAction: (
    skuId: string,
    action: OrderActionType,
    qty: number,
    opts?: { l4Reason?: string }
  ) => Promise<void>;
  handleAdvancePoStage: (skuId: string, stage: PoLifecycleStage) => Promise<void>;
  handleSetSplitPct: (skuId: string, splitPct: number) => void;
  handleAdjustStock: (skuId: string, nextStock: number) => Promise<void>;
  handleBulkAction: (ids: string[], action: OrderActionType) => Promise<void>;
  handleCreateRequisition: (sku: LedgerItem) => Promise<void>;
  handleRerouteShipment: (id: string) => Promise<void>;
  handleCommitPolicy: (id: string, rpt: number, batch: number) => Promise<void>;
  rowDensity: RowDensity;
  setRowDensity: React.Dispatch<React.SetStateAction<RowDensity>>;
  auditLog: ImmutableAuditEntry[];
  auditLogOpen: boolean;
  setAuditLogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  shortcutsOpen: boolean;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  undoById: (undoId: number) => void;
  undoLast: () => void;
  resetDemoData: () => Promise<void>;
  api: KryonApiClient;
  apiConfig: ApiConfig;
  setApiConfig: React.Dispatch<React.SetStateAction<ApiConfig>>;
  apiLogs: ApiLogEntry[];
  cmdOpen: boolean;
  setCmdOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toasts: ToastItem[];
  addToast: (message: string, opts?: { dedupeKey?: string; undoId?: number; durationMs?: number }) => void;
}

const KryonContext = createContext<KryonContextValue | null>(null);

export const KryonProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      return JSON.parse(readStorage('kryon_session', 'null')) as AuthSession | null;
    } catch {
      return null;
    }
  });
  // Non-sensitive UI preferences only.
  const [theme, setTheme] = useState<ThemeMode>(() =>
    readStorage('kryon_theme', 'dark') === 'light' ? 'light' : 'dark'
  );
  const [filterMode, setFilterMode] = useState<FilterModeId>(() => {
    const saved = readStorage('kryon_filter_mode', 'PAPER_HALFTONE') as FilterModeId;
    return FILTER_MODES.some((f) => f.id === saved) ? saved : 'PAPER_HALFTONE';
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    () => readStorage('kryon_sound', 'on') !== 'off'
  );
  const [soundVolume, setSoundVolume] = useState<number>(() => {
    const v = Number(readStorage('kryon_volume', '0.45'));
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.45;
  });
  const [rowDensity, setRowDensity] = useState<RowDensity>(() =>
    readStorage('kryon_row_density', 'comfortable') === 'compact' ? 'compact' : 'comfortable'
  );
  const [autoRotateFilter, setAutoRotateFilter] = useState(false);
  const [artifact, setArtifact] = useState<Model3DId>('rtx5090');
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [showFps, setShowFps] = useState(false);

  // 100% live backend state — no hardcoded mock datasets.
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [ledger, setLedger] = useState<LedgerItem[]>([]);
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [hubs, setHubs] = useState<HubNode[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [activeShift, setActiveShift] = useState<ShiftKey>('A');
  const [activeRange, setActiveRange] = useState<TimeRange>('7D');
  const [mlPredictions, setMlPredictions] = useState<Record<string, MlPrediction>>({});
  const [decisionFeed, setDecisionFeed] = useState<DecisionEvent[]>([]);
  const [ackedAlerts, setAckedAlerts] = useState<string[]>([]);
  const [snoozedAlerts, setSnoozedAlerts] = useState<Record<string, number>>({});
  const [auditLog, setAuditLog] = useState<ImmutableAuditEntry[]>([]);

  const [selectedSkuId, setSelectedSkuId] = useState<string | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<OrderStatus[]>([]);
  const [supplierFilter, setSupplierFilter] = useState<string | null>(null);
  const [streamActive, setStreamActive] = useState(true);
  const [lastSyncMs, setLastSyncMs] = useState<number>(() => Date.now());
  const [auditLogOpen, setAuditLogOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [apiLogs, setApiLogs] = useState<ApiLogEntry[]>([]);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [loginTransition, setLoginTransition] = useState<{
    active: boolean;
    pendingSession: AuthSession | null;
  }>({ active: false, pendingSession: null });
  const [logoutTransition, setLogoutTransition] = useState<{ active: boolean }>({ active: false });
  const logoutActiveRef = useRef(false);
  const pendingSessionRef = useRef<AuthSession | null>(null);
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const lastToastTimeRef = useRef<Map<string, { toastId: number; tsMs: number }>>(new Map());
  const undoStackRef = useRef<UndoPatch[]>([]);
  const activeShiftRef = useRef<ShiftKey>('A');
  const activeRangeRef = useRef<TimeRange>('7D');
  const lastDataSeqRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  activeShiftRef.current = activeShift;
  activeRangeRef.current = activeRange;

  const markSynced = useCallback(() => {
    setLastSyncMs(Date.now());
  }, []);

  const api = useMemo(
    () =>
      createKryonApi((e) => {
        setApiLogs((prev) => [e, ...prev].slice(0, 40));
        if (e.status < 400) setLastSyncMs(Date.now());
      }),
    []
  );
  const [apiConfig, setApiConfig] = useState<ApiConfig>(() => api.getConfig());

  // OS reduced-motion auto-detection
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Cleanup toast timers on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((tid) => window.clearTimeout(tid));
      timers.clear();
    };
  }, []);

  // UI preference persistence only (never fake backend data)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    writeStorage('kryon_theme', theme);
  }, [theme]);

  useEffect(() => {
    writeStorage('kryon_filter_mode', filterMode);
  }, [filterMode]);

  useEffect(() => {
    writeStorage('kryon_row_density', rowDensity);
  }, [rowDensity]);

  useEffect(() => {
    kryonAudio.setConfig(soundEnabled, soundVolume);
    writeStorage('kryon_sound', soundEnabled ? 'on' : 'off');
    writeStorage('kryon_volume', String(soundVolume));
  }, [soundEnabled, soundVolume]);

  useEffect(() => {
    const unlock = () => kryonAudio.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (!autoRotateFilter) return undefined;
    const id = window.setInterval(() => {
      setFilterMode(
        (prev) =>
          FILTER_MODES[(FILTER_MODES.findIndex((f) => f.id === prev) + 1) % FILTER_MODES.length].id
      );
    }, 6500);
    return () => window.clearInterval(id);
  }, [autoRotateFilter]);

  const scheduleToastRemoval = useCallback((id: number, durationMs: number) => {
    const existing = toastTimersRef.current.get(id);
    if (existing !== undefined) window.clearTimeout(existing);
    const tid = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((p) => p.filter((t) => t.id !== id));
    }, durationMs);
    toastTimersRef.current.set(id, tid);
  }, []);

  const addToast = useCallback(
    (message: string, opts?: { dedupeKey?: string; undoId?: number; durationMs?: number }) => {
      const now = Date.now();
      const durationMs = opts?.durationMs ?? (opts?.undoId ? 5000 : 3400);
      const dedupeKey = opts?.dedupeKey;

      if (dedupeKey) {
        const recent = lastToastTimeRef.current.get(dedupeKey);
        if (recent && now - recent.tsMs < DEDUPE_WINDOW_MS) {
          let updatedExisting = false;
          setToasts((prev) => {
            const idx = prev.findIndex((t) => t.id === recent.toastId);
            if (idx === -1) return prev;
            updatedExisting = true;
            const copy = prev.slice();
            copy[idx] = { ...copy[idx], message, count: (copy[idx].count || 1) + 1 };
            return copy;
          });
          if (updatedExisting) {
            lastToastTimeRef.current.set(dedupeKey, { toastId: recent.toastId, tsMs: now });
            scheduleToastRemoval(recent.toastId, durationMs);
            return;
          }
        }
      }

      const id = now + Math.random();
      if (dedupeKey) lastToastTimeRef.current.set(dedupeKey, { toastId: id, tsMs: now });
      setToasts((p) => [...p.slice(-3), { id, message, dedupeKey, count: 1, undoId: opts?.undoId }]);
      scheduleToastRemoval(id, durationMs);
    },
    [scheduleToastRemoval]
  );

  // Cleanly remove obsolete mock storage key from earlier builds.
  useEffect(() => {
    try {
      localStorage.removeItem('kryon_state_v2');
    } catch {
      // ignore
    }
  }, []);

  const applyAlertsPayload = useCallback((p: AlertsStatePayload) => {
    setAckedAlerts(Array.isArray(p.ackedAlerts) ? p.ackedAlerts : []);
    setSnoozedAlerts(p.snoozedAlerts && typeof p.snoozedAlerts === 'object' ? p.snoozedAlerts : {});
    setDecisionFeed(Array.isArray(p.decisionFeed) ? p.decisionFeed.slice(0, 50) : []);
  }, []);

  const fetchMetrics = useCallback(
    async (shift: ShiftKey, range: TimeRange) => {
      try {
        const res = await api.request<MetricsPayload>(
          'GET',
          `/api/v1/metrics?shift=${shift}&range=${range}`
        );
        setMetrics(res.data);
        lastDataSeqRef.current = Math.max(lastDataSeqRef.current, res.data.seq || 0);
        setBackendError(null);
      } catch (err) {
        setBackendError(err instanceof Error ? err.message : 'Unable to fetch metrics');
      }
    },
    [api]
  );

  const syncScope = useCallback(
    async (scope: string, showSpinner = false) => {
      if (syncInFlightRef.current && scope === 'all' && !showSpinner) return;
      if (showSpinner) setDataLoading(true);
      if (scope === 'all') syncInFlightRef.current = true;

      try {
        const wantAll = scope === 'all';
        const tasks: Promise<void>[] = [];

        if (wantAll || scope === 'ledger') {
          tasks.push(
            api.request<{ items: LedgerItem[] }>('GET', '/api/v1/ledger').then((r) => {
              setLedger(Array.isArray(r.data.items) ? r.data.items : []);
            })
          );
          tasks.push(
            api.engine.batchScore([]).then((r) => {
              if (Array.isArray(r.data)) {
                const map: Record<string, MlPrediction> = {};
                for (const p of r.data) {
                  if (p && p.id) map[p.id] = p;
                }
                setMlPredictions(map);
              }
            })
          );
        }
        if (wantAll || scope === 'shipments') {
          tasks.push(
            api
              .request<{ hubs: HubNode[]; shipments: ShipmentItem[] }>('GET', '/api/v1/logistics/routes')
              .then((r) => {
                if (Array.isArray(r.data.hubs)) setHubs(r.data.hubs);
                if (Array.isArray(r.data.shipments)) setShipments(r.data.shipments);
              })
          );
        }
        if (wantAll || scope === 'suppliers') {
          tasks.push(
            api.request<{ suppliers: SupplierItem[] }>('GET', '/api/v1/suppliers').then((r) => {
              if (Array.isArray(r.data.suppliers)) setSuppliers(r.data.suppliers);
            })
          );
        }
        if (wantAll || scope === 'audit' || scope === 'ledger' || scope === 'shipments') {
          tasks.push(
            api.request<{ entries: ImmutableAuditEntry[] }>('GET', '/api/v1/audit').then((r) => {
              if (Array.isArray(r.data.entries)) setAuditLog(r.data.entries.slice(0, MAX_AUDIT_LOG));
            })
          );
        }
        if (wantAll || scope === 'alerts') {
          tasks.push(
            api.request<AlertsStatePayload>('GET', '/api/v1/alerts/state').then((r) => {
              applyAlertsPayload(r.data);
            })
          );
        }
        if (wantAll || scope === 'ledger' || scope === 'shipments' || scope === 'metrics') {
          tasks.push(
            api
              .request<MetricsPayload>(
                'GET',
                `/api/v1/metrics?shift=${activeShiftRef.current}&range=${activeRangeRef.current}`
              )
              .then((r) => {
                setMetrics(r.data);
                lastDataSeqRef.current = Math.max(lastDataSeqRef.current, r.data.seq || 0);
              })
          );
        }

        await Promise.all(tasks);
        setBackendError(null);
        setLastSyncMs(Date.now());
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Backend unreachable';
        setBackendError(msg);
      } finally {
        if (scope === 'all') syncInFlightRef.current = false;
        if (showSpinner) setDataLoading(false);
      }
    },
    [api, applyAlertsPayload]
  );

  const retrySync = useCallback(async () => {
    await syncScope('all', true);
  }, [syncScope]);

  // Validate session & load live data from redb on boot / login.
  useEffect(() => {
    if (!session) {
      setBackendError(null);
      setDataLoading(false);
      return undefined;
    }
    let cancelled = false;
    const boot = async () => {
      try {
        await api.request<AuthSession>('GET', '/api/v1/auth/session');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (!cancelled && (msg.includes('expired') || msg.includes('invalid') || msg.includes('401'))) {
          try {
            localStorage.removeItem('kryon_session');
          } catch {
            // ignore
          }
          setSession(null);
          return;
        }
        // If backend is simply down, let syncScope surface the honest offline banner.
      }
      if (!cancelled) {
        await syncScope('all', true);
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [session?.token, api, syncScope]);

  // Refetch backend metrics when operator switches shift or range.
  useEffect(() => {
    if (!session) return;
    void fetchMetrics(activeShift, activeRange);
  }, [session, activeShift, activeRange, fetchMetrics]);

  // Real-time WebSocket stream with automatic invalidation sync + adaptive 5s fallback poll.
  useEffect(() => {
    if (!session || !streamActive) {
      setWsConnected(false);
      return undefined;
    }

    let fallbackPoll: number | null = null;
    const stopPoll = () => {
      if (fallbackPoll !== null) {
        window.clearInterval(fallbackPoll);
        fallbackPoll = null;
      }
    };
    const startPoll = () => {
      if (fallbackPoll !== null) return;
      fallbackPoll = window.setInterval(async () => {
        if (document.visibilityState !== 'visible') return;
        try {
          const r = await api.request<{ seq: number; scope: string }>('GET', '/api/v1/sync/status');
          if (r.data.seq !== lastDataSeqRef.current) {
            lastDataSeqRef.current = r.data.seq;
            void syncScope(r.data.scope || 'all', false);
          }
          setBackendError(null);
        } catch (err) {
          setBackendError(err instanceof Error ? err.message : 'Backend unreachable');
        }
      }, 5000);
    };

    const closeWs = connectTelemetryWs(apiConfig.wsUrl, {
      onInvalidate: (scope, seq) => {
        if (seq !== lastDataSeqRef.current) {
          lastDataSeqRef.current = seq;
          void syncScope(scope || 'all', false);
        }
      },
      onDelta: (d) => {
        if (!d.skuId) return;
        setLedger((prev) =>
          prev.map((i) => {
            if (i.id !== d.skuId) return i;
            const nextStock =
              typeof d.stock === 'number'
                ? Math.max(0, d.stock)
                : typeof d.burnDelta === 'number'
                  ? Math.max(0, i.stock + d.burnDelta)
                  : i.stock;
            const nextBurn = [...i.burnRate14d.slice(0, -1), nextStock];
            return {
              ...i,
              stock: nextStock,
              burnRate14d: nextBurn,
              riskScore: typeof d.riskScore === 'number' ? d.riskScore : i.riskScore,
              status: d.status || i.status,
              version: typeof d.version === 'number' ? d.version : (i.version ?? 1),
            };
          })
        );
        setLastSyncMs(Date.now());
      },
      onStatus: (st) => {
        if (st === 'OPEN') {
          setWsConnected(true);
          stopPoll();
        } else if (st === 'FALLBACK' || st === 'RECONNECTING') {
          setWsConnected(false);
          startPoll();
        } else {
          setWsConnected(false);
        }
      },
    });

    return () => {
      stopPoll();
      closeWs();
    };
  }, [session, streamActive, apiConfig.wsUrl, api, syncScope]);

  const applyUndoPatch = useCallback(
    async (patch: UndoPatch) => {
      try {
        await api.request('POST', '/api/v1/state/undo', patch);
        await syncScope('all', false);
        kryonAudio.playClick();
        addToast(`Undid: ${patch.label}`);
      } catch (err) {
        kryonAudio.playAlert();
        addToast(`Undo failed: ${err instanceof Error ? err.message : 'backend error'}`);
      }
    },
    [api, syncScope, addToast]
  );

  const pushUndo = useCallback((patch: UndoPatch) => {
    undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_ENTRIES - 1)), patch];
  }, []);

  const undoById = useCallback(
    (undoId: number) => {
      const idx = undoStackRef.current.findIndex((u) => u.id === undoId);
      if (idx === -1) return;
      const [patch] = undoStackRef.current.splice(idx, 1);
      void applyUndoPatch(patch);
    },
    [applyUndoPatch]
  );

  const undoLast = useCallback(() => {
    const patch = undoStackRef.current.pop();
    if (!patch) return;
    void applyUndoPatch(patch);
  }, [applyUndoPatch]);

  // Global keyboard shortcuts: ⌘K, ⌘Z/Ctrl+Z (ignoring form fields), Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && session) {
        e.preventDefault();
        kryonAudio.playClick();
        setCmdOpen((o) => !o);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && session) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          undoLast();
        }
        return;
      }
      if (e.key === 'Escape' && cmdOpen) setCmdOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session, cmdOpen, undoLast]);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        kryonAudio.setConfig(true, soundVolume);
        kryonAudio.playClick();
      }
      return next;
    });
  }, [soundVolume]);

  const handleLogin = useCallback((s: AuthSession) => {
    if (logoutActiveRef.current) return;
    pendingSessionRef.current = s;
    setLoginTransition({ active: true, pendingSession: s });
  }, []);

  const handleTransitionMidpoint = useCallback((onNavigate?: () => void) => {
    const pending = pendingSessionRef.current;
    if (pending) {
      writeStorage('kryon_session', JSON.stringify(pending));
      setSession(pending);
      pendingSessionRef.current = null;
      setLastSyncMs(Date.now());
      onNavigate?.();
    }
  }, []);

  const handleTransitionComplete = useCallback(() => {
    setLoginTransition({ active: false, pendingSession: null });
  }, []);

  const logout = useCallback(() => {
    if (logoutActiveRef.current || !session) return;
    logoutActiveRef.current = true;
    setLogoutTransition({ active: true });
  }, [session]);

  const handleLogoutMidpoint = useCallback(() => {
    // Revoke session token on the backend (best-effort) before clearing local token.
    void api.request('POST', '/api/v1/auth/logout').catch(() => {});
    try {
      localStorage.removeItem('kryon_session');
    } catch {
      // ignore
    }
    undoStackRef.current = [];
    setSession(null);
    setLedger([]);
    setShipments([]);
    setHubs([]);
    setSuppliers([]);
    setMetrics(null);
    setMlPredictions({});
    setAuditLog([]);
    setDecisionFeed([]);
    setAckedAlerts([]);
    setSnoozedAlerts({});
    setSelectedSkuId(null);
    setCmdOpen(false);
    setAuditLogOpen(false);
    setShortcutsOpen(false);
  }, [api]);

  const handleLogoutComplete = useCallback(() => {
    logoutActiveRef.current = false;
    setLogoutTransition({ active: false });
  }, []);

  const ackAlert = useCallback(
    (alertId: string) => {
      kryonAudio.playClick();
      void api
        .request<AlertsStatePayload>('POST', '/api/v1/alerts/ack', { id: alertId })
        .then((r) => {
          applyAlertsPayload(r.data);
          addToast(`Acknowledged alert ${alertId}.`, { dedupeKey: `ack:${alertId}` });
        })
        .catch((err) => {
          addToast(`Ack failed: ${err instanceof Error ? err.message : 'network error'}`);
        });
    },
    [api, applyAlertsPayload, addToast]
  );

  const snoozeAlert1h = useCallback(
    (alertId: string) => {
      kryonAudio.playClick();
      void api
        .request<AlertsStatePayload>('POST', '/api/v1/alerts/snooze', {
          id: alertId,
          durationMs: SNOOZE_1H_MS,
        })
        .then((r) => {
          applyAlertsPayload(r.data);
          addToast(`Snoozed ${alertId} for 1 hour.`, { dedupeKey: `snooze:${alertId}` });
        })
        .catch((err) => {
          addToast(`Snooze failed: ${err instanceof Error ? err.message : 'network error'}`);
        });
    },
    [api, applyAlertsPayload, addToast]
  );

  const clearDismissedAlerts = useCallback(() => {
    kryonAudio.playClick();
    void api
      .request<AlertsStatePayload>('POST', '/api/v1/alerts/clear')
      .then((r) => {
        applyAlertsPayload(r.data);
        addToast('Restored all dismissed alerts.');
      })
      .catch((err) => {
        addToast(`Restore failed: ${err instanceof Error ? err.message : 'network error'}`);
      });
  }, [api, applyAlertsPayload, addToast]);

  const injectAnomaly = useCallback(() => {
    kryonAudio.playAlert();
    void api
      .request<AlertsStatePayload>('POST', '/api/v1/alerts/simulate', {
        sku: 'KRY-5090-FE',
        severity: 'critical',
        message: 'Alert: Shenzhen air-cargo slot constraint added +1.8d lead time.',
      })
      .then((r) => {
        applyAlertsPayload(r.data);
        addToast('Simulated RTX 5090 supply alert.', { dedupeKey: 'alert:KRY-5090-FE' });
      })
      .catch((err) => {
        addToast(`Alert simulation failed: ${err instanceof Error ? err.message : 'network error'}`);
      });
  }, [api, applyAlertsPayload, addToast]);

  const handleSetSplitPct = useCallback(
    (skuId: string, splitPct: number) => {
      const target = ledger.find((i) => i.id === skuId);
      const prevSplit = target?.backupSplitPct || 0;
      const clamped = Math.max(0, Math.min(50, Math.round(splitPct)));
      if (prevSplit === clamped) return;

      void api
        .request<{ version?: number; item?: LedgerItem }>(
          'POST',
          `/api/v1/orders/${skuId}/action`,
          { action: 'SPLIT_PO', backupSplitPct: clamped, version: target?.version ?? 1 },
          undefined,
          { ifMatchVersion: target?.version ?? 1 }
        )
        .then((res) => {
          const undoId = Date.now() + Math.random();
          pushUndo({
            id: undoId,
            label: `${skuId} split ${prevSplit}%→${clamped}%`,
            kind: 'split_pct',
            skuId,
            prevSplitPct: prevSplit,
          });
          if (res.data.item) {
            setLedger((p) => p.map((i) => (i.id !== skuId ? i : res.data.item!)));
          }
          void syncScope('audit', false);
          kryonAudio.playClick();
          addToast(`${skuId}: split ${100 - clamped}/${clamped} saved to redb.`, { undoId });
        })
        .catch((err) => {
          kryonAudio.playAlert();
          if (err instanceof KryonConflictError) {
            addToast('SKU updated elsewhere — refreshing…', { dedupeKey: `conflict:${skuId}` });
            void syncScope('ledger', false);
          } else {
            addToast(`Split update failed: ${err instanceof Error ? err.message : 'network error'}`);
          }
        });
    },
    [api, ledger, pushUndo, syncScope, addToast]
  );

  const handleAdjustStock = useCallback(
    async (skuId: string, nextStock: number) => {
      const target = ledger.find((i) => i.id === skuId);
      if (!target) return;
      const safeStock = Math.max(0, Math.round(nextStock));
      if (!Number.isFinite(safeStock)) {
        addToast('Stock value must be a non-negative integer.');
        return;
      }
      try {
        const res = await api.request<{ item?: LedgerItem }>(
          'POST',
          `/api/v1/orders/${skuId}/action`,
          { action: 'ADJUST_STOCK', stock: safeStock, version: target.version ?? 1 },
          undefined,
          { ifMatchVersion: target.version ?? 1 }
        );
        const undoId = Date.now() + Math.random();
        pushUndo({
          id: undoId,
          label: `${skuId} stock ${target.stock}→${safeStock}`,
          kind: 'adjust_stock',
          skuId,
          prevStock: target.stock,
          prevStatus: target.status,
          prevRiskScore: target.riskScore,
          prevAuditHistory: (target.auditHistory || []).slice(0, 25),
        });
        if (res.data.item) {
          setLedger((p) => p.map((i) => (i.id !== skuId ? i : res.data.item!)));
        }
        void syncScope('ledger', false);
        const diff = safeStock - target.stock;
        const sign = diff >= 0 ? '+' : '';
        kryonAudio.playClick();
        addToast(`${skuId}: stock set to ${safeStock} (${sign}${diff} u).`, { undoId });
      } catch (err) {
        kryonAudio.playAlert();
        if (err instanceof KryonConflictError) {
          addToast('SKU updated elsewhere — refreshing…', { dedupeKey: `conflict:${skuId}` });
          void syncScope('ledger', false);
        } else {
          addToast(`Stock update failed: ${err instanceof Error ? err.message : 'network error'}`);
        }
      }
    },
    [api, ledger, pushUndo, syncScope, addToast]
  );

  const handleOrderAction = useCallback(
    async (
      skuId: string,
      action: OrderActionType,
      qty: number,
      opts?: { l4Reason?: string }
    ) => {
      const target = ledger.find((i) => i.id === skuId);
      const safeQty = Math.max(1, Math.round(qty));
      try {
        const res = await api.request<{ item?: LedgerItem }>(
          'POST',
          `/api/v1/orders/${skuId}/action`,
          { action, qty: safeQty, l4Reason: opts?.l4Reason, version: target?.version ?? 1 },
          undefined,
          { ifMatchVersion: target?.version ?? 1 }
        );
        const undoId = Date.now() + Math.random();
        if (target) {
          pushUndo({
            id: undoId,
            label: `${skuId} ${action.replace('_', ' ')}`,
            kind: 'sku_action',
            skuId,
            prevStatus: target.status,
            prevBatchQty: target.batchQty,
            prevPoLifecycle: target.poLifecycle,
            prevPoId: target.poId,
            prevL4Reason: target.l4Reason,
            prevStock: target.stock,
            prevGrnReceivedPoId: target.grnReceivedPoId,
            prevAuditHistory: (target.auditHistory || []).slice(0, 25),
          });
        }
        if (res.data.item) {
          setLedger((p) => p.map((i) => (i.id !== skuId ? i : res.data.item!)));
        }
        void syncScope('ledger', false);
        if (action === 'APPROVE_PO') kryonAudio.playSuccess();
        else if (action === 'FLAG_AUDIT') kryonAudio.playAlert();
        else kryonAudio.playClick();
        addToast(
          action === 'APPROVE_PO' && opts?.l4Reason
            ? `${skuId}: L4 approved & ISSUED (${opts.l4Reason}).`
            : `${skuId}: ${action.replace('_', ' ')} saved.`,
          { undoId: target ? undoId : undefined }
        );
      } catch (err) {
        kryonAudio.playAlert();
        if (err instanceof KryonConflictError) {
          addToast('SKU updated elsewhere — refreshing…', { dedupeKey: `conflict:${skuId}` });
          void syncScope('ledger', false);
        } else {
          addToast(`Order action failed: ${err instanceof Error ? err.message : 'network error'}`);
        }
      }
    },
    [api, addToast, ledger, pushUndo, syncScope]
  );

  const handleAdvancePoStage = useCallback(
    async (skuId: string, stage: PoLifecycleStage) => {
      const target = ledger.find((i) => i.id === skuId);
      if (!target) return;
      try {
        const res = await api.request<{ item?: LedgerItem }>(
          'POST',
          `/api/v1/orders/${skuId}/action`,
          { action: 'PO_STAGE', stage, version: target.version ?? 1 },
          undefined,
          { ifMatchVersion: target.version ?? 1 }
        );
        const undoId = Date.now() + Math.random();
        pushUndo({
          id: undoId,
          label: `${skuId} → ${stage}`,
          kind: 'po_stage',
          skuId,
          prevStatus: target.status,
          prevPoLifecycle: target.poLifecycle,
          prevPoId: target.poId,
          prevStock: target.stock,
          prevGrnReceivedPoId: target.grnReceivedPoId,
          prevAuditHistory: (target.auditHistory || []).slice(0, 25),
        });
        const updated = res.data.item;
        if (updated) {
          setLedger((p) => p.map((i) => (i.id !== skuId ? i : updated)));
        }
        void syncScope('ledger', false);
        kryonAudio.playSuccess();
        const received = updated && updated.stock > target.stock;
        addToast(
          received
            ? `${updated.poId || skuId}: received +${updated.stock - target.stock} u (stock ${updated.stock}).`
            : `${updated?.poId || skuId}: moved to ${stage.replace('_', ' ')}.`,
          { undoId }
        );
      } catch (err) {
        kryonAudio.playAlert();
        if (err instanceof KryonConflictError) {
          addToast('SKU updated elsewhere — refreshing…', { dedupeKey: `conflict:${skuId}` });
          void syncScope('ledger', false);
        } else {
          addToast(`Stage update failed: ${err instanceof Error ? err.message : 'invalid transition'}`);
        }
      }
    },
    [api, addToast, ledger, pushUndo, syncScope]
  );

  const handleBulkAction = useCallback(
    async (ids: string[], action: OrderActionType) => {
      if (ids.length === 0) return;
      const prevItems = ledger
        .filter((i) => ids.includes(i.id))
        .map((i) => ({
          skuId: i.id,
          prevStatus: i.status,
          prevPoLifecycle: i.poLifecycle,
          prevPoId: i.poId,
        }));
      try {
        await api.request('POST', '/api/v1/orders/bulk', { ids, action });
        const undoId = Date.now() + Math.random();
        if (prevItems.length > 0) {
          pushUndo({
            id: undoId,
            label: `Bulk ${action.replace('_', ' ')} (${prevItems.length} SKUs)`,
            kind: 'bulk_action',
            items: prevItems,
          });
        }
        await syncScope('ledger', false);
        if (action === 'APPROVE_PO') kryonAudio.playSuccess();
        else kryonAudio.playAlert();
        addToast(`Updated ${ids.length} items.`, { undoId: prevItems.length > 0 ? undoId : undefined });
      } catch (err) {
        kryonAudio.playAlert();
        addToast(`Bulk update failed: ${err instanceof Error ? err.message : 'network error'}`);
      }
    },
    [api, addToast, ledger, pushUndo, syncScope]
  );

  const handleCreateRequisition = useCallback(
    async (sku: LedgerItem) => {
      try {
        const res = await api.request<LedgerItem>('POST', '/api/v1/orders', sku);
        setLedger((p) => [res.data, ...p.filter((x) => x.id !== res.data.id)]);
        setSelectedSkuId(res.data.id);
        void syncScope('ledger', false);
        kryonAudio.playSuccess();
        addToast(`Added ${res.data.id} to redb.`);
      } catch (err) {
        kryonAudio.playAlert();
        addToast(`Requisition failed: ${err instanceof Error ? err.message : 'network error'}`);
      }
    },
    [api, addToast, syncScope]
  );

  const handleRerouteShipment = useCallback(
    async (id: string) => {
      const target = shipments.find((s) => s.id === id);
      try {
        const res = await api.request<{ shipment?: ShipmentItem }>(
          'POST',
          '/api/v1/logistics/reroute',
          { id, mode: 'AUTO' }
        );
        const undoId = Date.now() + Math.random();
        if (target) {
          pushUndo({
            id: undoId,
            label: `Reroute ${id}`,
            kind: 'reroute',
            shipmentId: id,
            prevRerouted: target.rerouted,
            prevStatus: target.status,
            prevEtaVariance: target.etaVariance,
          });
        }
        if (res.data.shipment) {
          setShipments((p) => p.map((s) => (s.id !== id ? s : res.data.shipment!)));
        }
        void syncScope('shipments', false);
        kryonAudio.playSuccess();
        addToast(`Rerouted shipment ${id}.`, { undoId: target ? undoId : undefined });
      } catch (err) {
        kryonAudio.playAlert();
        addToast(`Reroute failed: ${err instanceof Error ? err.message : 'network error'}`);
      }
    },
    [api, addToast, shipments, pushUndo, syncScope]
  );

  const handleCommitPolicy = useCallback(
    async (id: string, rpt: number, batch: number) => {
      const target = ledger.find((i) => i.id === id);
      try {
        await api.request<{ version?: number }>(
          'POST',
          '/api/v1/simulator/commit',
          { id, rpt, batch, version: target?.version ?? 1 },
          undefined,
          { ifMatchVersion: target?.version ?? 1 }
        );
        const undoId = Date.now() + Math.random();
        if (target) {
          pushUndo({
            id: undoId,
            label: `Policy commit ${id}`,
            kind: 'policy_commit',
            skuId: id,
            prevReorderPoint: target.reorderPoint,
            prevBatchQty: target.batchQty,
          });
        }
        await syncScope('ledger', false);
        kryonAudio.playSuccess();
        addToast(`Updated reorder target for ${id}.`, { undoId: target ? undoId : undefined });
      } catch (err) {
        kryonAudio.playAlert();
        if (err instanceof KryonConflictError) {
          addToast('SKU updated elsewhere — refreshing…', { dedupeKey: `conflict:${id}` });
          void syncScope('ledger', false);
        } else {
          addToast(`Policy commit failed: ${err instanceof Error ? err.message : 'network error'}`);
        }
      }
    },
    [api, addToast, ledger, pushUndo, syncScope]
  );

  const resetDemoData = useCallback(async () => {
    try {
      await api.request('POST', '/api/v1/dev/reset');
      undoStackRef.current = [];
      lastToastTimeRef.current.clear();
      setSelectedSkuId(null);
      setSelectedStatuses([]);
      setSupplierFilter(null);
      await syncScope('all', true);
      kryonAudio.playSuccess();
      addToast('Backend redb database re-seeded cleanly.');
    } catch (err) {
      kryonAudio.playAlert();
      addToast(`Reset failed: ${err instanceof Error ? err.message : 'network error'}`);
    }
  }, [api, syncScope, addToast]);

  return (
    <KryonContext.Provider
      value={{
        session,
        loginTransition,
        logoutTransition,
        handleLogin,
        handleTransitionMidpoint,
        handleTransitionComplete,
        logout,
        handleLogoutMidpoint,
        handleLogoutComplete,
        theme,
        setTheme,
        filterMode,
        setFilterMode,
        autoRotateFilter,
        setAutoRotateFilter,
        artifact,
        setArtifact,
        reducedMotion,
        setReducedMotion,
        showFps,
        setShowFps,
        soundEnabled,
        setSoundEnabled,
        soundVolume,
        setSoundVolume,
        handleToggleSound,
        dataLoading,
        backendError,
        wsConnected,
        retrySync,
        ledger,
        shipments,
        hubs,
        suppliers,
        metrics,
        activeShift,
        setActiveShift,
        activeRange,
        setActiveRange,
        mlPredictions,
        selectedSkuId,
        setSelectedSkuId,
        selectedStatuses,
        setSelectedStatuses,
        supplierFilter,
        setSupplierFilter,
        streamActive,
        setStreamActive,
        lastSyncMs,
        markSynced,
        decisionFeed,
        ackedAlerts,
        snoozedAlerts,
        ackAlert,
        snoozeAlert1h,
        clearDismissedAlerts,
        injectAnomaly,
        handleOrderAction,
        handleAdvancePoStage,
        handleSetSplitPct,
        handleAdjustStock,
        handleBulkAction,
        handleCreateRequisition,
        handleRerouteShipment,
        handleCommitPolicy,
        rowDensity,
        setRowDensity,
        auditLog,
        auditLogOpen,
        setAuditLogOpen,
        shortcutsOpen,
        setShortcutsOpen,
        undoById,
        undoLast,
        resetDemoData,
        api,
        apiConfig,
        setApiConfig,
        apiLogs,
        cmdOpen,
        setCmdOpen,
        toasts,
        addToast,
      }}
    >
      {children}
    </KryonContext.Provider>
  );
};

export function useKryon(): KryonContextValue {
  const ctx = useContext(KryonContext);
  if (!ctx) throw new Error('useKryon must be used within KryonProvider');
  return ctx;
}
