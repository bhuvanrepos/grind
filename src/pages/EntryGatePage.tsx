import { useCallback, useEffect, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronUp, Clock, LockOpen } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useNowMs } from '../contexts/ClockContext';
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
  const { settings, unlockGate, activeCycle } = useApp();
  const nowMs = useNowMs();
  const { isMobile } = useViewport();
  const [unlocking, setUnlocking] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(5);

  const dragY = useMotionValue(0);
  const bgScale = useTransform(dragY, [-240, 0], [1.08, 1]);
  const overlayOpacity = useTransform(dragY, [-240, 0], [0.25, 1]);

  const bgImage =
    mode === 'personal'
      ? isMobile
        ? settings.lockScreenMobileUrl ||
          settings.lockScreenDesktopUrl ||
          DEFAULT_LOCK_SCREEN_MOBILE
        : settings.lockScreenDesktopUrl ||
          settings.lockScreenMobileUrl ||
          DEFAULT_LOCK_SCREEN_PC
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
      className="fixed inset-0 z-[100] h-[100dvh] overflow-hidden bg-[#07090F] flex flex-col justify-between select-none"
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
            className={`w-full h-full object-cover ${
              isMobile ? 'object-[center_20%]' : 'object-center'
            }`}
          />
        )}
        {/* Lighter upper scrim on mobile so portrait faces stay crisp and completely unobstructed */}
        <div
          className={`absolute inset-0 ${
            isMobile
              ? 'bg-gradient-to-b from-[#07090F]/55 via-transparent via-45% to-[#07090F]/95'
              : 'bg-gradient-to-b from-[#07090F]/80 via-[#07090F]/45 to-[#07090F]/90'
          }`}
        />
        {!isMobile && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.35)_0%,rgba(7,9,15,0.75)_100%)]"
          />
        )}
      </motion.div>

      {/* Top Status Bar — Compact Single-Line Pills */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-6">
        <div className="obsidian-glass rounded-full pl-1.5 pr-3 sm:pr-4 py-1 sm:py-1.5 flex items-center gap-2 border border-amber-400/35 shadow-[0_0_20px_rgba(245,158,11,0.2)] shrink-0">
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full overflow-hidden border border-amber-400/60 shrink-0 bg-[#07090F]">
            <img
              src="/images/logo.png"
              alt="G.R.I.N.D"
              className="w-full h-full object-cover scale-[1.12]"
            />
          </div>
          <div className="flex flex-col leading-none">
            <span className="font-montega text-xs sm:text-sm font-bold tracking-[0.16em] text-amber-200 whitespace-nowrap">
              G.R.I.N.D
            </span>
            <span className="font-elegant italic text-[10px] text-slate-300 hidden sm:inline mt-0.5">
              Guided Routine, Intelligence &amp; Next-Day Diagnostics
            </span>
          </div>
        </div>
        {remainingCycleSeconds !== null && (
          <div className="obsidian-glass rounded-full px-3 py-1 sm:py-1.5 flex items-center gap-1.5 text-[11px] sm:text-xs text-accent-cyan font-mono border border-accent-cyan/30 whitespace-nowrap shrink-0">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">{formatDurationHMS(remainingCycleSeconds)}</span>
            <span className="hidden sm:inline">
              Cycle Remaining: {formatDurationHMS(remainingCycleSeconds)}
            </span>
          </div>
        )}
      </div>

      {/* Stage Content:
          - Desktop: centered Quote + Glassmorphic Clock
          - Mobile: pushed smoothly into lower third (mt-auto) so faces in upper/center portrait remain clear! */}
      <motion.div
        style={{ opacity: overlayOpacity }}
        className={`relative z-10 flex flex-col items-center text-center px-4 sm:px-8 max-w-4xl mx-auto ${
          isMobile ? 'mt-auto mb-4 gap-3.5 w-full' : 'my-auto gap-6 sm:gap-8'
        }`}
      >
        {/* True Translucent Glassmorphic Timer Overlay (Placed First on Mobile Bottom Stage or Below Quote on Desktop) */}
        {isMobile ? (
          <>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              style={{
                backdropFilter: 'blur(22px)',
                WebkitBackdropFilter: 'blur(22px)',
              }}
              className="w-full max-w-[310px] rounded-3xl px-5 py-3.5 bg-white/[0.08] border border-white/25 shadow-[0_16px_42px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]"
            >
              <p className="text-[10px] uppercase tracking-[0.24em] text-accent-cyan font-semibold mb-1">
                {formattedDate}
              </p>
              <div className="flex items-baseline justify-center gap-1.5">
                <span className="font-mono text-4xl font-bold tracking-tight text-white tabular-nums drop-shadow">
                  {formattedClock}
                </span>
                <span className="font-mono text-base text-slate-200 tabular-nums">
                  {formattedSeconds}
                </span>
              </div>
              <p className="text-[11px] text-slate-100/90 mt-1 truncate">
                {mode === 'personal' ? (
                  <>
                    Personal Gate •{' '}
                    <span className="text-amber-200 font-semibold">
                      {settings.displayName}
                    </span>
                  </>
                ) : (
                  <span className="text-amber-200 font-medium">
                    Guided Routine &amp; Diagnostics
                  </span>
                )}
              </p>
            </motion.div>

            {activeQuote && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="px-2 max-w-sm"
              >
                <blockquote className="font-luxena text-lg leading-snug text-white/95 drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)]">
                  &ldquo;{activeQuote}&rdquo;
                </blockquote>
                {activeAuthor && (
                  <div className="mt-1.5 flex items-center justify-center gap-2.5">
                    <span className="h-[1px] w-6 bg-gradient-to-r from-transparent to-amber-300/70" />
                    <span className="font-signature text-2xl text-amber-200 tracking-wide drop-shadow-[0_4px_14px_rgba(245,158,11,0.5)]">
                      {activeAuthor}
                    </span>
                    <span className="h-[1px] w-6 bg-gradient-to-l from-transparent to-amber-300/70" />
                  </div>
                )}
              </motion.div>
            )}
          </>
        ) : (
          <>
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

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
              style={{
                backdropFilter: 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
              }}
              className="rounded-3xl px-14 py-8 bg-white/[0.06] border border-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.2)]"
            >
              <p className="text-xs uppercase tracking-[0.26em] text-accent-cyan/95 font-medium mb-1.5">
                {formattedDate}
              </p>
              <div className="flex items-baseline justify-center gap-2">
                <span className="font-mono text-7xl font-bold tracking-tight text-white tabular-nums">
                  {formattedClock}
                </span>
                <span className="font-mono text-2xl text-slate-300 tabular-nums">
                  {formattedSeconds}
                </span>
              </div>
              <p className="text-xs text-slate-200 mt-2.5">
                {mode === 'personal' ? (
                  <>
                    Personal Gate •{' '}
                    <span className="text-white font-semibold">
                      {settings.displayName}
                    </span>
                  </>
                ) : (
                  <span className="text-amber-200/95 font-medium">
                    Guided Routine, Intelligence &amp; Next-Day Diagnostics
                  </span>
                )}
              </p>
            </motion.div>
          </>
        )}
      </motion.div>

      {/* 3D Slide / Click-to-Unlock Handle */}
      <div className="relative z-10 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-10 px-4 flex flex-col items-center gap-2">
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
          className="cursor-pointer obsidian-glass-elevated specular-border rounded-full px-5 sm:px-7 py-3 sm:py-3.5 flex items-center gap-2.5 sm:gap-3 text-xs sm:text-sm font-semibold text-white shadow-[0_0_28px_rgba(0,240,255,0.28)] hover:border-accent-cyan/60 transition-colors whitespace-nowrap"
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
              ? `Auto-entering in ${secondsLeft}s • Tap to Skip`
              : 'Slide Up or Tap to Enter'}
          </span>
        </motion.div>
        <span className="text-[10px] font-mono text-slate-300/80 tracking-[0.16em] uppercase text-center whitespace-nowrap">
          {mode === 'personal'
            ? `${isMobile ? 'Personal Mobile Gate' : 'Personal Desktop Gate'} • Auto 5s`
            : isMobile
              ? 'Default Mobile Gate'
              : 'Default Desktop Opening Screen'}
        </span>
      </div>
    </motion.div>
  );
}
