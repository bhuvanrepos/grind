import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, DEFAULT_ADMIN_WORKSPACE_ID, getEnvWhitelist } from '../lib/firebase';
import type {
  Cycle,
  CycleReport,
  FriendStreakProfile,
  ImportantDateEntry,
  MotivationMediaItem,
  SessionLog,
  StreakNudge,
  StudyAsset,
  TaskTemplate,
  UniversalVaultLink,
  UserSettings,
  VaultLink,
} from '../types/models';
import { DEFAULT_STUDY_TEMPLATE } from '../data/defaultTemplate';

// Strict per-UID user isolation inside the single Admin Firebase project
const workspaceCol = (uid: string, name: string) => {
  if (!db) throw new Error('Firestore is not initialized');
  return collection(db, 'users', uid, name);
};

const workspaceDoc = (uid: string, colName: string, docId: string) => {
  if (!db) throw new Error('Firestore is not initialized');
  return doc(db, 'users', uid, colName, docId);
};

// Firestore rejects explicit `undefined` values in nested objects/arrays.
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function fetchServerAnchoredNowMs(workspaceId: string): Promise<number> {
  if (!db) return Date.now();
  const probeRef = workspaceDoc(workspaceId, 'userSettings', '_clockProbe');
  await setDoc(probeRef, { ts: serverTimestamp() }, { merge: true });
  const snap = await getDoc(probeRef);
  const ts = snap.data()?.ts;
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return Date.now();
}

export async function checkEmailWhitelist(email: string): Promise<{
  allowed: boolean;
  source: 'firestore' | 'env' | 'none';
  whitelistCount: number;
  slotIndex: number;
  workspaceId: string;
  isAdmin: boolean;
}> {
  const normalized = email.trim().toLowerCase();
  const envList = getEnvWhitelist();

  if (db) {
    try {
      const snap = await getDoc(doc(db, 'config', 'whitelist'));
      if (snap.exists()) {
        const data = snap.data();
        const emails = Array.isArray(data?.emails)
          ? data.emails
              .map((e: unknown) => String(e).trim().toLowerCase())
              .filter(Boolean)
              .slice(0, 7)
          : [];
        const adminEmail =
          typeof data?.adminEmail === 'string'
            ? data.adminEmail.trim().toLowerCase()
            : emails[0] || '';
        const workspaceId =
          typeof data?.workspaceId === 'string' && data.workspaceId.trim()
            ? data.workspaceId.trim()
            : DEFAULT_ADMIN_WORKSPACE_ID;

        const idx = emails.indexOf(normalized);
        return {
          allowed: idx !== -1,
          source: 'firestore',
          whitelistCount: emails.length,
          slotIndex: idx !== -1 ? idx + 1 : -1,
          workspaceId,
          isAdmin: normalized === adminEmail || idx === 0,
        };
      }
    } catch {
      // Fallback to env list if Firestore whitelist document is absent
    }
  }

  if (envList.length > 0) {
    const idx = envList.indexOf(normalized);
    return {
      allowed: idx !== -1,
      source: 'env',
      whitelistCount: envList.length,
      slotIndex: idx !== -1 ? idx + 1 : -1,
      workspaceId: DEFAULT_ADMIN_WORKSPACE_ID,
      isAdmin: idx === 0,
    };
  }

  return {
    allowed: false,
    source: 'none',
    whitelistCount: 0,
    slotIndex: -1,
    workspaceId: DEFAULT_ADMIN_WORKSPACE_ID,
    isAdmin: false,
  };
}

export function subscribeUserSettings(
  workspaceId: string,
  defaults: Omit<UserSettings, 'uid'>,
  onData: (settings: UserSettings) => void
): Unsubscribe {
  if (!db) {
    onData({ uid: workspaceId, ...defaults });
    return () => {};
  }
  const ref = workspaceDoc(workspaceId, 'userSettings', 'profile');
  return onSnapshot(ref, async (snap) => {
    if (!snap.exists()) {
      const initial: UserSettings = {
        uid: workspaceId,
        ...defaults,
        updatedAtMs: Date.now(),
      };
      await setDoc(ref, initial, { merge: true });
      onData(initial);
    } else {
      onData({ uid: workspaceId, ...defaults, ...(snap.data() as Partial<UserSettings>) });
    }
  });
}

