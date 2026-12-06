export enum GameState {
  Exploration = 'Exploration',
  EnemyDetected = 'EnemyDetected',
  EnemyApproaching = 'EnemyApproaching',
  DuelInitiation = 'DuelInitiation',
  Combat = 'Combat',
  Victory = 'Victory',
  Defeat = 'Defeat',
  ReturningToExploration = 'ReturningToExploration',
}

export type WeaponCategory = 'firearm' | 'melee';

export type WeaponSubType =
  | 'Pistol'
  | 'Revolver'
  | 'Shotgun'
  | 'Assault Rifle'
  | 'Sniper Rifle'
  | 'Plasma Cannon'
  | 'Gatling Carbine'
  | 'Rail-Arbalest'
  | 'Short Sword'
  | 'Katana'
  | 'Longsword'
  | 'Heavy Blade'
  | 'Dual Blades'
  | 'Aether Scythe'
  | 'Halberd'
  | 'Twinblade'
  | 'Spear'
  | 'Bow'
  | 'Staff'
  | 'Light'
  | 'Gauntlet'
  | 'Wraith Blades';

/** the six hero classes (chosen on the start screen; each wields only certain weapon types) */
export type HeroClassId = 'samurai' | 'marksman' | 'cavalier' | 'mage' | 'assassin' | 'celestial' | 'boxer';

export type LootRarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Masterwork' | 'Legendary' | 'Mythic' | 'Ascendant';

export type EnchantmentId =
  | 'blaze_edge'
  | 'frost_coil'
  | 'voltaic_surge'
  | 'vampiric_siphon'
  | 'deadeye_rune'
  | 'bulwark_ward'
  | 'gale_strider'
  | 'thorns_aegis'
  // the ten lair runes: one per island, found only in the hoard behind each island's monster
  | 'heartwood_bloom'
  | 'sunsting_venom'
  | 'wyrmfrost_fang'
  | 'magma_heart'
  | 'hydra_bloom'
  | 'stormglass_wing'
  | 'oni_crimson_moon'
  | 'abyssal_tide'
  | 'gilded_halo'
  | 'event_horizon';

export interface EnchantmentDefinition {
  id: EnchantmentId;
  name: string;
  targetType: 'weapon' | 'gear';
  rarity: LootRarity;
  description: string;
  glowColor: number;
  cssColor: string;
  costGold: number;
  costShards: number;
  bonusAttack?: number;
  bonusDefense?: number;
  bonusSpeed?: number;
  bonusCritChance?: number;
  bonusDamageMult?: number; // e.g., 0.14 = +14% elemental weapon damage
  lifestealFraction?: number; // e.g., 0.22 = heal 22% of dealt damage
  thornsReflectFraction?: number; // e.g., 0.18 = reflect 18% incoming hit
  turnRegenPct?: number; // e.g., 0.06 = regenerate 6% max HP per turn
  onHitStatus?: { id: StatusEffectId; turns: number; chance: number };
}

export type HeadgearModelStyle =
  | 'none'
  | 'tricorn'
  | 'tophat'
  | 'hood'
  | 'helm'
  | 'crown_helm'
  | 'bandana'
  | 'plumed_cavalier';

export type ArmorModelStyle =
  | 'none'
  | 'brigandine_vest'
  | 'clockwork_harness'
  | 'sunspire_plate'
  | 'shadow_mantle'
  | 'inquisitor_aegis';

export type EquipmentSlot = 'head' | 'body';

export interface ArmorDefinition {
  id: string;
  name: string;
  slot: EquipmentSlot;
  rarity: LootRarity;
  lore: string;
  value: number;
  bonusMaxHp: number;
  bonusDefense: number;
  bonusAttack: number;
  bonusSpeed: number;
  bonusCritChance: number;
  enchantmentId?: EnchantmentId;
  visual: {
    headStyle?: HeadgearModelStyle;
    armorStyle?: ArmorModelStyle;
    primaryColor: number;
    accentColor: number;
  };
}

export type StatusEffectId =
  | 'bleeding'
  | 'stunned'
  | 'weakened'
  | 'exposed'
  | 'focused'
  | 'defensive';

export interface StatusEffectInstance {
  id: StatusEffectId;
  name: string;
  turnsRemaining: number;
  potency: number;
  description: string;
}

export type StatBuffKey = 'attack' | 'defense' | 'speed' | 'accuracy' | 'critChance';

