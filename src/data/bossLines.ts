// What each island's Sovereign says: the one who wields the island's key. Spoken (tools/voice) and typed in the boss-line panel.
//   intro  - two takes on the challenge, one is picked when the duel opens
//   p2     - the second phase
//   taunt  - mid-fight, the key and the hero
//   hurt   - first time the Sovereign falls below half health... or after a hard blow
//   defeat - the key changes hands
// Lines are short on purpose: they are spoken over the fight.
export interface BossVoice {
  intro: [string, string];
  p2: string;
  taunt: string;
  hurt: string;
  defeat: string;
  /** which recorded voice speaks them */
  voice: 'deep' | 'noble' | 'fem';
}

export const BOSS_LINES: BossVoice[] = [
  // 0 High Inquisitor Vane: the Foundry Cog-Key
  {
    voice: 'noble',
    intro: ['The Foundry Cog-Key hangs at my belt. Come and take it.', 'Your trial begins, duelist. The Inquisitor does not lose.'],
    p2: 'Core venting! Witness the Clockwork Overdrive!',
    taunt: 'Every gear in this citadel obeys me. So does the key.',
    hurt: 'A scratch. The gears keep turning.',
    defeat: 'Take the key. Open the seal. See what the Foundry fed.',
  },
  // 1 Sun-Pharaoh Khafre-IX: the Sun-Ankh Key
  {
    voice: 'deep',
    intro: ['Kneel before the Solar Throne. The Sun-Ankh is mine.', 'Ten thousand years of sand sleep in my chest.'],
    p2: 'Solar zenith! Let the dunes drink your shadow!',
    taunt: 'The Ankh opens the sun\'s own tomb. You are not worthy.',
    hurt: 'Stone cracks. The sun does not.',
    defeat: 'The sun sets... Take the Ankh. Wake what sleeps.',
  },
  // 2 Grand Admiral Borealis: the Frozen Anchor-Key
  {
    voice: 'deep',
    intro: ['Welcome aboard, landlubber. The Anchor-Key stays with me.', 'The tide rises, and so does my fleet. Hold your breath.'],
    p2: 'Blizzard reactor unsealed! Freeze the very air!',
    taunt: 'I sank a hundred ships for this key. You are one more.',
    hurt: 'You scratched my hull. I will remember.',
    defeat: 'The anchor is lifted... the sea is yours, duelist.',
  },
  // 3 Forge-Tyrant Ignis Vulcan: the Forge-Brand Key
  {
    voice: 'deep',
    intro: ['The Forge-Brand burns in my fist. Try to pry it free!', 'I was hammered from this volcano\'s heart!'],
    p2: 'Eruption protocol! Burn, little spark, burn!',
    taunt: 'Steel melts. Resolve melts faster.',
    hurt: 'You dent the Tyrant? The forge remembers!',
    defeat: 'The flame goes out... take the Brand, spark.',
  },
  // 4 Arch-Alchemist Sylvanus: the Spore-Vial Key
  {
    voice: 'noble',
    intro: ['Ah, a specimen! The Spore-Vial Key is not for sale.', 'Life and venom, in perfect measure. Join the experiment!'],
    p2: 'Chimera symbiosis! Nature, perfected!',
    taunt: 'Another dose, another delight. Do hold still!',
    hurt: 'You spill my vials? Unforgivable!',
    defeat: 'The formula fails... the Vial is yours. Mind the spores.',
  },
  // 5 Valkyrie-Prime Zephyra: the Storm-Feather Key
  {
    voice: 'fem',
    intro: ['The Storm-Feather rides my wing. Catch it, if you can!', 'Storm and feather, wind and thunder! Fly or fall!'],
    p2: 'Tempest singularity! Let the sky come down!',
    taunt: 'Faster, duelist! The wind is already ahead of you.',
    hurt: 'You clip my wing? Bold. Very bold.',
    defeat: 'The storm falls quiet... take the Feather, brave one.',
  },
  // 6 Sword-Saint Musashi Kurogane: the Blossom-Bone Key
  {
    voice: 'noble',
    intro: ['A thousand blades fell here. Show me yours.', 'The Blossom-Bone Key. One cut decides who keeps it.'],
    p2: 'Heaven-splitting iaido! One stroke, one ending!',
    taunt: 'Your blade hesitates. Mine has forgotten how.',
    hurt: 'Good. A real cut. At last.',
    defeat: 'A fine duel. The key is yours. Honour it.',
  },
  // 7 Archon Nautilus-VII: the Pearl-Tide Key
  {
    voice: 'deep',
    intro: ['The Pearl-Tide Key sleeps in the deep. So shall you.', 'For ten centuries our city slept. Now it wakes.'],
    p2: 'Tidal surge! Drown beneath the abyss!',
    taunt: 'The trench is patient, little one. So am I.',
    hurt: 'You ripple the surface. Nothing more.',
    defeat: 'The tide goes out... the Pearl is yours.',
  },
  // 8 Seraph-General Aurelius: the Seraph Sun-Key
  {
    voice: 'noble',
    intro: ['Stand tall, mortal. The Seraph Sun-Key is not given.', 'I have judged a thousand challengers. Be worthy.'],
    p2: 'Radiant apotheosis! Burn bright as a newborn star!',
    taunt: 'Only the worthy hold the Sun-Key. Prove yourself!',
    hurt: 'You wound the light. Impressive.',
    defeat: 'You are worthy. Take the Sun-Key, and ascend.',
  },
  // 9 Chronos-Emperor Aeon: the Null-Rift Key
  {
    voice: 'deep',
    intro: ['At the edge of eternity, I hold the Null-Rift Key.', 'Nine realms you conquered. The tenth is mine.'],
    p2: 'Omega convergence! All timelines end in my blade!',
    taunt: 'Time bends for me. You cannot outrun the end.',
    hurt: 'A wound in time? Then time will heal it.',
    defeat: 'The last key is yours... Eternity is yours to keep.',
  },
];

/** how the Sovereign's recording is dressed (tools/voice/build_extra.py reads the same names): what the voice becomes */
export const BOSS_FX: string[] = ['inquisitor', 'monolith', 'admiral', 'furnace', 'alchemist', 'valkyrie', 'saint', 'archon', 'seraph', 'emperor'];

export type BossKind = 'intro' | 'phase2' | 'taunt' | 'hurt' | 'defeat';
