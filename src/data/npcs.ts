// Town cast and conversations for all ten islands: who stands where, what they look like, and what they say.
// Lines are deliberately short; the dialogue box types them out one at a time.
import type { CivKind } from '../world/ronin/FoeCivilians';
import type { HeroClassId } from '../core/types';
import { POOLS } from './npcVariants';

export type NpcRole = 'captain' | 'smith' | 'herbalist' | 'beastmaster' | 'elder' | 'merchant' | 'villager1' | 'villager2';
export type NpcInteractType = 'npc_captain' | 'npc_blacksmith' | 'npc_apothecary' | 'npc_beastmaster' | 'npc_elder' | 'npc_merchant' | 'npc_villager';
export type NpcProp = 'hammer' | 'staff' | 'basket' | 'none';

export interface NpcLook {
  female?: boolean;
  build?: number;
  skin?: number;
  hair?: number;
  coat: number;
  trim: number;
  accent?: number;
  variant?: number;
  shirt?: number;
  pants?: number;
  scale?: number;
}

export interface Person {
  name: string;
  title: string;
  look: NpcLook;
  /** first greeting */
  hi: string;
  /** rumours / lore, cycled by "Chat" */
  r: string[];
}

export interface RoleMeta {
  kind: CivKind;
  type: NpcInteractType;
  id: string;
  /** world x, z in the town plan */
  at: [number, number];
  /** what they face when idle: a point */
  faces: [number, number];
  prop: NpcProp;
  idle?: 'mine' | 'forage' | 'wave';
  voice: number;
  radius: number;
  /** floating diamond over the head: the four service NPCs */
  marker: boolean;
}

export const ROLE_META: Record<NpcRole, RoleMeta> = {
  captain: { kind: 'marshal', type: 'npc_captain', id: 'npc_captain', at: [-2.8, 12.2], faces: [0, 5], prop: 'none', voice: 0.6, radius: 3.2, marker: true },
  smith: { kind: 'smith', type: 'npc_blacksmith', id: 'npc_blacksmith', at: [7.4, 5.5], faces: [6.1, 6.5], prop: 'hammer', idle: 'mine', voice: 0.14, radius: 3.2, marker: true },
  herbalist: { kind: 'herbalist', type: 'npc_apothecary', id: 'npc_apothecary', at: [-8.6, 1.2], faces: [0, 5], prop: 'basket', idle: 'forage', voice: 0.78, radius: 3.2, marker: true },
  beastmaster: { kind: 'ranger', type: 'npc_beastmaster', id: 'npc_beastmaster', at: [4.8, 12.0], faces: [0, 5], prop: 'none', idle: 'wave', voice: 0.4, radius: 3.2, marker: true },
  elder: { kind: 'elder', type: 'npc_elder', id: 'npc_elder', at: [-9.2, 18.4], faces: [0, 5], prop: 'staff', voice: 0.24, radius: 2.8, marker: false },
  merchant: { kind: 'merchant', type: 'npc_merchant', id: 'npc_merchant', at: [12.9, -3.1], faces: [0, 4], prop: 'none', idle: 'wave', voice: 0.68, radius: 2.8, marker: false },
  villager1: { kind: 'villager', type: 'npc_villager', id: 'npc_villager_a', at: [15.8, 16.2], faces: [0, 5], prop: 'none', voice: 0.86, radius: 2.5, marker: false },
  villager2: { kind: 'villager', type: 'npc_villager', id: 'npc_villager_b', at: [-18.5, 3.2], faces: [0, 5], prop: 'none', voice: 0.46, radius: 2.5, marker: false },
};

export const ROLE_ORDER: NpcRole[] = ['captain', 'smith', 'herbalist', 'beastmaster', 'elder', 'merchant', 'villager1', 'villager2'];

// skin & hair swatches
const FAIR = 0xf1cdb0, LIGHT = 0xe6bd9c, TAN = 0xd1a077, BRONZE = 0xb98458, BROWN = 0x946238, DEEP = 0x6d4428;
const BLACK = 0x1a1512, BRN = 0x4a2f20, AUBURN = 0x8a3a22, BLOND = 0xd9b45a, GREY = 0xc9c6c0, WHITE = 0xe8e5de, RED = 0xa33a1e, SILVER = 0xaab3c5, TEAL = 0x2dd4bf, PINK = 0xf4a6c0, VIOLET = 0x8b5cf6, GREEN = 0x2f6b4f, CORAL = 0xfb7185;

const P = (name: string, title: string, look: NpcLook, hi: string, r: string[]): Person => ({ name, title, look, hi, r });

