import * as THREE from 'three';

export class EnemyPatrolSystem {
  public waypoints: THREE.Vector3[];
  private currentIdx: number = 0;
  private waitTimer: number = 0;

  constructor(waypoints: THREE.Vector3[], private pauseDuration = 1.8) {
    this.waypoints = waypoints;
  }

  public getCurrentTarget(): THREE.Vector3 | null {
    if (this.waypoints.length === 0) return null;
    return this.waypoints[this.currentIdx];
  }

  public updatePatrol(
    dt: number,
    currentPos: THREE.Vector3,
    moveSpeed: number
  ): { nextPos: THREE.Vector3; targetYaw: number | null; isMoving: boolean } {
    if (this.waypoints.length <= 1) {
      return { nextPos: currentPos.clone(), targetYaw: null, isMoving: false };
    }

    if (this.waitTimer > 0) {
      this.waitTimer -= dt;
      return { nextPos: currentPos.clone(), targetYaw: null, isMoving: false };
    }

    const target = this.waypoints[this.currentIdx];
    const dx = target.x - currentPos.x;
    const dz = target.z - currentPos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.45) {
      this.currentIdx = (this.currentIdx + 1) % this.waypoints.length;
      this.waitTimer = this.pauseDuration;
      return { nextPos: currentPos.clone(), targetYaw: null, isMoving: false };
    }

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const step = Math.min(dist, moveSpeed * dt);
    const nextPos = currentPos.clone();
    nextPos.x += dirX * step;
    nextPos.z += dirZ * step;

    const targetYaw = Math.atan2(dirX, dirZ);
    return { nextPos, targetYaw, isMoving: true };
  }
}
