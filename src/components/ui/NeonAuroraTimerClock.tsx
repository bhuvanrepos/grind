import { AnimatePresence, motion } from 'framer-motion';
import { Lock, Play, ShieldAlert } from 'lucide-react';
import type { CycleStatus } from '../../types/models';

interface NeonAuroraTimerClockProps {
  remainingSeconds: number;
  progress: number; // 0 to 1
  status: CycleStatus | 'IDLE';
  isTaskRunning: boolean;
  onStartNewCycle?: () => void;
  hideIdleStartButton?: boolean;
}

const SEGMENT_COLORS = [
  // Hours 0..5: Electric Cyan
  '#00F0FF',
  '#06E6FF',
  '#0FD6FF',
  '#1AC5FF',
  '#27B4FF',
  '#38A3FF',
  // Hours 6..11: Indigo -> Violet
  '#4F8BFF',
  '#6366F1',
  '#755CF5',
  '#8B5CF6',
  '#A855F7',
  '#C054EE',
  // Hours 12..17: Coral -> Warm Amber
  '#EC4899',
  '#F43F5E',
  '#FB7185',
  '#F97316',
  '#F59E0B',
  '#FBBF24',
  // Hours 18..23: Final Sprint Emerald -> Cyan Gold
  '#84CC16',
  '#22C55E',
  '#10B981',
  '#14B8A6',
  '#06B6D4',
  '#00F0FF',
];

function AnimatedDigit({
  digit,
  secondary = false,
}: {
  digit: string;
  secondary?: boolean;
}) {
  return (
    <span className="relative inline-flex justify-center w-[0.64em] h-[1.15em] overflow-hidden align-middle">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={digit}
          initial={{ y: '65%', opacity: 0, filter: 'blur(4px)' }}
          animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
          exit={{ y: '-65%', opacity: 0, filter: 'blur(4px)' }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className={`inline-block font-mono tabular-nums leading-none ${
            secondary ? 'text-slate-400/90' : 'text-white'
          }`}
        >
          {digit}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function NeonAuroraTimerClock({
  remainingSeconds,
  progress,
  status,
  isTaskRunning,
  onStartNewCycle,
  hideIdleStartButton = false,
}: NeonAuroraTimerClockProps) {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const h = String(Math.floor(safe / 3600)).padStart(2, '0');
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');

  const isEmergency = status === 'EMERGENCY_STOPPED';
  const isCycleActive = status === 'ACTIVE' || status === 'PAUSED';
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const elapsedHoursFloat = clampedProgress * 24;
  const activeHourIdx = Math.min(23, Math.floor(elapsedHoursFloat));

  return (
    <div className="flex flex-col items-center justify-center py-1 select-none w-full">
      {/* Matte Obsidian Clock Card with Neon RGB Aurora Aura */}
      <div className="relative group w-full max-w-[320px]">
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: isCycleActive
              ? isTaskRunning
                ? [0.78, 1, 0.78]
                : [0.55, 0.75, 0.55]
              : [0.35, 0.55, 0.35],
            scale: isTaskRunning ? [1, 1.04, 1] : [0.99, 1.01, 0.99],
          }}
          transition={{
            duration: isTaskRunning ? 2.4 : 4.2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          className="absolute -inset-2.5 rounded-[28px] blur-xl pointer-events-none"
          style={{
            background: isEmergency
              ? 'linear-gradient(90deg, rgba(239,68,68,0.85), rgba(245,158,11,0.65))'
              : 'linear-gradient(105deg, rgba(0, 240, 255, 0.85) 0%, rgba(99, 102, 241, 0.8) 42%, rgba(236, 72, 153, 0.78) 72%, rgba(249, 115, 22, 0.85) 100%)',
          }}
        />

        {/* Matte Black Rounded Display Pill */}
        <div className="relative z-10 rounded-[22px] bg-[#050609] border border-white/15 px-5 py-4 sm:py-5 shadow-[0_18px_40px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/[0.06] to-transparent"
          />

          <div className="relative flex items-center justify-center text-3xl sm:text-4xl xl:text-[40px] font-light tracking-tight">
            <AnimatedDigit digit={h[0]} />
            <AnimatedDigit digit={h[1]} secondary />

            <motion.span
              animate={{ opacity: isCycleActive ? [1, 0.25, 1] : 0.5 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }}
              className="mx-1 sm:mx-1.5 text-slate-400 font-light"
            >
              :
            </motion.span>

            <AnimatedDigit digit={m[0]} />
            <AnimatedDigit digit={m[1]} secondary />

            <motion.span
              animate={{ opacity: isCycleActive ? [1, 0.25, 1] : 0.5 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }}
              className="mx-1 sm:mx-1.5 text-slate-400 font-light"
            >
              :
            </motion.span>

            <AnimatedDigit digit={s[0]} />
            <AnimatedDigit digit={s[1]} secondary />
          </div>

          {/* 24-Hour Color-Segmented Timeline Line Below Timer */}
          <div className="mt-3.5 space-y-1">
            <div
              className="grid grid-cols-24 gap-[3px] items-center"
              style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
            >
              {SEGMENT_COLORS.map((segColor, idx) => {
                const isElapsed = isCycleActive && idx < activeHourIdx;
                const isCurrentHour = isCycleActive && idx === activeHourIdx;
                return (
                  <div
                    key={idx}
                    title={`Hour ${idx}–${idx + 1} of 24h cycle`}
                    className={`h-2 rounded-full transition-all duration-500 ${
                      isCurrentHour ? 'scale-y-125 animate-pulse' : ''
                    }`}
                    style={{
                      backgroundColor:
                        isElapsed || isCurrentHour
                          ? segColor
                          : `${segColor}24`,
                      boxShadow:
                        isCurrentHour
                          ? `0 0 10px ${segColor}`
                          : isElapsed
                            ? `0 0 5px ${segColor}88`
                            : 'none',
                    }}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-[9px] font-mono text-slate-500">
              <span>0h</span>
              <span>6h</span>
              <span>12h</span>
              <span>18h</span>
              <span>24h</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Indicator / Start Control */}
      {!isCycleActive ? (
        hideIdleStartButton ? null : (
          <motion.button
            type="button"
            onClick={onStartNewCycle}
            whileHover={{ scale: 1.04, y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-xs font-mono font-semibold tracking-[0.18em] uppercase border bg-gradient-to-b from-white/[0.14] to-black/90 border-white/25 hover:border-accent-cyan/70 text-white shadow-[0_10px_24px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.22)] hover:shadow-[0_0_24px_rgba(0,240,255,0.3)]"
          >
            <Play className="w-3.5 h-3.5 text-accent-cyan" />
            <span>START 24H CYCLE</span>
          </motion.button>
        )
      ) : (
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 border border-white/15 text-[10px] font-mono text-slate-300">
            <Lock className="w-3 h-3 text-accent-amber" />
            24H CLOCK NON-PAUSABLE
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-mono ${
              isTaskRunning
                ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan'
                : 'bg-white/[0.04] border-white/10 text-slate-400'
            }`}
          >
            {isTaskRunning ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-accent-cyan animate-ping" />
                TASK TIMER LIVE
              </>
            ) : (
              <>
                <ShieldAlert className="w-3 h-3 text-accent-crimson" />
                STOPS ONLY VIA NOT TODAY
              </>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
