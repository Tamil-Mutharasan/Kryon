import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DitheredArtifactCanvas } from '../components/DitheredArtifactCanvas';
import { CrimsonFilledSlider } from '../components/Primitives';
import { useKryon } from '../context/KryonContext';
import { BACKUP_SUPPLIER_MAP, SUPPLIER_MODELS } from '../data/mockData';
import { useCanvasVisibility } from '../hooks/useCanvasVisibility';
import { fmtNum, fmtUsd, FRAME_MS_60, getCappedDpr } from '../utils/format';
import type { Model3DId, ReorderSimulatorState, SupplierItem } from '../types/kryon';

const SupplierCard: React.FC<{ sup: SupplierItem; onInspect: (name: string) => void }> = memo(
  ({ sup, onInspect }) => {
    const dashOffset = 100 - sup.otd;
    const col = sup.otd >= 95 ? 'var(--accent-emerald)' : 'var(--accent-ochre)';
    const trend = sup.otdTrend6m || [sup.otd];
    const minT = Math.min(...trend) - 0.5;
    const maxT = Math.max(...trend) + 0.5;
    const spanT = Math.max(0.5, maxT - minT);
    const sparkPoints = trend
      .map((v, i) => {
        const x = (i / Math.max(1, trend.length - 1)) * 120;
        const y = 24 - ((v - minT) / spanT) * 20;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const drift = trend.length >= 2 ? Number((trend[trend.length - 1] - trend[0]).toFixed(1)) : 0;
    const driftColor =
      drift < -0.5 ? 'var(--crimson-signal)' : drift < 0 ? 'var(--accent-ochre)' : 'var(--accent-emerald)';
    return (
      <div
        className="p-5 border flex flex-col justify-between gap-4 kryon-card-hover"
        style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-mono-tech text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              {sup.tier} · {sup.activePOs} POs
            </span>
            <h3 className="text-[16px] font-medium mt-1">{sup.name}</h3>
            <span className="font-mono-tech text-[12px]" style={{ color: 'var(--ink-muted)' }}>
              {sup.region}
            </span>
          </div>
          <svg width="46" height="46" viewBox="0 0 36 36" className="shrink-0">
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--hairline-strong)" strokeWidth="2.5" />
            <circle
              cx="18"
              cy="18"
              r="15.5"
              fill="none"
              stroke={col}
              strokeWidth="2.5"
              strokeDasharray="100"
              strokeDashoffset={dashOffset}
              transform="rotate(-90 18 18)"
            />
            <text
              x="18"
              y="21"
              textAnchor="middle"
              fill="var(--ink-primary)"
              fontFamily="JetBrains Mono, monospace"
              fontSize="8.5"
            >
              {sup.otd}%
            </text>
          </svg>
        </div>
        <div
          className="px-2.5 py-2 border flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="font-mono-tech text-[10px] uppercase leading-tight">
            <span className="block" style={{ color: 'var(--ink-muted)' }}>6M OTD</span>
            <strong style={{ color: driftColor }}>
              {drift > 0 ? `+${drift}%` : `${drift}%`}
            </strong>
          </div>
          <svg viewBox="0 0 120 26" className="flex-1 h-7 overflow-visible">
            <polyline
              fill="none"
              stroke={driftColor}
              strokeWidth="1.8"
              points={sparkPoints}
            />
            {trend.length > 0 && (
              <circle
                cx={120}
                cy={24 - ((trend[trend.length - 1] - minT) / spanT) * 20}
                r="2.4"
                fill={driftColor}
              />
            )}
          </svg>
        </div>
        <div
          className="flex justify-between font-mono-tech text-[12px] pt-2 border-t"
          style={{ borderColor: 'var(--hairline)' }}
        >
          <span style={{ color: 'var(--ink-muted)' }}>DEFECT PPM: {sup.defectPpm}</span>
          <span>LT VAR: {sup.ltVariance}</span>
        </div>
        <button
          type="button"
          onClick={() => onInspect(sup.name)}
          className="w-full py-2 border font-mono-tech text-[12px] uppercase hover:border-[var(--crimson-signal)] cursor-pointer"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-elevated)' }}
        >
          Inspect Vendor SKUs →
        </button>
      </div>
    );
  }
);

