import {
  CharacterAttributes,
  SkillDefinition,
  StatStageModifiers,
  StatusEffectInstance,
  WeaponDefinition,
} from '../core/types';
import { ENCHANTMENTS_DB } from '../data/enchantments';
import { getEffectiveWeaponCrit, getEffectiveWeaponDamage } from '../data/weapons';
import { StatusEffectManager } from './StatusEffectManager';

export interface CombatantSnapshot {
  name: string;
  level: number;
  attributes: CharacterAttributes;
  weapon: WeaponDefinition;
  stages: StatStageModifiers;
  statuses: StatusEffectInstance[];
  counterStanceActive: boolean;
}

export interface DamageCalculationResult {
  hit: boolean;
  isCritical: boolean;
  finalDamage: number;
  hitChanceUsed: number;
  counterDamageToAttacker: number;
}

/** Critical investment has diminishing returns; saved raw stats remain untouched. */
export const effectiveCritChance = (raw: number): number => Math.max(2, raw <= 30 ? raw : 30 + 35 * (1 - Math.exp(-(raw - 30) / 35)));
export const effectiveCritDamage = (raw: number): number => raw <= 1.8 ? Math.max(1, raw) : 1.8 + 0.7 * (1 - Math.exp(-(raw - 1.8) / 0.7));

/** Fighting above your level remains possible, but a large gap should be dangerous. */
export function levelDisadvantage(playerLevel: number, enemyLevel: number): number {
  const gap = Math.max(0, enemyLevel - playerLevel - 3);
  return Math.max(0.2, Math.pow(0.9, gap));
}

export class DamageCalculator {
  public static calculateEffectiveSpeed(c: CombatantSnapshot): number {
    const baseSpeed = Math.max(3, c.attributes.speed + c.weapon.speedModifier);
    const mult = StatusEffectManager.getStageMultiplier(c.stages.speed);
    return Math.round(baseSpeed * mult);
  }

  public static resolveAttack(
    attacker: CombatantSnapshot,
    defender: CombatantSnapshot,
    skill?: SkillDefinition
  ): DamageCalculationResult {
    // 1. Accuracy Check (Pokémon-inspired accuracy formula)
    const moveAccuracy = skill ? skill.accuracy : 95;
    let hitChance = 100;

    if (moveAccuracy < 900) {
      const weaponAccFactor = attacker.weapon.accuracy / 95;
      const charAccFactor = attacker.attributes.accuracy / 98;
      const stageAccMult =
        attacker.stages.accuracy >= 0
          ? (3 + attacker.stages.accuracy) / 3
          : 3 / (3 + Math.abs(attacker.stages.accuracy));

      const focusBonus = StatusEffectManager.hasStatus(attacker.statuses, 'focused') ? 15 : 0;
      hitChance = Math.min(100, Math.max(25, Math.round(moveAccuracy * weaponAccFactor * charAccFactor * stageAccMult + focusBonus)));

      const roll = Math.random() * 100;
      if (roll > hitChance) {
        return {
          hit: false,
          isCritical: false,
          finalDamage: 0,
          hitChanceUsed: hitChance,
          counterDamageToAttacker: 0,
        };
      }
    }

    // 2. Critical Hit Check (includes Weapon Rarity + Enchantment Crit Bonus!)
    const baseCrit =
      attacker.attributes.critChance +
      getEffectiveWeaponCrit(attacker.weapon) +
      (skill ? skill.critBonus : 0) +
      attacker.stages.critChance * 8 +
      (StatusEffectManager.hasStatus(attacker.statuses, 'focused') ? 20 : 0);

    const clampedCrit = effectiveCritChance(baseCrit);
    const isCritical = Math.random() * 100 < clampedCrit;

    // 3. Attack & Weapon Power
    const weaponDmg = getEffectiveWeaponDamage(attacker.weapon);
    const atkStageMult = StatusEffectManager.getStageMultiplier(attacker.stages.attack);
    let effectiveAtk = (attacker.attributes.attack * 1.15 + weaponDmg * 1.1) * atkStageMult;

    if (StatusEffectManager.hasStatus(attacker.statuses, 'weakened')) {
      effectiveAtk *= 0.75;
    }

    const skillMult = skill ? skill.powerMultiplier : 1.0;

    // 4. Defender Mitigation (Critical hits ignore positive defense stages like Pokémon!)
    const defStage = isCritical && defender.stages.defense > 0 ? 0 : defender.stages.defense;
    const defStageMult = StatusEffectManager.getStageMultiplier(defStage);
    const armorPen = skill?.armorPenetration ?? 0;
    const effectiveDef = Math.max(3, defender.attributes.defense * defStageMult * (1 - armorPen));

    // Balanced RPG mitigation curve so early enemies still deal some damage and defense feels meaningful
    const rawDamage = (effectiveAtk * skillMult) * (28 / (28 + effectiveDef));

    // 5. Status & Stance Modifiers on Defender
    let statusMod = 1.0;
    if (StatusEffectManager.hasStatus(defender.statuses, 'exposed')) {
      statusMod *= 1.3;
    }
    if (StatusEffectManager.hasStatus(defender.statuses, 'defensive')) {
      statusMod *= 0.7;
    }
    if (defender.counterStanceActive) {
      statusMod *= 0.5;
    }

    // 6. Critical Multiplier & Random Variation (0.90x - 1.08x)
    // Diminishing returns keep old high-crit saves viable without allowing uncapped one-hit builds.
    const critMult = isCritical ? effectiveCritDamage(attacker.attributes.critDamage) : 1.0;
    const randomVariance = 0.9 + Math.random() * 0.18;

    const finalDamage = Math.max(3, Math.round(rawDamage * statusMod * critMult * randomVariance));

    // Counter Stance retaliation damage
    let counterDamageToAttacker = 0;
    if (defender.counterStanceActive && finalDamage > 0) {
      const defWeaponDmg = getEffectiveWeaponDamage(defender.weapon);
      counterDamageToAttacker = Math.max(
        5,
        Math.round((defender.attributes.attack * 0.55 + defWeaponDmg * 0.5) * (0.92 + Math.random() * 0.16))
      );
    }

    return {
      hit: true,
      isCritical,
      finalDamage,
      hitChanceUsed: hitChance,
      counterDamageToAttacker,
    };
  }
}
