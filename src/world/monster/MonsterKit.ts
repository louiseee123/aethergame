// Building blocks for the island monsters: stylised materials with a shared hit-flash, skinned tubes (tails, necks,
// tentacles, serpent bodies), two-bone limbs, and a few odd shapes (cogs, horns, fangs, crystal shards).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ch } from './MonsterBase';

export const lerp = THREE.MathUtils.lerp;
const HOT = new THREE.Color(1.0, 0.5, 0.4);
export const clamp = THREE.MathUtils.clamp;
const WHITE = new THREE.Color(1, 1, 1);
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const sstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 0 -> 1 -> 0 hump over [a, b] */
export const bell = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return Math.sin(t * Math.PI);
};

// ---------------------------------------------------------------------------------------------------------------------
// materials
// ---------------------------------------------------------------------------------------------------------------------
export interface MatOpts {
  rough?: number;
  metal?: number;
  emissive?: number;
  ei?: number;
  /** faceted shading (crystals, shards): off by default - the models are smooth-shaded now */
  flat?: boolean;
  side?: THREE.Side;
  opacity?: number;
  /** vertex colours multiply the base colour (banded tails, belly stripes ...) */
  vertex?: boolean;
  /** an emissive map (glowing cracks / runes): emissive colour is white, intensity `ei` */
  emap?: THREE.Texture;
}

/** Owns every material of one monster so the hit flash / death fade can touch all of them */
export class MonsterMaterials {
  readonly all: THREE.MeshStandardMaterial[] = [];
  private readonly base = new Map<THREE.MeshStandardMaterial, { col: THREE.Color; em: THREE.Color; ei: number }>();

