import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface VisualizerSceneProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
}

function AudioReactiveRings({ analyser, isPlaying }: VisualizerSceneProps) {
  const outerRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const barsRef = useRef<THREE.Group>(null);
  const freqData = useMemo(() => new Uint8Array(64), []);

  const barAngles = useMemo(
    () => Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2),
    []
  );

  useFrame((state, delta) => {
    let bass = 0.12;
    let mid = 0.1;

    if (analyser && isPlaying) {
      analyser.getByteFrequencyData(freqData);
      const bassSum = freqData.slice(0, 8).reduce((a, b) => a + b, 0);
      const midSum = freqData.slice(8, 24).reduce((a, b) => a + b, 0);
      bass = 0.1 + (bassSum / (8 * 255)) * 0.9;
      mid = 0.1 + (midSum / (16 * 255)) * 0.85;
    } else if (isPlaying) {
      // Smooth procedural pulse if remote audio lacks CORS headers for AnalyserNode
      const t = state.clock.elapsedTime;
      bass = 0.28 + Math.sin(t * 3.1) * 0.16;
      mid = 0.24 + Math.cos(t * 4.4) * 0.14;
    }

    if (outerRef.current) {
      const targetScale = 1 + bass * 0.24;
      outerRef.current.scale.setScalar(
        THREE.MathUtils.lerp(outerRef.current.scale.x, targetScale, 0.15)
      );
      outerRef.current.rotation.z += delta * (isPlaying ? 0.35 : 0.08);
    }

    if (innerRef.current) {
      const targetScale = 1 + mid * 0.3;
      innerRef.current.scale.setScalar(
        THREE.MathUtils.lerp(innerRef.current.scale.x, targetScale, 0.15)
      );
      innerRef.current.rotation.z -= delta * (isPlaying ? 0.55 : 0.1);
      innerRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.6) * 0.4;
    }

    if (barsRef.current) {
      barsRef.current.children.forEach((child, idx) => {
        const mesh = child as THREE.Mesh;
        const bin =
          analyser && isPlaying
            ? freqData[idx % 32] / 255
            : isPlaying
              ? 0.2 + Math.abs(Math.sin(state.clock.elapsedTime * 3 + idx * 0.4)) * 0.55
              : 0.08;
        const targetY = 0.2 + bin * 1.4;
        mesh.scale.y = THREE.MathUtils.lerp(mesh.scale.y, targetY, 0.22);
      });
      barsRef.current.rotation.z += delta * 0.08;
    }
  });

  return (
    <group>
      <ambientLight intensity={0.5} />
      <pointLight position={[0, 0, 5]} intensity={2} color="#00F0FF" />
      <mesh ref={outerRef}>
        <torusGeometry args={[2.25, 0.025, 16, 96]} />
        <meshStandardMaterial
          color="#00F0FF"
          emissive="#00F0FF"
          emissiveIntensity={1.2}
          transparent
          opacity={0.65}
        />
      </mesh>
      <mesh ref={innerRef}>
        <torusGeometry args={[1.65, 0.02, 16, 72]} />
        <meshStandardMaterial
          color="#6366F1"
          emissive="#6366F1"
          emissiveIntensity={1.1}
          transparent
          opacity={0.65}
        />
      </mesh>
      <group ref={barsRef}>
        {barAngles.map((angle, i) => (
          <mesh
            key={i}
            position={[Math.cos(angle) * 1.95, Math.sin(angle) * 1.95, 0]}
            rotation={[0, 0, angle - Math.PI / 2]}
          >
            <boxGeometry args={[0.04, 0.35, 0.04]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? '#00F0FF' : '#818CF8'}
              emissive={i % 2 === 0 ? '#00F0FF' : '#6366F1'}
              emissiveIntensity={0.9}
              transparent
              opacity={0.8}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export function AudioVisualizer3D({ analyser, isPlaying }: VisualizerSceneProps) {
  return (
    <div className="w-full h-full pointer-events-none">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 6.2], fov: 48 }}
        gl={{ antialias: true, alpha: true }}
      >
        <AudioReactiveRings analyser={analyser} isPlaying={isPlaying} />
      </Canvas>
    </div>
  );
}
