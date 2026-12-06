// Hand-painted vector glyphs for the item icons (consumables, materials, runes, hats and armour).
// Every glyph paints into a 128x128 logical box; ItemIcons bakes them to PNGs with a sticker outline.
export type Ctx = CanvasRenderingContext2D;
export interface GlyphPalette {
  c1: number; // primary colour
  c2: number; // accent colour
}

export const INK = '#1a1320';

export function css(c: number, k = 0): string {
  // k > 0 mixes toward white, k < 0 toward black
  let r = (c >> 16) & 255;
  let g = (c >> 8) & 255;
  let b = c & 255;
  if (k > 0) {
    r += (255 - r) * k;
    g += (255 - g) * k;
    b += (255 - b) * k;
  } else if (k < 0) {
    r *= 1 + k;
    g *= 1 + k;
    b *= 1 + k;
  }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

export function lin(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

export function rad(ctx: Ctx, cx: number, cy: number, r0: number, r1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

/** body gradient: bright top-left to dark bottom-right */
export function body(ctx: Ctx, c: number, x0 = 0, y0 = 0, x1 = 128, y1 = 128): CanvasGradient {
  return lin(ctx, x0, y0, x1, y1, [
    [0, css(c, 0.42)],
    [0.45, css(c, 0)],
    [1, css(c, -0.42)],
  ]);
}

export function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fillStroke(ctx: Ctx, fill: string | CanvasGradient, lw = 3.2): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function poly(ctx: Ctx, pts: [number, number][]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function shine(ctx: Ctx, x: number, y: number, w: number, h: number, rot = 0, a = 0.5): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient, stroke = true): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

// =====================================================================================================
// potions & consumables
// =====================================================================================================
function cork(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  rr(ctx, x, y, w, h, 4);
  fillStroke(ctx, lin(ctx, x, y, x, y + h, [[0, '#d9a56a'], [1, '#8a5a2c']]), 2.8);
}

function flask(ctx: Ctx, liquid: number, mark: 'cross' | 'bolt' | 'eye' | 'none'): void {
  cork(ctx, 51, 14, 26, 15);
  // neck + body (one connected glass silhouette)
  ctx.beginPath();
  ctx.moveTo(54, 28);
  ctx.lineTo(54, 50);
  ctx.bezierCurveTo(30, 58, 20, 78, 26, 96);
  ctx.bezierCurveTo(34, 118, 94, 118, 102, 96);
  ctx.bezierCurveTo(108, 78, 98, 58, 74, 50);
  ctx.lineTo(74, 28);
  ctx.closePath();
  ctx.save();
  ctx.fillStyle = 'rgba(214,236,255,0.42)';
  ctx.fill();
  ctx.clip();
  // liquid
  ctx.fillStyle = lin(ctx, 0, 66, 0, 118, [
    [0, css(liquid, 0.35)],
    [0.45, css(liquid, 0)],
    [1, css(liquid, -0.45)],
  ]);
  ctx.beginPath();
  ctx.moveTo(10, 70);
  ctx.quadraticCurveTo(40, 62, 64, 70);
  ctx.quadraticCurveTo(90, 78, 120, 68);
  ctx.lineTo(120, 124);
  ctx.lineTo(10, 124);
  ctx.closePath();
  ctx.fill();
  // bubbles
  dot(ctx, 48, 96, 3.2, 'rgba(255,255,255,0.5)', false);
  dot(ctx, 76, 104, 2.4, 'rgba(255,255,255,0.45)', false);
  dot(ctx, 84, 88, 3.6, 'rgba(255,255,255,0.35)', false);
  ctx.restore();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // rim
  rr(ctx, 50, 26, 28, 7, 3);
  fillStroke(ctx, lin(ctx, 0, 26, 0, 33, [[0, '#e6eef7'], [1, '#9db0c6']]), 2.4);
  // glints
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(38, 82);
  ctx.quadraticCurveTo(36, 94, 42, 102);
  ctx.stroke();
  shine(ctx, 60, 42, 2.4, 6, 0, 0.6);
  // mark on the glass
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  if (mark === 'cross') {
    rr(ctx, 58, 76, 12, 30, 3);
    ctx.fill();
    rr(ctx, 49, 85, 30, 12, 3);
    ctx.fill();
  } else if (mark === 'bolt') {
    poly(ctx, [[70, 72], [52, 94], [63, 94], [56, 112], [78, 87], [66, 87]]);
    ctx.fill();
  } else if (mark === 'eye') {
    ctx.beginPath();
    ctx.moveTo(46, 92);
    ctx.quadraticCurveTo(64, 74, 82, 92);
    ctx.quadraticCurveTo(64, 110, 46, 92);
    ctx.fill();
    dot(ctx, 64, 92, 7, css(liquid, -0.35), false);
    dot(ctx, 64, 92, 3, '#fff', false);
  }
}

function medkit(ctx: Ctx): void {
  // handle
  ctx.beginPath();
  ctx.moveTo(44, 40);
  ctx.lineTo(44, 30);
  ctx.quadraticCurveTo(44, 22, 52, 22);
  ctx.lineTo(76, 22);
  ctx.quadraticCurveTo(84, 22, 84, 30);
  ctx.lineTo(84, 40);
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#8b97a8';
  ctx.stroke();
  rr(ctx, 16, 38, 96, 68, 12);
  fillStroke(ctx, lin(ctx, 0, 38, 0, 106, [[0, '#fff8ee'], [0.55, '#e7dccb'], [1, '#b9a98f']]));
  // lid seam + latches
  ctx.strokeStyle = 'rgba(80,60,40,0.45)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(18, 56);
  ctx.lineTo(110, 56);
  ctx.stroke();
  rr(ctx, 28, 52, 10, 10, 2);
  fillStroke(ctx, '#aeb7c4', 2);
  rr(ctx, 90, 52, 10, 10, 2);
  fillStroke(ctx, '#aeb7c4', 2);
  // red cross
  ctx.fillStyle = lin(ctx, 0, 62, 0, 100, [[0, '#ff5a4d'], [1, '#c3281f']]);
  rr(ctx, 56, 62, 16, 38, 3);
  ctx.fill();
  rr(ctx, 45, 73, 38, 16, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,10,10,0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  shine(ctx, 30, 46, 12, 2.6, 0, 0.55);
}

function jerky(ctx: Ctx): void {
  const strip = (x: number, y: number, rot: number, c: number): void => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-44, -10);
    ctx.bezierCurveTo(-24, -20, 18, -4, 44, -14);
    ctx.bezierCurveTo(52, -8, 50, 10, 42, 16);
    ctx.bezierCurveTo(16, 8, -22, 24, -44, 12);
    ctx.bezierCurveTo(-52, 6, -52, -4, -44, -10);
    ctx.closePath();
    fillStroke(ctx, lin(ctx, 0, -18, 0, 20, [[0, css(c, 0.28)], [0.5, css(c, 0)], [1, css(c, -0.4)]]));
    ctx.strokeStyle = 'rgba(255,214,170,0.5)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-34 + i * 20, -6 + (i % 2) * 6);
      ctx.quadraticCurveTo(-26 + i * 20, 0, -20 + i * 20, -2 + (i % 2) * 7);
      ctx.stroke();
    }
    ctx.restore();
  };
  strip(62, 82, -0.12, 0x7a3b1c);
  strip(66, 56, 0.1, 0x8a4624);
  // twine bow
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(60, 38);
  ctx.lineTo(62, 100);
  ctx.stroke();
  ctx.strokeStyle = '#e8cd8a';
  ctx.lineWidth = 3;
  ctx.stroke();
  dot(ctx, 61, 70, 6, '#e8cd8a');
}

function syringe(ctx: Ctx): void {
  ctx.save();
  ctx.translate(64, 64);
  ctx.rotate(-Math.PI / 4);
  // needle
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-62, 0);
  ctx.lineTo(-40, 0);
  ctx.stroke();
  ctx.strokeStyle = '#dfe6ee';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // barrel
  rr(ctx, -40, -14, 80, 28, 7);
  ctx.fillStyle = 'rgba(214,236,255,0.5)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = lin(ctx, 0, -14, 0, 14, [[0, '#d9ff6a'], [0.5, '#a6e22e'], [1, '#5f9e12']]);
  ctx.fillRect(-40, -14, 56, 28);
  ctx.restore();
  rr(ctx, -40, -14, 80, 28, 7);
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(30,30,30,0.7)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(-28 + i * 12, -14);
    ctx.lineTo(-28 + i * 12, -8 - (i % 2) * 3);
    ctx.stroke();
  }
  // flange + plunger
  rr(ctx, 38, -22, 8, 44, 3);
  fillStroke(ctx, '#e8e2d4', 2.4);
  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.lineTo(62, 0);
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#b9bfca';
  ctx.stroke();
  rr(ctx, 60, -13, 8, 26, 3);
  fillStroke(ctx, '#c93b3b', 2.4);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(-34, -10, 46, 4);
  ctx.restore();
}

