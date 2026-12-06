import * as THREE from 'three';
import { CAPE_INDICES, CAPE_POSITIONS, CAPE_UV } from './KayCapeData';

/** KayKit's CC0 cape mesh, fitted at the shoulders and given lightweight cloth motion. */
export class FlowingCape {
  readonly mesh: THREE.Mesh;
  private readonly positions: THREE.BufferAttribute;
  private time = 0;
  private speed = 0;
  private turn = 0;
  private readonly width: number;
  private readonly length: number;
  private readonly split: number;

  constructor(material: THREE.Material, options: { width: number; length: number; split?: number }) {
    this.width = options.width;
    this.length = options.length;
    this.split = options.split ?? 0;
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(CAPE_POSITIONS.length), 3);
    this.positions.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(CAPE_UV, 2));
    geometry.setIndex([...CAPE_INDICES]);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'flowing-cape-surface';
    this.mesh.userData.rigOwnedGeometry = true;
    this.mesh.userData.dynamicPoseGeometry = true;
    this.mesh.userData.sourceAsset = 'KayKit Adventurers cape CC0';
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.update(0, 0);
  }

  update(dt: number, speed: number, turn = 0): void {
    const step = Math.max(0, Math.min(.05, dt));
    this.time += step;
    this.speed += (THREE.MathUtils.clamp(speed, 0, 1) - this.speed) * (1 - Math.exp(-4 * step));
    this.turn += (THREE.MathUtils.clamp(turn, -.14, .14) - this.turn) * (1 - Math.exp(-5 * step));
    for (let i=0; i<this.positions.count; i++) {
      const x=CAPE_POSITIONS[i*3], y=CAPE_POSITIONS[i*3+1], z=CAPE_POSITIONS[i*3+2];
      const v=THREE.MathUtils.clamp((.0201-y)/1.141945, 0, 1);
      // The shoulder row remains fixed; the hem lags behind while moving/turning.
      const flutter = Math.max(0, (v-.04)/.96) ** 2;
      const wave = Math.sin(this.time*2.5-v*7+x*6)*.022 + Math.sin(this.time*3.8-v*11-x*9)*.012;
      const sway = this.turn*flutter + Math.sin(this.time*1.45-v*2.8)*.035*flutter;
      const hem = this.split * Math.max(0,1-Math.abs(x)*6) * Math.pow(v,8);
      this.positions.setXYZ(i, x*this.width/.970757*(1+.06*this.speed*v)+sway,
        -v*this.length+hem+wave*.3*flutter,
        (z+.115)*.72 - .18*this.speed*flutter-wave*flutter);
    }
    this.positions.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  attachEmblem(emblem: THREE.Object3D): void {
    const v=.29, flutter=((v-.04)/.96)**2;
    emblem.position.set(this.turn*flutter + Math.sin(this.time*1.45-v*2.8)*.035*flutter,
      -v*this.length, -.24 - .18*this.speed*flutter);
    emblem.rotation.x = 0;
  }
}
