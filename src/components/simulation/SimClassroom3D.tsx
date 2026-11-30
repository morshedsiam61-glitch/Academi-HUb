import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  FastForward,
  Pause,
  Play,
  StepForward,
  X,
} from 'lucide-react';
import type {
  ClassMember,
  SimCameraMode,
  SimEvent,
  SimPersona,
  SimRun,
} from '../../types/academic';
import { useThrottledValue } from '../../hooks/useThrottledValue';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from '../three/SceneDisposer';

export interface SimClassroom3DProps {
  members: ClassMember[];
  personas: SimPersona[];
  events: SimEvent[];
  simRun: SimRun;
  theme: 'dark' | 'light';
  isPlaying: boolean;
  isTickRunning: boolean;
  speed: number;
  cameraMode: SimCameraMode;
  selectedMemberId: string | null;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  onSelectMember: (memberId: string | null) => void;
  onTogglePlay: () => void;
  onStepTick: () => void;
  onChangeSpeed: (speed: number) => void;
  onChangeCameraMode: (mode: SimCameraMode) => void;
  onContextLost?: () => void;
}

const CAMERA_PRESETS: Record<
  SimCameraMode,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [6.4, 5.2, 7.2], target: [0, 0.85, 0.4] },
  teacher: { pos: [-0.2, 2.25, -4.15], target: [0.2, 0.85, 1.8] },
  student: { pos: [-0.95, 1.55, 2.65], target: [0, 1.35, -4.2] },
};

const DOOR_POS: [number, number, number] = [-5.4, 0, 4.3];
const LECTERN_POS: [number, number, number] = [-0.5, 1.15, -3.55];
const WHITEBOARD_POS: [number, number, number] = [0, 2.2, -4.65];

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _scratchA = new THREE.Vector3();
const _scratchB = new THREE.Vector3();

function getDeskCoords(deskIndex: number): [number, number, number] {
  // Desk 0 = CR Coordinator Desk near front-right
  if (deskIndex === 0) {
    return [3.1, 0, -2.55];
  }
  // Desks 1..12 = 3 rows x 4 columns
  const idx = Math.max(0, deskIndex - 1);
  const row = Math.floor(idx / 4); // 0..2
  const col = idx % 4; // 0..3
  const x = (col - 1.5) * 2.25;
  const z = -0.55 + row * 2.05;
  return [x, 0, z];
}

function drawSpeechBubbleTexture(
  text: string,
  tone: 'normal' | 'warning' | 'blocked',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 148);
    const bg =
      tone === 'blocked'
        ? '#3B0D18'
        : tone === 'warning'
          ? '#38250A'
          : '#0F172A';
    const border =
      tone === 'blocked'
        ? '#FB7185'
        : tone === 'warning'
          ? '#FBBF24'
          : '#818CF8';

    // Rounded bubble container
    const x = 14;
    const y = 10;
    const w = 484;
    const h = 104;
    const r = 22;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(274, y + h);
    ctx.lineTo(256, y + h + 22);
    ctx.lineTo(238, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = border;
    ctx.stroke();

    // Wrap text up to 2 lines
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length > 32 && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    const shown = lines.slice(0, 2);
    if (shown.length === 1) {
      ctx.fillText(shown[0], 256, 62);
    } else {
      ctx.fillText(shown[0], 256, 46);
      ctx.fillText(shown[1].slice(0, 34), 256, 78);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawWhiteboardTexture(params: {
  courseCode: string;
  scenario: string;
  virtualNow: string;
  tickCount: number;
  rlsBlockedCount: number;
}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0D1528';
    ctx.fillRect(0, 0, 768, 320);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 752, 304);

    ctx.fillStyle = '#818CF8';
    ctx.font = '700 22px monospace';
    ctx.fillText(`${params.courseCode}  ·  LIVE SIMULATION LAB`, 36, 56);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 36px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Scenario: ${params.scenario.replace(/_/g, ' ').toUpperCase()}`, 36, 114);

    let clockStr = params.virtualNow;
    try {
      clockStr = new Date(params.virtualNow).toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      // keep raw
    }

    ctx.fillStyle = '#38BDF8';
    ctx.font = '700 26px monospace';
    ctx.fillText(`Virtual Clock (p_now): ${clockStr}`, 36, 172);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Tick #${params.tickCount}   |   1 Teacher + 1 CR + 12 Student Auth Bots   |   RLS Blocks: ${params.rlsBlockedCount}`,
      36,
      232,
    );

    ctx.fillStyle = '#10B981';
    ctx.fillRect(36, 266, 696, 6);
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
    const bgHex = theme === 'dark' ? '#070D1D' : '#DDE5F0';
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 15, 32);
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