export interface StatStageModifiers {
  attack: number;     // -3 to +3 stages
  defense: number;    // -3 to +3 stages
  speed: number;      // -3 to +3 stages
  accuracy: number;   // -3 to +3 stages
  critChance: number; // -3 to +3 stages
}

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  weaponCategory: WeaponCategory | 'any';
  powerMultiplier: number; // 0 for pure buff/status skills
  accuracy: number;        // 1 - 100 (or 999 for guaranteed)
  priority: number;        // 0 = normal, +1 = quick, -1 = heavy, +2 = stance
  critBonus: number;       // extra % crit chance
  armorPenetration?: number; // 0 to 1 fraction of enemy defense ignored
  isCounterStance?: boolean; // reduces incoming damage and counters melee/ranged
  cooldown: number;        // turns
  unlockLevel?: number;
  selfStatus?: { id: StatusEffectId; turns: number; chance: number };
  targetStatus?: { id: StatusEffectId; turns: number; chance: number };
  selfBuff?: { stat: StatBuffKey; stages: number };
  targetDebuff?: { stat: StatBuffKey; stages: number };
  healFraction?: number;
  animationType:
    | 'shoot'
    | 'rapid_shoot'
    | 'snipe'
    | 'fan_fire'
    | 'jump_shot'
    | 'slash'
    | 'heavy_slash'
    | 'thrust'
    | 'jump_slash'
    | 'spin_slash'
    | 'stance'
    | 'buff';
}

export interface WeaponDefinition {
  id: string;
  name: string;
  subType: WeaponSubType;
  category: WeaponCategory;
  lore: string;
  baseDamage: number;
  accuracy: number;      // e.g. 95
  critChance: number;    // e.g. 10 (%)
  speedModifier: number; // e.g. +4 or -3
  upgradeLevel: number;
  /** Optional post-forge progression; missing in older saves. */
  resonanceLevel?: number;
  enchantmentId?: EnchantmentId;
  rarity: LootRarity;
  value: number;
  skillIds: string[];
  visualStyle: {
    primaryColor: number;
    accentColor: number;
    barrelOrBladeLength: number;
  };
}

export type ItemCategory = 'healing' | 'consumable' | 'capture' | 'material' | 'quest';

export interface ItemDefinition {
  id: string;
  name: string;
  category: ItemCategory;
  rarity?: LootRarity;
  description: string;
  usableInCombat: boolean;
  usableInWorld: boolean;
  healAmount?: number;
  healPercent?: number;
  cureStatuses?: boolean;
  combatBuff?: { stat: StatBuffKey; stages: number };
  guaranteedEscape?: boolean;
  capturePower?: number; // Multiplier for capturing wild beasts (e.g., 1.0, 1.75, 2.6)
  value: number;
}

export interface InventoryEntry {
  itemId: string;
  quantity: number;
}

export interface CharacterAttributes {
  maxHp: number;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  accuracy: number;     // Base % bonus or base 100
  critChance: number;   // Base % e.g. 8
  critDamage: number;   // Multiplier e.g. 1.6 (160%)
}

export type EnemyArchetype =
  | 'Basic'
  | 'Aggressive'
  | 'Defensive'
  | 'Marksman'
  | 'Swordfighter'
  | 'Elite'
  | 'Boss'
  | 'WildBeast';

export type CompanionSpecies = 'wolf' | 'hawk' | 'lynx' | 'bear' | 'stag' | 'dragon' | 'koi' | 'manta' | 'serpent' | 'angler';

/**
 * One step of a beast's evolution. The stat multipliers are relative to the form before it (so two stages compound); the
 * look (size / colours / signature move) is absolute: `companionDefAt()` bakes a stage into a plain CompanionDefinition.
 */
export interface CompanionEvolutionStage {
  name: string;
  title: string;
  lore: string;
  /** level and bond the beast must have reached */
  level: number;
  bond: number;
  /** Aether Shards spent on the ritual */
  shards: number;
  hpMult: number;
  attackMult: number;
  defenseMult: number;
  speedMult: number;
  /** size change of the evolved form */
  scaleMult: number;
  /** recoloured form (a colour that is left out keeps the previous form's) */
  primaryColor?: number;
  secondaryColor?: number;
  eyeOrGlowColor?: number;
  /** the stronger signature move of this form */
  signatureSkill: CompanionDefinition['signatureSkill'];
}

