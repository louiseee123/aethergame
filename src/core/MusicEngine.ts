// Procedural music: a step sequencer that plays the game's themes on synthesised instruments.
//
// Nothing here is sampled. A theme is a pattern of eighth-note steps (bass riff, chords, drum hits, a motif); the engine looks a
// little ahead on the WebAudio clock and schedules each step's notes as oscillators, filtered noise and envelopes. Swapping
// moods crossfades: the old track fades out and stops being scheduled, the new one fades in.
//
//   title / explore   a folk theme in D dorian (harp, pad, bell); the night makes it sparser and darker
//   battle            E minor at 140 bpm: driving drums, a pumping bass, brass stabs
//   boss              one theme per Sovereign (data/bossMusic.ts), with a heavier second phase
//   sting(...)        one-off cues: the Sovereign's entrance, phase II, defeat, the evolution film
import type { SoundManager } from './SoundManager';
import { BOSS_THEMES, themePatterns, type BossColor, type BossTheme } from '../data/bossMusic';

type Ctx = BaseAudioContext;

export type MusicMood = 'silent' | 'title' | 'explore' | 'battle' | 'boss';
export type MusicSting = 'defeat' | 'boss' | 'phase2' | 'evolution' | 'omen';

interface Track {
  name: string;
  stepDur: number;
  out: GainNode;
  step: number;
  nextTime: number;
  /** scheduling stops after this time (the track's gain is already on its way to zero) */
  endTime: number;
  schedule(step: number, t: number): void;
}

interface Note {
  /** semitones above the part's base note, or null for a rest */
  semi: number | null;
  /** length in steps (up to the next token) */
  len: number;
}

const LOOKAHEAD = 0.45;
const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** reads the token notation of data/bossMusic.ts (one string per bar, one token per step) into steps */
function parseNotes(bars: string[], steps: number, scale: number[]): Note[] {
  const n = scale.length;
  const out: Note[] = [];
  for (const bar of bars) {
    const toks = bar.trim().split(/\s+/);
    for (let i = 0; i < steps; i++) {
      const tok = toks[i] ?? '.';
      if (tok === '.') {
        out.push({ semi: null, len: 1 });
        continue;
      }
      let deg = 0;
      let oct = 0;
      let acc = 0;
      for (const ch of tok) {
        if (ch === '^') oct += 1;
        else if (ch === '_') oct -= 1;
        else if (ch === '#') acc += 1;
        else if (ch === '&') acc -= 1;
        else deg = deg * 36 + parseInt(ch, 36);
      }
      const m = ((deg % n) + n) % n;
      let len = 1;
      while (i + len < steps && (toks[i + len] ?? '.') === '.') len++;
      out.push({ semi: scale[m] + 12 * (Math.floor(deg / n) + oct) + acc, len });
    }
  }
  return out;
}

// ======================================================================================================================
// the instruments
// ======================================================================================================================
class Kit {
  constructor(
    private readonly ctx: Ctx,
    private readonly dest: AudioNode,
    private readonly verb: AudioNode,
    private readonly noise: AudioBuffer
  ) {}

  private adsr(t: number, peak: number, a: number, hold: number, r: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.linearRampToValueAtTime(0, t + a + hold + r);
    return g;
  }