function smokeBomb(ctx: Ctx): void {
  // smoke puffs
  for (const [x, y, r, a] of [[78, 26, 12, 0.85], [64, 18, 9, 0.7], [90, 36, 8, 0.7]] as [number, number, number, number][]) {
    dot(ctx, x, y, r, `rgba(214,220,232,${a})`, false);
  }
  // fuse
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(60, 48);
  ctx.quadraticCurveTo(60, 34, 72, 32);
  ctx.stroke();
  ctx.strokeStyle = '#d8b878';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  // spark
  ctx.fillStyle = '#ffd24a';
  poly(ctx, [[72, 22], [75, 29], [83, 30], [77, 35], [79, 43], [72, 38], [65, 43], [67, 35], [61, 30], [69, 29]]);
  ctx.fill();
  ctx.fillStyle = '#fff6c9';
  dot(ctx, 72, 33, 3, '#fff6c9', false);
  // bomb
  ctx.beginPath();
  ctx.arc(60, 78, 36, 0, Math.PI * 2);
  fillStroke(ctx, rad(ctx, 46, 62, 4, 44, [[0, '#6c7384'], [0.5, '#2b2f3a'], [1, '#101319']]));
  rr(ctx, 46, 38, 28, 14, 4);
  fillStroke(ctx, lin(ctx, 0, 38, 0, 52, [[0, '#9aa3b2'], [1, '#4d5463']]), 2.6);
  // band
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(60, 84, 34, 11, 0, 0.1, Math.PI - 0.1);
  ctx.stroke();
  shine(ctx, 44, 64, 9, 5, -0.7, 0.5);
}

function orb(ctx: Ctx, c1: number, c2: number): void {
  ctx.beginPath();
  ctx.arc(64, 66, 44, 0, Math.PI * 2);
  fillStroke(ctx, rad(ctx, 48, 48, 4, 54, [[0, css(c1, 0.6)], [0.4, css(c1, 0)], [1, css(c1, -0.55)]]), 3.6);
  // equator band
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 66, 43, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = lin(ctx, 0, 56, 0, 78, [[0, css(c2, 0.35)], [0.5, css(c2, 0)], [1, css(c2, -0.5)]]);
  ctx.fillRect(10, 56, 108, 22);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(10, 56, 108, 22);
  ctx.restore();
  // rivets
  for (const x of [24, 40, 88, 104]) dot(ctx, x, 67, 2.4, css(c2, 0.5));
  // glowing core latch
  ctx.beginPath();
  ctx.arc(64, 67, 13, 0, Math.PI * 2);
  fillStroke(ctx, rad(ctx, 64, 67, 1, 13, [[0, '#ffffff'], [0.5, css(c2, 0.55)], [1, css(c2, -0.1)]]), 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(64, 67, 20, 0, Math.PI * 2);
  ctx.stroke();
  shine(ctx, 44, 42, 11, 6, -0.7, 0.55);
  // sparkles
  ctx.fillStyle = css(c2, 0.7);
  poly(ctx, [[104, 22], [106, 29], [113, 31], [106, 33], [104, 40], [102, 33], [95, 31], [102, 29]]);
  ctx.fill();
}

function gearShape(ctx: Ctx, cx: number, cy: number, rOuter: number, rInner: number, teeth: number, hole: number, c: number): void {
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a = Math.PI / teeth;
    const pts: [number, number][] = [
      [a0 - a * 0.52, rInner],
      [a0 - a * 0.3, rOuter],
      [a0 + a * 0.3, rOuter],
      [a0 + a * 0.52, rInner],
    ];
    for (let j = 0; j < pts.length; j++) {
      const x = cx + Math.cos(pts[j][0]) * pts[j][1];
      const y = cy + Math.sin(pts[j][0]) * pts[j][1];
      if (i === 0 && j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
  fillStroke(ctx, lin(ctx, cx - rOuter, cy - rOuter, cx + rOuter, cy + rOuter, [[0, css(c, 0.55)], [0.5, css(c, 0)], [1, css(c, -0.5)]]), 3);
  // inner ring + hole
  ctx.beginPath();
  ctx.arc(cx, cy, rInner * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(70,40,5,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, hole, 0, Math.PI * 2);
  fillStroke(ctx, '#2a1f14', 2.6);
  // spokes
  ctx.strokeStyle = 'rgba(255,240,200,0.4)';
  ctx.lineWidth = 2;
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (hole + 3), cy + Math.sin(a) * (hole + 3));
    ctx.lineTo(cx + Math.cos(a) * rInner * 0.66, cy + Math.sin(a) * rInner * 0.66);
    ctx.stroke();
  }
}

function aetherGear(ctx: Ctx): void {
  gearShape(ctx, 48, 74, 40, 31, 10, 10, 0xd9a43a);
  gearShape(ctx, 94, 36, 24, 18, 8, 6, 0xb97c2a);
  // aether glint
  ctx.fillStyle = '#7dd3fc';
  poly(ctx, [[96, 78], [99, 87], [108, 90], [99, 93], [96, 102], [93, 93], [84, 90], [93, 87]]);
  ctx.fill();
}

function crystal(ctx: Ctx, c: number): void {
  const prism = (x: number, y: number, w: number, h: number, tilt: number, k: number): void => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    // left facet, right facet, tip
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(-w / 2, -h * 0.74);
    ctx.lineTo(0, -h);
    ctx.lineTo(0, 0);
    ctx.closePath();
    fillStroke(ctx, lin(ctx, -w / 2, -h, 0, 0, [[0, css(c, 0.72 + k)], [1, css(c, 0.18 + k)]]), 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h);
    ctx.lineTo(w / 2, -h * 0.74);
    ctx.lineTo(w / 2, 0);
    ctx.closePath();
    fillStroke(ctx, lin(ctx, 0, -h, w / 2, 0, [[0, css(c, -0.02 + k)], [1, css(c, -0.5 + k)]]), 3);
    ctx.restore();
  };
  // glow
  ctx.fillStyle = rad(ctx, 64, 70, 4, 56, [[0, css(c, 0.4) + ''], [1, 'rgba(0,0,0,0)']]);
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, 0, 128, 128);
  ctx.globalAlpha = 1;
  prism(36, 108, 26, 58, -0.28, 0);
  prism(92, 110, 28, 66, 0.3, 0);
  prism(64, 116, 36, 92, 0, 0.04);
  shine(ctx, 56, 42, 2.8, 12, 0.1, 0.7);
  ctx.fillStyle = '#ffffff';
  poly(ctx, [[102, 26], [104, 33], [111, 35], [104, 37], [102, 44], [100, 37], [93, 35], [100, 33]]);
  ctx.fill();
}

