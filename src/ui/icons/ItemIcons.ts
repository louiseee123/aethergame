// Picture icons for every item in the game, baked on demand and cached as PNG data URLs.
//  - consumables, materials, runes, hats and body armour: hand-painted canvas glyphs (draw.ts)
//  - weapons: the three reference-art families use the supplied art; every other weapon is *photographed* from its real
//    3D model with a small offscreen renderer, then given a sticker outline so it matches the painted glyphs
//  - beasts / NPC busts: the same photo booth, framed on the head
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ArmorDefinition, CompanionDefinition, HeroClassId, WeaponDefinition } from '../../core/types';
import { weaponIconFilter, weaponIconUrl } from '../../world/ronin/weaponIcons';
import { AnimalRig } from '../../world/AnimalRig';
import { CharacterRig } from '../../world/CharacterRig';
import { boxingGlove } from '../../world/ronin/ClassWeapons';
import { BODY_GLYPHS, drawRune, fallbackGlyph, HEAD_GLYPHS, INK, ITEM_GLYPHS } from './draw';

export interface IconSpec {
  url: string;
  /** css filter (hue-shift of the reference art) */
  filter?: string;
  /** extra css transform for art that is drawn at an angle */
  transform?: string;
}

const SIZE = 192; // baked icon size in px (shown at 44-96 css px, so it stays sharp on hi-dpi screens)
const cache = new Map<string, IconSpec>();

function makeCanvas(w = SIZE, h = SIZE): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// =====================================================================================================
// sticker outline: ink silhouette stamped around the picture + soft shadow underneath
// =====================================================================================================
function sticker(src: HTMLCanvasElement, outline = 5, shadow = true): HTMLCanvasElement {
  const out = makeCanvas(src.width, src.height);
  const ctx = out.getContext('2d')!;
  const sil = makeCanvas(src.width, src.height);
  const sctx = sil.getContext('2d')!;
  sctx.drawImage(src, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  sctx.fillStyle = INK;
  sctx.fillRect(0, 0, sil.width, sil.height);
  if (shadow) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.drawImage(sil, 0, outline * 0.9);
    ctx.restore();
  }
  if (outline > 0) {
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ctx.drawImage(sil, Math.cos(a) * outline, Math.sin(a) * outline);
    }
  }
  ctx.drawImage(src, 0, 0);
  return out;
}

// =====================================================================================================
// 3D photo booth
// =====================================================================================================
class PhotoBooth {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly key = new THREE.DirectionalLight(0xfff1dc, 2.4);
  readonly fill = new THREE.DirectionalLight(0xbcd4ff, 0.9);
  readonly rim = new THREE.DirectionalLight(0xffffff, 1.5);

  constructor() {
    const canvas = makeCanvas();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(SIZE, SIZE, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x000000, 0);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.85;
    pm.dispose();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a4a66, 0.6));
    this.key.position.set(-2.5, 3.2, 4);
    this.fill.position.set(3, 0.5, 2);
    this.rim.position.set(2, 2.5, -3);
    this.scene.add(this.key, this.fill, this.rim);
  }

  /** render `obj` with `cam` and return a copy of the frame */
  shoot(obj: THREE.Object3D, cam: THREE.Camera): HTMLCanvasElement {
    this.scene.add(obj);
    this.renderer.render(this.scene, cam);
    this.scene.remove(obj);
    const out = makeCanvas();
    out.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0);
    return out;
  }
}

let booth: PhotoBooth | null = null;
function getBooth(): PhotoBooth | null {
  if (booth) return booth;
  try {
    booth = new PhotoBooth();
  } catch {
    booth = null;
  }
  return booth;
}

let iconRig: CharacterRig | null = null;
function weaponGroup(w: WeaponDefinition, heroClass?: HeroClassId): THREE.Group | null {
  // Boxer and mage interpret the same item differently; photograph the worn model, not the mage's fist.
  if (w.subType === 'Gauntlet' && (heroClass === 'boxer' || (!heroClass && w.id === 'ring_gloves'))) return boxingGlove(w);
  if (!iconRig) {
    iconRig = new CharacterRig({
      coatColor: 0x444444,
      trimColor: 0x999999,
      archetype: 'foe',
      foeStyle: { hat: 'none', coat: 0x444444, trim: 0x999999 },
    });
  }
  // strip rarity halo and rune motes: the tile border already shows rarity
  iconRig.equipWeaponModel({ ...w, enchantmentId: undefined, rarity: 'Common' });
  const g = iconRig.weaponModel;
  if (g) iconRig.weaponSocket.remove(g);
  return g;
}

