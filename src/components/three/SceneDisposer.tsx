import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

function disposeMaterial(material: THREE.Material) {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const value of Object.values(matRecord)) {
    if (value && typeof value === 'object' && 'isTexture' in value && (value as THREE.Texture).isTexture) {
      (value as THREE.Texture).dispose();
    }
  }
  material.dispose();
}

/**
 * Mounted inside any R3F <Canvas> to deterministically dispose geometries,
 * materials, textures, and render lists when the 3D scene unmounts.
 */
export function SceneDisposer() {
  const { scene, gl } = useThree();

  useEffect(() => {
    return () => {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
          mesh.geometry.dispose();
        }
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach(disposeMaterial);
          } else {
            disposeMaterial(mesh.material);
          }
        }
      });
      if (scene.environment && typeof scene.environment.dispose === 'function') {
        scene.environment.dispose();
      }
      if (scene.background && (scene.background as THREE.Texture).isTexture) {
        (scene.background as THREE.Texture).dispose();
      }
      gl.renderLists?.dispose?.();
    };
  }, [scene, gl]);

  return null;
}
