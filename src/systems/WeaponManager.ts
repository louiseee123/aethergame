import { EnchantmentId, HeroClassId, LootRarity, SkillDefinition, WeaponDefinition } from '../core/types';
import { canWield, classDef, classWeaponFor } from '../data/classes';
import { CELESTIAL_STAFF_MIGRATION } from '../data/classWeapons';
import { ENCHANTMENTS_DB } from '../data/enchantments';
import { SKILLS_DB } from '../data/skills';
import { cloneWeapon, getEffectiveWeaponDamage, RARITY_ORDER } from '../data/weapons';

export class WeaponManager {
  private ownedWeapons: WeaponDefinition[] = [];
  private equippedIndex: number = 0;
  private onWeaponChangeCallbacks: ((weapon: WeaponDefinition) => void)[] = [];
  /** the hero class: it decides which weapon families can be drawn */
  private heroClass: HeroClassId = 'samurai';

  constructor() {
    this.startKit('samurai', false);
  }

  public get cls(): HeroClassId {
    return this.heroClass;
  }

  /** can the hero's class wield this weapon? (only the player is restricted) */
  public canUse(w: WeaponDefinition | undefined): boolean {
    return !!w && canWield(this.heroClass, w);
  }

  public setClass(cls: HeroClassId): void {
    this.heroClass = cls;
  }

  /** the class's starting arsenal (a new game, or the class picker on the start screen) */
  public startKit(cls: HeroClassId, notify = true): void {
    this.heroClass = cls;
    const d = classDef(cls);
    this.ownedWeapons = d.starters.map((id) => cloneWeapon(id, 0));
    this.equippedIndex = Math.max(0, d.starters.indexOf(d.equip));
    if (notify) this.onWeaponChangeCallbacks.forEach((cb) => cb(this.equippedWeapon));
  }

  /** after a load / class change: never leave a weapon of another class in hand */
  public ensureUsableEquipped(): void {
    if (this.canUse(this.equippedWeapon)) return;
    let i = this.ownedWeapons.findIndex((w) => this.canUse(w));
    if (i < 0) {
      this.ownedWeapons.push(cloneWeapon(classDef(this.heroClass).equip, 0));
      i = this.ownedWeapons.length - 1;
    }
    this.equipByIndex(i);
  }

  /** Make sure these weapons are in the arsenal (used for newly delivered armory pieces). Returns the ones just added. */
  public ensureOwned(ids: string[]): WeaponDefinition[] {
    const added: WeaponDefinition[] = [];
    for (const id of ids) {
      if (!this.canUse(cloneWeapon(id, 0))) continue;
      if (!this.ownedWeapons.some((w) => w.id === id)) {
        const w = cloneWeapon(id, 0);
        this.ownedWeapons.push(w);
        added.push(w);
      }
    }
    return added;
  }

  public get equippedWeapon(): WeaponDefinition {
    return this.ownedWeapons[this.equippedIndex] || this.ownedWeapons[0];
  }

  public get weapons(): WeaponDefinition[] {
    return this.ownedWeapons;
  }

  public getEquippedIndex(): number {
    return this.equippedIndex;
  }

  public equipByIndex(index: number): boolean {
    if (index < 0 || index >= this.ownedWeapons.length) return false;
    if (!this.canUse(this.ownedWeapons[index])) return false;
    this.equippedIndex = index;
    const w = this.equippedWeapon;
    this.onWeaponChangeCallbacks.forEach((cb) => cb(w));
    return true;
  }

  public quickSwapCategory(): WeaponDefinition {
    const currentCat = this.equippedWeapon.category;
    const altIdx = this.ownedWeapons.findIndex((w) => w.category !== currentCat && this.canUse(w));
    if (altIdx !== -1) {
      this.equipByIndex(altIdx);
    } else if (this.ownedWeapons.length > 1) {
      for (let k = 1; k < this.ownedWeapons.length; k++) {
        const j = (this.equippedIndex + k) % this.ownedWeapons.length;
        if (this.canUse(this.ownedWeapons[j])) {
          this.equipByIndex(j);
          break;
        }
      }
    }
    return this.equippedWeapon;
  }

  public addWeapon(
    weaponId: string,
    upgradeLevel = 0,
    rolledRarity?: LootRarity
  ): { added: boolean; upgradedRarity: boolean; weapon: WeaponDefinition; duplicateGold: number } {
    // a roll the class can't wield becomes a weapon of its own family at the same tier
    weaponId = classWeaponFor(this.heroClass, weaponId);
    const existingIdx = this.ownedWeapons.findIndex((w) => w.id === weaponId);
    const created = cloneWeapon(weaponId, upgradeLevel, rolledRarity);
    if (existingIdx !== -1) {
      const existing = this.ownedWeapons[existingIdx];
      const oldRank = RARITY_ORDER.indexOf(existing.rarity);
      const newRank = RARITY_ORDER.indexOf(created.rarity);
      // If the player rolls a HIGHER RARITY version of an owned weapon, automatically upgrade its Rarity Tier!
      if (newRank > oldRank) {
        existing.rarity = created.rarity;
        if (existingIdx === this.equippedIndex) {
          this.onWeaponChangeCallbacks.forEach((cb) => cb(existing));
        }
        return { added: false, upgradedRarity: true, weapon: existing, duplicateGold: 0 };
      }
      return {
        added: false,
        upgradedRarity: false,
        weapon: existing,
        duplicateGold: Math.round(created.value * 0.45),
      };
    }
    this.ownedWeapons.push(created);
    return { added: true, upgradedRarity: false, weapon: created, duplicateGold: 0 };
  }