export async function saveUserSettings(
  workspaceId: string,
  patch: Partial<UserSettings>
): Promise<void> {
  if (!db) return;
  const ref = workspaceDoc(workspaceId, 'userSettings', 'profile');
  await setDoc(
    ref,
    stripUndefinedDeep({ ...patch, uid: workspaceId, updatedAtMs: Date.now() }),
    { merge: true }
  );
}

export function subscribeCycles(
  workspaceId: string,
  onData: (cycles: Cycle[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(workspaceCol(workspaceId, 'cycles'), orderBy('startedAtMs', 'desc'));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as Cycle));
  });
}

export async function upsertCycle(workspaceId: string, cycle: Cycle): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'cycles', cycle.id),
    stripUndefinedDeep(cycle),
    { merge: true }
  );
}

export async function updateCycleFields(
  workspaceId: string,
  cycleId: string,
  patch: Partial<Cycle>
): Promise<void> {
  if (!db) return;
  await updateDoc(
    workspaceDoc(workspaceId, 'cycles', cycleId),
    stripUndefinedDeep({
      ...patch,
      updatedAtMs: Date.now(),
    })
  );
}

export function subscribeSessions(
  workspaceId: string,
  onData: (sessions: SessionLog[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(workspaceCol(workspaceId, 'sessions'), orderBy('startTimeMs', 'asc'));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as SessionLog));
  });
}

export async function upsertSession(
  workspaceId: string,
  session: SessionLog
): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'sessions', session.id),
    stripUndefinedDeep(session),
    { merge: true }
  );
}

export async function removeSessionDoc(
  workspaceId: string,
  sessionId: string
): Promise<void> {
  if (!db) return;
  await deleteDoc(workspaceDoc(workspaceId, 'sessions', sessionId));
}

export function subscribeReports(
  workspaceId: string,
  onData: (reports: CycleReport[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(
    workspaceCol(workspaceId, 'reports'),
    orderBy('cycleStartedAtMs', 'desc')
  );
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as CycleReport));
  });
}

export async function upsertReport(
  workspaceId: string,
  report: CycleReport
): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'reports', report.id),
    stripUndefinedDeep(report),
    { merge: true }
  );
}

export function subscribeAssets(
  workspaceId: string,
  onData: (assets: StudyAsset[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(workspaceCol(workspaceId, 'assets'), orderBy('createdAtMs', 'desc'));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as StudyAsset));
  });
}

export async function upsertAsset(workspaceId: string, asset: StudyAsset): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'assets', asset.id),
    stripUndefinedDeep(asset),
    { merge: true }
  );
}

export async function removeAssetDoc(
  workspaceId: string,
  assetId: string
): Promise<void> {
  if (!db) return;
  await deleteDoc(workspaceDoc(workspaceId, 'assets', assetId));
}

export function subscribeTemplates(
  workspaceId: string,
  onData: (templates: TaskTemplate[]) => void
): Unsubscribe {
  if (!db) {
    onData([DEFAULT_STUDY_TEMPLATE]);
    return () => {};
  }
  const q = query(workspaceCol(workspaceId, 'templates'), orderBy('createdAtMs', 'asc'));
  return onSnapshot(q, async (snap) => {
    const personal = snap.docs.map((d) => d.data() as TaskTemplate);
    let globalList: TaskTemplate[] = [DEFAULT_STUDY_TEMPLATE];
    try {
      if (db) {
        const gSnap = await getDocs(collection(db, 'globalTemplates'));
        if (!gSnap.empty) {
          globalList = gSnap.docs.map((d) => d.data() as TaskTemplate);
        }
      }
    } catch {
      // Built-in default remains available
    }
    const merged = [...globalList, ...personal.filter((p) => !p.isGlobalDefault)];
    onData(merged);
  });
}

export async function upsertTemplate(
  workspaceId: string,
  template: TaskTemplate
): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'templates', template.id),
    stripUndefinedDeep({ ...template, uid: workspaceId }),
    { merge: true }
  );
}

export async function removeTemplate(
  workspaceId: string,
  templateId: string
): Promise<void> {
  if (!db) return;
  await deleteDoc(workspaceDoc(workspaceId, 'templates', templateId));
}

