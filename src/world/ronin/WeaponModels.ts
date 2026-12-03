/**
 * Bespoke weapon models built from the reference art supplied for the project:
 *   - Revolver     (cartoon steel revolver with a walnut grip)
 *   - Greatsword   (crimson / black cross-guard blade with the X-skull emblem and slit tip)
 *   - Scythe       (twisting violet shaft, spiked crest, glowing magenta edge)
 *
 * The silhouettes were traced from the art (see tools/export_weapon_art.py -> weaponArt.ts) and are extruded
 * into thin bevelled slabs; the painted art is projected onto them so each weapon reads exactly like its
 * reference from the side, while proper volume (barrel, cylinder, grip, shaft) keeps it believable in 3D.
 *
 * Contract (same as buildKatana): +Z runs along the weapon, the right hand holds the origin, `muzzle` sits at the
 * business end (so blade trails / muzzle flashes work).  Broad faces point along +/-Y.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponDefinition } from '../../core/types';
import { WEAPON_ART, type ArtPoly } from './weaponArt';
import { weaponArtHueDelta } from './weaponIcons';
import gsTexUrl from '../../assets/weapons/greatsword_tex.jpg';
import gsEmUrl from '../../assets/weapons/greatsword_em.jpg';
import scTexUrl from '../../assets/weapons/scythe_tex.jpg';
import scEmUrl from '../../assets/weapons/scythe_em.jpg';
import rvTexUrl from '../../assets/weapons/revolver_tex.jpg';

const WHITE = new THREE.Color(0xffffff);

// =====================================================================================================
// textures (async, cached, optional hue shift for colour variants)
// =====================================================================================================
const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImg(url: string): Promise<HTMLImageElement> {
  let p = imgCache.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('weapon art failed to load: ' + url));
      im.src = url;
    });
    imgCache.set(url, p);
  }
  return p;
}

function hueShiftImage(img: HTMLImageElement, hueDeg: number, satMul: number, valMul: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255;
    const g = px[i + 1] / 255;
    const b = px[i + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const df = mx - mn;
    let h = 0;
    if (df > 1e-6) {
      if (mx === r) h = ((g - b) / df) % 6;
      else if (mx === g) h = (b - r) / df + 2;
      else h = (r - g) / df + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    const s = mx <= 0 ? 0 : df / mx;
    h = (h + hueDeg + 720) % 360;
    const s2 = Math.min(1, s * satMul);
    const v2 = Math.min(1, mx * valMul);
    const cc = v2 * s2;
    const xx = cc * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v2 - cc;
    let rr = 0;
    let gg = 0;
    let bb = 0;
    if (h < 60) [rr, gg, bb] = [cc, xx, 0];
    else if (h < 120) [rr, gg, bb] = [xx, cc, 0];
    else if (h < 180) [rr, gg, bb] = [0, cc, xx];
    else if (h < 240) [rr, gg, bb] = [0, xx, cc];
    else if (h < 300) [rr, gg, bb] = [xx, 0, cc];
    else [rr, gg, bb] = [cc, 0, xx];
    px[i] = (rr + m) * 255;
    px[i + 1] = (gg + m) * 255;
    px[i + 2] = (bb + m) * 255;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

const texCache = new Map<string, Promise<THREE.Texture>>();
function artTex(url: string, hueDeg = 0, satMul = 1, valMul = 1): Promise<THREE.Texture> {
  const key = `${url}|${Math.round(hueDeg)}|${satMul}|${valMul}`;
  let p = texCache.get(key);
  if (!p) {
    p = loadImg(url).then((img) => {
      const src: TexImageSource = Math.abs(hueDeg) > 0.5 || satMul !== 1 || valMul !== 1 ? hueShiftImage(img, hueDeg, satMul, valMul) : img;
      const t = new THREE.Texture(src);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    });
    texCache.set(key, p);
  }
  return p;
}

interface ArtMatOpts {
  tex: string;
  em?: string;
  hue?: number;
  sat?: number;
  val?: number;
  emI?: number;
  glow?: number;
  rough?: number;
  metal?: number;
  fallback: number;
  tint?: THREE.Color;
}
function artMaterial(o: ArtMatOpts): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: o.fallback, roughness: o.rough ?? 0.5, metalness: o.metal ?? 0.4 });
  void artTex(o.tex, o.hue, o.sat, o.val)
    .then((t) => {
      mat.map = t;
      mat.color.copy(o.tint ?? WHITE);
      mat.needsUpdate = true;
    })
    .catch(() => undefined);
  if (o.em) {
    void artTex(o.em, o.hue, o.sat, o.val)
      .then((t) => {
        mat.emissiveMap = t;
        mat.emissive.set(o.glow ?? 0xffffff);
        mat.emissiveIntensity = o.emI ?? 1.4;
        mat.needsUpdate = true;
      })
      .catch(() => undefined);
  }
  return mat;
}

// =====================================================================================================
// silhouette slabs
// =====================================================================================================
type Mode = 'xz' | 'zy';
interface SlabOpts {
  map: (x: number, y: number) => [number, number];
  unmap: (p: number, q: number) => [number, number];
  W: number;
  H: number;
  depth: number;
  bevel: number;
  mode: Mode;
}

/**
 * Extrude traced art polygons (image px) into a bevelled slab.
 * mode 'xz': plane = (lateral X, axial Z), thickness along Y.   mode 'zy': plane = (axial Z, up Y), thickness along X.
 * UVs project the source art planarly so the painted texture lands exactly on the faces.
 */
