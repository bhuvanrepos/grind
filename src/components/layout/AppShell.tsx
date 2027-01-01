import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  ChevronDown,
  Clock,
  Command,
  Copy,
  Download,
  ExternalLink,
  Headphones,
  Layers,
  Lock,
  LogOut,
  MoreVertical,
  PanelBottom,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useNowMs } from '../../contexts/ClockContext';
import { useToast } from '../../contexts/ToastContext';
import type { Cycle, PageId } from '../../types/models';
import {
  buildGeminiPrefillUrl,
  buildGeminiReadyPrompt,
  copyMarkdownToClipboard,
  downloadMarkdownFile,
} from '../../services/geminiExport';
import {
  buildAndroidBrowserIntentUrl,
  isAndroidInAppBrowser,
} from '../../utils/browserOpen';
import { ModalDrawer } from '../ui/ModalDrawer';
import { MagneticButton } from '../ui/MagneticButton';
import { FloatingCalendarPopover } from '../ui/FloatingCalendarPopover';
import { ObsidianDropdown } from '../ui/ObsidianDropdown';
import {
  formatCompactTimerSpan,
  formatDurationHMS,
  formatSecondsReadable,
  getTaskTargetSeconds,
  toTimeInputValue,
} from '../../utils/time';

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

class PageErrorBoundary extends React.Component<
  { resetKey: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { resetKey: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected render error' };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="obsidian-glass rounded-2xl p-8 text-center space-y-3 border border-accent-crimson/40">
          <div className="text-base font-bold text-white">
            Page Render Recovery
          </div>
          <p className="text-xs text-slate-300 max-w-md mx-auto">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-full bg-accent-cyan/20 border border-accent-cyan/40 text-xs font-semibold text-white hover:bg-accent-cyan/30"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function HeaderLiveTaskPill({
  activeCycle,
  onClick,
  sandboxMode,
  whitelistCount,
  slotIndex,
}: {
  activeCycle: Cycle | null;
  onClick: () => void;
  sandboxMode: boolean;
  whitelistCount: number;
  slotIndex: number;
}) {
  const nowMs = useNowMs();
  const liveRunningInfo = useMemo(() => {
    if (!activeCycle) return null;
    const running = activeCycle.tasks.filter(
      (t) => t.status === 'ACTIVE' && t.startedAtMs
    );
    if (running.length === 0) return null;
    const primary = running[0];
    const delta = primary.startedAtMs
      ? Math.max(0, Math.floor((nowMs - primary.startedAtMs) / 1000))
      : 0;
    return {
      count: running.length,
      name:
        running.length > 1 ? `${running.length} Running` : primary.name,
      seconds: primary.actualSeconds + delta,
    };
  }, [activeCycle, nowMs]);

  if (liveRunningInfo) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/40 text-[11px] sm:text-xs font-mono text-accent-cyan shadow-glow-cyan whitespace-nowrap shrink-0"
      >
        <span className="w-2 h-2 rounded-full bg-accent-cyan animate-ping shrink-0" />
        <span className="hidden xl:inline max-w-[90px] truncate">
          {liveRunningInfo.name}
        </span>
        <span>{formatDurationHMS(liveRunningInfo.seconds)}</span>
      </button>
    );
  }

  return (
    <span
      title={
        sandboxMode
          ? 'Local Sandbox'
          : `Account Slot ${slotIndex}/${Math.max(whitelistCount, 1)}`
      }
      className="hidden 2xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0"
    >
      <ShieldCheck className="w-3.5 h-3.5 text-accent-emerald" />
      {sandboxMode ? 'Sandbox' : 'Private Vault'}
    </span>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    user,
    sandboxMode,
    whitelistStatus,
    signOutUser,
    activeCycle,
    lockGateNow,
    settings,
    completionPrompt,
    dismissCompletionPrompt,
    submitTaskReportEntry,
    addManualSessionEntry,
    pendingExportBannerReport,
    dismissExportBanner,
  } = useApp();
  const { pushToast } = useToast();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [hoveredRailId, setHoveredRailId] = useState<string | null>(null);
  const [hoveredTopId, setHoveredTopId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [inAppBannerDismissed, setInAppBannerDismissed] = useState(false);
  const showAndroidInAppHandoff = useMemo(
    () => isAndroidInAppBrowser() && !inAppBannerDismissed,
    [inAppBannerDismissed]
  );
  const [showMobileBottomDock, setShowMobileBottomDock] = useState<boolean>(() => {
    try {
      return localStorage.getItem('grind_mobile_bottom_dock') === 'true';
    } catch {
      return false;
    }
  });
  const profileBtnRef = React.useRef<HTMLButtonElement>(null);

  const toggleMobileBottomDock = () => {
    setShowMobileBottomDock((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('grind_mobile_bottom_dock', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const [taskSummary, setTaskSummary] = useState('');
  const [taskBlocker, setTaskBlocker] = useState('');
  const [includeManualLog, setIncludeManualLog] = useState(false);
  const [manualStartInput, setManualStartInput] = useState(() =>
    toTimeInputValue(Date.now() - 30 * 60 * 1000)
  );
  const [manualEndInput, setManualEndInput] = useState(() =>
    toTimeInputValue(Date.now())
  );
  const [manualReason, setManualReason] = useState('');
  const [geminiPreviewOpen, setGeminiPreviewOpen] = useState(false);

  React.useEffect(() => {
    if (!completionPrompt) return;
    setIncludeManualLog(false);
    setManualStartInput(toTimeInputValue(Date.now() - 25 * 60 * 1000));
    setManualEndInput(toTimeInputValue(Date.now()));
    setManualReason('');
  }, [completionPrompt]);

  const handlePromptSubmit = async (deferred: boolean) => {
    if (!completionPrompt) return;
    if (includeManualLog) {
      const startMs = new Date(manualStartInput).getTime();
      const endMs = new Date(manualEndInput).getTime();
      if (!manualReason.trim() || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        pushToast({
          type: 'error',
          title: 'Invalid Manual Session Details',
          description: 'Enter a valid start/end time and reason for the manual log.',
        });
        return;
      }
      await addManualSessionEntry({
        cycleId: completionPrompt.cycleId,
        taskId: completionPrompt.task.id,
        startTimeMs: startMs,
        endTimeMs: endMs,
        reason: manualReason.trim(),
      });
    }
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
    setIncludeManualLog(false);
    setManualReason('');
  };

  const hasCustomGate = Boolean(
    settings.lockScreenDesktopUrl || settings.lockScreenMobileUrl
  );

  return (
    <div
      className={`relative z-10 min-h-[100dvh] flex flex-col items-center px-0 py-0 sm:px-5 lg:px-8 sm:py-6 ${
        showMobileBottomDock
          ? 'pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-8'
          : 'pb-12 md:pb-8'
      }`}
    >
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

        {/* Spatial Floating Obsidian Glass Window (Full-bleed spacious on mobile, floating glass card on sm+) */}
        <div className="flex-1 min-w-0 spatial-window sm:specular-border rounded-none sm:rounded-[30px] border-x-0 sm:border overflow-x-clip">
          {/* Top Spatial Navigation Bar (Sticky on Mobile so Three-Dots Navbar stays accessible while scrolling) */}
          <header className="sticky top-0 md:static z-40 flex items-center justify-between gap-2.5 sm:gap-4 px-3.5 sm:px-5 lg:px-6 h-14 sm:h-16 border-b border-white/[0.08] bg-[#090B14]/92 md:bg-black/20 backdrop-blur-xl md:backdrop-blur-none">
            {/* Left Three-Dots Mobile Side Nav Trigger + Emblem + Non-Overlapping Horizontal Nav Tabs */}
            <div className="flex items-center gap-2 lg:gap-4 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open side navigation menu"
                title="Open Side Navbar"
                className="md:hidden inline-flex items-center gap-1 pl-2 pr-2.5 h-9 rounded-full bg-accent-cyan/15 hover:bg-accent-cyan/25 active:scale-95 border border-accent-cyan/50 text-accent-cyan transition-all shrink-0 shadow-[0_0_14px_rgba(0,240,255,0.22)]"
              >
                <MoreVertical className="w-4 h-4 shrink-0" />
                <span className="text-[11px] font-semibold tracking-wide">Menu</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePage('command-center')}
                className="flex items-center gap-2 shrink-0 group text-left whitespace-nowrap"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-amber-400/55 shadow-[0_0_18px_rgba(245,158,11,0.38)] bg-[#07090F] shrink-0 group-hover:scale-105 transition-transform">
                  <img
                    src="/images/logo.png"
                    alt="G.R.I.N.D"
                    className="w-full h-full object-cover scale-[1.12]"
                  />
                </div>
                <span className="inline md:hidden lg:inline font-montega text-sm xl:text-base font-bold tracking-[0.14em] text-amber-200 group-hover:text-white transition-colors whitespace-nowrap">
                  G.R.I.N.D
                </span>
              </button>

              {/* Current Page Pill on Mobile */}
              <span className="md:hidden inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-mono text-accent-cyan truncate max-w-[110px]">
                {NAV_ITEMS.find((n) => n.id === activePage)?.label}
              </span>

              <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 xl:gap-1.5 min-w-0 overflow-x-auto no-scrollbar py-1">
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
                        scale: active ? 1.04 : isHovered ? 1.02 : 1,
                      }}
                      whileTap={{ scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      className={`relative whitespace-nowrap shrink-0 px-2.5 xl:px-3 py-1.5 rounded-full text-xs lg:text-[13px] font-semibold transition-colors ${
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

            {/* Right Status Pill, Compact Floating Calendar, Lock Gate & Profile Pill */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {activePage !== 'command-center' && (
                <div className="hidden lg:block">
                  <FloatingCalendarPopover compact />
                </div>
              )}
              <HeaderLiveTaskPill
                activeCycle={activeCycle}
                onClick={() => setActivePage('command-center')}
                sandboxMode={sandboxMode}
                whitelistCount={whitelistStatus.whitelistCount}
                slotIndex={whitelistStatus.slotIndex}
              />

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
                          : `Isolated Private Account (${whitelistStatus.slotIndex}/${Math.max(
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

          {/* Android Google/In-App WebView -> Open directly in Chrome / Edge Banner */}
          {showAndroidInAppHandoff && (
            <div className="md:hidden mx-4 mt-3 rounded-2xl bg-accent-cyan/15 border border-accent-cyan/45 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="text-slate-100 min-w-0">
                <span className="font-semibold text-accent-cyan">In-App Viewer Detected:</span>{' '}
                Open in full browser so Back &amp; tabs stay clean.
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={
                    buildAndroidBrowserIntentUrl(window.location.href) ||
                    window.location.href
                  }
                  className="px-2.5 py-1 rounded-full bg-accent-cyan text-[#07090F] font-bold text-[11px] whitespace-nowrap"
                >
                  Open Chrome/Edge
                </a>
                <button
                  type="button"
                  onClick={() => setInAppBannerDismissed(true)}
                  aria-label="Dismiss"
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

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
                <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                  <button
                    type="button"
                    onClick={() => setGeminiPreviewOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200"
                  >
                    Preview .md
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const promptText = buildGeminiReadyPrompt(
                        pendingExportBannerReport
                      );
                      await copyMarkdownToClipboard(promptText);
                      const targetUrl = buildGeminiPrefillUrl(
                        settings.geminiChatUrl || 'https://gemini.google.com/app',
                        promptText
                      );
                      window.open(targetUrl, '_blank', 'noopener,noreferrer');
                      pushToast({
                        type: 'success',
                        title: 'Full .md Report Copied & Ready!',
                        description:
                          'Press Ctrl+V (or Paste) inside Gemini Chat to drop the complete Markdown report immediately.',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-accent-emerald/25 hover:bg-accent-emerald/35 border border-accent-emerald/50 text-xs font-semibold text-accent-emerald"
                  >
                    Copy .md &amp; Open Gemini
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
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

          {/* Page Content Canvas (non-blocking transition + generous mobile breathing room) */}
          <main className="px-4 py-6 sm:p-6 lg:p-8">
            <PageErrorBoundary resetKey={activePage}>
              <motion.div
                key={activePage}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                {children}
              </motion.div>
            </PageErrorBoundary>
          </main>
        </div>
      </div>

      {/* Mobile Slide-Out Side Navbar Drawer Portaled to document.body (uses ModalDrawer fixed wrapper pattern) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {mobileDrawerOpen && (
              <div className="md:hidden fixed inset-0 z-[999] flex items-stretch p-2 sm:p-3">
                <motion.div
                  key="mobile-drawer-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => setMobileDrawerOpen(false)}
                  className="fixed inset-0 bg-black/75 backdrop-blur-sm"
                />
                <motion.aside
                  key="mobile-drawer-panel"
                  aria-label="Mobile Side Navigation"
                  initial={{ x: '-100%', opacity: 0.8 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={{ x: '-100%', opacity: 0.8 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  className="relative z-10 w-[82vw] max-w-[310px] h-full bg-[#0B0E18]/95 border border-white/15 rounded-3xl p-4 flex flex-col justify-between shadow-[0_24px_70px_rgba(0,0,0,0.92)] overflow-y-auto"
                >
                  <div>
                    {/* Drawer Brand Header */}
                    <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-white/10">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full overflow-hidden border border-amber-400/55 shadow-[0_0_16px_rgba(245,158,11,0.35)] shrink-0 bg-[#07090F]">
                          <img
                            src="/images/logo.png"
                            alt="G.R.I.N.D"
                            className="w-full h-full object-cover scale-[1.12]"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-montega text-sm font-bold tracking-[0.14em] text-amber-200 truncate">
                            G.R.I.N.D
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            Select page (auto-hides)
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMobileDrawerOpen(false)}
                        aria-label="Close navigation menu"
                        className="p-2 rounded-full bg-white/[0.06] hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Page Navigation Buttons (Auto-closes drawer on selection) */}
                    <div className="space-y-2">
                      {NAV_ITEMS.map((item) => {
                        const Icon = item.icon;
                        const active = activePage === item.id;
                        return (
                          <motion.button
                            key={item.id}
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={() => {
                              setActivePage(item.id);
                              setMobileDrawerOpen(false);
                            }}
                            className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-left transition-all border ${
                              active
                                ? 'bg-gradient-to-r from-accent-cyan/20 via-accent-indigo/15 to-accent-amber/15 border-accent-cyan/50 text-white shadow-[0_0_20px_rgba(0,240,255,0.2)]'
                                : 'bg-white/[0.03] hover:bg-white/[0.07] border-transparent text-slate-300 hover:text-white'
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                active
                                  ? 'bg-accent-cyan/20 text-accent-cyan border border-accent-cyan/40'
                                  : 'bg-white/[0.05] text-slate-400'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold truncate">
                                {item.label}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {item.hint}
                              </div>
                            </div>
                            {active && (
                              <span className="w-2 h-2 rounded-full bg-accent-cyan shrink-0 shadow-[0_0_8px_rgba(0,240,255,0.9)]" />
                            )}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Drawer Footer: Optional Bottom Dock Toggle + Lock Gate */}
                  <div className="pt-3.5 mt-4 border-t border-white/10 space-y-2">
                    <button
                      type="button"
                      onClick={toggleMobileBottomDock}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] text-slate-300"
                    >
                      <span className="flex items-center gap-2">
                        <PanelBottom className="w-3.5 h-3.5 text-accent-amber" />
                        Bottom Nav Bar
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                          showMobileBottomDock
                            ? 'bg-accent-emerald/20 text-accent-emerald border border-accent-emerald/40'
                            : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {showMobileBottomDock ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {hasCustomGate && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          lockGateNow();
                        }}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200"
                      >
                        <Lock className="w-3.5 h-3.5 text-accent-cyan" />
                        Engage Entry Gate
                      </button>
                    )}
                  </div>
                </motion.aside>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Optional Mobile Floating Bottom Navigation Bar (<768px) */}
      {showMobileBottomDock && (
        <nav
          aria-label="Mobile Navigation"
          style={{ bottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}
          className="md:hidden fixed inset-x-2.5 z-40 obsidian-glass-elevated specular-border rounded-2xl px-1 py-1.5 grid grid-cols-6 items-center shadow-2xl"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-all ${
                  active
                    ? 'text-accent-amber bg-white/[0.06] scale-[1.03]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-medium truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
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
      )}

      {/* Post-Task Completion Flexible Reporting Modal (with Incomplete-Timer Alert & Manual Exception) */}
      <ModalDrawer
        open={Boolean(completionPrompt)}
        onClose={dismissCompletionPrompt}
        title="Task Completed — Log Progress?"
        subtitle={
          completionPrompt
            ? `${completionPrompt.task.name} • Logged ${formatSecondsReadable(
                completionPrompt.task.actualSeconds
              )} / Plan ${formatCompactTimerSpan(
                getTaskTargetSeconds(completionPrompt.task)
              )}`
            : undefined
        }
      >
        {completionPrompt && (
          <div className="space-y-4">
            {completionPrompt.task.actualSeconds <
              getTaskTargetSeconds(completionPrompt.task) && (
              <div className="rounded-2xl bg-amber-500/15 border border-amber-400/45 p-3.5 flex items-start gap-2.5 text-xs text-amber-100 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-accent-amber shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-amber-200">
                    Timer Not Fully Completed
                  </div>
                  <p className="mt-0.5 text-amber-100/90">
                    You completed this task with{' '}
                    <strong className="font-mono">
                      {formatSecondsReadable(
                        getTaskTargetSeconds(completionPrompt.task) -
                          completionPrompt.task.actualSeconds
                      )}
                    </strong>{' '}
                    remaining on its planned timer. If you worked without the timer running, log a manual session exception below.
                  </p>
                </div>
              </div>
            )}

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

            {/* Inline Manual Session Exception Option */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3 space-y-3">
              <button
                type="button"
                onClick={() => setIncludeManualLog((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-accent-amber"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {includeManualLog
                    ? 'Hide Manual Session Exception'
                    : '+ Log Manual Session Exception (Worked Off-Timer)'}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {includeManualLog ? 'ON' : 'Optional'}
                </span>
              </button>

              {includeManualLog && (
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Start Time
                      </label>
                      <input
                        type="datetime-local"
                        value={manualStartInput}
                        onChange={(e) => setManualStartInput(e.target.value)}
                        className="w-full rounded-xl bg-black/45 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        End Time
                      </label>
                      <input
                        type="datetime-local"
                        value={manualEndInput}
                        onChange={(e) => setManualEndInput(e.target.value)}
                        className="w-full rounded-xl bg-black/45 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Reason (Amber-Tagged on Analytics) *
                    </label>
                    <input
                      type="text"
                      value={manualReason}
                      onChange={(e) => setManualReason(e.target.value)}
                      placeholder="e.g., Forgot to hit Start while solving offline PYQs"
                      className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
              )}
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
        )}
      </ModalDrawer>

      {/* Gemini Ready-to-Send Markdown Prompt Preview Modal */}
      <ModalDrawer
        open={Boolean(geminiPreviewOpen && pendingExportBannerReport)}
        onClose={() => setGeminiPreviewOpen(false)}
        title="Ready-to-Send Gemini Markdown Prompt"
        subtitle="Full cycle report formatted cleanly — copy & paste directly into your Gemini Chat."
        maxWidthClass="max-w-3xl"
      >
        {pendingExportBannerReport && (
          <div className="space-y-3">
            <pre className="rounded-2xl bg-black/60 border border-white/10 p-4 text-xs font-mono text-slate-200 max-h-[52vh] overflow-y-auto whitespace-pre-wrap">
              {buildGeminiReadyPrompt(pendingExportBannerReport)}
            </pre>
            <div className="flex flex-wrap justify-end gap-2">
              <MagneticButton
                variant="ghost"
                onClick={async () => {
                  await copyMarkdownToClipboard(
                    buildGeminiReadyPrompt(pendingExportBannerReport)
                  );
                  pushToast({
                    type: 'success',
                    title: 'Copied Full Prompt to Clipboard',
                  });
                }}
              >
                <Copy className="w-4 h-4" />
                Copy Prompt Only
              </MagneticButton>
              <MagneticButton
                variant="emerald"
                onClick={async () => {
                  const text = buildGeminiReadyPrompt(pendingExportBannerReport);
                  await copyMarkdownToClipboard(text);
                  window.open(
                    buildGeminiPrefillUrl(
                      settings.geminiChatUrl || 'https://gemini.google.com/app',
                      text
                    ),
                    '_blank',
                    'noopener,noreferrer'
                  );
                }}
              >
                <ExternalLink className="w-4 h-4" />
                Copy &amp; Open Gemini Chat
              </MagneticButton>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
}
