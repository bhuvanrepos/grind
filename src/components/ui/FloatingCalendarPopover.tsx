import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Globe,
  Lock,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useCoarseNowMs } from '../../contexts/ClockContext';
import type { ImportantDateEntry } from '../../types/models';
import {
  calculateDaysRemaining,
  formatDaysRemainingLabel,
  formatSecondsReadable,
  toDateKey,
} from '../../utils/time';
import { ObsidianDropdown } from './ObsidianDropdown';
import { ModalDrawer } from './ModalDrawer';
import { MagneticButton } from './MagneticButton';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const ACCENT_STYLES: Record<
  NonNullable<ImportantDateEntry['accent']>,
  { label: string; ring: string; badge: string; star: string }
> = {
  crimson: {
    label: 'Critical Exam / Deadline',
    ring: 'border-accent-crimson/70 bg-accent-crimson/15 shadow-[0_0_14px_rgba(239,68,68,0.35)]',
    badge: 'bg-accent-crimson/20 border-accent-crimson/40 text-red-200',
    star: 'text-accent-crimson fill-accent-crimson',
  },
  amber: {
    label: 'Key Milestone',
    ring: 'border-accent-amber/75 bg-accent-amber/15 shadow-[0_0_14px_rgba(245,158,11,0.35)]',
    badge: 'bg-accent-amber/20 border-accent-amber/45 text-amber-200',
    star: 'text-accent-amber fill-accent-amber',
  },
  cyan: {
    label: 'Deep Focus Target',
    ring: 'border-accent-cyan/70 bg-accent-cyan/15 shadow-[0_0_14px_rgba(0,240,255,0.3)]',
    badge: 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan',
    star: 'text-accent-cyan fill-accent-cyan',
  },
  emerald: {
    label: 'Review / Mock Checkpoint',
    ring: 'border-accent-emerald/70 bg-accent-emerald/15 shadow-[0_0_14px_rgba(16,185,129,0.3)]',
    badge: 'bg-accent-emerald/15 border-accent-emerald/40 text-accent-emerald',
    star: 'text-accent-emerald fill-accent-emerald',
  },
};

function startOfDayMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function computeTargetMarch31(today: Date): Date {
  const m = today.getMonth();
  const y = today.getFullYear();
  if (m > 2) {
    return new Date(y + 1, 2, 31);
  }
  return new Date(y, 2, 31);
}

