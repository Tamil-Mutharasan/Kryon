import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileDown,
  Flag,
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BOM_CHILDREN,
  BOM_PARENTS,
  computeDualSourceMetrics,
  computeLandedCost,
  generatePoId,
  getDefaultPoLifecycle,
  L4_CAPEX_THRESHOLD_USD,
  L4_REASON_CODES,
  PO_LIFECYCLE_STEPS,
  type DualSourceMetrics,
  type LandedCostBreakdown,
} from '../data/mockData';
import { useKryon } from '../context/KryonContext';
import { formatHumanInsight } from '../services/kryonApi';
import { fmtNum, fmtUsd, utcNow } from '../utils/format';
import { kryonAudio } from '../utils/kryonAudio';
import { BodyPortal, StatusBadge } from './Primitives';
import type {
  L4ReasonCode,
  LedgerItem,
  OrderActionType,
  PoLifecycleStage,
  SimulationResponse,
} from '../types/kryon';

interface LedgerInspectorProps {
  item: LedgerItem | null;
  allLedger: LedgerItem[];
  onClose: () => void;
  onSelectSku: (skuId: string) => void;
  onAction: (
    skuId: string,
    action: OrderActionType,
    qty: number,
    opts?: { l4Reason?: string }
  ) => void;
  onAdvancePoStage: (skuId: string, stage: PoLifecycleStage) => void;
  onSetSplitPct: (skuId: string, splitPct: number) => void;
  onAdjustStock?: (skuId: string, nextStock: number) => void;
}