  /** attack, then an exponential fall */
  private perc(t: number, peak: number, a: number, d: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    return g;
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.value = detune;
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  private noiseSrc(t: number, dur: number): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur);
    return s;
  }

  private filter(type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
    const n = this.ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  }

  private out(node: AudioNode, pan = 0, verb = 0): void {
    let n = node;
    if (pan && typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(p);
      n = p;
    }
    n.connect(this.dest);
    if (verb > 0) {
      const s = this.ctx.createGain();
      s.gain.value = verb;
      n.connect(s);
      s.connect(this.verb);
    }
  }

  // ---- drums ----
  kick(t: number, v = 1): void {
    const o = this.osc('sine', 150, t, 0.34);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    const g = this.perc(t, 0.5 * v, 0.002, 0.3);
    o.connect(g);
    this.out(g);
    const f = this.filter('lowpass', 2400);
    const ng = this.perc(t, 0.1 * v, 0.001, 0.018);
    this.noiseSrc(t, 0.03).connect(f);
    f.connect(ng);
    this.out(ng);
  }

  /** the war drum: a low body, a skin slap and a long tail */
  taiko(t: number, v = 1, f0 = 100): void {
    const o = this.osc('sine', f0, t, 0.62);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.5, t + 0.22);
    const g = this.perc(t, 0.55 * v, 0.003, 0.56);
    o.connect(g);
    this.out(g, 0, 0.35);
    const f = this.filter('lowpass', 520);
    const ng = this.perc(t, 0.26 * v, 0.002, 0.12);
    this.noiseSrc(t, 0.16).connect(f);
    f.connect(ng);
    this.out(ng, 0, 0.3);
  }

  snare(t: number, v = 1): void {
    const f = this.filter('bandpass', 1900, 0.8);
    const g = this.perc(t, 0.24 * v, 0.001, 0.17);
    this.noiseSrc(t, 0.2).connect(f);
    f.connect(g);
    this.out(g, 0.05, 0.22);
    const o = this.osc('triangle', 205, t, 0.11);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.09);
    const og = this.perc(t, 0.13 * v, 0.001, 0.09);
    o.connect(og);
    this.out(og);
  }

  hat(t: number, v = 1, open = false): void {
    const f = this.filter('highpass', 7200);
    const g = this.perc(t, 0.06 * v, 0.001, open ? 0.24 : 0.045);
    this.noiseSrc(t, open ? 0.27 : 0.06).connect(f);
    f.connect(g);
    this.out(g, 0.18);
  }

  shaker(t: number, v = 1): void {
    const f = this.filter('bandpass', 5600, 1.4);
    const g = this.perc(t, 0.045 * v, 0.018, 0.06);
    this.noiseSrc(t, 0.09).connect(f);
    f.connect(g);
    this.out(g, -0.22);
  }

  tom(t: number, f: number, v = 1): void {
    const o = this.osc('sine', f, t, 0.34);
    o.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.2);
    const g = this.perc(t, 0.32 * v, 0.003, 0.3);
    o.connect(g);
    this.out(g, 0, 0.25);
  }

  /** a struck bar: inharmonic partials (an anvil, a small bell) */
  metal(t: number, f: number, v = 1, dur = 0.8): void {
    [1, 2.76, 5.4, 8.93].forEach((r, i) => {
      const o = this.osc('sine', f * r, t, dur + 0.05);
      const g = this.perc(t, (0.1 * v) / (1 + i * 0.6), 0.002, dur / (1 + i * 0.5));
      o.connect(g);
      this.out(g, 0.12, 0.4);
    });
  }

  wood(t: number, v = 1, f = 900): void {
    const o = this.osc('sine', f, t, 0.07);
    const g = this.perc(t, 0.2 * v, 0.001, 0.055);
    o.connect(g);
    this.out(g, -0.1, 0.3);
    const nf = this.filter('bandpass', f * 2.2, 2);
    const ng = this.perc(t, 0.1 * v, 0.001, 0.03);
    this.noiseSrc(t, 0.04).connect(nf);
    nf.connect(ng);
    this.out(ng, -0.1, 0.2);
  }

  tick(t: number, v = 1, f = 3000): void {
    const o = this.osc('square', f, t, 0.03);
    const g = this.perc(t, 0.035 * v, 0.001, 0.02);
    o.connect(g);
    this.out(g, 0.3);
  }

  cymbal(t: number, v = 1, dur = 1.6): void {
    const f = this.filter('highpass', 4800);
    const g = this.perc(t, 0.11 * v, 0.003, dur);
    this.noiseSrc(t, dur + 0.05).connect(f);
    f.connect(g);
    this.out(g, 0, 0.45);
  }

  /** a noise swell that ends abruptly: the breath before a hit */
  riser(t: number, dur: number, v = 1): void {
    const f = this.filter('bandpass', 300, 1.4);
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1 * v, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.03);
    this.noiseSrc(t, dur + 0.05).connect(f);
    f.connect(g);
    this.out(g, 0, 0.3);
  }

  thunder(t: number, v = 1): void {
    const f = this.filter('lowpass', 260);
    const g = this.perc(t, 0.34 * v, 0.05, 1.7);
    this.noiseSrc(t, 1.8).connect(f);
    f.connect(g);
    this.out(g, 0, 0.5);
  }

  /** a low sine swell */
  sub(t: number, f: number, dur: number, v = 1): void {
    const o = this.osc('sine', f, t, dur + 0.05);
    const g = this.adsr(t, 0.26 * v, dur * 0.45, dur * 0.2, dur * 0.35);
    o.connect(g);
    this.out(g);
  }

  /** a small rising blip (bubbles in the bog) */
  blip(t: number, f: number, v = 1): void {
    const o = this.osc('sine', f, t, 0.12);
    o.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.09);
    const g = this.perc(t, 0.07 * v, 0.004, 0.1);
    o.connect(g);
    this.out(g, rnd(-0.5, 0.5), 0.4);
  }

  /** a sonar ping */
  ping(t: number, f: number, v = 1): void {
    const o = this.osc('sine', f, t, 1.3);
    const g = this.perc(t, 0.07 * v, 0.005, 1.2);
    o.connect(g);
    this.out(g, 0.25, 0.9);
  }

  /** the hit that opens a fight: drum, low brass, crash */
  impact(t: number, v = 1, root = 36): void {
    this.taiko(t, v, 72);
    this.kick(t, v);
    this.cymbal(t, 0.85 * v, 2.4);
    for (const c of [0, 7, 12]) this.brass(t, midi(root + c), 1.7, 0.85 * v);
    this.sub(t, midi(root - 12), 1.3, 0.5 * v);
  }

  // ---- pitched ----
  /** a plucked string */
  pluck(t: number, f: number, v = 1, dur = 1.3, pan = 0): void {
    const o = this.osc('triangle', f, t, dur + 0.05);
    const g = this.perc(t, 0.14 * v, 0.004, dur);
    o.connect(g);
    const o2 = this.osc('sine', f * 2, t, dur * 0.5 + 0.05);
    const g2 = this.perc(t, 0.045 * v, 0.003, dur * 0.5);
    o2.connect(g2);
    g2.connect(g);
    this.out(g, pan, 0.4);
  }

  /** a soft bell */
  bell(t: number, f: number, v = 1, dur = 2.2, pan = 0): void {
    [
      [1, 0.1, 1],
      [2, 0.04, 0.7],
      [3.01, 0.022, 0.5],
      [4.2, 0.01, 0.3],
    ].forEach(([r, a, d]) => {
      const o = this.osc('sine', f * r, t, dur * d + 0.05);
      const g = this.perc(t, a * v, 0.004, dur * d);
      o.connect(g);
      this.out(g, pan, 0.6);
    });
  }

  /** a warm sustained chord tone */
  pad(t: number, f: number, dur: number, v = 1, cutoff = 1100, pan = 0): void {
    const lp = this.filter('lowpass', cutoff, 0.4);
    const a = Math.min(0.7, dur * 0.4);
    const g = this.adsr(t, 0.045 * v, a, Math.max(0, dur - a), 0.9);
    for (const det of [-8, 8]) this.osc('sawtooth', f, t, dur + 1, det).connect(lp);
    lp.connect(g);
    this.out(g, pan, 0.5);
  }

  /** the bass: a filtered saw over a sine */
  bass(t: number, f: number, dur: number, v = 1, bright = 500): void {
    const lp = this.filter('lowpass', bright, 0.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.19 * v, t + 0.008);
    g.gain.linearRampToValueAtTime(0.11 * v, t + Math.max(0.02, dur * 0.6));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.06);
    this.osc('sawtooth', f, t, dur + 0.1).connect(lp);
    lp.connect(g);
    this.osc('sine', f, t, dur + 0.1).connect(g);
    this.out(g);
  }

  /** a singing lead */
  lead(t: number, f: number, dur: number, v = 1, type: OscillatorType = 'square', cutoff = 2600): void {
    const o = this.osc(type, f, t, dur + 0.16);
    const lfo = this.osc('sine', 5.3, t, dur + 0.16);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.3, dur));
    lfo.connect(depth);
    depth.connect(o.frequency);
    const lp = this.filter('lowpass', cutoff, 1);
    const g = this.adsr(t, 0.07 * v, 0.02, Math.max(0, dur - 0.02), 0.13);
    o.connect(lp);
    lp.connect(g);
    this.out(g, 0, 0.35);
  }

  /** brass: saws through a filter that opens with the attack */
  brass(t: number, f: number, dur: number, v = 1, peak = 2300): void {
    const lp = this.filter('lowpass', 400, 0.9);
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.linearRampToValueAtTime(peak, t + 0.07);
    lp.frequency.linearRampToValueAtTime(peak * 0.5, t + dur);
    const g = this.adsr(t, 0.06 * v, 0.035, Math.max(0, dur - 0.035), 0.13);
    for (const det of [-6, 6]) this.osc('sawtooth', f, t, dur + 0.18, det).connect(lp);
    lp.connect(g);
    this.out(g, 0, 0.3);
  }

  /** a choir "aah": saws through two formant bands */
  choir(t: number, f: number, dur: number, v = 1): void {
    const mix = this.ctx.createGain();
    for (const det of [-10, 10]) this.osc('sawtooth', f, t, dur + 0.7, det).connect(mix);
    const lp = this.filter('lowpass', 3200);
    const f1 = this.filter('bandpass', 620, 3.5);
    const f2 = this.filter('bandpass', 1050, 4.5);
    mix.connect(f1);
    mix.connect(f2);
    f1.connect(lp);
    f2.connect(lp);
    const a = Math.min(0.35, dur * 0.4);
    const g = this.adsr(t, 0.11 * v, a, Math.max(0, dur - a), 0.6);
    lp.connect(g);
    this.out(g, 0, 0.7);
  }

  /** a low bed that never quite settles */
  drone(t: number, f: number, dur: number, v = 1): void {
    const lp = this.filter('lowpass', 280, 1.2);
    const lfo = this.osc('sine', 0.13, t, dur + 1.3);
    const depth = this.ctx.createGain();
    depth.gain.value = 110;
    lfo.connect(depth);
    depth.connect(lp.frequency);
    const g = this.adsr(t, 0.1 * v, Math.min(0.9, dur * 0.4), Math.max(0, dur - 0.9), 1.2);
    this.osc('sawtooth', f, t, dur + 1.3).connect(lp);
    this.osc('sawtooth', f * 1.006, t, dur + 1.3).connect(lp);
    this.osc('sine', f * 0.5, t, dur + 1.3).connect(lp);
    lp.connect(g);
    this.out(g, 0, 0.25);
  }

  /** a bamboo flute: a sine with breath */
  flute(t: number, f: number, dur: number, v = 1): void {
    const o = this.osc('sine', f, t, dur + 0.2);
    const o2 = this.osc('triangle', f, t, dur + 0.2);
    const lfo = this.osc('sine', 4.7, t, dur + 0.2);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.008, t + Math.min(0.35, dur));
    lfo.connect(depth);
    depth.connect(o.frequency);
    depth.connect(o2.frequency);
    const g = this.adsr(t, 0.09 * v, 0.06, Math.max(0, dur - 0.06), 0.16);
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.25;
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    const bf = this.filter('bandpass', f * 2, 2.5);
    const bg = this.ctx.createGain();
    bg.gain.value = 0.22;
    this.noiseSrc(t, dur + 0.2).connect(bf);
    bf.connect(bg);
    bg.connect(g);
    this.out(g, 0.1, 0.55);
  }

  /** a pipe organ: stacked octaves */
  organ(t: number, f: number, dur: number, v = 1): void {
    const lp = this.filter('lowpass', 3000);
    const g = this.adsr(t, 0.06 * v, 0.012, Math.max(0, dur - 0.012), 0.09);
    this.osc('square', f, t, dur + 0.14).connect(lp);
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.5;
    this.osc('sine', f * 2, t, dur + 0.14).connect(g2);
    g2.connect(lp);
    const g3 = this.ctx.createGain();
    g3.gain.value = 0.2;
    this.osc('sine', f * 3, t, dur + 0.14).connect(g3);
    g3.connect(lp);
    lp.connect(g);
    this.out(g, -0.1, 0.4);
  }
}