function slabGeometry(polys: ArtPoly[], o: SlabOpts): THREE.BufferGeometry {
  const sgnP = o.mode === 'xz' ? 1 : -1;
  const sgnQ = o.mode === 'xz' ? -1 : 1;
  const pt = (xy: number[]): THREE.Vector2 => {
    const [p, q] = o.map(xy[0], xy[1]);
    return new THREE.Vector2(sgnP * p, sgnQ * q);
  };
  const geos: THREE.BufferGeometry[] = [];
  for (const poly of polys) {
    const shape = new THREE.Shape(poly.shell.map(pt));
    for (const h of poly.holes) shape.holes.push(new THREE.Path(h.map(pt)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: o.depth,
      bevelEnabled: o.bevel > 0,
      bevelThickness: o.bevel * 2,
      bevelSize: o.bevel,
      bevelOffset: -o.bevel,
      bevelSegments: 2,
      curveSegments: 1,
      steps: 1,
    });
    geos.push(g);
  }
  const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false) ?? geos[0];
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const [x, y] = o.unmap(sgnP * pos.getX(i), sgnQ * pos.getY(i));
    uv[i * 2] = x / o.W;
    uv[i * 2 + 1] = 1 - y / o.H;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.translate(0, 0, -o.depth / 2);
  if (o.mode === 'xz') geo.rotateX(-Math.PI / 2);
  else geo.rotateY(Math.PI / 2);
  return geo;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function cachedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

function maxY(polys: ArtPoly[]): number {
  let m = 0;
  for (const p of polys) for (const v of p.shell) m = Math.max(m, v[1]);
  return m;
}

