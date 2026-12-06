import * as THREE from 'three';
import { replaceNatureVisual } from './NatureAssets';
import type { BiomeEnv } from './Biomes';

// Short foreground detail complements each island's larger, scattered plants without adding colliders.
// Positions are anchored to world cells, so the same patch returns when the player walks back.
const STYLES = [
  { colors: [0x547d3c, 0x7aa052, 0x99b665], chance: .85, height: .55 },
  { colors: [0x987849, 0xb99a59, 0xd2b97a], chance: .5, height: .36 },
  { colors: [0x849b9c, 0xb2c5c1, 0xd3dfdd], chance: .32, height: .26 },
  { colors: [0x3a3532, 0x5b4840, 0x786052], chance: .35, height: .26 },
  { colors: [0x42714e, 0x628e58, 0x89aa68], chance: .8, height: .5 },
  { colors: [0x6a5990, 0x8675b4, 0xa398c2], chance: .6, height: .42 },
  { colors: [0x5f8a55, 0x8ba765, 0xaaa77e], chance: .8, height: .48 },
  { colors: [0x4b8882, 0x6da5a1, 0x97c1b1], chance: .55, height: .42 },
  { colors: [0x8d9f57, 0xabbc71, 0xc9c989], chance: .65, height: .42 },
  { colors: [0x5d5186, 0x7774a5, 0x76a4aa], chance: .48, height: .34 },
] as const;
const CELL = 2.2;
const HALF = 12;
const CAP = (HALF * 2 + 1) ** 2;
const RADIUS = 25;

function hash(x: number, z: number, salt: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/** One instanced draw call; patches rebuild only after the focus moves to a new grid cell. */
export class GroundCover {
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(private readonly env: BiomeEnv) {
    const pos: number[] = [], colors: number[] = [];
    // Three intersecting tapered leaves; darker roots and light-catching tips.
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3, dx = Math.cos(a) * .2, dz = Math.sin(a) * .2;
      pos.push(-dx, 0, -dz, dx, 0, dz, dx * .32, 1, dz * .32);
      colors.push(.56, .56, .56, .7, .7, .7, 1, 1, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCoverTime = env.timeU;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uCoverTime;\nvarying vec3 vCoverWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat coverPhase = instanceMatrix[3].x * 0.23 + instanceMatrix[3].z * 0.31;\ntransformed.x += sin(uCoverTime * 1.35 + coverPhase) * position.y * 0.10;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCoverWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCoverWorld;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(17.0, 25.0, distance(cameraPosition.xz, vCoverWorld.xz));');
    };
    mat.customProgramCacheKey = () => 'foreground-cover-v1';
    this.mesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.mesh.name = 'biome-ground-cover';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    env.group.add(this.mesh);
    if (env.island === 0 || env.island === 4 || env.island === 6) replaceNatureVisual(this.mesh, 'Grass_Short', 1, true);
  }

  public update(focus?: THREE.Vector3): void {
    if (!focus) return;
    const gx = Math.floor(focus.x / CELL), gz = Math.floor(focus.z / CELL);
    if (gx === this.lastX && gz === this.lastZ) return;
    this.lastX = gx; this.lastZ = gz;
    const style = STYLES[Math.min(STYLES.length - 1, this.env.island)];
    let count = 0;
    for (let iz = -HALF; iz <= HALF; iz++) for (let ix = -HALF; ix <= HALF; ix++) {
      const cx = gx + ix, cz = gz + iz;
      if (hash(cx, cz, 1) > style.chance) continue;
      const x = (cx + .12 + hash(cx, cz, 2) * .76) * CELL;
      const z = (cz + .12 + hash(cx, cz, 3) * .76) * CELL;
      if (Math.hypot(x - focus.x, z - focus.z) > RADIUS + CELL || !this.env.free(x, z, .15)) continue;
      const h = this.env.h(x, z);
      if ((this.env.terrain.waterLevel !== null && h < this.env.terrain.waterLevel + .3) || this.env.slope(x, z) > .55) continue;
      const scale = .7 + hash(cx, cz, 4) * .65;
      this.dummy.position.set(x, h + .015, z);
      this.dummy.rotation.set(0, hash(cx, cz, 5) * Math.PI * 2, 0);
      this.dummy.scale.set(scale, style.height * (.75 + hash(cx, cz, 6) * .5), scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(count, this.dummy.matrix);
      this.color.setHex(style.colors[Math.floor(hash(cx, cz, 7) * style.colors.length)]);
      this.mesh.setColorAt(count, this.color);
      count++;
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