// ======================================================================================================================
// exploration / title: a folk theme in D dorian
// ======================================================================================================================
interface FolkBar {
  chord: number[];
  bass: number;
  lead: string;
  /** 0 = none, 0.5 = shaker, 1 = frame drum + shaker */
  perc: number;
  inst: 'pluck' | 'lead' | 'bell';
  arp: number;
  pad: number;
}

const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const FOLK_A: Omit<FolkBar, 'arp' | 'pad'>[] = [
  { chord: [0, 3, 7], bass: 0, lead: '4 . 6 . 4 3 . 2', perc: 0, inst: 'pluck' },
  { chord: [5, 9, 12], bass: 5, lead: '3 . . 2 0 . . .', perc: 0, inst: 'pluck' },
  { chord: [0, 3, 7], bass: 0, lead: '4 . 6 . 7 . 6 .', perc: 0, inst: 'pluck' },
  { chord: [-2, 2, 5], bass: -2, lead: '5 . 4 . 3 . . .', perc: 0, inst: 'pluck' },
  { chord: [0, 3, 7], bass: 0, lead: '4 . 6 . 4 3 . 2', perc: 0, inst: 'pluck' },
  { chord: [5, 9, 12], bass: 5, lead: '3 . 5 . 7 . . .', perc: 0, inst: 'pluck' },
  { chord: [-5, -2, 2], bass: -5, lead: '6 . 4 . 2 . 3 .', perc: 0, inst: 'pluck' },
  { chord: [-2, 2, 5], bass: -2, lead: '4 . . . . . . .', perc: 0, inst: 'pluck' },
];
const FOLK_B: Omit<FolkBar, 'arp' | 'pad'>[] = [
  { chord: [3, 7, 10], bass: 3, lead: '7 . 6 . 4 . 6 .', perc: 1, inst: 'lead' },
  { chord: [-2, 2, 5], bass: -2, lead: '5 . 4 . 3 . . .', perc: 1, inst: 'lead' },
  { chord: [5, 9, 12], bass: 5, lead: '7 . 8 . 7 . 5 .', perc: 1, inst: 'lead' },
  { chord: [0, 3, 7], bass: 0, lead: '6 . 4 . 0 . . .', perc: 1, inst: 'lead' },
  { chord: [3, 7, 10], bass: 3, lead: '7 . 6 . 4 . 6 .', perc: 1, inst: 'lead' },
  { chord: [-2, 2, 5], bass: -2, lead: '5 . 6 . 8 . . .', perc: 1, inst: 'lead' },
  { chord: [5, 9, 12], bass: 5, lead: '9 . 8 . 7 . 5 .', perc: 1, inst: 'lead' },
  { chord: [-5, -2, 2], bass: -5, lead: '6 . 4 . 5 . . .', perc: 1, inst: 'lead' },
];
const FOLK_C: Omit<FolkBar, 'arp' | 'pad'>[] = [
  { chord: [5, 9, 12], bass: 5, lead: '0 . . . 4 . . .', perc: 0, inst: 'bell' },
  { chord: [-5, -2, 2], bass: -5, lead: '5 . . . 4 . . .', perc: 0.5, inst: 'bell' },
  { chord: [-2, 2, 5], bass: -2, lead: '6 . . . 2 . . .', perc: 0.5, inst: 'bell' },
  { chord: [5, 9, 12], bass: 5, lead: '3 . . . . . . .', perc: 0, inst: 'bell' },
];
const TITLE_BARS: Omit<FolkBar, 'arp' | 'pad'>[] = [
  { chord: [0, 3, 7], bass: 0, lead: '0 . . . 4 . . .', perc: 0, inst: 'bell' },
  { chord: [5, 9, 12], bass: 5, lead: '5 . . . 4 . . .', perc: 0, inst: 'bell' },
  { chord: [0, 3, 7], bass: 0, lead: '6 . . . 7 . . .', perc: 0, inst: 'bell' },
  { chord: [-2, 2, 5], bass: -2, lead: '5 . . . 3 . . .', perc: 0, inst: 'bell' },
  { chord: [0, 3, 7], bass: 0, lead: '0 . . . 4 . . .', perc: 0, inst: 'bell' },
  { chord: [5, 9, 12], bass: 5, lead: '7 . . . 5 . . .', perc: 0, inst: 'bell' },
  { chord: [-5, -2, 2], bass: -5, lead: '6 . . . 4 . . .', perc: 0, inst: 'bell' },
  { chord: [-2, 2, 5], bass: -2, lead: '3 . . . . . . .', perc: 0, inst: 'bell' },
];

