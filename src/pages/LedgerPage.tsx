import { useMemo, useState, useCallback, useEffect, memo } from 'react';
import { Download, History, Plus, Search, X } from 'lucide-react';
import { LedgerInspector } from '../components/LedgerInspector';
import { BodyPortal, StatusBadge } from '../components/Primitives';
import { useKryon } from '../context/KryonContext';
import {
  BOM_CHILDREN,
  BOM_PARENTS,
  HARDWARE_CATEGORIES,
  L4_CAPEX_THRESHOLD_USD,
  STATUS_OPTIONS,
} from '../data/mockData';
import { fmtNum, fmtUsd, utcNow } from '../utils/format';
import { kryonAudio } from '../utils/kryonAudio';
import type { HardwareCategory, LedgerItem, OrderStatus } from '../types/kryon';

type SavedViewId = 'NONE' | 'CRITICAL_WATCH' | 'OVER_100K' | 'BOM_BOTTLENECKS';

interface LedgerRowProps {
  item: LedgerItem;
  isSel: boolean;
  isCursor: boolean;
  isChecked: boolean;
  compact: boolean;
  signalRed: boolean;
  onSelect: (id: string) => void;
  onToggleCheck: (id: string) => void;
}

const LedgerRow: React.FC<LedgerRowProps> = memo(
  ({ item, isSel, isCursor, isChecked, compact, signalRed, onSelect, onToggleCheck }) => {
    const ratio = Math.min(100, Math.round((item.stock / Math.max(1, item.reorderPoint)) * 100));
    const py = compact ? 'py-1.5' : 'py-3.5';
    const barColor =
      ratio < 65
        ? 'var(--crimson-signal)'
        : ratio < 100
        ? 'var(--accent-ochre)'
        : 'var(--accent-emerald)';
    return (
      <tr
        onClick={() => onSelect(item.id)}
        className="border-b cursor-pointer transition-colors hover:bg-[var(--bg-elevated)]"
        style={{
          borderColor: signalRed ? 'var(--hairline-strong)' : 'var(--hairline)',
          backgroundColor: isSel
            ? 'rgba(184,17,24,0.16)'
            : isCursor
            ? 'rgba(220,30,38,0.08)'
            : signalRed
            ? 'var(--bg-surface)'
            : undefined,
          boxShadow: isCursor ? 'inset 2px 0 0 #DC1E26' : undefined,
          color: 'var(--ink-primary)',
        }}
      >
        <td className={`${py} pl-3 pr-2`} onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggleCheck(item.id)}
            className="accent-[var(--crimson-signal)]"
          />
        </td>
        <td
          className={`${py} px-4 font-mono-tech text-[14px] font-medium whitespace-nowrap`}
          style={{ color: isSel || isCursor ? 'var(--crimson-signal)' : 'var(--ink-primary)' }}
        >
          {item.id}
        </td>
        <td className={`${py} px-4`}>
          <div className="text-[15px] font-medium whitespace-nowrap">{item.name}</div>
          <div className="flex items-center gap-2 text-[12px] font-mono-tech" style={{ color: 'var(--ink-muted)' }}>
            <span>{item.category}</span>
            {BOM_CHILDREN[item.id]?.length ? (
              <span
                className="px-1.5 py-0 border text-[10px]"
                style={{
                  borderColor: 'var(--accent-ochre)',
                  color: 'var(--accent-ochre)',
                  backgroundColor: 'rgba(212,138,39,0.1)',
                }}
              >
                BLK {BOM_CHILDREN[item.id].length}
              </span>
            ) : null}
            {BOM_PARENTS[item.id]?.length ? (
              <span
                className="px-1.5 py-0 border text-[10px]"
                style={{
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink-secondary)',
                }}
              >
                DEP {BOM_PARENTS[item.id].length}
              </span>
            ) : null}
          </div>
        </td>
        <td className={`${py} px-4 whitespace-nowrap`}>
          <div className="text-[15px]">{item.supplier}</div>
          <div className="text-[12px] font-mono-tech" style={{ color: 'var(--ink-muted)' }}>
            {item.origin} · HUB: {item.shipFromHub}
          </div>
        </td>
        <td className={`${py} px-4 font-mono-tech text-[14px] whitespace-nowrap`}>
          <div className="flex justify-between w-36 mb-1">
            <span>
              {fmtNum(item.stock)} <span style={{ color: 'var(--ink-muted)' }}>/ {fmtNum(item.reorderPoint)}</span>
            </span>
            <span className="text-[12px]" style={{ color: barColor }}>
              {ratio}%
            </span>
          </div>
          <div className="w-36 h-1.5 bg-[var(--hairline)]">
            <div className="h-full" style={{ width: `${ratio}%`, backgroundColor: barColor }} />
          </div>
        </td>
        <td className={`${py} px-4 font-mono-tech text-[14px] text-right whitespace-nowrap`}>
          <div>{fmtUsd(item.batchQty * item.unitCost)}</div>
          <div className="text-[12px]" style={{ color: 'var(--ink-muted)' }}>
            {fmtUsd(item.unitCost, 2)} × {fmtNum(item.batchQty)}
          </div>
        </td>
        <td className={`${py} px-4 font-mono-tech text-[14px] text-center whitespace-nowrap`}>
          <div>
            {item.leadTimeDays}d{' '}
            <span
              className="text-[12px]"
              style={{
                color: item.ltVariance.startsWith('+')
                  ? 'var(--accent-ochre)'
                  : 'var(--accent-emerald)',
              }}
            >
              ({item.ltVariance})
            </span>
          </div>
          <div
            className="text-[12px]"
            style={{ color: item.riskScore >= 80 ? 'var(--crimson-signal)' : 'var(--ink-muted)' }}
          >
            RISK {item.riskScore}
          </div>
        </td>
        <td className={`${py} px-4 min-w-[175px]`}>
          <div className="flex justify-center items-center">
            <StatusBadge status={item.status} />
          </div>
        </td>
      </tr>
    );
  }
);

