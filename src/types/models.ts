export type PageId =
  | 'command-center'
  | 'analytics'
  | 'vault'
  | 'motivation'
  | 'templates'
  | 'settings';

export type TaskCategory = 'GATE' | 'Jobs' | 'GATE + Jobs' | 'Review';

export type TaskStatus = 'IDLE' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';

export type CycleStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'EMERGENCY_STOPPED';

export interface CycleTask {
  id: string;
  priority: number;
  name: string;
  description?: string;
  category: TaskCategory;
  plannedMinutes: number;
  plannedSeconds?: number;
  actualSeconds: number;
  status: TaskStatus;
  startedAtMs?: number | null;
  completedAtMs?: number | null;
  reportLogged?: boolean;
  reportNote?: string;
  reportBlocker?: string;
}

export interface Cycle {
  id: string;
  uid: string;
  label: string; // e.g. "2026-12-27 • 12:00 PM Cycle"
  dateKey: string; // YYYY-MM-DD anchored to start date
  startedAtMs: number; // Anchored from server timestamp
  endsAtMs: number; // startedAtMs + 24 * 60 * 60 * 1000
  endedAtMs?: number | null;
  lastHeartbeatMs: number;
  status: CycleStatus;
  emergencyReason?: string | null;
  templateIdUsed?: string | null;
  templateNameUsed?: string | null;
  activeTaskId?: string | null;
  tasks: CycleTask[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SessionLog {
  id: string;
  uid: string;
  cycleId: string;
  taskId: string;
  taskName: string;
  category: TaskCategory;
  startTimeMs: number;
  endTimeMs: number | null; // null while actively running
  durationSeconds: number;
  lastHeartbeatMs: number;
  manual: boolean;
  reason?: string | null;
  createdAtMs: number;
}

export interface TaskReportEntry {
  taskId: string;
  taskName: string;
  category: TaskCategory;
  plannedMinutes: number;
  actualSeconds: number;
  summary: string;
  blockers: string;
  loggedAtMs: number;
  deferredTo23rdHour?: boolean;
}

export interface CycleReport {
  id: string; // matches cycleId
  uid: string;
  cycleId: string;
  cycleLabel: string;
  cycleStartedAtMs: number;
  cycleEndsAtMs: number;
  cycleStatus: CycleStatus;
  taskEntries: TaskReportEntry[];
  overallWins: string;
  overallBlockers: string;
  nextCycleFocus: string;
  markdownContent: string;
  reportAttachments?: VaultAttachment[];
  locked: boolean;
  lockedAtMs?: number | null;
  exportedToGemini: boolean;
  exportedAtMs?: number | null;
  updatedAtMs: number;
}

export interface FriendStreakProfile {
  uid: string;
  email: string;
  displayName: string;
  currentStreak: number;
  longestStreak: number;
  lastActiveDateKey: string | null;
  activeToday: boolean;
  freezesUsedThisMonth: number;
  updatedAtMs: number;
}

export interface StreakNudge {
  id: string;
  fromUid: string;
  fromName: string;
  toEmail: string;
  message: string;
  createdAtMs: number;
  readByRecipient?: boolean;
}

export interface StudyAsset {
  id: string;
  uid: string;
  cycleId: string;
  dateKey: string;
  taskId: string;
  taskName: string;
  title: string; // Required
  topicTitle: string; // Required
  source: string; // Required (book, site, lecture, PYQ)
  authorName?: string;
  authorLink?: string;
  fileUrl: string;
  storagePath: string;
  fileName: string;
  fileType: 'image' | 'pdf';
  mimeType: string;
  sizeBytes: number;
  createdAtMs: number;
}

export interface TemplateTaskItem {
  id: string;
  priority: number;
  name: string;
  description?: string;
  plannedMinutes: number;
  plannedSeconds?: number;
  category: TaskCategory;
}

export interface TaskTemplate {
  id: string;
  uid?: string;
  name: string;
  description: string;
  isGlobalDefault: boolean;
  tasks: TemplateTaskItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type VaultCategory = 'Tech & Engineering' | 'Jobs' | 'GATE';

export interface SupplementalLink {
  id: string;
  label: string;
  url: string;
}

export interface VaultAttachment {
  id: string;
  url: string;
  storagePath: string;
  fileName: string;
  fileType: 'pdf' | 'image';
}

export interface VaultLink {
  id: string;
  uid: string;
  title: string;
  primaryUrl: string;
  attachmentUrl?: string;
  attachmentStoragePath?: string;
  attachmentFileName?: string;
  attachmentType?: 'pdf' | 'image';
  attachments?: VaultAttachment[];
  category: VaultCategory;
  notes: string;
  tags: string[];
  supplementalLinks: SupplementalLink[];
  isImportant?: boolean;
  dateAddedMs: number;
  updatedAtMs: number;
}

export interface UniversalVaultLink {
  id: string;
  submittedByUid: string;
  submittedByUsername: string;
  title: string;
  primaryUrl?: string;
  pdfUrl?: string;
  pdfStoragePath?: string;
  pdfFileName?: string;
  attachmentType?: 'pdf' | 'image';
  attachments?: VaultAttachment[];
  category: VaultCategory;
  notes: string;
  additionalData?: string;
  tags: string[];
  supplementalLinks: SupplementalLink[];
  importantByUids?: string[];
  isDemo?: boolean;
  dateAddedMs: number;
  updatedAtMs: number;
}

export interface StudioCarouselImage {
  url: string;
  storagePath: string;
  orientation: 'landscape' | 'vertical';
}

export interface StudioAudioTrack {
  id: string;
  title: string;
  url: string;
  storagePath: string;
}

export interface MotivationMediaItem {
  id: string;
  uid: string;
  title: string;
  subtitle: string;
  quote: string;
  imageUrl?: string;
  imageStoragePath?: string;
  imageOrientation?: 'landscape' | 'vertical';
  images?: StudioCarouselImage[];
  audioUrl?: string;
  audioStoragePath?: string;
  audioTracks?: StudioAudioTrack[];
  repeat?: boolean;
  createdAtMs: number;
  isBuiltIn?: boolean;
}

export type ThemePresetId =
  | 'obsidian-cyan'
  | 'indigo-violet'
  | 'emerald-matrix'
  | 'crimson-ember'
  | 'solar-gold';

export type FontPresetId =
  | 'spatial-sans'
  | 'montega-editorial'
  | 'cormorant-serif'
  | 'mono-tech';

export interface ImportantDateEntry {
  id?: string;
  dateKey: string;
  title?: string;
  reason: string;
  timing?: string;
  accent?: 'crimson' | 'amber' | 'cyan' | 'emerald';
  scope?: 'private' | 'universal';
  createdByUid?: string;
  createdByUsername?: string;
  updatedAtMs: number;
}

export interface UserSettings {
  uid: string;
  email: string;
  displayName: string;
  username?: string;
  photoURL: string;
  themeId?: ThemePresetId;
  fontPreset?: FontPresetId;
  lockScreenDesktopUrl: string | null;
  lockScreenDesktopPath: string | null;
  lockScreenDesktopQuote?: string;
  lockScreenDesktopAuthor?: string;
  lockScreenMobileUrl: string | null;
  lockScreenMobilePath: string | null;
  lockScreenMobileQuote?: string;
  lockScreenMobileAuthor?: string;
  geminiChatUrl: string;
  geminiWebhookUrl: string;
  hasCompletedOnboarding: boolean;
  importantDates?: Record<string, ImportantDateEntry>;
  importantDateItems?: ImportantDateEntry[];
  importantVaultIds?: string[];
  updatedAtMs: number;
}

export interface ToastItem {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}