const EoQSawtoothSimulatorCanvas: React.FC<{
  stock: number;
  reorderPt: number;
  safetyFloor: number;
  recBatch: number;
  simBurn: number;
  leadTime: number;
  reducedMotion: boolean;
  theme: 'dark' | 'light';
}> = memo(({ stock, reorderPt, safetyFloor, recBatch, simBurn, leadTime, reducedMotion, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useCanvasVisibility(canvasRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const days = 60;
    const seriesBuf = new Float32Array(days + 1);
    let raf = 0,
      scan = 0,
      lastTime = 0;

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      if (!visibleRef.current) return;
      if (now - lastTime < FRAME_MS_60) return;
      lastTime = now - ((now - lastTime) % FRAME_MS_60);

      const dpr = getCappedDpr();
      const r = canvas.getBoundingClientRect();
      const W = Math.max(300, Math.floor(r.width)),
        H = Math.max(240, Math.floor(r.height));
      const tW = Math.floor(W * dpr);
      const tH = Math.floor(H * dpr);
      if (canvas.width !== tW || canvas.height !== tH) {
        canvas.width = tW;
        canvas.height = tH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!reducedMotion) scan = (scan + 0.004) % 1;

      const padL = 42,
        padR = 16,
        padT = 20,
        padB = 28;
      const pW = W - padL - padR,
        pH = H - padT - padB;
      const maxVal = Math.max(stock + recBatch, reorderPt * 1.8, safetyFloor * 2.2);

      let cur = stock,
        pendingArrival = -1;
      for (let d = 0; d <= days; d++) {
        if (d === pendingArrival) {
          cur += recBatch;
          pendingArrival = -1;
        }
        seriesBuf[d] = cur;
        if (cur <= reorderPt && pendingArrival === -1)
          pendingArrival = d + Math.max(2, Math.round(leadTime));
        cur = Math.max(0, cur - simBurn);
      }

      const toX = (d: number) => padL + (d / days) * pW;
      const toY = (v: number) => padT + pH - (Math.min(maxVal, Math.max(0, v)) / maxVal) * pH;

      ctx.clearRect(0, 0, W, H);
      const ySafe = toY(safetyFloor),
        yReord = toY(reorderPt);
      ctx.fillStyle = 'rgba(220, 30, 38, 0.11)';
      ctx.fillRect(padL, ySafe, pW, padT + pH - ySafe);

      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#D48A27';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, yReord);
      ctx.lineTo(W - padR, yReord);
      ctx.stroke();
      ctx.strokeStyle = '#DC1E26';
      ctx.beginPath();
      ctx.moveTo(padL, ySafe);
      ctx.lineTo(W - padR, ySafe);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      for (let d = 0; d <= days; d++) {
        if (d === 0) ctx.moveTo(toX(d), toY(seriesBuf[d]));
        else ctx.lineTo(toX(d), toY(seriesBuf[d]));
      }
      ctx.strokeStyle = theme === 'light' ? '#0D0D0F' : '#F2EFE9';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = '#DC1E26';
      ctx.lineWidth = 2.6;
      for (let d = 1; d <= days; d++) {
        if (seriesBuf[d] < safetyFloor) {
          ctx.beginPath();
          ctx.moveTo(toX(d - 1), toY(seriesBuf[d - 1]));
          ctx.lineTo(toX(d), toY(seriesBuf[d]));
          ctx.stroke();
        }
      }

      const scanX = padL + scan * pW;
      const scanDay = Math.min(days, Math.round(scan * days));
      ctx.strokeStyle = 'rgba(220, 30, 38, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(scanX, padT);
      ctx.lineTo(scanX, padT + pH);
      ctx.stroke();
      ctx.fillStyle = '#DC1E26';
      ctx.beginPath();
      ctx.arc(scanX, toY(seriesBuf[scanDay]), 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme === 'light' ? '#4B4B53' : '#8A8D9A';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.fillText('SAFETY', 4, ySafe + 4);
      ctx.fillText('REORD', 4, yReord + 4);
      ctx.fillText('DAY 0', padL, H - 8);
      ctx.fillText('DAY 30', padL + pW * 0.48, H - 8);
      ctx.fillText('DAY 60', W - padR - 40, H - 8);

      if (reducedMotion) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [stock, reorderPt, safetyFloor, recBatch, simBurn, leadTime, reducedMotion, theme, visibleRef]);

  return (
    <div
      className="border p-4 flex flex-col justify-between h-full min-h-[260px]"
      style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-canvas)' }}
    >
      <div
        className="flex justify-between font-mono-tech text-[11px] uppercase mb-2"
        style={{ color: 'var(--ink-muted)' }}
      >
        <span>60-DAY MULTI-CYCLE EOQ SAWTOOTH SIMULATION</span>
        <span style={{ color: 'var(--crimson-signal)' }}>60FPS · CAP</span>
      </div>
      <canvas ref={canvasRef} className="w-full h-[220px] block" />
    </div>
  );
});

export const SuppliersPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    ledger,
    suppliers,
    dataLoading,
    theme,
    filterMode,
    setFilterMode,
    autoRotateFilter,
    setAutoRotateFilter,
    reducedMotion,
    setSupplierFilter,
    setSelectedStatuses,
    setSelectedSkuId,
    handleCommitPolicy,
  } = useKryon();

  const [supModel, setSupModel] = useState<Model3DId>('wafer_300mm');
  const [sim, setSim] = useState<ReorderSimulatorState>({
    simSkuId: ledger[0]?.id || '',
    demandSurge: 20,
    ltDelay: 3,
    bufferMult: 1.4,
  });

  const sku = ledger.find((i) => i.id === sim.simSkuId) || ledger[0];
  if (!sku) {
    return (
      <div
        className="p-10 border font-mono-tech text-[12px] uppercase text-center"
        style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)', color: 'var(--ink-muted)' }}
      >
        {dataLoading ? 'Loading live foundry & supplier data…' : 'No SKUs available in backend database.'}
      </div>
    );
  }
  const burnArr = sku.burnRate14d || [];
  const baseBurn =
    burnArr.length >= 2
      ? Math.max(2, Math.round((burnArr[0] - burnArr[burnArr.length - 1]) / (burnArr.length - 1)))
      : 6;
  const simBurn = baseBurn * (1 + sim.demandSurge / 100);
  const newReorderPt = Math.round(
    sku.reorderPoint * (1 + sim.demandSurge / 100) * (sim.bufferMult / 1.15)
  );
  const recBatch = Math.round(
    sku.batchQty * (1 + sim.demandSurge / 100) * (sim.bufferMult / 1.2) + sim.ltDelay * simBurn
  );
  const simDays = Math.max(1, Math.round(sku.stock / simBurn));
  const costDelta = (recBatch - sku.batchQty) * sku.unitCost;
  const tempoMult = 1 + sim.demandSurge / 100;

  const concentrationRows = useMemo(() => {
    const totalVal = ledger.reduce((sum, s) => sum + s.stock * s.unitCost, 0) || 1;
    const byVendor = new Map<
      string,
      {
        name: string;
        valuation: number;
        skuCount: number;
        topSku: { id: string; value: number } | null;
        hasSingleSourceCritical: boolean;
      }
    >();
    for (const item of ledger) {
      const val = item.stock * item.unitCost;
      const cur = byVendor.get(item.supplier) || {
        name: item.supplier,
        valuation: 0,
        skuCount: 0,
        topSku: null,
        hasSingleSourceCritical: false,
      };
      cur.valuation += val;
      cur.skuCount += 1;
      if (!cur.topSku || val > cur.topSku.value) cur.topSku = { id: item.id, value: val };
      if (item.status === 'Critical' && !BACKUP_SUPPLIER_MAP[item.id]) {
        cur.hasSingleSourceCritical = true;
      }
      byVendor.set(item.supplier, cur);
    }
    return Array.from(byVendor.values())
      .map((row) => ({
        ...row,
        sharePct: Number(((row.valuation / totalVal) * 100).toFixed(1)),
        concentrated: (row.valuation / totalVal) * 100 > 25,
      }))
      .sort((a, b) => b.sharePct - a.sharePct);
  }, [ledger]);

  const filterVendorInLedger = (name: string) => {
    setSupplierFilter(name);
    setSelectedStatuses([]);
    navigate('/ledger');
  };

  const openMitigateSplitPo = (skuId: string) => {
    setSupplierFilter(null);
    setSelectedStatuses([]);
    setSelectedSkuId(skuId);
    navigate('/ledger');
  };

  return (
    <div className="space-y-9 pb-12">
      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b items-center"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <div className="lg:col-span-5 space-y-4">
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.16em] block"
            style={{ color: 'var(--ink-muted)' }}
          >
            FOUNDRY &amp; SILICON FABRICATION // 8 TIER-1/2 VENDORS
          </span>
          <h1
            className="font-editorial font-semibold tracking-[-0.025em] leading-[0.92]"
            style={{ fontSize: 'clamp(3rem, 4.8vw, 4.8rem)' }}
          >
            <span>Foundry </span>
            <span style={{ color: 'var(--crimson-primary)' }}>Policy</span>
          </h1>
          <p className="text-[15px]" style={{ color: 'var(--ink-secondary)' }}>
            Stress-test foundry demand surges, wafer lead-time delays, and safety buffer multipliers — adjusting sliders dynamically scales the 3D foundry telemetry tempo.
          </p>
        </div>
        <div className="lg:col-span-7">
          <DitheredArtifactCanvas
            modelId={supModel}
            modelList={SUPPLIER_MODELS}
            onSelectModel={setSupModel}
            filterMode={filterMode}
            autoRotateFilter={autoRotateFilter}
            onToggleAutoFilter={() => setAutoRotateFilter((a) => !a)}
            onSelectFilter={setFilterMode}
            reducedMotion={reducedMotion}
            speedMult={tempoMult}
            height={310}
            showToolbar={true}
          />
        </div>
      </div>

      {/* Supplier Concentration & Single-Source Risk Panel */}
      {concentrationRows.length > 0 && (
        <div
          className="border p-5 sm:p-6 space-y-4"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span
                className="font-mono-tech text-[11px] uppercase tracking-[0.14em] block mb-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                PORTFOLIO EXPOSURE // LIVE REDB VALUATION
              </span>
              <h2 className="font-editorial text-2xl sm:text-3xl font-medium">
                Supplier Concentration &amp; Single-Source Risk
              </h2>
            </div>
            <span className="font-mono-tech text-[11px] uppercase" style={{ color: 'var(--ink-muted)' }}>
              Threshold: &gt;25% share flagged
            </span>
          </div>
          <div className="space-y-3">
            {concentrationRows.map((row) => (
              <div
                key={row.name}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center pb-3 border-b last:border-b-0 last:pb-0"
                style={{ borderColor: 'var(--hairline)' }}
              >
                <div className="md:col-span-4 flex flex-wrap items-center gap-2 min-w-0">
                  <strong className="text-[14px] truncate">{row.name}</strong>
                  <span className="font-mono-tech text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    {row.skuCount} SKU{row.skuCount === 1 ? '' : 's'}
                  </span>
                  {row.concentrated && (
                    <span
                      className="px-1.5 py-0.5 border font-mono-tech text-[10px] uppercase"
                      style={{
                        borderColor: 'var(--accent-ochre)',
                        color: 'var(--accent-ochre)',
                        backgroundColor: 'rgba(212,138,39,0.12)',
                      }}
                    >
                      Concentrated
                    </span>
                  )}
                  {row.hasSingleSourceCritical && (
                    <span
                      className="px-1.5 py-0.5 border font-mono-tech text-[10px] uppercase"
                      style={{
                        borderColor: 'var(--crimson-signal)',
                        color: 'var(--crimson-signal)',
                        backgroundColor: 'rgba(220,30,38,0.12)',
                      }}
                    >
                      Single-Source
                    </span>
                  )}
                </div>
                <div className="md:col-span-4 flex items-center gap-3">
                  <div className="flex-1 h-2 overflow-hidden" style={{ backgroundColor: 'var(--hairline)' }}>
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.min(100, row.sharePct)}%`,
                        backgroundColor: row.concentrated
                          ? 'var(--accent-ochre)'
                          : row.hasSingleSourceCritical
                          ? 'var(--crimson-signal)'
                          : 'var(--accent-emerald)',
                      }}
                    />
                  </div>
                  <span className="font-mono-tech text-[12px] w-14 text-right shrink-0">
                    {row.sharePct.toFixed(1)}%
                  </span>
                </div>
                <div className="md:col-span-2 font-mono-tech text-[12px] md:text-right">
                  {fmtUsd(row.valuation)}
                </div>
                <div className="md:col-span-2 md:text-right">
                  {row.topSku && (
                    <button
                      type="button"
                      onClick={() => openMitigateSplitPo(row.topSku!.id)}
                      className="w-full md:w-auto px-2.5 py-1.5 md:py-1 border font-mono-tech text-[10px] uppercase cursor-pointer hover:border-[var(--crimson-signal)]"
                      style={{
                        borderColor: 'var(--hairline-strong)',
                        backgroundColor: 'var(--bg-elevated)',
                      }}
                    >
                      Mitigate (Split-PO)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        className="border p-6 grid grid-cols-1 xl:grid-cols-12 gap-8"
        style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="xl:col-span-5 space-y-5">
          <select
            value={sim.simSkuId}
            onChange={(e) => setSim((s) => ({ ...s, simSkuId: e.target.value }))}
            className="w-full px-3.5 py-2.5 font-mono-tech text-[13px] border outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          >
            {ledger.map((i) => (
              <option key={i.id} value={i.id}>
                {i.id} — {i.name}
              </option>
            ))}
          </select>

          <CrimsonFilledSlider
            label="Demand Surge"
            displayValue={`+${sim.demandSurge}%`}
            min={0}
            max={60}
            step={1}
            value={sim.demandSurge}
            onChange={(v) => setSim((s) => ({ ...s, demandSurge: v }))}
          />
          <CrimsonFilledSlider
            label="Lead-Time Delay"
            displayValue={`+${sim.ltDelay}d`}
            min={0}
            max={10}
            step={1}
            value={sim.ltDelay}
            onChange={(v) => setSim((s) => ({ ...s, ltDelay: v }))}
          />
          <CrimsonFilledSlider
            label="Safety Buffer Multiplier"
            displayValue={`${sim.bufferMult.toFixed(1)}x`}
            min={1.0}
            max={2.5}
            step={0.1}
            value={sim.bufferMult}
            onChange={(v) => setSim((s) => ({ ...s, bufferMult: v }))}
          />

          <div className="grid grid-cols-3 gap-2 font-mono-tech">
            <div
              className="p-2.5 sm:p-3 border min-w-0"
              style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <span className="text-[10px] sm:text-[11px] block" style={{ color: 'var(--ink-muted)' }}>
                STOCKOUT
              </span>
              <span
                className="text-lg sm:text-2xl font-semibold"
                style={{ color: simDays <= 7 ? 'var(--crimson-signal)' : 'var(--ink-primary)' }}
              >
                {simDays}d
              </span>
            </div>
            <div
              className="p-2.5 sm:p-3 border min-w-0"
              style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <span className="text-[10px] sm:text-[11px] block" style={{ color: 'var(--ink-muted)' }}>
                REORDER PT
              </span>
              <span className="text-lg sm:text-2xl font-semibold">{fmtNum(newReorderPt)}</span>
            </div>
            <div
              className="p-2.5 sm:p-3 border min-w-0"
              style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <span className="text-[10px] sm:text-[11px] block" style={{ color: 'var(--ink-muted)' }}>
                COST DELTA
              </span>
              <span
                className="text-sm sm:text-lg font-semibold break-all"
                style={{
                  color: costDelta > 0 ? 'var(--accent-ochre)' : 'var(--accent-emerald)',
                }}
              >
                {costDelta >= 0 ? '+' : ''}
                {fmtUsd(costDelta)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleCommitPolicy(sku.id, newReorderPt, recBatch)}
            className="w-full py-3.5 font-mono-tech text-[12px] uppercase text-[#F2EFE9] cursor-pointer"
            style={{ backgroundColor: 'var(--crimson-primary)' }}
          >
            Commit Policy to Ledger ({fmtNum(recBatch)} EOQ)
          </button>
        </div>

        <div className="xl:col-span-7">
          <EoQSawtoothSimulatorCanvas
            stock={sku.stock}
            reorderPt={newReorderPt}
            safetyFloor={sku.safetyStock}
            recBatch={recBatch}
            simBurn={simBurn}
            leadTime={sku.leadTimeDays + sim.ltDelay}
            reducedMotion={reducedMotion}
            theme={theme}
          />
        </div>
      </div>

      {suppliers.length === 0 ? (
        <div
          className="p-8 border font-mono-tech text-[12px] uppercase text-center"
          style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)', color: 'var(--ink-muted)' }}
        >
          {dataLoading ? 'Loading live suppliers…' : 'No suppliers found in backend database.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {suppliers.map((sup) => (
            <SupplierCard key={sup.id} sup={sup} onInspect={filterVendorInLedger} />
          ))}
        </div>
      )}
    </div>
  );
};
