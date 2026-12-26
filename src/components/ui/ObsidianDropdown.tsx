import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { GripHorizontal, X } from 'lucide-react';

interface ObsidianDropdownProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  title?: string;
  align?: 'left' | 'right';
  widthClass?: string;
  draggable?: boolean;
  onMouseEnterPanel?: () => void;
  onMouseLeavePanel?: () => void;
  children: React.ReactNode;
}

export function ObsidianDropdown({
  open,
  onClose,
  anchorRef,
  title,
  align = 'right',
  widthClass = 'w-72',
  draggable = true,
  onMouseEnterPanel,
  onMouseLeavePanel,
  children,
}: ObsidianDropdownProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const updatePosition = () => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const panelWidth = panelRef.current?.offsetWidth || 320;
    const panelHeight = panelRef.current?.offsetHeight || 280;

    // Always prefer opening downwards below the trigger
    let top = rect.bottom + 10;
    if (top + panelHeight > window.innerHeight - 16 && rect.top > panelHeight + 16) {
      top = rect.top - panelHeight - 10;
    }
    top = Math.max(12, Math.min(top, window.innerHeight - Math.min(panelHeight, 360) - 12));

    let left = align === 'right' ? rect.right - panelWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - panelWidth - 12));

    setCoords({ top, left, ready: true });
  };

  useLayoutEffect(() => {
    if (!open) {
      setCoords((c) => ({ ...c, ready: false }));
      return;
    }
    updatePosition();
    const raf = requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, anchorRef]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          drag={draggable}
          dragMomentum={false}
          dragElastic={0.05}
          onMouseEnter={onMouseEnterPanel}
          onMouseLeave={onMouseLeavePanel}
          initial={{ opacity: 0, y: -12, scale: 0.95 }}
          animate={{ opacity: coords.ready ? 1 : 0, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 420, damping: 30 }}
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            transformOrigin: 'top center',
          }}
          className={`z-[140] ${widthClass} max-w-[calc(100vw-24px)] rounded-2xl obsidian-glass-elevated specular-border overflow-hidden shadow-[0_26px_70px_rgba(0,0,0,0.88),0_0_28px_rgba(0,240,255,0.14)]`}
        >
          {/* Neon top edge */}
          <div
            aria-hidden="true"
            className="h-[2px] w-full bg-gradient-to-r from-accent-cyan via-accent-indigo to-accent-amber"
          />

          {/* Draggable header bar */}
          <div
            className={`flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/10 bg-white/[0.03] ${
              draggable ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {draggable && (
                <GripHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 truncate">
                {title || 'Menu'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dismiss dropdown"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2.5 max-h-[70vh] overflow-y-auto">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
