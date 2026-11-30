import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ChevronDown, ChevronUp, Eye, HelpCircle, Sparkles } from 'lucide-react';
import type { AttendanceStatus, ClassMember, MemberRole } from '../../types/academic';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from '../three/SceneDisposer';

export interface VirtualSeatOccupant {
  member: ClassMember;
  status: AttendanceStatus;
  /** Strictly populated ONLY when viewerRole === 'teacher' */
  isConfusedForTeacher: boolean;
  /** Timestamp (ms) when student recently joined to trigger right-arm wave */
  waveUntilMs: number;
}

export interface VirtualClassroom3DProps {
  occupants: VirtualSeatOccupant[];
  viewerRole: MemberRole;
  courseCode: string;
  theme: 'dark' | 'light';
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  onContextLost?: () => void;
}

type CameraPreset = 'orbit' | 'podium' | 'overhead';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  orbit: { pos: [5.4, 4.7, 6.2], target: [0, 0.7, 0.3] },
  podium: { pos: [0, 2.35, -4.1], target: [0, 0.85, 1.4] },
  overhead: { pos: [0, 8.6, 2.4], target: [0, 0.4, 0.4] },
};

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();

function createQuestionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    // Amber-crimson badge disc
    const grad = ctx.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, '#F59E0B');
    grad.addColorStop(1, '#EF4444');
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#FEF3C7';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 72px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 64, 69);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ClassroomEnvironment({
  theme,
  onContextLost,
}: {
  theme: 'dark' | 'light';
  onContextLost?: () => void;
}) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const rt = pmrem.fromScene(env, 0.04);
    scene.environment = rt.texture;
    const bgHex = theme === 'dark' ? '#091022' : '#E2E8F0';
    scene.fog = new THREE.Fog(bgHex, 12, 26);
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
      document.body.style.cursor = 'auto';
      scene.environment = null;
      scene.fog = null;
      rt.dispose();
    };
  }, [gl, scene, theme, onContextLost]);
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

function CameraPresetRig({
  preset,
  controlsRef,
  prefersReducedMotion,
}: {
  preset: CameraPreset;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  prefersReducedMotion: boolean;
}) {
  const { camera, invalidate } = useThree();
  const animatingRef = useRef(false);

  useEffect(() => {
    if (prefersReducedMotion && controlsRef.current) {
      const cfg = CAMERA_PRESETS[preset];
      camera.position.set(...cfg.pos);
      controlsRef.current.target.set(...cfg.target);
      controlsRef.current.update();
      animatingRef.current = false;
      invalidate();
      return;
    }
    animatingRef.current = true;
    invalidate();
  }, [preset, prefersReducedMotion, camera, controlsRef, invalidate]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const onStart = () => {
      animatingRef.current = false;
    };
    ctrl.addEventListener('start', onStart);
    return () => {
      ctrl.removeEventListener('start', onStart);
    };
  }, [controlsRef]);

  useFrame((_state, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const dt = Math.min(delta, 0.05);
    const cfg = CAMERA_PRESETS[preset];
    _camPos.set(...cfg.pos);
    _camTarget.set(...cfg.target);

    if (prefersReducedMotion) {
      camera.position.copy(_camPos);
      controlsRef.current.target.copy(_camTarget);
      controlsRef.current.update();
      animatingRef.current = false;
      return;
    }

    camera.position.lerp(_camPos, 1 - Math.exp(-5.5 * dt));
    controlsRef.current.target.lerp(_camTarget, 1 - Math.exp(-5.5 * dt));
    controlsRef.current.update();

    if (
      camera.position.distanceTo(_camPos) < 0.05 &&
      controlsRef.current.target.distanceTo(_camTarget) < 0.05
    ) {
      animatingRef.current = false;
    }
  });

  return null;
}

