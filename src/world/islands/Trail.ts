// Worn road cobbles and a readable, non-blocking trail to the sealed monster lair.
import * as THREE from 'three';
import { LAIR_PATH, WORLD_SIZE } from '../../data/worldLayout';
import type { TerrainDef } from './Terrain';
import type { ObstacleCollider, InteractableObject } from '../WorldEnvironment';
import { rng } from './Batch';

type Point = readonly [number, number];
interface Sample { x: number; z: number; dx: number; dz: number }
const segments = LAIR_PATH.slice(1).map(([x, z], i) => Math.hypot(x - LAIR_PATH[i][0], z - LAIR_PATH[i][1]));
export const LAIR_TRAIL_LENGTH = segments.reduce((a, b) => a + b, 0);
export const WARNING_DISTANCES = [58, 82, 105, 134, 163, 192, 221, 250, 275] as const;

/** Position and forward tangent along the same route used by terrain and scatter exclusion. */
export function sampleLairTrail(distance: number): Sample {
  let remaining = THREE.MathUtils.clamp(distance, 0, LAIR_TRAIL_LENGTH);
  for (let i = 0; i < segments.length; i++) {
    if (remaining <= segments[i] || i === segments.length - 1) {
      const [ax, az] = LAIR_PATH[i], [bx, bz] = LAIR_PATH[i + 1];
      const dx = (bx - ax) / segments[i], dz = (bz - az) / segments[i];
      return { x: ax + dx * remaining, z: az + dz * remaining, dx, dz };
    }
    remaining -= segments[i];
  }
  throw new Error('Lair trail requires at least one segment');
}

interface TrailEnv {
  group: THREE.Group;
  terrain: TerrainDef;
  island: number;
  roadColor: number;
  obstacles: ObstacleCollider[];
  interactables: InteractableObject[];
}

// Match the triangles of the rendered terrain, rather than letting small stones disappear
// under its coarser mesh on slopes. PlaneGeometry's rows run from +z to -z.
export function visibleGround(terrain: TerrainDef, x: number, z: number): number {
  const step = WORLD_SIZE / terrain.segs;
  const gx = (x + WORLD_SIZE / 2) / step, gz = (WORLD_SIZE / 2 - z) / step;
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
  const x0 = -WORLD_SIZE / 2 + ix * step, z0 = WORLD_SIZE / 2 - iz * step;
  const a = terrain.height(x0, z0), b = terrain.height(x0, z0 - step);
  const c = terrain.height(x0 + step, z0 - step), d = terrain.height(x0 + step, z0);
  return u + v <= 1 ? a * (1 - u - v) + b * v + d * u : b * (1 - u) + c * (u + v - 1) + d * (1 - v);
}

function clear(env: TrailEnv, x: number, z: number, r: number): boolean {
  for (const o of env.obstacles) if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return false;
  for (const l of env.terrain.lakes) if (l.waterId && Math.hypot(x - l.x, z - l.z) < l.r + r) return false;
  const h = env.terrain.height(x, z);
  return env.terrain.waterLevel === null || h > env.terrain.waterLevel + .15;
}

let signTexture: THREE.CanvasTexture | undefined;
function warningTexture(): THREE.CanvasTexture {
  if (signTexture) return signTexture;
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#482919'; ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#e4bd75'; ctx.lineWidth = 9; ctx.strokeRect(7, 7, 498, 242);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd270'; ctx.font = 'bold 65px sans-serif'; ctx.fillText('BEWARE', 256, 59);
  ctx.fillStyle = '#fff1ce'; ctx.font = 'bold 58px sans-serif'; ctx.fillText('BOSS LAIR', 256, 133);
  ctx.fillStyle = '#ffc069'; ctx.font = 'bold 33px sans-serif'; ctx.fillText('FOLLOW THE STONES', 256, 205);
  signTexture = new THREE.CanvasTexture(canvas); signTexture.colorSpace = THREE.SRGBColorSpace;
  signTexture.anisotropy = 4;
  return signTexture;
}

