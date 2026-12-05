import * as THREE from 'three';
import { WorldEnvironment } from '../world/WorldEnvironment';
import { CineGrade } from '../world/CineGrade';

export type CameraMode = 'exploration' | 'duel_intro' | 'combat_default' | 'combat_action' | 'cinematic';

/** one frame of a scripted camera shot (world space) */
export interface CinePose {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  /** dutch angle (rad) */
  roll: number;
  /** handheld shake amplitude (m) */
  shake: number;
}
/** Evaluates the camera for action progress u (0..1) of the cinematic that is playing. */
export type CineFn = (u: number, out: CinePose) => void;

export class ThirdPersonCameraController {
  public yaw: number = 0;
  public pitch: number = 0.28;
  public distance: number = 6.2;

  private currentPos: THREE.Vector3 = new THREE.Vector3(0, 4, 15);
  private currentLookAt: THREE.Vector3 = new THREE.Vector3(0, 1.5, 8);

  private mode: CameraMode = 'exploration';
  private combatPlayerAnchor: THREE.Vector3 = new THREE.Vector3();
  private combatEnemyAnchor: THREE.Vector3 = new THREE.Vector3();
  private combatForwardVec: THREE.Vector3 = new THREE.Vector3(0, 0, -1);
  private combatRightVec: THREE.Vector3 = new THREE.Vector3(1, 0, 0);
  private combatUserYawNudge: number = 0;
  private combatUserPitchNudge: number = 0;
  private actionZoomBlend: number = 0;
  // action cut-ins: 'behind' = punch-in over the player's shoulder, 'side' = lateral 3/4 shot that frames both fighters
  private cutStyle: 'behind' | 'side' = 'behind';
  private cutSide = 1;
  private cutLow = false;
  private sideFlip = false;

