import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'framer-motion';
import {
  AlertOctagon,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Flame,
  GripVertical,
  Pause,
  Play,
  Plus,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useNowMs } from '../contexts/ClockContext';
import { useToast } from '../contexts/ToastContext';
import {
  buildGeminiPrefillUrl,
  buildGeminiReadyPrompt,
  copyMarkdownToClipboard,
  downloadMarkdownFile,
} from '../services/geminiExport';
import { compileCycleMarkdownReport } from '../utils/markdown';
import type { CycleTask, TaskCategory } from '../types/models';
import { NeonAuroraTimerClock } from '../components/ui/NeonAuroraTimerClock';
import { FloatingCalendarPopover } from '../components/ui/FloatingCalendarPopover';
import { ObsidianDropdown } from '../components/ui/ObsidianDropdown';
import { DurationTimerPicker } from '../components/ui/DurationTimerPicker';
import { StreakModal } from '../components/ui/StreakModal';
import { TiltCard } from '../components/ui/TiltCard';
import { MagneticButton } from '../components/ui/MagneticButton';
import { ModalDrawer } from '../components/ui/ModalDrawer';
import {
  formatCompactTimerSpan,
  formatDateTimeReadable,
  formatDurationHMS,
  formatMinutesReadable,
  formatSecondsReadable,
  formatTimestampShort,
  getTaskTargetSeconds,
  TWENTY_FOUR_HOURS_MS,
} from '../utils/time';

const CATEGORY_BADGE: Record<TaskCategory, string> = {
  GATE: 'bg-accent-indigo/20 text-indigo-300 border-indigo-400/30',
  Jobs: 'bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30',
  'GATE + Jobs': 'bg-purple-500/20 text-purple-300 border-purple-400/30',
  Review: 'bg-accent-emerald/15 text-accent-emerald border-accent-emerald/30',
};

const EMERGENCY_PRESETS = [
  { id: 'health', label: '🤒 Health / Sudden Fever' },
  { id: 'family', label: '🏡 Urgent Family Commitment' },
  { id: 'fatigue', label: '🔋 Severe Fatigue / Burnout' },
  { id: 'outage', label: '⚡ Power / Internet Outage' },
  { id: 'academic', label: '🎓 Urgent College / Exam Duty' },
  { id: 'travel', label: '✈️ Emergency Travel' },
];

function SortableTaskRow({
  id,
  className,
  children,
}: {
  id: string;
  className: string;
  children: (onGripPointerDown: (e: React.PointerEvent) => void) => React.ReactNode;
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={dragControls}
      className={className}
    >
      {children((e) => dragControls.start(e))}
    </Reorder.Item>
  );
}

