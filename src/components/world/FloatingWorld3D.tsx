import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ThemeMode } from '../../context/PreferencesContext';
import { SceneDisposer } from '../three/SceneDisposer';

export type FloatingWorldVariant = 'workspace' | 'landing';

interface InstanceSeed {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  speed: number;
  phase: number;
  amp: number;
  color: string;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildSeeds(
  count: number,
  seedOffset: number,
  palette: string[],
  scaleRange: [number, number],
  zRange: [number, number],
  spreadX = 15,
  spreadY = 9,
): InstanceSeed[] {
  const rand = seededRandom(1337 + seedOffset * 97);
  const items: InstanceSeed[] = [];
  for (let i = 0; i < count; i++) {
    // Push objects slightly toward screen edges in workspace mode so center copy stays calm
    let x = (rand() * 2 - 1) * spreadX;
    const y = (rand() * 2 - 1) * spreadY;
    if (Math.abs(x) < 3.4 && Math.abs(y) < 2.6) {
      x += x >= 0 ? 4.2 : -4.2;
    }
    const z = zRange[0] + rand() * (zRange[1] - zRange[0]);
    const scale = scaleRange[0] + rand() * (scaleRange[1] - scaleRange[0]);
    items.push({
      x,
      y,
      z,
      scale,
      rotX: rand() * Math.PI * 2,
      rotY: rand() * Math.PI * 2,
      rotZ: (rand() - 0.5) * 1.1,
      speed: 0.25 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
      amp: 0.22 + rand() * 0.34,
      color: palette[i % palette.length],
    });
  }
  return items;
}

/** Custom folded low-poly paper plane geometry */
function createPaperPlaneGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    // Left wing
    0, 0, 0.9, -0.78, 0.08, -0.65, -0.1, 0.04, -0.42,
    // Right wing
    0, 0, 0.9, 0.1, 0.04, -0.42, 0.78, 0.08, -0.65,
    // Left keel
    0, 0, 0.9, -0.1, 0.04, -0.42, 0, -0.24, -0.48,
    // Right keel
    0, 0, 0.9, 0, -0.24, -0.48, 0.1, 0.04, -0.42,
  ]);
  geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geom.computeVertexNormals();
  return geom;
}

function InstancedFloatingGroup({
  seeds,
  geometry,
  materialProps,
  spinScale = 0.22,
}: {
  seeds: InstanceSeed[];
  geometry: THREE.BufferGeometry;
  materialProps: {
    roughness?: number;
    metalness?: number;
    transparent?: boolean;
    opacity?: number;
    emissiveIntensity?: number;
    side?: THREE.Side;
  };
  spinScale?: number;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    seeds.forEach((s, i) => {
      colorObj.set(s.color);
      mesh.setColorAt(i, colorObj);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [seeds, colorObj]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const bob = Math.sin(t * s.speed + s.phase) * s.amp;
      const sway = Math.cos(t * s.speed * 0.65 + s.phase) * (s.amp * 0.45);
      dummy.position.set(s.x + sway, s.y + bob, s.z);
      dummy.rotation.set(
        s.rotX + Math.sin(t * s.speed * 0.5 + s.phase) * spinScale,
        s.rotY + t * s.speed * spinScale * 0.6,
        s.rotZ + Math.cos(t * s.speed * 0.4 + s.phase) * (spinScale * 0.6),
      );
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, seeds.length]} frustumCulled={false}>
      <meshStandardMaterial
        roughness={materialProps.roughness ?? 0.32}
        metalness={materialProps.metalness ?? 0.12}
        transparent={materialProps.transparent ?? true}
        opacity={materialProps.opacity ?? 0.68}
        side={materialProps.side ?? THREE.FrontSide}
      />
    </instancedMesh>
  );
}

function ChalkDustField({ count, isDark }: { count: number; isDark: boolean }) {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, colors } = useMemo(() => {
    const rand = seededRandom(8842);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#8B5CF6'),
      new THREE.Color('#22D3EE'),
      new THREE.Color('#FF6A2B'),
      new THREE.Color('#34D399'),
      new THREE.Color('#E2E8F0'),
    ];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() * 2 - 1) * 18;
      pos[i * 3 + 1] = (rand() * 2 - 1) * 11;
      pos[i * 3 + 2] = -12 + rand() * 14;
      const c = palette[i % palette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    return { positions: pos, colors: col };
  }, [count]);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const t = clock.getElapsedTime();
    pointsRef.current.rotation.y = t * 0.014;
    pointsRef.current.position.y = Math.sin(t * 0.2) * 0.35;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={isDark ? 0.075 : 0.06}
        vertexColors
        transparent
        opacity={isDark ? 0.55 : 0.34}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
}

