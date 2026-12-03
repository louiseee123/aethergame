import { CombatAction } from '../core/types';
import { SKILLS_DB } from '../data/skills';
import { CombatantSnapshot, DamageCalculator } from './DamageCalculator';

export class TurnManager {
  public static resolveActionPriority(action: CombatAction): number {
    if (action.type === 'item' || action.type === 'capture' || action.type === 'escape') {
      return 3; // Items, Capture Orbs, and Escape attempts resolve at top priority like Pokémon
    }
    if (action.type === 'companion_cmd') {
      return 1; // Coordinated companion command acts swiftly
    }
    if (action.type === 'skill' && action.skillId && SKILLS_DB[action.skillId]) {
      return SKILLS_DB[action.skillId].priority;
    }
    return 0;
  }

  public static determineTurnOrder(
    playerAction: CombatAction,
    enemyAction: CombatAction,
    playerSnap: CombatantSnapshot,
    enemySnap: CombatantSnapshot
  ): [CombatAction, CombatAction] {
    const pPrio = TurnManager.resolveActionPriority(playerAction);
    const ePrio = TurnManager.resolveActionPriority(enemyAction);

    playerAction.priority = pPrio;
    enemyAction.priority = ePrio;

    if (pPrio !== ePrio) {
      return pPrio > ePrio ? [playerAction, enemyAction] : [enemyAction, playerAction];
    }

    const pSpeed = DamageCalculator.calculateEffectiveSpeed(playerSnap);
    const eSpeed = DamageCalculator.calculateEffectiveSpeed(enemySnap);

    if (pSpeed > eSpeed) {
      return [playerAction, enemyAction];
    }
    if (eSpeed > pSpeed) {
      return [enemyAction, playerAction];
    }
    // Speed tie: 50/50 coin flip
    return Math.random() < 0.5 ? [playerAction, enemyAction] : [enemyAction, playerAction];
  }
}
