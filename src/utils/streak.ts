import type { Cycle, FriendStreakProfile, SessionLog } from '../types/models';
import { toDateKey } from './time';

export interface FriendDirectoryEntry {
  email: string;
  name: string;
  avatarBg: string;
  visibleOnlyToEmail?: string;
}

export const STREAK_FRIENDS_DIRECTORY: FriendDirectoryEntry[] = [
  {
    email: 'bhuvanamd17@gmail.com',
    name: 'Bhuvan',
    avatarBg: 'from-amber-400 to-orange-500',
  },
  {
    email: 'bhuvanarcade@gmail.com',
    name: 'Demo',
    avatarBg: 'from-cyan-400 to-indigo-500',
    visibleOnlyToEmail: 'bhuvanamd17@gmail.com',
  },
  {
    email: 'deerajkakarla2405@gmail.com',
    name: 'Venkat',
    avatarBg: 'from-yellow-400 to-amber-500',
  },
  {
    email: 'ashrafmd9848@gmail.com',
    name: 'Ashraf',
    avatarBg: 'from-sky-400 to-indigo-500',
  },
  {
    email: 'asif.dev1209@gmail.com',
    name: 'Asif',
    avatarBg: 'from-emerald-400 to-cyan-500',
  },
  {
    email: 'shivakiran097@gmail.com',
    name: 'Shiva',
    avatarBg: 'from-violet-400 to-fuchsia-500',
  },
];

export const MONTHLY_FREEZE_ALLOWANCE = 3;

export type DayStreakStatus = 'active' | 'freeze' | 'emergency' | 'none';

export interface PersonalStreakSummary {
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  emergencyToday: boolean;
  freezesUsedThisMonth: number;
  freezesRemainingThisMonth: number;
  lastActiveDateKey: string | null;
  dayStatusMap: Record<string, DayStreakStatus>;
  totalActiveDays: number;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKeyLocal(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d.getTime());
}

/**
 * Computes Duolingo-style streak metrics:
 * - Active days: days with started/logged cycles (sessions > 0, task actualSeconds > 0, or active cycle started)
 * - Emergency Stop ("Not Today") days: shield the streak WITHOUT consuming any of the 3 monthly Streak Freezes
 * - Missed gap days: consume up to 3 freezes per calendar month (YYYY-MM); streak breaks only if a month runs out of freezes
 */