  // scripted cinematic (ultimates, monster reveals): the camera is a pure function of the action progress
  private cine: { fn: CineFn; progress: () => number } | null = null;
  private cinePose: CinePose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 58, roll: 0, shake: 0 };
  private cineFovBlend = 0;
  private fovKick = 0;
  private modeBeforeCine: CameraMode = 'combat_default';

  // arrival shot: starts wide and high behind the hero, then eases into the normal follow framing
  private introT: number = 1;
  private introDur: number = 1;

  private shakeIntensity: number = 0;
  private shakeTimer: number = 0;
  private shakeDuration: number = 0;
  private shakePhase: number = 0;
  private isDraggingMouse: boolean = false;
  private raycaster: THREE.Raycaster = new THREE.Raycaster();

  // Multi-touch Orbit & Pinch-Zoom state
  private activeCameraTouchId: number | null = null;
  private lastTouchX: number = 0;
  private lastTouchY: number = 0;
  private pinchStartDist: number | null = null;
  private pinchStartCamDist: number = 6.2;

  constructor(
    public camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    private world: WorldEnvironment
  ) {
    domElement.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 2) {
        this.isDraggingMouse = true;
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingMouse = false;
    });

    domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      const pointerLocked = document.pointerLockElement === domElement;
      if (!pointerLocked && !this.isDraggingMouse) return;
      this.applyLookDelta(e.movementX, e.movementY);
    });

    // Only touches that began on the camera canvas count. A finger on the movement stick must not trigger pinch zoom.
    const cameraTouches = (e: TouchEvent): TouchList => e.targetTouches;
    domElement.addEventListener('touchstart', (e) => {
      const touches = cameraTouches(e);
      if (touches.length >= 2) {
        this.pinchStartDist = Math.hypot(touches[0].clientX-touches[1].clientX, touches[0].clientY-touches[1].clientY);
        this.pinchStartCamDist = this.distance;
      } else if (touches.length === 1) {
        this.activeCameraTouchId = touches[0].identifier;
        this.lastTouchX = touches[0].clientX; this.lastTouchY = touches[0].clientY;
      }
    }, { passive: true });
    domElement.addEventListener('touchmove', (e) => {
      const touches = cameraTouches(e);
      if (touches.length >= 2 && this.pinchStartDist && this.mode === 'exploration') {
        const distance = Math.hypot(touches[0].clientX-touches[1].clientX, touches[0].clientY-touches[1].clientY);
        this.distance = Math.max(3.6, Math.min(10.5, this.pinchStartCamDist * this.pinchStartDist / Math.max(20,distance)));
        return;
      }
      for (let i=0; i<touches.length; i++) {
        const t = touches[i];
        if (t.identifier !== this.activeCameraTouchId) continue;
        const dx=t.clientX-this.lastTouchX, dy=t.clientY-this.lastTouchY;
        this.lastTouchX=t.clientX; this.lastTouchY=t.clientY;
        this.applyLookDelta(dx*1.25,dy*1.25);
        break;
      }
    }, { passive: true });
    const endTouch = (e: TouchEvent): void => {
      const touches = cameraTouches(e);
      if (touches.length < 2) this.pinchStartDist = null;
      if (touches.length === 1) {
        // Continue smoothly with whichever camera finger remains after a pinch.
        this.activeCameraTouchId=touches[0].identifier;
        this.lastTouchX=touches[0].clientX; this.lastTouchY=touches[0].clientY;
      } else if (!touches.length) this.activeCameraTouchId=null;
    };
    domElement.addEventListener('touchend',endTouch,{passive:true});
    domElement.addEventListener('touchcancel',endTouch,{passive:true});
    window.addEventListener('blur', () => { this.activeCameraTouchId=null; this.pinchStartDist=null; });

    domElement.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'exploration') return;
        this.distance = Math.max(3.6, Math.min(10.5, this.distance + e.deltaY * 0.005));
      },
      { passive: true }
    );
  }

  private applyLookDelta(dx: number, dy: number): void {
    if (this.mode === 'exploration') {
      const sensitivity = 0.0042;
      this.yaw -= dx * sensitivity;
      this.pitch = Math.max(-0.22, Math.min(0.88, this.pitch + dy * sensitivity));
    } else {
      // Subtle player-anchored camera peek during battle while staying locked on the player!
      this.combatUserYawNudge = Math.max(-0.32, Math.min(0.32, this.combatUserYawNudge - dx * 0.002));
      this.combatUserPitchNudge = Math.max(
        -0.14,
        Math.min(0.22, this.combatUserPitchNudge + dy * 0.002)
      );
    }
  }

  public setExplorationMode(): void {
    if (this.cine) this.cine = null;
    this.mode = 'exploration';
    this.actionZoomBlend = 0;
    this.combatUserYawNudge = 0;
    this.combatUserPitchNudge = 0;
  }

  /**
   * Cut the camera to the exploration framing right behind a hero who faces `facingYaw`, wide and high, and ease it
   * in over `duration` seconds (the arrival shot). No swoop from wherever the camera was before.
   */
  public beginArrivalShot(playerPos: THREE.Vector3, facingYaw: number, duration = 2.8): void {
    this.setExplorationMode();
    this.yaw = facingYaw + Math.PI;
    this.pitch = 0.28;
    this.introT = 0;
    this.introDur = Math.max(0.1, duration);
    this.explorationPose(playerPos, this.currentPos, this.currentLookAt);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);
  }

  /** Where the exploration camera wants to be for a player position (obstacles and ground clamp included). */
  private explorationPose(playerPos: THREE.Vector3, desiredPos: THREE.Vector3, desiredLook: THREE.Vector3): void {
    const u = this.introT >= 1 ? 1 : this.introT / this.introDur;
    const wide = 1 - u * u * (3 - 2 * u); // 1 at the start of the arrival shot, 0 once it has settled
    const distance = this.distance + 3.0 * wide;
    const pitch = Math.min(0.9, this.pitch + 0.22 * wide);

    const shoulderAnchor = new THREE.Vector3(
      playerPos.x + Math.cos(this.yaw) * 0.45,
      playerPos.y + 1.68,
      playerPos.z - Math.sin(this.yaw) * 0.45
    );

    const horizDist = Math.cos(pitch) * distance;
    const vertDist = Math.sin(pitch) * distance;

    desiredPos.set(
      shoulderAnchor.x + Math.sin(this.yaw) * horizDist,
      shoulderAnchor.y + vertDist,
      shoulderAnchor.z + Math.cos(this.yaw) * horizDist
    );

    const dirFromShoulder = new THREE.Vector3().subVectors(desiredPos, shoulderAnchor);
    const maxLen = dirFromShoulder.length();
    if (maxLen > 0.1) {
      this.raycaster.set(shoulderAnchor, dirFromShoulder.clone().normalize());
      this.raycaster.far = maxLen;
      const hits = this.raycaster.intersectObjects(this.world.occluderMeshes, false);
      if (hits.length > 0 && hits[0].distance < maxLen) {
        const safeDist = Math.max(1.4, hits[0].distance - 0.35);
        desiredPos.copy(shoulderAnchor).addScaledVector(dirFromShoulder.normalize(), safeDist);
      }
    }

    const minGroundY = this.world.getTerrainHeight(desiredPos.x, desiredPos.z) + 0.75;
    if (desiredPos.y < minGroundY) desiredPos.y = minGroundY;

    desiredLook.set(playerPos.x, playerPos.y + 1.48, playerPos.z);
  }

  /** size of the duel opponent (metres): the combat camera backs off and aims higher for colossal foes */
  private foeH = 1.85;
  private foeR = 0.4;
  public setFoeSize(height: number, radius: number): void {
    this.foeH = height;
    this.foeR = radius;
  }

  /** 0 for a duelist, ~1 for a 5 m monster */
  private get big(): number {
    return THREE.MathUtils.clamp((this.foeH - 1.85) / 4.2, 0, 1.5);
  }

  public configureDuelFraming(playerPos: THREE.Vector3, enemyPos: THREE.Vector3, intro = false): void {
    this.mode = intro ? 'duel_intro' : 'combat_default';
    this.combatPlayerAnchor.copy(playerPos);
    this.combatEnemyAnchor.copy(enemyPos);
    this.combatUserYawNudge = 0;
    this.combatUserPitchNudge = 0;

    // Forward axis from Player -> Enemy
    this.combatForwardVec.copy(enemyPos).sub(playerPos);
    this.combatForwardVec.y = 0;
    if (this.combatForwardVec.lengthSq() < 0.001) {
      this.combatForwardVec.set(0, 0, -1);
    } else {
      this.combatForwardVec.normalize();
    }
    // Right vector relative to player facing enemy
    this.combatRightVec.set(-this.combatForwardVec.z, 0, this.combatForwardVec.x);
  }

  /** how far to the side the lateral shot sits so the whole lane (+ margin) fits the horizontal field of view */
  private sideLateralFor(laneLen: number): number {
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * Math.max(0.5, this.camera.aspect);
    return THREE.MathUtils.clamp((laneLen * 0.5 + 1.7 + this.foeR * 0.9) / halfH, laneLen * 0.8 + 1.1 + this.foeR * 0.5, 8.5 + this.foeR * 1.6);
  }

  private lateralCamPos(side: number, low: boolean, out: THREE.Vector3): THREE.Vector3 {
    const laneLen = this.combatPlayerAnchor.distanceTo(this.combatEnemyAnchor);
    out
      .copy(this.combatPlayerAnchor)
      .lerp(this.combatEnemyAnchor, 0.42)
      .addScaledVector(this.combatForwardVec, -0.9)
      .addScaledVector(this.combatRightVec, side * this.sideLateralFor(laneLen));
    out.y = this.combatPlayerAnchor.y + (low ? 0.85 : 1.45) + this.big * 0.8;
    return out;
  }

  /**
   * Chooses the shoulder for a lateral cut-in whose view of both fighters is not blocked by lamp posts, signs, crates ...
   * (the wall / rock occluder list alone misses thin props right beside the camera). Returns 0 when neither side is clear.
   */
  private pickClearSide(preferred: 1 | -1, low: boolean): 1 | -1 | 0 {
    const P = this.combatPlayerAnchor;
    const E = this.combatEnemyAnchor;
    const laneLen = P.distanceTo(E);
    const centre = new THREE.Vector3().lerpVectors(P, E, 0.5);
    const reach = laneLen * 0.5 + this.sideLateralFor(laneLen) + 2;
    const props: THREE.Object3D[] = [];
    const v = new THREE.Vector3();
    this.world.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || (m as THREE.InstancedMesh).isInstancedMesh) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (g.boundingSphere!.radius * Math.max(m.scale.x, m.scale.y, m.scale.z) > 25) return; // terrain, water, sky
      v.setFromMatrixPosition(m.matrixWorld);
      if (v.distanceToSquared(centre) < reach * reach) props.push(m);
    });
    if (props.length === 0) return preferred;

    // a thin pole beside the lens hides a wide wedge of the view, so each fighter is sampled with a fan of rays
    // (centre / both shoulders x low / high) and the camera itself must not sit right next to a prop
    const cam = new THREE.Vector3();
    const right = this.combatRightVec;
    const targets: THREE.Vector3[] = [];
    for (const F of [P, E]) {
      for (const dx of [-0.4, 0, 0.4]) {
        for (const y of [0.5, 1.5]) targets.push(new THREE.Vector3().copy(F).addScaledVector(right, dx).setY(F.y + y));
      }
    }
    const box = new THREE.Box3();
    const pad = new THREE.Vector3(0.8, 0.3, 0.8);
    const dir = new THREE.Vector3();
    const score = (side: number): number => {
      this.lateralCamPos(side, low, cam);
      let n = 0;
      for (const o of props) {
        box.setFromObject(o).expandByVector(pad);
        if (box.containsPoint(cam)) n += 6;
      }
      for (const t of targets) {
        dir.subVectors(t, cam);
        const dist = dir.length();
        this.raycaster.set(cam, dir.normalize());
        this.raycaster.far = Math.max(0.1, dist - 0.3);
        if (this.raycaster.intersectObjects(props, false).length > 0) n++;
      }
      return n;
    };
    const a = score(preferred);
    if (a === 0) return preferred;
    const alt = (-preferred) as 1 | -1;
    const b = score(alt);
    if (b === 0) return alt;
    if (Math.min(a, b) >= 6) return 0;
    return a <= b ? preferred : alt;
  }

  /**
   * Action cut-in. 'behind' keeps the camera on the player's shoulder with a punchy zoom (gun fire, buffs, enemy
   * wind-ups); 'side' swings to a lateral 3/4 shot so leaps, dashes and sweeping cuts of BOTH fighters stay readable.
   */
  public triggerActionCutaway(
    _attackerPos: THREE.Vector3,
    _defenderPos: THREE.Vector3,
    opts?: { side?: boolean; low?: boolean }
  ): void {
    this.mode = 'combat_action';
    this.actionZoomBlend = 1.0;
    this.cutStyle = opts?.side ? 'side' : 'behind';
    this.cutLow = !!opts?.low;
    if (opts?.side) {
      this.sideFlip = !this.sideFlip; // alternate shoulders from strike to strike
      const preferred = this.sideFlip ? 1 : -1;
      const clear = this.pickClearSide(preferred, this.cutLow);
      this.cutSide = clear || preferred;
      if (clear === 0) this.cutStyle = 'behind'; // boxed in on both sides: stay over the shoulder
    }
  }

  /** static props (lamp posts, crates, trees, walls ...) around a point: a scripted shot must not be hidden behind them */
  public collectProps(centre: THREE.Vector3, reach: number): THREE.Object3D[] {
    const props: THREE.Object3D[] = [];
    const v = new THREE.Vector3();
    this.world.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || (m as THREE.InstancedMesh).isInstancedMesh) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (g.boundingSphere!.radius * Math.max(m.scale.x, m.scale.y, m.scale.z) > 25) return; // terrain, water, sky
      v.setFromMatrixPosition(m.matrixWorld);
      if (v.distanceToSquared(centre) < reach * reach) props.push(m);
    });
    return props;
  }

  /** how far from `from` toward `to` the line is free of the given props (Infinity when nothing is in the way) */
  /**
   * Distance from `from` toward `to` to the first sight-blocking collider box (rocks, walls, tusks ... the world's footprint list, which
   * also holds the scatter that is drawn as instances and so is not in collectProps). Infinity = the way is clear.
   */
  public obstacleDistance(from: THREE.Vector3, to: THREE.Vector3): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-3) return Infinity;
    let best = Infinity;
    for (const o of this.world.obstacles) {
      if (!o.blocksSight) continue;
      let t0 = 0;
      let t1 = 1;
      if (Math.abs(dx) < 1e-6) {
        if (from.x < o.minX || from.x > o.maxX) continue;
      } else {
        let a = (o.minX - from.x) / dx;
        let b = (o.maxX - from.x) / dx;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
      }
      if (Math.abs(dz) < 1e-6) {
        if (from.z < o.minZ || from.z > o.maxZ) continue;
      } else {
        let a = (o.minZ - from.z) / dz;
        let b = (o.maxZ - from.z) / dz;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
      }
      if (t0 > t1) continue;
      // the box stands on the ground up to maxY: a line that crosses its footprint above that is clear
      if (Math.min(from.y + dy * t0, from.y + dy * t1) > o.maxY) continue;
      best = Math.min(best, t0 * len);
    }
    return best;
  }

  /** a camera position inside a collider box (or hugging one) is lifted over a low box, otherwise moved out by the nearest face; never under the ground */
  public pushOutOfObstacles(pos: THREE.Vector3, margin = 0.45): void {
    const gy = this.world.getTerrainHeight(pos.x, pos.z) + 0.55;
    if (pos.y < gy) pos.y = gy;
    for (const o of this.world.obstacles) {
      if (pos.y > o.maxY + margin) continue;
      if (pos.x < o.minX - margin || pos.x > o.maxX + margin || pos.z < o.minZ - margin || pos.z > o.maxZ + margin) continue;
      if (o.maxY - pos.y < 1.2) {
        pos.y = o.maxY + margin;
        continue;
      }
      const dl = pos.x - (o.minX - margin);
      const dr = o.maxX + margin - pos.x;
      const db = pos.z - (o.minZ - margin);
      const df = o.maxZ + margin - pos.z;
      const m = Math.min(dl, dr, db, df);
      if (m === dl) pos.x = o.minX - margin;
      else if (m === dr) pos.x = o.maxX + margin;
      else if (m === db) pos.z = o.minZ - margin;
      else pos.z = o.maxZ + margin;
    }
  }

  public freeDistance(from: THREE.Vector3, to: THREE.Vector3, props: THREE.Object3D[]): number {
    if (props.length === 0) return Infinity;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 1e-3) return Infinity;
    this.raycaster.set(from, dir.divideScalar(len));
    this.raycaster.far = len;
    const hit = this.raycaster.intersectObjects(props, false);
    return hit.length ? hit[0].distance : Infinity;
  }

  /** terrain height under a point (scripted shots keep their lens off the ground) */
  public groundAt(x: number, z: number): number {
    return this.world.getTerrainHeight(x, z);
  }

  /** Hands the camera to a scripted shot list until endCinematic(). */
  public startCinematic(fn: CineFn, progress: () => number): void {
    if (this.mode !== 'cinematic') this.modeBeforeCine = this.mode;
    this.cine = { fn, progress };
    this.cinePose.fov = this.camera.fov;
    this.mode = 'cinematic';
    this.actionZoomBlend = 0;
  }

  public endCinematic(): void {
    if (!this.cine) return;
    this.cine = null;
    // the previous camera takes over from wherever the last shot ended (it glides, the fov eases back in update())
    this.currentPos.copy(this.camera.position);
    this.mode = this.modeBeforeCine === 'exploration' ? 'exploration' : 'combat_default';
    this.cineFovBlend = 1;
  }

  public get cinematicActive(): boolean {
    return this.cine !== null;
  }

  /** the lens the game normally uses (wider on portrait phones) */
  private baseFov(): number {
    return window.innerWidth < window.innerHeight ? 66 : 58;
  }

  public returnToDefaultCombatFraming(): void {
    if (this.mode === 'cinematic') return;
    if (this.mode === 'combat_action' || this.mode === 'duel_intro') {
      this.mode = 'combat_default';
      this.actionZoomBlend = 0;
    }
  }

  public triggerShake(intensity = 0.25, duration = 0.25): void {
    if (intensity <= 0 || duration <= 0) return;
    // Keep a strong impact from being replaced by a weaker multi-hit pulse.
    const current = this.shakeDuration > 0 ? this.shakeIntensity * this.shakeTimer / this.shakeDuration : 0;
    this.shakeIntensity = Math.max(current, intensity);
    this.shakeDuration = Math.max(this.shakeTimer, duration);
    this.shakeTimer = this.shakeDuration;
  }

  /** Widen the lens for a moment (dash, leap): it eases back to the normal field of view by itself. */
  public kickFov(amount: number): void {
    this.fovKick = Math.max(this.fovKick, amount);
  }

  public update(dt: number, playerPos: THREE.Vector3, _playerFacingYaw: number): void {
    this.shakePhase += dt;
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    const decay = this.shakeDuration > 0 ? this.shakeTimer / this.shakeDuration : 0;
    const impactShake = this.shakeIntensity * decay * decay;
    if (this.cine) {
      const P = this.cinePose;
      P.shake = 0;
      P.roll = 0;
      this.cine.fn(Math.min(1, Math.max(0, this.cine.progress())), P);
      this.camera.position.copy(P.pos);
      const amp = P.shake + impactShake * 0.6;
      if (amp > 0) {
        const t = performance.now() * 0.001;
        this.camera.position.x += (Math.sin(t * 61.7) + Math.sin(t * 37.1)) * 0.5 * amp;
        this.camera.position.y += (Math.sin(t * 53.3 + 1.7) + Math.sin(t * 29.9)) * 0.5 * amp;
      }
      this.camera.lookAt(P.look);
      // the film look adds a lens kick and a roll on every damage contact (world/CineGrade)
      const roll = P.roll + CineGrade.rollKick;
      if (roll) this.camera.rotateZ(roll);
      const fov = Math.max(8, P.fov + CineGrade.fovKick);
      if (Math.abs(this.camera.fov - fov) > 0.01) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this.currentLookAt.copy(P.look);
      return;
    }
    if (this.cineFovBlend > 0 || this.fovKick > 0) {
      // lens eases back to the normal field of view after a cinematic, and after a dash kick
      if (this.fovKick > 0) {
        this.fovKick *= Math.exp(-dt * 6.5);
        if (this.fovKick < 0.05) this.fovKick = 0;
      }
      const base = this.baseFov() + this.fovKick;
      this.camera.fov += (base - this.camera.fov) * Math.min(1, dt * (this.fovKick > 0 ? 16 : 7));
      if (Math.abs(base - this.camera.fov) < 0.05) {
        this.camera.fov = base;
        if (this.fovKick === 0) this.cineFovBlend = 0;
      }
      this.camera.updateProjectionMatrix();
    }
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.mode === 'exploration') {
      if (this.introT < 1) this.introT = Math.min(1, this.introT + dt / this.introDur);
      this.explorationPose(playerPos, desiredPos, desiredLook);

      this.currentPos.lerp(desiredPos, Math.min(1, dt * 12));
      this.currentLookAt.lerp(desiredLook, Math.min(1, dt * 15));
    } else {
      // PLAYER-ANCHORED OVER-THE-SHOULDER BATTLE CAMERA!
      // Stays right behind your character's shoulder showing your armor, hat, enchanted weapon,
      // your animal companion beside you, AND the opponent straight ahead!
      const isIntro = this.mode === 'duel_intro';
      const isAction = this.mode === 'combat_action';

      const sideShot = isAction && this.cutStyle === 'side';
      let sideLateral = 0;
      const big = this.big;
      const backDist = (isIntro ? 3.55 : isAction ? 2.55 : 3.25) + big * 2.6;
      const shoulderSide = (isAction ? 1.15 : 1.38) + big * 0.3 + this.combatUserYawNudge * 1.6;
      const heightOffset = (isIntro ? 1.85 : isAction ? 1.72 : 1.82) + big * 1.15 + this.combatUserPitchNudge * 1.4;

      // Anchor relative to combatPlayerAnchor so even when player dashes forward for a melee strike,
      // the camera stays smoothly on your duelist lane watching you dash in and strike!
      if (sideShot) {
        // lateral 3/4 shot from the middle of the lane: both fighters, the leap arc and the blade trails in frame
        const laneLen = this.combatPlayerAnchor.distanceTo(this.combatEnemyAnchor);
        // pull back far enough that the whole lane (+ margin) fits the horizontal field of view (portrait phones need more)
        sideLateral = this.sideLateralFor(laneLen);
        desiredPos
          .copy(this.combatPlayerAnchor)
          .lerp(this.combatEnemyAnchor, 0.42)
          .addScaledVector(this.combatForwardVec, -0.9)
          .addScaledVector(this.combatRightVec, this.cutSide * sideLateral);
        desiredPos.y = this.combatPlayerAnchor.y + (this.cutLow ? 0.85 : 1.45) + big * 0.9 + this.combatUserPitchNudge * 1.4;
      } else {
        desiredPos
          .copy(this.combatPlayerAnchor)
          .addScaledVector(this.combatForwardVec, -backDist)
          .addScaledVector(this.combatRightVec, shoulderSide);
        desiredPos.y = this.combatPlayerAnchor.y + heightOffset;
      }

      // Anti-wall occlusion check from player shoulder to desired battle camera
      const playerShoulder = (sideShot
        ? this.combatPlayerAnchor.clone().lerp(this.combatEnemyAnchor, 0.5)
        : this.combatPlayerAnchor.clone()
      ).add(new THREE.Vector3(0, 1.55, 0));
      const toCam = new THREE.Vector3().subVectors(desiredPos, playerShoulder);
      const dist = toCam.length();
      if (dist > 0.1) {
        this.raycaster.set(playerShoulder, toCam.clone().normalize());
        this.raycaster.far = dist;
        const hits = this.raycaster.intersectObjects(this.world.occluderMeshes, false);
        if (hits.length > 0 && hits[0].distance < dist) {
          // Try the opposite shoulder if this one is against a wall
          const altPos = sideShot
            ? desiredPos.clone().addScaledVector(this.combatRightVec, -2 * this.cutSide * sideLateral)
            : this.combatPlayerAnchor
                .clone()
                .addScaledVector(this.combatForwardVec, -backDist)
                .addScaledVector(this.combatRightVec, -shoulderSide);
          altPos.y = desiredPos.y;
          desiredPos.copy(altPos);
        }
      }

      const groundY = this.world.getTerrainHeight(desiredPos.x, desiredPos.z) + 0.85;
      if (desiredPos.y < groundY) desiredPos.y = groundY;

      // Look past the player's shoulder straight toward the opponent's chest (framing both!)
      desiredLook.copy(this.combatPlayerAnchor).lerp(this.combatEnemyAnchor, sideShot ? 0.5 : isAction ? 0.78 : 0.66);
      desiredLook.y = Math.max(this.combatPlayerAnchor.y, this.combatEnemyAnchor.y) + (sideShot ? 1.1 : 1.28) + big * 1.55;

      // Subtle breathing sway for cinematic life
      const breathe = Math.sin(performance.now() * 0.002) * 0.03;
      desiredPos.y += breathe;

      this.currentPos.lerp(desiredPos, Math.min(1, dt * (isAction ? 9.5 : 7.0)));
      this.currentLookAt.lerp(desiredLook, Math.min(1, dt * (isAction ? 11.0 : 8.5)));
    }

    this.camera.position.copy(this.currentPos);
    if (impactShake > 0) {
      // Continuous, damped motion rather than independent random jumps each frame.
      const t = this.shakePhase;
      this.camera.position.x += (Math.sin(t * 41) + Math.sin(t * 27)) * 0.25 * impactShake;
      this.camera.position.y += (Math.sin(t * 35 + 1.2) + Math.sin(t * 23)) * 0.25 * impactShake;
    }
    this.camera.lookAt(this.currentLookAt);
  }
}
