// The mythic gear in the hoards behind the ten island monsters. One weapon per island (the ten weapon kinds, so every ultimate has
// a lair weapon), one helm and one body piece per island. They are never sold and never drop anywhere else.
import type { ArmorDefinition, WeaponDefinition } from '../core/types';

const W = (w: Omit<WeaponDefinition, 'category' | 'upgradeLevel' | 'rarity'> & { category: 'melee' | 'firearm' }): WeaponDefinition => ({
  ...w,
  upgradeLevel: 0,
  rarity: 'Mythic',
});

const HEAVY = ['heavy_slash', 'piercing_strike', 'counter_stance', 'gale_leap', 'iron_resolve'];
const TWIN = ['quick_slash', 'whirlwind_flurry', 'piercing_strike', 'gale_leap', 'iron_resolve'];
const LONG = ['heavy_slash', 'whirlwind_flurry', 'counter_stance', 'gale_leap', 'iron_resolve'];
const SHOT = ['power_shot', 'buckshot_blast', 'suppressive_fire', 'fan_fire', 'skyfall_volley', 'deadeye_focus'];
const PISTOL = ['quick_shot', 'precision_shot', 'power_shot', 'fan_fire', 'skyfall_volley', 'deadeye_focus'];
const RIFLE = ['precision_shot', 'power_shot', 'quick_shot', 'fan_fire', 'skyfall_volley', 'deadeye_focus'];
const KATANA = ['quick_slash', 'whirlwind_flurry', 'piercing_strike', 'gale_leap', 'counter_stance'];
const SCYTHE = ['whirlwind_flurry', 'heavy_slash', 'piercing_strike', 'gale_leap', 'counter_stance'];
const POLE = ['piercing_strike', 'whirlwind_flurry', 'counter_stance', 'gale_leap', 'iron_resolve'];
const REPEAT = ['quick_shot', 'suppressive_fire', 'power_shot', 'fan_fire', 'skyfall_volley', 'deadeye_focus'];

