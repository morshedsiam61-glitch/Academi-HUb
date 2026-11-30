import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PageHeatmapDatum } from '../../types/academic';
import {
  formatDurationSeconds,
  getTierColorHex,
  getTierLabel,
} from '../../utils/heatmapScoring';
import type { ThemeMode } from '../../context/PreferencesContext';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from './SceneDisposer';

interface SlideHeatmap3DProps {
  pages: PageHeatmapDatum[];
  theme: ThemeMode;
  selectedPage: number | null;
  onSelectPage: (pageNumber: number) => void;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  onContextLost: () => void;
}

interface BarMeshProps {
  datum: PageHeatmapDatum;
  index: number;
  xPos: number;
  barWidth: number;
  maxBarHeight: number;
  isHovered: boolean;
  isSelected: boolean;
  prefersReducedMotion: boolean;
  theme: ThemeMode;
  onHover: (datum: PageHeatmapDatum | null) => void;
  onSelect: (pageNumber: number) => void;
}

function makeFlatLabelTexture(text: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = color;
    ctx.font = '700 34px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function ProceduralEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const rt = pmrem.fromScene(env, 0.04);
    scene.environment = rt.texture;
    env.dispose();
    pmrem.dispose();
    return () => {
      scene.environment = null;
      rt.dispose();
    };
  }, [gl, scene]);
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

function ConfusionBar({
  datum,
  index,
  xPos,
  barWidth,
  maxBarHeight,
  isHovered,
  isSelected,
  prefersReducedMotion,
  theme,
  onHover,
  onSelect,
}: BarMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(prefersReducedMotion ? 1 : 0);
  const elapsedRef = useRef(0);

  // Normalize bar height (minimum visible pedestal height so 0-score slides remain clickable)
  const targetHeight = useMemo(() => {
    const normalized = Math.max(0.06, datum.confusionScore / 100);
    return normalized * maxBarHeight;
  }, [datum.confusionScore, maxBarHeight]);

  const baseColor = useMemo(() => getTierColorHex(datum.tier), [datum.tier]);
  const labelColor = isSelected || isHovered ? baseColor : theme === 'dark' ? '#CBD5E1' : '#334155';

  const labelTex = useMemo(
    () => makeFlatLabelTexture(`P${datum.pageNumber}`, labelColor),
    [datum.pageNumber, labelColor],
  );

  useEffect(() => {
    return () => {
      labelTex.dispose();
    };
  }, [labelTex]);

  // Reset staggered grow-in when dataset changes
  useEffect(() => {
    if (!prefersReducedMotion) {
      progressRef.current = 0;
      elapsedRef.current = 0;
    } else {
      progressRef.current = 1;
      if (groupRef.current) {
        const hoverLift = isHovered || isSelected ? 1.04 : 1.0;
        groupRef.current.scale.set(1, hoverLift, 1);
        groupRef.current.position.y = (targetHeight * hoverLift) / 2;
      }
    }
  }, [datum.pageNumber, datum.confusionScore, prefersReducedMotion, isHovered, isSelected, targetHeight]);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const clampedDelta = Math.min(delta, 0.05);

    if (!prefersReducedMotion && progressRef.current < 1) {
      elapsedRef.current += clampedDelta;
      const staggerDelay = Math.min(index * 0.045, 0.9);
      if (elapsedRef.current > staggerDelay) {
        const t = Math.min(1, (elapsedRef.current - staggerDelay) / 0.58);
        // Cubic ease-out
        progressRef.current = 1 - Math.pow(1 - t, 3);
      }
    }

    const scaleY = Math.max(0.02, progressRef.current);
    const hoverLift = isHovered || isSelected ? 1.04 : 1.0;
    const currentH = targetHeight * scaleY * hoverLift;
    g.scale.set(1, scaleY * hoverLift, 1);
    g.position.y = currentH / 2;
  });

  const staticHoverLift = isHovered || isSelected ? 1.04 : 1.0;

  return (
    <group position={[xPos, 0, 0]}>
      {/* Animated Bar */}
      <group
        ref={groupRef}
        position={[0, (targetHeight * staticHoverLift) / 2, 0]}
        scale={[1, prefersReducedMotion ? staticHoverLift : 0.02, 1]}
      >
        <RoundedBox
          args={[barWidth, targetHeight, barWidth * 0.88]}
          radius={Math.min(0.06, barWidth * 0.14)}
          smoothness={3}
          castShadow
          receiveShadow
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
            onHover(datum);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'auto';
            onHover(null);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(datum.pageNumber);
          }}
        >
          <meshStandardMaterial
            color={baseColor}
            roughness={isHovered || isSelected ? 0.18 : 0.32}
            metalness={0.18}
            emissive={baseColor}
            emissiveIntensity={isSelected ? 0.62 : isHovered ? 0.45 : 0.16}
          />
        </RoundedBox>
        {/* Crisp luminous top cap highlight */}
        <mesh position={[0, targetHeight / 2 + 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[barWidth * 0.76, barWidth * 0.68]} />
          <meshBasicMaterial
            color="#FFFFFF"
            transparent
            opacity={isSelected || isHovered ? 0.42 : 0.16}
          />
        </mesh>
      </group>

      {/* Selection ring on platform floor */}
      {(isSelected || isHovered) && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[barWidth * 0.58, barWidth * 0.72, 24]} />
          <meshBasicMaterial color={baseColor} transparent opacity={0.85} />
        </mesh>
      )}

      {/* Zero-network Slide Number Label along front edge */}
      <mesh position={[0, 0.02, barWidth * 0.95 + 0.24]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[Math.max(0.36, barWidth * 0.9), 0.24]} />
        <meshBasicMaterial map={labelTex} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

