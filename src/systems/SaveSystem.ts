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
  /** A corrupt save still deserves an overwrite warning. */
  public static hasStoredSave(): boolean {
    try { return localStorage.getItem(SAVE_STORAGE_KEY) !== null; } catch { return false; }
  }

  public static hasSave(): boolean {
    const save = this.load();
    if (!save || typeof save !== 'object' || !save.stats || !save.stats.base || !save.weapons || !save.inventory || !save.playerPos) return false;
    const obj = (v: unknown): boolean => !!v && typeof v === 'object' && !Array.isArray(v);
    const optionalArray = (v: unknown): boolean => v == null || Array.isArray(v);
    const entries = (v: unknown): boolean => v == null || (Array.isArray(v) && v.every(obj));
    const optionalFinite = (v: unknown): boolean => v == null || Number.isFinite(v);
    return obj(save.stats) && obj(save.stats.base) && obj(save.weapons) && obj(save.inventory) &&
      typeof save.stats.name === 'string' && Number.isFinite(save.stats.coatColor) && Number.isFinite(save.stats.hairColor) &&
      [save.playerPos.x, save.playerPos.y, save.playerPos.z, save.stats.level, save.stats.xp, save.stats.xpToNext, save.stats.unspentStatPoints,
        save.stats.base.maxHp, save.stats.base.hp, save.stats.base.attack, save.stats.base.defense, save.stats.base.speed,
        save.stats.base.accuracy, save.stats.base.critChance, save.stats.base.critDamage].every(Number.isFinite) &&
      optionalFinite(save.currentIslandIndex) && optionalFinite(save.unlockedIslandIndex) && optionalFinite(save.timeOfDay) &&
      optionalArray(save.defeatedEnemyIds) && optionalArray(save.usedInteractableIds) && optionalArray(save.monstersSlain) && optionalArray(save.lairsOpened) && optionalArray(save.knownRunes) &&
      optionalArray(save.quests) && entries(save.weapons.owned) && entries(save.inventory.entries) &&
      (!save.equipment || (obj(save.equipment) && entries(save.equipment.hats) && entries(save.equipment.armors))) &&
      (!save.companions || (obj(save.companions) && optionalArray(save.companions.roster)));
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
