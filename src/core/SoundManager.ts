// Procedural WebAudio sound design.
//
// Every effect is a small stack of synthesized layers (transient click -> crack/body -> low thump -> metallic ring -> tail)
// routed through a shared mix bus: soft compressor + limiter, a short room reverb send, and a separate ambience bus that
// ducks under big impacts. Each trigger is randomised a little (pitch, pan) so repeated hits never sound identical.
// On top sits a living ambience: wind gusts, birdsong by day, crickets and owls by night (driven by the day/night cycle).

import { BOSS_VOICES, MONSTER_VOICES, STEP_VOICES } from './RoarVoices';
import type { Voice } from './RoarVoices';
import type { VoiceBank } from './VoiceBank';

type Ctx = BaseAudioContext;

/** overall level of the synthesized voices (calibrated offline against the old roar) */
const VOICE_TRIM = 0.085;

interface ToneOpts {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  t: number;
  dur: number;
  vol: number;
  attack?: number;
  pan?: number;
  verb?: number;
  lp?: number;
  detune?: number;
}

interface NoiseOpts {
  t: number;
  dur: number;
  vol: number;
  type: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
  attack?: number;
  /** 0..1: where the envelope peaks (whooshes swell up then fade); omitted = instant attack, exponential decay */
  swell?: number;
  pan?: number;
  panTo?: number;
  verb?: number;
}

/**
 * Per-effect output trim, calibrated offline (dev/soundTest) so every cue lands at a sensible loudness relative to the rest:
 * footsteps and wildlife sit low, cues and pickups mid, combat and impact frames on top.
 */
export const SFX_LEVELS: Record<string, number> = {
  gunshot_light: 7.49,
  gunshot_heavy: 4.93,
  slash_light: 1.51,
  slash_heavy: 1.42,
  hit: 6.09,
  hit_crit: 1.39,
  impact: 2.53,
  parry: 1.9,
  guard_break: 1.45,
  finisher: 1.15,
  miss: 1.94,
  dodge: 2.37,
  buff: 1.22,
  debuff: 3.09,
  victory: 1.27,
  mount: 1.4,
  overdrive: 0.55,
  footstep: 10.55,
  footstep_sprint: 10.72,
  alert: 1.84,
  duel_challenge: 1.69,
  equip: 1.31,
  ambience: 2.5,
};

/** wind bed gain (before the gust LFOs) */
const WIND_BASE = 0.14;

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const jit = (amt: number): number => 1 + (Math.random() * 2 - 1) * amt;

export class SoundManager {
  private ctx: Ctx | null = null;
  private muted = false;
  /** the pause panel is open: the ambient bed is muted for as long as it is */
  private paused = false;
  /** master level 0..1 (the settings panel's Sound slider) */
  private volume = 0.8;
  private master: GainNode | null = null;
  private sfx!: GainNode;
  private amb!: GainNode;
  /** the ambience bed ducks under a spoken line through this stage (duckAmbience keeps its own) */
  private ambVox!: GainNode;
  private vox!: GainNode;
  /** the music (see MusicEngine): its own bus, ducked under spoken lines */
  private music!: GainNode;
  /** recorded voices (hero battle cries, townspeople): set by the game */
  public voices: VoiceBank | null = null;
  private verbIn!: GainNode;
  private noiseBuf!: AudioBuffer;

  private ambienceStarted = false;
  private windGain: GainNode | null = null;
  private night = 0;
  private calm = true;
  private ambNight = -1;
  private ambCalm = true;
  private footCount = 0;
  /** level trim of the effect currently being built (see SFX_LEVELS) */
  private lv = 1;
  private readonly timers: ReturnType<typeof setTimeout>[] = [];
  private readonly roarBuffers = new Map<string, AudioBuffer>();
  private readonly roarLoads = new Map<string, Promise<void>>();

  /** Warm the CC0 samples once audio is unlocked. Failures leave the procedural voices intact. */
  private loadRoar(ctx: Ctx, name: string): void {
    if (this.injected || typeof window === 'undefined' || typeof window.fetch !== 'function' || this.roarLoads.has(name)) return;
    const load = fetch(`${import.meta.env.BASE_URL}assets/monster-roars/${name}.mp3`)
      .then(r => { if (!r.ok) throw new Error(`roar HTTP ${r.status}`); return r.arrayBuffer(); })
      .then(data => ctx.decodeAudioData(data))
      .then(buffer => { this.roarBuffers.set(name, buffer); })
      .catch(() => { /* synth fallback, including browsers without MP3 decoding */ });
    this.roarLoads.set(name, load);
  }

  private recordedRoar(ctx: Ctx, name: string, k: number, short: boolean): boolean {
    this.loadRoar(ctx, name);
    const buffer = this.roarBuffers.get(name);
    if (!buffer) return false;
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const duration = Math.min(buffer.duration, short ? 0.65 : buffer.duration);
    gain.gain.setValueAtTime(Math.max(0, Math.min(1, k)) * 0.72, now);
    if (short) { gain.gain.setValueAtTime(gain.gain.value, now + Math.max(0, duration - 0.15)); gain.gain.linearRampToValueAtTime(0, now + duration); }
    src.connect(gain); gain.connect(this.sfx);
    src.start(now, 0, duration);
    return true;
  }

  /** `injected` lets tests render the sounds into an OfflineAudioContext. */
  constructor(private readonly injected?: Ctx) {}

