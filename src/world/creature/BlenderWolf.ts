import * as THREE from 'three';
import source from '../../assets/models/wolf-sculpt.json?raw';

type Part = { positions: number[]; indices: number[] };
const data = JSON.parse(source) as Record<'body' | 'head' | 'muzzle', Part>;
const geometry = new Map<string, THREE.BufferGeometry>();
/** A fresh copy: each wolf receives its own fur colors and can be disposed independently. */
export function blenderWolf(part: 'body' | 'head' | 'muzzle'): THREE.BufferGeometry {
  let template = geometry.get(part);
  if (!template) {
    const p = data[part];
    template = new THREE.BufferGeometry();
    template.setAttribute('position', new THREE.Float32BufferAttribute(p.positions, 3));
    template.setIndex(p.indices);
    template.computeVertexNormals();
    geometry.set(part, template);
  }
  return template.clone();
}