export function computePersonalStreakMetrics(
  cycles: Cycle[],
  sessions: SessionLog[],
  nowMs = Date.now()
): PersonalStreakSummary {
  const todayKey = toDateKey(nowMs);
  const currentMonthPrefix = todayKey.slice(0, 7);

  const activeDayKeys = new Set<string>();
  const emergencyDayKeys = new Set<string>();

  for (const cycle of cycles) {
    const dk = cycle.dateKey || toDateKey(cycle.startedAtMs);
    const hasLoggedTaskWork =
      cycle.tasks.some((t) => t.actualSeconds > 0 || t.status !== 'IDLE') ||
      sessions.some((s) => s.cycleId === cycle.id && s.durationSeconds > 0);

    if (cycle.status === 'EMERGENCY_STOPPED') {
      if (hasLoggedTaskWork) {
        activeDayKeys.add(dk);
      } else {
        emergencyDayKeys.add(dk);
      }
    } else if (
      hasLoggedTaskWork ||
      cycle.status === 'ACTIVE' ||
      cycle.status === 'PAUSED' ||
      cycle.status === 'COMPLETED'
    ) {
      activeDayKeys.add(dk);
    }
  }

  for (const s of sessions) {
    const dk = toDateKey(s.startTimeMs);
    activeDayKeys.add(dk);
  }

  const allTrackedKeys = Array.from(
    new Set([...activeDayKeys, ...emergencyDayKeys])
  ).sort();

  const dayStatusMap: Record<string, DayStreakStatus> = {};
  const freezesPerMonth = new Map<string, number>();

  if (allTrackedKeys.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      activeToday: false,
      emergencyToday: false,
      freezesUsedThisMonth: 0,
      freezesRemainingThisMonth: MONTHLY_FREEZE_ALLOWANCE,
      lastActiveDateKey: null,
      dayStatusMap,
      totalActiveDays: 0,
    };
  }

  const earliestKey = allTrackedKeys[0];
  let running = 0;
  let longest = 0;

  let cursor = earliestKey;
  let safetyCounter = 0;
  while (cursor <= todayKey && safetyCounter < 4000) {
    safetyCounter += 1;
    const isToday = cursor === todayKey;

    if (activeDayKeys.has(cursor)) {
      dayStatusMap[cursor] = 'active';
      running += 1;
      if (running > longest) longest = running;
    } else if (emergencyDayKeys.has(cursor)) {
      // Emergency stops NEVER consume monthly streak freezes
      dayStatusMap[cursor] = 'emergency';
      running += 1;
      if (running > longest) longest = running;
    } else if (!isToday) {
      // Missed past day: check monthly freeze budget (3 per YYYY-MM month)
      const monthKey = cursor.slice(0, 7);
      const used = freezesPerMonth.get(monthKey) || 0;
      if (running > 0 && used < MONTHLY_FREEZE_ALLOWANCE) {
        freezesPerMonth.set(monthKey, used + 1);
        dayStatusMap[cursor] = 'freeze';
        running += 1;
        if (running > longest) longest = running;
      } else {
        dayStatusMap[cursor] = 'none';
        running = 0;
      }
    }

    cursor = addDaysToKey(cursor, 1);
  }

  const activeToday = activeDayKeys.has(todayKey);
  const emergencyToday = emergencyDayKeys.has(todayKey);
  const freezesUsedThisMonth = freezesPerMonth.get(currentMonthPrefix) || 0;

  const sortedActiveOnly = Array.from(activeDayKeys).sort();
  const lastActiveDateKey =
    sortedActiveOnly.length > 0
      ? sortedActiveOnly[sortedActiveOnly.length - 1]
      : null;

  return {
    currentStreak: running,
    longestStreak: Math.max(longest, running),
    activeToday,
    emergencyToday,
    freezesUsedThisMonth,
    freezesRemainingThisMonth: Math.max(
      0,
      MONTHLY_FREEZE_ALLOWANCE - freezesUsedThisMonth
    ),
    lastActiveDateKey,
    dayStatusMap,
    totalActiveDays: activeDayKeys.size,
  };
}

export interface VisibleFriendStreak {
  name: string;
  email: string; // Kept internal for routing nudges — never rendered in UI
  avatarBg: string;
  isCurrentUser: boolean;
  joined: boolean;
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  lastActiveDateKey: string | null;
}

export function getFriendDisplayNameByEmail(
  email?: string | null,
  fallbackName?: string
): string {
  const norm = (email || '').trim().toLowerCase();
  const found = STREAK_FRIENDS_DIRECTORY.find((f) => f.email === norm);
  return found?.name || fallbackName || 'Operator';
}

export function getVisibleStreakFriends(
  viewerEmail: string | undefined | null,
  remoteProfiles: FriendStreakProfile[],
  todayDateKey: string
): VisibleFriendStreak[] {
  const normViewer = (viewerEmail || '').trim().toLowerCase();
  const byEmail = new Map<string, FriendStreakProfile>();
  for (const p of remoteProfiles) {
    if (p.email) {
      byEmail.set(p.email.trim().toLowerCase(), p);
    }
  }

  return STREAK_FRIENDS_DIRECTORY.filter((entry) => {
    if (entry.visibleOnlyToEmail) {
      return entry.visibleOnlyToEmail.toLowerCase() === normViewer;
    }
    return true;
  })
    .map((entry) => {
      const remote = byEmail.get(entry.email);
      const isActiveToday = Boolean(
        remote &&
          (remote.activeToday || remote.lastActiveDateKey === todayDateKey)
      );
      return {
        name: entry.name,
        email: entry.email,
        avatarBg: entry.avatarBg,
        isCurrentUser: entry.email === normViewer,
        joined: Boolean(remote),
        currentStreak: remote?.currentStreak ?? 0,
        longestStreak: remote?.longestStreak ?? 0,
        activeToday: isActiveToday,
        lastActiveDateKey: remote?.lastActiveDateKey ?? null,
      };
    })
    .sort((a, b) => {
      if (b.currentStreak !== a.currentStreak) {
        return b.currentStreak - a.currentStreak;
      }
      if (a.isCurrentUser !== b.isCurrentUser) {
        return a.isCurrentUser ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
}
