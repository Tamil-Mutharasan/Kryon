import React, { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, History, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { CommandPalette } from './CommandPalette';
import { FpsMonitor } from './FpsMonitor';
import { BodyPortal } from './Primitives';
import { TopNav } from './TopNav';
import { useKryon } from '../context/KryonContext';
import { kryonAudio } from '../utils/kryonAudio';
import type { AuditLogCategory } from '../types/kryon';

const ROUTE_KEYS: Record<string, string> = {
  '1': '/dashboard',
  '2': '/ledger',
  '3': '/logistics',
  '4': '/suppliers',
  '5': '/settings',
};

const isTypingTarget = (el: EventTarget | null): boolean => {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
};

export const AppLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    theme,
    setTheme,
    soundEnabled,
    handleToggleSound,
    setCmdOpen,
    cmdOpen,
    logout,
    showFps,
    ledger,
    setSelectedSkuId,
    toasts,
    undoById,
    apiConfig,
    backendError,
    wsConnected,
    dataLoading,
    retrySync,
    lastSyncMs,
    streamActive,
    auditLog,
    auditLogOpen,
    setAuditLogOpen,
    shortcutsOpen,
    setShortcutsOpen,
    addToast,
  } = useKryon();

  const [auditCat, setAuditCat] = useState<'ALL' | AuditLogCategory>('ALL');
  const [auditQuery, setAuditQuery] = useState('');

  // Global keyboard shortcuts: 1-5 tab switch, / focus Ledger search, ? legend
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === 'Escape') {
        if (auditLogOpen) setAuditLogOpen(false);
        if (shortcutsOpen) setShortcutsOpen(false);
        return;
      }
      if (ROUTE_KEYS[e.key]) {
        e.preventDefault();
        kryonAudio.playClick();
        navigate(ROUTE_KEYS[e.key]);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        if (!location.pathname.startsWith('/ledger')) {
          navigate('/ledger');
          window.setTimeout(() => {
            document.getElementById('kryon-ledger-search')?.focus();
          }, 80);
        } else {
          document.getElementById('kryon-ledger-search')?.focus();
        }
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        kryonAudio.playClick();
        setShortcutsOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, location.pathname, auditLogOpen, setAuditLogOpen, shortcutsOpen, setShortcutsOpen]);

  const filteredAudit = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return auditLog.filter((entry) => {
      if (auditCat !== 'ALL' && entry.category !== auditCat) return false;
      if (!q) return true;
      return (
        entry.entityId.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q) ||
        entry.actor.toLowerCase().includes(q)
      );
    });
  }, [auditLog, auditCat, auditQuery]);

  const exportAuditCsv = () => {
    const headers = ['Timestamp', 'Category', 'Entity', 'Action', 'Actor', 'Detail'];
    const rows = filteredAudit.map((e) => [
      e.ts,
      e.category,
      e.entityId,
      e.action,
      e.actor,
      `"${String(e.detail).replace(/"/g, '""')}"`,
    ]);
    const blob = new Blob([[headers.join(','), ...rows.map((r) => r.join(','))].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kryon-audit-log.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    addToast(`Exported ${filteredAudit.length} audit events (CSV).`);
  };

  const exportAuditJson = () => {
    const blob = new Blob([JSON.stringify(filteredAudit, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kryon-audit-log.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    addToast(`Exported ${filteredAudit.length} audit events (JSON).`);
  };

  return (
    <div
      className="min-h-screen relative flex flex-col"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      <TopNav
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        apiMode={apiConfig.mode}
        backendError={backendError}
        wsConnected={wsConnected}
        lastSyncMs={lastSyncMs}
        streamActive={streamActive}
        onOpenCommand={() => setCmdOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onLogout={logout}
      />

      {backendError && (
        <div
          className="border-b px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 font-mono-tech text-[12px]"
          style={{
            borderColor: 'var(--crimson-signal)',
            backgroundColor: 'rgba(220,30,38,0.12)',
            color: 'var(--crimson-signal)',
          }}
        >
          <span className="flex items-center gap-2">
            <AlertTriangle size={14} />
            Backend unreachable ({backendError}) — showing no fake fallback data. Start Robyn at {apiConfig.baseUrl}.
          </span>
          <button
            type="button"
            onClick={() => void retrySync()}
            className="px-3 py-1 border uppercase cursor-pointer inline-flex items-center gap-1.5 text-[#F2EFE9]"
            style={{ backgroundColor: 'var(--crimson-primary)', borderColor: 'var(--crimson-signal)' }}
          >
            <RefreshCw size={12} className={dataLoading ? 'animate-spin' : undefined} />
            Retry Sync
          </button>
        </div>
      )}

      {dataLoading && ledger.length === 0 && (
        <div
          className="h-[2px] w-full overflow-hidden"
          style={{ backgroundColor: 'var(--hairline)' }}
        >
          <div className="h-full w-1/3 bg-[#DC1E26] animate-pulse" />
        </div>
      )}

      <main className="flex-1 relative z-10 max-w-[1600px] w-full mx-auto px-4 sm:px-8 py-7 sm:py-9">
        <div key={location.pathname} className="kryon-page-enter">
          <Outlet />
        </div>
      </main>

      <FpsMonitor visible={showFps} />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        ledger={ledger}
        onSelectSku={(id) => {
          setSelectedSkuId(id);
          navigate('/ledger');
        }}
      />

      {/* Immutable Audit Log Drawer */}
      {auditLogOpen && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[78] flex justify-end bg-black/55 backdrop-blur-[2px]"
            onClick={() => setAuditLogOpen(false)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-[540px] max-w-[100vw] h-full flex flex-col border-l kryon-ai-in"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--hairline-strong)',
                color: 'var(--ink-primary)',
                boxShadow: 'var(--shadow-panel)',
              }}
            >
              <div
                className="p-5 border-b flex items-center justify-between gap-3 shrink-0"
                style={{ borderColor: 'var(--hairline)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="flex items-center gap-2.5">
                  <History size={18} color="#DC1E26" />
                  <div>
                    <h2 className="font-editorial text-2xl font-semibold leading-none">
                      Immutable Audit Log
                    </h2>
                    <span className="font-mono-tech text-[11px] uppercase" style={{ color: 'var(--ink-muted)' }}>
                      {filteredAudit.length} / {auditLog.length} events (max 120)
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAuditLogOpen(false)}
                  className="p-2 border cursor-pointer hover:border-[var(--crimson-signal)]"
                  style={{ borderColor: 'var(--hairline)' }}
                  aria-label="Close audit log"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="p-4 border-b space-y-3 shrink-0" style={{ borderColor: 'var(--hairline)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5 font-mono-tech text-[11px]">
                    {(['ALL', 'PO', 'LOGISTICS', 'POLICY', 'OVERRIDE'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setAuditCat(cat)}
                        className="px-2.5 py-1 border uppercase cursor-pointer"
                        style={{
                          backgroundColor: auditCat === cat ? 'var(--crimson-primary)' : 'var(--bg-surface)',
                          borderColor: auditCat === cat ? 'var(--crimson-primary)' : 'var(--hairline-strong)',
                          color: auditCat === cat ? '#F2EFE9' : 'var(--ink-secondary)',
                        }}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5 font-mono-tech text-[11px]">
                    <button
                      type="button"
                      onClick={exportAuditCsv}
                      className="px-2.5 py-1 border uppercase cursor-pointer flex items-center gap-1 hover:border-[var(--crimson-signal)]"
                      style={{ borderColor: 'var(--hairline-strong)' }}
                    >
                      <Download size={11} /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={exportAuditJson}
                      className="px-2.5 py-1 border uppercase cursor-pointer flex items-center gap-1 hover:border-[var(--crimson-signal)]"
                      style={{ borderColor: 'var(--hairline-strong)' }}
                    >
                      <Download size={11} /> JSON
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--ink-muted)' }}
                  />
                  <input
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder="Filter by SKU, PO ID, actor, action..."
                    className="w-full pl-9 pr-3 py-2 border text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--hairline)' }}>
                {filteredAudit.length === 0 ? (
                  <div className="p-6 font-mono-tech text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                    No matching audit events recorded yet.
                  </div>
                ) : (
                  filteredAudit.map((entry) => (
                    <div key={entry.id} className="p-4 space-y-1 font-mono-tech text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span
                            className="px-1.5 py-0.5 border text-[10px]"
                            style={{
                              borderColor:
                                entry.category === 'PO'
                                  ? 'var(--crimson-signal)'
                                  : entry.category === 'LOGISTICS'
                                    ? 'var(--accent-cobalt)'
                                    : entry.category === 'POLICY'
                                      ? 'var(--accent-emerald)'
                                      : 'var(--accent-ochre)',
                              color:
                                entry.category === 'PO'
                                  ? 'var(--crimson-signal)'
                                  : entry.category === 'LOGISTICS'
                                    ? 'var(--accent-cobalt)'
                                    : entry.category === 'POLICY'
                                      ? 'var(--accent-emerald)'
                                      : 'var(--accent-ochre)',
                            }}
                          >
                            {entry.category}
                          </span>
                          <strong>{entry.entityId}</strong>
                          <span style={{ color: 'var(--ink-muted)' }}>{entry.action}</span>
                        </span>
                        <span style={{ color: 'var(--ink-muted)' }}>{entry.ts}</span>
                      </div>
                      <p className="text-[13px] font-sans" style={{ color: 'var(--ink-secondary)' }}>
                        {entry.detail}
                      </p>
                      <div className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                        ACTOR: {entry.actor}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </aside>
          </div>
        </BodyPortal>
      )}

      {/* Keyboard Shortcuts Legend Modal */}
      {shortcutsOpen && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[82] flex items-center justify-center p-4 bg-black/65"
            onClick={() => setShortcutsOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md border p-6 space-y-4 kryon-drawer-in"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--hairline-strong)',
                borderTop: '2px solid var(--crimson-signal)',
                color: 'var(--ink-primary)',
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-3xl font-medium">Keyboard Shortcuts</h3>
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(false)}
                  className="p-1 cursor-pointer"
                  aria-label="Close shortcuts"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="divide-y font-mono-tech text-[12px]" style={{ borderColor: 'var(--hairline)' }}>
                {[
                  ['1 – 5', 'Switch tabs (Overview → Settings)'],
                  ['/', 'Jump to Ledger search input'],
                  ['⌘K / Ctrl+K', 'Open quick SKU command palette'],
                  ['⌘Z / Ctrl+Z', 'Undo last PO / reroute / policy action'],
                  ['j / k', 'Move Ledger row highlight cursor'],
                  ['Enter', 'Open inspector for highlighted SKU'],
                  ['Space', 'Toggle checkbox on highlighted row'],
                  ['a', 'Approve PO (opens L4 gate if ≥ $250K)'],
                  ['f', 'Flag highlighted SKU for audit'],
                  ['?', 'Toggle this shortcuts legend'],
                ].map(([key, desc]) => (
                  <div
                    key={key}
                    className="py-2 flex items-center justify-between gap-4"
                    style={{ borderColor: 'var(--hairline)' }}
                  >
                    <kbd
                      className="px-2 py-0.5 border text-[11px] shrink-0"
                      style={{
                        borderColor: 'var(--hairline-strong)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--crimson-signal)',
                      }}
                    >
                      {key}
                    </kbd>
                    <span className="text-right" style={{ color: 'var(--ink-secondary)' }}>
                      {desc}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </BodyPortal>
      )}

      <BodyPortal>
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] flex flex-col gap-2 w-[min(420px,calc(100vw-32px))] pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="border overflow-hidden kryon-drawer-in pointer-events-auto"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--crimson-signal)',
                color: 'var(--ink-primary)',
              }}
            >
              <div className="px-4 py-2.5 font-mono-tech text-[12px] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 size={14} color="#DC1E26" className="shrink-0" />
                  <span className="truncate">{t.message}</span>
                  {(t.count || 1) > 1 && (
                    <span
                      className="px-1.5 py-0.5 text-[10px] border shrink-0"
                      style={{
                        borderColor: 'var(--crimson-signal)',
                        color: 'var(--crimson-signal)',
                        backgroundColor: 'rgba(220,30,38,0.12)',
                      }}
                    >
                      ×{t.count}
                    </span>
                  )}
                </div>
                {t.undoId !== undefined && (
                  <button
                    type="button"
                    onClick={() => undoById(t.undoId!)}
                    className="px-2 py-0.5 border text-[11px] uppercase shrink-0 flex items-center gap-1 cursor-pointer hover:border-[var(--crimson-signal)]"
                    style={{
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--crimson-signal)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <RotateCcw size={11} /> Undo
                  </button>
                )}
              </div>
              <div
                className="h-[2px] bg-[#DC1E26] kryon-toast-bar"
                style={t.undoId !== undefined ? { animationDuration: '5s' } : undefined}
              />
            </div>
          ))}
        </div>
      </BodyPortal>
    </div>
  );
};
