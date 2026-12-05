// The start screen: a small card (Hero / Colour / Style tabs, a dice, a reset, Continue and Begin) beside the character stage, where
// the hero you will play stands on a lit dais and can be turned, zoomed and made to pose. Everything is a picture or a swatch; the
// live 3D hero (through `preview`) answers every tap. The card also picks up the hero's glow colour.
import { CLASS_ORDER, GLOW_SWATCHES, HERO_CLASSES, classDef } from '../data/classes';
import { ARMOR_TONES, CAPE_STYLES, CAPE_TONES, DEFAULT_LOOK, EYE_TONES, HELM_NAMES, HERO_NAMES, SKIN_TONES, TRIM_TONES, glowSafe, randomLook, sanitizeLook } from '../data/heroLook';
import type { HeroLook } from '../data/heroLook';
import { cloneWeapon } from '../data/weapons';
import type { HeroClassId } from '../core/types';
import { glyph } from './glyphs';
import { iconImg, weaponIcon } from './icons/ItemIcons';
import { SaveSystem } from '../systems/SaveSystem';

export interface CreatorState {
  cls: HeroClassId;
  name: string;
  coat: number;
  glow: number;
  look: HeroLook;
  /** the starter weapon in hand */
  weapon: string;
}

/** what the card asks of the 3D stage (HeroStage implements it) */
export interface StageControl {
  spin(dir: -1 | 1): void;
  zoomBy(f: number): void;
  toggleAuto(): boolean;
  readonly autoOn: boolean;
  resetView(): void;
  bindInput(el: HTMLElement): void;
  setZone(el: HTMLElement | null, plate?: HTMLElement | null, bar?: HTMLElement | null): void;
}

export type StagePose = 'strike' | 'ult' | 'guard' | 'cheer';

export interface CreatorHooks {
  preview(s: CreatorState): void;
  begin(s: CreatorState): void;
  cont(): void;
  back(): void;
  pose(kind: StagePose): void;
  voice(rate: number): void;
  stage?: StageControl;
}

const KEY = 'ci_creator_v1';
const hex = (n: number): string => '#' + (n & 0xffffff).toString(16).padStart(6, '0');

function hslToHex(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const c = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return (c(f(0)) << 16) | (c(f(8)) << 8) | c(f(4));
}

function hexToHsl(n: number): { h: number; s: number; l: number } {
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d < 1e-6) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h: h / 360, s, l };
}

const defaults = (cls: HeroClassId): CreatorState => {
  const d = classDef(cls);
  return { cls, name: HERO_NAMES[0], coat: d.swatches[0], glow: d.glow, look: { ...DEFAULT_LOOK }, weapon: d.equip };
};

/** Wrap around the available classes in either direction. */
export function adjacentClass(current: HeroClassId, direction: -1 | 1): HeroClassId {
  const index = Math.max(0, CLASS_ORDER.indexOf(current));
  return CLASS_ORDER[(index + direction + CLASS_ORDER.length) % CLASS_ORDER.length];
}

export class CreatorPanel {
  public state: CreatorState;
  private readonly card: HTMLElement;
  private readonly zone: HTMLElement;
  private tab: 'hero' | 'color' | 'style' = 'hero';
  private open: 'coat' | 'glow' | null = null;

  constructor(private readonly root: HTMLElement, private readonly hooks: CreatorHooks) {
    this.state = this.restore();
    root.innerHTML = this.template();
    this.card = root.querySelector('.cr-card') as HTMLElement;
    this.zone = root.querySelector('#stage-zone') as HTMLElement;
    this.wire();
    this.paintAll();
    this.sync();
  }

