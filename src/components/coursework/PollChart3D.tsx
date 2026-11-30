import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ClassroomPoll } from '../../types/academic';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from '../three/SceneDisposer';

interface PollChart3DProps {
  poll: ClassroomPoll;
  theme: 'dark' | 'light';
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  canVote: boolean;
  onVoteOption?: (optionIndex: number) => void;
  onContextLost: () => void;
}

const BAR_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

function StudioEnvironment({ onContextLost }: { onContextLost: () => void }) {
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
      onContextLost();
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

function makeOptionBadgeTexture(letter: string, pct: number, isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.2)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(10, 10, 236, 108, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
    ctx.font = '700 40px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${letter} · ${pct}%`, 128, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface PollBarMeshProps {
  index: number;
  xPos: number;
  targetHeight: number;
  color: string;
  isWinner: boolean;
  isMyVote: boolean;
  isHovered: boolean;
  pct: number;
  isDark: boolean;
  prefersReducedMotion: boolean;
  onHover: (idx: number | null) => void;
  onSelect: (idx: number) => void;
}

function PollBarMesh({
  index,
  xPos,
  targetHeight,
  color,
  isWinner,
  isMyVote,
  isHovered,
  pct,
  isDark,
  prefersReducedMotion,
  onHover,
  onSelect,
}: PollBarMeshProps) {
  const barGroupRef = useRef<THREE.Group>(null);
  const clampedGoal = Math.max(0.14, targetHeight);
  const currentHeightRef = useRef(prefersReducedMotion ? clampedGoal : 0.08);
  const labelRef = useRef<THREE.Sprite>(null);
  const letter = String.fromCharCode(65 + index);

  const badgeTexture = useMemo(
    () => makeOptionBadgeTexture(letter, pct, isDark),
    [letter, pct, isDark],
  );

  useEffect(() => {
    return () => {
      badgeTexture.dispose();
    };
  }, [badgeTexture]);

  useEffect(() => {
    if (prefersReducedMotion) {
      currentHeightRef.current = clampedGoal;
      if (barGroupRef.current) {
        barGroupRef.current.scale.y = clampedGoal;
        barGroupRef.current.position.y = clampedGoal * 0.5;
      }
      if (labelRef.current) {
        labelRef.current.position.y = clampedGoal + 0.52;
      }
    }
  }, [prefersReducedMotion, clampedGoal]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const delayReady = prefersReducedMotion || state.clock.elapsedTime > index * 0.08;
    const goal = delayReady ? clampedGoal : 0.08;
    if (prefersReducedMotion) {
      currentHeightRef.current = goal;
    } else {
      currentHeightRef.current = THREE.MathUtils.damp(currentHeightRef.current, goal, 5.5, dt);
    }

    if (barGroupRef.current) {
      barGroupRef.current.scale.y = currentHeightRef.current;
      barGroupRef.current.position.y = currentHeightRef.current * 0.5;
    }
    if (labelRef.current) {
      labelRef.current.position.y = currentHeightRef.current + 0.52;
    }
  });

  const initialH = prefersReducedMotion ? clampedGoal : 0.08;

  return (
    <group position={[xPos, 0, 0]}>
      {/* Base socket */}
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[1.05, 0.08, 1.05]} />
        <meshStandardMaterial
          color={isMyVote ? '#10b981' : isDark ? '#1e293b' : '#cbd5e1'}
          roughness={0.5}
          metalness={0.2}
        />
      </mesh>

      {/* Growing main bar */}
      <group ref={barGroupRef} position={[0, initialH * 0.5, 0]} scale={[1, initialH, 1]}>
        <mesh
          castShadow
          receiveShadow
          onPointerOver={(e) => {
            e.stopPropagation();
            onHover(index);
          }}
          onPointerOut={() => onHover(null)}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(index);
          }}
        >
          <boxGeometry args={[0.84, 1, 0.84]} />
          <meshPhysicalMaterial
            color={color}
            roughness={0.22}
            metalness={0.18}
            clearcoat={0.6}
            clearcoatRoughness={0.2}
            emissive={color}
            emissiveIntensity={isHovered ? 0.45 : isWinner ? 0.22 : 0.08}
          />
        </mesh>
      </group>

      {/* Top percentage floating badge */}
      <sprite ref={labelRef} position={[0, initialH + 0.52, 0]} scale={[1.15, 0.56, 1]}>
        <spriteMaterial map={badgeTexture} transparent depthTest={false} />
      </sprite>
    </group>
  );
}

