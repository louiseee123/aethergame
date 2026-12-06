import * as THREE from 'three';

/** Sharper authored texture maps at oblique angles; WebGL clamps to the device limit.
 * Shared GLTF textures remain shared, mipmapping and the artist's color spaces are untouched. */
export function improveModelTextures(root: THREE.Object3D): void {
  const seen = new Set<THREE.Texture>();
  root.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        if (!(value instanceof THREE.Texture) || seen.has(value)) continue;
        seen.add(value);
        if (value.anisotropy < 8) { value.anisotropy = 8; value.needsUpdate = true; }
      }
    }
  });
}