function ThresholdGuide({
  pct,
  color,
  label,
  maxBarHeight,
  platformWidth,
}: {
  pct: number;
  color: string;
  label: string;
  maxBarHeight: number;
  platformWidth: number;
}) {
  const tex = useMemo(() => makeFlatLabelTexture(label, color), [label, color]);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <group position={[0, pct * maxBarHeight, -0.85]}>
      <mesh>
        <boxGeometry args={[platformWidth - 0.6, 0.018, 0.018]} />
        <meshBasicMaterial color={color} transparent opacity={0.45} />
      </mesh>
      <sprite position={[-platformWidth / 2 + 0.3, 0.04, 0.06]} scale={[0.42, 0.21, 1]}>
        <spriteMaterial map={tex} transparent depthWrite={false} />
      </sprite>
    </group>
  );
}

function ContextLossWatcher({ onContextLost }: { onContextLost: () => void }) {
  const { gl } = useThree();
  useEffect(() => {
    const dom = gl.domElement;
    const handler = (e: Event) => {
      e.preventDefault();
      onContextLost();
    };
    dom.addEventListener('webglcontextlost', handler);
    return () => {
      dom.removeEventListener('webglcontextlost', handler);
      document.body.style.cursor = 'auto';
    };
  }, [gl, onContextLost]);
  return null;
}

