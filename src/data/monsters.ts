// The ten island monsters: one colossal non-humanoid threat per island that stalks the edge of the town while the citizens
// beg the hero to drive it off. (The armoured Sovereigns stay the final bosses; these are the beasts that menace the people.)
// Everything here is data: stats, skills, lair, lines of the townsfolk. Rigs live in world/monster, wiring in Game / EnemyAIController.
import type { EnemyDefinition, SkillDefinition } from '../core/types';
import { sk } from './bossSkills';
import { DEN_X, DEN_Z } from './worldLayout';
import type { NpcRole } from './npcs';

export interface MonsterDef {
  /** rig key in world/monster (MONSTERS) */
  id: string;
  island: number;
  name: string;
  /** short epithet shown under the name */
  title: string;
  /** one word for the HUD / compass */
  short: string;
  /** challenge + enrage barks (kept to a line each) */
  roar: string;
  rage: string;
  /** UI / aura colour */
  color: number;
  stats: { hp: number; atk: number; def: number; spd: number; acc?: number; crit?: number };
  /** natural weapon: damage and feel */
  weapon: { name: string; dmg: number; acc: number; crit: number; spd: number };
  /** skills (ids in MONSTER_SKILLS) and the big move it falls back on below 65% HP */
  skills: string[];
  signature: string;
  /** the den behind the village: centre (x, z) and a look for its dressing (see world/islands/Lair.ts) */
  den: { at: [number, number]; look: 'bones' | 'ember' | 'ice' | 'hive' | 'roots' | 'void' };
  /** patrol waypoints (x, z) round the den (derived from `den`) */
  lair: [number, number][];
  /** how the town talks about it while it lives / once it is down */
  cry: Partial<Record<NpcRole, string>>;
  tip: string;
  thanks: Partial<Record<NpcRole, string>>;
  /** one line the nearest citizen shouts when it roars */
  shout: string;
  xp: number;
  gold: number;
  /** trophy weapon (rolled like a boss drop) */
  loot: string;
}

