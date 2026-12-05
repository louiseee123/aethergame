import { CharacterAttributes, HeroClassId } from '../core/types';
import { DEFAULT_LOOK, sanitizeLook } from '../data/heroLook';
import type { HeroLook } from '../data/heroLook';
import { TALENT_TREES, talentNode } from '../data/talents';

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
  /** Class arts are earned separately from attribute points; old saves gain points retroactively. */
  public talentUnlocked: string[] = [];
  public talentSlots: (string | null)[] = [null, null, null, null];

  public get talentPoints(): number {
    return Math.max(0, Math.min(18, 1 + Math.floor((Math.max(1, this.level) - 1) / 2)) - this.talentUnlocked.length);
  }

  public learnTalent(id: string): boolean {
    const node = talentNode(this.heroClass, id);
    if (!node || this.talentUnlocked.includes(id) || this.talentPoints < 1 || this.level < node.level || (node.prerequisite && !this.talentUnlocked.includes(node.prerequisite))) return false;
    this.talentUnlocked.push(id);
    const slot = this.talentSlots.indexOf(null);
    if (slot !== -1) this.talentSlots[slot] = id;
    return true;
  }

  /** Assign, move, swap or clear a learned art. */
  public assignTalent(id: string, slot: number): boolean {
    if (!Number.isInteger(slot) || slot < 0 || slot >= 4 || !this.talentUnlocked.includes(id) || !talentNode(this.heroClass, id)) return false;
    const old = this.talentSlots.indexOf(id);
    if (old === slot) this.talentSlots[slot] = null;
    else {
      if (old !== -1) this.talentSlots[old] = this.talentSlots[slot];
      this.talentSlots[slot] = id;
    }
    return true;
  }

  public resetTalents(): void {
    this.talentUnlocked = [];
    this.talentSlots = [null, null, null, null];
  }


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
        this.base.critChance = Math.round((this.base.critChance + 0.5) * 100) / 100;
        break;
      case 'critDamage':
        this.base.critDamage = Math.round((this.base.critDamage + 0.05) * 100) / 100;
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
      talentUnlocked: [...this.talentUnlocked],
      talentSlots: [...this.talentSlots],
      base: { ...this.base },
    };
  }

  public deserialize(data: ReturnType<CharacterStats['serialize']>): void {
    this.name = data.name;
    this.coatColor = data.coatColor;
    this.hairColor = data.hairColor;
    const cls = (data as { heroClass?: HeroClassId }).heroClass ?? 'samurai';
    this.heroClass = TALENT_TREES[cls] ? cls : 'samurai';
    this.look = sanitizeLook((data as { look?: Partial<HeroLook> }).look);
    this.level = data.level;
    this.xp = data.xp;
    this.xpToNext = data.xpToNext;
    this.unspentStatPoints = data.unspentStatPoints;
    this.base = { ...data.base };
    // Unknown, duplicate, foreign, over-budget or prerequisite-less nodes cannot leak into combat.
    const saved = Array.isArray(data.talentUnlocked) ? data.talentUnlocked : [];
    this.talentUnlocked = [];
    const budget = Math.min(18, 1 + Math.floor((Math.max(1, this.level) - 1) / 2));
    for (const node of TALENT_TREES[this.heroClass] ?? []) {
      if (saved.includes(node.id) && this.talentUnlocked.length < budget && this.level >= node.level && (!node.prerequisite || this.talentUnlocked.includes(node.prerequisite))) this.talentUnlocked.push(node.id);
    }
    const slots = Array.isArray(data.talentSlots) ? data.talentSlots : [];
    const used = new Set<string>();
    this.talentSlots = Array.from({ length: 4 }, (_, i) => {
      const id = slots[i];
      if (typeof id !== 'string' || !this.talentUnlocked.includes(id) || used.has(id)) return null;
      used.add(id);
      return id;
    });
  }
}