function herb(ctx: Ctx): void {
  const leaf = (x: number, y: number, rot: number, len: number, w: number, c: number): void => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(w, -len * 0.25, w * 0.9, -len * 0.75, 0, -len);
    ctx.bezierCurveTo(-w * 0.9, -len * 0.75, -w, -len * 0.25, 0, 0);
    fillStroke(ctx, lin(ctx, -w, 0, w, 0, [[0, css(c, 0.32)], [1, css(c, -0.38)]]), 3);
    ctx.strokeStyle = 'rgba(255,255,230,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(0, -len * 0.85);
    ctx.stroke();
    ctx.restore();
  };
  leaf(64, 108, -0.78, 78, 20, 0x3f9d3a);
  leaf(64, 108, 0.78, 78, 20, 0x4fae42);
  leaf(64, 108, -0.28, 92, 22, 0x58b948);
  leaf(64, 108, 0.26, 86, 21, 0x6cc653);
  // golden sun-flower bud
  dot(ctx, 64, 24, 11, rad(ctx, 62, 22, 1, 12, [[0, '#fff2a3'], [1, '#f2a516']]));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    dot(ctx, 64 + Math.cos(a) * 15, 24 + Math.sin(a) * 15, 4.2, '#ffd23f');
  }
  dot(ctx, 64, 24, 7, '#f59e0b');
  // twine
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(52, 104);
  ctx.lineTo(76, 104);
  ctx.stroke();
  ctx.strokeStyle = '#e8cd8a';
  ctx.lineWidth = 4;
  ctx.stroke();
}

function seal(ctx: Ctx, c1: number, c2: number): void {
  // ribbon tails
  poly(ctx, [[40, 76], [30, 118], [46, 108], [58, 120], [60, 80]]);
  fillStroke(ctx, lin(ctx, 0, 80, 0, 120, [[0, '#c0392b'], [1, '#7a1d14']]), 3);
  poly(ctx, [[68, 80], [70, 120], [82, 108], [98, 118], [88, 76]]);
  fillStroke(ctx, lin(ctx, 0, 80, 0, 120, [[0, '#d24a3a'], [1, '#8a2418']]), 3);
  ctx.beginPath();
  ctx.arc(64, 56, 42, 0, Math.PI * 2);
  fillStroke(ctx, rad(ctx, 48, 40, 4, 50, [[0, css(c1, 0.55)], [0.5, css(c1, 0)], [1, css(c1, -0.5)]]), 3.4);
  ctx.beginPath();
  ctx.arc(64, 56, 33, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(40,20,0,0.55)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // scalloped rim studs
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    dot(ctx, 64 + Math.cos(a) * 38, 56 + Math.sin(a) * 38, 2.2, css(c1, 0.55), false);
  }
  gearShape(ctx, 64, 56, 24, 18, 8, 6, c2);
  shine(ctx, 46, 34, 10, 4.5, -0.6, 0.5);
}


function coin(ctx: Ctx): void {
  const c = 0xe9b83c;
  // stack of two coins
  for (const [cx, cy, r] of [[44, 82, 30], [78, 58, 36]] as [number, number, number][]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    fillStroke(ctx, rad(ctx, cx - r * 0.4, cy - r * 0.45, 2, r * 1.25, [[0, css(c, 0.7)], [0.5, css(c, 0)], [1, css(c, -0.5)]]), 3.4);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(110,70,0,0.6)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,244,190,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  // crown mark on the big coin
  ctx.fillStyle = 'rgba(120,70,0,0.8)';
  poly(ctx, [[62, 66], [64, 50], [71, 60], [78, 46], [85, 60], [92, 50], [94, 66]]);
  ctx.fill();
  rr(ctx, 62, 66, 32, 5, 1.5);
  ctx.fill();
  shine(ctx, 62, 40, 10, 3.4, -0.7, 0.5);
}

// =====================================================================================================
// runes
// =====================================================================================================
function runePlate(ctx: Ctx, c: number): void {
  // glow
  ctx.save();
  ctx.fillStyle = rad(ctx, 64, 64, 20, 62, [[0, css(c, 0) + ''], [1, 'rgba(0,0,0,0)']]);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(0, 0, 128, 128);
  ctx.restore();
  // hexagonal stone
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
    const x = 64 + Math.cos(a) * 50;
    const y = 64 + Math.sin(a) * 50;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  fillStroke(ctx, rad(ctx, 50, 44, 4, 70, [[0, '#4a4f66'], [0.6, '#262a3c'], [1, '#14172a']]), 3.6);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
    const x = 64 + Math.cos(a) * 41;
    const y = 64 + Math.sin(a) * 41;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = css(c, 0.1);
  ctx.lineWidth = 3;
  ctx.shadowColor = css(c, 0.3);
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function runeGlow(ctx: Ctx, c: number): void {
  ctx.strokeStyle = css(c, 0.5);
  ctx.fillStyle = css(c, 0.35);
  ctx.shadowColor = css(c, 0.2);
  ctx.shadowBlur = 12;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function runeFlame(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath();
  ctx.moveTo(64, 28);
  ctx.bezierCurveTo(78, 46, 92, 56, 88, 76);
  ctx.bezierCurveTo(85, 94, 72, 100, 64, 100);
  ctx.bezierCurveTo(54, 100, 40, 94, 40, 76);
  ctx.bezierCurveTo(40, 64, 48, 58, 50, 48);
  ctx.bezierCurveTo(56, 54, 58, 58, 60, 60);
  ctx.bezierCurveTo(60, 48, 58, 38, 64, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(64, 62);
  ctx.bezierCurveTo(72, 72, 76, 78, 72, 88);
  ctx.bezierCurveTo(70, 93, 66, 94, 64, 94);
  ctx.bezierCurveTo(58, 94, 54, 90, 54, 84);
  ctx.bezierCurveTo(54, 76, 62, 72, 64, 62);
  ctx.fillStyle = '#fff6d6';
  ctx.fill();
  ctx.shadowBlur = 0;
}

function runeSnow(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 4.4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(64 + ca * 34, 64 + sa * 34);
    ctx.stroke();
    for (const t of [0.5, 0.78]) {
      const bx = 64 + ca * 34 * t;
      const by = 64 + sa * 34 * t;
      for (const s of [-1, 1]) {
        const b = a + s * 0.7;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(b) * 9, by + Math.sin(b) * 9);
        ctx.stroke();
      }
    }
  }
  dot(ctx, 64, 64, 5, '#ffffff', false);
  ctx.shadowBlur = 0;
}

function runeBolt(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  poly(ctx, [[74, 24], [44, 70], [62, 70], [52, 106], [86, 56], [67, 56]]);
  ctx.fill();
  ctx.stroke();
  poly(ctx, [[72, 38], [56, 66], [68, 66], [62, 88], [78, 60], [68, 60]]);
  ctx.fillStyle = '#fffbe0';
  ctx.fill();
  ctx.shadowBlur = 0;
}

function runeFang(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  // blood drop
  ctx.beginPath();
  ctx.moveTo(64, 26);
  ctx.bezierCurveTo(80, 52, 90, 64, 86, 78);
  ctx.bezierCurveTo(82, 94, 70, 100, 64, 100);
  ctx.bezierCurveTo(56, 100, 44, 94, 42, 78);
  ctx.bezierCurveTo(40, 64, 50, 52, 64, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // twin fangs
  ctx.fillStyle = '#fff4f0';
  ctx.shadowBlur = 0;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(64 + s * 20, 62);
    ctx.quadraticCurveTo(64 + s * 17, 80, 64 + s * 9, 94);
    ctx.quadraticCurveTo(64 + s * 8, 78, 64 + s * 4, 62);
    ctx.closePath();
    ctx.fill();
  }
}

function runeEye(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath();
  ctx.moveTo(22, 64);
  ctx.quadraticCurveTo(64, 20, 106, 64);
  ctx.quadraticCurveTo(64, 108, 22, 64);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  dot(ctx, 64, 64, 18, rad(ctx, 64, 64, 2, 18, [[0, '#ffffff'], [0.4, css(c, 0.3)], [1, css(c, -0.4)]]));
  dot(ctx, 64, 64, 6, '#121218', false);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.beginPath();
    ctx.moveTo(64 + dx * 22, 64 + dy * 22);
    ctx.lineTo(64 + dx * 32, 64 + dy * 32);
    ctx.stroke();
  }
}

function runeShield(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath();
  ctx.moveTo(64, 24);
  ctx.lineTo(94, 36);
  ctx.bezierCurveTo(96, 66, 88, 88, 64, 104);
  ctx.bezierCurveTo(40, 88, 32, 66, 34, 36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = css(c, 0.75);
  rr(ctx, 60, 40, 8, 50, 2);
  ctx.fill();
  rr(ctx, 44, 54, 40, 8, 2);
  ctx.fill();
}

function runeWind(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 6;
  const swirl = (y: number, len: number, curl: number): void => {
    ctx.beginPath();
    ctx.moveTo(26, y);
    ctx.bezierCurveTo(26 + len * 0.5, y - 6, 26 + len, y - 6, 26 + len, y - curl * 0.4);
    ctx.arc(26 + len, y - curl, curl * 0.6, Math.PI / 2, -Math.PI * 0.75, true);
    ctx.stroke();
  };
  swirl(46, 52, 14);
  swirl(66, 62, 16);
  swirl(86, 46, 13);
  ctx.shadowBlur = 0;
}

function runeThorn(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(30, 98);
  ctx.bezierCurveTo(30, 60, 64, 80, 70, 40);
  ctx.bezierCurveTo(72, 30, 80, 28, 90, 30);
  ctx.stroke();
  ctx.shadowBlur = 0;
  const thorn = (x: number, y: number, a: number, l: number): void => {
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a + 1.57) * 5, y - Math.sin(a + 1.57) * 5);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.lineTo(x + Math.cos(a + 1.57) * 5, y + Math.sin(a + 1.57) * l * 0 + Math.sin(a + 1.57) * 5);
    ctx.closePath();
    ctx.fillStyle = css(c, 0.7);
    ctx.fill();
    ctx.strokeStyle = css(c, 0.2);
    ctx.lineWidth = 2;
    ctx.stroke();
  };
  thorn(36, 86, 0.2, 22);
  thorn(44, 72, -2.7, 20);
  thorn(58, 74, 0.35, 20);
  thorn(66, 56, -2.6, 22);
  thorn(70, 44, 0.1, 22);
  thorn(78, 32, -1.6, 18);
}