export const CAST: Record<NpcRole, Person>[] = [
  // 0 ---------------------------------------------------------------------------------------- Oakridge
  {
    captain: P('Helena Thorne', 'Marshal', { female: true, skin: LIGHT, hair: AUBURN, coat: 0x1e3a8a, trim: 0xfbbf24 }, 'Easy, traveller. Oakridge is quiet. The road north is not.', ['Outlaws hit the east stockade at dawn.', "Vane's clockwork guards never sleep."]),
    smith: P('Garrick', 'Artificer', { build: 1.2, skin: TAN, hair: BRN, coat: 0x6b4a2b, trim: 0xc99e32 }, 'Garrick. Gold and gears in, shine out. What do you need?', ['Aether gears are rare. Smash crates, crack chests.', 'A tempered blade beats a lucky one.']),
    herbalist: P('Lyra', 'Alchemist', { female: true, skin: LIGHT, hair: 0x6b3d22, coat: 0x2f6b4f, trim: 0xe9c46a }, 'Lyra. Potions, tonics, very good tea. What ails you?', ['Herbs glow after rain. Pick them fast.', 'Wolves hunt in pairs. Tame one, flee two.']),
    beastmaster: P('Kaelen', 'Beastmaster', { skin: TAN, hair: BLACK, coat: 0x4a5d34, trim: 0xd9b86c }, "Kaelen. Beasts are friends you haven't met yet.", ['Snare it weak, not angry.', 'Ride a wolf and outrun any bandit.']),
    elder: P('Maro Finch', 'Elder', { skin: FAIR, hair: WHITE, coat: 0x6b4c7a, trim: 0xd9a82a }, 'Maro Finch, eldest here. Sit. The stories are free.', ['Ten isles drift in the Aether. Ours is the first.', 'Each isle has a Sovereign guarding its gate.']),
    merchant: P('Pip Hollowbrook', 'Merchant', { skin: LIGHT, hair: 0x241a14, coat: 0x3f6b8a, trim: 0xd9a82a, accent: 0xb83a3a }, 'Pip Hollowbrook! Wares from ten isles, prices from none.', ['I once sold a sock to a knight. He wept.', "Stock up here. Bosses don't take coin."]),
    villager1: P('Tilda', 'Baker', { female: true, skin: LIGHT, hair: BLOND, coat: 0xc27a56, trim: 0xf6e3b8, accent: 0xb94a3a, variant: 0 }, 'Fresh bread! Well. Fresh yesterday.', ['The Marshal pretends she hates my pies.']),
    villager2: P('Odo', 'Woodcutter', { skin: TAN, hair: BRN, coat: 0x5a6b34, trim: 0xd9bd6a, accent: 0xb45309, variant: 1 }, 'Axe is dull. Trees are stubborn.', ['Heard growling past the old mill.']),
  },
  // 1 ---------------------------------------------------------------------------------------- Sunscorch Dunes
  {
    captain: P('Nefer', 'Caravan-Warden', { female: true, skin: BRONZE, hair: BLACK, coat: 0x0f766e, trim: 0xf0c14b }, 'Water first, words later. Welcome to the dunes.', ["Sandstorms hide the Pharaoh's patrols.", 'Khafre-IX counts every grain. Do not be one.']),
    smith: P('Amun', 'Sun-Forger', { build: 1.2, skin: BROWN, hair: BLACK, coat: 0x8a5a2b, trim: 0xf0c14b }, 'Our forges burn on sunlight. Bring me your steel.', ['Gold blades dull fast. Temper them well.', 'Scorpion shells make the best plates.']),
    herbalist: P('Sahra', 'Spice-Mage', { female: true, skin: BRONZE, hair: BLACK, coat: 0xb23a48, trim: 0xf0c14b }, 'Saffron for courage, mint for sense. Choose.', ['Cactus water cures almost anything.', 'Never drink from a mirage. Ask me how I know.']),
    beastmaster: P('Tamu', 'Camel-Keeper', { skin: BROWN, hair: BLACK, coat: 0x9a6b2f, trim: 0xe9d8a6 }, "My camels spit at strangers. Don't take it personally.", ['Dune lizards bite hard. Tame them young.', 'A mount beats boots in all this sand.']),
    elder: P('Khenti', 'Sand-Sage', { skin: BROWN, hair: WHITE, coat: 0xe7d8b0, trim: 0xd4a017 }, 'Sit in the shade, child. Time is cheap here.', ['Our Pharaoh stopped the sun once. It sulks still.', 'Pyramids are doors. Few know to what.']),
    merchant: P('Zuri', 'Haggler', { skin: BRONZE, hair: 0x241a14, coat: 0x1f7a8c, trim: 0xf0c14b, accent: 0xd94f2b }, 'Friend! For you, my second-best price!', ['Everything is half price. Of the real price.', 'I sell shade. Cheap.']),
    villager1: P('Nia', 'Water-Bearer', { female: true, skin: BROWN, hair: BLACK, coat: 0x2b8a9e, trim: 0xf0c14b, accent: 0xd94f2b, variant: 3 }, 'Careful, the jar is heavier than it looks.', ['The oasis sings at night. Do not follow it.']),
    villager2: P('Bek', 'Scarab Collector', { skin: TAN, hair: BRN, coat: 0x8a6a2b, trim: 0xf0c14b, accent: 0x1fa5a0, variant: 2 }, "Shh! You'll scare the scarabs.", ['Golden ones are lucky. Blue ones bite.']),
  },
  // 2 ---------------------------------------------------------------------------------------- Frostspire Fjord
  {
    captain: P('Brynja', 'Shield-Captain', { female: true, skin: FAIR, hair: BLOND, coat: 0x1d4e89, trim: 0xcbd5e1 }, 'Skål, stranger! Keep your hands warm and your shield up.', ["The fjord ice cracks near the Admiral's fleet.", 'Borealis hates thaws. So do I.']),
    smith: P('Torvald', 'Rune-Smith', { build: 1.25, skin: FAIR, hair: RED, coat: 0x5b4636, trim: 0xcbd5e1 }, 'Rune-hammered steel never freezes. Interested?', ['Ice-iron rings true. Listen for it.', 'Frost makes steel brittle. Temper it twice.']),
    herbalist: P('Ingrid', 'Frost-Healer', { female: true, skin: FAIR, hair: SILVER, coat: 0x3b6ea5, trim: 0xe2e8f0 }, 'Warm broth, warm hands. Sit by the fire.', ['Frostleaf only blooms under snow.', 'Cold slows wounds. Heat mends them.']),
    beastmaster: P('Ragnar', 'Hound-Master', { build: 1.15, skin: FAIR, hair: GREY, coat: 0x4a5568, trim: 0xe2e8f0 }, 'My hounds like you. That is rare.', ['Snow wolves track by heartbeat.', 'Ice bears sleep light. Walk softly.']),
    elder: P('Eirik', 'Saga-Keeper', { skin: FAIR, hair: WHITE, coat: 0x6b7a8f, trim: 0xd4a017 }, 'Eirik the old. Every winter I forget a verse.', ['The Admiral sails a ship of ice. Mind the deck.', 'When the aurora burns green, the sea listens.']),
    merchant: P('Olaf', 'Furrier', { skin: FAIR, hair: BLOND, coat: 0x5b4636, trim: 0xcbd5e1, accent: 0x2b6cb0 }, 'Furs! Warm as a hearth, cheap as a rumour!', ['Bought a bear pelt. Bear wanted it back.', 'Warm gear sells fast. So do potions.']),
    villager1: P('Sigrid', 'Net-Mender', { female: true, skin: FAIR, hair: BLOND, coat: 0x4a7ab0, trim: 0xe2e8f0, accent: 0xb7791f, variant: 2 }, 'Fish are shy today. So am I.', ['Something large swims under the ice.']),
    villager2: P('Bjorn', 'Ice-Fisher', { skin: FAIR, hair: RED, coat: 0x5b6b7a, trim: 0xe2e8f0, accent: 0x2b6cb0, variant: 3 }, 'Quiet! They bite when it is quiet.', ['Hear that crack? Move along.']),
  },
  // 3 ---------------------------------------------------------------------------------------- Crimson Caldera
  {
    captain: P('Vesper', 'Ember-Captain', { female: true, skin: TAN, hair: RED, coat: 0x7f1d1d, trim: 0xff8a3a }, 'Mind the glow. The ground bites back here.', ['Ignis Vulcan melts anything he cannot forge.', 'Lava rivers shift at night. Stay on the road.']),
    smith: P('Kord', 'Magma-Smith', { build: 1.3, skin: BROWN, hair: BLACK, coat: 0x3b3d46, trim: 0xff8a3a }, 'Hot work. Good work. What are you carrying?', ['Magma steel hums when it is ready.', 'Soot in your lungs means you are alive.']),
    herbalist: P('Cinder', 'Ash-Healer', { female: true, skin: TAN, hair: SILVER, coat: 0x9a3412, trim: 0xfbbf24 }, 'Burns? Blisters? Heartbreak? I do all three.', ['Ashbloom heals what fire breaks.', 'Drink water. Always. Always.']),
    beastmaster: P('Rook', 'Salamander-Tamer', { skin: BRONZE, hair: BLACK, coat: 0x44403c, trim: 0xff8a3a }, "Careful, he's warm. And he's hungry.", ['Salamanders love hot coals. Feed carefully.', 'Lava hounds cannot be tamed. Do not try.']),
    elder: P('Ulric', 'Ashen Elder', { skin: TAN, hair: GREY, coat: 0x57534e, trim: 0xff8a3a }, 'I remember when this was a garden.', ['The Forge-Tyrant fed the mountain. Now it feeds him.', 'Calderas sleep. Ours is not sleeping.']),
    merchant: P('Dross', 'Slag-Trader', { skin: BROWN, hair: BLACK, coat: 0x44403c, trim: 0xff8a3a, accent: 0xea580c }, 'Scrap, slag, and sundries! Hot deals!', ["Everything's cheaper when it's on fire.", 'No refunds. No complaints. No eyebrows.']),
    villager1: P('Ember', 'Kiln-Keeper', { female: true, skin: TAN, hair: RED, coat: 0x8a3a22, trim: 0xff8a3a, accent: 0xea580c, variant: 0 }, "Don't touch! It's still glowing.", ['My pots survive anything but my brother.']),
    villager2: P('Flint', 'Miner', { skin: BROWN, hair: BLACK, coat: 0x57534e, trim: 0xff8a3a, accent: 0xfbbf24, variant: 0 }, 'Fresh from the deep. Smells like victory. And sulphur.', ["The walls hum below. Something's awake."]),
  },
  // 4 ---------------------------------------------------------------------------------------- Bioluminescent Mire
  {
    captain: P('Fenna', 'Mire-Warden', { female: true, skin: LIGHT, hair: GREEN, coat: 0x14532d, trim: 0x86efac }, 'Quiet steps. The mire listens.', ['Sylvanus brews things that walk.', 'Glow-moths mean safe ground. Mostly.']),
    smith: P('Grub', 'Bog-Smith', { build: 1.15, skin: TAN, hair: BRN, coat: 0x4a3b2a, trim: 0x86efac }, "Rust's a way of life here. I fight it daily.", ['Mossy steel? Still steel.', 'Do not forge near the spores. Trust me.']),
    herbalist: P('Mirabel', 'Spore-Witch', { female: true, skin: FAIR, hair: VIOLET, coat: 0x5b21b6, trim: 0xe879f9 }, "Tea? Of course. It's only mostly poison.", ['Glowcaps cure fevers. Never eat the blue ones.', 'The mushrooms gossip. Listen closely.']),
    beastmaster: P('Pol', 'Frog-Whisperer', { skin: LIGHT, hair: 0x365314, coat: 0x365314, trim: 0xbef264 }, 'Ribbit. I mean... hello.', ['Mire hounds hate fire. Use that.', 'Frogs know when it will rain. And when to run.']),
    elder: P('Morel', 'Mushroom Elder', { skin: LIGHT, hair: WHITE, coat: 0x6b5b3a, trim: 0xe879f9 }, 'We grew with the fungus. Or it grew with us.', ['Sylvanus was a healer once. Then he got curious.', 'At dusk the whole swamp lights up like a feast.']),
    merchant: P('Wick', 'Lantern-Peddler', { skin: TAN, hair: 0x241a14, coat: 0x3a5a40, trim: 0x86efac, accent: 0x7ee081 }, 'Lanterns! Light in the dark, glow in the soul!', ['Fireflies are free. I charge for the jar.', 'Mind the eyes in the reeds. They blink.']),
    villager1: P('Glim', 'Firefly-Keeper', { female: true, skin: LIGHT, hair: TEAL, coat: 0x2f7a5a, trim: 0xbef264, accent: 0x7ee081, variant: 2 }, 'They like you. See? They are blinking.', ['At midnight the reeds hum. It is beautiful.']),
    villager2: P('Reed', 'Marsh-Fisher', { skin: TAN, hair: BRN, coat: 0x5a6b34, trim: 0xbef264, accent: 0x7ee081, variant: 1 }, 'Caught a boot. Third one this week.', ['Big ripples out there. Bigger than me.']),
  },
  // 5 ---------------------------------------------------------------------------------------- Amethyst Skycrag
  {
    captain: P('Zara', 'Sky-Captain', { female: true, skin: BRONZE, hair: VIOLET, coat: 0x5b21b6, trim: 0xe0b8ff }, "Wind's picking up. Hold on to something.", ['Zephyra rides the storms. She hates being followed.', 'Floating rocks drift on a schedule. Mostly.']),
    smith: P('Lazuli', 'Crystal-Smith', { build: 1.1, skin: DEEP, hair: BLACK, coat: 0x4b4560, trim: 0x38bdf8 }, 'Amethyst cuts steel. I cut amethyst. Bring me work.', ['Crystal rings when it is true.', 'Flawed gems make the sharpest edges.']),
    herbalist: P('Opal', 'Gem-Healer', { female: true, skin: LIGHT, hair: PINK, coat: 0x86198f, trim: 0x38bdf8 }, 'Moonlight elixirs, stardust salves. What shines for you?', ['Gems hold light. Light mends flesh.', 'High air is thin. Breathe slow.']),
    beastmaster: P('Ash', 'Wyrm-Rider', { skin: TAN, hair: SILVER, coat: 0x3b3560, trim: 0xe879f9 }, 'Sky-wyrms bite. Sky-wyrms also carry. Pick one.', ['Wind hawks follow storms.', 'Do not look down. Everyone says it, nobody listens.']),
    elder: P('Quartzen', 'Seer', { skin: LIGHT, hair: WHITE, coat: 0x7a5fd0, trim: 0xe0b8ff }, "I've seen you coming for forty winters.", ['The crags are older than the sky.', 'Zephyra counts the days. She expects you.']),
    merchant: P('Prism', 'Shard-Dealer', { skin: BRONZE, hair: 0x241a14, coat: 0x4b4560, trim: 0xe0b8ff, accent: 0xe879f9 }, 'Shards! Cut by wind, polished by luck!', ['Every gem is cursed. Mine are discounted.', 'Buy two, get a third. Slightly cracked.']),
    villager1: P('Lumi', 'Gem-Cutter', { female: true, skin: DEEP, hair: BLACK, coat: 0x7a3fb0, trim: 0xe0b8ff, accent: 0x38bdf8, variant: 0 }, "One wrong tap and it's dust. Ha! No pressure.", ['Gems sing when cut right. I hum along.']),
    villager2: P('Tor', 'Cragger', { skin: TAN, hair: BRN, coat: 0x5a5470, trim: 0xe0b8ff, accent: 0xe879f9, variant: 2 }, 'Ropes, pitons, courage. Two out of three.', ['Saw a rock float away yesterday. It waved.']),
  },
  // 6 ---------------------------------------------------------------------------------------- Sakura Zenith
  {
    captain: P('Akane', 'Shogun-Warden', { female: true, skin: LIGHT, hair: BLACK, coat: 0x9f1239, trim: 0xf4d58d }, 'Welcome. Bow slightly. Not too slightly.', ['Musashi duels at dusk. He never loses twice.', 'The petals fall for those who wait.']),
    smith: P('Tetsu', 'Swordsmith', { build: 1.1, skin: LIGHT, hair: BLACK, coat: 0x374151, trim: 0xf4d58d }, 'A blade is a promise. What do you promise?', ['Fold steel a thousand times. Patience is the edge.', 'Dull blades lie. Sharp ones listen.']),
    herbalist: P('Hana', 'Tea-Herbalist', { female: true, skin: LIGHT, hair: BLACK, coat: 0xf4a6c0, trim: 0xb91c1c }, 'Sit. Tea first, battles later.', ['Cherry-blossom tea calms the sword hand.', 'Green tea for courage. Bitter, like truth.']),
    beastmaster: P('Kenji', 'Falconer', { skin: LIGHT, hair: BLACK, coat: 0x1e3a5f, trim: 0xf4d58d }, 'Shh. Sora is judging you.', ['Hawks fly where the wind trusts them.', 'A fox will steal your lunch and your heart.']),
    elder: P('Ryo', 'Monk', { skin: TAN, hair: 0xd9c9b0, coat: 0xc2410c, trim: 0xf4d58d }, "Breathe. The mountain isn't going anywhere.", ['Musashi chased the perfect cut. It cost him his smile.', 'Petals fall. So does pride.']),
    merchant: P('Daichi', 'Sake-Seller', { skin: LIGHT, hair: BLACK, coat: 0x374151, trim: 0xf4d58d, accent: 0xc2410c }, 'Sake, sweets, and secondhand swords!', ['Tea is cheaper. Sake is funnier.', 'Fought a ronin once. He bought a drink instead.']),
    villager1: P('Sakura', 'Gardener', { female: true, skin: LIGHT, hair: PINK, coat: 0xd9708f, trim: 0xf4d58d, accent: 0xc2410c, variant: 1 }, 'The blossoms bloom for one week. Cherish it.', ["Don't step on the moss. It's older than me."]),
    villager2: P('Haru', 'Rice Farmer', { skin: TAN, hair: BLACK, coat: 0x4a6b4a, trim: 0xf4d58d, accent: 0xc2410c, variant: 1 }, 'Seven terraces, one back. Guess which is tired.', ['The pagoda bells ring when the Saint is near.']),
  },
  // 7 ---------------------------------------------------------------------------------------- Sunken Chronopolis
  {
    captain: P('Nerissa', 'Tide-Commander', { female: true, skin: BRONZE, hair: TEAL, coat: 0x0e7490, trim: 0xfcd34d }, 'The tide turns. So do clocks. Stay alert.', ['Nautilus-VII measures time in heartbeats. Yours.', 'Old gears never stop. Even underwater.']),
    smith: P('Brassel', 'Gear-Smith', { build: 1.2, skin: TAN, hair: BRN, coat: 0x155e75, trim: 0xfcd34d }, 'Clockwork, brass, a little salt. Lets craft.', ['Barnacles ruin gears. Polish often.', 'A wound clock is a promise. Keep it.']),
    herbalist: P('Coralie', 'Kelp-Healer', { female: true, skin: TAN, hair: CORAL, coat: 0xbe123c, trim: 0x9ff0ff }, 'Kelp tonics! Salt-washed, sun-forgotten!', ['Pearl dust heals deep cuts.', 'Sea cucumber stew. Trust me.']),
    beastmaster: P('Marin', 'Leviathan-Caller', { skin: BROWN, hair: BLACK, coat: 0x164e63, trim: 0x9ff0ff }, 'I sing to the deep. It sometimes answers.', ['Gearfish swim in loops. Counting them helps.', 'Big shadows are friends. Mostly.']),
    elder: P('Thalassos', 'Archivist', { skin: LIGHT, hair: WHITE, coat: 0x1e6f8a, trim: 0xfcd34d }, 'Welcome to the city beneath. Mind the doors.', ['The Archon stopped our clocks. Then the sea came.', 'Time pools here. Do not dawdle.']),
    merchant: P('Nacre', 'Pearl-Broker', { skin: BRONZE, hair: 0x241a14, coat: 0x1e6f8a, trim: 0xfcd34d, accent: 0xfb7185 }, 'Pearls, brass, bubbles! All imported!', ['Bubbles are free. Air is not.', 'I swear this clam is a rare one.']),
    villager1: P('Wave', 'Diver', { female: true, skin: BRONZE, hair: TEAL, coat: 0x1b8aa3, trim: 0xfcd34d, accent: 0xfb7185, variant: 2 }, "Fresh from the deep! Don't smell me.", ["There's a whole city down there. Lit."]),
    villager2: P('Clank', 'Clock-Winder', { skin: TAN, hair: BRN, coat: 0x2a6a7a, trim: 0xfcd34d, accent: 0xf59e0b, variant: 3 }, 'Tick. Tock. Tick. Oh! Hello.', ['Every tower here needs winding. Every day.']),
  },
  // 8 ---------------------------------------------------------------------------------------- Gilded Celestia
  {
    captain: P('Seraphine', 'Aegis-Captain', { female: true, skin: LIGHT, hair: BLOND, coat: 0xf1ebdc, trim: 0xd9a82a }, 'Welcome to the Gilded Steps. Walk lightly.', ['Aurelius judges every visitor. Harshly.', 'The clouds below are softer than they look. Do not test it.']),
    smith: P('Helios', 'Sun-Smith', { build: 1.2, skin: BRONZE, hair: BRN, coat: 0xd8cdb2, trim: 0xd9a82a }, 'Gold takes any shape. Even your destiny.', ['Divine steel hums with the sun.', 'Gilding hides flaws. Tempering fixes them.']),
    herbalist: P('Ambrosia', 'Nectar-Healer', { female: true, skin: LIGHT, hair: BLOND, coat: 0xf7e9a8, trim: 0xd9a82a }, 'Nectar, honey, a little holy water.', ['The gods sip. We pour.', 'Laurel tea steadies the nerves.']),
    beastmaster: P('Icarus', 'Griffin-Keeper', { skin: TAN, hair: 0xb8893a, coat: 0xe2e5ea, trim: 0xd9a82a }, 'Fly close, but not too close. I learned that.', ['Griffins mate for life. Nasty when jilted.', 'Cloud-lambs follow kindness.']),
    elder: P('Pythos', 'Oracle', { skin: LIGHT, hair: WHITE, coat: 0xf1ebdc, trim: 0xd9a82a }, 'Ah. The one with the unfinished story.', ['Aurelius was a kind man. Divinity is a cruel trade.', 'I see a blade, a gate, a choice. No spoilers!']),
    merchant: P('Mina', 'Gold-Changer', { female: true, skin: TAN, hair: BLACK, coat: 0xd8cdb2, trim: 0xd9a82a, accent: 0xd9a82a }, 'Coins from every age! Fair rates, fairer faces!', ['I weigh gold by hope. It is heavier.', 'No haggling. Well. A little haggling.']),
    villager1: P('Aura', 'Singer', { female: true, skin: LIGHT, hair: BLOND, coat: 0xe9d8a6, trim: 0xd9a82a, accent: 0x38bdf8, variant: 2 }, 'La la... oh! Do you hear the echo?', ['The stairs hum when I sing. They like it.']),
    villager2: P('Cyrus', 'Scribe', { skin: LIGHT, hair: 0x7a5a30, coat: 0xefe6cf, trim: 0xd9a82a, accent: 0x38bdf8, variant: 3 }, "One moment. I'm writing you into history.", ['Every column has a story. Ask me nothing.']),
  },
  // 9 ---------------------------------------------------------------------------------------- Omega Aether Nexus
  {
    captain: P('Null', 'Warden-Prime', { female: true, skin: DEEP, hair: SILVER, coat: 0x312e81, trim: 0x22d3ee }, 'Identify yourself. ...Fine. Welcome.', ['Chronos-Emperor Aeon reads minutes like books.', 'The Nexus pulses. Count the beats.']),
    smith: P('Axiom', 'Void-Smith', { build: 1.15, skin: DEEP, hair: BLACK, coat: 0x1e1b4b, trim: 0x22d3ee }, 'Matter is negotiable. Lets negotiate.', ['Void-steel cuts light itself.', 'I forge in silence. Do not whisper.']),
    herbalist: P('Lumen', 'Aether-Weaver', { female: true, skin: LIGHT, hair: PINK, coat: 0x6d28d9, trim: 0xe879f9 }, 'Threads of light mend threads of flesh.', ['Aether tastes like static and honey.', 'Sleep is optional here. Dreams are not.']),
    beastmaster: P('Echo', 'Rift-Hunter', { skin: TAN, hair: SILVER, coat: 0x0f172a, trim: 0x22d3ee }, 'Rift-beasts are not hostile. Just unfamiliar.', ['Some creatures exist only when watched.', 'Do not feed the void. It remembers.']),
    elder: P('Zero', 'Chronicler', { skin: LIGHT, hair: WHITE, coat: 0x4c1d95, trim: 0xe879f9 }, 'I have written this moment three times already.', ['Aeon wanted to end time. It is... tempting.', 'Beyond the Nexus: only the first morning.']),
    merchant: P('Flux', 'Void-Broker', { skin: DEEP, hair: 0x241a14, coat: 0x312e81, trim: 0x22d3ee, accent: 0x22d3ee }, 'Trade across timelines! Low prices, high chances.', ['This item will exist soon. Buy it.', 'Refunds are handled yesterday.']),
    villager1: P('Qubit', 'Tinkerer', { female: true, skin: BRONZE, hair: VIOLET, coat: 0x5b3fb0, trim: 0x22d3ee, accent: 0xe879f9, variant: 0 }, "Don't look at the box. It's both.", ['Gravity is a suggestion here.']),
    villager2: P('Delta', 'Pilgrim', { skin: TAN, hair: SILVER, coat: 0x3a3570, trim: 0x22d3ee, accent: 0x22d3ee, variant: 2 }, 'A long road. Longer than it looked.', ['The monoliths hum in tune. Almost like words.']),
  },
];

