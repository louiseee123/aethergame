// One floating tooltip shared by every menu: hover on a tile and a compact card (name, picture-stats, hint) appears.
export class Tooltip {
  private el: HTMLDivElement;
  private visible = false;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'tip';
    this.el.style.display = 'none';
    document.body.appendChild(this.el);
  }

  /** show `html` near client point (x, y), tinted with `rc` (a css colour) */
  show(html: string, rc: string, x: number, y: number): void {
    this.el.innerHTML = html;
    this.el.style.setProperty('--rc', rc);
    this.el.style.display = 'block';
    this.visible = true;
    this.moveTo(x, y);
  }

  /** show next to a tile instead of the cursor (touch / keyboard) */
  showAt(html: string, rc: string, anchor: HTMLElement, above = false): void {
    this.show(html, rc, 0, 0);
    const r = anchor.getBoundingClientRect();
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
    let x = r.right + 10;
    let y = r.top + r.height / 2 - h / 2;
    if (above || x + w > vw - 8) {
      if (!above) x = r.left - w - 10;
    }
    if (above || x < 8) {
      x = clamp(r.left + r.width / 2 - w / 2, 8, vw - w - 8);
      y = r.top - h - 10 >= 8 ? r.top - h - 10 : r.bottom + 10;
    }
    y = clamp(y, 8, vh - h - 8);
    this.el.style.left = `${Math.round(x)}px`;
    this.el.style.top = `${Math.round(y)}px`;
  }

  moveTo(x: number, y: number): void {
    if (!this.visible) return;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    let px = x + 18;
    let py = y + 14;
    if (px + w > window.innerWidth - 8) px = x - w - 14;
    if (px < 8) px = 8;
    if (py + h > window.innerHeight - 8) py = window.innerHeight - h - 8;
    if (py < 8) py = 8;
    this.el.style.left = `${Math.round(px)}px`;
    this.el.style.top = `${Math.round(py)}px`;
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.el.style.display = 'none';
  }
}

let shared: Tooltip | null = null;
export function tooltip(): Tooltip {
  if (!shared) shared = new Tooltip();
  return shared;
}
