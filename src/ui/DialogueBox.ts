// Conversation box: portrait, typed-out line with talking blips, a few tappable choices. Keys: E / Space / Enter
// skip or continue, 1-4 pick a choice, Esc leaves.
import { glyph } from './glyphs';
import type { DlgAct, DlgNode, DlgScript } from '../data/npcs';

export interface DialogueSpec {
  name: string;
  title: string;
  portrait: string;
  /** 0..1 voice pitch for the typing blips */
  voice: number;
  /** border / name colour */
  accent?: string;
  /** which recorded voice speaks the lines (the NPC role) */
  role?: string;
}

export interface DialogueHooks {
  /** an option (or node) asked for something. Call `close()` to end the conversation first. */
  onAct: (act: DlgAct, close: () => void) => void;
  /** a node is now showing */
  onNode?: (node: DlgNode) => void;
  onClose: () => void;
  blip: (voice: number) => void;
  sfx?: (kind: 'tick' | 'select' | 'close' | 'open') => void;
  /** speak a line with the role's recorded voice: returns its length in seconds (0 = not recorded, blips instead) */
  speak?: (role: string, text: string) => number;
  /** stop any spoken line */
  hush?: () => void;
}

const CPS = 52;

export class DialogueBox {
  private el: HTMLElement;
  private card!: HTMLElement;
  private textEl!: HTMLElement;
  private optsEl!: HTMLElement;
  private moreEl!: HTMLElement;
  private nameEl!: HTMLElement;
  private porEl!: HTMLImageElement;
  private spec: DialogueSpec | null = null;
  private script: DlgScript | null = null;
  private hooks: DialogueHooks | null = null;
  private node: DlgNode | null = null;
  private openedAt = 0;
  private raf = 0;
  private startT = 0;
  private times: number[] = [];
  private shown = 0;
  private typing = false;
  private blipCount = 0;
  private voiced = false;
  private previousFocus: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'dialogue-box';
    this.el.className = 'dlg hidden';
    this.el.innerHTML = `
      <div class="dlg-card" role="dialog" aria-modal="true" aria-labelledby="dlg-speaker" aria-describedby="dlg-line" tabindex="-1">
        <div class="dlg-por"><img alt="" style="visibility:hidden" /></div>
        <div class="dlg-name" id="dlg-speaker"></div>
        <div class="dlg-text" id="dlg-line"></div>
        <div class="dlg-opts"></div>
        <div class="dlg-more hidden" aria-hidden="true">Continue ${glyph('chev_r', 15)}</div>
      </div>`;
    container.appendChild(this.el);
    this.card = this.el.querySelector('.dlg-card') as HTMLElement;
    this.textEl = this.el.querySelector('.dlg-text') as HTMLElement;
    this.optsEl = this.el.querySelector('.dlg-opts') as HTMLElement;
    this.moreEl = this.el.querySelector('.dlg-more') as HTMLElement;
    this.nameEl = this.el.querySelector('.dlg-name') as HTMLElement;
    this.porEl = this.el.querySelector('.dlg-por img') as HTMLImageElement;
    this.card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.dlg-opt')) return;
      this.advance();
    });
    window.addEventListener('keydown', this.onKey, true);
  }

  public isOpen(): boolean {
    return !this.el.classList.contains('hidden');
  }

  public open(spec: DialogueSpec, script: DlgScript, hooks: DialogueHooks): void {
    if (this.isOpen()) this.close();
    this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.spec = spec;
    this.script = script;
    this.hooks = hooks;
    this.openedAt = performance.now();
    this.el.style.setProperty('--dlg-accent', spec.accent ?? '#d4a338');
    this.nameEl.innerHTML = `<b>${esc(spec.name)}</b><small>${esc(spec.title)}</small>`;
    if (spec.portrait) this.porEl.src = spec.portrait;
    else this.porEl.removeAttribute('src');
    this.porEl.style.visibility = spec.portrait ? 'visible' : 'hidden';
    this.el.classList.remove('hidden');
    hooks.sfx?.('open');
    this.show(script.start);
  }

  public close(): void {
    if (!this.isOpen()) return;
    cancelAnimationFrame(this.raf);
    this.typing = false;
    this.el.classList.add('hidden');
    const h = this.hooks;
    this.hooks = null;
    this.script = null;
    this.node = null;
    h?.hush?.();
    h?.sfx?.('close');
    const previous = this.previousFocus;
    this.previousFocus = null;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
    h?.onClose();
  }

  // ------------------------------------------------------------------------------------------------------------
  private show(id: string): void {
    const node = this.script?.nodes[id];
    if (!node || !this.hooks) {
      this.close();
      return;
    }
    this.node = node;
    this.optsEl.innerHTML = '';
    this.moreEl.classList.add('hidden');
    const text = node.say;
    // per-character reveal times: a beat after punctuation
    this.times = [];
    let t = 0;
    for (const ch of text) {
      t += 1 / CPS + (ch === ',' ? 0.1 : ch === '.' || ch === '!' || ch === '?' || ch === ':' ? 0.22 : 0);
      this.times.push(t);
    }
    // a recorded line: the text is revealed in step with the voice (and the typing blips stay quiet)
    let dur = 0;
    if (this.spec?.role && this.hooks.speak) dur = this.hooks.speak(this.spec.role, text);
    else this.hooks.hush?.();
    this.voiced = dur > 0;
    if (this.voiced && t > 0.2) {
      const k = Math.min(2.2, Math.max(0.55, (dur * 0.88) / t));
      this.times = this.times.map((x) => x * k);
    }
    this.shown = 0;
    this.blipCount = 0;
    this.typing = true;
    this.startT = performance.now();
    this.render(0);
    const hooks = this.hooks;
    hooks.onNode?.(node);
    if (this.hooks !== hooks || this.node !== node) return;
    if (node.act) hooks.onAct(node.act, () => this.close());
    if (this.hooks !== hooks || this.node !== node) return;
    this.card.focus({ preventScroll: true });
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    if (!this.typing || !this.node) return;
    const el = (performance.now() - this.startT) / 1000;
    let n = this.shown;
    while (n < this.times.length && this.times[n] <= el) n++;
    if (n !== this.shown) {
      const chars = [...this.node.say];
      for (let i = this.shown; i < n; i++) {
        const c = chars[i];
        if (!this.voiced && c && c !== ' ' && /[\p{L}\p{N}]/u.test(c) && ++this.blipCount % 2 === 0) {
          this.hooks?.blip((this.spec?.voice ?? 0.5) + (((i * 7) % 5) - 2) * 0.012);
        }
      }
      this.shown = n;
      this.render(n);
    }
    if (n >= this.times.length) {
      this.finishTyping();
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  private render(n: number): void {
    const chars = [...(this.node?.say ?? '')];
    this.textEl.innerHTML = `<span class="v">${esc(chars.slice(0, n).join(''))}</span><span class="h">${esc(chars.slice(n).join(''))}</span>`;
  }

  private finishTyping(): void {
    this.typing = false;
    cancelAnimationFrame(this.raf);
    this.render(this.times.length);
    const node = this.node;
    if (!node) return;
    if (node.opts && node.opts.length) {
      this.optsEl.innerHTML = node.opts
        .map((o, i) => `<button class="dlg-opt" data-i="${i}">${glyph(o.icon, 22)}<span>${esc(o.label)}</span><kbd>${i + 1}</kbd></button>`)
        .join('');
      this.optsEl.querySelectorAll<HTMLButtonElement>('.dlg-opt').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.choose(Number(b.dataset.i));
        });
      });
    } else {
      this.moreEl.classList.remove('hidden');
    }
  }

  private choose(i: number): void {
    const o = this.node?.opts?.[i];
    if (!o || !this.hooks) return;
    this.hooks.sfx?.('select');
    if (o.act) {
      if (o.act === 'end') {
        this.close();
        return;
      }
      const hooks = this.hooks;
      if (o.goto) {
        // Actions such as accepting a quest can also lead to a confirmation line.
        const node = this.node;
        const script = this.script;
        hooks.onAct(o.act, () => this.close());
        if (this.hooks === hooks && this.script === script && this.node === node) this.show(o.goto);
      } else {
        // Menu-opening actions close the conversation before opening another panel.
        this.close();
        hooks.onAct(o.act, () => undefined);
      }
      return;
    }
    if (o.goto) this.show(o.goto);
  }

  private advance(): void {
    if (!this.isOpen() || !this.node) return;
    if (this.typing) {
      this.finishTyping();
      return;
    }
    if (this.node.next) {
      this.hooks?.sfx?.('tick');
      this.show(this.node.next);
    } else if (!this.node.opts?.length) {
      this.close();
    }
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen()) return;
    if (performance.now() - this.openedAt < 260 || e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const options = Array.from(this.optsEl.querySelectorAll<HTMLButtonElement>('.dlg-opt'));
      if (!options.length) { this.card.focus({ preventScroll: true }); return; }
      const current = options.indexOf(document.activeElement as HTMLButtonElement);
      const next = current < 0 ? (e.shiftKey ? options.length - 1 : 0) : (current + (e.shiftKey ? -1 : 1) + options.length) % options.length;
      // Let the scrollable card reveal a choice that is below the viewport.
      options[next].focus();
    } else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!this.typing && this.node?.opts?.length) {
        const focused = document.activeElement as HTMLElement | null;
        if ((e.code === 'Space' || e.code === 'Enter') && focused?.classList.contains('dlg-opt')) this.choose(Number(focused.dataset.i));
        return;
      }
      this.advance();
    } else if (/^Digit[1-4]$/.test(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!this.typing) this.choose(Number(e.code.slice(5)) - 1);
    } else if (e.code.startsWith('Key') || e.code.startsWith('Arrow')) {
      // the world is paused behind the box
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };
}

function esc(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);
}
