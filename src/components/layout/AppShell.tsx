import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Bookmark,
  ChevronDown,
  Command,
  Download,
  ExternalLink,
  Headphones,
  Layers,
  Lock,
  LogOut,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { PageId } from '../../types/models';
import { downloadMarkdownFile } from '../../services/geminiExport';
import { ModalDrawer } from '../ui/ModalDrawer';
import { MagneticButton } from '../ui/MagneticButton';
import { FloatingCalendarPopover } from '../ui/FloatingCalendarPopover';
import { ObsidianDropdown } from '../ui/ObsidianDropdown';
import { formatDurationHMS, formatSecondsReadable } from '../../utils/time';

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  shortLabel: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'command-center',
    label: 'Overview',
    shortLabel: 'Command',
    hint: '24h Master Clock & Tasks',
    icon: Command,
  },
  {
    id: 'analytics',
    label: 'Analytics',
    shortLabel: 'Analytics',
    hint: 'Graphs, Reports & Assets',
    icon: BarChart3,
  },
  {
    id: 'templates',
    label: 'Templates',
    shortLabel: 'Templates',
    hint: 'GATE & Job Sprint Presets',
    icon: Layers,
  },
  {
    id: 'vault',
    label: 'The Vault',
    shortLabel: 'Vault',
    hint: 'Saved Links & Resources',
    icon: Bookmark,
  },
  {
    id: 'motivation',
    label: 'Studio',
    shortLabel: 'Focus',
    hint: 'Desktop 3D Audio Focus',
    icon: Headphones,
  },
  {
    id: 'settings',
    label: 'Control Room',
    shortLabel: 'Settings',
    hint: 'Lock Screens & Gemini Hooks',
    icon: Settings,
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    user,
    sandboxMode,
    whitelistStatus,
    signOutUser,
    activeCycle,
    nowMs,
    lockGateNow,
    settings,
    completionPrompt,
    dismissCompletionPrompt,
    submitTaskReportEntry,
    pendingExportBannerReport,
    dismissExportBanner,
  } = useApp();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [hoveredRailId, setHoveredRailId] = useState<string | null>(null);
  const [hoveredTopId, setHoveredTopId] = useState<string | null>(null);
  const profileBtnRef = React.useRef<HTMLButtonElement>(null);

  const [taskSummary, setTaskSummary] = useState('');
  const [taskBlocker, setTaskBlocker] = useState('');

  const handlePromptSubmit = async (deferred: boolean) => {
    if (!completionPrompt) return;
    await submitTaskReportEntry({
      cycleId: completionPrompt.cycleId,
      taskId: completionPrompt.task.id,
      summary:
        taskSummary.trim() ||
        (deferred ? 'Deferred to 23rd-hour review.' : 'Completed as planned.'),
      blockers: taskBlocker.trim(),
      deferredTo23rdHour: deferred,
    });
    setTaskSummary('');
    setTaskBlocker('');
  };

  const hasCustomGate = Boolean(
    settings.lockScreenDesktopUrl || settings.lockScreenMobileUrl
  );

  const liveRunningTask = useMemo(() => {
    if (!activeCycle?.activeTaskId) return null;
    const task = activeCycle.tasks.find((t) => t.id === activeCycle.activeTaskId);
    if (!task) return null;
    const delta = task.startedAtMs
      ? Math.max(0, Math.floor((nowMs - task.startedAtMs) / 1000))
      : 0;
    return {
      name: task.name,
      seconds: task.actualSeconds + delta,
    };
  }, [activeCycle, nowMs]);

  return (
    <div className="relative z-10 min-h-screen flex flex-col items-center px-2 sm:px-5 lg:px-8 py-3 sm:py-6 pb-24 md:pb-8">
      <div className="w-full max-w-[1440px] flex items-start gap-4 lg:gap-5">
        {/* Desktop Floating Vertical Spatial Rail (adapted from Reference Image 2) */}
        <aside
          aria-label="Spatial Quick Dock"
          className="hidden xl:flex flex-col items-center gap-3 sticky top-8 py-3.5 px-2.5 rounded-full obsidian-glass-elevated specular-border shrink-0 z-40"
        >
          <motion.button
            type="button"
            onClick={() => setActivePage('command-center')}
            onMouseEnter={() => setHoveredRailId('brand')}
            onMouseLeave={() => setHoveredRailId(null)}
            whileHover={{ scale: 1.12 }}
            whileTap={{ scale: 0.92 }}
            className="relative w-11 h-11 rounded-full border border-amber-400/55 shadow-[0_0_22px_rgba(245,158,11,0.4)] mb-1 bg-[#07090F]"
          >
            <div className="w-full h-full rounded-full overflow-hidden">
              <img
                src="/images/logo.png"
                alt="G.R.I.N.D Logo"
                className="w-full h-full object-cover scale-[1.12]"
              />
            </div>
            <AnimatePresence>
              {hoveredRailId === 'brand' && (
                <motion.div
                  initial={{ opacity: 0, x: -8, scale: 0.92 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -6, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                  className="pointer-events-none absolute left-full ml-3.5 whitespace-nowrap px-4 py-2.5 rounded-xl obsidian-glass-elevated border border-accent-amber/45 shadow-[0_12px_32px_rgba(0,0,0,0.85)] z-50 text-left"
                >
                  <div className="font-montega text-sm font-bold tracking-[0.14em] text-amber-200">
                    G.R.I.N.D
                  </div>
                  <div className="font-elegant italic text-xs text-slate-300 mt-0.5">
                    Guided Routine, Intelligence &amp; Next-Day Diagnostics
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.button>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            const isHovered = hoveredRailId === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                onMouseEnter={() => setHoveredRailId(item.id)}
                onMouseLeave={() => setHoveredRailId(null)}
                animate={{
                  scale: active ? 1.18 : isHovered ? 1.1 : 1,
                }}
                whileTap={{ scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                  active
                    ? 'text-white bg-gradient-to-br from-accent-cyan/30 to-accent-indigo/40 border border-accent-cyan/70 shadow-[0_0_22px_rgba(0,240,255,0.45)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/10 border border-transparent hover:border-white/20'
                }`}
              >
                <Icon className="w-4 h-4" />
                <AnimatePresence>
                  {isHovered && (
                    <motion.div
                      initial={{ opacity: 0, x: -10, scale: 0.9 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -6, scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                      className="pointer-events-none absolute left-full ml-3.5 whitespace-nowrap px-3.5 py-2 rounded-xl obsidian-glass-elevated border border-accent-cyan/40 shadow-[0_14px_36px_rgba(0,0,0,0.88)] z-50 flex items-center gap-2"
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          active ? 'bg-accent-cyan animate-pulse' : 'bg-accent-amber'
                        }`}
                      />
                      <div className="text-left">
                        <div className="text-xs font-bold text-white leading-tight">
                          {item.label}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                          {item.hint}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.button>
            );
          })}

          {hasCustomGate && (
            <motion.button
              type="button"
              onClick={lockGateNow}
              onMouseEnter={() => setHoveredRailId('lock')}
              onMouseLeave={() => setHoveredRailId(null)}
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.9 }}
              className="relative mt-1 w-10 h-10 rounded-full flex items-center justify-center text-slate-400 hover:text-accent-cyan hover:bg-white/10 border-t border-white/10 transition-colors"
            >
              <Lock className="w-4 h-4" />
              <AnimatePresence>
                {hoveredRailId === 'lock' && (
                  <motion.div
                    initial={{ opacity: 0, x: -8, scale: 0.92 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -6, scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                    className="pointer-events-none absolute left-full ml-3.5 whitespace-nowrap px-3 py-1.5 rounded-xl obsidian-glass-elevated border border-white/20 text-xs font-semibold text-white shadow-2xl z-50"
                  >
                    Engage Entry Gate
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.button>
          )}
        </aside>

        {/* Spatial Floating Obsidian Glass Window (adapted from Reference Images 1 & 2) */}
        <div className="flex-1 min-w-0 spatial-window specular-border rounded-[24px] sm:rounded-[30px] overflow-hidden">
          {/* Top Spatial Navigation Bar (adapted from Reference Image 1) */}
          <header className="relative z-30 flex items-center justify-between gap-4 px-4 sm:px-7 h-16 border-b border-white/[0.07] bg-black/20">
            {/* Left Emblem + Horizontal Nav Tabs */}
            <div className="flex items-center gap-6 lg:gap-8 min-w-0">
              <button
                type="button"
                onClick={() => setActivePage('command-center')}
                className="flex items-center gap-3 shrink-0 group text-left"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden border border-amber-400/55 shadow-[0_0_18px_rgba(245,158,11,0.38)] bg-[#07090F] shrink-0 group-hover:scale-105 transition-transform">
                  <img
                    src="/images/logo.png"
                    alt="G.R.I.N.D"
                    className="w-full h-full object-cover scale-[1.12]"
                  />
                </div>
                <div className="hidden sm:flex flex-col leading-none">
                  <span className="font-montega text-base font-bold tracking-[0.16em] text-amber-200 group-hover:text-white transition-colors">
                    G.R.I.N.D
                  </span>
                  <span className="font-elegant italic text-[11px] text-slate-400 mt-0.5 hidden lg:inline">
                    Guided Routine, Intelligence &amp; Next-Day Diagnostics
                  </span>
                </div>
              </button>

              <nav className="hidden md:flex items-center gap-1 lg:gap-2">
                {NAV_ITEMS.map((item) => {
                  const active = activePage === item.id;
                  const isHovered = hoveredTopId === item.id;
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      onClick={() => setActivePage(item.id)}
                      onMouseEnter={() => setHoveredTopId(item.id)}
                      onMouseLeave={() => setHoveredTopId(null)}
                      animate={{
                        scale: active ? 1.07 : isHovered ? 1.03 : 1,
                      }}
                      whileTap={{ scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      className={`relative px-3.5 py-2 my-2 rounded-full text-xs lg:text-sm font-semibold transition-colors ${
                        active
                          ? 'text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {active && (
                        <motion.div
                          layoutId="top-nav-halo"
                          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-accent-cyan/20 via-accent-indigo/20 to-accent-amber/20 border border-accent-cyan/40 shadow-[0_0_16px_rgba(0,240,255,0.2)]"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>

                      <AnimatePresence>
                        {isHovered && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.92 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.94 }}
                            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                            className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-2 whitespace-nowrap px-3 py-1.5 rounded-xl obsidian-glass-elevated border border-accent-cyan/35 shadow-2xl z-50 flex items-center gap-1.5"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                active ? 'bg-accent-cyan' : 'bg-accent-amber'
                              }`}
                            />
                            <span className="text-[11px] font-semibold text-white">
                              {item.label}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              • {item.hint}
                            </span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.button>
                  );
                })}
              </nav>
            </div>

            {/* Right Status Pill, Floating Calendar, Lock Gate & Profile Pill */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {activePage !== 'command-center' && (
                <div className="hidden lg:block">
                  <FloatingCalendarPopover />
                </div>
              )}
              {liveRunningTask ? (
                <button
                  type="button"
                  onClick={() => setActivePage('command-center')}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/40 text-xs font-mono text-accent-cyan shadow-glow-cyan"
                >
                  <span className="w-2 h-2 rounded-full bg-accent-cyan animate-ping" />
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {liveRunningTask.name}
                  </span>
                  <span>{formatDurationHMS(liveRunningTask.seconds)}</span>
                </button>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-mono text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-accent-emerald" />
                  {sandboxMode ? 'Sandbox' : 'Admin Sync'}
                </span>
              )}

              {hasCustomGate && (
                <button
                  type="button"
                  onClick={lockGateNow}
                  title="Lock Entry Gate"
                  className="p-2 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 text-slate-300 hover:text-accent-cyan transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                </button>
              )}

              {/* User Profile Pill */}
              <div className="relative">
                <button
                  ref={profileBtnRef}
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/10 border border-white/10 hover:border-accent-cyan/40 transition-colors"
                >
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName}
                      className="w-6 h-6 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-gradient-to-br from-accent-amber to-accent-indigo flex items-center justify-center text-[11px] font-bold text-black">
                      {user?.displayName?.[0]?.toUpperCase() || 'O'}
                    </div>
                  )}
                  <span className="text-xs font-medium text-slate-200 hidden sm:inline max-w-[110px] truncate">
                    {user?.displayName}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                      profileMenuOpen ? 'rotate-180 text-accent-cyan' : ''
                    }`}
                  />
                </button>

                <ObsidianDropdown
                  open={profileMenuOpen}
                  onClose={() => setProfileMenuOpen(false)}
                  anchorRef={profileBtnRef}
                  title="Operator Account"
                  widthClass="w-64"
                >
                  <div className="space-y-1.5">
                    <div className="px-2.5 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                      <div className="text-xs font-semibold text-white truncate">
                        {user?.displayName}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {user?.email}
                      </div>
                      <div className="text-[10px] font-mono text-accent-amber mt-1">
                        {sandboxMode
                          ? 'Local Sandbox Mode'
                          : `Shared Admin Workspace (${whitelistStatus.slotIndex}/${Math.max(
                              whitelistStatus.whitelistCount,
                              1
                            )})`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActivePage('settings');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white flex items-center gap-2 transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5 text-accent-cyan" />
                      Control Room & Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void signOutUser();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-red-300 hover:bg-accent-crimson/15 flex items-center gap-2 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                </ObsidianDropdown>
              </div>
            </div>
          </header>

          {/* Pending Gemini Export Banner */}
          <AnimatePresence>
            {pendingExportBannerReport && (
              <motion.div
                initial={{ opacity: 0, y: -14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                className="mx-4 sm:mx-7 mt-4 obsidian-glass-elevated border border-accent-emerald/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-accent-emerald" />
                    Completed Cycle Report Ready for Gemini (
                    {pendingExportBannerReport.cycleLabel})
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Formatted Markdown has been copied to clipboard and locked for archival.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      downloadMarkdownFile(
                        `cycle-${pendingExportBannerReport.cycleId}.md`,
                        pendingExportBannerReport.markdownContent
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .md
                  </button>
                  <a
                    href={settings.geminiChatUrl || 'https://gemini.google.com/app'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-emerald/20 hover:bg-accent-emerald/30 border border-accent-emerald/40 text-xs font-semibold text-accent-emerald"
                  >
                    Open Gemini Chat
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={dismissExportBanner}
                    aria-label="Dismiss banner"
                    className="p-1.5 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Page Content Canvas */}
          <main className="p-4 sm:p-6 lg:p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={activePage}
                initial={{ opacity: 0, y: 12, scale: 0.995 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.995 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Mobile Floating Bottom Navigation Bar (<768px) */}
      <nav className="md:hidden fixed bottom-3 inset-x-3 z-40 obsidian-glass-elevated specular-border rounded-2xl px-1 py-1.5 flex items-center justify-around shadow-2xl">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl transition-colors ${
                active ? 'text-accent-amber' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium">{item.shortLabel}</span>
              {active && (
                <motion.div
                  layoutId="mobile-nav-dot"
                  className="w-4 h-0.5 rounded-full bg-accent-amber mt-0.5"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Post-Task Completion Flexible Reporting Modal */}
      <ModalDrawer
        open={Boolean(completionPrompt)}
        onClose={dismissCompletionPrompt}
        title="Task Completed — Log Progress?"
        subtitle={
          completionPrompt
            ? `${completionPrompt.task.name} • Logged ${formatSecondsReadable(
                completionPrompt.task.actualSeconds
              )}`
            : undefined
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-300 leading-relaxed">
            Log notes and blockers for this task right now, or defer it to your 23rd-hour consolidated cycle report. Reports remain editable until the 24-hour cycle completes.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              What did you accomplish?
            </label>
            <textarea
              rows={3}
              value={taskSummary}
              onChange={(e) => setTaskSummary(e.target.value)}
              placeholder="e.g., Solved 28 GATE Discrete Math PYQs, traced Dijkstra & Kruskal edge cases..."
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Any blockers or weak concepts? (Optional)
            </label>
            <input
              type="text"
              value={taskBlocker}
              onChange={(e) => setTaskBlocker(e.target.value)}
              placeholder="e.g., Revisit Bayes theorem conditional independence proofs"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent-cyan/50"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <MagneticButton
              variant="cyan"
              className="flex-1"
              onClick={() => void handlePromptSubmit(false)}
            >
              Log Task Report Now
            </MagneticButton>
            <MagneticButton
              variant="ghost"
              className="flex-1"
              onClick={() => void handlePromptSubmit(true)}
            >
              Save for 23rd-Hour Consolidated Report
            </MagneticButton>
          </div>
        </div>
      </ModalDrawer>
    </div>
  );
}
