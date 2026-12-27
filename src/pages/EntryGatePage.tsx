import { useCallback, useEffect, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronUp, Clock, LockOpen } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useViewport } from '../hooks/useViewport';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import { formatDurationHMS } from '../utils/time';

export const DEFAULT_LOCK_SCREEN_PC = '/images/Lock_Screen_pc.jpg';
export const DEFAULT_LOCK_SCREEN_MOBILE = '/images/Lock_Screen_mobile.jpg';

interface EntryGatePageProps {
  mode?: 'default' | 'personal';
  onUnlockOverride?: () => void;
}

export function EntryGatePage({
  mode = 'default',
  onUnlockOverride,
}: EntryGatePageProps) {
  const { settings, unlockGate, activeCycle, nowMs } = useApp();
  const { isMobile } = useViewport();
  const [unlocking, setUnlocking] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(5);

  const dragY = useMotionValue(0);
  const bgScale = useTransform(dragY, [-240, 0], [1.08, 1]);
  const overlayOpacity = useTransform(dragY, [-240, 0], [0.25, 1]);

  const bgImage =
    mode === 'personal'
      ? isMobile
        ? settings.lockScreenMobileUrl || settings.lockScreenDesktopUrl || DEFAULT_LOCK_SCREEN_MOBILE
        : settings.lockScreenDesktopUrl || settings.lockScreenMobileUrl || DEFAULT_LOCK_SCREEN_PC
      : isMobile
        ? DEFAULT_LOCK_SCREEN_MOBILE
        : DEFAULT_LOCK_SCREEN_PC;
  const resolvedBgImage = useResolvedMediaUrl(bgImage);

  const formattedClock = new Date(nowMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const formattedSeconds = new Date(nowMs).toLocaleTimeString([], {
    second: '2-digit',
  });
  const formattedDate = new Date(nowMs).toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const remainingCycleSeconds = activeCycle
    ? Math.max(0, Math.floor((activeCycle.endsAtMs - nowMs) / 1000))
    : null;

  const triggerUnlock = useCallback(() => {
    if (unlocking) return;
    setUnlocking(true);
    window.setTimeout(() => {
      if (onUnlockOverride) {
        onUnlockOverride();
      } else {
        unlockGate();
      }
    }, 420);
  }, [unlocking, onUnlockOverride, unlockGate]);

  const activeQuote =
    mode === 'default'
      ? "I fail sometimes, I succeed sometimes, so that's fair enough. It's a package deal"
      : (isMobile ? settings.lockScreenMobileQuote : settings.lockScreenDesktopQuote)?.trim() ||
        '';
  const activeAuthor =
    mode === 'default'
      ? 'Sachin Ramesh Tendulkar'
      : (isMobile ? settings.lockScreenMobileAuthor : settings.lockScreenDesktopAuthor)?.trim() ||
        '';

  useEffect(() => {
    if (mode !== 'personal' || unlocking) return;
    setSecondsLeft(5);
    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(intervalId);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    const timerId = window.setTimeout(() => {
      triggerUnlock();
    }, 5000);
    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timerId);
    };
  }, [mode, triggerUnlock, unlocking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerUnlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerUnlock]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={
        unlocking
          ? { opacity: 0, y: -90, scale: 1.04, filter: 'blur(12px)' }
          : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
      }
      transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[100] overflow-hidden bg-[#07090F] flex flex-col justify-between select-none"
    >
      {/* Full-Screen Welcome / Lock Screen Image Behind */}
      <motion.div style={{ scale: bgScale }} className="absolute inset-0 z-0">
        {resolvedBgImage && (
          <img
            src={resolvedBgImage}
            alt={
              mode === 'personal'
                ? 'Personal Welcome Screen'
                : isMobile
                  ? 'G.R.I.N.D Mobile Opening Screen'
                  : 'G.R.I.N.D Desktop Opening Screen'
            }
            className="w-full h-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#07090F]/80 via-[#07090F]/45 to-[#07090F]/90" />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.35)_0%,rgba(7,9,15,0.75)_100%)]"
        />
      </motion.div>

      {/* Top Status Bar */}
      <div className="relative z-10 flex items-center justify-between px-4 sm:px-8 pt-5 sm:pt-6">
        <div className="obsidian-glass rounded-full pl-1.5 pr-4 py-1.5 flex items-center gap-2.5 border border-amber-400/35 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
          <div className="w-7 h-7 rounded-full overflow-hidden border border-amber-400/60 shrink-0 bg-[#07090F]">
            <img
              src="/images/logo.png"
              alt="G.R.I.N.D"
              className="w-full h-full object-cover scale-[1.12]"
            />
          </div>
          <div className="flex flex-col leading-none">
            <span className="font-montega text-xs sm:text-sm font-bold tracking-[0.18em] text-amber-200">
              G.R.I.N.D
            </span>
            <span className="font-elegant italic text-[10px] text-slate-300 hidden sm:inline mt-0.5">
              Guided Routine, Intelligence &amp; Next-Day Diagnostics
            </span>
          </div>
        </div>
        {remainingCycleSeconds !== null && (
          <div className="obsidian-glass rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs text-accent-cyan font-mono border border-accent-cyan/30">
            <Clock className="w-3.5 h-3.5" />
            <span>Cycle Remaining: {formatDurationHMS(remainingCycleSeconds)}</span>
          </div>
        )}
      </div>

      {/* Center Stage: Quote Above (on Default Opening Screen) + Glassmorphic Clock Overlay */}
      <motion.div
        style={{ opacity: overlayOpacity }}
        className="relative z-10 flex flex-col items-center text-center px-4 sm:px-8 max-w-4xl mx-auto my-auto gap-6 sm:gap-8"
      >
        {activeQuote && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="px-4 sm:px-6"
          >
            <blockquote className="font-luxena text-2xl sm:text-4xl md:text-[42px] leading-[1.32] sm:leading-[1.28] tracking-[0.01em] text-white/95 drop-shadow-[0_6px_28px_rgba(0,0,0,0.9)]">
              &ldquo;{activeQuote}&rdquo;
            </blockquote>
            {activeAuthor && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.32, ease: 'easeOut' }}
                className="mt-3 sm:mt-4 flex items-center justify-center gap-3"
              >
                <span className="h-[1px] w-8 sm:w-12 bg-gradient-to-r from-transparent to-amber-300/70" />
                <span className="font-signature text-2xl sm:text-4xl text-amber-200 tracking-wide drop-shadow-[0_4px_18px_rgba(245,158,11,0.45)]">
                  {activeAuthor}
                </span>
                <span className="h-[1px] w-8 sm:w-12 bg-gradient-to-l from-transparent to-amber-300/70" />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* Glassmorphic Clock Overlay */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="obsidian-glass-elevated specular-border rounded-3xl px-8 py-6 sm:px-14 sm:py-8 backdrop-blur-2xl bg-[#07090F]/55 border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        >
          <p className="text-[11px] sm:text-xs uppercase tracking-[0.26em] text-accent-cyan/90 font-medium mb-1.5">
            {formattedDate}
          </p>
          <div className="flex items-baseline justify-center gap-2">
            <span className="font-mono text-5xl sm:text-7xl font-bold tracking-tight text-white tabular-nums">
              {formattedClock}
            </span>
            <span className="font-mono text-lg sm:text-2xl text-slate-300 tabular-nums">
              {formattedSeconds}
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-2.5">
            {mode === 'personal' ? (
              <>
                Personal Gate •{' '}
                <span className="text-white font-semibold">
                  {settings.displayName}
                </span>
              </>
            ) : (
              <span className="text-amber-200/90 font-medium">
                Guided Routine, Intelligence &amp; Next-Day Diagnostics
              </span>
            )}
          </p>
        </motion.div>
      </motion.div>

      {/* 3D Slide / Click-to-Unlock Handle */}
      <div className="relative z-10 pb-8 sm:pb-10 px-6 flex flex-col items-center gap-2.5">
        <motion.div
          drag="y"
          dragConstraints={{ top: -180, bottom: 0 }}
          dragElastic={0.12}
          style={{ y: dragY }}
          onDragEnd={(_, info) => {
            if (info.offset.y < -70 || info.velocity.y < -300) {
              triggerUnlock();
            }
          }}
          whileHover={{ scale: 1.04, y: -2 }}
          whileTap={{ scale: 0.96 }}
          onClick={triggerUnlock}
          className="cursor-pointer obsidian-glass-elevated specular-border rounded-full px-7 py-3.5 flex items-center gap-3 text-xs sm:text-sm font-semibold text-white shadow-[0_0_28px_rgba(0,240,255,0.28)] hover:border-accent-cyan/60 transition-colors"
        >
          <motion.span
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          >
            <ChevronUp className="w-4 h-4 text-accent-cyan" />
          </motion.span>
          <LockOpen className="w-4 h-4 text-accent-amber" />
          <span>
            {mode === 'personal'
              ? `Auto-entering in ${secondsLeft}s • Click to Skip`
              : 'Slide Up or Click to Enter G.R.I.N.D'}
          </span>
        </motion.div>
        <span className="text-[10px] font-mono text-slate-300/80 tracking-[0.2em] uppercase">
          {mode === 'personal'
            ? `${isMobile ? 'Personal Mobile Welcome Gate' : 'Personal Desktop Welcome Gate'} • Disappears in 5s`
            : isMobile
              ? 'Default Mobile Opening Screen'
              : 'Default Desktop Opening Screen'}{' '}
          • Press Enter
        </span>
      </div>
    </motion.div>
  );
}