export const LedgerPage: React.FC = () => {
  const {
    ledger,
    suppliers,
    api,
    selectedSkuId,
    setSelectedSkuId,
    selectedStatuses,
    setSelectedStatuses,
    supplierFilter,
    setSupplierFilter,
    filterMode,
    handleOrderAction,
    handleAdvancePoStage,
    handleSetSplitPct,
    handleAdjustStock,
    handleBulkAction,
    handleCreateRequisition,
    rowDensity,
    setRowDensity,
    setAuditLogOpen,
    addToast,
  } = useKryon();

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'riskScore' | 'batchTotal' | 'leadTime'>('riskScore');
  const [selectedCategories, setSelectedCategories] = useState<HardwareCategory[]>([]);
  const [savedView, setSavedView] = useState<SavedViewId>('NONE');
  const [cursorIdx, setCursorIdx] = useState<number>(0);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [reqOpen, setReqOpen] = useState(false);

  const toggleCategory = useCallback((cat: HardwareCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  }, []);

  const toggleStatus = useCallback(
    (st: OrderStatus) => {
      setSelectedStatuses((prev) =>
        prev.includes(st) ? prev.filter((s) => s !== st) : [...prev, st]
      );
    },
    [setSelectedStatuses]
  );

  const catStats = useMemo(
    () =>
      HARDWARE_CATEGORIES.map((cat) => {
        const items = ledger.filter((i) => i.category === cat);
        const avgRatio = items.length
          ? Math.round(items.reduce((s, i) => s + (i.stock / Math.max(1, i.safetyStock)) * 100, 0) / items.length)
          : 100;
        return { cat, ratio: Math.min(180, avgRatio) };
      }),
    [ledger]
  );

  const filtered = useMemo(
    () =>
      ledger
        .filter((item) => {
          if (savedView === 'CRITICAL_WATCH' && item.status !== 'Critical') return false;
          if (
            savedView === 'OVER_100K' &&
            !(
              item.batchQty * item.unitCost >= 100_000 &&
              (item.status === 'Critical' ||
                item.status === 'Restock Alert' ||
                item.status === 'Pending Approval')
            )
          ) {
            return false;
          }
          if (savedView === 'BOM_BOTTLENECKS' && !(BOM_CHILDREN[item.id]?.length > 0)) return false;
          if (selectedStatuses.length > 0 && !selectedStatuses.includes(item.status)) return false;
          if (selectedCategories.length > 0 && !selectedCategories.includes(item.category))
            return false;
          if (supplierFilter && item.supplier !== supplierFilter) return false;
          if (!search.trim()) return true;
          const q = search.toLowerCase();
          return (
            item.id.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q) ||
            item.supplier.toLowerCase().includes(q)
          );
        })
        .sort((a, b) =>
          savedView === 'CRITICAL_WATCH'
            ? b.riskScore - a.riskScore
            : sortBy === 'riskScore'
            ? b.riskScore - a.riskScore
            : sortBy === 'batchTotal'
            ? b.batchQty * b.unitCost - a.batchQty * a.unitCost
            : b.leadTimeDays - a.leadTimeDays
        ),
    [ledger, savedView, selectedStatuses, selectedCategories, supplierFilter, search, sortBy]
  );

  const selectedItem = useMemo(
    () => ledger.find((i) => i.id === selectedSkuId) || null,
    [ledger, selectedSkuId]
  );

  const toggleCheck = useCallback(
    (id: string) =>
      setCheckedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])),
    []
  );

  useEffect(() => {
    setCursorIdx((idx) => Math.max(0, Math.min(idx, Math.max(0, filtered.length - 1))));
  }, [filtered.length]);

  // Keyboard-first triage: j/k cursor, Enter inspect, Space select, a approve (L4-aware), f flag
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || reqOpen) return;
      const el = e.target as HTMLElement | null;
      if (el) {
        const tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return;
      }
      if (filtered.length === 0) return;
      const cur = filtered[Math.min(cursorIdx, filtered.length - 1)];
      if (!cur) return;

      if (e.key === 'j') {
        e.preventDefault();
        setCursorIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'k') {
        e.preventDefault();
        setCursorIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setSelectedSkuId(cur.id);
      } else if (e.key === ' ') {
        e.preventDefault();
        toggleCheck(cur.id);
      } else if (e.key === 'a') {
        e.preventDefault();
        const st = cur.poLifecycle || 'NONE';
        if (st === 'MATCHED_3WAY') return;
        if (st === 'ISSUED' || st === 'IN_TRANSIT' || st === 'GRN_RECEIVED') {
          setSelectedSkuId(cur.id);
          addToast(`${cur.id} already issued — advance stage inside inspector.`);
        } else if (cur.batchQty * cur.unitCost >= L4_CAPEX_THRESHOLD_USD) {
          setSelectedSkuId(cur.id);
          kryonAudio.playAlert();
          addToast(`${cur.id} requires L4 Gate review (≥ $250K).`);
        } else {
          void handleOrderAction(cur.id, 'APPROVE_PO', cur.batchQty);
        }
      } else if (e.key === 'f') {
        e.preventDefault();
        void handleOrderAction(cur.id, 'FLAG_AUDIT', cur.batchQty);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtered, cursorIdx, reqOpen, setSelectedSkuId, toggleCheck, handleOrderAction, addToast]);

  const exportLedgerBackend = (fmt: 'csv' | 'json') => {
    void api
      .downloadExport('ledger', fmt)
      .then((name) => addToast(`Downloaded ${name}`))
      .catch((err) => addToast(err instanceof Error ? err.message : 'Export failed'));
  };

  return (
    <div className="space-y-7 pb-24">
      <div
        className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b"
        style={{ borderColor: 'var(--hairline)' }}
      >
        <div className="space-y-2.5 max-w-2xl">
          <span
            className="font-mono-tech text-[12px] uppercase tracking-[0.16em] block"
            style={{ color: 'var(--ink-muted)' }}
          >
            HARDWARE VAULT &amp; COMPONENT FORENSICS ({ledger.length} SKUs)
          </span>
          <h1
            className="font-editorial font-semibold tracking-[-0.025em] leading-[0.95]"
            style={{ fontSize: 'clamp(2.4rem, 3.8vw, 3.6rem)' }}
          >
            <span>Procurement </span>
            <span style={{ color: 'var(--crimson-primary)' }}>Ledger</span>
          </h1>
          <p className="text-[14px]" style={{ color: 'var(--ink-secondary)' }}>
            Multi-select category &amp; status governance across {ledger.length} flagship PC hardware SKUs with live batch overrides and ship-from hub tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              kryonAudio.playClick();
              setAuditLogOpen(true);
            }}
            className="px-4 py-2.5 border font-mono-tech text-[12px] uppercase flex items-center gap-1.5 hover:border-[var(--crimson-signal)] cursor-pointer"
            style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
          >
            <History size={14} /> Audit Log
          </button>
          <button
            type="button"
            onClick={() => setReqOpen(true)}
            className="px-4 py-2.5 font-mono-tech text-[12px] uppercase text-[#F2EFE9] flex items-center gap-2 cursor-pointer"
            style={{ backgroundColor: 'var(--crimson-primary)' }}
          >
            <Plus size={15} /> New Requisition
          </button>
          <button
            type="button"
            onClick={() => exportLedgerBackend('csv')}
            className="px-4 py-2.5 border font-mono-tech text-[12px] uppercase flex items-center gap-1.5 hover:border-[var(--crimson-signal)] cursor-pointer"
            style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Download size={14} /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportLedgerBackend('json')}
            className="px-4 py-2.5 border font-mono-tech text-[12px] uppercase flex items-center gap-1.5 hover:border-[var(--crimson-signal)] cursor-pointer"
            style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Download size={14} /> JSON
          </button>
        </div>
      </div>

      <div
        className="border p-4 sm:p-5 space-y-4"
        style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-surface)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="font-mono-tech text-[12px] uppercase tracking-[0.14em]"
              style={{ color: 'var(--ink-muted)' }}
            >
              MULTI-SELECT HARDWARE CATEGORY DEPTH (CLICK MULTIPLE)
            </span>
            {selectedCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                className="px-2 py-0.5 border font-mono-tech text-[11px] uppercase cursor-pointer flex items-center gap-1"
                style={{
                  borderColor: 'var(--crimson-signal)',
                  color: 'var(--crimson-signal)',
                  backgroundColor: 'rgba(220,30,38,0.1)',
                }}
              >
                {cat} <X size={11} />
              </button>
            ))}
            {selectedCategories.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategories([])}
                className="px-2 py-0.5 font-mono-tech text-[11px] uppercase underline cursor-pointer"
                style={{ color: 'var(--ink-secondary)' }}
              >
                CLEAR ALL
              </button>
            )}
          </div>
          <span className="font-mono-tech text-[12px]" style={{ color: 'var(--accent-ochre)' }}>
            --- 100% SAFETY FLOOR DATUM
          </span>
        </div>

        <div className="relative pt-4 pb-6 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-11 gap-3 items-end">
          <div
            className="hidden xl:block absolute inset-x-0 pointer-events-none border-t border-dashed"
            style={{
              bottom: 'calc(24px + (100 / 180) * 125px)',
              borderColor: 'var(--accent-ochre)',
            }}
          />
          {catStats.map((st) => {
            const isDeficit = st.ratio < 100;
            const isSelected = selectedCategories.includes(st.cat);
            const barColor = isDeficit
              ? 'var(--crimson-signal)'
              : st.ratio < 130
              ? 'var(--accent-ochre)'
              : 'var(--accent-emerald)';
            const barH = Math.max(12, Math.round((st.ratio / 180) * 125));
            return (
              <button
                key={st.cat}
                type="button"
                onClick={() => toggleCategory(st.cat)}
                className="relative flex flex-col justify-end items-center cursor-pointer group min-w-0"
              >
                <span
                  className="font-mono-tech text-[11px] mb-1"
                  style={{ color: isDeficit ? 'var(--crimson-signal)' : 'var(--ink-secondary)' }}
                >
                  {st.ratio}%
                </span>
                <div
                  className="w-full max-w-[44px] h-[125px] flex items-end justify-center relative border"
                  style={{
                    borderColor: isSelected ? 'var(--crimson-signal)' : 'transparent',
                    backgroundColor: isSelected ? 'rgba(220,30,38,0.14)' : 'var(--hairline)',
                  }}
                >
                  <div
                    className="w-full transition-all duration-300"
                    style={{
                      height: barH,
                      backgroundColor: barColor,
                      opacity: selectedCategories.length === 0 || isSelected ? 0.92 : 0.35,
                    }}
                  />
                </div>
                <span
                  className="font-mono-tech text-[10px] sm:text-[11px] mt-1.5 tracking-wide truncate max-w-full"
                  style={{
                    color: isSelected ? 'var(--crimson-signal)' : 'var(--ink-muted)',
                    fontWeight: isSelected ? 700 : 400,
                  }}
                >
                  {st.cat}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--ink-muted)' }}
          />
          <input
            id="kryon-ledger-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search RTX 5090, DDR5, GDDR7, Ryzen, supplier... (press /)"
            className="w-full pl-10 pr-4 py-2.5 text-[15px] border outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          />
        </div>
        <div className="flex items-center gap-3">
          {supplierFilter && (
            <button
              type="button"
              onClick={() => setSupplierFilter(null)}
              className="px-3 py-2 border font-mono-tech text-[12px] flex items-center gap-2 cursor-pointer"
              style={{ borderColor: 'var(--crimson-signal)', color: 'var(--crimson-signal)' }}
            >
              {supplierFilter} <X size={13} />
            </button>
          )}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'riskScore' | 'batchTotal' | 'leadTime')}
            className="px-3 py-2.5 font-mono-tech text-[13px] border outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--hairline-strong)',
              color: 'var(--ink-primary)',
            }}
          >
            <option value="riskScore">Sort: Priority Risk</option>
            <option value="batchTotal">Sort: Batch Total ($)</option>
            <option value="leadTime">Sort: Lead Time (Days)</option>
          </select>
        </div>
      </div>

      {/* Saved Views & Row Density Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px] uppercase">
          <span style={{ color: 'var(--ink-muted)' }}>Saved Views:</span>
          {(
            [
              { id: 'CRITICAL_WATCH', label: 'Critical Watch' },
              { id: 'OVER_100K', label: '>$100K Pending' },
              { id: 'BOM_BOTTLENECKS', label: 'BOM Bottlenecks' },
            ] as const
          ).map((v) => {
            const active = savedView === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  kryonAudio.playClick();
                  setSavedView(active ? 'NONE' : v.id);
                }}
                className="px-3 py-1 border cursor-pointer"
                style={{
                  borderColor: active ? 'var(--accent-ochre)' : 'var(--hairline-strong)',
                  backgroundColor: active ? 'rgba(212,138,39,0.16)' : 'var(--bg-surface)',
                  color: active ? 'var(--accent-ochre)' : 'var(--ink-secondary)',
                }}
              >
                {v.label}
              </button>
            );
          })}
        </div>
        <div className="flex border font-mono-tech text-[11px] uppercase" style={{ borderColor: 'var(--hairline-strong)' }}>
          {(['comfortable', 'compact'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                kryonAudio.playClick();
                setRowDensity(d);
              }}
              className="px-2.5 py-1 cursor-pointer"
              style={{
                backgroundColor: rowDensity === d ? 'var(--crimson-primary)' : 'var(--bg-surface)',
                color: rowDensity === d ? '#F2EFE9' : 'var(--ink-secondary)',
              }}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedStatuses([])}
          className="px-3.5 py-1.5 font-mono-tech text-[12px] uppercase border cursor-pointer"
          style={{
            backgroundColor: selectedStatuses.length === 0 ? 'var(--crimson-primary)' : 'var(--bg-surface)',
            borderColor: selectedStatuses.length === 0 ? 'var(--crimson-primary)' : 'var(--hairline-strong)',
            color: selectedStatuses.length === 0 ? '#F2EFE9' : 'var(--ink-secondary)',
          }}
        >
          ALL ({ledger.length})
        </button>
        {STATUS_OPTIONS.map((st) => {
          const active = selectedStatuses.includes(st);
          return (
            <button
              key={st}
              type="button"
              onClick={() => toggleStatus(st)}
              className="px-3.5 py-1.5 font-mono-tech text-[12px] uppercase border cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--crimson-primary)' : 'var(--bg-surface)',
                borderColor: active ? 'var(--crimson-primary)' : 'var(--hairline-strong)',
                color: active ? '#F2EFE9' : 'var(--ink-secondary)',
              }}
            >
              {st}
            </button>
          );
        })}
      </div>

      <div
        className="w-full overflow-x-auto border"
        style={{
          borderColor: 'var(--hairline-strong)',
          backgroundColor: filterMode === 'SIGNAL_RED' ? 'var(--bg-surface)' : undefined,
        }}
      >
        <table className="w-full text-left border-collapse min-w-[1140px]">
          <thead
            style={{
              backgroundColor: filterMode === 'SIGNAL_RED' ? 'var(--bg-elevated)' : undefined,
            }}
          >
            <tr
              className="border-b font-mono-tech text-[12px] uppercase tracking-[0.1em] whitespace-nowrap"
              style={{ borderColor: 'var(--hairline-strong)', color: 'var(--ink-muted)' }}
            >
              <th className="py-3.5 pl-3 pr-2 w-10">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && checkedIds.length === filtered.length}
                  onChange={(e) => setCheckedIds(e.target.checked ? filtered.map((i) => i.id) : [])}
                  className="accent-[var(--crimson-signal)]"
                />
              </th>
              <th className="py-3.5 px-4">SKU ID</th>
              <th className="py-3.5 px-4">PC Component</th>
              <th className="py-3.5 px-4">Supplier &amp; Origin</th>
              <th className="py-3.5 px-4">Stock / Reorder Pt</th>
              <th className="py-3.5 px-4 text-right">Batch Total</th>
              <th className="py-3.5 px-4 text-center">Lead Time &amp; Risk</th>
              <th className="py-3.5 px-4 text-center min-w-[175px]">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item, idx) => (
              <LedgerRow
                key={item.id}
                item={item}
                isSel={selectedSkuId === item.id}
                isCursor={idx === cursorIdx}
                isChecked={checkedIds.includes(item.id)}
                compact={rowDensity === 'compact'}
                signalRed={filterMode === 'SIGNAL_RED'}
                onSelect={(id) => {
                  setCursorIdx(idx);
                  setSelectedSkuId(id);
                }}
                onToggleCheck={toggleCheck}
              />
            ))}
          </tbody>
        </table>
      </div>

      {checkedIds.length > 0 && (
        <BodyPortal>
          <div
            className="fixed inset-x-3 sm:inset-x-auto sm:left-5 bottom-4 sm:bottom-5 z-[60] border px-4 sm:px-5 py-3 flex flex-wrap items-center gap-2.5 sm:gap-4 max-w-[calc(100vw-1.5rem)] kryon-drawer-in"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--crimson-signal)',
              boxShadow: 'var(--shadow-panel)',
              color: 'var(--ink-primary)',
            }}
          >
            <span className="font-mono-tech text-[13px]">{checkedIds.length} selected</span>
            <button
              type="button"
              onClick={() => {
                handleBulkAction(checkedIds, 'APPROVE_PO');
                setCheckedIds([]);
              }}
              className="px-3.5 py-1.5 font-mono-tech text-[12px] uppercase text-[#F2EFE9] cursor-pointer"
              style={{ backgroundColor: 'var(--crimson-primary)' }}
            >
              Approve Selected
            </button>
            <button
              type="button"
              onClick={() => {
                handleBulkAction(checkedIds, 'FLAG_AUDIT');
                setCheckedIds([]);
              }}
              className="px-3.5 py-1.5 font-mono-tech text-[12px] uppercase border cursor-pointer"
              style={{ borderColor: 'var(--hairline-strong)' }}
            >
              Flag Selected
            </button>
            <button
              type="button"
              onClick={() => setCheckedIds([])}
              className="font-mono-tech text-[12px] cursor-pointer"
            >
              Clear
            </button>
          </div>
        </BodyPortal>
      )}

      {reqOpen && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70"
            onClick={() => setReqOpen(false)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const comp = (form.elements.namedItem('comp') as HTMLInputElement).value.trim();
                const cat = (form.elements.namedItem('cat') as HTMLSelectElement).value as HardwareCategory;
                const sup = (form.elements.namedItem('sup') as HTMLSelectElement).value;
                const stock = Math.max(1, Number((form.elements.namedItem('stock') as HTMLInputElement).value) || 40);
                const reorderPoint = Math.max(10, Number((form.elements.namedItem('reorderPt') as HTMLInputElement).value) || 120);
                const batchQty = Math.max(10, Number((form.elements.namedItem('batchQty') as HTMLInputElement).value) || 160);
                const unitCost = Math.max(1, Number((form.elements.namedItem('cost') as HTMLInputElement).value) || 1499);
                if (!comp) return;
                handleCreateRequisition({
                  id: `KRY-${Math.floor(1000 + Math.random() * 8999)}-RQ`,
                  name: comp,
                  category: cat,
                  supplier: sup,
                  origin: 'Austin, US',
                  shipFromHub: 'AUS',
                  stock,
                  reorderPoint,
                  safetyStock: Math.round(reorderPoint * 0.7),
                  batchQty,
                  unitCost,
                  leadTimeDays: 14,
                  ltVariance: '+0.6d',
                  riskScore: stock < reorderPoint * 0.65 ? 82 : 52,
                  status: 'Pending Approval',
                  reliability: 96.4,
                  burnRate14d: Array.from({ length: 14 }, (_, i) => stock + (13 - i) * 5),
                  rationale: 'Manual purchase requisition submitted for review.',
                  auditHistory: [{ ts: utcNow(), msg: 'Requisition submitted by OP-04.' }],
                });
                setReqOpen(false);
              }}
              className="w-full max-w-md border p-6 space-y-4 kryon-drawer-in"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--hairline-strong)',
                borderTop: '2px solid var(--crimson-signal)',
                color: 'var(--ink-primary)',
              }}
            >
              <div className="flex justify-between items-center">
                <h3 className="font-editorial text-3xl font-medium">New Hardware Requisition</h3>
                <button type="button" onClick={() => setReqOpen(false)} className="p-1 cursor-pointer" aria-label="Close modal">
                  <X size={16} />
                </button>
              </div>
              <input
                name="comp"
                required
                placeholder="e.g., RTX 5090 Ti 32GB Reference"
                className="w-full px-3.5 py-2.5 border text-[14px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--hairline-strong)',
                  color: 'var(--ink-primary)',
                }}
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  name="cat"
                  className="px-3 py-2.5 border text-[13px] font-mono-tech outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  {HARDWARE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  name="sup"
                  className="px-3 py-2.5 border text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--hairline-strong)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3 font-mono-tech text-[13px]">
                <label className="space-y-1">
                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>STOCK</span>
                  <input
                    name="stock"
                    type="number"
                    defaultValue="40"
                    className="w-full px-3 py-2 border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>REORDER PT</span>
                  <input
                    name="reorderPt"
                    type="number"
                    defaultValue="120"
                    className="w-full px-3 py-2 border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>BATCH QTY</span>
                  <input
                    name="batchQty"
                    type="number"
                    defaultValue="160"
                    className="w-full px-3 py-2 border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>UNIT COST ($)</span>
                  <input
                    name="cost"
                    type="number"
                    defaultValue="1499"
                    className="w-full px-3 py-2 border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--hairline-strong)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-3 font-mono-tech text-[12px] uppercase text-[#F2EFE9] cursor-pointer"
                style={{ backgroundColor: 'var(--crimson-primary)' }}
              >
                Submit to Ledger
              </button>
            </form>
          </div>
        </BodyPortal>
      )}

      {selectedItem && (
        <LedgerInspector
          item={selectedItem}
          allLedger={ledger}
          onClose={() => setSelectedSkuId(null)}
          onSelectSku={setSelectedSkuId}
          onAction={handleOrderAction}
          onAdvancePoStage={handleAdvancePoStage}
          onSetSplitPct={handleSetSplitPct}
          onAdjustStock={(skuId, nextStock) => void handleAdjustStock(skuId, nextStock)}
        />
      )}
    </div>
  );
};