// =====================================================================================================
// headgear
// =====================================================================================================
function tricorn(ctx: Ctx, p: GlyphPalette): void {
  // rear brim wings
  ctx.beginPath();
  ctx.moveTo(10, 86);
  ctx.quadraticCurveTo(24, 58, 50, 50);
  ctx.lineTo(78, 50);
  ctx.quadraticCurveTo(104, 58, 118, 86);
  ctx.quadraticCurveTo(64, 112, 10, 86);
  ctx.closePath();
  fillStroke(ctx, body(ctx, p.c1, 0, 40, 128, 112));
  // crown
  ctx.beginPath();
  ctx.moveTo(36, 66);
  ctx.quadraticCurveTo(40, 30, 64, 28);
  ctx.quadraticCurveTo(88, 30, 92, 66);
  ctx.quadraticCurveTo(64, 78, 36, 66);
  ctx.closePath();
  fillStroke(ctx, body(ctx, p.c1, 30, 28, 100, 80));
  // trim along the brim
  ctx.strokeStyle = css(p.c2);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(12, 87);
  ctx.quadraticCurveTo(64, 112, 116, 87);
  ctx.stroke();
  // band + cockade
  ctx.strokeStyle = css(p.c2, -0.15);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(38, 62);
  ctx.quadraticCurveTo(64, 74, 90, 62);
  ctx.stroke();
  dot(ctx, 64, 70, 7, css(p.c2, 0.25));
  dot(ctx, 64, 70, 3, css(p.c2, -0.4), false);
  shine(ctx, 50, 42, 8, 3, -0.7, 0.45);
}

function tophat(ctx: Ctx, p: GlyphPalette): void {
  // brim
  ctx.beginPath();
  ctx.ellipse(64, 92, 52, 15, 0, 0, Math.PI * 2);
  fillStroke(ctx, body(ctx, p.c1, 0, 70, 128, 110));
  // crown
  ctx.beginPath();
  ctx.moveTo(38, 88);
  ctx.lineTo(40, 24);
  ctx.quadraticCurveTo(64, 14, 88, 24);
  ctx.lineTo(90, 88);
  ctx.quadraticCurveTo(64, 102, 38, 88);
  ctx.closePath();
  fillStroke(ctx, lin(ctx, 38, 0, 90, 0, [[0, css(p.c1, 0.4)], [0.35, css(p.c1, 0)], [1, css(p.c1, -0.5)]]));
  ctx.beginPath();
  ctx.ellipse(64, 26, 25, 8, 0, 0, Math.PI * 2);
  fillStroke(ctx, css(p.c1, 0.28), 3);
  // band
  ctx.beginPath();
  ctx.moveTo(39, 70);
  ctx.quadraticCurveTo(64, 84, 89, 70);
  ctx.lineTo(90, 84);
  ctx.quadraticCurveTo(64, 98, 38, 84);
  ctx.closePath();
  fillStroke(ctx, lin(ctx, 0, 70, 0, 92, [[0, css(p.c2, 0.25)], [1, css(p.c2, -0.4)]]), 2.6);
  rr(ctx, 56, 76, 16, 16, 3);
  fillStroke(ctx, css(p.c2, 0.45), 2.4);
  rr(ctx, 61, 80, 6, 8, 1.5);
  fillStroke(ctx, '#2a2118', 1.4);
  shine(ctx, 49, 52, 3, 18, 0.05, 0.45);
}

function hood(ctx: Ctx, p: GlyphPalette): void {
  ctx.beginPath();
  ctx.moveTo(14, 108);
  ctx.bezierCurveTo(14, 70, 28, 36, 58, 18);
  ctx.bezierCurveTo(70, 12, 92, 30, 98, 56);
  ctx.bezierCurveTo(112, 70, 116, 92, 114, 108);
  ctx.quadraticCurveTo(64, 120, 14, 108);
  ctx.closePath();
  fillStroke(ctx, body(ctx, p.c1, 0, 10, 128, 120));
  // dark opening
  ctx.beginPath();
  ctx.moveTo(38, 100);
  ctx.bezierCurveTo(30, 70, 44, 44, 64, 40);
  ctx.bezierCurveTo(84, 44, 94, 70, 90, 100);
  ctx.quadraticCurveTo(64, 110, 38, 100);
  ctx.closePath();
  fillStroke(ctx, rad(ctx, 64, 74, 4, 40, [[0, '#07060b'], [1, '#1c1726']]), 3);
  // glowing eyes
  ctx.fillStyle = css(p.c2, 0.4);
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.ellipse(54, 72, 4, 2.4, 0.2, 0, Math.PI * 2);
  ctx.ellipse(74, 72, 4, 2.4, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // trim line along the opening + fabric folds
  ctx.strokeStyle = css(p.c2);
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(38, 100);
  ctx.bezierCurveTo(30, 70, 44, 44, 64, 40);
  ctx.bezierCurveTo(84, 44, 94, 70, 90, 100);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(26, 100);
  ctx.quadraticCurveTo(24, 70, 40, 44);
  ctx.moveTo(102, 100);
  ctx.quadraticCurveTo(106, 76, 92, 50);
  ctx.stroke();
}

function helmBase(ctx: Ctx, p: GlyphPalette): void {
  ctx.beginPath();
  ctx.moveTo(26, 104);
  ctx.lineTo(24, 62);
  ctx.bezierCurveTo(24, 30, 42, 16, 64, 16);
  ctx.bezierCurveTo(86, 16, 104, 30, 104, 62);
  ctx.lineTo(102, 104);
  ctx.quadraticCurveTo(64, 112, 26, 104);
  ctx.closePath();
  fillStroke(ctx, lin(ctx, 24, 0, 104, 0, [[0, css(p.c1, 0.45)], [0.35, css(p.c1, 0.05)], [0.7, css(p.c1, -0.25)], [1, css(p.c1, -0.55)]]));
  // central ridge
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 18);
  ctx.lineTo(64, 56);
  ctx.stroke();
  // visor
  ctx.beginPath();
  ctx.moveTo(28, 60);
  ctx.lineTo(100, 60);
  ctx.lineTo(98, 76);
  ctx.lineTo(76, 76);
  ctx.lineTo(76, 70);
  ctx.lineTo(52, 70);
  ctx.lineTo(52, 76);
  ctx.lineTo(30, 76);
  ctx.closePath();
  fillStroke(ctx, '#0b0a10', 2.6);
  ctx.fillStyle = css(p.c2, 0.1);
  ctx.fillRect(34, 64, 22, 3);
  ctx.fillRect(72, 64, 22, 3);
  // vents + rim
  ctx.fillStyle = 'rgba(10,8,14,0.85)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(60 + (i % 2) * 8, 86 + Math.floor(i / 2) * 8, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = css(p.c2);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(26, 103);
  ctx.quadraticCurveTo(64, 111, 102, 103);
  ctx.stroke();
  shine(ctx, 40, 36, 7, 3, -0.9, 0.5);
}

