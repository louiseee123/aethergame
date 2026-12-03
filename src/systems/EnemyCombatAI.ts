import { CombatAction, EnemyDefinition, SkillDefinition } from '../core/types';
import { SKILLS_DB } from '../data/skills';
import { CombatantSnapshot } from './DamageCalculator';
import { StatusEffectManager } from './StatusEffectManager';

export class EnemyCombatAI {
  public static chooseAction(
    enemyDef: EnemyDefinition,
    enemySnap: CombatantSnapshot,
    playerSnap: CombatantSnapshot,
    availableSkills: SkillDefinition[],
    cooldowns: Map<string, number>,
    remainingHeals: number
  ): CombatAction {
    const readySkills = availableSkills.filter((s) => (cooldowns.get(s.id) || 0) <= 0);
    const enemyHpPct = enemySnap.attributes.hp / enemySnap.attributes.maxHp;
    const playerHpPct = playerSnap.attributes.hp / playerSnap.attributes.maxHp;

    // 1. Emergency Heal check for Defensive, Marksman, Elite, and Boss archetypes
    if (remainingHeals > 0 && enemyHpPct <= 0.36) {
      const healBias =
        enemyDef.archetype === 'Defensive'
          ? 0.85
          : enemyDef.archetype === 'Boss' || enemyDef.archetype === 'Elite'
          ? 0.75
          : 0.55;
      if (Math.random() < healBias) {
        return { actor: 'enemy', type: 'item', itemId: 'health_potion', priority: 3 };
      }
    }

    // 1b. Bosses with a restorative move use it when hurt
    if (enemyDef.isBoss && enemyHpPct <= 0.6) {
      const heal = readySkills.find((s) => s.healFraction && s.powerMultiplier === 0);
      if (heal && Math.random() < 0.7) {
        return { actor: 'enemy', type: 'skill', skillId: heal.id, priority: heal.priority };
      }
    }

    // 2. Boss signature move below 65% HP (each Sovereign has its own)
    if (enemyDef.isBoss && enemyHpPct <= 0.65) {
      const signature = readySkills.find((s) => s.id === (enemyDef.signatureSkillId ?? 'aether_overdrive'));
      if (signature) {
        return { actor: 'enemy', type: 'skill', skillId: signature.id, priority: signature.priority };
      }
    }

    // 3. If Player HP is low (< 28%), prioritize Priority finishers (Quick Shot / Quick Slash) or guaranteed Precision Shot
    if (playerHpPct <= 0.28) {
      const priorityFinisher = readySkills.find((s) => s.priority > 0 && s.powerMultiplier > 0);
      if (priorityFinisher && Math.random() < 0.78) {
        return { actor: 'enemy', type: 'skill', skillId: priorityFinisher.id, priority: priorityFinisher.priority };
      }
      const heavyFinisher = readySkills.find((s) => s.powerMultiplier >= 1.3);
      if (heavyFinisher && enemyDef.archetype === 'Aggressive') {
        return { actor: 'enemy', type: 'skill', skillId: heavyFinisher.id, priority: heavyFinisher.priority };
      }
    }

    // 4. If Enemy is Weakened or hasn't buffed yet, consider Buff ability
    const isWeakened = StatusEffectManager.hasStatus(enemySnap.statuses, 'weakened');
    const isFocused = StatusEffectManager.hasStatus(enemySnap.statuses, 'focused');
    const buffSkill = readySkills.find((s) => s.powerMultiplier === 0 && !s.isCounterStance && !s.healFraction);
    if (buffSkill && (isWeakened || (!isFocused && enemyHpPct > 0.65 && Math.random() < 0.35))) {
      return { actor: 'enemy', type: 'skill', skillId: buffSkill.id, priority: buffSkill.priority };
    }

    // 5. Defensive / Swordfighter Counter Stance opportunity when expecting heavy player attack or mid-low HP
    const counterSkill = readySkills.find((s) => s.isCounterStance);
    if (
      counterSkill &&
      !StatusEffectManager.hasStatus(enemySnap.statuses, 'defensive') &&
      (enemyDef.archetype === 'Defensive' || enemyDef.archetype === 'Swordfighter' || (enemyDef.isBoss && (enemyDef.extraSkillIds ?? []).includes(counterSkill.id))) &&
      enemyHpPct < 0.95 &&
      Math.random() < (enemyDef.isBoss ? 0.4 : 0.45)
    ) {
      return { actor: 'enemy', type: 'skill', skillId: counterSkill.id, priority: counterSkill.priority };
    }

    // 6. Archetype-specific tactical preferences
    if (enemyDef.archetype === 'Basic') {
      // Mostly basic attacks with occasional simple skill
      if (readySkills.length > 0 && Math.random() < 0.32) {
        const pick = readySkills[0];
        return { actor: 'enemy', type: 'skill', skillId: pick.id, priority: pick.priority };
      }
      return { actor: 'enemy', type: 'attack', priority: 0 };
    }

    if (enemyDef.archetype === 'Aggressive') {
      const highPower = readySkills
        .filter((s) => s.powerMultiplier >= 1.2)
        .sort((a, b) => b.powerMultiplier - a.powerMultiplier);
      if (highPower.length > 0 && Math.random() < 0.75) {
        return { actor: 'enemy', type: 'skill', skillId: highPower[0].id, priority: highPower[0].priority };
      }
    }

    if (enemyDef.archetype === 'Marksman') {
      const snipeOrSuppress = readySkills.find(
        (s) => s.id === 'precision_shot' || s.id === 'suppressive_fire' || s.id === 'power_shot'
      );
      if (snipeOrSuppress && Math.random() < 0.72) {
        return {
          actor: 'enemy',
          type: 'skill',
          skillId: snipeOrSuppress.id,
          priority: snipeOrSuppress.priority,
        };
      }
    }

    if (enemyDef.archetype === 'Swordfighter' || enemyDef.archetype === 'Elite' || enemyDef.archetype === 'Boss') {
      const offensiveSkills = readySkills.filter((s) => s.powerMultiplier > 0);
      if (offensiveSkills.length > 0 && Math.random() < 0.75) {
        const chosen = offensiveSkills[Math.floor(Math.random() * offensiveSkills.length)];
        return {
          actor: 'enemy',
          type: 'skill',
          skillId: chosen.id,
          priority: chosen.priority,
        };
      }
    }

    // Default fallback: standard equipped weapon attack
    const fallbackSkill = readySkills.find((s) => SKILLS_DB[s.id]?.powerMultiplier > 0);
    if (fallbackSkill && Math.random() < 0.45) {
      return { actor: 'enemy', type: 'skill', skillId: fallbackSkill.id, priority: fallbackSkill.priority };
    }

    return { actor: 'enemy', type: 'attack', priority: 0 };
  }
}
