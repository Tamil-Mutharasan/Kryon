import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { kryonAudio } from '../utils/kryonAudio';
import { BodyPortal, KryonLogoMark } from './Primitives';
import type { LedgerItem } from '../types/kryon';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  ledger: LedgerItem[];
  onSelectSku: (skuId: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  ledger,
  onSelectSku,
}) => {
  const [cmdQuery, setCmdQuery] = useState('');

  const cmdMatches = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    return ledger
      .filter((i) => !q || i.id.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [ledger, cmdQuery]);

  if (!open) return null;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 bg-black/70"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl border overflow-hidden kryon-drawer-in"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--hairline-strong)',
            color: 'var(--ink-primary)',
          }}
        >
          <div className="p-3 border-b flex items-center gap-3" style={{ borderColor: 'var(--hairline)' }}>
            <KryonLogoMark className="h-6 w-6" />
            <input
              autoFocus
              value={cmdQuery}
              onChange={(e) => setCmdQuery(e.target.value)}
              placeholder={`Search ${ledger.length} PC hardware SKUs...`}
              className="flex-1 bg-transparent outline-none text-[14px]"
              style={{ color: 'var(--ink-primary)' }}
            />
            <button
              type="button"
              onClick={() => {
                kryonAudio.playClick();
                onClose();
              }}
              className="cursor-pointer"
              aria-label="Close command palette"
            >
              <X size={14} />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto py-1">
            {cmdMatches.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => {
                  kryonAudio.playClick();
                  onSelectSku(i.id);
                  onClose();
                }}
                className="w-full px-4 py-2.5 text-left flex justify-between hover:bg-[rgba(184,17,24,0.12)] cursor-pointer text-[14px]"
              >
                <span>
                  {i.id} — {i.name}
                </span>
                <span className="font-mono-tech text-[12px]" style={{ color: 'var(--ink-muted)' }}>
                  {i.status}
                </span>
              </button>
            ))}
          </div>
          <div
            className="px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px] uppercase"
            style={{
              borderColor: 'var(--hairline)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-muted)',
            }}
          >
            <span>1–5 Tabs · / Search · j/k Move · Enter Inspect</span>
            <span>Space Select · a Approve · f Flag · ⌘Z Undo · ? Help</span>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
};