function HeatmapScene({
  pages,
  theme,
  hoveredPage,
  selectedPage,
  prefersReducedMotion,
  isSoftwareGl,
  onHover,
  onSelect,
  onContextLost,
}: {
  pages: PageHeatmapDatum[];
  theme: ThemeMode;
  hoveredPage: number | null;
  selectedPage: number | null;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  onHover: (datum: PageHeatmapDatum | null) => void;
  onSelect: (pageNumber: number) => void;
  onContextLost: () => void;
}) {
  const count = Math.max(1, pages.length);
  const maxSpan = 8.4;
  const pitch = Math.min(1.05, Math.max(0.42, maxSpan / count));
  const barWidth = Math.min(0.62, pitch * 0.68);
  const totalWidth = (count - 1) * pitch;
  const platformWidth = Math.max(5.5, totalWidth + 2.1);
  const maxBarHeight = 3.2;

  // Sleek dark studio spotlight stage in both themes so green/amber/red bars pop cleanly
  const bgHex = theme === 'dark' ? '#070B17' : '#0E1629';
  const deckHex = theme === 'dark' ? '#10182B' : '#17223B';
  const gridLineHex = '#38BDF8';

  return (
    <>
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, 13, 27]} />
      <ProceduralEnvironment />
      <ContextLossWatcher onContextLost={onContextLost} />
      <DemandInvalidator deps={[pages, theme, hoveredPage, selectedPage, prefersReducedMotion]} />

      <ambientLight intensity={0.42} />
      <spotLight
        position={[0, 10.5, 4.5]}
        angle={0.55}
        penumbra={0.85}
        intensity={2.4}
        color="#E0F2FE"
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[6, 8, 5]} intensity={0.85} color="#FFFBEB" />
      <directionalLight position={[-6, 4, -5]} intensity={0.65} color="#818CF8" />

      {/* Dark Spotlight Studio Floor + Thin Architectural Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.18, 0]} receiveShadow>
        <circleGeometry args={[12, 48]} />
        <meshStandardMaterial color="#090F1F" roughness={0.88} metalness={0.12} />
      </mesh>
      <gridHelper
        args={[16, 24, '#1E3A5F', '#111C33']}
        position={[0, -0.172, 0]}
      />

      {/* Architectural Base Deck with Subtle Cyan Rim */}
      <mesh position={[0, -0.09, 0]} receiveShadow>
        <boxGeometry args={[platformWidth, 0.16, 2.75]} />
        <meshStandardMaterial color={deckHex} roughness={0.68} metalness={0.16} />
      </mesh>
      <mesh position={[0, -0.008, 1.375]}>
        <boxGeometry args={[platformWidth, 0.016, 0.024]} />
        <meshBasicMaterial color={gridLineHex} transparent opacity={0.45} />
      </mesh>

      {/* Back Reference Plane Guide Lines (35% Amber & 65% Red thresholds) */}
      <ThresholdGuide
        pct={0.35}
        color="#F59E0B"
        label="35"
        maxBarHeight={maxBarHeight}
        platformWidth={platformWidth}
      />
      <ThresholdGuide
        pct={0.65}
        color="#EF4444"
        label="65"
        maxBarHeight={maxBarHeight}
        platformWidth={platformWidth}
      />

      {/* Subtle baseline hairline */}
      <mesh position={[0, 0.005, -0.85]}>
        <boxGeometry args={[platformWidth - 0.6, 0.014, 0.014]} />
        <meshBasicMaterial color="#475569" transparent opacity={0.5} />
      </mesh>

      {/* Confusion Bars */}
      {pages.map((datum, idx) => {
        const xPos = idx * pitch - totalWidth / 2;
        return (
          <ConfusionBar
            key={datum.pageNumber}
            datum={datum}
            index={idx}
            xPos={xPos}
            barWidth={barWidth}
            maxBarHeight={maxBarHeight}
            isHovered={hoveredPage === datum.pageNumber}
            isSelected={selectedPage === datum.pageNumber}
            prefersReducedMotion={prefersReducedMotion}
            theme={theme}
            onHover={onHover}
            onSelect={onSelect}
          />
        );
      })}

      {!isSoftwareGl && (
        <ContactShadows
          position={[0, 0.005, 0]}
          opacity={theme === 'dark' ? 0.45 : 0.25}
          scale={platformWidth + 2}
          blur={2.2}
          far={4}
          frames={1}
        />
      )}

      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={4.2}
        maxDistance={15}
        minPolarAngle={Math.PI / 8}
        maxPolarAngle={Math.PI / 2.15}
        target={[0, 1.15, 0]}
        enableDamping={!prefersReducedMotion && !isSoftwareGl}
        dampingFactor={0.07}
      />
    </>
  );
}