class FolkTrack implements Track {
  public readonly name: string;
  public readonly stepDur: number;
  public readonly out: GainNode;
  public step = 0;
  public nextTime = 0;
  public endTime = Infinity;
  private readonly kit: Kit;
  private readonly bars: FolkBar[];
  private readonly notes: Note[];

  constructor(
    ctx: Ctx,
    dest: AudioNode,
    verb: AudioNode,
    noise: AudioBuffer,
    private readonly mode: 'explore' | 'title',
    private readonly night: () => number
  ) {
    this.name = mode;
    this.stepDur = 60 / (mode === 'title' ? 66 : 84) / 2;
    this.out = ctx.createGain();
    this.out.connect(dest);
    this.kit = new Kit(ctx, this.out, verb, noise);
    const withLevels = (src: Omit<FolkBar, 'arp' | 'pad'>[], arp: number, pad: number): FolkBar[] => src.map((b) => ({ ...b, arp, pad }));
    this.bars =
      mode === 'title'
        ? withLevels(TITLE_BARS, 0, 1.25)
        : [...withLevels(FOLK_A, 0.8, 0.9), ...withLevels(FOLK_B, 1, 1), ...withLevels(FOLK_A.map((b) => ({ ...b, inst: 'bell' as const, perc: 0.5 })), 0.8, 0.9), ...withLevels(FOLK_C, 0.45, 1.1)];
    this.notes = parseNotes(this.bars.map((b) => b.lead), 8, DORIAN);
  }

  schedule(step: number, t: number): void {
    const s = step % (this.bars.length * 8);
    const bar = Math.floor(s / 8);
    const i = s % 8;
    const b = this.bars[bar];
    const k = this.kit;
    const sd = this.stepDur;
    const title = this.mode === 'title';
    const dark = !title && this.night() > 0.6;
    if (i === 0) {
      for (const c of b.chord) k.pad(t, midi(50 + c), sd * 8, b.pad, dark ? 620 : title ? 900 : 1250);
      k.bass(t, midi(38 + b.bass), sd * 3.4, 0.85, 420);
      k.bass(t + sd * 4, midi(38 + b.bass), sd * 2.6, 0.55, 360);
      if (title && bar % 2 === 0) k.drone(t, midi(26), sd * 16, 0.9);
    }
    // the harp: chord tones in eighths, an octave above the pad
    if (b.arp > 0 && !(dark && bar % 2 === 1)) {
      const tone = b.chord[[0, 1, 2, 1, 0, 1, 2, 1][i]];
      k.pluck(t + rnd(0, 0.008), midi(62 + tone), (i % 4 === 0 ? 0.5 : 0.34) * b.arp * (dark ? 0.7 : 1), 1.1, i % 2 ? 0.28 : -0.28);
    }
    // the tune
    const nt = this.notes[s];
    if (nt.semi !== null) {
      const f = midi(62 + nt.semi);
      const d = Math.min(nt.len, 4) * sd;
      if (dark) k.bell(t, f * 0.5, 0.5, Math.max(1.8, d * 3), 0.1);
      else if (b.inst === 'pluck') k.pluck(t, f, 1, Math.max(1, d * 2.4), -0.08);
      else if (b.inst === 'lead') k.lead(t, f, d * 0.95, 0.6, 'triangle', 2200);
      else k.bell(t, f, 0.8, Math.max(1.6, d * 3), 0.14);
    }
    if (b.perc >= 1) {
      if (i === 0) k.taiko(t, 0.3, 118);
      if (i === 5) k.taiko(t, 0.18, 140);
    }
    if (b.perc >= 0.5 && i % 2 === 1) k.shaker(t, 0.65);
  }
}

