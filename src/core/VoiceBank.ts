// Voice playback: the hero's battle cries and the townspeople's lines. The recordings (tools/voice) live in src/assets/voice as
// mp3 clips plus manifest.json; a clip is found by role + a hash of the line's exact text, so any line that has a recording just
// speaks and the rest of the dialogue keeps the typing blips. The hero's barks are picked by kind (attack, hurt, victory ...).
import type { SoundManager } from './SoundManager';

export interface VoiceClip {
  /** file under assets/voice */
  f: string;
  /** seconds */
  d: number;
}
interface Manifest {
  v: number;
  hero: Record<string, VoiceClip[]>;
  npc: Record<string, Record<string, VoiceClip>>;
  /** humanoid foe barks: foe[voice m|f][kind] = takes (data/foeBarks.ts) */
  foe?: Record<string, Record<string, VoiceClip[]>>;
  /** Sovereign lines: boss[island][hash of the exact text] (data/bossLines.ts) */
  boss?: Record<string, Record<string, VoiceClip>>;
}

const FILES = import.meta.glob('../assets/voice/**/*.mp3', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
// the dev server hands over a URL (fetched fresh, so a re-recorded session shows up on the next page load); a production build bundles the JSON itself
const MANIFEST_SRC = Object.values(import.meta.glob('../assets/voice/manifest.json', { query: '?url', import: 'default', eager: true }))[0] as unknown;

/** FNV-1a over the UTF-8 bytes of the whitespace-normalised text (the same function builds the manifest in tools/voice) */
export function lineHash(text: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text.split(/\s+/).filter(Boolean).join(' '))) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** how often the hero shouts for each kind of moment, and how much it matters (a louder moment cuts a quieter shout) */
const HERO: Record<string, { chance: number; prio: number }> = {
  atk: { chance: 0.4, prio: 0 },
  boxer_punch: { chance: 1, prio: 0 },
  boxer_hurt: { chance: 1, prio: 1 },
  boxer_walk: { chance: 1, prio: 0 },
  boxer_battle: { chance: 1, prio: 2 },
  boxer_parry: { chance: 1, prio: 2 },
  boxer_capture: { chance: 1, prio: 3 },
  boxer_mount: { chance: 1, prio: 2 },
  boxer_victory: { chance: 1, prio: 3 },
  ...Object.fromEntries(['jab', 'cross', 'barrage', 'counter', 'guard', 'step', 'body', 'heart'].map(k => [`boxer_art_${k}`, { chance: 1, prio: 1 }])),
  heavy: { chance: 0.6, prio: 1 },
  crit: { chance: 0.7, prio: 1 },
  hurt: { chance: 0.55, prio: 1 },
  dodge: { chance: 0.6, prio: 1 },
  heal: { chance: 0.6, prio: 1 },
  parry: { chance: 0.85, prio: 2 },
  gbreak: { chance: 0.9, prio: 2 },
  capture: { chance: 0.9, prio: 2 },
  low: { chance: 1, prio: 3 },
  win: { chance: 1, prio: 3 },
  chest: { chance: 1, prio: 3 },
  ascend: { chance: 1, prio: 3 },
  ally: { chance: 0.5, prio: 1 },
  tame: { chance: 1, prio: 3 },
  ult: { chance: 1, prio: 4 },
  unseal: { chance: 1, prio: 4 },
};

/** Boxer battle barks share the arrival actor; skill and combo lines are separate. */
export const BOXER_BARKS: Record<string, VoiceClip[]> = {
  boxer_punch: [2.736, 3.456, 3.744, 2.064, 4.104, 2.736, 1.296, 2.256, 1.416, 3.576, 2.088, 2.808, 1.896].map((d, i) => ({ f: `boxer/punch_${i + 1}.mp3`, d })),
  boxer_hurt: [3.576, 2.064, 1.2, 2.64, 3.168, 1.8, 3.984, 1.968, 3.024].map((d, i) => ({ f: `boxer/hit_${i + 1}.mp3`, d })),
  boxer_walk: [2.544, 2.064, 2.088, 2.808, 3.624].map((d, i) => ({ f: `boxer/walk_${i + 1}.mp3`, d })),
  boxer_battle: [1.824, 2.208, 3.144].map((d, i) => ({ f: `boxer/battle_${i + 1}.mp3`, d })),
  boxer_parry: [2.616, 2.016, 2.616, 3.888, 2.424].map((d, i) => ({ f: `boxer/parry_${i + 1}.mp3`, d })),
  boxer_capture: [3.768, 3.768, 3.816].map((d, i) => ({ f: `boxer/capture_${i + 1}.mp3`, d })),
  boxer_mount: [3.864, 5.016, 3.048].map((d, i) => ({ f: `boxer/mount_${i + 1}.mp3`, d })),
  boxer_victory: [5.448, 2.976, 3.624].map((d, i) => ({ f: `boxer/victory_${i + 1}.mp3`, d })),
  ...Object.fromEntries(Object.entries({ jab: 2.664, cross: 3.336, barrage: 4.848, counter: 4.224, guard: 2.424, step: 2.616, body: 3.024, heart: 3.216 }).map(([k, d]) => [`boxer_art_${k}`, [{ f: `boxer/art_${k}.mp3`, d }]])),
};