export interface CompanionDefinition {
  id: string;
  species: CompanionSpecies;
  name: string;
  title: string;
  rarity: LootRarity;
  lore: string;
  /** 0 = the base form; 1.. = the evolved form this definition stands for (set by companionDefAt) */
  stage?: number;
  /** the forms this beast can evolve into (index 0 = the first evolution) */
  evolutions?: CompanionEvolutionStage[];
  baseHp: number;
  baseAttack: number;
  baseDefense: number;
  baseSpeed: number;
  baseCatchRate: number; // Base % at low HP
  passiveAuraText: string;
  passiveBonus: {
    attackBonus?: number;
    defenseBonus?: number;
    speedBonus?: number;
    critBonus?: number;
  };
  signatureSkill: {
    name: string;
    description: string;
    powerMultiplier: number;
    cooldown: number;
    targetStatus?: { id: StatusEffectId; turns: number; chance: number };
    targetDebuff?: { stat: StatBuffKey; stages: number };
    playerBuff?: { stat: StatBuffKey; stages: number };
    healPlayerAmount?: number;
  };
  visual: {
    primaryColor: number;
    secondaryColor: number;
    eyeOrGlowColor: number;
    scale: number;
    flies?: boolean;
  };
}

export interface OwnedCompanion {
  uid: string;
  speciesId: string;
  nickname: string;
  /** evolution stage: 0 = base form, 1 = first evolution, 2 = final form (missing in old saves = 0) */
  stage?: number;
  level: number;
  xp: number;
  xpToNext: number;
  maxHp: number;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  bond: number; // 0 to 100
}

export interface EnemyDefinition {
  id: string;
  name: string;
  title: string;
  archetype: EnemyArchetype;
  level: number;
  attributes: CharacterAttributes;
  weaponId: string;
  extraSkillIds?: string[];
  aiHealCharges: number;
  xpReward: number;
  goldReward: number;
  lootTable: { itemId?: string; weaponId?: string; armorId?: string; chance: number }[];
  challengeQuote: string;
  phase2Quote?: string;
  isBoss?: boolean;
  /** island index of the Sovereign (selects model gear, passive and signature move) */
  bossIsland?: number;
  /** big move used below 65% HP (default: Clockwork Overdrive) */
  signatureSkillId?: string;
  hostileCreatureId?: string; // Visual/combat creature, explicitly never tameable.
  wildSpeciesId?: string; // Present when this encounter is a capturable Wild Animal!
  /** island monsters: colossal non-humanoid threats that stalk a town (rig id in world/monster) */
  isMonster?: boolean;
  monsterId?: string;
  /** Independent frontier encounter; never advances the island's story monster. */
  optionalMonster?: boolean;
  /** monsters fight with their own body instead of a carried weapon (overrides the stats of `weaponId`) */
  naturalWeapon?: Partial<WeaponDefinition>;
  visual: {
    coatColor: number;
    trimColor: number;
    hatType: 'tricorn' | 'tophat' | 'hood' | 'helm' | 'crown_helm' | 'bandana';
    scale: number;
    /** body width factor for the enemy model (1 = average) */
    build?: number;
    /** a creature Sovereign body (skeleton / golem / frog) and its colour variant */
    creature?: 'skeleton' | 'golem' | 'frog' | 'shark';
    pal?: string;
    female?: boolean;
    hairColor?: number;
  };
}

export type CombatActionType =
  | 'attack'
  | 'skill'
  | 'swap_strike'
  | 'overdrive'
  | 'companion_cmd'
  | 'item'
  | 'capture'
  | 'escape';

export interface CombatAction {
  actor: 'player' | 'enemy';
  type: CombatActionType;
  skillId?: string;
  itemId?: string;
  companionMove?: 'strike' | 'signature' | 'combo' | 'super' | 'guard';
  priority: number;
}

export interface LootFeedEntry {
  id: string;
  label: string;
  sublabel: string;
  rarity: LootRarity;
}

export interface QuestObjective {
  id: string;
  title: string;
  description: string;
  targetType: 'defeat_archetype' | 'defeat_boss' | 'defeat_monster' | 'open_chests' | 'capture_beast' | 'harvest_nodes';
  targetKey: string;
  current: number;
  required: number;
  completed: boolean;
  rewardGold: number;
  rewardXp: number;
  rewardItemId?: string;
}

export interface CustomizationProfile {
  name: string;
  coatColor: string;
  hairColor: string;
  startingWeaponCategory: WeaponCategory;
  heroClass?: HeroClassId;
  /** plate tone, eyes, helm style, cloak, build, voice (see data/heroLook) */
  look?: import('../data/heroLook').HeroLook;
  /** the starter weapon in hand */
  startWeapon?: string;
}
