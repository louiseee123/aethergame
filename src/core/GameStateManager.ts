import { GameState } from './types';

export type GameStateChangeListener = (next: GameState, prev: GameState) => void;

export class GameStateManager {
  private currentState: GameState = GameState.Exploration;
  private listeners: GameStateChangeListener[] = [];

  public get state(): GameState {
    return this.currentState;
  }

  public isExplorationAllowed(): boolean {
    return (
      this.currentState === GameState.Exploration ||
      this.currentState === GameState.EnemyDetected
    );
  }

  public isInEncounterSequence(): boolean {
    return (
      this.currentState === GameState.EnemyApproaching ||
      this.currentState === GameState.DuelInitiation ||
      this.currentState === GameState.Combat ||
      this.currentState === GameState.Victory ||
      this.currentState === GameState.Defeat ||
      this.currentState === GameState.ReturningToExploration
    );
  }

  public transitionTo(next: GameState): boolean {
    if (this.currentState === next) return false;

    const prev = this.currentState;
    // Prevent conflicting invalid transitions
    if (
      prev === GameState.Combat &&
      (next === GameState.EnemyDetected || next === GameState.EnemyApproaching)
    ) {
      return false;
    }

    this.currentState = next;
    for (const fn of this.listeners) {
      fn(next, prev);
    }
    return true;
  }

  public onChange(listener: GameStateChangeListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}
