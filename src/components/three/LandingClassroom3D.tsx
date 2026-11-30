import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useCanvasActivity, useRegisterHeavyWebGLStage } from '../../utils/webglStageManager';
import { SceneDisposer } from './SceneDisposer';

export interface LandingClassroom3DProps {
  theme: 'dark' | 'light';
  scrollProgress: number; // 0 to 1
  introActive: boolean;
  prefersReducedMotion: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  onContextLost?: () => void;
}

const _dummy = new THREE.Object3D();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3(0, 0.7, 0);

function createBoardTexture(isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isDark ? '#0D172A' : '#1E293B';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle blueprint grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 24; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 24; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Header bar
    ctx.fillStyle = '#6366F1';
    ctx.fillRect(28, 26, 130, 6);
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(168, 26, 56, 6);

    // Graph / DP curve illustration
    ctx.strokeStyle = '#818CF8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(36, 185);
    ctx.bezierCurveTo(110, 178, 150, 88, 230, 112);
    ctx.bezierCurveTo(300, 132, 355, 62, 468, 76);
    ctx.stroke();

    // Heatmap bars on right side of board
    const barColors = ['#22C55E', '#22C55E', '#F59E0B', '#EF4444', '#22C55E', '#F59E0B'];
    const barHeights = [36, 48, 74, 108, 42, 68];
    barHeights.forEach((h, i) => {
      ctx.fillStyle = barColors[i];
      ctx.fillRect(306 + i * 28, 210 - h, 18, h);
    });

    // Schematic text lines
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.fillRect(36, 58, 170, 5);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.52)';
    ctx.fillRect(36, 74, 128, 4);
    ctx.fillRect(36, 88, 152, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSlideTexture(accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111B33';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = accent;
    ctx.fillRect(18, 18, 72, 6);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.fillRect(18, 40, 175, 5);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.fillRect(18, 56, 145, 4);
    ctx.fillRect(18, 68, 196, 4);
    ctx.fillRect(18, 80, 120, 4);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(18, 102, 220, 38);
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.fillRect(28, 118, 42, 12);
    ctx.fillRect(82, 112, 42, 18);
    ctx.fillRect(136, 108, 42, 22);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function StudioEnvironment({
  isDark,
  onContextLost,
}: {
  isDark: boolean;
  onContextLost?: () => void;
}) {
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

  useEffect(() => {
    const bgHex = isDark ? '#070C18' : '#EEF2F9';
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, isDark ? 0.042 : 0.032);
  }, [isDark, scene]);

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

/** Composite 6-part Desk Assembly anchored at bottom-center (y = 0) */
function StudentDesk({
  position,
  accentColor,
  isDark,
}: {
  position: [number, number, number];
  accentColor: string;
  isDark: boolean;
}) {
  const deskColor = isDark ? '#1E293B' : '#CBD5E1';
  const metalColor = isDark ? '#475569' : '#64748B';
  const chairColor = isDark ? '#172033' : '#94A3B8';

  return (
    <group position={position}>
      {/* Tabletop */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.28, 0.07, 0.68]} />
        <meshStandardMaterial color={deskColor} roughness={0.42} metalness={0.18} />
      </mesh>
      {/* Front modesty apron */}
      <mesh position={[0, 0.52, -0.28]}>
        <boxGeometry args={[1.18, 0.34, 0.04]} />
        <meshStandardMaterial color={chairColor} roughness={0.68} metalness={0.1} />
      </mesh>
      {/* 4 metallic legs */}
      {[
        [-0.56, 0.35, -0.26],
        [0.56, 0.35, -0.26],
        [-0.56, 0.35, 0.26],
        [0.56, 0.35, 0.26],
      ].map(([lx, ly, lz], idx) => (
        <mesh key={idx} position={[lx, ly, lz]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, 0.7, 8]} />
          <meshStandardMaterial color={metalColor} roughness={0.25} metalness={0.85} />
        </mesh>
      ))}
      {/* Student tablet resting on desk */}
      <group position={[0, 0.77, -0.02]} rotation={[-0.14, 0, 0]}>
        <mesh>
          <boxGeometry args={[0.42, 0.025, 0.28]} />
          <meshStandardMaterial color="#0F172A" roughness={0.3} metalness={0.6} />
        </mesh>
        <mesh position={[0, 0.014, 0]}>
          <planeGeometry args={[0.37, 0.23]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={0.65}
            roughness={0.2}
          />
        </mesh>
      </group>
      {/* Chair seat + backrest */}
      <group position={[0, 0, 0.48]}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <boxGeometry args={[0.52, 0.06, 0.46]} />
          <meshStandardMaterial color={chairColor} roughness={0.75} metalness={0.05} />
        </mesh>
        <mesh position={[0, 0.72, 0.2]} castShadow>
          <boxGeometry args={[0.52, 0.46, 0.06]} />
          <meshStandardMaterial color={chairColor} roughness={0.75} metalness={0.05} />
        </mesh>
        <mesh position={[0, 0.21, 0]}>
          <cylinderGeometry args={[0.035, 0.05, 0.42, 10]} />
          <meshStandardMaterial color={metalColor} roughness={0.28} metalness={0.85} />
        </mesh>
      </group>
    </group>
  );
}

function ClassroomScene({
  theme,
  scrollProgress,
  introActive,
  prefersReducedMotion,
  isSoftwareGl,
  isMobileViewport,
  onContextLost,
}: LandingClassroom3DProps) {
  const isDark = theme === 'dark';
  const pointerRef = useRef({ x: 0, y: 0 });
  const slidesGroupRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.InstancedMesh>(null);
  const { camera, invalidate } = useThree();

  const boardTexture = useMemo(() => createBoardTexture(isDark), [isDark]);
  const slideTextures = useMemo(
    () => [
      createSlideTexture('#8B5CF6'),
      createSlideTexture('#22D3EE'),
      createSlideTexture('#34D399'),
    ],
    [],
  );

  useEffect(() => {
    return () => {
      boardTexture.dispose();
      slideTextures.forEach((t) => t.dispose());
    };
  }, [boardTexture, slideTextures]);

  // Pre-seed deterministic particle positions
  const particleSeeds = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; speed: number; scale: number }> = [];
    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * Math.PI * 2 * 3;
      const radius = 3.2 + (i % 7) * 0.65;
      items.push({
        x: Math.cos(angle) * radius,
        y: 0.9 + (i % 5) * 0.75,
        z: Math.sin(angle) * radius - 0.8,
        speed: 0.35 + (i % 4) * 0.15,
        scale: 0.045 + (i % 3) * 0.018,
      });
    }
    return items;
  }, []);

  // Seed initial particle matrices + camera angle for frameloop="demand" (reduced-motion)
  useEffect(() => {
    if (particlesRef.current) {
      for (let i = 0; i < particleSeeds.length; i++) {
        const p = particleSeeds[i];
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(i * 0.4, i * 0.3, 0);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();
        particlesRef.current.setMatrixAt(i, _dummy.matrix);
      }
      particlesRef.current.instanceMatrix.needsUpdate = true;
    }
    if (prefersReducedMotion) {
      const sp = THREE.MathUtils.clamp(scrollProgress, 0, 1);
      const angle = -0.35 + sp * 1.45;
      const radius = 6.9 - sp * 1.35;
      camera.position.set(
        Math.sin(angle) * radius,
        2.55 + Math.sin(sp * Math.PI) * 1.15,
        Math.cos(angle) * radius + 0.4,
      );
      camera.lookAt(0, 1.05 - sp * 0.2, -1.2 + sp * 0.6);
      invalidate();
    }
  }, [particleSeeds, prefersReducedMotion, scrollProgress, camera, invalidate]);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [prefersReducedMotion]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const cam = state.camera;

    // Camera choreography driven by intro + scroll progress + subtle pointer parallax
    const sp = THREE.MathUtils.clamp(scrollProgress, 0, 1);
    const px = prefersReducedMotion ? 0 : pointerRef.current.x * 0.55;
    const py = prefersReducedMotion ? 0 : -pointerRef.current.y * 0.25;
    const driftX = prefersReducedMotion ? 0 : Math.sin(t * 0.25) * 0.22;
    const driftY = prefersReducedMotion ? 0 : Math.cos(t * 0.2) * 0.12;

    if (introActive && !prefersReducedMotion) {
      _targetPos.set(0.4, 3.8, 9.6);
      _targetLook.set(0, 1.3, -1.6);
    } else {
      const angle = -0.35 + sp * 1.45;
      const radius = 6.9 - sp * 1.35;
      _targetPos.set(
        Math.sin(angle) * radius + px + driftX,
        2.55 + Math.sin(sp * Math.PI) * 1.15 + py + driftY,
        Math.cos(angle) * radius + 0.4,
      );
      _targetLook.set(0, 1.05 - sp * 0.2, -1.2 + sp * 0.6);
    }

    const dampLambda = prefersReducedMotion ? 12 : 3.2;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, _targetPos.x, dampLambda, dt);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, _targetPos.y, dampLambda, dt);
    cam.position.z = THREE.MathUtils.damp(cam.position.z, _targetPos.z, dampLambda, dt);

    _currentLook.x = THREE.MathUtils.damp(_currentLook.x, _targetLook.x, dampLambda, dt);
    _currentLook.y = THREE.MathUtils.damp(_currentLook.y, _targetLook.y, dampLambda, dt);
    _currentLook.z = THREE.MathUtils.damp(_currentLook.z, _targetLook.z, dampLambda, dt);
    cam.lookAt(_currentLook);

    // Floating slide cards gentle motion & scroll spread
    if (slidesGroupRef.current) {
      slidesGroupRef.current.children.forEach((child, idx) => {
        const baseY = 2.05 + idx * 0.24;
        const bob = prefersReducedMotion ? 0 : Math.sin(t * 0.9 + idx * 1.9) * 0.12;
        child.position.y = baseY + bob + sp * (idx - 1) * 0.35;
        child.rotation.y = (idx - 1) * 0.32 + sp * 0.45;
      });
    }

    // Update instanced particles without allocating inside render loop
    if (particlesRef.current) {
      for (let i = 0; i < particleSeeds.length; i++) {
        const p = particleSeeds[i];
        const yOffset = prefersReducedMotion ? 0 : Math.sin(t * p.speed + i) * 0.18;
        _dummy.position.set(p.x, p.y + yOffset, p.z);
        _dummy.rotation.set(t * 0.3 + i, t * 0.25 + i, 0);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();
        particlesRef.current.setMatrixAt(i, _dummy.matrix);
      }
      particlesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const deskPositions: Array<{ pos: [number, number, number]; accent: string }> = [
    { pos: [-2.15, 0, 0.25], accent: '#8B5CF6' },
    { pos: [0, 0, 0.25], accent: '#22D3EE' },
    { pos: [2.15, 0, 0.25], accent: '#34D399' },
    { pos: [-2.15, 0, 2.15], accent: '#34D399' },
    { pos: [0, 0, 2.15], accent: '#8B5CF6' },
    { pos: [2.15, 0, 2.15], accent: '#22D3EE' },
  ];

  const useSimpleGlass = isSoftwareGl || isMobileViewport;

  return (
    <>
      <StudioEnvironment isDark={isDark} onContextLost={onContextLost} />
      <DemandInvalidator deps={[isDark, scrollProgress, introActive, prefersReducedMotion]} />

      {/* Warm/cool 3-point studio lighting */}
      <hemisphereLight args={[isDark ? '#818CF8' : '#E0E7FF', isDark ? '#0F172A' : '#CBD5E1', 0.85]} />
      <directionalLight
        position={[5.5, 8.5, 5.5]}
        intensity={1.5}
        color="#FFF7ED"
        castShadow={!isSoftwareGl}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-6, 4, -5]} intensity={0.75} color="#38BDF8" />

      {/* Grounded architectural classroom dais platform */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, -0.1, 0.3]} receiveShadow>
          <boxGeometry args={[8.8, 0.2, 7.6]} />
          <meshStandardMaterial
            color={isDark ? '#0E1729' : '#E2E8F0'}
            roughness={0.82}
            metalness={0.08}
          />
        </mesh>
        {/* Subtle inset perimeter trim */}
        <mesh position={[0, 0.005, 0.3]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[4.1, 4.16, 48]} />
          <meshStandardMaterial
            color="#6366F1"
            emissive="#6366F1"
            emissiveIntensity={0.4}
            roughness={0.4}
            polygonOffset
            polygonOffsetFactor={-1}
          />
        </mesh>
      </group>

      {/* Composite Lecture Board & Teacher Podium */}
      <group position={[0, 0, -2.55]}>
        {/* Board backing frame */}
        <mesh position={[0, 1.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 2.25, 0.12]} />
          <meshStandardMaterial color={isDark ? '#1E293B' : '#334155'} roughness={0.35} metalness={0.55} />
        </mesh>
        {/* Illuminated interactive lecture display */}
        <mesh position={[0, 1.85, 0.068]}>
          <planeGeometry args={[4.12, 1.98]} />
          <meshStandardMaterial
            map={boardTexture}
            emissiveMap={boardTexture}
            emissive="#FFFFFF"
            emissiveIntensity={0.38}
            roughness={0.2}
          />
        </mesh>
        {/* Support stanchions */}
        {[-1.7, 1.7].map((sx, idx) => (
          <mesh key={idx} position={[sx, 0.45, 0]}>
            <boxGeometry args={[0.14, 0.9, 0.22]} />
            <meshStandardMaterial color="#475569" roughness={0.3} metalness={0.8} />
          </mesh>
        ))}
        {/* Teacher podium to the right */}
        <group position={[2.65, 0, 0.65]}>
          <mesh position={[0, 0.52, 0]} castShadow>
            <boxGeometry args={[0.78, 1.04, 0.56]} />
            <meshStandardMaterial color={isDark ? '#1E293B' : '#CBD5E1'} roughness={0.45} metalness={0.2} />
          </mesh>
          <mesh position={[0, 1.07, 0.02]} rotation={[0.18, 0, 0]}>
            <boxGeometry args={[0.88, 0.06, 0.62]} />
            <meshStandardMaterial color="#6366F1" roughness={0.35} metalness={0.35} />
          </mesh>
        </group>
      </group>

      {/* Composite Student Desks */}
      {deskPositions.map((desk, i) => (
        <StudentDesk key={i} position={desk.pos} accentColor={desk.accent} isDark={isDark} />
      ))}

      {/* Floating Glass Slide Cards */}
      <group ref={slidesGroupRef}>
        {[
          { x: -3.25, z: -0.95, color: '#8B5CF6', tex: slideTextures[0] },
          { x: 3.3, z: -0.4, color: '#22D3EE', tex: slideTextures[1] },
          { x: -2.8, z: 2.35, color: '#34D399', tex: slideTextures[2] },
        ].map((card, i) => (
          <group key={i} position={[card.x, 2.1 + i * 0.25, card.z]}>
            <mesh>
              <boxGeometry args={[1.55, 0.98, 0.05]} />
              <meshPhysicalMaterial
                color={isDark ? '#1E293B' : '#FFFFFF'}
                roughness={0.14}
                metalness={0.08}
                transmission={useSimpleGlass ? 0 : 0.55}
                transparent
                opacity={useSimpleGlass ? 0.78 : 0.92}
                thickness={0.4}
                ior={1.45}
              />
            </mesh>
            <mesh position={[0, 0, 0.032]}>
              <planeGeometry args={[1.38, 0.84]} />
              <meshStandardMaterial
                map={card.tex}
                emissiveMap={card.tex}
                emissive={card.color}
                emissiveIntensity={0.28}
                roughness={0.25}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Instanced Floating Knowledge Particles */}
      <instancedMesh ref={particlesRef} args={[undefined, undefined, particleSeeds.length]} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color="#818CF8"
          emissive="#22D3EE"
          emissiveIntensity={0.65}
          roughness={0.25}
          metalness={0.4}
        />
      </instancedMesh>
    </>
  );
}

export default function LandingClassroom3D(props: LandingClassroom3DProps) {
  const { isSoftwareGl, isMobileViewport, prefersReducedMotion, onContextLost } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  useRegisterHeavyWebGLStage(true);
  const { isActive } = useCanvasActivity(containerRef);
  const maxDpr = isSoftwareGl ? 1 : isMobileViewport ? 1.5 : 2;
  const frameloop = !isActive ? 'never' : prefersReducedMotion ? 'demand' : 'always';

  return (
    <div ref={containerRef} className="h-full w-full">
      <Canvas
        shadows={!isSoftwareGl}
        dpr={[1, maxDpr]}
        frameloop={frameloop}
        camera={{ position: [0.4, 3.8, 9.6], fov: 44, near: 0.1, far: 80 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <SceneDisposer />
        <ClassroomScene
          theme={props.theme}
          scrollProgress={props.scrollProgress}
          introActive={props.introActive}
          prefersReducedMotion={prefersReducedMotion}
          isSoftwareGl={isSoftwareGl}
          isMobileViewport={isMobileViewport}
          onContextLost={onContextLost}
        />
      </Canvas>
    </div>
  );
}