  // -----------------------------------------------------------------------------------------------------------------
  // context / mix bus
  // -----------------------------------------------------------------------------------------------------------------
  private ensureContext(): Ctx | null {
    if (this.muted) return null;
    if (!this.ctx) {
      if (this.injected) {
        this.ctx = this.injected;
      } else {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      this.buildBus(this.ctx);
      for (const name of ['deep', 'beast', 'dragon']) this.loadRoar(this.ctx, name);
    }
    const c = this.ctx;
    if (typeof AudioContext !== 'undefined' && c instanceof AudioContext && c.state === 'suspended') c.resume().catch(() => {});
    return c;
  }

  private buildBus(ctx: Ctx): void {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.06;
    master.connect(comp);
    comp.connect(limiter);
    limiter.connect(ctx.destination);
    this.master = master;

    this.sfx = ctx.createGain();
    this.sfx.gain.value = 1;
    this.sfx.connect(master);
    this.amb = ctx.createGain();
    this.amb.gain.value = 1;
    this.ambVox = ctx.createGain();
    this.ambVox.gain.value = 1;
    this.amb.connect(this.ambVox);
    this.ambVox.connect(master);
    this.vox = ctx.createGain();
    this.vox.gain.value = 1;
    this.vox.connect(master);
    this.music = ctx.createGain();
    this.music.gain.value = 1;
    this.music.connect(master);

    // shared white-noise source material
    const len = Math.floor(ctx.sampleRate * 2);
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;

    // short, dark room tail
    const verb = ctx.createConvolver();
    verb.buffer = this.makeImpulse(ctx, 1.6, 2.4);
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.5;
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 1;
    this.verbIn.connect(verb);
    verb.connect(verbOut);
    verbOut.connect(master);
  }

  private makeImpulse(ctx: Ctx, sec: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const damp = 0.1 + 0.82 * t; // the tail gets darker as it fades
        lp += (Math.random() * 2 - 1 - lp) * (1 - damp);
        d[i] = lp * 2.2 * Math.pow(1 - t, decay) * (i < 300 ? i / 300 : 1);
      }
    }
    return buf;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    if (muted !== this.muted) this.toggleMute();
  }

  /** overall loudness of everything the game plays (effects, ambience, voices and the score) */
  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.master && !this.muted) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
  }

  public getVolume(): number {
    return this.volume;
  }

  /** the audio context, created on first use (null while the sound is muted or WebAudio is missing) */
  public audioContext(): Ctx | null {
    return this.ensureContext();
  }

  /** where the music plays into: its own bus under the master, so the game's sound toggle silences it too */
  public musicBus(): AudioNode | null {
    return this.ensureContext() ? this.music : null;
  }

  // -----------------------------------------------------------------------------------------------------------------
  // synth primitives
  // -----------------------------------------------------------------------------------------------------------------
  private route(ctx: Ctx, node: AudioNode, pan?: number, verb?: number, panTo?: number, endT?: number): void {
    let out: AudioNode = node;
    if (pan !== undefined && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      if (panTo !== undefined && endT !== undefined) p.pan.linearRampToValueAtTime(panTo, endT);
      node.connect(p);
      out = p;
    }
    out.connect(this.sfx);
    if (verb) {
      const s = ctx.createGain();
      s.gain.value = verb;
      out.connect(s);
      s.connect(this.verbIn);
    }
  }

  private tone(ctx: Ctx, o: ToneOpts): void {
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f0, o.t);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), o.t + o.dur);
    if (o.detune) osc.detune.value = o.detune;
    let node: AudioNode = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      osc.connect(f);
      node = f;
    }
    const g = ctx.createGain();
    const vol = o.vol * this.lv;
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.linearRampToValueAtTime(vol, o.t + (o.attack ?? 0.003));
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * 0.01), o.t + o.dur);
    g.gain.linearRampToValueAtTime(0, o.t + o.dur + 0.02);
    node.connect(g);
    this.route(ctx, g, o.pan, o.verb);
    osc.start(o.t);
    osc.stop(o.t + o.dur + 0.03);
  }

  private noise(ctx: Ctx, o: NoiseOpts): void {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type;
    f.Q.value = o.q ?? 0.8;
    f.frequency.setValueAtTime(o.f0, o.t);
    const peakT = o.swell !== undefined ? o.t + o.dur * o.swell : o.t + (o.attack ?? 0.002);
    if (o.f1 !== undefined) {
      if (o.swell !== undefined) {
        f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), peakT);
        f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f0 * 1.5), o.t + o.dur);
      } else {
        f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), o.t + o.dur);
      }
    }
    const g = ctx.createGain();
    const vol = o.vol * this.lv;
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.linearRampToValueAtTime(vol, peakT);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * 0.01), o.t + o.dur);
    g.gain.linearRampToValueAtTime(0, o.t + o.dur + 0.02);
    src.connect(f);
    f.connect(g);
    this.route(ctx, g, o.pan, o.verb, o.panTo, o.t + o.dur);
    src.start(o.t, Math.random() * 1.5);
    src.stop(o.t + o.dur + 0.03);
  }

  /** inharmonic metallic partials (struck steel) */
  private ring(ctx: Ctx, t: number, base: number, vol: number, dur: number, verb = 0.3, pan?: number): void {
    const ratios = [1, 1.62, 2.41, 3.37, 4.6];
    for (let i = 0; i < ratios.length; i++) {
      this.tone(ctx, { f0: base * ratios[i], t: t + i * 0.002, dur: Math.max(0.05, dur - i * dur * 0.14), vol: vol / (1 + i * 0.9), verb, pan });
    }
  }

  private duckAmbience(ctx: Ctx, amount: number, release: number): void {
    const g = this.amb.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(amount, now);
    g.linearRampToValueAtTime(1, now + release);
  }

  private use(name: string): void {
    this.lv = SFX_LEVELS[name] ?? 1;
  }

  private later(fn: () => void, ms: number): void {
    const id = setTimeout(() => {
      const i = this.timers.indexOf(id);
      if (i >= 0) this.timers.splice(i, 1);
      fn();
    }, ms);
    this.timers.push(id);
  }

  // -----------------------------------------------------------------------------------------------------------------
  // ambience (wind gusts, birds by day, crickets + owls by night)
  // -----------------------------------------------------------------------------------------------------------------
  public startAmbientWind(): void {
    if (this.ambienceStarted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ambienceStarted = true;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = WIND_BASE;
    // two slow, unrelated LFOs make the gusts breathe
    for (const [rate, depthF, depthG] of [
      [0.063, 150, WIND_BASE * 0.4],
      [0.171, 70, WIND_BASE * 0.18],
    ]) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const lf = ctx.createGain();
      lf.gain.value = depthF;
      const lg = ctx.createGain();
      lg.gain.value = depthG;
      lfo.connect(lf);
      lf.connect(lp.frequency);
      lfo.connect(lg);
      lg.connect(g.gain);
      lfo.start();
    }
    src.connect(lp);
    lp.connect(g);
    g.connect(this.amb);
    src.start();
    this.windGain = g;

    // sparse wildlife
    this.later(() => this.birdLoop(), rnd(2500, 6000));
    this.later(() => this.cricketLoop(0), rnd(500, 2500));
    this.later(() => this.cricketLoop(1), rnd(800, 3000));
    this.later(() => this.cricketLoop(2), rnd(1200, 3500));
    this.later(() => this.owlLoop(), rnd(9000, 16000));
  }

  /** Called every frame by the game: `night` 0..1 from the day/night cycle; `calm` false during duels. */
  public setAmbience(night: number, calm: boolean): void {
    this.night = night;
    this.calm = calm;
    if (!this.ctx || !this.windGain) return;
    if (Math.abs(night - this.ambNight) < 0.015 && calm === this.ambCalm) return;
    this.ambNight = night;
    this.ambCalm = calm;
    const target = (calm ? WIND_BASE : WIND_BASE * 0.5) * (1 + 0.45 * night);
    this.windGain.gain.setTargetAtTime(target, this.ctx.currentTime, 1.2);
  }

  /**
   * The pause panel is open: the wind, the birds, the crickets and the owls fall silent (and pick up again when it closes).
   * Returns whether it is paused.
   */
  public setPaused(paused: boolean): boolean {
    this.paused = paused;
    if (this.ctx && this.amb) this.amb.gain.setTargetAtTime(paused ? 0 : 1, this.ctx.currentTime, 0.12);
    return paused;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  private birdLoop(): void {
    if (this.calm && this.night < 0.4) this.birdChirp();
    this.later(() => this.birdLoop(), rnd(2200, 8500));
  }

  private birdChirp(): void {
    const ctx = this.ensureContext();
    this.use('ambience');
    if (!ctx) return;
    const base = rnd(2300, 4300);
    const n = 2 + Math.floor(Math.random() * 4);
    const pan = rnd(-0.8, 0.8);
    const day = 1 - this.night;
    let t = ctx.currentTime + 0.01;
    for (let i = 0; i < n; i++) {
      const up = Math.random() < 0.6;
      const f = base * (1 + (i % 2) * 0.12);
      const d = rnd(0.045, 0.09);
      this.tone(ctx, { f0: f, f1: f * (up ? 1.32 : 0.74), t, dur: d, vol: 0.02 * day, attack: 0.008, pan, verb: 0.35 });
      t += d + rnd(0.04, 0.1);
    }
  }

  private cricketLoop(voice: number): void {
    const ctx = this.ensureContext();
    this.use('ambience');
    if (ctx && this.calm && this.night > 0.3) {
      const f = [4150, 4420, 4700][voice] * jit(0.01);
      const pan = [-0.6, 0.1, 0.65][voice];
      let t = ctx.currentTime + 0.01;
      const burst = voice === 1 ? 3 : 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < burst; i++) {
        this.tone(ctx, { f0: f, t, dur: 0.028, vol: 0.011 * this.night, attack: 0.004, pan });
        this.tone(ctx, { f0: f * 1.5, t, dur: 0.02, vol: 0.004 * this.night, attack: 0.003, pan });
        t += 0.052;
      }
    }
    this.later(() => this.cricketLoop(voice), rnd(380, 1100) * (voice === 1 ? 1.15 : 1));
  }

  private owlLoop(): void {
    const ctx = this.ensureContext();
    this.use('ambience');
    if (ctx && this.calm && this.night > 0.7) {
      const t = ctx.currentTime + 0.02;
      const pan = rnd(-0.7, 0.7);
      for (let i = 0; i < 2; i++) {
        this.tone(ctx, { f0: 430 - i * 28, f1: 380 - i * 28, t: t + i * 0.42, dur: 0.3, vol: 0.03, attack: 0.07, pan, verb: 0.7 });
        this.tone(ctx, { f0: 860 - i * 56, f1: 760 - i * 56, t: t + i * 0.42, dur: 0.22, vol: 0.006, attack: 0.08, pan, verb: 0.7 });
      }
    }
    this.later(() => this.owlLoop(), rnd(11000, 24000));
  }

  // -----------------------------------------------------------------------------------------------------------------
  // exploration
  // -----------------------------------------------------------------------------------------------------------------
  public playFootstep(sprint = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use(sprint ? 'footstep_sprint' : 'footstep');
    const t = ctx.currentTime + 0.002;
    const j = jit(0.14);
    this.tone(ctx, { f0: (sprint ? 118 : 92) * j, f1: 40, t, dur: 0.075, vol: sprint ? 0.085 : 0.055 });
    this.noise(ctx, { t, dur: sprint ? 0.09 : 0.075, vol: sprint ? 0.07 : 0.045, type: 'bandpass', f0: (sprint ? 1700 : 1200) * j, q: 0.8, pan: rnd(-0.08, 0.08) });
    if (sprint && ++this.footCount % 3 === 0) {
      this.noise(ctx, { t: t + 0.012, dur: 0.05, vol: 0.022, type: 'bandpass', f0: 4800 * j, q: 6 }); // gear jingle
    }
  }

  public playAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('alert');
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { type: 'sawtooth', f0: 440, t, dur: 0.1, vol: 0.09, lp: 2600, verb: 0.25 });
    this.tone(ctx, { type: 'sawtooth', f0: 660, t: t + 0.09, dur: 0.24, vol: 0.1, lp: 2600, verb: 0.35 });
    this.tone(ctx, { type: 'square', f0: 1320, t: t + 0.09, dur: 0.1, vol: 0.02, verb: 0.3 });
    this.noise(ctx, { t, dur: 0.04, vol: 0.06, type: 'highpass', f0: 3000 });
  }

  public playDuelChallenge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('duel_challenge');
    const t = ctx.currentTime + 0.002;
    // war drum + rising arpeggio + drawn steel
    this.tone(ctx, { f0: 118, f1: 52, t, dur: 0.34, vol: 0.5, verb: 0.35 });
    this.noise(ctx, { t, dur: 0.14, vol: 0.2, type: 'lowpass', f0: 420, f1: 120 });
    [293.66, 369.99, 440, 587.33].forEach((f, i) => {
      const tt = t + 0.08 + i * 0.07;
      this.tone(ctx, { type: 'triangle', f0: f, t: tt, dur: 0.4, vol: 0.1, attack: 0.006, verb: 0.4 });
      this.tone(ctx, { type: 'sine', f0: f * 2, t: tt, dur: 0.3, vol: 0.03, verb: 0.4 });
    });
    this.noise(ctx, { t: t + 0.3, dur: 0.3, vol: 0.14, type: 'bandpass', f0: 1800, f1: 6200, q: 2, swell: 0.3, verb: 0.3 });
    this.ring(ctx, t + 0.34, 2300, 0.05, 0.5, 0.5);
  }

  public playEquip(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('equip');
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.16, vol: 0.14, type: 'bandpass', f0: 900, f1: 3400, q: 2.2, swell: 0.4, pan: -0.15 });
    this.ring(ctx, t + 0.05, 2600, 0.05, 0.22, 0.25, -0.1);
    this.noise(ctx, { t: t + 0.17, dur: 0.03, vol: 0.18, type: 'bandpass', f0: 1500, q: 3 });
    this.tone(ctx, { f0: 160, f1: 70, t: t + 0.17, dur: 0.06, vol: 0.15 });
  }

  // -----------------------------------------------------------------------------------------------------------------
  // menus & dialogue
  // -----------------------------------------------------------------------------------------------------------------
  private lastUiAt = 0;

  /** soft interface sounds: hover tick, tab flip, select, purchase, refusal, open / close */
  public playUi(kind: 'tick' | 'tab' | 'select' | 'buy' | 'deny' | 'open' | 'close'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (kind === 'tick' && now - this.lastUiAt < 45) return;
    this.lastUiAt = now;
    this.lv = 1;
    const t = ctx.currentTime + 0.001;
    switch (kind) {
      case 'tick':
        this.tone(ctx, { type: 'triangle', f0: 1900, f1: 1500, t, dur: 0.03, vol: 0.035, lp: 4200 });
        break;
      case 'tab':
        this.tone(ctx, { type: 'triangle', f0: 620, f1: 880, t, dur: 0.07, vol: 0.07, lp: 3000 });
        this.noise(ctx, { t, dur: 0.05, vol: 0.03, type: 'bandpass', f0: 2800, q: 1.4 });
        break;
      case 'select':
        this.tone(ctx, { type: 'triangle', f0: 740, f1: 1040, t, dur: 0.1, vol: 0.085, lp: 3600, verb: 0.2 });
        this.tone(ctx, { f0: 1480, t: t + 0.03, dur: 0.12, vol: 0.03, verb: 0.3 });
        break;
      case 'buy':
        this.ring(ctx, t, 2300, 0.05, 0.22, 0.3);
        this.ring(ctx, t + 0.075, 3100, 0.045, 0.3, 0.35);
        break;
      case 'deny':
        this.tone(ctx, { type: 'square', f0: 190, f1: 140, t, dur: 0.12, vol: 0.05, lp: 900 });
        break;
      case 'open':
        this.noise(ctx, { t, dur: 0.14, vol: 0.05, type: 'bandpass', f0: 700, f1: 2400, q: 1.2, swell: 0.5 });
        this.tone(ctx, { type: 'triangle', f0: 520, f1: 780, t: t + 0.04, dur: 0.12, vol: 0.05, lp: 3000, verb: 0.3 });
        break;
      case 'close':
        this.noise(ctx, { t, dur: 0.1, vol: 0.04, type: 'bandpass', f0: 2200, f1: 600, q: 1.2, swell: 0.3 });
        break;
    }
  }

  /** decodes a recorded voice clip (null while the sound is muted / has no context) */
  public decodeVoice(data: ArrayBuffer): Promise<AudioBuffer> | null {
    const ctx = this.ensureContext();
    return ctx ? ctx.decodeAudioData(data) : null;
  }

  /** plays a decoded voice clip: dry on its own bus with a hint of room; the ambience bed ducks underneath it */
  public playVoiceBuffer(buf: AudioBuffer, o: { gain?: number; rate?: number } = {}): { stop: () => void } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.vox) return null;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = o.rate ?? 1;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 1;
    src.connect(g);
    g.connect(this.vox);
    const send = ctx.createGain();
    send.gain.value = 0.1;
    g.connect(send);
    send.connect(this.verbIn);
    src.start(t + 0.01);
    // the ambience bed and the music make room for the voice
    const duck = this.ambVox.gain;
    const tune = this.music.gain;
    const up = (n: number): void => {
      duck.cancelScheduledValues(n);
      duck.setTargetAtTime(1, n, 0.3);
      tune.cancelScheduledValues(n);
      tune.setTargetAtTime(1, n, 0.3);
    };
    duck.cancelScheduledValues(t);
    duck.setTargetAtTime(0.4, t, 0.06);
    tune.cancelScheduledValues(t);
    tune.setTargetAtTime(0.55, t, 0.08);
    tune.setTargetAtTime(1, t + buf.duration / rate, 0.4);
    return {
      stop: () => {
        try {
          src.stop();
        } catch {
          /* already ended */
        }
        up(ctx.currentTime);
      },
    };
  }

  /** one typewriter blip for dialogue; `voice` shifts the timbre per speaker (0..1) */
  public playBlip(voice = 0.5): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastUiAt < 38) return;
    this.lastUiAt = now;
    this.lv = 1;
    const t = ctx.currentTime + 0.001;
    const base = 170 + voice * 330 + (Math.random() - 0.5) * 60;
    this.tone(ctx, { type: voice > 0.55 ? 'triangle' : 'square', f0: base, f1: base * (0.9 + Math.random() * 0.2), t, dur: 0.045, vol: 0.03, lp: 1500 + voice * 1200 });
  }

  // -----------------------------------------------------------------------------------------------------------------
  // combat
  // -----------------------------------------------------------------------------------------------------------------
  public playGunshot(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use(heavy ? 'gunshot_heavy' : 'gunshot_light');
    const t = ctx.currentTime + 0.002;
    const j = jit(0.07);
    const pan = rnd(-0.15, 0.15);
    // 1. transient click
    this.noise(ctx, { t, dur: 0.012, vol: 0.4, type: 'highpass', f0: 3200, q: 0.5, pan });
    // 2. crack
    this.noise(ctx, { t, dur: heavy ? 0.1 : 0.065, vol: heavy ? 0.5 : 0.4, type: 'bandpass', f0: (heavy ? 1600 : 2500) * j, f1: heavy ? 500 : 900, q: 0.9, pan, verb: heavy ? 0.5 : 0.3 });
    // 3. body boom
    this.tone(ctx, { f0: (heavy ? 150 : 215) * j, f1: heavy ? 38 : 55, t, dur: heavy ? 0.34 : 0.18, vol: heavy ? 0.6 : 0.42, pan, verb: heavy ? 0.35 : 0.2 });
    // 4. chest thump
    this.noise(ctx, { t, dur: heavy ? 0.24 : 0.13, vol: heavy ? 0.36 : 0.24, type: 'lowpass', f0: 560, f1: 140, q: 0.7, pan });
    // 5. mechanics: pump action for the big guns, cylinder tick for the small ones
    if (heavy) {
      this.noise(ctx, { t: t + 0.3, dur: 0.035, vol: 0.12, type: 'bandpass', f0: 1300, q: 3 });
      this.noise(ctx, { t: t + 0.4, dur: 0.04, vol: 0.14, type: 'bandpass', f0: 2100, q: 3 });
    } else {
      this.noise(ctx, { t: t + 0.07, dur: 0.02, vol: 0.08, type: 'bandpass', f0: 4200, q: 4 });
    }
  }

  /** a bowstring: pluck, the arrow's rising hiss */
  public playBowShot(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 3.4;
    const t = ctx.currentTime + 0.002;
    const j = jit(0.06);
    const pan = rnd(-0.12, 0.12);
    this.noise(ctx, { t, dur: 0.02, vol: 0.5, type: 'highpass', f0: 2600, pan });
    this.tone(ctx, { type: 'triangle', f0: 190 * j, f1: 150, t, dur: heavy ? 0.3 : 0.2, vol: 0.5, pan, verb: 0.2 });
    this.tone(ctx, { type: 'sine', f0: 380 * j, f1: 300, t, dur: 0.16, vol: 0.18, pan });
    this.noise(ctx, { t: t + 0.01, dur: heavy ? 0.36 : 0.26, vol: 0.28, type: 'bandpass', f0: 1200 * j, f1: 4200, q: 1.4, swell: 0.3, pan, panTo: -pan });
  }

  /** a staff bolt: a rising shimmer, then the release */
  public playCastBolt(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.8;
    const t = ctx.currentTime + 0.002;
    const j = jit(0.05);
    const pan = rnd(-0.12, 0.12);
    this.tone(ctx, { type: 'sine', f0: 520 * j, f1: 1180 * j, t, dur: 0.24, vol: 0.22, attack: 0.08, verb: 0.5, pan });
    this.tone(ctx, { type: 'sine', f0: 780 * j, f1: 1760 * j, t, dur: 0.22, vol: 0.12, attack: 0.06, verb: 0.6, pan });
    this.noise(ctx, { t: t + 0.1, dur: 0.14, vol: 0.34, type: 'bandpass', f0: 3200, f1: 800, q: 1.2, pan, verb: 0.5 });
    this.tone(ctx, { type: 'sawtooth', f0: 1800, f1: 240, t: t + 0.1, dur: 0.16, vol: 0.07, lp: 4000, verb: 0.4 });
    this.tone(ctx, { f0: heavy ? 130 : 180, f1: 50, t: t + 0.1, dur: heavy ? 0.42 : 0.26, vol: heavy ? 0.5 : 0.36, pan, verb: 0.35 });
    this.ring(ctx, t + 0.1, 1560 * j, 0.06, 0.7, 0.7, pan);
  }

  public playSwordSlash(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use(heavy ? 'slash_heavy' : 'slash_light');
    const t = ctx.currentTime + 0.002;
    const j = jit(0.1);
    const dur = heavy ? 0.36 : 0.22;
    const dir = Math.random() < 0.5 ? 1 : -1;
    // air: bandpassed noise that rises then falls as the blade passes the ear
    this.noise(ctx, { t, dur, vol: heavy ? 0.4 : 0.3, type: 'bandpass', f0: 380 * j, f1: 2700 * j, q: 1.1, swell: 0.42, pan: -0.45 * dir, panTo: 0.45 * dir });
    this.noise(ctx, { t: t + dur * 0.1, dur: dur * 0.7, vol: 0.12, type: 'highpass', f0: 5200, swell: 0.4, pan: -0.3 * dir, panTo: 0.3 * dir });
    if (heavy) this.noise(ctx, { t, dur: dur * 1.05, vol: 0.38, type: 'lowpass', f0: 520, f1: 120, q: 0.7, swell: 0.35 });
    // steel "shing"
    this.ring(ctx, t + 0.03, (heavy ? 1240 : 2050) * j, heavy ? 0.075 : 0.055, heavy ? 0.3 : 0.18, 0.3, 0.2 * dir);
  }

  public playHit(critical = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use(critical ? 'hit_crit' : 'hit');
    const t = ctx.currentTime + 0.002;
    const j = jit(0.1);
    const pan = rnd(-0.1, 0.1);
    this.tone(ctx, { f0: 170 * j, f1: 46, t, dur: critical ? 0.34 : 0.15, vol: critical ? 0.65 : 0.46, pan });
    this.noise(ctx, { t, dur: critical ? 0.1 : 0.07, vol: 0.36, type: 'bandpass', f0: 1100 * j, f1: 380, q: 0.9, pan });
    this.noise(ctx, { t, dur: 0.022, vol: 0.28, type: 'highpass', f0: 2600, pan });
    this.tone(ctx, { type: 'square', f0: 120 * j, f1: 40, t, dur: 0.1, vol: 0.07, lp: 700 });
    if (critical) {
      this.ring(ctx, t, 980 * j, 0.1, 0.55, 0.5, pan);
      this.tone(ctx, { f0: 78, f1: 30, t, dur: 0.5, vol: 0.55, verb: 0.3 });
      this.tone(ctx, { type: 'sawtooth', f0: 3200, f1: 180, t, dur: 0.13, vol: 0.05, lp: 5000 });
    }
  }

  /** The stinger that lands on the impact frame itself: a heavy "DON" + a sharp cut. */
  public playImpactFrame(kind: 'slash' | 'gun', power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('impact');
    const t = ctx.currentTime + 0.001;
    const p = power >= 3 ? 1 : power === 2 ? 0.8 : 0.55;
    this.duckAmbience(ctx, power >= 2 ? 0.12 : 0.35, power >= 3 ? 0.6 : 0.4);
    // DON
    this.tone(ctx, { f0: 72, f1: 32, t, dur: power >= 3 ? 0.6 : 0.42, vol: 0.55 * p, verb: 0.4 });
    this.tone(ctx, { type: 'sawtooth', f0: 150, f1: 50, t, dur: 0.22, vol: 0.12 * p, lp: 420 });
    // vinyl-scratch zip
    this.noise(ctx, { t, dur: 0.15, vol: 0.28 * p, type: 'highpass', f0: 9500, f1: 1400, q: 0.6, verb: 0.3 });
    if (kind === 'slash') {
      this.ring(ctx, t + 0.005, 3100, 0.07 * p, 0.34, 0.5);
      this.noise(ctx, { t, dur: 0.1, vol: 0.2 * p, type: 'bandpass', f0: 5200, f1: 1800, q: 1.2 });
    } else {
      this.noise(ctx, { t, dur: 0.09, vol: 0.38 * p, type: 'bandpass', f0: 3200, f1: 700, q: 0.9, verb: 0.45 });
      this.tone(ctx, { f0: 4300, f1: 800, t: t + 0.02, dur: 0.16, vol: 0.06 * p, verb: 0.4 }); // ricochet ping
    }
  }

  public playParry(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('parry');
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.02, vol: 0.45, type: 'highpass', f0: 3500 });
    this.ring(ctx, t, 1750, 0.16, 0.7, 0.55);
    this.ring(ctx, t + 0.012, 2650, 0.09, 0.5, 0.45);
    this.tone(ctx, { f0: 140, f1: 50, t, dur: 0.18, vol: 0.4 });
    this.noise(ctx, { t: t + 0.02, dur: 0.22, vol: 0.18, type: 'highpass', f0: 6500, q: 0.7 }); // spark shower
  }

  public playGuardBreak(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('guard_break');
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { f0: 95, f1: 34, t, dur: 0.5, vol: 0.6, verb: 0.35 });
    this.noise(ctx, { t, dur: 0.3, vol: 0.4, type: 'bandpass', f0: 3600, f1: 800, q: 0.7, verb: 0.4 }); // glass / plate shatter
    for (let i = 0; i < 6; i++) this.ring(ctx, t + 0.02 + i * 0.035, rnd(1500, 4200), 0.04, 0.28, 0.45, rnd(-0.5, 0.5));
  }

  /** Low, drawn-out drop for the killing blow (pairs with the slow-motion finish). */
  public playFinisher(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('finisher');
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { f0: 90, f1: 24, t, dur: 1.1, vol: 0.55, attack: 0.01, verb: 0.5 });
    this.noise(ctx, { t, dur: 0.9, vol: 0.28, type: 'lowpass', f0: 1400, f1: 90, q: 0.8, verb: 0.4 });
    this.ring(ctx, t + 0.02, 1500, 0.06, 0.9, 0.7);
  }

  public playMiss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('miss');
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.18, vol: 0.14, type: 'bandpass', f0: 1100 * jit(0.1), f1: 320, q: 1, pan: rnd(-0.4, 0.4) });
    this.noise(ctx, { t: t + 0.04, dur: 0.1, vol: 0.05, type: 'highpass', f0: 5000, swell: 0.3 });
  }

  public playDodgeWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('dodge');
    const t = ctx.currentTime + 0.002;
    const dir = Math.random() < 0.5 ? 1 : -1;
    this.noise(ctx, { t, dur: 0.26, vol: 0.2, type: 'bandpass', f0: 1500, f1: 260, q: 0.9, swell: 0.22, pan: -0.5 * dir, panTo: 0.6 * dir });
    this.noise(ctx, { t, dur: 0.07, vol: 0.1, type: 'highpass', f0: 4200 }); // cloth flick
    this.tone(ctx, { f0: 110, f1: 60, t: t + 0.18, dur: 0.07, vol: 0.06 }); // landing scuff
  }

  // -----------------------------------------------------------------------------------------------------------------
  // feedback & stingers
  // -----------------------------------------------------------------------------------------------------------------
  public playBuff(positive = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use(positive ? 'buff' : 'debuff');
    const t = ctx.currentTime + 0.002;
    if (positive) {
      [659.25, 830.61, 987.77, 1318.51].forEach((f, i) => {
        const tt = t + i * 0.045;
        this.tone(ctx, { type: 'triangle', f0: f, t: tt, dur: 0.36, vol: 0.1 - i * 0.012, attack: 0.004, verb: 0.5 });
        this.tone(ctx, { f0: f * 2.005, t: tt, dur: 0.22, vol: 0.028, verb: 0.5 });
      });
      this.noise(ctx, { t, dur: 0.38, vol: 0.04, type: 'highpass', f0: 6500, swell: 0.5, verb: 0.4 });
    } else {
      this.tone(ctx, { type: 'sawtooth', f0: 330, f1: 150, t, dur: 0.32, vol: 0.07, lp: 1400, verb: 0.3 });
      this.tone(ctx, { type: 'sawtooth', f0: 350, f1: 158, t, dur: 0.32, vol: 0.05, lp: 1400, verb: 0.3 });
    }
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('victory');
    const t = ctx.currentTime + 0.002;
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      const tt = t + i * 0.11;
      const last = i === 3;
      this.tone(ctx, { type: 'sawtooth', f0: f, t: tt, dur: last ? 0.95 : 0.34, vol: 0.05, attack: 0.02, lp: 1800, verb: 0.4 });
      this.tone(ctx, { type: 'triangle', f0: f, t: tt, dur: last ? 0.95 : 0.34, vol: 0.09, attack: 0.012, verb: 0.4 });
      this.tone(ctx, { f0: f * 2, t: tt, dur: last ? 1.1 : 0.5, vol: 0.04, verb: 0.6 });
    });
    // final held chord
    [392, 493.88, 587.33].forEach((f) => this.tone(ctx, { type: 'triangle', f0: f * 0.5, t: t + 0.46, dur: 0.9, vol: 0.06, attack: 0.03, verb: 0.5 }));
    this.tone(ctx, { f0: 98, f1: 70, t: t + 0.44, dur: 0.6, vol: 0.2 });
  }

  public playMountSummon(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('mount');
    const t = ctx.currentTime + 0.002;
    // horn call
    this.tone(ctx, { type: 'sawtooth', f0: 293.66, t, dur: 0.22, vol: 0.07, attack: 0.025, lp: 1100, verb: 0.45 });
    this.tone(ctx, { type: 'sawtooth', f0: 440, t: t + 0.2, dur: 0.5, vol: 0.08, attack: 0.03, lp: 1300, verb: 0.55 });
    this.tone(ctx, { f0: 880, t: t + 0.2, dur: 0.5, vol: 0.02, verb: 0.55 });
    // hooves
    for (let i = 0; i < 3; i++) {
      const tt = t + 0.12 + i * 0.13;
      this.noise(ctx, { t: tt, dur: 0.04, vol: 0.12, type: 'bandpass', f0: 750, q: 1.8, pan: -0.2 });
      this.tone(ctx, { f0: 190, f1: 90, t: tt, dur: 0.05, vol: 0.12 });
    }
    // sparkle
    this.ring(ctx, t + 0.06, 1900, 0.03, 0.5, 0.6);
  }

  public playOverdriveUlt(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.use('overdrive');
    const t = ctx.currentTime + 0.002;
    // rising charge...
    this.noise(ctx, { t, dur: 0.6, vol: 0.34, type: 'bandpass', f0: 220, f1: 7000, q: 1.4, swell: 0.95, verb: 0.35 });
    this.tone(ctx, { type: 'sawtooth', f0: 110, f1: 440, t, dur: 0.55, vol: 0.06, lp: 1600, attack: 0.1 });
    // ...release
    const r = t + 0.55;
    this.tone(ctx, { f0: 62, f1: 26, t: r, dur: 0.9, vol: 0.65, verb: 0.45 });
    [196, 293.66, 392, 587.33, 783.99].forEach((f, idx) => {
      this.tone(ctx, { type: idx % 2 === 0 ? 'sawtooth' : 'triangle', f0: f * 0.85, f1: f * 1.25, t: r - 0.05, dur: 0.7, vol: 0.05, lp: 2400, verb: 0.5 });
    });
    this.noise(ctx, { t: r, dur: 0.5, vol: 0.22, type: 'highpass', f0: 5000, f1: 1200, verb: 0.5 });
    this.ring(ctx, r, 1400, 0.06, 0.9, 0.6);
  }

  // -----------------------------------------------------------------------------------------------------------------
  // Overdrive ultimates (cinematic one-shots)
  // -----------------------------------------------------------------------------------------------------------------
  /** the eye ignites: a heartbeat, a rising whine and an airy shimmer */
  public playUltEye(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.2;
    const t = ctx.currentTime + 0.002;
    this.duckAmbience(ctx, 0.25, 2.4);
    for (let i = 0; i < 2; i++) {
      const b = t + i * 0.34;
      this.tone(ctx, { f0: 74, f1: 38, t: b, dur: 0.3, vol: 0.55 - i * 0.12, verb: 0.3 });
      this.noise(ctx, { t: b, dur: 0.08, vol: 0.1, type: 'lowpass', f0: 380, f1: 120 });
    }
    this.tone(ctx, { type: 'sawtooth', f0: 220, f1: 1760, t: t + 0.1, dur: 1.2, vol: 0.05, lp: 2800, attack: 0.5, verb: 0.55 });
    this.tone(ctx, { f0: 1320, f1: 2640, t: t + 0.15, dur: 1.1, vol: 0.03, attack: 0.6, verb: 0.7 });
    this.noise(ctx, { t: t + 0.2, dur: 1.1, vol: 0.12, type: 'highpass', f0: 3000, f1: 9000, swell: 0.9, verb: 0.5 });
  }

  /** the eye catches fire: a sub drop with a bright shimmer on top */
  public playUltIgnite(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.7;
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { f0: 96, f1: 28, t, dur: 0.9, vol: 0.7, verb: 0.5 });
    this.noise(ctx, { t, dur: 0.5, vol: 0.2, type: 'highpass', f0: 6000, f1: 1500, verb: 0.6 });
    this.ring(ctx, t, 1750, 0.07, 1.2, 0.8);
    this.ring(ctx, t + 0.02, 2650, 0.04, 0.9, 0.8);
  }

  /** blade scraping out of the saya (steel on lacquered wood) */
  public playUnsheathe(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 3;
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.42, vol: 0.26, type: 'bandpass', f0: 2600, f1: 7800, q: 6, swell: 0.8, pan: -0.15, panTo: 0.2, verb: 0.3 });
    this.noise(ctx, { t, dur: 0.4, vol: 0.14, type: 'highpass', f0: 6000, f1: 9500, swell: 0.7, verb: 0.2 });
    this.ring(ctx, t + 0.34, 3100, 0.08, 0.9, 0.55);
    this.ring(ctx, t + 0.36, 4700, 0.05, 0.7, 0.6);
  }

  /** the blade slides home and the guard clicks against the mouth of the saya */
  public playSheathe(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 3;
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.3, vol: 0.15, type: 'bandpass', f0: 6500, f1: 2400, q: 5, verb: 0.2 });
    this.tone(ctx, { f0: 1700, f1: 900, t: t + 0.3, dur: 0.05, vol: 0.4, type: 'square', lp: 4000 });
    this.noise(ctx, { t: t + 0.3, dur: 0.05, vol: 0.28, type: 'bandpass', f0: 3800, q: 2 });
    this.ring(ctx, t + 0.3, 2300, 0.1, 1.1, 0.6);
    this.tone(ctx, { f0: 90, f1: 45, t: t + 0.3, dur: 0.25, vol: 0.4 });
  }

  /** the flash cut: air torn open, then a sharp crack */
  public playUltCut(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.5;
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.24, vol: 0.55, type: 'bandpass', f0: 900, f1: 9000, q: 1.2, swell: 0.55, pan: 0.2, panTo: -0.25, verb: 0.35 });
    this.tone(ctx, { type: 'sawtooth', f0: 1900, f1: 160, t, dur: 0.22, vol: 0.12, lp: 3500 });
    this.noise(ctx, { t: t + 0.14, dur: 0.18, vol: 0.5, type: 'highpass', f0: 2400, f1: 900, verb: 0.5 });
    this.tone(ctx, { f0: 120, f1: 36, t: t + 0.14, dur: 0.6, vol: 0.7, verb: 0.4 });
    this.ring(ctx, t + 0.14, 2000, 0.12, 1.1, 0.6);
  }

  /** heavy rifle: a flat crack, a long tail rolling over the land */
  public playSnipeShot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.6;
    const t = ctx.currentTime + 0.002;
    this.duckAmbience(ctx, 0.05, 1.6);
    this.noise(ctx, { t, dur: 0.05, vol: 0.9, type: 'highpass', f0: 1800, f1: 5000 });
    this.tone(ctx, { f0: 140, f1: 30, t, dur: 0.5, vol: 0.9, verb: 0.35 });
    this.noise(ctx, { t, dur: 0.9, vol: 0.4, type: 'lowpass', f0: 3000, f1: 160, verb: 0.9 });
    this.noise(ctx, { t: t + 0.12, dur: 1.6, vol: 0.18, type: 'bandpass', f0: 600, f1: 200, q: 0.6, verb: 1 });
    this.ring(ctx, t + 0.02, 1200, 0.06, 1.2, 0.8);
  }

  /** a bullet in slow motion: pressure wave, a descending whistle */
  public playBulletCam(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.5;
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { f0: 60, f1: 38, t, dur: 1.1, vol: 0.3, attack: 0.3, verb: 0.5 });
    this.noise(ctx, { t, dur: 1.0, vol: 0.18, type: 'bandpass', f0: 1400, f1: 380, q: 3.5, pan: -0.5, panTo: 0.5, verb: 0.5 });
    this.tone(ctx, { type: 'sine', f0: 3400, f1: 700, t, dur: 1.0, vol: 0.035, attack: 0.1, verb: 0.6 });
  }

  /** ground-breaking impact: a sub drop, rock crack, rolling debris */
  public playSlamBoom(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.2;
    const t = ctx.currentTime + 0.002;
    this.duckAmbience(ctx, 0.05, 2.2);
    this.tone(ctx, { f0: 90, f1: 22, t, dur: 1.5, vol: 1.0, verb: 0.5 });
    this.tone(ctx, { f0: 190, f1: 50, t, dur: 0.4, vol: 0.5 });
    this.noise(ctx, { t, dur: 0.18, vol: 0.8, type: 'lowpass', f0: 1800, f1: 200 });
    this.noise(ctx, { t: t + 0.04, dur: 1.4, vol: 0.4, type: 'bandpass', f0: 520, f1: 120, q: 0.7, verb: 0.8 });
    for (let i = 0; i < 7; i++) {
      this.noise(ctx, { t: t + 0.25 + Math.random() * 0.8, dur: 0.05, vol: 0.12, type: 'bandpass', f0: 900 + Math.random() * 900, q: 3, pan: Math.random() * 1.6 - 0.8 });
    }
    this.ring(ctx, t, 520, 0.12, 1.0, 0.6);
  }

  // -----------------------------------------------------------------------------------------------------------------
  // the big things: each monster / Sovereign has its own voice (core/RoarVoices)
  // -----------------------------------------------------------------------------------------------------------------
  private readonly gritCurves = new Map<number, Float32Array>();

  private gritCurve(amount: number): Float32Array {
    const key = Math.round(amount * 20);
    let c = this.gritCurves.get(key);
    if (!c) {
      const a = 2 + (key / 20) * 38;
      c = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        c[i] = ((1 + a) * x) / (1 + a * Math.abs(x));
      }
      this.gritCurves.set(key, c);
    }
    return c;
  }

  /** one voice: detuned saws on a pitch contour -> growl -> breath -> two moving formants -> grit -> envelope (+ sub, + extras) */
  private voice(ctx: Ctx, t0: number, v: Voice, k: number, pan = 0, ts = 1): void {
    const t = t0 + (v.at ?? 0) * ts;
    const dur = v.dur * ts;
    const end = t + dur;
    const vol = v.vol * k * this.lv * VOICE_TRIM;
    const [c0, c1, c2] = v.contour;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + v.attack * Math.max(0.5, ts));
    env.gain.setValueAtTime(vol * 0.9, t + dur * 0.55);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * 0.02), end);
    env.gain.linearRampToValueAtTime(0, end + 0.03);

    // carrier
    const sum = ctx.createGain();
    for (let i = 0; i < v.layers; i++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = (i - (v.layers - 1) / 2) * v.spread;
      o.frequency.setValueAtTime(v.f0 * c0, t);
      o.frequency.exponentialRampToValueAtTime(v.f0 * c1, t + dur * 0.28);
      o.frequency.exponentialRampToValueAtTime(Math.max(10, v.f0 * c2), end);
      if (v.vib) {
        const l = ctx.createOscillator();
        l.frequency.value = v.vib[0] * (1 + i * 0.07);
        const lg = ctx.createGain();
        lg.gain.value = v.f0 * v.vib[1];
        l.connect(lg);
        lg.connect(o.frequency);
        l.start(t);
        l.stop(end + 0.05);
      }
      o.connect(sum);
      o.start(t);
      o.stop(end + 0.05);
    }
    // growl: the amplitude is shaken at a rattle rate
    let src: AudioNode = sum;
    if (v.growl) {
      const gr = ctx.createGain();
      gr.gain.value = 1 - v.growl[1] * 0.5;
      const l = ctx.createOscillator();
      l.type = 'sawtooth';
      l.frequency.value = v.growl[0];
      const lg = ctx.createGain();
      lg.gain.value = v.growl[1] * 0.5;
      l.connect(lg);
      lg.connect(gr.gain);
      l.start(t);
      l.stop(end + 0.05);
      sum.connect(gr);
      src = gr;
    }
    const mouth = ctx.createGain();
    src.connect(mouth);
    // breath
    if (v.breath > 0) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      n.loop = true;
      const bf = ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.Q.value = 0.7;
      const [b0, b1] = v.breathF ?? [400, 1800];
      bf.frequency.setValueAtTime(b0, t);
      bf.frequency.linearRampToValueAtTime(b1, t + dur * 0.3);
      bf.frequency.linearRampToValueAtTime(b0, end);
      const ng = ctx.createGain();
      ng.gain.value = v.breath * 1.2;
      n.connect(bf);
      bf.connect(ng);
      ng.connect(mouth);
      n.start(t);
      n.stop(end + 0.05);
    }
    // the mouth: two formants that open toward the peak, plus a little of the raw buzz
    const mix = ctx.createGain();
    const bank: [[number, number], number][] = [[v.f1, 1], [v.f2, 0.7]];
    for (const [fr, gain] of bank) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = v.q;
      bp.frequency.setValueAtTime(fr[0], t);
      bp.frequency.linearRampToValueAtTime(fr[1], t + dur * 0.3);
      bp.frequency.linearRampToValueAtTime(fr[0] * 0.92, end);
      const g = ctx.createGain();
      g.gain.value = gain * 2.4;
      mouth.connect(bp);
      bp.connect(g);
      g.connect(mix);
    }
    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = Math.max(300, v.f1[1] * 1.2);
    const bg = ctx.createGain();
    bg.gain.value = 0.4;
    mouth.connect(body);
    body.connect(bg);
    bg.connect(mix);
    const pre = ctx.createGain();
    pre.gain.value = 1.4 + v.grit * 3.2;
    mix.connect(pre);
    const ws = ctx.createWaveShaper();
    ws.curve = this.gritCurve(v.grit) as Float32Array<ArrayBuffer>;
    pre.connect(ws);
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = Math.min(9000, v.f2[1] * 2.2);
    ws.connect(dark);
    dark.connect(env);
    // sub-octave weight goes straight to the envelope (the shaper would fuzz it)
    if (v.sub > 0) {
      const so = ctx.createOscillator();
      const sf = Math.max(30, v.f0 * 0.5);
      so.frequency.setValueAtTime(sf * c0, t);
      so.frequency.exponentialRampToValueAtTime(sf * c1, t + dur * 0.28);
      so.frequency.exponentialRampToValueAtTime(Math.max(20, sf * c2), end);
      const sg = ctx.createGain();
      sg.gain.value = v.sub * 0.55;
      so.connect(sg);
      sg.connect(env);
      so.start(t);
      so.stop(end + 0.05);
    }
    this.route(ctx, env, pan, 0.5);

    switch (v.extra) {
      case 'clicks': {
        const hi = v.f0 > 150;
        for (let i = 0; i < 16; i++) {
          const tt = t + 0.08 + i * (hi ? 0.062 : 0.085) + Math.random() * 0.02;
          if (tt > end) break;
          this.noise(ctx, { t: tt, dur: 0.022, vol: 0.22 * k, type: 'bandpass', f0: (hi ? 3200 : 1900) * jit(0.2), q: 5, pan: rnd(-0.5, 0.5) });
        }
        break;
      }
      case 'screech':
        this.tone(ctx, { type: 'sawtooth', f0: v.f0 * 3.1, f1: v.f0 * 4.6, t: t + 0.04, dur: dur * 0.8, vol: 0.05 * k, lp: 7000, attack: 0.06, verb: 0.5, pan });
        this.tone(ctx, { f0: v.f0 * 6.2, f1: v.f0 * 8.6, t: t + 0.06, dur: dur * 0.6, vol: 0.02 * k, attack: 0.08, verb: 0.5 });
        break;
      case 'bubbles':
        for (let i = 0; i < 9; i++) {
          const f = rnd(180, 460);
          this.tone(ctx, { f0: f, f1: f * rnd(1.5, 2.2), t: t + 0.1 + Math.random() * dur * 0.85, dur: rnd(0.05, 0.11), vol: 0.07 * k, attack: 0.004, lp: 1400, pan: rnd(-0.4, 0.4), verb: 0.3 });
        }
        break;
      case 'creak':
        for (let i = 0; i < 3; i++) this.noise(ctx, { t: t + 0.15 + i * 0.5, dur: 0.42, vol: 0.12 * k, type: 'bandpass', f0: 520 + i * 90, f1: 960 + i * 120, q: 14, swell: 0.5, verb: 0.3 });
        break;
      case 'hiss':
        this.noise(ctx, { t, dur: dur * 0.95, vol: 0.07 * k, type: 'bandpass', f0: 2400, f1: 3600, q: 0.6, swell: 0.4, verb: 0.5 });
        break;
      case 'inhale':
        this.noise(ctx, { t: t0, dur: 0.55, vol: 0.25 * k, type: 'bandpass', f0: 300, f1: 2400, q: 0.8, swell: 0.92, verb: 0.4 });
        break;
      case 'grind':
        this.noise(ctx, { t, dur, vol: 0.2 * k, type: 'lowpass', f0: 700, f1: 220, q: 5, swell: 0.3, verb: 0.4 });
        this.noise(ctx, { t: t + 0.1, dur: dur * 0.8, vol: 0.1 * k, type: 'bandpass', f0: 150, f1: 90, q: 8, swell: 0.35 });
        break;
      case 'crackle':
        for (let i = 0; i < 18; i++) this.noise(ctx, { t: t + Math.random() * dur, dur: 0.012 + Math.random() * 0.02, vol: 0.12 * k, type: 'highpass', f0: 2500 + Math.random() * 3000, pan: rnd(-0.6, 0.6) });
        break;
      default:
        break;
    }
  }

  /** Short species-specific voices for normal wild and hostile creatures.
   * Synthesized on the existing SFX bus, so mute, volume and audio unlock all apply. */
  public playCreatureCall(kind = 'wolf', k = 1): void {
    const ctx=this.ensureContext(); if(!ctx)return;
    this.lv=1; const t=ctx.currentTime+.005, vol=Math.max(0,Math.min(1,k));
    if (['Spider','Snake'].includes(kind)) {
      this.noise(ctx,{t,dur:.38,vol:.15*vol,type:'bandpass',f0:kind==='Spider'?3200:1900,f1:kind==='Spider'?1800:3100,q:1.6,swell:.4});
      if(kind==='Spider') for(let i=0;i<4;i++) this.tone(ctx,{t:t+i*.055,dur:.025,type:'square',f0:950+i*180,f1:500,vol:.025*vol});
    } else if (['Wasp','Armabee'].includes(kind)) {
      this.tone(ctx,{t,dur:.35,type:'sawtooth',f0:165,f1:245,vol:.055*vol,lp:1300,attack:.04});
      this.tone(ctx,{t:t+.05,dur:.25,type:'sine',f0:590,f1:720,vol:.035*vol,attack:.03});
    } else if (['Frog','Glub','Squidle'].includes(kind)) {
      this.tone(ctx,{t,dur:.22,type:'triangle',f0:260,f1:115,vol:.12*vol,attack:.015});
      this.tone(ctx,{t:t+.16,dur:.16,type:'sine',f0:190,f1:320,vol:.07*vol});
    } else if (['Ghost','Hywirl','Goleling'].includes(kind)) {
      this.tone(ctx,{t,dur:.42,type:'sine',f0:390,f1:620,vol:.10*vol,attack:.08,verb:.4});
      this.tone(ctx,{t:t+.08,dur:.3,type:'sine',f0:780,f1:940,vol:.035*vol,attack:.08,verb:.4});
    } else {
      this.tone(ctx,{t,dur:.28,type:'triangle',f0:kind==='Rat'?540:310,f1:kind==='Rat'?780:180,vol:.09*vol,attack:.02});
      this.noise(ctx,{t:t+.02,dur:.22,vol:.025*vol,type:'bandpass',f0:1400,q:1});
    }
  }

  /** an island monster's roar in its own voice; `k` 0..1 is how loud / close it is */
  public playMonsterRoar(k = 1, id = 'oni', short = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.5 + k;
    const sample = ['drake', 'wyrm', 'wyvern'].includes(id) ? 'dragon' : ['oni', 'gearbark', 'voidmaw'].includes(id) ? 'deep' : 'beast';
    if (this.recordedRoar(ctx, sample, k, short)) return;
    const t = ctx.currentTime + 0.002;
    const kk = 0.35 + 0.65 * k;
    for (const v of MONSTER_VOICES[id] ?? MONSTER_VOICES.oni) this.voice(ctx, t, v, kk * (short ? 0.8 : 1), v.at ? (v.at > 0.3 ? 0.18 : -0.18) : 0, short ? 0.55 : 1);
  }

  /** a Sovereign's battle cry (creature kind, or 'human' for the armoured ones) */
  public playBossRoar(kind = 'human', k = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.4 + k;
    if (kind !== 'human' && this.recordedRoar(ctx, 'deep', k, false)) return;
    const t = ctx.currentTime + 0.002;
    for (const v of BOSS_VOICES[kind] ?? BOSS_VOICES.human) this.voice(ctx, t, v, 0.4 + 0.6 * k);
  }

  /** a colossal footfall: a thud you feel in the chest, with the texture of its own feet */
  public playMonsterStep(k = 1, id = ''): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const s = STEP_VOICES[id] ?? { f: 64, dur: 0.42, vol: 0.5 };
    this.lv = 1.2 + k;
    const t = ctx.currentTime + 0.002;
    const j = jit(0.07);
    this.tone(ctx, { f0: s.f * j, f1: s.f * 0.4, t, dur: s.dur, vol: s.vol * k, verb: 0.25 });
    this.noise(ctx, { t, dur: 0.14, vol: 0.28 * k, type: 'lowpass', f0: 760, f1: 110 });
    this.noise(ctx, { t: t + 0.03, dur: 0.3, vol: 0.1 * k, type: 'bandpass', f0: 300, f1: 90, q: 0.8, verb: 0.4 });
    if (s.slap) this.noise(ctx, { t: t + 0.01, dur: 0.16, vol: 0.2 * k, type: 'bandpass', f0: 650 * j, f1: 260, q: 1.4, swell: 0.2 });
    if (s.tick) for (let i = 0; i < s.tick[1]; i++) this.noise(ctx, { t: t + 0.02 + i * 0.045, dur: 0.02, vol: 0.2 * k, type: 'bandpass', f0: s.tick[0] * jit(0.15), q: 4, pan: rnd(-0.3, 0.3) });
    if (s.clank) this.ring(ctx, t + 0.005, s.clank * j, 0.05 * k, 0.28, 0.25);
  }

  /** cannon charge: an energy whine that climbs and tightens */
  public playCannonCharge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.5;
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { type: 'sawtooth', f0: 70, f1: 880, t, dur: 1.0, vol: 0.08, lp: 2200, attack: 0.5, verb: 0.3 });
    this.tone(ctx, { f0: 520, f1: 3200, t, dur: 1.0, vol: 0.04, attack: 0.5, verb: 0.5 });
    this.noise(ctx, { t, dur: 1.0, vol: 0.2, type: 'bandpass', f0: 300, f1: 6000, q: 2, swell: 0.97, verb: 0.3 });
  }

  /** cannon / blunderbuss blast: a thump you feel in the chest */
  public playCannonBlast(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.4;
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { f0: 120, f1: 24, t, dur: 0.9, vol: 1.0, verb: 0.5 });
    this.noise(ctx, { t, dur: 0.5, vol: 0.7, type: 'lowpass', f0: 4200, f1: 180, verb: 0.6 });
    this.noise(ctx, { t, dur: 0.12, vol: 0.5, type: 'highpass', f0: 1500, f1: 6000 });
    this.tone(ctx, { type: 'sawtooth', f0: 900, f1: 90, t, dur: 0.4, vol: 0.12, lp: 2600 });
    this.ring(ctx, t, 900, 0.08, 1.0, 0.7);
  }

  /** the reaper's wail */
  public playReap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.6;
    const t = ctx.currentTime + 0.002;
    this.tone(ctx, { type: 'triangle', f0: 540, f1: 180, t, dur: 1.6, vol: 0.07, attack: 0.2, lp: 1800, verb: 0.9 });
    this.tone(ctx, { type: 'triangle', f0: 810, f1: 240, t: t + 0.1, dur: 1.4, vol: 0.05, attack: 0.25, lp: 1800, verb: 0.9, detune: 14 });
    this.noise(ctx, { t, dur: 1.4, vol: 0.2, type: 'bandpass', f0: 900, f1: 260, q: 1.4, swell: 0.3, pan: -0.4, panTo: 0.4, verb: 0.8 });
    this.tone(ctx, { f0: 55, f1: 30, t, dur: 1.2, vol: 0.45, verb: 0.5 });
  }

  /** a rising whirlwind */
  public playWhirl(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 2.2;
    const t = ctx.currentTime + 0.002;
    for (let i = 0; i < 5; i++) {
      this.noise(ctx, { t: t + i * 0.26, dur: 0.34, vol: 0.22 + i * 0.05, type: 'bandpass', f0: 500 + i * 220, f1: 2000 + i * 500, q: 1.1, swell: 0.5, pan: -0.5, panTo: 0.5, verb: 0.4 });
    }
    this.tone(ctx, { type: 'sawtooth', f0: 90, f1: 330, t, dur: 1.4, vol: 0.05, lp: 1400, attack: 0.5 });
  }

  /** a holy swell and a thunderclap */
  public playVerdict(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 1.8;
    const t = ctx.currentTime + 0.002;
    [261.63, 329.63, 392, 523.25, 659.25].forEach((f, i) => {
      this.tone(ctx, { type: 'triangle', f0: f, t: t + i * 0.04, dur: 1.5, vol: 0.05, attack: 0.5, lp: 3000, verb: 0.8, detune: i % 2 ? 7 : -7 });
    });
    this.noise(ctx, { t, dur: 1.0, vol: 0.2, type: 'highpass', f0: 2500, f1: 8000, swell: 0.95, verb: 0.6 });
    const b = t + 1.0;
    this.noise(ctx, { t: b, dur: 0.12, vol: 0.9, type: 'highpass', f0: 2000, f1: 700 });
    this.noise(ctx, { t: b, dur: 1.6, vol: 0.5, type: 'lowpass', f0: 2200, f1: 90, verb: 0.9 });
    this.tone(ctx, { f0: 80, f1: 26, t: b, dur: 1.4, vol: 0.9, verb: 0.5 });
    this.ring(ctx, b, 1100, 0.1, 1.4, 0.8);
  }

  /** a tick of the ultimate's rhythm (flurry cuts, fan-fire pulses) */
  public playUltTick(pitch = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.lv = 3;
    const t = ctx.currentTime + 0.002;
    this.noise(ctx, { t, dur: 0.07, vol: 0.28, type: 'bandpass', f0: 3600 * pitch, f1: 1400 * pitch, q: 1.6, pan: Math.random() * 1.2 - 0.6 });
    this.tone(ctx, { f0: 220 * pitch, f1: 80, t, dur: 0.09, vol: 0.3 });
  }
}
