import React, { memo, useEffect, useRef } from 'react';
import { ArrowUpRight, ShieldAlert } from 'lucide-react';
import { useCanvasVisibility } from '../hooks/useCanvasVisibility';
import { FRAME_MS_60, getCappedDpr } from '../utils/format';

const SHARP_TEAR_ANCHORS = [
  { u: 0.0, v: 0.18 }, { u: 0.06, v: 0.94 }, { u: 0.13, v: 0.24 },
  { u: 0.2, v: 0.88 }, { u: 0.27, v: 0.1 }, { u: 0.34, v: 0.82 },
  { u: 0.41, v: 0.2 }, { u: 0.48, v: 0.96 }, { u: 0.55, v: 0.14 },
  { u: 0.62, v: 0.86 }, { u: 0.69, v: 0.22 }, { u: 0.76, v: 0.92 },
  { u: 0.83, v: 0.12 }, { u: 0.9, v: 0.8 }, { u: 0.95, v: 0.28 },
  { u: 1.0, v: 0.72 },
];
const CLOTH_N = SHARP_TEAR_ANCHORS.length;
const CLOTH_PTS_X = new Float32Array(CLOTH_N);
const CLOTH_PTS_Y = new Float32Array(CLOTH_N);

export function drawSharpVelvetCloth(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  mx: number,
  mode: 'top-horizon' | 'bottom-lip',
  animate: boolean
) {
  const skirtDrop = mode === 'top-horizon' ? Math.min(40, H * 0.48) : 88;
  for (let idx = 0; idx < CLOTH_N; idx++) {
    const a = SHARP_TEAR_ANCHORS[idx];
    const baseX = a.u * W;
    const waveX = animate ? Math.sin(t * 1.4 + idx * 0.95) * 4.5 : 0;
    const waveY = animate
      ? Math.sin(t * 1.85 + idx * 1.3) * 6.0 + Math.cos(t * 1.1 - idx * 0.7) * 3.0
      : 0;
    const dist = Math.abs(baseX - mx);
    const pull = dist < 160 ? Math.cos((dist / 160) * Math.PI * 0.5) * 11 : 0;
    CLOTH_PTS_X[idx] = idx === 0 ? 0 : idx === CLOTH_N - 1 ? W : baseX + waveX;
    CLOTH_PTS_Y[idx] =
      mode === 'top-horizon'
        ? a.v * skirtDrop + waveY - pull * 0.55
        : H - skirtDrop + a.v * (skirtDrop - 12) + waveY + pull * 0.7;
  }

  ctx.beginPath();
  if (mode === 'top-horizon') {
    ctx.moveTo(0, H);
    for (let i = 0; i < CLOTH_N; i++) ctx.lineTo(CLOTH_PTS_X[i], CLOTH_PTS_Y[i] - 6);
    ctx.lineTo(W, H);
  } else {
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    for (let i = CLOTH_N - 1; i >= 0; i--) ctx.lineTo(CLOTH_PTS_X[i], CLOTH_PTS_Y[i] + 9);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(18, 1, 3, 0.72)';
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  if (mode === 'top-horizon') {
    ctx.moveTo(0, H);
    for (let i = 0; i < CLOTH_N; i++) ctx.lineTo(CLOTH_PTS_X[i], CLOTH_PTS_Y[i]);
    ctx.lineTo(W, H);
  } else {
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    for (let i = CLOTH_N - 1; i >= 0; i--) ctx.lineTo(CLOTH_PTS_X[i], CLOTH_PTS_Y[i]);
  }
  ctx.closePath();
  ctx.clip();

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#9E0E15');
  g.addColorStop(0.55, '#6C070D');
  g.addColorStop(1, '#3D0307');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const step = 12;
  for (let x = 0; x < W; x += step) {
    const u = x / W;
    const fold =
      Math.sin(u * 11.5 - t * 1.3) * 0.55 +
      Math.sin(u * 20.0 + t * 0.8) * 0.28 +
      Math.cos(u * 5.5 - t * 0.55) * 0.17;
    const dist = Math.abs(x - mx);
    const ripple = dist < 160 ? Math.sin((dist / 160) * Math.PI) * 0.35 : 0;
    const v = fold + ripple;
    ctx.fillStyle =
      v > 0
        ? `rgba(214, 27, 36, ${Math.min(0.46, v * 0.42)})`
        : `rgba(28, 2, 4, ${Math.min(0.56, -v * 0.48)})`;
    ctx.fillRect(x, 0, step + 1, H);
  }

  ctx.strokeStyle = 'rgba(255, 235, 225, 0.045)';
  ctx.lineWidth = 1;
  for (let d = -H; d < W + H; d += 8) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + H * 0.45, H);
    ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath();
  for (let i = 0; i < CLOTH_N; i++) {
    if (i === 0) ctx.moveTo(CLOTH_PTS_X[i], CLOTH_PTS_Y[i]);
    else ctx.lineTo(CLOTH_PTS_X[i], CLOTH_PTS_Y[i]);
  }
  ctx.strokeStyle = 'rgba(244, 108, 112, 0.55)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

import type { LedgerItem, ShipmentItem } from '../types/kryon';

interface ClothTearProps {
  reducedMotion?: boolean;
  ledger: LedgerItem[];
  shipments: ShipmentItem[];
  onJumpToSku: (skuId: string) => void;
  onJumpToLogistics: () => void;
  ackedAlerts?: string[];
  snoozedAlerts?: Record<string, number>;
  onAckAlert?: (alertId: string) => void;
  onSnoozeAlert?: (alertId: string) => void;
}

export const ClothTear: React.FC<ClothTearProps> = memo(
  ({
    reducedMotion = false,
    ledger,
    shipments,
    onJumpToSku,
    onJumpToLogistics,
    ackedAlerts = [],
    snoozedAlerts = {},
    onAckAlert,
    onSnoozeAlert,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const visibleRef = useCanvasVisibility(canvasRef);
    const mouseRef = useRef(-999);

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
        const r = canvas.getBoundingClientRect();
        const W = Math.max(300, Math.floor(r.width));
        const H = Math.max(296, Math.floor(r.height));
        const tW = Math.floor(W * dpr);
        const tH = Math.floor(H * dpr);
        if (canvas.width !== tW || canvas.height !== tH) {
          canvas.width = tW;
          canvas.height = tH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (!reducedMotion) t += 0.018;
        ctx.clearRect(0, 0, W, H);
        drawSharpVelvetCloth(ctx, W, H, t, mouseRef.current, 'bottom-lip', !reducedMotion);
        if (reducedMotion) cancelAnimationFrame(raf);
      };
      raf = requestAnimationFrame(render);
      return () => {
        cancelAnimationFrame(raf);
        canvas.width = 0;
        canvas.height = 0;
      };
    }, [reducedMotion, visibleRef]);

    const criticalSkus = ledger
      .filter((s) => s.status === 'Critical')
      .slice()
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 2);

    const disruptedShipment = shipments.find(
      (s) =>
        !s.rerouted &&
        (s.status === 'Critical Delay' || s.status === 'Delayed' || s.status === 'Customs Hold')
    );

    const cards = [
      ...criticalSkus.map((sku) => ({
        id: sku.id,
        code: sku.shipFromHub,
        title: `${sku.name} — ${sku.stock}/${sku.safetyStock} floor (${sku.ltVariance})`,
        action: () => onJumpToSku(sku.id),
      })),
      ...(disruptedShipment
        ? [
            {
              id: disruptedShipment.id,
              code: `${disruptedShipment.from}→${disruptedShipment.to}`,
              title: `${disruptedShipment.cargo} — ${disruptedShipment.status} (${disruptedShipment.etaVariance})`,
              action: onJumpToLogistics,
            },
          ]
        : []),
    ];

    const nowMs = Date.now();
    const visibleCards = cards.filter((c) => {
      if (ackedAlerts.includes(c.id)) return false;
      const until = snoozedAlerts[c.id];
      if (typeof until === 'number' && until > nowMs) return false;
      return true;
    });

    return (
      <div
        className="relative overflow-visible"
        onMouseMove={(e) => {
          mouseRef.current = e.clientX - e.currentTarget.getBoundingClientRect().left;
        }}
        onMouseLeave={() => {
          mouseRef.current = -999;
        }}
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
        <div className="relative z-10 px-4 sm:px-8 pt-7 sm:pt-8 pb-24 sm:pb-28 text-[#F2EFE9]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5">
              <ShieldAlert size={17} strokeWidth={1.6} />
              <span className="font-mono-tech text-[12px] uppercase tracking-[0.16em]">
                PRIORITY ANOMALY FEED // ACTIVE DISRUPTIONS
              </span>
            </div>
            <span className="font-mono-tech text-[12px] uppercase tracking-[0.12em] opacity-85">
              {visibleCards.length}/{cards.length} ACTIVE · 60FPS
            </span>
          </div>

          {visibleCards.length === 0 ? (
            <div className="p-5 bg-black/45 border border-white/15 font-mono-tech text-[12px] uppercase tracking-[0.12em] opacity-90">
              All priority disruption cards are acknowledged or snoozed.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {visibleCards.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between h-full p-4 sm:p-5 bg-black/45 hover:bg-black/65 border border-white/15 hover:border-white/45 transition-transform duration-200 hover:-translate-y-0.5 group"
                >
                  <button
                    type="button"
                    onClick={c.action}
                    className="text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-mono-tech text-[12px] mb-2 opacity-90">
                      <span className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#DC1E26]" />
                        {c.code} · {c.id}
                      </span>
                      <ArrowUpRight
                        size={15}
                        className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
                      />
                    </div>
                    <p className="text-[15px] leading-snug text-[#F2EFE9]">{c.title}</p>
                  </button>
                  {(onAckAlert || onSnoozeAlert) && (
                    <div className="flex items-center gap-2 mt-4 pt-3 border-t border-white/15 font-mono-tech text-[11px] uppercase">
                      {onAckAlert && (
                        <button
                          type="button"
                          onClick={() => onAckAlert(c.id)}
                          className="px-2 py-0.5 border border-white/25 hover:border-white text-[#F2EFE9] cursor-pointer"
                        >
                          Ack
                        </button>
                      )}
                      {onSnoozeAlert && (
                        <button
                          type="button"
                          onClick={() => onSnoozeAlert(c.id)}
                          className="px-2 py-0.5 border border-white/25 hover:border-white text-[#F2EFE9] cursor-pointer"
                        >
                          Snooze 1h
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);