// =====================================================================================================
// GREATSWORD
// =====================================================================================================
export function buildGreatsword(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const art = WEAPON_ART.greatsword;
  const len = weapon.visualStyle.barrelOrBladeLength;
  const k = len / 1.18;
  const mpp = 0.00157 * k;
  const xc = art.w / 2;
  // the leather grip is stretched so both fists fit on it (left fist rides 0.1 m behind the right)
  const Y0 = 108;
  const Y1 = 176;
  const zG0 = -0.13 * k;
  const zG1 = 0.07 * k;
  const gripK = (zG1 - zG0) / (Y1 - Y0);
  const fy = (y: number): number => (y < Y0 ? zG0 + (y - Y0) * mpp : y < Y1 ? zG0 + (y - Y0) * gripK : zG1 + (y - Y1) * mpp);
  const iy = (z: number): number => (z < zG0 ? Y0 + (z - zG0) / mpp : z < zG1 ? Y0 + (z - zG0) / gripK : Y1 + (z - zG1) / mpp);
  const base: Omit<SlabOpts, 'depth' | 'bevel'> = {
    map: (x, y) => [(x - xc) * mpp, fy(y)],
    unmap: (p, q) => [p / mpp + xc, iy(q)],
    W: art.w,
    H: art.h,
    mode: 'xz',
  };
  const hue = weaponArtHueDelta(weapon);
  const mat = artMaterial({
    tex: gsTexUrl,
    em: gsEmUrl,
    hue,
    emI: 1.25,
    glow: glowHex ?? 0xffffff,
    rough: 0.38,
    metal: 0.5,
    fallback: 0x3a1218,
  });
  const key = `gs${k.toFixed(3)}`;
  const blade = new THREE.Mesh(cachedGeo(key + 'b', () => slabGeometry(art.base, { ...base, depth: 0.011 * k, bevel: 0.0022 * k })), mat);
  const guard = new THREE.Mesh(cachedGeo(key + 'g', () => slabGeometry(art.guard, { ...base, depth: 0.03 * k, bevel: 0.003 * k })), mat);
  const pommel = new THREE.Mesh(cachedGeo(key + 'p', () => slabGeometry(art.pommel, { ...base, depth: 0.02 * k, bevel: 0.0025 * k })), mat);
  for (const m of [blade, guard, pommel]) {
    m.castShadow = true;
    g.add(m);
  }
  // wrapped leather grip
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0172 * k, 0.0172 * k, zG1 - zG0 + 0.012, 14),
    new THREE.MeshStandardMaterial({ color: 0x16151b, roughness: 0.72, metalness: 0.12 })
  );
  grip.rotation.x = Math.PI / 2;
  grip.position.z = (zG0 + zG1) / 2;
  g.add(grip);
  const wrapMat = new THREE.MeshStandardMaterial({ color: 0x7a1620, roughness: 0.6, metalness: 0.3, emissive: 0x3a0508, emissiveIntensity: 0.5 });
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0176 * k, 0.0026 * k, 6, 16), wrapMat);
    ring.position.z = zG0 + ((i + 0.6) / 5.2) * (zG1 - zG0);
    g.add(ring);
  }
  muzzle.position.set(0, 0, fy(maxY(art.base)) - 0.01);
  g.add(muzzle);
  // the animator treats local +Y as the blade's edge/spine axis (like the katana): broad faces point to the hero's sides
  g.rotation.z = Math.PI / 2;
  return g;
}

// =====================================================================================================
// SCYTHE
// =====================================================================================================
/** which way the crescent sweeps (+1 / -1 along the art's lateral axis) */
const SCYTHE_SIDE = 1;

