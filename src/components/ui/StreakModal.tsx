import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BellRing,
  ChevronLeft,
  ChevronRight,
  Flame,
  ShieldAlert,
  Snowflake,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { ModalDrawer } from './ModalDrawer';
import { getVisibleStreakFriends, MONTHLY_FREEZE_ALLOWANCE } from '../../utils/streak';
import { toDateKey } from '../../utils/time';

const SUN_FIRST_WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

interface StreakModalProps {
  open: boolean;
  onClose: () => void;
}

export function StreakModal({ open, onClose }: StreakModalProps) {
  const { user, streakSummary, friendStreaks, nudgeFriend } = useApp();
  const [activeTab, setActiveTab] = useState<'personal' | 'friends'>('personal');
  const [nudgedEmails, setNudgedEmails] = useState<Record<string, boolean>>({});

  const nowDate = new Date();
  const todayKey = toDateKey(nowDate.getTime());

  const [calCursor, setCalCursor] = useState<{ year: number; month: number }>(() => ({
    year: nowDate.getFullYear(),
    month: nowDate.getMonth(),
  }));

  const monthLabel = new Date(calCursor.year, calCursor.month, 1).toLocaleDateString([], {
    month: 'long',
    year: 'numeric',
  });

  // Build Sun -> Sat calendar rows for Duolingo connected streak capsule rendering
  const calendarWeeks = useMemo(() => {
    const first = new Date(calCursor.year, calCursor.month, 1);
    const daysInMonth = new Date(calCursor.year, calCursor.month + 1, 0).getDate();
    const startPad = first.getDay(); // 0=Sun..6=Sat

    const cells: Array<{
      day: number | null;
      dateKey: string | null;
      status: 'active' | 'freeze' | 'emergency' | 'none';
      isToday: boolean;
    }> = [];

    for (let i = 0; i < startPad; i += 1) {
      cells.push({ day: null, dateKey: null, status: 'none', isToday: false });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mStr = String(calCursor.month + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      const key = `${calCursor.year}-${mStr}-${dStr}`;
      const status = streakSummary.dayStatusMap[key] || 'none';
      cells.push({
        day: d,
        dateKey: key,
        status,
        isToday: key === todayKey,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, dateKey: null, status: 'none', isToday: false });
    }

    const weeks: Array<typeof cells> = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push(cells.slice(i, i + 7));
    }
    return weeks;
  }, [calCursor, streakSummary.dayStatusMap, todayKey]);

  const visibleFriends = useMemo(
    () => getVisibleStreakFriends(user?.email, friendStreaks, todayKey),
    [user?.email, friendStreaks, todayKey]
  );

  const shiftMonth = (delta: number) => {
    const d = new Date(calCursor.year, calCursor.month + delta, 1);
    setCalCursor({ year: d.getFullYear(), month: d.getMonth() });
  };

  return (
    <ModalDrawer
      open={open}
      onClose={onClose}
      title="Streak"
      subtitle="Daily Consistency • 3 Monthly Streak Freezes • Emergency Shield"
      icon={
        <motion.div
          animate={{ scale: [1, 1.15, 1], rotate: [-4, 4, -4] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Flame className="w-5 h-5 text-orange-400 fill-orange-400" />
        </motion.div>
      }
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        {/* PERSONAL | FRIENDS Tabs (Inspired by Duolingo Screenshots) */}
        <div className="grid grid-cols-2 border-b border-white/10">
          {(['personal', 'friends'] as const).map((tabKey) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`relative py-2.5 text-xs font-bold tracking-widest uppercase transition-colors ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tabKey === 'personal' ? 'PERSONAL' : 'FRIENDS'}
                {active && (
                  <motion.div
                    layoutId="streak-tab-underline"
                    className="absolute bottom-0 inset-x-4 h-[3px] rounded-full bg-gradient-to-r from-orange-400 via-amber-400 to-pink-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* PERSONAL TAB */}
        {activeTab === 'personal' && (
          <div className="space-y-4">
            {/* Hero Flame Card */}
            <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-orange-500 via-amber-500 to-orange-600 p-5 text-white shadow-[0_18px_45px_rgba(249,115,22,0.35)]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/25 text-[10px] font-extrabold uppercase tracking-wider mb-2">
                    <Trophy className="w-3 h-3" />
                    Streak Society
                  </span>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-display text-5xl font-black tracking-tight tabular-nums drop-shadow">
                      {streakSummary.currentStreak}
                    </span>
                    <span className="text-lg font-extrabold tracking-tight">
                      day streak!
                    </span>
                  </div>
                  <p className="text-xs text-white/90 mt-1">
                    Best streak: <strong>{streakSummary.longestStreak}d</strong> •{' '}
                    {streakSummary.totalActiveDays} total focus days
                  </p>
                </div>

                {/* Animated Glowing Flame Badge */}
                <motion.div
                  animate={{
                    scale: [1, 1.09, 1],
                    rotate: [-3, 3, -3],
                  }}
                  transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-20 h-20 rounded-full bg-white/20 border-2 border-white/40 flex items-center justify-center shadow-[0_0_32px_rgba(255,255,255,0.45)] shrink-0"
                >
                  <Flame className="w-11 h-11 text-yellow-200 fill-yellow-300 drop-shadow-[0_0_14px_rgba(253,224,71,0.9)]" />
                </motion.div>
              </div>

              <div className="mt-4 rounded-2xl bg-[#0B0E18]/85 border border-white/15 px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-slate-100">
                  {streakSummary.activeToday
                    ? 'Locked in today! Your daily flame is blazing bright.'
                    : streakSummary.emergencyToday
                      ? 'Emergency Stop shielded today — no monthly freeze consumed.'
                      : 'Start a cycle or task today to ignite today’s streak!'}
                </span>
              </div>
            </div>

            {/* Monthly 3-Freeze Allowance + Emergency Exemption Card */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Snowflake className="w-4 h-4 text-accent-cyan" />
                  Monthly Streak Freezes ({streakSummary.freezesRemainingThisMonth} /{' '}
                  {MONTHLY_FREEZE_ALLOWANCE} left)
                </div>
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: MONTHLY_FREEZE_ALLOWANCE }, (_, idx) => {
                    const available = idx < streakSummary.freezesRemainingThisMonth;
                    return (
                      <span
                        key={idx}
                        title={
                          available
                            ? 'Available Streak Freeze'
                            : 'Used Freeze This Month'
                        }
                        className={`w-7 h-7 rounded-xl flex items-center justify-center border ${
                          available
                            ? 'bg-accent-cyan/20 border-accent-cyan/60 text-accent-cyan shadow-[0_0_12px_rgba(0,240,255,0.28)]'
                            : 'bg-white/5 border-white/10 text-slate-600'
                        }`}
                      >
                        <Snowflake className="w-3.5 h-3.5" />
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-accent-crimson/10 border border-accent-crimson/30 px-3 py-2 text-[11px] text-slate-200 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-accent-crimson shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Emergency Shield Rule:</strong> Days stopped via{' '}
                  <strong className="text-red-300">&ldquo;Not Today&rdquo;</strong> count as emergencies and{' '}
                  <strong>never burn a monthly freeze</strong>. Unplanned missed days auto-use up to 3 freezes per month.
                </span>
              </div>
            </div>

            {/* Streak Calendar (Duolingo Continuous Gradient Rows) */}
            <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-sm font-bold text-white">{monthLabel}</div>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 text-center text-[11px] font-bold text-slate-400 pb-1">
                {SUN_FIRST_WEEKDAYS.map((wd) => (
                  <div key={wd}>{wd}</div>
                ))}
              </div>

              <div className="space-y-1.5">
                {calendarWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-cols-7 items-center gap-0">
                    {week.map((cell, cIdx) => {
                      if (!cell.day) {
                        return <div key={cIdx} className="h-9" />;
                      }

                      const isStreakCell = cell.status !== 'none';
                      const prevStreak = cIdx > 0 && week[cIdx - 1].status !== 'none';
                      const nextStreak = cIdx < 6 && week[cIdx + 1].status !== 'none';

                      let pillBg = '';
                      if (cell.status === 'active') {
                        pillBg =
                          'bg-gradient-to-r from-orange-500 via-pink-500 to-fuchsia-500 text-white shadow-[0_2px_10px_rgba(249,115,22,0.35)]';
                      } else if (cell.status === 'freeze') {
                        pillBg =
                          'bg-gradient-to-r from-cyan-500/80 to-sky-500/80 text-white';
                      } else if (cell.status === 'emergency') {
                        pillBg =
                          'bg-gradient-to-r from-red-500/80 to-indigo-500/80 text-white';
                      }

                      const roundClass = isStreakCell
                        ? `${!prevStreak ? 'rounded-l-full' : ''} ${
                            !nextStreak ? 'rounded-r-full' : ''
                          }`
                        : 'rounded-full';

                      return (
                        <div
                          key={cell.dateKey}
                          title={
                            cell.status === 'active'
                              ? `${cell.dateKey}: Focus Active`
                              : cell.status === 'freeze'
                                ? `${cell.dateKey}: Protected by Streak Freeze`
                                : cell.status === 'emergency'
                                  ? `${cell.dateKey}: Emergency Shield (No Freeze Used)`
                                  : `${cell.dateKey}: Idle`
                          }
                          className={`relative h-9 flex items-center justify-center text-xs font-bold ${
                            isStreakCell
                              ? pillBg
                              : 'text-slate-400 hover:bg-white/[0.04]'
                          } ${roundClass} ${
                            cell.isToday && !isStreakCell
                              ? 'ring-1 ring-amber-400/70 text-amber-200'
                              : cell.isToday
                                ? 'ring-2 ring-white'
                                : ''
                          }`}
                        >
                          <span>{cell.day}</span>
                          {cell.status === 'freeze' && (
                            <Snowflake className="w-2.5 h-2.5 absolute bottom-0.5 right-1 opacity-90" />
                          )}
                          {cell.status === 'emergency' && (
                            <ShieldAlert className="w-2.5 h-2.5 absolute bottom-0.5 right-1 opacity-90" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-white/10 text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-r from-orange-500 to-pink-500" />
                  Active Day
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-500" />
                  Freeze Used
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                  Emergency (No Freeze Used)
                </span>
              </div>
            </div>
          </div>
        )}

        {/* FRIENDS TAB (Names & Streaks only — Emails never shown; Nudge absent friends) */}
        {activeTab === 'friends' && (
          <div className="space-y-4">
            <div className="rounded-3xl bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 p-4 flex items-center justify-between text-white shadow-[0_14px_36px_rgba(249,115,22,0.3)]">
              <div>
                <div className="text-base font-extrabold flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  Friend Streaks
                </div>
                <p className="text-xs text-white/90 mt-0.5">
                  Keep your squad accountable — nudge absent friends back into G.R.I.N.D!
                </p>
              </div>
              <motion.div
                animate={{ scale: [1, 1.12, 1] }}
                transition={{ duration: 1.7, repeat: Infinity }}
                className="w-12 h-12 rounded-2xl bg-white/20 border border-white/35 flex items-center justify-center shrink-0"
              >
                <Flame className="w-7 h-7 text-yellow-200 fill-yellow-300" />
              </motion.div>
            </div>

            <div className="rounded-3xl bg-white/[0.03] border border-white/10 divide-y divide-white/[0.07] overflow-hidden">
              {visibleFriends.map((friend) => {
                const alreadyNudged = Boolean(nudgedEmails[friend.email]);
                const isLit = friend.currentStreak > 0 && friend.activeToday;
                const isAbsent = !friend.isCurrentUser && !friend.activeToday;

                return (
                  <div
                    key={friend.name}
                    className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                      friend.isCurrentUser
                        ? 'bg-accent-cyan/[0.07]'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full bg-gradient-to-br ${friend.avatarBg} flex items-center justify-center text-sm font-extrabold text-black shrink-0 shadow-lg`}
                      >
                        {friend.name[0]?.toUpperCase() || 'G'}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white flex items-center gap-1.5">
                          <span className="truncate">{friend.name}</span>
                          {friend.isCurrentUser && (
                            <span className="px-1.5 py-0.5 rounded bg-accent-cyan/20 border border-accent-cyan/40 text-[9px] font-mono text-accent-cyan uppercase">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {friend.activeToday
                            ? 'Active today • Streak safe'
                            : friend.joined
                              ? friend.lastActiveDateKey
                                ? `Absent today • Last: ${friend.lastActiveDateKey}`
                                : 'Absent today'
                              : 'Waiting for next session'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {isAbsent && (
                        <button
                          type="button"
                          disabled={alreadyNudged}
                          onClick={async () => {
                            setNudgedEmails((prev) => ({
                              ...prev,
                              [friend.email]: true,
                            }));
                            await nudgeFriend(
                              friend.email,
                              friend.name,
                              friend.currentStreak
                            );
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold border transition-all ${
                            alreadyNudged
                              ? 'bg-white/5 border-white/10 text-slate-400'
                              : 'bg-orange-500/20 hover:bg-orange-500/35 border-orange-400/55 text-orange-200 shadow-[0_0_14px_rgba(249,115,22,0.2)]'
                          }`}
                        >
                          <BellRing className="w-3 h-3" />
                          {alreadyNudged ? 'Nudged' : 'Nudge'}
                        </button>
                      )}

                      <div className="flex items-center gap-1 font-mono text-sm font-extrabold min-w-[44px] justify-end">
                        <Flame
                          className={`w-4 h-4 ${
                            isLit
                              ? 'text-orange-400 fill-orange-400 drop-shadow-[0_0_8px_rgba(251,146,60,0.85)]'
                              : friend.currentStreak > 0
                                ? 'text-amber-500/75 fill-amber-500/60'
                                : 'text-slate-500 fill-slate-600/50'
                          }`}
                        />
                        <span
                          className={
                            friend.currentStreak > 0
                              ? 'text-amber-200'
                              : 'text-slate-400'
                          }
                        >
                          {friend.currentStreak}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ModalDrawer>
  );
}
