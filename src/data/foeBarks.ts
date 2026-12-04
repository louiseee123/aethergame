// The shouts of the humanoid foes (bandits, deserters, duellists, the Syndicate): short barks, spoken in battle and on the road.
// Two recorded voices (male / female); each foe type shifts the playback rate a little so a scavenger, a marauder and a
// sharpshooter do not sound like the same man. Beasts and monsters have their own roars (core/RoarVoices); Sovereigns speak
// their scripted lines (data/bossLines.ts).
export type FoeKind =
  | 'notice' // the foe has seen something
  | 'spot' // it has seen the hero
  | 'engage' // the duel opens
  | 'atk'
  | 'heavy'
  | 'skill' // it unleashes a special move
  | 'hurt'
  | 'crit'
  | 'dodge' // the hero's blow missed
  | 'parried' // the hero parried its blow
  | 'low' // the foe is nearly down
  | 'heal'
  | 'buff' // it powers itself up
  | 'debuff' // it lands a curse on the hero
  | 'gloat' // the hero is nearly down
  | 'stall' // the hero is taking too long to act
  | 'win' // the hero falls
  | 'die';

export const FOE_BARKS: Record<'m' | 'f', Record<FoeKind, string[]>> = {
  m: {
    notice: ['Hm? Who is there?', 'Did you hear that?', 'Something is moving.', 'Hold on. What is that?', 'What was that noise?', 'Stay sharp. Someone is out there.'],
    spot: ['Hey! You there!', 'Stop right there!', 'Intruder! Over here!', 'There he is!', 'Found you!', 'You! Hold it!', 'I see the stranger!'],
    engage: ['Let us see what you have got.', 'You picked the wrong road.', 'Come on, then!', 'Draw your weapon!', 'Time for a proper duel.', 'Stand and fight!', 'I will teach you a lesson.'],
    atk: ['Hyah!', 'Take this!', 'Here I come!', 'Got you now!', 'Stand still!', 'On your guard!', 'Have at you!', 'This will settle it!'],
    heavy: ['Feel this one!', 'Brace yourself!', 'Here comes a big one!', 'Here goes!', 'This one will shake you!'],
    skill: ['Now for something special!', 'Try this on for size!', 'You will not see this coming!', 'Let us try something new!'],
    hurt: ['Ugh!', 'Argh, that stung!', 'Not bad.', 'Ow!', 'Is that all?', 'That one landed.', 'Ngh! Lucky shot.', 'You will pay for that!'],
    crit: ['Aaargh!', 'That one hurt!', 'Ahh, that stung!', 'Agh! My arm!', 'A hit like that...!'],
    dodge: ['Too slow!', 'Missed me!', 'Ha! Nice try.', 'Not this time!', 'You call that a swing?', 'Nowhere near me!'],
    parried: ['What? Impossible!', 'Hrk! You blocked it!', 'Clever. Very clever.', 'Where did you learn that?', 'A lucky guard!'],
    low: ['I am not done yet!', 'Still standing!', 'Just a scratch!', 'I can still fight!', 'You have not won yet!', 'I will not fall here!'],
    heal: ['Hold on, I need a moment.', 'That is better.', 'A quick patch-up.', 'Back in the fight.'],
    buff: ['Now I am getting serious.', 'Feel the rage!', 'This is my moment!'],
    debuff: ['Let us slow you down.', 'Try fighting like that!', 'That should weaken you.'],
    gloat: ['You are finished!', 'Look at you, barely standing.', 'I almost feel sorry for you.'],
    stall: ['Make your move.', 'Any day now.', 'What is the matter, afraid?'],
    win: ['That is that.', 'Better luck next time.', 'Stay down this time.', 'It is finished.'],
    die: ['No... not like this...', 'I yield...', 'You... win this one...', 'I surrender...', 'It is over...', 'Tell the others... I tried.', 'So this is how it ends...'],
  },
  f: {
    notice: ['Hm? Who goes there?', 'I heard something.', 'Something is out there.', 'Who is out there?'],
    spot: ['Halt, traveller!', 'Intruder! Sound the alarm!', 'You! Stay where you are!', 'There! Stop that traveller!', 'I see you!'],
    engage: ['Let us see if you are worth my time.', 'Draw, and be quick about it.', 'Captain Voss does not wait.', 'You should have turned back.', 'En garde!'],
    atk: ['Take this!', 'On your guard!', 'Hah!', 'Here I come!', 'Stand still!', 'Hyah!', 'This one is mine!'],
    heavy: ['Feel this!', 'Brace yourself!', 'Not so tough now!', 'Here comes a big one!', 'You will not forget this!'],
    skill: ['Now, something special!', 'Try this!', 'You will not see this coming!', 'Time to finish this!'],
    hurt: ['Ugh!', 'Not bad.', 'You will answer for that!', 'Ow, that stings!', 'A lucky hit!', 'Ngh! That one landed.'],
    crit: ['Aaargh!', 'That one hurt!', 'Ahh! Not again!', 'How did you do that?'],
    dodge: ['Too slow!', 'Nice try!', 'Missed me!', 'Ha! Nowhere close.', 'You will have to do better.'],
    parried: ['Impossible!', 'You blocked it?', 'What a guard!', 'Clever. Very clever.'],
    low: ['I am not finished!', 'Still standing!', 'Just a scratch!', 'I can still fight!'],
    heal: ['A moment, please.', 'That is better.', 'A quick breath.', 'Back to the fight.'],
    buff: ['Now I am serious.', 'Feel the fury!', 'This is my moment!'],
    debuff: ['Let us slow you down.', 'Try fighting like that!', 'That should weaken you.'],
    gloat: ['You are finished!', 'Look at you, barely standing.', 'I almost feel sorry for you.'],
    stall: ['Make your move.', 'Any day now.', 'What is the matter, afraid?'],
    win: ['Better luck next time.', 'That is the end of that.', 'Stay down.', 'It is finished.'],
    die: ['No... not like this...', 'I yield...', 'You win... this time...', 'It is over...', 'I surrender...'],
  },
};

/** playback-rate shift per foe (a lower number is a deeper, slower voice) */
export const FOE_RATE: Record<string, number> = {
  highway_scavenger: 1.0,
  berserk_raider: 0.9,
  ironclad_warden: 0.86,
  clockwork_marksman: 1.08,
  ronin_duelist: 0.96,
  crimson_enforcer: 1.0,
};

export const FOE_KINDS: FoeKind[] = ['notice', 'spot', 'engage', 'atk', 'heavy', 'skill', 'hurt', 'crit', 'dodge', 'parried', 'low', 'heal', 'buff', 'debuff', 'gloat', 'stall', 'win', 'die'];

/** which recording a foe uses and how its pitch is shifted (a little per individual, so two bandits do not sound alike) */
export function foeVoice(defId: string, female: boolean | undefined, instanceId: string): { tag: 'm' | 'f'; rate: number } {
  let h = 7;
  for (let i = 0; i < instanceId.length; i++) h = (h * 31 + instanceId.charCodeAt(i)) >>> 0;
  const jitter = 0.97 + ((h % 61) / 61) * 0.06;
  return { tag: female ? 'f' : 'm', rate: (FOE_RATE[defId] ?? 1) * jitter };
}
