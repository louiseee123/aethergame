import * as THREE from 'three';
import { WorldEnvironment } from '../world/WorldEnvironment';
import { segmentIntersectsSightBox } from './LineOfSight';

export interface DetectionCheckParams {
  enemyPos: THREE.Vector3;
  enemyFacingYaw: number;
  detectionRadius: number;
  fovDegrees: number;
  playerPos: THREE.Vector3;
  playerIsCrouching: boolean;
  /** height of the viewer's eyes above its feet (default 1.55 m; monsters see from higher up) */
  eyeHeight?: number;
}

export class EnemyDetectionSystem {
  private raycaster: THREE.Raycaster = new THREE.Raycaster();
  /** scales every detection radius (the day/night cycle lowers it in the dark) */
  public visibilityScale = 1;

  constructor(private world: WorldEnvironment) {}

  /** Cover uses the same authoritative blocking colliders as movement, plus detailed visual occluders. */
  public hasClearSight(enemyPos: THREE.Vector3, playerPos: THREE.Vector3, crouching = false, eyeHeight = 1.55): boolean {
    const origin = new THREE.Vector3(enemyPos.x, enemyPos.y + eyeHeight, enemyPos.z);
    const target = new THREE.Vector3(playerPos.x, playerPos.y + (crouching ? .95 : 1.35), playerPos.z);
    for (const box of this.world.obstacles) if (segmentIntersectsSightBox(origin, target, box)) return false;
    const direction = new THREE.Vector3().subVectors(target, origin);
    const len = direction.length();
    if (len < 1e-5) return true;
    this.raycaster.set(origin, direction.multiplyScalar(1 / len));
    this.raycaster.far = Math.max(0, len - 1e-4);
    return this.raycaster.intersectObjects(this.world.occluderMeshes, false).length === 0;
  }

  public canSeePlayer(params: DetectionCheckParams): {
    inRange: boolean;
    inFov: boolean;
    hasLineOfSight: boolean;
    distance: number;
  } {
    // Crouching reduces enemy detection radius by 32% so stealth gameplay feels genuinely tactical!
    const effectiveRadius =
      (params.playerIsCrouching ? params.detectionRadius * 0.68 : params.detectionRadius) * this.visibilityScale;

    const dx = params.playerPos.x - params.enemyPos.x;
    const dz = params.playerPos.z - params.enemyPos.z;
    const distance = Math.hypot(dx, dz);

    if (distance > effectiveRadius) {
      return { inRange: false, inFov: false, hasLineOfSight: false, distance };
    }

    // Check Field of View cone angle
    const forwardX = Math.sin(params.enemyFacingYaw);
    const forwardZ = Math.cos(params.enemyFacingYaw);
    const toPlayerX = dx / (distance || 1);
    const toPlayerZ = dz / (distance || 1);

    const dot = forwardX * toPlayerX + forwardZ * toPlayerZ;
    const halfFovRad = THREE.MathUtils.degToRad(params.fovDegrees * 0.5);
    const inFov = dot >= Math.cos(halfFovRad);

    if (!inFov) {
      return { inRange: true, inFov: false, hasLineOfSight: false, distance };
    }

    const hasLineOfSight = this.hasClearSight(params.enemyPos, params.playerPos, params.playerIsCrouching, params.eyeHeight);

    return {
      inRange: true,
      inFov: true,
      hasLineOfSight,
      distance,
    };
  }
}