export default function PollChart3D({
  poll,
  theme,
  prefersReducedMotion,
  isSoftwareGl,
  isMobileViewport,
  canVote,
  onVoteOption,
  onContextLost,
}: PollChart3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [settling, setSettling] = useState(!prefersReducedMotion);
  const isDark = theme === 'dark';

  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);

  // Animate bar height transitions smoothly, then drop to frameloop="demand" when idle
  useEffect(() => {
    if (prefersReducedMotion) {
      setSettling(false);
      return;
    }
    setSettling(true);
    const timer = window.setTimeout(() => setSettling(false), 1250);
    return () => window.clearTimeout(timer);
  }, [poll.poll_id, poll.total_votes, poll.my_selected_option, prefersReducedMotion]);

  const maxVotes = Math.max(1, ...poll.vote_counts);
  const totalVotes = Math.max(0, poll.total_votes);
  const optionCount = poll.options.length;
  const spacing = 1.55;
  const startX = -((optionCount - 1) * spacing) / 2;

  const hoveredOption = hoveredIdx !== null ? poll.options[hoveredIdx] : null;
  const hoveredCount = hoveredIdx !== null ? (poll.vote_counts[hoveredIdx] ?? 0) : 0;
  const hoveredPct = totalVotes > 0 ? Math.round((hoveredCount / totalVotes) * 100) : 0;
  const frameloop = !isActive ? 'never' : settling ? 'always' : 'demand';

  return (
    <div
      ref={containerRef}
      className="relative h-[270px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
    >
      <Canvas
        shadows={!isSoftwareGl && !isMobileViewport}
        dpr={isSoftwareGl ? 1 : [1, isMobileViewport ? 1.5 : 2]}
        frameloop={frameloop}
        camera={{ position: [0, 3.3, Math.max(5.8, optionCount * 1.45)], fov: 38 }}
        gl={{ antialias: !isSoftwareGl, powerPreference: 'high-performance' }}
      >
        <SceneDisposer />
        <color attach="background" args={[isDark ? '#090f1d' : '#f1f5f9']} />
        <StudioEnvironment onContextLost={onContextLost} />
        <DemandInvalidator deps={[poll, theme, hoveredIdx, prefersReducedMotion, isActive]} />
        <ambientLight intensity={isDark ? 0.45 : 0.7} />
        <directionalLight
          position={[5, 8, 5]}
          intensity={1.35}
          color="#fff4e0"
          castShadow={!isSoftwareGl && !isMobileViewport}
        />
        <directionalLight position={[-5, 4, -4]} intensity={0.65} color="#818cf8" />

        {/* Architectural plinth */}
        <mesh position={[0, -0.06, 0]} receiveShadow>
          <boxGeometry args={[Math.max(5.5, optionCount * spacing + 1.4), 0.12, 2.8]} />
          <meshStandardMaterial
            color={isDark ? '#111a2e' : '#e2e8f0'}
            roughness={0.72}
            metalness={0.12}
          />
        </mesh>
        <gridHelper
          args={[Math.max(6, optionCount * spacing + 1.6), 12, isDark ? '#334155' : '#94a3b8', isDark ? '#1e293b' : '#cbd5e1']}
          position={[0, 0.01, 0]}
        />

        {poll.options.map((_opt, idx) => {
          const votes = poll.vote_counts[idx] ?? 0;
          const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
          const height = totalVotes > 0 ? 0.35 + (votes / maxVotes) * 2.45 : 0.22;
          return (
            <PollBarMesh
              key={`${poll.poll_id}-bar-${idx}`}
              index={idx}
              xPos={startX + idx * spacing}
              targetHeight={height}
              color={BAR_COLORS[idx % BAR_COLORS.length]}
              isWinner={totalVotes > 0 && votes === maxVotes}
              isMyVote={poll.my_selected_option === idx}
              isHovered={hoveredIdx === idx}
              pct={pct}
              isDark={isDark}
              prefersReducedMotion={prefersReducedMotion}
              onHover={setHoveredIdx}
              onSelect={(selectedIdx) => {
                if (canVote && onVoteOption) onVoteOption(selectedIdx);
              }}
            />
          );
        })}

        <OrbitControls
          enablePan={false}
          enableDamping={!prefersReducedMotion && !isSoftwareGl}
          dampingFactor={0.08}
          minDistance={4}
          maxDistance={12}
          maxPolarAngle={Math.PI / 2.15}
          minPolarAngle={0.35}
        />
      </Canvas>

      {/* Solid canvas overlay tooltip (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute left-3 top-3">
        <div className="canvas-overlay-card rounded-xl px-3 py-1.5 text-[11px]">
          {hoveredOption !== null && hoveredIdx !== null ? (
            <div className="space-y-0.5">
              <p className="font-bold text-[var(--text-primary)]">
                Option {String.fromCharCode(65 + hoveredIdx)}: {hoveredOption}
              </p>
              <p className="font-mono text-[var(--text-secondary)]">
                {hoveredCount} vote{hoveredCount === 1 ? '' : 's'} ({hoveredPct}%)
                {poll.my_selected_option === hoveredIdx ? ' · Your vote' : ''}
              </p>
            </div>
          ) : (
            <p className="text-[var(--text-secondary)]">
              Drag to orbit · {canVote ? 'Click a bar or option below to vote' : 'Hover any 3D bar for breakdown'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
