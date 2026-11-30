import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { MemberRole } from '../../types/academic';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from './SceneDisposer';

export interface DashboardHero3DProps {
  role: MemberRole;
  theme: 'dark' | 'light';
  attendancePct?: number;
  safeSkipBuffer?: number;
  memberCount?: number;
  memberRoles?: MemberRole[];
  pendingCount?: number;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  onContextLost?: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function WidgetEnvironment({ onContextLost }: { onContextLost?: () => void }) {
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

/**
 * Teacher 3D Class Cluster:
 * Central glowing violet sphere + 3 orbiting translucent slide cards +
 * instanced student dots (1 dot per enrolled member, colored by role).
 */
function TeacherClusterRig({
  memberRoles,
  memberCount,
  prefersReducedMotion,
}: {
  memberRoles?: MemberRole[];
  memberCount: number;
  prefersReducedMotion: boolean;
}) {
  const outerRef = useRef<THREE.Group>(null);
  const cardsRef = useRef<THREE.Group>(null);
  const nodesRef = useRef<THREE.InstancedMesh>(null);

  const rolesList = useMemo<MemberRole[]>(() => {
    if (memberRoles && memberRoles.length > 0) {
      return memberRoles.slice(0, 36);
    }
    const fallbackCount = Math.max(0, Math.min(24, memberCount));
    return Array.from({ length: fallbackCount }, (_, i) =>
      i === 0 ? 'teacher' : i === 1 ? 'monitor' : 'student',
    );
  }, [memberRoles, memberCount]);

  const count = rolesList.length;

  useEffect(() => {
    if (!nodesRef.current || count === 0) return;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const ring = i % 2 === 0 ? 1.56 : 1.24;
      const y = i % 2 === 0 ? Math.sin(angle * 2) * 0.24 : -0.2 + Math.cos(angle * 3) * 0.16;
      _dummy.position.set(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
      _dummy.scale.setScalar(rolesList[i] === 'teacher' ? 0.11 : 0.088);
      _dummy.updateMatrix();
      nodesRef.current.setMatrixAt(i, _dummy.matrix);

      const hex =
        rolesList[i] === 'teacher'
          ? '#A78BFA'
          : rolesList[i] === 'monitor'
            ? '#22D3EE'
            : '#34D399';
      _color.set(hex);
      nodesRef.current.setColorAt(i, _color);
    }
    nodesRef.current.instanceMatrix.needsUpdate = true;
    if (nodesRef.current.instanceColor) {
      nodesRef.current.instanceColor.needsUpdate = true;
    }
  }, [count, rolesList]);

  useFrame((state, delta) => {
    if (prefersReducedMotion) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    if (outerRef.current) {
      outerRef.current.rotation.y += dt * 0.28;
      outerRef.current.rotation.x = Math.sin(t * 0.45) * 0.08;
    }
    if (cardsRef.current) {
      cardsRef.current.rotation.y -= dt * 0.42;
      cardsRef.current.position.y = Math.sin(t * 1.1) * 0.06;
    }
  });

  return (
    <group ref={outerRef}>
      {/* Central luminous sphere core */}
      <mesh>
        <sphereGeometry args={[0.56, 32, 32]} />
        <meshStandardMaterial
          color="#7C3AED"
          emissive="#8B5CF6"
          emissiveIntensity={0.55}
          roughness={0.22}
          metalness={0.48}
        />
      </mesh>
      {/* Inner cyan aura halo */}
      <mesh>
        <sphereGeometry args={[0.66, 24, 24]} />
        <meshBasicMaterial color="#22D3EE" transparent opacity={0.14} depthWrite={false} />
      </mesh>

      {/* Orbital track rings */}
      <mesh rotation={[Math.PI / 2.25, 0.2, 0]}>
        <torusGeometry args={[1.24, 0.022, 14, 56]} />
        <meshStandardMaterial color="#A78BFA" emissive="#8B5CF6" emissiveIntensity={0.25} roughness={0.25} metalness={0.8} />
      </mesh>
      <mesh rotation={[Math.PI / 2.55, -0.4, 0.22]}>
        <torusGeometry args={[1.56, 0.018, 14, 64]} />
        <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={0.35} roughness={0.28} metalness={0.75} />
      </mesh>

      {/* 3 Orbiting mini slide cards */}
      <group ref={cardsRef}>
        {[0, 1, 2].map((i) => {
          const angle = (i / 3) * Math.PI * 2 + 0.4;
          const accent = i === 0 ? '#22D3EE' : i === 1 ? '#FF6A2B' : '#A78BFA';
          return (
            <group
              key={i}
              position={[Math.cos(angle) * 1.05, 0.22 * Math.sin(i * 2.1), Math.sin(angle) * 1.05]}
              rotation={[0, -angle + Math.PI / 2, 0.08]}
            >
              <mesh>
                <boxGeometry args={[0.46, 0.3, 0.035]} />
                <meshStandardMaterial
                  color="#1E293B"
                  emissive={accent}
                  emissiveIntensity={0.22}
                  roughness={0.28}
                  metalness={0.5}
                />
              </mesh>
              <mesh position={[-0.06, 0.05, 0.02]}>
                <boxGeometry args={[0.24, 0.04, 0.01]} />
                <meshBasicMaterial color={accent} />
              </mesh>
              <mesh position={[0, -0.04, 0.02]}>
                <boxGeometry args={[0.32, 0.025, 0.01]} />
                <meshBasicMaterial color="#94A3B8" />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* Instanced role-colored dots (1 per enrolled member) */}
      {count > 0 && (
        <instancedMesh ref={nodesRef} args={[undefined, undefined, count]} frustumCulled={false}>
          <sphereGeometry args={[1, 14, 14]} />
          <meshStandardMaterial
            color="#FFFFFF"
            emissive="#FFFFFF"
            emissiveIntensity={0.35}
            roughness={0.22}
            metalness={0.35}
          />
        </instancedMesh>
      )}
    </group>
  );
}

/**
 * CR 3D Broadcast Megaphone + Flying Paper Planes + Isometric Timetable
 */
function CRBroadcastRig({
  pendingCount,
  prefersReducedMotion,
}: {
  pendingCount: number;
  prefersReducedMotion: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const planesRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (prefersReducedMotion) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    if (rootRef.current) {
      rootRef.current.rotation.y = -0.35 + Math.sin(t * 0.55) * 0.24;
      rootRef.current.position.y = Math.sin(t * 0.9) * 0.06;
    }
    if (planesRef.current) {
      planesRef.current.children.forEach((plane, idx) => {
        const cycle = (t * 0.42 + idx * 0.33) % 1;
        plane.position.set(0.35 + cycle * 1.25, 0.25 + Math.sin(cycle * Math.PI) * 0.48 + idx * 0.08, (idx - 1) * 0.35);
        plane.rotation.z = -0.25 + Math.cos(cycle * Math.PI) * 0.22;
        const s = Math.sin(cycle * Math.PI);
        plane.scale.setScalar(0.7 + s * 0.45);
      });
      planesRef.current.rotation.y += dt * 0.08;
    }
  });

  const signalColor = pendingCount > 0 ? '#FF6A2B' : '#22D3EE';

  return (
    <group ref={rootRef} rotation={[0.18, -0.35, 0]}>
      {/* Isometric Timetable Base Plate */}
      <group position={[0, -0.74, 0]}>
        <mesh>
          <boxGeometry args={[2.1, 0.1, 1.35]} />
          <meshStandardMaterial color="#13203B" roughness={0.35} metalness={0.5} />
        </mesh>
        {/* 2x4 Isometric timetable blocks */}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const col = i % 3;
          const row = Math.floor(i / 3);
          const isHighlight = i === 1 || (pendingCount > 0 && i === 4);
          return (
            <mesh
              key={i}
              position={[-0.62 + col * 0.62, 0.1, -0.26 + row * 0.52]}
            >
              <boxGeometry args={[0.48, 0.1, 0.36]} />
              <meshStandardMaterial
                color={isHighlight ? signalColor : '#1E3A5F'}
                emissive={isHighlight ? signalColor : '#22D3EE'}
                emissiveIntensity={isHighlight ? 0.55 : 0.18}
                roughness={0.28}
                metalness={0.45}
              />
            </mesh>
          );
        })}
      </group>

      {/* Glowing Megaphone floating above timetable */}
      <group position={[-0.45, 0.25, 0.05]} rotation={[0, 0, -0.25]}>
        {/* Horn cone */}
        <mesh rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.48, 0.96, 20, 1, false]} />
          <meshStandardMaterial
            color="#0891B2"
            emissive="#22D3EE"
            emissiveIntensity={0.45}
            roughness={0.25}
            metalness={0.62}
          />
        </mesh>
        {/* Rim accent ring */}
        <mesh position={[0.46, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.47, 0.045, 14, 32]} />
          <meshStandardMaterial
            color="#FF6A2B"
            emissive="#FF6A2B"
            emissiveIntensity={0.6}
            roughness={0.25}
            metalness={0.5}
          />
        </mesh>
        {/* Back cap & handle */}
        <mesh position={[-0.46, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.16, 0.14, 0.24, 16]} />
          <meshStandardMaterial color="#8B5CF6" roughness={0.3} metalness={0.65} />
        </mesh>
        <mesh position={[-0.24, -0.34, 0]} rotation={[0, 0, 0.28]}>
          <boxGeometry args={[0.14, 0.42, 0.12]} />
          <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.4} />
        </mesh>
      </group>

      {/* Flying Paper Planes */}
      <group ref={planesRef}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0.6 + i * 0.35, 0.35 + i * 0.12, (i - 1) * 0.28]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.14, 0.36, 3]} />
            <meshStandardMaterial
              color={i === 1 ? '#FF6A2B' : '#E0F2FE'}
              emissive={i === 1 ? '#FF6A2B' : '#22D3EE'}
              emissiveIntensity={0.42}
              roughness={0.28}
              metalness={0.25}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Student 3D Glowing Attendance Ring (animates smoothly from 0 -> attendancePct on mount)
 * with Safe Skip-Buffer floating crystal pips.
 */