// ======================================================================================================================
// battle: E minor, 140 bpm
// ======================================================================================================================
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];
const BATTLE_CHORDS: number[][] = [
  [0, 3, 7], [0, 3, 7], [8, 12, 15], [10, 14, 17], [0, 3, 7], [0, 3, 7], [5, 8, 12], [7, 11, 14],
  [8, 12, 15], [10, 14, 17], [0, 3, 7], [0, 3, 7], [8, 12, 15], [10, 14, 17], [7, 11, 14], [7, 11, 14],
];
const BATTLE_LEAD = [
  '4 . 4 5 4 . 2 .', '3 . 3 4 2 . 0 .', '5 . 5 6 5 . 4 .', '6 . 6 7 6 . 4 .', '4 . 4 5 4 . 2 .', '7 . 7 8 7 . 5 .', '8 . 7 . 5 . 4 .', '4 . . 6# . . 8 .',
  '7 . . . 5 . 4 .', '6 . . . 4 . 2 .', '4 . 5 . 7 . . .', '8 . 7 . 4 . . .', '7 . . . 5 . 4 .', '6 . . . 8 . 6 .', '4 . 6# . 8 . 11 .', '11 . . . . . . .',
];
const BATTLE_BASS = [0, 0, 12, 0, 0, 12, 0, 7];

class BattleTrack implements Track {
  public readonly name = 'battle';
  public readonly stepDur = 60 / 140 / 2;
  public readonly out: GainNode;
  public step = 0;
  public nextTime = 0;
  public endTime = Infinity;
  private readonly kit: Kit;
  private readonly lead: Note[];

  constructor(ctx: Ctx, dest: AudioNode, verb: AudioNode, noise: AudioBuffer) {
    this.out = ctx.createGain();
    this.out.connect(dest);
    this.kit = new Kit(ctx, this.out, verb, noise);
    this.lead = parseNotes(BATTLE_LEAD, 8, AEOLIAN);
  }

  schedule(step: number, t: number): void {
    const s = step % 128;
    const bar = Math.floor(s / 8);
    const i = s % 8;
    const sd = this.stepDur;
    const k = this.kit;
    const chord = BATTLE_CHORDS[bar];
    const fill = bar === 7 || bar === 15;
    if (step === 0) k.impact(t, 0.7, 40);
    if (i === 0 && (bar === 0 || bar === 8)) k.cymbal(t, 0.7, 1.5);
    // drums
    if (fill && i >= 4) k.snare(t, 0.55 + (i - 4) * 0.12);
    else {
      if (i === 0 || i === 3 || i === 6) k.kick(t, 1);
      if (i === 2 || i === 6) k.snare(t, 1);
    }
    k.hat(t, i % 2 ? 0.55 : 1, i === 7 && bar % 2 === 1);
    // bass
    k.bass(t, midi(40 + chord[0] + BATTLE_BASS[i]), sd * 0.9, i % 4 === 0 ? 1 : 0.8, 640);
    // brass stabs
    if (i === 0 || (bar % 2 === 1 && (i === 3 || i === 6))) {
      for (const c of chord) k.brass(t, midi(52 + c), sd * (i === 0 ? 1.5 : 0.75), i === 0 ? 0.75 : 0.55, 2000);
    }
    // the riff (the second half doubles it an octave up)
    const nt = this.lead[s];
    if (nt.semi !== null) {
      const f = midi(64 + nt.semi);
      const d = Math.min(nt.len, 4) * sd * 0.92;
      k.lead(t, f, d, 0.6, 'square', 2500);
      if (bar >= 8) k.lead(t, f * 2, d, 0.28, 'triangle', 3200);
    }
  }
}

// ======================================================================================================================
// the Sovereigns
// ======================================================================================================================
class BossTrack implements Track {
  public readonly name: string;
  public readonly stepDur: number;
  public readonly out: GainNode;
  public step = 0;
  public nextTime = 0;
  public endTime = Infinity;
  private readonly kit: Kit;
  private readonly pat: ReturnType<typeof themePatterns>;
  private readonly riff: Note[];
  private readonly lead: Note[];

  constructor(
    ctx: Ctx,
    dest: AudioNode,
    verb: AudioNode,
    noise: AudioBuffer,
    private readonly th: BossTheme,
    private readonly phase2: boolean
  ) {
    this.name = `boss:${th.name}:${phase2 ? 2 : 1}`;
    this.stepDur = 60 / (th.bpm * (phase2 ? 1.08 : 1)) / 2;
    this.out = ctx.createGain();
    this.out.connect(dest);
    this.kit = new Kit(ctx, this.out, verb, noise);
    this.pat = themePatterns(th);
    this.riff = parseNotes(th.riff, th.steps, th.scale);
    this.lead = parseNotes(th.lead, th.steps, th.scale);
  }

  private metal(t: number, v: number): void {
    const k = this.kit;
    const root = this.th.root;
    switch (this.th.color) {
      case 'clockwork':
        k.metal(t, 1250, v, 0.45);
        break;
      case 'forge':
        k.metal(t, 980, v, 0.7);
        break;
      case 'sand':
        k.hat(t, 0.9 * v, true);
        break;
      case 'sea':
        k.bell(t, midi(76), 0.7 * v, 2.2, 0.2);
        break;
      case 'bog':
        k.bell(t, midi(86), 0.5 * v, 1.2, -0.2);
        break;
      case 'blade':
        k.wood(t, v, 1500);
        k.wood(t + 0.004, 0.7 * v, 1150);
        break;
      case 'radiant':
        k.bell(t, midi(82), 0.6 * v, 2.6);
        break;
      default:
        break;
    }
    void root;
  }

