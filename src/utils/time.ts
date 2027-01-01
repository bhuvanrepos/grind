export const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function getTaskTargetSeconds(task: {
  plannedMinutes: number;
  plannedSeconds?: number;
}): number {
  if (typeof task.plannedSeconds === 'number' && task.plannedSeconds > 0) {
    return Math.round(task.plannedSeconds);
  }
  return Math.max(0, Math.round((task.plannedMinutes || 0) * 60));
}

export function formatDurationHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatCompactTimerSpan(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (s > 0) {
    return `${h}h${m}m${s}s`;
  }
  if (h > 0 && m > 0) return `${h}h${m}m`;
  if (h > 0) return `${h}h0m`;
  return `${m}m`;
}

export function formatMinutesReadable(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h 00m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatSecondsReadable(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0 && s > 0) return `${h}h${m}m${s}s`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatTimestampShort(ms: number): string {
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTimeReadable(ms: number): string {
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateKey(ms: number): string {
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateDaysRemaining(dateKey: string, nowMs = Date.now()): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1).getTime();
  const nowDate = new Date(nowMs);
  const todayStart = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();
  return Math.round((target - todayStart) / (24 * 60 * 60 * 1000));
}

export function formatDaysRemainingLabel(days: number): string {
  if (days === 0) return 'Today!';
  if (days === 1) return '1d left';
  if (days > 1) return `${days}d left`;
  return `${Math.abs(days)}d ago`;
}

export function buildCycleLabel(startedAtMs: number): string {
  const datePart = new Date(startedAtMs).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = new Date(startedAtMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} • ${timePart} (24h Window)`;
}

export function toTimeInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
