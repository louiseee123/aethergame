// Screen furniture for scripted cinematics: letterbox bars, a tinted vignette, a flash layer, the name card and the sniper
// scope. Everything is plain DOM above the canvas; while it is up the battle HUD fades out (body.cine-on).

import { CineGrade } from '../world/CineGrade';
import type { CineKind } from '../world/CineGrade';

const hex = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;

class CineOverlayImpl {
  private root: HTMLDivElement | null = null;
  private title!: HTMLDivElement;
  private nameEl!: HTMLElement;
  private tagEl!: HTMLElement;
  private flashEl!: HTMLDivElement;
  private scopeEl!: HTMLDivElement;
  private sayEl!: HTMLDivElement;
  private hitsEl!: HTMLDivElement;
  private hitsN!: HTMLElement;
  private hitsW!: HTMLElement;
  private slamEl!: HTMLDivElement;
  private hitsTimer = 0 as unknown as ReturnType<typeof setTimeout>;
  private slamTimer = 0 as unknown as ReturnType<typeof setTimeout>;
  private sayTimer = 0 as unknown as ReturnType<typeof setTimeout>;
  private flashTimer = 0 as unknown as ReturnType<typeof setTimeout>;
  private titleTimer = 0 as unknown as ReturnType<typeof setTimeout>;

  private ensure(): HTMLDivElement {
    if (this.root) return this.root;
    const r = document.createElement('div');
    r.id = 'cine';
    r.innerHTML = `
      <div class="cn-bar top"></div>
      <div class="cn-bar bot"></div>
      <div class="cn-vig"></div>
      <div class="cn-speed"></div>
      <div class="cn-title"><i class="cn-tag"></i><b class="cn-name"></b></div>
      <div class="cn-say"></div>
      <div class="cn-hits"><b class="cn-n">0</b><i class="cn-w">hit</i></div>
      <div class="cn-slam"></div>
      <div class="cn-scope">
        <svg viewBox="-100 -100 200 200" preserveAspectRatio="xMidYMid slice">
          <defs>
            <mask id="cn-hole"><rect x="-300" y="-300" width="600" height="600" fill="#fff"/><circle r="56" fill="#000"/></mask>
          </defs>
          <rect x="-300" y="-300" width="600" height="600" fill="#02040a" mask="url(#cn-hole)"/>
          <circle r="56" fill="none" stroke="#000" stroke-width="3"/>
          <circle r="55" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="0.4"/>
          <g stroke="#0b0f14" stroke-width="0.35" opacity="0.92">
            <line x1="-55" y1="0" x2="-5" y2="0"/><line x1="5" y1="0" x2="55" y2="0"/>
            <line x1="0" y1="-55" x2="0" y2="-5"/><line x1="0" y1="5" x2="0" y2="55"/>
          </g>
          <g stroke="#0b0f14" stroke-width="1.4"><line x1="-55" y1="0" x2="-26" y2="0"/><line x1="26" y1="0" x2="55" y2="0"/><line x1="0" y1="-55" x2="0" y2="-26"/><line x1="0" y1="26" x2="0" y2="55"/></g>
          <g fill="#0b0f14"><circle cx="-12" r="0.7"/><circle cx="12" r="0.7"/><circle cx="-20" r="0.7"/><circle cx="20" r="0.7"/><circle cy="12" r="0.7"/><circle cy="20" r="0.7"/><circle cy="-12" r="0.7"/><circle cy="-20" r="0.7"/></g>
          <g class="cn-lock" fill="none" stroke="#ff3b3b" stroke-width="0.8">
            <circle r="9"/><path d="M-13 0h6M7 0h6M0 -13v6M0 7v6"/>
          </g>
          <circle r="0.9" fill="#ff3b3b"/>
        </svg>
      </div>
      <div class="cn-flash"></div>`;
    document.body.appendChild(r);
    this.root = r;
    this.title = r.querySelector('.cn-title') as HTMLDivElement;
    this.nameEl = r.querySelector('.cn-name') as HTMLElement;
    this.tagEl = r.querySelector('.cn-tag') as HTMLElement;
    this.flashEl = r.querySelector('.cn-flash') as HTMLDivElement;
    this.scopeEl = r.querySelector('.cn-scope') as HTMLDivElement;
    this.sayEl = r.querySelector('.cn-say') as HTMLDivElement;
    this.hitsEl = r.querySelector('.cn-hits') as HTMLDivElement;
    this.hitsN = r.querySelector('.cn-n') as HTMLElement;
    this.hitsW = r.querySelector('.cn-w') as HTMLElement;
    this.slamEl = r.querySelector('.cn-slam') as HTMLDivElement;
    return r;
  }

