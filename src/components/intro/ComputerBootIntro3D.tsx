import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from '../three/SceneDisposer';

interface ComputerBootIntro3DProps {
  /** Active visual theme ('light' frosted white glass studio or 'dark' navy studio) */
  theme?: 'dark' | 'light';
  /** Shared mutable ref holding real asset-loading progress (0-100) */
  progressRef: React.MutableRefObject<number>;
  /** Shared mutable ref updated with elapsed seconds (0-5.0) so DOM flash/fade stays in sync */
  elapsedRef: React.MutableRefObject<number>;
  /** Called on the first rendered frame so the orchestrator knows WebGL is alive */
  onSceneReady?: () => void;
  /** Called once when the lid opens and screen turns on (for optional soft audio) */
  onScreenPowerOn?: () => void;
  /** Called when the full 5.0s sequence completes */
  onComplete: () => void;
  /** Called if WebGL context is lost so orchestrator falls back gracefully */
  onContextLost: () => void;
}

export const INTRO_3D_TOTAL_DURATION = 5.0;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Smooth hinge open with a subtle damped bounce at the end */
function easeOutBackSubtle(t: number): number {
  const c1 = 0.78;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** Safe rounded-rect helper for canvas 2D across all browser versions */
function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Draws the crisp Academic Hub boot screen onto an offscreen canvas texture */
function drawBootScreenCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  bootAlpha: number,
  isDark: boolean,
) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (isDark) {
    bg.addColorStop(0, '#070B14');
    bg.addColorStop(0.55, '#0E1730');
    bg.addColorStop(1, '#091122');
  } else {
    bg.addColorStop(0, '#FFFFFF');
    bg.addColorStop(0.52, '#F4F7FE');
    bg.addColorStop(1, '#EEF2FC');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (bootAlpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = bootAlpha;

  // Soft studio glow behind emblem
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.42, w * 0.4);
  if (isDark) {
    glow.addColorStop(0, 'rgba(139, 92, 246, 0.38)');
    glow.addColorStop(0.55, 'rgba(34, 211, 238, 0.16)');
    glow.addColorStop(1, 'rgba(7, 11, 20, 0)');
  } else {
    glow.addColorStop(0, 'rgba(99, 102, 241, 0.22)');
    glow.addColorStop(0.55, 'rgba(14, 165, 233, 0.14)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Hexagonal Academic Hub prism emblem
  const cx = w * 0.5;
  const cy = h * 0.34;
  const r = 46;

  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = isDark ? 'rgba(139, 92, 246, 0.22)' : 'rgba(79, 70, 229, 0.12)';
  ctx.fill();
  ctx.lineWidth = 3.5;
  const strokeGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  strokeGrad.addColorStop(0, isDark ? '#8B5CF6' : '#4F46E5');
  strokeGrad.addColorStop(0.55, isDark ? '#22D3EE' : '#0284C7');
  strokeGrad.addColorStop(1, '#EA580C');
  ctx.strokeStyle = strokeGrad;
  ctx.stroke();

  // Warm orange core dot
  ctx.beginPath();
  ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? '#FF6A2B' : '#EA580C';
  ctx.fill();

  // "Academic Hub" wordmark
  ctx.fillStyle = isDark ? '#F4F7FC' : '#0F172A';
  ctx.font = '700 46px "Sora", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Academic Hub', cx, h * 0.53);

  // Thin progress bar track
  const barW = w * 0.56;
  const barH = 9;
  const barX = (w - barW) / 2;
  const barY = h * 0.65;

  ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.09)';
  drawRoundedRectPath(ctx, barX, barY, barW, barH, 4.5);
  ctx.fill();

  const fillW = Math.max(10, barW * clamp01(progress / 100));
  const barGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
  barGrad.addColorStop(0, isDark ? '#8B5CF6' : '#4F46E5');
  barGrad.addColorStop(0.6, isDark ? '#22D3EE' : '#0284C7');
  barGrad.addColorStop(1, '#EA580C');
  ctx.fillStyle = barGrad;
  drawRoundedRectPath(ctx, barX, barY, fillW, barH, 4.5);
  ctx.fill();

  // Mono "loading 00%" counter
  const pctStr = String(Math.round(progress)).padStart(2, '0');
  ctx.fillStyle = isDark ? '#22D3EE' : '#4F46E5';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(`loading ${pctStr}%`, cx, h * 0.745);

  // Sub-line "// opening your classroom"
  ctx.fillStyle = isDark ? '#CBD5E1' : '#475569';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('// opening your classroom', cx, h * 0.825);

  ctx.restore();
}

