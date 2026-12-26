import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useViewport } from '../../hooks/useViewport';
import type { CycleStatus } from '../../types/models';

interface OrbitalRingProps {
  progress: number; // 0 to 1
  status: CycleStatus | 'IDLE';
  isTaskRunning: boolean;
}

function getAccentHex(status: CycleStatus | 'IDLE', isTaskRunning: boolean): string {
  if (status === 'EMERGENCY_STOPPED') return '#EF4444';
  if (status === 'COMPLETED') return '#10B981';
  if (isTaskRunning) return '#00F0FF';
  if (status === 'ACTIVE' || status === 'PAUSED') return '#6366F1';
  return '#475569';
}

function OrbitalMesh({ progress, status, isTaskRunning }: OrbitalRingProps) {
  const groupRef = useRef<THREE.Group>(null);
  const gyroRef = useRef<THREE.Mesh>(null);
  const accentHex = getAccentHex(status, isTaskRunning);

  const clamped = Math.max(0.005, Math.min(1, progress));
  const arcAngle = clamped * Math.PI * 2;

  const tickPositions = useMemo(() => {
    const items: Array<[number, number, number]> = [];
    for (let i = 0; i < 24; i++) {
      const theta = (i / 24) * Math.PI * 2;
      items.push([Math.cos(theta) * 2.15, Math.sin(theta) * 2.15, 0]);
    }
    return items;
  }, []);

  useFrame((state, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        state.pointer.x * 0.25,
        0.05
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        -state.pointer.y * 0.2,
        0.05
      );
    }
    if (gyroRef.current) {
      const speed = isTaskRunning ? 0.65 : 0.18;
      gyroRef.current.rotation.z += delta * speed;
      gyroRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.7) * 0.35;
    }
  });

  return (
    <group ref={groupRef}>
      <ambientLight intensity={0.65} />
      <pointLight position={[4, 4, 5]} intensity={1.8} color={accentHex} />
      <pointLight position={[-4, -3, 3]} intensity={0.9} color="#6366F1" />

      {/* Outer dark glass track */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[1.82, 0.065, 20, 96]} />
        <meshStandardMaterial
          color="#131929"
          metalness={0.85}
          roughness={0.25}
          transparent
          opacity={0.85}
        />
      </mesh>

      {/* Live 24-hour progress arc */}
      <mesh rotation={[0, 0, Math.PI / 2 - arcAngle]}>
        <torusGeometry args={[1.82, 0.088, 24, 96, arcAngle]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={isTaskRunning ? 1.55 : 0.85}
          metalness={0.4}
          roughness={0.2}
        />
      </mesh>

      {/* Inner gyroscopic orbital ring */}
      <mesh ref={gyroRef}>
        <torusGeometry args={[1.45, 0.02, 16, 72]} />
        <meshStandardMaterial
          color="#818CF8"
          emissive="#6366F1"
          emissiveIntensity={0.65}
          transparent
          opacity={0.55}
        />
      </mesh>

      {/* 24-hour perimeter markers */}
      {tickPositions.map((pos, idx) => (
        <mesh key={idx} position={pos}>
          <sphereGeometry args={[idx % 6 === 0 ? 0.045 : 0.022, 10, 10]} />
          <meshBasicMaterial
            color={idx / 24 <= clamped ? accentHex : '#334155'}
          />
        </mesh>
      ))}
    </group>
  );
}

export function OrbitalCycleClock3D({
  progress,
  status,
  isTaskRunning,
  centerLabel,
  centerSublabel,
}: OrbitalRingProps & {
  centerLabel: string;
  centerSublabel: string;
}) {
  const { isMobile } = useViewport();
  const accentHex = getAccentHex(status, isTaskRunning);
  const clamped = Math.max(0, Math.min(1, progress));
  const circumference = 2 * Math.PI * 86;
  const strokeDashoffset = circumference * (1 - clamped);

  return (
    <div className="relative w-56 h-56 sm:w-64 sm:h-64 mx-auto flex items-center justify-center select-none">
      {isMobile ? (
        /* GPU-accelerated lightweight 3D-perspective SVG ring for mobile (<768px) */
        <svg
          viewBox="0 0 200 200"
          className="w-full h-full -rotate-90 gpu-layer"
          style={{ filter: `drop-shadow(0 0 14px ${accentHex}44)` }}
        >
          <circle
            cx="100"
            cy="100"
            r="86"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="8"
          />
          <circle
            cx="100"
            cy="100"
            r="86"
            fill="none"
            stroke={accentHex}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
          <circle
            cx="100"
            cy="100"
            r="70"
            fill="none"
            stroke="rgba(99,102,241,0.28)"
            strokeWidth="1.5"
            strokeDasharray="4 6"
          />
        </svg>
      ) : (
        <div className="absolute inset-0">
          <Canvas
            dpr={[1, 2]}
            camera={{ position: [0, 0, 5.2], fov: 46 }}
            gl={{ antialias: true, alpha: true }}
          >
            <OrbitalMesh
              progress={progress}
              status={status}
              isTaskRunning={isTaskRunning}
            />
          </Canvas>
        </div>
      )}

      {/* Center Readout Overlay */}
      <div className="relative z-10 text-center pointer-events-none px-4">
        <div
          className="font-mono text-2xl sm:text-3xl font-bold tracking-tight text-white"
          style={{ textShadow: `0 0 18px ${accentHex}55` }}
        >
          {centerLabel}
        </div>
        <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-400 mt-1">
          {centerSublabel}
        </div>
      </div>
    </div>
  );
}