export function buildScythe(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const art = WEAPON_ART.scythe;
  const len = weapon.visualStyle.barrelOrBladeLength;
  const k = len / 1.3;
  const mpp = 0.00158 * k;
  const phi = (art.phi * Math.PI) / 180;
  const [gx, gy] = art.grip;
  const ax = -Math.sin(phi);
  const ay = -Math.cos(phi);
  const lx = Math.cos(phi);
  const ly = -Math.sin(phi);
  const side = SCYTHE_SIDE;
  const map = (x: number, y: number): [number, number] => {
    const dx = x - gx;
    const dy = y - gy;
    return [side * (dx * lx + dy * ly) * mpp, (dx * ax + dy * ay) * mpp];
  };
  const unmap = (p: number, q: number): [number, number] => {
    const l = p / side / mpp;
    const a = q / mpp;
    return [gx + l * lx + a * ax, gy + l * ly + a * ay];
  };
  const base: Omit<SlabOpts, 'depth' | 'bevel'> = { map, unmap, W: art.w, H: art.h, mode: 'xz' };
  const hue = weaponArtHueDelta(weapon);
  const mat = artMaterial({
    tex: scTexUrl,
    em: scEmUrl,
    hue,
    emI: 2.1,
    glow: glowHex ?? 0xffffff,
    rough: 0.42,
    metal: 0.45,
    fallback: 0x2a1a40,
  });
  const key = `sc${k.toFixed(3)}`;
  const body = new THREE.Mesh(cachedGeo(key + 'b', () => slabGeometry(art.base, { ...base, depth: 0.011 * k, bevel: 0.0022 * k })), mat);
  const shaft = new THREE.Mesh(cachedGeo(key + 's', () => slabGeometry(art.shaft, { ...base, depth: 0.02 * k, bevel: 0.0026 * k })), mat);
  for (const m of [body, shaft]) {
    m.castShadow = true;
    g.add(m);
  }
  // round wrapped grip so the fists close around a rod (the traced shaft is a thin twisted ribbon)
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x1c1030, roughness: 0.5, metalness: 0.55, emissive: 0x3a0f4f, emissiveIntensity: 0.35 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0155 * k, 0.0155 * k, 0.34 * k, 12), rodMat);
  rod.rotation.x = Math.PI / 2;
  rod.position.z = -0.005;
  g.add(rod);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x6a2a8c, roughness: 0.35, metalness: 0.7, emissive: glowHex ?? 0xd946ef, emissiveIntensity: 0.9 });
  for (const zz of [-0.17, -0.1, 0.1, 0.17]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0172 * k, 0.0028 * k, 6, 14), ringMat);
    ring.position.z = zz * k;
    g.add(ring);
  }
  // long point of the crescent = trail tip; the root of the glowing edge = trail base
  const [tx, ty] = map(art.tip[0], art.tip[1]);
  muzzle.position.set(tx, 0, ty - 0.01);
  g.add(muzzle);
  const [bx, by] = map(330, 178);
  const trailBase = new THREE.Object3D();
  trailBase.position.set(bx, 0, by);
  g.add(trailBase);
  g.userData.trailBase = trailBase;
  // rarity halo / enchant motes sit on the shaft, 0.26 m above the grip (the traced shaft is not straight)
  g.userData.haloAnchor = new THREE.Vector3(0, shaftCentreAt(art.shaft, map, 0.26 * k), 0.26 * k);
  // crescent sweeps along local +Y (the animator's "up" axis): hooks forward when the pole is carried upright
  g.rotation.z = Math.PI / 2;
  return g;
}

/** lateral centre of the traced shaft at axial height q (metres above the grip); mapped through the weapon's art transform */
function shaftCentreAt(polys: ArtPoly[], map: (x: number, y: number) => [number, number], q: number): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const poly of polys) {
    const pts = poly.shell.map((v) => map(v[0], v[1]));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a[1] - q) * (b[1] - q) > 0 || a[1] === b[1]) continue;
      const t = (q - a[1]) / (b[1] - a[1]);
      const x = a[0] + t * (b[0] - a[0]);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  }
  return Number.isFinite(lo) ? (lo + hi) / 2 : 0;
}