  private voice(t: number, f: number, dur: number, v: number): void {
    const k = this.kit;
    switch (this.th.color) {
      case 'clockwork':
        k.organ(t, f, dur, v);
        break;
      case 'sand':
      case 'sea':
        k.brass(t, f, dur, v, 1500);
        break;
      case 'deep':
        k.brass(t, f * 0.5, dur, v * 1.2, 1100);
        break;
      case 'forge':
        k.brass(t, f, dur, v, 2300);
        break;
      case 'bog':
        k.bell(t, f * 2, v * 0.9, Math.max(0.9, dur * 2), 0.2);
        break;
      case 'storm':
        k.lead(t, f, dur, v, 'sawtooth', 3000);
        break;
      case 'blade':
        k.flute(t, f, dur, v * 1.15);
        break;
      case 'radiant':
        k.choir(t, f, dur, v * 0.9);
        k.bell(t, f * 2, v * 0.35, 1.4, 0.2);
        break;
      case 'time':
        k.lead(t, f * 1.004, dur, v * 0.75, 'sawtooth', 2600);
        k.lead(t, f * 0.996, dur, v * 0.75, 'square', 2200);
        break;
    }
  }

  private color(t: number, bar: number, i: number, sd: number): void {
    const k = this.kit;
    const th = this.th;
    const dur = th.steps * sd;
    switch (th.color) {
      case 'clockwork':
        k.tick(t, i % 2 ? 0.55 : 0.85, i % 2 ? 2400 : 3200);
        break;
      case 'sand':
        k.shaker(t, i % 2 ? 1 : 0.55);
        if (i === 0 && bar % 2 === 0) k.taiko(t, 0.5, 70);
        break;
      case 'sea':
        if (i === 0) k.brass(t, midi(th.root + 12), dur * 0.96, 0.4, 900);
        break;
      case 'forge':
        if (i === 0) k.brass(t, midi(th.root), sd * 3, 0.9, 1300);
        if (i === 0 && bar % 4 === 0) k.cymbal(t, 0.5, 1.4);
        break;
      case 'bog':
        if (Math.random() < 0.3) k.blip(t, midi(th.root + 12 + [0, 3, 6, 7, 10][Math.floor(Math.random() * 5)]), 0.7);
        break;
      case 'storm':
        if (i === 0 && bar % 2 === 0) k.thunder(t, 0.8);
        if (i % 2 === 1) k.hat(t + sd * 0.5, 0.4);
        break;
      case 'deep':
        if (i === 0) k.sub(t, midi(th.root - 12), dur, 0.55);
        if (i === 4 && bar % 2 === 0) k.ping(t, midi(th.root + 48), 0.8);
        break;
      case 'radiant':
        if (i % 2 === 0) k.bell(t, midi(th.root + 48 + th.chords[bar][(i / 2) % 3]), 0.3, 1.3, i % 4 ? 0.3 : -0.3);
        break;
      case 'time':
        k.tick(t, i % 2 ? 0.6 : 0.9, i % 2 ? 1500 : 1900);
        if (i === th.steps - 1) k.riser(t - dur * 0.5, dur * 0.5, 0.5);
        break;
      case 'blade':
        break;
    }
  }

  schedule(step: number, t: number): void {
    const th = this.th;
    const n = th.steps * th.bars;
    const s = step % n;
    const bar = Math.floor(s / th.steps);
    const i = s % th.steps;
    const sd = this.stepDur;
    const tt = t + (i % 2 ? (th.swing ?? 0) * sd : 0);
    const second = bar >= th.bars / 2;
    const p = this.pat;
    const k = this.kit;
    if (step === 0) k.impact(t, 1, th.root);
    else if (i === 0 && (bar === 0 || bar === th.bars / 2)) k.cymbal(t, 0.6, 1.8);

    const kc = p.kick[s];
    if (kc === 'x') k.kick(tt, 1);
    else if (kc === 'o') k.kick(tt, 0.55);
    if (this.phase2 && i % 2 === 1 && kc === '.') k.kick(tt + sd * 0.5, 0.5);
    const sc = p.snare[s];
    if (sc === 'x') k.snare(tt, 1);
    else if (sc === 'o') k.snare(tt, 0.5);
    const hc = p.hat[s];
    if (hc === 'x') k.hat(tt, i % 2 ? 0.6 : 1);
    else if (hc === 'o') k.hat(tt, 0.4);
    if (this.phase2 && i % 2 === 1) k.hat(tt + sd * 0.5, 0.35);
    const tc = p.tom[s];
    if (tc === 'x') k.taiko(tt, 0.9, 86);
    else if (tc === 'o') k.taiko(tt, 0.5, 100);
    const mc = p.metal[s];
    if (mc !== '.') this.metal(tt, mc === 'x' ? 1 : 0.55);

    const rn = this.riff[s];
    if (rn.semi !== null) {
      const f = midi(th.root + rn.semi);
      const d = Math.min(rn.len, 3) * sd * 0.92;
      k.bass(tt, f, d, 1, 640);
      if (this.phase2) k.bass(tt, f * 2, d, 0.4, 900);
    }

    if (i === 0) {
      const dur = th.steps * sd;
      const singing = second || this.phase2 || th.color === 'radiant';
      for (const c of th.chords[bar]) {
        if (singing) k.choir(t, midi(th.root + 24 + c), dur, second ? 0.8 : 0.5);
        else k.pad(t, midi(th.root + 24 + c), dur, 0.9, 700);
      }
      if (bar % 2 === 0) k.drone(t, midi(th.root >= 40 ? th.root - 12 : th.root), dur * 2, 1);
    }

    if (second || this.phase2) {
      const ln = this.lead[s];
      if (ln.semi !== null) {
        const f = midi(th.root + 12 * (th.leadOct ?? 1) + ln.semi);
        const d = Math.min(ln.len, 6) * sd * 0.95;
        this.voice(tt, f, d, this.phase2 ? 1 : 0.85);
        if (this.phase2) this.voice(tt, f * 2, d, 0.3);
      }
    }
    this.color(tt, bar, i, sd);
  }
}

