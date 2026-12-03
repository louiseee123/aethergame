import * as THREE from 'three';
import { WorldEnvironment } from '../world/WorldEnvironment';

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

    // Raycast Line-of-Sight check from enemy eye height to player chest height
    const eyeOrigin = new THREE.Vector3(params.enemyPos.x, params.enemyPos.y + (params.eyeHeight ?? 1.55), params.enemyPos.z);
    const playerTarget = new THREE.Vector3(
      params.playerPos.x,
      params.playerPos.y + (params.playerIsCrouching ? 0.95 : 1.35),
      params.playerPos.z
    );

    const rayDir = new THREE.Vector3().subVectors(playerTarget, eyeOrigin);
    const rayLen = rayDir.length();
    this.raycaster.set(eyeOrigin, rayDir.normalize());
    this.raycaster.far = rayLen;

    const hits = this.raycaster.intersectObjects(this.world.occluderMeshes, false);
    const hasLineOfSight = hits.length === 0;

    return {
      inRange: true,
      inFov: true,
      hasLineOfSight,
      distance,
    };
  }
}