function photographWeapon(w: WeaponDefinition, heroClass?: HeroClassId): HTMLCanvasElement | null {
  const b = getBooth();
  if (!b) return null;
  const model = weaponGroup(w, heroClass);
  if (!model) return null;

  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.updateMatrixWorld(true);
  const lb = new THREE.Box3().setFromObject(model);
  const ls = lb.getSize(new THREE.Vector3());
  // broad-face normal = the thinner of local X / Y (the weapon's length runs along +Z)
  const normalIsX = ls.x < ls.y;
  const th = Math.PI / 4;
  const u = new THREE.Vector3(Math.cos(th), Math.sin(th), 0);
  const n = new THREE.Vector3(0, 0, 1);
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  if (normalIsX) {
    xAxis.copy(n).negate();
    yAxis.set(-Math.sin(th), Math.cos(th), 0);
  } else {
    yAxis.copy(n);
    xAxis.set(-Math.sin(th), Math.cos(th), 0);
  }
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, u);
  const pivot = new THREE.Group();
  const inner = new THREE.Group();
  inner.add(model);
  inner.quaternion.setFromRotationMatrix(m);
  pivot.add(inner);
  // slight 3/4 turn so round parts pick up shading
  pivot.rotation.set(0.28, -0.32, 0);
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  pivot.position.sub(c);
  const half = (Math.max(s.x, s.y) / 2) * 1.2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 60);
  cam.position.set(0, 0, 12);
  cam.lookAt(0, 0, 0);
  const shot = b.shoot(pivot, cam);
  inner.remove(model);
  return shot;
}

export interface BustOpts {
  dist?: number;
  yaw?: number;
  lift?: number;
  fov?: number;
  aim?: number;
  /** world point to frame (default: centre of the target's bounding box) */
  center?: THREE.Vector3;
  /** direction the subject faces in the xz plane (default +Z) */
  fwd?: THREE.Vector3;
  /** override the subject size used for distance (default: bounding box diagonal) */
  size?: number;
}

function photographBust(obj: THREE.Object3D, target: THREE.Object3D, opts: BustOpts = {}): HTMLCanvasElement | null {
  const b = getBooth();
  if (!b) return null;
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(target);
  const c = opts.center ? opts.center.clone() : box.getCenter(new THREE.Vector3());
  const size = opts.size ?? box.getSize(new THREE.Vector3()).length();
  const fov = opts.fov ?? 26;
  const d = ((opts.dist ?? 1.0) * (size * 0.5)) / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const fwd = (opts.fwd ?? new THREE.Vector3(0, 0, 1)).clone().setY(0).normalize();
  const yaw = opts.yaw ?? 0.55;
  const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const cam = new THREE.PerspectiveCamera(fov, 1, 0.05, 80);
  cam.position.set(c.x + dir.x * d, c.y + (opts.lift ?? 0.1) * d, c.z + dir.z * d);
  cam.lookAt(c.x, c.y + (opts.aim ?? 0) * size, c.z);
  return b.shoot(obj, cam);
}

/** Head-and-shoulders photo of any humanoid / creature object (used for NPC and boss portraits). */
export function bustPhoto(key: string, build: () => { obj: THREE.Object3D; focus: THREE.Object3D; opts?: BustOpts }): string {
  const hit = cache.get(key);
  if (hit) return hit.url;
  const { obj, focus, opts } = build();
  const shot = photographBust(obj, focus, opts);
  const url = shot ? shot.toDataURL('image/png') : '';
  cache.set(key, { url });
  return url;
}

// =====================================================================================================
// glyph baking
// =====================================================================================================
function bake(draw: (ctx: CanvasRenderingContext2D) => void, outline = 0): string {
  const raw = makeCanvas();
  const ctx = raw.getContext('2d')!;
  ctx.scale(SIZE / 128, SIZE / 128);
  ctx.save();
  // pad: glyphs are authored edge-to-edge in 128 units, shrink a touch so the stroke is never clipped
  ctx.translate(64, 66);
  ctx.scale(0.94, 0.94);
  ctx.translate(-64, -64);
  draw(ctx);
  ctx.restore();
  const out = outline > 0 ? sticker(raw, outline, true) : raw;
  return out.toDataURL('image/png');
}

export function itemIcon(id: string): IconSpec {
  const key = `item:${id}`;
  let hit = cache.get(key);
  if (hit) return hit;
  const glyph = ITEM_GLYPHS[id === 'astral_core' ? 'aether_shard' : id];
  const url = bake((ctx) => (glyph ? glyph(ctx, { c1: 0xffffff, c2: 0xffffff }) : fallbackGlyph(ctx, 'item', { c1: 0x9bb0c8, c2: 0xffffff })));
  hit = { url };
  cache.set(key, hit);
  return hit;
}

export function runeIcon(id: string, color: number): IconSpec {
  const key = `rune:${id}`;
  let hit = cache.get(key);
  if (hit) return hit;
  const url = bake((ctx) => drawRune(ctx, id, color));
  hit = { url };
  cache.set(key, hit);
  return hit;
}

