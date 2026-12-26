import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useViewport } from '../../hooks/useViewport';

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
  disableTilt?: boolean;
}

export function TiltCard({
  children,
  className = '',
  glowColor = 'rgba(0, 240, 255, 0.14)',
  disableTilt = false,
}: TiltCardProps) {
  const { isMobile } = useViewport();
  const cardRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });
  const [hovered, setHovered] = useState(false);

  const allowTilt = !isMobile && !disableTilt;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!allowTilt || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rotateY = (x - 0.5) * 7;
    const rotateX = (0.5 - y) * 7;
    setTransform({
      rotateX,
      rotateY,
      glareX: x * 100,
      glareY: y * 100,
    });
  };

  const handleMouseLeave = () => {
    setHovered(false);
    setTransform({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });
  };

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 12 }}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      animate={
        allowTilt
          ? {
              opacity: 1,
              y: hovered ? -2 : 0,
              rotateX: transform.rotateX,
              rotateY: transform.rotateY,
            }
          : { opacity: 1, y: 0 }
      }
      transition={{ type: 'spring', stiffness: 320, damping: 26, mass: 0.6 }}
      style={{ transformStyle: 'preserve-3d', perspective: 1000 }}
      className={`relative obsidian-glass specular-border rounded-3xl overflow-hidden transition-shadow duration-300 hover:shadow-[0_18px_48px_rgba(0,0,0,0.72)] ${className}`}
    >
      {allowTilt && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: hovered ? 1 : 0,
            background: `radial-gradient(420px circle at ${transform.glareX}% ${transform.glareY}%, ${glowColor}, transparent 60%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