  make(color: number, o: MatOpts = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.82,
      metalness: o.metal ?? 0.05,
      flatShading: o.flat ?? false,
      side: o.side ?? THREE.FrontSide,
      emissive: o.emap ? 0xffffff : o.emissive ?? 0x000000,
      emissiveIntensity: o.ei ?? 0,
      vertexColors: o.vertex ?? false,
      emissiveMap: o.emap ?? null,
    });
    if (o.opacity !== undefined && o.opacity < 1) {
      m.transparent = true;
      m.opacity = o.opacity;
    }
    this.all.push(m);
    this.base.set(m, { col: m.color.clone(), em: m.emissive.clone(), ei: m.emissiveIntensity });
    return m;
  }

  /** change a material's colour for good (customisation): the flash restores to the NEW colour afterwards */
  recolor(m: THREE.MeshStandardMaterial, hex: number): void {
    m.color.setHex(hex);
    const b = this.base.get(m);
    if (b) b.col.setHex(hex);
  }

  /** a glowing, unlit material (eyes, cracks, plasma) - not touched by the flash */
  glow(color: number, k = 1.6): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
  }

  /** hit flash 0..1: the whole body goes hot red-white for a beat (works with emissive maps and vertex colours) */
  flash(k: number): void {
    for (const m of this.all) {
      const b = this.base.get(m)!;
      if (k <= 0.001) {
        m.color.copy(b.col);
        m.emissive.copy(b.em);
        m.emissiveIntensity = b.ei;
      } else {
        m.color.copy(b.col).lerp(HOT, Math.min(1, k * 0.9));
        if (!m.emissiveMap) {
          m.emissive.setHex(0xff3a20);
          m.emissiveIntensity = Math.max(b.ei, 0.7 * k);
        } else m.emissiveIntensity = b.ei * (1 + 1.2 * k);
      }
    }
  }

  /** scale every material's own glow (death: the fires go out) */
  fade(k: number): void {
    for (const m of this.all) {
      const b = this.base.get(m)!;
      if (m.emissiveIntensity > 0 || b.ei > 0) m.emissiveIntensity = b.ei * k;
    }
  }

  dispose(): void {
    for (const m of this.all) m.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// plain geometry helpers (shared, never disposed individually: monsters are few)
// ---------------------------------------------------------------------------------------------------------------------
const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

// The shapes used to be faceted (8 sides, 12-segment spheres, hard boxes). The models are smooth-shaded now, so every
// round shape gets enough segments to read as round, and every box gets a soft edge that catches the light.
const more = (n: number, min: number, max: number, k: number): number => Math.min(max, Math.max(min, Math.round(n * k)));

/** a box with softly rounded edges; the radius defaults to 14% of the thinnest side */
export function rbox(w: number, h: number, d: number, r?: number, seg = 1): THREE.BufferGeometry {
  w = Math.abs(w);
  h = Math.abs(h);
  d = Math.abs(d);
  const thinnest = Math.min(w, h, d);
  const rad = Math.max(0.0004, Math.min(r ?? thinnest * 0.14, thinnest * 0.49));
  return cached(`rb${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${rad.toFixed(3)}|${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, rad));
}

const UNIT_BOX = cached('box', () => new RoundedBoxGeometry(1, 1, 1, 1, 0.07));

export const G = {
  sphere: (seg = 12): THREE.BufferGeometry => {
    const s = more(seg, 20, 48, 2.6);
    return cached(`sph${s}`, () => new THREE.SphereGeometry(1, s, Math.max(12, Math.round(s * 0.7))));
  },
  ico: (detail = 0): THREE.BufferGeometry => cached(`ico${detail + 1}`, () => new THREE.IcosahedronGeometry(1, detail + 1)),
  oct: (): THREE.BufferGeometry => cached('oct', () => new THREE.OctahedronGeometry(1, 1)),
  /** the unit box: mesh() swaps in a box rounded to its real size */
  box: (): THREE.BufferGeometry => UNIT_BOX,
  /** unit cone: base radius 1 at y=0, apex at y=1 */
  cone: (sides = 6): THREE.BufferGeometry => {
    const n = more(sides, 12, 32, 3);
    return cached(`cone${n}`, () => {
      const g = new THREE.ConeGeometry(1, 1, n, 1);
      g.translate(0, 0.5, 0);
      return g;
    });
  },
  /** tapered limb hanging down from the origin: radius r0 at the top, r1 at the bottom, length len */
  taper: (r0: number, r1: number, len: number, sides = 8): THREE.BufferGeometry => {
    const n = more(sides, 16, 40, 2);
    return cached(`tp${r0.toFixed(3)}_${r1.toFixed(3)}_${len.toFixed(3)}_${n}`, () => {
      const g = new THREE.CylinderGeometry(r0, r1, len, n, 1);
      g.translate(0, -len / 2, 0);
      return g;
    });
  },
  /** tapered cylinder standing up from the origin: radius r0 at y=0, r1 at y=len */
  mast: (r0: number, r1: number, len: number, sides = 8): THREE.BufferGeometry => {
    const n = more(sides, 16, 40, 2);
    return cached(`ms${r0.toFixed(3)}_${r1.toFixed(3)}_${len.toFixed(3)}_${n}`, () => {
      const g = new THREE.CylinderGeometry(r1, r0, len, n, 1);
      g.translate(0, len / 2, 0);
      return g;
    });
  },
};

/** gear / cog: a flat toothed wheel (one mesh) facing +Z */
export function cogGeometry(r: number, teeth: number, depth: number, hole = 0.35): THREE.BufferGeometry {
  return cached(`cog${r.toFixed(2)}_${teeth}_${depth.toFixed(2)}_${hole}`, () => {
    const s = new THREE.Shape();
    const n = teeth * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const phase = i % 4;
      const rr = phase === 1 || phase === 2 ? r * 1.2 : r;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    const h = new THREE.Path();
    h.absarc(0, 0, r * hole, 0, Math.PI * 2, true);
    s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.035, bevelThickness: depth * 0.16, bevelSegments: 2, curveSegments: 24 });
    g.translate(0, 0, -depth / 2);
    return g;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// scene-graph helpers
// ---------------------------------------------------------------------------------------------------------------------
export function mesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  scale: number | [number, number, number] = 1,
  rot: [number, number, number] = [0, 0, 0],
  shadow = false
): THREE.Mesh {
  // the unit box is replaced by one rounded at its real size (a bevel stretched by a non-uniform scale looks wrong), so
  // the mesh keeps only the mirror signs of the scale it was given
  let g = geo;
  let sc: number | [number, number, number] = scale;
  if (geo === UNIT_BOX) {
    if (typeof scale === 'number') {
      g = rbox(scale, scale, scale);
      sc = 1;
    } else {
      g = rbox(scale[0], scale[1], scale[2]);
      sc = [Math.sign(scale[0]), Math.sign(scale[1]), Math.sign(scale[2])];
    }
  }
  const m = new THREE.Mesh(g, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (typeof sc === 'number') m.scale.setScalar(sc);
  else m.scale.set(sc[0], sc[1], sc[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = shadow;
  parent.add(m);
  return m;
}

export const grp = (parent: THREE.Object3D, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): THREE.Group => {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  g.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(g);
  return g;
};

/** a horn / spike / claw: a cone whose base sits at `pos` and whose axis points along `dir` */
export function spike(parent: THREE.Object3D, mat: THREE.Material, pos: [number, number, number], dir: [number, number, number], r: number, len: number, sides = 6): THREE.Mesh {
  const m = new THREE.Mesh(G.cone(sides), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.set(r, len, r);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
  parent.add(m);
  return m;
}

/** a curved horn: stack of tapering cones following an arc, as ONE merged mesh */
export function hornGeometry(len: number, r: number, curl: number, sides = 6, segs = 5): THREE.BufferGeometry {
  sides = more(sides, 12, 28, 2);
  segs = more(segs, 10, 24, 2);
  return cached(`horn${len.toFixed(2)}_${r.toFixed(3)}_${curl.toFixed(2)}_${sides}_${segs}`, () => {
    const pos: number[] = [];
    const idx: number[] = [];
    const p = new THREE.Vector3();
    const tan = new THREE.Vector3(0, 1, 0);
    let ang = 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const rad = r * (1 - t) + 0.0001;
      // arc in the YZ plane: starts straight up, curls toward +Z
      ang = curl * t;
      if (i > 0) p.addScaledVector(tan, len / segs);
      tan.set(0, Math.cos(ang), Math.sin(ang));
      const side = new THREE.Vector3(1, 0, 0);
      const up = new THREE.Vector3().crossVectors(tan, side).normalize();
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        pos.push(p.x + side.x * Math.cos(a) * rad + up.x * Math.sin(a) * rad, p.y + up.y * Math.sin(a) * rad, p.z + up.z * Math.sin(a) * rad);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let s = 0; s < sides; s++) {
        const a = i * sides + s;
        const b = i * sides + ((s + 1) % sides);
        idx.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// skinned chain: a smooth tube on n+1 bones along +Y (tails, necks, tentacles, serpent bodies)
// ---------------------------------------------------------------------------------------------------------------------
export class SkinChain {
  readonly group = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  readonly mesh: THREE.SkinnedMesh;
  readonly segLen: number;

  constructor(
    readonly len: number,
    readonly n: number,
    radius: (t: number) => number,
    mat: THREE.Material,
    opts: { sides?: number; rings?: number; roundTip?: boolean; roundBase?: boolean; color?: (t: number, a: number) => THREE.Color } = {}
  ) {
    const sides = more(opts.sides ?? 9, 18, 36, 2);
    const rings = Math.max(n * 3, opts.rings ? Math.round(opts.rings * 1.6) : n * 5);
    this.segLen = len / n;
    const pos: number[] = [];
    const col: number[] = [];
    const skinIdx: number[] = [];
    const skinW: number[] = [];
    const idx: number[] = [];
    const paint = (t: number, a: number): void => {
      const c = opts.color ? opts.color(t, a) : WHITE;
      col.push(c.r, c.g, c.b);
    };
    const weights = (y: number): void => {
      const p = clamp(y / this.segLen, 0, n);
      let k = Math.floor(p);
      if (k >= n) k = n - 1;
      const f = p - k;
      skinIdx.push(k, k + 1, 0, 0);
      skinW.push(1 - f, f, 0, 0);
    };
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const y = t * len;
      const rad = Math.max(0.0005, radius(t));
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
        weights(y);
        paint(t, a);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < sides; s++) {
        const a = r * sides + s;
        const b = r * sides + ((s + 1) % sides);
        idx.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    // poles: rounded tip / base
    const addPole = (y: number, ringStart: number, up: boolean): void => {
      const c = pos.length / 3;
      pos.push(0, y, 0);
      weights(clamp(y, 0, len));
      paint(up ? 1 : 0, 0);
      for (let s = 0; s < sides; s++) {
        const a = ringStart + s;
        const b = ringStart + ((s + 1) % sides);
        if (up) idx.push(a, c, b);
        else idx.push(a, b, c);
      }
    };
    if (opts.roundTip !== false) addPole(len + radius(1) * 0.8, rings * sides, true);
    if (opts.roundBase !== false) addPole(-radius(0) * 0.5, 0, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    g.setIndex(idx);
    g.computeVertexNormals();

    for (let i = 0; i <= n; i++) {
      const b = new THREE.Bone();
      b.position.y = i === 0 ? 0 : this.segLen;
      if (i > 0) this.bones[i - 1].add(b);
      this.bones.push(b);
    }
    this.mesh = new THREE.SkinnedMesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.add(this.bones[0]);
    this.group.add(this.mesh);
    this.group.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
  }

  /** drive every joint: fn(i, t) -> [bend about X, twist about Y, bend about Z] (radians) */
  pose(fn: (i: number, t: number) => [number, number, number]): void {
    for (let i = 0; i < this.bones.length; i++) {
      const [x, y, z] = fn(i, i / this.n);
      this.bones[i].rotation.set(x, y, z);
    }
  }

  /** world position of the tip of the chain (for heads, stingers, lures) */
  tipLocal(out: THREE.Vector3): THREE.Vector3 {
    const last = this.bones[this.bones.length - 1];
    this.group.updateMatrixWorld(true);
    return out.setFromMatrixPosition(last.matrixWorld);
  }

  /** a child object that rides on the last bone (heads, stingers) */
  attachTip(o: THREE.Object3D): void {
    this.bones[this.bones.length - 1].add(o);
  }

  attachAt(i: number, o: THREE.Object3D): void {
    this.bones[clamp(i, 0, this.bones.length - 1)].add(o);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// two-bone limb: upper piece hangs from the hip, lower piece from the knee; angles are about X (swing) and Z (splay)
// ---------------------------------------------------------------------------------------------------------------------
export class Limb {
  readonly hip: THREE.Group;
  readonly knee: THREE.Group;
  readonly foot: THREE.Group;

  constructor(
    parent: THREE.Object3D,
    pos: [number, number, number],
    readonly l1: number,
    readonly l2: number,
    r: [number, number, number],
    mats: { skin: THREE.Material; end?: THREE.Material },
    opts: { sides?: number; joint?: boolean } = {}
  ) {
    const sides = more(opts.sides ?? 7, 16, 32, 2);
    this.hip = grp(parent, pos);
    mesh(this.hip, G.taper(r[0], r[1], l1, sides), mats.skin, [0, 0, 0], 1, [0, 0, 0], true);
    if (opts.joint !== false) mesh(this.hip, G.sphere(8), mats.skin, [0, 0, 0], r[0] * 1.02);
    this.knee = grp(this.hip, [0, -l1, 0]);
    mesh(this.knee, G.taper(r[1], r[2], l2, sides), mats.skin, [0, 0, 0], 1, [0, 0, 0], true);
    if (opts.joint !== false) mesh(this.knee, G.sphere(8), mats.skin, [0, 0, 0], r[1] * 1.05);
    this.foot = grp(this.knee, [0, -l2, 0]);
  }

  /** swing the whole leg (+ = foot forward / +Z), bend the knee (+ = shin goes back), splay (+ = foot toward +X) */
  set(swing: number, bend: number, splay = 0): void {
    this.hip.rotation.set(-swing, 0, splay);
    this.knee.rotation.set(bend, 0, 0);
  }
}

/** tiny deterministic noise for idle fidgets */
export const wob = (t: number, f: number, ph = 0): number => Math.sin(t * f + ph) * 0.65 + Math.sin(t * f * 2.17 + ph * 1.9) * 0.35;


// ---------------------------------------------------------------------------------------------------------------------
// procedural emissive map: glowing cracks / veins (lava drake, void devourer, golem runes, crystal wyvern ...)
// ---------------------------------------------------------------------------------------------------------------------
const crackCache = new Map<string, THREE.CanvasTexture>();
export function crackTexture(color: string, seed = 3, density = 1, cell = 0.9): THREE.CanvasTexture {
  const key = `${color}|${seed}|${density}|${cell}`;
  let t = crackCache.get(key);
  if (t) return t;
  const W = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = W;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, W);
  let sd = seed * 9301 + 49297;
  const rnd = (): number => {
    sd = (sd * 16807) % 2147483647;
    return sd / 2147483647;
  };
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.shadowColor = color;
  g.shadowBlur = 6;
  const n = Math.round(26 * density);
  for (let i = 0; i < n; i++) {
    let x = rnd() * W;
    let y = rnd() * W;
    let a = rnd() * Math.PI * 2;
    g.lineWidth = 1.6 + rnd() * 2.6;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 4 + Math.floor(rnd() * 5);
    for (let s = 0; s < steps; s++) {
      a += (rnd() - 0.5) * 1.5;
      const l = (8 + rnd() * 20) * cell;
      x += Math.cos(a) * l;
      y += Math.sin(a) * l;
      g.lineTo(x, y);
      // wrap copies so the pattern tiles over the sphere seam
    }
    g.stroke();
  }
  // soft hot blotches where cracks join
  for (let i = 0; i < Math.round(8 * density); i++) {
    const x = rnd() * W;
    const y = rnd() * W;
    const gr = g.createRadialGradient(x, y, 0, x, y, 14 + rnd() * 14);
    gr.addColorStop(0, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.5;
    g.fillStyle = gr;
    g.fillRect(x - 30, y - 30, 60, 60);
    g.globalAlpha = 1;
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  crackCache.set(key, t);
  return t;
}

/** merge several geometries (already positioned) into one so a spiky crown / row of teeth costs one draw call */
export function mergeGeos(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = list.map((g) => {
    const x = g.index ? g.toNonIndexed() : g.clone();
    if (!x.attributes.normal) x.computeVertexNormals();
    for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') x.deleteAttribute(k);
    if (!x.attributes.uv) x.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((x.attributes.position.count) * 2), 2));
    return x;
  });
  return mergeGeometries(prepared, false) ?? new THREE.BufferGeometry();
}

/** a cone placed in space as a geometry (for mergeGeos): base at pos, pointing along dir */
export function coneAt(pos: [number, number, number], dir: [number, number, number], r: number, len: number, sides = 5): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, len, more(sides, 10, 28, 2), 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
  g.applyQuaternion(q);
  g.translate(pos[0], pos[1], pos[2]);
  return g;
}


/**
 * Trotting four-legged gait. legs = [front-left, front-right, back-left, back-right]; the diagonal pairs move together.
 * `amp` = swing (rad) of the fore / hind pair, `bend` = how far the shin folds while the foot is lifted.
 */
export function trot(
  legs: Limb[],
  c: Ch,
  o: { amp: [number, number]; bend: [number, number]; base: [number, number]; splay?: number; crouch?: number }
): void {
  const walk = Math.min(1, c.walk * 1.25);
  for (let i = 0; i < 4; i++) {
    const hind = i >= 2 ? 1 : 0;
    const left = i % 2 === 0;
    const ph = c.phase + (left === !hind ? 0 : Math.PI);
    const sw = Math.sin(ph) * o.amp[hind] * walk;
    const lift = Math.max(0, Math.cos(ph)) * walk;
    const side = left ? 1 : -1;
    legs[i].set(sw + o.base[hind], o.bend[hind] * (0.25 + lift * 1.2) + (o.crouch ?? 0), side * (o.splay ?? 0.05));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// WINGS: bat (arm + finger spars + membrane) or feathered (arm + a fan of primaries), foldable
// local frame: the wing reaches out along +X (mirrored for the right side), the membrane lies in the XZ plane, back = -Z
// ---------------------------------------------------------------------------------------------------------------------
export class Wing {
  readonly root: THREE.Group;
  readonly sh: THREE.Group;
  readonly fore: THREE.Group;
  private readonly spread: THREE.Group;
  private readonly span: number;

  constructor(
    parent: THREE.Object3D,
    pos: [number, number, number],
    side: 1 | -1,
    o: { span: number; chord: number; arm: THREE.Material; skin: THREE.Material; kind?: 'bat' | 'feather'; feathers?: number; thick?: number }
  ) {
    this.span = o.span;
    const S = o.span;
    const th = o.thick ?? 0.13;
    this.root = grp(parent, pos);
    this.root.scale.x = side;
    this.sh = grp(this.root);
    this.sh.rotation.order = 'YZX';
    mesh(this.sh, G.sphere(8), o.arm, [0, 0, 0], th * 1.7);
    mesh(this.sh, G.mast(th * 1.1, th * 0.8, S * 0.42, 6), o.arm, [0, 0, 0], 1, [0, 0, -Math.PI / 2]);
    this.fore = grp(this.sh, [S * 0.42, 0, 0]);
    this.fore.rotation.order = 'YZX';
    mesh(this.fore, G.sphere(7), o.arm, [0, 0, 0], th * 1.25);
    mesh(this.fore, G.mast(th * 0.85, th * 0.6, S * 0.4, 6), o.arm, [0, 0, 0], 1, [0, 0, -Math.PI / 2]);
    this.spread = grp(this.fore, [S * 0.4, 0, 0]);
    const W = new THREE.Vector3(0, 0, 0);
    if (o.kind === 'feather') {
      const n = o.feathers ?? 9;
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        const ang = lerp(0.1, 1.2, f); // fan back about Y
        const len = S * lerp(0.62, 0.34, f * f);
        const w = o.chord * lerp(0.16, 0.2, f);
        const g = new THREE.BoxGeometry(len, 0.03, w);
        // tapered tip: pull the +X end vertices together
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) if (p.getX(k) > 0) p.setZ(k, p.getZ(k) * 0.35);
        g.translate(len / 2, 0, -w * 0.5);
        g.rotateY(ang);
        g.translate(-S * 0.1 * f, 0, 0);
        parts.push(g);
      }
      // coverts nearer the arm
      for (let i = 0; i < 6; i++) {
        const f = i / 5;
        const g = new THREE.BoxGeometry(S * 0.3, 0.03, o.chord * 0.22);
        g.translate(S * 0.15, 0, -o.chord * 0.1);
        g.rotateY(lerp(0.05, 0.9, f));
        g.translate(-S * (0.42 + 0.4) + S * 0.04 * i, 0, 0);
        parts.push(g);
      }
      mesh(this.spread, mergeGeos(parts), o.skin, [0, 0, 0], 1);
    } else {
      const fingers: [number, number][] = [
        [0.16, S * 0.46],
        [0.72, S * 0.44],
        [1.26, S * 0.34],
      ];
      const tips = fingers.map(([a, l]) => new THREE.Vector3(Math.cos(a) * l, 0, -Math.sin(a) * l));
      for (let i = 0; i < fingers.length; i++) {
        const [a, l] = fingers[i];
        mesh(this.spread, G.mast(th * 0.55, th * 0.12, l, 5), o.arm, [0, 0, 0], 1, [0, 0, -Math.PI / 2]).rotation.set(0, a, -Math.PI / 2, 'YZX');
      }
      const R = new THREE.Vector3(-S * 0.82, 0, -o.chord);
      const Sh = new THREE.Vector3(-S * 0.82, 0, 0);
      const scallop = (a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 => a.clone().lerp(b, 0.5).lerp(W, 0.2);
      const poly = [Sh, W, tips[0], scallop(tips[0], tips[1]), tips[1], scallop(tips[1], tips[2]), tips[2], scallop(tips[2], R), R];
      const pos: number[] = [];
      for (let i = 1; i < poly.length - 1; i++) {
        for (const v of [W, poly[i], poly[i + 1]]) pos.push(v.x, v.y, v.z);
      }
      for (const v of [W, poly[poly.length - 1], poly[0]]) pos.push(v.x, v.y, v.z);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      mesh(this.spread, g, o.skin, [0, 0, 0], 1);
    }
  }

  /** open 0..1 (folded -> spread), flap (rad, + = tip up), sweep (rad, + = forward), droop (rad, + = tip down) */
  set(open: number, flap = 0, sweep = 0, droop = 0): void {
    const o = clamp01(open);
    this.sh.rotation.set(0, lerp(1.5, -0.12, o) - sweep, flap - droop * (0.3 + o * 0.7));
    this.fore.rotation.set(0, lerp(-2.65, 0.0, o), flap * 0.45);
    this.spread.scale.x = lerp(0.42, 1, o);
  }
}