export default function SlideHeatmap3D({
  pages,
  theme,
  selectedPage,
  onSelectPage,
  prefersReducedMotion,
  isSoftwareGl,
  onContextLost,
}: SlideHeatmap3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredDatum, setHoveredDatum] = useState<PageHeatmapDatum | null>(null);
  const [introAnimating, setIntroAnimating] = useState(!prefersReducedMotion);

  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);

  // Run continuous frames only during the short staggered bar grow-in, then drop to frameloop="demand"
  useEffect(() => {
    if (prefersReducedMotion) {
      setIntroAnimating(false);
      return;
    }
    setIntroAnimating(true);
    const timer = window.setTimeout(() => setIntroAnimating(false), 1650);
    return () => window.clearTimeout(timer);
  }, [pages, prefersReducedMotion]);

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const maxDpr = isSoftwareGl ? 1 : isMobile ? 1.5 : 2;
  const frameloop = !isActive ? 'never' : introAnimating ? 'always' : 'demand';

  return (
    <div
      ref={containerRef}
      className="relative h-[340px] w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#0B1020] sm:h-[380px]"
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={[1, maxDpr]}
        frameloop={frameloop}
        camera={{ position: [0.4, 3.8, 7.6], fov: 38 }}
        gl={{ antialias: !isSoftwareGl, powerPreference: 'high-performance' }}
      >
        <SceneDisposer />
        <HeatmapScene
          pages={pages}
          theme={theme}
          hoveredPage={hoveredDatum?.pageNumber ?? null}
          selectedPage={selectedPage}
          prefersReducedMotion={prefersReducedMotion}
          isSoftwareGl={isSoftwareGl}
          onHover={setHoveredDatum}
          onSelect={onSelectPage}
          onContextLost={onContextLost}
        />
      </Canvas>

      {/* Solid elevated hover diagnostic tooltip (no backdrop-filter over active WebGL) */}
      {hoveredDatum && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-3 top-3 z-20 w-[min(236px,calc(100%-1.5rem))] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
              Slide {hoveredDatum.pageNumber}
            </span>
            <span
              className="font-mono text-xs font-bold"
              style={{ color: getTierColorHex(hoveredDatum.tier) }}
            >
              {hoveredDatum.confusionScore}/100 · {getTierLabel(hoveredDatum.tier)}
            </span>
          </div>

          <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-muted)]">Opens</dt>
              <dd className="font-mono font-semibold text-[var(--text-primary)]">
                {hoveredDatum.openCount}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-muted)]">Avg Time</dt>
              <dd className="font-mono font-semibold text-[var(--text-primary)]">
                {formatDurationSeconds(hoveredDatum.avgSeconds)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-muted)]">Revisits</dt>
              <dd className="font-mono font-semibold text-[var(--text-primary)]">
                {hoveredDatum.revisitCount}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--text-muted)]">AI Queries</dt>
              <dd className="font-mono font-semibold text-[var(--text-primary)]">
                {hoveredDatum.aiQueriesOnPage}
              </dd>
            </div>
            <div className="col-span-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-1.5">
              <dt className="text-[var(--text-muted)]">Flagged Confused</dt>
              <dd
                className="font-mono font-bold"
                style={{
                  color: hoveredDatum.flaggedConfusedCount > 0 ? '#EF4444' : '#10B981',
                }}
              >
                {hoveredDatum.flaggedConfusedCount} student{hoveredDatum.flaggedConfusedCount === 1 ? '' : 's'}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Clean Top-Right Legend Overlay (solid translucent — zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute right-3 top-3 z-10 hidden items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-1.5 text-[10px] font-mono text-slate-200 sm:flex">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
          Clear &lt;35
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#F59E0B]" />
          Review 35-64
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#F43F5E]" />
          Hotspot 65+
        </span>
      </div>

      {/* Subtle Orbit Hint */}
      <div className="pointer-events-none absolute bottom-2.5 right-3 max-w-[calc(100%-1.5rem)] truncate rounded-lg border border-slate-700/80 bg-slate-950/90 px-2.5 py-1 font-mono text-[10px] font-medium text-slate-300">
        Drag to orbit · Scroll to zoom · Click bar to inspect
      </div>
    </div>
  );
}
