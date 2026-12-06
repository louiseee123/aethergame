import { HOSTILE_CREATURES } from '../data/hostileCreatures';
import * as THREE from 'three';
import { EnemyDefinition, WeaponDefinition } from '../core/types';
import { COMPANIONS_DB } from '../data/companions';
import { cloneWeapon } from '../data/weapons';
import { AnimalRig } from '../world/AnimalRig';
import { createMonster } from '../world/monster';
import type { BeastLike, MonsterBase } from '../world/monster';
import { CharacterRig } from '../world/CharacterRig';
import { EnemyVisual, enemyVariantFor } from '../world/EnemyVisual';
import { WorldEnvironment } from '../world/WorldEnvironment';
import { attachBossGear } from '../world/BossFx';
import type { BossGear } from '../world/BossFx';
import { EnemyDetectionSystem } from './EnemyDetectionSystem';
import { EnemyPatrolSystem } from './EnemyPatrolSystem';

export type EnemyWorldState =
  | 'patrol'
  | 'suspicious'
  | 'approaching'
  | 'challenging'
  | 'in_combat'
  | 'returning'
  | 'defeated';

export interface EnemySpawnConfig {
  instanceId: string;
  definitionId: string;
  waypoints: [number, number][];
  detectionRadius?: number;
  fovDegrees?: number;
  reactionTime?: number;
  initialYaw?: number;
}

export class EnemyAIController {
  public instanceId: string;
  public def: EnemyDefinition;
  public weapon: WeaponDefinition;
  public rootObject: THREE.Group;
  public humanRig: CharacterRig | null = null;
  private humanVisual: EnemyVisual | null = null;
  public animalRig: BeastLike | null = null;
  /** set for island monsters: the colossal rig (also reachable as animalRig) */
  public monster: MonsterBase | null = null;
  /** metres between the duellists when a duel starts (monsters stand further off) */
  public duelSpacing = 4.1;
  /** body extents (metres): cameras and the strike choreography keep clear of big bodies */
  public bodyHeight = 1.85;
  public bodyRadius = 0.4;
  /** a footfall of a monster: world position and strength 0..1 (dust, shake) */
  public onStep?: (pos: THREE.Vector3, k: number) => void;
  /** a monster roars: world position and loudness 0..1 */
  public onRoar?: (pos: THREE.Vector3, loud: number) => void;
  /** a humanoid foe calls out: 'notice' = it saw something, 'spot' = it has seen the hero */
  public onShout?: (kind: 'notice' | 'spot') => void;
  /** asleep behind a lair seal: it stands at its mark, breathing, and ignores the world until the seal is broken */
  public dormant = false;
  public bossGear: BossGear | null = null;

  public position: THREE.Vector3;
  public homePosition: THREE.Vector3;
  public preChasePosition: THREE.Vector3;
  public facingYaw: number;

  public state: EnemyWorldState = 'patrol';
  public detectionRadius: number;
  public fovDegrees: number;
  public reactionTimeRequired: number;
  public suspicionProgress: number = 0; // 0.0 -> 1.0
  public encounterCooldown: number = 0; // Prevents immediate re-trigger after escape

  private patrol: EnemyPatrolSystem;
  private fovConeMesh: THREE.Mesh;
  private fovConeMat: THREE.MeshBasicMaterial;
  private alertSpriteGroup: THREE.Group;
  private qMarkMesh: THREE.Mesh;
  private exMarkMesh: THREE.Mesh;
  private tamableGemMesh: THREE.Mesh | null = null;
  private idleScanTimer: number = 0;
  private lostSightGraceTimer: number = 0;
  private roarHold = 0;
  private roarTimer = 5 + Math.random() * 6;
  private readonly collisionR: number;