const openPrintablePoVoucher = (
  item: LedgerItem,
  qty: number,
  poId: string,
  stage: PoLifecycleStage,
  landed: LandedCostBreakdown,
  dualSource: DualSourceMetrics | null
) => {
  const esc = (s: string) =>
    String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c)
    );
  const ts = utcNow();
  const stageLabel = stage.replace(/_/g, ' ');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(poId)} — Kryon PO Voucher</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 36px; background: #EFECE4; color: #0D0D0F; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }
  .sheet { max-width: 780px; margin: 0 auto; background: #F8F6F0; border: 1px solid rgba(12,12,14,0.22); border-top: 4px solid #B81118; padding: 36px 40px; }
  .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
  .brand { font-family: Georgia, serif; font-size: 32px; letter-spacing: 0.14em; font-weight: 700; }
  .brand span { color: #B81118; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .label { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #555660; }
  .badge { display: inline-block; margin-top: 6px; padding: 4px 10px; border: 1px solid #B81118; color: #B81118; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin: 24px 0; padding: 16px 0; border-top: 1px solid rgba(12,12,14,0.14); border-bottom: 1px solid rgba(12,12,14,0.14); }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { padding: 10px 8px; border-bottom: 1px solid rgba(12,12,14,0.12); font-size: 13px; text-align: left; }
  th { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #555660; }
  .right { text-align: right; }
  .total { font-size: 18px; font-weight: 700; border-top: 2px solid #0D0D0F; }
  .actions { max-width: 780px; margin: 16px auto 0; display: flex; justify-content: flex-end; gap: 10px; }
  button { padding: 10px 18px; background: #B81118; color: #F2EFE9; border: none; font-family: ui-monospace, monospace; font-size: 12px; text-transform: uppercase; cursor: pointer; }
  @media print { body { background: #FFFFFF; padding: 0; } .sheet { border: none; } .actions { display: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="row">
      <div>
        <div class="brand">KRY<span>ON</span></div>
        <div class="label mono">Autonomous Silicon &amp; Hardware Procurement</div>
      </div>
      <div style="text-align:right">
        <div class="label mono">Purchase Order Voucher</div>
        <div class="mono" style="font-size:20px;font-weight:700;margin-top:2px;">${esc(poId)}</div>
        <div class="badge mono">${esc(stageLabel)}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label mono">Vendor / HQ</div>
        <div style="font-weight:600;margin-top:4px;">${esc(item.supplier)}</div>
        <div class="mono" style="font-size:12px;color:#4B4B53;">${esc(item.origin)}</div>
      </div>
      <div>
        <div class="label mono">Ship-From Hub &amp; Corridor</div>
        <div class="mono" style="font-weight:600;margin-top:4px;">HUB: ${esc(item.shipFromHub)} → AUS</div>
        <div class="mono" style="font-size:12px;color:#4B4B53;">${esc(landed.corridorLabel)}</div>
      </div>
      <div>
        <div class="label mono">SKU Reference</div>
        <div class="mono" style="font-weight:600;margin-top:4px;">${esc(item.id)}</div>
        <div style="font-size:13px;color:#4B4B53;">${esc(item.name)}</div>
      </div>
      <div>
        <div class="label mono">Issued Timestamp</div>
        <div class="mono" style="font-weight:600;margin-top:4px;">${esc(ts)}</div>
        <div class="mono" style="font-size:12px;color:#4B4B53;">${item.l4Reason ? `L4 Reason: ${esc(item.l4Reason)}` : 'Standard Procurement Release'}</div>
      </div>
      ${
        dualSource && dualSource.backupPct > 0
          ? `<div style="grid-column:1 / -1;padding-top:10px;border-top:1px dashed rgba(12,12,14,0.2);">
               <div class="label mono">Dual-Sourcing Split Allocation (${dualSource.primaryPct}/${dualSource.backupPct})</div>
               <div class="mono" style="font-size:12px;margin-top:4px;">
                 Primary: ${esc(item.supplier)} (${fmtNum(dualSource.primaryQty)} u) &nbsp;|&nbsp;
                 Backup: ${esc(dualSource.backupName)} (${fmtNum(dualSource.backupQty)} u) &nbsp;|&nbsp;
                 Blended: ${fmtUsd(dualSource.blendedUnitCost, 2)}/u · ${dualSource.blendedLeadTime}d LT · ${dualSource.blendedOtd}% OTD
               </div>
             </div>`
          : ''
      }
    </div>

    <table>
      <thead>
        <tr>
          <th>Line Item Breakdown</th>
          <th class="right">Qty</th>
          <th class="right">Unit Rate</th>
          <th class="right">Extended</th>
        </tr>
      </thead>
      <tbody class="mono">
        <tr>
          <td>Base Unit Cost (${esc(item.category)})</td>
          <td class="right">${fmtNum(qty)}</td>
          <td class="right">${fmtUsd(landed.baseUnit, 2)}</td>
          <td class="right">${fmtUsd(landed.baseTotal, 2)}</td>
        </tr>
        <tr>
          <td>Estimated Freight (${landed.freightPct}%)</td>
          <td class="right">${fmtNum(qty)}</td>
          <td class="right">${fmtUsd(landed.freightUnit, 2)}</td>
          <td class="right">${fmtUsd(landed.freightUnit * qty, 2)}</td>
        </tr>
        <tr>
          <td>Duty / Tariff Estimate (${landed.tariffPct}%)</td>
          <td class="right">${fmtNum(qty)}</td>
          <td class="right">${fmtUsd(landed.tariffUnit, 2)}</td>
          <td class="right">${fmtUsd(landed.tariffUnit * qty, 2)}</td>
        </tr>
        <tr>
          <td>MOQ Volume Rebate (${landed.rebatePct > 0 ? `-${landed.rebatePct}%` : '0%'})</td>
          <td class="right">${fmtNum(qty)}</td>
          <td class="right">-${fmtUsd(landed.rebateUnit, 2)}</td>
          <td class="right">-${fmtUsd(landed.rebateUnit * qty, 2)}</td>
        </tr>
        <tr class="total">
          <td colspan="2">Total Estimated Landed PO Value</td>
          <td class="right">${fmtUsd(landed.landedUnit, 2)}/u</td>
          <td class="right">${fmtUsd(landed.totalLanded, 2)}</td>
        </tr>
      </tbody>
    </table>

    <p class="mono" style="font-size:11px;color:#555660;margin-top:24px;">
      Generated client-side by Kryon Procurement Console. Use your browser Print dialog to save as PDF.
    </p>
  </div>
  <div class="actions">
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${poId}.html`;
    a.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const LedgerInspector: React.FC<LedgerInspectorProps> = ({
  item,
  allLedger,
  onClose,
  onSelectSku,
  onAction,
  onAdvancePoStage,
  onSetSplitPct,
  onAdjustStock,
}) => {
  const { mlPredictions, api } = useKryon();
  const [overrideQty, setOverrideQty] = useState(item ? item.batchQty : 0);
  const [stockDraft, setStockDraft] = useState(item ? item.stock : 0);
  const [hoverDay, setHoverDay] = useState<{ x: number; y: number; val: number; day: string } | null>(null);
  const [approvedStamp, setApprovedStamp] = useState(false);
  const [l4GateOpen, setL4GateOpen] = useState(false);
  const [l4Reason, setL4Reason] = useState<L4ReasonCode>(L4_REASON_CODES[0]);
  const [simOpen, setSimOpen] = useState(false);
  const [simDemand, setSimDemand] = useState(0);
  const [simOtdDrop, setSimOtdDrop] = useState(0);
  const [simExtraLt, setSimExtraLt] = useState(0);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<SimulationResponse | null>(null);
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const approveTimerRef = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closeTimerRef.current !== null) return;
    kryonAudio.playDrawerClose();
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setClosing(false);
      onClose();
    }, 210);
  }, [onClose]);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (approveTimerRef.current !== null) {
      window.clearTimeout(approveTimerRef.current);
      approveTimerRef.current = null;
    }
    if (item) {
      setOverrideQty(item.batchQty);
      setStockDraft(item.stock);
      setApprovedStamp(false);
      setL4GateOpen(false);
      setL4Reason(L4_REASON_CODES[0]);
      setSimDemand(0);
      setSimOtdDrop(0);
      setSimExtraLt(0);
      setSimResult(null);
      setSimError(null);
      setHoverDay(null);
      setClosing(false);
      kryonAudio.playDrawerOpen();
    }
  }, [item]);

  // Debounced (~180ms) read-only What-If ML simulation against live backend models.
  useEffect(() => {
    if (!item || !simOpen) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSimLoading(true);
      setSimError(null);
      try {
        const res = await api.engine.simulate({
          skuId: item.id,
          demandSpikePct: simDemand,
          otdDropPct: simOtdDrop,
          extraLeadTimeDays: simExtraLt,
        });
        if (!cancelled) setSimResult(res.data);
      } catch (err) {
        if (!cancelled) {
          setSimResult(null);
          setSimError(err instanceof Error ? err.message : 'Simulation failed');
        }
      } finally {
        if (!cancelled) setSimLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [item, simOpen, simDemand, simOtdDrop, simExtraLt, api]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (approveTimerRef.current !== null) window.clearTimeout(approveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [requestClose]);

  const mlPred = item ? mlPredictions[item.id] || null : null;
  const insight = useMemo(
    () => (item ? formatHumanInsight(item, mlPred) : null),
    [item, mlPred]
  );
  const landed = useMemo(
    () => (item ? computeLandedCost(item, overrideQty) : null),
    [item, overrideQty]
  );
  const dualSource = useMemo(
    () => (item ? computeDualSourceMetrics(item, overrideQty, item.backupSplitPct || 0) : null),
    [item, overrideQty]
  );

  const bomInfo = useMemo(() => {
    if (!item) return null;
    const byId = new Map(allLedger.map((s) => [s.id, s]));
    const upstream = (BOM_PARENTS[item.id] || [])
      .map((id) => byId.get(id))
      .filter((x): x is LedgerItem => Boolean(x));
    const downstream = (BOM_CHILDREN[item.id] || [])
      .map((id) => byId.get(id))
      .filter((x): x is LedgerItem => Boolean(x));
    const upstreamAtRisk = upstream.filter(
      (u) => u.status === 'Critical' || u.stock < u.safetyStock
    );
    const blockedValue = downstream.reduce((sum, d) => sum + d.batchQty * d.unitCost, 0);
    return { upstream, downstream, upstreamAtRisk, blockedValue };
  }, [item, allLedger]);

  if (!item || !landed) return null;

  const poStage = getDefaultPoLifecycle(item);
  const poId = item.poId || generatePoId(item.id);
  const requiresL4 = overrideQty * item.unitCost >= L4_CAPEX_THRESHOLD_USD;
  const activeStepIdx =
    poStage === 'PENDING_L4'
      ? 0
      : PO_LIFECYCLE_STEPS.findIndex((s) => s.id === poStage);

  const isPostApproval =
    poStage === 'ISSUED' ||
    poStage === 'IN_TRANSIT' ||
    poStage === 'GRN_RECEIVED' ||
    poStage === 'MATCHED_3WAY';
  const isMatchedComplete = poStage === 'MATCHED_3WAY';
  const nextPoStage: PoLifecycleStage | null =
    poStage === 'ISSUED'
      ? 'IN_TRANSIT'
      : poStage === 'IN_TRANSIT'
      ? 'GRN_RECEIVED'
      : poStage === 'GRN_RECEIVED'
      ? 'MATCHED_3WAY'
      : null;

  const maxB = Math.max(...item.burnRate14d, item.safetyStock * 1.2);
  const minB = Math.min(...item.burnRate14d, item.safetyStock * 0.6);
  const span = Math.max(1, maxB - minB);
  const coords = item.burnRate14d.map((v, i) => ({
    x: (i / Math.max(1, item.burnRate14d.length - 1)) * 220,
    y: 54 - ((v - minB) / span) * 44,
    val: v,
    day: `D-${item.burnRate14d.length - 1 - i}`,
  }));
  const sparkD = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const safetyY = 54 - ((item.safetyStock - minB) / span) * 44;

  const gaugeMax = Math.max(item.reorderPoint * 1.4, item.stock * 1.15, 1);
  const stockPct = Math.min(100, (item.stock / gaugeMax) * 100);
  const safetyPct = Math.min(100, (item.safetyStock / gaugeMax) * 100);
  const reorderPct = Math.min(100, (item.reorderPoint / gaugeMax) * 100);

  const handleApproveClick = () => {
    if (isMatchedComplete) return;
    if (isPostApproval && nextPoStage) {
      onAdvancePoStage(item.id, nextPoStage);
      return;
    }
    if (requiresL4 && !l4GateOpen) {
      kryonAudio.playAlert();
      setL4GateOpen(true);
      return;
    }
    setApprovedStamp(true);
    onAction(item.id, 'APPROVE_PO', overrideQty);
    if (approveTimerRef.current !== null) window.clearTimeout(approveTimerRef.current);
    approveTimerRef.current = window.setTimeout(() => {
      approveTimerRef.current = null;
      setApprovedStamp(false);
    }, 1400);
  };

  const handleConfirmL4 = () => {
    setL4GateOpen(false);
    setApprovedStamp(true);
    onAction(item.id, 'APPROVE_PO', overrideQty, { l4Reason });
    if (approveTimerRef.current !== null) window.clearTimeout(approveTimerRef.current);
    approveTimerRef.current = window.setTimeout(() => {
      approveTimerRef.current = null;
      setApprovedStamp(false);
    }, 1400);
  };

  const canPrintVoucher = poStage !== 'NONE';

  return (
    <BodyPortal>
      <aside
        key={item.id}
        className={`fixed inset-x-2 bottom-2 sm:inset-auto sm:bottom-5 sm:right-5 z-[60] w-auto sm:w-[488px] sm:max-w-[calc(100vw-2.5rem)] max-h-[82dvh] sm:max-h-[calc(100vh-88px)] flex flex-col border overflow-hidden overflow-x-hidden ${
          closing ? 'kryon-drawer-out' : 'kryon-drawer-in'
        }`}
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--hairline-strong)',
          boxShadow: 'var(--shadow-panel)',
          color: 'var(--ink-primary)',
        }}
      >
        <div className="h-[2px] w-full bg-[#DC1E26] kryon-laser-sweep shrink-0" />

        <div
          className="p-5 border-b flex items-start justify-between gap-4 shrink-0"
          style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="font-mono-tech text-[13px] font-semibold" style={{ color: 'var(--crimson-signal)' }}>
                {item.id}
              </span>
              <StatusBadge status={item.status} />
            </div>
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight">{item.name}</h3>
            <p className="text-[13px] mt-1" style={{ color: 'var(--ink-secondary)' }}>
              {item.supplier} · {item.origin} · Ship-From Hub: <span className="font-mono-tech">{item.shipFromHub}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-2 border hover:border-[var(--crimson-signal)] cursor-pointer transition-colors shrink-0"
            style={{ borderColor: 'var(--hairline)', color: 'var(--ink-secondary)' }}
            aria-label="Close Inspector"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--hairline)' }}>
          {/* Core KPI Grid */}
          <div
            className="grid grid-cols-2 divide-x divide-y font-mono-tech text-[13px]"
            style={{ borderColor: 'var(--hairline)' }}
          >
            <div className="p-4 flex justify-between" style={{ borderColor: 'var(--hairline)' }}>
              <span style={{ color: 'var(--ink-muted)' }}>STOCK</span>
              <strong>{fmtNum(item.stock)}</strong>
            </div>
            <div className="p-4 flex justify-between" style={{ borderColor: 'var(--hairline)' }}>
              <span style={{ color: 'var(--ink-muted)' }}>REORDER PT</span>
              <span>{fmtNum(item.reorderPoint)}</span>
            </div>
            <div className="p-4 flex justify-between" style={{ borderColor: 'var(--hairline)' }}>
              <span style={{ color: 'var(--ink-muted)' }}>SAFETY FLOOR</span>
              <span style={{ color: 'var(--accent-ochre)' }}>{fmtNum(item.safetyStock)}</span>
            </div>
            <div className="p-4 flex justify-between" style={{ borderColor: 'var(--hairline)' }}>
              <span style={{ color: 'var(--ink-muted)' }}>SUPPLIER OTD</span>
              <span style={{ color: 'var(--accent-emerald)' }}>{item.reliability}%</span>
            </div>
          </div>

          {/* Manual On-Hand Stock Receipt / Adjustment */}
          {onAdjustStock && (
            <div
              className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px]"
              style={{ backgroundColor: 'var(--bg-surface)' }}
            >
              <span className="uppercase tracking-[0.1em]" style={{ color: 'var(--ink-muted)' }}>
                Adjust On-Hand Stock
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={stockDraft}
                  onChange={(e) => setStockDraft(Math.max(0, Number(e.target.value) || 0))}
                  aria-label="On-hand stock count"
                  className="w-20 px-2 py-1 text-center font-mono-tech text-[12px] border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => onAdjustStock(item.id, stockDraft)}
                  className="px-2.5 py-1 border uppercase cursor-pointer hover:border-[var(--crimson-signal)]"
                  style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-primary)' }}
                >
                  Set Stock
                </button>
              </div>
            </div>
          )}

          {/* Closed-Loop PO Lifecycle Stepper */}
          <div className="p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-surface)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px] uppercase">
              <span style={{ color: 'var(--ink-muted)' }}>
                PO LIFECYCLE · <strong style={{ color: 'var(--ink-primary)' }}>{poId}</strong>
                {poStage === 'PENDING_L4' && (
                  <span style={{ color: 'var(--accent-ochre)' }}> (L4 HOLD)</span>
                )}
              </span>
              {canPrintVoucher && (
                <button
                  type="button"
                  onClick={() => {
                    kryonAudio.playClick();
                    openPrintablePoVoucher(item, overrideQty, poId, poStage, landed, dualSource);
                  }}
                  className="px-2 py-0.5 border flex items-center gap-1 cursor-pointer hover:border-[var(--crimson-signal)]"
                  style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-primary)' }}
                >
                  <FileDown size={11} /> Download PO Voucher
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {PO_LIFECYCLE_STEPS.map((st, idx) => {
                const done = activeStepIdx >= 0 && idx < activeStepIdx;
                const current = activeStepIdx === idx;
                const canStepTo = st.id === nextPoStage;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={!canStepTo}
                    onClick={() => {
                      if (canStepTo) onAdvancePoStage(item.id, st.id);
                    }}
                    className={`py-1.5 px-1 border font-mono-tech text-[9px] sm:text-[10px] text-center transition-colors leading-tight break-words min-w-0 ${
                      canStepTo ? 'cursor-pointer hover:border-[var(--accent-cobalt)]' : 'cursor-default'
                    }`}
                    title={canStepTo ? `Advance PO to ${st.label}` : st.label}
                    style={{
                      borderColor: current
                        ? 'var(--crimson-signal)'
                        : done
                        ? 'var(--accent-emerald)'
                        : 'var(--hairline)',
                      backgroundColor: current
                        ? 'rgba(220,30,38,0.14)'
                        : done
                        ? 'rgba(31,157,112,0.12)'
                        : 'var(--bg-canvas)',
                      color: current
                        ? 'var(--crimson-signal)'
                        : done
                        ? 'var(--accent-emerald)'
                        : 'var(--ink-muted)',
                    }}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
            {item.l4Reason && (
              <div className="font-mono-tech text-[11px]" style={{ color: 'var(--accent-emerald)' }}>
                L4 Auth: {item.l4Reason}
              </div>
            )}
          </div>

          {/* Dual-Sourcing Split-PO Allocation */}
          {dualSource && (
            <div className="p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-surface)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px] uppercase">
                <span style={{ color: 'var(--ink-muted)' }}>
                  Dual-Source Split · Backup: <strong style={{ color: 'var(--ink-primary)' }}>{dualSource.backupName}</strong>
                </span>
                <div className="flex border" style={{ borderColor: 'var(--hairline-strong)' }}>
                  {[0, 30, 50].map((pct) => {
                    const active = dualSource.backupPct === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => onSetSplitPct(item.id, pct)}
                        className="px-2 py-0.5 text-[11px] cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--crimson-primary)' : 'transparent',
                          color: active ? '#F2EFE9' : 'var(--ink-secondary)',
                        }}
                      >
                        {100 - pct}/{pct}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono-tech text-[12px]">
                <div className="p-2 border" style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>Blended LT</span>
                  <strong>{dualSource.blendedLeadTime}d</strong>
                </div>
                <div className="p-2 border" style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>Blended Unit</span>
                  <strong>{fmtUsd(dualSource.blendedUnitCost, 2)}</strong>
                </div>
                <div className="p-2 border" style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-canvas)' }}>
                  <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>Adj. OTD%</span>
                  <strong style={{ color: 'var(--accent-emerald)' }}>{dualSource.blendedOtd}%</strong>
                </div>
              </div>
              {dualSource.backupPct > 0 && (
                <div className="font-mono-tech text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  Split qty: {fmtNum(dualSource.primaryQty)} primary ({item.supplier}) + {fmtNum(dualSource.backupQty)} backup ({dualSource.backupName})
                </div>
              )}
            </div>
          )}

          {/* BOM / Dependency Blast-Radius */}
          {bomInfo && (bomInfo.upstream.length > 0 || bomInfo.downstream.length > 0) && (
            <div className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px] uppercase">
                <span className="flex items-center gap-1.5" style={{ color: 'var(--crimson-signal)' }}>
                  <GitBranch size={12} /> Dependency Blast-Radius
                </span>
                {bomInfo.downstream.length > 0 && (
                  <span style={{ color: 'var(--accent-ochre)' }}>
                    Blocks {bomInfo.downstream.length} SKU{bomInfo.downstream.length > 1 ? 's' : ''} · ~
                    {fmtUsd(bomInfo.blockedValue)} at risk
                  </span>
                )}
              </div>

              {bomInfo.upstream.length > 0 && (
                <div className="space-y-1">
                  <span className="font-mono-tech text-[10px] uppercase block" style={{ color: 'var(--ink-muted)' }}>
                    Upstream Components ({bomInfo.upstreamAtRisk.length} at risk)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {bomInfo.upstream.map((u) => {
                      const atRisk = u.status === 'Critical' || u.stock < u.safetyStock;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => onSelectSku(u.id)}
                          className="px-2 py-0.5 border font-mono-tech text-[11px] cursor-pointer hover:border-[var(--crimson-signal)]"
                          style={{
                            borderColor: atRisk ? 'var(--crimson-signal)' : 'var(--hairline-strong)',
                            backgroundColor: atRisk ? 'rgba(220,30,38,0.1)' : 'var(--bg-surface)',
                            color: atRisk ? 'var(--crimson-signal)' : 'var(--ink-primary)',
                          }}
                        >
                          {u.id} · {u.stock}/{u.safetyStock}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {bomInfo.downstream.length > 0 && (
                <div className="space-y-1">
                  <span className="font-mono-tech text-[10px] uppercase block" style={{ color: 'var(--ink-muted)' }}>
                    Downstream Finished SKUs Blocked
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {bomInfo.downstream.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onSelectSku(d.id)}
                        className="px-2 py-0.5 border font-mono-tech text-[11px] cursor-pointer hover:border-[var(--accent-ochre)]"
                        style={{
                          borderColor: 'var(--accent-ochre)',
                          backgroundColor: 'rgba(212,138,39,0.1)',
                          color: 'var(--accent-ochre)',
                        }}
                      >
                        {d.id} (~{fmtUsd(d.batchQty * d.unitCost)})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 14-Day Burn Curve */}
          <div className="p-5 space-y-4">
            <div
              className="p-3.5 border"
              style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex justify-between font-mono-tech text-[12px] mb-1.5">
                <span style={{ color: 'var(--ink-muted)' }}>14-DAY BURN CURVE</span>
                <span style={{ color: hoverDay ? 'var(--crimson-signal)' : 'var(--ink-muted)' }}>
                  {hoverDay ? `${hoverDay.day}: ${fmtNum(hoverDay.val)} units` : 'Hover to inspect'}
                </span>
              </div>
              <svg viewBox="0 0 220 60" className="w-full h-16 overflow-visible">
                <line
                  x1="0"
                  y1={Math.max(4, Math.min(54, safetyY))}
                  x2="220"
                  y2={Math.max(4, Math.min(54, safetyY))}
                  stroke="var(--accent-ochre)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <path
                  d={sparkD}
                  fill="none"
                  stroke="var(--crimson-signal)"
                  strokeWidth="2"
                  className="kryon-burn-draw"
                />
                {coords.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={hoverDay?.day === p.day ? 4 : 2.2}
                    fill="var(--crimson-signal)"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoverDay(p)}
                    onMouseLeave={() => setHoverDay(null)}
                  />
                ))}
              </svg>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between font-mono-tech text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                <span>STOCK vs. SAFETY &amp; REORDER</span>
                <span
                  style={{
                    color: item.stock < item.safetyStock ? 'var(--crimson-signal)' : 'var(--accent-emerald)',
                  }}
                >
                  {item.stock < item.safetyStock ? 'BELOW SAFETY FLOOR' : 'NOMINAL BUFFER'}
                </span>
              </div>
              <div className="relative h-2 w-full bg-[var(--hairline)]">
                <div
                  className="h-full transition-all duration-500"
                  style={{
                    width: `${stockPct}%`,
                    backgroundColor:
                      item.stock < item.safetyStock
                        ? 'var(--crimson-signal)'
                        : item.stock < item.reorderPoint
                        ? 'var(--accent-ochre)'
                        : 'var(--accent-emerald)',
                  }}
                />
                <span
                  className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-[#DC1E26]"
                  style={{ left: `${safetyPct}%` }}
                />
                <span
                  className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-[#D48A27]"
                  style={{ left: `${reorderPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Landed Cost, Tariff & MOQ Price-Break Breakdown */}
          <div className="p-4 space-y-2 font-mono-tech text-[12px]" style={{ backgroundColor: 'var(--bg-surface)' }}>
            <div className="flex items-center justify-between uppercase text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              <span>Landed Cost &amp; MOQ · {landed.corridorLabel}</span>
              <span style={{ color: landed.rebatePct > 0 ? 'var(--accent-emerald)' : 'var(--ink-muted)' }}>
                {landed.rebatePct > 0
                  ? `-${landed.rebatePct}% volume rebate`
                  : overrideQty < 500
                  ? '500+ units: -4% rebate'
                  : ''}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
              <span style={{ color: 'var(--ink-muted)' }}>Base Unit</span>
              <span className="text-right">{fmtUsd(landed.baseUnit, 2)}</span>
              <span style={{ color: 'var(--ink-muted)' }}>Est. Freight ({landed.freightPct}%)</span>
              <span className="text-right">+{fmtUsd(landed.freightUnit, 2)}</span>
              <span style={{ color: 'var(--ink-muted)' }}>Duty / Tariff ({landed.tariffPct}%)</span>
              <span className="text-right">+{fmtUsd(landed.tariffUnit, 2)}</span>
              <span style={{ color: 'var(--ink-muted)' }}>MOQ Discount ({landed.rebatePct}%)</span>
              <span className="text-right" style={{ color: landed.rebatePct > 0 ? 'var(--accent-emerald)' : 'var(--ink-muted)' }}>
                -{fmtUsd(landed.rebateUnit, 2)}
              </span>
            </div>
            <div
              className="pt-2 border-t flex justify-between font-semibold"
              style={{ borderColor: 'var(--hairline-strong)' }}
            >
              <span>Unit Landed / Total PO</span>
              <span>
                {fmtUsd(landed.landedUnit, 2)} · {fmtUsd(landed.totalLanded, 2)}
              </span>
            </div>
          </div>

          {/* Optimization Engine Insight */}
          {insight && (
            <div className="p-5 relative space-y-2" style={{ backgroundColor: 'var(--bg-surface)' }}>
              <span
                className="absolute left-0 top-0 bottom-0 w-[2px]"
                style={{
                  backgroundColor:
                    insight.tone === 'critical'
                      ? 'var(--crimson-signal)'
                      : insight.tone === 'warning'
                      ? 'var(--accent-ochre)'
                      : 'var(--accent-emerald)',
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[11px] uppercase tracking-[0.12em] flex items-center gap-1.5"
                  style={{
                    color:
                      insight.tone === 'critical'
                        ? 'var(--crimson-signal)'
                        : insight.tone === 'warning'
                        ? 'var(--accent-ochre)'
                        : 'var(--accent-emerald)',
                  }}
                >
                  <Sparkles size={13} /> OPTIMIZATION INSIGHT
                </span>
                {mlPred && typeof mlPred.lateRiskPct === 'number' && (
                  <span
                    className="px-2 py-0.5 border font-mono-tech text-[10px] uppercase tracking-[0.08em]"
                    style={{
                      borderColor:
                        mlPred.lateRiskLevel === 'HIGH'
                          ? 'var(--crimson-signal)'
                          : mlPred.lateRiskLevel === 'MEDIUM'
                          ? 'var(--accent-ochre)'
                          : 'var(--accent-emerald)',
                      color:
                        mlPred.lateRiskLevel === 'HIGH'
                          ? 'var(--crimson-signal)'
                          : mlPred.lateRiskLevel === 'MEDIUM'
                          ? 'var(--accent-ochre)'
                          : 'var(--accent-emerald)',
                      backgroundColor:
                        mlPred.lateRiskLevel === 'HIGH'
                          ? 'rgba(220,30,38,0.12)'
                          : mlPred.lateRiskLevel === 'MEDIUM'
                          ? 'rgba(212,138,39,0.12)'
                          : 'rgba(31,157,112,0.12)',
                    }}
                  >
                    LATE RISK {mlPred.lateRiskPct.toFixed(1)}% · {mlPred.lateRiskLevel || 'MEDIUM'}
                  </span>
                )}
              </div>
              {mlPred && (
                <div
                  className="grid grid-cols-3 gap-2 font-mono-tech text-[11px] p-2.5 border"
                  style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div>
                    <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                      ML EOQ
                    </span>
                    <strong>{fmtNum(mlPred.recommendedEoq)} u</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                      Pred Delay
                    </span>
                    <strong>+{mlPred.predictedDelayDays.toFixed(2)}d</strong>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                      Late Risk
                    </span>
                    <strong
                      style={{
                        color:
                          mlPred.lateRiskLevel === 'HIGH'
                            ? 'var(--crimson-signal)'
                            : mlPred.lateRiskLevel === 'MEDIUM'
                            ? 'var(--accent-ochre)'
                            : 'var(--accent-emerald)',
                      }}
                    >
                      {typeof mlPred.lateRiskPct === 'number'
                        ? `${mlPred.lateRiskPct.toFixed(1)}%`
                        : '—'}
                    </strong>
                  </div>
                </div>
              )}
              <div className="font-semibold text-[15px]">{insight.headline}</div>
              <p className="text-[14px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                {insight.summary}
              </p>
            </div>
          )}

          {/* Interactive What-If Disruption Simulator (read-only 3-model scoring) */}
          <div style={{ backgroundColor: 'var(--bg-surface)' }}>
            <button
              type="button"
              onClick={() => {
                kryonAudio.playClick();
                setSimOpen((o) => !o);
              }}
              className="w-full px-5 py-3 flex items-center justify-between gap-2 font-mono-tech text-[11px] uppercase tracking-[0.12em] cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: simOpen ? 'var(--crimson-signal)' : 'var(--ink-secondary)' }}
            >
              <span>What-If Disruption Simulator</span>
              <span className="flex items-center gap-2">
                {simLoading && <RefreshCw size={12} className="animate-spin" />}
                {simOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>

            {simOpen && (
              <div className="px-5 pb-4 pt-1 space-y-3 border-t" style={{ borderColor: 'var(--hairline)' }}>
                <div className="flex flex-wrap gap-1.5 font-mono-tech text-[10px] uppercase">
                  {[
                    { label: 'Reset', d: 0, o: 0, l: 0 },
                    { label: 'Demand Surge (+40%)', d: 40, o: 0, l: 0 },
                    { label: 'Port Delay (+10d)', d: 0, o: 0, l: 10 },
                    { label: 'Vendor Slip (-12% OTD)', d: 0, o: 12, l: 0 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setSimDemand(p.d);
                        setSimOtdDrop(p.o);
                        setSimExtraLt(p.l);
                      }}
                      className="px-2 py-0.5 border cursor-pointer hover:border-[var(--crimson-signal)]"
                      style={{
                        borderColor:
                          simDemand === p.d && simOtdDrop === p.o && simExtraLt === p.l
                            ? 'var(--crimson-signal)'
                            : 'var(--hairline-strong)',
                        color:
                          simDemand === p.d && simOtdDrop === p.o && simExtraLt === p.l
                            ? 'var(--crimson-signal)'
                            : 'var(--ink-secondary)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5 font-mono-tech text-[11px]">
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--ink-muted)' }}>DEMAND SPIKE</span>
                      <span>{simDemand >= 0 ? `+${simDemand}%` : `${simDemand}%`}</span>
                    </div>
                    <input
                      type="range"
                      min={-30}
                      max={100}
                      step={5}
                      value={simDemand}
                      onChange={(e) => setSimDemand(Number(e.target.value))}
                      className="w-full accent-[var(--crimson-signal)] cursor-pointer"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--ink-muted)' }}>SUPPLIER OTD DROP</span>
                      <span>-{simOtdDrop}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      step={1}
                      value={simOtdDrop}
                      onChange={(e) => setSimOtdDrop(Number(e.target.value))}
                      className="w-full accent-[var(--crimson-signal)] cursor-pointer"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--ink-muted)' }}>ADDED LEAD-TIME DAYS</span>
                      <span>+{simExtraLt}d</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={30}
                      step={1}
                      value={simExtraLt}
                      onChange={(e) => setSimExtraLt(Number(e.target.value))}
                      className="w-full accent-[var(--crimson-signal)] cursor-pointer"
                    />
                  </label>
                </div>

                {simError && (
                  <div
                    className="p-2.5 border font-mono-tech text-[11px]"
                    style={{
                      borderColor: 'var(--crimson-signal)',
                      backgroundColor: 'rgba(220,30,38,0.1)',
                      color: 'var(--crimson-signal)',
                    }}
                  >
                    {simError}
                  </div>
                )}

                {simResult && !simError && (
                  <div
                    className="p-3 border space-y-2 font-mono-tech text-[11px]"
                    style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <div className="flex items-center justify-between text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                      <span>Baseline → Simulated</span>
                      <span>{simResult.inferenceUs} µs</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                      <div>
                        <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                          ML EOQ
                        </span>
                        <strong>
                          {fmtNum(simResult.baseline.recommendedEoq)} → {fmtNum(simResult.simulated.recommendedEoq)} u
                        </strong>
                        {simResult.deltas.eoqDelta !== 0 && (
                          <span
                            className="ml-1.5 text-[10px]"
                            style={{ color: simResult.deltas.eoqDelta > 0 ? 'var(--accent-ochre)' : 'var(--accent-emerald)' }}
                          >
                            ({simResult.deltas.eoqDelta > 0 ? '+' : ''}
                            {simResult.deltas.eoqDelta})
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                          Pred Delay
                        </span>
                        <strong>
                          +{simResult.baseline.predictedDelayDays.toFixed(2)}d → +{simResult.simulated.predictedDelayDays.toFixed(2)}d
                        </strong>
                        {simResult.deltas.delayDeltaDays !== 0 && (
                          <span
                            className="ml-1 text-[10px]"
                            style={{
                              color: simResult.deltas.delayDeltaDays > 0 ? 'var(--crimson-signal)' : 'var(--accent-emerald)',
                            }}
                          >
                            ({simResult.deltas.delayDeltaDays > 0 ? '+' : ''}
                            {simResult.deltas.delayDeltaDays.toFixed(2)}d)
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                          Late Risk %
                        </span>
                        <strong
                          style={{
                            color:
                              simResult.simulated.lateRiskLevel === 'HIGH'
                                ? 'var(--crimson-signal)'
                                : simResult.simulated.lateRiskLevel === 'MEDIUM'
                                ? 'var(--accent-ochre)'
                                : 'var(--accent-emerald)',
                          }}
                        >
                          {simResult.simulated.lateRiskPct.toFixed(1)}% ({simResult.simulated.lateRiskLevel})
                        </strong>
                        {simResult.deltas.lateRiskDeltaPct !== 0 && (
                          <span className="ml-1 text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                            {simResult.deltas.lateRiskDeltaPct > 0 ? '+' : ''}
                            {simResult.deltas.lateRiskDeltaPct.toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                          Est. PO Value
                        </span>
                        <strong>{fmtUsd(simResult.simulated.estimatedOrderValue)}</strong>
                      </div>
                    </div>
                    {simResult.simulated.triggersL4Gate && (
                      <div
                        className="px-2 py-1 border text-[10px] uppercase flex items-center gap-1.5"
                        style={{
                          borderColor: 'var(--accent-ochre)',
                          color: 'var(--accent-ochre)',
                          backgroundColor: 'rgba(212,138,39,0.1)',
                        }}
                      >
                        <ShieldAlert size={11} /> Triggers L4 Gate (&gt;$250K CapEx)
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Audit Event History */}
          <div className="p-5 space-y-2.5">
            <span
              className="font-mono-tech text-[12px] uppercase tracking-[0.12em] block"
              style={{ color: 'var(--ink-muted)' }}
            >
              AUDIT EVENT HISTORY
            </span>
            <div className="relative pl-4 space-y-2.5">
              <span className="absolute left-1 top-1.5 bottom-1.5 w-[1px] bg-[var(--hairline-strong)]" />
              {(item.auditHistory || []).slice(0, 5).map((ev, i) => (
                <div key={i} className="relative flex gap-3 font-mono-tech text-[12px]">
                  <span
                    className="absolute left-[-15px] top-1.5 w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: i === 0 ? 'var(--crimson-signal)' : 'var(--ink-muted)' }}
                  />
                  <span className="shrink-0" style={{ color: 'var(--crimson-signal)' }}>
                    {ev.ts}
                  </span>
                  <span style={{ color: 'var(--ink-secondary)' }}>{ev.msg}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Action Dock & Inline L4 Authorization Gate */}
        <div
          className="p-4 sm:p-5 border-t space-y-3 shrink-0"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-elevated)' }}
        >
          {l4GateOpen && (
            <div
              className="p-3 border space-y-2.5 font-mono-tech text-[12px]"
              style={{
                borderColor: 'var(--accent-ochre)',
                backgroundColor: 'rgba(212,138,39,0.10)',
              }}
            >
              <div className="flex items-center justify-between gap-2" style={{ color: 'var(--accent-ochre)' }}>
                <span className="flex items-center gap-1.5 uppercase font-semibold">
                  <ShieldAlert size={14} /> L4 Authorization Gate (≥ {fmtUsd(L4_CAPEX_THRESHOLD_USD)})
                </span>
                <button
                  type="button"
                  onClick={() => setL4GateOpen(false)}
                  className="cursor-pointer"
                  aria-label="Cancel L4 gate"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={l4Reason}
                  onChange={(e) => setL4Reason(e.target.value as L4ReasonCode)}
                  className="flex-1 px-2.5 py-1.5 border outline-none text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  {L4_REASON_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleConfirmL4}
                  className="px-3 py-1.5 text-[#F2EFE9] uppercase cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--crimson-primary)' }}
                >
                  Confirm L4 Issue
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <label
                className="font-mono-tech text-[11px] uppercase block mb-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                Override Batch Qty
              </label>
              <div className="flex flex-wrap items-center gap-y-1">
                <button
                  type="button"
                  onClick={() => setOverrideQty((q) => Math.max(10, q - 10))}
                  className="p-2 border cursor-pointer hover:border-[var(--crimson-signal)]"
                  style={{ borderColor: 'var(--hairline-strong)' }}
                  aria-label="Decrease quantity"
                >
                  <Minus size={13} />
                </button>
                <input
                  type="number"
                  min={1}
                  value={overrideQty}
                  onChange={(e) => setOverrideQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 py-1.5 text-center font-mono-tech text-[14px] border-y outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setOverrideQty((q) => q + 10)}
                  className="p-2 border cursor-pointer hover:border-[var(--crimson-signal)]"
                  style={{ borderColor: 'var(--hairline-strong)' }}
                  aria-label="Increase quantity"
                >
                  <Plus size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onAction(item.id, 'OVERRIDE_QTY', overrideQty)}
                  className="ml-2 px-3 py-1.5 font-mono-tech text-[12px] uppercase border hover:border-[var(--ink-primary)] cursor-pointer"
                  style={{ borderColor: 'var(--hairline-strong)' }}
                >
                  Apply
                </button>
              </div>
            </div>
            <div className="text-right font-mono-tech">
              <span className="text-[11px] uppercase block" style={{ color: 'var(--ink-muted)' }}>
                EST. LANDED TOTAL
              </span>
              <span className="text-xl font-semibold">{fmtUsd(landed.totalLanded, 2)}</span>
              <span className="block text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                Base {fmtUsd(landed.baseTotal)}
                {requiresL4 ? ' · L4 REQ' : ''}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <button
              type="button"
              disabled={isMatchedComplete}
              onClick={handleApproveClick}
              className="py-3 px-2.5 sm:px-4 font-mono-tech text-[11px] sm:text-[12px] uppercase tracking-wider text-[#F2EFE9] flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer disabled:opacity-75 disabled:cursor-default transition-colors"
              style={{
                backgroundColor:
                  approvedStamp || isMatchedComplete
                    ? 'var(--accent-emerald)'
                    : isPostApproval
                    ? 'var(--accent-cobalt)'
                    : requiresL4
                    ? '#B57016'
                    : 'var(--crimson-primary)',
              }}
            >
              {approvedStamp ? (
                <>
                  <CheckCircle2 size={15} /> PO ISSUED
                </>
              ) : isMatchedComplete ? (
                <>
                  <CheckCircle2 size={15} /> 3-WAY MATCHED
                </>
              ) : isPostApproval ? (
                <>ADVANCE STAGE →</>
              ) : requiresL4 ? (
                <>
                  <ShieldAlert size={15} /> L4 Approve PO
                </>
              ) : (
                <>
                  <Check size={15} /> Approve PO
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onAction(item.id, 'FLAG_AUDIT', overrideQty)}
              className="py-3 px-2.5 sm:px-4 font-mono-tech text-[11px] sm:text-[12px] uppercase tracking-wider border flex items-center justify-center gap-1.5 sm:gap-2 hover:border-[var(--accent-ochre)] cursor-pointer"
              style={{ borderColor: 'var(--hairline-strong)' }}
            >
              <Flag size={14} /> Flag for Audit
            </button>
          </div>
        </div>
      </aside>
    </BodyPortal>
  );
};