// ================================================================================================================
// conversations
// ================================================================================================================
export type DlgAct = 'heal' | 'forge' | 'shop' | 'beasts' | 'gift' | 'accept_side_quest' | 'fishing_rod' | 'end';

export interface DlgOption {
  label: string;
  icon: string;
  goto?: string;
  act?: DlgAct;
}

export interface DlgNode {
  say: string;
  opts?: DlgOption[];
  next?: string;
  /** runs when the node appears */
  act?: DlgAct;
  emote?: 'talk' | 'wave';
}

export interface DlgScript {
  start: string;
  nodes: Record<string, DlgNode>;
}

/** The fisher keeps offering a replacement if the player has no rod. */
export function fisherDialogue(hasRod: boolean): DlgScript {
  if (hasRod) return { start:'root', nodes:{ root:{ say:'Try the dock behind me. You can cast again whenever you like.', opts:[{label:'Thanks',icon:'close',act:'end'}] } } };
  return { start:'root', nodes:{ root:{ say:'Welcome to Reedwater. I have a spare rod; would you like it?', opts:[{label:'Take the rod',icon:'fish',act:'fishing_rod',goto:'rod'}, {label:'Not now',icon:'close',act:'end'}] },
    rod:{ say:'It is yours! Walk onto the dock and cast where you see the float. Fresh fish restore your health, or feed one to a beast for XP and bond.', opts:[{label:'Thank you',icon:'close',act:'end'}] } } };
}

