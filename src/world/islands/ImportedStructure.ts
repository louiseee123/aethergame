import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type DungeonPiece = 'banner_patternA_red' | 'banner_shield_brown' | 'pillar_decorated' | 'wall_broken';
const cache = new Map<DungeonPiece, Promise<THREE.Group>>();
function loadPiece(kind: DungeonPiece): Promise<THREE.Group> {
  let promise = cache.get(kind);
  if (!promise) {
    promise = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/kaykit-dungeon/${kind}.gltf.glb`).then(g => g.scene);
    cache.set(kind,promise); promise.catch(() => { if (cache.get(kind) === promise) cache.delete(kind); });
  }
  return promise;
}
/** Place a small visual accent on existing solid geometry; does not introduce a new invisible collider. */
export function addDungeonPiece(parent: THREE.Group, kind: DungeonPiece, x: number, y: number, z: number, height: number, yaw = 0,
  loader: (kind: DungeonPiece) => Promise<THREE.Group> = loadPiece): THREE.Group {
  const anchor = new THREE.Group(); anchor.name = `dungeon-detail-${kind}`; anchor.position.set(x,y,z); anchor.rotation.y=yaw; parent.add(anchor);
  if (loader === loadPiece && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return anchor;
  void loader(kind).then(template => {
    if (!anchor.parent || !parent.parent) return;
    const model = template.clone(true); model.name = 'kaykit-dungeon-model';
    model.traverse(node => { const mesh=node as THREE.Mesh; if(!mesh.isMesh) return; mesh.geometry=mesh.geometry.clone();
      mesh.material=Array.isArray(mesh.material)?mesh.material.map(m=>m.clone()):mesh.material.clone(); mesh.castShadow=true; mesh.receiveShadow=true; });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), size=box.getSize(new THREE.Vector3());
    if (box.isEmpty() || size.y < .001) { model.traverse(node => { const m=node as THREE.Mesh; if(m.isMesh){m.geometry.dispose(); if(Array.isArray(m.material))m.material.forEach(v=>v.dispose());else m.material.dispose();} }); return; }
    const scale = height / size.y;
    model.scale.setScalar(scale); model.position.set(-(box.min.x+box.max.x)*.5*scale,-box.min.y*scale,-(box.min.z+box.max.z)*.5*scale);
    anchor.add(model);
  }).catch(error => console.warn(`Could not load dungeon detail ${kind}.`,error));
  return anchor;
}
