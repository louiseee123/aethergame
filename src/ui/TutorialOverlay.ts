// "How to play": a short, illustrated primer shown when a new adventure begins (and whenever the dock's scroll is pressed).
// Seven cards, one idea each; arrow keys / Enter / Space turn the pages, Esc or Skip closes it. It remembers "don't show again".
import { glyph } from './glyphs';

export interface TutorialHooks {
  /** the primer was closed (finished, skipped or dismissed): the game hands control back */
  onClose: () => void;
  /** the player asked not to be shown the primer at the start of future adventures */
  onRemember?: (dontShow: boolean) => void;
  onSound?: (kind: 'tick' | 'select' | 'open' | 'close') => void;
}

interface Step {
  icon: string;
  title: string;
  /** paragraphs and key rows (trusted, static markup) */
  body: string;
}

const K = (k: string): string => `<kbd>${k}</kbd>`;
const ROW = (keys: string, what: string): string => `<div class="tut-row"><span class="tut-keys">${keys}</span><span>${what}</span></div>`;

const STEPS: Step[] = [
  {
    icon: 'planet',
    title: 'Ten islands, ten keys',
    body:
      `<p>Every island has a <b>Sovereign</b> who guards a key, and every key opens a seal. Take them all, and face what sleeps behind the last one.</p>` +
      `<p>You are a wandering blade. The <b>Marshal</b> in the first town has work for you: start there.</p>` +
      ROW(`${K('F5')}`, 'quick-save (the dock has a save button too); the game also saves at every milestone'),
  },
  {
    icon: 'person',
    title: 'Moving and looking',
    body:
      ROW(`${K('W')}${K('A')}${K('S')}${K('D')} / arrows`, 'move') +
      ROW(`${K('Shift')} · ${K('Space')} · ${K('Q')}`, 'sprint · jump · dodge-roll') +
      ROW(`${K('C')}`, 'sneak (harder to see, slower)') +
      ROW('mouse', 'drag to look around, wheel to zoom') +
      `<p class="tut-touch">On a touch screen: left stick to move, drag the right side to look, pinch to zoom.</p>`,
  },
  {
    icon: 'chat',
    title: 'Townsfolk and gear',
    body:
      ROW(`${K('E')}`, 'talk, open, pick up') +
      ROW(`${K('I')} · ${K('U')} · ${K('B')} · ${K('P')} · ${K('G')}`, 'pack and weapons · runes · beasts · realms · wardrobe') +
      ROW(`${K('R')} · ${K('M')} · ${K('H')}`, 'swap weapon · ride your beast · pet it') +
      `<p>Townsfolk give quests, trade and hints. The buttons along the bottom of the screen do the same as the keys.</p>` +
      `<p class="tut-touch">On mobile, tap the action that appears nearby. Swipe the bottom bar for more menus; tap More for ride, swap and pet.</p>`,
  },
  {
    icon: 'eye',
    title: 'Stealth and ambush',
    body:
      `<p>Foes see what is in front of them. Night, fog and rain shorten their sight.</p>` +
      ROW(`${K('C')} then ${K('F')}`, 'sneak up behind a foe that has not noticed you and strike first') +
      `<p>An <b>Ambush</b> opens the duel with free damage, leaves the foe <b>Exposed</b> and fills a third of your Overdrive.</p>` +
      `<p class="tut-touch">Tap Sneak, approach unnoticed, then tap Ambush when it appears.</p>`,
  },
  {
    icon: 'sword',
    title: 'Duels: your turn',
    body:
      `<p>A duel is fought in turns. On your turn pick a card (or press its number):</p>` +
      ROW(`${K('1')} Attack · ${K('2')} Skill · ${K('3')} Companion`, 'strike, a cooldown move, or a command for your beast') +
      ROW(`${K('4')} Item · ${K('5')} Capture · ${K('6')} Escape`, 'heal, throw an Aether-Orb at a wild beast, or run') +
      `<p>Every blow wears down the foe's guard. <b>Break it</b> and the foe is stunned and takes 1.5× damage.</p>` +
      `<p class="tut-touch">Tap a battle card to act. Use Back to return to the main actions.</p>`,
  },
  {
    icon: 'shield',
    title: 'Parry and Overdrive',
    body:
      `<p>When a foe winds up, a ring closes on the parry button. Tap ${K('Space')} (or the button) just as the blow lands.</p>` +
      `<p>A <b>Perfect Parry</b> cuts the damage by 80%, answers with a riposte and charges your Overdrive. A late tap is still a sidestep (−40%).</p>` +
      `<p>At <b>100% Overdrive</b> the Ultimate card lights up: it is the strongest thing you can do.</p>`,
  },
  {
    icon: 'paw',
    title: 'Beasts at your side',
    body:
      `<p>Weaken a wild beast, then throw an <b>Aether-Orb</b> (Capture). A tamed beast fights beside you and can be ridden.</p>` +
      ROW(`${K('H')}`, 'pet the beast that is out: its Bond grows') +
      `<p>At <b>Level 6</b>, with Bond 50 and 2 Aether Shards, a beast <b>evolves</b> into a stronger form, and again at Level 12.</p>` +
      `<p class="tut-foot">Sound and music are in Pause. Tap the minimap to see the whole island. ${K('Esc')} closes any menu. Good luck.</p>`,
  },
];

