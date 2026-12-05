import { StatBuffKey, StatStageModifiers, StatusEffectId, StatusEffectInstance } from '../core/types';

const STATUS_META: Record<StatusEffectId, { name: string; description: string }> = {
  bleeding: {
    name: 'Bleeding',
    description: 'Loses 9% Max HP each turn (3% against bosses, further reduced by a level gap).',
  },
  stunned: {
    name: 'Stunned',
    description: 'Cannot perform an action this turn.',
  },
  weakened: {
    name: 'Weakened',
    description: 'Attack power reduced by 25%.',
  },
  exposed: {
    name: 'Exposed',
    description: 'Incoming damage increased by 30%.',
  },
  focused: {
    name: 'Focused',
    description: '+15% Accuracy and +20% Critical Hit chance.',
  },
  defensive: {
    name: 'Defensive',
    description: 'Incoming damage reduced by 30%.',
  },
};

export class StatusEffectManager {
  public static createEmptyStages(): StatStageModifiers {
    return {
      attack: 0,
      defense: 0,
      speed: 0,
      accuracy: 0,
      critChance: 0,
    };
  }

  public static applyStageChange(
    stages: StatStageModifiers,
    stat: StatBuffKey,
    delta: number
  ): { appliedDelta: number; newStage: number; capped: boolean } {
    const prev = stages[stat];
    const next = Math.max(-3, Math.min(3, prev + delta));
    stages[stat] = next;
    return {
      appliedDelta: next - prev,
      newStage: next,
      capped: next === prev,
    };
  }

  public static getStageMultiplier(stage: number): number {
    // Pokémon-style stage multipliers from -3 to +3
    if (stage >= 0) {
      return (2 + stage) / 2; // 0->1.0, +1->1.5, +2->2.0, +3->2.5
    }
    return 2 / (2 + Math.abs(stage)); // -1->0.67, -2->0.5, -3->0.4
  }

  public static addOrRefreshStatus(
    list: StatusEffectInstance[],
    id: StatusEffectId,
    turns: number
  ): { applied: boolean; refreshed: boolean; instance: StatusEffectInstance } {
    const meta = STATUS_META[id];
    const existing = list.find((s) => s.id === id);
    if (existing) {
      // Non-stacking rule: refreshes duration to max of current or new turns
      existing.turnsRemaining = Math.max(existing.turnsRemaining, turns);
      return { applied: true, refreshed: true, instance: existing };
    }
    const created: StatusEffectInstance = {
      id,
      name: meta.name,
      turnsRemaining: turns,
      potency: 1,
      description: meta.description,
    };
    list.push(created);
    return { applied: true, refreshed: false, instance: created };
  }

  public static hasStatus(list: StatusEffectInstance[], id: StatusEffectId): boolean {
    return list.some((s) => s.id === id && s.turnsRemaining > 0);
  }

  public static removeNegativeStatuses(list: StatusEffectInstance[]): StatusEffectInstance[] {
    const negatives: StatusEffectId[] = ['bleeding', 'stunned', 'weakened', 'exposed'];
    return list.filter((s) => !negatives.includes(s.id));
  }

  public static processEndOfTurn(
    combatantName: string,
    maxHp: number,
    currentHp: number,
    list: StatusEffectInstance[],
    bleedFraction = 0.09
  ): { newHp: number; bleedDamage: number; logs: string[]; remaining: StatusEffectInstance[] } {
    let hp = currentHp;
    let bleedDamage = 0;
    const logs: string[] = [];

    for (const s of list) {
      if (s.id === 'bleeding' && hp > 0) {
        bleedDamage = Math.max(4, Math.round(maxHp * bleedFraction));
        hp = Math.max(0, hp - bleedDamage);
        logs.push(`${combatantName} suffers ${bleedDamage} damage from Bleeding!`);
      }
      s.turnsRemaining -= 1;
      if (s.turnsRemaining <= 0) {
        logs.push(`${combatantName}'s ${s.name} status wore off.`);
      }
    }

    const remaining = list.filter((s) => s.turnsRemaining > 0);
    return { newHp: hp, bleedDamage, logs, remaining };
  }
}
