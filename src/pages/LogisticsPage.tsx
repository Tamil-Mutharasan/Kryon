import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { DitheredArtifactCanvas } from '../components/DitheredArtifactCanvas';
import { useKryon } from '../context/KryonContext';
import { LOGISTICS_MODELS } from '../data/mockData';
import { useCanvasVisibility } from '../hooks/useCanvasVisibility';
import { FRAME_MS_60, getCappedDpr } from '../utils/format';
import type { HubNode, Model3DId, ShipmentItem } from '../types/kryon';

const isDisruptedStatus = (status: ShipmentItem['status']) =>
  status === 'Critical Delay' || status === 'Delayed' || status === 'Customs Hold';

const freightStatusColor = (s: ShipmentItem) =>
  s.rerouted || s.status === 'Rerouted'
    ? 'var(--accent-cobalt)'
    : s.status === 'Critical Delay'
    ? 'var(--crimson-signal)'
    : s.status === 'Delayed' || s.status === 'Customs Hold'
    ? 'var(--accent-ochre)'
    : 'var(--accent-emerald)';

const ShipmentCard: React.FC<{
  s: ShipmentItem;
  active: boolean;
  onSelect: (s: ShipmentItem) => void;
}> = memo(({ s, active, onSelect }) => (
  <div
    onClick={() => onSelect(s)}
    className="p-4 border cursor-pointer kryon-card-hover"
    style={{
      borderColor: active ? 'var(--crimson-signal)' : 'var(--hairline)',
      backgroundColor: 'var(--bg-surface)',
    }}
  >
    <div className="flex justify-between font-mono-tech text-[12px] mb-1">
      <span style={{ color: freightStatusColor(s) }}>
        {s.id} · {s.mode} · {s.status}
      </span>
      <span>{s.etaVariance}</span>
    </div>
    <div className="text-[15px] font-medium">{s.cargo}</div>
    <div className="font-mono-tech text-[12px] mt-1" style={{ color: 'var(--ink-muted)' }}>
      {s.carrier} · {s.rerouted ? s.altFrom : s.from} → {s.to} · {s.temp} / {s.humidity}
    </div>
  </div>
));

