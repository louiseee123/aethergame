import { QuestObjective } from '../core/types';
import { CharacterStats } from './CharacterStats';
import { CompanionManager } from './CompanionManager';
import { EquipmentManager } from './EquipmentManager';
import { InventoryManager } from './InventoryManager';
import { WeaponManager } from './WeaponManager';

const SAVE_STORAGE_KEY = 'iron_and_aether_rpg_save_v3';

export interface SavePayload {
  timestamp: number;
  currentIslandIndex?: number;
  unlockedIslandIndex?: number;
  playerPos: { x: number; y: number; z: number };
  stats: ReturnType<CharacterStats['serialize']>;
  weapons: ReturnType<WeaponManager['serialize']>;
  equipment?: ReturnType<EquipmentManager['serialize']>;
  inventory: ReturnType<InventoryManager['serialize']>;
  companions?: ReturnType<CompanionManager['serialize']>;
  defeatedEnemyIds: string[];
  usedInteractableIds: string[];
  /** islands whose monster has been felled */
  monstersSlain?: number[];
  /** islands whose lair seal has been broken */
  lairsOpened?: number[];
  /** lair runes found in hoards */
  knownRunes?: string[];
  /** treats thrown into the Moon Pond so far (the Aether Koi comes up at five) */
  moonFed?: number;
  quests: QuestObjective[];
  /** day/night clock (hours 0..24) */
  timeOfDay?: number;
}

export class SaveSystem {
  public static hasSave(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_STORAGE_KEY));
    } catch {
      return false;
    }
  }

  public static save(payload: SavePayload): boolean {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  public static load(): SavePayload | null {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavePayload;
    } catch {
      return null;
    }
  }
}