/** Composite 8-part Desk + Chair + Seated Student Avatar with Join Wave, Present Glow & Teacher-Only "?" */
function StudentDeskStation({
  occupant,
  position,
  seatIndex,
  showTeacherQuestionMark,
  questionTexture,
  isSelected,
  prefersReducedMotion,
  theme,
  onSelect,
}: {
  occupant: VirtualSeatOccupant;
  position: [number, number, number];
  seatIndex: number;
  showTeacherQuestionMark: boolean;
  questionTexture: THREE.CanvasTexture;
  isSelected: boolean;
  prefersReducedMotion: boolean;
  theme: 'dark' | 'light';
  onSelect: (occ: VirtualSeatOccupant) => void;
}) {
  const rightArmPivotRef = useRef<THREE.Group>(null);
  const avatarBodyRef = useRef<THREE.Group>(null);
  const questionSpriteRef = useRef<THREE.Sprite>(null);
  const haloMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const isPresent = occupant.status === 'present';
  const isExcused = occupant.status === 'excused';
  const isCr = occupant.member.role === 'monitor';

  const shirtColor = !isPresent
    ? isExcused
      ? '#D97706'
      : '#475569'
    : isCr
      ? '#06B6D4'
      : ['#6366F1', '#8B5CF6', '#10B981', '#3B82F6', '#EC4899'][seatIndex % 5];

  const deskTopColor = theme === 'dark' ? '#172033' : '#DCE3EE';
  const deskTrimColor = theme === 'dark' ? '#27344D' : '#94A3B8';
  const frameColor = theme === 'dark' ? '#2C3A52' : '#64748B';
  const statusDotColor = isPresent ? '#34D399' : isExcused ? '#F59E0B' : '#475569';

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const nowMs = Date.now();
    const isWaving = isPresent && !prefersReducedMotion && nowMs < occupant.waveUntilMs;

    // Right-arm wave animation on join!
    if (rightArmPivotRef.current) {
      const targetZ = isWaving ? -2.35 + Math.sin(t * 10 + seatIndex) * 0.42 : -0.18;
      const targetX = isWaving ? -0.35 : 0.1;
      rightArmPivotRef.current.rotation.z = THREE.MathUtils.damp(
        rightArmPivotRef.current.rotation.z,
        targetZ,
        9,
        dt,
      );
      rightArmPivotRef.current.rotation.x = THREE.MathUtils.damp(
        rightArmPivotRef.current.rotation.x,
        targetX,
        9,
        dt,
      );
    }

    // Subtle seated breathing motion when present
    if (avatarBodyRef.current) {
      const targetY = isPresent && !prefersReducedMotion ? Math.sin(t * 2.1 + seatIndex) * 0.018 : 0;
      avatarBodyRef.current.position.y = THREE.MathUtils.damp(
        avatarBodyRef.current.position.y,
        targetY,
        6,
        dt,
      );
    }

    // Floating "?" beacon bob (strictly visible ONLY to teacher)
    if (questionSpriteRef.current && showTeacherQuestionMark) {
      questionSpriteRef.current.position.y =
        2.05 + (prefersReducedMotion ? 0 : Math.sin(t * 3.4 + seatIndex) * 0.09);
    }

    // Present desk glow pulse
    if (haloMatRef.current) {
      const baseEmissive = isPresent ? (isSelected ? 1.15 : 0.72) : 0.05;
      const pulse =
        isPresent && !prefersReducedMotion ? Math.sin(t * 2.5 + seatIndex) * 0.15 : 0;
      haloMatRef.current.emissiveIntensity = baseEmissive + pulse;
    }
  });

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(occupant);
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* 1. Grounded Present Glow Halo Ring (sits flush at y=0.025 to prevent Z-fighting) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0.1]}>
        <ringGeometry args={[0.58, 0.76, 32]} />
        <meshStandardMaterial
          ref={haloMatRef}
          color={isPresent ? '#22C55E' : isExcused ? '#F59E0B' : '#334155'}
          emissive={isPresent ? '#22C55E' : isExcused ? '#F59E0B' : '#0F172A'}
          emissiveIntensity={isPresent ? 0.72 : 0.05}
          transparent
          opacity={isPresent ? 0.9 : 0.35}
          roughness={0.3}
          metalness={0.2}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 2. Matte Desk Tabletop + Edge Trim + Glowing Status Dot + 4 Legs */}
      <mesh position={[0, 0.72, -0.22]} castShadow receiveShadow>
        <boxGeometry args={[1.18, 0.072, 0.58]} />
        <meshStandardMaterial color={deskTopColor} roughness={0.84} metalness={0.08} />
      </mesh>
      {/* Subtle Matte Desk Edge Trim */}
      <mesh position={[0, 0.68, -0.22]}>
        <boxGeometry args={[1.2, 0.018, 0.6]} />
        <meshStandardMaterial color={deskTrimColor} roughness={0.74} metalness={0.14} />
      </mesh>
      {/* Glowing Corner Status Dot Indicator */}
      <group position={[0.47, 0.762, -0.41]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.045, 0.07, 20]} />
          <meshBasicMaterial
            color={statusDotColor}
            transparent
            opacity={isPresent || isExcused ? 0.55 : 0.2}
          />
        </mesh>
        <mesh position={[0, 0.016, 0]}>
          <sphereGeometry args={[0.036, 14, 14]} />
          <meshStandardMaterial
            color={statusDotColor}
            emissive={statusDotColor}
            emissiveIntensity={isPresent ? 1.45 : isExcused ? 1.05 : 0.12}
            roughness={0.25}
            metalness={0.1}
          />
        </mesh>
      </group>
      {/* Desk front modesty rail */}
      <mesh position={[0, 0.58, -0.47]}>
        <boxGeometry args={[1.1, 0.2, 0.035]} />
        <meshStandardMaterial color={frameColor} roughness={0.78} metalness={0.16} />
      </mesh>
      {/* 4 Matte Powder-Coated Desk Legs */}
      {(
        [
          [-0.52, 0.35, -0.44],
          [0.52, 0.35, -0.44],
          [-0.52, 0.35, 0.0],
          [0.52, 0.35, 0.0],
        ] as Array<[number, number, number]>
      ).map(([lx, ly, lz], i) => (
        <mesh key={i} position={[lx, ly, lz]}>
          <cylinderGeometry args={[0.026, 0.026, 0.7, 8]} />
          <meshStandardMaterial color={frameColor} roughness={0.62} metalness={0.42} />
        </mesh>
      ))}
      {/* Laptop prop on desk when present */}
      {isPresent && (
        <group position={[0, 0.765, -0.22]}>
          <mesh position={[0, 0, 0.04]}>
            <boxGeometry args={[0.36, 0.02, 0.24]} />
            <meshStandardMaterial color="#94A3B8" roughness={0.32} metalness={0.74} />
          </mesh>
          <mesh position={[0, 0.11, -0.07]} rotation={[-0.22, 0, 0]}>
            <boxGeometry args={[0.36, 0.22, 0.018]} />
            <meshStandardMaterial
              color="#0F172A"
              emissive="#38BDF8"
              emissiveIntensity={0.5}
              roughness={0.22}
              metalness={0.45}
            />
          </mesh>
        </group>
      )}

      {/* 3. Ergonomic Chair */}
      <mesh position={[0, 0.44, 0.36]}>
        <boxGeometry args={[0.5, 0.06, 0.44]} />
        <meshStandardMaterial color={frameColor} roughness={0.65} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.72, 0.56]}>
        <boxGeometry args={[0.48, 0.48, 0.06]} />
        <meshStandardMaterial color={frameColor} roughness={0.65} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.22, 0.36]}>
        <cylinderGeometry args={[0.04, 0.05, 0.44, 10]} />
        <meshStandardMaterial color="#475569" roughness={0.28} metalness={0.8} />
      </mesh>

      {/* 4. Composite Seated Avatar (Torso, Shoulders, Head, Left Arm, Pivoted Waving Right Arm) */}
      <group ref={avatarBodyRef} position={[0, 0, 0.32]}>
        {/* Torso */}
        <mesh position={[0, 0.78, 0]} castShadow>
          <cylinderGeometry args={[0.19, 0.23, 0.52, 16]} />
          <meshStandardMaterial
            color={shirtColor}
            emissive={isPresent ? shirtColor : '#000000'}
            emissiveIntensity={isPresent ? 0.22 : 0}
            roughness={0.42}
            metalness={0.15}
            transparent={!isPresent}
            opacity={isPresent ? 1 : 0.32}
          />
        </mesh>
        {/* Neck + Head */}
        <mesh position={[0, 1.22, 0]} castShadow>
          <sphereGeometry args={[0.175, 18, 18]} />
          <meshStandardMaterial
            color={isPresent ? '#F1C27D' : '#64748B'}
            roughness={0.58}
            metalness={0.05}
            transparent={!isPresent}
            opacity={isPresent ? 1 : 0.35}
          />
        </mesh>
        {/* Hair / Academic Cap Accent */}
        <mesh position={[0, 1.31, 0.02]}>
          <sphereGeometry args={[0.18, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
          <meshStandardMaterial
            color={isCr ? '#0891B2' : '#1E293B'}
            roughness={0.75}
            metalness={0.1}
            transparent={!isPresent}
            opacity={isPresent ? 1 : 0.35}
          />
        </mesh>
        {/* Left Arm resting toward desk */}
        <mesh position={[-0.24, 0.84, -0.06]} rotation={[0.45, 0, 0.22]}>
          <capsuleGeometry args={[0.055, 0.28, 6, 10]} />
          <meshStandardMaterial
            color={shirtColor}
            roughness={0.45}
            transparent={!isPresent}
            opacity={isPresent ? 1 : 0.32}
          />
        </mesh>
        {/* Right Arm with Shoulder Pivot for Join Wave Animation */}
        <group ref={rightArmPivotRef} position={[0.23, 0.96, 0]}>
          <mesh position={[0.04, -0.16, -0.04]}>
            <capsuleGeometry args={[0.055, 0.28, 6, 10]} />
            <meshStandardMaterial
              color={shirtColor}
              roughness={0.45}
              transparent={!isPresent}
              opacity={isPresent ? 1 : 0.32}
            />
          </mesh>
          {/* Hand */}
          <mesh position={[0.05, -0.34, -0.04]}>
            <sphereGeometry args={[0.058, 10, 10]} />
            <meshStandardMaterial
              color={isPresent ? '#F1C27D' : '#64748B'}
              roughness={0.6}
              transparent={!isPresent}
              opacity={isPresent ? 1 : 0.32}
            />
          </mesh>
        </group>
      </group>

      {/* 5. Teacher-Only Floating "?" Confusion Beacon (NEVER rendered for students/CRs!) */}
      {showTeacherQuestionMark && (
        <sprite ref={questionSpriteRef} position={[0, 2.05, 0.25]} scale={[0.56, 0.56, 1]}>
          <spriteMaterial map={questionTexture} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  );
}

/** Architectural Podium + Front Smart Board */
function FrontLectureStage({ theme }: { theme: 'dark' | 'light' }) {
  const wallColor = theme === 'dark' ? '#0F172A' : '#CBD5E1';
  const boardBg = theme === 'dark' ? '#1E1B4B' : '#1E293B';

  return (
    <group position={[0, 0, -2.85]}>
      {/* Raised stage dais */}
      <mesh position={[0, 0.08, 0.25]} receiveShadow>
        <boxGeometry args={[7.4, 0.16, 1.65]} />
        <meshStandardMaterial color={wallColor} roughness={0.68} metalness={0.18} />
      </mesh>
      {/* Smart Whiteboard Panel */}
      <mesh position={[0, 1.85, -0.45]}>
        <boxGeometry args={[5.4, 2.0, 0.12]} />
        <meshStandardMaterial color="#334155" roughness={0.3} metalness={0.75} />
      </mesh>
      <mesh position={[0, 1.85, -0.38]}>
        <planeGeometry args={[5.1, 1.74]} />
        <meshStandardMaterial
          color={boardBg}
          emissive="#4F46E5"
          emissiveIntensity={0.28}
          roughness={0.22}
          metalness={0.1}
        />
      </mesh>
      {/* Teacher Podium */}
      <mesh position={[-1.7, 0.68, 0.35]} castShadow>
        <boxGeometry args={[0.92, 1.04, 0.56]} />
        <meshStandardMaterial color="#312E81" roughness={0.4} metalness={0.35} />
      </mesh>
      <mesh position={[-1.7, 1.24, 0.35]} rotation={[0.14, 0, 0]}>
        <boxGeometry args={[1.04, 0.06, 0.66]} />
        <meshStandardMaterial color="#6366F1" roughness={0.28} metalness={0.55} />
      </mesh>
    </group>
  );
}

export default function VirtualClassroom3D({
  occupants,
  viewerRole,
  courseCode,
  theme,
  prefersReducedMotion,
  isSoftwareGl,
  isMobileViewport,
  onContextLost,
}: VirtualClassroom3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('orbit');
  const [dockOpen, setDockOpen] = useState(true);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);

  const isTeacher = viewerRole === 'teacher';
  const maxDpr = isSoftwareGl ? 1 : isMobileViewport ? 1.5 : 2;
  const frameloop = !isActive ? 'never' : prefersReducedMotion ? 'demand' : 'always';

  const questionTexture = useMemo(() => createQuestionTexture(), []);
  useEffect(() => {
    return () => {
      questionTexture.dispose();
    };
  }, [questionTexture]);

  const seatLayout = useMemo(() => {
    const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(Math.max(1, occupants.length)))));
    const spacingX = 1.95;
    const spacingZ = 1.95;
    return occupants.map((occ, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const rowCount = Math.min(cols, occupants.length - row * cols);
      const x = (col - (rowCount - 1) / 2) * spacingX;
      const z = -0.55 + row * spacingZ;
      return { occ, pos: [x, 0, z] as [number, number, number] };
    });
  }, [occupants]);

  const selectedOccupant = useMemo(
    () => occupants.find((o) => o.member.member_id === selectedMemberId) ?? null,
    [occupants, selectedMemberId],
  );

  const presentCount = occupants.filter((o) => o.status === 'present').length;
  const teacherConfusedCount = isTeacher
    ? occupants.filter((o) => o.isConfusedForTeacher).length
    : 0;

  return (
    <div
      ref={containerRef}
      className="relative h-[420px] w-full overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-slate-950/90 sm:h-[460px]"
    >
      {/* Minimal Top-Left Info Overlay (solid surface — zero backdrop-filter over WebGL) */}
      <div className="canvas-overlay-card pointer-events-none absolute left-4 top-4 z-10 rounded-2xl px-3.5 py-2 text-xs">
        <p className="font-mono font-bold text-indigo-500 dark:text-indigo-400">
          {courseCode} · 3D Virtual Classroom
        </p>
        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
          {presentCount}/{occupants.length} seated present
          {isTeacher ? ` · ${teacherConfusedCount} desk "?" signals` : ''}
        </p>
      </div>

      {/* Selected Desk Inspector Card (solid translucent surface) */}
      {selectedOccupant && (
        <div className="canvas-overlay-card absolute right-4 top-4 z-10 max-w-[230px] rounded-2xl p-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-bold text-[var(--text-primary)]">
                {selectedOccupant.member.full_name}
              </p>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                {selectedOccupant.member.student_roll
                  ? `Roll ${selectedOccupant.member.student_roll}`
                  : selectedOccupant.member.role === 'monitor'
                    ? 'Class Rep'
                    : 'Student'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMemberId(null)}
              className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Close
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
            <span
              className={`font-semibold ${
                selectedOccupant.status === 'present'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : selectedOccupant.status === 'excused'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-[var(--text-muted)]'
              }`}
            >
              {selectedOccupant.status === 'present'
                ? 'Present (Glowing)'
                : selectedOccupant.status === 'excused'
                  ? 'Excused'
                  : 'Not Joined'}
            </span>
            {isTeacher && selectedOccupant.isConfusedForTeacher && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="inline-flex items-center gap-1 font-bold text-amber-500">
                  <HelpCircle className="h-3 w-3" />
                  Needs Recap
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Three.js Canvas */}
      <Canvas
        dpr={[1, maxDpr]}
        shadows={!isSoftwareGl}
        frameloop={frameloop}
        camera={{ position: CAMERA_PRESETS.orbit.pos, fov: 44 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onPointerMissed={() => setSelectedMemberId(null)}
      >
        <SceneDisposer />
        <color attach="background" args={[theme === 'dark' ? '#091022' : '#E2E8F0']} />
        <ClassroomEnvironment theme={theme} onContextLost={onContextLost} />
        <DemandInvalidator deps={[occupants, theme, selectedMemberId, preset, prefersReducedMotion, isActive]} />

        {/* Balanced 3-Point Warm/Cool Studio Lighting */}
        <hemisphereLight args={['#C7D2FE', theme === 'dark' ? '#0F172A' : '#94A3B8', 0.95]} />
        <directionalLight
          position={[6, 9, 5]}
          intensity={1.35}
          color="#FFFBEB"
          castShadow={!isSoftwareGl}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-bias={-0.0005}
        />
        <directionalLight position={[-6, 5, -4]} intensity={0.6} color="#38BDF8" />

        {/* Grounded Architectural Floor + Subtle Grid */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.5]} receiveShadow>
          <planeGeometry args={[22, 22]} />
          <meshStandardMaterial
            color={theme === 'dark' ? '#0F172A' : '#CBD5E1'}
            roughness={0.85}
            metalness={0.08}
          />
        </mesh>
        <gridHelper
          args={[16, 16, theme === 'dark' ? '#334155' : '#94A3B8', theme === 'dark' ? '#1E293B' : '#CBD5E1']}
          position={[0, 0.01, 0.5]}
        />

        <FrontLectureStage theme={theme} />

        {seatLayout.map(({ occ, pos }, idx) => (
          <StudentDeskStation
            key={occ.member.member_id}
            occupant={occ}
            position={pos}
            seatIndex={idx}
            showTeacherQuestionMark={isTeacher && occ.isConfusedForTeacher}
            questionTexture={questionTexture}
            isSelected={selectedMemberId === occ.member.member_id}
            prefersReducedMotion={prefersReducedMotion}
            theme={theme}
            onSelect={(o) => setSelectedMemberId(o.member.member_id)}
          />
        ))}

        <OrbitControls
          ref={controlsRef}
          enableDamping={!isSoftwareGl && !prefersReducedMotion}
          dampingFactor={0.07}
          maxPolarAngle={Math.PI / 2.15}
          minDistance={3.2}
          maxDistance={13.5}
          target={CAMERA_PRESETS.orbit.target}
        />
        <CameraPresetRig
          preset={preset}
          controlsRef={controlsRef}
          prefersReducedMotion={prefersReducedMotion}
        />
      </Canvas>

      {/* Collapsible Bottom Camera Dock (Zero Viewport Occlusion, solid translucent surface) */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((o) => !o)}
          className="canvas-overlay-card pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? 'Hide View Controls' : 'View Controls'}</span>
        </button>

        {dockOpen && (
          <div className="canvas-overlay-card pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl px-2.5 py-1.5 text-xs">
            {(
              [
                { id: 'orbit', label: 'Classroom Orbit' },
                { id: 'podium', label: 'Teacher Podium' },
                { id: 'overhead', label: 'Overhead Map' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-xl px-3 font-semibold transition-colors ${
                  preset === opt.id
                    ? 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            ))}
            <span className="hidden items-center gap-1 px-2 text-[11px] text-[var(--text-muted)] sm:inline-flex">
              <Sparkles className="h-3 w-3 text-emerald-500" />
              <span>Click any desk to inspect</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