function LandingGlassSlides({ isDark }: { isDark: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const slides = useMemo(
    () => [
      { pos: [-7.4, 2.2, -3.2] as [number, number, number], rot: [0.1, 0.34, -0.06] as [number, number, number], accent: '#8B5CF6' },
      { pos: [7.6, -1.5, -2.8] as [number, number, number], rot: [-0.08, -0.32, 0.05] as [number, number, number], accent: '#22D3EE' },
      { pos: [-6.6, -3.1, -5.2] as [number, number, number], rot: [0.06, 0.24, 0.08] as [number, number, number], accent: '#FF6A2B' },
      { pos: [6.5, 3.0, -5.6] as [number, number, number], rot: [-0.05, -0.22, -0.07] as [number, number, number], accent: '#34D399' },
    ],
    [],
  );

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    groupRef.current.children.forEach((child, idx) => {
      child.position.y = slides[idx].pos[1] + Math.sin(t * 0.48 + idx * 1.7) * 0.32;
      child.rotation.z = slides[idx].rot[2] + Math.cos(t * 0.35 + idx) * 0.035;
    });
  });

  return (
    <group ref={groupRef}>
      {slides.map((s, idx) => (
        <group key={idx} position={s.pos} rotation={s.rot}>
          <mesh>
            <boxGeometry args={[2.35, 1.48, 0.06]} />
            <meshPhysicalMaterial
              color={isDark ? '#182442' : '#FFFFFF'}
              roughness={0.22}
              metalness={0.08}
              transparent
              opacity={isDark ? 0.32 : 0.45}
            />
          </mesh>
          <mesh position={[-0.78, 0.44, 0.045]}>
            <boxGeometry args={[0.52, 0.14, 0.02]} />
            <meshStandardMaterial
              color={s.accent}
              emissive={s.accent}
              emissiveIntensity={0.65}
              transparent
              opacity={0.78}
            />
          </mesh>
          <mesh position={[0, -0.08, 0.045]}>
            <boxGeometry args={[1.82, 0.1, 0.02]} />
            <meshStandardMaterial color="#CBD5E1" transparent opacity={0.35} />
          </mesh>
          <mesh position={[-0.25, -0.32, 0.045]}>
            <boxGeometry args={[1.32, 0.1, 0.02]} />
            <meshStandardMaterial color="#94A3B8" transparent opacity={0.26} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function FloatingWorldScene({
  theme,
  variant,
}: {
  theme: ThemeMode;
  variant: FloatingWorldVariant;
}) {
  const isDark = theme === 'dark';
  const { camera } = useThree();
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pointerRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.y = -(e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useFrame(() => {
    const parallaxScale = variant === 'landing' ? 0.72 : 0.42;
    const tx = pointerRef.current.x * parallaxScale;
    const ty = pointerRef.current.y * (parallaxScale * 0.65);
    camera.position.x += (tx - camera.position.x) * 0.035;
    camera.position.y += (ty - camera.position.y) * 0.035;
    camera.lookAt(0, 0, -4);
  });

  const geometries = useMemo(() => {
    const plane = createPaperPlaneGeometry();
    const book = new THREE.BoxGeometry(0.82, 1.05, 0.18);
    const pencil = new THREE.CylinderGeometry(0.08, 0.08, 1.28, 6);
    const capTop = new THREE.BoxGeometry(0.88, 0.09, 0.88);
    const star = new THREE.OctahedronGeometry(0.32, 0);
    const bulb = new THREE.SphereGeometry(0.28, 16, 16);
    const bubble = new THREE.IcosahedronGeometry(0.34, 2);
    return { plane, book, pencil, capTop, star, bulb, bubble };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  const isLanding = variant === 'landing';
  const baseOpacity = isDark ? (isLanding ? 0.64 : 0.44) : isLanding ? 0.55 : 0.36;

  // Total ~26 instanced academic objects across 3 depth layers
  const planeSeeds = useMemo(
    () => buildSeeds(4, 1, ['#E2E8F0', '#22D3EE', '#A78BFA', '#FF6A2B'], [0.46, 0.72], [-8, -1.8]),
    [],
  );
  const bookSeeds = useMemo(
    () => buildSeeds(4, 2, ['#8B5CF6', '#22D3EE', '#FF6A2B', '#34D399'], [0.42, 0.62], [-9.5, -2.5]),
    [],
  );
  const pencilSeeds = useMemo(
    () => buildSeeds(4, 3, ['#FF6A2B', '#F59E0B', '#22D3EE', '#A78BFA'], [0.45, 0.68], [-9, -2.8]),
    [],
  );
  const capSeeds = useMemo(
    () => buildSeeds(3, 4, ['#8B5CF6', '#38BDF8', '#6366F1'], [0.46, 0.66], [-10, -3.5]),
    [],
  );
  const starSeeds = useMemo(
    () => buildSeeds(5, 5, ['#F59E0B', '#FF6A2B', '#22D3EE', '#A78BFA', '#34D399'], [0.35, 0.6], [-11, -2]),
    [],
  );
  const bulbSeeds = useMemo(
    () => buildSeeds(3, 6, ['#FF6A2B', '#22D3EE', '#34D399'], [0.42, 0.64], [-8.5, -2.2]),
    [],
  );
  const bubbleSeeds = useMemo(
    () => buildSeeds(4, 7, ['#22D3EE', '#8B5CF6', '#34D399', '#F4F7FC'], [0.48, 0.85], [-10.5, -2.5]),
    [],
  );

  const fogColor = isDark ? '#070B14' : '#F6F7FB';

  return (
    <>
      <fog attach="fog" args={[fogColor, 6, 22]} />
      <ambientLight intensity={isDark ? 0.62 : 0.9} />
      <directionalLight position={[6, 8, 5]} intensity={1.15} color="#DDD6FE" />
      <directionalLight position={[-7, -4, 3]} intensity={0.7} color="#22D3EE" />
      <pointLight position={[4, -3, -1]} intensity={1.2} distance={16} color="#FF6A2B" />

      <InstancedFloatingGroup
        seeds={planeSeeds}
        geometry={geometries.plane}
        materialProps={{ roughness: 0.25, opacity: baseOpacity + 0.08, side: THREE.DoubleSide }}
        spinScale={0.28}
      />
      <InstancedFloatingGroup
        seeds={bookSeeds}
        geometry={geometries.book}
        materialProps={{ roughness: 0.35, opacity: baseOpacity }}
        spinScale={0.18}
      />
      <InstancedFloatingGroup
        seeds={pencilSeeds}
        geometry={geometries.pencil}
        materialProps={{ roughness: 0.3, opacity: baseOpacity }}
        spinScale={0.24}
      />
      <InstancedFloatingGroup
        seeds={capSeeds}
        geometry={geometries.capTop}
        materialProps={{ roughness: 0.28, opacity: baseOpacity }}
        spinScale={0.2}
      />
      <InstancedFloatingGroup
        seeds={starSeeds}
        geometry={geometries.star}
        materialProps={{ roughness: 0.2, metalness: 0.35, opacity: baseOpacity + 0.1 }}
        spinScale={0.42}
      />
      <InstancedFloatingGroup
        seeds={bulbSeeds}
        geometry={geometries.bulb}
        materialProps={{ roughness: 0.18, opacity: baseOpacity + 0.06 }}
        spinScale={0.14}
      />
      <InstancedFloatingGroup
        seeds={bubbleSeeds}
        geometry={geometries.bubble}
        materialProps={{ roughness: 0.1, metalness: 0.05, opacity: baseOpacity * 0.42 }}
        spinScale={0.12}
      />

      <ChalkDustField count={isLanding ? 90 : 55} isDark={isDark} />
      {isLanding && <LandingGlassSlides isDark={isDark} />}
    </>
  );
}

export default function FloatingWorld3D({
  theme,
  variant,
  onContextLost,
}: {
  theme: ThemeMode;
  variant: FloatingWorldVariant;
  onContextLost: () => void;
}) {
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  );

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={tabHidden ? 'never' : 'always'}
      camera={{ position: [0, 0, 7.2], fov: 46, near: 0.5, far: 30 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      style={{ pointerEvents: 'none', width: '100%', height: '100%' }}
      onCreated={({ gl }) => {
        const handleLost = (e: Event) => {
          e.preventDefault();
          onContextLost();
        };
        gl.domElement.addEventListener('webglcontextlost', handleLost, false);
      }}
    >
      <SceneDisposer />
      <FloatingWorldScene theme={theme} variant={variant} />
    </Canvas>
  );
}