// ======================================================================================================================
// the engine
// ======================================================================================================================
export class MusicEngine {
  private ctx: Ctx | null = null;
  private out: AudioNode | null = null;
  private verb!: GainNode;
  private noise!: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tracks: Track[] = [];
  private key = 'silent';
  private mood: MusicMood = 'silent';
  private boss = 0;
  private phase2 = false;
  private night = 0;
  private on = true;
  private level = 0.5;
  private levelNode: GainNode | null = null;
  private stingGain: GainNode | null = null;

  constructor(private readonly sound: SoundManager) {}

  /** the bus every track plays into: a gentle glue compressor, then the music level */
  private static buildBus(ctx: Ctx, dest: AudioNode): { out: AudioNode; verb: GainNode; noise: AudioBuffer } {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 14;
    comp.ratio.value = 3;
    comp.attack.value = 0.012;
    comp.release.value = 0.28;
    comp.connect(dest);
    const len = Math.floor(ctx.sampleRate * 2);
    const noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
    // a long, dark hall
    const secs = 3.2;
    const il = Math.floor(ctx.sampleRate * secs);
    const imp = ctx.createBuffer(2, il, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = imp.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < il; i++) {
        const u = i / il;
        lp += (Math.random() * 2 - 1 - lp) * (1 - (0.08 + 0.8 * u));
        d[i] = lp * 2 * Math.pow(1 - u, 2.4) * (i < 400 ? i / 400 : 1);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = imp;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    const verb = ctx.createGain();
    verb.connect(conv);
    conv.connect(wet);
    wet.connect(comp);
    return { out: comp, verb, noise };
  }

  private build(): boolean {
    const bus = this.sound.musicBus();
    if (!bus) return false;
    const ctx = this.sound.audioContext();
    if (!ctx) return false;
    const level = ctx.createGain();
    level.gain.value = this.level;
    level.connect(bus);
    this.levelNode = level;
    const b = MusicEngine.buildBus(ctx, level);
    this.ctx = ctx;
    this.out = b.out;
    this.verb = b.verb;
    this.noise = b.noise;
    if (this.timer === null) this.timer = setInterval(this.tick, 60);
    return true;
  }

  /** browsers only start audio after a user gesture: call this from the first click / key press */
  public unlock(): void {
    if (this.on && !this.ctx) this.build();
    if (this.ctx && this.key !== 'silent' && !this.tracks.length) this.start();
  }

  private lastTick = 0;

  private tick = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const now = ctx.currentTime;
    // a slow device (timers that fire late) gets a longer scheduling horizon, so the score never starves between ticks
    const wall = performance.now();
    const gap = this.lastTick ? (wall - this.lastTick) / 1000 : 0;
    this.lastTick = wall;
    const base = typeof document !== 'undefined' && document.hidden ? 1.6 : LOOKAHEAD;
    const ahead = Math.min(2.4, Math.max(base, gap * 2 + 0.1));
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const tr = this.tracks[i];
      if (now > tr.endTime + 0.4) {
        tr.out.disconnect();
        this.tracks.splice(i, 1);
        continue;
      }
      if (tr.nextTime < now - 0.08) {
        // the tab slept: skip the steps that are already in the past, keep the bar position
        const missed = Math.ceil((now + 0.05 - tr.nextTime) / tr.stepDur);
        tr.step += missed;
        tr.nextTime += missed * tr.stepDur;
      }
      while (tr.nextTime < now + ahead) {
        tr.schedule(tr.step, tr.nextTime);
        tr.step++;
        tr.nextTime += tr.stepDur;
      }
    }
  };

  private fadeOutAll(sec: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const tr of this.tracks) {
      tr.out.gain.cancelScheduledValues(now);
      tr.out.gain.setValueAtTime(tr.out.gain.value, now);
      tr.out.gain.linearRampToValueAtTime(0, now + sec);
      tr.endTime = Math.min(tr.endTime, now + sec);
    }
  }

  private make(mood: MusicMood): Track | null {
    const ctx = this.ctx;
    if (!ctx || !this.out) return null;
    const night = (): number => this.night;
    switch (mood) {
      case 'title':
        return new FolkTrack(ctx, this.out, this.verb, this.noise, 'title', night);
      case 'explore':
        return new FolkTrack(ctx, this.out, this.verb, this.noise, 'explore', night);
      case 'battle':
        return new BattleTrack(ctx, this.out, this.verb, this.noise);
      case 'boss':
        return new BossTrack(ctx, this.out, this.verb, this.noise, BOSS_THEMES[Math.max(0, Math.min(BOSS_THEMES.length - 1, this.boss))], this.phase2);
      default:
        return null;
    }
  }

  /** starts the track of the current mood (the old one fades out underneath) */
  private start(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this.mood === 'silent') {
      this.fadeOutAll(1.1);
      return;
    }
    const fadeIn = this.mood === 'boss' ? 0.06 : this.mood === 'battle' ? 0.2 : this.mood === 'title' ? 2 : 1.4;
    this.fadeOutAll(this.mood === 'boss' || this.mood === 'battle' ? 0.7 : 1.6);
    const tr = this.make(this.mood);
    if (!tr) return;
    tr.out.gain.setValueAtTime(0, now);
    tr.out.gain.linearRampToValueAtTime(1, now + fadeIn);
    tr.nextTime = now + 0.06;
    this.tracks.push(tr);
  }

  /**
   * The music the game wants right now. Call it as often as you like: only a change of mood (or of Sovereign / phase) does
   * anything. `boss` is the Sovereign's island index.
   */
  public setMood(mood: MusicMood, o: { boss?: number; phase2?: boolean } = {}): void {
    const boss = o.boss ?? this.boss;
    const p2 = !!o.phase2;
    const key = mood === 'silent' ? 'silent' : mood === 'boss' ? `boss:${boss}:${p2 ? 2 : 1}` : mood;
    if (key === this.key) return;
    this.key = key;
    this.mood = mood;
    this.boss = boss;
    this.phase2 = p2;
    if (!this.on) return;
    if (!this.ctx && !this.build()) return;
    this.start();
  }

  public getMood(): MusicMood {
    return this.mood;
  }

  /** 0..1 from the day / night cycle: the exploration theme thins out after dark */
  public setNight(n: number): void {
    this.night = n;
  }

  public isEnabled(): boolean {
    return this.on;
  }

  /** music on / off (the game's own sound toggle is separate) */
  public setEnabled(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (!this.ctx) {
      if (on) this.unlock();
      return;
    }
    if (!on) {
      this.fadeOutAll(0.5);
      this.stopSting(0.3);
      return;
    }
    this.key = 'silent';
    this.setMood(this.mood, { boss: this.boss, phase2: this.phase2 });
  }

  public setVolume(v: number): void {
    this.level = Math.max(0, Math.min(1, v));
    if (this.ctx && this.levelNode) this.levelNode.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.05);
  }

  public getVolume(): number {
    return this.level;
  }

  /** a one-off cue on top of whatever is playing */
  public sting(kind: MusicSting): void {
    if (!this.on) return;
    if (!this.ctx && !this.build()) return;
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    this.stopSting(0.2);
    const t = ctx.currentTime + 0.04;
    const g = ctx.createGain();
    g.gain.value = 1;
    g.connect(this.out);
    this.stingGain = g;
    const k = new Kit(ctx, g, this.verb, this.noise);
    switch (kind) {
      case 'defeat':
        // a falling line over a low bed
        k.taiko(t, 0.9, 70);
        [52, 50, 48, 47].forEach((m, i) => k.brass(t + i * 0.5, midi(m), i === 3 ? 1.8 : 0.5, 0.8, 1100));
        k.drone(t, midi(28), 3.2, 1);
        k.sub(t, midi(27), 2.6, 0.5);
        break;
      case 'boss':
        k.riser(t, 1.0, 1);
        k.impact(t + 1.0, 1, 36);
        break;
      case 'phase2':
        k.riser(t, 0.7, 1);
        k.impact(t + 0.7, 1, 38);
        k.cymbal(t + 0.7, 0.9, 2.6);
        break;
      case 'omen':
        k.drone(t, midi(26), 4.5, 1.1);
        k.sub(t, midi(24), 3.5, 0.5);
        k.bell(t + 0.6, midi(63), 0.5, 3.2, 0.3);
        k.bell(t + 2.1, midi(62), 0.35, 3.2, -0.3);
        break;
      case 'evolution': {
        // the film: rise (0) -> the change (3.7 s) -> the roar (4.35 s) -> hero and beast (6.4 s), out by 8.8 s
        const D = 50;
        const arp = [0, 4, 7, 11, 12, 16, 19, 23];
        let tt = t + 0.08;
        for (let n = 0; n < 26; n++) {
          const p = n / 25;
          k.pluck(tt, midi(D + arp[n % arp.length] + 12 * Math.floor(n / arp.length)), 0.5 + p * 0.5, 1.2, n % 2 ? 0.3 : -0.3);
          tt += 0.21 - p * 0.14;
        }
        for (const c of [0, 7, 12, 16]) k.pad(t, midi(D + c), 3.5, 1.2, 1000);
        k.riser(t + 1.7, 2.0, 0.9);
        const t1 = t + 3.7;
        k.impact(t1, 1, D - 12);
        for (const c of [0, 4, 7, 12, 16]) {
          k.brass(t1, midi(D + c), 1.5, 0.8, 2600);
          k.choir(t1, midi(D + 12 + c), 4.4, 0.9);
        }
        const t2 = t + 4.35;
        k.cymbal(t2, 0.8, 2.6);
        for (const c of [12, 16, 19, 24, 28]) k.bell(t2, midi(D + c), 0.6, 3.0, (c % 3) * 0.2 - 0.2);
        k.sub(t2, midi(D - 24), 1.6, 0.5);
        const t3 = t + 6.4;
        [0, 4, 7, 12, 16, 19, 24].forEach((c, i) => k.pluck(t3 + i * 0.16, midi(D + 12 + c), 0.7, 1.8, i % 2 ? 0.25 : -0.25));
        k.bell(t3, midi(D + 24), 0.5, 2.4);
        break;
      }
    }
  }

  /** cuts a cue short (the film was skipped, the duel ended ...) */
  public stopSting(fade = 0.5): void {
    const g = this.stingGain;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    this.stingGain = null;
    const now = ctx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + fade);
    setTimeout(() => g.disconnect(), fade * 1000 + 400);
  }

  /**
   * Test hook: renders `seconds` of a mood into an OfflineAudioContext (no timers, every step scheduled up front) and returns
   * the samples, so levels and spectra can be measured without speakers.
   */
  public static async renderOffline(mood: MusicMood, seconds: number, o: { boss?: number; phase2?: boolean } = {}): Promise<AudioBuffer> {
    const rate = 44100;
    const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
    const level = ctx.createGain();
    level.gain.value = 0.5;
    level.connect(ctx.destination);
    const b = MusicEngine.buildBus(ctx, level);
    const tr =
      mood === 'battle'
        ? new BattleTrack(ctx, b.out, b.verb, b.noise)
        : mood === 'boss'
          ? new BossTrack(ctx, b.out, b.verb, b.noise, BOSS_THEMES[o.boss ?? 0], !!o.phase2)
          : new FolkTrack(ctx, b.out, b.verb, b.noise, mood === 'title' ? 'title' : 'explore', () => 0);
    tr.out.gain.value = 1;
    for (let s = 0, t = 0.05; t < seconds; s++, t += tr.stepDur) tr.schedule(s, t);
    return ctx.startRendering();
  }
}