function helm(ctx: Ctx, p: GlyphPalette): void {
  helmBase(ctx, p);
}

function crownHelm(ctx: Ctx, p: GlyphPalette): void {
  helmBase(ctx, p);
  // crown spikes
  const spike = (x: number, h: number, w: number): void => {
    ctx.beginPath();
    ctx.moveTo(x - w, 28);
    ctx.lineTo(x, 28 - h);
    ctx.lineTo(x + w, 28);
    ctx.closePath();
    fillStroke(ctx, lin(ctx, x - w, 0, x + w, 0, [[0, css(p.c2, 0.5)], [1, css(p.c2, -0.3)]]), 2.8);
  };
  ctx.beginPath();
  ctx.moveTo(30, 34);
  ctx.quadraticCurveTo(64, 20, 98, 34);
  ctx.lineTo(98, 26);
  ctx.quadraticCurveTo(64, 12, 30, 26);
  ctx.closePath();
  fillStroke(ctx, lin(ctx, 0, 14, 0, 36, [[0, css(p.c2, 0.45)], [1, css(p.c2, -0.35)]]), 2.8);
  spike(34, 18, 7);
  spike(49, 24, 7);
  spike(64, 30, 8);
  spike(79, 24, 7);
  spike(94, 18, 7);
  dot(ctx, 64, 28, 4.2, '#e11d48');
}

function bandana(ctx: Ctx, p: GlyphPalette): void {
  // tails
  poly(ctx, [[92, 70], [122, 66], [112, 84], [124, 100], [96, 92]]);
  fillStroke(ctx, body(ctx, p.c1, 90, 64, 126, 100), 3);
  // band wrapping the head
  ctx.beginPath();
  ctx.moveTo(8, 60);
  ctx.quadraticCurveTo(64, 28, 98, 56);
  ctx.lineTo(100, 84);
  ctx.quadraticCurveTo(54, 56, 10, 88);
  ctx.closePath();
  fillStroke(ctx, body(ctx, p.c1, 0, 30, 110, 90));
  // pattern dots
  ctx.fillStyle = css(p.c2, 0.1);
  for (const [x, y] of [[26, 70], [40, 62], [56, 60], [72, 64], [86, 70], [34, 78], [50, 70], [66, 72], [80, 78]] as [number, number][]) {
    ctx.beginPath();
    ctx.arc(x, y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // knot
  ctx.beginPath();
  ctx.ellipse(98, 72, 11, 13, 0.3, 0, Math.PI * 2);
  fillStroke(ctx, body(ctx, p.c1, 86, 58, 112, 88), 3);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(92, 66);
  ctx.quadraticCurveTo(100, 72, 94, 80);
  ctx.stroke();
}

function plumed(ctx: Ctx, p: GlyphPalette): void {
  // feather behind
  ctx.beginPath();
  ctx.moveTo(60, 56);
  ctx.bezierCurveTo(78, 14, 112, 4, 122, 28);
  ctx.bezierCurveTo(112, 22, 96, 28, 86, 42);
  ctx.bezierCurveTo(94, 38, 108, 40, 112, 48);
  ctx.bezierCurveTo(98, 44, 84, 52, 76, 64);
  ctx.closePath();
  fillStroke(ctx, lin(ctx, 60, 10, 122, 60, [[0, css(p.c2, 0.55)], [1, css(p.c2, -0.1)]]), 3);
  ctx.strokeStyle = css(p.c2, 0.75);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(62, 58);
  ctx.bezierCurveTo(80, 30, 100, 20, 118, 26);
  ctx.stroke();
  // crown
  ctx.beginPath();
  ctx.moveTo(34, 76);
  ctx.quadraticCurveTo(36, 36, 64, 34);
  ctx.quadraticCurveTo(92, 36, 94, 76);
  ctx.closePath();
  fillStroke(ctx, body(ctx, p.c1, 30, 34, 100, 80));
  // wide brim
  ctx.beginPath();
  ctx.ellipse(64, 84, 58, 16, -0.05, 0, Math.PI * 2);
  fillStroke(ctx, body(ctx, p.c1, 0, 66, 128, 104));
  ctx.beginPath();
  ctx.moveTo(34, 74);
  ctx.quadraticCurveTo(64, 86, 94, 74);
  ctx.lineTo(95, 83);
  ctx.quadraticCurveTo(64, 96, 33, 83);
  ctx.closePath();
  fillStroke(ctx, css(p.c2, -0.05), 2.4);
  dot(ctx, 56, 84, 5.4, css(p.c2, 0.6));
  shine(ctx, 50, 50, 7, 3, -0.8, 0.4);
}

// =====================================================================================================
// body armour
// =====================================================================================================
function torsoPath(ctx: Ctx, wide = 0): void {
  ctx.beginPath();
  ctx.moveTo(42 - wide * 0.4, 20);
  ctx.quadraticCurveTo(22 - wide, 24, 14 - wide, 42);
  ctx.quadraticCurveTo(10 - wide, 64, 20 - wide * 0.5, 74);
  ctx.lineTo(28, 108);
  ctx.quadraticCurveTo(64, 120, 100, 108);
  ctx.lineTo(108 + wide * 0.5, 74);
  ctx.quadraticCurveTo(118 + wide, 64, 114 + wide, 42);
  ctx.quadraticCurveTo(106 + wide, 24, 86 + wide * 0.4, 20);
  ctx.quadraticCurveTo(64, 40, 42 - wide * 0.4, 20);
  ctx.closePath();
}

function brigandine(ctx: Ctx, p: GlyphPalette): void {
  torsoPath(ctx);
  fillStroke(ctx, body(ctx, p.c1, 10, 20, 120, 112));
  // plates rows with rivets
  ctx.save();
  torsoPath(ctx);
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2.2;
  for (let y = 54; y < 112; y += 14) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.quadraticCurveTo(64, y + 8, 118, y);
    ctx.stroke();
  }
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      dot(ctx, 30 + c * 14 + (r % 2) * 7, 60 + r * 14 + 3, 2.2, css(p.c2, 0.35), false);
    }
  }
  ctx.restore();
  // lacing at the throat
  ctx.strokeStyle = css(p.c2, 0.1);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 38);
  ctx.lineTo(64, 56);
  for (let i = 0; i < 3; i++) {
    ctx.moveTo(56, 40 + i * 6);
    ctx.lineTo(72, 46 + i * 6);
    ctx.moveTo(72, 40 + i * 6);
    ctx.lineTo(56, 46 + i * 6);
  }
  ctx.stroke();
  // belt
  rr(ctx, 26, 96, 76, 11, 3);
  fillStroke(ctx, lin(ctx, 0, 96, 0, 107, [[0, css(p.c2, 0.1)], [1, css(p.c2, -0.45)]]), 2.4);
  rr(ctx, 56, 94, 16, 15, 3);
  fillStroke(ctx, css(p.c2, 0.5), 2.2);
}