export class TutorialOverlay {
  public isOpen = false;
  private el: HTMLElement | null = null;
  private step = 0;
  private dontShow = false;

  constructor(private readonly hooks: TutorialHooks) {}

  private build(): HTMLElement {
    const el = document.createElement('div');
    el.id = 'tutorial';
    el.className = 'tut-backdrop hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'How to play');
    el.innerHTML = `
      <div class="tut-card">
        <div class="tut-head">
          <span class="tut-kicker">${glyph('scroll', 16)} How to play</span>
          <button class="tut-x" type="button" data-act="skip" aria-label="Close">${glyph('close', 16)}</button>
        </div>
        <div class="tut-step">
          <div class="tut-icon"></div>
          <div class="tut-copy">
            <div class="tut-count"></div>
            <h2 class="tut-title"></h2>
            <div class="tut-body"></div>
          </div>
        </div>
        <div class="tut-dots" role="tablist"></div>
        <div class="tut-actions">
          <label class="tut-remember"><input type="checkbox" /> Don't show at the start again</label>
          <span class="tut-spacer"></span>
          <button class="tut-btn" type="button" data-act="back">Back</button>
          <button class="tut-btn primary" type="button" data-act="next">Next</button>
        </div>
      </div>`;
    el.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'next') this.next();
      else if (act === 'back') this.prev();
      else if (act === 'skip') this.close();
      else if (act === 'dot') {
        const i = Number((e.target as HTMLElement).closest<HTMLElement>('[data-act="dot"]')!.dataset.i);
        this.go(i);
      } else if (e.target === el) this.close();
    });
    el.querySelector<HTMLInputElement>('.tut-remember input')!.addEventListener('change', (e) => {
      this.dontShow = (e.target as HTMLInputElement).checked;
    });
    window.addEventListener('keydown', this.onKey, true);
    document.body.appendChild(el);
    return el;
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    // the primer owns the keyboard while it is up
    e.stopPropagation();
    if (e.code === 'Escape') {
      e.preventDefault();
      this.close();
    } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'ArrowRight') {
      e.preventDefault();
      this.next();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      this.prev();
    }
  };

  private paint(): void {
    const el = this.el;
    if (!el) return;
    const s = STEPS[this.step];
    const last = this.step === STEPS.length - 1;
    el.querySelector('.tut-icon')!.innerHTML = glyph(s.icon, 44);
    el.querySelector('.tut-count')!.textContent = `${this.step + 1} / ${STEPS.length}`;
    el.querySelector('.tut-title')!.textContent = s.title;
    el.querySelector('.tut-body')!.innerHTML = s.body;
    el.querySelector('.tut-dots')!.innerHTML = STEPS.map((_, i) => `<button type="button" data-act="dot" data-i="${i}" class="${i === this.step ? 'on' : ''}" aria-label="Page ${i + 1}"></button>`).join('');
    (el.querySelector('[data-act="back"]') as HTMLButtonElement).disabled = this.step === 0;
    (el.querySelector('[data-act="next"]') as HTMLButtonElement).textContent = last ? 'Begin' : 'Next';
    el.dataset.step = String(this.step);
    const body = el.querySelector('.tut-step') as HTMLElement;
    body.classList.remove('in');
    void body.offsetWidth;
    body.classList.add('in');
  }

  private go(i: number): void {
    const n = Math.max(0, Math.min(STEPS.length - 1, i));
    if (n !== this.step) this.hooks.onSound?.('tick');
    this.step = n;
    this.paint();
  }

  public next(): void {
    if (this.step >= STEPS.length - 1) this.close();
    else this.go(this.step + 1);
  }

  public prev(): void {
    this.go(this.step - 1);
  }

  public open(step = 0): void {
    if (!this.el) this.el = this.build();
    this.step = Math.max(0, Math.min(STEPS.length - 1, step));
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.paint();
    this.hooks.onSound?.('open');
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el?.classList.add('hidden');
    this.hooks.onRemember?.(this.dontShow);
    this.hooks.onSound?.('close');
    this.hooks.onClose();
  }
}
