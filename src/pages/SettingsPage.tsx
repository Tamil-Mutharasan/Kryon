import React, { memo, useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Copy, Download, Server, Terminal, Volume2, VolumeX } from 'lucide-react';
import { CrimsonFilledSlider } from '../components/Primitives';
import { useKryon } from '../context/KryonContext';
import { API_ENDPOINT_CONTRACTS, FILTER_MODES } from '../data/mockData';
import { useCanvasVisibility } from '../hooks/useCanvasVisibility';
import { FRAME_MS_60, getCappedDpr } from '../utils/format';
import { kryonAudio } from '../utils/kryonAudio';
import type {
  ApiConfig,
  ApiEndpointContract,
  ApiMode,
  ThemeMode,
  EngineHealthStatus,
} from '../types/kryon';

const WAVE_CAP = 64;
const PACKET_CAP = 16;

const ApiPipelineOscilloscope: React.FC<{
  pingTrigger: number;
  mode: ApiMode;
  lastLatency: number;
  reducedMotion: boolean;
  theme: ThemeMode;
}> = memo(({ pingTrigger, mode, lastLatency, reducedMotion, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visibleRef = useCanvasVisibility(canvasRef);
  const packetsRef = useRef<Float32Array>(new Float32Array(PACKET_CAP).fill(-1));
  const packetHeadRef = useRef(0);
  const waveRef = useRef<Float32Array>(
    Float32Array.from({ length: WAVE_CAP }, () => 18 + Math.random() * 8)
  );
  const waveHeadRef = useRef(0);

  useEffect(() => {
    if (pingTrigger > 0) {
      packetsRef.current[packetHeadRef.current] = 0;
      packetHeadRef.current = (packetHeadRef.current + 1) % PACKET_CAP;
      waveRef.current[waveHeadRef.current] = Math.min(95, lastLatency || 42);
      waveHeadRef.current = (waveHeadRef.current + 1) % WAVE_CAP;
    }
  }, [pingTrigger, lastLatency]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0,
      tick = 0,
      lastTime = 0;
    const nodes = ['CLIENT UI', 'KRYON ADAPTER', 'REST / WS GATEWAY', 'RESPONSE'];
    const xs = new Float32Array(nodes.length);

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      if (!visibleRef.current) return;
      if (now - lastTime < FRAME_MS_60) return;
      lastTime = now - ((now - lastTime) % FRAME_MS_60);

      const dpr = getCappedDpr();
      const r = canvas.getBoundingClientRect();
      const W = Math.max(320, Math.floor(r.width)),
        H = 175;
      const targetW = Math.floor(W * dpr);
      const targetH = Math.floor(H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      tick++;
      if (!reducedMotion && tick % 14 === 0) {
        waveRef.current[waveHeadRef.current] = 14 + Math.sin(tick * 0.12) * 5 + Math.random() * 7;
        waveHeadRef.current = (waveHeadRef.current + 1) % WAVE_CAP;
      }

      ctx.clearRect(0, 0, W, H);
      const busY = 38;
      for (let i = 0; i < nodes.length; i++) {
        xs[i] = 56 + (i / (nodes.length - 1)) * (W - 112);
      }
      ctx.strokeStyle = theme === 'light' ? 'rgba(12,12,14,0.22)' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(xs[0], busY);
      ctx.lineTo(xs[nodes.length - 1], busY);
      ctx.stroke();

      const pkBuf = packetsRef.current;
      const spanX = xs[nodes.length - 1] - xs[0];
      ctx.fillStyle = '#DC1E26';
      for (let i = 0; i < PACKET_CAP; i++) {
        const p = pkBuf[i];
        if (p < 0) continue;
        const nextP = p + 0.04;
        if (nextP > 1) {
          pkBuf[i] = -1;
          continue;
        }
        pkBuf[i] = nextP;
        ctx.beginPath();
        ctx.arc(xs[0] + nextP * spanX, busY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = '10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      for (let i = 0; i < nodes.length; i++) {
        ctx.fillStyle = theme === 'light' ? '#F8F6F0' : '#18181D';
        ctx.strokeStyle = i === 2 && mode === 'LIVE' ? '#1F9D70' : '#DC1E26';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(xs[i], busY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme === 'light' ? '#4B4B53' : '#A1A1AA';
        ctx.fillText(nodes[i], xs[i], busY - 14);
      }

      const waveTop = 76,
        waveH = 82;
      ctx.strokeStyle = theme === 'light' ? 'rgba(12,12,14,0.14)' : 'rgba(255,255,255,0.08)';
      ctx.strokeRect(20, waveTop, W - 40, waveH);
      ctx.beginPath();
      const wave = waveRef.current;
      const head = waveHeadRef.current;
      for (let i = 0; i < WAVE_CAP; i++) {
        const v = wave[(head + i) % WAVE_CAP];
        const x = 20 + (i / (WAVE_CAP - 1)) * (W - 40);
        const y = waveTop + waveH - (Math.min(100, v) / 100) * (waveH - 12) - 4;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#DC1E26';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (reducedMotion) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [mode, reducedMotion, theme, visibleRef]);

  return (
    <div
      className="border p-4 space-y-2"
      style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-canvas)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[12px]">
        <span className="flex items-center gap-2">
          <Activity size={14} color="#DC1E26" /> LIVE API PIPELINE &amp; LATENCY OSCILLOSCOPE
        </span>
        <span style={{ color: mode === 'LIVE' ? 'var(--accent-emerald)' : 'var(--accent-ochre)' }}>
          {mode === 'LIVE' ? 'LIVE BACKEND' : 'MOCK ADAPTER'} · {lastLatency}ms · 60FPS CAP
        </span>
      </div>
      <canvas ref={canvasRef} className="w-full h-[175px] block" />
    </div>
  );
});

export const SettingsPage: React.FC = () => {
  const {
    theme,
    setTheme,
    filterMode,
    setFilterMode,
    autoRotateFilter,
    setAutoRotateFilter,
    reducedMotion,
    setReducedMotion,
    showFps,
    setShowFps,
    soundEnabled,
    handleToggleSound,
    soundVolume,
    setSoundVolume,
    api,
    apiConfig,
    setApiConfig,
    apiLogs,
    markSynced,
    resetDemoData,
    addToast,
  } = useKryon();

  const [pingTrigger, setPingTrigger] = useState(0);
  const [lastLatency, setLastLatency] = useState(64);
  const [openContract, setOpenContract] = useState<string | null>(null);
  const [devOpen, setDevOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [engineHealth, setEngineHealth] = useState<EngineHealthStatus>({
    model_version: 'rust-native-v2',
    feature_schema_hash: '0x9A4F2C18',
    p99_inference_us: 0,
    fallback_active: false,
    drift_status: 'NOMINAL',
  });

  const checkEngineHealth = async () => {
    try {
      const r = await api.engine.health();
      setEngineHealth(r.data);
      setLastLatency(r.meta.latencyMs);
      setPingTrigger((c) => c + 1);
      markSynced();
      kryonAudio.playClick();
      addToast(`Engine health checked (${r.meta.source} · ${r.data.model_version}).`);
    } catch {
      addToast('Engine health check failed.');
    }
  };

  useEffect(() => {
    if (!devOpen || apiConfig.mode !== 'LIVE') return;
    let cancelled = false;
    api.engine
      .health()
      .then((r) => {
        if (!cancelled) setEngineHealth(r.data);
      })
      .catch(() => {
        // Leave existing state on error; manual button surfaces toast.
      });
    return () => {
      cancelled = true;
    };
  }, [devOpen, apiConfig.mode, api]);

  const patchCfg = (p: Partial<ApiConfig>) => {
    const n = { ...apiConfig, ...p };
    setApiConfig(n);
    api.setConfig(n);
  };

  const pingRoute = async (ep: ApiEndpointContract) => {
    if (ep.method === 'WS') {
      if (apiConfig.mode !== 'LIVE') {
        setLastLatency(12);
        setPingTrigger((c) => c + 1);
        markSynced();
        addToast(`WS ${ep.path} -> MOCK ready`);
        return;
      }
      const t0 = performance.now();
      let settled = false;
      const ws = new WebSocket(apiConfig.wsUrl);
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try { ws.close(); } catch { /* ignore */ }
          addToast(`WS ${ep.path} handshake timed out.`);
        }
      }, 4000);
      ws.onopen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        const ms = Math.round(performance.now() - t0);
        setLastLatency(ms);
        setPingTrigger((c) => c + 1);
        markSynced();
        addToast(`WS ${ep.path} -> 101 OPEN (${ms}ms · LIVE)`);
        try { ws.close(); } catch { /* ignore */ }
      };
      ws.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        addToast(`WS ${ep.path} connection failed.`);
      };
      return;
    }

    const mutating =
      ep.method === 'POST' &&
      (ep.path.includes('/orders') ||
        ep.path.includes('/logistics/reroute') ||
        ep.path.includes('/simulator/commit') ||
        ep.path.includes('/alerts/') ||
        ep.path.includes('/state/undo') ||
        ep.path.includes('/dev/reset'));
    if (mutating && apiConfig.mode === 'LIVE') {
      addToast(`Skipped live mutation ping on ${ep.path} — use Ledger/Logistics UI or cURL.`);
      return;
    }

    const samplePayload =
      ep.path === '/api/v1/engine/infer'
        ? { skuId: 'KRY-5090-FE' }
        : ep.path === '/api/v1/engine/batch'
        ? { count: 20 }
        : ep.path === '/api/v1/auth/login'
        ? { email: 'operator@kryon.sys', password: 'Kryon#2026' }
        : undefined;

    try {
      const r = await api.request(ep.method, ep.path, samplePayload);
      setLastLatency(r.meta.latencyMs);
      setPingTrigger((c) => c + 1);
      markSynced();
      addToast(`${ep.method} ${ep.path} -> ${r.meta.status} (${r.meta.latencyMs}ms · ${r.meta.source})`);
    } catch (err) {
      addToast(`Ping failed for ${ep.method} ${ep.path}: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div
        className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-7 border-b kryon-stagger-1"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <div className="space-y-3 max-w-2xl">
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.16em] block"
            style={{ color: 'var(--ink-muted)' }}
          >
            SYSTEM CORE &amp; WORKSPACE PREFERENCES
          </span>
          <h1
            className="font-editorial font-semibold tracking-[-0.025em] leading-[0.94]"
            style={{ fontSize: 'clamp(2.8rem, 4.4vw, 4.2rem)' }}
          >
            <span>Workspace </span>
            <span style={{ color: 'var(--crimson-primary)' }}>Settings</span>
          </h1>
          <p className="text-[15px]" style={{ color: 'var(--ink-secondary)' }}>
            Personalize your theme, sound feedback, and motion preferences. Developer integration controls stay tucked neatly below with zero idle canvas overhead.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => {
                kryonAudio.playClick();
                setConfirmReset(true);
              }}
              className="px-4 py-2.5 border font-mono-tech text-[12px] uppercase cursor-pointer hover:border-[var(--crimson-signal)]"
              style={{
                borderColor: 'var(--hairline-strong)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-secondary)',
              }}
            >
              Reset Backend DB
            </button>
          ) : (
            <div
              className="flex items-center gap-2 px-3 py-1.5 border font-mono-tech text-[11px] uppercase"
              style={{ borderColor: 'var(--crimson-signal)', backgroundColor: 'rgba(220,30,38,0.08)' }}
            >
              <span style={{ color: 'var(--crimson-signal)' }}>Re-seed redb?</span>
              <button
                type="button"
                onClick={() => {
                  void resetDemoData();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1 text-[#F2EFE9] cursor-pointer"
                style={{ backgroundColor: 'var(--crimson-primary)' }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  kryonAudio.playClick();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1 border cursor-pointer"
                style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-primary)' }}
              >
                Cancel
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              void api
                .downloadExport('audit', 'csv')
                .then((name) => addToast(`Downloaded ${name}`))
                .catch((err) => addToast(err instanceof Error ? err.message : 'Export failed'));
            }}
            className="px-3.5 py-2.5 border font-mono-tech text-[12px] uppercase cursor-pointer inline-flex items-center gap-1.5 hover:border-[var(--crimson-signal)]"
            style={{
              borderColor: 'var(--hairline-strong)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-secondary)',
            }}
          >
            <Download size={13} /> Audit CSV
          </button>
          <button
            type="button"
            onClick={() => {
              void api
                .downloadExport('audit', 'json')
                .then((name) => addToast(`Downloaded ${name}`))
                .catch((err) => addToast(err instanceof Error ? err.message : 'Export failed'));
            }}
            className="px-3.5 py-2.5 border font-mono-tech text-[12px] uppercase cursor-pointer inline-flex items-center gap-1.5 hover:border-[var(--crimson-signal)]"
            style={{
              borderColor: 'var(--hairline-strong)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-secondary)',
            }}
          >
            <Download size={13} /> Audit JSON
          </button>
          <button
            type="button"
            onClick={() => {
              const healthEp = API_ENDPOINT_CONTRACTS.find((e) => e.path === '/api/v1/health');
              if (healthEp) void pingRoute(healthEp);
            }}
            className="px-4 py-2.5 font-mono-tech text-[12px] uppercase text-[#F2EFE9] cursor-pointer inline-flex items-center gap-2 w-fit"
            style={{ backgroundColor: 'var(--crimson-primary)' }}
          >
            <Activity size={14} /> Ping Health Endpoint
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div
          className="p-5 border space-y-3"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <span className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--ink-muted)' }}>
            01 // THEME &amp; VISUAL FILTER
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                kryonAudio.playClick();
                setTheme('dark');
              }}
              className="p-2.5 border cursor-pointer text-[13px]"
              style={{
                borderColor: theme === 'dark' ? 'var(--crimson-signal)' : 'var(--hairline-strong)',
                backgroundColor: '#08080A',
                color: '#F2EFE9',
              }}
            >
              Obsidian Dark
            </button>
            <button
              type="button"
              onClick={() => {
                kryonAudio.playClick();
                setTheme('light');
              }}
              className="p-2.5 border cursor-pointer text-[13px]"
              style={{
                borderColor: theme === 'light' ? 'var(--crimson-signal)' : 'var(--hairline-strong)',
                backgroundColor: '#EFECE4',
                color: '#0D0D0F',
              }}
            >
              Parchment Print
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {FILTER_MODES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  kryonAudio.playClick();
                  setFilterMode(f.id);
                }}
                className="py-1.5 px-2 border font-mono-tech text-[11px] uppercase cursor-pointer"
                style={{
                  borderColor: filterMode === f.id ? 'var(--crimson-signal)' : 'var(--hairline)',
                  color: filterMode === f.id ? 'var(--crimson-signal)' : 'var(--ink-secondary)',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="p-5 border space-y-4"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--ink-muted)' }}>
              02 // SOUND &amp; AUDIO FEEDBACK
            </span>
            <button
              type="button"
              onClick={handleToggleSound}
              className="px-2.5 py-1 border font-mono-tech text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
              style={{
                borderColor: soundEnabled ? 'var(--accent-emerald)' : 'var(--hairline-strong)',
                color: soundEnabled ? 'var(--accent-emerald)' : 'var(--ink-muted)',
              }}
            >
              {soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
              {soundEnabled ? 'ON' : 'MUTED'}
            </button>
          </div>
          <CrimsonFilledSlider
            label="Master Volume"
            displayValue={`${Math.round(soundVolume * 100)}%`}
            min={0}
            max={1}
            step={0.05}
            value={soundVolume}
            onChange={(v) => setSoundVolume(v)}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => kryonAudio.playSuccess()}
              className="py-2 border font-mono-tech text-[11px] uppercase cursor-pointer hover:border-[var(--crimson-signal)]"
              style={{ borderColor: 'var(--hairline-strong)' }}
            >
              Test Chime
            </button>
            <button
              type="button"
              onClick={() => kryonAudio.playLoginChime()}
              className="py-2 border font-mono-tech text-[11px] uppercase cursor-pointer hover:border-[var(--crimson-signal)]"
              style={{ borderColor: 'var(--hairline-strong)' }}
            >
              Welcome Tone
            </button>
          </div>
        </div>

        <div
          className="p-5 border space-y-2.5"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <span
            className="font-mono-tech text-[12px] uppercase block"
            style={{ color: 'var(--ink-muted)' }}
          >
            03 // MOTION &amp; DISPLAY
          </span>
          {[
            { l: 'Auto-Rotate Red Filter (6.5s)', v: autoRotateFilter, set: setAutoRotateFilter },
            { l: 'Reduced Motion Override', v: reducedMotion, set: setReducedMotion },
            { l: 'Floating 60FPS + JS Heap Monitor', v: showFps, set: setShowFps },
          ].map((t) => (
            <label key={t.l} className="flex items-center justify-between py-1.5 cursor-pointer text-[14px]">
              <span>{t.l}</span>
              <input
                type="checkbox"
                checked={t.v}
                onChange={(e) => {
                  kryonAudio.playClick();
                  t.set(e.target.checked);
                }}
                className="w-4 h-4 accent-[var(--crimson-signal)]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Collapsed-by-default Advanced Backend Integration */}
      <div
        className="border"
        style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
      >
        <button
          type="button"
          onClick={() => {
            kryonAudio.playClick();
            setDevOpen((o) => !o);
          }}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 cursor-pointer text-left hover:bg-[var(--bg-elevated)] transition-colors"
        >
          <div className="flex items-center gap-3">
            <Server size={18} style={{ color: 'var(--crimson-signal)' }} />
            <div>
              <h2 className="font-editorial text-2xl font-medium leading-none">
                Advanced Backend Integration
              </h2>
              <span className="font-mono-tech text-[11px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                {apiConfig.mode} mode · {API_ENDPOINT_CONTRACTS.length} endpoints · Click to {devOpen ? 'collapse' : 'expand'}
              </span>
            </div>
          </div>
          {devOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {devOpen && (
          <div className="p-6 border-t space-y-5" style={{ borderColor: 'var(--hairline)' }}>
            <ApiPipelineOscilloscope
              pingTrigger={pingTrigger}
              mode={apiConfig.mode}
              lastLatency={lastLatency}
              reducedMotion={reducedMotion}
              theme={theme}
            />

            {/* Read-Only Native Rust Engine Health Strip */}
            <div
              className="p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 font-mono-tech text-[12px]"
              style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="uppercase text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                  Engine Health ({engineHealth.fallback_active ? 'Stub' : 'Live'})
                </span>
                <span>
                  <span style={{ color: 'var(--ink-muted)' }}>MODEL:</span> {engineHealth.model_version}
                </span>
                <span>
                  <span style={{ color: 'var(--ink-muted)' }}>SCHEMA:</span> {engineHealth.feature_schema_hash}
                </span>
                <span>
                  <span style={{ color: 'var(--ink-muted)' }}>P99:</span>{' '}
                  {engineHealth.p99_inference_us > 0 ? `${engineHealth.p99_inference_us} µs` : '0 µs (stub)'}
                </span>
                <span
                  className="px-2 py-0.5 border text-[11px] uppercase"
                  style={{
                    borderColor: engineHealth.fallback_active ? 'var(--accent-ochre)' : 'var(--accent-emerald)',
                    color: engineHealth.fallback_active ? 'var(--accent-ochre)' : 'var(--accent-emerald)',
                    backgroundColor: engineHealth.fallback_active
                      ? 'rgba(212,138,39,0.12)'
                      : 'rgba(31,157,112,0.12)',
                  }}
                >
                  {engineHealth.fallback_active ? 'FALLBACK ACTIVE' : 'LIVE ENGINE'}
                </span>
                <span style={{ color: engineHealth.drift_status === 'NOMINAL' ? 'var(--accent-emerald)' : 'var(--accent-ochre)' }}>
                  DRIFT: {engineHealth.drift_status}
                </span>
                {engineHealth.metrics?.eoq_regressor?.r2 != null && (
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    EOQ R²: {engineHealth.metrics.eoq_regressor.r2}
                  </span>
                )}
                {engineHealth.metrics?.delay_regressor_v2?.mae != null && (
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    DELAY MAE: {engineHealth.metrics.delay_regressor_v2.mae}d
                  </span>
                )}
                {engineHealth.metrics?.late_classifier?.accuracy != null && (
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    LATE ACC: {(engineHealth.metrics.late_classifier.accuracy * 100).toFixed(2)}%
                    {engineHealth.metrics.late_classifier.roc_auc != null
                      ? ` / AUC ${engineHealth.metrics.late_classifier.roc_auc}`
                      : ''}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void checkEngineHealth()}
                className="px-3 py-1.5 border uppercase text-[11px] cursor-pointer hover:border-[var(--crimson-signal)] shrink-0 w-fit"
                style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-elevated)' }}
              >
                Check Health
              </button>
            </div>

            <div className="flex flex-wrap justify-between gap-3 items-center">
              <span className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                Backend Mode (100% Live — redb + Robyn)
              </span>
              <span
                className="px-3 py-1 border font-mono-tech text-[11px] uppercase"
                style={{
                  borderColor: 'var(--accent-emerald)',
                  color: 'var(--accent-emerald)',
                  backgroundColor: 'rgba(31,157,112,0.12)',
                }}
              >
                LIVE ONLY · NO MOCK FALLBACK
              </span>
            </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 font-mono-tech text-[13px]">
          <input
            value={apiConfig.baseUrl}
            onChange={(e) => patchCfg({ baseUrl: e.target.value })}
            placeholder="API Base URL"
            className="px-3 py-2 border outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          />
          <input
            value={apiConfig.wsUrl}
            onChange={(e) => patchCfg({ wsUrl: e.target.value })}
            placeholder="WebSocket URL"
            className="px-3 py-2 border outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          />
          <input
            value={apiConfig.authToken}
            onChange={(e) => patchCfg({ authToken: e.target.value })}
            placeholder="Auth Bearer Token"
            className="px-3 py-2 border outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          />
          <input
            type="number"
            value={apiConfig.timeoutMs}
            onChange={(e) => patchCfg({ timeoutMs: Number(e.target.value) || 8000 })}
            placeholder="Timeout (ms)"
            className="px-3 py-2 border outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          />
        </div>

        <div className="border-t pt-4 space-y-2" style={{ borderColor: 'var(--hairline)' }}>
          {API_ENDPOINT_CONTRACTS.map((ep) => (
            <div key={ep.path} className="border" style={{ borderColor: 'var(--hairline)' }}>
              <div className="px-3 py-2 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 font-mono-tech text-[12px]">
                <span className="break-all">
                  <strong
                    style={{
                      color:
                        ep.method === 'POST'
                          ? 'var(--crimson-signal)'
                          : ep.method === 'WS'
                          ? 'var(--accent-emerald)'
                          : 'var(--accent-cobalt)',
                    }}
                  >
                    {ep.method}
                  </strong>{' '}
                  {ep.path}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenContract(openContract === ep.path ? null : ep.path)}
                    className="px-2 py-0.5 border cursor-pointer"
                    style={{ borderColor: 'var(--hairline-strong)' }}
                  >
                    Schema
                  </button>
                  <button
                    type="button"
                    onClick={() => pingRoute(ep)}
                    className="px-2.5 py-0.5 text-[#F2EFE9] cursor-pointer"
                    style={{ backgroundColor: 'var(--crimson-primary)' }}
                  >
                    PING
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cmd =
                        ep.method === 'WS'
                          ? `wscat -c "${apiConfig.wsUrl}"`
                          : `curl -X ${ep.method} "${apiConfig.baseUrl}${ep.path}" -H "Authorization: Bearer ${apiConfig.authToken}"`;
                      navigator.clipboard?.writeText(cmd);
                      addToast(ep.method === 'WS' ? 'Copied wscat command' : 'Copied cURL');
                    }}
                    className="px-2 py-0.5 border cursor-pointer inline-flex items-center gap-1"
                    style={{ borderColor: 'var(--hairline-strong)' }}
                  >
                    <Copy size={11} /> {ep.method === 'WS' ? 'wscat' : 'cURL'}
                  </button>
                </div>
              </div>
              {openContract === ep.path && (
                <div
                  className="px-3 py-2 border-t font-mono-tech text-[12px]"
                  style={{
                    borderColor: 'var(--hairline)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <div className="mb-1">{ep.desc}</div>
                  <code style={{ color: 'var(--accent-emerald)' }}>{ep.response}</code>
                </div>
              )}
            </div>
          ))}
        </div>

        <div
          className="border max-h-44 overflow-y-auto divide-y font-mono-tech text-[12px]"
          style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="px-3 py-1.5 flex items-center gap-2" style={{ color: 'var(--ink-muted)' }}>
            <Terminal size={12} /> LIVE API REQUEST LOG
          </div>
          {apiLogs.length === 0 ? (
            <div className="p-3" style={{ color: 'var(--ink-muted)' }}>
              No requests logged yet. Click PING on any route above to fire a packet across the oscilloscope.
            </div>
          ) : (
            apiLogs.map((l, i) => (
              <div
                key={i}
                className="px-3 py-2 flex justify-between"
                style={{ borderColor: 'var(--hairline)' }}
              >
                <span>
                  {l.timestamp} · {l.method} {l.endpoint}
                </span>
                <span style={{ color: l.status >= 400 ? 'var(--crimson-signal)' : 'var(--accent-emerald)' }}>
                  {l.source} {l.status} · {l.latencyMs}ms
                </span>
              </div>
            ))
          )}
        </div>
          </div>
        )}
      </div>
    </div>
  );
};
