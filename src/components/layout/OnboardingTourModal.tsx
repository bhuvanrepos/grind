import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Clock,
  FileText,
  Layers,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { MagneticButton } from '../ui/MagneticButton';

const TOUR_STEPS = [
  {
    title: '24-Hour Rolling Master Clock',
    description:
      'Cycles are anchored to server timestamps for an exact 24-hour window—not midnight resets. Start at 12 PM today, finish at 12 PM tomorrow with zero overlap.',
    icon: Clock,
    accent: 'text-accent-cyan',
  },
  {
    title: 'Tab-Close Auto-Pause & Emergency Stop',
    description:
      'Closing the tab or switching background safely pauses running clocks via heartbeats & visibility hooks. Need to abort today? Trigger Emergency Stop ("Not Today") to preserve logs and start clean next time.',
    icon: ShieldAlert,
    accent: 'text-accent-crimson',
  },
  {
    title: 'Analytics, Manual Entries & Gemini Auto-Export',
    description:
      'Inspect Gantt timelines, edit your live Markdown report throughout the day, log missed timers manually (tagged Amber), and auto-export completed cycles directly to Gemini.',
    icon: FileText,
    accent: 'text-accent-amber',
  },
  {
    title: 'Templates Hub, Evidence Vault & Motivation Studio',
    description:
      'Load the 10-hour GATE CS + Job Sprint preset or custom drag-and-drop templates, archive screenshots/PDFs with metadata, store Vault links, and focus in the desktop 3D audio studio.',
    icon: Layers,
    accent: 'text-accent-indigo',
  },
];

export function OnboardingTourModal() {
  const { showOnboarding, completeOnboarding } = useApp();
  const [step, setStep] = useState(0);

  if (!showOnboarding) return null;

  const current = TOUR_STEPS[step];
  const Icon = current.icon;
  const isLast = step === TOUR_STEPS.length - 1;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/80 backdrop-blur-md"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="relative z-10 w-full max-w-lg obsidian-glass-elevated specular-border rounded-3xl p-7"
        >
          <div className="flex items-center justify-between mb-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 px-3 py-1 text-xs font-mono text-accent-cyan">
              <Sparkles className="w-3.5 h-3.5" />
              OPERATOR BRIEFING {step + 1}/{TOUR_STEPS.length}
            </div>
            <button
              type="button"
              onClick={() => void completeOnboarding()}
              aria-label="Skip onboarding tour"
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <motion.div
            key={step}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-4">
              <Icon className={`w-6 h-6 ${current.accent}`} />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{current.title}</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {current.description}
            </p>
          </motion.div>

          <div className="flex items-center justify-between mt-8 pt-5 border-t border-white/10">
            <div className="flex items-center gap-1.5">
              {TOUR_STEPS.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === step ? 'w-7 bg-accent-cyan' : 'w-2 bg-white/20'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void completeOnboarding()}
                className="text-xs text-slate-400 hover:text-slate-200 px-3 py-2"
              >
                Skip
              </button>
              <MagneticButton
                variant={isLast ? 'cyan' : 'primary'}
                onClick={() => {
                  if (isLast) {
                    void completeOnboarding();
                  } else {
                    setStep((s) => s + 1);
                  }
                }}
              >
                {isLast ? (
                  <>
                    <Activity className="w-4 h-4" />
                    Enter Operations
                  </>
                ) : (
                  <>
                    Next
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </MagneticButton>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
