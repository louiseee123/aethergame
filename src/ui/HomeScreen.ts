import { SaveSystem } from '../systems/SaveSystem';
import { glyph } from './glyphs';

/** The title screen is deliberately separate from the live character creator and never mutates a save. */
export class HomeScreen {
  constructor(private readonly root: HTMLElement, private readonly onNew: () => void, private readonly onContinue: () => void) {
    root.innerHTML = `
      <div class="home-art" aria-hidden="true"></div>
      <div class="home-atmosphere" aria-hidden="true"></div>
      <div class="home-layout">
        <header class="home-topline">
          <div class="home-brand">
            <span class="home-brand-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M24 2 39 8v13c0 10-6 18-15 25C15 39 9 31 9 21V8z"/><path d="M24 8v25M17 22h14M19 26l5 7 5-7M18 15l6-6 6 6-6 4z"/></svg></span>
            <span><b>IRON &amp; AETHER</b><small>CHRONICLES OF THE REALM</small></span>
          </div>
          <div class="home-top-rule" aria-hidden="true"></div>
          <span class="home-top-note">AN OPEN WORLD ADVENTURE</span>
        </header>
        <main class="home-content" aria-labelledby="home-title">
          <div class="home-eyebrow"><span class="home-diamond" aria-hidden="true"></span> YOUR LEGEND AWAITS</div>
          <h1 id="home-title"><span>CHRONICLES OF</span><strong>Iron <em>&amp;</em><br>Aether</strong></h1>
          <div class="home-divider" aria-hidden="true"><span></span><i>✦</i><span></span></div>
          <p class="home-intro">A world of lost keys, wild beasts, and legends waiting to be written.</p>
          <div class="home-menu-label"><span id="home-menu-label">BEGIN YOUR JOURNEY</span><i></i></div>
          <div class="home-actions">
            <button id="home-continue" class="home-button home-button-primary hidden" type="button"><span class="home-button-icon">${glyph('play', 18)}</span><span class="home-button-copy"><b>Continue journey</b><small id="home-save-detail">Return to your adventure</small></span><span class="home-button-arrow">${glyph('chev_r', 15)}</span></button>
            <button id="home-new" class="home-button" type="button"><span class="home-button-icon">${glyph('sword', 18)}</span><span class="home-button-copy"><b>New adventure</b><small>Choose your hero and begin</small></span><span class="home-button-arrow">${glyph('chev_r', 15)}</span></button>
          </div>
          <p id="home-status" class="home-status" role="status" aria-live="polite"></p>
        </main>
        <div class="home-scene-caption" aria-hidden="true"><span class="home-scene-line"></span><span><small>THE FRONTIER</small><b>Oakridge Haven</b></span><span class="home-scene-sigil">✦</span></div>
        <footer class="home-bottomline" aria-hidden="true"><span>EXPLORE <i>✦</i> DISCOVER <i>✦</i> PREVAIL</span><span>A WORLD OF YOUR OWN</span></footer>
      </div>`;
    root.querySelector<HTMLButtonElement>('#home-new')!.addEventListener('click', () => this.onNew());
    root.querySelector<HTMLButtonElement>('#home-continue')!.addEventListener('click', () => {
      if (!SaveSystem.hasSave()) {
        this.refresh();
        root.querySelector<HTMLElement>('#home-status')!.textContent = 'No readable save is available. Start a new adventure instead.';
        return;
      }
      this.onContinue();
    });
    this.refresh();
  }

  public refresh(): void {
    const hasSave = SaveSystem.hasSave();
    this.root.querySelector<HTMLButtonElement>('#home-continue')!.classList.toggle('hidden', !hasSave);
    this.root.querySelector<HTMLButtonElement>('#home-new')!.classList.toggle('home-button-primary', !hasSave);
    this.root.querySelector<HTMLElement>('#home-menu-label')!.textContent = hasSave ? 'YOUR ADVENTURE' : 'BEGIN YOUR JOURNEY';
    const save = hasSave ? SaveSystem.load() : null;
    const name = save?.stats.name?.trim().slice(0, 28);
    this.root.querySelector<HTMLElement>('#home-save-detail')!.textContent = name ? `${name} · Level ${Math.max(1, Math.floor(save!.stats.level))}` : 'Return to your adventure';
  }

  public show(): void {
    this.refresh();
    this.root.classList.remove('hidden');
    (this.root.querySelector<HTMLButtonElement>(SaveSystem.hasSave() ? '#home-continue' : '#home-new'))?.focus({ preventScroll: true });
  }
  public showError(message: string): void {
    this.show();
    this.root.querySelector<HTMLElement>('#home-status')!.textContent = message;
  }
  public hide(): void { this.root.classList.add('hidden'); }
}
