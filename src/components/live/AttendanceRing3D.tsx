import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from '../three/SceneDisposer';

export interface AttendanceRing3DProps {
  projectedPct: number;
  safeSkipBuffer: number;
  theme: 'dark' | 'light';
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  onContextLost?: () => void;
}

const _targetColor = new THREE.Color();

function RingEnvironment({ onContextLost }: { onContextLost?: () => void }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const rt = pmrem.fromScene(env, 0.04);
    scene.environment = rt.texture;
    env.dispose();
    pmrem.dispose();

    const dom = gl.domElement;
    const handleLost = (e: Event) => {
      e.preventDefault();
      onContextLost?.();
    };
    dom.addEventListener('webglcontextlost', handleLost);
    return () => {
      dom.removeEventListener('webglcontextlost', handleLost);
      scene.environment = null;
      rt.dispose();
    };
  }, [gl, scene, onContextLost]);
  return null;
}

function DemandInvalidator({ deps }: { deps: unknown[] }) {
  const { invalidate } = useThree();
  useEffect(() => {
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate, ...deps]);
  return null;
}

function AnimatedAttendanceRingMesh({
  projectedPct,
  safeSkipBuffer,
  theme,
  prefersReducedMotion,
}: {
  projectedPct: number;
  safeSkipBuffer: number;
  theme: 'dark' | 'light';
  prefersReducedMotion: boolean;
}) {
  const rigRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const progressMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const pipsRef = useRef<THREE.Group>(null);

  const clamped = THREE.MathUtils.clamp(projectedPct, 0, 100);
  const arcAngle = useMemo(() => Math.max(0.08, (clamped / 100) * Math.PI * 2), [clamped]);
  const pipCount = Math.min(8, Math.max(0, safeSkipBuffer));

  // 80% threshold marker position on the torus (starts at 12 o'clock / PI/2, sweeps CCW)
  const thresholdAngle = Math.PI / 2 + 0.8 * Math.PI * 2;
  const thresholdX = Math.cos(thresholdAngle) * 1.38;
  const thresholdY = Math.sin(thresholdAngle) * 1.38;

  const statusHex = clamped >= 85 ? '#22C55E' : clamped >= 80 ? '#F59E0B' : '#EF4444';
  const trackColor = theme === 'dark' ? '#1E293B' : '#CBD5E1';
  const coreColor = theme === 'dark' ? '#0F172A' : '#E2E8F0';

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (rigRef.current) {
      if (prefersReducedMotion) {
        rigRef.current.rotation.set(0.08, -0.14, 0);
      } else {
        rigRef.current.rotation.y = THREE.MathUtils.damp(
          rigRef.current.rotation.y,
          Math.sin(t * 0.52) * 0.3,
          4,
          dt,
        );
        rigRef.current.rotation.x = THREE.MathUtils.damp(
          rigRef.current.rotation.x,
          Math.cos(t * 0.38) * 0.12,
          4,
          dt,
        );
      }
    }

    if (haloRef.current && !prefersReducedMotion) {
      haloRef.current.rotation.z -= dt * 0.32;
    }

    if (pipsRef.current && !prefersReducedMotion) {
      pipsRef.current.rotation.z = Math.sin(t * 0.7) * 0.06;
    }

    if (progressMatRef.current) {
      _targetColor.set(statusHex);
      progressMatRef.current.color.lerp(_targetColor, Math.min(1, dt * 6));
      progressMatRef.current.emissive.lerp(_targetColor, Math.min(1, dt * 6));
    }
  });

  return (
    <group ref={rigRef}>
      {/* 1. Outer recessed metallic bezel */}
      <mesh>
        <torusGeometry args={[1.38, 0.145, 24, 72]} />
        <meshStandardMaterial color={trackColor} roughness={0.52} metalness={0.28} />
      </mesh>

      {/* 2. Active damped attendance progress arc */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[1.38, 0.175, 24, 72, arcAngle]} />
        <meshStandardMaterial
          ref={progressMatRef}
          color={statusHex}
          emissive={statusHex}
          emissiveIntensity={0.42}
          roughness={0.22}
          metalness={0.5}
        />
      </mesh>

      {/* 3. Inner precision calibration ring */}
      <mesh ref={haloRef}>
        <torusGeometry args={[0.98, 0.028, 14, 56]} />
        <meshStandardMaterial
          color="#6366F1"
          emissive="#6366F1"
          emissiveIntensity={0.32}
          roughness={0.25}
          metalness={0.82}
        />
      </mesh>

      {/* 4. Center matte calibration hub */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.06]}>
        <cylinderGeometry args={[0.88, 0.88, 0.08, 48]} />
        <meshStandardMaterial color={coreColor} roughness={0.75} metalness={0.12} />
      </mesh>

      {/* 5. 80% minimum threshold beacon pin */}
      <mesh position={[thresholdX, thresholdY, 0.16]} rotation={[0, 0, thresholdAngle]}>
        <boxGeometry args={[0.32, 0.065, 0.1]} />
        <meshStandardMaterial
          color="#F8FAFC"
          emissive="#F59E0B"
          emissiveIntensity={0.55}
          roughness={0.2}
          metalness={0.6}
        />
      </mesh>

      {/* 6. Orbiting cyan Safe Skip-Buffer crystals */}
      <group ref={pipsRef}>
        {Array.from({ length: pipCount }).map((_, idx) => {
          const angle = -Math.PI * 0.72 + (idx / Math.max(1, pipCount - 1)) * (Math.PI * 0.44);
          const x = pipCount === 1 ? 0 : Math.cos(angle) * 0.62;
          const y = pipCount === 1 ? -0.52 : Math.sin(angle) * 0.62;
          return (
            <mesh key={idx} position={[x, y, 0.18]} rotation={[0.4, idx * 0.5, 0]}>
              <octahedronGeometry args={[0.085, 0]} />
              <meshStandardMaterial
                color="#22D3EE"
                emissive="#22D3EE"
                emissiveIntensity={0.62}
                roughness={0.18}
                metalness={0.55}
              />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}

export default function AttendanceRing3D({
  projectedPct,
  safeSkipBuffer,
  theme,
  prefersReducedMotion,
  isSoftwareGl,
  isMobileViewport,
  onContextLost,
}: AttendanceRing3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);
  const maxDpr = isSoftwareGl ? 1 : isMobileViewport ? 1.5 : 2;
  const frameloop = !isActive ? 'never' : prefersReducedMotion ? 'demand' : 'always';

  return (
    <div ref={containerRef} className="h-full w-full">
      <Canvas
        dpr={[1, maxDpr]}
        frameloop={frameloop}
        camera={{ position: [0, 0.12, 4.4], fov: 40 }}
        gl={{
          alpha: true,
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
        }}
      >
        <SceneDisposer />
        <RingEnvironment onContextLost={onContextLost} />
        <DemandInvalidator deps={[projectedPct, safeSkipBuffer, theme, prefersReducedMotion, isActive]} />
        <hemisphereLight args={['#A5B4FC', '#0F172A', 0.95]} />
        <directionalLight position={[4, 5, 4]} intensity={1.4} color="#FFFBEB" />
        <directionalLight position={[-4, -2, -3]} intensity={0.65} color="#38BDF8" />
        <AnimatedAttendanceRingMesh
          projectedPct={projectedPct}
          safeSkipBuffer={safeSkipBuffer}
          theme={theme}
          prefersReducedMotion={prefersReducedMotion}
        />
      </Canvas>
    </div>
  );
}
