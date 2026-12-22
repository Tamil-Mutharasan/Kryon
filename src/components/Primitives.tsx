import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { OrderStatus } from '../types/kryon';
import { kryonAudio } from '../utils/kryonAudio';

/** Safe React Portal wrapper for fixed bottom-right drawers, modals, and overlays. */
export const BodyPortal = ({ children }: { children: ReactNode }) => {
  if (typeof document === 'undefined' || !document.body) return null;
  return createPortal(children, document.body);
};

/* ============================================================================
 * FACETED RED KRYON EMBLEM (public/logo.png)
 * ============================================================================ */
export const KryonLogoMark = memo(({ className = 'h-9 w-9' }: { className?: string }) => (
  <span
    className={`relative inline-flex items-center justify-center shrink-0 aspect-square overflow-hidden rounded-[18%] bg-black border ${className}`}
    style={{ borderColor: 'rgba(220, 30, 38, 0.35)' }}
  >
    <img
      src="/logo.png"
      alt="Kryon Logo"
      className="h-full w-full object-contain scale-[1.16] select-none pointer-events-none"
      draggable={false}
    />
  </span>
));
KryonLogoMark.displayName = 'KryonLogoMark';

/* ============================================================================
 * SEAMLESS 2.68s VELVET / EMBER / HEX-TRACE LOGIN TRANSITION
 * ============================================================================ */
export interface KryonLoginTransitionProps {
  active: boolean;
  reducedMotion: boolean;
  operatorName?: string;
  onMidpoint?: () => void;
  onComplete?: () => void;
}