export interface DlgCtx {
  /** how many times the hero has spoken to this person before (0 = first meeting): greetings and chat rotate with it */
  visit: number;
  night: boolean;
  cls: HeroClassId;
  /** they have already thanked the hero for the monster */
  thanked: boolean;
  islandIdx: number;
  boss: string;
  bossDown: boolean;
  nextIsland?: string;
  firstMeet: boolean;
  canGift: boolean;
  hero: string;
  /** the seal on the monster's den is still shut, and whether the hero carries the key to it */
  sealed?: boolean;
  hasKey?: boolean;
  /** the island's monster: while it lives the citizens beg for help, once it is felled they thank the hero */
  monster?: {
    name: string;
    short: string;
    alive: boolean;
    slain: boolean;
    cry: Partial<Record<NpcRole, string>>;
    tip: string;
    thanks: Partial<Record<NpcRole, string>>;
  };
}

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(Math.floor(seed)) % arr.length];
}

/** a stable little hash of a name: where in a pool this person starts, so two towns do not say the same thing in the same order */
function nameSeed(s: string): number {
  let h = 5;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return h;
}

function adviceFor(role: NpcRole, c: DlgCtx): string | null {
  switch (role) {
    case 'captain':
      return c.bossDown ? (c.nextIsland ? `${c.boss} is down. The Astral Gate leads to ${c.nextIsland}.` : `${c.boss} is down. The realm is yours.`) : `${c.boss} waits in the north bastion. Bring potions. Parry on the glint.`;
    case 'elder':
      return c.bossDown ? 'You did what few could. The next isle is calling.' : 'Watch their stance. A glint means a strike. Parry on the glint.';
    default:
      return null;
  }
}

