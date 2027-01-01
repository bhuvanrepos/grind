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
  removeAssetDoc,
  removeMotivationMedia,
  removeTemplate,
  removeUniversalDate,
  removeUniversalVaultLink,
  removeVaultLink,
  saveUserSettings,
  subscribeAssets,
  subscribeCycles,
  subscribeMotivationMedia,
  subscribeReports,
  subscribeSessions,
  subscribeTemplates,
  subscribeUniversalDates,
  subscribeUniversalVault,
  subscribeUserSettings,
  subscribeVaultLinks,
  updateCycleFields,
  upsertAsset,
  upsertCycle,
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
  ImportantDateEntry,
  MotivationMediaItem,
  PageId,
  SessionLog,
  StudyAsset,
  TaskCategory,
  TaskReportEntry,
  TaskTemplate,
  UniversalVaultLink,
  UserSettings,
  VaultLink,
} from '../types/models';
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
  pauseActiveTask: (reasonLabel?: string) => Promise<void>;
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
  }) => Promise<void>;
  exportReportToGemini: (cycleId: string, silent?: boolean) => Promise<void>;
  pendingExportBannerReport: CycleReport | null;
  dismissExportBanner: () => void;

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

  const [activePage, setActivePage] = useState<PageId>('command-center');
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
      if (sandboxMode) {
        setCycles((prev) => {
          const idx = prev.findIndex((c) => c.id === cycle.id);
          const next =
            idx === -1
              ? [cycle, ...prev]
              : prev.map((c, i) => (i === idx ? cycle : c));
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
          return next;
        });
        return;
      }
      if (currentUser) {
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
      if (sandboxMode) {
        setReports((prev) => {
          const idx = prev.findIndex((r) => r.id === report.id);
          if (idx === -1) return [report, ...prev];
          const next = [...prev];
          next[idx] = report;
          return next;
        });
        return;
      }
      if (currentUser) {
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

  // Pause active task cleanly
  const pauseActiveTask = useCallback(
    async (reasonLabel?: string) => {
      if (!activeCycle || !activeCycle.activeTaskId) return;
      const pauseTime = Date.now();
      const runningTaskId = activeCycle.activeTaskId;

      const openSession = sessions.find(
        (s) =>
          s.cycleId === activeCycle.id &&
          s.taskId === runningTaskId &&
          s.endTimeMs === null
      );

      let nextSessions = sessions;
      if (openSession) {
        const dur = Math.max(0, Math.floor((pauseTime - openSession.startTimeMs) / 1000));
        const closed: SessionLog = {
          ...openSession,
          endTimeMs: pauseTime,
          durationSeconds: dur,
          lastHeartbeatMs: pauseTime,
        };
        await persistSession(closed);
        nextSessions = sessions.map((s) => (s.id === closed.id ? closed : s));
      }

      const updatedTasks = activeCycle.tasks.map((t) => {
        if (t.id !== runningTaskId) return t;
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

      // Keep the 24-hour master cycle ACTIVE; only the task timer pauses
      const updatedCycle: Cycle = {
        ...activeCycle,
        status: 'ACTIVE',
        activeTaskId: null,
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

  // Heartbeat every 10 seconds while a task is running
  useEffect(() => {
    if (!effectiveAllowed || !activeCycle?.activeTaskId) return;
    const runningTaskId = activeCycle.activeTaskId;

    const intervalId = window.setInterval(() => {
      const hb = Date.now();
      const openSession = sessions.find(
        (s) =>
          s.cycleId === activeCycle.id &&
          s.taskId === runningTaskId &&
          s.endTimeMs === null
      );
      if (openSession) {
        void persistSession({
          ...openSession,
          lastHeartbeatMs: hb,
          durationSeconds: Math.max(0, Math.floor((hb - openSession.startTimeMs) / 1000)),
        });
      }
      if (!sandboxMode && currentUser) {
        void updateCycleFields(currentUser.uid, activeCycle.id, {
          lastHeartbeatMs: hb,
        });
      }
    }, 10000);

    return () => window.clearInterval(intervalId);
  }, [effectiveAllowed, activeCycle, sessions, persistSession, sandboxMode, currentUser]);

  // Auto-stop running task immediately when it reaches its planned target span (prevents extra overtime counting)
  const checkActiveTaskTimersAndAlerts = useCallback(() => {
    if (!effectiveAllowed || !activeCycle) return;
    const now = Date.now();

    if (activeCycle.activeTaskId) {
      const runningTask = activeCycle.tasks.find(
        (t) => t.id === activeCycle.activeTaskId && t.status === 'ACTIVE' && t.startedAtMs
      );
      if (runningTask && runningTask.startedAtMs) {
        const targetSeconds = getTaskTargetSeconds(runningTask);
        if (targetSeconds > 0) {
          const delta = Math.max(0, Math.floor((now - runningTask.startedAtMs) / 1000));
          const totalElapsed = runningTask.actualSeconds + delta;
          const remaining = targetSeconds - totalElapsed;

          // 10-minute remaining chime + notification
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

          // Planned target auto-stop
          if (totalElapsed >= targetSeconds) {
            const lockKey = `${activeCycle.id}_${runningTask.id}_${targetSeconds}`;
            if (!autoStopInFlightRef.current.has(lockKey)) {
              autoStopInFlightRef.current.add(lockKey);

              const stopAtTarget = async () => {
                const remainingAtStart = Math.max(0, targetSeconds - runningTask.actualSeconds);
                const exactStopMs = runningTask.startedAtMs! + remainingAtStart * 1000;

                let nextSessions = sessions;
                const openSession = sessions.find(
                  (s) =>
                    s.cycleId === activeCycle.id &&
                    s.taskId === runningTask.id &&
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
                  nextSessions = sessions.map((s) => (s.id === closed.id ? closed : s));
                }

                const updatedTasks = activeCycle.tasks.map((t) =>
                  t.id === runningTask.id
                    ? {
                        ...t,
                        status: 'PAUSED' as const,
                        actualSeconds: targetSeconds,
                        startedAtMs: null,
                      }
                    : t
                );

                const updatedCycle: Cycle = {
                  ...activeCycle,
                  status: 'ACTIVE',
                  activeTaskId: null,
                  lastHeartbeatMs: Date.now(),
                  tasks: updatedTasks,
                  updatedAtMs: Date.now(),
                };
                await persistCycle(updatedCycle);
                await syncReportForCycle(updatedCycle, nextSessions);

                pushToast({
                  type: 'warning',
                  title: `Planned Timer Finished: ${runningTask.name}`,
                  description: `Stopped cleanly at ${formatCompactTimerSpan(
                    targetSeconds
                  )}. Add Extra Time if you need more, or click Complete.`,
                });
                playAlertTone('task-complete');
                triggerDesktopBrowserNotification(
                  `Task Timer Finished: ${runningTask.name}`,
                  `Reached planned target (${formatCompactTimerSpan(
                    targetSeconds
                  )}). Add Extra Time or mark Complete.`
                );
              };

              void stopAtTarget();
            }
          }
        }
      }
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
      if (activeCycle.activeTaskId) {
        await pauseActiveTask();
      }
      const { tasks, templateName, usedTemplateId } =
        buildTasksFromTemplateId(templateId);

      const updated: Cycle = {
        ...activeCycle,
        tasks,
        templateIdUsed: usedTemplateId,
        templateNameUsed: templateName,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
      await syncReportForCycle(updated, sessions);
      pushToast({
        type: 'success',
        title: 'Queue Loaded from Template',
        description: `Applied "${templateName}" to active cycle.`,
      });
    },
    [
      activeCycle,
      startNewCycle,
      pauseActiveTask,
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
      if (!activeCycle) return;
      if (activeCycle.activeTaskId === taskId) {
        await pauseActiveTask();
      }
      const filtered = activeCycle.tasks
        .filter((t) => t.id !== taskId)
        .map((t, idx) => ({ ...t, priority: idx + 1 }));
      const updated: Cycle = {
        ...activeCycle,
        tasks: filtered,
        updatedAtMs: Date.now(),
      };
      await persistCycle(updated);
      await syncReportForCycle(updated, sessions);
      pushToast({ type: 'info', title: 'Task removed from cycle' });
    },
    [activeCycle, pauseActiveTask, persistCycle, syncReportForCycle, sessions, pushToast]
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

      let nextSessions = [...sessions];
      let nextTasks = [...activeCycle.tasks];

      // Pause any other currently running task first
      if (activeCycle.activeTaskId && activeCycle.activeTaskId !== taskId) {
        const prevId = activeCycle.activeTaskId;
        const openSession = nextSessions.find(
          (s) => s.cycleId === activeCycle.id && s.taskId === prevId && s.endTimeMs === null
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
        nextTasks = nextTasks.map((t) => {
          if (t.id !== prevId) return t;
          const delta = t.startedAtMs
            ? Math.max(0, Math.floor((now - t.startedAtMs) / 1000))
            : 0;
          return {
            ...t,
            status: 'PAUSED' as const,
            actualSeconds: t.actualSeconds + delta,
            startedAtMs: null,
          };
        });
      }

      const targetTask = nextTasks.find((t) => t.id === taskId);
      if (!targetTask) return;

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
      nextSessions.push(newSession);

      nextTasks = nextTasks.map((t) =>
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

      const updatedCycle: Cycle = {
        ...activeCycle,
        activeTaskId: activeCycle.activeTaskId === taskId ? null : activeCycle.activeTaskId,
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
    }) => {
      const cycle = cycles.find((c) => c.id === params.cycleId);
      if (!cycle) return;
      await syncReportForCycle(cycle, sessions, {
        overallWins: params.overallWins,
        overallBlockers: params.overallBlockers,
        nextCycleFocus: params.nextCycleFocus,
      });
      pushToast({ type: 'success', title: 'Cycle report notes saved' });
    },
    [cycles, sessions, syncReportForCycle, pushToast]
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
    exportReportToGemini,
    pendingExportBannerReport,
    dismissExportBanner: () => setPendingExportBannerReport(null),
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
