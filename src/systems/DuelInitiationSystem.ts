import * as THREE from 'three';
import { GameState } from '../core/types';
import { GameStateManager } from '../core/GameStateManager';
import { SoundManager } from '../core/SoundManager';
import { WorldEnvironment } from '../world/WorldEnvironment';
import { EnemyAIController } from './EnemyAIController';
import { EnemyDetectionSystem } from './EnemyDetectionSystem';
import { PlayerController } from './PlayerController';
import { ThirdPersonCameraController } from './ThirdPersonCameraController';
import type { CinePose } from './ThirdPersonCameraController';
import { MenaceCinematic } from './MenaceCinematic';
import type { MenaceHooks } from './MenaceCinematic';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface DuelStartCallbacks {
  onChallengeBanner: (enemy: EnemyAIController, isAmbush: boolean) => void;
  /** the reveal of a colossus / a Sovereign reaches its quote card: the foe picks (and may speak) its opening line */
  onRevealQuote?: (enemy: EnemyAIController) => void;
  onEnterCombat: (enemy: EnemyAIController, isAmbush: boolean) => void;
  onAlertStatusChanged: (statusText: string | null, level: 'none' | 'suspicious' | 'approaching') => void;
}

/** distance along a segment (origin o, unit direction d, length len) to an upright box that stands on the ground, Infinity if it misses */
function segmentBox(o: THREE.Vector3, d: THREE.Vector3, len: number, b: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }): number {
  let t0 = 0;
  let t1 = len;
  const axes: [number, number, number, number][] = [
    [o.x, d.x, b.minX, b.maxX],
    [o.z, d.z, b.minZ, b.maxZ],
    [o.y, d.y, -1000, b.maxY],
  ];
  for (const [p, v, lo, hi] of axes) {
    if (Math.abs(v) < 1e-6) {
      if (p < lo || p > hi) return Infinity;
      continue;
    }
    let a = (lo - p) / v;
    let c = (hi - p) / v;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

export class DuelInitiationSystem {
  public activeApproachingEnemy: EnemyAIController | null = null;
  public activeCombatEnemy: EnemyAIController | null = null;
  private challengeTimer: number = 0;
  private pendingAmbush: boolean = false;
  /** the scripted "how big is it" reveal that opens a duel with a monster or a Sovereign */
  private readonly menace: MenaceCinematic;
  private readonly seen = new Set<string>();
  private skipFlag = false;
  private readonly ray = new THREE.Raycaster();
  /** the quick push-in on the foe that opens an ordinary duel (monsters and Sovereigns get the full reveal instead) */
  private introActive = false;
  private introT = 0;
  private introDur = 1.65;
  private introSide = 1;
  private iH = 1.85;
  /** how far the hero stands from the foe when the shot opens */
  private iD = 5;
  private readonly iM = new THREE.Vector3();
  private readonly iF = new THREE.Vector3();
  private readonly iR = new THREE.Vector3();
  private readonly iLook = new THREE.Vector3();
  private readonly menaceHooks: MenaceHooks = {
    ground: (x, z) => this.world.getTerrainHeight(x, z),
    blocked: (from, to) => this.sightClear(from, to),
    quote: () => {
      const foe = this.activeCombatEnemy;
      if (foe) this.callbacks.onRevealQuote?.(foe);
      const q = foe?.def.challengeQuote;
      return q ? `“${q}”` : '';
    },
  };

  constructor(
    private stateManager: GameStateManager,
    private detectionSystem: EnemyDetectionSystem,
    private player: PlayerController,
    private cameraCtrl: ThirdPersonCameraController,
    private world: WorldEnvironment,
    private sound: SoundManager,
    private callbacks: DuelStartCallbacks
  ) {
    this.menace = new MenaceCinematic(cameraCtrl);
    // any key or tap skips the reveal (after its first beat)
    const skip = (): void => {
      if (this.menace.active) this.skipFlag = true;
    };
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') skip();
    });
    window.addEventListener('pointerdown', skip);
  }

  public update(dt: number, enemies: EnemyAIController[]): void {
    const gs = this.stateManager.state;

    // Handle active DuelInitiation challenge animation sequence
    if (gs === GameState.DuelInitiation && this.activeCombatEnemy) {
      const enemy = this.activeCombatEnemy;

      if (this.menace.active) {
        // the scripted reveal runs the show: the foe keeps animating (it roars on cue), the hero holds his guard
        const finished = this.menace.update(dt, this.skipFlag);
        this.skipFlag = false;
        enemy.updatePose(dt, 0, true);
        this.player.rig.updateLocomotion(dt, 0, false, true, this.player['equippedCategory']);
        if (finished) this.enterCombat(enemy);
        return;
      }

      this.challengeTimer -= dt;
      if (this.introActive) this.introT += dt;
      // Weapon draw / beast roar flourish animation
      enemy.playChallengeFlourish(1.65 - this.challengeTimer, dt);
      this.player.rig.updateLocomotion(dt, 0, false, true, this.player['equippedCategory']);

      if (this.challengeTimer <= 0) this.enterCombat(enemy);
      return;
    }

    // Do not run world detection while already in Combat, Victory, Defeat, or ReturningToExploration
    if (
      gs === GameState.Combat ||
      gs === GameState.Victory ||
      gs === GameState.Defeat ||
      gs === GameState.ReturningToExploration
    ) {
      return;
    }

    // Safe Zone check: Oakridge Haven town plaza (radius 18 around (0, 8)) prevents hostile chases inside town
    const inTownSafeZone = Math.hypot(this.player.position.x, this.player.position.z - 8) < 17.5;

    let highestSuspicion = 0;
    let someoneApproaching = this.activeApproachingEnemy !== null;

    for (const enemy of enemies) {
      if (enemy.state === 'defeated') continue;

      if (inTownSafeZone && (enemy.state === 'suspicious' || enemy.state === 'approaching')) {
        enemy.state = 'returning';
        if (this.activeApproachingEnemy === enemy) {
          this.activeApproachingEnemy = null;
          someoneApproaching = false;
          this.stateManager.transitionTo(GameState.Exploration);
        }
      }

      const anotherHasLock = someoneApproaching && this.activeApproachingEnemy !== enemy;
      const ev = enemy.updateWorldAI(
        dt,
        this.player.position,
        this.player.isCrouching,
        this.detectionSystem,
        anotherHasLock || inTownSafeZone
      );

      if (enemy.state === 'suspicious') {
        highestSuspicion = Math.max(highestSuspicion, enemy.suspicionProgress);
      }

      if (ev.justLockedApproach && !this.activeApproachingEnemy) {
        this.activeApproachingEnemy = enemy;
        someoneApproaching = true;
        this.sound.playAlert();
        this.stateManager.transitionTo(GameState.EnemyApproaching);
      }

      if (ev.canceledApproach && this.activeApproachingEnemy === enemy) {
        this.activeApproachingEnemy = null;
        someoneApproaching = false;
        this.stateManager.transitionTo(GameState.Exploration);
      }

      if (ev.reachedDuelDistance && this.activeApproachingEnemy === enemy && this.canEngage(enemy)) {
        this.beginDuelChallengeSequence(enemy, enemies);
        return;
      }
    }

    // Update top-screen stealth / detection indicator & Exploration/EnemyDetected states
    if (this.activeApproachingEnemy) {
      this.callbacks.onAlertStatusChanged(
        `${this.activeApproachingEnemy.def.name} spotted you and is approaching to duel! (Break Line-of-Sight to evade)`,
        'approaching'
      );
    } else if (highestSuspicion > 0.05) {
      if (gs === GameState.Exploration) {
        this.stateManager.transitionTo(GameState.EnemyDetected);
      }
      this.callbacks.onAlertStatusChanged(
        `Enemy Sighting (${Math.round(highestSuspicion * 100)}%) — Crouch [C] or step behind cover`,
        'suspicious'
      );
    } else {
      if (gs === GameState.EnemyDetected) {
        this.stateManager.transitionTo(GameState.Exploration);
      }
      this.callbacks.onAlertStatusChanged(null, 'none');
    }
  }

  private enterCombat(enemy: EnemyAIController): void {
    const ambush = this.pendingAmbush;
    this.pendingAmbush = false;
    this.endIntroShot();
    // whatever the hero was doing in the air when the duel began, the fight starts with both feet on the ground
    this.player.settleOnGround();
    this.cameraCtrl.configureDuelFraming(this.player.position, enemy.position, false);
    this.stateManager.transitionTo(GameState.Combat);
    this.callbacks.onEnterCombat(enemy, ambush);
  }

  private beginDuelChallengeSequence(
    enemy: EnemyAIController,
    allEnemies: EnemyAIController[],
    isAmbush = false
  ): void {
    this.activeApproachingEnemy = null;
    this.activeCombatEnemy = enemy;
    this.pendingAmbush = isAmbush;
    enemy.state = 'challenging';

    // Dismount cleanly when entering a duel so companion stands beside you! (a rider hops down, a mid-air hero drops)
    this.player.dismountForDuel();

    // Hide other enemies' ground cones during combat for clean presentation
    for (const other of allEnemies) {
      other.setFovVisible(false);
    }

    // Freeze player movement and cleanly space combatants ~4.0m apart facing each other
    this.player.setControlsEnabled(false);
    this.player.isCrouching = false;

    const dir = new THREE.Vector3().subVectors(enemy.position, this.player.position).setY(0);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, -1);
    dir.normalize();

    const idealEnemyPos = this.player.position.clone().addScaledVector(dir, enemy.duelSpacing);
    this.world.resolveHorizontalCollision(idealEnemyPos, 0.55);
    idealEnemyPos.y = this.world.getTerrainHeight(idealEnemyPos.x, idealEnemyPos.z);
    enemy.position.copy(idealEnemyPos);
    enemy.rootObject.position.copy(idealEnemyPos);

    this.player.faceTowards(enemy.position);
    enemy.faceTowards(this.player.position);

    this.sound.playDuelChallenge();
    // the combat camera frames the foe's real size (a monster towers over the 1.85 m duelist)
    this.cameraCtrl.setFoeSize(enemy.bodyHeight, enemy.bodyRadius);
    this.cameraCtrl.configureDuelFraming(this.player.position, enemy.position, true);
    this.challengeTimer = isAmbush ? 1.15 : 1.65;
    this.callbacks.onAlertStatusChanged(null, 'none');
    this.stateManager.transitionTo(GameState.DuelInitiation);
    if (enemy.isMonster || (enemy.def.isBoss && enemy.def.bossIsland !== undefined)) {
      // a colossus / a Sovereign: the camera shows how big and how dangerous it is (in full the first time, short afterwards)
      const first = !this.seen.has(enemy.instanceId);
      this.seen.add(enemy.instanceId);
      this.skipFlag = false;
      const title = (enemy.def.title ?? '').replace(/\s*\[.*\]\s*$/, '');
      const color = enemy.isMonster ? enemy.def.visual.coatColor : enemy.def.visual.trimColor;
      this.menace.start(enemy, this.player.position, first, this.menaceHooks, color, title, enemy.def.name);
    } else {
      if (!isAmbush) this.startIntroShot(enemy);
      this.callbacks.onChallengeBanner(enemy, isAmbush);
    }
  }

  /**
   * The opening beat of an ordinary duel: the lens starts low over the hero's shoulder and pushes in on the foe while it draws
   * its weapon / roars. It is handed back when the fight proper begins.
   */
  private startIntroShot(enemy: EnemyAIController): void {
    const P = this.player.position;
    this.iM.copy(enemy.position);
    this.iF.subVectors(this.iM, P).setY(0);
    if (this.iF.lengthSq() < 0.01) this.iF.set(0, 0, -1);
    this.iF.normalize();
    this.iR.set(-this.iF.z, 0, this.iF.x);
    this.iH = Math.max(1.2, enemy.bodyHeight);
    this.iD = Math.max(2.5, this.iM.distanceTo(P));
    // whichever side of the hero has the clearer view of the foe wins
    const probe = (side: number): number => {
      const from = new THREE.Vector3().copy(this.iM).addScaledVector(this.iF, -3.2).addScaledVector(this.iR, side * 1.8);
      from.y += 1.3;
      return this.sightClear(from, new THREE.Vector3(this.iM.x, this.iM.y + this.iH * 0.7, this.iM.z));
    };
    this.introSide = probe(-1) > probe(1) + 0.5 ? -1 : 1;
    this.introT = 0;
    this.introDur = this.challengeTimer;
    this.introActive = true;
    this.cameraCtrl.startCinematic((u, out) => this.introShot(u, out), () => this.introT / this.introDur);
  }

  private introShot(u: number, out: CinePose): void {
    const e = u * u * (3 - 2 * u);
    // starts a step behind the hero's shoulder (he fills the edge of the frame) and pushes past him onto the foe
    const back = lerp(this.iD + 1.7, Math.max(2.6, this.iD - 1.3), e);
    out.pos.copy(this.iM).addScaledVector(this.iF, -back).addScaledVector(this.iR, this.introSide * (1.15 - 0.5 * e));
    const ground = this.world.getTerrainHeight(out.pos.x, out.pos.z) + 0.6;
    out.pos.y = Math.max(ground, this.iM.y + 0.9 + 0.55 * e);
    out.look.copy(this.iLook.copy(this.iM).setY(this.iM.y + this.iH * (0.62 + 0.18 * e)));
    out.fov = 52 - 15 * e;
    out.roll = this.introSide * 0.03 * (1 - e);
    out.shake = 0.004;
  }

  private endIntroShot(): void {
    if (!this.introActive) return;
    this.introActive = false;
    this.cameraCtrl.endCinematic();
  }

  /** Recheck cover at the moment of engagement; the player may have stepped behind a wall during pursuit. */
  private canEngage(enemy: EnemyAIController): boolean {
    return this.detectionSystem.hasClearSight(enemy.position, this.player.position, this.player.isCrouching,
      enemy.isMonster ? Math.min(4, enemy.bodyHeight * .7) : undefined);
  }

  public findStealthAmbushTarget(enemies: EnemyAIController[]): EnemyAIController | null {
    const gs = this.stateManager.state;
    if (
      gs !== GameState.Exploration &&
      gs !== GameState.EnemyDetected
    ) {
      return null;
    }

    let best: EnemyAIController | null = null;
    let bestDist = 4.2;

    for (const e of enemies) {
      if (e.state === 'defeated' || e.state === 'approaching' || e.state === 'in_combat' || e.isMonster) continue; // nobody sneaks up on a colossus
      const d = this.player.position.distanceTo(e.position);
      if (d <= bestDist && this.canEngage(e)) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }

  public triggerStealthAmbush(enemy: EnemyAIController, allEnemies: EnemyAIController[]): void {
    if (!this.canEngage(enemy)) return;
    this.beginDuelChallengeSequence(enemy, allEnemies, true);
  }

  /**
   * How far the line from -> to runs before something solid is in the way (Infinity: clear). Counts the scenery that is drawn as
   * an occluder and the colliders (stalls, walls, pylons, gates) alike, so a scripted lens never ends up behind a market stall.
   */
  public sightClear(from: THREE.Vector3, to: THREE.Vector3): number {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 1e-3) return Infinity;
    dir.divideScalar(len);
    this.ray.set(from, dir);
    this.ray.far = len;
    const hit = this.ray.intersectObjects(this.world.occluderMeshes, false);
    let best = hit.length ? hit[0].distance : Infinity;
    for (const b of this.world.obstacles) {
      if (b.maxY > 11) continue;
      const d = segmentBox(from, dir, Math.min(len, best), b);
      if (d < best) best = d;
    }
    return best;
  }

  public finishEncounter(allEnemies: EnemyAIController[]): void {
    // however the encounter ends, a reveal that is still running is cut (idempotent)
    this.menace.finish();
    this.endIntroShot();
    this.skipFlag = false;
    this.activeCombatEnemy = null;
    this.activeApproachingEnemy = null;
    this.cameraCtrl.setFoeSize(1.85, 0.4);
    for (const e of allEnemies) {
      if (e.state !== 'defeated') {
        e.setFovVisible(true);
      }
    }
  }
}