/** Dedicated Boxer companion-combo takes: introductions are themed by animal style. */
export const BOXER_COMBO_LINES = {
  hunt: [{ f: 'boxer/combo_hunt.mp3', d: 3.048, text: 'Tara bai, libota nato siya!' }],
  sky: [{ f: 'boxer/combo_sky.mp3', d: 3.168, text: 'Lupad bai! Ako sa ubos!' }],
  flame: [{ f: 'boxer/combo_flame.mp3', d: 2.544, text: 'Sige bai, sugbaon nato ni!' }],
  crush: [{ f: 'boxer/combo_crush.mp3', d: 4.128, text: 'Bai, dunggaba! Ako bahala sa suntok!' }],
  aether: [{ f: 'boxer/combo_aether.mp3', d: 2.976, text: 'Tara bai, kuyog ta! Atake!' }],
  trio: [{ f: 'boxer/combo_trio.mp3', d: 3.168, text: 'Kamo duha, tara! Tulo ta kontra niya!' }],
  finish: [
    { f: 'boxer/combo_finish_1.mp3', d: 3.528, text: 'Karon, dungan ta! Hapak!' },
    { f: 'boxer/combo_finish_2.mp3', d: 3.048, text: 'Bai, humanon nato ni!' },
  ],
} satisfies Record<string, (VoiceClip & { text: string })[]>;
export type BoxerComboLine = keyof typeof BOXER_COMBO_LINES;

/** Class-specific celebrations for successful catches and victories. */
export function heroMomentBark(heroClass: string, kind: 'tame' | 'win'): string {
  if (heroClass !== 'boxer') return kind;
  return kind === 'tame' ? 'boxer_capture' : 'boxer_victory';
}

/** how often a foe shouts for each kind of moment, and how much it matters on the foes' channel */
const FOE: Record<string, { chance: number; prio: number }> = {
  notice: { chance: 0.75, prio: 0 },
  spot: { chance: 1, prio: 1 },
  engage: { chance: 1, prio: 1 },
  atk: { chance: 0.3, prio: 0 },
  heavy: { chance: 0.55, prio: 1 },
  skill: { chance: 0.8, prio: 1 },
  buff: { chance: 0.8, prio: 1 },
  debuff: { chance: 0.8, prio: 1 },
  stall: { chance: 0.7, prio: 0 },
  gloat: { chance: 1, prio: 2 },
  hurt: { chance: 0.45, prio: 0 },
  crit: { chance: 0.7, prio: 1 },
  dodge: { chance: 0.5, prio: 1 },
  parried: { chance: 0.85, prio: 1 },
  low: { chance: 1, prio: 2 },
  heal: { chance: 1, prio: 2 },
  win: { chance: 1, prio: 3 },
  die: { chance: 1, prio: 3 },
};

export class VoiceBank {
  public enabled = true;
  /** the last clip that was started (QA) */
  public last = '';
  private man: Manifest | null = null;
  private readonly loading: Promise<void>;
  private readonly raw = new Map<string, Promise<ArrayBuffer>>();
  private readonly bufs = new Map<string, Promise<AudioBuffer | null>>();
  private cur: { stop: () => void; prio: number; until: number } | null = null;
  private token = 0;
  private heroFree = 0;
  private readonly lastPick = new Map<string, number>();
  /** the foes' channel: a foe or a Sovereign can speak over the hero's shout */
  private fcur: { stop: () => void; prio: number; until: number } | null = null;
  private ftoken = 0;
  private foeFree = 0;

