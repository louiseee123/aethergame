import * as THREE from 'three';
import { CompanionDefinition, OwnedCompanion } from '../core/types';
import { COMPANIONS_DB } from '../data/companions';
import { AnimalRig } from '../world/AnimalRig';
import { WorldEnvironment } from '../world/WorldEnvironment';

export class CompanionManager {
  public roster: OwnedCompanion[] = [];
  private activeIndex: number = -1;

  public activeRig: AnimalRig | null = null;
  public worldPosition: THREE.Vector3 = new THREE.Vector3();
  public facingYaw: number = 0;

  private onChangeCallbacks: (() => void)[] = [];

  constructor(private scene: THREE.Scene, private world: WorldEnvironment) {}

  public get activeCompanion(): OwnedCompanion | null {
    if (this.activeIndex < 0 || this.activeIndex >= this.roster.length) return null;
    return this.roster[this.activeIndex];
  }

  public get activeDefinition(): CompanionDefinition | null {
    const comp = this.activeCompanion;
    if (!comp) return null;
    return COMPANIONS_DB[comp.speciesId] || null;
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
      this.scene.add(this.activeRig.root);
    }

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
    if (this.activeRig) {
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
    this.notifyChanged();
  }

  /** the companion steps out of the picture while a film plays */
  public setActiveVisible(v: boolean): void {
    if (this.activeRig) this.activeRig.root.visible = v;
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

  public awardCompanionXp(xpAmount: number): { leveledUp: boolean; newLevel: number; name: string } | null {
    const c = this.activeCompanion;
    if (!c) return null;

    c.xp += xpAmount;
    c.bond = Math.min(100, c.bond + 4);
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

    this.notifyChanged();
    return { leveledUp, newLevel: c.level, name: c.nickname };
  }

  public canMountActive(): boolean {
    const def = this.activeDefinition;
    if (!def || !this.activeRig) return false;
    return !def.visual.flies; // Quadrupeds (Direwolf, Lynx, Grizzly, Stag) are rideable!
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
    playerMoveRatio = 0
  ): void {
    if (!this.activeRig || !this.activeCompanion) return;

    // When the player is RIDING their companion mount, lock the beast directly beneath the player!
    if (isMounted && !inCombat && this.canMountActive()) {
      this.worldPosition.set(
        playerPos.x,
        this.world.getTerrainHeight(playerPos.x, playerPos.z),
        playerPos.z
      );
      this.facingYaw = playerYaw;
      this.activeRig.root.position.copy(this.worldPosition);
      this.activeRig.root.rotation.y = this.facingYaw;
      this.activeRig.updateAnimation(dt, playerMoveRatio > 0.05 ? Math.max(0.85, playerMoveRatio) : 0);
      return;
    }

    if (inCombat) {
      // Stand faithfully beside the player facing the opponent!
      const sideX = Math.cos(playerYaw) * 1.55;
      const sideZ = -Math.sin(playerYaw) * 1.55;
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
      this.activeRig.updateAnimation(dt, this.gaitOverride ?? 0, true);
      return;
    }

    // Desired follow point slightly behind and to the right of the player
    const followOffsetX = Math.cos(playerYaw) * 1.55 - Math.sin(playerYaw) * 1.45;
    const followOffsetZ = -Math.sin(playerYaw) * 1.55 - Math.cos(playerYaw) * 1.45;
    const desiredX = playerPos.x + followOffsetX;
    const desiredZ = playerPos.z + followOffsetZ;

    const dx = desiredX - this.worldPosition.x;
    const dz = desiredZ - this.worldPosition.z;
    const dist = Math.hypot(dx, dz);

    // Teleport catch-up if way too far behind
    if (dist > 22) {
      this.worldPosition.set(desiredX, this.world.getTerrainHeight(desiredX, desiredZ), desiredZ);
      this.activeRig.root.position.copy(this.worldPosition);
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
    }

    this.worldPosition.y = this.world.getTerrainHeight(this.worldPosition.x, this.worldPosition.z);
    this.activeRig.root.position.copy(this.worldPosition);
    this.activeRig.root.rotation.y = this.facingYaw;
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
      roster: this.roster.map((c) => ({ ...c })),
    };
  }

  public deserialize(data: ReturnType<CompanionManager['serialize']> | undefined, playerPos: THREE.Vector3): void {
    if (!data || !data.roster) return;
    this.roster = data.roster.map((c) => ({ ...c }));
    const idx = data.activeIndex ?? -1;
    if (idx >= 0 && idx < this.roster.length) {
      this.setActiveCompanion(idx, playerPos);
    } else {
      this.setActiveCompanion(-1, playerPos);
    }
  }
}