function StudentAttendanceRing({
  attendancePct,
  safeSkipBuffer,
  theme,
  prefersReducedMotion,
}: {
  attendancePct: number;
  safeSkipBuffer: number;
  theme: 'dark' | 'light';
  prefersReducedMotion: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const clamped = THREE.MathUtils.clamp(attendancePct, 0, 100);
  const [animatedPct, setAnimatedPct] = useState(prefersReducedMotion ? clamped : 4);

  useEffect(() => {
    if (prefersReducedMotion) {
      setAnimatedPct(clamped);
      return;
    }
    let rafId = 0;
    const startVal = animatedPct;
    const startedAt = performance.now();
    const duration = 760;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimatedPct(startVal + (clamped - startVal) * eased);
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clamped, prefersReducedMotion]);

  const arcAngle = useMemo(() => Math.max(0.08, (animatedPct / 100) * Math.PI * 2), [animatedPct]);
  const statusColor = clamped >= 85 ? '#34D399' : clamped >= 80 ? '#F59E0B' : '#F87171';
  const trackColor = theme === 'dark' ? '#1E293B' : '#CBD5E1';
  const pipCount = Math.min(6, Math.max(0, safeSkipBuffer));

  useFrame((state) => {
    if (!groupRef.current || prefersReducedMotion) return;
    const t = state.clock.elapsedTime;
    groupRef.current.rotation.y = Math.sin(t * 0.5) * 0.24;
    groupRef.current.rotation.x = Math.cos(t * 0.4) * 0.08;
  });

  return (
    <group ref={groupRef}>
      {/* Background track torus */}
      <mesh>
        <torusGeometry args={[1.22, 0.145, 24, 64]} />
        <meshStandardMaterial color={trackColor} roughness={0.5} metalness={0.22} />
      </mesh>
      {/* Filled glowing attendance arc */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[1.22, 0.17, 24, 64, arcAngle]} />
        <meshStandardMaterial
          color={statusColor}
          emissive={statusColor}
          emissiveIntensity={0.55}
          roughness={0.2}
          metalness={0.45}
        />
      </mesh>
      {/* Inner precision halo */}
      <mesh>
        <torusGeometry args={[0.88, 0.022, 12, 48]} />
        <meshStandardMaterial
          color="#22D3EE"
          emissive="#22D3EE"
          emissiveIntensity={0.45}
          roughness={0.28}
          metalness={0.75}
        />
      </mesh>
      {/* Safe Skip-Buffer floating crystal pips */}
      {Array.from({ length: pipCount }).map((_, idx) => {
        const offset = (idx - (pipCount - 1) / 2) * 0.26;
        return (
          <mesh key={idx} position={[offset, -0.5, 0.18]}>
            <octahedronGeometry args={[0.075, 0]} />
            <meshStandardMaterial
              color="#22D3EE"
              emissive="#34D399"
              emissiveIntensity={0.7}
              roughness={0.2}
              metalness={0.5}
            />
          </mesh>
        );
      })}
    </group>
  );
}

export default function DashboardHero3D({
  role,
  theme,
  attendancePct = 88,
  safeSkipBuffer = 2,
  memberCount = 12,
  memberRoles,
  pendingCount = 0,
  prefersReducedMotion,
  isSoftwareGl,
  isMobileViewport,
  onContextLost,
}: DashboardHero3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);

  const maxDpr = isSoftwareGl ? 1 : isMobileViewport ? 1.5 : 2;
  const shouldAnimate = !prefersReducedMotion && isActive;
  const frameloop = !isActive ? 'never' : prefersReducedMotion ? 'demand' : 'always';

  return (
    <div ref={containerRef} className="h-full w-full">
      <Canvas
        dpr={[1, maxDpr]}
        frameloop={frameloop}
        camera={{ position: [0, 0.15, 4.2], fov: 40 }}
        gl={{
          alpha: true,
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
        }}
      >
        <SceneDisposer />
        <WidgetEnvironment onContextLost={onContextLost} />
        <DemandInvalidator
          deps={[
            role,
            theme,
            attendancePct,
            safeSkipBuffer,
            memberCount,
            pendingCount,
            prefersReducedMotion,
            shouldAnimate,
          ]}
        />
        <hemisphereLight args={['#C7D2FE', '#0F172A', 0.95]} />
        <directionalLight position={[4, 5, 4]} intensity={1.4} color="#FFFBEB" />
        <directionalLight position={[-4, -2, -3]} intensity={0.75} color="#22D3EE" />

        {role === 'teacher' && (
          <TeacherClusterRig
            memberRoles={memberRoles}
            memberCount={memberCount}
            prefersReducedMotion={prefersReducedMotion}
          />
        )}
        {role === 'monitor' && (
          <CRBroadcastRig
            pendingCount={pendingCount}
            prefersReducedMotion={prefersReducedMotion}
          />
        )}
        {role === 'student' && (
          <StudentAttendanceRing
            attendancePct={attendancePct}
            safeSkipBuffer={safeSkipBuffer}
            theme={theme}
            prefersReducedMotion={prefersReducedMotion}
          />
        )}
      </Canvas>
    </div>
  );
}