export function FloatingCalendarPopover({ compact = false }: { compact?: boolean }) {
  const nowMs = useCoarseNowMs();
  const {
    user,
    cycles,
    setActivePage,
    settings,
    universalDates,
    saveImportantDateEntry,
    deleteImportantDateEntry,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const closeTimeoutRef = useRef<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const today = useMemo(() => new Date(nowMs), [Math.floor(nowMs / 60000)]);
  const todayStartMs = useMemo(() => startOfDayMs(today), [today]);
  const targetEnd = useMemo(() => computeTargetMarch31(today), [today]);
  const targetEndMs = useMemo(() => startOfDayMs(targetEnd), [targetEnd]);

  const months = useMemo(() => {
    const list: Array<{ year: number; month: number; label: string }> = [];
    let cur = new Date(today.getFullYear(), today.getMonth(), 1);
    const endMonth = new Date(targetEnd.getFullYear(), targetEnd.getMonth(), 1);
    while (cur <= endMonth) {
      list.push({
        year: cur.getFullYear(),
        month: cur.getMonth(),
        label: cur.toLocaleDateString([], { month: 'short', year: 'numeric' }),
      });
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
    return list;
  }, [today, targetEnd]);

  const [monthIdx, setMonthIdx] = useState(0);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() =>
    toDateKey(Date.now())
  );
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);

  // Important Date Multi-Entry Editor Modal
  const [editorDateKey, setEditorDateKey] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<ImportantDateEntry | null>(null);
  const [impTitle, setImpTitle] = useState('');
  const [impReason, setImpReason] = useState('');
  const [impTiming, setImpTiming] = useState('');
  const [impScope, setImpScope] = useState<'private' | 'universal'>('private');
  const [impAccent, setImpAccent] =
    useState<NonNullable<ImportantDateEntry['accent']>>('amber');

  // Merge legacy single-key map + multi-entry private array + shared universalDates
  const allImportantEntries = useMemo<ImportantDateEntry[]>(() => {
    const byId = new Map<string, ImportantDateEntry>();

    Object.entries(settings.importantDates || {}).forEach(([k, v]) => {
      const id = v.id || `legacy_${k}`;
      byId.set(id, { ...v, id, scope: 'private' });
    });

    (settings.importantDateItems || []).forEach((v, idx) => {
      const id = v.id || `priv_${v.dateKey}_${idx}`;
      byId.set(id, { ...v, id, scope: 'private' });
    });

    universalDates.forEach((v, idx) => {
      const id = v.id || `uni_${v.dateKey}_${idx}`;
      byId.set(id, { ...v, id, scope: 'universal' });
    });

    return Array.from(byId.values()).sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey)
    );
  }, [settings.importantDates, settings.importantDateItems, universalDates]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, ImportantDateEntry[]>();
    allImportantEntries.forEach((entry) => {
      const arr = map.get(entry.dateKey) || [];
      arr.push(entry);
      map.set(entry.dateKey, arr);
    });
    return map;
  }, [allImportantEntries]);

  const upcomingEntries = useMemo(() => {
    return allImportantEntries
      .map((entry) => ({
        entry,
        daysLeft: calculateDaysRemaining(entry.dateKey, nowMs),
      }))
      .filter((x) => x.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [allImportantEntries, nowMs]);

  const importantCount = allImportantEntries.length;
  const nearestImportant = upcomingEntries[0] || null;
  const activeMonth = months[monthIdx] || months[0];

  const daysUntilMar31 = Math.max(
    0,
    Math.ceil((targetEndMs - todayStartMs) / (24 * 60 * 60 * 1000))
  );

  const cyclesByDate = useMemo(() => {
    const map = new Map<string, typeof cycles>();
    for (const c of cycles) {
      const list = map.get(c.dateKey) || [];
      list.push(c);
      map.set(c.dateKey, list);
    }
    return map;
  }, [cycles]);

  const calendarCells = useMemo(() => {
    if (!activeMonth) return [];
    const firstOfMonth = new Date(activeMonth.year, activeMonth.month, 1);
    const daysInMonth = new Date(
      activeMonth.year,
      activeMonth.month + 1,
      0
    ).getDate();

    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const cells: Array<{
      date: Date;
      dateKey: string;
      dayNum: number;
      inCurrentMonth: boolean;
      inWindow: boolean;
    }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(activeMonth.year, activeMonth.month, -i);
      cells.push({
        date: d,
        dateKey: toDateKey(d.getTime()),
        dayNum: d.getDate(),
        inCurrentMonth: false,
        inWindow: false,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(activeMonth.year, activeMonth.month, day);
      const ms = d.getTime();
      const inWindow = ms >= todayStartMs && ms <= targetEndMs;
      cells.push({
        date: d,
        dateKey: toDateKey(ms),
        dayNum: day,
        inCurrentMonth: true,
        inWindow,
      });
    }

    const totalNeeded = cells.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (cells.length < totalNeeded) {
      const d = new Date(activeMonth.year, activeMonth.month + 1, nextDay++);
      cells.push({
        date: d,
        dateKey: toDateKey(d.getTime()),
        dayNum: d.getDate(),
        inCurrentMonth: false,
        inWindow: false,
      });
    }

    return cells;
  }, [activeMonth, todayStartMs, targetEndMs]);

  const inspectedKey = hoveredDateKey || selectedDateKey;
  const inspectedCycles = cyclesByDate.get(inspectedKey) || [];
  const inspectedEntries = entriesByDate.get(inspectedKey) || [];
  const inspectedDaysLeft = calculateDaysRemaining(inspectedKey, nowMs);
  const inspectedTotalSec = inspectedCycles.reduce(
    (sum, c) => sum + c.tasks.reduce((a, t) => a + t.actualSeconds, 0),
    0
  );

  const inspectedDateObj = useMemo(() => {
    const [y, m, d] = inspectedKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [inspectedKey]);

  const cancelClose = () => {
    if (closeTimeoutRef.current) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    if (editorDateKey) return;
    cancelClose();
    setOpen(true);
  };

  const handleMouseLeave = () => {
    if (pinned || editorDateKey) return;
    closeTimeoutRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 200);
  };

  const dismissCalendar = () => {
    cancelClose();
    setPinned(false);
    setOpen(false);
  };

  const openImportantEditor = (
    dateKey: string,
    existing: ImportantDateEntry | null = null
  ) => {
    setSelectedDateKey(dateKey);
    cancelClose();
    setPinned(false);
    setOpen(false);
    setHoveredDateKey(null);

    setEditingEntry(existing);
    setImpTitle(existing?.title || '');
    setImpReason(existing?.reason || '');
    setImpTiming(existing?.timing || '');
    setImpScope(existing?.scope || 'private');
    setImpAccent(existing?.accent || 'amber');
    window.setTimeout(() => {
      setEditorDateKey(dateKey);
    }, 110);
  };

  const closeImportantEditor = (reopenCalendar = true) => {
    setEditorDateKey(null);
    setEditingEntry(null);
    if (reopenCalendar) {
      window.setTimeout(() => {
        setPinned(true);
        setOpen(true);
      }, 130);
    }
  };

  const handleSaveImportantDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorDateKey || !impReason.trim()) return;
    await saveImportantDateEntry({
      id: editingEntry?.id,
      dateKey: editorDateKey,
      title: impTitle.trim() || undefined,
      reason: impReason.trim(),
      timing: impTiming.trim() || undefined,
      accent: impAccent,
      scope: editingEntry ? editingEntry.scope || impScope : impScope,
      updatedAtMs: Date.now(),
    });
    closeImportantEditor(true);
  };

  const handleRemoveImportantDate = async (entry?: ImportantDateEntry) => {
    const target = entry || editingEntry;
    if (!target) return;
    await deleteImportantDateEntry(target);
    if (editorDateKey) {
      closeImportantEditor(true);
    }
  };

  const editorDateReadable = useMemo(() => {
    if (!editorDateKey) return '';
    const [y, m, d] = editorDateKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString([], {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }, [editorDateKey]);

  const todayShort = today.toLocaleDateString([], { month: 'short', day: 'numeric' });

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={() => {
          cancelClose();
          if (open && pinned) {
            dismissCalendar();
          } else {
            setPinned(true);
            setOpen(true);
          }
        }}
        className={`${
          compact ? 'px-2.5 sm:px-3 py-1.5 text-xs' : 'w-full sm:w-auto px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm'
        } justify-center group relative inline-flex items-center gap-1.5 sm:gap-2 rounded-full font-semibold border transition-all duration-200 whitespace-nowrap shrink-0 ${
          open
            ? 'bg-gradient-to-r from-orange-500/20 via-amber-500/15 to-accent-cyan/15 border-amber-400/60 text-white shadow-[0_0_24px_rgba(245,158,11,0.3)]'
            : 'obsidian-glass-elevated border-white/15 hover:border-amber-400/55 text-slate-200 hover:text-white hover:shadow-[0_0_20px_rgba(245,158,11,0.22)]'
        }`}
      >
        <CalendarIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-accent-amber group-hover:scale-110 transition-transform shrink-0" />
        {!compact && <span className="whitespace-nowrap">{todayShort} → Mar 31</span>}
        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/35 text-[10px] font-mono text-amber-200 shrink-0">
          {daysUntilMar31}d
        </span>
        {compact ? (
          importantCount > 0 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-accent-crimson/20 border border-accent-crimson/40 text-[10px] font-mono text-red-200 shrink-0">
              ★ {nearestImportant ? formatDaysRemainingLabel(nearestImportant.daysLeft) : importantCount}
            </span>
          )
        ) : nearestImportant ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-crimson/20 border border-accent-crimson/40 text-[10px] font-mono text-red-100 max-w-[140px] truncate">
            ★ {nearestImportant.entry.title || 'Milestone'} ({formatDaysRemainingLabel(nearestImportant.daysLeft)})
          </span>
        ) : importantCount > 0 ? (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-accent-crimson/20 border border-accent-crimson/40 text-[10px] font-mono text-red-200">
            ★ {importantCount}
          </span>
        ) : null}
      </button>

      <ObsidianDropdown
        open={open}
        onClose={dismissCalendar}
        anchorRef={triggerRef}
        title="Sprint Horizon • Universal & Private Dates"
        widthClass="w-[348px] sm:w-[395px]"
        onMouseEnterPanel={handleMouseEnter}
        onMouseLeavePanel={handleMouseLeave}
      >
        <div className="p-1.5 select-none">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-accent-amber flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                Today → March 31st
              </div>
              <div className="text-sm font-bold text-white mt-0.5">
                {activeMonth?.label}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={monthIdx === 0}
                onClick={() => setMonthIdx((i) => Math.max(0, i - 1))}
                aria-label="Previous month"
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={monthIdx >= months.length - 1}
                onClick={() =>
                  setMonthIdx((i) => Math.min(months.length - 1, i + 1))
                }
                aria-label="Next month"
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Upcoming Important Days Countdown Strip */}
          {upcomingEntries.length > 0 && (
            <div className="mt-2.5 mb-1.5 rounded-xl bg-white/[0.04] border border-white/10 p-2 space-y-1.5 max-h-28 overflow-y-auto">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 px-1">
                Upcoming Important Days ({upcomingEntries.length})
              </div>
              {upcomingEntries.map(({ entry, daysLeft }) => (
                <button
                  key={entry.id || entry.dateKey}
                  type="button"
                  onClick={() => setSelectedDateKey(entry.dateKey)}
                  className="w-full text-left px-2 py-1 rounded-lg bg-black/40 hover:bg-white/[0.08] flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {entry.scope === 'universal' ? (
                      <Globe className="w-3 h-3 text-accent-cyan shrink-0" />
                    ) : (
                      <Lock className="w-3 h-3 text-accent-amber shrink-0" />
                    )}
                    <span className="text-[11px] font-semibold text-white truncate">
                      {entry.title || entry.reason}
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-accent-crimson/20 text-[10px] font-mono text-red-200 shrink-0">
                    {formatDaysRemainingLabel(daysLeft)}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-4 gap-1.5 my-2.5">
            {months.map((m, i) => (
              <button
                key={m.label}
                type="button"
                onClick={() => setMonthIdx(i)}
                className={`py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  i === monthIdx
                    ? 'bg-orange-500/25 border-orange-400/60 text-orange-200'
                    : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {m.label.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 mb-1">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="text-center text-[10px] font-mono text-slate-500 py-1"
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell) => {
              const isSelected = selectedDateKey === cell.dateKey;
              const isToday = cell.dateKey === toDateKey(todayStartMs);
              const isMar31 = cell.dateKey === toDateKey(targetEndMs);
              const hasCycles = (cyclesByDate.get(cell.dateKey)?.length || 0) > 0;
              const dayEntries = entriesByDate.get(cell.dateKey) || [];
              const primaryEntry = dayEntries[0];
              const impStyle = primaryEntry
                ? ACCENT_STYLES[primaryEntry.accent || 'amber']
                : null;

              if (!cell.inWindow || !cell.inCurrentMonth) {
                return (
                  <div
                    key={cell.dateKey}
                    className="h-9 rounded-xl bg-white/[0.015] border border-white/[0.03] flex items-center justify-center text-xs font-mono text-slate-600 opacity-30 pointer-events-none"
                  >
                    {cell.dayNum}
                  </div>
                );
              }

              return (
                <motion.button
                  key={cell.dateKey}
                  type="button"
                  title="Click to inspect • Double-click to add Private or Universal event"
                  onMouseEnter={() => setHoveredDateKey(cell.dateKey)}
                  onMouseLeave={() => setHoveredDateKey(null)}
                  onClick={() => {
                    setSelectedDateKey(cell.dateKey);
                    setPinned(true);
                  }}
                  onDoubleClick={() => openImportantEditor(cell.dateKey, null)}
                  whileHover={{ scale: 1.09, y: -1 }}
                  whileTap={{ scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  className={`relative h-9 rounded-xl text-xs font-mono font-semibold border flex flex-col items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-gradient-to-br from-orange-500 to-amber-600 border-orange-300/80 text-white shadow-[0_0_18px_rgba(249,115,22,0.55)]'
                      : impStyle
                        ? `${impStyle.ring} text-white`
                        : 'bg-white/[0.05] border-white/10 text-slate-200 hover:bg-orange-400/25 hover:border-orange-400/75 hover:text-orange-100 hover:shadow-[0_0_14px_rgba(251,146,60,0.35)]'
                  }`}
                >
                  {dayEntries.length > 0 && (
                    <span className="absolute top-0.5 right-0.5 flex items-center">
                      <Star
                        className={`w-2.5 h-2.5 ${
                          isSelected ? 'text-white fill-white' : impStyle?.star
                        }`}
                      />
                    </span>
                  )}
                  <span>{cell.dayNum}</span>
                  {(hasCycles || isToday || isMar31) && (
                    <span
                      className={`w-1 h-1 rounded-full mt-0.5 ${
                        isSelected
                          ? 'bg-white'
                          : isMar31
                            ? 'bg-accent-crimson'
                            : isToday
                              ? 'bg-accent-cyan'
                              : 'bg-accent-emerald'
                      }`}
                    />
                  )}
                </motion.button>
              );
            })}
          </div>

          {/* Inspected Date Important Events List (Supports Multiple Private & Universal Events) */}
          <AnimatePresence>
            {inspectedEntries.length > 0 && (
              <motion.div
                key={inspectedKey}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.16 }}
                className="mt-3 space-y-2 max-h-44 overflow-y-auto"
              >
                {inspectedEntries.map((entry) => {
                  const canModify =
                    entry.scope !== 'universal' ||
                    entry.createdByUid === user?.uid;
                  return (
                    <div
                      key={entry.id || entry.dateKey}
                      className="rounded-2xl bg-white/[0.05] border border-white/15 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                              ACCENT_STYLES[entry.accent || 'amber'].badge
                            }`}
                          >
                            {entry.scope === 'universal' ? (
                              <Globe className="w-2.5 h-2.5" />
                            ) : (
                              <Lock className="w-2.5 h-2.5" />
                            )}
                            {entry.scope === 'universal' ? 'UNIVERSAL' : 'PRIVATE'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-amber-200">
                            {formatDaysRemainingLabel(inspectedDaysLeft)}
                          </span>
                        </div>

                        {canModify && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openImportantEditor(inspectedKey, entry)}
                              aria-label="Edit event"
                              className="p-1 rounded text-slate-400 hover:text-white"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveImportantDate(entry)}
                              aria-label="Remove event"
                              className="p-1 rounded text-slate-400 hover:text-accent-crimson"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {entry.title && (
                        <div className="text-xs font-bold text-white">
                          {entry.title}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {entry.reason}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>{entry.timing || ''}</span>
                        {entry.scope === 'universal' && entry.createdByUsername && (
                          <span>By @{entry.createdByUsername}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Footer: Inspected Date Actions */}
          <div className="mt-3 pt-2.5 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {inspectedDateObj.toLocaleDateString([], {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Clock className="w-3 h-3" />
                    {formatDaysRemainingLabel(inspectedDaysLeft)}
                  </span>
                  {inspectedCycles.length > 0 && (
                    <span className="text-accent-cyan font-mono">
                      • {formatSecondsReadable(inspectedTotalSec)} logged
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openImportantEditor(selectedDateKey, null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[11px] font-semibold text-amber-200"
                >
                  <Plus className="w-3 h-3" />
                  Add Date
                </button>
                {inspectedCycles.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      dismissCalendar();
                      setActivePage('analytics');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/35 text-[11px] font-semibold text-accent-cyan"
                  >
                    Analytics
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMonthIdx(0);
                      setSelectedDateKey(toDateKey(todayStartMs));
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-300"
                  >
                    Today
                  </button>
                )}
              </div>
            </div>

            <div className="text-[10px] font-mono text-slate-500 text-center">
              Double-click any date to add Universal or Private milestones
            </div>
          </div>
        </div>
      </ObsidianDropdown>

      {/* Double-Click / + Add Important Date Modal (Universal vs Private + Multiple Events) */}
      <ModalDrawer
        open={Boolean(editorDateKey)}
        onClose={() => closeImportantEditor(true)}
        title={editingEntry ? 'Edit Important Date' : 'Mark Important Date'}
        subtitle={editorDateReadable}
        icon={<Star className="w-5 h-5 text-accent-amber fill-accent-amber" />}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSaveImportantDate(e)} className="space-y-4">
          {!editingEntry && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                Visibility Scope
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImpScope('private')}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all ${
                    impScope === 'private'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                      : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Private (Only Me)
                </button>
                <button
                  type="button"
                  onClick={() => setImpScope('universal')}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all ${
                    impScope === 'universal'
                      ? 'bg-accent-cyan/20 border-accent-cyan text-white'
                      : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Universal (All Users)
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Title / Milestone Label *
            </label>
            <input
              required
              type="text"
              value={impTitle}
              onChange={(e) => setImpTitle(e.target.value)}
              placeholder="e.g., GATE CS Exam / Full-Stack Mock Interview"
              className="w-full rounded-2xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-amber/70"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Why Is This Date Important? *
            </label>
            <textarea
              required
              rows={3}
              value={impReason}
              onChange={(e) => setImpReason(e.target.value)}
              placeholder="Describe why this date matters, key deliverables, or preparation checkpoints..."
              className="w-full rounded-2xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-amber/70"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Timing on This Date (Optional)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={impTiming}
                onChange={(e) => setImpTiming(e.target.value)}
                placeholder="e.g., 09:30 AM – 12:30 PM"
                className="flex-1 rounded-2xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/70"
              />
              <input
                type="time"
                aria-label="Pick time"
                onChange={(e) => {
                  if (e.target.value) setImpTiming(e.target.value);
                }}
                className="rounded-2xl bg-black/50 border border-white/15 px-2.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-accent-cyan/70"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Highlight Color
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                Object.keys(ACCENT_STYLES) as Array<
                  NonNullable<ImportantDateEntry['accent']>
                >
              ).map((key) => {
                const active = impAccent === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setImpAccent(key)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-semibold border flex items-center gap-2 transition-all ${
                      active
                        ? `${ACCENT_STYLES[key].badge} scale-[1.02]`
                        : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${ACCENT_STYLES[key].star}`} />
                    <span className="truncate">{ACCENT_STYLES[key].label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
            {editingEntry ? (
              <button
                type="button"
                onClick={() => void handleRemoveImportantDate(editingEntry)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-crimson hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Marker
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <MagneticButton
                variant="ghost"
                className="rounded-full"
                onClick={() => closeImportantEditor(true)}
              >
                Cancel
              </MagneticButton>
              <MagneticButton type="submit" variant="amber" className="rounded-full">
                <Star className="w-4 h-4" />
                Save Date
              </MagneticButton>
            </div>
          </div>
        </form>
      </ModalDrawer>
    </div>
  );
}
