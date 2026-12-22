import React, { memo, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Pause, Play, Zap } from 'lucide-react';
import { ClothTear } from '../components/ClothTear';
import { DitheredArtifactCanvas } from '../components/DitheredArtifactCanvas';
import { useKryon } from '../context/KryonContext';
import {
  OVERVIEW_MODELS,
} from '../data/mockData';
import { fmtNum, fmtUsd } from '../utils/format';
import type { MetricPoint, Model3DId, ShiftKey, TimeRange } from '../types/kryon';

const OperationalChart: React.FC<{
  shiftKey: ShiftKey;
  range: TimeRange;
  setRange: (r: TimeRange) => void;
  series: MetricPoint[];
  loading: boolean;
}> = memo(({ shiftKey, range, setRange, series, loading }) => {
  const data = series;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 760,
    height = 265,
    padL = 54,
    padR = 54,
    padT = 22,
    padB = 34;
  const plotW = width - padL - padR,
    plotH = height - padT - padB;
  const hasData = data.length > 0;
  const maxVol = hasData ? Math.max(...data.map((d) => d.volume)) * 1.15 : 100;
  const maxSav = hasData ? Math.max(...data.map((d) => d.savings)) * 1.15 : 100;
  const safetyY = hasData ? padT + plotH - (data[0].safety / maxVol) * plotH : padT + plotH;
  const barStep = hasData ? plotW / data.length : plotW,
    barW = Math.min(40, barStep * 0.42);
  const pathD = hasData
    ? data
        .map(
          (d, i) =>
            `${i === 0 ? 'M' : 'L'} ${padL + i * barStep + barStep / 2} ${
              padT + plotH - (d.savings / maxSav) * plotH
            }`
        )
        .join(' ')
    : '';
  const activePoint = hasData
    ? hoverIdx !== null && data[hoverIdx]
      ? data[hoverIdx]
      : data[data.length - 1]
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.14em] block mb-1"
            style={{ color: 'var(--ink-muted)' }}
          >
            SHIFT {shiftKey} · DUAL-AXIS SILICON TELEMETRY
          </span>
          <h3 className="font-editorial text-3xl font-medium">
            Procurement Volume vs. Safety &amp; Savings
          </h3>
        </div>
        <div className="flex items-center gap-3">
          {activePoint && (
            <div
              className="hidden sm:flex items-center gap-3 font-mono-tech text-[12px] px-3 py-1.5 border"
              style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
            >
              <span style={{ color: 'var(--ink-muted)' }}>{activePoint.label}</span>
              <span>
                VOL: <strong>{fmtNum(activePoint.volume)}</strong>
              </span>
              <span style={{ color: 'var(--crimson-signal)' }}>
                SAV: <strong>${activePoint.savings}K</strong>
              </span>
            </div>
          )}
          <div className="flex border" style={{ borderColor: 'var(--hairline-strong)' }}>
            {(['24H', '7D', '30D'] as TimeRange[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className="px-3 py-1.5 font-mono-tech text-[12px] uppercase cursor-pointer"
                style={{
                  backgroundColor: range === r ? 'var(--crimson-primary)' : 'transparent',
                  color: range === r ? '#F2EFE9' : 'var(--ink-secondary)',
                }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className="w-full overflow-x-auto border p-4"
        style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
      >
        {!hasData ? (
          <div
            className="h-[240px] flex items-center justify-center font-mono-tech text-[12px] uppercase"
            style={{ color: 'var(--ink-muted)' }}
          >
            {loading ? 'Loading live telemetry series from backend…' : 'No live metrics series available.'}
          </div>
        ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-auto select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
            const y = padT + plotH * (1 - t);
            return (
              <g key={idx}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--hairline)" />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--ink-muted)"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="12"
                >
                  {Math.round(maxVol * t)}
                </text>
                <text
                  x={width - padR + 8}
                  y={y + 4}
                  textAnchor="start"
                  fill="var(--crimson-signal)"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="12"
                >
                  ${Math.round(maxSav * t)}K
                </text>
              </g>
            );
          })}
          <line
            x1={padL}
            y1={safetyY}
            x2={width - padR}
            y2={safetyY}
            stroke="var(--accent-ochre)"
            strokeWidth="1.3"
            strokeDasharray="5 5"
          />
          {data.map((d, i) => {
            const x = padL + i * barStep + (barStep - barW) / 2,
              h = (d.volume / maxVol) * plotH,
              y = padT + plotH - h;
            return (
              <g
                key={d.label}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-crosshair"
              >
                <rect x={padL + i * barStep} y={padT} width={barStep} height={plotH} fill="transparent" />
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  fill={hoverIdx === i ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                  fillOpacity={hoverIdx === i ? 0.36 : 0.22}
                  style={{ transition: 'all 220ms ease' }}
                />
                <text
                  x={padL + i * barStep + barStep / 2}
                  y={height - 8}
                  textAnchor="middle"
                  fill={hoverIdx === i ? 'var(--ink-primary)' : 'var(--ink-muted)'}
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="12"
                >
                  {d.label}
                </text>
              </g>
            );
          })}
          <path d={pathD} fill="none" stroke="var(--crimson-signal)" strokeWidth="2.2" />
          {data.map((d, i) => (
            <circle
              key={i}
              cx={padL + i * barStep + barStep / 2}
              cy={padT + plotH - (d.savings / maxSav) * plotH}
              r={hoverIdx === i ? 5 : 3.2}
              fill="var(--bg-canvas)"
              stroke="var(--crimson-signal)"
              strokeWidth="2"
            />
          ))}
        </svg>
        )}
      </div>
    </div>
  );
});

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    ledger,
    shipments,
    metrics,
    dataLoading,
    activeShift,
    setActiveShift,
    activeRange,
    setActiveRange,
    artifact,
    setArtifact,
    filterMode,
    setFilterMode,
    autoRotateFilter,
    setAutoRotateFilter,
    reducedMotion,
    streamActive,
    setStreamActive,
    injectAnomaly,
    decisionFeed,
    ackedAlerts,
    snoozedAlerts,
    ackAlert,
    snoozeAlert1h,
    clearDismissedAlerts,
    setSelectedStatuses,
    setSupplierFilter,
    setSelectedSkuId,
  } = useKryon();

  const shift = activeShift;
  const setShift = setActiveShift;
  const range = activeRange;
  const setRange = setActiveRange;

  const criticalCount = metrics?.criticalCount ?? ledger.filter((i) => i.status === 'Critical').length;

  const activeInventoryValuation = useMemo(
    () => metrics?.onHandValuation ?? ledger.reduce((sum, sku) => sum + sku.stock * sku.unitCost, 0),
    [metrics, ledger]
  );

  const excessCapital = useMemo(() => {
    const topSku = metrics?.topExcessSkuId
      ? ledger.find((s) => s.id === metrics.topExcessSkuId)
      : undefined;
    return {
      count: metrics?.excessCapitalCount ?? 0,
      total: metrics?.excessCapitalTotal ?? 0,
      topSku,
    };
  }, [metrics, ledger]);

  const nowMs = Date.now();
  const visibleFeed = useMemo(
    () =>
      decisionFeed.filter((ev) => {
        const key = `ev:${ev.sku}`;
        if (ackedAlerts.includes(key)) return false;
        const until = snoozedAlerts[key];
        if (typeof until === 'number' && until > nowMs) return false;
        return true;
      }),
    [decisionFeed, ackedAlerts, snoozedAlerts, nowMs]
  );
  const dismissedCount =
    ackedAlerts.length +
    Object.values(snoozedAlerts).filter((u) => typeof u === 'number' && u > nowMs).length;

  const tickerItems = useMemo(
    () =>
      ledger.slice(0, 8).map((sku) => ({
        skuId: sku.id,
        sym: sku.id,
        price: fmtUsd(sku.unitCost, 2),
        delta: sku.ltVariance,
        up: !sku.ltVariance.startsWith('+') || sku.ltVariance === '+0.0d',
      })),
    [ledger]
  );

  const shifts: Array<{
    key: ShiftKey;
    label: string;
    artifact: Model3DId;
    coords: string;
    copy: string;
    val: string;
    acc: string;
    cycle: string;
  }> = [
    {
      key: 'A',
      label: 'SHIFT A · UTC',
      artifact: 'rtx5090',
      coords: '30.26°N // 97.74°W',
      copy: 'Flagship GB202 & RTX 5090 GPU supply command — CoWoS wafer visibility and air-cargo allocation buffers.',
      val: metrics && metrics.shift === 'A' ? `$${metrics.qtdPoolM.toFixed(2)}M` : '—',
      acc: metrics?.accuracyPct || '—',
      cycle: metrics?.cycleHrs || '—',
    },
    {
      key: 'B',
      label: 'SHIFT B · APAC',
      artifact: 'ddr5_ram',
      coords: '37.26°N // 127.02°E',
      copy: 'APAC high-speed memory corridor — Hynix A-Die DDR5-8000 kits & Suwon GDDR7 32Gbps reel replenishment.',
      val: metrics && metrics.shift === 'B' ? `$${metrics.qtdPoolM.toFixed(2)}M` : '—',
      acc: metrics?.accuracyPct || '—',
      cycle: metrics?.cycleHrs || '—',
    },
    {
      key: 'C',
      label: 'SHIFT C · EMEA',
      artifact: 'cpu_die',
      coords: '48.13°N // 11.58°E',
      copy: 'EMEA compute & foundry silicon orchestration — Zen 5 9950X3D CCD trays, Arrow Lake dies & Munich coldplates.',
      val: metrics && metrics.shift === 'C' ? `$${metrics.qtdPoolM.toFixed(2)}M` : '—',
      acc: metrics?.accuracyPct || '—',
      cycle: metrics?.cycleHrs || '—',
    },
  ];
  const curShift = shifts.find((s) => s.key === shift) || shifts[0];

  const jumpToSku = (id: string) => {
    setSelectedStatuses([]);
    setSupplierFilter(null);
    setSelectedSkuId(id);
    navigate('/ledger');
  };

  const jumpToCritical = () => {
    setSelectedStatuses(['Critical']);
    setSupplierFilter(null);
    navigate('/ledger');
  };

  return (
    <div className="space-y-9">
      <div
        className="border-y py-2 overflow-hidden whitespace-nowrap"
        style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="inline-flex items-center gap-8 animate-ticker font-mono-tech text-[12px]">
          {[...tickerItems, ...tickerItems].map((item, i) => (
            <span key={i} className="inline-flex items-center gap-2">
              <span style={{ color: 'var(--ink-muted)' }}>{item.sym}</span>
              <strong>{item.price}</strong>
              <span style={{ color: item.up ? 'var(--accent-emerald)' : 'var(--crimson-signal)' }}>
                {item.delta}
              </span>
              <span style={{ color: 'var(--hairline-strong)' }}>//</span>
            </span>
          ))}
        </div>
      </div>

      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b items-center kryon-stagger-1"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <div className="lg:col-span-5 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="inline-flex items-center gap-2 px-3 py-1 font-mono-tech text-[12px] uppercase border"
              style={{
                borderColor: 'var(--accent-emerald)',
                color: 'var(--accent-emerald)',
                backgroundColor: 'rgba(31,157,112,0.08)',
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-emerald)] animate-pulse" /> ENGINE NOMINAL · 99.94% SLA
            </span>
            <button
              type="button"
              onClick={() => setStreamActive((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1 font-mono-tech text-[12px] uppercase border cursor-pointer"
              style={{
                borderColor: 'var(--hairline-strong)',
                color: streamActive ? 'var(--accent-cobalt)' : 'var(--ink-muted)',
              }}
            >
              {streamActive ? <Pause size={12} /> : <Play size={12} />} STREAM:{' '}
              {streamActive ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={injectAnomaly}
              className="inline-flex items-center gap-1.5 px-3 py-1 font-mono-tech text-[12px] uppercase border cursor-pointer hover:bg-[rgba(220,30,38,0.12)]"
              style={{ borderColor: 'var(--crimson-signal)', color: 'var(--crimson-signal)' }}
            >
              <Zap size={12} /> Simulate Alert
            </button>
          </div>

          <h1
            className="font-editorial font-semibold tracking-[-0.025em] leading-[0.92]"
            style={{ fontSize: 'clamp(3.1rem, 5vw, 5.1rem)' }}
          >
            <span style={{ color: 'var(--ink-primary)' }}>Autonomous </span>
            <span style={{ color: 'var(--crimson-primary)' }}>Hardware</span>
          </h1>

          <p className="text-[16px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
            {curShift.copy}
          </p>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tech text-[12px] uppercase tracking-[0.12em]">
              <span style={{ color: 'var(--ink-muted)' }}>
                SHIFT SELECTOR · {curShift.coords}
              </span>
              <span style={{ color: 'var(--ink-secondary)' }}>
                QTD Contract Pool: <strong>{curShift.val}</strong>
              </span>
            </div>
            <p className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
              Regional QTD Contract Pool reflects multi-quarter committed supplier allocation, separate from live on-hand inventory valuation.
            </p>
            <div className="flex overflow-x-auto border w-full sm:w-fit" style={{ borderColor: 'var(--hairline-strong)' }}>
              {shifts.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    setShift(s.key);
                    setArtifact(s.artifact);
                  }}
                  className="px-3 sm:px-4 py-2.5 font-mono-tech text-[11px] sm:text-[12px] tracking-[0.08em] sm:tracking-[0.1em] transition-colors cursor-pointer whitespace-nowrap flex-1 sm:flex-none"
                  style={{
                    backgroundColor: shift === s.key ? 'var(--bg-elevated)' : 'transparent',
                    color: shift === s.key ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    borderBottom:
                      shift === s.key ? '2px solid var(--crimson-signal)' : '2px solid transparent',
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <DitheredArtifactCanvas
            modelId={artifact}
            modelList={OVERVIEW_MODELS}
            onSelectModel={setArtifact}
            filterMode={filterMode}
            autoRotateFilter={autoRotateFilter}
            onToggleAutoFilter={() => setAutoRotateFilter((a) => !a)}
            onSelectFilter={setFilterMode}
            reducedMotion={reducedMotion}
            height={310}
            showToolbar={true}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b kryon-stagger-2" style={{ borderColor: 'var(--hairline)' }}>
        <div className="py-5 sm:py-6 sm:pr-6 lg:border-r flex flex-col justify-between h-full" style={{ borderColor: 'var(--hairline)' }}>
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.12em] block mb-2"
            style={{ color: 'var(--ink-muted)' }}
          >
            01 // Active Inventory Valuation
          </span>
          <div className="text-3xl sm:text-4xl font-mono-tech font-medium mb-1">
            {`$${(activeInventoryValuation / 1_000_000).toFixed(2)}M`}
          </div>
          <span className="font-mono-tech text-[13px]" style={{ color: 'var(--accent-emerald)' }}>
            {fmtUsd(activeInventoryValuation)} live on-hand
          </span>
        </div>
        <div className="py-5 sm:py-6 sm:px-6 lg:border-r border-t sm:border-t-0 flex flex-col justify-between h-full" style={{ borderColor: 'var(--hairline)' }}>
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.12em] block mb-2"
            style={{ color: 'var(--ink-muted)' }}
          >
            02 // Auto-Restock Accuracy
          </span>
          <div className="text-3xl sm:text-4xl font-mono-tech font-medium mb-1">
            {curShift.acc}
          </div>
          <span className="font-mono-tech text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
            1,420 rules evaluated
          </span>
        </div>
        <div className="py-5 sm:py-6 sm:pr-6 lg:px-6 lg:border-r border-t lg:border-t-0 flex flex-col justify-between h-full" style={{ borderColor: 'var(--hairline)' }}>
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.12em] block mb-2"
            style={{ color: 'var(--ink-muted)' }}
          >
            03 // Avg Order Cycle Time
          </span>
          <div className="text-3xl sm:text-4xl font-mono-tech font-medium mb-1">
            {curShift.cycle}
          </div>
          <span className="font-mono-tech text-[13px]" style={{ color: 'var(--accent-cobalt)' }}>
            -4.2 hrs vs baseline
          </span>
        </div>
        <button
          type="button"
          onClick={jumpToCritical}
          className="text-left py-5 sm:py-6 sm:pl-6 border-t lg:border-t-0 group cursor-pointer hover:bg-[rgba(220,30,38,0.06)] transition-colors flex flex-col justify-between h-full w-full"
          style={{ borderColor: 'var(--hairline)' }}
        >
          <div className="flex items-center justify-between mb-2">
            <span
              className="font-mono-tech text-[12px] uppercase tracking-[0.12em]"
              style={{ color: 'var(--crimson-signal)' }}
            >
              04 // Critical Stockouts
            </span>
            <ArrowUpRight
              size={16}
              style={{ color: 'var(--crimson-signal)' }}
              className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
            />
          </div>
          <div className="text-3xl sm:text-4xl font-mono-tech font-medium mb-1" style={{ color: 'var(--crimson-signal)' }}>
            {String(criticalCount).padStart(2, '0')} SKUs
          </div>
          <span className="font-mono-tech text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
            Filter Ledger →
          </span>
        </button>
      </div>

      {/* Working Capital & Excess Stock Readout */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border font-mono-tech text-[12px] kryon-stagger-2"
        style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="uppercase tracking-[0.12em]" style={{ color: 'var(--ink-muted)' }}>
            Working Capital &amp; Excess Stock (&gt;90d / &gt;1.5× RPT)
          </span>
          <strong style={{ color: excessCapital.count > 0 ? 'var(--accent-ochre)' : 'var(--accent-emerald)' }}>
            {fmtUsd(excessCapital.total)} trapped ({excessCapital.count} SKU{excessCapital.count === 1 ? '' : 's'})
          </strong>
        </div>
        {excessCapital.topSku && (
          <button
            type="button"
            onClick={() => jumpToSku(excessCapital.topSku!.id)}
            className="text-left sm:text-right uppercase underline cursor-pointer shrink-0"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Top: {excessCapital.topSku.id} ({fmtUsd(excessCapital.topSku.stock * excessCapital.topSku.unitCost)}) →
          </button>
        )}
      </div>

      <div className="kryon-stagger-3">
        <ClothTear
          reducedMotion={reducedMotion}
          ledger={ledger}
          shipments={shipments}
          onJumpToSku={jumpToSku}
          onJumpToLogistics={() => navigate('/logistics')}
          ackedAlerts={ackedAlerts}
          snoozedAlerts={snoozedAlerts}
          onAckAlert={ackAlert}
          onSnoozeAlert={snoozeAlert1h}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 kryon-stagger-4">
        <div className="xl:col-span-8">
          <OperationalChart
            shiftKey={shift}
            range={range}
            setRange={setRange}
            series={metrics?.series || []}
            loading={dataLoading}
          />
        </div>
        <div className="xl:col-span-4 flex flex-col">
          <div className="mb-4 flex items-end justify-between gap-2">
            <div>
              <span
                className="font-mono-tech text-[12px] uppercase tracking-[0.14em] block mb-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                LIVE HARDWARE MONITORING
              </span>
              <h3 className="font-editorial text-3xl font-medium">Alerts &amp; Insights</h3>
            </div>
            {dismissedCount > 0 && (
              <button
                type="button"
                onClick={clearDismissedAlerts}
                className="font-mono-tech text-[11px] uppercase underline cursor-pointer pb-1"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Restore ({dismissedCount})
              </button>
            )}
          </div>
          <div
            className="flex-1 border divide-y overflow-y-auto max-h-[340px]"
            style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
          >
            {visibleFeed.length === 0 ? (
              <div className="p-5 font-mono-tech text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                No active alerts — all items acknowledged or snoozed.
              </div>
            ) : (
              visibleFeed.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{ borderColor: 'var(--hairline)' }}
                >
                  <button
                    type="button"
                    onClick={() => jumpToSku(ev.sku)}
                    className="w-full text-left cursor-pointer block"
                  >
                    <div className="flex items-center justify-between font-mono-tech text-[12px] mb-1">
                      <span
                        className="flex items-center gap-2"
                        style={{
                          color:
                            ev.severity === 'critical' ? 'var(--crimson-signal)' : 'var(--accent-cobalt)',
                        }}
                      >
                        {ev.sku}
                        {(ev.count || 1) > 1 && (
                          <span
                            className="px-1.5 py-0.5 text-[10px] border"
                            style={{
                              borderColor: 'var(--crimson-signal)',
                              color: 'var(--crimson-signal)',
                              backgroundColor: 'rgba(220,30,38,0.1)',
                            }}
                          >
                            ×{ev.count}
                          </span>
                        )}
                      </span>
                      <span style={{ color: 'var(--ink-muted)' }}>{ev.ts}</span>
                    </div>
                    <p className="text-[14px] leading-snug">{ev.message}</p>
                  </button>
                  <div className="flex items-center gap-2 mt-2.5 font-mono-tech text-[10px] uppercase">
                    <button
                      type="button"
                      onClick={() => ackAlert(`ev:${ev.sku}`)}
                      className="px-2 py-0.5 border cursor-pointer hover:border-[var(--crimson-signal)]"
                      style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-secondary)' }}
                    >
                      Ack
                    </button>
                    <button
                      type="button"
                      onClick={() => snoozeAlert1h(`ev:${ev.sku}`)}
                      className="px-2 py-0.5 border cursor-pointer hover:border-[var(--accent-ochre)]"
                      style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-secondary)' }}
                    >
                      Snooze 1h
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
