import { CharacterAttributes, HeroClassId } from '../core/types';
import { DEFAULT_LOOK, sanitizeLook } from '../data/heroLook';
import type { HeroLook } from '../data/heroLook';

export type UpgradableStat = 'maxHp' | 'attack' | 'defense' | 'speed' | 'accuracy' | 'critChance' | 'critDamage';

export class CharacterStats {
  public name: string = 'Finn Gillard';
  public coatColor: number = 0x5a463c;
  public hairColor: number = 0x2e211c;
  /** the hero class (old saves have none: they were the sword-wielding wanderer = Samurai) */
  public heroClass: HeroClassId = 'samurai';
  /** plate tone, eyes, helm style, cloak, build, voice (the start screen's Colour / Style tabs; old saves have the default look) */
  public look: HeroLook = { ...DEFAULT_LOOK };
  public level: number = 1;
  public xp: number = 0;
  public xpToNext: number = 80;
  public unspentStatPoints: number = 0;

  public base: CharacterAttributes = {
    maxHp: 120,
    hp: 120,
    attack: 16,
    defense: 12,
    speed: 14,
    accuracy: 98,
    critChance: 10,
    critDamage: 1.6,
  };

  public get hpRatio(): number {
    return Math.max(0, Math.min(1, this.base.hp / this.base.maxHp));
  }

  public heal(amount: number): number {
    const before = this.base.hp;
    this.base.hp = Math.min(this.base.maxHp, this.base.hp + Math.round(amount));
    return this.base.hp - before;
  }

  public fullRestore(): void {
    this.base.hp = this.base.maxHp;
  }

  public investStatPoint(stat: UpgradableStat): boolean {
    if (this.unspentStatPoints <= 0) return false;
    this.unspentStatPoints -= 1;

    switch (stat) {
      case 'maxHp':
        this.base.maxHp += 18;
        this.base.hp += 18;
        break;
      case 'attack':
        this.base.attack += 3;
        break;
      case 'defense':
        this.base.defense += 3;
        break;
      case 'speed':
        this.base.speed += 2;
        break;
      case 'accuracy':
        this.base.accuracy += 3;
        break;
      case 'critChance':
        this.base.critChance += 3;
        break;
      case 'critDamage':
        this.base.critDamage = Math.round((this.base.critDamage + 0.1) * 100) / 100;
        break;
    }
    return true;
  }

  public serialize() {
    return {
      name: this.name,
      coatColor: this.coatColor,
      hairColor: this.hairColor,
      heroClass: this.heroClass,
      look: { ...this.look },
      level: this.level,
      xp: this.xp,
      xpToNext: this.xpToNext,
      unspentStatPoints: this.unspentStatPoints,
      base: { ...this.base },
    };
  }

  public deserialize(data: ReturnType<CharacterStats['serialize']>): void {
    this.name = data.name;
    this.coatColor = data.coatColor;
    this.hairColor = data.hairColor;
    this.heroClass = ((data as { heroClass?: HeroClassId }).heroClass ?? 'samurai') as HeroClassId;
    this.look = sanitizeLook((data as { look?: Partial<HeroLook> }).look);
    this.level = data.level;
    this.xp = data.xp;
    this.xpToNext = data.xpToNext;
    this.unspentStatPoints = data.unspentStatPoints;
    this.base = { ...data.base };
  }
}