export const LAIR_WEAPONS: WeaponDefinition[] = [
  W({ id: 'lair_heartwood_gearsplitter', name: 'Heartwood Gearsplitter', subType: 'Heavy Blade', category: 'melee', lore: 'Cut from the Colossus\'s living heartwood and bound in brass. Its gears still tick.', baseDamage: 48, accuracy: 90, critChance: 18, speedModifier: -2, value: 2100, skillIds: HEAVY, visualStyle: { primaryColor: 0x7fbf5a, accentColor: 0xd8a24a, barrelOrBladeLength: 1.22 } }),
  W({ id: 'lair_venomstinger_twins', name: 'Venomstinger Twins', subType: 'Dual Blades', category: 'melee', lore: 'Two barbs torn from the Scorpion Queen. They never stop dripping.', baseDamage: 58, accuracy: 95, critChance: 26, speedModifier: 7, value: 2400, skillIds: TWIN, visualStyle: { primaryColor: 0xf5b83d, accentColor: 0x6b3a12, barrelOrBladeLength: 0.8 } }),
  W({ id: 'lair_wyrmfrost_verdict', name: 'Wyrmfrost Verdict', subType: 'Longsword', category: 'melee', lore: 'A fang of the Frost Wyrm, ground into a blade. It never thaws.', baseDamage: 66, accuracy: 98, critChance: 24, speedModifier: 4, value: 2700, skillIds: LONG, visualStyle: { primaryColor: 0xbfeaff, accentColor: 0x38bdf8, barrelOrBladeLength: 1.2 } }),
  W({ id: 'lair_drakemaw_hellbore', name: 'Drakemaw Hellbore', subType: 'Shotgun', category: 'firearm', lore: 'The Caldera Drake\'s jaw, cast as a bore. It fires what the drake breathed.', baseDamage: 74, accuracy: 88, critChance: 16, speedModifier: 0, value: 3000, skillIds: SHOT, visualStyle: { primaryColor: 0xff6a1a, accentColor: 0x2b1a14, barrelOrBladeLength: 0.78 } }),
  W({ id: 'lair_hydra_trifang', name: 'Hydra Tri-Fang', subType: 'Revolver', category: 'firearm', lore: 'Three heads, three chambers, one trigger. Every wound blooms.', baseDamage: 80, accuracy: 97, critChance: 30, speedModifier: 8, value: 3300, skillIds: PISTOL, visualStyle: { primaryColor: 0x6ee7a0, accentColor: 0x5b21b6, barrelOrBladeLength: 0.58 } }),
  W({ id: 'lair_stormglass_longrail', name: 'Stormglass Wyvern-Rail', subType: 'Sniper Rifle', category: 'firearm', lore: 'A crystal spine from the Sky-Crag Wyvern. It fires lightning that has not yet decided where to land.', baseDamage: 86, accuracy: 100, critChance: 34, speedModifier: 1, value: 3600, skillIds: RIFLE, visualStyle: { primaryColor: 0xc4a3ff, accentColor: 0x4c1d95, barrelOrBladeLength: 1.2 } }),
  W({ id: 'lair_oni_crimson_moon', name: 'Crimson Moon Tachi', subType: 'Katana', category: 'melee', lore: 'Shuten Oni\'s own blade. It was never drawn without a death.', baseDamage: 92, accuracy: 99, critChance: 38, speedModifier: 9, value: 3900, skillIds: KATANA, visualStyle: { primaryColor: 0xff3355, accentColor: 0x1a0a14, barrelOrBladeLength: 1.2 } }),
  W({ id: 'lair_tide_reaper', name: 'Abyssal Tide-Reaper', subType: 'Aether Scythe', category: 'melee', lore: 'The Kraken\'s hook, ripped from the Trench. It reaps like the tide.', baseDamage: 98, accuracy: 98, critChance: 32, speedModifier: 6, value: 4200, skillIds: SCYTHE, visualStyle: { primaryColor: 0x2dd4bf, accentColor: 0x0b3b4a, barrelOrBladeLength: 1.34 } }),
  W({ id: 'lair_griffin_halberd', name: 'Gilded Griffin-Wing', subType: 'Halberd', category: 'melee', lore: 'A golden wing-bone as long as a spear. The wind obeys it.', baseDamage: 104, accuracy: 99, critChance: 30, speedModifier: 6, value: 4500, skillIds: POLE, visualStyle: { primaryColor: 0xffe08a, accentColor: 0xffffff, barrelOrBladeLength: 1.34 } }),
  W({ id: 'lair_event_horizon', name: 'Event-Horizon Repeater', subType: 'Assault Rifle', category: 'firearm', lore: 'Pulled from the Voidmaw\'s throat. It fires faster than the bullet can fear.', baseDamage: 112, accuracy: 100, critChance: 36, speedModifier: 9, value: 5000, skillIds: REPEAT, visualStyle: { primaryColor: 0x8b5cf6, accentColor: 0x120b2a, barrelOrBladeLength: 0.95 } }),
];