  constructor(
    scene: THREE.Scene,
    private world: WorldEnvironment,
    def: EnemyDefinition,
    config: EnemySpawnConfig
  ) {
    this.instanceId = config.instanceId;
    this.def = {
      ...def,
      attributes: { ...def.attributes },
    };
    this.weapon = def.naturalWeapon ? { ...cloneWeapon(def.weaponId, 0), ...def.naturalWeapon } : cloneWeapon(def.weaponId, def.isBoss ? 2 : 0);
    if (def.visual.creature) {
      // a creature Sovereign fights hand to hand with its own gear: the island weapon keeps its damage but not its stance or skills
      const stance = ({ skeleton: 'Heavy Blade', golem: 'Heavy Blade', frog: 'Halberd', shark: 'Heavy Blade' } as const)[def.visual.creature];
      this.weapon = { ...this.weapon, category: 'melee', subType: stance, skillIds: [] };
    }

    const wpVectors = config.waypoints.map(([x, z]) => new THREE.Vector3(x, this.world.getTerrainHeight(x, z), z));
    this.position = wpVectors[0].clone();
    this.homePosition = wpVectors[0].clone();
    this.preChasePosition = wpVectors[0].clone();
    this.facingYaw = config.initialYaw ?? 0;

    this.detectionRadius = config.detectionRadius ?? (def.isBoss ? 15 : def.wildSpeciesId ? 11.0 : 12.5);
    this.fovDegrees = config.fovDegrees ?? 84;
    this.reactionTimeRequired = config.reactionTime ?? 0.55;

    this.patrol = new EnemyPatrolSystem(wpVectors, def.isMonster ? 3.2 : 1.9);
    this.collisionR = def.isMonster ? 1.25 : 0.55;

    if (def.isMonster && def.monsterId) {
      const m = createMonster(def.monsterId);
      this.monster = m;
      this.animalRig = m;
      this.rootObject = m.root;
      this.bodyHeight = m.height;
      this.bodyRadius = m.radius;
      this.duelSpacing = 4.1 + m.radius * 0.85;
      m.onStep = (p, k) => this.onStep?.(p, k);
    } else if (def.hostileCreatureId && HOSTILE_CREATURES[def.hostileCreatureId]) {
      const creature = HOSTILE_CREATURES[def.hostileCreatureId];
      this.animalRig = new AnimalRig(creature.rig, { importedKind: creature.model, tint: creature.tint });
      this.rootObject = this.animalRig.root;
      this.bodyHeight = creature.rig.visual.scale * 1.7;
      this.bodyRadius = creature.rig.visual.scale * .6;
    } else if (def.wildSpeciesId && COMPANIONS_DB[def.wildSpeciesId]) {
      this.animalRig = new AnimalRig(COMPANIONS_DB[def.wildSpeciesId]);
      this.rootObject = this.animalRig.root;
    } else {
      this.humanRig = new CharacterRig({
        coatColor: def.visual.coatColor,
        trimColor: def.visual.trimColor,
        hatType: def.visual.hatType,
        scale: def.visual.scale,
        archetype: 'foe',
        foeStyle: {
          hat: (def.visual.hatType ?? 'bandana') as 'bandana',
          coat: def.visual.coatColor,
          trim: def.visual.trimColor,
          build: def.visual.build,
          female: def.visual.female,
          hair: def.visual.hairColor,
          creature: def.visual.creature,
          pal: def.visual.pal,
        },
      });
      this.humanRig.equipWeaponModel(this.weapon);
      // Keep the creature sovereigns and special bosses' bespoke silhouettes and gear.
      if (!def.visual.creature && !def.isBoss) this.humanVisual = new EnemyVisual(this.humanRig, def.visual.coatColor, this.weapon.category, undefined, enemyVariantFor(config.instanceId, (this.world.currentIsland?.index ?? 0)));
      this.rootObject = this.humanRig.root;
      if (def.visual.creature) {
        // a creature Sovereign towers over the duelist: the combat camera and the duel spacing know its size
        const sc = def.visual.scale * 0.92;
        this.bodyHeight = 2.1 * sc;
        this.bodyRadius = 0.5 * sc;
        this.duelSpacing = 4.1 + this.bodyRadius * 0.6;
      }
      if (def.isBoss && def.bossIsland !== undefined && !def.visual.creature) this.bossGear = attachBossGear(this.humanRig, def.bossIsland);
    }

    this.rootObject.position.copy(this.position);
    this.rootObject.rotation.y = this.facingYaw;
    scene.add(this.rootObject);

    // Build ground Field-of-View Vision Sector (emerald-cyan tint for Tamable Wild Beasts, amber for Human Duelists!)
    const halfAngle = THREE.MathUtils.degToRad(this.fovDegrees * 0.5);
    const coneGeo = new THREE.CircleGeometry(
      this.detectionRadius,
      24,
      Math.PI / 2 - halfAngle,
      halfAngle * 2
    );
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.rotateY(Math.PI);

    this.fovConeMat = new THREE.MeshBasicMaterial({
      color: this.isWildBeast ? 0x2dd4bf : this.monster ? 0xe879f9 : 0xfacc15,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.fovConeMesh = new THREE.Mesh(coneGeo, this.fovConeMat);
    this.fovConeMesh.position.y = 0.08;
    this.rootObject.add(this.fovConeMesh);

    // Overhead ? / ! Alert Indicator + Floating Tamable Diamond for Wild Beasts
    this.alertSpriteGroup = new THREE.Group();
    this.alertSpriteGroup.position.set(0, this.monster ? this.bodyHeight + 0.9 : this.isWildBeast ? 1.95 : 2.35, 0);
    if (this.monster) this.alertSpriteGroup.scale.setScalar(2.1);

    this.qMarkMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    this.qMarkMesh.visible = false;

    this.exMarkMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.52, 6),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    this.exMarkMesh.rotation.x = Math.PI;
    this.exMarkMesh.visible = false;

    this.alertSpriteGroup.add(this.qMarkMesh, this.exMarkMesh);

    if (this.isWildBeast) {
      this.tamableGemMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.15, 0),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf })
      );
      this.alertSpriteGroup.add(this.tamableGemMesh);
    }

    this.rootObject.add(this.alertSpriteGroup);
  }

  public get isWildBeast(): boolean {
    return Boolean(this.def.wildSpeciesId);
  }

  /** an island monster: colossal, never tameable, stalks the outskirts of the town */
  public get isMonster(): boolean {
    return this.monster !== null;
  }

  public triggerHitFlash(): void {
    if (this.humanRig) { this.humanRig.triggerHitFlash(); this.humanVisual?.hit(); }
    if (this.animalRig) this.animalRig.triggerHitFlash();
  }

  private challengeStarted = false;

  /** Weapon brandish / beast roar while the duel is announced; also keeps the rig animating (no world AI runs now). */
  public playChallengeFlourish(timerProgress: number, dt = 1 / 60): void {
    if (!this.challengeStarted || timerProgress < 0.05) {
      this.challengeStarted = true;
      if (this.humanRig) this.humanRig.playActionAnimation('taunt', 1.5);
      else {
        this.animalRig?.playAction('roar', this.monster ? 1.7 : 1.3);
        if (this.monster) this.onRoar?.(this.position, 1);
      }
    }
    this.updatePose(dt, 0, true);
  }

  /** Collapse (humans keel over, beasts crumple) - held until reviveAtHome(). */
  public playDeath(): void {
    if (this.humanRig) this.humanRig.playDeath(1.15);
    else if (this.animalRig && !this.animalRig.isDead) this.animalRig.die();
  }

  /** which voice it has (core/RoarVoices): a monster's species, a creature Sovereign's kind, else 'human' */
  public get voiceKey(): string {
    return this.monster ? this.monster.species : this.def.visual.creature ?? 'human';
  }

  /** how tall it really stands (the reveal cinematic frames the show by it) */
  public get cineHeight(): number {
    if (this.monster || this.def.visual.creature) return this.bodyHeight;
    return 1.9 * (this.def.visual.scale ?? 1) * 0.92;
  }

  /** where its head is right now (world space) */
  public headWorld(out: THREE.Vector3): THREE.Vector3 {
    const g = this.monster ? this.monster.headGroup : this.humanRig?.headGroup;
    if (g) return g.getWorldPosition(out);
    return out.copy(this.position).setY(this.position.y + this.bodyHeight * 0.85);
  }

  /** a bellow / battle cry on cue (reveal cinematic, enrage) */
  public roarNow(loud = 1): void {
    if (this.humanRig) this.humanRig.playActionAnimation('taunt', 1.6);
    else this.animalRig?.playAction('roar', this.monster ? 1.9 : 1.3);
    this.onRoar?.(this.position, loud);
  }

  public get isDying(): boolean {
    return this.humanRig ? this.humanRig.isDead : !!this.animalRig?.isDead;
  }

  private readonly gaitPrev = new THREE.Vector3();
  private gaitV = 0;
  /** 1: pose the rig every frame; n: only every n-th frame (set by Game for figures far from the player) */
  public poseLod = 1;
  private lodTick = 0;
  private lodAcc = 0;

  public updatePose(dt: number, moveSpeedRatio: number, isCombatIdle: boolean): void {
    if (this.monster && dt > 1e-4) {
      // how fast it actually travelled this frame (smoothed): its strides are paced by it
      const v = Math.min(9, Math.hypot(this.position.x - this.gaitPrev.x, this.position.z - this.gaitPrev.z) / dt);
      this.gaitPrev.copy(this.position);
      this.gaitV += (v - this.gaitV) * Math.min(1, dt * 8);
      this.monster.groundSpeed = this.gaitV;
    }
    if (this.poseLod > 1 && !isCombatIdle && !this.monster) {
      this.lodAcc += dt;
      if (++this.lodTick % this.poseLod !== 0) return;
      dt = this.lodAcc;
      this.lodAcc = 0;
    }
    if (this.humanRig) {
      this.humanRig.updateLocomotion(dt, moveSpeedRatio, false, isCombatIdle, this.weapon.category);
      this.humanVisual?.update(dt, moveSpeedRatio, isCombatIdle, this.weapon.category);
      this.bossGear?.update(performance.now() * 0.001, dt);
    } else if (this.animalRig) {
      this.animalRig.updateAnimation(dt, moveSpeedRatio, isCombatIdle);
    }
  }

  public setFovVisible(visible: boolean): void {
    this.fovConeMesh.visible = visible && this.state !== 'defeated' && this.state !== 'in_combat';
  }

  public updateWorldAI(
    dt: number,
    playerPos: THREE.Vector3,
    playerIsCrouching: boolean,
    detectionSystem: EnemyDetectionSystem,
    anotherEnemyHasLock: boolean
  ): {
    justLockedApproach: boolean;
    reachedDuelDistance: boolean;
    canceledApproach: boolean;
  } {
    const events = {
      justLockedApproach: false,
      reachedDuelDistance: false,
      canceledApproach: false,
    };

    if (this.state === 'defeated') {
      this.rootObject.visible = false;
      return events;
    }

    if (this.tamableGemMesh) {
      this.tamableGemMesh.rotation.y += dt * 2.5;
      this.tamableGemMesh.visible = this.state === 'patrol' || this.state === 'returning';
    }

    if (this.encounterCooldown > 0) {
      this.encounterCooldown = Math.max(0, this.encounterCooldown - dt);
    }

    if (this.dormant && this.state === 'patrol') {
      this.fovConeMesh.visible = false;
      this.qMarkMesh.visible = false;
      this.exMarkMesh.visible = false;
      this.rootObject.rotation.y = this.facingYaw;
      this.updatePose(dt, 0, false);
      return events;
    }

    if (this.state === 'in_combat' || this.state === 'challenging') {
      this.fovConeMesh.visible = false;
      this.qMarkMesh.visible = false;
      this.exMarkMesh.visible = this.state === 'challenging';
      this.updatePose(dt, 0, true);
      return events;
    }

    if (anotherEnemyHasLock && (this.state === 'suspicious' || this.state === 'approaching')) {
      this.state = 'returning';
      this.suspicionProgress = 0;
    }

    const sight =
      !anotherEnemyHasLock && this.encounterCooldown <= 0
        ? detectionSystem.canSeePlayer({
            enemyPos: this.position,
            enemyFacingYaw: this.facingYaw,
            detectionRadius: this.detectionRadius,
            fovDegrees: this.fovDegrees,
            playerPos,
            playerIsCrouching,
            eyeHeight: this.monster ? Math.min(4, this.bodyHeight * 0.7) : undefined,
          })
        : { inRange: false, inFov: false, hasLineOfSight: false, distance: 999 };

    const seesPlayer = sight.inRange && sight.inFov && sight.hasLineOfSight;
    const baseConeHex = this.isWildBeast ? 0x2dd4bf : this.monster ? 0xe879f9 : 0xfacc15;

    if (this.state === 'patrol') {
      this.fovConeMesh.visible = true;
      this.fovConeMat.color.setHex(baseConeHex);
      this.fovConeMat.opacity = 0.14;
      this.qMarkMesh.visible = false;
      this.exMarkMesh.visible = false;

      if (seesPlayer) {
        this.preChasePosition.copy(this.position);
        this.state = 'suspicious';
        this.suspicionProgress = dt / this.reactionTimeRequired;
        this.onShout?.('notice');
      } else {
        if (this.monster && this.roarHold > 0) {
          // stands its ground and bellows
          this.roarHold -= dt;
          this.updatePose(dt, 0, false);
        } else {
          const res = this.patrol.updatePatrol(dt, this.position, this.monster ? 2.5 : this.isWildBeast ? 3.2 : 2.75);
          this.position.copy(res.nextPos);
          this.world.resolveHorizontalCollision(this.position, this.collisionR);
          this.position.y = this.world.getTerrainHeight(this.position.x, this.position.z);

          if (res.targetYaw !== null) {
            this.smoothTurnTo(res.targetYaw, dt * (this.monster ? 2.2 : 6));
          } else {
            this.idleScanTimer += dt;
            this.facingYaw += Math.sin(this.idleScanTimer * 1.1) * 0.35 * dt;
          }
          this.updatePose(dt, res.isMoving ? 0.6 : 0, false);
          if (this.monster) {
            this.roarTimer -= dt;
            if (this.roarTimer <= 0) {
              this.roarTimer = 12 + Math.random() * 10;
              this.roarHold = 1.8;
              this.monster.playAction('roar', 1.7);
              this.onRoar?.(this.position, 0.7);
            }
          }
        }
      }
    } else if (this.state === 'suspicious') {
      this.fovConeMesh.visible = true;
      this.fovConeMat.color.setHex(0xf97316);
      this.fovConeMat.opacity = 0.24;
      this.qMarkMesh.visible = true;
      this.qMarkMesh.rotation.y += dt * 4;
      this.exMarkMesh.visible = false;

      const yawToPlayer = Math.atan2(playerPos.x - this.position.x, playerPos.z - this.position.z);
      this.smoothTurnTo(yawToPlayer, dt * 9);
      this.updatePose(dt, 0, false);

      if (seesPlayer) {
        this.suspicionProgress += dt / this.reactionTimeRequired;
        if (this.suspicionProgress >= 1.0) {
          this.suspicionProgress = 1.0;
          this.state = 'approaching';
          this.lostSightGraceTimer = 1.6;
          events.justLockedApproach = true;
          this.onShout?.('spot');
          if (this.monster) {
            this.roarHold = 1.5;
            this.monster.playAction('roar', 1.5);
            this.onRoar?.(this.position, 1);
          }
        }
      } else {
        this.suspicionProgress -= dt * 1.1;
        if (this.suspicionProgress <= 0) {
          this.suspicionProgress = 0;
          this.state = 'patrol';
        }
      }
    } else if (this.state === 'approaching') {
      this.fovConeMesh.visible = true;
      this.fovConeMat.color.setHex(0xef4444);
      this.fovConeMat.opacity = 0.28;
      this.qMarkMesh.visible = false;
      this.exMarkMesh.visible = true;

      const chaseSight = detectionSystem.canSeePlayer({
        enemyPos: this.position,
        enemyFacingYaw: this.facingYaw,
        detectionRadius: this.detectionRadius * 1.45,
        fovDegrees: 150,
        playerPos,
        playerIsCrouching: false,
        eyeHeight: this.monster ? Math.min(4, this.bodyHeight * 0.7) : undefined,
      });

      if (!chaseSight.hasLineOfSight || chaseSight.distance > this.detectionRadius * 1.55) {
        this.lostSightGraceTimer -= dt;
        if (this.lostSightGraceTimer <= 0) {
          this.state = 'returning';
          this.suspicionProgress = 0;
          events.canceledApproach = true;
          return events;
        }
      } else {
        this.lostSightGraceTimer = 1.4;
      }

      const dx = playerPos.x - this.position.x;
      const dz = playerPos.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      const yawToPlayer = Math.atan2(dx, dz);
      this.smoothTurnTo(yawToPlayer, dt * 12);

      const duelStopDistance = this.monster ? this.duelSpacing - 0.35 : 3.8;
      if (dist <= duelStopDistance) {
        this.updatePose(dt, 0, true);
        // Grace permits pursuit, never a duel through cover, even at point-blank range.
        events.reachedDuelDistance = chaseSight.hasLineOfSight && detectionSystem.hasClearSight(
          this.position, playerPos, playerIsCrouching, this.monster ? Math.min(4, this.bodyHeight * .7) : undefined);

      } else if (this.monster && this.roarHold > 0) {
        this.roarHold -= dt;
        this.updatePose(dt, 0, false);
      } else {
        const approachSpeed = this.monster ? 5.2 : this.isWildBeast ? 7.2 : 6.5;
        const step = Math.min(dist - duelStopDistance + 0.05, approachSpeed * dt);
        this.position.x += (dx / dist) * step;
        this.position.z += (dz / dist) * step;
        this.world.resolveHorizontalCollision(this.position, this.collisionR);
        this.position.y = this.world.getTerrainHeight(this.position.x, this.position.z);
        this.updatePose(dt, 1.1, false);
      }
    } else if (this.state === 'returning') {
      this.fovConeMesh.visible = true;
      this.fovConeMat.color.setHex(baseConeHex);
      this.fovConeMat.opacity = 0.12;
      this.qMarkMesh.visible = false;
      this.exMarkMesh.visible = false;

      const dx = this.preChasePosition.x - this.position.x;
      const dz = this.preChasePosition.z - this.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.45) {
        this.state = 'patrol';
        this.updatePose(dt, 0, false);
      } else {
        const yaw = Math.atan2(dx, dz);
        this.smoothTurnTo(yaw, dt * 8);
        const step = Math.min(dist, (this.monster ? 3.4 : 4.2) * dt);
        this.position.x += (dx / dist) * step;
        this.position.z += (dz / dist) * step;
        this.world.resolveHorizontalCollision(this.position, this.collisionR);
        this.position.y = this.world.getTerrainHeight(this.position.x, this.position.z);
        this.updatePose(dt, 0.7, false);
      }
    }

    this.rootObject.position.copy(this.position);
    this.rootObject.rotation.y = this.facingYaw;
    return events;
  }

  /** puts the foe on a mark (a monster asleep at the heart of its den) */
  public parkAt(x: number, z: number, yaw: number): void {
    const y = this.world.getTerrainHeight(x, z);
    this.position.set(x, y, z);
    this.homePosition.set(x, y, z);
    this.preChasePosition.set(x, y, z);
    this.rootObject.position.copy(this.position);
    this.facingYaw = yaw;
    this.rootObject.rotation.y = yaw;
  }

  public faceTowards(target: THREE.Vector3): void {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    this.facingYaw = Math.atan2(dx, dz);
    this.rootObject.rotation.y = this.facingYaw;
  }

  public markDefeated(): void {
    this.state = 'defeated';
    this.fovConeMesh.visible = false;
    this.qMarkMesh.visible = false;
    this.exMarkMesh.visible = false;
    this.rootObject.visible = false;
  }

  public reviveAtHome(): void {
    this.humanRig?.revive();
    this.animalRig?.revive();
    this.challengeStarted = false;
    this.state = 'patrol';
    this.def.attributes.hp = this.def.attributes.maxHp;
    this.position.copy(this.homePosition);
    this.rootObject.position.copy(this.position);
    this.rootObject.visible = true;
    this.fovConeMesh.visible = true;
  }

  public resetAfterEscape(): void {
    this.challengeStarted = false;
    this.humanRig?.revive();
    this.animalRig?.revive();
    this.state = 'returning';
    this.encounterCooldown = 6.0;
    this.suspicionProgress = 0;
    this.def.attributes.hp = this.def.attributes.maxHp;
  }

  public dispose(scene: THREE.Scene): void {
    this.humanVisual?.dispose();
    scene.remove(this.rootObject);
    scene.remove(this.fovConeMesh);
    scene.remove(this.qMarkMesh);
    scene.remove(this.exMarkMesh);
    // AnimalRig also cancels pending imported models and owns their mixers.
    if (this.animalRig instanceof AnimalRig) { this.animalRig.dispose(); return; }
    this.monster?.disposeImported();
    // free the GPU buffers of this rig (every foe builds its own limbs, cloth and gear)
    this.rootObject.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
  }

  private smoothTurnTo(targetYaw: number, maxStep: number): void {
    let diff = targetYaw - this.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.facingYaw += Math.max(-maxStep, Math.min(maxStep, diff));
  }
}