// =====================================================================================================
// REVOLVER
// =====================================================================================================
export function buildRevolver(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const art = WEAPON_ART.revolver;
  const len = weapon.visualStyle.barrelOrBladeLength;
  const k = len / 0.5;
  const s = 0.0007 * k; // metres per art pixel
  const xG = 612; // the hand wraps the upper walnut grip
  const yG = 190;
  const isRef = weapon.id === 'marshal_peacemaker';
  const steelTint = isRef ? WHITE.clone() : new THREE.Color(weapon.visualStyle.primaryColor).lerp(WHITE, 0.32);
  const gripTint = isRef ? WHITE.clone() : new THREE.Color(weapon.visualStyle.accentColor).lerp(WHITE, 0.5);
  const steel = artMaterial({ tex: rvTexUrl, rough: 0.46, metal: 0.55, fallback: 0x70767e, tint: steelTint });
  const wood = artMaterial({ tex: rvTexUrl, rough: 0.55, metal: 0.05, fallback: 0x7a4a26, tint: gripTint });
  if (glowHex) {
    steel.emissive.set(glowHex);
    steel.emissiveIntensity = 0.28;
  }
  const map = (x: number, y: number): [number, number] => [(xG - x) * s, (yG - y) * s];
  const unmap = (p: number, q: number): [number, number] => [xG - p / s, yG - q / s];
  const sideUV = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const [x, y] = unmap(pos.getZ(i), pos.getY(i));
      uv[i * 2] = x / art.w;
      uv[i * 2 + 1] = 1 - y / art.h;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return geo;
  };
  /** cylinder along Z between art columns xa (front, towards the muzzle) and xb, axis at art row y */
  const cylZ = (rFront: number, rBack: number, xa: number, xb: number, y: number, mat: THREE.Material, seg = 28): THREE.Mesh => {
    const geo = new THREE.CylinderGeometry(rFront * s, rBack * s, (xb - xa) * s, seg, 1, false);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, (yG - y) * s, (xG - (xa + xb) / 2) * s);
    const m = new THREE.Mesh(cachedGeoUV(geo), mat);
    m.castShadow = true;
    return m;
  };
  const cachedGeoUV = (geo: THREE.BufferGeometry): THREE.BufferGeometry => sideUV(geo);

  const slab = (polys: ArtPoly[], depthPx: number, bevelPx: number, tag: string): THREE.BufferGeometry =>
    cachedGeo(`rv${k.toFixed(3)}${tag}`, () => slabGeometry(polys, { map, unmap, W: art.w, H: art.h, depth: depthPx * s, bevel: bevelPx * s, mode: 'zy' }));

  const frame = new THREE.Mesh(slab(art.frame, 50, 2.2, 'f'), steel);
  const grip = new THREE.Mesh(slab(art.wood, 62, 3, 'w'), wood);
  frame.castShadow = true;
  grip.castShadow = true;
  g.add(frame, grip);

  // barrel (slight taper), ejector housing and rod head, cylinder drum
  g.add(cylZ(30, 37, 10, 272, 68, steel));
  g.add(cylZ(12, 12, 192, 274, 120, steel, 16));
  g.add(cylZ(13.5, 13.5, 187, 206, 120, steel, 16));
  g.add(cylZ(70, 70, 336, 478, 112, steel, 40));
  // front sight blade
  const sight = new THREE.Mesh(
    cachedGeo(`rv${k.toFixed(3)}s`, () =>
      slabGeometry([{ shell: [[36, 44], [78, 44], [62, 9], [52, 9]], holes: [] }], { map, unmap, W: art.w, H: art.h, depth: 8 * s, bevel: 1 * s, mode: 'zy' })
    ),
    steel
  );
  g.add(sight);
  // bore
  const bore = new THREE.Mesh(new THREE.CircleGeometry(17 * s, 20), new THREE.MeshBasicMaterial({ color: 0x07070a }));
  bore.position.set(0, (yG - 68) * s, (xG - 9.4) * s);
  g.add(bore);
  const rim = new THREE.Mesh(new THREE.RingGeometry(17 * s, 29 * s, 24), new THREE.MeshStandardMaterial({ color: 0xaab1ba, roughness: 0.3, metalness: 0.8 }));
  rim.position.set(0, (yG - 68) * s, (xG - 9.3) * s);
  g.add(rim);

  muzzle.position.set(0, (yG - 68) * s, (xG - 6) * s);
  g.add(muzzle);
  return g;
}