function harness(ctx: Ctx, p: GlyphPalette): void {
  torsoPath(ctx);
  fillStroke(ctx, body(ctx, p.c1, 10, 20, 120, 112));
  // crossing straps
  ctx.save();
  torsoPath(ctx);
  ctx.clip();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(26, 14);
  ctx.lineTo(96, 118);
  ctx.moveTo(102, 14);
  ctx.lineTo(32, 118);
  ctx.stroke();
  ctx.strokeStyle = css(p.c2, -0.25);
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = css(p.c2, 0.35);
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 6]);
  ctx.beginPath();
  ctx.moveTo(26, 14);
  ctx.lineTo(96, 118);
  ctx.moveTo(102, 14);
  ctx.lineTo(32, 118);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // gear emblem
  gearShape(ctx, 64, 62, 17, 12.5, 8, 4.5, p.c2);
  // shoulder cogs
  gearShape(ctx, 28, 36, 10, 7.5, 6, 2.6, p.c2);
  gearShape(ctx, 100, 36, 10, 7.5, 6, 2.6, p.c2);
}

function sunplate(ctx: Ctx, p: GlyphPalette): void {
  torsoPath(ctx, 4);
  fillStroke(ctx, lin(ctx, 10, 20, 120, 112, [[0, css(p.c1, 0.65)], [0.4, css(p.c1, 0.05)], [1, css(p.c1, -0.5)]]));
  // pauldron rims
  ctx.strokeStyle = css(p.c2);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(18, 54);
  ctx.quadraticCurveTo(26, 30, 44, 24);
  ctx.moveTo(110, 54);
  ctx.quadraticCurveTo(102, 30, 84, 24);
  ctx.stroke();
  // centre ridge
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 44);
  ctx.lineTo(64, 108);
  ctx.stroke();
  // sun emblem
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    poly(ctx, [
      [64 + Math.cos(a - 0.14) * 14, 66 + Math.sin(a - 0.14) * 14],
      [64 + Math.cos(a) * 25, 66 + Math.sin(a) * 25],
      [64 + Math.cos(a + 0.14) * 14, 66 + Math.sin(a + 0.14) * 14],
    ]);
    fillStroke(ctx, css(p.c2, 0.2), 1.6);
  }
  dot(ctx, 64, 66, 13, rad(ctx, 60, 62, 1, 14, [[0, '#fff8c6'], [1, css(p.c2, 0)]]));
  // lower plates
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(26, 94);
  ctx.quadraticCurveTo(64, 104, 102, 94);
  ctx.stroke();
}

function mantle(ctx: Ctx, p: GlyphPalette): void {
  // cloak: draped shoulders with hood folds
  ctx.beginPath();
  ctx.moveTo(40, 18);
  ctx.quadraticCurveTo(10, 28, 8, 70);
  ctx.quadraticCurveTo(6, 104, 22, 116);
  ctx.lineTo(40, 106);
  ctx.lineTo(54, 118);
  ctx.lineTo(64, 106);
  ctx.lineTo(74, 118);
  ctx.lineTo(88, 106);
  ctx.lineTo(106, 116);
  ctx.quadraticCurveTo(122, 104, 120, 70);
  ctx.quadraticCurveTo(118, 28, 88, 18);
  ctx.quadraticCurveTo(64, 30, 40, 18);
  ctx.closePath();
  fillStroke(ctx, body(ctx, p.c1, 6, 18, 122, 118));
  // inner opening
  ctx.beginPath();
  ctx.moveTo(42, 20);
  ctx.quadraticCurveTo(64, 36, 86, 20);
  ctx.lineTo(80, 72);
  ctx.quadraticCurveTo(64, 82, 48, 72);
  ctx.closePath();
  fillStroke(ctx, lin(ctx, 0, 20, 0, 80, [[0, '#0c0a12'], [1, '#27203a']]), 3);
  // folds
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(30, 40);
  ctx.quadraticCurveTo(24, 76, 36, 104);
  ctx.moveTo(98, 40);
  ctx.quadraticCurveTo(104, 76, 92, 104);
  ctx.moveTo(52, 80);
  ctx.lineTo(50, 106);
  ctx.moveTo(76, 80);
  ctx.lineTo(78, 106);
  ctx.stroke();
  // glowing clasp
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 12;
  dot(ctx, 64, 74, 7, rad(ctx, 64, 74, 1, 8, [[0, '#ffffff'], [1, css(p.c2, 0.1)]]));
  ctx.shadowBlur = 0;
}