export function gearIcon(a: ArmorDefinition): IconSpec {
  const key = `gear:${a.id}`;
  let hit = cache.get(key);
  if (hit) return hit;
  const pal = { c1: a.visual.primaryColor, c2: a.visual.accentColor };
  const table = a.slot === 'head' ? HEAD_GLYPHS : BODY_GLYPHS;
  const styleId = (a.slot === 'head' ? a.visual.headStyle : a.visual.armorStyle) ?? '';
  const fn = table[styleId] ?? table[a.id];
  const url = bake((ctx) => (fn ? fn(ctx, pal) : fallbackGlyph(ctx, 'gear', pal)));
  hit = { url };
  cache.set(key, hit);
  return hit;
}

export function weaponIcon(w: WeaponDefinition, heroClass?: HeroClassId): IconSpec {
  const art = weaponIconUrl(w);
  if (art) {
    const f = weaponIconFilter(w);
    return {
      url: art,
      filter: f === 'none' ? undefined : f,
      transform: w.subType === 'Heavy Blade' ? 'rotate(38deg) scale(1.28)' : undefined,
    };
  }
  const gloveVariant = w.subType === 'Gauntlet' && (heroClass === 'boxer' || (!heroClass && w.id === 'ring_gloves')) ? 'boxer' : 'standard';
  const key = `weapon:${w.id}:${w.visualStyle.primaryColor}:${w.visualStyle.accentColor}:${gloveVariant}`;
  let hit = cache.get(key);
  if (hit) return hit;
  const shot = photographWeapon(w, heroClass);
  const url = shot
    ? sticker(shot, 5, true).toDataURL('image/png')
    : bake((ctx) => fallbackGlyph(ctx, 'item', { c1: w.visualStyle.primaryColor, c2: w.visualStyle.accentColor }));
  hit = { url };
  cache.set(key, hit);
  return hit;
}

let beastRigs = new Map<string, AnimalRig>();
export function beastIcon(def: CompanionDefinition): IconSpec {
  if (['glimmerbee', 'cloudpuff', 'ripplefin', 'cycloon', 'cindrake', 'wispkin', 'pebblit', 'bubbletide'].includes(def.id)) return { url: `${import.meta.env.BASE_URL}assets/ultimate-monsters/icons/${def.id}.png` };
  if (['emberfox', 'raptor', 'amberwasp'].includes(def.id)) return { url: `${import.meta.env.BASE_URL}assets/frontier-creatures/icons/${def.id}.png` };
  if (def.id === 'starling' || def.id === 'duskbat') return { url: `${import.meta.env.BASE_URL}assets/fantasy-creatures/icons/${def.id}.png` };
  // Synchronous bespoke portraits for the imported creatures (the 3D photo booth is synchronous).
  if (['sporeling', 'pricklet', 'sunwing'].includes(def.id))
    return { url: `${import.meta.env.BASE_URL}assets/fantasy-creatures/icons/${def.id}.svg` };
  // every evolution stage is its own picture (the evolved forms are bigger, recoloured and wear an aura)
  const stage = def.stage ?? 0;
  const key = `beast:${def.id}:${stage}`;
  let hit = cache.get(key);
  if (hit) return hit;
  let rig = beastRigs.get(key);
  if (!rig) {
    // Portraits are captured synchronously; use the complete procedural bust, not a pending async load.
    rig = new AnimalRig(def, { imported: false });
    beastRigs.set(key, rig);
  }
  const wrap = new THREE.Group();
  wrap.add(rig.root);
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  // let the animator pose the neck / head once so the bounding box is the real, posed one
  rig.updateAnimation(0.05, 0);
  rig.updateAnimation(0.05, 0);
  wrap.updateMatrixWorld(true);
  const headPos = rig.headGroup.getWorldPosition(new THREE.Vector3());
  const bodyBox = new THREE.Box3().setFromObject(rig.root);
  const bodyC = bodyBox.getCenter(new THREE.Vector3());
  const fwd = new THREE.Vector3(headPos.x - bodyC.x, 0, headPos.z - bodyC.z);
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1);
  fwd.normalize();
  const bodySize = bodyBox.getSize(new THREE.Vector3()).length();
  const shot = photographBust(wrap, rig.headGroup, {
    center: headPos.clone().lerp(bodyC, 0.22),
    fwd,
    size: bodySize * 0.42,
    dist: 1.0,
    yaw: 0.5,
    lift: 0.12,
    fov: 24,
  });
  wrap.remove(rig.root);
  const url = shot ? shot.toDataURL('image/png') : '';
  hit = { url };
  cache.set(key, hit);
  return hit;
}

export function iconImg(spec: IconSpec, cls = 'ic'): string {
  const st = [spec.filter ? `filter:${spec.filter}` : '', spec.transform ? `transform:${spec.transform}` : ''].filter(Boolean).join(';');
  return `<img class="${cls}" src="${spec.url}" alt="" draggable="false"${st ? ` style="${st}"` : ''}>`;
}

/** free GPU memory held by the photo booth (call when the game no longer needs new icons) */
export function releasePhotoBooth(): void {
  if (!booth) return;
  booth.renderer.dispose();
  booth = null;
  iconRig = null;
  for (const rig of beastRigs.values()) rig.dispose();
  beastRigs = new Map();
}