  constructor(private readonly sound: SoundManager) {
    if (typeof MANIFEST_SRC === 'string') {
      this.loading = fetch(MANIFEST_SRC)
        .then((r) => r.json())
        .then((m: Manifest) => {
          this.man = m;
        })
        .catch(() => undefined);
    } else {
      if (MANIFEST_SRC && typeof MANIFEST_SRC === 'object') this.man = MANIFEST_SRC as Manifest;
      this.loading = Promise.resolve();
    }
  }

  /** true when recordings were shipped with the build */
  public get ready(): boolean {
    return !!this.man;
  }

  /** fetch the hero's clips ahead of the first fight (bytes only: a clip is decoded the first time it is spoken) */
  public warm(): void {
    void this.loading.then(() => {
      if (!this.man) return;
      for (const list of Object.values(this.man.hero)) for (const c of list) void this.bytes(c.f).catch(() => undefined);
      for (const list of Object.values(BOXER_BARKS)) for (const c of list) void this.bytes(c.f).catch(() => undefined);
      for (const name of ['roll', 'punchline']) void this.bytes(`boxer/ultimate_${name}.mp3`).catch(() => undefined);
      for (const list of Object.values(BOXER_COMBO_LINES)) for (const clip of list) void this.bytes(clip.f).catch(() => undefined);
      for (const name of ['veil', 'strike', 'finale']) void this.bytes(`assassin/${name}.mp3`).catch(() => undefined);
      for (const name of ['ultimate_throw', 'ultimate_reveal', 'ultimate_flurry']) void this.bytes(`cavalier/${name}.mp3`).catch(() => undefined);
      for (const name of ['justice_charge', 'justice_fire', 'justice_end']) void this.bytes(`celestial/${name}.mp3`).catch(() => undefined);
    });
  }

  /** Opening-film lines use the same voice bus, mute setting and selected hero pitch as battle barks. */
  public arrival(kind: 'where' | 'hands' | 'realm'): void {
    if (!this.enabled) return;
    const lengths = { where: 2.01, hands: 4.31, realm: 7.24 };
    this.play({ f: `arrival/${kind}.mp3`, d: lengths[kind] }, 4, 0, 1, this.heroRate);
  }

  public warmArrival(): void {
    for (const name of ['where', 'hands', 'realm']) void this.bytes(`arrival/${name}.mp3`).catch(() => undefined);
    for (const name of ['arrival', 'roar']) void this.bytes(`boxer/${name}.mp3`).catch(() => undefined);
  }

  public prepareArrival(heroClass?: string): void {
    if (heroClass === 'boxer') {
      for (const name of ['arrival', 'roar']) void this.buffer(`boxer/${name}.mp3`);
      for (const list of Object.values(BOXER_BARKS)) for (const c of list) void this.buffer(c.f);
    } else {
      for (const name of ['where', 'hands', 'realm']) void this.buffer(`arrival/${name}.mp3`);
    }
  }

  /** The Boxer has his own Cebuano reaction to arriving and the roar. */
  public boxerArrival(kind: 'arrival' | 'roar'): void {
    if (!this.enabled) return;
    const lengths = { arrival: 4.248, roar: 7.896 };
    this.play({ f: `boxer/${kind}.mp3`, d: lengths[kind] }, 4, 0, 1, this.heroRate);
  }

  public prepareBoxerUltimate(): void {
    for (const name of ['roll', 'punchline']) void this.buffer(`boxer/ultimate_${name}.mp3`);
  }

  public boxerUltimate(kind: 'roll' | 'punchline'): void {
    if (!this.enabled) return;
    const lengths = { roll: 3.024, punchline: 2.976 };
    this.play({ f: `boxer/ultimate_${kind}.mp3`, d: lengths[kind] }, 9, 0, 1, this.heroRate);
  }

  public prepareBoxerCombo(): void {
    for (const list of Object.values(BOXER_COMBO_LINES)) for (const clip of list) void this.buffer(clip.f);
  }

