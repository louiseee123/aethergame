import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type NatureKind = 'Grass' | 'Grass_Short' | 'Bush_1' | 'Rock_1' | 'CommonTree_2' | 'PineTree_1' | 'CommonTree_Dead_1';
const cache = new Map<NatureKind, Promise<THREE.Group>>();
function load(kind: NatureKind): Promise<THREE.Group> {
  let promise = cache.get(kind);
  if (!promise) {
    promise = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/quaternius-nature/${kind}.glb`).then(g => g.scene);
    cache.set(kind, promise);
    promise.catch(() => { if (cache.get(kind) === promise) cache.delete(kind); });
  }
  return promise;
}
/** Swap only the visual geometry of an existing scatter, retaining instance transforms,
 * culling, wind shader and the original collision. A failed or late load leaves the fallback intact. */
export function replaceNatureVisual(mesh: THREE.InstancedMesh, kind: NatureKind, height: number, neutral = false): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  void load(kind).then(scene => {
    if (!mesh.parent || !mesh.parent.parent) return;
    scene.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    scene.traverse(node => {
      const source = node as THREE.Mesh;
      if (!source.isMesh || Array.isArray(source.material)) return;
      const geometry = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry.clone();
      geometry.applyMatrix4(source.matrixWorld);
      // Bake every primitive's material colour (trunks and foliage are separate glTF primitives).
      for (const key of Object.keys(geometry.attributes)) if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      const material = source.material as THREE.MeshStandardMaterial;
      const color = neutral ? new THREE.Color(0xffffff) : material.color?.clone().multiplyScalar(kind === 'Rock_1' ? 1.35 : kind.startsWith('Grass') || kind === 'Bush_1' ? 2 : 1) ?? new THREE.Color(0xffffff);
      const colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) { colors[i] = color.r; colors[i + 1] = color.g; colors[i + 2] = color.b; }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.clearGroups(); parts.push(geometry);
    });
    if (!parts.length) return;
    const geom = mergeGeometries(parts); parts.forEach(p => p.dispose());
    if (!geom) return;
    geom.computeBoundingBox();
    const box = geom.boundingBox;
    if (!box || box.isEmpty() || box.max.y - box.min.y < .001) { geom.dispose(); return; }
    const k = height / (box.max.y - box.min.y);
    geom.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    geom.scale(k, k, k);
    const fallback = mesh.geometry;
    mesh.geometry = geom;
    fallback.dispose();
    mesh.name = `quaternius-nature-${kind}`;
    mesh.computeBoundingSphere();
  }).catch(error => console.warn(`Could not load nature model ${kind}.`, error));
}
