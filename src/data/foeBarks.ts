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
  | 'hurt'
  | 'crit'
  | 'dodge'
  | 'parried'
  | 'low'
  | 'heal'
  | 'win' // the hero falls
  | 'die';

export const FOE_BARKS: Record<'m' | 'f', Record<FoeKind, string[]>> = {
  m: {
    notice: ['Hm? Who is there?', 'Did you hear that?', 'Something is moving.', 'Hold on. What is that?'],
    spot: ['Hey! You there!', 'Stop right there!', 'Intruder! Over here!', 'There he is!', 'Found you!'],
    engage: ['Let us see what you have got.', 'You picked the wrong road.', 'Come on, then!', 'Draw your weapon!', 'Time for a proper duel.'],
    atk: ['Hyah!', 'Take this!', 'Here I come!', 'Got you now!', 'Stand still!', 'On your guard!'],
    heavy: ['Feel this one!', 'Brace yourself!', 'Here comes a big one!'],
    hurt: ['Ugh!', 'Argh, that stung!', 'Not bad.', 'Ow!', 'Is that all?', 'That one landed.'],
    crit: ['Aaargh!', 'That one hurt!', 'Ahh, that stung!'],
    dodge: ['Too slow!', 'Missed me!', 'Ha! Nice try.', 'Not this time!'],
    parried: ['What? Impossible!', 'Hrk! You blocked it!', 'Clever. Very clever.'],
    low: ['I am not done yet!', 'Still standing!', 'Just a scratch!', 'I can still fight!'],
    heal: ['Hold on, I need a moment.', 'That is better.'],
    win: ['That is that.', 'Better luck next time.'],
    die: ['No... not like this...', 'I yield...', 'You... win this one...', 'I surrender...', 'It is over...'],
  },
  f: {
    notice: ['Hm? Who goes there?', 'I heard something.'],
    spot: ['Halt, traveller!', 'Intruder! Sound the alarm!', 'You! Stay where you are!'],
    engage: ['Let us see if you are worth my time.', 'Draw, and be quick about it.', 'Captain Voss does not wait.'],
    atk: ['Take this!', 'On your guard!', 'Hah!', 'Here I come!', 'Stand still!'],
    heavy: ['Feel this!', 'Brace yourself!', 'Not so tough now!'],
    hurt: ['Ugh!', 'Not bad.', 'You will regret that!', 'Ow, that stings!'],
    crit: ['Aaargh!', 'That one hurt!'],
    dodge: ['Too slow!', 'Nice try!', 'Missed me!'],
    parried: ['Impossible!', 'You blocked it?'],
    low: ['I am not finished!', 'Still standing!'],
    heal: ['A moment, please.', 'That is better.'],
    win: ['Better luck next time.', 'That is the end of that.'],
    die: ['No... not like this...', 'I yield...', 'You win... this time...'],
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

export const FOE_KINDS: FoeKind[] = ['notice', 'spot', 'engage', 'atk', 'heavy', 'hurt', 'crit', 'dodge', 'parried', 'low', 'heal', 'win', 'die'];

/** which recording a foe uses and how its pitch is shifted (a little per individual, so two bandits do not sound alike) */
export function foeVoice(defId: string, female: boolean | undefined, instanceId: string): { tag: 'm' | 'f'; rate: number } {
  let h = 7;
  for (let i = 0; i < instanceId.length; i++) h = (h * 31 + instanceId.charCodeAt(i)) >>> 0;
  const jitter = 0.97 + ((h % 61) / 61) * 0.06;
  return { tag: female ? 'f' : 'm', rate: (FOE_RATE[defId] ?? 1) * jitter };
}
