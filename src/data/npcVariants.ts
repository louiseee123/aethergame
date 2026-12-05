// What a townsperson says beyond the lines the town plan gave them (data/npcs.ts): more ways to greet a returning hero, night-time
// and class-aware remarks, fear and thanks while a monster lives or is felled, tips and gossip. The pools belong to the ROLE (not
// the island), so a line can be recorded once and heard everywhere. Every line is spoken by that role's voice when it has a
// recording (tools/voice), otherwise it types with the usual blips.
import type { HeroClassId } from '../core/types';
import type { NpcRole } from './npcs';

export interface RolePool {
  /** daytime greetings for a returning hero (cycled, never the same line twice in a row) */
  back: string[];
  /** the same, after dark */
  night: string[];
  /** while the island's monster lives and the town has no line of its own for it */
  fear: string[];
  /** the first time the hero talks to them after the monster fell */
  thanks: string[];
  /** the Tip button: gameplay advice in the role's own voice */
  tips: string[];
  /** extra rumours after the person's own, shuffled per visit */
  gossip: string[];
  /** a remark about the hero's class, now and then */
  cls: Partial<Record<HeroClassId, string>>;
}

export const POOLS: Record<NpcRole, RolePool> = {
  captain: {
    back: [
      'Back again. Good. Stay alive.',
      'Report. Quickly, I am busy.',
      'The Marshal listens.',
      'Quiet shift. I never trust a quiet shift.',
      'Boots clean, blade sharp. Good.',
      'Still breathing? I will note it down.',
      'The walls hold. Barely. What do you need?',
    ],
    night: ['Night watch. Keep your voice down.', 'Lanterns lit, eyes open. Speak.'],
    fear: ['The beast is at our gates. Do something!', 'Every watch is doubled. We still need you.', 'I cannot hold the wall forever. Please.'],
    thanks: ['The beast is down. We owe you our lives.', 'The town sleeps tonight. Thanks to you.', 'I will say it once: well fought.'],
    tips: ['Parry on the glint. It saves lives.', 'Heal before the boss, not during.', "A sealed den needs the Sovereign's key."],
    gossip: [
      'Patrols are thin out there. Stay on the road.',
      'Deserters dress as guards. Check their boots.',
      'Waygates are safe ground. Use them.',
      'Outlaws avoid the plaza. Remember that.',
      'Bring down the captain first. The rest scatter.',
    ],
    cls: {
      samurai: 'A blade-bearer. Good. Keep it clean.',
      marksman: 'A marksman. Pick your high ground.',
      cavalier: 'A lancer! Hold the line, and hold it long.',
      mage: 'A mage. Mind the thatch, will you?',
      assassin: 'Shadows and twin blades. I never saw you come in.',
    },
  },
  smith: {
    back: [
      'Back for more steel?',
      'Careful, it is hot.',
      'What needs fixing?',
      'Hammer is warm. So am I.',
      'Show me the edge. I will tell you the truth.',
      'Steel does not lie. Neither do I.',
      'Bring it here. I will make it sing.',
    ],
    night: ['Late shift. The fire never sleeps.', 'Sparks fly better at night.'],
    fear: ['Steel is yours. Just stop that beast!', 'My forge shakes at night. Do something.', 'I make blades. You use them. Please.'],
    thanks: ['The forge burns for you now, hero.', 'The first round of repairs is free. Go on.', 'You earned every spark. Thank you.'],
    tips: ['Temper at my forge. Plus one per gear and gold.', 'A rune on a blade is worth more than a plate.', 'Max plus five. Beyond that, a blade just shows off.'],
    gossip: [
      'Aether gears are rare. Smash crates, crack chests.',
      'A tempered blade beats a lucky one.',
      'Rust never sleeps. Neither do I.',
      'Good steel remembers its smith.',
      'I once forged a spoon. It started a war.',
    ],
    cls: {
      samurai: 'A swordsman! Hand me that edge.',
      marksman: 'A gun? Not my art. A bow stave, I can do.',
      cavalier: 'A lance! I can fit a better head.',
      mage: 'A staff. Wood and wonder. I can bind it.',
      assassin: 'Twin blades. Fine. Do not wave them near the anvil.',
    },
  },
  herbalist: {
    back: [
      'Come in, dear.',
      'Feeling sturdy?',
      'Tea is still warm.',
      'Mind the nettles. They bite back.',
      'You look tired. Sit a moment.',
      'Another scrape? Let me see.',
      'Roots, leaves and a little luck.',
    ],
    night: ['The moon herbs open at night. Lovely.', 'Quiet night. The kettle sings.'],
    fear: ['That beast scares the herbs. And me. Please!', 'My garden wilts when it roars. Help us.', 'Even the tea leaves are trembling. Please.'],
    thanks: ['We can breathe again. Thank you, dear.', 'The garden is blooming again. Thanks to you.', 'Tea is on the house. Always, for you.'],
    tips: ['Boss fights run long. Carry a few potions.', 'Drink before the last strike, not after.', 'A calm mind heals faster than any tonic.'],
    gossip: [
      'Herbs glow after rain. Pick them fast.',
      'Wolves hunt in pairs. Tame one, flee two.',
      'Never drink from a puddle that hums.',
      'Mint for nerves, ginger for courage.',
      'A pinch of aether makes any tea interesting.',
    ],
    cls: {
      samurai: 'A swordsman. Mind the cuts, dear.',
      marksman: 'A marksman. Steady hands. Good, good.',
      cavalier: 'A lancer. Your knees will need ointment.',
      mage: 'A mage! I put a little aether in my tea too.',
      assassin: 'You look pale, dear. Eat something.',
    },
  },
  beastmaster: {
    back: [
      'The pack is glad you are here.',
      'Ready to ride?',
      'They remember you.',
      'Mind the wolf. He likes you too much.',
      'Hello again, friend. Hello again, pack.',
      'The birds are loud today. Good sign.',
      'Beasts know good company.',
    ],
    night: ['The animals are restless tonight.', 'Shh. They are sleeping. Mostly.'],
    fear: ['Even the beasts hide from that thing. Help!', 'My animals will not stop shaking. Please.', 'Something wild and wrong is out there. Help.'],
    thanks: ['The animals are calm. You did that.', 'Listen. Quiet. That is what safe sounds like.', 'My pack thanks you. So do I.'],
    tips: ['Snare it weak, not angry.', 'Feed a beast a treat and it will follow you.', 'A tamed beast fights beside you. Press B.'],
    gossip: [
      'Wolves hunt in pairs. Tame one, mind the other.',
      'Hawks see farther than any scout.',
      'A stag will not come near a liar.',
      'Every beast has a favourite spot. Find it.',
      'A bear is only grumpy until you feed it.',
    ],
    cls: {
      samurai: 'A swordsman! The wolf likes your stance.',
      marksman: 'A marksman. The hawk wants a word.',
      cavalier: 'A lancer! You will ride a stag well.',
      mage: 'A mage! The animals feel the aether on you.',
      assassin: 'Quiet steps. The lynx approves.',
    },
  },
  elder: {
    back: [
      'Sit. Listen.',
      'Another story, then?',
      'Time is short. Stories are long.',
      'Ah, the wanderer returns. Sit.',
      'These old bones felt you coming.',
      'The tea has gone cold. The tale has not.',
      'Every road leads back to a fire.',
    ],
    night: ['The stars are listening tonight.', 'Night is when the old tales wake.'],
    fear: ['The beast will end us all. Please, hero.', 'I have seen this dread before. Please help.', 'Even the old stories fall silent. Help us.'],
    thanks: ['The town lives. Thank you, hero.', 'A new verse for the old song. Thank you.', 'You gave us tomorrow. We will remember.'],
    tips: ['Watch their stance. A glint means a strike.', 'Every Sovereign guards a key. Keys open dens.', 'Runes sleep in the deepest hoards. Wake them.'],
    gossip: [
      'Ten isles drift in the Aether. Each has its Sovereign.',
      'The Waygates were built before the Sovereigns.',
      'Some say the keys are not locks, but promises.',
      'A beast\'s den is always older than the town.',
      'The Astral Gate listens to those who earn it.',
    ],
    cls: {
      samurai: 'A swordsman. The old ways are not dead.',
      marksman: 'A far-seer. Patience is the best bullet.',
      cavalier: 'A lance-bearer. Few ride so true anymore.',
      mage: 'A weaver of aether. Careful, the fire listens.',
      assassin: 'A shadow in my doorway. I am too old to flinch.',
    },
  },
  merchant: {
    back: [
      'Business is booming!',
      'Buying or looking?',
      'For you? Best price!',
      'My favourite customer returns!',
      'Coin talks. Let us have a chat.',
      'Come closer! The good stuff is in the back.',
      'Ah! Perfect timing. I just restocked.',
    ],
    night: ['Late customers get late discounts!', 'Shh! The best deals happen after dark.'],
    fear: ['Nobody buys while that beast prowls! Help!', 'My stock is hiding. So am I. Do something!', 'Bad for business! Terrible! Please, hero!'],
    thanks: ['Business is back! Thanks to you!', 'Everything is ten percent off. For you, today.', 'You saved the town and my profits. Bless you!'],
    tips: ['Sell shards and spare gear. Spend it on potions.', 'Potions first, fancy swords second.', 'Bosses do not take coin. Stock up.'],
    gossip: [
      'I once sold a sock to a knight. He wept.',
      'Prices rise near the boss. Buy early.',
      'A merchant never lies. A merchant... rounds.',
      'Gold fills pockets. Shards fill futures.',
      'Rumour says there is treasure behind every sealed door.',
    ],
    cls: {
      samurai: 'A blade, eh? I have whetstones, friend!',
      marksman: 'Sharp eyes! I sell lenses. Not cheap.',
      cavalier: 'A lancer! Fine armour, finer prices!',
      mage: 'A mage! No tabs, no tricks, no sparks, please.',
      assassin: 'Quiet one, are you? Cash only.',
    },
  },
  villager1: {
    back: [
      'Oh, hello again!',
      'Nice day, is it not?',
      'Anything else?',
      'You are famous in the market, you know.',
      'I told everyone I met you!',
      'Did you try the bread? Any bread!',
      'Hello, hero! Hello, everyone!',
    ],
    night: ['Oh! It is dark. I lost track of time.', 'Good evening! Mind the lanterns.'],
    fear: ['It will get us all! Please help!', 'I hear it at night. I cannot sleep!', 'Everyone is hiding indoors. Please, hero!'],
    thanks: ['We are alive! Bless you!', 'I can sleep again. Thank you, thank you!', 'The whole town is cheering for you!'],
    tips: ['Smash crates! They hide shards.', 'Waygate stones let you travel fast.', 'Chests glow when you are close. Open them!'],
    gossip: [
      'Did you hear? Someone beat a Sovereign!',
      'My cousin saw a ghost in the old mill.',
      'They say the beasts can be tamed. Tamed!',
      'The merchant gave me a free sock. Just one.',
      'Strange lights over the sea last night.',
    ],
    cls: {
      samurai: 'A swordsman! Do you do weddings?',
      marksman: 'A marksman! Can you hit that crow?',
      cavalier: 'A knight! Do you take requests?',
      mage: 'A mage! Can you light my stove?',
      assassin: 'Oh! You are so... quiet. Hello!',
    },
  },
  villager2: {
    back: [
      'Hm? Oh. Hello.',
      'Still around?',
      'Mind your step.',
      'You again. Fine.',
      'Make it quick.',
      'The day is long enough already.',
      'Do not track mud in.',
    ],
    night: ['Late. Quiet. Just how I like it.', 'Nothing good happens after dark.'],
    fear: ['I hear it every night. Do something.', 'I will not sleep until it is gone.', 'The walls are shaking. Please.'],
    thanks: ['It is quiet at last. Thank you.', 'I slept like a stone. Thanks.', 'You... did well. Truly.'],
    tips: ['Keep moving. Standing still gets you hit.', 'Dodge sideways, not back.', 'Rest before the boss. Not after.'],
    gossip: [
      'Strange noises past the old mill.',
      'Nobody trusts the harbour anymore.',
      'The road gets worse every year.',
      'Someone is stealing my chickens. Or ghosts.',
      'I do not say much. I notice a lot.',
    ],
    cls: {
      samurai: 'A swordsman. Watch the doorframe.',
      marksman: 'A marksman. Do not shoot my chickens.',
      cavalier: 'A lancer. Too tall for my door.',
      mage: 'A mage. Do not burn my barn.',
      assassin: 'You stand too quietly. I dislike it.',
    },
  },
};

/** every line of a role's pool, in a stable order (the voice tools record these) */
export function poolLines(role: NpcRole): string[] {
  const p = POOLS[role];
  return [...p.back, ...p.night, ...p.fear, ...p.thanks, ...p.tips, ...p.gossip, ...Object.values(p.cls)];
}
