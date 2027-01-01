import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ClockProvider } from './ClockContext';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  DEFAULT_ADMIN_WORKSPACE_ID,
  googleProvider,
  isFirebaseConfigured,
} from '../lib/firebase';
import {
  checkEmailWhitelist,
  fetchServerAnchoredNowMs,
  markStreakNudgeRead,
  removeAssetDoc,
  removeMotivationMedia,
  removeSessionDoc,
  removeTemplate,
  removeUniversalDate,
  removeUniversalVaultLink,
  removeVaultLink,
  saveUserSettings,
  sendStreakNudge,
  subscribeAssets,
  subscribeCycles,
  subscribeFriendStreaks,
  subscribeMotivationMedia,
  subscribeReports,
  subscribeSessions,
  subscribeStreakNudges,
  subscribeTemplates,
  subscribeUniversalDates,
  subscribeUniversalVault,
  subscribeUserSettings,
  subscribeVaultLinks,
  updateCycleFields,
  upsertAsset,
  upsertCycle,
  upsertFriendStreak,
  upsertMotivationMedia,
  upsertReport,
  upsertSession,
  upsertTemplate,
  upsertUniversalDate,
  upsertUniversalVaultLink,
  upsertVaultLink,
} from '../services/firestoreService';
import { deleteUserStorageFile } from '../services/storageService';
import {
  downloadMarkdownFile,
  triggerGeminiExportWorkflow,
} from '../services/geminiExport';
import { DEFAULT_STUDY_TEMPLATE } from '../data/defaultTemplate';
import type {
  Cycle,
  CycleReport,
  CycleTask,
  FriendStreakProfile,
  ImportantDateEntry,
  MotivationMediaItem,
  PageId,
  SessionLog,
  StreakNudge,
  StudyAsset,
  TaskCategory,
  TaskReportEntry,
  TaskTemplate,
  UniversalVaultLink,
  UserSettings,
  VaultAttachment,
  VaultLink,
} from '../types/models';
import {
  computePersonalStreakMetrics,
  getFriendDisplayNameByEmail,
  type PersonalStreakSummary,
} from '../utils/streak';
import {
  buildCycleLabel,
  formatCompactTimerSpan,
  getTaskTargetSeconds,
  toDateKey,
  TWENTY_FOUR_HOURS_MS,
} from '../utils/time';
import { applyThemeAndFontToDocument } from '../utils/themes';
import { playAlertTone, triggerDesktopBrowserNotification } from '../utils/sound';
import { compileCycleMarkdownReport } from '../utils/markdown';
import { createId } from '../utils/uid';
import { useToast } from './ToastContext';

interface WhitelistStatus {
  checked: boolean;
  allowed: boolean;
  source: 'firestore' | 'env' | 'none';
  whitelistCount: number;
  slotIndex: number;
  workspaceId: string;
  isAdmin: boolean;
}

interface TaskPromptState {
  cycleId: string;
  task: CycleTask;
}

interface AppContextValue {
  // Auth & Environment
  isFirebaseMode: boolean;
  sandboxMode: boolean;
  enableSandboxMode: () => void;
  authLoading: boolean;
  user: {
    uid: string;
    email: string;
    displayName: string;
    photoURL: string;
  } | null;
  whitelistStatus: WhitelistStatus;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;

  // Navigation & Gate
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  isLocked: boolean;
  unlockGate: () => void;
  lockGateNow: () => void;
  showOnboarding: boolean;
  completeOnboarding: () => Promise<void>;
  replayOnboarding: () => void;

  // Live Data
  cycles: Cycle[];
  activeCycle: Cycle | null;
  sessions: SessionLog[];
  reports: CycleReport[];
  assets: StudyAsset[];
  templates: TaskTemplate[];
  vaultLinks: VaultLink[];
  universalVaultLinks: UniversalVaultLink[];
  universalDates: ImportantDateEntry[];
  motivationMedia: MotivationMediaItem[];
  settings: UserSettings;

  // Cycle & Task Actions
  startNewCycle: (templateId?: string | 'yesterday' | 'empty') => Promise<Cycle | null>;
  applyTemplateToActiveCycle: (templateId: string | 'yesterday') => Promise<void>;
  addTaskToActiveCycle: (task: {
    name: string;
    description?: string;
    category: TaskCategory;
    plannedMinutes: number;
    plannedSeconds?: number;
  }) => Promise<void>;
  updateActiveCycleTask: (
    taskId: string,
    patch: Partial<
      Pick<CycleTask, 'name' | 'description' | 'category' | 'plannedMinutes' | 'plannedSeconds'>
    >
  ) => Promise<void>;
  addExtraTimeToTask: (taskId: string, extraSeconds: number) => Promise<void>;
  deleteActiveCycleTask: (taskId: string) => Promise<void>;
  reorderActiveCycleTasks: (orderedIds: string[]) => Promise<void>;
  startOrResumeTask: (taskId: string) => Promise<void>;
  pauseActiveTask: (reasonLabel?: string, targetTaskId?: string) => Promise<void>;
  completeTask: (taskId: string) => Promise<void>;
  triggerEmergencyStop: (reason: string) => Promise<void>;

  // Task Completion Prompt & Reports
  completionPrompt: TaskPromptState | null;
  dismissCompletionPrompt: () => void;
  submitTaskReportEntry: (params: {
    cycleId: string;
    taskId: string;
    summary: string;
    blockers: string;
    deferredTo23rdHour?: boolean;
  }) => Promise<void>;
  addManualSessionEntry: (params: {
    cycleId: string;
    taskId: string;
    startTimeMs: number;
    endTimeMs: number;
    reason: string;
  }) => Promise<void>;
  saveCycleReportNotes: (params: {
    cycleId: string;
    overallWins: string;
    overallBlockers: string;
    nextCycleFocus: string;
    taskDraftsMap?: Record<string, { summary: string; blockers: string }>;
  }) => Promise<void>;
  attachMediaToReport: (
    cycleId: string,
    newAttachments: VaultAttachment[]
  ) => Promise<void>;
  removeMediaFromReport: (cycleId: string, attachmentId: string) => Promise<void>;
  exportReportToGemini: (cycleId: string, silent?: boolean) => Promise<void>;
  pendingExportBannerReport: CycleReport | null;
  dismissExportBanner: () => void;

  // Duolingo-style Streaks, Monthly Freezes & Friend Nudges
  streakSummary: PersonalStreakSummary;
  friendStreaks: FriendStreakProfile[];
  nudgeFriend: (toEmail: string, toName: string, streakDays: number) => Promise<void>;

  // Assets, Vault, Templates, Motivation, Settings
  createStudyAsset: (asset: Omit<StudyAsset, 'id' | 'uid' | 'createdAtMs'>) => Promise<void>;
  deleteStudyAsset: (asset: StudyAsset) => Promise<void>;
  saveTemplate: (template: TaskTemplate) => Promise<void>;
  cloneTemplate: (source: TaskTemplate) => Promise<void>;
  deleteTemplate: (templateId: string) => Promise<void>;
  saveVaultLink: (link: Omit<VaultLink, 'uid'>) => Promise<void>;
  deleteVaultLink: (linkId: string) => Promise<void>;
  togglePersonalVaultImportant: (link: VaultLink) => Promise<void>;
  saveUniversalVaultLink: (link: Omit<UniversalVaultLink, 'submittedByUid' | 'submittedByUsername'>) => Promise<void>;
  deleteUniversalVaultLink: (link: UniversalVaultLink) => Promise<void>;
  toggleUniversalVaultImportant: (link: UniversalVaultLink) => Promise<void>;
  saveImportantDateEntry: (entry: ImportantDateEntry) => Promise<void>;
  deleteImportantDateEntry: (entry: ImportantDateEntry) => Promise<void>;
  saveMotivationItem: (item: Omit<MotivationMediaItem, 'uid'>) => Promise<void>;
  deleteMotivationItem: (item: MotivationMediaItem) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
}

const DEFAULT_SETTINGS: Omit<UserSettings, 'uid'> = {
  email: '',
  displayName: 'Operator',
  username: '',
  photoURL: '',
  themeId: 'obsidian-cyan',
  fontPreset: 'spatial-sans',
  lockScreenDesktopUrl: null,
  lockScreenDesktopPath: null,
  lockScreenDesktopQuote: '',
  lockScreenDesktopAuthor: '',
  lockScreenMobileUrl: null,
  lockScreenMobilePath: null,
  lockScreenMobileQuote: '',
  lockScreenMobileAuthor: '',
  geminiChatUrl: 'https://gemini.google.com/app',
  geminiWebhookUrl: '',
  hasCompletedOnboarding: false,
  importantDates: {},
  importantDateItems: [],
  importantVaultIds: [],
  updatedAtMs: Date.now(),
};