function CameraModeRig({
  cameraMode,
  controlsRef,
  prefersReducedMotion,
}: {
  cameraMode: SimCameraMode;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  prefersReducedMotion: boolean;
}) {
  const { camera, invalidate } = useThree();
  const animatingRef = useRef(false);

  useEffect(() => {
    if (prefersReducedMotion && controlsRef.current) {
      const preset = CAMERA_PRESETS[cameraMode];
      camera.position.set(...preset.pos);
      controlsRef.current.target.set(...preset.target);
      controlsRef.current.update();
      animatingRef.current = false;
      invalidate();
      return;
    }
    animatingRef.current = true;
    invalidate();
  }, [cameraMode, prefersReducedMotion, camera, controlsRef, invalidate]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const onUserInteract = () => {
      animatingRef.current = false;
    };
    ctrl.addEventListener('start', onUserInteract);
    return () => {
      ctrl.removeEventListener('start', onUserInteract);
    };
  }, [controlsRef]);

  useFrame((_state, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const preset = CAMERA_PRESETS[cameraMode];
    _camPos.set(...preset.pos);
    _camTarget.set(...preset.target);

    if (prefersReducedMotion) {
      camera.position.copy(_camPos);
      controlsRef.current.target.copy(_camTarget);
      controlsRef.current.update();
      animatingRef.current = false;
      return;
    }

    const dt = Math.min(delta, 0.05);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPos.x, 5.5, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPos.y, 5.5, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPos.z, 5.5, dt);
    controlsRef.current.target.x = THREE.MathUtils.damp(controlsRef.current.target.x, _camTarget.x, 5.5, dt);
    controlsRef.current.target.y = THREE.MathUtils.damp(controlsRef.current.target.y, _camTarget.y, 5.5, dt);
    controlsRef.current.target.z = THREE.MathUtils.damp(controlsRef.current.target.z, _camTarget.z, 5.5, dt);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(_camPos) < 0.04 &&
      controlsRef.current.target.distanceTo(_camTarget) < 0.04
    ) {
      animatingRef.current = false;
    }
  });

  return null;
}