  /** Cinematic bus, separate from ordinary combat, art and solo-ultimate barks. */
  public boxerCombo(kind: BoxerComboLine): string {
    const list = BOXER_COMBO_LINES[kind];
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.lastPick.get(`combo_${kind}`)) i = (i + 1) % list.length;
    const clip = list[i];
    if (this.enabled && this.play(clip, 9, 0, 1, this.heroRate) > 0) this.lastPick.set(`combo_${kind}`, i);
    return clip.text;
  }

  /** Predecode the Assassin's authored ultimate lines after the audio context is unlocked. */
  public prepareAssassin(): void {
    for (const name of ['veil', 'strike', 'finale']) void this.buffer(`assassin/${name}.mp3`);
  }

  public assassin(kind: 'veil' | 'strike' | 'finale'): void {
    if (!this.enabled) return;
    const lengths = { veil: 2.98, strike: 2.30, finale: 2.33 };
    this.play({ f: `assassin/${kind}.mp3`, d: lengths[kind] }, 9, 0, 1, this.heroRate);
  }

  public prepareJustice(): void {
    for (const name of ['justice_charge', 'justice_fire', 'justice_end']) void this.buffer(`celestial/${name}.mp3`);
  }

  public justice(kind: 'charge' | 'fire' | 'end'): void {
    if (!this.enabled) return;
    const lengths = { charge: 4.86, fire: 2.90, end: 2.38 };
    this.play({ f: `celestial/justice_${kind}.mp3`, d: lengths[kind] }, 9, 0, 1, this.heroRate);
  }

  public prepareCavalier(): void {
    for (const name of ['ultimate_throw', 'ultimate_reveal', 'ultimate_flurry']) void this.buffer(`cavalier/${name}.mp3`);
  }

  public cavalier(kind: 'throw' | 'reveal' | 'flurry'): void {
    if (!this.enabled) return;
    const lengths = { throw: 1.59, reveal: 1.59, flurry: 2.25 };
    this.play({ f: `cavalier/ultimate_${kind}.mp3`, d: lengths[kind] }, 9, 0, 1, this.heroRate);
  }

  private bytes(f: string): Promise<ArrayBuffer> {
    let p = this.raw.get(f);
    if (!p) {
      const url = FILES['../assets/voice/' + f];
      p = url ? fetch(url).then((r) => r.arrayBuffer()) : Promise.reject(new Error('no clip ' + f));
      this.raw.set(f, p);
    }
    return p;
  }

  private buffer(f: string): Promise<AudioBuffer | null> {
    let p = this.bufs.get(f);
    if (!p) {
      p = this.bytes(f)
        .then((ab) => this.sound.decodeVoice(ab.slice(0)) ?? null)
        .catch(() => null);
      this.bufs.set(f, p);
      // the cache keeps the latest few dozen clips (a decoded line is about half a megabyte)
      while (this.bufs.size > 64) {
        const oldest = this.bufs.keys().next().value as string;
        this.bufs.delete(oldest);
      }
      // a failed decode (muted, no audio context yet) must not stick
      void p.then((b) => {
        if (!b) this.bufs.delete(f);
      });
    }
    return p;
  }

  /** the hero's pitch (the start screen's Voice option): playback rate of the hero's own clips */
  private heroRate = 1;
  public setHeroRate(r: number): void {
    this.heroRate = Math.max(0.7, Math.min(1.4, r));
  }

  private play(clip: VoiceClip, prio: number, delay = 0, gain = 1, rate = 1): number {
    const now = performance.now();
    if (this.cur && now < this.cur.until && this.cur.prio > prio) return 0;
    this.stop();
    const tok = ++this.token;
    this.cur = { stop: () => undefined, prio, until: now + (delay + clip.d / rate) * 1000 };
    const go = (): void => {
      if (tok !== this.token) return;
      void this.buffer(clip.f).then((buf) => {
        if (!buf || tok !== this.token) return;
        const h = this.sound.playVoiceBuffer(buf, { gain, rate });
        if (h && this.cur) this.cur.stop = h.stop;
      });
    };
    if (delay > 0) window.setTimeout(go, delay * 1000);
    else go();
    this.last = clip.f;
    return clip.d / rate;
  }

  /** the hero shouts: `kind` picks the set, `chance` the odds (default per kind), `force` ignores the odds and the quiet beat between shouts */
  public hero(kind: string, o: { chance?: number; delay?: number; force?: boolean } = {}): number {
    if (!this.enabled) return 0;
    const list = BOXER_BARKS[kind as keyof typeof BOXER_BARKS] ?? this.man?.hero[kind];
    if (!list || !list.length) return 0;
    const r = HERO[kind] ?? { chance: 1, prio: 4 };
    const now = performance.now();
    if (!o.force) {
      if (Math.random() > (o.chance ?? r.chance)) return 0;
      // A hit may interrupt a lower-priority punch, but not a cinematic or another reaction.
      if (now < this.heroFree && !(kind === 'boxer_hurt' && this.cur && now < this.cur.until && this.cur.prio < r.prio)) return 0;
    }
    // never the same take twice in a row
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.lastPick.get(kind)) i = (i + 1) % list.length;
    const d = this.play(list[i], r.prio, o.delay ?? 0, 1, this.heroRate);
    if (d > 0) {
      this.lastPick.set(kind, i);
      this.heroFree = now + ((o.delay ?? 0) + d) * 1000 + 700;
    }
    return d;
  }

  private playFoe(clip: VoiceClip, prio: number, delay: number, gain: number, rate: number): number {
    const now = performance.now();
    const dur = clip.d / rate;
    if (this.fcur && now < this.fcur.until && this.fcur.prio > prio) return 0;
    this.stopFoe();
    const tok = ++this.ftoken;
    this.fcur = { stop: () => undefined, prio, until: now + (delay + dur) * 1000 };
    const go = (): void => {
      if (tok !== this.ftoken) return;
      void this.buffer(clip.f).then((buf) => {
        if (!buf || tok !== this.ftoken) return;
        const h = this.sound.playVoiceBuffer(buf, { gain, rate });
        if (h && this.fcur) this.fcur.stop = h.stop;
      });
    };
    if (delay > 0) window.setTimeout(go, delay * 1000);
    else go();
    this.last = clip.f;
    return dur;
  }

  /** a humanoid foe shouts: `tag` m / f picks the recording, `kind` the set, `rate` shifts its pitch; returns the length in seconds */
  public foe(tag: string, kind: string, o: { rate?: number; chance?: number; delay?: number; force?: boolean } = {}): number {
    if (!this.enabled || !this.man?.foe) return 0;
    const list = this.man.foe[tag]?.[kind];
    if (!list || !list.length) return 0;
    const r = FOE[kind] ?? { chance: 1, prio: 1 };
    const now = performance.now();
    if (!o.force) {
      if (Math.random() > (o.chance ?? r.chance)) return 0;
      if (now < this.foeFree) return 0;
    }
    const k = `${tag}:${kind}`;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.lastPick.get(k)) i = (i + 1) % list.length;
    const d = this.playFoe(list[i], r.prio, o.delay ?? 0, 1, o.rate ?? 1);
    if (d > 0) {
      this.lastPick.set(k, i);
      this.foeFree = now + ((o.delay ?? 0) + d) * 1000 + 450;
    }
    return d;
  }

  /** Cache the key-holder's recorded lines before its duel begins. */
  public warmBoss(island: number): void {
    void this.loading.then(() => {
      for (const clip of Object.values(this.man?.boss?.[String(island)] ?? {})) void this.bytes(clip.f).catch(() => undefined);
    });
  }

  /** a Sovereign speaks one of its scripted lines (found by the exact text): returns its length (0 = no recording) */
  public boss(island: number, text: string, delay = 0): number {
    if (!this.enabled) return 0;
    if (!this.man) {
      const token = this.ftoken;
      void this.loading.then(() => { if (this.enabled && this.man && this.ftoken === token) this.boss(island, text, delay); });
      return 0;
    }
    const clip = this.man.boss?.[String(island)]?.[lineHash(text)];
    if (!clip) return 0;
    return this.playFoe(clip, 9, delay, 1.05, 1);
  }

  private stopFoe(): void {
    this.ftoken++;
    this.fcur?.stop();
    this.fcur = null;
  }

  /** a townsperson speaks a line: returns its length in seconds (0 = no recording, the dialogue keeps its blips) */
  public npc(role: string, text: string): number {
    const clip = this.enabled ? this.man?.npc[role]?.[lineHash(text)] : undefined;
    if (!clip) {
      this.stop();
      return 0;
    }
    return this.play(clip, 9, 0.04);
  }

  public stop(): void {
    this.token++;
    this.cur?.stop();
    this.cur = null;
  }

  /** the fight is over: a foe's last shout does not run on into the next scene */
  public stopFoes(): void {
    this.stopFoe();
  }
}