function rotate<T>(arr: T[], k: number): T[] {
  if (arr.length === 0) return arr;
  const n = Math.abs(Math.floor(k)) % arr.length;
  return [...arr.slice(n), ...arr.slice(0, n)];
}

const HEALED = ['There. Good as new. Stay sharp.'];

export function buildNpcDialogue(role: NpcRole, p: Person, c: DlgCtx): DlgScript {
  const nodes: Record<string, DlgNode> = {};
  const mon = c.monster;
  const pool = POOLS[role];
  const seed = nameSeed(p.name) + c.islandIdx * 7;
  // the story points the way: the Sovereign holds the key, the key opens the den (the Marshal says so until the seal is broken)
  const hint = role === 'captain' && c.sealed ? (c.hasKey ? 'Take the key to the den. The seal will open.' : `${c.boss} holds the den key. Take it.`) : null;
  const story = hint ?? (mon?.alive && (role === 'captain' || role === 'elder') ? mon.tip : adviceFor(role, c));
  // the Tip button cycles: what the story needs first, then the role's own tips (the order turns with every visit)
  const tips = story ? [story, ...rotate(pool.tips, seed + c.visit)] : rotate(pool.tips, seed + c.visit);
  // while the monster lives the town's own cry for it comes first, then the role's other fears, one per visit
  const fearLines = mon?.alive ? ([mon.cry[role], ...pool.fear].filter(Boolean) as string[]) : [];
  const fear = fearLines.length ? fearLines[c.visit % fearLines.length] : null;
  // the first talk after the monster fell is a thank-you; after that the usual greetings
  const thanks = mon && !mon.alive && mon.slain && !c.thanked ? mon.thanks[role] ?? pick(pool.thanks, seed + c.islandIdx) : null;
  // a returning hero: greetings in turn, after dark a night line, now and then a word about his class
  const greeting =
    c.visit % 4 === 3
      ? (pool.cls[c.cls] ?? pool.cls.mage ?? pick(pool.back, seed + c.visit))
      : c.night && c.visit % 2 === 1
      ? pick(pool.night, seed + c.visit)
      : pick(pool.back, seed + c.visit * 3);
  // chat: the person's own rumours, then the role's gossip (turned by visit); each visit starts further along
  const rumors = [...p.r, ...rotate(pool.gossip, seed + c.visit * 2)];
  const start = c.visit === 0 ? 0 : c.visit % rumors.length;
  const chatLabel = role === 'elder' ? 'Lore' : 'Chat';
  const action: DlgOption | null =
    role === 'captain'
      ? { label: 'Heal', icon: 'heart', goto: 'healed' }
      : role === 'smith'
      ? { label: 'Forge', icon: 'hammer', act: 'forge' }
      : role === 'herbalist' || role === 'merchant'
      ? { label: 'Shop', icon: 'coins', act: 'shop' }
      : role === 'beastmaster'
      ? { label: 'Beasts', icon: 'paw', act: 'beasts' }
      : null;

  const menu = (chatTo: string, tipTo = 'tip0'): DlgOption[] => {
    const o: DlgOption[] = [];
    if (action) o.push(action);
    o.push({ label: chatLabel, icon: role === 'elder' ? 'scroll' : 'chat', goto: chatTo });
    if (tips.length) o.push({ label: 'Tip', icon: 'star', goto: tipTo });
    o.push({ label: 'Bye', icon: 'close', act: 'end' });
    return o;
  };

  nodes.root = {
    say: fear ?? (c.firstMeet ? p.hi : thanks ?? greeting),
    opts: menu(`r${start}`),
    emote: fear || c.firstMeet ? 'wave' : 'talk',
  };
  rumors.forEach((line, i) => {
    nodes[`r${i}`] = { say: line, opts: menu(`r${(i + 1) % rumors.length}`), emote: 'talk' };
  });
  tips.forEach((line, i) => {
    nodes[`tip${i}`] = { say: line, opts: menu(`r${start}`, `tip${(i + 1) % tips.length}`), emote: 'talk' };
  });
  if (role === 'captain') nodes.healed = { say: pick(HEALED, seed + c.visit), act: 'heal', opts: menu(`r${start}`), emote: 'talk' };
  if (role === 'beastmaster' && c.canGift && c.firstMeet) {
    nodes.root = { say: p.hi, next: 'gift', emote: 'wave' };
    nodes.gift = { say: 'Take two Silver Orbs. Tame a wolf or hawk outside town.', act: 'gift', next: 'again', emote: 'talk' };
    nodes.again = { say: 'Press B any time to see your pack.', opts: menu(`r${start}`), emote: 'talk' };
  }
  return { start: 'root', nodes };
}