function aegis(ctx: Ctx, p: GlyphPalette): void {
  // big pauldrons
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(64 + s * 46, 40, 22, 17, s * -0.5, 0, Math.PI * 2);
    fillStroke(ctx, body(ctx, p.c1, 64 + s * 24, 20, 64 + s * 68, 60));
    ctx.strokeStyle = css(p.c2);
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(64 + s * 46, 40, 14, 10, s * -0.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  torsoPath(ctx, -12);
  fillStroke(ctx, lin(ctx, 20, 20, 110, 112, [[0, css(p.c1, 0.5)], [0.45, css(p.c1, 0)], [1, css(p.c1, -0.55)]]));
  // gorget
  ctx.beginPath();
  ctx.moveTo(44, 20);
  ctx.quadraticCurveTo(64, 36, 84, 20);
  ctx.lineTo(80, 36);
  ctx.quadraticCurveTo(64, 48, 48, 36);
  ctx.closePath();
  fillStroke(ctx, css(p.c2, -0.1), 2.6);
  // tabard cross with glowing eye
  ctx.fillStyle = css(p.c2, -0.2);
  rr(ctx, 56, 44, 16, 64, 3);
  ctx.fill();
  rr(ctx, 38, 60, 52, 14, 3);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.shadowColor = css(p.c2, 0.5);
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(64, 67, 10, 6, 0, 0, Math.PI * 2);
  fillStroke(ctx, css(p.c2, 0.7), 2);
  ctx.shadowBlur = 0;
  dot(ctx, 64, 67, 3, '#201010', false);
  // lower plates
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(28, 92);
  ctx.quadraticCurveTo(64, 104, 100, 92);
  ctx.stroke();
}

// =====================================================================================================
// registry
// =====================================================================================================
export type GlyphFn = (ctx: Ctx, p: GlyphPalette) => void;

function pondFish(ctx: Ctx): void {
  ctx.beginPath(); ctx.moveTo(38, 64); ctx.lineTo(14, 42); ctx.lineTo(17, 86); ctx.closePath(); fillStroke(ctx, '#478c9b');
  ctx.beginPath(); ctx.ellipse(69, 64, 38, 23, 0, 0, Math.PI * 2); fillStroke(ctx, body(ctx, 0x78c3ca), 3);
  ctx.beginPath(); ctx.moveTo(56, 43); ctx.lineTo(67, 31); ctx.lineTo(78, 43); ctx.closePath(); fillStroke(ctx, '#478c9b');
  ctx.beginPath(); ctx.arc(78, 64, 15, -.9, .9); ctx.strokeStyle = '#376a78'; ctx.lineWidth = 2; ctx.stroke();
  dot(ctx, 93, 58, 3.5, '#1a2732', false);
}

export const ITEM_GLYPHS: Record<string, GlyphFn> = {
  health_potion: (c) => flask(c, 0xe0303f, 'cross'),
  medkit: (c) => medkit(c),
  beast_treat: (c) => jerky(c),
  pond_fish: (c) => pondFish(c),
  adrenaline: (c) => syringe(c),
  accuracy_booster: (c) => flask(c, 0x2fa9ff, 'eye'),
  smoke_bomb: (c) => smokeBomb(c),
  capture_snare: (c) => orb(c, 0x14b8a6, 0xe2e8f0),
  silver_snare: (c) => orb(c, 0xc7d2e0, 0x38bdf8),
  master_snare: (c) => orb(c, 0xa855f7, 0xfbbf24),
  aether_gear: (c) => aetherGear(c),
  aether_shard: (c) => crystal(c, 0x38bdf8),
  sunleaf_herb: (c) => herb(c),
  foundry_seal: (c) => seal(c, 0xc9a24a, 0x8b5a1c),
  crowns: (c) => coin(c),
};

export const RUNE_GLYPHS: Record<string, (ctx: Ctx, c: number) => void> = {
  blaze_edge: runeFlame,
  frost_coil: runeSnow,
  voltaic_surge: runeBolt,
  vampiric_siphon: runeFang,
  deadeye_rune: runeEye,
  bulwark_ward: runeShield,
  gale_strider: runeWind,
  thorns_aegis: runeThorn,
};

export function drawRune(ctx: Ctx, id: string, color: number): void {
  runePlate(ctx, color);
  (RUNE_GLYPHS[id] ?? runeFlame)(ctx, color);
}

export const HEAD_GLYPHS: Record<string, GlyphFn> = {
  tricorn,
  tophat,
  hood,
  helm,
  crown_helm: crownHelm,
  bandana,
  plumed_cavalier: plumed,
};

export const BODY_GLYPHS: Record<string, GlyphFn> = {
  brigandine_vest: brigandine,
  clockwork_harness: harness,
  sunspire_plate: sunplate,
  shadow_mantle: mantle,
  inquisitor_aegis: aegis,
};

/** generic fallback glyphs so unknown ids still get a sensible picture */
export function fallbackGlyph(ctx: Ctx, kind: 'gear' | 'item', p: GlyphPalette): void {
  if (kind === 'gear') brigandine(ctx, p);
  else flask(ctx, p.c1, 'none');
}

// =====================================================================================================
// lair runes (mythic weapon runes) and lair keys
// =====================================================================================================
function runeLeaf(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath(); // stem
  ctx.moveTo(64, 104);
  ctx.bezierCurveTo(60, 84, 68, 68, 64, 46);
  ctx.stroke();
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(64, 74 - (s > 0 ? 8 : 0));
    ctx.bezierCurveTo(64 + s * 12, 52, 64 + s * 34, 52, 64 + s * 38, 66);
    ctx.bezierCurveTo(64 + s * 30, 80, 64 + s * 12, 80, 64, 74 - (s > 0 ? 8 : 0));
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath(); // bud
  ctx.arc(64, 40, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6c8';
  ctx.fill();
  ctx.shadowBlur = 0;
}

function runeSting(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 8;
  ctx.beginPath(); // the curled tail
  ctx.moveTo(40, 104);
  ctx.bezierCurveTo(28, 78, 40, 48, 68, 40);
  ctx.bezierCurveTo(88, 36, 96, 56, 84, 66);
  ctx.stroke();
  poly(ctx, [[80, 62], [96, 62], [88, 84]]); // the sting
  ctx.fillStyle = '#fff6d6';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.stroke();
  dot(ctx, 88, 90, 4, css(c, 0.4), false);
  ctx.shadowBlur = 0;
}

function runeWyrm(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath(); // a great curved fang
  ctx.moveTo(40, 26);
  ctx.bezierCurveTo(88, 26, 94, 70, 70, 106);
  ctx.bezierCurveTo(70, 80, 56, 56, 40, 26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 3.6;
  for (const [x, y, l] of [[34, 40, 22], [34, 54, 28], [38, 68, 20]] as [number, number, number][]) {
    ctx.beginPath(); // icicles hanging off it
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6, y + l);
    ctx.lineTo(x + 6, y + 2);
    ctx.closePath();
    ctx.fillStyle = css(c, 0.55);
    ctx.fill();
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

function runeMagma(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath();
  ctx.moveTo(64, 104);
  ctx.bezierCurveTo(20, 74, 22, 38, 46, 36);
  ctx.bezierCurveTo(58, 35, 64, 44, 64, 50);
  ctx.bezierCurveTo(64, 44, 70, 35, 82, 36);
  ctx.bezierCurveTo(106, 38, 108, 74, 64, 104);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#fff1c2'; // molten cracks
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(64, 52);
  ctx.lineTo(58, 64);
  ctx.lineTo(68, 72);
  ctx.lineTo(60, 86);
  ctx.moveTo(68, 72);
  ctx.lineTo(80, 68);
  ctx.moveTo(58, 64);
  ctx.lineTo(46, 62);
  ctx.stroke();
}

function runeHydra(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 6.5;
  for (const [x, bend] of [[38, -16], [64, 0], [90, 16]] as [number, number][]) {
    ctx.beginPath(); // three necks
    ctx.moveTo(64, 104);
    ctx.bezierCurveTo(64, 84, x + bend, 76, x, 52);
    ctx.stroke();
    dot(ctx, x, 46, 9, css(c, 0.35), true);
    dot(ctx, x + 3, 44, 2.2, '#201010', false);
  }
  ctx.shadowBlur = 0;
}

function runeStormWing(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath(); // one great wing
  ctx.moveTo(26, 96);
  ctx.bezierCurveTo(22, 54, 52, 28, 100, 26);
  ctx.bezierCurveTo(88, 38, 84, 48, 82, 56);
  ctx.bezierCurveTo(92, 52, 96, 54, 98, 54);
  ctx.bezierCurveTo(86, 66, 76, 72, 70, 80);
  ctx.bezierCurveTo(78, 78, 82, 78, 86, 80);
  ctx.bezierCurveTo(70, 96, 50, 100, 26, 96);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  poly(ctx, [[66, 36], [48, 66], [62, 66], [54, 92], [78, 58], [64, 58]]);
  ctx.fillStyle = '#fffbe0';
  ctx.fill();
}

function runeMoon(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath(); // blood moon crescent
  ctx.arc(64, 66, 34, -2.2, 2.2, false);
  ctx.bezierCurveTo(56, 92, 56, 40, 64 + Math.cos(-2.2) * 34, 66 + Math.sin(-2.2) * 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (const s of [-1, 1]) {
    poly(ctx, [[64 + s * 12, 34], [64 + s * 22, 14], [64 + s * 26, 38]]); // oni horns
    ctx.fillStyle = '#fff3ee';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  dot(ctx, 84, 66, 5, '#fff3ee', false);
  ctx.shadowBlur = 0;
}

function runeTide(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 6;
  ctx.beginPath(); // a curling wave
  ctx.moveTo(24, 92);
  ctx.bezierCurveTo(30, 52, 62, 30, 88, 44);
  ctx.bezierCurveTo(104, 54, 98, 76, 84, 74);
  ctx.bezierCurveTo(74, 72, 72, 60, 82, 58);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(26, 106);
  ctx.bezierCurveTo(48, 92, 68, 108, 104, 94);
  ctx.stroke();
  dot(ctx, 40, 54, 4, css(c, 0.5), false);
  dot(ctx, 50, 40, 3, css(c, 0.5), false);
  ctx.shadowBlur = 0;
}

function runeHalo(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.beginPath();
  ctx.ellipse(64, 36, 26, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(64 + s * 6, 70 - i * 3);
      ctx.quadraticCurveTo(64 + s * (30 + i * 8), 52 + i * 12, 64 + s * (40 + i * 10), 66 + i * 14);
      ctx.quadraticCurveTo(64 + s * (24 + i * 4), 70 + i * 8, 64 + s * 6, 70 - i * 3);
      ctx.fill();
      ctx.stroke();
    }
  }
  dot(ctx, 64, 72, 8, '#fffbe0', false);
  ctx.shadowBlur = 0;
}

function runeHorizon(ctx: Ctx, c: number): void {
  runeGlow(ctx, c);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(64, 64, 42, 14, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(64, 64, 30, 9, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  dot(ctx, 64, 64, 15, '#07040f', true);
  ctx.strokeStyle = css(c, 0.5);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(64, 64, 17.5, 0, Math.PI * 2);
  ctx.stroke();
}

Object.assign(RUNE_GLYPHS, {
  heartwood_bloom: runeLeaf,
  sunsting_venom: runeSting,
  wyrmfrost_fang: runeWyrm,
  magma_heart: runeMagma,
  hydra_bloom: runeHydra,
  stormglass_wing: runeStormWing,
  oni_crimson_moon: runeMoon,
  abyssal_tide: runeTide,
  gilded_halo: runeHalo,
  event_horizon: runeHorizon,
});

// ---- the keys: one diagonal key whose bow differs on every island ----
type Bow = (ctx: Ctx, p: GlyphPalette) => void;
function keyGlyph(ctx: Ctx, p: GlyphPalette, bow: Bow): void {
  ctx.save();
  ctx.translate(62, 66);
  ctx.rotate(0.62);
  // the shaft and bit
  rr(ctx, -5, -24, 10, 74, 4);
  fillStroke(ctx, lin(ctx, -5, 0, 5, 0, [[0, css(p.c1, 0.5)], [0.5, css(p.c1, 0)], [1, css(p.c1, -0.45)]]), 3);
  rr(ctx, 5, 28, 15, 8, 2);
  fillStroke(ctx, body(ctx, p.c1, 5, 28, 20, 36), 2.6);
  rr(ctx, 5, 40, 10, 8, 2);
  fillStroke(ctx, body(ctx, p.c1, 5, 40, 15, 48), 2.6);
  ctx.save();
  ctx.translate(0, -36);
  bow(ctx, p);
  ctx.restore();
  ctx.restore();
}

const bowCog: Bow = (ctx, p) => {
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    rr(ctx, -4, -21, 8, 9, 2);
    fillStroke(ctx, css(p.c1, -0.1), 2.2);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  fillStroke(ctx, body(ctx, p.c1, -16, -16, 16, 16), 3);
  dot(ctx, 0, 0, 6.5, '#2a1c10', true);
  dot(ctx, 0, 0, 3, css(p.c2, 0.2), false);
};
const bowAnkh: Bow = (ctx, p) => {
  ctx.beginPath();
  ctx.ellipse(0, -2, 13, 17, 0, 0, Math.PI * 2);
  ctx.lineWidth = 9;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = css(p.c1, 0.25);
  ctx.stroke();
  rr(ctx, -15, 12, 30, 7, 3);
  fillStroke(ctx, body(ctx, p.c1, -15, 12, 15, 19), 2.4);
  dot(ctx, 0, -4, 4, css(p.c2, 0.4), false);
};
const bowAnchor: Bow = (ctx, p) => {
  ctx.beginPath();
  ctx.arc(0, -12, 6.5, 0, Math.PI * 2);
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = css(p.c1, 0.35);
  ctx.stroke();
  rr(ctx, -15, -2, 30, 6, 3);
  fillStroke(ctx, body(ctx, p.c1, -15, -2, 15, 4), 2.4);
  ctx.beginPath();
  ctx.arc(0, 4, 16, 0.15, Math.PI - 0.15);
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = css(p.c1, 0.2);
  ctx.stroke();
  for (const s of [-1, 1]) {
    poly(ctx, [[s * 16, 8], [s * 22, 3], [s * 20, 13]]);
    fillStroke(ctx, css(p.c2, 0.1), 2);
  }
};
const bowForge: Bow = (ctx, p) => {
  rr(ctx, -19, -11, 38, 20, 4);
  fillStroke(ctx, lin(ctx, 0, -11, 0, 9, [[0, '#4a4350'], [1, '#1a1620']]), 3);
  rr(ctx, -17, -11, 34, 6, 3);
  ctx.save();
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 10;
  fillStroke(ctx, lin(ctx, 0, -11, 0, -5, [[0, '#fff3c0'], [1, css(p.c2, 0)]]), 1.6);
  ctx.restore();
  poly(ctx, [[19, -6], [30, 0], [19, 6]]);
  fillStroke(ctx, css(p.c2, 0.1), 2.2);
};
const bowSpore: Bow = (ctx, p) => {
  rr(ctx, -6, -20, 12, 8, 3);
  fillStroke(ctx, '#d9a56a', 2.4);
  ctx.beginPath();
  ctx.arc(0, -2, 15, 0, Math.PI * 2);
  fillStroke(ctx, 'rgba(214,246,222,0.55)', 3);
  ctx.save();
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 9;
  dot(ctx, 0, -2, 8, rad(ctx, -2, -4, 1, 9, [[0, '#ffffff'], [1, css(p.c2, 0)]]), false);
  ctx.restore();
  for (const [x, y] of [[-6, 3], [5, 6], [6, -8], [-7, -9]]) dot(ctx, x, y, 2, css(p.c1, 0.3), false);
};
const bowFeather: Bow = (ctx, p) => {
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.bezierCurveTo(18, -22, 20, 0, 4, 14);
  ctx.bezierCurveTo(-2, 8, -18, -4, 0, -30);
  ctx.closePath();
  ctx.save();
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 9;
  fillStroke(ctx, lin(ctx, -10, -30, 14, 14, [[0, css(p.c1, 0.45)], [1, css(p.c2, 0)]]), 3);
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(2, 12);
  ctx.stroke();
  poly(ctx, [[-4, -8], [8, -14], [2, 0]]);
  fillStroke(ctx, '#fffbe0', 1.6);
};
const bowBlossom: Bow = (ctx, p) => {
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i / 5) * Math.PI * 2);
    ctx.beginPath();
    ctx.ellipse(0, -13, 8, 13, 0, 0, Math.PI * 2);
    fillStroke(ctx, lin(ctx, 0, -26, 0, 0, [[0, css(p.c1, 0.4)], [1, css(p.c1, -0.1)]]), 2.6);
    ctx.restore();
  }
  dot(ctx, 0, 0, 6, css(p.c2, 0.3), true);
  dot(ctx, 0, 0, 2.4, '#fff3ee', false);
};
const bowPearl: Bow = (ctx, p) => {
  for (let i = -2; i <= 2; i++) {
    ctx.save();
    ctx.rotate(i * 0.4);
    poly(ctx, [[0, 14], [-8, -22], [8, -22]]);
    fillStroke(ctx, body(ctx, p.c1, -8, -22, 8, 14), 2.4);
    ctx.restore();
  }
  ctx.save();
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 10;
  dot(ctx, 0, 6, 9, rad(ctx, -3, 2, 1, 11, [[0, '#ffffff'], [1, css(p.c2, 0.1)]]), true);
  ctx.restore();
};
const bowWing: Bow = (ctx, p) => {
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(s * (0.55 + i * 0.3));
      rr(ctx, -4 + s * 0, -26 + i * 2, 8, 24 - i * 2, 4);
      fillStroke(ctx, i % 2 ? css(p.c1, -0.1) : '#ffffff', 2.2);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 8;
  dot(ctx, 0, 2, 7.5, rad(ctx, -2, 0, 1, 9, [[0, '#ffffff'], [1, css(p.c2, 0)]]), true);
  ctx.restore();
};
const bowRift: Bow = (ctx, p) => {
  poly(ctx, [[0, -22], [14, 0], [0, 20], [-14, 0]]);
  fillStroke(ctx, lin(ctx, 0, -22, 0, 20, [[0, '#3a1c6a'], [1, '#07040f']]), 3);
  ctx.save();
  ctx.shadowColor = css(p.c2);
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(0, -1, 22, 7, -0.5, 0, Math.PI * 2);
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = css(p.c2, 0.25);
  ctx.stroke();
  ctx.restore();
  dot(ctx, 0, -1, 3.4, '#ffffff', false);
};

const KEY_BOWS: Bow[] = [bowCog, bowAnkh, bowAnchor, bowForge, bowSpore, bowFeather, bowBlossom, bowPearl, bowWing, bowRift];
const KEY_COLORS: [number, number][] = [
  [0xd8a24a, 0x8be35f], [0xf2c14e, 0xffd166], [0x9bdcf5, 0x67e8f9], [0xff7a1a, 0xff3d00], [0x7ee081, 0xc084fc],
  [0xc4a3ff, 0xa855f7], [0xf9a8d4, 0xff4d6d], [0xbff7ee, 0x2dd4bf], [0xfff1a8, 0xfbbf24], [0x8b5cf6, 0xe879f9],
];
KEY_BOWS.forEach((bow, i) => {
  ITEM_GLYPHS[`lair_key_${i}`] = (ctx) => keyGlyph(ctx, { c1: KEY_COLORS[i][0], c2: KEY_COLORS[i][1] }, bow);
});
