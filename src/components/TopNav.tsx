import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Command, LogOut, Moon, Radio, Sun, Volume2, VolumeX } from 'lucide-react';
import { kryonAudio } from '../utils/kryonAudio';
import { KryonLogoMark } from './Primitives';
import type { ApiMode, ThemeMode } from '../types/kryon';

const NAV_ITEMS = [
  { path: '/dashboard', label: 'OVERVIEW' },
  { path: '/ledger', label: 'LEDGER' },
  { path: '/logistics', label: 'LOGISTICS' },
  { path: '/suppliers', label: 'SUPPLIERS' },
  { path: '/settings', label: 'SETTINGS' },
];

interface TopNavProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  apiMode: ApiMode;
  backendError: string | null;
  wsConnected: boolean;
  lastSyncMs: number;
  streamActive: boolean;
  onOpenCommand: () => void;
  onOpenShortcuts: () => void;
  onLogout: () => void;
}

const fmtSyncAge = (ageSec: number): string => {
  if (ageSec < 5) return 'JUST NOW';
  if (ageSec < 60) return `${ageSec}s AGO`;
  const m = Math.floor(ageSec / 60);
  return `${m}m AGO`;
};

export const TopNav: React.FC<TopNavProps> = ({
  theme,
  onToggleTheme,
  soundEnabled,
  onToggleSound,
  apiMode,
  backendError,
  wsConnected,
  lastSyncMs,
  streamActive,
  onOpenCommand,
  onOpenShortcuts,
  onLogout,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const ageSec = Math.max(0, Math.floor((nowMs - lastSyncMs) / 1000));
  const isOffline = Boolean(backendError);
  const isStale = !isOffline && ageSec > 60 && !streamActive;
  const statusLabel = isOffline ? 'OFFLINE' : wsConnected ? 'LIVE · WS' : apiMode;

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        borderColor: 'var(--hairline)',
        backgroundColor: theme === 'dark' ? 'rgba(8,8,10,0.92)' : 'rgba(239,236,228,0.92)',
      }}
    >
      <div className="max-w-[1600px] mx-auto px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => {
            kryonAudio.playClick();
            navigate('/dashboard');
          }}
          className="flex items-center gap-2 sm:gap-2.5 cursor-pointer shrink-0"
        >
          <KryonLogoMark className="h-8 w-8 sm:h-9 sm:w-9" />
          <span className="font-editorial text-xl sm:text-2xl tracking-[0.12em] sm:tracking-[0.15em] font-semibold">
            KRY<span style={{ color: 'var(--crimson-primary)' }}>ON</span>
          </span>
        </button>

        <nav className="hidden md:flex items-center gap-5 lg:gap-8 h-full">
          {NAV_ITEMS.map((n) => {
            const isActive = location.pathname.startsWith(n.path);
            return (
              <NavLink
                key={n.path}
                to={n.path}
                onClick={() => kryonAudio.playClick()}
                className="relative h-full flex items-center font-mono-tech text-[12px] tracking-[0.16em] cursor-pointer transition-colors"
                style={{ color: isActive ? 'var(--ink-primary)' : 'var(--ink-muted)' }}
              >
                {n.label}
                {isActive && (
                  <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#DC1E26] kryon-laser-sweep" />
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              kryonAudio.playClick();
              navigate('/settings');
            }}
            className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 border font-mono-tech text-[10px] sm:text-[11px] uppercase cursor-pointer whitespace-nowrap"
            style={{
              borderColor: isOffline
                ? 'var(--crimson-signal)'
                : isStale
                ? 'var(--accent-ochre)'
                : 'var(--accent-emerald)',
              color: isOffline
                ? 'var(--crimson-signal)'
                : isStale
                ? 'var(--accent-ochre)'
                : 'var(--accent-emerald)',
              backgroundColor: isOffline
                ? 'rgba(220,30,38,0.12)'
                : isStale
                ? 'rgba(212,138,39,0.10)'
                : undefined,
            }}
            title={
              isOffline
                ? `Backend offline: ${backendError}`
                : `${statusLabel} · Last sync ${fmtSyncAge(ageSec)}`
            }
            aria-label={`${statusLabel}, last sync ${fmtSyncAge(ageSec)}`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full xl:hidden shrink-0"
              style={{
                backgroundColor: isOffline
                  ? 'var(--crimson-signal)'
                  : isStale
                  ? 'var(--accent-ochre)'
                  : 'var(--accent-emerald)',
              }}
            />
            <Radio size={11} className="hidden xl:inline" />
            <span>{statusLabel}</span>
            <span className="hidden xl:inline" style={{ color: 'var(--hairline-strong)' }}>
              |
            </span>
            <span className="hidden xl:inline">
              {isOffline ? 'RETRY IN SETTINGS' : `LAST SYNC ${fmtSyncAge(ageSec)}`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              kryonAudio.playClick();
              onOpenCommand();
            }}
            className="hidden sm:flex px-2.5 py-1.5 border font-mono-tech text-[12px] items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-secondary)' }}
          >
            <Command size={13} /> ⌘K
          </button>
          <button
            type="button"
            onClick={() => {
              kryonAudio.playClick();
              onOpenShortcuts();
            }}
            className="hidden sm:inline-flex px-2 py-1.5 border font-mono-tech text-[12px] items-center justify-center cursor-pointer hover:border-[var(--crimson-signal)]"
            style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-secondary)' }}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            ?
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            className="p-1.5 sm:p-2 border cursor-pointer shrink-0"
            style={{
              borderColor: 'var(--hairline-strong)',
              color: soundEnabled ? 'var(--ink-primary)' : 'var(--ink-muted)',
            }}
            aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
            title={soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            type="button"
            onClick={() => {
              kryonAudio.playClick();
              onToggleTheme();
            }}
            className="p-1.5 sm:p-2 border cursor-pointer shrink-0"
            style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-secondary)' }}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="p-1.5 sm:p-2 border cursor-pointer shrink-0"
            style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-secondary)' }}
            aria-label="Log out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>

      <nav
        className="md:hidden flex items-center gap-4 overflow-x-auto px-4 py-2 border-t font-mono-tech text-[11px] tracking-[0.12em]"
        style={{ borderColor: 'var(--hairline)' }}
      >
        {NAV_ITEMS.map((n) => {
          const isActive = location.pathname.startsWith(n.path);
          return (
            <NavLink
              key={n.path}
              to={n.path}
              onClick={() => kryonAudio.playClick()}
              className="whitespace-nowrap pb-1 cursor-pointer"
              style={{
                color: isActive ? 'var(--crimson-signal)' : 'var(--ink-muted)',
                borderBottom: isActive ? '2px solid #DC1E26' : '2px solid transparent',
              }}
            >
              {n.label}
            </NavLink>
          );
        })}
      </nav>
    </header>
  );
};
