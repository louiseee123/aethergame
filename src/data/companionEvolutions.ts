// What every beast can become. Two evolutions each: the first at bond 50 / level 6, the final form at bond 80 / level 12.
// The stat multipliers are relative to the form before (they compound), everything else (name, look, signature move) is the
// absolute form. `companionDefAt()` in companions.ts bakes a stage into a plain CompanionDefinition that every rig, icon and
// combat formula already understands.
import type { CompanionEvolutionStage } from '../core/types';

type Sig = CompanionEvolutionStage['signatureSkill'];

/** the two steps every beast takes (requirements, growth, size) */
const STEP = [
  { level: 6, bond: 50, shards: 2, hpMult: 1.22, attackMult: 1.2, defenseMult: 1.2, speedMult: 1.08, scaleMult: 1.1 },
  { level: 12, bond: 80, shards: 4, hpMult: 1.19, attackMult: 1.18, defenseMult: 1.18, speedMult: 1.07, scaleMult: 1.09 },
] as const;

function step(i: 0 | 1, o: Omit<CompanionEvolutionStage, keyof (typeof STEP)[0] | 'signatureSkill'> & { signatureSkill: Sig }): CompanionEvolutionStage {
  return { ...STEP[i], ...o };
}

export const EVOLUTIONS: Record<string, CompanionEvolutionStage[]> = {
  fire_lion: [
    step(0, { name: 'Leomad', title: 'Flame-Maned Hunter', lore: 'Its mane burns brighter as it learns to hunt beside its partner.', secondaryColor: 0xe5b267, eyeOrGlowColor: 0x53d8d0,
      signatureSkill: { name: 'Blazing Rush', description: 'A fiery rush (1.8x damage) that can Expose and lower Defense.', powerMultiplier: 1.8, cooldown: 3, targetStatus: { id: 'exposed', turns: 2, chance: 0.85 }, targetDebuff: { stat: 'defense', stages: -1 } } }),
    step(1, { name: 'Pyroar', title: 'Crowned Flame Sovereign', lore: 'A proud lion crowned in flame, loyal to the one who raised it.', primaryColor: 0x312923, secondaryColor: 0xe9b758, eyeOrGlowColor: 0x58e4dd,
      signatureSkill: { name: 'Solar Roar', description: 'A solar pounce (2.2x damage) that Exposes and raises your Attack.', powerMultiplier: 2.2, cooldown: 3, targetStatus: { id: 'exposed', turns: 3, chance: 1 }, playerBuff: { stat: 'attack', stages: 1 } } }),
  ],
  // ---------------------------------------------------------------------------------------------------------------
  // the five starter species
  // ---------------------------------------------------------------------------------------------------------------
  timber_wolf: [
    step(0, {
      name: 'Stormfang Stalker',
      title: 'Thunder-Mane Pack Alpha',
      lore: 'The static in its fur has learned to strike. The pack hears its howl a storm away.',
      secondaryColor: 0xbae6fd,
      eyeOrGlowColor: 0x7dd3fc,
      signatureSkill: {
        name: 'Arc Rend',
        description: 'A crackling lunge (1.8x dmg) with a 95% chance to inflict Bleeding (3T).',
        powerMultiplier: 1.8,
        cooldown: 2,
        targetStatus: { id: 'bleeding', turns: 3, chance: 0.95 },
      },
    }),
    step(1, {
      name: 'Tempest Archwolf',
      title: 'Sovereign of the Storm Pack',
      lore: 'Lightning runs down its spine and never grounds. Where it stands, the sky answers.',
      primaryColor: 0x334155,
      secondaryColor: 0xe0f2fe,
      eyeOrGlowColor: 0xe0f2fe,
      signatureSkill: {
        name: 'Thunderfang Howl',
        description: 'It bites the storm (2.3x dmg): the foe Bleeds and its Defense drops.',
        powerMultiplier: 2.3,
        cooldown: 2,
        targetStatus: { id: 'bleeding', turns: 3, chance: 1 },
        targetDebuff: { stat: 'defense', stages: -1 },
      },
    }),
  ],

  clockwork_hawk: [
    step(0, {
      name: 'Gilded Tempest Falcon',
      title: 'Storm-Riding Talon',
      lore: 'Its feather-plates have caught the charge of a hundred thunderheads. It dives with the rain.',
      secondaryColor: 0xfde68a,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Cyclone Stoop',
        description: 'A whirling talon strike (1.65x dmg) that lowers Accuracy (-1) and Exposes the foe (3T).',
        powerMultiplier: 1.65,
        cooldown: 2,
        targetDebuff: { stat: 'accuracy', stages: -1 },
        targetStatus: { id: 'exposed', turns: 3, chance: 0.9 },
      },
    }),
    step(1, {
      name: 'Aurelion Skyreaver',
      title: 'Crown of the High Winds',
      lore: 'Gilded to the wingtips and faster than the wind that carries it. The sun glints off it before it arrives.',
      primaryColor: 0xb45309,
      secondaryColor: 0xfffbeb,
      eyeOrGlowColor: 0xfef9c3,
      signatureSkill: {
        name: 'Heavenfall Dive',
        description: 'It falls out of the sun (2.1x dmg): Accuracy -2 and the foe is Exposed.',
        powerMultiplier: 2.1,
        cooldown: 2,
        targetDebuff: { stat: 'accuracy', stages: -2 },
        targetStatus: { id: 'exposed', turns: 3, chance: 1 },
      },
    }),
  ],

  ember_lynx: [
    step(0, {
      name: 'Magma Claw Lynx',
      title: 'Canyon Firebrand',
      lore: 'Its paws leave glass where it runs. The canyon has learned to fear the dark.',
      secondaryColor: 0x451a03,
      eyeOrGlowColor: 0xfbbf24,
      signatureSkill: {
        name: 'Pyre Pounce',
        description: 'An exploding claw ambush (1.85x dmg): 60% chance to Stun & +1 Player Attack.',
        powerMultiplier: 1.85,
        cooldown: 3,
        targetStatus: { id: 'stunned', turns: 1, chance: 0.6 },
        playerBuff: { stat: 'attack', stages: 1 },
      },
    }),
    step(1, {
      name: 'Solaris Saber-Cat',
      title: 'Ember Sovereign of the Wastes',
      lore: 'It is no longer a fire in the brush. It is the noon glare, and it has teeth.',
      primaryColor: 0xea580c,
      secondaryColor: 0x1c1917,
      eyeOrGlowColor: 0xfef08a,
      signatureSkill: {
        name: 'Sunflare Ambush',
        description: 'A blinding strike (2.3x dmg): 75% Stun & +2 Player Attack.',
        powerMultiplier: 2.3,
        cooldown: 3,
        targetStatus: { id: 'stunned', turns: 1, chance: 0.75 },
        playerBuff: { stat: 'attack', stages: 2 },
      },
    }),
  ],

  ironhide_bear: [
    step(0, {
      name: 'Steelheart Behemoth',
      title: 'Walking Bastion of Mistwood',
      lore: 'The pelt has turned to riveted plate. Musket balls ricochet off it and it does not notice.',
      primaryColor: 0x334155,
      secondaryColor: 0xcbd5e1,
      eyeOrGlowColor: 0xfbbf24,
      signatureSkill: {
        name: 'Mountain Breaker',
        description: 'A crushing slam (1.95x dmg) that Weakens enemy Attack (3T) and raises Player Defense +1.',
        powerMultiplier: 1.95,
        cooldown: 3,
        targetStatus: { id: 'weakened', turns: 3, chance: 0.95 },
        playerBuff: { stat: 'defense', stages: 1 },
      },
    }),
    step(1, {
      name: 'Titanforge Ursus',
      title: 'Colossus of the Iron Roots',
      lore: 'Its chest is a furnace. When it rises to its full height the forest goes quiet.',
      primaryColor: 0x1f2937,
      secondaryColor: 0xfde68a,
      eyeOrGlowColor: 0xffedd5,
      signatureSkill: {
        name: 'Cataclysm Maul',
        description: 'The ground gives way (2.45x dmg): Weakens the foe, may Stun it & +2 Player Defense.',
        powerMultiplier: 2.45,
        cooldown: 3,
        targetStatus: { id: 'weakened', turns: 3, chance: 1 },
        targetDebuff: { stat: 'attack', stages: -1 },
        playerBuff: { stat: 'defense', stages: 2 },
      },
    }),
  ],

  aether_stag: [
    step(0, {
      name: 'Starhorn Elk',
      title: 'Keeper of the Glade Lanterns',
      lore: 'The crystal antlers have grown a new tine for every season it has guarded you.',
      secondaryColor: 0x99f6e4,
      eyeOrGlowColor: 0xccfbf1,
      signatureSkill: {
        name: 'Celestial Surge',
        description: 'An antler pulse of starlight (1.5x dmg) that ALSO heals the Player for 70 HP!',
        powerMultiplier: 1.5,
        cooldown: 3,
        healPlayerAmount: 70,
      },
    }),
    step(1, {
      name: 'Aurora World-Stag',
      title: 'Heart of the Sylvan Dawn',
      lore: 'The northern lights follow it through the trees. Wherever it lies down, the grass blooms.',
      primaryColor: 0xf8fafc,
      secondaryColor: 0x5eead4,
      eyeOrGlowColor: 0xf0fdfa,
      signatureSkill: {
        name: 'Dawn of the Glade',
        description: 'A wave of dawn (1.85x dmg) that heals the Player for 100 HP and raises Defense.',
        powerMultiplier: 1.85,
        cooldown: 3,
        healPlayerAmount: 100,
        playerBuff: { stat: 'defense', stages: 1 },
      },
    }),
  ],

  // ---------------------------------------------------------------------------------------------------------------
  // the eight extra beasts
  // ---------------------------------------------------------------------------------------------------------------
  frost_wolf: [
    step(0, {
      name: 'Glacier Fang Alpha',
      title: 'Frost-Mane Pack Leader',
      lore: 'Its breath hangs in the air as knives. The snow does not fall where it walks; it waits.',
      secondaryColor: 0xe0f2fe,
      eyeOrGlowColor: 0xa5f3fc,
      signatureSkill: {
        name: 'Whiteout Bite',
        description: 'A freezing bite (1.8x dmg) that Weakens the foe and lowers its Defense.',
        powerMultiplier: 1.8,
        cooldown: 3,
        targetStatus: { id: 'weakened', turns: 3, chance: 0.95 },
        targetDebuff: { stat: 'defense', stages: -1 },
      },
    }),
    step(1, {
      name: 'Winterheart Fenrir',
      title: 'The Long Night\'s Warden',
      lore: 'It carries the winter inside its ribs. When it howls, the thaw stops for a mile.',
      primaryColor: 0xf0f9ff,
      secondaryColor: 0x7dd3fc,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Absolute Zero Maw',
        description: 'The cold that ends all motion (2.3x dmg): Weakens the foe and may Stun it.',
        powerMultiplier: 2.3,
        cooldown: 3,
        targetStatus: { id: 'weakened', turns: 3, chance: 1 },
        targetDebuff: { stat: 'speed', stages: -1 },
      },
    }),
  ],

  wraith_wolf: [
    step(0, {
      name: 'Riftstalker Wraithwolf',
      title: 'Walker of the Between',
      lore: 'It steps through the seam in the air and comes out behind you. Mostly behind the other one.',
      secondaryColor: 0xe9d5ff,
      eyeOrGlowColor: 0xf5d0fe,
      signatureSkill: {
        name: 'Phase Rend',
        description: 'A claw from nowhere (1.9x dmg): Bleeding for 3 turns and the foe is Exposed.',
        powerMultiplier: 1.9,
        cooldown: 3,
        targetStatus: { id: 'bleeding', turns: 3, chance: 0.95 },
        targetDebuff: { stat: 'defense', stages: -1 },
      },
    }),
    step(1, {
      name: 'Nether King Howler',
      title: 'Lord of the Unseen Pack',
      lore: 'The whole pack is one wolf now, and it is only ever half here.',
      primaryColor: 0x1e1b4b,
      secondaryColor: 0xf0abfc,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Eclipse of Fangs',
        description: 'The pack strikes at once (2.4x dmg): Bleeding and Defense -2.',
        powerMultiplier: 2.4,
        cooldown: 3,
        targetStatus: { id: 'bleeding', turns: 3, chance: 1 },
        targetDebuff: { stat: 'defense', stages: -2 },
      },
    }),
  ],

  shade_lynx: [
    step(0, {
      name: 'Umbral Saber',
      title: 'Shadow of the Rooftops',
      lore: 'Its saber fangs have grown past its jaw. Lamplight bends around it.',
      secondaryColor: 0xa78bfa,
      eyeOrGlowColor: 0xf0abfc,
      signatureSkill: {
        name: 'Nightfall Pounce',
        description: 'A blink-and-bite (1.85x dmg) that leaves the foe Exposed for 3 turns.',
        powerMultiplier: 1.85,
        cooldown: 2,
        targetStatus: { id: 'exposed', turns: 3, chance: 0.95 },
      },
    }),
    step(1, {
      name: 'Ebon Phantom Lynx',
      title: 'The Last Thing You See',
      lore: 'It is the gap between two lamps, and it has decided that the gap is hungry.',
      primaryColor: 0x090d16,
      secondaryColor: 0xc4b5fd,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Voidstep Execution',
        description: 'It is already behind the foe (2.35x dmg): Exposed and 40% Stun.',
        powerMultiplier: 2.35,
        cooldown: 2,
        targetStatus: { id: 'exposed', turns: 3, chance: 1 },
        targetDebuff: { stat: 'accuracy', stages: -1 },
      },
    }),
  ],

  dune_lynx: [
    step(0, {
      name: 'Mirage Stalker',
      title: 'Ghost of the Glare',
      lore: 'You have seen it three times. Two of those were the heat.',
      secondaryColor: 0x9a3412,
      eyeOrGlowColor: 0xfde68a,
      signatureSkill: {
        name: 'Sandstorm Ambush',
        description: 'A strike out of the glare (1.7x dmg) that lowers the foe\'s Accuracy (-2).',
        powerMultiplier: 1.7,
        cooldown: 2,
        targetDebuff: { stat: 'accuracy', stages: -2 },
        targetStatus: { id: 'exposed', turns: 2, chance: 0.75 },
      },
    }),
    step(1, {
      name: 'Sunscar Sovereign',
      title: 'Tyrant of the Burning Wastes',
      lore: 'The desert made a king, and it kneels only to you.',
      primaryColor: 0xf59e0b,
      secondaryColor: 0x7c2d12,
      eyeOrGlowColor: 0xfffbeb,
      signatureSkill: {
        name: 'Desert Eclipse',
        description: 'The sun goes out (2.1x dmg): Accuracy -2 and the foe is Exposed.',
        powerMultiplier: 2.1,
        cooldown: 2,
        targetDebuff: { stat: 'accuracy', stages: -2 },
        targetStatus: { id: 'exposed', turns: 3, chance: 1 },
      },
    }),
  ],

  moss_bear: [
    step(0, {
      name: 'Elderwood Bruin',
      title: 'The Forest That Walks',
      lore: 'Saplings now. It has carried a grove on its back for so long that it has started to carry the forest.',
      secondaryColor: 0x84cc16,
      eyeOrGlowColor: 0xd9f99d,
      signatureSkill: {
        name: 'Rootquake Slam',
        description: 'A mossy maul (1.8x dmg) that heals the Player for 45 HP and Weakens the foe.',
        powerMultiplier: 1.8,
        cooldown: 3,
        healPlayerAmount: 45,
        targetStatus: { id: 'weakened', turns: 3, chance: 0.8 },
      },
    }),
    step(1, {
      name: 'Grovefather Behemoth',
      title: 'Ancient of the Green Deep',
      lore: 'Birds nest in its antlers of oak. It has forgotten how to be in a hurry.',
      primaryColor: 0x14532d,
      secondaryColor: 0xbef264,
      eyeOrGlowColor: 0xf7fee7,
      signatureSkill: {
        name: 'Worldtree Crash',
        description: 'The whole grove comes down (2.25x dmg): heals 70 HP, Weakens & +1 Player Defense.',
        powerMultiplier: 2.25,
        cooldown: 3,
        healPlayerAmount: 70,
        targetStatus: { id: 'weakened', turns: 3, chance: 0.95 },
        playerBuff: { stat: 'defense', stages: 1 },
      },
    }),
  ],

  dawn_stag: [
    step(0, {
      name: 'Suncrest Herald',
      title: 'Herald of the First Light',
      lore: 'The small sun between its antlers has grown. Morning arrives earlier wherever you camp.',
      secondaryColor: 0xfbbf24,
      eyeOrGlowColor: 0xfef3c7,
      signatureSkill: {
        name: 'Daybreak Charge',
        description: 'A blazing rush (1.7x dmg) that heals the Player for 80 HP and raises Attack.',
        powerMultiplier: 1.7,
        cooldown: 3,
        healPlayerAmount: 80,
        playerBuff: { stat: 'attack', stages: 1 },
      },
    }),
    step(1, {
      name: 'Zenith Sun-Elk',
      title: 'The Noon That Walks',
      lore: 'It has carried the sun this long. It no longer needs the sky.',
      primaryColor: 0xfffbeb,
      secondaryColor: 0xf97316,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Corona Stampede',
        description: 'A charge of pure noon (2.15x dmg): heals 120 HP and +2 Player Attack.',
        powerMultiplier: 2.15,
        cooldown: 3,
        healPlayerAmount: 120,
        playerBuff: { stat: 'attack', stages: 2 },
      },
    }),
  ],

  volt_hawk: [
    step(0, {
      name: 'Fulminant Kestrel',
      title: 'The First Bolt',
      lore: 'It arrives a full second before the thunder now. The storm is only catching up.',
      secondaryColor: 0xfef08a,
      eyeOrGlowColor: 0xe0f2fe,
      signatureSkill: {
        name: 'Lightning Stoop',
        description: 'A crackling stoop (1.75x dmg) with a 60% chance to Stun the foe.',
        powerMultiplier: 1.75,
        cooldown: 3,
        targetStatus: { id: 'stunned', turns: 1, chance: 0.6 },
      },
    }),
    step(1, {
      name: 'Stormcrown Raptor',
      title: 'Eye of the Tempest',
      lore: 'The thunderheads gather when it circles. It has not been wet in years.',
      primaryColor: 0x172554,
      secondaryColor: 0xffffff,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Thunderhead Dive',
        description: 'The storm strikes with it (2.2x dmg): 80% Stun and Accuracy -1.',
        powerMultiplier: 2.2,
        cooldown: 3,
        targetStatus: { id: 'stunned', turns: 1, chance: 0.8 },
        targetDebuff: { stat: 'accuracy', stages: -1 },
      },
    }),
  ],

  crimson_hawk: [
    step(0, {
      name: 'Bloodmoon Talon',
      title: 'Red-Moon Hunter',
      lore: 'The red moon has noticed it. It has stopped hunting for itself.',
      secondaryColor: 0xfda4af,
      eyeOrGlowColor: 0xffd1dc,
      signatureSkill: {
        name: 'Sanguine Dive',
        description: 'A scything dive (1.9x dmg) that always leaves the foe Bleeding for 3 turns.',
        powerMultiplier: 1.9,
        cooldown: 3,
        targetStatus: { id: 'bleeding', turns: 3, chance: 1 },
      },
    }),
    step(1, {
      name: 'Scarlet Executioner',
      title: 'Talon of the Eclipse',
      lore: 'When the moon goes red, it is already on its way home.',
      primaryColor: 0x7f1d1d,
      secondaryColor: 0xffe4e6,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Red Eclipse Talons',
        description: 'A dive out of the eclipse (2.4x dmg): Bleeding and the foe is Exposed.',
        powerMultiplier: 2.4,
        cooldown: 3,
        targetStatus: { id: 'bleeding', turns: 3, chance: 1 },
        targetDebuff: { stat: 'defense', stages: -1 },
      },
    }),
  ],

  // ---------------------------------------------------------------------------------------------------------------
  // the five Legends
  // ---------------------------------------------------------------------------------------------------------------
  cinderwing: [
    step(0, {
      name: 'Cinderwing Drake',
      title: 'Flame of the Caldera',
      lore: 'It has outgrown your shoulder. The hoard it was born in would not hold it now.',
      secondaryColor: 0xff7a1a,
      eyeOrGlowColor: 0xffd27a,
      signatureSkill: {
        name: 'Magma Torrent',
        description: 'A river of molten rock (2.6x dmg): the foe Bleeds and its Defense drops.',
        powerMultiplier: 2.6,
        cooldown: 3,
        targetStatus: { id: 'bleeding', turns: 3, chance: 1 },
        targetDebuff: { stat: 'defense', stages: -1 },
      },
    }),
    step(1, {
      name: 'Emberlord Wyrm',
      title: 'Heir of the First Flame',
      lore: 'Its wings blot out the sun and the ground remembers the old fire.',
      primaryColor: 0x2a0f12,
      secondaryColor: 0xffb347,
      eyeOrGlowColor: 0xfff1c2,
      signatureSkill: {
        name: 'Hellfire Deluge',
        description: 'The sky burns (3.1x dmg): Bleeding and Defense -2.',
        powerMultiplier: 3.1,
        cooldown: 3,
        targetStatus: { id: 'bleeding', turns: 3, chance: 1 },
        targetDebuff: { stat: 'defense', stages: -2 },
      },
    }),
  ],

  tidewyrm: [
    step(0, {
      name: 'Brassmaw Leviathan',
      title: 'Tide of the Deep',
      lore: 'The sea has started to follow it inland. It is not sorry.',
      secondaryColor: 0xfde68a,
      eyeOrGlowColor: 0xa5f3fc,
      signatureSkill: {
        name: 'Tidal Crush',
        description: 'It winds round the foe and crushes (2.3x dmg): the foe is Weakened and its Attack drops.',
        powerMultiplier: 2.3,
        cooldown: 3,
        targetStatus: { id: 'weakened', turns: 3, chance: 1 },
        targetDebuff: { stat: 'attack', stages: -1 },
      },
    }),
    step(1, {
      name: 'Abyss-Sea Tyrant',
      title: 'The Kraken\'s Heir',
      lore: 'The brass horns have grown a full crown. The tide rises when it is angry.',
      primaryColor: 0x0e4f63,
      secondaryColor: 0xfff7d6,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Maelstrom Constriction',
        description: 'The whole sea closes in (2.8x dmg): Weakens the foe and may Stun it.',
        powerMultiplier: 2.8,
        cooldown: 3,
        targetStatus: { id: 'weakened', turns: 3, chance: 1 },
        targetDebuff: { stat: 'speed', stages: -1 },
      },
    }),
  ],

  voidlantern: [
    step(0, {
      name: 'Voidlantern Siren',
      title: 'Light of the Trench',
      lore: 'The lamp has learned to sing. Things in the dark come to listen.',
      secondaryColor: 0x7c3aed,
      eyeOrGlowColor: 0xf5d0fe,
      signatureSkill: {
        name: 'Lure of Ruin',
        description: 'It lights the lantern and swallows the dark (2.2x dmg): Exposed and Accuracy -1.',
        powerMultiplier: 2.2,
        cooldown: 2,
        targetStatus: { id: 'exposed', turns: 3, chance: 1 },
        targetDebuff: { stat: 'accuracy', stages: -1 },
      },
    }),
    step(1, {
      name: 'Blackstar Lantern',
      title: 'A Sun in the Underdark',
      lore: 'The lamp is a small star now, and the dark around it is a mouth.',
      primaryColor: 0x0b0618,
      secondaryColor: 0xc084fc,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Event Horizon Lure',
        description: 'Nothing escapes the light (2.7x dmg): Exposed, Accuracy -1 and 40% Stun.',
        powerMultiplier: 2.7,
        cooldown: 2,
        targetStatus: { id: 'exposed', turns: 3, chance: 1 },
        targetDebuff: { stat: 'accuracy', stages: -1 },
      },
    }),
  ],

  tempest_manta: [
    step(0, {
      name: 'Tempest Ray',
      title: 'Stormglider Ascendant',
      lore: 'It has stopped waiting for the thunderheads. It makes its own.',
      secondaryColor: 0xf0f9ff,
      eyeOrGlowColor: 0xcffafe,
      signatureSkill: {
        name: 'Forked Storm',
        description: 'Forked lightning (2.1x dmg) with a 75% chance to Stun the foe.',
        powerMultiplier: 2.1,
        cooldown: 3,
        targetStatus: { id: 'stunned', turns: 1, chance: 0.75 },
      },
    }),
    step(1, {
      name: 'Thunderhead Sovereign',
      title: 'Lord of the Sky-Crags',
      lore: 'A thousand years of storms, and it has never once been beaten across the sky. It has stopped racing you.',
      primaryColor: 0x1e3a8a,
      secondaryColor: 0xffffff,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Skyfall Lightning',
        description: 'The storm comes down at once (2.6x dmg): 90% Stun and Defense -1.',
        powerMultiplier: 2.6,
        cooldown: 3,
        targetStatus: { id: 'stunned', turns: 1, chance: 0.9 },
        targetDebuff: { stat: 'defense', stages: -1 },
      },
    }),
  ],

  aether_koi: [
    step(0, {
      name: 'Moonlit Koi',
      title: 'Tide of the Full Moon',
      lore: 'It has grown scales like mother-of-pearl. The water follows it through the air.',
      secondaryColor: 0xe0f2fe,
      eyeOrGlowColor: 0xa7f3d0,
      signatureSkill: {
        name: 'Lunar Tide',
        description: 'A wave of moonlit water (1.25x dmg) that mends you for 70 HP and raises your Defense.',
        powerMultiplier: 1.25,
        cooldown: 3,
        healPlayerAmount: 70,
        playerBuff: { stat: 'defense', stages: 1 },
      },
    }),
    step(1, {
      name: 'Celestial Koi',
      title: 'Moon of the Still Water',
      lore: 'It has swum up through the reflection and brought the moon with it.',
      primaryColor: 0xfb923c,
      secondaryColor: 0xffffff,
      eyeOrGlowColor: 0xffffff,
      signatureSkill: {
        name: 'Ocean of Tranquility',
        description: 'A still sea of light (1.6x dmg): heals 110 HP and +2 Player Defense.',
        powerMultiplier: 1.6,
        cooldown: 3,
        healPlayerAmount: 110,
        playerBuff: { stat: 'defense', stages: 2 },
      },
    }),
  ],
};

/** the names of the forms (shown as pips on tiles and the HUD) */
export const EVOLUTION_STAGE_NAMES = ['Base', 'Ascended', 'Exalted'] as const;

/** bond tiers: the more it trusts you, the more it learns and the better it forages */
export const BOND_TIERS = [
  { name: 'Wary', min: 0, xp: 1.0, forage: 0.7 },
  { name: 'Trusted', min: 25, xp: 1.06, forage: 1.0 },
  { name: 'Bonded', min: 50, xp: 1.12, forage: 1.3 },
  { name: 'Soulbound', min: 75, xp: 1.2, forage: 1.65 },
  { name: 'Kindred', min: 100, xp: 1.3, forage: 2.0 },
] as const;

export function bondTier(bond: number): (typeof BOND_TIERS)[number] {
  let t: (typeof BOND_TIERS)[number] = BOND_TIERS[0];
  for (const b of BOND_TIERS) if (bond >= b.min) t = b;
  return t;
}
