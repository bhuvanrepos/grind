import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Keyboard } from 'lucide-react';
import { formatCompactTimerSpan } from '../../utils/time';

interface DurationTimerPickerProps {
  valueSeconds: number;
  onChange: (nextSeconds: number) => void;
  compact?: boolean;
  label?: string;
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => i);
const MINUTE_SECOND_OPTIONS = Array.from({ length: 60 }, (_, i) => i);

const QUICK_PRESETS = [
  { label: '15m', seconds: 15 * 60 },
  { label: '30m', seconds: 30 * 60 },
  { label: '45m', seconds: 45 * 60 },
  { label: '1h', seconds: 3600 },
  { label: '1h30m', seconds: 90 * 60 },
  { label: '2h', seconds: 2 * 3600 },
  { label: '4h', seconds: 4 * 3600 },
];

export function parseTimerExpression(raw: string): number | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;

  // Match optional h, m, s expressions like "2h34m56s", "2h 34m", "45m", "30s"
  const hmsMatch = clean.match(
    /^(?:(\d{1,2})\s*h)?\s*(?:(\d{1,2})\s*m)?\s*(?:(\d{1,2})\s*s)?$/
  );
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const h = Math.min(23, Number(hmsMatch[1] || 0));
    const m = Math.min(59, Number(hmsMatch[2] || 0));
    const s = Math.min(59, Number(hmsMatch[3] || 0));
    return h * 3600 + m * 60 + s;
  }

  // Match colon format "2:34:56" or "1:30"
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p));
    if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
      if (parts.length === 3) {
        return (
          Math.min(23, parts[0]) * 3600 +
          Math.min(59, parts[1]) * 60 +
          Math.min(59, parts[2])
        );
      }
      if (parts.length === 2) {
        return Math.min(23, parts[0]) * 3600 + Math.min(59, parts[1]) * 60;
      }
    }
  }

  // Pure numeric minutes fallback (e.g. "90" -> 90m)
  if (/^\d+$/.test(clean)) {
    const mins = Math.min(23 * 60 + 59, Number(clean));
    return mins * 60;
  }

  return null;
}

