import * as THREE from 'three';
import { solveTwoBone } from './RoninKit';

// Chest-local torso and arms share this frame. The first part of the upper arm
// intentionally overlaps the shoulder socket; only the free section is tested.
const elbow = new THREE.Vector3(), wrist = new THREE.Vector3(), point = new THREE.Vector3();
const target = new THREE.Vector3(), direction = new THREE.Vector3(), pole = new THREE.Vector3();
const upper = new THREE.Quaternion(), lower = new THREE.Quaternion(), fore = new THREE.Quaternion();
const bestUpper = new THREE.Quaternion(), bestLower = new THREE.Quaternion();

function clearance(p: THREE.Vector3): number {
  if (p.y < -.03 || p.y > .51) return 0;
  // Fitted Blender breastplate is about .25-.34 wide and .17-.22 deep.
  const width = p.y < .25 ? .305 : .36;
  const depth = p.y < .25 ? .245 : .275;
  const normalized = Math.hypot(p.x / width, p.z / depth);
  return Math.max(0, 1 - normalized);
}

/** Approximate upper/forearm intersection with the padded chest, in chest coordinates. */
export function armPenetration(shoulder: THREE.Vector3, qUpper: THREE.Quaternion, qLower: THREE.Quaternion, l1: number, l2: number): number {
  elbow.set(0, -l1, 0).applyQuaternion(qUpper).add(shoulder);
  fore.copy(qUpper).multiply(qLower);
  wrist.set(0, -l2, 0).applyQuaternion(fore).add(elbow);
  let score = 0;
  for (let i = 2; i <= 5; i++) score += clearance(point.lerpVectors(shoulder, elbow, i / 5));
  for (let i = 1; i <= 5; i++) score += clearance(point.lerpVectors(elbow, wrist, i / 5));
  return score;
}

/** Keep authored poses intact when clear; otherwise choose a nearby elbow plane
 * and, only when necessary, nudge the hand out from the torso. Both bones and
 * the weapon socket continue to use the regular IK solver. */
export function clearArm(shoulder: THREE.Vector3, l1: number, l2: number, preferredPole: THREE.Vector3, qUpper: THREE.Quaternion, qLower: THREE.Quaternion, preserveGrip = false): void {
  const initial = armPenetration(shoulder, qUpper, qLower, l1, l2);
  if (initial < .015) return;
  // armPenetration left wrist at the actual FK endpoint (also covers authored FK poses).
  const desired = wrist.clone();
  const side = Math.sign(shoulder.x) || 1;
  bestUpper.copy(qUpper); bestLower.copy(qLower);
  let best = initial * 10;
  const targets = preserveGrip ? [desired] : [desired, desired.clone().setZ(Math.max(.29, desired.z)), desired.clone().setX(side * Math.max(.39, side * desired.x))];
  const poles = [preferredPole, new THREE.Vector3(side, -.2, -.5), new THREE.Vector3(side, 0, .5), new THREE.Vector3(side * .7, -.3, 1), new THREE.Vector3(side * .7, -.3, -1)];
  for (const t of targets) for (const candidate of poles) {
    target.copy(t); direction.subVectors(target, shoulder); pole.copy(candidate);
    solveTwoBone(direction, l1, l2, pole, upper, lower);
    const score = armPenetration(shoulder, upper, lower, l1, l2) * 10 + t.distanceToSquared(desired) * 2;
    if (score < best) { best = score; bestUpper.copy(upper); bestLower.copy(lower); }
  }
  qUpper.copy(bestUpper); qLower.copy(bestLower);
}