// ---- skills: each monster has three attacks (slam / sweep / gore) + one mend or buff + its signature ----------------------
const list: SkillDefinition[] = [
  // 0 Gearbark Colossus ---------------------------------------------------------------------------------------------------
  sk('gb_quake', 'Root Quake', 'heavy_slash', { desc: 'Fists of oak and brass hammer the ground.', pow: 1.6, acc: 86, prio: -1, cd: 3, tStatus: ['exposed', 2, 0.5] }),
  sk('gb_sweep', 'Branch Sweep', 'spin_slash', { desc: 'A wide swing of timber arms.', pow: 1.0, acc: 95, cd: 2, tDebuff: ['speed', -1] }),
  sk('gb_ram', 'Gear Ram', 'thrust', { desc: 'Charges with its grinding shoulder.', pow: 1.25, acc: 90, cd: 2, tStatus: ['stunned', 1, 0.3] }),
  sk('gb_mend', 'Sap Mend', 'buff', { desc: 'Sap seals the cracks in its bark.', heal: 0.12, sBuff: ['defense', 1], cd: 4 }),
  sk('gb_overgrind', 'Overgrind', 'heavy_slash', { desc: 'Every gear in its chest screams at once.', pow: 2.0, acc: 88, crit: 15, cd: 5, sBuff: ['attack', 1], tStatus: ['bleeding', 3, 1] }),
  // 1 Dune Scorpion Queen ----------------------------------------------------------------------------------------------------
  sk('sq_sting', 'Queen\'s Sting', 'thrust', { desc: 'A venom-dripping stinger lashes down.', pow: 1.2, acc: 92, cd: 2, tStatus: ['bleeding', 3, 0.9] }),
  sk('sq_claw', 'Pincer Crush', 'spin_slash', { desc: 'Two great claws close like a vice.', pow: 1.05, acc: 95, cd: 2, tDebuff: ['defense', -1] }),
  sk('sq_burrow', 'Sand Burst', 'heavy_slash', { desc: 'Erupts from the dune in a blast of sand.', pow: 1.5, acc: 85, prio: 1, crit: 20, cd: 3, tDebuff: ['accuracy', -1] }),
  sk('sq_harden', 'Chitin Plate', 'buff', { desc: 'Her shell hardens like iron.', sBuff: ['defense', 2], sStatus: ['defensive', 2, 1], cd: 4 }),
  sk('sq_neurotoxin', 'Neurotoxin', 'thrust', { desc: 'The deadliest sting in the dunes.', pow: 1.9, acc: 88, crit: 18, cd: 5, tStatus: ['stunned', 1, 0.45], tDebuff: ['speed', -1] }),
  // 2 Hrimgrav Frost Wyrm ------------------------------------------------------------------------------------------------------
  sk('fw_bite', 'Glacier Bite', 'thrust', { desc: 'Jaws like twin icebergs.', pow: 1.25, acc: 90, cd: 2, tDebuff: ['speed', -1] }),
  sk('fw_coil', 'Coil Crush', 'spin_slash', { desc: 'Its frozen coils sweep the shore.', pow: 1.05, acc: 94, cd: 2, tStatus: ['weakened', 2, 0.5] }),
  sk('fw_breath', 'Whiteout Breath', 'heavy_slash', { desc: 'A blizzard pours from its throat.', pow: 1.55, acc: 88, prio: -1, cd: 3, tStatus: ['stunned', 1, 0.3], tDebuff: ['accuracy', -1] }),
  sk('fw_thicken', 'Rime Armor', 'buff', { desc: 'Fresh frost thickens over its scales.', sBuff: ['defense', 1], heal: 0.1, cd: 4 }),
  sk('fw_glacier', 'Glacial Collapse', 'heavy_slash', { desc: 'The fjord itself falls on you.', pow: 2.0, acc: 86, crit: 12, cd: 5, tStatus: ['stunned', 1, 0.5], tDebuff: ['speed', -1] }),
  // 3 Ignaroth Caldera Drake -----------------------------------------------------------------------------------------------------
  sk('id_claw', 'Magma Claw', 'spin_slash', { desc: 'Claws dripping molten rock.', pow: 1.1, acc: 94, cd: 2, tStatus: ['bleeding', 2, 0.6] }),
  sk('id_bite', 'Ember Fang', 'thrust', { desc: 'A bite that cooks what it catches.', pow: 1.25, acc: 90, cd: 2, tStatus: ['bleeding', 3, 0.7] }),
  sk('id_breath', 'Caldera Breath', 'heavy_slash', { desc: 'A gout of liquid fire.', pow: 1.7, acc: 84, prio: -1, crit: 10, cd: 3, tStatus: ['bleeding', 3, 0.9] }),
  sk('id_stoke', 'Stoke the Core', 'buff', { desc: 'Its furnace heart flares white.', sBuff: ['attack', 1], sStatus: ['focused', 3, 1], cd: 4 }),
  sk('id_eruption', 'Eruption', 'jump_slash', { desc: 'Leaps skyward and crashes down in flame.', pow: 2.1, acc: 86, crit: 15, cd: 5, sBuff: ['speed', 1], tStatus: ['bleeding', 3, 1] }),
  // 4 Mycelord Fungal Hydra --------------------------------------------------------------------------------------------------------
  sk('mh_bite', 'Spore Bite', 'thrust', { desc: 'One head bites, spores bloom in the wound.', pow: 1.1, acc: 93, cd: 2, tStatus: ['bleeding', 3, 0.85] }),
  sk('mh_lash', 'Many-Headed Lash', 'spin_slash', { desc: 'Four necks whip around at once.', pow: 1.1, acc: 95, cd: 2, tDebuff: ['speed', -1] }),
  sk('mh_cloud', 'Sporefall', 'heavy_slash', { desc: 'A choking cloud rains from the caps.', pow: 1.45, acc: 92, prio: -1, cd: 3, tStatus: ['weakened', 3, 0.8], tDebuff: ['accuracy', -1] }),
  sk('mh_regrow', 'Regrowth', 'buff', { desc: 'Severed stalks grow back at once.', heal: 0.2, sBuff: ['defense', 1], cd: 4 }),
  sk('mh_bloom', 'Death Bloom', 'heavy_slash', { desc: 'Every cap bursts at the same instant.', pow: 1.9, acc: 90, cd: 5, tStatus: ['bleeding', 4, 1], tDebuff: ['attack', -1] }),
  // 5 Zephyrax Crystal Wyvern ------------------------------------------------------------------------------------------------------
  sk('zw_rake', 'Shard Rake', 'slash', { desc: 'Talons of raw amethyst.', pow: 1.1, acc: 96, prio: 1, cd: 2 }),
  sk('zw_tail', 'Prism Tail', 'spin_slash', { desc: 'Its crystal tail slices the air.', pow: 1.15, acc: 94, cd: 2, tDebuff: ['defense', -1] }),
  sk('zw_dive', 'Stormfall Dive', 'jump_slash', { desc: 'Folds its wings and drops like a meteor.', pow: 1.75, acc: 84, prio: 1, crit: 20, cd: 3 }),
  sk('zw_gale', 'Gale Wings', 'buff', { desc: 'Rides the thermals, impossible to pin.', sBuff: ['speed', 2], sStatus: ['defensive', 2, 1], cd: 4 }),
  sk('zw_shatter', 'Resonant Shatter', 'heavy_slash', { desc: 'A shriek that cracks every crystal around you.', pow: 2.0, acc: 90, crit: 15, cd: 5, tStatus: ['stunned', 1, 0.4], tDebuff: ['defense', -1] }),
  // 6 Shuten Oni ----------------------------------------------------------------------------------------------------------------------
  sk('on_club', 'Iron Kanabo', 'heavy_slash', { desc: 'A spiked iron club swung with both arms.', pow: 1.7, acc: 84, prio: -1, cd: 3, tStatus: ['exposed', 2, 0.55] }),
  sk('on_sweep', 'Demon Sweep', 'spin_slash', { desc: 'The club comes round a second time.', pow: 1.1, acc: 94, cd: 2, tStatus: ['weakened', 2, 0.4] }),
  sk('on_grab', 'Crushing Grip', 'thrust', { desc: 'A hand the size of a door closes on you.', pow: 1.3, acc: 92, cd: 2, tStatus: ['stunned', 1, 0.35] }),
  sk('on_roar', 'Demon Roar', 'buff', { desc: 'A roar that shakes the pagoda bells.', sBuff: ['attack', 1], sStatus: ['focused', 3, 1], cd: 4 }),
  sk('on_rampage', 'Thousand-Demon Rampage', 'spin_slash', { desc: 'He forgets everything but the swing.', pow: 2.1, acc: 88, crit: 20, cd: 5, sBuff: ['speed', 1], tStatus: ['bleeding', 3, 0.9] }),
  // 7 Brassmaw Kraken --------------------------------------------------------------------------------------------------------------------
  sk('bk_lash', 'Tentacle Lash', 'spin_slash', { desc: 'Brass-banded tentacles whip across the plaza.', pow: 1.1, acc: 94, cd: 2, tDebuff: ['speed', -1] }),
  sk('bk_beak', 'Clockwork Beak', 'thrust', { desc: 'A beak of cogs snaps shut.', pow: 1.25, acc: 90, cd: 2, tStatus: ['bleeding', 2, 0.6] }),
  sk('bk_squeeze', 'Abyssal Squeeze', 'heavy_slash', { desc: 'Eight arms close at once.', pow: 1.6, acc: 86, prio: -1, cd: 3, tStatus: ['stunned', 1, 0.35] }),
  sk('bk_ink', 'Ink Cloud', 'buff', { desc: 'Dark ink hides its next move.', sBuff: ['defense', 1], sStatus: ['defensive', 2, 1], heal: 0.08, cd: 4 }),
  sk('bk_maelstrom', 'Maelstrom', 'spin_slash', { desc: 'Every arm spins the water into a vortex.', pow: 2.0, acc: 88, crit: 12, cd: 5, tStatus: ['exposed', 3, 0.9], tDebuff: ['speed', -1] }),
  // 8 Solarion Gilded Griffin ----------------------------------------------------------------------------------------------------------
  sk('sg_talon', 'Gilded Talons', 'slash', { desc: 'Marble claws, gold-edged.', pow: 1.15, acc: 95, prio: 1, cd: 2 }),
  sk('sg_wing', 'Wing Buffet', 'spin_slash', { desc: 'A gust of beaten-gold wings.', pow: 1.05, acc: 96, cd: 2, tDebuff: ['accuracy', -1] }),
  sk('sg_dive', 'Sunstrike Dive', 'jump_slash', { desc: 'Falls out of the sun.', pow: 1.8, acc: 86, prio: 1, crit: 20, cd: 3, tStatus: ['exposed', 2, 0.5] }),
  sk('sg_halo', 'Halo of Dawn', 'buff', { desc: 'Its halo blazes, mending marble.', heal: 0.12, sBuff: ['defense', 1], sStatus: ['defensive', 2, 1], cd: 4 }),
  sk('sg_solar', 'Solar Judgement', 'heavy_slash', { desc: 'A beam of pure noon.', pow: 2.0, acc: 100, pen: 0.4, crit: 15, cd: 5, tStatus: ['weakened', 3, 1] }),
  // 9 The Voidmaw ------------------------------------------------------------------------------------------------------------------------
  sk('vm_snap', 'Event Snap', 'thrust', { desc: 'The maw closes on a patch of reality.', pow: 1.3, acc: 94, pen: 0.3, cd: 2 }),
  sk('vm_tendril', 'Null Tendrils', 'spin_slash', { desc: 'Tendrils of nothing sweep the ground.', pow: 1.1, acc: 95, cd: 2, tDebuff: ['defense', -1] }),
  sk('vm_collapse', 'Gravity Well', 'heavy_slash', { desc: 'The ground falls toward it.', pow: 1.65, acc: 90, prio: -1, cd: 3, tStatus: ['stunned', 1, 0.4] }),
  sk('vm_feed', 'Devour Light', 'buff', { desc: 'It drinks the light and grows.', heal: 0.15, sBuff: ['attack', 1], cd: 4 }),
  sk('vm_singularity', 'Singularity', 'heavy_slash', { desc: 'Everything bends inward. Everything.', pow: 2.2, acc: 92, crit: 15, pen: 0.35, cd: 5, tStatus: ['exposed', 3, 1], tDebuff: ['speed', -1] }),
  // Independent frontier bosses: themed skills, with no story or key rewards.
  sk('cy_stomp', 'Cyclops Stomp', 'heavy_slash', { desc: 'A heavy foot shakes the highlands.', pow: 1.5, acc: 88, cd: 3, tStatus: ['exposed', 2, 0.5] }),
  sk('cy_sweep', 'Wild Sweep', 'spin_slash', { desc: 'A wide, angry swing.', pow: 1.05, acc: 94, cd: 2, tDebuff: ['speed', -1] }),
  sk('cy_focus', 'Single-Minded', 'buff', { desc: 'The cyclops focuses its enormous eye.', sBuff: ['attack', 1], cd: 4 }),
  sk('cy_crash', 'Highland Crash', 'jump_slash', { desc: 'Bront leaps and lands with crushing force.', pow: 1.9, acc: 85, cd: 5, tStatus: ['stunned', 1, 0.35] }),
  sk('ye_claw', 'Frost Claw', 'slash', { desc: 'Icy claws rake the air.', pow: 1.15, acc: 94, cd: 2, tDebuff: ['speed', -1] }),
  sk('ye_breath', 'Snow Squall', 'heavy_slash', { desc: 'A cloud of snow obscures the battlefield.', pow: 1.45, acc: 87, cd: 3, tDebuff: ['accuracy', -1] }),
  sk('ye_fur', 'Winter Coat', 'buff', { desc: 'Snowmaw braces beneath a thick coat of frost.', sBuff: ['defense', 1], heal: 0.1, cd: 4 }),
  sk('ye_avalanche', 'Avalanche', 'jump_slash', { desc: 'Snowmaw crashes down like a rolling avalanche.', pow: 1.9, acc: 86, cd: 5, tStatus: ['stunned', 1, 0.4] }),

  sk('ty_bite', 'Tyrant Bite', 'thrust', { desc: 'The ancient predator lunges with enormous jaws.', pow: 1.35, acc: 91, cd: 2, tStatus: ['bleeding', 2, .7] }),
  sk('ty_stomp', 'Tyrant Stomp', 'heavy_slash', { desc: 'A massive foot crashes down.', pow: 1.6, acc: 85, cd: 3, tStatus: ['exposed', 2, .6] }),
  sk('ty_roar', 'Terrible Roar', 'buff', { desc: 'The hunter gathers its strength.', sBuff: ['attack', 1], cd: 4 }),
  sk('ty_stampede', 'Primal Stampede', 'jump_slash', { desc: 'A devastating prehistoric charge.', pow: 2.0, acc: 86, cd: 5, tStatus: ['stunned', 1, .35] }),
  sk('sp_fang', 'Venom Fang', 'thrust', { desc: 'The spider queen strikes with long fangs.', pow: 1.2, acc: 93, cd: 2, tStatus: ['bleeding', 3, .75] }),
  sk('sp_web', 'Web Snare', 'spin_slash', { desc: 'Silken strands slow the target.', pow: 1.0, acc: 94, cd: 2, tDebuff: ['speed', -1] }),
  sk('sp_shell', 'Hardened Carapace', 'buff', { desc: 'The queen braces behind her armored shell.', sBuff: ['defense', 1], cd: 4 }),
  sk('sp_pounce', 'Widow Pounce', 'jump_slash', { desc: 'Eight legs propel the queen into a sudden lunge.', pow: 1.9, acc: 88, cd: 5, tStatus: ['weakened', 2, .7] }),

  sk('th_needle', 'Needle Barrage', 'thrust', { desc:'A hail of enchanted thorns.', pow:1.25, acc:93, cd:2, tStatus:['bleeding',2,.7] }),
  sk('th_bloom', 'Briar Bloom', 'jump_slash', { desc:'A crown of vines erupts from the ground.', pow:1.85, acc:87, cd:5, tDebuff:['speed',-1] }),
  sk('mu_cloud', 'Spore Cloud', 'spin_slash', { desc:'A cloud of luminous spores.', pow:1.15, acc:94, cd:2, tDebuff:['accuracy',-1] }),
  sk('mu_burst', 'Mycelium Burst', 'heavy_slash', { desc:'A pulse of ancient fungal magic.', pow:1.85, acc:87, cd:5, tStatus:['weakened',2,.7] }),
  sk('st_ray', 'Star Ray', 'thrust', { desc:'A blazing beam from the little dragon king.', pow:1.35, acc:92, cd:2, tStatus:['exposed',2,.6] }),
  sk('st_comet', 'Cometfall', 'jump_slash', { desc:'A meteor-bright diving strike.', pow:1.95, acc:86, cd:5, tStatus:['stunned',1,.35] }),
];