  /** bars slide in, the HUD fades out */
  public begin(color: number, tag = '', name = '', kind: CineKind = 'ult'): void {
    const r = this.ensure();
    r.style.setProperty('--cn', hex(color));
    r.classList.add('on');
    document.body.classList.add('cine-on');
    CineGrade.begin(color, kind);
    this.hitsEl.classList.remove('show', 'last', 'pop');
    if (name) this.showTitle(tag, name);
  }

  /** the hit counter: a number that punches in at every damage contact; the last one reads FINISH */
  public hit(n: number, total: number, lethal = false): void {
    this.ensure();
    if (total < 2) return;
    const last = n >= total;
    this.hitsN.textContent = String(n);
    this.hitsW.textContent = last ? (lethal ? 'KO' : 'FINISH') : 'HIT';
    this.hitsEl.classList.add('show');
    this.hitsEl.classList.toggle('last', last);
    this.hitsEl.classList.remove('pop');
    void this.hitsEl.offsetWidth;
    this.hitsEl.classList.add('pop');
    clearTimeout(this.hitsTimer);
    this.hitsTimer = setTimeout(() => this.hitsEl.classList.remove('show', 'last'), last ? 2200 : 1500);
    if (last) this.slam(lethal ? 'K.O.' : 'Finish');
  }

  /** one big word slammed across the middle of the screen */
  public slam(word: string, ms = 1100): void {
    this.ensure();
    this.slamEl.textContent = word;
    this.slamEl.classList.remove('show');
    void this.slamEl.offsetWidth;
    this.slamEl.style.animationDuration = `${ms}ms`;
    this.slamEl.classList.add('show');
    clearTimeout(this.slamTimer);
    this.slamTimer = setTimeout(() => this.slamEl.classList.remove('show'), ms + 80);
  }

  public showTitle(tag: string, name: string): void {
    this.ensure();
    this.tagEl.textContent = tag;
    this.nameEl.textContent = name;
    this.title.classList.remove('show');
    void this.title.offsetWidth;
    this.title.classList.add('show');
    clearTimeout(this.titleTimer);
    this.titleTimer = setTimeout(() => this.title.classList.remove('show'), 2600);
  }

  /** one line of subtitle in the lower letterbox bar */
  public say(text: string, ms = 2400): void {
    this.ensure();
    this.sayEl.textContent = text;
    this.sayEl.style.animationDuration = `${ms}ms`;
    this.sayEl.classList.remove('show');
    void this.sayEl.offsetWidth;
    this.sayEl.classList.add('show');
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => this.sayEl.classList.remove('show'), ms);
  }

  public end(): void {
    if (!this.root) return;
    this.sayEl.classList.remove('show');
    this.root.classList.remove('on', 'speed');
    CineGrade.end();
    this.hitsEl.classList.remove('show', 'last', 'pop');
    this.slamEl.classList.remove('show');
    this.scopeEl.classList.remove('on', 'lock');
    this.title.classList.remove('show');
    document.body.classList.remove('cine-on');
  }

  /** white (or tinted) flash that fades out */
  public flash(color = 0xffffff, ms = 260, strength = 1): void {
    this.ensure();
    const f = this.flashEl;
    f.style.transition = 'none';
    f.style.background = hex(color);
    f.style.opacity = String(strength);
    void f.offsetWidth;
    f.style.transition = `opacity ${ms}ms ease-out`;
    f.style.opacity = '0';
    clearTimeout(this.flashTimer);
    if (strength >= 0.5) CineGrade.punch(0.4 * strength);
  }

  /** radial speed lines (dashes, bullets) */
  public speed(on: boolean): void {
    this.ensure().classList.toggle('speed', on);
  }

  /** sniper scope: on/off, 0..1 lock-on pulse */
  public scope(on: boolean, lock = 0): void {
    this.ensure();
    this.scopeEl.classList.toggle('on', on);
    this.scopeEl.classList.toggle('lock', on && lock > 0.5);
  }
}

export const CineOverlay = new CineOverlayImpl();