export const KryonLoginTransition = memo(
  ({ active, reducedMotion, operatorName = 'Operator', onMidpoint, onComplete }: KryonLoginTransitionProps) => {
    const [phase, setPhase] = useState(0);
    const [step, setStep] = useState(0);
    const onMidpointRef = useRef(onMidpoint);
    const onCompleteRef = useRef(onComplete);
    const reducedMotionRef = useRef(reducedMotion);

    onMidpointRef.current = onMidpoint;
    onCompleteRef.current = onComplete;
    reducedMotionRef.current = reducedMotion;

    useEffect(() => {
      if (!active) {
        setPhase(0);
        setStep(0);
        return undefined;
      }
      kryonAudio.playLoginChime();

      if (reducedMotionRef.current) {
        setPhase(1);
        const t1 = window.setTimeout(() => onMidpointRef.current?.(), 260);
        const t2 = window.setTimeout(() => onCompleteRef.current?.(), 580);
        return () => {
          window.clearTimeout(t1);
          window.clearTimeout(t2);
        };
      }

      setStep(0);
      setPhase(1);
      const timers = [
        window.setTimeout(() => setPhase(2), 540),
        window.setTimeout(() => setStep(1), 680),
        window.setTimeout(() => setStep(2), 1120),
        window.setTimeout(() => setStep(3), 1560),
        window.setTimeout(() => {
          kryonAudio.playGateOpen();
          onMidpointRef.current?.();
          setPhase(3);
        }, 2050),
        window.setTimeout(() => onCompleteRef.current?.(), 2680),
      ];
      return () => timers.forEach(window.clearTimeout);
    }, [active]);

    if (!active) return null;

    const statusMessages = [
      'Verifying operator access',
      'Preparing live hardware workspace',
      `Welcome back, ${operatorName}`,
    ];
    const currentMsg = step >= 3 ? statusMessages[2] : step >= 2 ? statusMessages[1] : statusMessages[0];

    const shuttersClosed = phase === 1 || phase === 2;
    const zoomingOut = phase === 3;
    const seamVisible = phase === 1;

    return (
      <BodyPortal>
        <div className="fixed inset-0 z-[120] pointer-events-auto overflow-hidden select-none">
          {/* Top Obsidian Velvet Shutter */}
          <div
            className="absolute inset-x-0 top-0 h-[50.5%]"
            style={{
              background: 'linear-gradient(180deg, #060608 0%, #0B080A 100%)',
              transform: shuttersClosed ? 'translate3d(0, 0, 0)' : 'translate3d(0, -104%, 0)',
              transition: 'transform 640ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
          {/* Bottom Obsidian Velvet Shutter */}
          <div
            className="absolute inset-x-0 bottom-0 h-[50.5%]"
            style={{
              background: 'linear-gradient(0deg, #060608 0%, #0B080A 100%)',
              transform: shuttersClosed ? 'translate3d(0, 0, 0)' : 'translate3d(0, 104%, 0)',
              transition: 'transform 640ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Soft Ambient Crimson Vignette behind the Emblem */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: 'radial-gradient(circle at 50% 50%, rgba(184,17,24,0.22) 0%, rgba(10,4,6,0.0) 56%)',
              opacity: phase >= 2 && !zoomingOut ? 1 : 0,
              transition: 'opacity 600ms ease',
            }}
          />

          {/* Fleeting Luminous Hairline Seam */}
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] pointer-events-none"
            style={{
              background: 'linear-gradient(90deg, transparent 8%, rgba(220,30,38,0.65) 50%, transparent 92%)',
              opacity: seamVisible ? 1 : 0,
              transform: seamVisible ? 'scaleX(1)' : 'scaleX(0.25)',
              transition: 'opacity 420ms ease, transform 520ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Center Faceted Red Kryon Crest + Hex Stroke Draw + Warm Welcome */}
          <div
            className="absolute inset-0 flex flex-col items-center justify-center px-6 text-[#F2EFE9]"
            style={{
              opacity: phase >= 2 && !zoomingOut ? 1 : 0,
              transform: zoomingOut
                ? 'scale3d(1.65, 1.65, 1)'
                : phase >= 2
                ? 'scale3d(1, 1, 1)'
                : 'scale3d(0.9, 0.9, 1)',
              transition: 'transform 660ms cubic-bezier(0.16, 1, 0.3, 1), opacity 480ms ease',
            }}
          >
            <div className="relative flex items-center justify-center w-48 h-48 mb-6">
              <svg viewBox="0 0 180 180" className="absolute inset-0 w-full h-full kryon-ring-cw">
                <circle cx="90" cy="90" r="82" fill="none" stroke="rgba(242,239,233,0.14)" strokeWidth="1" strokeDasharray="6 10" />
                <circle cx="90" cy="90" r="82" fill="none" stroke="#DC1E26" strokeWidth="1.2" strokeDasharray="24 92" strokeOpacity="0.8" />
              </svg>
              <svg viewBox="0 0 180 180" className="absolute inset-0 w-full h-full kryon-ring-ccw">
                <circle cx="90" cy="90" r="68" fill="none" stroke="rgba(184,17,24,0.45)" strokeWidth="1" strokeDasharray="48 28" />
              </svg>
              {phase >= 2 && (
                <svg viewBox="0 0 100 112" className="absolute w-32 h-36 pointer-events-none">
                  <polygon
                    points="50,4 94,29 94,83 50,108 6,83 6,29"
                    fill="none"
                    stroke="#DC1E26"
                    strokeWidth="1.4"
                    className="kryon-crest-trace"
                  />
                </svg>
              )}
              <KryonLogoMark className="h-24 w-24 relative z-10" />
            </div>

            <div
              className="font-editorial text-5xl sm:text-6xl font-semibold mb-5"
              style={{
                letterSpacing: phase >= 2 ? '0.28em' : '0.44em',
                transition: 'letter-spacing 720ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              KRY<span className="text-[#DC1E26]">ON</span>
            </div>

            {/* Feathered Traveling Ember Filament */}
            <div className="relative w-56 sm:w-72 h-[1px] bg-white/10 mb-5 overflow-visible">
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-transparent via-[#DC1E26] to-[#FF6B70]"
                style={{
                  width: '100%',
                  transform:
                    step >= 3
                      ? 'scaleX(1)'
                      : step >= 2
                      ? 'scaleX(0.7)'
                      : step >= 1
                      ? 'scaleX(0.32)'
                      : 'scaleX(0.05)',
                  transformOrigin: 'left',
                  opacity: step >= 3 ? 0 : 0.85,
                  transition: 'transform 560ms cubic-bezier(0.16, 1, 0.3, 1), opacity 380ms ease',
                }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#FF6B70]"
                style={{
                  left: step >= 3 ? '100%' : step >= 2 ? '70%' : step >= 1 ? '32%' : '5%',
                  boxShadow: '0 0 12px 3px rgba(220,30,38,0.8)',
                  opacity: step >= 3 ? 0 : 1,
                  transition: 'left 560ms cubic-bezier(0.16, 1, 0.3, 1), opacity 320ms ease',
                }}
              />
            </div>

            <div
              key={currentMsg}
              className="font-mono-tech text-[12px] tracking-[0.14em] uppercase kryon-page-enter"
              style={{ color: step >= 3 ? '#1F9D70' : '#A1A1AA' }}
            >
              {currentMsg}
            </div>
          </div>
        </div>
      </BodyPortal>
    );
  }
);
KryonLoginTransition.displayName = 'KryonLoginTransition';

/* ============================================================================
 * CRISP 1.08s EXIT / LOCK LOGOUT TRANSITION (Dark & Parchment Theme-Aware)
 * ============================================================================ */
export interface KryonLogoutTransitionProps {
  active: boolean;
  theme: 'dark' | 'light';
  reducedMotion: boolean;
  operatorName?: string;
  onMidpoint?: () => void;
  onComplete?: () => void;
}

export const KryonLogoutTransition = memo(
  ({ active, theme, reducedMotion, operatorName, onMidpoint, onComplete }: KryonLogoutTransitionProps) => {
    const [phase, setPhase] = useState(0);
    const [locked, setLocked] = useState(false);
    const onMidpointRef = useRef(onMidpoint);
    const onCompleteRef = useRef(onComplete);
    const reducedMotionRef = useRef(reducedMotion);

    onMidpointRef.current = onMidpoint;
    onCompleteRef.current = onComplete;
    reducedMotionRef.current = reducedMotion;

    useEffect(() => {
      if (!active) {
        setPhase(0);
        setLocked(false);
        return undefined;
      }
      kryonAudio.playLogout();

      if (reducedMotionRef.current) {
        setPhase(1);
        setLocked(true);
        const t1 = window.setTimeout(() => onMidpointRef.current?.(), 200);
        const t2 = window.setTimeout(() => onCompleteRef.current?.(), 420);
        return () => {
          window.clearTimeout(t1);
          window.clearTimeout(t2);
        };
      }

      setLocked(false);
      setPhase(1);
      const timers = [
        window.setTimeout(() => setPhase(2), 180),
        window.setTimeout(() => {
          setLocked(true);
          onMidpointRef.current?.();
        }, 660),
        window.setTimeout(() => setPhase(3), 720),
        window.setTimeout(() => onCompleteRef.current?.(), 1080),
      ];
      return () => timers.forEach(window.clearTimeout);
    }, [active]);

    if (!active) return null;

    const isLight = theme === 'light';
    const shutterTopBg = isLight
      ? 'linear-gradient(180deg, #E8E3D9 0%, #F4F1E8 100%)'
      : 'linear-gradient(180deg, #060608 0%, #0B080A 100%)';
    const shutterBotBg = isLight
      ? 'linear-gradient(0deg, #E8E3D9 0%, #F4F1E8 100%)'
      : 'linear-gradient(0deg, #060608 0%, #0B080A 100%)';
    const vignetteBg = isLight
      ? 'radial-gradient(circle at 50% 50%, rgba(184,17,24,0.10) 0%, rgba(239,236,228,0) 58%)'
      : 'radial-gradient(circle at 50% 50%, rgba(184,17,24,0.22) 0%, rgba(10,4,6,0) 56%)';
    const inkPrimary = isLight ? '#0D0D0F' : '#F2EFE9';
    const inkMuted = isLight ? '#555660' : '#A1A1AA';
    const ringOuter = isLight ? 'rgba(13,13,15,0.16)' : 'rgba(242,239,233,0.14)';
    const trackBg = isLight ? 'rgba(13,13,15,0.14)' : 'rgba(255,255,255,0.10)';

    const shuttersClosed = phase === 1 || phase === 2;
    const parting = phase === 3;
    const seamVisible = phase === 1 || phase === 3;
    const statusLabel = locked
      ? 'Session locked'
      : operatorName
      ? `Signing out · ${operatorName}`
      : 'Signing out';

    return (
      <BodyPortal>
        <div className="fixed inset-0 z-[120] pointer-events-auto overflow-hidden select-none">
          {/* Top Shutter */}
          <div
            className="absolute inset-x-0 top-0 h-[50.5%]"
            style={{
              background: shutterTopBg,
              transform: shuttersClosed ? 'translate3d(0, 0, 0)' : 'translate3d(0, -104%, 0)',
              transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
          {/* Bottom Shutter */}
          <div
            className="absolute inset-x-0 bottom-0 h-[50.5%]"
            style={{
              background: shutterBotBg,
              transform: shuttersClosed ? 'translate3d(0, 0, 0)' : 'translate3d(0, 104%, 0)',
              transition: 'transform 340ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Ambient Crimson Vignette */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: vignetteBg,
              opacity: phase >= 2 && !parting ? 1 : 0,
              transition: 'opacity 260ms ease',
            }}
          />

          {/* Hairline Crimson Seam */}
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] pointer-events-none"
            style={{
              background: 'linear-gradient(90deg, transparent 8%, rgba(220,30,38,0.68) 50%, transparent 92%)',
              opacity: seamVisible ? 1 : 0,
              transform: seamVisible ? 'scaleX(1)' : 'scaleX(0.25)',
              transition: 'opacity 240ms ease, transform 300ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Center Emblem + Reverse Ember Retract */}
          <div
            className="absolute inset-0 flex flex-col items-center justify-center px-6"
            style={{
              color: inkPrimary,
              opacity: phase >= 2 && !parting ? 1 : 0,
              transform: parting
                ? 'scale3d(0.92, 0.92, 1)'
                : phase >= 2
                ? 'scale3d(1, 1, 1)'
                : 'scale3d(1.08, 1.08, 1)',
              transition: 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1), opacity 240ms ease',
            }}
          >
            <div className="relative flex items-center justify-center w-36 h-36 mb-4">
              <svg viewBox="0 0 180 180" className="absolute inset-0 w-full h-full kryon-ring-ccw">
                <circle cx="90" cy="90" r="82" fill="none" stroke={ringOuter} strokeWidth="1" strokeDasharray="6 10" />
                <circle cx="90" cy="90" r="82" fill="none" stroke="#DC1E26" strokeWidth="1.2" strokeDasharray="24 92" strokeOpacity="0.8" />
              </svg>
              <KryonLogoMark className="h-20 w-20 relative z-10" />
            </div>

            <div
              className="font-editorial text-4xl sm:text-5xl font-semibold mb-4"
              style={{
                letterSpacing: phase >= 2 && !locked ? '0.32em' : '0.2em',
                transition: 'letter-spacing 420ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              KRY<span className="text-[#DC1E26]">ON</span>
            </div>

            {/* Retracting Crimson Filament (reverse of login) */}
            <div className="relative w-48 sm:w-60 h-[1px] mb-4 overflow-hidden" style={{ backgroundColor: trackBg }}>
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#B81118] via-[#DC1E26] to-[#FF6B70]"
                style={{
                  transform: locked ? 'scaleX(0)' : phase >= 2 ? 'scaleX(0.35)' : 'scaleX(1)',
                  transformOrigin: 'right',
                  transition: 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            </div>

            <div
              className="font-mono-tech text-[12px] tracking-[0.14em] uppercase"
              style={{ color: locked ? '#DC1E26' : inkMuted }}
            >
              {statusLabel}
            </div>
          </div>
        </div>
      </BodyPortal>
    );
  }
);
KryonLogoutTransition.displayName = 'KryonLogoutTransition';

/* ============================================================================
 * CRIMSON FILLED SLIDER
 * ============================================================================ */
export interface CrimsonFilledSliderProps {
  label: string;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

export const CrimsonFilledSlider = memo(
  ({ label, displayValue, min, max, step, value, onChange }: CrimsonFilledSliderProps) => {
    const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between font-mono-tech text-[13px]">
          <span style={{ color: 'var(--ink-secondary)' }}>{label}</span>
          <span
            className="px-2 py-0.5 border font-semibold"
            style={{
              borderColor: 'var(--crimson-signal)',
              color: 'var(--crimson-signal)',
              backgroundColor: 'rgba(220,30,38,0.08)',
            }}
          >
            {displayValue}
          </span>
        </div>
        <div className="relative h-7 flex items-center select-none">
          <div className="w-full h-[5px] relative overflow-hidden" style={{ backgroundColor: 'var(--hairline-strong)' }}>
            <div
              className="h-full"
              style={{
                width: `${pct}%`,
                background: 'linear-gradient(90deg, #B81118 0%, #DC1E26 100%)',
              }}
            />
          </div>
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-between pointer-events-none px-0.5">
            {[0, 25, 50, 75, 100].map((tk) => (
              <span key={tk} className="w-[1px] h-2.5 bg-white/25" />
            ))}
          </div>
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 bg-[#DC1E26] border border-[#F2EFE9] flex items-center justify-center pointer-events-none"
            style={{ left: `${pct}%` }}
          >
            <span className="w-1.5 h-1.5 bg-[#F2EFE9]" />
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
          />
        </div>
      </div>
    );
  }
);
CrimsonFilledSlider.displayName = 'CrimsonFilledSlider';

/* ============================================================================
 * STATUS BADGE
 * ============================================================================ */
export const StatusBadge = memo(({ status }: { status: OrderStatus }) => {
  const map: Record<OrderStatus, { color: string; bg: string }> = {
    Optimal: { color: 'var(--accent-emerald)', bg: 'rgba(31, 157, 112, 0.12)' },
    'Restock Alert': { color: 'var(--accent-ochre)', bg: 'rgba(212, 138, 39, 0.14)' },
    'In Transit': { color: 'var(--accent-cobalt)', bg: 'rgba(59, 113, 196, 0.14)' },
    'Pending Approval': { color: 'var(--accent-graphite)', bg: 'rgba(113, 118, 132, 0.16)' },
    Critical: { color: 'var(--crimson-signal)', bg: 'rgba(220, 30, 38, 0.15)' },
  };
  const cfg = map[status] || map['Pending Approval'];
  return (
    <span
      className="inline-flex items-center gap-2 px-2.5 py-1 font-mono-tech text-[12px] tracking-[0.06em] uppercase whitespace-nowrap border"
      style={{ color: cfg.color, backgroundColor: cfg.bg, borderColor: cfg.color }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cfg.color }} />
      {status}
    </span>
  );
});
StatusBadge.displayName = 'StatusBadge';