  public canAscendRarity(index: number): { canAscend: boolean; nextRarity?: LootRarity } {
    const weapon = this.ownedWeapons[index];
    if (!weapon) return { canAscend: false };
    const rank = RARITY_ORDER.indexOf(weapon.rarity);
    if (rank === -1 || rank >= RARITY_ORDER.length - 1 || (weapon.rarity === 'Mythic' && weapon.upgradeLevel < 5)) return { canAscend: false };
    return { canAscend: true, nextRarity: RARITY_ORDER[rank + 1] };
  }

  public ascendWeaponRarity(index: number): { success: boolean; weapon?: WeaponDefinition } {
    const weapon = this.ownedWeapons[index];
    if (!weapon) return { success: false };
    const rank = RARITY_ORDER.indexOf(weapon.rarity);
    if (!this.canAscendRarity(index).canAscend) return { success: false };
    weapon.rarity = RARITY_ORDER[rank + 1];
    if (index === this.equippedIndex) {
      this.onWeaponChangeCallbacks.forEach((cb) => cb(weapon));
    }
    return { success: true, weapon };
  }

  public upgradeWeapon(index: number): { success: boolean; weapon?: WeaponDefinition } {
    const weapon = this.ownedWeapons[index];
    if (!weapon || weapon.upgradeLevel >= 5) return { success: false };
    weapon.upgradeLevel += 1;
    if (index === this.equippedIndex) {
      this.onWeaponChangeCallbacks.forEach((cb) => cb(weapon));
    }
    return { success: true, weapon };
  }

  /** Resonance is a separate, bounded endgame track; tempering must be complete first. */
  public resonateWeapon(index: number): boolean {
    const weapon = this.ownedWeapons[index];
    if (!weapon || weapon.upgradeLevel < 5 || (weapon.resonanceLevel ?? 0) >= 5) return false;
    weapon.resonanceLevel = (weapon.resonanceLevel ?? 0) + 1;
    if (index === this.equippedIndex) this.onWeaponChangeCallbacks.forEach(cb => cb(weapon));
    return true;
  }

  public imbueEnchantment(index: number, enchantId: EnchantmentId): boolean {
    const weapon = this.ownedWeapons[index];
    if (!weapon || !ENCHANTMENTS_DB[enchantId]) return false;
    weapon.enchantmentId = enchantId;
    if (index === this.equippedIndex) {
      this.onWeaponChangeCallbacks.forEach((cb) => cb(weapon));
    }
    return true;
  }

  public getAvailableSkills(
    characterLevel: number,
    weapon: WeaponDefinition = this.equippedWeapon
  ): SkillDefinition[] {
    const list: SkillDefinition[] = [];
    for (const id of weapon.skillIds) {
      const s = SKILLS_DB[id];
      if (!s) continue;
      if (s.unlockLevel && characterLevel < s.unlockLevel) continue;
      list.push(s);
    }
    return list;
  }

  public getEffectiveDamage(weapon: WeaponDefinition = this.equippedWeapon): number {
    return getEffectiveWeaponDamage(weapon);
  }

  public onWeaponChanged(cb: (weapon: WeaponDefinition) => void): void {
    this.onWeaponChangeCallbacks.push(cb);
  }

  public serialize() {
    return {
      equippedIndex: this.equippedIndex,
      owned: this.ownedWeapons.map((w) => ({
        id: w.id,
        upgradeLevel: w.upgradeLevel,
        rarity: w.rarity,
        resonanceLevel: w.resonanceLevel ?? 0,
        enchantmentId: w.enchantmentId,
      })),
    };
  }

  public deserialize(data: ReturnType<WeaponManager['serialize']>): void {
    if (!data || !data.owned || data.owned.length === 0) return;
    this.ownedWeapons = data.owned.map((entry: { id: string; upgradeLevel: number; rarity?: LootRarity; resonanceLevel?: number; enchantmentId?: EnchantmentId }) => {
      const id = this.heroClass === 'celestial' ? (CELESTIAL_STAFF_MIGRATION[entry.id] ?? entry.id) : entry.id;
      const w = cloneWeapon(id, entry.upgradeLevel, entry.rarity);
      w.resonanceLevel = Number.isFinite(entry.resonanceLevel) ? Math.max(0, Math.min(5, Math.floor(entry.resonanceLevel!))) : 0;
      w.enchantmentId = entry.enchantmentId;
      return w;
    });
    this.equippedIndex = Math.min(data.equippedIndex, this.ownedWeapons.length - 1);
    this.ensureUsableEquipped();
    this.onWeaponChangeCallbacks.forEach((cb) => cb(this.equippedWeapon));
  }
}