const SANDBOX_STORAGE_KEY = 'obsidian_command_center_sandbox_v1';

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { pushToast } = useToast();

  const [sandboxMode, setSandboxMode] = useState<boolean>(!isFirebaseConfigured);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [whitelistStatus, setWhitelistStatus] = useState<WhitelistStatus>({
    checked: !isFirebaseConfigured,
    allowed: false,
    source: 'none',
    whitelistCount: 0,
    slotIndex: -1,
    workspaceId: DEFAULT_ADMIN_WORKSPACE_ID,
    isAdmin: false,
  });

  const [activePage, setActivePageState] = useState<PageId>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace(/^#\/?/, '') as PageId;
      const valid: PageId[] = [
        'command-center',
        'analytics',
        'templates',
        'vault',
        'motivation',
        'settings',
      ];
      if (valid.includes(hash)) return hash;
    }
    return 'command-center';
  });

  // Push browser history entries for intra-app page switches so mobile Back returns to prior G.R.I.N.D page instead of exiting the site
  const setActivePage = useCallback(
    (nextPage: PageId) => {
      setActivePageState((prev) => {
        if (prev === nextPage) return prev;
        if (typeof window !== 'undefined') {
          try {
            window.history.pushState(
              { grindPage: nextPage },
              '',
              `#/${nextPage}`
            );
          } catch {
            // ignore history restriction errors
          }
        }
        return nextPage;
      });
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const valid: PageId[] = [
      'command-center',
      'analytics',
      'templates',
      'vault',
      'motivation',
      'settings',
    ];
    try {
      if (!window.history.state?.grindPage) {
        window.history.replaceState(
          { grindPage: activePage },
          '',
          `#/${activePage}`
        );
      }
    } catch {
      // ignore history errors
    }

    const onPopState = (ev: PopStateEvent) => {
      const candidate =
        (ev.state?.grindPage as PageId | undefined) ||
        (window.location.hash.replace(/^#\/?/, '') as PageId);
      if (valid.includes(candidate)) {
        setActivePageState(candidate);
      } else {
        setActivePageState('command-center');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [gateCheckedForSession, setGateCheckedForSession] = useState<boolean>(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [cycleBoundaryTick, setCycleBoundaryTick] = useState<number>(0);

  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [sessions, setSessions] = useState<SessionLog[]>([]);
  const [reports, setReports] = useState<CycleReport[]>([]);
  const [assets, setAssets] = useState<StudyAsset[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([DEFAULT_STUDY_TEMPLATE]);
  const [vaultLinks, setVaultLinks] = useState<VaultLink[]>([]);
  const [universalVaultLinks, setUniversalVaultLinks] = useState<UniversalVaultLink[]>([]);
  const [universalDates, setUniversalDates] = useState<ImportantDateEntry[]>([]);
  const [friendStreaks, setFriendStreaks] = useState<FriendStreakProfile[]>([]);
  const [streakNudges, setStreakNudges] = useState<StreakNudge[]>([]);
  const [motivationMedia, setMotivationMedia] = useState<MotivationMediaItem[]>([]);
  const [settings, setSettings] = useState<UserSettings>({
    uid: '',
    ...DEFAULT_SETTINGS,
  });

  const [completionPrompt, setCompletionPrompt] = useState<TaskPromptState | null>(null);
  const [pendingExportBannerReport, setPendingExportBannerReport] =
    useState<CycleReport | null>(null);

  const exportInFlightRef = useRef<Set<string>>(new Set());
  const autoStopInFlightRef = useRef<Set<string>>(new Set());
  const notified10MinRef = useRef<Set<string>>(new Set());
  const notified23HrRef = useRef<Set<string>>(new Set());
  const reconciledOrphanRef = useRef<Set<string>>(new Set());
  const seenNudgeIdsRef = useRef<Set<string>>(new Set());

  const currentUser = useMemo(() => {
    if (sandboxMode) {
      return {
        uid: 'sandbox-operator',
        email: 'operator@obsidian-local.dev',
        displayName: 'Local Sandbox Operator',
        photoURL: '',
      };
    }
    if (!firebaseUser) return null;
    return {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName: firebaseUser.displayName || firebaseUser.email || 'Operator',
      photoURL: firebaseUser.photoURL || '',
    };
  }, [firebaseUser, sandboxMode]);

  const effectiveAllowed = sandboxMode || (Boolean(currentUser) && whitelistStatus.allowed);

  // Apply selected Control Studio theme & font preset smoothly to document root
  useEffect(() => {
    applyThemeAndFontToDocument(settings.themeId, settings.fontPreset);
  }, [settings.themeId, settings.fontPreset]);

  // Background monitor trigger (runs every 1s via ref without re-rendering AppProvider)
  const backgroundTickRef = useRef<() => void>(() => {});
  useEffect(() => {
    const id = window.setInterval(() => {
      backgroundTickRef.current();
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      setGateCheckedForSession(false);

      if (!u || !u.email) {
        setWhitelistStatus({
          checked: true,
          allowed: false,
          source: 'none',
          whitelistCount: 0,
          slotIndex: -1,
          workspaceId: DEFAULT_ADMIN_WORKSPACE_ID,
          isAdmin: false,
        });
        setAuthLoading(false);
        return;
      }

      const wl = await checkEmailWhitelist(u.email);
      setWhitelistStatus({ checked: true, ...wl });
      setAuthLoading(false);
    });

    return () => unsub();
  }, []);

  // Load Sandbox state from localStorage when sandboxMode is active
  useEffect(() => {
    if (!sandboxMode) return;
    try {
      const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        setCycles(parsed.cycles || []);
        setSessions(parsed.sessions || []);
        setReports(parsed.reports || []);
        setAssets(parsed.assets || []);
        setTemplates([DEFAULT_STUDY_TEMPLATE, ...(parsed.personalTemplates || [])]);
        setVaultLinks(parsed.vaultLinks || []);
        setUniversalVaultLinks(parsed.universalVaultLinks || []);
        setUniversalDates(parsed.universalDates || []);
        setMotivationMedia(parsed.motivationMedia || []);
        setSettings({
          uid: 'sandbox-operator',
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
        });
      } else {
        setSettings({
          uid: 'sandbox-operator',
          ...DEFAULT_SETTINGS,
          email: 'operator@obsidian-local.dev',
          displayName: 'Local Sandbox Operator',
        });
      }
    } catch {
      // Ignore malformed sandbox storage
    }
  }, [sandboxMode]);

  // Persist Sandbox state
  useEffect(() => {
    if (!sandboxMode) return;
    const personalTemplates = templates.filter((t) => !t.isGlobalDefault);
    localStorage.setItem(
      SANDBOX_STORAGE_KEY,
      JSON.stringify({
        cycles,
        sessions,
        reports,
        assets,
        personalTemplates,
        vaultLinks,
        universalVaultLinks,
        universalDates,
        motivationMedia,
        settings,
      })
    );
  }, [
    sandboxMode,
    cycles,
    sessions,
    reports,
    assets,
    templates,
    vaultLinks,
    universalVaultLinks,
    universalDates,
    motivationMedia,
    settings,
  ]);

  // Real-time Firestore subscriptions strictly isolated per authenticated uid
  useEffect(() => {
    if (!isFirebaseConfigured || sandboxMode) return;
    if (!currentUser || !whitelistStatus.allowed) {
      setCycles([]);
      setSessions([]);
      setReports([]);
      setAssets([]);
      setTemplates([DEFAULT_STUDY_TEMPLATE]);
      setVaultLinks([]);
      setUniversalVaultLinks([]);
      setUniversalDates([]);
      setMotivationMedia([]);
      setSettings({ uid: '', ...DEFAULT_SETTINGS });
      setCompletionPrompt(null);
      setPendingExportBannerReport(null);
      setIsLocked(false);
      return;
    }

    const uid = currentUser.uid;
    setCycles([]);
    setSessions([]);
    setReports([]);
    setAssets([]);
    setTemplates([DEFAULT_STUDY_TEMPLATE]);
    setVaultLinks([]);
    setUniversalVaultLinks([]);
    setUniversalDates([]);
    setMotivationMedia([]);
    setCompletionPrompt(null);
    setPendingExportBannerReport(null);

    const unsubs = [
      subscribeUserSettings(
        uid,
        {
          ...DEFAULT_SETTINGS,
          email: currentUser.email,
          displayName: currentUser.displayName,
          photoURL: currentUser.photoURL,
        },
        (data) => setSettings(data)
      ),
      subscribeCycles(uid, setCycles),
      subscribeSessions(uid, setSessions),
      subscribeReports(uid, setReports),
      subscribeAssets(uid, setAssets),
      subscribeTemplates(uid, setTemplates),
      subscribeVaultLinks(uid, setVaultLinks),
      subscribeUniversalVault(setUniversalVaultLinks),
      subscribeUniversalDates(setUniversalDates),
      subscribeFriendStreaks(setFriendStreaks),
      subscribeStreakNudges(setStreakNudges),
      subscribeMotivationMedia(uid, setMotivationMedia),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser, whitelistStatus.allowed]);

  // Personal post-sign-in Welcome Screen (only if user uploaded custom lock image for current viewport)
  useEffect(() => {
    if (!effectiveAllowed || !settings.uid || gateCheckedForSession) return;
    const isMobileViewport = window.innerWidth < 768;
    const hasPersonalLock = isMobileViewport
      ? Boolean(settings.lockScreenMobileUrl)
      : Boolean(settings.lockScreenDesktopUrl);

    setIsLocked(hasPersonalLock);
    setGateCheckedForSession(true);
    if (!settings.hasCompletedOnboarding) {
      setShowOnboarding(true);
    }
  }, [effectiveAllowed, settings, gateCheckedForSession]);

  const activeCycle = useMemo(() => {
    const t = Date.now();
    return (
      cycles.find(
        (c) =>
          (c.status === 'ACTIVE' || c.status === 'PAUSED') && t < c.endsAtMs
      ) || null
    );
  }, [cycles, cycleBoundaryTick]);

  const persistCycle = useCallback(
    async (cycle: Cycle) => {
      setCycles((prev) => {
        const idx = prev.findIndex((c) => c.id === cycle.id);
        const next =
          idx === -1
            ? [cycle, ...prev]
            : prev.map((c, i) => (i === idx ? cycle : c));
        if (sandboxMode) {
          try {
            const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            localStorage.setItem(
              SANDBOX_STORAGE_KEY,
              JSON.stringify({ ...parsed, cycles: next })
            );
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });
      if (!sandboxMode && currentUser) {
        await upsertCycle(currentUser.uid, cycle);
      }
    },
    [sandboxMode, currentUser]
  );

  const persistSession = useCallback(
    async (session: SessionLog) => {
      if (sandboxMode) {
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.id === session.id);
          const next =
            idx === -1
              ? [...prev, session]
              : prev.map((s, i) => (i === idx ? session : s));
          try {
            const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            localStorage.setItem(
              SANDBOX_STORAGE_KEY,
              JSON.stringify({ ...parsed, sessions: next })
            );
          } catch {
            // ignore storage quota errors
          }
          return next;
        });
        return;
      }
      if (currentUser) {
        await upsertSession(currentUser.uid, session);
      }
    },
    [sandboxMode, currentUser]
  );

  const persistReport = useCallback(
    async (report: CycleReport) => {
      // Optimistically update local state immediately so Compiled Markdown Preview stays live & switching pages preserves edits
      setReports((prev) => {
        const idx = prev.findIndex((r) => r.id === report.id);
        if (idx === -1) return [report, ...prev];
        const next = [...prev];
        next[idx] = report;
        return next;
      });
      if (!sandboxMode && currentUser) {
        await upsertReport(currentUser.uid, report);
      }
    },
    [sandboxMode, currentUser]
  );

  // Helper to rebuild or initialize a cycle's Markdown report
  const syncReportForCycle = useCallback(
    async (
      cycle: Cycle,
      nextSessions: SessionLog[],
      overrideReport?: Partial<CycleReport>
    ): Promise<CycleReport> => {
      const existing = reports.find((r) => r.cycleId === cycle.id);
      const cycleAssets = assets.filter((a) => a.cycleId === cycle.id);

      const merged: CycleReport = {
        id: cycle.id,
        uid: cycle.uid,
        cycleId: cycle.id,
        cycleLabel: cycle.label,
        cycleStartedAtMs: cycle.startedAtMs,
        cycleEndsAtMs: cycle.endsAtMs,
        cycleStatus: cycle.status,
        taskEntries: overrideReport?.taskEntries ?? existing?.taskEntries ?? [],
        overallWins: overrideReport?.overallWins ?? existing?.overallWins ?? '',
        overallBlockers:
          overrideReport?.overallBlockers ?? existing?.overallBlockers ?? '',
        nextCycleFocus:
          overrideReport?.nextCycleFocus ?? existing?.nextCycleFocus ?? '',
        reportAttachments:
          overrideReport?.reportAttachments ?? existing?.reportAttachments ?? [],
        markdownContent: '',
        locked: overrideReport?.locked ?? existing?.locked ?? false,
        lockedAtMs: overrideReport?.lockedAtMs ?? existing?.lockedAtMs ?? null,
        exportedToGemini:
          overrideReport?.exportedToGemini ?? existing?.exportedToGemini ?? false,
        exportedAtMs: overrideReport?.exportedAtMs ?? existing?.exportedAtMs ?? null,
        updatedAtMs: Date.now(),
      };

      merged.markdownContent = compileCycleMarkdownReport({
        cycle,
        sessions: nextSessions,
        report: merged,
        assets: cycleAssets,
      });

      await persistReport(merged);
      return merged;
    },
    [reports, assets, persistReport]
  );

  // Timers run continuously across refresh and close/reopen using persisted Firebase timestamps.

  const exportReportToGemini = useCallback(
    async (cycleId: string, silent = false) => {
      const cycle = cycles.find((c) => c.id === cycleId);
      if (!cycle) return;
      const compiled = await syncReportForCycle(cycle, sessions, {
        locked: true,
        lockedAtMs: Date.now(),
      });

      const res = await triggerGeminiExportWorkflow({
        report: compiled,
        geminiChatUrl: settings.geminiChatUrl,
        geminiWebhookUrl: settings.geminiWebhookUrl,
      });

      const updated: CycleReport = {
        ...compiled,
        locked: true,
        lockedAtMs: compiled.lockedAtMs || Date.now(),
        exportedToGemini: true,
        exportedAtMs: Date.now(),
      };
      await persistReport(updated);

      if (!res.openedGeminiTab) {
        setPendingExportBannerReport(updated);
      }

      if (!silent || !res.openedGeminiTab) {
        pushToast({
          type: 'success',
          title: '24h Cycle Report Locked & Ready for Gemini',
          description: res.copiedToClipboard
            ? 'Formatted Markdown copied to clipboard and Gemini export triggered.'
            : 'Markdown report locked. Download or copy from Reports View.',
          actionLabel: 'Download .md',
          onAction: () =>
            downloadMarkdownFile(`cycle-report-${cycle.dateKey}.md`, updated.markdownContent),
        });
      }
    },
    [cycles, sessions, settings, syncReportForCycle, persistReport, pushToast]
  );

  // Automatic 24-hour completion & unexported next-day report detection (triggered cleanly via effect & 1s ref)
  const checkCycleCompletionAndExports = useCallback(() => {
    if (!effectiveAllowed || cycles.length === 0) return;
    const now = Date.now();

    for (const cycle of cycles) {
      if (exportInFlightRef.current.has(cycle.id)) continue;

      const isExpiredActive =
        (cycle.status === 'ACTIVE' || cycle.status === 'PAUSED') &&
        now >= cycle.endsAtMs;

      const existingReport = reports.find((r) => r.cycleId === cycle.id);
      const isUnexportedCompleted =
        cycle.status === 'COMPLETED' && existingReport && !existingReport.exportedToGemini;

      if (isExpiredActive) {
        exportInFlightRef.current.add(cycle.id);
        setCycleBoundaryTick((t) => t + 1);
        const finalizeExpired = async () => {
          const cappedEnd = Math.min(cycle.endsAtMs, now);
          const updatedTasks = cycle.tasks.map((t) => {
            if (t.status !== 'ACTIVE' || !t.startedAtMs) return t;
            const delta = Math.max(0, Math.floor((cappedEnd - t.startedAtMs) / 1000));
            return {
              ...t,
              status: 'PAUSED' as const,
              actualSeconds: t.actualSeconds + delta,
              startedAtMs: null,
            };
          });

          const updatedSessions: SessionLog[] = [];
          for (const s of sessions) {
            if (s.cycleId === cycle.id && s.endTimeMs === null) {
              const closed: SessionLog = {
                ...s,
                endTimeMs: cappedEnd,
                durationSeconds: Math.max(
                  0,
                  Math.floor((cappedEnd - s.startTimeMs) / 1000)
                ),
                lastHeartbeatMs: cappedEnd,
              };
              await persistSession(closed);
              updatedSessions.push(closed);
            } else {
              updatedSessions.push(s);
            }
          }

          const finishedCycle: Cycle = {
            ...cycle,
            status: 'COMPLETED',
            endedAtMs: cycle.endsAtMs,
            activeTaskId: null,
            tasks: updatedTasks,
            updatedAtMs: Date.now(),
          };
          await persistCycle(finishedCycle);
          const compiled = await syncReportForCycle(finishedCycle, updatedSessions, {
            locked: true,
            lockedAtMs: Date.now(),
          });
          const res = await triggerGeminiExportWorkflow({
            report: compiled,
            geminiChatUrl: settings.geminiChatUrl,
            geminiWebhookUrl: settings.geminiWebhookUrl,
          });
          await persistReport({
            ...compiled,
            exportedToGemini: true,
            exportedAtMs: Date.now(),
          });
          setPendingExportBannerReport(compiled);
          pushToast({
            type: 'success',
            title: '24-Hour Master Cycle Completed!',
            description: res.copiedToClipboard
              ? 'Report locked, Markdown copied to clipboard, and Gemini export launched.'
              : 'Report locked and ready for Gemini export.',
            actionLabel: 'Download .md',
            onAction: () =>
              downloadMarkdownFile(
                `cycle-report-${finishedCycle.dateKey}.md`,
                compiled.markdownContent
              ),
          });
        };
        void finalizeExpired();
      } else if (isUnexportedCompleted) {
        exportInFlightRef.current.add(cycle.id);
        void exportReportToGemini(cycle.id, false);
      }
    }
  }, [
    effectiveAllowed,
    cycles,
    sessions,
    reports,
    settings,
    persistSession,
    persistCycle,
    syncReportForCycle,
    persistReport,
    pushToast,
    exportReportToGemini,
  ]);

  useEffect(() => {
    checkCycleCompletionAndExports();
  }, [checkCycleCompletionAndExports]);

  // Pause specific running task (if targetTaskId supplied) or ALL running tasks cleanly
  const pauseActiveTask = useCallback(
    async (reasonLabel?: string, targetTaskId?: string) => {
      if (!activeCycle) return;
      const runningIds = targetTaskId
        ? activeCycle.tasks
            .filter((t) => t.id === targetTaskId && t.status === 'ACTIVE')
            .map((t) => t.id)
        : activeCycle.tasks
            .filter(
              (t) =>
                (t.status === 'ACTIVE' && t.startedAtMs) ||
                t.id === activeCycle.activeTaskId
            )
            .map((t) => t.id);

      const uniqueIds = Array.from(new Set(runningIds));
      if (uniqueIds.length === 0) return;

      const pauseTime = Date.now();
      let nextSessions = [...sessions];

      for (const tid of uniqueIds) {
        const openSession = nextSessions.find(
          (s) => s.cycleId === activeCycle.id && s.taskId === tid && s.endTimeMs === null
        );
        if (openSession) {
          const dur = Math.max(0, Math.floor((pauseTime - openSession.startTimeMs) / 1000));
          const closed: SessionLog = {
            ...openSession,
            endTimeMs: pauseTime,
            durationSeconds: dur,
            lastHeartbeatMs: pauseTime,
          };
          await persistSession(closed);
          nextSessions = nextSessions.map((s) => (s.id === closed.id ? closed : s));
        }
      }

      const idSet = new Set(uniqueIds);
      const updatedTasks = activeCycle.tasks.map((t) => {
        if (!idSet.has(t.id)) return t;
        const delta = t.startedAtMs
          ? Math.max(0, Math.floor((pauseTime - t.startedAtMs) / 1000))
          : 0;
        return {
          ...t,
          status: 'PAUSED' as const,
          actualSeconds: t.actualSeconds + delta,
          startedAtMs: null,
        };
      });

      const stillRunning = updatedTasks.find(
        (t) => t.status === 'ACTIVE' && t.startedAtMs
      );

      // Keep the 24-hour master cycle ACTIVE; only targeted task timers pause
      const updatedCycle: Cycle = {
        ...activeCycle,
        status: 'ACTIVE',
        activeTaskId: stillRunning ? stillRunning.id : null,
        lastHeartbeatMs: pauseTime,
        tasks: updatedTasks,
        updatedAtMs: pauseTime,
      };
      await persistCycle(updatedCycle);
      await syncReportForCycle(updatedCycle, nextSessions);

      if (reasonLabel) {
        pushToast({
          type: 'info',
          title: 'Timer Auto-Paused',
          description: reasonLabel,
        });
      }
    },
    [activeCycle, sessions, persistSession, persistCycle, syncReportForCycle, pushToast]
  );

  // Heartbeat every 10 seconds for ALL simultaneously running tasks
  useEffect(() => {
    if (!effectiveAllowed || !activeCycle) return;
    const runningTaskIds = activeCycle.tasks
      .filter((t) => t.status === 'ACTIVE' && t.startedAtMs)
      .map((t) => t.id);
    if (runningTaskIds.length === 0) return;

    const intervalId = window.setInterval(() => {
      const hb = Date.now();
      const idSet = new Set(runningTaskIds);
      for (const s of sessions) {
        if (s.cycleId === activeCycle.id && s.endTimeMs === null && idSet.has(s.taskId)) {
          void persistSession({
            ...s,
            lastHeartbeatMs: hb,
            durationSeconds: Math.max(0, Math.floor((hb - s.startTimeMs) / 1000)),
          });
        }
      }
      if (!sandboxMode && currentUser) {
        void updateCycleFields(currentUser.uid, activeCycle.id, {
          lastHeartbeatMs: hb,
        });
      }
    }, 10000);

    return () => window.clearInterval(intervalId);
  }, [effectiveAllowed, activeCycle, sessions, persistSession, sandboxMode, currentUser]);

  // Automatically restore orphaned logged-session tasks into today's activeCycle (recovers overwritten queues)
  useEffect(() => {
    if (!effectiveAllowed || !activeCycle) return;
    const existingIds = new Set(activeCycle.tasks.map((t) => t.id));
    const orphanedSessions = sessions
      .filter((s) => s.cycleId === activeCycle.id && !existingIds.has(s.taskId))
      .sort((a, b) => a.startTimeMs - b.startTimeMs);

    if (orphanedSessions.length === 0) return;

    const grouped = new Map<
      string,
      {
        taskId: string;
        taskName: string;
        category: TaskCategory;
        closedSeconds: number;
        openStartMs: number | null;
      }
    >();

    for (const s of orphanedSessions) {
      const prev = grouped.get(s.taskId) || {
        taskId: s.taskId,
        taskName: s.taskName,
        category: s.category || 'Jobs',
        closedSeconds: 0,
        openStartMs: null,
      };
      if (s.endTimeMs === null) {
        prev.openStartMs = prev.openStartMs ?? s.startTimeMs;
      } else {
        prev.closedSeconds += Math.max(0, s.durationSeconds);
      }
      grouped.set(s.taskId, prev);
    }

    const recoverable = Array.from(grouped.values()).filter(
      (g) => g.closedSeconds > 0 || g.openStartMs !== null
    );
    if (recoverable.length === 0) return;

    const reconcileKey = `${activeCycle.id}::${recoverable
      .map((r) => `${r.taskId}:${r.closedSeconds}`)
      .join(',')}`;
    if (reconciledOrphanRef.current.has(reconcileKey)) return;
    reconciledOrphanRef.current.add(reconcileKey);

    const restoreOrphans = async () => {
      const recoveredTasks: CycleTask[] = recoverable.map((g, i) => ({
        id: g.taskId,
        priority: i + 1,
        name: g.taskName,
        description: 'Recovered from today’s preserved session history',
        category: g.category,
        plannedMinutes: Math.max(15, Math.ceil((g.closedSeconds + 60) / 60)),
        plannedSeconds: Math.max(900, g.closedSeconds),
        actualSeconds: g.closedSeconds,
        status: g.openStartMs ? ('ACTIVE' as const) : ('PAUSED' as const),
        startedAtMs: g.openStartMs,
        completedAtMs: null,
      }));

      const merged = [...recoveredTasks, ...activeCycle.tasks].map((t, idx) => ({
        ...t,
        priority: idx + 1,
      }));
      const nextActiveTask = merged.find(
        (t) => t.status === 'ACTIVE' && t.startedAtMs
      );

      const updatedCycle: Cycle = {
        ...activeCycle,
        activeTaskId: nextActiveTask ? nextActiveTask.id : activeCycle.activeTaskId,
        tasks: merged,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updatedCycle);
      await syncReportForCycle(updatedCycle, sessions);

      pushToast({
        type: 'success',
        title: `Restored ${recoveredTasks.length} Logged Task(s)`,
        description:
          'Recovered your earlier logged sessions back into Overview & Reports View automatically.',
      });
    };

    void restoreOrphans();
  }, [effectiveAllowed, activeCycle, sessions, persistCycle, syncReportForCycle, pushToast]);

  // Auto-stop running tasks independently when each reaches its planned target span
  const checkActiveTaskTimersAndAlerts = useCallback(() => {
    if (!effectiveAllowed || !activeCycle) return;
    const now = Date.now();

    const runningTasks = activeCycle.tasks.filter(
      (t) => t.status === 'ACTIVE' && t.startedAtMs
    );

    const reachedTasks: Array<{ task: CycleTask; targetSeconds: number }> = [];

    for (const runningTask of runningTasks) {
      if (!runningTask.startedAtMs) continue;
      const targetSeconds = getTaskTargetSeconds(runningTask);
      if (targetSeconds <= 0) continue;

      const delta = Math.max(0, Math.floor((now - runningTask.startedAtMs) / 1000));
      const totalElapsed = runningTask.actualSeconds + delta;
      const remaining = targetSeconds - totalElapsed;

      // 10-minute remaining chime + notification per task
      if (targetSeconds > 600 && remaining > 0 && remaining <= 600) {
        const warnKey = `${activeCycle.id}_${runningTask.id}_${targetSeconds}`;
        if (!notified10MinRef.current.has(warnKey)) {
          notified10MinRef.current.add(warnKey);
          playAlertTone('task-10m');
          pushToast({
            type: 'warning',
            title: `10 Minutes Left: ${runningTask.name}`,
            description:
              'Less than 10 minutes remain on your planned task timer. Wrap up or prepare Extra Time.',
          });
          triggerDesktopBrowserNotification(
            `10 Minutes Remaining — ${runningTask.name}`,
            'Wrap up this task before its timer stops automatically.'
          );
        }
      }

      if (totalElapsed >= targetSeconds) {
        const lockKey = `${activeCycle.id}_${runningTask.id}_${targetSeconds}`;
        if (!autoStopInFlightRef.current.has(lockKey)) {
          autoStopInFlightRef.current.add(lockKey);
          reachedTasks.push({ task: runningTask, targetSeconds });
        }
      }
    }

    if (reachedTasks.length > 0) {
      const stopReachedTasks = async () => {
        let nextSessions = [...sessions];
        const stoppedMap = new Map<string, number>();

        for (const { task, targetSeconds } of reachedTasks) {
          const remainingAtStart = Math.max(0, targetSeconds - task.actualSeconds);
          const exactStopMs = task.startedAtMs! + remainingAtStart * 1000;
          stoppedMap.set(task.id, targetSeconds);

          const openSession = nextSessions.find(
            (s) =>
              s.cycleId === activeCycle.id &&
              s.taskId === task.id &&
              s.endTimeMs === null
          );
          if (openSession) {
            const closed: SessionLog = {
              ...openSession,
              endTimeMs: Math.max(openSession.startTimeMs, exactStopMs),
              durationSeconds: Math.max(
                0,
                Math.floor(
                  (Math.max(openSession.startTimeMs, exactStopMs) -
                    openSession.startTimeMs) /
                    1000
                )
              ),
              lastHeartbeatMs: exactStopMs,
            };
            await persistSession(closed);
            nextSessions = nextSessions.map((s) => (s.id === closed.id ? closed : s));
          }
        }

        const updatedTasks = activeCycle.tasks.map((t) =>
          stoppedMap.has(t.id)
            ? {
                ...t,
                status: 'PAUSED' as const,
                actualSeconds: stoppedMap.get(t.id)!,
                startedAtMs: null,
              }
            : t
        );
        const remainingRunning = updatedTasks.find(
          (t) => t.status === 'ACTIVE' && t.startedAtMs
        );

        const updatedCycle: Cycle = {
          ...activeCycle,
          status: 'ACTIVE',
          activeTaskId: remainingRunning ? remainingRunning.id : null,
          lastHeartbeatMs: Date.now(),
          tasks: updatedTasks,
          updatedAtMs: Date.now(),
        };
        await persistCycle(updatedCycle);
        await syncReportForCycle(updatedCycle, nextSessions);

        for (const { task, targetSeconds } of reachedTasks) {
          pushToast({
            type: 'warning',
            title: `Planned Timer Finished: ${task.name}`,
            description: `Stopped cleanly at ${formatCompactTimerSpan(
              targetSeconds
            )}. Add Extra Time if you need more, or click Complete.`,
          });
          playAlertTone('task-complete');
          triggerDesktopBrowserNotification(
            `Task Timer Finished: ${task.name}`,
            `Reached planned target (${formatCompactTimerSpan(
              targetSeconds
            )}). Add Extra Time or mark Complete.`
          );
        }
      };

      void stopReachedTasks();
    }

    // Check 23rd-Hour milestone (final 1 hour before 24h cycle locks!)
    const elapsedMs = now - activeCycle.startedAtMs;
    if (elapsedMs >= 23 * 3600 * 1000 && now < activeCycle.endsAtMs) {
      if (!notified23HrRef.current.has(activeCycle.id)) {
        notified23HrRef.current.add(activeCycle.id);
        playAlertTone('hour-23');
        pushToast({
          type: 'warning',
          title: '23rd Hour Entered — Update Your Markdown Report!',
          description:
            'Less than 1 hour left before this cycle locks & exports to Gemini. Log all task notes in Reports View now.',
          actionLabel: 'Open Reports (.md)',
          onAction: () => setActivePage('analytics'),
        });
        triggerDesktopBrowserNotification(
          'G.R.I.N.D — 23rd Hour Reached',
          'Log your task-by-task Markdown notes before the 24h cycle permanently locks!'
        );
      }
    }
  }, [
    effectiveAllowed,
    activeCycle,
    sessions,
    persistSession,
    persistCycle,
    syncReportForCycle,
    pushToast,
  ]);

  useEffect(() => {
    backgroundTickRef.current = () => {
      checkCycleCompletionAndExports();
      checkActiveTaskTimersAndAlerts();
    };
  }, [checkCycleCompletionAndExports, checkActiveTaskTimersAndAlerts]);

  // Continuous background operation: active task & 24h timers rely on persisted Firebase timestamps
  // and remain running across page refreshes or closing/reopening the app until paused, completed, or stopped.

  const signInWithGoogle = useCallback(async () => {
    if (!auth) return;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Sign-In Cancelled or Failed',
        description: err instanceof Error ? err.message : 'Unable to sign in with Google.',
      });
    }
  }, [pushToast]);

  const signOutUser = useCallback(async () => {
    if (sandboxMode) {
      setSandboxMode(false);
      return;
    }
    if (auth) {
      await signOut(auth);
    }
  }, [sandboxMode]);

  const buildTasksFromTemplateId = useCallback(
    (templateId?: string | 'yesterday' | 'empty'): {
      tasks: CycleTask[];
      templateName: string;
      usedTemplateId: string | null;
    } => {
      if (templateId === 'empty') {
        return { tasks: [], templateName: 'Empty Queue', usedTemplateId: null };
      }
      if (templateId === 'yesterday') {
        const lastCycle = cycles.find((c) => c.id !== activeCycle?.id);
        if (lastCycle && lastCycle.tasks.length > 0) {
          return {
            tasks: lastCycle.tasks.map((t, i) => ({
              id: createId('task'),
              priority: i + 1,
              name: t.name,
              description: t.description,
              category: t.category,
              plannedMinutes: t.plannedMinutes,
              plannedSeconds: t.plannedSeconds,
              actualSeconds: 0,
              status: 'IDLE',
              startedAtMs: null,
              completedAtMs: null,
            })),
            templateName: `Same as Yesterday (${lastCycle.dateKey})`,
            usedTemplateId: 'yesterday',
          };
        }
      }
      const chosen =
        templates.find((t) => t.id === templateId) ||
        templates.find((t) => t.isGlobalDefault) ||
        DEFAULT_STUDY_TEMPLATE;

      return {
        tasks: [...chosen.tasks]
          .sort((a, b) => a.priority - b.priority)
          .map((t, idx) => ({
            id: createId('task'),
            priority: idx + 1,
            name: t.name,
            description: t.description,
            category: t.category,
            plannedMinutes: t.plannedMinutes,
            plannedSeconds: t.plannedSeconds,
            actualSeconds: 0,
            status: 'IDLE',
            startedAtMs: null,
            completedAtMs: null,
          })),
        templateName: chosen.name,
        usedTemplateId: chosen.id,
      };
    },
    [cycles, activeCycle, templates]
  );

  const startNewCycle = useCallback(
    async (templateId?: string | 'yesterday' | 'empty'): Promise<Cycle | null> => {
      if (!currentUser) return null;
      if (activeCycle) {
        pushToast({
          type: 'warning',
          title: 'Active 24h Cycle Already Running',
          description: 'Complete or Emergency Stop the current cycle before starting a new one.',
        });
        return activeCycle;
      }

      const anchoredNow = sandboxMode
        ? Date.now()
        : await fetchServerAnchoredNowMs(currentUser.uid);

      const { tasks, templateName, usedTemplateId } =
        buildTasksFromTemplateId(templateId);

      const newCycle: Cycle = {
        id: createId('cycle'),
        uid: currentUser.uid,
        label: buildCycleLabel(anchoredNow),
        dateKey: toDateKey(anchoredNow),
        startedAtMs: anchoredNow,
        endsAtMs: anchoredNow + TWENTY_FOUR_HOURS_MS,
        endedAtMs: null,
        lastHeartbeatMs: anchoredNow,
        status: 'ACTIVE',
        emergencyReason: null,
        templateIdUsed: usedTemplateId,
        templateNameUsed: templateName,
        activeTaskId: null,
        tasks,
        createdAtMs: anchoredNow,
        updatedAtMs: anchoredNow,
      };

      await persistCycle(newCycle);
      await syncReportForCycle(newCycle, sessions);
      pushToast({
        type: 'success',
        title: '24-Hour Master Cycle Initialized',
        description: `Anchored for 24 hours (${templateName}).`,
      });
      return newCycle;
    },
    [
      currentUser,
      activeCycle,
      sandboxMode,
      buildTasksFromTemplateId,
      persistCycle,
      syncReportForCycle,
      sessions,
      pushToast,
    ]
  );

  const applyTemplateToActiveCycle = useCallback(
    async (templateId: string | 'yesterday') => {
      if (!activeCycle) {
        await startNewCycle(templateId);
        return;
      }

      const { tasks: incomingTasks, templateName } =
        buildTasksFromTemplateId(templateId);

      // NEVER overwrite started/logged/completed tasks; merge new template tasks safely into today's cycle
      const existingTasks = activeCycle.tasks;
      const existingNames = new Set(
        existingTasks.map((t) => t.name.trim().toLowerCase())
      );

      const additions = incomingTasks.filter(
        (t) => !existingNames.has(t.name.trim().toLowerCase())
      );

      if (additions.length === 0) {
        pushToast({
          type: 'info',
          title: 'All Tasks Already in Today’s Queue',
          description: `"${templateName}" tasks are already present on this cycle.`,
        });
        return;
      }

      const mergedTasks = [...existingTasks, ...additions].map((t, idx) => ({
        ...t,
        priority: idx + 1,
      }));

      const prevNames = (activeCycle.templateNameUsed || '')
        .split(' + ')
        .map((n) => n.trim())
        .filter(Boolean);
      if (!prevNames.includes(templateName)) {
        prevNames.push(templateName);
      }

      const updated: Cycle = {
        ...activeCycle,
        tasks: mergedTasks,
        templateNameUsed: prevNames.join(' + ') || templateName,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
      await syncReportForCycle(updated, sessions);
      pushToast({
        type: 'success',
        title: `Added "${templateName}" (+${additions.length} tasks)`,
        description:
          'All existing tasks and logged progress for today were preserved.',
      });
    },
    [
      activeCycle,
      startNewCycle,
      buildTasksFromTemplateId,
      persistCycle,
      syncReportForCycle,
      sessions,
      pushToast,
    ]
  );

  const addTaskToActiveCycle = useCallback(
    async (task: {
      name: string;
      description?: string;
      category: TaskCategory;
      plannedMinutes: number;
      plannedSeconds?: number;
    }) => {
      if (!activeCycle) return;
      const targetSecs =
        task.plannedSeconds && task.plannedSeconds > 0
          ? Math.round(task.plannedSeconds)
          : Math.max(10, Math.round(task.plannedMinutes * 60));
      const newTask: CycleTask = {
        id: createId('task'),
        priority: activeCycle.tasks.length + 1,
        name: task.name.trim(),
        description: task.description?.trim(),
        category: task.category,
        plannedMinutes: Math.max(1, Math.round(targetSecs / 60)),
        plannedSeconds: targetSecs,
        actualSeconds: 0,
        status: 'IDLE',
        startedAtMs: null,
        completedAtMs: null,
      };
      const updated: Cycle = {
        ...activeCycle,
        tasks: [...activeCycle.tasks, newTask],
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
      await syncReportForCycle(updated, sessions);
      pushToast({ type: 'success', title: 'Task added to active cycle' });
    },
    [activeCycle, persistCycle, syncReportForCycle, sessions, pushToast]
  );

  const updateActiveCycleTask = useCallback(
    async (
      taskId: string,
      patch: Partial<
        Pick<
          CycleTask,
          'name' | 'description' | 'category' | 'plannedMinutes' | 'plannedSeconds'
        >
      >
    ) => {
      if (!activeCycle) return;
      const updated: Cycle = {
        ...activeCycle,
        tasks: activeCycle.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
      await syncReportForCycle(updated, sessions);
    },
    [activeCycle, persistCycle, syncReportForCycle, sessions]
  );

  const addExtraTimeToTask = useCallback(
    async (taskId: string, extraSeconds: number) => {
      if (!activeCycle || extraSeconds <= 0) return;
      const task = activeCycle.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const baseTarget = getTaskTargetSeconds(task);
      const nextTargetSeconds = baseTarget + Math.round(extraSeconds);
      const updatedTasks = activeCycle.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              plannedSeconds: nextTargetSeconds,
              plannedMinutes: Math.max(1, Math.round(nextTargetSeconds / 60)),
              status: t.status === 'COMPLETED' ? ('PAUSED' as const) : t.status,
              completedAtMs: t.status === 'COMPLETED' ? null : t.completedAtMs,
            }
          : t
      );
      const updatedCycle: Cycle = {
        ...activeCycle,
        tasks: updatedTasks,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updatedCycle);
      await syncReportForCycle(updatedCycle, sessions);
      pushToast({
        type: 'success',
        title: `Added +${formatCompactTimerSpan(extraSeconds)} Extra Time`,
        description: `New target for "${task.name}" is ${formatCompactTimerSpan(nextTargetSeconds)}.`,
      });
    },
    [activeCycle, persistCycle, syncReportForCycle, sessions, pushToast]
  );

  const deleteActiveCycleTask = useCallback(
    async (taskId: string) => {
      if (!activeCycle || !currentUser) return;
      const target = activeCycle.tasks.find((t) => t.id === taskId);
      if (!target) return;

      const taskSessions = sessions.filter(
        (s) => s.cycleId === activeCycle.id && s.taskId === taskId
      );
      const nextSessions = sessions.filter(
        (s) => !(s.cycleId === activeCycle.id && s.taskId === taskId)
      );

      if (taskSessions.length > 0) {
        if (sandboxMode) {
          setSessions(nextSessions);
        } else {
          await Promise.all(
            taskSessions.map((s) => removeSessionDoc(currentUser.uid, s.id))
          );
          setSessions(nextSessions);
        }
      }

      const filtered = activeCycle.tasks
        .filter((t) => t.id !== taskId)
        .map((t, idx) => ({ ...t, priority: idx + 1 }));
      const nextRunning = filtered.find(
        (t) => t.status === 'ACTIVE' && t.startedAtMs
      );

      const updated: Cycle = {
        ...activeCycle,
        activeTaskId:
          activeCycle.activeTaskId === taskId
            ? nextRunning?.id || null
            : activeCycle.activeTaskId,
        tasks: filtered,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
      await syncReportForCycle(updated, nextSessions);
      pushToast({
        type: 'info',
        title: `Deleted Task: ${target.name}`,
        description:
          taskSessions.length > 0
            ? 'Removed task and its logged sessions from today’s cycle & report.'
            : 'Removed task from active queue.',
      });
    },
    [activeCycle, currentUser, sessions, sandboxMode, persistCycle, syncReportForCycle, pushToast]
  );

  const reorderActiveCycleTasks = useCallback(
    async (orderedIds: string[]) => {
      if (!activeCycle) return;
      const map = new Map(activeCycle.tasks.map((t) => [t.id, t]));
      const reordered = orderedIds
        .map((id, idx) => {
          const item = map.get(id);
          return item ? { ...item, priority: idx + 1 } : null;
        })
        .filter((x): x is CycleTask => Boolean(x));

      const updated: Cycle = {
        ...activeCycle,
        tasks: reordered,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
    },
    [activeCycle, persistCycle]
  );

  const startOrResumeTask = useCallback(
    async (taskId: string) => {
      if (!activeCycle || !currentUser) return;
      const now = Date.now();
      if (now >= activeCycle.endsAtMs) return;

      const targetTask = activeCycle.tasks.find((t) => t.id === taskId);
      if (!targetTask) return;

      // Do nothing if this exact task is already running simultaneously
      if (targetTask.status === 'ACTIVE' && targetTask.startedAtMs) {
        return;
      }

      const targetSecs = getTaskTargetSeconds(targetTask);
      if (targetSecs > 0 && targetTask.actualSeconds >= targetSecs) {
        pushToast({
          type: 'info',
          title: 'Planned Task Timer Complete',
          description: `Add + Extra Time on "${targetTask.name}" if you want to log additional time, or click Complete.`,
        });
        return;
      }

      const newSession: SessionLog = {
        id: createId('sess'),
        uid: currentUser.uid,
        cycleId: activeCycle.id,
        taskId: targetTask.id,
        taskName: targetTask.name,
        category: targetTask.category,
        startTimeMs: now,
        endTimeMs: null,
        durationSeconds: 0,
        lastHeartbeatMs: now,
        manual: false,
        reason: null,
        createdAtMs: now,
      };
      await persistSession(newSession);
      const nextSessions = [...sessions, newSession];

      // Keep other simultaneously running tasks ACTIVE!
      const nextTasks = activeCycle.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'ACTIVE' as const,
              startedAtMs: now,
              completedAtMs: null,
            }
          : t
      );

      const updatedCycle: Cycle = {
        ...activeCycle,
        status: 'ACTIVE',
        activeTaskId: taskId,
        lastHeartbeatMs: now,
        tasks: nextTasks,
        updatedAtMs: now,
      };
      await persistCycle(updatedCycle);
      await syncReportForCycle(updatedCycle, nextSessions);
    },
    [
      activeCycle,
      currentUser,
      sessions,
      persistSession,
      persistCycle,
      syncReportForCycle,
      pushToast,
    ]
  );

  const completeTask = useCallback(
    async (taskId: string) => {
      if (!activeCycle) return;
      const now = Date.now();
      let nextSessions = [...sessions];

      const openSession = nextSessions.find(
        (s) => s.cycleId === activeCycle.id && s.taskId === taskId && s.endTimeMs === null
      );
      if (openSession) {
        const closed: SessionLog = {
          ...openSession,
          endTimeMs: now,
          durationSeconds: Math.max(0, Math.floor((now - openSession.startTimeMs) / 1000)),
          lastHeartbeatMs: now,
        };
        await persistSession(closed);
        nextSessions = nextSessions.map((s) => (s.id === closed.id ? closed : s));
      }

      let completedTaskSnapshot: CycleTask | null = null;
      const nextTasks = activeCycle.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const delta =
          t.status === 'ACTIVE' && t.startedAtMs
            ? Math.max(0, Math.floor((now - t.startedAtMs) / 1000))
            : 0;
        completedTaskSnapshot = {
          ...t,
          status: 'COMPLETED',
          actualSeconds: t.actualSeconds + delta,
          startedAtMs: null,
          completedAtMs: now,
        };
        return completedTaskSnapshot;
      });

      const remainingRunning = nextTasks.find(
        (t) => t.status === 'ACTIVE' && t.startedAtMs
      );

      const updatedCycle: Cycle = {
        ...activeCycle,
        activeTaskId: remainingRunning ? remainingRunning.id : null,
        status: activeCycle.status === 'PAUSED' ? 'ACTIVE' : activeCycle.status,
        tasks: nextTasks,
        updatedAtMs: now,
      };

      await persistCycle(updatedCycle);
      await syncReportForCycle(updatedCycle, nextSessions);

      if (completedTaskSnapshot) {
        setCompletionPrompt({ cycleId: updatedCycle.id, task: completedTaskSnapshot });
      }
      pushToast({
        type: 'success',
        title: 'Task Completed',
        description: 'Choose whether to log your task report now or defer to 23rd-hour review.',
      });
    },
    [activeCycle, sessions, persistSession, persistCycle, syncReportForCycle, pushToast]
  );

  const triggerEmergencyStop = useCallback(
    async (reason: string) => {
      if (!activeCycle) return;
      const stopTime = Date.now();
      let nextSessions = [...sessions];

      for (const s of nextSessions) {
        if (s.cycleId === activeCycle.id && s.endTimeMs === null) {
          const closed: SessionLog = {
            ...s,
            endTimeMs: stopTime,
            durationSeconds: Math.max(0, Math.floor((stopTime - s.startTimeMs) / 1000)),
            lastHeartbeatMs: stopTime,
          };
          await persistSession(closed);
          nextSessions = nextSessions.map((x) => (x.id === closed.id ? closed : x));
        }
      }

      const frozenTasks = activeCycle.tasks.map((t) => {
        if (t.status !== 'ACTIVE') return t;
        const delta = t.startedAtMs
          ? Math.max(0, Math.floor((stopTime - t.startedAtMs) / 1000))
          : 0;
        return {
          ...t,
          status: 'PAUSED' as const,
          actualSeconds: t.actualSeconds + delta,
          startedAtMs: null,
        };
      });

      const terminated: Cycle = {
        ...activeCycle,
        status: 'EMERGENCY_STOPPED',
        endedAtMs: stopTime,
        emergencyReason: reason.trim(),
        activeTaskId: null,
        lastHeartbeatMs: stopTime,
        tasks: frozenTasks,
        updatedAtMs: stopTime,
      };

      await persistCycle(terminated);
      await syncReportForCycle(terminated, nextSessions, {
        locked: true,
        lockedAtMs: stopTime,
      });

      pushToast({
        type: 'error',
        title: 'Emergency Stop Executed',
        description:
          'Current 24h cycle terminated and preserved. Your next session will start clean.',
      });
    },
    [activeCycle, sessions, persistSession, persistCycle, syncReportForCycle, pushToast]
  );

  const submitTaskReportEntry = useCallback(
    async (params: {
      cycleId: string;
      taskId: string;
      summary: string;
      blockers: string;
      deferredTo23rdHour?: boolean;
    }) => {
      const cycle = cycles.find((c) => c.id === params.cycleId);
      if (!cycle) return;
      const task = cycle.tasks.find((t) => t.id === params.taskId);
      if (!task) return;

      const updatedTasks = cycle.tasks.map((t) =>
        t.id === params.taskId
          ? {
              ...t,
              reportLogged: !params.deferredTo23rdHour,
              reportNote: params.summary,
              reportBlocker: params.blockers,
            }
          : t
      );
      const updatedCycle: Cycle = { ...cycle, tasks: updatedTasks, updatedAtMs: Date.now() };
      await persistCycle(updatedCycle);

      const existing = reports.find((r) => r.cycleId === cycle.id);
      const prevEntries = existing?.taskEntries || [];
      const newEntry: TaskReportEntry = {
        taskId: task.id,
        taskName: task.name,
        category: task.category,
        plannedMinutes: task.plannedMinutes,
        actualSeconds: task.actualSeconds,
        summary: params.summary,
        blockers: params.blockers,
        loggedAtMs: Date.now(),
        deferredTo23rdHour: params.deferredTo23rdHour,
      };

      const filtered = prevEntries.filter((e) => e.taskId !== task.id);
      await syncReportForCycle(updatedCycle, sessions, {
        taskEntries: [...filtered, newEntry],
      });

      setCompletionPrompt(null);
      pushToast({
        type: 'success',
        title: params.deferredTo23rdHour
          ? 'Saved for 23rd-Hour Consolidated Report'
          : 'Task Report Logged',
      });
    },
    [cycles, reports, sessions, persistCycle, syncReportForCycle, pushToast]
  );

  const addManualSessionEntry = useCallback(
    async (params: {
      cycleId: string;
      taskId: string;
      startTimeMs: number;
      endTimeMs: number;
      reason: string;
    }) => {
      if (!currentUser) return;
      const cycle = cycles.find((c) => c.id === params.cycleId);
      if (!cycle) return;
      const task = cycle.tasks.find((t) => t.id === params.taskId);
      if (!task) return;

      const durationSeconds = Math.max(
        60,
        Math.floor((params.endTimeMs - params.startTimeMs) / 1000)
      );

      const manualSession: SessionLog = {
        id: createId('manual'),
        uid: currentUser.uid,
        cycleId: cycle.id,
        taskId: task.id,
        taskName: task.name,
        category: task.category,
        startTimeMs: params.startTimeMs,
        endTimeMs: params.endTimeMs,
        durationSeconds,
        lastHeartbeatMs: params.endTimeMs,
        manual: true,
        reason: params.reason.trim(),
        createdAtMs: Date.now(),
      };

      await persistSession(manualSession);
      const nextSessions = [...sessions, manualSession];

      const updatedCycle: Cycle = {
        ...cycle,
        tasks: cycle.tasks.map((t) =>
          t.id === task.id
            ? { ...t, actualSeconds: t.actualSeconds + durationSeconds }
            : t
        ),
        updatedAtMs: Date.now(),
      };
      await persistCycle(updatedCycle);
      await syncReportForCycle(updatedCycle, nextSessions);

      pushToast({
        type: 'warning',
        title: 'Manual Session Added (Amber Tagged)',
        description: `Logged ${Math.round(durationSeconds / 60)}m manually for "${task.name}". Graphs & totals updated.`,
      });
    },
    [currentUser, cycles, sessions, persistSession, persistCycle, syncReportForCycle, pushToast]
  );

  const saveCycleReportNotes = useCallback(
    async (params: {
      cycleId: string;
      overallWins: string;
      overallBlockers: string;
      nextCycleFocus: string;
      taskDraftsMap?: Record<string, { summary: string; blockers: string }>;
    }) => {
      const cycle = cycles.find((c) => c.id === params.cycleId);
      if (!cycle) return;

      const existingReport = reports.find((r) => r.cycleId === cycle.id);
      const existingEntryMap = new Map(
        (existingReport?.taskEntries || []).map((e) => [e.taskId, e])
      );

      let updatedCycle = cycle;
      let nextEntries = existingReport?.taskEntries || [];

      if (params.taskDraftsMap) {
        const draftMap = params.taskDraftsMap;
        const updatedTasks = cycle.tasks.map((t) => {
          const d = draftMap[t.id];
          if (!d) return t;
          return {
            ...t,
            reportLogged: Boolean(d.summary.trim() || t.reportLogged),
            reportNote: d.summary,
            reportBlocker: d.blockers,
          };
        });
        updatedCycle = {
          ...cycle,
          tasks: updatedTasks,
          updatedAtMs: Date.now(),
        };
        await persistCycle(updatedCycle);

        const rebuiltEntries: TaskReportEntry[] = [];
        for (const t of updatedTasks) {
          const d = draftMap[t.id];
          const prev = existingEntryMap.get(t.id);
          if (d && (d.summary.trim() || d.blockers.trim())) {
            rebuiltEntries.push({
              taskId: t.id,
              taskName: t.name,
              category: t.category,
              plannedMinutes: t.plannedMinutes,
              actualSeconds: t.actualSeconds,
              summary: d.summary.trim(),
              blockers: d.blockers.trim(),
              loggedAtMs: Date.now(),
              deferredTo23rdHour: false,
            });
          } else if (prev) {
            rebuiltEntries.push(prev);
          }
        }
        nextEntries = rebuiltEntries;
      }

      await syncReportForCycle(updatedCycle, sessions, {
        taskEntries: nextEntries,
        overallWins: params.overallWins,
        overallBlockers: params.overallBlockers,
        nextCycleFocus: params.nextCycleFocus,
      });
      pushToast({
        type: 'success',
        title: 'All Tasks & Cycle Report Saved',
        description: 'Compiled Markdown Preview updated cleanly.',
      });
    },
    [cycles, reports, sessions, persistCycle, syncReportForCycle, pushToast]
  );

  const attachMediaToReport = useCallback(
    async (cycleId: string, newAttachments: VaultAttachment[]) => {
      if (newAttachments.length === 0) return;
      const cycle = cycles.find((c) => c.id === cycleId);
      if (!cycle) return;
      const existing = reports.find((r) => r.cycleId === cycleId);
      const nextAtts = [...(existing?.reportAttachments || []), ...newAttachments];
      await syncReportForCycle(cycle, sessions, {
        reportAttachments: nextAtts,
      });
      pushToast({
        type: 'success',
        title: `Attached ${newAttachments.length} Reference File(s) to Report`,
        description: 'Ready to view, copy image, or attach alongside your .md in Gemini.',
      });
    },
    [cycles, reports, sessions, syncReportForCycle, pushToast]
  );

  const removeMediaFromReport = useCallback(
    async (cycleId: string, attachmentId: string) => {
      const cycle = cycles.find((c) => c.id === cycleId);
      if (!cycle) return;
      const existing = reports.find((r) => r.cycleId === cycleId);
      if (!existing) return;
      const target = (existing.reportAttachments || []).find(
        (a) => a.id === attachmentId
      );
      if (target?.storagePath) {
        await deleteUserStorageFile(target.storagePath);
      }
      const nextAtts = (existing.reportAttachments || []).filter(
        (a) => a.id !== attachmentId
      );
      await syncReportForCycle(cycle, sessions, {
        reportAttachments: nextAtts,
      });
      pushToast({ type: 'info', title: 'Reference file removed from report' });
    },
    [cycles, reports, sessions, syncReportForCycle, pushToast]
  );

  const streakSummary = useMemo(
    () => computePersonalStreakMetrics(cycles, sessions),
    [cycles, sessions]
  );

  // Publish live streak status to shared friendStreaks board whenever streak metrics change
  useEffect(() => {
    if (!effectiveAllowed || !currentUser?.email) return;
    const myProfile: FriendStreakProfile = {
      uid: currentUser.uid,
      email: currentUser.email.trim().toLowerCase(),
      displayName: getFriendDisplayNameByEmail(
        currentUser.email,
        currentUser.displayName
      ),
      currentStreak: streakSummary.currentStreak,
      longestStreak: streakSummary.longestStreak,
      lastActiveDateKey: streakSummary.lastActiveDateKey,
      activeToday: streakSummary.activeToday,
      freezesUsedThisMonth: streakSummary.freezesUsedThisMonth,
      updatedAtMs: Date.now(),
    };
    if (sandboxMode) {
      setFriendStreaks([myProfile]);
      return;
    }
    void upsertFriendStreak(myProfile);
  }, [effectiveAllowed, currentUser, streakSummary, sandboxMode]);

  // Listen for incoming friend nudges & pop animated toast + sound
  useEffect(() => {
    if (!effectiveAllowed || !currentUser?.email || streakNudges.length === 0) return;
    const myEmail = currentUser.email.trim().toLowerCase();
    for (const n of streakNudges) {
      if (
        n.toEmail.trim().toLowerCase() === myEmail &&
        !n.readByRecipient &&
        !seenNudgeIdsRef.current.has(n.id)
      ) {
        seenNudgeIdsRef.current.add(n.id);
        playAlertTone('task-10m');
        pushToast({
          type: 'warning',
          title: `🔥 ${n.fromName} nudged you on G.R.I.N.D!`,
          description: n.message,
        });
        if (!sandboxMode) {
          void markStreakNudgeRead(n.id);
        }
      }
    }
  }, [effectiveAllowed, currentUser, streakNudges, sandboxMode, pushToast]);

  const nudgeFriend = useCallback(
    async (toEmail: string, toName: string, streakDays: number) => {
      if (!currentUser) return;
      const fromName = getFriendDisplayNameByEmail(
        currentUser.email,
        currentUser.displayName
      );
      const nudge: StreakNudge = {
        id: createId('nudge'),
        fromUid: currentUser.uid,
        fromName,
        toEmail: toEmail.trim().toLowerCase(),
        message: `Hey ${toName}! ${fromName} noticed you were away — jump back on G.R.I.N.D today and keep your ${streakDays}d streak burning! 🔥`,
        createdAtMs: Date.now(),
        readByRecipient: false,
      };
      if (sandboxMode) {
        setStreakNudges((prev) => [nudge, ...prev]);
      } else {
        await sendStreakNudge(nudge);
      }
      pushToast({
        type: 'success',
        title: `Nudge sent to ${toName}!`,
        description: `${toName} will get a streak reminder next time they check G.R.I.N.D.`,
      });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const createStudyAsset = useCallback(
    async (asset: Omit<StudyAsset, 'id' | 'uid' | 'createdAtMs'>) => {
      if (!currentUser) return;
      const newAsset: StudyAsset = {
        ...asset,
        id: createId('asset'),
        uid: currentUser.uid,
        createdAtMs: Date.now(),
      };
      if (sandboxMode) {
        setAssets((prev) => [newAsset, ...prev]);
      } else {
        await upsertAsset(currentUser.uid, newAsset);
      }
      pushToast({ type: 'success', title: 'Evidence asset uploaded' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const deleteStudyAsset = useCallback(
    async (asset: StudyAsset) => {
      if (!currentUser) return;
      if (sandboxMode) {
        setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      } else {
        await deleteUserStorageFile(asset.storagePath);
        await removeAssetDoc(currentUser.uid, asset.id);
      }
      pushToast({ type: 'info', title: 'Asset deleted' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const saveTemplate = useCallback(
    async (template: TaskTemplate) => {
      if (!currentUser) return;
      const next: TaskTemplate = {
        ...template,
        uid: currentUser.uid,
        isGlobalDefault: false,
        updatedAtMs: Date.now(),
      };
      if (sandboxMode) {
        setTemplates((prev) => {
          const idx = prev.findIndex((t) => t.id === next.id);
          if (idx === -1) return [...prev, next];
          const copy = [...prev];
          copy[idx] = next;
          return copy;
        });
      } else {
        await upsertTemplate(currentUser.uid, next);
      }
      pushToast({ type: 'success', title: 'Template saved' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const cloneTemplate = useCallback(
    async (source: TaskTemplate) => {
      if (!currentUser) return;
      const cloned: TaskTemplate = {
        ...source,
        id: createId('tpl'),
        uid: currentUser.uid,
        name: `${source.name} (Personal Copy)`,
        isGlobalDefault: false,
        tasks: source.tasks.map((t, idx) => ({
          ...t,
          id: createId('titem'),
          priority: idx + 1,
        })),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      await saveTemplate(cloned);
    },
    [currentUser, saveTemplate]
  );

  const deleteTemplate = useCallback(
    async (templateId: string) => {
      if (!currentUser) return;
      if (sandboxMode) {
        setTemplates((prev) => prev.filter((t) => t.id !== templateId || t.isGlobalDefault));
      } else {
        await removeTemplate(currentUser.uid, templateId);
      }
      pushToast({ type: 'info', title: 'Template deleted' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const saveVaultLink = useCallback(
    async (link: Omit<VaultLink, 'uid'>) => {
      if (!currentUser) return;
      const full: VaultLink = { ...link, uid: currentUser.uid, updatedAtMs: Date.now() };
      if (sandboxMode) {
        setVaultLinks((prev) => {
          const idx = prev.findIndex((v) => v.id === full.id);
          if (idx === -1) return [full, ...prev];
          const copy = [...prev];
          copy[idx] = full;
          return copy;
        });
      } else {
        await upsertVaultLink(currentUser.uid, full);
      }
      pushToast({ type: 'success', title: 'Link saved to Vault' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const deleteVaultLink = useCallback(
    async (linkId: string) => {
      if (!currentUser) return;
      const target = vaultLinks.find((v) => v.id === linkId);
      const storagePaths = new Set<string>();
      if (target?.attachmentStoragePath) storagePaths.add(target.attachmentStoragePath);
      target?.attachments?.forEach((a) => a.storagePath && storagePaths.add(a.storagePath));
      if (storagePaths.size > 0) {
        await Promise.all(
          Array.from(storagePaths).map((p) => deleteUserStorageFile(p))
        );
      }
      if (sandboxMode) {
        setVaultLinks((prev) => prev.filter((v) => v.id !== linkId));
      } else {
        await removeVaultLink(currentUser.uid, linkId);
      }
      pushToast({ type: 'info', title: 'Vault entry removed' });
    },
    [currentUser, vaultLinks, sandboxMode, pushToast]
  );

  const saveMotivationItem = useCallback(
    async (item: Omit<MotivationMediaItem, 'uid'>) => {
      if (!currentUser) return;
      const full: MotivationMediaItem = { ...item, uid: currentUser.uid };
      if (sandboxMode) {
        setMotivationMedia((prev) => [full, ...prev]);
      } else {
        await upsertMotivationMedia(currentUser.uid, full);
      }
      pushToast({ type: 'success', title: 'Motivation scene added' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const deleteMotivationItem = useCallback(
    async (item: MotivationMediaItem) => {
      if (!currentUser || item.isBuiltIn) return;
      if (sandboxMode) {
        setMotivationMedia((prev) => prev.filter((m) => m.id !== item.id));
      } else {
        const remaining = motivationMedia.filter((m) => m.id !== item.id);
        const stillUsed = new Set<string>();
        remaining.forEach((m) => {
          if (m.imageStoragePath) stillUsed.add(m.imageStoragePath);
          if (m.audioStoragePath) stillUsed.add(m.audioStoragePath);
          m.images?.forEach((img) => img.storagePath && stillUsed.add(img.storagePath));
          m.audioTracks?.forEach((t) => t.storagePath && stillUsed.add(t.storagePath));
        });

        const pathsToDelete = new Set<string>();
        if (item.imageStoragePath) pathsToDelete.add(item.imageStoragePath);
        if (item.audioStoragePath) pathsToDelete.add(item.audioStoragePath);
        item.images?.forEach((img) => img.storagePath && pathsToDelete.add(img.storagePath));
        item.audioTracks?.forEach((t) => t.storagePath && pathsToDelete.add(t.storagePath));

        await Promise.all(
          Array.from(pathsToDelete)
            .filter((p) => !stillUsed.has(p))
            .map((p) => deleteUserStorageFile(p))
        );
        await removeMotivationMedia(currentUser.uid, item.id);
      }
      pushToast({ type: 'info', title: 'Motivation media removed' });
    },
    [currentUser, sandboxMode, motivationMedia, pushToast]
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      if (!currentUser) return;
      const next: UserSettings = {
        ...settings,
        ...patch,
        uid: currentUser.uid,
        updatedAtMs: Date.now(),
      };
      setSettings(next);
      if (!sandboxMode) {
        await saveUserSettings(currentUser.uid, patch);
      }
    },
    [currentUser, settings, sandboxMode]
  );

  const togglePersonalVaultImportant = useCallback(
    async (link: VaultLink) => {
      await saveVaultLink({ ...link, isImportant: !link.isImportant });
    },
    [saveVaultLink]
  );

  const saveUniversalVaultLink = useCallback(
    async (
      link: Omit<UniversalVaultLink, 'submittedByUid' | 'submittedByUsername'>
    ) => {
      if (!currentUser) return;
      const uname = (settings.username || '').trim();
      if (!uname) {
        pushToast({
          type: 'warning',
          title: 'Username Required',
          description: 'Please set your Username in Control Room before posting to Universal Vault.',
        });
        return;
      }

      const full: UniversalVaultLink = {
        ...link,
        submittedByUid: currentUser.uid,
        submittedByUsername: uname,
        updatedAtMs: Date.now(),
      };

      if (sandboxMode) {
        setUniversalVaultLinks((prev) => {
          const idx = prev.findIndex((v) => v.id === full.id);
          if (idx === -1) return [full, ...prev];
          const copy = [...prev];
          copy[idx] = full;
          return copy;
        });
      } else {
        await upsertUniversalVaultLink(full);
      }

      pushToast({
        type: 'success',
        title: 'Published to Universal Vault',
        description: `Shared publicly by @${uname}.`,
      });
    },
    [currentUser, settings.username, sandboxMode, pushToast]
  );

  const deleteUniversalVaultLink = useCallback(
    async (link: UniversalVaultLink) => {
      if (!currentUser) return;
      const storagePaths = new Set<string>();
      if (link.pdfStoragePath) storagePaths.add(link.pdfStoragePath);
      link.attachments?.forEach((a) => a.storagePath && storagePaths.add(a.storagePath));
      if (storagePaths.size > 0) {
        await Promise.all(
          Array.from(storagePaths).map((p) => deleteUserStorageFile(p))
        );
      }
      if (sandboxMode) {
        setUniversalVaultLinks((prev) => prev.filter((v) => v.id !== link.id));
      } else {
        await removeUniversalVaultLink(link.id);
      }
      pushToast({ type: 'info', title: 'Universal Vault entry deleted' });
    },
    [currentUser, sandboxMode, pushToast]
  );

  const toggleUniversalVaultImportant = useCallback(
    async (link: UniversalVaultLink) => {
      if (!currentUser) return;
      const existingFavs = settings.importantVaultIds || [];
      const isFav = existingFavs.includes(link.id);
      const nextFavs = isFav
        ? existingFavs.filter((id) => id !== link.id)
        : [...existingFavs, link.id];
      await updateSettings({ importantVaultIds: nextFavs });

      if (!link.isDemo) {
        const uids = link.importantByUids || [];
        const nextUids = uids.includes(currentUser.uid)
          ? uids.filter((id) => id !== currentUser.uid)
          : [...uids, currentUser.uid];
        const updatedLink: UniversalVaultLink = { ...link, importantByUids: nextUids };
        if (sandboxMode) {
          setUniversalVaultLinks((prev) =>
            prev.map((v) => (v.id === link.id ? updatedLink : v))
          );
        } else {
          await upsertUniversalVaultLink(updatedLink);
        }
      }
    },
    [currentUser, settings.importantVaultIds, updateSettings, sandboxMode]
  );

  const saveImportantDateEntry = useCallback(
    async (entry: ImportantDateEntry) => {
      if (!currentUser) return;
      const normalizedId = entry.id || createId('impdate');
      const fullEntry: ImportantDateEntry = {
        ...entry,
        id: normalizedId,
        scope: entry.scope || 'private',
        createdByUid: currentUser.uid,
        createdByUsername:
          (settings.username || '').trim() || currentUser.displayName || 'Operator',
        updatedAtMs: Date.now(),
      };

      if (fullEntry.scope === 'universal') {
        if (sandboxMode) {
          setUniversalDates((prev) => {
            const idx = prev.findIndex((d) => d.id === normalizedId);
            if (idx === -1) return [fullEntry, ...prev];
            const copy = [...prev];
            copy[idx] = fullEntry;
            return copy;
          });
        } else {
          await upsertUniversalDate(fullEntry);
        }
        pushToast({
          type: 'success',
          title: 'Universal Important Date Saved',
          description: `Visible to all operators (${fullEntry.dateKey}).`,
        });
        return;
      }

      const existingList = settings.importantDateItems || [];
      const legacyMap = { ...(settings.importantDates || {}) };
      const idx = existingList.findIndex((d) => d.id === normalizedId);
      const nextList =
        idx === -1
          ? [...existingList, fullEntry]
          : existingList.map((d, i) => (i === idx ? fullEntry : d));

      // Keep legacy single-entry map in sync for primary date marker display
      legacyMap[fullEntry.dateKey] = fullEntry;
      await updateSettings({
        importantDateItems: nextList,
        importantDates: legacyMap,
      });
      pushToast({
        type: 'success',
        title: 'Private Important Date Saved',
        description: `${fullEntry.dateKey} saved for your account.`,
      });
    },
    [currentUser, settings, sandboxMode, updateSettings, pushToast]
  );

  const deleteImportantDateEntry = useCallback(
    async (entry: ImportantDateEntry) => {
      if (!currentUser) return;
      if (entry.scope === 'universal' && entry.id) {
        if (sandboxMode) {
          setUniversalDates((prev) => prev.filter((d) => d.id !== entry.id));
        } else {
          await removeUniversalDate(entry.id);
        }
        pushToast({ type: 'info', title: 'Universal date removed' });
        return;
      }

      const nextList = (settings.importantDateItems || []).filter(
        (d) => !(entry.id ? d.id === entry.id : d.dateKey === entry.dateKey)
      );
      const nextLegacy = { ...(settings.importantDates || {}) };
      const remainingForDay = nextList.find((d) => d.dateKey === entry.dateKey);
      if (remainingForDay) {
        nextLegacy[entry.dateKey] = remainingForDay;
      } else {
        delete nextLegacy[entry.dateKey];
      }
      await updateSettings({
        importantDateItems: nextList,
        importantDates: nextLegacy,
      });
      pushToast({ type: 'info', title: 'Private date marker removed' });
    },
    [currentUser, sandboxMode, settings, updateSettings, pushToast]
  );

  const completeOnboarding = useCallback(async () => {
    setShowOnboarding(false);
    await updateSettings({ hasCompletedOnboarding: true });
  }, [updateSettings]);

  const value: AppContextValue = {
    isFirebaseMode: isFirebaseConfigured && !sandboxMode,
    sandboxMode,
    enableSandboxMode: () => {
      setSandboxMode(true);
      setGateCheckedForSession(false);
    },
    authLoading,
    user: currentUser,
    whitelistStatus,
    signInWithGoogle,
    signOutUser,
    activePage,
    setActivePage,
    isLocked,
    unlockGate: () => setIsLocked(false),
    lockGateNow: () => setIsLocked(true),
    showOnboarding,
    completeOnboarding,
    replayOnboarding: () => {
      setIsLocked(false);
      setShowOnboarding(true);
    },
    cycles,
    activeCycle,
    sessions,
    reports,
    assets,
    templates,
    vaultLinks,
    universalVaultLinks,
    universalDates,
    motivationMedia,
    settings,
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
    completionPrompt,
    dismissCompletionPrompt: () => setCompletionPrompt(null),
    submitTaskReportEntry,
    addManualSessionEntry,
    saveCycleReportNotes,
    attachMediaToReport,
    removeMediaFromReport,
    exportReportToGemini,
    pendingExportBannerReport,
    dismissExportBanner: () => setPendingExportBannerReport(null),
    streakSummary,
    friendStreaks,
    nudgeFriend,
    createStudyAsset,
    deleteStudyAsset,
    saveTemplate,
    cloneTemplate,
    deleteTemplate,
    saveVaultLink,
    deleteVaultLink,
    togglePersonalVaultImportant,
    saveUniversalVaultLink,
    deleteUniversalVaultLink,
    toggleUniversalVaultImportant,
    saveImportantDateEntry,
    deleteImportantDateEntry,
    saveMotivationItem,
    deleteMotivationItem,
    updateSettings,
  };

  return (
    <AppContext.Provider value={value}>
      <ClockProvider>{children}</ClockProvider>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
