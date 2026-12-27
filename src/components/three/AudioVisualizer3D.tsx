import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface VisualizerSceneProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
}

function ArcReactorCore({ analyser, isPlaying }: VisualizerSceneProps) {
  const outerRingRef = useRef<THREE.Group>(null);
  const arcSegmentsRef = useRef<THREE.Group>(null);
  const turbineBarsRef = useRef<THREE.Group>(null);
  const innerHaloRef = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.Points>(null);

  const freqData = useMemo(() => new Uint8Array(64), []);
  const coilAngles = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    []
  );
  const barAngles = useMemo(
    () => Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2),
    []
  );
  const arcAngles = useMemo(() => [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3], []);

  const particlePositions = useMemo(() => {
    const count = 48;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const r = 2.65 + (i % 3) * 0.24;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a) * r;
      pos[i * 3 + 2] = ((i % 5) - 2) * 0.18;
    }
    return pos;
  }, []);

  useFrame((state, delta) => {
    let bass = 0.1;
    let mid = 0.08;
    const t = state.clock.elapsedTime;

    if (analyser && isPlaying) {
      analyser.getByteFrequencyData(freqData);
      const bassSum = freqData.slice(0, 8).reduce((a, b) => a + b, 0);
      const midSum = freqData.slice(8, 28).reduce((a, b) => a + b, 0);
      bass = 0.12 + (bassSum / (8 * 255)) * 0.92;
      mid = 0.12 + (midSum / (20 * 255)) * 0.88;
    } else if (isPlaying) {
      bass = 0.28 + Math.sin(t * 3.4) * 0.18;
      mid = 0.24 + Math.cos(t * 4.7) * 0.15;
    }

    if (outerRingRef.current) {
      const s = 1 + bass * 0.14;
      outerRingRef.current.scale.setScalar(
        THREE.MathUtils.lerp(outerRingRef.current.scale.x, s, 0.16)
      );
      outerRingRef.current.rotation.z += delta * (isPlaying ? 0.42 : 0.1);
    }

    if (arcSegmentsRef.current) {
      const s = 1 + mid * 0.18;
      arcSegmentsRef.current.scale.setScalar(
        THREE.MathUtils.lerp(arcSegmentsRef.current.scale.x, s, 0.16)
      );
      arcSegmentsRef.current.rotation.z -= delta * (isPlaying ? 0.65 : 0.14);
      arcSegmentsRef.current.rotation.x = Math.sin(t * 0.55) * 0.18;
    }

    if (innerHaloRef.current) {
      const s = 1 + bass * 0.22;
      innerHaloRef.current.scale.setScalar(
        THREE.MathUtils.lerp(innerHaloRef.current.scale.x, s, 0.2)
      );
    }

    if (turbineBarsRef.current) {
      turbineBarsRef.current.children.forEach((child, idx) => {
        const mesh = child as THREE.Mesh;
        const bin =
          analyser && isPlaying
            ? freqData[idx % 32] / 255
            : isPlaying
              ? 0.22 + Math.abs(Math.sin(t * 3.6 + idx * 0.35)) * 0.58
              : 0.08;
        const targetY = 0.25 + bin * 1.5;
        mesh.scale.y = THREE.MathUtils.lerp(mesh.scale.y, targetY, 0.24);
      });
      turbineBarsRef.current.rotation.z += delta * (isPlaying ? 0.22 : 0.05);
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.z -= delta * (isPlaying ? 0.26 : 0.06);
      particlesRef.current.rotation.y = Math.sin(t * 0.4) * 0.22;
    }
  });

  return (
    <group>
      <ambientLight intensity={0.65} />
      <pointLight position={[0, 0, 5]} intensity={2.4} color="#00F0FF" />
      <pointLight position={[2, -2, 3]} intensity={1.4} color="#F59E0B" />

      {/* Outer Reactor Housing + 12 Glowing Copper/Cyan Induction Coils */}
      <group ref={outerRingRef}>
        <mesh>
          <torusGeometry args={[2.35, 0.032, 16, 120]} />
          <meshStandardMaterial
            color="#00F0FF"
            emissive="#00F0FF"
            emissiveIntensity={isPlaying ? 1.5 : 0.85}
            transparent
            opacity={0.78}
          />
        </mesh>
        {coilAngles.map((angle, i) => (
          <mesh
            key={`coil-${i}`}
            position={[Math.cos(angle) * 2.35, Math.sin(angle) * 2.35, 0]}
            rotation={[0, 0, angle]}
          >
            <boxGeometry args={[0.14, 0.09, 0.08]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? '#F59E0B' : '#00F0FF'}
              emissive={i % 2 === 0 ? '#F59E0B' : '#00F0FF'}
              emissiveIntensity={isPlaying ? 1.6 : 0.9}
            />
          </mesh>
        ))}
      </group>

      {/* Mid Counter-Rotating Segmented Reactor Arcs */}
      <group ref={arcSegmentsRef}>
        {arcAngles.map((startAngle, i) => (
          <mesh key={`arc-${i}`} rotation={[0, 0, startAngle]}>
            <torusGeometry args={[1.92, 0.045, 16, 48, Math.PI * 0.45]} />
            <meshStandardMaterial
              color={i === 1 ? '#F59E0B' : '#00F0FF'}
              emissive={i === 1 ? '#F59E0B' : '#00F0FF'}
              emissiveIntensity={isPlaying ? 1.4 : 0.75}
              transparent
              opacity={0.85}
            />
          </mesh>
        ))}
      </group>

      {/* 48 Audio-Reactive Plasma Turbine Blades */}
      <group ref={turbineBarsRef}>
        {barAngles.map((angle, i) => (
          <mesh
            key={`bar-${i}`}
            position={[Math.cos(angle) * 1.52, Math.sin(angle) * 1.52, 0]}
            rotation={[0, 0, angle - Math.PI / 2]}
          >
            <boxGeometry args={[0.032, 0.24, 0.04]} />
            <meshStandardMaterial
              color={i % 3 === 0 ? '#F59E0B' : '#00F0FF'}
              emissive={i % 3 === 0 ? '#F59E0B' : '#00F0FF'}
              emissiveIntensity={1.1}
              transparent
              opacity={0.88}
            />
          </mesh>
        ))}
      </group>

      {/* Inner Containment Ring */}
      <mesh ref={innerHaloRef}>
        <torusGeometry args={[1.18, 0.025, 16, 96]} />
        <meshStandardMaterial
          color="#F59E0B"
          emissive="#F59E0B"
          emissiveIntensity={isPlaying ? 1.7 : 0.9}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* Orbital Energy Sparks */}
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={particlePositions.length / 3}
            array={particlePositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.055}
          color="#00F0FF"
          transparent
          opacity={isPlaying ? 0.85 : 0.45}
          sizeAttenuation
        />
      </points>
    </group>
  );
}