export const MONSTER_SKILLS: Record<string, SkillDefinition> = Object.fromEntries(list.map((s) => [s.id, s]));

// ---- roster ---------------------------------------------------------------------------------------------------------------------------
export const MONSTER_DEFS: MonsterDef[] = [
  {
    id: 'gearbark', island: 0, name: 'Gearbark Colossus', title: 'Terror of Oakridge', short: 'Gearbark', color: 0xffa22a,
    roar: 'The Colossus tears a tree from the earth and ROARS!', rage: 'Every gear in its chest begins to scream!',
    stats: { hp: 420, atk: 26, def: 18, spd: 9 },
    weapon: { name: 'Oak-and-Brass Fists', dmg: 34, acc: 86, crit: 8, spd: -6 },
    skills: ['gb_quake', 'gb_sweep', 'gb_ram', 'gb_mend'], signature: 'gb_overgrind',
    den: { at: [-6, 58], look: 'roots' }, lair: [],
    cry: {
      captain: 'The Colossus is at the treeline. Our walls will not hold. Stop it!',
      elder: 'Old oaks, new gears. The Foundry woke something. Please.',
      villager1: 'It crushed the north fence like a twig!',
      villager2: 'That is no tree. Trees do not chase you.',
    },
    tip: 'Its gear-heart is slow to turn. Parry the slam, then strike.',
    thanks: { captain: 'The Colossus is down! Oakridge owes you.', elder: 'The grove sleeps again. Thank you.', villager1: 'We still have a town! Bless you!' },
    shout: 'It is coming! Help!', xp: 440, gold: 330, loot: 'crimson_executioner',
  },
  {
    id: 'scorpion', island: 1, name: 'Dune Scorpion Queen', title: 'Sovereign of the Sands', short: 'Queen', color: 0x9dff4a,
    roar: 'The Queen bursts from the dune, claws raised!', rage: 'Her stinger glows. She is done playing!',
    stats: { hp: 350, atk: 28, def: 17, spd: 17 },
    weapon: { name: 'Claws and Stinger', dmg: 33, acc: 90, crit: 12, spd: 2 },
    skills: ['sq_sting', 'sq_claw', 'sq_burrow', 'sq_harden'], signature: 'sq_neurotoxin',
    den: { at: [10, 60], look: 'hive' }, lair: [],
    cry: {
      captain: 'The Queen hunts our caravans. The wall is next. Stop her!',
      elder: 'She woke when the sun stopped. End it, child.',
      villager1: 'The wells shake when she walks!',
      villager2: 'Even the scarabs ran away.',
    },
    tip: 'She raises her tail before the sting. Parry it, then hit hard.',
    thanks: { captain: 'The Queen is dead! The dunes breathe again.', elder: 'The sands are quiet. Thank you.', villager1: 'We can drink in peace!' },
    shout: 'Her tail! Run!', xp: 450, gold: 340, loot: 'longshot_sniper',
  },
  {
    id: 'wyrm', island: 2, name: 'Hrimgrav Frost Wyrm', title: 'Bane of the Fjord', short: 'Hrimgrav', color: 0x7affff,
    roar: 'Ice cracks across the fjord as Hrimgrav rises!', rage: 'The temperature plunges. Its eyes turn white!',
    stats: { hp: 390, atk: 27, def: 16, spd: 12 },
    weapon: { name: 'Glacier Jaws', dmg: 35, acc: 88, crit: 10, spd: -3 },
    skills: ['fw_bite', 'fw_coil', 'fw_breath', 'fw_thicken'], signature: 'fw_glacier',
    den: { at: [-8, 58], look: 'ice' }, lair: [],
    cry: {
      captain: 'Hrimgrav circles the fjord. The ice is cracking. Stop it!',
      elder: 'It slept under the ice for ages. Something woke it.',
      villager1: 'Its breath froze my boat solid!',
      villager2: 'I heard the crack. It was not the ice.',
    },
    tip: 'Its breath dulls your aim. Hit it when it rears back.',
    thanks: { captain: 'Hrimgrav is slain! The fjord is ours again.', elder: 'The ice sings softly now. Thank you.', villager1: 'My boat is safe!' },
    shout: 'The ice! It is breaking!', xp: 460, gold: 345, loot: 'frostbite_twinblade',
  },
  {
    id: 'drake', island: 3, name: 'Ignaroth Caldera Drake', title: 'Scourge of the Forge', short: 'Ignaroth', color: 0xff7a1c,
    roar: 'Ignaroth lands in a spray of lava and bellows!', rage: 'Its chest glows white-hot. The ground melts!',
    stats: { hp: 370, atk: 30, def: 14, spd: 16 },
    weapon: { name: 'Magma Claws', dmg: 37, acc: 88, crit: 12, spd: 0 },
    skills: ['id_claw', 'id_bite', 'id_breath', 'id_stoke'], signature: 'id_eruption',
    den: { at: [6, 62], look: 'ember' }, lair: [],
    cry: {
      captain: 'Ignaroth burns the forge roads. Stop it, or we all burn!',
      elder: 'The caldera cracks when it roars. End this.',
      villager1: 'Everything is ash! Everything!',
      villager2: 'The sky turned orange. It is coming!',
    },
    tip: 'It telegraphs its breath with a deep inhale. Parry the glint.',
    thanks: { captain: 'The Drake is dead! The forges breathe easy.', elder: 'The caldera sleeps. We owe you everything.', villager1: 'No more fire in the night!' },
    shout: 'Fire! It is breathing fire!', xp: 470, gold: 350, loot: 'magma_reaver',
  },
  {
    id: 'hydra', island: 4, name: 'Mycelord Fungal Hydra', title: 'Blight of the Mire', short: 'Mycelord', color: 0x40ffd0,
    roar: 'Four heads rise from the glowing mire and hiss!', rage: 'Its caps swell. Spores hang thick in the air!',
    stats: { hp: 410, atk: 24, def: 15, spd: 13 },
    weapon: { name: 'Spore-Laden Fangs', dmg: 31, acc: 92, crit: 8, spd: -1 },
    skills: ['mh_bite', 'mh_lash', 'mh_cloud', 'mh_regrow'], signature: 'mh_bloom',
    den: { at: [-10, 60], look: 'hive' }, lair: [],
    cry: {
      captain: 'The Hydra creeps closer each night. Burn it back!',
      elder: 'Cut one head and it grows two. Strike the body.',
      villager1: 'The mushrooms are screaming. Do you hear it?',
      villager2: 'My garden is covered in spores!',
    },
    tip: 'It mends fast. Keep the pressure on and do not let it breathe.',
    thanks: { captain: 'The Hydra is down! The mire is calm.', elder: 'The spores are settling. Thank you.', villager1: 'The mushrooms are quiet at last!' },
    shout: 'The spores! Cover your face!', xp: 480, gold: 355, loot: 'emerald_viper_pistols',
  },
  {
    id: 'wyvern', island: 5, name: 'Zephyrax Crystal Wyvern', title: 'Tyrant of the Skycrag', short: 'Zephyrax', color: 0xb26cff,
    roar: 'Zephyrax screams down from the crags, wings flashing!', rage: 'Crystals ring along its spine. The sky darkens!',
    stats: { hp: 340, atk: 28, def: 15, spd: 21 },
    weapon: { name: 'Amethyst Talons', dmg: 34, acc: 94, crit: 16, spd: 6 },
    skills: ['zw_rake', 'zw_tail', 'zw_dive', 'zw_gale'], signature: 'zw_shatter',
    den: { at: [3, 64], look: 'bones' }, lair: [],
    cry: {
      captain: 'The Wyvern snatches our goats and roofs. Drive it off!',
      elder: 'Its scream cracks the crystals. The town will fall.',
      villager1: 'It dives out of nowhere!',
      villager2: 'My roof is gone! Please!',
    },
    tip: 'It is fast but brittle. Parry the dive and punish it.',
    thanks: { captain: 'The Wyvern is dead! The sky is ours.', elder: 'The crystals hum in peace. Thank you.', villager1: 'I can look up again!' },
    shout: 'Above us! It is above us!', xp: 490, gold: 360, loot: 'thunder_arc_cannon',
  },
  {
    id: 'oni', island: 6, name: 'Shuten Oni', title: 'Demon of the Pagoda', short: 'Oni', color: 0xffd23a,
    roar: 'The Oni slams his kanabo down and laughs!', rage: 'His eyes burn red. The laughter stops!',
    stats: { hp: 400, atk: 31, def: 16, spd: 14 },
    weapon: { name: 'Iron Kanabo', dmg: 38, acc: 86, crit: 12, spd: -4 },
    skills: ['on_club', 'on_sweep', 'on_grab', 'on_roar'], signature: 'on_rampage',
    den: { at: [12, 58], look: 'bones' }, lair: [],
    cry: {
      captain: 'The Oni came down from the mountain. Stop him!',
      elder: 'An old demon, an older hunger. Please.',
      villager1: 'He laughs while he smashes!',
      villager2: 'The pagoda bells will not stop ringing.',
    },
    tip: 'Parry the club, then strike. He tires of long fights.',
    thanks: { captain: 'The Oni is slain! Zenith is safe.', elder: 'The mountain is quiet. Thank you.', villager1: 'The bells have stopped!' },
    shout: 'The Oni! Run!', xp: 500, gold: 365, loot: 'voidreaper_scythe',
  },
  {
    id: 'kraken', island: 7, name: 'Brassmaw Kraken', title: 'Horror of the Deep', short: 'Kraken', color: 0x40e8ff,
    roar: 'Brass tentacles heave over the dome wall!', rage: 'The water boils around it. Cogs spin wild!',
    stats: { hp: 420, atk: 26, def: 17, spd: 12 },
    weapon: { name: 'Banded Tentacles', dmg: 33, acc: 90, crit: 8, spd: -3 },
    skills: ['bk_lash', 'bk_beak', 'bk_squeeze', 'bk_ink'], signature: 'bk_maelstrom',
    den: { at: [-10, 60], look: 'ice' }, lair: [],
    cry: {
      captain: 'It is over the dome wall! If it breaks the glass we drown!',
      elder: 'The deep sent it. Do not let it reach the dome.',
      villager1: 'I can hear the glass cracking!',
      villager2: 'It has the clock tower in its arms!',
    },
    tip: 'Cut its arms down with sweeping strikes. Its beak is the weak spot.',
    thanks: { captain: 'The Kraken is dead! The dome holds.', elder: 'The deep is still. We are in your debt.', villager1: 'We can breathe!' },
    shout: 'The glass! It is cracking!', xp: 510, gold: 370, loot: 'twin_sabers',
  },
  {
    id: 'griffin', island: 8, name: 'Solarion the Gilded Griffin', title: 'Fallen Guardian of Celestia', short: 'Solarion', color: 0xffd24a,
    roar: 'Solarion drops from the sun and cries out!', rage: 'Its halo blazes. The temple shakes!',
    stats: { hp: 360, atk: 28, def: 18, spd: 20 },
    weapon: { name: 'Gilded Talons', dmg: 35, acc: 94, crit: 14, spd: 5 },
    skills: ['sg_talon', 'sg_wing', 'sg_dive', 'sg_halo'], signature: 'sg_solar',
    den: { at: [8, 58], look: 'bones' }, lair: [],
    cry: {
      captain: 'Our own guardian turned on us. Stop Solarion!',
      elder: 'The statue lives. It guards nothing now but rage.',
      villager1: 'It was a statue yesterday!',
      villager2: 'It is cracking the temple steps!',
    },
    tip: 'It dives from above. Parry the glint and punish its landing.',
    thanks: { captain: 'Solarion is down! Peace to Celestia.', elder: 'Rest, old guardian. Thank you, hero.', villager1: 'The steps are safe!' },
    shout: 'The griffin! Take cover!', xp: 520, gold: 375, loot: 'sunfire_cannon',
  },
  {
    id: 'voidmaw', island: 9, name: 'The Voidmaw', title: 'Hunger Between Worlds', short: 'Voidmaw', color: 0xe879f9,
    roar: 'Reality tears open and the Voidmaw looks at you!', rage: 'The monoliths scream. It is swallowing the light!',
    stats: { hp: 390, atk: 30, def: 16, spd: 17 },
    weapon: { name: 'Null Maw', dmg: 38, acc: 92, crit: 12, spd: 2 },
    skills: ['vm_snap', 'vm_tendril', 'vm_collapse', 'vm_feed'], signature: 'vm_singularity',
    den: { at: [0, 62], look: 'void' }, lair: [],
    cry: {
      captain: 'It is eating the light. The Nexus is dimming. Stop it!',
      elder: 'The void has teeth. I have seen them.',
      villager1: 'It looked at me. It KNEW me.',
      villager2: 'The monoliths stopped humming.',
    },
    tip: 'It devours light to heal. Burst it down before it feeds.',
    thanks: { captain: 'The Voidmaw is gone! The Nexus shines.', elder: 'The hunger has ended. Thank you.', villager1: 'The monoliths are humming again!' },
    shout: 'It is looking at us!', xp: 540, gold: 385, loot: 'omega_star_cannon',
  },
];