/** Instanced low-poly keyboard keys on the laptop deck */
function LaptopKeyboardKeys() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = 48; // 4 rows x 12 cols
  const geom = useMemo(() => new THREE.BoxGeometry(0.115, 0.016, 0.095), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0D1426',
        roughness: 0.45,
        metalness: 0.25,
      }),
    [],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 12; c++) {
        dummy.position.set(-0.77 + c * 0.14, 0.048, -0.34 + r * 0.13);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    return () => {
      geom.dispose();
      mat.dispose();
    };
  }, [geom, mat]);

  return <instancedMesh ref={meshRef} args={[geom, mat, count]} />;
}

/** Floating studio dust particles */
function StudioDust() {
  const pointsRef = useRef<THREE.Points>(null);
  const { geom, mat } = useMemo(() => {
    const count = 52;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const s = i + 1;
      pos[i * 3] = Math.sin(s * 12.9898) * 3.4;
      pos[i * 3 + 1] = 0.2 + ((Math.cos(s * 78.233) + 1) * 0.5) * 2.6;
      pos[i * 3 + 2] = Math.sin(s * 45.164) * 2.8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      color: '#BAE6FD',
      size: 0.036,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    return { geom: g, mat: m };
  }, []);

  useEffect(() => {
    return () => {
      geom.dispose();
      mat.dispose();
    };
  }, [geom, mat]);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const t = clock.getElapsedTime();
    pointsRef.current.rotation.y = t * 0.04;
    pointsRef.current.position.y = Math.sin(t * 0.5) * 0.08;
  });

  return <points ref={pointsRef} geometry={geom} material={mat} />;
}