// ============================================================================
// Composite Desk + Chair Prop (Grounded at y = 0)
// ============================================================================
function ClassroomDesk({
  position,
  isCrDesk,
  isSelected,
  onClick,
}: {
  position: [number, number, number];
  isCrDesk?: boolean;
  isSelected: boolean;
  onClick: () => void;
}) {
  const topColor = isCrDesk ? '#312E81' : isSelected ? '#4F46E5' : '#334155';
  return (
    <group position={position} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {/* Desk tabletop */}
      <mesh position={[0, 0.72, -0.18]} castShadow receiveShadow>
        <boxGeometry args={[1.38, 0.06, 0.72]} />
        <meshStandardMaterial color={topColor} roughness={0.42} metalness={0.18} />
      </mesh>
      {/* 4 Metal legs */}
      {[
        [-0.6, 0.35, -0.48],
        [0.6, 0.35, -0.48],
        [-0.6, 0.35, 0.12],
        [0.6, 0.35, 0.12],
      ].map((legPos, i) => (
        <mesh key={i} position={legPos as [number, number, number]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, 0.7, 8]} />
          <meshStandardMaterial color="#64748B" roughness={0.28} metalness={0.78} />
        </mesh>
      ))}
      {/* Laptop on desk */}
      <mesh position={[0.14, 0.765, -0.22]} castShadow>
        <boxGeometry args={[0.38, 0.02, 0.26]} />
        <meshStandardMaterial color="#94A3B8" roughness={0.25} metalness={0.7} />
      </mesh>
      <mesh position={[0.14, 0.87, -0.34]} rotation={[-0.22, 0, 0]}>
        <boxGeometry args={[0.38, 0.22, 0.018]} />
        <meshStandardMaterial
          color="#1E293B"
          emissive={isSelected ? '#6366F1' : '#0EA5E9'}
          emissiveIntensity={isSelected ? 0.5 : 0.22}
          roughness={0.2}
        />
      </mesh>
      {/* Chair */}
      <mesh position={[0, 0.44, 0.34]} castShadow>
        <boxGeometry args={[0.52, 0.05, 0.48]} />
        <meshStandardMaterial color="#1E293B" roughness={0.68} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.72, 0.56]} castShadow>
        <boxGeometry args={[0.5, 0.46, 0.05]} />
        <meshStandardMaterial color="#1E293B" roughness={0.68} metalness={0.1} />
      </mesh>
      {/* Selection floor ring */}
      {isSelected && (
        <mesh position={[0, 0.02, 0.08]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.85, 0.96, 32]} />
          <meshBasicMaterial color="#818CF8" side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

// ============================================================================
// Animated Bot Avatar (Walk to Desk + Raise Hand + Speech Bubble + Vote/Submit)
// ============================================================================
interface BotLiveState {
  speech: string | null;
  speechTone: 'normal' | 'warning' | 'blocked';
  speechUntilMs: number;
  raiseHandUntilMs: number;
  votePulseStartMs: number;
  submitPulseStartMs: number;
  walkReplayStartMs: number;
}

function AnimatedBotAvatar({
  persona,
  deskCoords,
  liveState,
  isSelected,
  prefersReducedMotion,
  speed,
  onSelect,
}: {
  persona: SimPersona;
  deskCoords: [number, number, number];
  liveState: BotLiveState;
  isSelected: boolean;
  prefersReducedMotion: boolean;
  speed: number;
  onSelect: () => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const voteBallotRef = useRef<THREE.Mesh>(null);
  const submitPacketRef = useRef<THREE.Mesh>(null);

  // Walk progress 0 (doorway) -> 1 (seated at desk)
  const walkProgressRef = useRef(prefersReducedMotion ? 1 : 0);
  const lastWalkTokenRef = useRef(liveState.walkReplayStartMs);

  // Speech bubble texture memoized cleanly with disposal
  const speechTex = useMemo(() => {
    if (!liveState.speech) return null;
    return drawSpeechBubbleTexture(liveState.speech, liveState.speechTone);
  }, [liveState.speech, liveState.speechTone]);

  useEffect(() => {
    return () => {
      speechTex?.dispose();
    };
  }, [speechTex]);

  useEffect(() => {
    if (liveState.walkReplayStartMs !== lastWalkTokenRef.current && !prefersReducedMotion) {
      lastWalkTokenRef.current = liveState.walkReplayStartMs;
      walkProgressRef.current = 0;
    }
  }, [liveState.walkReplayStartMs, prefersReducedMotion]);

  const seatX = deskCoords[0];
  const seatZ = deskCoords[2] + 0.34;
  const speedMult = Math.max(0.5, Math.min(4, speed));

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const nowMs = Date.now();
    const t = state.clock.getElapsedTime();

    // 1. Walk smoothly from doorway to assigned desk
    if (walkProgressRef.current < 1) {
      walkProgressRef.current = Math.min(1, walkProgressRef.current + dt * 0.42 * speedMult);
    }
    const p = walkProgressRef.current;
    const eased = 1 - Math.pow(1 - p, 3);

    if (groupRef.current) {
      const curX = THREE.MathUtils.lerp(DOOR_POS[0], seatX, eased);
      const curZ = THREE.MathUtils.lerp(DOOR_POS[2], seatZ, eased);
      const walkBob = p < 1 && !prefersReducedMotion ? Math.abs(Math.sin(t * 9 * speedMult)) * 0.07 : 0;
      const seatedDrop = p >= 1 ? 0 : 0.14;
      groupRef.current.position.set(curX, seatedDrop + walkBob, curZ);

      // Face walking direction while walking, then face whiteboard (-Z => rotation.y = Math.PI)
      if (p < 0.96) {
        const angle = Math.atan2(seatX - DOOR_POS[0], seatZ - DOOR_POS[2]);
        groupRef.current.rotation.y = THREE.MathUtils.damp(groupRef.current.rotation.y, angle, 7, dt);
      } else {
        groupRef.current.rotation.y = THREE.MathUtils.damp(groupRef.current.rotation.y, Math.PI, 7, dt);
      }
    }

    // 2. Articulated Right Arm Raise Hand animation
    if (rightArmRef.current) {
      const raising = nowMs < liveState.raiseHandUntilMs;
      const targetRotX = raising ? -2.65 + (prefersReducedMotion ? 0 : Math.sin(t * 7) * 0.12) : 0;
      rightArmRef.current.rotation.x = THREE.MathUtils.damp(
        rightArmRef.current.rotation.x,
        targetRotX,
        8,
        dt,
      );
    }

    // 3. Vote Ballot Arc (desk -> whiteboard)
    if (voteBallotRef.current) {
      const elapsedVote = (nowMs - liveState.votePulseStartMs) / 1000;
      const dur = 1.6 / Math.sqrt(speedMult);
      if (elapsedVote >= 0 && elapsedVote < dur) {
        const u = elapsedVote / dur;
        voteBallotRef.current.visible = true;
        _scratchA.set(seatX, 1.15, seatZ - 0.3);
        _scratchB.set(WHITEBOARD_POS[0], WHITEBOARD_POS[1], WHITEBOARD_POS[2] + 0.25);
        voteBallotRef.current.position.lerpVectors(_scratchA, _scratchB, u);
        voteBallotRef.current.position.y += Math.sin(u * Math.PI) * 1.1;
        voteBallotRef.current.rotation.y = u * Math.PI * 3;
      } else {
        voteBallotRef.current.visible = false;
      }
    }

    // 4. Assignment Submission Packet Arc (desk -> teacher lectern)
    if (submitPacketRef.current) {
      const elapsedSub = (nowMs - liveState.submitPulseStartMs) / 1000;
      const dur = 1.8 / Math.sqrt(speedMult);
      if (elapsedSub >= 0 && elapsedSub < dur) {
        const u = elapsedSub / dur;
        submitPacketRef.current.visible = true;
        _scratchA.set(seatX, 1.1, seatZ - 0.3);
        _scratchB.set(LECTERN_POS[0], LECTERN_POS[1] + 0.15, LECTERN_POS[2]);
        submitPacketRef.current.position.lerpVectors(_scratchA, _scratchB, u);
        submitPacketRef.current.position.y += Math.sin(u * Math.PI) * 1.45;
        submitPacketRef.current.rotation.z = u * Math.PI * 2;
      } else {
        submitPacketRef.current.visible = false;
      }
    }
  });

  const jacketColor = persona.traits.colorHex || '#6366F1';
  const showBubble = Boolean(speechTex && Date.now() < liveState.speechUntilMs);

  return (
    <>
      <group
        ref={groupRef}
        position={prefersReducedMotion ? [seatX, 0, seatZ] : [DOOR_POS[0], 0, DOOR_POS[2]]}
        rotation={prefersReducedMotion ? [0, Math.PI, 0] : [0, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        {/* Legs */}
        <mesh position={[-0.1, 0.26, 0]} castShadow>
          <cylinderGeometry args={[0.06, 0.055, 0.48, 8]} />
          <meshStandardMaterial color="#1E293B" roughness={0.75} />
        </mesh>
        <mesh position={[0.1, 0.26, 0]} castShadow>
          <cylinderGeometry args={[0.06, 0.055, 0.48, 8]} />
          <meshStandardMaterial color="#1E293B" roughness={0.75} />
        </mesh>

        {/* Torso / Persona Jacket */}
        <mesh position={[0, 0.74, 0]} castShadow>
          <capsuleGeometry args={[0.18, 0.34, 6, 12]} />
          <meshStandardMaterial
            color={jacketColor}
            roughness={0.52}
            metalness={0.12}
            emissive={isSelected ? jacketColor : '#000000'}
            emissiveIntensity={isSelected ? 0.35 : 0}
          />
        </mesh>

        {/* Collar accent */}
        <mesh position={[0, 0.99, 0]}>
          <torusGeometry args={[0.11, 0.025, 8, 16]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.4} />
        </mesh>

        {/* Head */}
        <mesh position={[0, 1.16, 0]} castShadow>
          <sphereGeometry args={[0.155, 16, 16]} />
          <meshStandardMaterial color="#F1C29B" roughness={0.62} />
        </mesh>

        {/* Hair / cap */}
        <mesh position={[0, 1.24, -0.02]}>
          <sphereGeometry args={[0.16, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color={persona.traits.role === 'monitor' ? '#6D28D9' : '#0F172A'} roughness={0.7} />
        </mesh>

        {/* Left Arm */}
        <mesh position={[-0.24, 0.76, 0.02]} rotation={[0.18, 0, 0.12]} castShadow>
          <capsuleGeometry args={[0.05, 0.3, 4, 8]} />
          <meshStandardMaterial color={jacketColor} roughness={0.55} />
        </mesh>

        {/* Articulated Right Arm (Pivoted at Shoulder for Raise Hand) */}
        <group ref={rightArmRef} position={[0.24, 0.92, 0]}>
          <mesh position={[0, -0.17, 0.02]} castShadow>
            <capsuleGeometry args={[0.05, 0.3, 4, 8]} />
            <meshStandardMaterial color={jacketColor} roughness={0.55} />
          </mesh>
          <mesh position={[0, -0.35, 0.02]}>
            <sphereGeometry args={[0.055, 10, 10]} />
            <meshStandardMaterial color="#F1C29B" roughness={0.6} />
          </mesh>
        </group>

        {/* Floating Speech Bubble Sprite */}
        {showBubble && speechTex && (
          <sprite position={[0, 1.88, 0]} scale={[2.3, 0.68, 1]}>
            <spriteMaterial map={speechTex} transparent depthWrite={false} />
          </sprite>
        )}
      </group>

      {/* Animated Vote Ballot Beacon */}
      <mesh ref={voteBallotRef} visible={false}>
        <boxGeometry args={[0.22, 0.28, 0.04]} />
        <meshStandardMaterial color="#22D3EE" emissive="#06B6D4" emissiveIntensity={0.85} roughness={0.2} />
      </mesh>

      {/* Animated Assignment Submission Packet */}
      <mesh ref={submitPacketRef} visible={false}>
        <boxGeometry args={[0.28, 0.06, 0.36]} />
        <meshStandardMaterial color="#34D399" emissive="#10B981" emissiveIntensity={0.85} roughness={0.25} />
      </mesh>
    </>
  );
}

// ============================================================================
// Teacher Avatar + Podium + Whiteboard + Classroom Architecture
// ============================================================================
function TeacherStage({
  simRun,
  courseCode,
  rlsBlockedCount,
}: {
  simRun: SimRun;
  courseCode: string;
  rlsBlockedCount: number;
}) {
  const boardTex = useMemo(
    () =>
      drawWhiteboardTexture({
        courseCode,
        scenario: simRun.scenario,
        virtualNow: simRun.virtual_now,
        tickCount: simRun.config.tickCount ?? 0,
        rlsBlockedCount,
      }),
    [courseCode, simRun.scenario, simRun.virtual_now, simRun.config.tickCount, rlsBlockedCount],
  );

  useEffect(() => {
    return () => {
      boardTex.dispose();
    };
  }, [boardTex]);

  return (
    <group>
      {/* Classroom Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0.4]} receiveShadow>
        <planeGeometry args={[14, 12.5]} />
        <meshStandardMaterial color="#111827" roughness={0.78} metalness={0.08} />
      </mesh>
      {/* Subtle central aisle runner (offset +0.02 on Y to avoid Z-fighting) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 1.0]} receiveShadow>
        <planeGeometry args={[1.2, 8.2]} />
        <meshStandardMaterial color="#1E293B" roughness={0.88} />
      </mesh>

      {/* Back Wall behind Whiteboard */}
      <mesh position={[0, 2.2, -4.85]} receiveShadow>
        <boxGeometry args={[12.8, 4.4, 0.22]} />
        <meshStandardMaterial color="#1E293B" roughness={0.82} />
      </mesh>

      {/* Entrance Doorway Frame on Back-Left where bots walk in */}
      <group position={[-5.75, 0, 4.3]}>
        <mesh position={[0, 1.25, 0]}>
          <boxGeometry args={[0.14, 2.5, 1.4]} />
          <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.35} />
        </mesh>
        <mesh position={[0.09, 1.25, 0]}>
          <planeGeometry args={[1.15, 2.25]} />
          <meshStandardMaterial color="#0EA5E9" emissive="#0284C7" emissiveIntensity={0.35} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Digital Whiteboard */}
      <mesh position={[0, 2.25, -4.7]}>
        <planeGeometry args={[6.8, 2.6]} />
        <meshStandardMaterial map={boardTex} roughness={0.3} metalness={0.08} />
      </mesh>

      {/* Teacher Lectern */}
      <group position={[-0.5, 0, -3.55]}>
        <mesh position={[0, 0.54, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.05, 1.08, 0.65]} />
          <meshStandardMaterial color="#312E81" roughness={0.45} metalness={0.22} />
        </mesh>
        <mesh position={[0, 1.1, 0.04]} rotation={[0.15, 0, 0]} castShadow>
          <boxGeometry args={[1.15, 0.06, 0.72]} />
          <meshStandardMaterial color="#4338CA" roughness={0.38} metalness={0.25} />
        </mesh>
      </group>

      {/* Teacher Avatar behind lectern */}
      <group position={[-0.5, 0, -4.08]}>
        <mesh position={[0, 0.82, 0]} castShadow>
          <capsuleGeometry args={[0.2, 0.46, 6, 12]} />
          <meshStandardMaterial color="#4F46E5" roughness={0.48} metalness={0.14} />
        </mesh>
        <mesh position={[0, 1.32, 0]} castShadow>
          <sphereGeometry args={[0.17, 16, 16]} />
          <meshStandardMaterial color="#F1C29B" roughness={0.6} />
        </mesh>
      </group>
    </group>
  );
}

// ============================================================================
// Main 3D Stage Component
// ============================================================================
const SPEEDS = [0.5, 1, 2, 4];

export const SimClassroom3D = React.memo(function SimClassroom3D({
  members,
  personas,
  events,
  simRun,
  theme,
  isPlaying,
  isTickRunning,
  speed,
  cameraMode,
  selectedMemberId,
  prefersReducedMotion,
  isSoftwareGl,
  onSelectMember,
  onTogglePlay,
  onStepTick,
  onChangeSpeed,
  onChangeCameraMode,
  onContextLost,
}: SimClassroom3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [recentActivity, setRecentActivity] = useState(true);

  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);
  const throttledEvents = useThrottledValue(events, 250);

  // Keep continuous frames while playing or briefly after an event/camera change; drop to demand when paused & idle
  useEffect(() => {
    if (prefersReducedMotion) {
      setRecentActivity(false);
      return;
    }
    if (isPlaying || isTickRunning) {
      setRecentActivity(true);
      return;
    }
    setRecentActivity(true);
    const timer = window.setTimeout(() => setRecentActivity(false), 3600);
    return () => window.clearTimeout(timer);
  }, [isPlaying, isTickRunning, throttledEvents.length, cameraMode, selectedMemberId, prefersReducedMotion]);

  // Track processed event IDs so each newly arrived sim_event triggers live animations once
  const processedEventIdsRef = useRef<Set<string>>(new Set());
  const [botStates, setBotStates] = useState<Record<string, BotLiveState>>({});

  // Reconcile new sim_events into per-bot animation triggers (throttled every 250ms)
  useEffect(() => {
    const nowMs = Date.now();
    const recent = throttledEvents.slice(0, 15).reverse();
    const unseen = recent.filter((ev) => {
      if (processedEventIdsRef.current.has(ev.event_id)) return false;
      processedEventIdsRef.current.add(ev.event_id);
      return Boolean(ev.member_id);
    });
    if (unseen.length === 0) return;

    setBotStates((prevMap) => {
      const nextMap = { ...prevMap };
      for (const ev of unseen) {
        if (!ev.member_id) continue;
        const prev = nextMap[ev.member_id] ?? {
          speech: null,
          speechTone: 'normal' as const,
          speechUntilMs: 0,
          raiseHandUntilMs: 0,
          votePulseStartMs: -1,
          submitPulseStartMs: -1,
          walkReplayStartMs: 0,
        };

        const speechText =
          typeof ev.details?.speech === 'string'
            ? ev.details.speech
            : typeof ev.details?.message === 'string'
              ? ev.details.message.slice(0, 56)
              : ev.action_type.replace(/_/g, ' ');

        const speechTone: 'normal' | 'warning' | 'blocked' =
          ev.result === 'blocked_by_rls'
            ? 'blocked'
            : ev.details?.flaggedConfused || ev.details?.raiseHand
              ? 'warning'
              : 'normal';

        nextMap[ev.member_id] = {
          speech: speechText,
          speechTone,
          speechUntilMs: nowMs + Math.round(5200 / Math.sqrt(Math.max(0.5, speed))),
          raiseHandUntilMs:
            ev.details?.raiseHand || ev.action_type === 'ask_ai_slide' || ev.action_type === 'post_muddiest'
              ? nowMs + Math.round(4500 / Math.sqrt(Math.max(0.5, speed)))
              : prev.raiseHandUntilMs,
          votePulseStartMs: ev.action_type === 'vote_poll' ? nowMs : prev.votePulseStartMs,
          submitPulseStartMs: ev.action_type === 'submit_assignment' ? nowMs : prev.submitPulseStartMs,
          walkReplayStartMs:
            ev.action_type === 'join_live_class' && ev.result === 'ok' ? nowMs : prev.walkReplayStartMs,
        };
      }
      return nextMap;
    });
  }, [throttledEvents, speed]);

  const rlsBlockedCount = useMemo(
    () => throttledEvents.filter((e) => e.result === 'blocked_by_rls').length,
    [throttledEvents],
  );

  const selectedMember = useMemo(
    () => members.find((m) => m.member_id === selectedMemberId) ?? null,
    [members, selectedMemberId],
  );
  const selectedPersona = useMemo(
    () => personas.find((p) => p.member_id === selectedMemberId) ?? null,
    [personas, selectedMemberId],
  );

  const virtualClockStr = useMemo(() => {
    try {
      return new Date(simRun.virtual_now).toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return simRun.virtual_now;
    }
  }, [simRun.virtual_now]);

  const defaultBotState: BotLiveState = {
    speech: null,
    speechTone: 'normal',
    speechUntilMs: 0,
    raiseHandUntilMs: 0,
    votePulseStartMs: -1,
    submitPulseStartMs: -1,
    walkReplayStartMs: 0,
  };

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const maxDpr = isSoftwareGl ? 1 : isMobile ? 1.5 : 2;
  const frameloop = !isActive
    ? 'never'
    : prefersReducedMotion || (!isPlaying && !recentActivity)
      ? 'demand'
      : 'always';

  return (
    <div
      ref={containerRef}
      className="relative h-[460px] w-full overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[#070D1D] sm:h-[520px]"
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={[1, maxDpr]}
        frameloop={frameloop}
        camera={{ position: CAMERA_PRESETS.overview.pos, fov: 44, near: 0.1, far: 80 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
        }}
      >
        <SceneDisposer />
        <ClassroomEnvironment theme={theme} onContextLost={onContextLost} />
        <DemandInvalidator
          deps={[
            theme,
            cameraMode,
            selectedMemberId,
            throttledEvents.length,
            simRun.virtual_now,
            simRun.scenario,
            prefersReducedMotion,
            isActive,
          ]}
        />
        <hemisphereLight args={['#B8D4FF', '#1E293B', 0.9]} />
        <directionalLight
          position={[6, 9, 5]}
          intensity={1.5}
          color="#FFF3E0"
          castShadow={!isSoftwareGl}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-bias={-0.0005}
          shadow-normalBias={0.02}
        />
        <directionalLight position={[-6, 5, -5]} intensity={0.45} color="#818CF8" />

        <TeacherStage
          simRun={simRun}
          courseCode={simRun.class_id.slice(0, 7).toUpperCase()}
          rlsBlockedCount={rlsBlockedCount}
        />

        {personas.map((persona) => {
          const coords = getDeskCoords(persona.traits.deskIndex ?? 1);
          const isSelected = selectedMemberId === persona.member_id;
          return (
            <React.Fragment key={persona.persona_id}>
              <ClassroomDesk
                position={coords}
                isCrDesk={persona.traits.role === 'monitor'}
                isSelected={isSelected}
                onClick={() => onSelectMember(isSelected ? null : persona.member_id)}
              />
              <AnimatedBotAvatar
                persona={persona}
                deskCoords={coords}
                liveState={botStates[persona.member_id] ?? defaultBotState}
                isSelected={isSelected}
                prefersReducedMotion={prefersReducedMotion}
                speed={speed}
                onSelect={() => onSelectMember(isSelected ? null : persona.member_id)}
              />
            </React.Fragment>
          );
        })}

        <OrbitControls
          ref={controlsRef}
          enableDamping={!isSoftwareGl && !prefersReducedMotion}
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2 - 0.06}
          minDistance={3.2}
          maxDistance={16}
          target={CAMERA_PRESETS.overview.target}
        />
        <CameraModeRig
          cameraMode={cameraMode}
          controlsRef={controlsRef}
          prefersReducedMotion={prefersReducedMotion}
        />
      </Canvas>

      {/* Solid Top-Left HUD Chip (Zero backdrop-filter over WebGL) */}
      <div className="canvas-overlay-card pointer-events-auto absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl px-3 py-2 text-xs">
        <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
          {virtualClockStr}
        </span>
        <span className="text-[var(--text-muted)]">·</span>
        <span className="font-mono tabular-nums text-[var(--text-secondary)]">
          Tick #{simRun.config.tickCount ?? 0}
        </span>
        <span className="hidden text-[var(--text-muted)] sm:inline">·</span>
        <span className="hidden text-[var(--text-secondary)] sm:inline">
          1 Teacher + 1 CR + 12 Bots
        </span>
      </div>

      {/* Selected Bot Inspector Chip (Responsive placement so it never overlaps HUD on narrow widths) */}
      {selectedMember && selectedPersona && (
        <div className="canvas-overlay-card pointer-events-auto absolute right-3 top-14 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-2xl px-3 py-2 text-xs sm:top-3">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: selectedPersona.traits.colorHex }}
          />
          <div className="min-w-0">
            <p className="truncate font-bold text-[var(--text-primary)]">{selectedMember.full_name}</p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              {selectedPersona.persona_type} · Comp {Math.round(selectedPersona.traits.comprehension * 100)}%
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectMember(null)}
            className="ml-1 shrink-0 rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label="Clear bot selection"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Unified Bottom Transport & Camera Dock (Solid surface, unobstructed center) */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="canvas-overlay-card pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
        </button>

        {!dockCollapsed && (
          <div className="canvas-overlay-card pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-2">
            {/* Play / Pause & Step */}
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>

            <button
              type="button"
              disabled={isTickRunning}
              onClick={onStepTick}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-violet-500/40 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <StepForward className="h-3.5 w-3.5" />
              {isTickRunning ? 'Ticking…' : 'Step +1'}
            </button>

            {/* Speed Multiplier */}
            <div className="flex items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <FastForward className="ml-1.5 mr-0.5 h-3 w-3 text-[var(--text-muted)]" />
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onChangeSpeed(s)}
                  className={`rounded-lg px-2 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    speed === s
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>

            {/* 3 Camera Modes */}
            <div className="flex items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <Camera className="ml-1.5 mr-0.5 h-3 w-3 text-[var(--text-muted)]" />
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'teacher', label: 'Teacher View' },
                  { id: 'student', label: 'Student View' },
                ] as Array<{ id: SimCameraMode; label: string }>
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onChangeCameraMode(cam.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    cameraMode === cam.id
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

export default SimClassroom3D;