const FreightCorridorRadarMap: React.FC<{
  hubs: HubNode[];
  shipments: ShipmentItem[];
  activeId: string;
  setActiveId: (id: string) => void;
  onReroute: (id: string) => void;
  reducedMotion: boolean;
}> = memo(({ hubs, shipments, activeId, setActiveId, onReroute, reducedMotion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useCanvasVisibility(canvasRef);
  const [hoverHub, setHoverHub] = useState<HubNode | null>(null);
  const hubMap = useMemo(() => Object.fromEntries(hubs.map((h) => [h.id, h])), [hubs]);
  const active = shipments.find((s) => s.id === activeId) || shipments[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0,
      t = 0,
      lastTime = 0;

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      if (!visibleRef.current) return;
      if (now - lastTime < FRAME_MS_60) return;
      lastTime = now - ((now - lastTime) % FRAME_MS_60);

      const dpr = getCappedDpr();
      const W = 960,
        H = 360;
      const tW = Math.floor(W * dpr);
      const tH = Math.floor(H * dpr);
      if (canvas.width !== tW || canvas.height !== tH) {
        canvas.width = tW;
        canvas.height = tH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!reducedMotion) t += 0.007;
      ctx.clearRect(0, 0, W, H);

      for (let idx = 0; idx < shipments.length; idx++) {
        const shp = shipments[idx];
        const from = hubMap[shp.rerouted ? shp.altFrom : shp.from];
        const to = hubMap[shp.to];
        if (!from || !to) continue;
        const isSel = shp.id === activeId;
        const mx = (from.x + to.x) / 2;
        const my = Math.min(from.y, to.y) - (shp.rerouted ? 78 : 42);
        const col =
          shp.rerouted || shp.status === 'Rerouted'
            ? '#3B71C4'
            : shp.status === 'Critical Delay'
            ? '#DC1E26'
            : shp.status === 'Delayed' || shp.status === 'Customs Hold'
            ? '#D48A27'
            : isSel
            ? '#3B71C4'
            : '#8A8D9A';

        const p = (shp.progress + t * (0.45 + (idx % 3) * 0.12)) % 1;
        for (let k = 0; k < 5; k++) {
          const pk = Math.max(0, p - k * 0.02);
          const x = (1 - pk) * (1 - pk) * from.x + 2 * (1 - pk) * pk * mx + pk * pk * to.x;
          const y = (1 - pk) * (1 - pk) * from.y + 2 * (1 - pk) * pk * my + pk * pk * to.y;
          ctx.beginPath();
          ctx.arc(x, y, (isSel ? 4.5 : 2.6) * (1 - k * 0.16), 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.globalAlpha = (1 - k * 0.18) * (isSel ? 1 : 0.72);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (reducedMotion) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [shipments, activeId, hubMap, reducedMotion, visibleRef]);

  return (
    <div
      className="border relative overflow-hidden"
      style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
    >
      <div className="relative w-full overflow-x-auto">
      <div className="relative w-full aspect-[960/360] min-h-[240px] sm:min-h-[280px] min-w-[520px] sm:min-w-0">
        <svg viewBox="0 0 960 360" className="absolute inset-0 w-full h-full">
          <defs>
            <pattern
              id="radarHatch"
              width="8"
              height="8"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="8" stroke="#DC1E26" strokeWidth="1.3" strokeOpacity="0.45" />
            </pattern>
          </defs>
          {[96, 192, 288, 384, 480, 576, 672, 768, 864].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="360" stroke="var(--hairline)" />
          ))}
          {[72, 144, 216, 288].map((y) => (
            <line key={y} x1="0" y1={y} x2="960" y2={y} stroke="var(--hairline)" />
          ))}
          <circle cx="462" cy="118" r="32" fill="url(#radarHatch)" stroke="#DC1E26" strokeDasharray="3 3" />
          <circle cx="834" cy="198" r="34" fill="url(#radarHatch)" stroke="#DC1E26" strokeDasharray="3 3" />
          {shipments.map((shp) => {
            const from = hubMap[shp.rerouted ? shp.altFrom : shp.from];
            const to = hubMap[shp.to];
            if (!from || !to) return null;
            const isSel = shp.id === activeId;
            const mx = (from.x + to.x) / 2,
              my = Math.min(from.y, to.y) - (shp.rerouted ? 78 : 42);
            const col =
              shp.rerouted || shp.status === 'Rerouted'
                ? '#3B71C4'
                : shp.status === 'Critical Delay'
                ? '#DC1E26'
                : shp.status === 'Delayed' || shp.status === 'Customs Hold'
                ? '#D48A27'
                : isSel
                ? '#3B71C4'
                : 'var(--ink-muted)';
            return (
              <path
                key={shp.id}
                d={`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`}
                fill="none"
                stroke={col}
                strokeWidth={isSel ? 2.4 : 1.1}
                strokeOpacity={isSel ? 0.95 : 0.35}
                strokeDasharray="5 4"
                onClick={() => setActiveId(shp.id)}
                className="cursor-pointer"
              />
            );
          })}
          {hubs.map((h) => (
            <g
              key={h.id}
              onMouseEnter={() => setHoverHub(h)}
              onMouseLeave={() => setHoverHub(null)}
              className="cursor-pointer"
            >
              <circle
                cx={h.x}
                cy={h.y}
                r="5.5"
                fill="var(--bg-canvas)"
                stroke={h.status === 'Nominal' ? 'var(--ink-primary)' : '#DC1E26'}
                strokeWidth="2"
              />
              <text
                x={h.x}
                y={h.y - 11}
                textAnchor="middle"
                fill="var(--ink-primary)"
                fontFamily="JetBrains Mono, monospace"
                fontSize="11"
              >
                {h.id}
              </text>
            </g>
          ))}
        </svg>
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
        {hoverHub && (
          <div
            className="absolute top-3 right-3 px-3 py-2 border font-mono-tech text-[12px]"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--hairline-strong)' }}
          >
            <div className="font-semibold">
              {hoverHub.name} ({hoverHub.id})
            </div>
            <div style={{ color: 'var(--ink-muted)' }}>
              {hoverHub.coords} ·{' '}
              <span
                style={{
                  color:
                    hoverHub.status === 'Nominal' ? 'var(--accent-emerald)' : 'var(--crimson-signal)',
                }}
              >
                {hoverHub.status}
              </span>
            </div>
          </div>
        )}
      </div>
      </div>
      {active && (
        <div
          className="p-4 border-t flex flex-wrap items-center justify-between gap-4 font-mono-tech text-[13px]"
          style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <strong style={{ color: freightStatusColor(active) }}>
              {active.id}
            </strong>
            <span>{active.cargo}</span>
            <span style={{ color: 'var(--ink-muted)' }}>|</span>
            <span>
              {active.rerouted ? active.altFrom : active.from} → {active.to}
            </span>
            <span style={{ color: 'var(--ink-muted)' }}>|</span>
            <span>ETA: {active.etaVariance}</span>
          </div>
          {!active.rerouted && isDisruptedStatus(active.status) && (
            <button
              type="button"
              onClick={() => onReroute(active.id)}
              className="px-4 py-2 font-mono-tech text-[12px] uppercase text-[#F2EFE9] cursor-pointer flex items-center gap-2"
              style={{ backgroundColor: 'var(--accent-cobalt)' }}
            >
              <Zap size={14} /> Autonomous Reroute
            </button>
          )}
        </div>
      )}
    </div>
  );
});

export const LogisticsPage: React.FC = () => {
  const {
    hubs,
    shipments,
    dataLoading,
    handleRerouteShipment,
    filterMode,
    setFilterMode,
    autoRotateFilter,
    setAutoRotateFilter,
    reducedMotion,
  } = useKryon();

  const [logModel, setLogModel] = useState<Model3DId>('freighter_jet');
  const [modeFilter, setModeFilter] = useState<'ALL' | 'AIR' | 'SEA' | 'DISRUPTED'>('ALL');
  const [activeId, setActiveId] = useState('');

  const visibleShipments = useMemo(
    () =>
      shipments.filter((s) => {
        if (modeFilter === 'ALL') return true;
        if (modeFilter === 'DISRUPTED') return isDisruptedStatus(s.status);
        return s.mode === modeFilter;
      }),
    [shipments, modeFilter]
  );

  useEffect(() => {
    if (visibleShipments.length > 0 && !visibleShipments.some((s) => s.id === activeId)) {
      setActiveId(visibleShipments[0].id);
    }
  }, [visibleShipments, activeId]);

  const handleModeClick = (m: 'ALL' | 'AIR' | 'SEA' | 'DISRUPTED') => {
    setModeFilter(m);
    if (m === 'AIR') setLogModel('freighter_jet');
    else if (m === 'SEA') setLogModel('cargo_vessel');
    else setLogModel('sat_globe');
  };

  const handleSelectShipment = useCallback((s: ShipmentItem) => {
    setActiveId(s.id);
    setLogModel(s.mode === 'SEA' ? 'cargo_vessel' : 'freighter_jet');
  }, []);

  return (
    <div className="space-y-8 pb-12">
      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b items-center kryon-stagger-1"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <div className="lg:col-span-5 space-y-4">
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.16em] block"
            style={{ color: 'var(--ink-muted)' }}
          >
            AUTONOMOUS GLOBAL FREIGHT // 10 SILICON HUBS
          </span>
          <h1
            className="font-editorial font-semibold tracking-[-0.025em] leading-[0.92]"
            style={{ fontSize: 'clamp(3rem, 4.8vw, 4.8rem)' }}
          >
            <span>Supply </span>
            <span style={{ color: 'var(--crimson-primary)' }}>Network</span>
          </h1>
          <p className="text-[15px]" style={{ color: 'var(--ink-secondary)' }}>
            Live trans-Pacific air cargo and trans-Atlantic maritime corridors with instant autonomous bypass rerouting around port strikes and fab bottlenecks.
          </p>
          <div className="flex flex-wrap border w-fit" style={{ borderColor: 'var(--hairline-strong)' }}>
            {(['ALL', 'AIR', 'SEA', 'DISRUPTED'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeClick(m)}
                className="px-4 py-2 font-mono-tech text-[12px] uppercase cursor-pointer"
                style={{
                  backgroundColor: modeFilter === m ? 'var(--crimson-primary)' : 'transparent',
                  color: modeFilter === m ? '#F2EFE9' : 'var(--ink-secondary)',
                }}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="lg:col-span-7">
          <DitheredArtifactCanvas
            modelId={logModel}
            modelList={LOGISTICS_MODELS}
            onSelectModel={setLogModel}
            filterMode={filterMode}
            autoRotateFilter={autoRotateFilter}
            onToggleAutoFilter={() => setAutoRotateFilter((a) => !a)}
            onSelectFilter={setFilterMode}
            reducedMotion={reducedMotion}
            height={240}
            canvasHeightClass="h-[240px]"
            pauseBelow768={true}
            showToolbar={true}
          />
        </div>
      </div>

      <FreightCorridorRadarMap
        hubs={hubs}
        shipments={visibleShipments}
        activeId={activeId}
        setActiveId={setActiveId}
        onReroute={handleRerouteShipment}
        reducedMotion={reducedMotion}
      />

      {visibleShipments.length === 0 ? (
        <div
          className="p-8 border font-mono-tech text-[12px] uppercase text-center"
          style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)', color: 'var(--ink-muted)' }}
        >
          {dataLoading ? 'Loading live shipments from backend…' : 'No shipments match the current filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleShipments.map((s) => (
            <ShipmentCard
              key={s.id}
              s={s}
              active={s.id === activeId}
              onSelect={handleSelectShipment}
            />
          ))}
        </div>
      )}
    </div>
  );
};