  // ====================================================================================================================
  // remembered choices
  // ====================================================================================================================
  private restore(): CreatorState {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<CreatorState> | null;
      if (raw && raw.cls && CLASS_ORDER.includes(raw.cls)) {
        const d = defaults(raw.cls);
        const num = (v: unknown, f: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 0xffffff ? v : f);
        return {
          cls: raw.cls,
          name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 22) : d.name,
          coat: num(raw.coat, d.coat),
          glow: num(raw.glow, d.glow),
          look: sanitizeLook(raw.look),
          weapon: classDef(raw.cls).starters.includes(String(raw.weapon)) ? String(raw.weapon) : d.weapon,
        };
      }
    } catch {
      /* no storage / bad json: start fresh */
    }
    return defaults('samurai');
  }

  private remember(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* storage unavailable */
    }
  }

  // ====================================================================================================================
  // markup
  // ====================================================================================================================
  private template(): string {
    const tab = (id: string, g: string, label: string, on = false): string =>
      `<button type="button" class="cr-tab${on ? ' active' : ''}" data-tab="${id}" role="tab" title="${label}">${glyph(g, 17)}<b>${label}</b></button>`;
    const tiles = CLASS_ORDER.map((c) => {
      const d = HERO_CLASSES[c];
      const [r, g, b] = [(d.glow >> 16) & 255, (d.glow >> 8) & 255, d.glow & 255];
      return `<button type="button" class="cls-tile" data-cls="${c}" role="radio" title="${d.name}: ${d.tag}" style="--c:${hex(d.glow)};--g1:rgba(${r},${g},${b},.62);--g2:rgba(${r},${g},${b},.26)"><span class="cls-emblem">${glyph('cls_' + c, 34)}</span><span class="cls-copy"><small>CHOOSE YOUR CLASS</small><b>${d.name}</b><span>${d.tag}</span><em>${d.blurb}</em></span></button>`;
    }).join('');
    const dots = CLASS_ORDER.map((c) => `<button type="button" class="cls-dot" data-class-dot="${c}" aria-label="Select ${HERO_CLASSES[c].name}" title="${HERO_CLASSES[c].name}"></button>`).join('');
    const ic = (id: string, g: string, title: string): string => `<button type="button" class="sb-btn" id="${id}" title="${title}">${glyph(g, 20)}</button>`;
    return `
      <div class="brass-card cr-card">
        <div class="cr-heading"><button id="btn-creator-back" class="cr-back" type="button" aria-label="Back to home">${glyph('chev_l', 14)}<span>Home</span></button><h1 class="game-title"><svg class="brand-mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2 32 7v11c0 9-5 15-12 20C13 33 8 27 8 18V7z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M20 7v22m-5-7h10m-8 3 3 5 3-5M16 13l4-5 4 5-4 3zM11 9l4 2M29 9l-4 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg><span>Chronicles of <strong>Iron &amp; Aether</strong></span></h1></div>
        <div class="game-subtitle" id="cls-sub"></div>
        <div class="ornate-divider"></div>
        <nav class="cr-tabs" role="tablist">${tab('hero', 'cls_samurai', 'Hero', true)}${tab('color', 'palette', 'Colour')}${tab('style', 'hat', 'Style')}</nav>
        <div class="cr-panes">
          <section class="cr-pane active" data-pane="hero">
            <div class="class-carousel" aria-label="Choose a class">
              <div class="class-carousel-row">
                <button type="button" class="cls-arrow" id="class-prev" aria-label="Previous class">${glyph('chev_l', 18)}</button>
                <div id="class-picker" role="radiogroup" aria-label="Class">${tiles}</div>
                <button type="button" class="cls-arrow" id="class-next" aria-label="Next class">${glyph('chev_r', 18)}</button>
              </div>
              <div class="class-carousel-footer"><div class="cls-dots" aria-label="Choose class directly">${dots}</div><span id="class-count" aria-live="polite"></span></div>
            </div>
            <div id="cls-wield"></div>
            <div class="cr-row">
              <label>Name</label>
              <div class="cr-name"><input id="cust-name" class="text-input" type="text" maxlength="22" autocomplete="off" spellcheck="false" /><button type="button" class="cr-ic sm" id="btn-name-dice" title="Random name">${glyph('dice', 18)}</button></div>
            </div>
          </section>
          <section class="cr-pane" data-pane="color">
            <div class="cr-row"><label>${glyph('hat', 13)}Cloth</label><div class="cr-sws" id="coat-swatches"></div><div class="cr-hsl" data-for="coat"></div></div>
            <div class="cr-row"><label>${glyph('flash', 13)}Glow</label><div class="cr-sws" id="hair-swatches"></div><div class="cr-hsl" data-for="glow"></div></div>
            <div class="cr-row"><label>${glyph('armor', 13)}Armour</label><div class="cr-sws" id="armor-swatches"></div></div>
            <div class="cr-row"><label>${glyph('eye', 13)}Eyes</label><div class="cr-sws" id="eye-swatches"></div></div>
            <div class="cr-row"><label>${glyph('armor', 13)}Metal trim</label><div class="cr-sws" id="trim-swatches"></div></div>
            <div class="cr-row"><label>${glyph('person', 13)}Skin <small>(visible faces)</small></label><div class="cr-sws" id="skin-swatches"></div></div>
            <div class="cr-row"><label>${glyph('cloak', 13)}Cloak dye</label><div class="cr-sws" id="cape-swatches"></div></div>
          </section>
          <section class="cr-pane" data-pane="style">
            <div class="cr-row"><label>${glyph('hat', 13)}Helm</label><div class="cr-opts" id="helm-opts"></div></div>
            <div class="cr-grid2">
              <div class="cr-row"><label>${glyph('person', 13)}Build</label><div class="cr-opts" id="height-opts"></div></div>
              <div class="cr-row"><label>${glyph('sound', 13)}Voice</label><div class="cr-opts" id="voice-opts"></div></div>
            </div>
            <div class="cr-row"><label>${glyph('cloak', 13)}Cloak length</label><div class="cr-opts" id="cape-style-opts"></div></div>
            <div class="cr-row cr-inline"><label>${glyph('cloak', 13)}Cloak</label><button type="button" class="cr-switch" id="cloak-switch" role="switch" aria-checked="true"><i></i></button></div>
          </section>
        </div>
        <div class="cr-actions">
          <button type="button" class="cr-ic" id="btn-roll" title="Random look">${glyph('dice', 20)}</button>
          <button type="button" class="cr-ic" id="btn-reset" title="Reset look">${glyph('undo', 20)}</button>
          <button id="btn-continue-save" class="btn hidden">Continue</button>
          <button id="btn-begin-adventure" class="btn btn-primary">Begin</button>
        </div>
      </div>
      <div id="stage-zone">
        <div id="stage-hit"></div>
        <div id="hero-plate"><div class="hp-name"></div><div class="hp-meta"></div></div>
        <div id="stage-hint">Drag to turn</div>
        <div id="stage-bar">
          <div class="sb-group">${ic('pose-strike', 'sword', 'Strike')}${ic('pose-ult', 'bolt', 'Ultimate')}${ic('pose-guard', 'shield', 'Guard')}${ic('pose-cheer', 'star', 'Flourish')}</div>
          <i class="sb-sep"></i>
          <div class="sb-group">${ic('view-left', 'chev_l', 'Turn left')}${ic('view-auto', 'turn', 'Auto turn')}${ic('view-right', 'chev_r', 'Turn right')}</div>
          <i class="sb-sep"></i>
          <div class="sb-group">${ic('view-out', 'minus', 'Zoom out')}${ic('view-in', 'plus', 'Zoom in')}${ic('view-reset', 'target', 'Reset view')}</div>
        </div>
      </div>`;
  }

  // ====================================================================================================================
  // painting
  // ====================================================================================================================
  private q<T extends HTMLElement>(sel: string): T {
    return this.root.querySelector(sel) as T;
  }

  private paintAll(): void {
    this.paintClass();
    this.paintWeapons();
    this.paintColours();
    this.paintStyle();
    this.paintTheme();
    this.paintPlate();
  }

  /** the card and the stage controls take the hero's glow colour */
  private paintTheme(): void {
    const g = this.state.glow;
    const [r, gg, b] = [(g >> 16) & 255, (g >> 8) & 255, g & 255];
    this.root.style.setProperty('--acc', hex(g));
    this.root.style.setProperty('--acc-a', `rgba(${r},${gg},${b},.34)`);
    this.root.style.setProperty('--acc-b', `rgba(${r},${gg},${b},.14)`);
    const sub = this.root.querySelector<HTMLElement>('#cls-sub');
    if (sub) sub.style.color = hex(g);
  }

  private paintClass(): void {
    const d = classDef(this.state.cls);
    this.root.querySelectorAll<HTMLButtonElement>('#class-picker .cls-tile').forEach((t) => {
      const on = t.dataset.cls === this.state.cls;
      t.classList.toggle('active', on);
      t.hidden = !on;
      t.tabIndex = on ? 0 : -1;
      t.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    this.root.querySelectorAll<HTMLButtonElement>('.cls-dot').forEach(dot => {
      const on = dot.dataset.classDot === this.state.cls;
      dot.classList.toggle('active', on);
      if (on) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current');
    });
    this.q('#class-count').textContent = `${String(CLASS_ORDER.indexOf(this.state.cls) + 1).padStart(2, '0')} / ${String(CLASS_ORDER.length).padStart(2, '0')}`;
    const sub = this.q('#cls-sub');
    sub.textContent = d.tag;
    const first = this.q<HTMLInputElement>('#cust-name');
    if (document.activeElement !== first) first.value = this.state.name;
    // the tab icon follows the class
    const t = this.root.querySelector('.cr-tab[data-tab="hero"]');
    if (t) t.innerHTML = `${glyph('cls_' + this.state.cls, 17)}<b>Hero</b>`;
  }

  private paintWeapons(): void {
    const d = classDef(this.state.cls);
    const box = this.q('#cls-wield');
    box.innerHTML = d.starters
      .map((id) => {
        const w = cloneWeapon(id, 0);
        return `<button type="button" class="wf${id === this.state.weapon ? ' on' : ''}" data-w="${id}" title="${w.name}">${iconImg(weaponIcon(w), 'wi')}</button>`;
      })
      .join('');
  }

  private paintColours(): void {
    const s = this.state;
    const cls = classDef(s.cls);
    const sw = (k: string, i: number | string, color: string, on: boolean, extra = ''): string =>
      `<button type="button" class="cr-sw ${extra}${on ? ' on' : ''}" data-k="${k}" data-i="${i}" style="background:${color};--sg:${color}"></button>`;
    const custom = (k: 'coat' | 'glow', on: boolean, col: number): string =>
      `<button type="button" class="cr-sw custom${on ? ' on' : ''}" data-k="${k}" data-i="custom" title="Any colour" style="--cc:${hex(col)}"></button>`;
    const inCoat = cls.swatches.includes(s.coat);
    this.q('#coat-swatches').innerHTML = cls.swatches.map((c) => sw('coat', c, hex(c), c === s.coat)).join('') + custom('coat', !inCoat, s.coat);
    const inGlow = GLOW_SWATCHES.includes(s.glow);
    this.q('#hair-swatches').innerHTML = GLOW_SWATCHES.map((c) => sw('glow', c, hex(c), c === s.glow, 'round glow')).join('') + custom('glow', !inGlow, s.glow);
    this.q('#armor-swatches').innerHTML = ARMOR_TONES.map((a, i) => `<button type="button" class="cr-sw${i === s.look.armor ? ' on' : ''}" data-k="armor" data-i="${i}" title="${a.name}" style="background:${hex(a.color)}"></button>`).join('');
    const choices = (key: string, values: {name:string; color:number|null}[], selected: number): string => values.map((v,i) =>
      `<button type="button" class="cr-sw${selected===i?' on':''}${v.color===null?' match':''}" data-k="${key}" data-i="${i}" title="${v.name}" aria-label="${v.name}" style="background:${hex(v.color ?? 0x777180)}"></button>`).join('');
    this.q('#trim-swatches').innerHTML = choices('trim', TRIM_TONES, s.look.trim);
    this.q('#skin-swatches').innerHTML = choices('skin', SKIN_TONES, s.look.skin);
    this.q('#cape-swatches').innerHTML = choices('capeColor', CAPE_TONES, s.look.capeColor);
    this.q('#eye-swatches').innerHTML = EYE_TONES.map((e, i) => {
      const c = e.color === null ? hex(s.glow) : hex(e.color);
      return `<button type="button" class="cr-sw round glow${i === s.look.eyes ? ' on' : ''}${e.color === null ? ' match' : ''}" data-k="eyes" data-i="${i}" title="${e.name}" style="background:${c};--sg:${c}"></button>`;
    }).join('');
  }

  private paintStyle(): void {
    const s = this.state;
    const names = HELM_NAMES[s.cls];
    const opt = (k: string, i: number, g: string, label: string, on: boolean, size = 26): string =>
      `<button type="button" class="cr-opt${on ? ' on' : ''}" data-k="${k}" data-i="${i}" title="${label}">${glyph(g, size)}<b>${label}</b></button>`;
    this.q('#helm-opts').innerHTML = ['style_full', 'style_alt', 'style_bare'].map((g, i) => opt('helm', i, g, names[i], i === s.look.helm)).join('');
    this.q('#height-opts').innerHTML = [['S', 18], ['M', 22], ['L', 27]].map(([l, z], i) => opt('height', i, 'person', String(l), i === s.look.height, Number(z))).join('');
    this.q('#voice-opts').innerHTML = [['Low', 18], ['Mid', 22], ['High', 27]].map(([l, z], i) => opt('voice', i, 'sound', String(l), i === s.look.voice, Number(z))).join('');
    this.q('#cape-style-opts').innerHTML = CAPE_STYLES.map((label,i) => opt('capeStyle',i,'cloak',label,i===s.look.capeStyle,22)).join('');
    const sw = this.q('#cloak-switch');
    sw.classList.toggle('on', s.look.cloak);
    sw.setAttribute('aria-checked', s.look.cloak ? 'true' : 'false');
  }

  private paintPlate(): void {
    const s = this.state;
    const d = classDef(s.cls);
    this.q('#hero-plate .hp-name').textContent = s.name.trim() || HERO_NAMES[0];
    const w = cloneWeapon(s.weapon, 0);
    this.q('#hero-plate .hp-meta').innerHTML = `<span class="hp-chip">${glyph('cls_' + s.cls, 18)}${d.name}</span><span class="hp-chip">${iconImg(weaponIcon(w), 'wi')}${w.name}</span>`;
  }

  /** the swatch under a custom-colour popover: hue + brightness */
  private paintHsl(which: 'coat' | 'glow'): void {
    const box = this.root.querySelector<HTMLElement>(`.cr-hsl[data-for="${which}"]`)!;
    const c = which === 'coat' ? this.state.coat : this.state.glow;
    const { h, l } = hexToHsl(c);
    const lo = which === 'coat' ? 4 : 45;
    const hi = which === 'coat' ? 62 : 82;
    box.innerHTML = `<input type="range" class="h" min="0" max="360" value="${Math.round(h * 360)}" aria-label="Hue"><input type="range" class="l" min="${lo}" max="${hi}" value="${Math.round(Math.min(hi, Math.max(lo, l * 100)))}" aria-label="Brightness">`;
    this.tintHsl(box);
    box.querySelectorAll<HTMLInputElement>('input').forEach((inp) => inp.addEventListener('input', () => this.fromHsl(which, box)));
  }

  private tintHsl(box: HTMLElement): void {
    const h = Number((box.querySelector('.h') as HTMLInputElement).value) / 360;
    box.style.setProperty('--hh', hex(hslToHex(h, 0.8, 0.5)));
  }

  private fromHsl(which: 'coat' | 'glow', box: HTMLElement): void {
    const h = Number((box.querySelector('.h') as HTMLInputElement).value) / 360;
    const l = Number((box.querySelector('.l') as HTMLInputElement).value) / 100;
    this.tintHsl(box);
    if (which === 'coat') this.state.coat = hslToHex(h, 0.42, l);
    else this.state.glow = glowSafe(hslToHex(h, 0.88, l));
    this.afterChange(false);
    // keep the popover open and only move the swatch states
    this.paintColours();
    this.paintTheme();
    box.classList.add('open');
  }

  // ====================================================================================================================
  // events
  // ====================================================================================================================
  private selectClass(c: HeroClassId): void {
    if (c === this.state.cls) return;
    const d = classDef(c);
    this.state.cls = c; this.state.coat = d.swatches[0]; this.state.glow = d.glow;
    this.state.weapon = d.equip; this.state.look = { ...this.state.look, helm: 0 };
    this.open = null; this.paintAll(); this.afterChange(true);
  }

  private wire(): void {
    const root = this.root;
    // tabs
    root.querySelectorAll<HTMLButtonElement>('.cr-tab').forEach((t) =>
      t.addEventListener('click', () => {
        this.tab = (t.dataset.tab as 'hero' | 'color' | 'style') || 'hero';
        root.querySelectorAll('.cr-tab').forEach((x) => x.classList.toggle('active', x === t));
        root.querySelectorAll<HTMLElement>('.cr-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === this.tab));
      })
    );
    // Carousel arrows wrap; dots remain direct selection targets. Keyboard
    // users can also traverse the selected radio with Left/Right.
    const stepClass = (direction: -1 | 1): void => this.selectClass(adjacentClass(this.state.cls, direction));
    this.q('#class-prev').addEventListener('click', () => stepClass(-1));
    this.q('#class-next').addEventListener('click', () => stepClass(1));
    root.querySelectorAll<HTMLButtonElement>('.cls-dot').forEach(dot => dot.addEventListener('click', () => {
      const cls = dot.dataset.classDot as HeroClassId;
      if (CLASS_ORDER.includes(cls)) this.selectClass(cls);
    }));
    this.q('#class-picker').addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault(); stepClass(event.key === 'ArrowLeft' ? -1 : 1);
      root.querySelector<HTMLButtonElement>('#class-picker .cls-tile.active')?.focus();
    });
    // weapon in hand
    this.q('#cls-wield').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.wf');
      if (!b || !b.dataset.w) return;
      this.state.weapon = b.dataset.w;
      this.paintWeapons();
      this.paintPlate();
      this.afterChange(false);
    });
    // name
    const nm = this.q<HTMLInputElement>('#cust-name');
    nm.addEventListener('input', () => {
      this.state.name = nm.value.slice(0, 22);
      this.paintPlate();
      this.remember();
    });
    nm.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.q('#btn-begin-adventure').click();
    });
    this.q('#btn-name-dice').addEventListener('click', () => {
      let n = this.state.name;
      for (let i = 0; i < 6 && n === this.state.name; i++) n = HERO_NAMES[Math.floor(Math.random() * HERO_NAMES.length)];
      this.state.name = n;
      this.paintClass();
      this.paintPlate();
      this.remember();
    });
    // colours + looks (one delegate for swatches and options)
    this.q('.cr-panes').addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.cr-sw, .cr-opt');
      if (!el || !el.dataset.k) return;
      const k = el.dataset.k;
      const i = el.dataset.i ?? '';
      const s = this.state;
      if (k === 'coat' || k === 'glow') {
        if (i === 'custom') {
          this.open = this.open === k ? null : k;
          this.root.querySelectorAll<HTMLElement>('.cr-hsl').forEach((b) => b.classList.remove('open'));
          if (this.open) {
            this.paintHsl(k);
            this.root.querySelector(`.cr-hsl[data-for="${k}"]`)!.classList.add('open');
          }
          return;
        }
        this.open = null;
        this.root.querySelectorAll<HTMLElement>('.cr-hsl').forEach((b) => b.classList.remove('open'));
        if (k === 'coat') s.coat = Number(i);
        else s.glow = Number(i);
        this.paintColours();
        this.paintTheme();
        this.paintPlate();
        this.afterChange(false);
        return;
      }
      const n = Number(i);
      if (k === 'armor') s.look.armor = n;
      else if (k === 'eyes') s.look.eyes = n;
      else if (k === 'helm') s.look.helm = n;
      else if (k === 'trim') s.look.trim = n;
      else if (k === 'skin') s.look.skin = n;
      else if (k === 'capeColor') s.look.capeColor = n;
      else if (k === 'capeStyle') s.look.capeStyle = n;
      else if (k === 'height') s.look.height = n;
      else if (k === 'voice') s.look.voice = n;
      this.paintColours();
      this.paintStyle();
      this.afterChange(false);
      if (k === 'voice') this.hooks.voice(this.rate());
    });
    this.q('#cloak-switch').addEventListener('click', () => {
      this.state.look.cloak = !this.state.look.cloak;
      this.paintStyle();
      this.afterChange(false);
    });
    // dice + reset
    this.q('#btn-roll').addEventListener('click', () => this.roll());
    this.q('#btn-reset').addEventListener('click', () => {
      const d = classDef(this.state.cls);
      Object.assign(this.state, { coat: d.swatches[0], glow: d.glow, look: { ...DEFAULT_LOOK }, weapon: d.equip });
      this.open = null;
      this.root.querySelectorAll<HTMLElement>('.cr-hsl').forEach((b) => b.classList.remove('open'));
      this.paintAll();
      this.afterChange(false);
    });
    // begin / continue
    this.q('#btn-creator-back').addEventListener('click', () => this.hooks.back());
    this.q('#btn-begin-adventure').addEventListener('click', () => {
      this.state.name = this.state.name.trim() || HERO_NAMES[0];
      this.remember();
      this.hooks.begin(this.state);
    });
    const cont = this.q<HTMLButtonElement>('#btn-continue-save');
    if (SaveSystem.hasSave()) {
      cont.classList.remove('hidden');
      cont.addEventListener('click', () => this.hooks.cont());
    }
    // the stage: poses, the camera
    const st = this.hooks.stage;
    if (st) {
      st.bindInput(this.q('#stage-hit'));
      st.setZone(this.zone, this.q('#hero-plate'), this.q('#stage-bar'));
    }
    const hint = this.q('#stage-hint');
    const hideHint = (): void => {
      hint.style.opacity = '0';
    };
    this.q('#stage-hit').addEventListener('pointerdown', hideHint);
    this.q('#stage-hit').addEventListener('wheel', hideHint, { passive: true });
    const on = (id: string, f: () => void): void => this.q(id).addEventListener('click', () => {
      hideHint();
      f();
    });
    on('#pose-strike', () => this.hooks.pose('strike'));
    on('#pose-ult', () => this.hooks.pose('ult'));
    on('#pose-guard', () => this.hooks.pose('guard'));
    on('#pose-cheer', () => this.hooks.pose('cheer'));
    on('#view-left', () => st?.spin(-1));
    on('#view-right', () => st?.spin(1));
    on('#view-in', () => st?.zoomBy(0.84));
    on('#view-out', () => st?.zoomBy(1.2));
    on('#view-reset', () => st?.resetView());
    const auto = this.q('#view-auto');
    auto.classList.toggle('on', st ? st.autoOn : true);
    on('#view-auto', () => auto.classList.toggle('on', st ? st.toggleAuto() : false));
  }

  private rate(): number {
    return [0.9, 1, 1.12][this.state.look.voice] ?? 1;
  }

  /** the dice: a fresh look (and colours) for the class; the name, class and weapon stay */
  private roll(): void {
    const s = this.state;
    const d = classDef(s.cls);
    const look = randomLook();
    s.look = { ...look };
    const custom = Math.random() < 0.55;
    s.coat = custom ? hslToHex(Math.random(), 0.2 + Math.random() * 0.35, 0.07 + Math.random() * 0.2) : d.swatches[Math.floor(Math.random() * d.swatches.length)];
    s.glow = Math.random() < 0.4 ? glowSafe(hslToHex(Math.random(), 0.85, 0.58 + Math.random() * 0.12)) : GLOW_SWATCHES[Math.floor(Math.random() * GLOW_SWATCHES.length)];
    this.open = null;
    this.root.querySelectorAll<HTMLElement>('.cr-hsl').forEach((b) => b.classList.remove('open'));
    this.paintAll();
    this.afterChange(false);
    this.hooks.voice(this.rate());
  }

  private afterChange(classChanged: boolean): void {
    void classChanged;
    this.paintTheme();
    this.remember();
    this.sync();
  }

  /** push the state to the live 3D hero */
  private sync(): void {
    this.hooks.preview({ ...this.state, look: { ...this.state.look } });
  }
}