/** Low-poly desk props: mug with rising steam, pencil, two books, mini plant */
function DeskProps() {
  const steamRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!steamRef.current) return;
    const t = clock.getElapsedTime();
    steamRef.current.children.forEach((child, idx) => {
      const cycle = (t * 0.45 + idx * 0.33) % 1;
      child.position.y = 0.34 + cycle * 0.38;
      child.position.x = Math.sin(t * 1.4 + idx * 2) * 0.035;
      const scale = 0.65 + cycle * 0.85;
      child.scale.setScalar(scale);
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(cycle * Math.PI) * 0.28;
    });
  });

  return (
    <group>
      {/* Ceramic Mug + Steam (Right Side) */}
      <group position={[1.55, 0, 0.36]}>
        <mesh position={[0, 0.16, 0]}>
          <cylinderGeometry args={[0.14, 0.125, 0.32, 14]} />
          <meshStandardMaterial color="#1E293B" roughness={0.35} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0.305, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.12, 14]} />
          <meshStandardMaterial color="#451A03" roughness={0.25} />
        </mesh>
        <mesh position={[0.15, 0.16, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <torusGeometry args={[0.075, 0.02, 8, 16, Math.PI]} />
          <meshStandardMaterial color="#FF6A2B" roughness={0.38} />
        </mesh>
        <group ref={steamRef}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} position={[0, 0.38 + i * 0.12, 0]}>
              <sphereGeometry args={[0.045, 8, 8]} />
              <meshBasicMaterial color="#E2E8F0" transparent opacity={0.2} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Orange Pencil (Front-Right) */}
      <group position={[1.38, 0.03, 0.82]} rotation={[0, -0.42, Math.PI / 2]}>
        <mesh>
          <cylinderGeometry args={[0.026, 0.026, 0.82, 6]} />
          <meshStandardMaterial color="#FF6A2B" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.46, 0]}>
          <coneGeometry args={[0.026, 0.11, 6]} />
          <meshStandardMaterial color="#FDE68A" roughness={0.6} />
        </mesh>
        <mesh position={[0, -0.43, 0]}>
          <cylinderGeometry args={[0.027, 0.027, 0.06, 8]} />
          <meshStandardMaterial color="#F472B6" roughness={0.5} />
        </mesh>
      </group>

      {/* Stack of Two Books (Left Side) */}
      <group position={[-1.68, 0, 0.2]}>
        <group position={[0, 0.07, 0]} rotation={[0, 0.18, 0]}>
          <RoundedBox args={[0.88, 0.14, 1.15]} radius={0.02} smoothness={2}>
            <meshStandardMaterial color="#5B21B6" roughness={0.5} />
          </RoundedBox>
          <mesh position={[0.03, 0, 0]}>
            <boxGeometry args={[0.82, 0.105, 1.09]} />
            <meshStandardMaterial color="#F1F5F9" roughness={0.85} />
          </mesh>
        </group>
        <group position={[0.04, 0.2, 0.02]} rotation={[0, -0.08, 0]}>
          <RoundedBox args={[0.78, 0.12, 1.02]} radius={0.02} smoothness={2}>
            <meshStandardMaterial color="#0E7490" roughness={0.45} />
          </RoundedBox>
          <mesh position={[0.02, 0, 0]}>
            <boxGeometry args={[0.73, 0.085, 0.96]} />
            <meshStandardMaterial color="#E2E8F0" roughness={0.85} />
          </mesh>
        </group>
      </group>

      {/* Small Low-Poly Desk Plant (Back-Right) */}
      <group position={[1.76, 0, -0.58]}>
        <mesh position={[0, 0.14, 0]}>
          <cylinderGeometry args={[0.16, 0.12, 0.28, 10]} />
          <meshStandardMaterial color="#C2410C" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.26, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.14, 10]} />
          <meshStandardMaterial color="#1E1B18" roughness={0.95} />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => {
          const angle = (i / 5) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.cos(angle) * 0.08, 0.36 + (i % 2) * 0.05, Math.sin(angle) * 0.08]}
              rotation={[0.48, -angle, 0.2]}
            >
              <coneGeometry args={[0.075, 0.26, 5]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#34D399' : '#10B981'} roughness={0.48} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}

function LaptopBootScene({
  theme = 'light',
  progressRef,
  elapsedRef,
  onSceneReady,
  onScreenPowerOn,
  onComplete,
}: {
  theme?: 'dark' | 'light';
  progressRef: React.MutableRefObject<number>;
  elapsedRef: React.MutableRefObject<number>;
  onSceneReady?: () => void;
  onScreenPowerOn?: () => void;
  onComplete: () => void;
}) {
  const isDark = theme === 'dark';
  const { camera } = useThree();
  const lidPivotRef = useRef<THREE.Group>(null);
  const screenLightRef = useRef<THREE.PointLight>(null);
  const screenMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const startedAtRef = useRef<number | null>(null);
  const readyFiredRef = useRef(false);
  const poweredOnFiredRef = useRef(false);
  const completedFiredRef = useRef(false);
  const lastDrawnPctRef = useRef(-1);
  const lastDrawnAlphaRef = useRef(-1);

  // Offscreen high-res dynamic screen canvas texture
  const { screenCanvas, screenCtx, screenTexture } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    if (ctx) {
      drawBootScreenCanvas(ctx, canvas.width, canvas.height, 0, 0, isDark);
      texture.needsUpdate = true;
    }
    return { screenCanvas: canvas, screenCtx: ctx, screenTexture: texture };
  }, [isDark]);

  // Dispose texture cleanly on unmount (R3F manages the WebGLRenderer disposal automatically)
  useEffect(() => {
    return () => {
      screenTexture.dispose();
    };
  }, [screenTexture]);

  const camPos = useMemo(() => new THREE.Vector3(), []);
  const lookTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    if (startedAtRef.current === null) {
      startedAtRef.current = clock.getElapsedTime();
    }
    if (!readyFiredRef.current) {
      readyFiredRef.current = true;
      onSceneReady?.();
    }

    const elapsed = clock.getElapsedTime() - startedAtRef.current;
    elapsedRef.current = elapsed;

    // 1) Lid Hinge Animation (0.85s -> 2.05s): full 1.2s unmistakable opening with gentle bounce
    const lidT = clamp01((elapsed - 0.85) / 1.2);
    const lidEase = lidT === 0 ? 0 : lidT >= 1 ? 1 : easeOutBackSubtle(lidT);
    const lidAngle = THREE.MathUtils.lerp(Math.PI * 0.495, -0.22, lidEase);
    if (lidPivotRef.current) {
      lidPivotRef.current.rotation.x = lidAngle;
    }

    // 2) Screen power-on glow (1.35s -> 2.05s)
    const screenPower = easeOutCubic(clamp01((elapsed - 1.35) / 0.7));
    if (screenPower > 0.25 && !poweredOnFiredRef.current) {
      poweredOnFiredRef.current = true;
      onScreenPowerOn?.();
    }

    if (screenLightRef.current) {
      screenLightRef.current.intensity = screenPower * 3.1;
    }
    if (screenMatRef.current) {
      screenMatRef.current.opacity = 0.08 + screenPower * 0.92;
    }

    // Redraw dynamic screen canvas whenever progress or opacity changes
    const roundedPct = Math.round(progressRef.current);
    const roundedAlpha = Math.round(screenPower * 20) / 20;
    if (
      screenCtx &&
      (roundedPct !== lastDrawnPctRef.current || roundedAlpha !== lastDrawnAlphaRef.current)
    ) {
      lastDrawnPctRef.current = roundedPct;
      lastDrawnAlphaRef.current = roundedAlpha;
      drawBootScreenCanvas(
        screenCtx,
        screenCanvas.width,
        screenCanvas.height,
        roundedPct,
        screenPower,
        isDark,
      );
      screenTexture.needsUpdate = true;
    }

    // 3) Camera choreography across all 5 full timeline segments (0.0s -> 5.0s)
    if (elapsed < 2.05) {
      // 0.0s - 2.05s: elevated 3/4 establishing angle watching the closed laptop open on the desk
      const t = easeInOutCubic(clamp01(elapsed / 2.05));
      camPos.set(
        THREE.MathUtils.lerp(1.55, 0.92, t),
        THREE.MathUtils.lerp(1.52, 1.24, t),
        THREE.MathUtils.lerp(3.65, 3.05, t),
      );
      lookTarget.set(0, 0.36, -0.1);
    } else if (elapsed < 3.55) {
      // 2.05s - 3.55s: smooth push toward the open glowing screen to read boot UI
      const t = easeInOutCubic(clamp01((elapsed - 2.05) / 1.5));
      camPos.set(
        THREE.MathUtils.lerp(0.92, 0, t),
        THREE.MathUtils.lerp(1.24, 0.76, t),
        THREE.MathUtils.lerp(3.05, 1.56, t),
      );
      lookTarget.set(0, THREE.MathUtils.lerp(0.36, 0.66, t), THREE.MathUtils.lerp(-0.1, -0.62, t));
    } else {
      // 3.55s - 4.55s+: dive straight into the glowing screen until it fills the viewport
      const t = easeInOutCubic(clamp01((elapsed - 3.55) / 1.0));
      camPos.set(0, THREE.MathUtils.lerp(0.76, 0.67, t), THREE.MathUtils.lerp(1.56, -0.16, t));
      lookTarget.set(0, 0.67, -0.95);
    }

    camera.position.copy(camPos);
    camera.lookAt(lookTarget);

    if (elapsed >= INTRO_3D_TOTAL_DURATION && !completedFiredRef.current) {
      completedFiredRef.current = true;
      onComplete();
    }
  });

  return (
    <>
      <color attach="background" args={[isDark ? '#070B14' : '#EEF2FA']} />
      <fog attach="fog" args={[isDark ? '#070B14' : '#EEF2FA', 5.2, 13.0]} />

      {/* Studio Lighting: daylight pearl studio in light mode, navy rim studio in dark mode */}
      <ambientLight intensity={isDark ? 0.58 : 1.05} color={isDark ? '#CBD5E1' : '#FFFFFF'} />
      <directionalLight position={[3.2, 4.8, 3.0]} intensity={isDark ? 1.55 : 1.65} color={isDark ? '#FFE4C4' : '#FFF8EE'} />
      <directionalLight position={[-3.4, 2.6, -2.2]} intensity={isDark ? 1.25 : 0.95} color={isDark ? '#22D3EE' : '#38BDF8'} />
      <pointLight position={[-2.0, 1.6, 2.0]} intensity={isDark ? 0.85 : 0.7} color={isDark ? '#8B5CF6' : '#818CF8'} distance={9} />

      {/* Faint volumetric spotlight cone over the laptop */}
      <mesh position={[0, 2.2, -0.15]}>
        <coneGeometry args={[2.1, 4.6, 24, 1, true]} />
        <meshBasicMaterial
          color={isDark ? '#8B5CF6' : '#818CF8'}
          transparent
          opacity={isDark ? 0.055 : 0.045}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Studio Desk Surface */}
      <mesh position={[0, -0.05, 0]} receiveShadow>
        <boxGeometry args={[12, 0.1, 7]} />
        <meshStandardMaterial
          color={isDark ? '#0C1428' : '#F8FAFC'}
          roughness={isDark ? 0.44 : 0.28}
          metalness={isDark ? 0.24 : 0.08}
        />
      </mesh>

      {/* Low-Poly Laptop Assembly */}
      <group position={[0, 0, 0.05]}>
        {/* Metallic Base Chassis (Brushed Silver Aluminum in light mode, Midnight Navy in dark) */}
        <RoundedBox args={[2.06, 0.075, 1.38]} radius={0.03} smoothness={3} position={[0, 0.038, 0]}>
          <meshStandardMaterial
            color={isDark ? '#243356' : '#E2E8F0'}
            roughness={isDark ? 0.28 : 0.22}
            metalness={isDark ? 0.62 : 0.52}
          />
        </RoundedBox>

        {/* Subtle luminous front lip accent so closed silhouette pops */}
        <mesh position={[0, 0.04, 0.692]}>
          <boxGeometry args={[0.38, 0.014, 0.01]} />
          <meshBasicMaterial color={isDark ? '#22D3EE' : '#4F46E5'} />
        </mesh>

        {/* Recessed Keyboard Well */}
        <mesh position={[0, 0.077, -0.12]}>
          <boxGeometry args={[1.76, 0.008, 0.68]} />
          <meshStandardMaterial color={isDark ? '#090F1E' : '#CBD5E1'} roughness={0.7} />
        </mesh>

        {/* Instanced Keyboard Keys */}
        <group position={[0, 0.036, 0.05]}>
          <LaptopKeyboardKeys />
        </group>

        {/* Glass Trackpad */}
        <mesh position={[0, 0.078, 0.41]}>
          <boxGeometry args={[0.64, 0.006, 0.36]} />
          <meshStandardMaterial
            color={isDark ? '#26375E' : '#F1F5F9'}
            roughness={0.14}
            metalness={0.32}
          />
        </mesh>

        {/* Dynamic screen glow light spilling across keyboard & desk */}
        <pointLight
          ref={screenLightRef}
          position={[0, 0.65, -0.12]}
          intensity={0}
          distance={4.0}
          color={isDark ? '#67E8F9' : '#818CF8'}
        />

        {/* Hinged Lid Pivot at Rear Edge */}
        <group ref={lidPivotRef} position={[0, 0.072, -0.66]} rotation={[Math.PI * 0.495, 0, 0]}>
          {/* Outer Metallic Lid */}
          <RoundedBox args={[2.04, 1.28, 0.05]} radius={0.025} smoothness={3} position={[0, 0.64, 0]}>
            <meshStandardMaterial
              color={isDark ? '#293A61' : '#E8EEF7'}
              roughness={isDark ? 0.26 : 0.2}
              metalness={isDark ? 0.66 : 0.48}
            />
          </RoundedBox>

          {/* Small Glowing Logo on Outer Lid (clearly visible while closed & lifting) */}
          <group position={[0, 0.64, -0.028]} rotation={[0, Math.PI, 0]}>
            <mesh>
              <circleGeometry args={[0.16, 6]} />
              <meshBasicMaterial color={isDark ? '#8B5CF6' : '#4F46E5'} />
            </mesh>
            <mesh position={[0, 0, 0.004]}>
              <circleGeometry args={[0.12, 6]} />
              <meshBasicMaterial color={isDark ? '#151E36' : '#FFFFFF'} />
            </mesh>
            <mesh position={[0, 0, 0.008]}>
              <circleGeometry args={[0.055, 16]} />
              <meshBasicMaterial color={isDark ? '#FF6A2B' : '#0284C7'} />
            </mesh>
          </group>

          {/* Inner Screen Bezel */}
          <mesh position={[0, 0.64, 0.026]}>
            <planeGeometry args={[1.94, 1.18]} />
            <meshStandardMaterial
              color={isDark ? '#050811' : '#1E293B'}
              roughness={0.18}
              metalness={0.12}
            />
          </mesh>

          {/* Live Dynamic Boot Screen Display */}
          <mesh position={[0, 0.64, 0.03]}>
            <planeGeometry args={[1.82, 1.08]} />
            <meshBasicMaterial
              ref={screenMatRef}
              map={screenTexture}
              transparent
              opacity={0.08}
              toneMapped={false}
            />
          </mesh>
        </group>
      </group>

      {/* Subtle Low-Poly Desk Props */}
      <DeskProps />
      <StudioDust />
    </>
  );
}

export default function ComputerBootIntro3D({
  theme = 'light',
  progressRef,
  elapsedRef,
  onSceneReady,
  onScreenPowerOn,
  onComplete,
  onContextLost,
}: ComputerBootIntro3DProps) {
  useRegisterHeavyWebGLStage(true);
  const [tabHidden, setTabHidden] = React.useState(
    () => typeof document !== 'undefined' && document.hidden,
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={tabHidden ? 'never' : 'always'}
      camera={{ position: [1.55, 1.52, 3.65], fov: 42, near: 0.05, far: 25 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener(
          'webglcontextlost',
          (e) => {
            e.preventDefault();
            onContextLost();
          },
          false,
        );
      }}
    >
      <SceneDisposer />
      <LaptopBootScene
        theme={theme}
        progressRef={progressRef}
        elapsedRef={elapsedRef}
        onSceneReady={onSceneReady}
        onScreenPowerOn={onScreenPowerOn}
        onComplete={onComplete}
      />
    </Canvas>
  );
}