type Piece = { helm: [string, ArmorDefinition['visual']['headStyle'], number, number]; body: [string, ArmorDefinition['visual']['armorStyle'], number, number]; lore: [string, string] };
// [name, style, primary, accent]
const SETS: Piece[] = [
  { helm: ['Gearbark Heartwood Helm', 'helm', 0x2f5d3a, 0xd8a24a], body: ['Gearbark Brass Rig', 'clockwork_harness', 0x4a7a3c, 0xd8a24a], lore: ['A helm of living bark, pinned with brass.', 'A rig of bark plates and ticking gears.'] },
  { helm: ['Scorpion Queen Sun-Crown', 'crown_helm', 0xc99a3a, 0xffd166], body: ['Scorpion Queen Carapace', 'sunspire_plate', 0xb7791f, 0xffd166], lore: ['A crown of gold and chitin.', 'Plates grown on the Queen\'s back.'] },
  { helm: ['Wyrmfrost Rime Cowl', 'hood', 0x7fb7d6, 0x67e8f9], body: ['Wyrmfrost Rime Mantle', 'shadow_mantle', 0x8fc4e0, 0x67e8f9], lore: ['A cowl of frozen scales.', 'A mantle that sheds snow, not rain.'] },
  { helm: ['Drake-Forged Obsidian Helm', 'helm', 0x241816, 0xff5a1f], body: ['Drake-Forged Warplate', 'inquisitor_aegis', 0x2b1c18, 0xff5a1f], lore: ['Obsidian, cooled in drake fire.', 'Black plate with a molten heart.'] },
  { helm: ['Hydra Bloom Hood', 'hood', 0x2f7a4f, 0xc084fc], body: ['Hydra Scale Vest', 'brigandine_vest', 0x3f8f5f, 0xc084fc], lore: ['A hood that grows back.', 'Three-headed scale, stitched in spores.'] },
  { helm: ['Stormglass Wyvern Plume', 'plumed_cavalier', 0x4c3a8a, 0xc4a3ff], body: ['Stormglass Mantle', 'shadow_mantle', 0x5b46a8, 0xc4a3ff], lore: ['A plume of living lightning.', 'A mantle that hums in thunder.'] },
  { helm: ['Oni Crimson Kabuto', 'crown_helm', 0x2a0f16, 0xff3355], body: ['Oni Blood-Lacquer Plate', 'inquisitor_aegis', 0x3a1018, 0xff3355], lore: ['Horned, lacquered, never washed.', 'Red lacquer over black iron.'] },
  { helm: ['Kraken Pearl Cowl', 'hood', 0x1f7a78, 0xbff7ee], body: ['Kraken Tide Harness', 'clockwork_harness', 0x2a8f8a, 0xbff7ee], lore: ['A cowl of deep-sea pearl.', 'A harness of coral and brass.'] },
  { helm: ['Griffin Gilded Crown', 'crown_helm', 0xffe08a, 0xffffff], body: ['Griffin Gilded Cuirass', 'sunspire_plate', 0xf5d27a, 0xffffff], lore: ['A crown with wings.', 'Gold plate, light as a feather.'] },
  { helm: ['Voidmaw Event Hood', 'hood', 0x140a2a, 0xe879f9], body: ['Voidmaw Null Aegis', 'inquisitor_aegis', 0x1a0d36, 0xe879f9], lore: ['A hood with no inside.', 'Plate that bends the light.'] },
];

export const LAIR_ARMORS: ArmorDefinition[] = SETS.flatMap((s, i): ArmorDefinition[] => [
  {
    id: `lair_helm_${i}`,
    name: s.helm[0],
    slot: 'head',
    rarity: i === 9 ? 'Ascendant' : 'Mythic',
    lore: s.lore[0],
    value: 1800 + i * 250,
    bonusMaxHp: 46 + i * 8,
    bonusDefense: 9 + Math.round(i * 1.7),
    bonusAttack: 6 + Math.round(i * 1.3),
    bonusSpeed: 4 + Math.round(i * 0.4),
    bonusCritChance: 6 + i,
    visual: { headStyle: s.helm[1], primaryColor: s.helm[2], accentColor: s.helm[3] },
  },
  {
    id: `lair_plate_${i}`,
    name: s.body[0],
    slot: 'body',
    rarity: i === 9 ? 'Ascendant' : 'Mythic',
    lore: s.lore[1],
    value: 2400 + i * 300,
    bonusMaxHp: 96 + i * 16,
    bonusDefense: 17 + Math.round(i * 2.3),
    bonusAttack: 9 + Math.round(i * 1.5),
    bonusSpeed: 2 + Math.round(i * 0.4),
    bonusCritChance: 7 + i,
    visual: { armorStyle: s.body[1], primaryColor: s.body[2], accentColor: s.body[3] },
  },
]);