export function CommandCenterPage() {
  const nowMs = useNowMs();
  const {
    activeCycle,
    cycles,
    sessions,
    reports,
    settings,
    templates,
    setActivePage,
    startNewCycle,
    applyTemplateToActiveCycle,
    addTaskToActiveCycle,
    updateActiveCycleTask,
    addExtraTimeToTask,
    deleteActiveCycleTask,
    reorderActiveCycleTasks,
    startOrResumeTask,
    pauseActiveTask,
    completeTask,
    triggerEmergencyStop,
    streakSummary,
  } = useApp();
  const { pushToast } = useToast();

  const [dismissedPrevGeminiDock, setDismissedPrevGeminiDock] = useState(false);
  const [streakOpen, setStreakOpen] = useState(false);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[0]?.id || ''
  );
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const templateBtnRef = React.useRef<HTMLButtonElement>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<CycleTask | null>(null);
  const [taskName, setTaskName] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCat, setTaskCat] = useState<TaskCategory>('GATE');
  const [taskPlannedSeconds, setTaskPlannedSeconds] = useState(3600);

  const [extraTimeTask, setExtraTimeTask] = useState<CycleTask | null>(null);
  const [extraSeconds, setExtraSeconds] = useState(900);

  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emergencyMode, setEmergencyMode] = useState<string>('');
  const [emergencyReason, setEmergencyReason] = useState('');
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<CycleTask | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const lastFinishedCycle = useMemo(
    () =>
      cycles.find(
        (c) => c.status === 'COMPLETED' || c.status === 'EMERGENCY_STOPPED'
      ) || null,
    [cycles]
  );

  const lastFinishedReport = useMemo(() => {
    if (!lastFinishedCycle) return null;
    const found = reports.find((r) => r.cycleId === lastFinishedCycle.id);
    if (found) return found;
    return {
      id: lastFinishedCycle.id,
      uid: lastFinishedCycle.uid,
      cycleId: lastFinishedCycle.id,
      cycleLabel: lastFinishedCycle.label,
      cycleStartedAtMs: lastFinishedCycle.startedAtMs,
      cycleEndsAtMs: lastFinishedCycle.endsAtMs,
      cycleStatus: lastFinishedCycle.status,
      taskEntries: [],
      overallWins: '',
      overallBlockers: '',
      nextCycleFocus: '',
      markdownContent: compileCycleMarkdownReport({
        cycle: lastFinishedCycle,
        sessions,
      }),
      locked: true,
      exportedToGemini: false,
      updatedAtMs: lastFinishedCycle.updatedAtMs,
    };
  }, [lastFinishedCycle, reports, sessions]);

  const hasPreviousCycle = useMemo(
    () => cycles.some((c) => c.id !== activeCycle?.id),
    [cycles, activeCycle]
  );

  const cycleMetrics = useMemo(() => {
    if (!activeCycle) {
    return {
      remainingSeconds: 24 * 3600,
      elapsedProgress: 0,
      plannedMinutes: 0,
      loggedSeconds: 0,
      completedCount: 0,
      qualityPct: 0,
      stabilityBuckets: Array.from({ length: 12 }, (_, i) => ({
        label: `+${i * 2}h`,
        seconds: 0,
        minutes: 0,
        ratio: 0.12,
      })),
      peakBucketLabel: 'Ready',
      stabilityScore: 0,
    };
    }

    const elapsedMs = Math.max(0, nowMs - activeCycle.startedAtMs);
    const remainingMs = Math.max(0, activeCycle.endsAtMs - nowMs);
    const plannedMinutes = activeCycle.tasks.reduce(
      (acc, t) => acc + t.plannedMinutes,
      0
    );
    const loggedSeconds = activeCycle.tasks.reduce((acc, t) => {
      const liveDelta =
        t.status === 'ACTIVE' && t.startedAtMs
          ? Math.max(0, Math.floor((nowMs - t.startedAtMs) / 1000))
          : 0;
      return acc + t.actualSeconds + liveDelta;
    }, 0);
    const completedCount = activeCycle.tasks.filter(
      (t) => t.status === 'COMPLETED'
    ).length;

    const qualityPct =
      plannedMinutes > 0
        ? Math.min(100, Math.round((loggedSeconds / (plannedMinutes * 60)) * 100))
        : 0;

    // 12 x 2-hour buckets (in seconds) for Focus Stability vertical pill bars
    const bucketSecs = new Array<number>(12).fill(0);
    const cycleSessions = sessions.filter((s) => s.cycleId === activeCycle.id);

    for (const s of cycleSessions) {
      const sEnd = Math.max(s.startTimeMs, s.endTimeMs ?? nowMs);
      const midMs = (s.startTimeMs + sEnd) / 2;
      const offsetHrs = Math.max(0, (midMs - activeCycle.startedAtMs) / 3600000);
      const bucketIdx = Math.min(11, Math.floor(offsetHrs / 2));
      bucketSecs[bucketIdx] += Math.max(0, (sEnd - s.startTimeMs) / 1000);
    }

    const maxBucketSec = Math.max(60, ...bucketSecs);
    let peakIdx = 0;
    bucketSecs.forEach((sec, i) => {
      if (sec > bucketSecs[peakIdx]) peakIdx = i;
    });

    const peakTimeMs = activeCycle.startedAtMs + peakIdx * 2 * 3600 * 1000;
    const peakBucketLabel =
      bucketSecs[peakIdx] > 0 ? formatTimestampShort(peakTimeMs) : 'Standby';

    const stabilityBuckets = bucketSecs.map((sec, i) => ({
      label: `+${i * 2}h`,
      seconds: Math.round(sec),
      minutes: Number((sec / 60).toFixed(1)),
      ratio: sec > 0 ? Math.max(0.22, Math.min(1, sec / maxBucketSec)) : 0.12,
    }));

    const activeBuckets = bucketSecs.filter((sec) => sec > 0).length;
    const stabilityScore =
      loggedSeconds > 0
        ? Math.min(
            100,
            Math.round(
              (loggedSeconds / Math.max(60, plannedMinutes * 60)) * 70 +
                activeBuckets * 6
            )
          )
        : 0;

    return {
      remainingSeconds: Math.floor(remainingMs / 1000),
      elapsedProgress: Math.min(1, elapsedMs / TWENTY_FOUR_HOURS_MS),
      plannedMinutes,
      loggedSeconds,
      completedCount,
      qualityPct,
      stabilityBuckets,
      peakBucketLabel,
      stabilityScore,
    };
  }, [activeCycle, sessions, nowMs]);

  const sortedTasks = useMemo(() => {
    if (!activeCycle) return [];
    return [...activeCycle.tasks].sort((a, b) => a.priority - b.priority);
  }, [activeCycle]);

  const cycleTimelineSessions = useMemo(() => {
    if (!activeCycle) return [];
    return sessions
      .filter((s) => s.cycleId === activeCycle.id)
      .sort((a, b) => a.startTimeMs - b.startTimeMs);
  }, [activeCycle, sessions]);

  const openAddModal = () => {
    setEditingTask(null);
    setTaskName('');
    setTaskDesc('');
    setTaskCat('GATE');
    setTaskPlannedSeconds(3600);
    setTaskModalOpen(true);
  };

  const openEditModal = (task: CycleTask) => {
    setEditingTask(task);
    setTaskName(task.name);
    setTaskDesc(task.description || '');
    setTaskCat(task.category);
    setTaskPlannedSeconds(getTaskTargetSeconds(task));
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskName.trim()) return;
    const safeSecs = Math.max(10, Math.round(taskPlannedSeconds));
    const totalMinutes = Math.max(1, Math.round(safeSecs / 60));
    if (editingTask) {
      await updateActiveCycleTask(editingTask.id, {
        name: taskName.trim(),
        description: taskDesc.trim(),
        category: taskCat,
        plannedMinutes: totalMinutes,
        plannedSeconds: safeSecs,
      });
    } else {
      await addTaskToActiveCycle({
        name: taskName.trim(),
        description: taskDesc.trim(),
        category: taskCat,
        plannedMinutes: totalMinutes,
        plannedSeconds: safeSecs,
      });
    }
    setTaskModalOpen(false);
  };

  const handleAddExtraTimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraTimeTask || extraSeconds < 10) return;
    await addExtraTimeToTask(extraTimeTask.id, extraSeconds);
    setExtraTimeTask(null);
  };

  const handleEmergencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalReason =
      emergencyMode === 'other'
        ? emergencyReason.trim()
        : emergencyMode
          ? EMERGENCY_PRESETS.find((p) => p.id === emergencyMode)?.label ||
            emergencyReason.trim()
          : emergencyReason.trim();
    if (!finalReason) return;
    await triggerEmergencyStop(finalReason);
    setEmergencyMode('');
    setEmergencyReason('');
    setEmergencyOpen(false);
  };

  return (
    <div className="space-y-7 sm:space-y-6">
      {/* Hero Header Strip (Adapted from Reference Image 1) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400 font-medium flex items-center gap-2">
            <span>Your 24-hour cycle</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 text-[10px] font-mono text-accent-cyan">
              <ShieldCheck className="w-3 h-3" />
              Firebase Timestamp Synced
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white mt-0.5">
            Stay Locked In Today
          </h1>
        </div>

        {/* Center Floating Status Capsule (Reference Image 1) */}
        {activeCycle && (
          <div className="obsidian-glass rounded-2xl px-4 py-2.5 flex items-center gap-3 self-start xl:self-center border border-white/10">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-700/70 to-slate-900 border border-white/15 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-accent-amber" />
            </div>
            <div>
              <div className="text-xs font-semibold text-white">
                {activeCycle.tasks.some((t) => t.status === 'ACTIVE' && t.startedAtMs)
                  ? `${
                      activeCycle.tasks.filter(
                        (t) => t.status === 'ACTIVE' && t.startedAtMs
                      ).length
                    } Task(s) Running Live!`
                  : 'Keep it going!'}
              </div>
              <div className="text-[11px] text-slate-400">
                {cycleMetrics.completedCount}/{activeCycle.tasks.length} tasks completed •{' '}
                <span className="font-mono text-accent-cyan">
                  {formatDurationHMS(cycleMetrics.remainingSeconds)}
                </span>{' '}
                left
              </div>
            </div>
          </div>
        )}

        {/* Right Action Pills — Clean Responsive Layout Across Mobile & Desktop */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full xl:w-auto">
          {/* Animated Duolingo-Inspired Fire Streak Button */}
          <motion.button
            type="button"
            onClick={() => setStreakOpen(true)}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            className={`col-span-2 sm:col-span-1 justify-center inline-flex items-center gap-2 px-4 py-2.5 rounded-full border transition-all text-xs sm:text-sm font-bold shadow-lg ${
              streakSummary.activeToday
                ? 'bg-gradient-to-r from-orange-500/25 via-amber-500/20 to-pink-500/20 border-orange-400/65 text-amber-100 shadow-[0_0_24px_rgba(249,115,22,0.28)]'
                : 'obsidian-glass-elevated border-white/15 hover:border-orange-400/50 text-slate-200'
            }`}
          >
            <motion.span
              animate={{ scale: [1, 1.18, 1], rotate: [-4, 4, -4] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              className="inline-flex"
            >
              <Flame
                className={`w-4 h-4 ${
                  streakSummary.currentStreak > 0
                    ? 'text-orange-400 fill-orange-400 drop-shadow-[0_0_8px_rgba(251,146,60,0.9)]'
                    : 'text-slate-400'
                }`}
              />
            </motion.span>
            <span className="tabular-nums">{streakSummary.currentStreak}d Streak</span>
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/35 text-[10px] font-mono text-accent-cyan">
              <Snowflake className="w-2.5 h-2.5" />
              {streakSummary.freezesRemainingThisMonth}/3
            </span>
          </motion.button>

          <div className="col-span-2 sm:col-span-1">
            <FloatingCalendarPopover />
          </div>

          {activeCycle && (
            <MagneticButton
              variant="cyan"
              className="rounded-full px-4 sm:px-5 w-full sm:w-auto justify-center"
              onClick={openAddModal}
            >
              <Plus className="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" />
              Add Task
            </MagneticButton>
          )}

          <div className="relative">
            <button
              ref={templateBtnRef}
              type="button"
              onClick={() => setTemplateMenuOpen((o) => !o)}
              className="w-full sm:w-auto justify-center obsidian-glass-elevated hover:border-accent-amber/50 hover:shadow-[0_0_20px_rgba(245,158,11,0.2)] rounded-full px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5 sm:gap-2 transition-all"
            >
              <Zap className="w-4 h-4 text-accent-amber shrink-0" />
              <span className="truncate">Templates</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0 ${
                  templateMenuOpen ? 'rotate-180 text-accent-amber' : ''
                }`}
              />
            </button>

            <ObsidianDropdown
              open={templateMenuOpen}
              onClose={() => setTemplateMenuOpen(false)}
              anchorRef={templateBtnRef}
              title="Template Switcher • Drag to Move"
              widthClass="w-80"
            >
              <div className="space-y-1">
                <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest text-slate-400">
                  Load Into Active / New Cycle
                </div>
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setSelectedTemplateId(tpl.id);
                      setTemplateMenuOpen(false);
                      void applyTemplateToActiveCycle(tpl.id);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/10 border border-transparent hover:border-white/10 transition-all"
                  >
                    <div className="text-xs font-semibold text-white flex items-center justify-between gap-2">
                      <span className="truncate">{tpl.name}</span>
                      {tpl.isGlobalDefault && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-amber/20 text-accent-amber shrink-0">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {tpl.tasks.length} tasks •{' '}
                      {formatMinutesReadable(
                        tpl.tasks.reduce((a, t) => a + t.plannedMinutes, 0)
                      )}
                    </div>
                  </button>
                ))}
                {hasPreviousCycle && (
                  <button
                    type="button"
                    onClick={() => {
                      setTemplateMenuOpen(false);
                      void applyTemplateToActiveCycle('yesterday');
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-accent-cyan/15 border-t border-white/10 transition-colors flex items-center gap-2 text-xs font-semibold text-accent-cyan"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Same as Yesterday (Clone Last Cycle)
                  </button>
                )}
              </div>
            </ObsidianDropdown>
          </div>

          {activeCycle && (
            <MagneticButton
              variant="crimson"
              className="rounded-full col-span-2 sm:col-span-1 w-full sm:w-auto justify-center"
              onClick={() => setEmergencyOpen(true)}
            >
              <AlertOctagon className="w-4 h-4" />
              Not Today
            </MagneticButton>
          )}
        </div>
      </div>

      {/* Standby Welcome State (User-controlled Start after 24h completion or Emergency Stop) */}
      {!activeCycle ? (
        <div className="space-y-4">
          {/* Floating Hover Prompt to Submit Previous 24h Markdown to Gemini Before Starting Next Cycle */}
          <AnimatePresence>
            {lastFinishedCycle && lastFinishedReport && !dismissedPrevGeminiDock && (
              <motion.div
                initial={{ opacity: 0, y: -14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.97 }}
                whileHover={{ y: -2 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="obsidian-glass-elevated specular-border rounded-2xl p-4 sm:p-5 border border-accent-emerald/45 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_24px_rgba(16,185,129,0.2)] flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-accent-emerald/20 border border-accent-emerald/45 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5 text-accent-emerald" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-2">
                      <span>Previous 24h Cycle Report Ready for Gemini</span>
                      <span className="px-2 py-0.5 rounded-full bg-accent-emerald/15 border border-accent-emerald/35 text-[10px] font-mono text-accent-emerald">
                        {lastFinishedCycle.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Click <strong className="text-white">Copy .md &amp; Open Gemini</strong> below to copy your full task-by-task Markdown report and launch Gemini Chat so you can paste (`Ctrl+V`) before starting your new 24h cycle.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <MagneticButton
                    variant="emerald"
                    className="rounded-full text-xs px-4 py-2"
                    onClick={async () => {
                      const readyPrompt = buildGeminiReadyPrompt(lastFinishedReport);
                      await copyMarkdownToClipboard(readyPrompt);
                      window.open(
                        buildGeminiPrefillUrl(
                          settings.geminiChatUrl || 'https://gemini.google.com/app',
                          readyPrompt
                        ),
                        '_blank',
                        'noopener,noreferrer'
                      );
                      pushToast({
                        type: 'success',
                        title: 'Previous Day .md Copied & Gemini Opened!',
                        description:
                          'Press Ctrl+V (or Paste) inside the Gemini chat box to submit your report.',
                      });
                    }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Copy .md &amp; Open Gemini
                  </MagneticButton>
                  <button
                    type="button"
                    onClick={() =>
                      downloadMarkdownFile(
                        `cycle-report-${lastFinishedCycle.dateKey}.md`,
                        lastFinishedReport.markdownContent
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .md
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePage('analytics')}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300"
                  >
                    Reports
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedPrevGeminiDock(true)}
                    aria-label="Dismiss Gemini export prompt"
                    className="p-1.5 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <TiltCard className="p-8 sm:p-11 text-center spotlight-amber">
          <div className="max-w-2xl mx-auto">
            {lastFinishedCycle && (
              <div className="mb-6 inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-full bg-black/50 border border-white/15 text-xs shadow-lg">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold ${
                    lastFinishedCycle.status === 'COMPLETED'
                      ? 'bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/40'
                      : 'bg-accent-crimson/20 text-red-200 border border-accent-crimson/40'
                  }`}
                >
                  {lastFinishedCycle.status === 'COMPLETED'
                    ? 'PREVIOUS 24H CYCLE COMPLETED'
                    : 'PREVIOUS CYCLE EMERGENCY STOPPED'}
                </span>
                <span className="text-slate-300">
                  {lastFinishedCycle.label} • Logged{' '}
                  <strong className="text-white font-mono">
                    {formatSecondsReadable(
                      lastFinishedCycle.tasks.reduce(
                        (a, t) => a + t.actualSeconds,
                        0
                      )
                    )}
                  </strong>
                </span>
              </div>
            )}

            <NeonAuroraTimerClock
              remainingSeconds={24 * 3600}
              progress={0}
              status="IDLE"
              isTaskRunning={false}
              hideIdleStartButton
            />

            <h2 className="font-display text-2xl sm:text-4xl font-bold text-white mt-6 tracking-tight">
              Ready When You Are —{' '}
              <span className="bg-gradient-to-r from-amber-300 via-orange-300 to-cyan-300 bg-clip-text text-transparent">
                Lock In Your Next 24 Hours
              </span>
            </h2>
            <p className="text-sm sm:text-base text-slate-300 mt-2.5 leading-relaxed max-w-xl mx-auto">
              Your 24-hour clock only starts on your command. Choose your sprint template below and launch when ready.
            </p>

            {/* Template Selector Pills for Next Cycle */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {templates.map((tpl) => {
                const chosen = (selectedTemplateId || templates[0]?.id) === tpl.id;
                const totalMin = tpl.tasks.reduce((a, t) => a + t.plannedMinutes, 0);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={`px-4 py-2 rounded-full text-xs font-semibold border transition-all flex items-center gap-2 ${
                      chosen
                        ? 'bg-gradient-to-r from-amber-500/25 to-orange-500/20 border-amber-400/80 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.32),inset_0_1px_0_rgba(255,255,255,0.2)]'
                        : 'bg-white/[0.06] border-white/15 text-slate-200 hover:text-white hover:border-white/35 hover:bg-white/[0.1]'
                    }`}
                  >
                    <span>
                      {tpl.isGlobalDefault ? '★ Default 10h Sprint' : tpl.name}
                    </span>
                    <span className="text-[10px] font-mono opacity-80">
                      ({tpl.tasks.length} tasks • {formatMinutesReadable(totalMin)})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <MagneticButton
                variant="amber"
                className="w-full sm:w-auto px-8 py-3.5 rounded-full text-sm tracking-wide"
                onClick={() =>
                  void startNewCycle(selectedTemplateId || templates[0]?.id)
                }
              >
                <Play className="w-4 h-4 fill-current" />
                Start 24h Cycle Now
              </MagneticButton>
              {hasPreviousCycle && (
                <MagneticButton
                  variant="cyan"
                  className="w-full sm:w-auto px-6 py-3.5 rounded-full"
                  onClick={() => void startNewCycle('yesterday')}
                >
                  <RotateCcw className="w-4 h-4" />
                  Same as Yesterday
                </MagneticButton>
              )}
            </div>
          </div>
          </TiltCard>
        </div>
      ) : (
        <>
          {/* 3-Card Spatial Spotlight Bento Row (Adapted directly from Reference Images 1 & 2) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Bento 1: Deep Work Time Spotlight */}
            <TiltCard
              glowColor="rgba(245, 158, 11, 0.2)"
              className="lg:col-span-3 p-6 spotlight-amber flex flex-col justify-between min-h-[240px]"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-sm font-medium text-slate-200">
                    Deep Work Time
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Target: {formatMinutesReadable(cycleMetrics.plannedMinutes)}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-full bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.45)]">
                  <Clock className="w-4 h-4 text-white" />
                </div>
              </div>

              <div className="mt-6">
                <div className="flex items-center gap-2 mb-1">
                  {activeCycle.tasks.some((t) => t.status === 'ACTIVE' && t.startedAtMs) ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/35 text-[10px] font-mono text-accent-cyan">
                      <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan animate-ping" />
                      {activeCycle.tasks.filter(
                        (t) => t.status === 'ACTIVE' && t.startedAtMs
                      ).length > 1
                        ? `${
                            activeCycle.tasks.filter(
                              (t) => t.status === 'ACTIVE' && t.startedAtMs
                            ).length
                          } LIVE TIMERS`
                        : 'LIVE TRACKING'}
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Total Logged
                    </span>
                  )}
                </div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-white tracking-tight tabular-nums">
                  {formatDurationHMS(cycleMetrics.loggedSeconds)}
                </div>
                <div className="text-xs text-slate-300 mt-2 flex items-center justify-between">
                  <span>{formatSecondsReadable(cycleMetrics.loggedSeconds)} logged</span>
                  <span className="font-mono text-accent-amber">
                    Started {formatTimestampShort(activeCycle.startedAtMs)}
                  </span>
                </div>
              </div>
            </TiltCard>

            {/* Bento 2: Neon Aurora 24h Master Timer Clock (Reference Image 3) */}
            <TiltCard
              glowColor="rgba(0, 240, 255, 0.22)"
              className="lg:col-span-4 p-5 spotlight-warm-horizon flex flex-col justify-between min-h-[260px]"
            >
              <div className="flex items-center justify-between mb-2">
                <div>
                  <span className="text-sm font-medium text-white flex items-center gap-2">
                    24h Master Clock
                    {activeCycle.tasks.some((t) => t.status === 'ACTIVE' && t.startedAtMs) && (
                      <span className="w-2 h-2 rounded-full bg-accent-cyan animate-ping" />
                    )}
                  </span>
                  <div className="text-[11px] text-amber-200/80">
                    Ends {formatDateTimeReadable(activeCycle.endsAtMs)}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-black/45 border border-white/15 text-xs font-mono font-bold text-white">
                  {cycleMetrics.qualityPct}% Pace
                </span>
              </div>

              <div className="my-auto">
                <NeonAuroraTimerClock
                  remainingSeconds={cycleMetrics.remainingSeconds}
                  progress={cycleMetrics.elapsedProgress}
                  status={activeCycle.status}
                  isTaskRunning={activeCycle.tasks.some(
                    (t) => t.status === 'ACTIVE' && t.startedAtMs
                  )}
                />
              </div>
            </TiltCard>

            {/* Bento 3: Focus Stability Glowing Vertical Bar Columns (Reference Image 1) */}
            <TiltCard
              glowColor="rgba(245, 158, 11, 0.16)"
              className="lg:col-span-5 p-6 spotlight-cyan flex flex-col justify-between min-h-[240px]"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm font-medium text-white">
                    Focus Stability (24h Buckets)
                  </span>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Live distribution across 2-hour cycle blocks
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-slate-200">
                  Score: {cycleMetrics.stabilityScore}
                </span>
              </div>

              {/* Vertical Glowing Columns + Peak Pill */}
              <div className="relative mt-6 pt-6 flex items-end justify-between gap-1.5 sm:gap-2.5 h-36">
                {/* Dashed baseline */}
                <div className="absolute left-0 right-0 bottom-12 border-t border-dashed border-white/15 pointer-events-none" />

                {/* Floating Peak Pill */}
                <div className="absolute left-2 top-0 z-10 px-3 py-1 rounded-full bg-white text-[#07090F] text-[11px] font-bold shadow-lg flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  Peak: {cycleMetrics.peakBucketLabel}
                </div>

                {cycleMetrics.stabilityBuckets.map((bucket) => {
                  const hasData = bucket.seconds > 0;
                  return (
                    <div
                      key={bucket.label}
                      title={`${bucket.label} into 24h cycle: ${formatSecondsReadable(
                        bucket.seconds
                      )} logged`}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
                    >
                      <motion.div
                        initial={{ height: '14%' }}
                        animate={{ height: `${Math.round(bucket.ratio * 100)}%` }}
                        transition={{ type: 'spring', stiffness: 220, damping: 24 }}
                        className={`w-full max-w-[20px] rounded-t-lg rounded-b-sm transition-all ${
                          hasData
                            ? 'bg-gradient-to-t from-accent-amber via-amber-400/70 to-slate-400/30 shadow-[0_6px_18px_rgba(245,158,11,0.45)]'
                            : 'bg-gradient-to-t from-slate-700/50 to-slate-800/20'
                        }`}
                      />
                      <span className="text-[9px] font-mono text-slate-500 group-hover:text-slate-200">
                        {bucket.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </TiltCard>
          </div>

          {/* Active Execution Queue */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-white">
                  Active Execution Queue
                </h2>
                <p className="text-xs text-slate-400">
                  Drag to reprioritize • Template:{' '}
                  <span className="text-slate-200">
                    {activeCycle.templateNameUsed || 'Custom'}
                  </span>
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {cycleMetrics.completedCount} of {activeCycle.tasks.length} Completed
              </span>
            </div>

            {sortedTasks.length === 0 ? (
              <TiltCard className="p-8 text-center text-sm text-slate-400">
                No tasks in this cycle yet. Click &ldquo;+ Add Task&rdquo; or load a preset from Customize / Templates.
              </TiltCard>
            ) : (
              <Reorder.Group
                axis="y"
                values={sortedTasks.map((t) => t.id)}
                onReorder={(newOrder) => void reorderActiveCycleTasks(newOrder)}
                className="space-y-4 sm:space-y-3"
              >
                {sortedTasks.map((task) => {
                  const isRunning = task.status === 'ACTIVE' && task.startedAtMs;
                  const plannedSeconds = getTaskTargetSeconds(task);
                  const rawLive =
                    task.actualSeconds +
                    (isRunning && task.startedAtMs
                      ? Math.max(0, Math.floor((nowMs - task.startedAtMs) / 1000))
                      : 0);
                  const liveSeconds =
                    plannedSeconds > 0 ? Math.min(plannedSeconds, rawLive) : rawLive;
                  const targetReached =
                    plannedSeconds > 0 && liveSeconds >= plannedSeconds;
                  const taskPct =
                    plannedSeconds > 0
                      ? Math.min(100, Math.round((liveSeconds / plannedSeconds) * 100))
                      : 0;

                  return (
                    <SortableTaskRow
                      key={task.id}
                      id={task.id}
                      className={`obsidian-glass specular-border rounded-2xl p-4 sm:p-5 transition-all duration-200 hover:border-accent-cyan/45 hover:bg-white/[0.04] hover:shadow-[0_14px_34px_rgba(0,0,0,0.6),0_0_22px_rgba(0,240,255,0.12)] ${
                        isRunning
                          ? 'border-accent-cyan/50 shadow-glow-cyan spotlight-cyan'
                          : task.status === 'COMPLETED'
                            ? 'border-accent-emerald/35 opacity-90'
                            : ''
                      }`}
                    >
                      {(onGripPointerDown) => (
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            onPointerDown={onGripPointerDown}
                            style={{ touchAction: 'none' }}
                            title="Drag handle to reorder"
                            className="mt-1 p-1 -ml-1 rounded cursor-grab active:cursor-grabbing text-slate-500 hover:text-slate-300 shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-white/10 text-slate-200">
                                P{task.priority}
                              </span>
                              <span
                                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                                  CATEGORY_BADGE[task.category]
                                }`}
                              >
                                {task.category}
                              </span>
                              <span
                                className={`text-[11px] font-mono px-2 py-0.5 rounded-md ${
                                  isRunning
                                    ? 'bg-accent-cyan/20 text-accent-cyan'
                                    : task.status === 'COMPLETED'
                                      ? 'bg-accent-emerald/20 text-accent-emerald'
                                      : targetReached
                                        ? 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                                        : task.status === 'PAUSED'
                                          ? 'bg-accent-amber/15 text-accent-amber'
                                          : 'bg-white/5 text-slate-400'
                                }`}
                              >
                                {targetReached && task.status !== 'COMPLETED'
                                  ? 'TARGET REACHED • PAUSED'
                                  : task.status}
                              </span>
                            </div>

                            <h3 className="text-base font-semibold text-white mt-1.5">
                              {task.name}
                            </h3>
                            {task.description && (
                              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                                {task.description}
                              </p>
                            )}

                            <div className="mt-3 flex items-center gap-3">
                              <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    task.status === 'COMPLETED'
                                      ? 'bg-accent-emerald'
                                      : isRunning
                                        ? 'bg-accent-cyan'
                                        : 'bg-accent-amber'
                                  }`}
                                  style={{ width: `${taskPct}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                                {taskPct}%
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-white/10">
                          <div className="text-left lg:text-right mr-1">
                            <div
                              className={`font-mono text-lg font-bold tabular-nums ${
                                isRunning ? 'text-accent-cyan' : 'text-white'
                              }`}
                            >
                              {formatDurationHMS(liveSeconds)}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center lg:justify-end gap-1">
                              <Clock className="w-3 h-3" />
                              Plan: {formatCompactTimerSpan(plannedSeconds)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setExtraSeconds(900);
                                setExtraTimeTask(task);
                              }}
                              title="Add extra planned timer to this task"
                              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-full bg-white/[0.06] hover:bg-accent-amber/20 border border-white/15 hover:border-accent-amber/60 text-amber-200 transition-colors"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              <span>+ Extra</span>
                            </button>

                            {task.status === 'COMPLETED' ? (
                              <MagneticButton
                                variant="cyan"
                                className="px-3.5 py-2 text-xs rounded-full"
                                onClick={() => void startOrResumeTask(task.id)}
                              >
                                <Play className="w-3.5 h-3.5" />
                                Continue
                              </MagneticButton>
                            ) : (
                              <>
                                {isRunning ? (
                                  <MagneticButton
                                    variant="amber"
                                    className="px-3.5 py-2 text-xs rounded-full"
                                    onClick={() => void pauseActiveTask(undefined, task.id)}
                                  >
                                    <Pause className="w-3.5 h-3.5" />
                                    Pause
                                  </MagneticButton>
                                ) : targetReached ? (
                                  <MagneticButton
                                    variant="amber"
                                    className="px-3.5 py-2 text-xs rounded-full"
                                    onClick={() => {
                                      setExtraSeconds(900);
                                      setExtraTimeTask(task);
                                    }}
                                  >
                                    <PlusCircle className="w-3.5 h-3.5" />
                                    Add Extra Time
                                  </MagneticButton>
                                ) : (
                                  <MagneticButton
                                    variant="cyan"
                                    className="px-3.5 py-2 text-xs rounded-full"
                                    onClick={() => void startOrResumeTask(task.id)}
                                  >
                                    <Play className="w-3.5 h-3.5" />
                                    {task.status === 'PAUSED' ? 'Continue' : 'Start'}
                                  </MagneticButton>
                                )}

                                <MagneticButton
                                  variant="emerald"
                                  className="px-3.5 py-2 text-xs rounded-full"
                                  onClick={() => void completeTask(task.id)}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Complete
                                </MagneticButton>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              aria-label="Edit task"
                              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTask(task)}
                              aria-label="Delete task"
                              className="p-2 rounded-lg text-slate-400 hover:text-accent-crimson hover:bg-white/10 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                      )}
                    </SortableTaskRow>
                  );
                })}
              </Reorder.Group>
            )}
          </div>

          {/* Horizontal Daily Timeline Strip (Adapted directly from Reference Image 1) */}
          <TiltCard className="p-5 sm:p-6" disableTilt>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-3">
                <h2 className="text-base font-bold text-white">Daily Timeline</h2>
                <span className="text-xs text-slate-400">
                  {cycleTimelineSessions.length} logged session block(s)
                </span>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {formatTimestampShort(activeCycle.startedAtMs)} →{' '}
                {formatTimestampShort(activeCycle.endsAtMs)}
              </span>
            </div>

            <div className="flex justify-between text-[10px] font-mono text-slate-500 mb-3 px-1">
              {[0, 4, 8, 12, 16, 20, 24].map((h) => (
                <span key={h}>{h === 0 ? '0h (Start)' : h === 24 ? '24h (End)' : `+${h}h`}</span>
              ))}
            </div>

            {cycleTimelineSessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-slate-500">
                Press Start on any task above to plot live timeline pills here.
              </div>
            ) : (
              <div className="space-y-2">
                {cycleTimelineSessions.slice(-6).map((sess) => {
                  const sEnd = sess.endTimeMs ?? nowMs;
                  const leftPct = Math.max(
                    0,
                    Math.min(
                      85,
                      ((sess.startTimeMs - activeCycle.startedAtMs) /
                        TWENTY_FOUR_HOURS_MS) *
                        100
                    )
                  );
                  return (
                    <div
                      key={sess.id}
                      className="relative h-10 rounded-xl bg-white/[0.02] border border-white/[0.05] flex items-center"
                    >
                      <div
                        style={{ marginLeft: `${leftPct}%` }}
                        className={`inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border text-xs shadow-md max-w-[90%] ${
                          sess.manual
                            ? 'amber-hatch-bg border-accent-amber/60 text-amber-200'
                            : sess.endTimeMs === null
                              ? 'bg-accent-cyan/15 border-accent-cyan/50 text-white'
                              : 'bg-white/[0.07] border-white/15 text-slate-200'
                        }`}
                      >
                        <span className="truncate font-medium max-w-[180px]">
                          {sess.taskName}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 text-[10px] font-mono shrink-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              sess.manual
                                ? 'bg-accent-amber'
                                : sess.endTimeMs === null
                                  ? 'bg-accent-cyan animate-pulse'
                                  : 'bg-accent-emerald'
                            }`}
                          />
                          {sess.manual
                            ? 'Manual'
                            : sess.endTimeMs === null
                              ? 'Active'
                              : formatSecondsReadable(
                                  Math.floor((sEnd - sess.startTimeMs) / 1000)
                                )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TiltCard>
        </>
      )}

      {/* Stylish Obsidian Add / Edit Task Composer Modal */}
      <ModalDrawer
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={editingTask ? 'Edit Cycle Objective' : 'Add Task to Active Cycle'}
        subtitle="Configure priority focus, category badge, and planned duration (h = Hours, m = Minutes)."
        icon={<Plus className="w-5 h-5 text-accent-cyan" />}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Task Name
            </label>
            <input
              required
              autoFocus
              type="text"
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
              placeholder="e.g., Operating Systems — Virtual Memory & Page Replacement"
              className="w-full rounded-2xl bg-black/50 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/70 focus:shadow-[0_0_20px_rgba(0,240,255,0.16)] transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Focus Notes / Sub-Goals (Optional)
            </label>
            <textarea
              rows={2}
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              placeholder="Key chapters, visualizer links, or target problem count..."
              className="w-full rounded-2xl bg-black/50 border border-white/15 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/70 transition-all"
            />
          </div>

          {/* Interactive Category Pill Selector */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Category Tag
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['GATE', 'Jobs', 'GATE + Jobs', 'Review'] as TaskCategory[]).map(
                (cat) => {
                  const selected = taskCat === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setTaskCat(cat)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                        selected
                          ? `${CATEGORY_BADGE[cat]} shadow-[0_0_16px_rgba(0,240,255,0.18)] scale-[1.02]`
                          : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white hover:border-white/25'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* Interactive 24h Timer Duration Picker (Scroll / Dropdown / 2h34m56s Manual) */}
          <DurationTimerPicker
            label="Planned Span (Scroll Numbers, Pick Dropdown, or Type e.g. 2h34m56s)"
            valueSeconds={taskPlannedSeconds}
            onChange={setTaskPlannedSeconds}
          />

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <MagneticButton
              variant="ghost"
              className="rounded-full"
              onClick={() => setTaskModalOpen(false)}
            >
              Cancel
            </MagneticButton>
            <MagneticButton
              type="submit"
              variant="cyan"
              className="rounded-full px-6"
            >
              <Sparkles className="w-4 h-4" />
              {editingTask ? 'Save Changes' : 'Add to Queue'}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Add Extra Time Modal for a Specific Task */}
      <ModalDrawer
        open={Boolean(extraTimeTask)}
        onClose={() => setExtraTimeTask(null)}
        title="Add Extra Timer to Task"
        subtitle={
          extraTimeTask
            ? `${extraTimeTask.name} • Current Target: ${formatCompactTimerSpan(
                getTaskTargetSeconds(extraTimeTask)
              )}`
            : undefined
        }
        icon={<PlusCircle className="w-5 h-5 text-accent-amber" />}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleAddExtraTimeSubmit(e)} className="space-y-4">
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 text-xs text-amber-100 leading-relaxed">
            Your task timer stops automatically at its planned target so no unwanted overtime is counted. Add extra time below if you want to extend this task.
          </div>
          <DurationTimerPicker
            compact
            label="Extra Time to Add"
            valueSeconds={extraSeconds}
            onChange={setExtraSeconds}
          />
          <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
            <MagneticButton
              variant="ghost"
              className="rounded-full"
              onClick={() => setExtraTimeTask(null)}
            >
              Cancel
            </MagneticButton>
            <MagneticButton type="submit" variant="amber" className="rounded-full px-6">
              <PlusCircle className="w-4 h-4" />
              Add +{formatCompactTimerSpan(extraSeconds)}
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Emergency Stop ("Not Today") Modal */}
      <ModalDrawer
        open={emergencyOpen}
        onClose={() => setEmergencyOpen(false)}
        title='Emergency Stop ("Not Today")'
        subtitle="Immediately terminates and locks this 24-hour cycle while preserving all logged sessions up to this exact second."
        icon={<AlertOctagon className="w-5 h-5 text-accent-crimson" />}
      >
        <form onSubmit={(e) => void handleEmergencySubmit(e)} className="space-y-4">
          <div className="rounded-2xl bg-accent-crimson/10 border border-accent-crimson/35 p-3.5 text-xs text-red-200 leading-relaxed">
            When you return later, Obsidian OS will start a completely clean, fresh 24-hour cycle with zero carry-over timer baggage.
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Select Necessary Emergency Reason *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EMERGENCY_PRESETS.map((preset) => {
                const selected = emergencyMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setEmergencyMode(preset.id)}
                    className={`text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                      selected
                        ? 'bg-accent-crimson/25 border-accent-crimson text-white shadow-[0_0_18px_rgba(239,68,68,0.3)] scale-[1.01]'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:border-white/25 hover:bg-white/[0.08]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setEmergencyMode('other')}
                className={`sm:col-span-2 text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                  emergencyMode === 'other'
                    ? 'bg-accent-amber/20 border-accent-amber text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.25)]'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:border-white/25 hover:bg-white/[0.08]'
                }`}
              >
                ✏️ Other (Type Custom Reason)
              </button>
            </div>
          </div>

          <AnimatePresence>
            {emergencyMode === 'other' && (
              <motion.div
                initial={{ opacity: 0, height: 0, y: -6 }}
                animate={{ opacity: 1, height: 'auto', y: 0 }}
                exit={{ opacity: 0, height: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Describe Your Reason *
                </label>
                <textarea
                  required
                  autoFocus
                  rows={3}
                  value={emergencyReason}
                  onChange={(e) => setEmergencyReason(e.target.value)}
                  placeholder="Type your exact reason for terminating this 24h cycle..."
                  className="w-full rounded-2xl bg-black/50 border border-accent-crimson/45 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-crimson"
                />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-white/10">
            <MagneticButton
              variant="ghost"
              className="rounded-full"
              onClick={() => setEmergencyOpen(false)}
            >
              Keep Active Cycle
            </MagneticButton>
            <MagneticButton
              type="submit"
              variant="crimson"
              className="rounded-full"
              disabled={
                !emergencyMode ||
                (emergencyMode === 'other' && !emergencyReason.trim())
              }
            >
              <AlertOctagon className="w-4 h-4" />
              Confirm Emergency Stop
            </MagneticButton>
          </div>
        </form>
      </ModalDrawer>

      {/* Confirm Delete Task Alert Modal */}
      <ModalDrawer
        open={Boolean(confirmDeleteTask)}
        onClose={() => !deletingTask && setConfirmDeleteTask(null)}
        title="Confirm Delete"
        subtitle="Are you sure you want to remove this task from today's cycle?"
        icon={<AlertOctagon className="w-5 h-5 text-accent-crimson" />}
      >
        {confirmDeleteTask && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-accent-crimson/10 border border-accent-crimson/35 p-4 space-y-1.5 text-xs">
              <div className="text-sm font-bold text-white">
                {confirmDeleteTask.name}
              </div>
              <div className="font-mono text-amber-200">
                Status: {confirmDeleteTask.status} • Logged:{' '}
                {formatSecondsReadable(confirmDeleteTask.actualSeconds)} / Plan{' '}
                {formatCompactTimerSpan(getTaskTargetSeconds(confirmDeleteTask))}
              </div>
              <p className="text-slate-300 pt-1 leading-relaxed">
                Confirming delete will permanently remove this task and any timer sessions recorded for it in this 24-hour cycle and report.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <MagneticButton
                variant="ghost"
                className="rounded-full"
                disabled={deletingTask}
                onClick={() => setConfirmDeleteTask(null)}
              >
                Cancel
              </MagneticButton>
              <MagneticButton
                variant="crimson"
                className="rounded-full"
                disabled={deletingTask}
                onClick={async () => {
                  setDeletingTask(true);
                  try {
                    await deleteActiveCycleTask(confirmDeleteTask.id);
                    setConfirmDeleteTask(null);
                  } finally {
                    setDeletingTask(false);
                  }
                }}
              >
                <Trash2 className="w-4 h-4" />
                {deletingTask ? 'Deleting...' : 'Confirm Delete'}
              </MagneticButton>
            </div>
          </div>
        )}
      </ModalDrawer>

      {/* Duolingo-Inspired Personal & Friends Streak Studio Modal */}
      <StreakModal open={streakOpen} onClose={() => setStreakOpen(false)} />
    </div>
  );
}
