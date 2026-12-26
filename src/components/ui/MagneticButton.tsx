import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useViewport } from '../../hooks/useViewport';

interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'cyan' | 'emerald' | 'amber' | 'crimson' | 'ghost';
  children: React.ReactNode;
}

const VARIANT_CLASSES: Record<NonNullable<MagneticButtonProps['variant']>, string> = {
  primary:
    'bg-gradient-to-b from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-white border border-indigo-300/45 shadow-[0_6px_22px_rgba(99,102,241,0.42),inset_0_1px_0_rgba(255,255,255,0.28)]',
  cyan:
    'bg-gradient-to-b from-cyan-400/25 to-sky-500/20 hover:from-cyan-400/35 hover:to-sky-500/30 text-cyan-50 border border-cyan-300/60 hover:border-cyan-200/85 shadow-[0_6px_22px_rgba(0,240,255,0.26),inset_0_1px_0_rgba(255,255,255,0.22)]',
  emerald:
    'bg-gradient-to-b from-emerald-400/28 to-teal-500/22 hover:from-emerald-400/38 hover:to-teal-500/32 text-emerald-50 border border-emerald-300/60 hover:border-emerald-200/85 shadow-[0_6px_22px_rgba(16,185,129,0.28),inset_0_1px_0_rgba(255,255,255,0.22)]',
  amber:
    'bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 hover:from-amber-300 hover:via-orange-300 hover:to-amber-400 text-slate-950 font-bold border border-amber-200/75 shadow-[0_8px_28px_rgba(245,158,11,0.45),inset_0_1px_0_rgba(255,255,255,0.5)]',
  crimson:
    'bg-gradient-to-b from-red-500/30 to-rose-600/25 hover:from-red-500/45 hover:to-rose-600/38 text-red-50 border border-red-400/65 hover:border-red-300/90 shadow-[0_6px_22px_rgba(239,68,68,0.34),inset_0_1px_0_rgba(255,255,255,0.2)]',
  ghost:
    'bg-gradient-to-b from-white/[0.12] to-white/[0.04] hover:from-white/[0.18] hover:to-white/[0.08] text-slate-100 hover:text-white border border-white/20 hover:border-white/40 shadow-[0_6px_18px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)]',
};

export function MagneticButton({
  variant = 'primary',
  className = '',
  children,
  disabled,
  onClick,
  type = 'button',
  ...rest
}: MagneticButtonProps) {
  const { isMobile } = useViewport();
  const ref = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isMobile || disabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    setOffset({
      x: Math.max(-5, Math.min(5, dx * 0.12)),
      y: Math.max(-4, Math.min(4, dy * 0.14)),
    });
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        setHovered(false);
        setOffset({ x: 0, y: 0 });
      }}
      className={`group relative inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${className}`}
      {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      <motion.span
        animate={{
          x: offset.x,
          y: offset.y,
          scale: hovered && !disabled ? 1.02 : 1,
        }}
        transition={{ type: 'spring', stiffness: 450, damping: 26 }}
        className="relative z-10 inline-flex items-center justify-center gap-2 pointer-events-none"
      >
        {children}
      </motion.span>
    </button>
  );
}
