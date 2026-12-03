// Dev harness: renders every SoundManager effect offline so levels / duration / spectrum can be inspected without speakers.
import { SFX_LEVELS, SoundManager } from '../core/SoundManager';

type Fn = (s: SoundManager) => void;
const SOUNDS: Record<string, Fn> = {
  gunshot_light: (s) => s.playGunshot(false),
  gunshot_heavy: (s) => s.playGunshot(true),
  slash_light: (s) => s.playSwordSlash(false),
  slash_heavy: (s) => s.playSwordSlash(true),
  hit: (s) => s.playHit(false),
  hit_crit: (s) => s.playHit(true),
  impact_slash_p1: (s) => s.playImpactFrame('slash', 1),
  impact_slash_p2: (s) => s.playImpactFrame('slash', 2),
  impact_gun_p3: (s) => s.playImpactFrame('gun', 3),
  impact_slash_p3: (s) => s.playImpactFrame('slash', 3),
  parry: (s) => s.playParry(),
  guard_break: (s) => s.playGuardBreak(),
  finisher: (s) => s.playFinisher(),
  miss: (s) => s.playMiss(),
  dodge: (s) => s.playDodgeWhoosh(),
  buff: (s) => s.playBuff(true),
  debuff: (s) => s.playBuff(false),
  victory: (s) => s.playVictory(),
  mount: (s) => s.playMountSummon(),
  overdrive: (s) => s.playOverdriveUlt(),
  footstep: (s) => s.playFootstep(false),
  footstep_sprint: (s) => s.playFootstep(true),
  alert: (s) => s.playAlert(),
  duel_challenge: (s) => s.playDuelChallenge(),
  equip: (s) => s.playEquip(),
  wind_day: (s) => {
    s.startAmbientWind();
    s.setAmbience(0, true);
  },
  wind_night: (s) => {
    s.startAmbientWind();
    s.setAmbience(1, true);
  },
  // the big things: monster roars / steps and Sovereign cries
  ...Object.fromEntries(['gearbark', 'scorpion', 'wyrm', 'drake', 'hydra', 'wyvern', 'oni', 'kraken', 'griffin', 'voidmaw'].flatMap((id) => [
    [`roar_${id}`, (s: SoundManager) => s.playMonsterRoar(1, id)],
    [`step_${id}`, (s: SoundManager) => s.playMonsterStep(1, id)],
  ])),
  roar_short_oni: (s) => s.playMonsterRoar(0.6, 'oni', true),
  ...Object.fromEntries(['skeleton', 'golem', 'frog', 'shark', 'human'].map((k) => [`cry_${k}`, (s: SoundManager) => s.playBossRoar(k, 1)])),
  // a crit sequence as heard in a duel: whoosh -> shot -> hit -> impact frame
  combo_gun_crit: (s) => {
    s.playGunshot(false);
    s.playHit(true);
    s.playImpactFrame('gun', 3);
  },
};

(window as unknown as Record<string, unknown>).sfxLevels = SFX_LEVELS;
(window as unknown as Record<string, unknown>).sfxNames = Object.keys(SOUNDS);
(window as unknown as Record<string, unknown>).renderSfx = async (name: string, secs = 2): Promise<{ b64: string; sr: number; peak: number; rms: number }> => {
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, Math.floor(sr * secs), sr);
  const snd = new SoundManager(ctx);
  SOUNDS[name](snd);
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);
  const pcm = new Int16Array(L.length * 2);
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < L.length; i++) {
    const l = Math.max(-1, Math.min(1, L[i]));
    const r = Math.max(-1, Math.min(1, R[i]));
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    sum += L[i] * L[i] + R[i] * R[i];
    pcm[i * 2] = Math.round(l * 32767);
    pcm[i * 2 + 1] = Math.round(r * 32767);
  }
  const bytes = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), sr, peak, rms: Math.sqrt(sum / (L.length * 2)) };
};
