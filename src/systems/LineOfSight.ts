import * as THREE from 'three';
import type { ObstacleCollider } from '../world/WorldEnvironment';

/** Intersection with the finite eye-to-target segment, including height above the wall. */
export function segmentIntersectsSightBox(from: THREE.Vector3, to: THREE.Vector3, box: ObstacleCollider): boolean {
  if (!box.blocksSight) return false;
  // Most world boxes are distant; reject them without allocating per-obstacle arrays.
  if (Math.max(from.x, to.x) < box.minX || Math.min(from.x, to.x) > box.maxX ||
      Math.max(from.z, to.z) < box.minZ || Math.min(from.z, to.z) > box.maxZ ||
      Math.min(from.y, to.y) > box.maxY) return false;
  let lo = 0, hi = 1;
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  if (Math.abs(dx) < 1e-9) {
    if (from.x < box.minX || from.x > box.maxX) return false;
  } else {
    const a = (box.minX - from.x) / dx, b = (box.maxX - from.x) / dx;
    lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (from.z < box.minZ || from.z > box.maxZ) return false;
  } else {
    const a = (box.minZ - from.z) / dz, b = (box.maxZ - from.z) / dz;
    lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return false;
  }
  // Colliders represent grounded obstacles and specify only their top elevation.
  if (Math.abs(dy) < 1e-9) {
    if (from.y > box.maxY) return false;
  } else {
    const top = (box.maxY - from.y) / dy;
    if (dy > 0) hi = Math.min(hi, top);
    else lo = Math.max(lo, top);
  }
  // Merely touching an endpoint (e.g. standing next to cover) does not hide a target.
  return lo <= hi && hi > 1e-5 && lo < 1 - 1e-5;
}
