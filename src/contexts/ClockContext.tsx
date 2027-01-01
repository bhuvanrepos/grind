import React, { createContext, useContext, useEffect, useState } from 'react';

const LiveClockContext = createContext<number>(Date.now());
const CoarseClockContext = createContext<number>(Date.now());

/**
 * Isolates the 1-second and 15-second ticks from AppContext so pages that
 * do not render live ticking seconds (Vault, Templates, Settings, Studio,
 * Analytics charts, AppShell navbar) do NOT re-render every second.
 */
export function ClockProvider({ children }: { children: React.ReactNode }) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [coarseNowMs, setCoarseNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    let lastCoarse = Date.now();
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t - lastCoarse >= 15000) {
        lastCoarse = t;
        setCoarseNowMs(t);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <CoarseClockContext.Provider value={coarseNowMs}>
      <LiveClockContext.Provider value={nowMs}>
        {children}
      </LiveClockContext.Provider>
    </CoarseClockContext.Provider>
  );
}

/** Subscribes to 1-second live wall-clock updates (timers / lockscreen clock). */
export function useNowMs(): number {
  return useContext(LiveClockContext);
}

/** Subscribes to 15-second coarse updates (calendar badges & analytics charts). */
export function useCoarseNowMs(): number {
  return useContext(CoarseClockContext);
}