export function AudioVisualizer3D({ analyser, isPlaying }: VisualizerSceneProps) {
  return (
    <div className="relative w-full h-full flex items-center justify-center pointer-events-none select-none">
      {/* Ambient Radial Arc Reactor Glow */}
      <div
        aria-hidden="true"
        className={`absolute w-56 h-56 rounded-full blur-3xl transition-opacity duration-500 ${
          isPlaying
            ? 'opacity-80 bg-[radial-gradient(circle,rgba(0,240,255,0.42),rgba(245,158,11,0.22),transparent_70%)]'
            : 'opacity-40 bg-[radial-gradient(circle,rgba(0,240,255,0.22),transparent_70%)]'
        }`}
      />

      {/* 3D WebGL Arc Reactor Rings */}
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 6.4], fov: 46 }}
        gl={{ antialias: true, alpha: true }}
      >
        <ArcReactorCore analyser={analyser} isPlaying={isPlaying} />
      </Canvas>

      {/* Circular Animated G.R.I.N.D Core Medallion */}
      <div
        className={`absolute w-24 h-24 rounded-full p-1 border-2 transition-all duration-500 flex items-center justify-center bg-[#07090F]/85 backdrop-blur-md ${
          isPlaying
            ? 'border-accent-cyan/80 shadow-[0_0_38px_rgba(0,240,255,0.55),inset_0_0_18px_rgba(245,158,11,0.4)] animate-[spin_22s_linear_infinite]'
            : 'border-amber-400/50 shadow-[0_0_24px_rgba(245,158,11,0.28)]'
        }`}
      >
        <div className="w-full h-full rounded-full overflow-hidden border border-amber-300/60">
          <img
            src="/images/logo.png"
            alt="G.R.I.N.D Arc Reactor Core"
            className="w-full h-full object-cover scale-[1.12]"
          />
        </div>
      </div>
    </div>
  );
}