export function DurationTimerPicker({
  valueSeconds,
  onChange,
  compact = false,
  label = 'Task Timer Span',
}: DurationTimerPickerProps) {
  const safe = Math.max(10, Math.min(24 * 3600 - 1, Math.round(valueSeconds)));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const [manualText, setManualText] = useState(() => `${hours}h${minutes}m${seconds}s`);
  const [openDrum, setOpenDrum] = useState<'h' | 'm' | 's' | null>(null);

  useEffect(() => {
    setManualText(`${hours}h${minutes}m${seconds}s`);
  }, [hours, minutes, seconds]);

  const commitHMS = (nextH: number, nextM: number, nextS: number) => {
    const h = ((nextH % 24) + 24) % 24;
    const m = ((nextM % 60) + 60) % 60;
    const s = ((nextS % 60) + 60) % 60;
    const total = Math.max(10, h * 3600 + m * 60 + s);
    onChange(total);
  };

  const progressRatio = Math.min(1, safe / (12 * 3600));
  const strokeDasharray = 2 * Math.PI * 24;
  const strokeDashoffset = strokeDasharray * (1 - progressRatio);

  const columns: Array<{
    key: 'h' | 'm' | 's';
    title: string;
    unit: string;
    value: number;
    options: number[];
    onStep: (delta: number) => void;
    onSelect: (val: number) => void;
  }> = [
    {
      key: 'h',
      title: 'Hours',
      unit: 'h',
      value: hours,
      options: HOUR_OPTIONS,
      onStep: (d) => commitHMS(hours + d, minutes, seconds),
      onSelect: (v) => commitHMS(v, minutes, seconds),
    },
    {
      key: 'm',
      title: 'Mins',
      unit: 'm',
      value: minutes,
      options: MINUTE_SECOND_OPTIONS,
      onStep: (d) => commitHMS(hours, minutes + d, seconds),
      onSelect: (v) => commitHMS(hours, v, seconds),
    },
    {
      key: 's',
      title: 'Secs',
      unit: 's',
      value: seconds,
      options: MINUTE_SECOND_OPTIONS,
      onStep: (d) => commitHMS(hours, minutes, seconds + d),
      onSelect: (v) => commitHMS(hours, minutes, v),
    },
  ];

  return (
    <div
      className={`rounded-2xl bg-black/50 border border-white/15 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3.5'
      } relative`}
    >
      {/* Top Dial Header Matching 24h Clock */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
            <svg className="w-12 h-12 -rotate-90" viewBox="0 0 60 60">
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="4"
              />
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="url(#timerDialGrad)"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-300"
              />
              <defs>
                <linearGradient id="timerDialGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#00F0FF" />
                  <stop offset="100%" stopColor="#F59E0B" />
                </linearGradient>
              </defs>
            </svg>
            <Clock className="w-4 h-4 text-accent-cyan absolute" />
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              {label}
            </div>
            <div className="font-mono text-base sm:text-lg font-bold text-white tracking-wide">
              {hours}h{minutes}m{seconds}s
            </div>
          </div>
        </div>

        {/* Manual Direct Typing Box in 00h00m00s / 2h34m56s Format */}
        <div className="flex items-center gap-1.5 rounded-xl bg-white/[0.05] border border-white/15 focus-within:border-accent-cyan px-2.5 py-1.5">
          <Keyboard className="w-3.5 h-3.5 text-accent-amber shrink-0" />
          <input
            type="text"
            value={manualText}
            onChange={(e) => {
              const txt = e.target.value;
              setManualText(txt);
              const parsed = parseTimerExpression(txt);
              if (parsed !== null && parsed >= 10) {
                onChange(parsed);
              }
            }}
            onBlur={() => setManualText(`${hours}h${minutes}m${seconds}s`)}
            placeholder="00h00m00s"
            aria-label="Manual timer format e.g. 2h34m56s"
            className="w-24 sm:w-28 bg-transparent font-mono text-xs sm:text-sm font-semibold text-accent-cyan placeholder:text-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Scrollable Number Drums + Dropdowns (Scroll Wheel, Arrow Stepper, or Pick List) */}
      <div className="grid grid-cols-3 gap-2">
        {columns.map((col) => {
          const isOpen = openDrum === col.key;
          return (
            <div
              key={col.key}
              onWheel={(e) => {
                e.preventDefault();
                col.onStep(e.deltaY < 0 ? 1 : -1);
              }}
              className="relative rounded-xl bg-[#0B0F1A] border border-white/10 hover:border-accent-cyan/45 p-2 flex flex-col items-center transition-colors select-none"
              title="Scroll mouse wheel or click dropdown"
            >
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                {col.title} ({col.unit})
              </span>

              <div className="flex items-center gap-1.5 my-1">
                <button
                  type="button"
                  onClick={() => col.onStep(1)}
                  aria-label={`Increase ${col.title}`}
                  className="p-1 rounded-lg bg-white/[0.06] hover:bg-accent-cyan/20 text-slate-300 hover:text-accent-cyan"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpenDrum(isOpen ? null : col.key)}
                  className="min-w-[44px] py-0.5 px-1.5 rounded-lg bg-black/50 border border-white/10 font-mono text-base sm:text-lg font-bold text-white hover:border-accent-amber/60 tabular-nums"
                >
                  {col.value}
                  <span className="text-[11px] text-accent-amber ml-0.5">{col.unit}</span>
                </button>
                <button
                  type="button"
                  onClick={() => col.onStep(-1)}
                  aria-label={`Decrease ${col.title}`}
                  className="p-1 rounded-lg bg-white/[0.06] hover:bg-accent-cyan/20 text-slate-300 hover:text-accent-cyan"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>

              <span className="text-[9px] font-mono text-slate-500">Scroll / Tap</span>

              {isOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-40 overflow-y-auto rounded-xl bg-[#0D1322] border border-accent-cyan/50 shadow-2xl p-1 grid grid-cols-3 gap-1">
                  {col.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        col.onSelect(opt);
                        setOpenDrum(null);
                      }}
                      className={`py-1 rounded-lg font-mono text-xs transition-colors ${
                        opt === col.value
                          ? 'bg-accent-cyan text-black font-bold'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt}
                      {col.unit}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {QUICK_PRESETS.map((preset) => {
          const active = safe === preset.seconds;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange(preset.seconds)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-mono border transition-colors ${
                active
                  ? 'bg-accent-amber/25 border-accent-amber/70 text-amber-200 font-semibold'
                  : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white hover:border-white/25'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
        <span className="ml-auto text-[10px] font-mono text-slate-400">
          = {formatCompactTimerSpan(safe)}
        </span>
      </div>
    </div>
  );
}