export function subscribeVaultLinks(
  workspaceId: string,
  onData: (links: VaultLink[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(
    workspaceCol(workspaceId, 'vaultLinks'),
    orderBy('dateAddedMs', 'desc')
  );
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as VaultLink));
  });
}

export async function upsertVaultLink(
  workspaceId: string,
  link: VaultLink
): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'vaultLinks', link.id),
    stripUndefinedDeep(link),
    { merge: true }
  );
}

export async function removeVaultLink(
  workspaceId: string,
  linkId: string
): Promise<void> {
  if (!db) return;
  await deleteDoc(workspaceDoc(workspaceId, 'vaultLinks', linkId));
}

export function subscribeMotivationMedia(
  workspaceId: string,
  onData: (items: MotivationMediaItem[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(
    workspaceCol(workspaceId, 'motivationMedia'),
    orderBy('createdAtMs', 'desc')
  );
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as MotivationMediaItem));
  });
}

export async function upsertMotivationMedia(
  workspaceId: string,
  item: MotivationMediaItem
): Promise<void> {
  if (!db) return;
  await setDoc(
    workspaceDoc(workspaceId, 'motivationMedia', item.id),
    stripUndefinedDeep(item)
  );
}

export async function removeMotivationMedia(
  workspaceId: string,
  mediaId: string
): Promise<void> {
  if (!db) return;
  await deleteDoc(workspaceDoc(workspaceId, 'motivationMedia', mediaId));
}

// =========================================================================
// Shared Universal Vault & Universal Important Dates (accessible to all 7 accounts)
// =========================================================================

export function subscribeUniversalVault(
  onData: (links: UniversalVaultLink[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(collection(db, 'universalVault'), orderBy('dateAddedMs', 'desc'));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as UniversalVaultLink));
  });
}

export async function upsertUniversalVaultLink(
  link: UniversalVaultLink
): Promise<void> {
  if (!db) return;
  await setDoc(
    doc(db, 'universalVault', link.id),
    stripUndefinedDeep(link),
    { merge: true }
  );
}

export async function removeUniversalVaultLink(linkId: string): Promise<void> {
  if (!db) return;
  await deleteDoc(doc(db, 'universalVault', linkId));
}

export function subscribeUniversalDates(
  onData: (items: ImportantDateEntry[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(collection(db, 'universalDates'), orderBy('updatedAtMs', 'desc'));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => d.data() as ImportantDateEntry));
  });
}

export async function upsertUniversalDate(entry: ImportantDateEntry): Promise<void> {
  if (!db || !entry.id) return;
  await setDoc(
    doc(db, 'universalDates', entry.id),
    stripUndefinedDeep({ ...entry, scope: 'universal' }),
    { merge: true }
  );
}

export async function removeUniversalDate(dateEntryId: string): Promise<void> {
  if (!db) return;
  await deleteDoc(doc(db, 'universalDates', dateEntryId));
}

// =========================================================================
// Shared Friend Streaks & Accountability Nudges (across whitelisted users)
// =========================================================================

export function subscribeFriendStreaks(
  onData: (profiles: FriendStreakProfile[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(collection(db, 'friendStreaks'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as FriendStreakProfile));
    },
    () => {
      // Gracefully ignore until friendStreaks rules are published in Firebase Console
    }
  );
}

export async function upsertFriendStreak(
  profile: FriendStreakProfile
): Promise<void> {
  if (!db || !profile.email) return;
  const key = profile.email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  try {
    await setDoc(
      doc(db, 'friendStreaks', key),
      stripUndefinedDeep(profile),
      { merge: true }
    );
  } catch {
    // Ignore silently if rules not yet published
  }
}

export function subscribeStreakNudges(
  onData: (nudges: StreakNudge[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const q = query(collection(db, 'streakNudges'), orderBy('createdAtMs', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as StreakNudge));
    },
    () => {
      // Gracefully ignore until streakNudges rules are published
    }
  );
}

export async function sendStreakNudge(nudge: StreakNudge): Promise<void> {
  if (!db) return;
  await setDoc(doc(db, 'streakNudges', nudge.id), stripUndefinedDeep(nudge));
}

export async function markStreakNudgeRead(nudgeId: string): Promise<void> {
  if (!db) return;
  try {
    await updateDoc(doc(db, 'streakNudges', nudgeId), {
      readByRecipient: true,
    });
  } catch {
    // ignore
  }
}
