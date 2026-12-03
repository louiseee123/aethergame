import { CharacterStats } from './CharacterStats';

export interface LevelUpResult {
  levelsGained: number;
  newLevel: number;
  statPointsAwarded: number;
  unlockedMessage?: string;
}

export class ExperienceManager {
  public static calculateXpForLevel(level: number): number {
    return Math.round(80 * Math.pow(1.32, level - 1));
  }

  public static awardXp(stats: CharacterStats, amount: number): LevelUpResult {
    stats.xp += amount;
    let levelsGained = 0;
    let statPointsAwarded = 0;
    const messages: string[] = [];

    while (stats.xp >= stats.xpToNext) {
      stats.xp -= stats.xpToNext;
      stats.level += 1;
      levelsGained += 1;
      stats.xpToNext = ExperienceManager.calculateXpForLevel(stats.level);

      // Automatic baseline RPG growth per level
      stats.base.maxHp += 14;
      stats.base.hp = stats.base.maxHp; // Full heal on level up
      stats.base.attack += 2;
      stats.base.defense += 2;
      stats.base.speed += 1;

      // Award 3 customizable attribute points per level
      stats.unspentStatPoints += 3;
      statPointsAwarded += 3;

      if (stats.level === 3) {
        messages.push('Unlocked Lv.3 Mastery Skills: Deadeye Sight & Aether Temper!');
      }
    }

    return {
      levelsGained,
      newLevel: stats.level,
      statPointsAwarded,
      unlockedMessage: messages.length > 0 ? messages.join(' ') : undefined,
    };
  }
}
