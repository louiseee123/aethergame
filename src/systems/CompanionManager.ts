import * as THREE from 'three';
import { CompanionDefinition, CompanionEvolutionStage, OwnedCompanion } from '../core/types';
import { COMPANIONS_DB, companionDefAt, maxStageOf } from '../data/companions';
import { bondTier } from '../data/companionEvolutions';
import { AnimalRig } from '../world/AnimalRig';
import { WorldEnvironment } from '../world/WorldEnvironment';

export interface EvolutionStatus {
  stage: number;
  maxStage: number;
  /** the form it can evolve into next (null when it is in its final form) */
  next: CompanionEvolutionStage | null;
  levelMet: boolean;
  bondMet: boolean;
  shardsMet: boolean;
  ready: boolean;
}

export interface EvolveResult {
  comp: OwnedCompanion;
  from: CompanionDefinition;
  to: CompanionDefinition;
  /** the form is active: its rig has to be replaced (the evolution film hands over the new one) */
  isActive: boolean;
}

/** what a foraging beast turned up */
export type ForageFind =
  | { kind: 'gold'; amount: number }
  | { kind: 'item'; itemId: string; qty: number };

export class CompanionManager {
  public roster: OwnedCompanion[] = [];
  private activeIndex: number = -1;

  public activeRig: AnimalRig | null = null;
  public worldPosition: THREE.Vector3 = new THREE.Vector3();
  public facingYaw: number = 0;

  private onChangeCallbacks: (() => void)[] = [];
  /** seconds the beast has stood still beside an idle hero (it lies down when this passes a few seconds) */
  private idleTime = 0;
  /** when the beast was last petted (a pet is worth a little bond only every so often) */
  private lastPetAt = -1e9;

  /** The second slot uses the same follower logic and shared owned roster. */
  public readonly second: CompanionManager | null;
  constructor(private scene: THREE.Scene, private world: WorldEnvironment, withSecond = true) {
    this.second = withSecond ? new CompanionManager(scene, world, false) : null;
    if (this.second) this.second.roster = this.roster;
  }

  public setSecondCompanion(index: number, playerPos: THREE.Vector3): boolean {
    if (!this.second || index === this.activeIndex && index !== -1) return false;
    this.second.roster = this.roster;
    const ok = this.second.setActiveCompanion(index, playerPos);
    if (ok) this.notifyChanged();
    return ok;
  }

  public get activeCompanion(): OwnedCompanion | null {
    if (this.activeIndex < 0 || this.activeIndex >= this.roster.length) return null;
    return this.roster[this.activeIndex];
  }

  /** the definition of a roster beast in its current form (its evolved form once it has evolved) */
  public definitionOf(c: OwnedCompanion | null | undefined): CompanionDefinition | null {
    if (!c) return null;
    return companionDefAt(c.speciesId, c.stage ?? 0) ?? null;
  }

  public get activeDefinition(): CompanionDefinition | null {
    return this.definitionOf(this.activeCompanion);
  }

  public getActiveIndex(): number {
    return this.activeIndex;
  }

  public calculateCaptureProbability(
    speciesId: string,
    currentHp: number,
    maxHp: number,
    hasStatusEffect: boolean,
    orbCapturePower: number
  ): number {
    const def = COMPANIONS_DB[speciesId];
    if (!def) return 0;

    // Pokémon-inspired catch formula: lower HP & status ailments dramatically boost capture rate!
    const missingHpRatio = Math.max(0, Math.min(1, 1 - currentHp / maxHp)); // 0 at full HP, ~0.9 at 10% HP
    const hpMultiplier = 0.45 + missingHpRatio * 1.95; // 0.45x at 100% HP -> 2.4x near 1 HP
    const statusBonus = hasStatusEffect ? 1.25 : 1.0;

    const rawChance = def.baseCatchRate * hpMultiplier * orbCapturePower * statusBonus;
    return Math.min(98, Math.max(12, Math.round(rawChance)));
  }