/** Builds all decorative route objects after the fixed and biome colliders exist. */
export function buildTrail(env: TrailEnv): void {
  const group = new THREE.Group(); group.name = 'frontier-trail'; env.group.add(group);
  const random = rng(2765 + env.island * 91);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
  const positions: { x: number; z: number; yaw: number; w: number; d: number; tint: number }[] = [];
  const addRoute = (points: ReadonlyArray<Point>, width: number, density: number): void => {
    for (let s = 0; s < points.length - 1; s++) {
      const [ax, az] = points[s], [bx, bz] = points[s + 1];
      const length = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / length, dz = (bz - az) / length;
      for (let distance = 1; distance < length; distance += 1.15) {
        for (let lane = -1; lane <= 1; lane++) {
          if (random() > density) continue;
          const along = distance + (random() - .5) * .45, side = lane * width / 3 + (random() - .5) * .7;
          const x = ax + dx * along - dz * side, z = az + dz * along + dx * side;
          if (!clear(env, x, z, .5)) continue;
          positions.push({ x, z, yaw: Math.atan2(dx, dz) + (random() - .5) * .23, w: .65 + random() * .48, d: .65 + random() * .45, tint: .8 + random() * .35 });
        }
      }
    }
  };
  // Patches on the established roads, plus a denser trail that leads all the way to the gate.
  addRoute([[0, -41], [0, -88]], 4.5, .55);
  addRoute([[-62, -24.5], [62, -24.5]], 5.3, .46);
  addRoute(LAIR_PATH, 4.3, .72);
  const stones = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .12, 1), stoneMat, positions.length);
  stones.name = 'worn-road-stones'; stones.receiveShadow = true;
  const dummy = new THREE.Object3D(); const up = new THREE.Vector3(0, 1, 0); const normal = new THREE.Vector3();
  const slopeRotation = new THREE.Quaternion(), heading = new THREE.Quaternion(); const color = new THREE.Color(env.roadColor).lerp(new THREE.Color(0x92958f), .7);
  const setOnGround = (x: number, z: number, yaw: number, lift: number): void => {
    const h = visibleGround(env.terrain, x, z);
    normal.set(visibleGround(env.terrain, x - .5, z) - visibleGround(env.terrain, x + .5, z), 1, visibleGround(env.terrain, x, z - .5) - visibleGround(env.terrain, x, z + .5)).normalize();
    slopeRotation.setFromUnitVectors(up, normal); heading.setFromAxisAngle(up, yaw);
    dummy.position.set(x, h + lift, z); dummy.quaternion.copy(slopeRotation).multiply(heading);
  };
  positions.forEach((p, i) => {
    setOnGround(p.x, p.z, p.yaw, .08); dummy.scale.set(p.w, 1, p.d); dummy.updateMatrix();
    stones.setMatrixAt(i, dummy.matrix); stones.setColorAt(i, color.clone().multiplyScalar(p.tint));
  });
  stones.instanceMatrix.needsUpdate = true; group.add(stones);

  // Small arrowheads point forward even between signs, including at the distant straight approach.
  const vertices = new Float32Array([
    -.65, 0, .15, .65, 0, .15, 0, 0, .9,
    -.22, 0, -.7, .22, 0, -.7, -.22, 0, .15,
    .22, 0, -.7, .22, 0, .15, -.22, 0, .15,
  ]);
  const arrowGeo = new THREE.BufferGeometry(); arrowGeo.setAttribute('position', new THREE.BufferAttribute(vertices, 3)); arrowGeo.computeVertexNormals();
  const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshStandardMaterial({ color: 0xe5aa55, emissive: 0x6c300c, emissiveIntensity: .35, side: THREE.DoubleSide, roughness: .9 }), Math.ceil(LAIR_TRAIL_LENGTH / 13));
  arrows.name = 'lair-direction-arrows'; let arrowCount = 0;
  for (let d = 10; d < LAIR_TRAIL_LENGTH - 3; d += 13) {
    const p = sampleLairTrail(d); if (!clear(env, p.x, p.z, .7)) continue;
    setOnGround(p.x, p.z, Math.atan2(p.dx, p.dz), .16); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); arrows.setMatrixAt(arrowCount++, dummy.matrix);
  }
  arrows.count = arrowCount; arrows.instanceMatrix.needsUpdate = true; group.add(arrows);

  const wood = new THREE.MeshStandardMaterial({ color: 0x513321, roughness: .92 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x9f6938, roughness: .8 });
  const face = new THREE.MeshBasicMaterial({ map: warningTexture() });
  const postGeo = new THREE.BoxGeometry(.22, 3.3, .22);
  const boardGeo = new THREE.BoxGeometry(3.2, 1.64, .2);
  const faceGeo = new THREE.PlaneGeometry(3, 1.5);
  const capGeo = new THREE.ConeGeometry(.22, .38, 4);
  for (const distance of WARNING_DISTANCES) {
    const p = sampleLairTrail(distance);
    let chosen: { x: number; z: number } | undefined;
    for (const offset of [4.2, -4.2, 5.5, -5.5, 6.5, -6.5]) {
      const x = p.x - p.dz * offset, z = p.z + p.dx * offset;
      if (!clear(env, x, z, 1.25)) continue;
      if (env.interactables.some(it => Math.hypot(x - it.position.x, z - it.position.z) < 3.3)) continue;
      chosen = { x, z }; break;
    }
    if (!chosen) continue;
    const sign = new THREE.Group(); sign.name = 'lair-warning-sign';
    sign.userData = { distance, direction: [p.dx, p.dz] };
    sign.position.set(chosen.x, visibleGround(env.terrain, chosen.x, chosen.z), chosen.z);
    // The text faces travellers approaching from the village; arrows on the ground show the actual turn.
    sign.rotation.y = Math.atan2(-p.dx, -p.dz);
    const post = new THREE.Mesh(postGeo, wood); post.position.y = 1.65;
    const board = new THREE.Mesh(boardGeo, trim); board.position.y = 2.55;
    const label = new THREE.Mesh(faceGeo, face); label.position.set(0, 2.55, .11);
    const cap = new THREE.Mesh(capGeo, trim); cap.position.y = 3.5; cap.rotation.y = Math.PI / 4;
    sign.add(post, board, label, cap); group.add(sign);
  }
}
