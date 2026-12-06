import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

type PolyforkProp = 'barn' | 'blacksmith' | 'bread-oven' | 'bush' | 'cart' | 'chicken' | 'crate' | 'anvil'
  | 'wall-corner' | 'wall-door' | 'wall-straight' | 'wall-window' | 'watchtower' | 'watermill'
  | 'water-trough' | 'well' | 'wheat-plant' | 'wheelbarrow' | 'windmill' | 'chapel' | 'dirt-terrain-blob';
type VillageProp = 'Well' | 'MarketStand' | 'Apple' | 'Fountain' | 'Anvil' | 'Arch' | PolyforkProp;
const polyfork = new Set<VillageProp>(['barn','blacksmith','bread-oven','bush','cart','chicken','crate','anvil',
  'wall-corner','wall-door','wall-straight','wall-window','watchtower','watermill','water-trough','well',
  'wheat-plant','wheelbarrow','windmill','chapel','dirt-terrain-blob']);
const cache = new Map<VillageProp, Promise<THREE.Group>>();
function load(kind: VillageProp): Promise<THREE.Group> {
  let p=cache.get(kind);
  if (!p) { p=new GLTFLoader().loadAsync(polyfork.has(kind) ? `${import.meta.env.BASE_URL}assets/polyfork-village/${kind}.glb` : kind === 'Arch' ? `${import.meta.env.BASE_URL}assets/world-gate/arch.glb` : `${import.meta.env.BASE_URL}assets/village-props/${kind}.glb`).then(g=>g.scene); cache.set(kind,p); p.catch(()=>{if(cache.get(kind)===p)cache.delete(kind)}); }
  return p;
}
/** Each prop owns its visual group; collision and fallback stay independent of async loading. */
export function addVillageProp(parent: THREE.Group, fallback: THREE.Group | null, kind: VillageProp,
  pos: [number,number,number], width: number, yaw=0, onReady?: (root: THREE.Group)=>void): THREE.Group {
  const root=new THREE.Group(); root.name=`village-prop-${kind}`;root.position.set(...pos);root.rotation.y=yaw;parent.add(root);
  if(typeof window==='undefined'||typeof window.fetch!=='function')return root;
  void load(kind).then(template=>{
    // Discard late loads when an island or studio selection has been removed.
    let ancestor: THREE.Object3D | null = root;
    while (ancestor && !(ancestor as THREE.Scene).isScene) ancestor=ancestor.parent;
    if (!ancestor) return;
    const model=cloneSkeleton(template) as THREE.Group;model.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(model), size=box.getSize(new THREE.Vector3());
    if(box.isEmpty()||!Number.isFinite(size.x)||size.x<.001)return;
    const scale=width/Math.max(size.x,size.z);model.scale.setScalar(scale);
    model.position.set(-(box.min.x+box.max.x)*.5*scale,-box.min.y*scale,-(box.min.z+box.max.z)*.5*scale);
    model.name=`imported-village-${kind}`;model.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh){m.geometry=m.geometry.clone();m.material=Array.isArray(m.material)?m.material.map(mat=>mat.clone()):m.material.clone();m.castShadow=true;m.receiveShadow=true;}});
    root.add(model); if(fallback)fallback.visible=false;onReady?.(root);
  }).catch(e=>console.warn(`Could not load village ${kind}; retaining fallback.`,e));
  return root;
}
