import { useEffect, useRef, useState } from 'react';

interface WaveformScrubberProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  disabled?: boolean;
  analyser?: AnalyserNode | null;
  onSeek: (nextSeconds: number) => void;
}

const WAVE_BAR_COUNT = 56;

export function WaveformScrubber({
  currentTime,
  duration,
  isPlaying,
  disabled = false,
  analyser,
  onSeek,
}: WaveformScrubberProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [freqBins, setFreqBins] = useState<number[]>(() =>
    Array.from({ length: WAVE_BAR_COUNT }, (_, i) => 0.35 + Math.sin(i * 0.45) * 0.25)
  );

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const freqBuffer = new Uint8Array(64);
    let lastTick = performance.now();

    const loop = (now: number) => {
      if (now - lastTick >= 45) {
        lastTick = now;
        setPhase((p) => (p + 0.24) % (Math.PI * 20));
        if (analyser) {
          analyser.getByteFrequencyData(freqBuffer);
          const next: number[] = [];
          for (let i = 0; i < WAVE_BAR_COUNT; i += 1) {
            const bin = freqBuffer[i % 48] / 255;
            const harmonic =
              0.24 +
              Math.abs(Math.sin(now * 0.005 + i * 0.38)) * 0.35 +
              bin * 0.65;
            next.push(Math.min(1, harmonic));
          }
          setFreqBins(next);
        } else {
          setFreqBins(
            Array.from({ length: WAVE_BAR_COUNT }, (_, i) => {
              const w1 = Math.sin(now * 0.0055 + i * 0.42);
              const w2 = Math.cos(now * 0.0038 - i * 0.25);
              return 0.28 + Math.abs(w1 * 0.45 + w2 * 0.28);
            })
          );
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, analyser]);

  const progressRatio =
    !disabled && duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  const seekFromPointer = (clientX: number) => {
    if (disabled || !containerRef.current || !duration) return;
    const rect = containerRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  // Continuous sine ribbon overlay along center
  const wavePathD = (() => {
    const pts: string[] = [];
    const width = 400;
    const midY = 20;
    for (let x = 0; x <= width; x += 8) {
      const amp = isPlaying ? 7.5 : 2.2;
      const y =
        midY +
        Math.sin((x / width) * Math.PI * 6 + phase) * amp * Math.sin((x / width) * Math.PI);
      pts.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`);
    }
    return pts.join(' ');
  })();

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label="Audio waveform progress"
      aria-valuemin={0}
      aria-valuemax={duration || 100}
      aria-valuenow={Math.round(currentTime)}
      tabIndex={disabled ? -1 : 0}
      onPointerDown={(e) => {
        if (disabled) return;
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        seekFromPointer(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging && !disabled) {
          seekFromPointer(e.clientX);
        }
      }}
      onPointerUp={() => setDragging(false)}
      className={`relative h-11 flex-1 flex items-center select-none ${
        disabled ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer group'
      }`}
    >
      {/* Harmonic Multi-Bar Waveform */}
      <div className="w-full h-9 flex items-center justify-between gap-[2px] px-1">
        {freqBins.map((val, idx) => {
          const barPct = (idx + 0.5) / WAVE_BAR_COUNT;
          const isPlayed = barPct <= progressRatio;
          const staticShape = 0.25 + Math.abs(Math.sin(idx * 0.45)) * 0.45;
          const heightPct = isPlaying ? Math.round(22 + val * 76) : Math.round(20 + staticShape * 52);

          return (
            <span
              key={idx}
              style={{ height: `${heightPct}%` }}
              className={`flex-1 rounded-full transition-[height,background-color] duration-100 ${
                isPlayed
                  ? 'bg-gradient-to-t from-accent-amber via-accent-cyan to-white shadow-[0_0_8px_rgba(0,240,255,0.45)]'
                  : 'bg-white/20 group-hover:bg-white/30'
              }`}
            />
          );
        })}
      </div>

      {/* Flowing Sine Wave Ribbon */}
      <svg
        viewBox="0 0 400 40"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-80"
      >
        <defs>
          <linearGradient id="waveLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset={`${Math.max(5, progressRatio * 100)}%`} stopColor="#00F0FF" />
            <stop offset={`${Math.min(100, progressRatio * 100 + 1)}%`} stopColor="rgba(255,255,255,0.22)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.12)" />
          </linearGradient>
        </defs>
        <path
          d={wavePathD}
          fill="none"
          stroke="url(#waveLineGrad)"
          strokeWidth={isPlaying ? 2 : 1.2}
          strokeLinecap="round"
        />
      </svg>

      {/* Glowing Playhead Orb */}
      {!disabled && duration > 0 && (
        <div
          style={{ left: `${progressRatio * 100}%` }}
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-accent-cyan shadow-[0_0_14px_rgba(0,240,255,0.9)] pointer-events-none transition-[left] duration-100"
        />
      )}
    </div>
  );
}