  public owns(speciesId: string): boolean {
    return this.roster.some((c) => c.speciesId === speciesId);
  }

  /** `summon` false: it only joins the roster (a Legend is brought out by its own film) */
  public addCapturedCompanion(speciesId: string, level: number, playerPos: THREE.Vector3, summon = true): OwnedCompanion {
    const def = COMPANIONS_DB[speciesId] || COMPANIONS_DB.timber_wolf;
    const lvlScale = 1 + (level - 1) * 0.14;
    const maxHp = Math.round(def.baseHp * lvlScale);

    const created: OwnedCompanion = {
      uid: `comp_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      speciesId: def.id,
      nickname: def.name,
      stage: 0,
      level,
      xp: 0,
      xpToNext: Math.round(60 * Math.pow(1.3, level - 1)),
      maxHp,
      hp: maxHp,
      attack: Math.round(def.baseAttack * lvlScale),
      defense: Math.round(def.baseDefense * lvlScale),
      speed: Math.round(def.baseSpeed + (level - 1) * 1.5),
      bond: 35,
    };

    this.roster.push(created);

    // Automatically summon as active companion if player doesn't have one out yet!
    if (summon && this.activeIndex === -1) {
      this.setActiveCompanion(this.roster.length - 1, playerPos);
    } else {
      this.notifyChanged();
    }

    return created;
  }

  public setActiveCompanion(index: number, playerPos: THREE.Vector3): boolean {
    if (index < -1 || index >= this.roster.length) return false;
    // A beast cannot occupy both slots.
    if (index >= 0 && this.second?.getActiveIndex() === index) this.setSecondCompanion(-1, playerPos);

    if (this.activeRig) {
      // the one that goes back to the roster leaves the world completely
      this.activeRig.dispose();
      this.activeRig = null;
      this.strikeControl = false;
    }

    this.activeIndex = index;
    const comp = this.activeCompanion;
    const def = this.activeDefinition;

    if (comp && def) {
      this.activeRig = new AnimalRig(def);
      this.worldPosition.set(
        playerPos.x + 1.65,
        this.world.getTerrainHeight(playerPos.x + 1.65, playerPos.z + 1.2),
        playerPos.z + 1.2
      );
      this.activeRig.root.position.copy(this.worldPosition);
      this.facingYaw = playerPos ? Math.atan2(playerPos.x - this.worldPosition.x, playerPos.z - this.worldPosition.z) : 0;
      this.activeRig.root.rotation.y = this.facingYaw;
      this.scene.add(this.activeRig.root);
    }

    this.idleTime = 0;
    this.notifyChanged();
    return true;
  }

  /**
   * A film hands over the very rig that was on screen (so the beast does not blink at the cut): it becomes the active companion,
   * standing where the film left it. With no rig it is summoned the ordinary way.
   */
  public activateWithRig(index: number, rig: AnimalRig | null, pos: THREE.Vector3, yaw: number): void {
    if (!rig || index < 0 || index >= this.roster.length) {
      rig?.dispose();
      this.setActiveCompanion(index, pos);
      return;
    }
    if (this.second?.getActiveIndex() === index) this.setSecondCompanion(-1, pos);
    if (this.activeRig && this.activeRig !== rig) {
      this.activeRig.dispose();
      this.activeRig = null;
    }
    this.strikeControl = false;
    this.activeIndex = index;
    this.activeRig = rig;
    this.worldPosition.copy(pos);
    this.facingYaw = yaw;
    rig.root.position.copy(pos);
    rig.root.rotation.set(0, yaw, 0);
    this.scene.add(rig.root);
    this.idleTime = 0;
    this.notifyChanged();
  }

  /** the companion steps out of the picture while a film plays */
  public setActiveVisible(v: boolean): void {
    if (this.activeRig) this.activeRig.root.visible = v;
    this.second?.setActiveVisible(v);
  }

  public renameCompanion(index: number, newName: string): void {
    const c = this.roster[index];
    if (!c || !newName.trim()) return;
    c.nickname = newName.trim().slice(0, 20);
    this.notifyChanged();
  }

  public healAllCompanions(): void {
    for (const c of this.roster) {
      c.hp = c.maxHp;
    }
    this.notifyChanged();
  }

  public feedActiveCompanion(): { healed: number; bond: number } | null {
    const c = this.activeCompanion;
    if (!c) return null;
    const before = c.hp;
    c.hp = c.maxHp;
    c.bond = Math.min(100, c.bond + 15);
    this.notifyChanged();
    return { healed: c.hp - before, bond: c.bond };
  }

  /**
   * A pat on the head: the beast lights up, and a little bond is earned (the first time in a while is worth the most). Returns
   * what happened so the game can show hearts / a toast; null when there is nobody to pet or it was petted just now.
   */
  public petActive(nowSeconds: number): { bond: number; gained: number; tier: string; tierUp: boolean } | null {
    const c = this.activeCompanion;
    if (!c || !this.activeRig || this.activeRig.isDead) return null;
    const since = nowSeconds - this.lastPetAt;
    if (since < 6) return null;
    this.lastPetAt = nowSeconds;
    const before = bondTier(c.bond);
    const gained = since > 60 ? 4 : since > 25 ? 2 : 1;
    c.bond = Math.min(100, c.bond + gained);
    const after = bondTier(c.bond);
    this.activeRig.setHappy(1.4);
    this.activeRig.playAction('taunt', 1.0);
    this.idleTime = 0;
    this.notifyChanged();
    return { bond: c.bond, gained, tier: after.name, tierUp: after.name !== before.name };
  }

  /** A fresh catch is a training snack for any beast in the roster, summoned or not. */
  public feedFish(index: number): { name: string; xp: number; healed: number; bond: number; leveledUp: boolean; newLevel: number } | null {
    const c = this.roster[index];
    if (!c) return null;
    const beforeHp = c.hp;
    const xp = Math.round(30 * bondTier(c.bond).xp);
    c.hp = Math.min(c.maxHp, c.hp + Math.ceil(c.maxHp * .25));
    c.bond = Math.min(100, c.bond + 8);
    const leveledUp = this.addXp(c, xp);
    const rig = index === this.activeIndex ? this.activeRig : index === this.second?.getActiveIndex() ? this.second.activeRig : null;
    rig?.setHappy(1.4);
    rig?.playAction('taunt', 1.0);
    this.notifyChanged();
    return { name: c.nickname, xp, healed: c.hp - beforeHp, bond: c.bond, leveledUp, newLevel: c.level };
  }

  public awardCompanionXp(xpAmount: number): { leveledUp: boolean; newLevel: number; name: string } | null {
    const c = this.activeCompanion;
    if (!c) return null;
    const xp = Math.round(xpAmount * bondTier(c.bond).xp);
    c.bond = Math.min(100, c.bond + 4);
    const leveledUp = this.addXp(c, xp);
    this.notifyChanged();
    return { leveledUp, newLevel: c.level, name: c.nickname };
  }

  private addXp(c: OwnedCompanion, xp: number): boolean {
    c.xp += xp;
    let leveledUp = false;
    while (c.xp >= c.xpToNext) {
      c.xp -= c.xpToNext;
      c.level += 1;
      c.xpToNext = Math.round(60 * Math.pow(1.3, c.level - 1));
      c.maxHp += 12;
      c.hp = c.maxHp;
      c.attack += 3;
      c.defense += 2;
      c.speed += 2;
      leveledUp = true;
    }
    return leveledUp;
  }

  // =================================================================================================================
  // evolution
  // =================================================================================================================
  public evolutionStatus(index: number, shardsOwned: number): EvolutionStatus | null {
    const c = this.roster[index];
    if (!c) return null;
    const base = COMPANIONS_DB[c.speciesId];
    const stage = c.stage ?? 0;
    const maxStage = maxStageOf(c.speciesId);
    const next = base?.evolutions?.[stage] ?? null;
    const levelMet = next ? c.level >= next.level : false;
    const bondMet = next ? c.bond >= next.bond : false;
    const shardsMet = next ? shardsOwned >= next.shards : false;
    return { stage, maxStage, next, levelMet, bondMet, shardsMet, ready: !!next && levelMet && bondMet && shardsMet };
  }

  /** true when at least one beast on the roster can evolve right now (the Beasts tab shows a pip) */
  public anyEvolutionReady(shardsOwned: number): boolean {
    return this.roster.some((_, i) => this.evolutionStatus(i, shardsOwned)?.ready);
  }

  /** the stats a beast would have after evolving (for the preview on the Beasts tab) */
  public previewStats(index: number): { maxHp: number; attack: number; defense: number; speed: number } | null {
    const st = this.evolutionStatus(index, 0);
    const c = this.roster[index];
    if (!st?.next || !c) return null;
    return {
      maxHp: Math.round(c.maxHp * st.next.hpMult),
      attack: Math.round(c.attack * st.next.attackMult),
      defense: Math.round(c.defense * st.next.defenseMult),
      speed: Math.round(c.speed * st.next.speedMult),
    };
  }

  /**
   * Evolves the beast: the stage goes up, its stats grow, it is healed, and (unless it was renamed) it takes the name of its new
   * form. The caller has already checked `evolutionStatus` and paid the shards. The rig of the active beast is NOT rebuilt here:
   * the evolution film hands over the new one (see activateWithRig).
   */
  public evolve(index: number): EvolveResult | null {
    const c = this.roster[index];
    if (!c) return null;
    const st = this.evolutionStatus(index, 0);
    if (!st?.next) return null;
    const from = companionDefAt(c.speciesId, st.stage)!;
    const next = st.next;
    const wasDefaultName = c.nickname === from.name;
    c.stage = st.stage + 1;
    c.maxHp = Math.round(c.maxHp * next.hpMult);
    c.hp = c.maxHp;
    c.attack = Math.round(c.attack * next.attackMult);
    c.defense = Math.round(c.defense * next.defenseMult);
    c.speed = Math.round(c.speed * next.speedMult);
    c.bond = Math.min(100, c.bond + 5);
    const to = companionDefAt(c.speciesId, c.stage)!;
    if (wasDefaultName) c.nickname = to.name;
    this.notifyChanged();
    return { comp: c, from, to, isActive: index === this.activeIndex };
  }

  // =================================================================================================================
  // foraging
  // =================================================================================================================
  /** a beast that is out and about sometimes digs up a little something (better finds the more it trusts you) */
  public rollForage(goldScale: number): ForageFind {
    const c = this.activeCompanion;
    const tier = bondTier(c?.bond ?? 0);
    const r = Math.random();
    if (r < 0.1 * tier.forage) return { kind: 'item', itemId: 'aether_shard', qty: 1 };
    if (r < 0.3 * tier.forage) return { kind: 'item', itemId: 'beast_treat', qty: 1 };
    if (r < 0.42 * tier.forage) return { kind: 'item', itemId: 'silver_snare', qty: 1 };
    return { kind: 'gold', amount: Math.max(3, Math.round((6 + Math.random() * 10) * goldScale * tier.forage)) };
  }

  public canMountActive(): boolean {
    const def = this.activeDefinition;
    if (!def || !this.activeRig) return false;
    return !['sporeling', 'pricklet', 'sunwing', 'starling', 'duskbat', 'emberfox', 'raptor', 'amberwasp'].includes(def.id) && !def.visual.flies; // Quadrupeds (Direwolf, Lynx, Grizzly, Stag) are rideable!
  }

  /** Height of the beast's back where the rider's pelvis sits (measured from the sculpted rig itself). */
  public getMountSaddleHeight(): number {
    if (this.activeRig && this.activeRig.saddleHeight > 0) return this.activeRig.saddleHeight;
    const def = this.activeDefinition;
    if (!def) return 0;
    return def.species === 'bear' ? 1.3 : def.species === 'stag' ? 1.2 : def.species === 'lynx' ? 0.8 : 0.9;
  }

  /** true while CombatChoreography drives the companion's root (dash / leap); the combat-spot follow stands down */
  public strikeControl = false;
  /** companion combos: the film runs the beast's legs (1 = a full gait, null = the combat stance) */
  public gaitOverride: number | null = null;

  public updateWorldFollow(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    inCombat: boolean,
    combatTargetPos?: THREE.Vector3,
    isMounted = false,
    playerMoveRatio = 0,
    playerVy = 0,
    side = 1
  ): void {
    this.second?.updateWorldFollow(dt, playerPos, playerYaw, inCombat, combatTargetPos, false, playerMoveRatio, playerVy, -1);
    if (!this.activeRig || !this.activeCompanion) return;
    this.activeRig.setAir(0, 0);

    // When the player is RIDING their companion mount, lock the beast directly beneath the player!
    if (isMounted && !inCombat && this.canMountActive()) {
      const groundY = this.world.getTerrainHeight(playerPos.x, playerPos.z);
      // a mounted jump takes the beast with it: its root leaves the ground by exactly the rider's height
      const air = Math.max(0, playerPos.y - groundY);
      this.worldPosition.set(playerPos.x, groundY + air, playerPos.z);
      this.facingYaw = playerYaw;
      this.activeRig.root.position.copy(this.worldPosition);
      this.activeRig.root.rotation.y = this.facingYaw;
      this.activeRig.setResting(false);
      this.activeRig.setAir(air, playerVy);
      this.activeRig.updateAnimation(dt, playerMoveRatio > 0.05 ? Math.max(0.85, playerMoveRatio) : 0);
      return;
    }

    if (inCombat) {
      // Stand faithfully beside the player facing the opponent!
      const sideX = Math.cos(playerYaw) * 1.55 * side;
      const sideZ = -Math.sin(playerYaw) * 1.55 * side;
      const combatSpot = new THREE.Vector3(
        playerPos.x + sideX,
        this.world.getTerrainHeight(playerPos.x + sideX, playerPos.z + sideZ),
        playerPos.z + sideZ
      );
      this.worldPosition.lerp(combatSpot, Math.min(1, dt * 8));
      // while a staged strike (dash / pounce / dive) is running it owns the companion's transform
      if (!this.strikeControl) this.activeRig.root.position.copy(this.worldPosition);

      if (combatTargetPos) {
        this.facingYaw = Math.atan2(
          combatTargetPos.x - this.worldPosition.x,
          combatTargetPos.z - this.worldPosition.z
        );
        if (!this.strikeControl) this.activeRig.root.rotation.y = this.facingYaw;
      }
      this.activeRig.setResting(false);
      this.activeRig.updateAnimation(dt, this.gaitOverride ?? 0, true);
      return;
    }

    // Desired follow point slightly behind and to the right of the player
    const followOffsetX = Math.cos(playerYaw) * 1.55 * side - Math.sin(playerYaw) * 1.45;
    const followOffsetZ = -Math.sin(playerYaw) * 1.55 * side - Math.cos(playerYaw) * 1.45;
    const desiredX = playerPos.x + followOffsetX;
    const desiredZ = playerPos.z + followOffsetZ;

    const dx = desiredX - this.worldPosition.x;
    const dz = desiredZ - this.worldPosition.z;
    const dist = Math.hypot(dx, dz);

    // Teleport catch-up if way too far behind
    if (dist > 22) {
      this.worldPosition.set(desiredX, this.world.getTerrainHeight(desiredX, desiredZ), desiredZ);
      this.activeRig.root.position.copy(this.worldPosition);
      this.idleTime = 0;
      return;
    }

    let moveRatio = 0;
    if (dist > 0.55) {
      const followSpeed = dist > 4.5 ? 10.2 : 6.8;
      const step = Math.min(dist - 0.4, followSpeed * dt);
      this.worldPosition.x += (dx / dist) * step;
      this.worldPosition.z += (dz / dist) * step;
      this.world.resolveHorizontalCollision(this.worldPosition, 0.42);

      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * Math.min(1, dt * 11);
      moveRatio = dist > 4.5 ? 1.35 : 0.9;
      this.idleTime = 0;
    } else {
      // at heel: it settles, turns to look at the hero, and after a while lies down
      this.idleTime += dt;
      const want = Math.atan2(playerPos.x - this.worldPosition.x, playerPos.z - this.worldPosition.z);
      let diff = want - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 0.5 && this.idleTime > 1.2) this.facingYaw += diff * Math.min(1, dt * 2.2);
    }

    this.worldPosition.y = this.world.getTerrainHeight(this.worldPosition.x, this.worldPosition.z);
    this.activeRig.root.position.copy(this.worldPosition);
    this.activeRig.root.rotation.y = this.facingYaw;
    this.activeRig.setResting(this.idleTime > 5.5 && playerMoveRatio < 0.05);
    this.activeRig.updateAnimation(dt, moveRatio);
  }

  public onChanged(cb: () => void): void {
    this.onChangeCallbacks.push(cb);
  }

  private notifyChanged(): void {
    this.onChangeCallbacks.forEach((cb) => cb());
  }

  public serialize() {
    return {
      activeIndex: this.activeIndex,
      secondIndex: this.second?.getActiveIndex() ?? -1,
      roster: this.roster.map((c) => ({ ...c })),
    };
  }

  public deserialize(data: ReturnType<CompanionManager['serialize']> | undefined, playerPos: THREE.Vector3): void {
    if (!data || !data.roster) return;
    // old saves know nothing of stages: every field is normalised so a missing / broken value falls back to a sane one
    this.roster = data.roster
      .filter((c) => !!c && !!COMPANIONS_DB[c.speciesId])
      .map((c) => {
        const stage = Math.max(0, Math.min(Math.floor(Number(c.stage) || 0), maxStageOf(c.speciesId)));
        const maxHp = Math.max(1, Math.round(Number(c.maxHp) || 1));
        return {
          ...c,
          stage,
          level: Math.max(1, Math.floor(Number(c.level) || 1)),
          maxHp,
          hp: Math.max(0, Math.min(maxHp, Math.round(Number(c.hp) || 0))),
          attack: Math.max(1, Math.round(Number(c.attack) || 1)),
          defense: Math.max(0, Math.round(Number(c.defense) || 0)),
          speed: Math.max(1, Math.round(Number(c.speed) || 1)),
          bond: Math.max(0, Math.min(100, Math.round(Number(c.bond) || 0))),
          xp: Math.max(0, Number(c.xp) || 0),
          xpToNext: Math.max(1, Math.round(Number(c.xpToNext) || 60)),
          nickname: String(c.nickname || COMPANIONS_DB[c.speciesId].name),
        };
      });
    if (this.second) this.second.roster = this.roster;
    const idx = data.activeIndex ?? -1;
    if (idx >= 0 && idx < this.roster.length) {
      this.setActiveCompanion(idx, playerPos);
    } else {
      this.setActiveCompanion(-1, playerPos);
    }
    const secondIdx = data.secondIndex ?? -1;
    this.setSecondCompanion(secondIdx >= 0 && secondIdx < this.roster.length && secondIdx !== idx ? secondIdx : -1, playerPos);
  }
}