// the patrol loop round each den: a lazy ring that the beast walks, never leaving its lair
for (const m of MONSTER_DEFS) {
  // The sealed monster lair is in the far eastern corner, not beside the settlement.
  m.den.at = [DEN_X, DEN_Z];
  const [cx, cz] = m.den.at;
  m.lair = [0, 1, 2, 3, 4].map((i): [number, number] => {
    const a = 0.7 + i * 1.27 + m.island * 0.5;
    const r = 5.5 + (i % 2) * 2.4;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
}

export const MONSTER_BY_ISLAND: Record<number, MonsterDef> = Object.fromEntries(MONSTER_DEFS.map((m) => [m.island, m]));

/** the base EnemyDefinition (before the island's statMultiplier) of a monster */
export function monsterEnemyDef(m: MonsterDef): EnemyDefinition {
  const a = m.stats;
  return {
    id: `monster_${m.id}`,
    name: m.name,
    title: `${m.title} [MONSTER]`,
    archetype: 'Elite',
    isBoss: true, // poise 160, no fleeing, a second phase and the boss AI; bossIsland stays unset (no Sovereign gear / passives)
    isMonster: true,
    monsterId: m.id,
    level: 5,
    attributes: { maxHp: a.hp, hp: a.hp, attack: a.atk, defense: a.def, speed: a.spd, accuracy: a.acc ?? 96, critChance: a.crit ?? 12, critDamage: 1.7 },
    weaponId: 'steam_greatsword',
    naturalWeapon: { name: m.weapon.name, baseDamage: m.weapon.dmg, accuracy: m.weapon.acc, critChance: m.weapon.crit, speedModifier: m.weapon.spd, skillIds: [] },
    extraSkillIds: [...m.skills, m.signature],
    signatureSkillId: m.signature,
    aiHealCharges: 0, // monsters mend with their own skill, not a potion
    xpReward: m.xp,
    goldReward: m.gold,
    lootTable: [
      { itemId: 'aether_shard', chance: 1 },
      { itemId: 'medkit', chance: 0.6 },
      { weaponId: m.loot, chance: 0.7 },
    ],
    challengeQuote: m.roar,
    phase2Quote: m.rage,
    visual: { coatColor: m.color, trimColor: m.color, hatType: 'bandana', scale: 1 },
  };
}

/** Optional frontier bosses. Their stable IDs are saved separately from the island story. */
export const FRONTIER_BOSSES: ReadonlyArray<{ id: string; island: number; position: [number, number]; base: MonsterDef }> = [
  { id:'thornking', island:1, position:[-65,-190], base:{ ...MONSTER_DEFS[0], id:'thornking', name:'Thornking', title:'Crown of the Briar', short:'Thornking', color:0x9dcc5e, roar:'The thorn crown rises from the earth!', rage:'The briars answer their king!', stats:{hp:270,atk:23,def:15,spd:12}, weapon:{name:'Thorn Fists',dmg:26,acc:93,crit:10,spd:0}, skills:['th_needle','sp_shell'], signature:'th_bloom', xp:255,gold:190 } },
  { id:'sporecrown', island:4, position:[40,-180], base:{ ...MONSTER_DEFS[4], id:'sporecrown', name:'Sporecrown', title:'Sovereign of Spores', short:'Sporecrown', color:0xf39c68, roar:'A giant mushroom unfolds its glowing crown!', rage:'The air fills with shimmering spores!', stats:{hp:285,atk:22,def:14,spd:11}, weapon:{name:'Fungal Fists',dmg:25,acc:94,crit:9,spd:0}, skills:['mu_cloud','sp_shell'], signature:'mu_burst', xp:260,gold:195 } },
  { id:'starwyrm', island:5, position:[125,-180], base:{ ...MONSTER_DEFS[3], id:'starwyrm', name:'Astravolt', title:'The Comet Wyrm', short:'Astravolt', color:0xa284ec, roar:'A winged star falls from the sky!', rage:'Astravolt gathers the light of a comet!', stats:{hp:295,atk:25,def:12,spd:17}, weapon:{name:'Comet Claws',dmg:28,acc:94,crit:12,spd:1}, skills:['st_ray','ty_roar'], signature:'st_comet', xp:280,gold:210 } },
  { id: 'tyrant', island: 6, position: [-120, 155], base: { ...MONSTER_DEFS[0], id: 'tyrant', name: 'Oldfang', title: 'Tyrant of the Wilds', short: 'Tyrant', color: 0xc77342, roar: 'Oldfang shakes the wilds with a mighty roar!', rage: 'The ancient tyrant charges!', stats: { hp: 310, atk: 26, def: 14, spd: 12 }, weapon: { name: 'Tyrant Jaws', dmg: 30, acc: 92, crit: 12, spd: -1 }, skills: ['ty_bite','ty_stomp','ty_roar'], signature: 'ty_stampede', xp: 290, gold: 210 } },
  { id: 'spider_queen', island: 7, position: [65, 135], base: { ...MONSTER_DEFS[4], id: 'spider_queen', name: 'Silkfang', title: 'Webwood Queen', short: 'Spider Queen', color: 0xa4db66, roar: 'A huge shadow descends on eight legs!', rage: 'Silkfang strikes from her web!', stats: { hp: 250, atk: 24, def: 11, spd: 16 }, weapon: { name: 'Venom Fangs', dmg: 27, acc: 95, crit: 13, spd: 1 }, skills: ['sp_fang','sp_web','sp_shell'], signature: 'sp_pounce', xp: 275, gold: 200 } },
  { id: 'cyclops', island: 8, position: [-163, 152], base: { ...MONSTER_DEFS[0], id: 'cyclops', name: 'Bront the One-Eyed', title: 'Highland Cyclops', short: 'Cyclops', color: 0xf5b34c, roar: 'Bront challenges you with a thunderous bellow!', rage: 'The cyclops pounds the ground!', stats: { hp: 260, atk: 23, def: 13, spd: 11 }, weapon: { name: 'Cyclops Fist', dmg: 27, acc: 91, crit: 8, spd: -1 }, skills: ['cy_stomp','cy_sweep','cy_focus'], signature: 'cy_crash', xp: 240, gold: 180 } },
  { id: 'yeti', island: 2, position: [170, -100], base: { ...MONSTER_DEFS[2], id: 'yeti', name: 'Snowmaw', title: 'Wandering Yeti', short: 'Yeti', color: 0xa9ecff, roar: 'Snowmaw bursts from the wilds!', rage: 'Snowmaw roars into a freezing gale!', stats: { hp: 285, atk: 24, def: 12, spd: 13 }, weapon: { name: 'Frost Claws', dmg: 28, acc: 92, crit: 10, spd: 0 }, skills: ['ye_claw','ye_breath','ye_fur'], signature: 'ye_avalanche', xp: 260, gold: 190 } },
];

/** Optional bosses belong to one later realm each; their saved instance IDs remain island-scoped. */
export function frontierBossesForIsland(island: number) { return FRONTIER_BOSSES.filter(boss => boss.island === island); }
