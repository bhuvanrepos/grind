import React, { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastItem } from '../types/models';
import { createId } from '../utils/uid';

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = createId('toast');
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 5200);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        className="fixed bottom-20 md:bottom-6 right-4 z-[90] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
        aria-live="polite"
      >
        <AnimatePresence>
          {toasts.map((t) => {
            const icon =
              t.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-accent-emerald shrink-0" />
              ) : t.type === 'warning' ? (
                <AlertTriangle className="w-5 h-5 text-accent-amber shrink-0" />
              ) : t.type === 'error' ? (
                <XCircle className="w-5 h-5 text-accent-crimson shrink-0" />
              ) : (
                <Info className="w-5 h-5 text-accent-cyan shrink-0" />
              );

            const borderColor =
              t.type === 'success'
                ? 'border-accent-emerald/35'
                : t.type === 'warning'
                  ? 'border-accent-amber/35'
                  : t.type === 'error'
                    ? 'border-accent-crimson/35'
                    : 'border-accent-cyan/35';

            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className={`pointer-events-auto obsidian-glass-elevated rounded-xl p-3.5 border ${borderColor} flex items-start gap-3`}
              >
                <div className="mt-0.5">{icon}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-100">{t.title}</p>
                  {t.description && (
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      {t.description}
                    </p>
                  )}
                  {t.actionLabel && t.onAction && (
                    <button
                      type="button"
                      onClick={() => {
                        t.onAction?.();
                        dismiss(t.id);
                      }}
                      className="mt-2 inline-flex items-center text-xs font-medium text-accent-cyan hover:underline"
                    >
                      {t.actionLabel}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-500 hover:text-slate-200 transition-colors p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
