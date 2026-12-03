import { ArmorDefinition } from '../core/types';
import { LAIR_ARMORS } from './lairGear';

export const ARMORS_DB: Record<string, ArmorDefinition> = {
  // ================= HEADGEAR / HATS =================
  watchman_tricorn: {
    id: 'watchman_tricorn',
    name: 'Oakridge Watch Tricorn',
    slot: 'head',
    rarity: 'Common',
    lore: 'Weathered dark leather three-cornered hat worn by frontier duelist captains.',
    value: 45,
    bonusMaxHp: 10,
    bonusDefense: 2,
    bonusAttack: 1,
    bonusSpeed: 1,
    bonusCritChance: 2,
    visual: {
      headStyle: 'tricorn',
      primaryColor: 0x241c18,
      accentColor: 0xd4a338,
    },
  },

  syndicate_tophat: {
    id: 'syndicate_tophat',
    name: 'Artificer Brass-Goggle Tophat',
    slot: 'head',
    rarity: 'Uncommon',
    lore: 'Tall silk stovepipe hat fitted with calibrated brass rangefinder lenses.',
    value: 115,
    bonusMaxHp: 12,
    bonusDefense: 2,
    bonusAttack: 3,
    bonusSpeed: 2,
    bonusCritChance: 7,
    visual: {
      headStyle: 'tophat',
      primaryColor: 0x1e242b,
      accentColor: 0xf59e0b,
    },
  },

  mistwood_hood: {
    id: 'mistwood_hood',
    name: 'Mistwood Ranger Cowl',
    slot: 'head',
    rarity: 'Rare',
    lore: 'Shadow-dyed stalker hood woven from Mistwood silk. Favored by swift katanas and snipers.',
    value: 165,
    bonusMaxHp: 18,
    bonusDefense: 3,
    bonusAttack: 4,
    bonusSpeed: 5,
    bonusCritChance: 6,
    visual: {
      headStyle: 'hood',
      primaryColor: 0x1e3a2f,
      accentColor: 0x2dd4bf,
    },
  },

  cavalier_plume_hat: {
    id: 'cavalier_plume_hat',
    name: 'Crimson Cavalier Plume Hat',
    slot: 'head',
    rarity: 'Rare',
    lore: 'Dashing wide-brimmed duelist hat crowned with a scarlet phoenix feather.',
    value: 190,
    bonusMaxHp: 22,
    bonusDefense: 4,
    bonusAttack: 6,
    bonusSpeed: 4,
    bonusCritChance: 8,
    visual: {
      headStyle: 'plumed_cavalier',
      primaryColor: 0x3b1219,
      accentColor: 0xef4444,
    },
  },

  sunspire_greathelm: {
    id: 'sunspire_greathelm',
    name: 'Sunspire Visored Helm',
    slot: 'head',
    rarity: 'Rare',
    lore: 'Polished knightly steel sallet with a gilded visor that turns musket shot.',
    value: 210,
    bonusMaxHp: 38,
    bonusDefense: 8,
    bonusAttack: 2,
    bonusSpeed: -1,
    bonusCritChance: 0,
    visual: {
      headStyle: 'helm',
      primaryColor: 0x94a3b8,
      accentColor: 0xfbbf24,
    },
  },

  vane_crown_helm: {
    id: 'vane_crown_helm',
    name: 'Sovereign Foundry Crown-Helm',
    slot: 'head',
    rarity: 'Masterwork',
    lore: 'Obsidian-and-gold command helm forged in the Iron Foundry Citadel.',
    value: 380,
    bonusMaxHp: 50,
    bonusDefense: 10,
    bonusAttack: 7,
    bonusSpeed: 2,
    bonusCritChance: 6,
    visual: {
      headStyle: 'crown_helm',
      primaryColor: 0x1f2430,
      accentColor: 0xff9f1c,
    },
  },

  // ================= BODY ARMOR / CHESTGEAR =================
  frontier_brigandine: {
    id: 'frontier_brigandine',
    name: 'Studded Leather Brigandine',
    slot: 'body',
    rarity: 'Common',
    lore: 'Riveted frontier leather vest worn over your duelist coat for nimble protection.',
    value: 55,
    bonusMaxHp: 18,
    bonusDefense: 4,
    bonusAttack: 1,
    bonusSpeed: 1,
    bonusCritChance: 0,
    visual: {
      armorStyle: 'brigandine_vest',
      primaryColor: 0x4a3222,
      accentColor: 0xc99e32,
    },
  },

  clockwork_harness: {
    id: 'clockwork_harness',
    name: 'Aether-Core Steam Rig',
    slot: 'body',
    rarity: 'Uncommon',
    lore: 'Brass chest-rig with glowing cyan aether reactor core and pressurized shoulder pistons.',
    value: 155,
    bonusMaxHp: 30,
    bonusDefense: 6,
    bonusAttack: 5,
    bonusSpeed: 3,
    bonusCritChance: 4,
    visual: {
      armorStyle: 'clockwork_harness',
      primaryColor: 0xb47b26,
      accentColor: 0x38bdf8,
    },
  },

  shadow_stalker_mantle: {
    id: 'shadow_stalker_mantle',
    name: 'Phantom Duelist Mantle & Cape',
    slot: 'body',
    rarity: 'Rare',
    lore: 'Layered dark shoulder cape and crimson-trimmed corset guard built for lethal speed.',
    value: 235,
    bonusMaxHp: 34,
    bonusDefense: 7,
    bonusAttack: 7,
    bonusSpeed: 6,
    bonusCritChance: 8,
    visual: {
      armorStyle: 'shadow_mantle',
      primaryColor: 0x23192d,
      accentColor: 0xe11d48,
    },
  },

  sunspire_cuirass: {
    id: 'sunspire_cuirass',
    name: 'Sunspire Knightly Half-Plate',
    slot: 'body',
    rarity: 'Rare',
    lore: 'Fluted silver breastplate and heavy steel pauldrons with royal gold filigree.',
    value: 260,
    bonusMaxHp: 62,
    bonusDefense: 13,
    bonusAttack: 3,
    bonusSpeed: -2,
    bonusCritChance: 2,
    visual: {
      armorStyle: 'sunspire_plate',
      primaryColor: 0xcbd5e1,
      accentColor: 0xf59e0b,
    },
  },

  inquisitor_aegis_plate: {
    id: 'inquisitor_aegis_plate',
    name: 'Dreadnought Aegis Warplate',
    slot: 'body',
    rarity: 'Masterwork',
    lore: 'Masterwork obsidian plate armor housing an overcharged furnace core and sweeping war-cloak.',
    value: 420,
    bonusMaxHp: 85,
    bonusDefense: 16,
    bonusAttack: 8,
    bonusSpeed: 1,
    bonusCritChance: 6,
    visual: {
      armorStyle: 'inquisitor_aegis',
      primaryColor: 0x1e222b,
      accentColor: 0xff7b00,
    },
  },
};

// the mythic helms and plates of the island lairs
for (const a of LAIR_ARMORS) ARMORS_DB[a.id] = a;

export function cloneArmor(id: string): ArmorDefinition {
  const base = ARMORS_DB[id] || ARMORS_DB.watchman_tricorn;
  return {
    ...base,
    visual: { ...base.visual },
  };
}
