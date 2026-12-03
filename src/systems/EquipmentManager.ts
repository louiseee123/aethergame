import { ArmorDefinition, EnchantmentId } from '../core/types';
import { cloneArmor } from '../data/armors';
import { ENCHANTMENTS_DB } from '../data/enchantments';

export interface CombinedGearBonuses {
  bonusMaxHp: number;
  bonusDefense: number;
  bonusAttack: number;
  bonusSpeed: number;
  bonusCritChance: number;
  thornsReflectFraction: number;
  turnRegenPct: number;
}

export class EquipmentManager {
  public ownedHats: ArmorDefinition[] = [];
  public ownedArmors: ArmorDefinition[] = [];

  private equippedHatIndex: number = 0;   // -1 means no hat equipped
  private equippedArmorIndex: number = 0; // -1 means no chest armor equipped
  private onChangeCallbacks: (() => void)[] = [];

  constructor() {
    // Starter hat & light brigandine vest are owned (swap them in from the Wardrobe) but NOT worn by default,
    // so the Wandering Wind Ronin shows his bare chest, harness, pauldron and windswept ponytail.
    this.ownedHats = [cloneArmor('watchman_tricorn')];
    this.ownedArmors = [cloneArmor('frontier_brigandine')];
    this.equippedHatIndex = -1;
    this.equippedArmorIndex = -1;
  }

  public get hats(): ArmorDefinition[] {
    return this.ownedHats;
  }

  public get armors(): ArmorDefinition[] {
    return this.ownedArmors;
  }

  public get equippedHat(): ArmorDefinition | null {
    if (this.equippedHatIndex < 0 || this.equippedHatIndex >= this.ownedHats.length) return null;
    return this.ownedHats[this.equippedHatIndex];
  }

  public get equippedArmor(): ArmorDefinition | null {
    if (this.equippedArmorIndex < 0 || this.equippedArmorIndex >= this.ownedArmors.length) return null;
    return this.ownedArmors[this.equippedArmorIndex];
  }

  public getEquippedHatIndex(): number {
    return this.equippedHatIndex;
  }

  public getEquippedArmorIndex(): number {
    return this.equippedArmorIndex;
  }

  public ownsGear(armorId: string): boolean {
    return (
      this.ownedHats.some((h) => h.id === armorId) ||
      this.ownedArmors.some((a) => a.id === armorId)
    );
  }

  public equipHat(index: number): void {
    if (index < -1 || index >= this.ownedHats.length) return;
    this.equippedHatIndex = index;
    this.notify();
  }

  public equipHatByIndex(index: number): void {
    this.equipHat(index);
  }

  public equipArmor(index: number): void {
    if (index < -1 || index >= this.ownedArmors.length) return;
    this.equippedArmorIndex = index;
    this.notify();
  }

  public equipArmorByIndex(index: number): void {
    this.equipArmor(index);
  }

  public addGear(armorId: string): { added: boolean; item: ArmorDefinition; duplicateGold: number } {
    const item = cloneArmor(armorId);
    const targetList = item.slot === 'head' ? this.ownedHats : this.ownedArmors;
    const existing = targetList.find((g) => g.id === armorId);
    if (existing) {
      return { added: false, item: existing, duplicateGold: Math.round(item.value * 0.45) };
    }
    targetList.push(item);
    this.notify();
    return { added: true, item, duplicateGold: 0 };
  }

  public imbueEnchantment(slot: 'head' | 'body', index: number, enchantId: EnchantmentId): boolean {
    const list = slot === 'head' ? this.ownedHats : this.ownedArmors;
    const gear = list[index];
    if (!gear || !ENCHANTMENTS_DB[enchantId]) return false;
    gear.enchantmentId = enchantId;
    this.notify();
    return true;
  }

  public getCombinedBonuses(): CombinedGearBonuses {
    const totals: CombinedGearBonuses = {
      bonusMaxHp: 0,
      bonusDefense: 0,
      bonusAttack: 0,
      bonusSpeed: 0,
      bonusCritChance: 0,
      thornsReflectFraction: 0,
      turnRegenPct: 0,
    };

    for (const gear of [this.equippedHat, this.equippedArmor]) {
      if (!gear) continue;
      totals.bonusMaxHp += gear.bonusMaxHp;
      totals.bonusDefense += gear.bonusDefense;
      totals.bonusAttack += gear.bonusAttack;
      totals.bonusSpeed += gear.bonusSpeed;
      totals.bonusCritChance += gear.bonusCritChance;

      if (gear.enchantmentId && ENCHANTMENTS_DB[gear.enchantmentId]) {
        const enc = ENCHANTMENTS_DB[gear.enchantmentId];
        totals.bonusAttack += enc.bonusAttack || 0;
        totals.bonusDefense += enc.bonusDefense || 0;
        totals.bonusSpeed += enc.bonusSpeed || 0;
        totals.bonusCritChance += enc.bonusCritChance || 0;
        totals.thornsReflectFraction += enc.thornsReflectFraction || 0;
        totals.turnRegenPct += enc.turnRegenPct || 0;
      }
    }

    return totals;
  }

  public onChanged(cb: () => void): void {
    this.onChangeCallbacks.push(cb);
  }

  public onEquipmentChanged(
    cb: (hat: ArmorDefinition | null, armor: ArmorDefinition | null) => void
  ): void {
    this.onChangeCallbacks.push(() => cb(this.equippedHat, this.equippedArmor));
  }

  private notify(): void {
    this.onChangeCallbacks.forEach((cb) => cb());
  }

  public serialize() {
    return {
      equippedHatIndex: this.equippedHatIndex,
      equippedArmorIndex: this.equippedArmorIndex,
      hats: this.ownedHats.map((h) => ({ id: h.id, enchantmentId: h.enchantmentId })),
      armors: this.ownedArmors.map((a) => ({ id: a.id, enchantmentId: a.enchantmentId })),
    };
  }

  public deserialize(data: ReturnType<EquipmentManager['serialize']> | undefined): void {
    if (!data) return;
    if (data.hats && data.hats.length > 0) {
      this.ownedHats = data.hats.map((entry) => {
        const g = cloneArmor(entry.id);
        g.enchantmentId = entry.enchantmentId;
        return g;
      });
    }
    if (data.armors && data.armors.length > 0) {
      this.ownedArmors = data.armors.map((entry) => {
        const g = cloneArmor(entry.id);
        g.enchantmentId = entry.enchantmentId;
        return g;
      });
    }
    this.equippedHatIndex = Math.min(data.equippedHatIndex ?? 0, this.ownedHats.length - 1);
    this.equippedArmorIndex = Math.min(data.equippedArmorIndex ?? 0, this.ownedArmors.length - 1);
    this.notify();
  }
}
