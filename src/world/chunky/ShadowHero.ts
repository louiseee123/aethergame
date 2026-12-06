// The five playable bodies (the Samurai joined the family when the martial artist was retired): the shadow-theme heroes drawn from
// the two reference arts. Black armour and cloth, violet aether light, tattered cloth that flies with the stride.
//   marksman - hooded gunslinger: wide hat, scarf mask, long coat, bandolier of glowing shells, quiver
//   cavalier - dread knight: blackened plate, spiked pauldrons, flame-crested great helm, tabard and cape
//   mage     - the wizard (image 2): tall hood, slit-eyed mask, branch-lit armour, ragged coat tails, belt gem, wisps
//   assassin - the crimson wraith (image 1): violet flesh, void face with lightning cracks, shoulder flames, wing-blades
//   samurai  - the black-lacquer ronin: kabuto with a lit crescent crest, demon-mask face, layered sode, lit lacing, a sun sigil
// They are skins on the shared skeleton (RN) like every other body, so RoninAnimator drives them unchanged.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CharacterRig } from '../CharacterRig';
import type { HeroClassId } from '../../core/types';
import { GLOW_SWATCHES } from '../../data/classes';
import { ARMOR_TONES, CAPE_TONES, DEFAULT_LOOK, EYE_TONES, SKIN_TONES, TRIM_TONES, sanitizeLook } from '../../data/heroLook';
import type { HeroLook } from '../../data/heroLook';
import { RN } from '../ronin/RoninModel';
import { SpringChain } from '../ronin/RoninKit';
import { ChunkySkin, G, coneAt, frustum, grp, lathe, mergeGeos, mesh, plate, ragged, strips, tint } from './ChunkySkin';
import { flameWisp, glowSprite, ownFlameMat, pulse, streakSprite } from './ClassFx';
import type { HeroSkin } from './HeroSkin';
import { blenderArmor } from './BlenderArmor';
import { FlowingCape } from './FlowingCape';
import featherSource from '../../assets/models/angel-feather.json?raw';

export type ShadowKind = Exclude<HeroClassId, 'boxer'>;

const TORSO: [number, number][] = [
  [0.001, -0.17],
  [0.172, -0.16],
  [0.176, -0.04],
  [0.19, 0.1],
  [0.23, 0.24],
  [0.268, 0.37],
  [0.285, 0.47],
  [0.268, 0.55],
  [0.19, 0.625],
  [0.001, 0.67],
];

const SPEC: Record<ShadowKind, { sx: number; sz: number; w: number; headScale: number }> = {
  marksman: { sx: 1.1, sz: 0.74, w: 0.97, headScale: 1.04 },
  cavalier: { sx: 1.22, sz: 0.82, w: 1.07, headScale: 1.1 },
  mage: { sx: 1.05, sz: 0.7, w: 0.94, headScale: 1.0 },
  celestial: { sx: 1.05, sz: 0.7, w: 0.94, headScale: 1.0 },
  assassin: { sx: 1.0, sz: 0.66, w: 0.9, headScale: 1.0 },
  samurai: { sx: 1.13, sz: 0.78, w: 1.03, headScale: 1.07 },
};

/** the aether colours offered on the start screen (the "hair" swatches of these bodies) */
export { GLOW_SWATCHES };

const WHITE = new THREE.Color(0xffffff);

/** Blender-authored curved feather, instanced in layered wing fans. */
const ANGEL_FEATHER = (() => {
  const data = JSON.parse(featherSource) as { positions: number[]; indices: number[] };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geo.setIndex(data.indices); geo.computeVertexNormals();
  return geo;
})();

let wingAsset: Promise<THREE.Group> | undefined;
function loadWingAsset(): Promise<THREE.Group> {
  if (!wingAsset) {
    const request = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/aether-wings/wing.glb`).then(gltf => gltf.scene);
    wingAsset = request; request.catch(() => { if (wingAsset === request) wingAsset = undefined; });
  }
  return wingAsset;
}

type WingLayer = { geometry: THREE.BufferGeometry; rest: Float32Array; side: number; phase: number };

export class ShadowHero extends ChunkySkin implements HeroSkin {
  readonly breathBase: { x: number; y: number; z: number };
  readonly scabbardGroup = new THREE.Group();
  private readonly kind: ShadowKind;
  private readonly sx: number;
  private readonly sz: number;
  private readonly prof: [number, number][];
  private readonly mat: Record<string, THREE.MeshStandardMaterial> = {};
  private readonly glowMats: { m: THREE.MeshBasicMaterial; hot: number; dim: number }[] = [];
  private readonly flame = { core: ownFlameMat(0x8f5cff, 0.8), hot: ownFlameMat(0xe0a8ff, 0.62) };
  private readonly headTop: THREE.Object3D[] = [];
  private readonly headRef: THREE.Group;
  private readonly legacyHead = new THREE.Group();
  private eye: { halos: THREE.Sprite[]; streaks: THREE.Sprite[]; bars: THREE.MeshBasicMaterial[]; node: THREE.Group } | null = null;
  private glow: number;
  private readonly clothKeys: string[] = [];
  /** the starting colour of every palette material (the armour tone is applied relative to these) */
  private readonly baseCol: Record<string, number> = {};
  /** the cloak: everything that hangs behind the hero (hidden by the Cloak option) */
  private readonly cloakParts: THREE.Object3D[] = [];
  private flowingCape: FlowingCape | null = null;
  private capeEmblem: THREE.Object3D | null = null;
  private capeGroup: THREE.Group | null = null;
  private capeMaterial: THREE.MeshStandardMaterial | null = null;
  /** the pieces the helm styles switch between, and what each style shows */
  private readonly helmAll = new Set<THREE.Object3D>();
  private helmSet: THREE.Object3D[][] = [[], [], []];
  private peakMesh: THREE.Mesh | null = null;
  private look: HeroLook = { ...DEFAULT_LOOK };
  private hatOn = false;
  private readonly celestialWings: THREE.Group[] = [];
  private readonly celestialWingTips: THREE.Group[] = [];
  private readonly wingLayers: WingLayer[] = [];
  private wingSpread = 0;
  private assetWings: THREE.Object3D[] = [];
  private castingFist: THREE.Group | null = null;
  private castingHand: THREE.Group | null = null;
  private rightCastingHand: THREE.Group | null = null;

  constructor(kind: ShadowKind, rig: CharacterRig, opts: { coatColor: number; glow: number; look?: HeroLook }) {
    super(rig, { headY: 0.83, headScale: SPEC[kind].headScale });
    this.kind = kind;
    this.headRef = rig.headGroup;
    const spec = SPEC[kind];
    this.sx = spec.sx;
    this.sz = spec.sz;
    this.prof = TORSO.map(([r, y]) => [r * spec.w, y] as [number, number]);
    this.breathBase = { x: spec.sx, y: 1, z: spec.sz };
    this.glow = opts.glow;
    this.look = sanitizeLook(opts.look);
    this.palette(opts.coatColor);
    this.hookArms();
    this.hookLegs();
    this.buildTorso(rig.chestGroup);
    // Keep the class-specific cloth, wings and shoulder joints, but retire the
    // old breastplate overlays: they were intersecting the new fitted shell.
    this.torsoMesh.visible = false;
    const oldTorsoDressing = this.dressing.splice(0);
    for (const piece of oldTorsoDressing) {
      if (piece.name === 'jointed-sode' || piece.name === 'jointed-pauldron') this.dressing.push(piece);
      else piece.visible = false;
    }
    // Keep legacy head pieces for their existing animation/equipment hooks, but
    // show the newly authored Blender helmet instead of two overlapping heads.
    this.legacyHead.visible = false;
    rig.headGroup.add(this.legacyHead);
    this.buildHead(this.legacyHead);
    this.buildArms();
    this.buildPelvis();
    this.buildLegs();
    this.buildFlowingCape(rig.chestGroup);
    // Replace the older ball-joint sleeves, knee spheres and boots with the
    // Blender-authored joint-local limb meshes; sockets and hands stay intact.
    for (const joint of [rig.leftArm, rig.rightArm, rig.leftForearm, rig.rightForearm,
      rig.leftLeg, rig.rightLeg, rig.leftShin, rig.rightShin, this.leftFoot, this.rightFoot]) {
      for (const child of joint.children) if ((child as THREE.Mesh).isMesh) child.visible = false;
    }
    this.buildEyes(rig.headGroup);
    // Do not stack the obsolete free-floating procedural armor over the fitted Blender shells.
    this.buildBlenderArmor(rig);
    this.setCustomization(opts.coatColor, opts.glow);
    this.applyLook(this.look);
    rig.headGroup.add(rig.headgearSocket);
    rig.headgearSocket.scale.setScalar(kind === 'cavalier' ? 0.78 : 0.72);
    rig.headgearSocket.position.set(0, kind === 'marksman' ? 0.12 : 0.06, -0.02);
    rig.armorSocket.scale.set(spec.sx * 1.12, 1.0, spec.sz * 1.5);
    this.scabbardGroup.visible = false;
    this.pelvis.add(this.scabbardGroup);
    if (kind === 'samurai') this.buildScabbard();
  }

  /** Replace the old rigid strips with one continuous, shoulder-pinned cloth. */
  private buildFlowingCape(chest: THREE.Group): void {
    for (const old of this.cloakParts) {
      old.visible = false;
      if (old.name.endsWith('-back-cloth')) old.name += '-legacy';
    }
    this.cloakParts.length = 0;
    const config: Record<ShadowKind, { width: number; length: number; split: number }> = {
      samurai: { width: .53, length: .90, split: .07 },
      marksman: { width: .50, length: 1.05, split: .18 },
      cavalier: { width: .65, length: 1.20, split: .04 },
      mage: { width: .57, length: 1.14, split: .10 },
      assassin: { width: .55, length: 1.05, split: .16 },
      celestial: { width: .51, length: 1.02, split: .12 },
    };
    const g = grp(chest, [0, .70, -.205]);
    g.name = `${this.kind}-back-cloth`;
    const cloth = this.kind === 'assassin' ? this.mat.robe : this.kind === 'mage' || this.kind === 'celestial' ? this.mat.clothDark : this.mat.cloth;
    this.capeGroup = g;
    // A separate material allows the cape to be dyed without recolouring the hood or clothing.
    this.capeMaterial = this.M.make(cloth.color.getHex(), { rough: .9, metal: .02, side: THREE.DoubleSide });
    this.flowingCape = new FlowingCape(this.capeMaterial, config[this.kind]);
    g.add(this.flowingCape.mesh);
    {
      const crest = grp(g);
      crest.name = `${this.kind}-back-emblem`;
      mesh(crest, new THREE.TorusGeometry(.075, .008, 8, 28), this.gl(.2));
      mesh(crest, G.sphere(6), this.gl(.6), [0, 0, 0], [.025, .025, .01]);
      this.capeEmblem = crest;
      this.flowingCape.attachEmblem(crest);
    }
    this.cloakParts.push(g);
  }

  public animateCloth(dt: number, speed: number, turn: number): void {
    if (!this.flowingCape || dt <= 0) return;
    this.flowingCape.update(dt, speed, turn);
    if (this.capeEmblem) this.flowingCape.attachEmblem(this.capeEmblem);
  }

  /** New, real 3D Blender-authored breastplate, helm and articulated pauldrons.
   * The older cloth, wings, hands, leg armor and animation skeleton remain live. */
  private buildBlenderArmor(rig: CharacterRig): void {
    const groups: Record<string, THREE.Group> = {};
    const parent: Record<string, THREE.Object3D> = {
      torso: rig.chestGroup, leftArm: rig.leftArm, rightArm: rig.rightArm,
      leftForearm: rig.leftForearm, rightForearm: rig.rightForearm,
      leftLeg: rig.leftLeg, rightLeg: rig.rightLeg, leftShin: rig.leftShin, rightShin: rig.rightShin,
      leftFoot: this.leftFoot, rightFoot: this.rightFoot,
      head: rig.headGroup, head0: rig.headGroup, head1: rig.headGroup, head2: rig.headGroup,
    };
    for (const part of Object.keys(parent)) {
      const g = new THREE.Group();
      g.name = `blender-${this.kind}-${part}`;
      parent[part].add(g);
      groups[part] = g;
    }
    const eyes = this.gl(.25);
    this.headEyeBars.push(eyes);
    for (const [key, geometry] of blenderArmor(this.kind)) {
      const [part, material] = key.split(':');
      const mat = material === 'eyes' ? eyes : this.mat[material];
      if (!groups[part] || !mat) throw new Error(`Unknown Blender armor material/part: ${key}`);
      // Templates are cached; each rig owns a disposable GPU geometry instance.
      const m = new THREE.Mesh(geometry.clone(), mat);
      m.userData.blenderArmorOwned = true;
      m.castShadow = true;
      m.receiveShadow = true;
      groups[part].add(m);
    }
    this.dressing.push(groups.torso, groups.leftArm, groups.rightArm);
    for (let style = 0; style < 3; style++) {
      const g = groups[`head${style}`];
      this.headTop.push(g);
      this.helmAll.add(g);
      this.helmSet[style].push(g);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // materials
  // ---------------------------------------------------------------------------------------------------------------------
  private palette(coat: number): void {
    const k = this.kind;
    const M = this.M;
    const mk = (name: string, c: number, rough = 0.72, metal = 0.08, side: THREE.Side = THREE.FrontSide): void => {
      this.mat[name] = M.make(c, { rough, metal, side });
      this.baseCol[name] = c;
    };
    const dark = k === 'celestial' ? 0xe5e1d4 : k === 'assassin' ? 0x0d0a13 : 0x14111c;
    mk('blk', dark, 0.55, 0.22);
    mk('blk2', tint(dark, 0.07, 0.04, 0), 0.45, 0.4);
    mk('robe', k === 'celestial' ? 0xcdd7e0 : 0x0e0b14, 0.9, 0.02, THREE.DoubleSide);
    mk('cloth', coat, 0.85, 0.02, THREE.DoubleSide);
    mk('clothDark', tint(coat, -0.04, 0, 0), 0.88, 0.02, THREE.DoubleSide);
    mk('clothLight', tint(coat, 0.1, 0.08, 0), 0.8, 0.02, THREE.DoubleSide);
    mk('steel', k === 'celestial' ? 0xe5d8b4 : 0x1c1927, 0.34, 0.78);
    mk('steel2', k === 'celestial' ? 0xfff2d6 : 0x35304a, 0.3, 0.82);
    mk('trim', k === 'celestial' ? 0xb4873f : 0x7d73a8, 0.3, 0.85);
    mk('gold', 0xb99450, 0.34, 0.78);
    if (k === 'celestial') {
      mk('feather', 0xe7e7e2, 1, 0, THREE.DoubleSide);
      mk('featherShadow', 0xc5ced0, 1, 0, THREE.DoubleSide);
      mk('featherWarm', 0xf5f2e9, 1, 0, THREE.DoubleSide);
      mk('celestialBlue', 0x334b5e, 0.56, 0.35, THREE.DoubleSide);
    }
    mk('leather', 0x3a2b3a, 0.7, 0.05);
    mk('leatherDark', 0x241a2a, 0.76, 0.04);
    mk('wrap', k === 'marksman' ? 0x5c5776 : 0x9a96a8, 0.9, 0.02);
    mk('wrapDark', k === 'marksman' ? 0x433f58 : 0x6a6679, 0.92, 0.02);
    mk('skin', 0x6c50b6, 0.62, 0.04);
    mk('face', 0xb57b5d, 0.75, 0.01);
    mk('faceLight', 0xd89e7d, 0.7, 0.01);
    mk('skinDark', 0x45348c, 0.68, 0.04);
    mk('skinLight', 0x8a6ad6, 0.6, 0.04);
    mk('voidFace', 0x05030a, 0.9, 0);
    mk('glove', k === 'celestial' ? 0xf4e8cf : 0x120f19, 0.5, 0.15);
    mk('boot', k === 'celestial' ? 0xd8d2c2 : k === 'cavalier' ? 0x1c1927 : 0x16121f, 0.6, 0.15);
    mk('lilac', 0x6b46d8, 0.55, 0.1);
    // the samurai's black lacquer (plates), a darker crimson lacquer, and a double-sided lacquer for open lames
    mk('lac', 0x1b1119, 0.36, 0.55);
    mk('lac2', 0x2d1c29, 0.32, 0.62);
    mk('lacRed', 0x5a1228, 0.42, 0.35);
    mk('lacD', 0x1b1119, 0.4, 0.5, THREE.DoubleSide);
    this.clothKeys.push('cloth', 'clothDark', 'clothLight');
  }

  /** a glowing (unlit) material that follows the hero's aether colour; hot = 0..1 mix toward white */
  private gl(hot = 0, opacity = 1, dim = 1): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ color: this.glow, toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
    if (opacity < 1) m.blending = THREE.AdditiveBlending;
    this.glowMats.push({ m, hot: this.kind === 'samurai' ? hot * 0.35 : hot, dim });
    return m;
  }

  private bar(parent: THREE.Object3D, pos: [number, number, number], size: [number, number, number], rot: [number, number, number] = [0, 0, 0], hot = 0): THREE.Mesh {
    return mesh(parent, G.box(), this.gl(hot), pos, size, rot);
  }

  private front(x: number, y: number): number {
    let r = 0.2;
    for (let i = 0; i < this.prof.length - 1; i++) {
      const [r0, y0] = this.prof[i];
      const [r1, y1] = this.prof[i + 1];
      if (y >= y0 && y <= y1) {
        r = r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
        break;
      }
    }
    return r * this.sz * 0.93 * Math.sqrt(Math.max(0, 1 - Math.pow(x / (r * this.sx), 2)));
  }

  /** Fine, raised metalwork made as one mesh per material rather than a draw call per line. */
  private inlay(parent: THREE.Object3D, paths: [number, number][][], z: number, material: THREE.Material, width = .009): THREE.Mesh {
    const pieces: THREE.BufferGeometry[] = [];
    for (const path of paths) for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1], [x1, y1] = path[i];
      const dx = x1 - x0, dy = y1 - y0;
      const segment = new THREE.BoxGeometry(width, Math.hypot(dx, dy), .006);
      segment.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.atan2(dx, dy))), new THREE.Vector3(1, 1, 1)));
      pieces.push(segment);
    }
    return mesh(parent, mergeGeos(pieces), material);
  }

  /** an aether-lit flame cluster */
  private fire(parent: THREE.Object3D, pos: [number, number, number], size: number, leaves = 3, seed = 0, rot: [number, number, number] = [0, 0, 0]): THREE.Group {
    const f = flameWisp(this.glow, size, leaves, seed, this.flame);
    f.position.set(pos[0], pos[1], pos[2]);
    f.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(f);
    return f;
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // torso
  // ---------------------------------------------------------------------------------------------------------------------
  private buildTorso(chest: THREE.Group): void {
    const k = this.kind;
    const m = this.mat;
    const base = k === 'assassin' ? m.skin : k === 'marksman' ? m.leatherDark : m.blk;
    this.torsoMesh = mesh(chest, lathe(this.prof, 8), base, [0, 0, 0], [this.sx, 1, this.sz], [0, 0, 0], true);
    // neck + shoulder slope
    const neck = k === 'assassin' ? m.skin : m.blk;
    mesh(chest, G.mast(0.1, 0.085, 0.2, 8), neck, [0, 0.55, -0.012]);
    for (const sx of [-1, 1]) mesh(chest, G.sphere(7), neck, [sx * 0.135, 0.612, -0.03], [0.17, 0.062, 0.11], [0, 0, -sx * 0.32]);
    if (k === 'marksman') this.torsoMarksman(chest);
    else if (k === 'cavalier') this.torsoCavalier(chest);
    else if (k === 'celestial') this.torsoCelestial(chest);
    else if (k === 'mage') this.torsoMage(chest);
    else if (k === 'samurai') this.torsoSamurai(chest);
    else this.torsoAssassin(chest);
  }

  /** an open coat: back + sides of a lathe with a gap at the front */
  private openCoat(chest: THREE.Group, prof: [number, number][], gap: number, mat: THREE.Material, scale: [number, number, number]): THREE.Mesh {
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32, gap, Math.PI * 2 - gap * 2);
    return mesh(chest, g, mat, [0, 0, 0], scale, [0, 0, 0], true);
  }

  private torsoMarksman(chest: THREE.Group): void {
    const m = this.mat;
    const w = SPEC.marksman.w;
    const coat: [number, number][] = [
      [0.26 * w, -0.2],
      [0.245 * w, -0.04],
      [0.25 * w, 0.08],
      [0.285 * w, 0.24],
      [0.318 * w, 0.4],
      [0.33 * w, 0.48],
      [0.312 * w, 0.565],
      [0.25 * w, 0.62],
    ];
    const c = this.openCoat(chest, coat, 0.46, m.cloth, [this.sx, 1, this.sz]);
    this.dressing.push(c);
    // lapels along the open edge, a stand-up collar, a shoulder yoke
    for (const sx of [-1, 1]) {
      const seg = mesh(chest, G.box(), m.clothLight, [sx * 0.15, 0.26, this.front(0.15, 0.26) - 0.04], [0.045, 0.78, 0.03], [0, sx * 0.34, sx * 0.1]);
      this.dressing.push(seg);
      const cap = mesh(chest, G.sphere(7), m.cloth, [sx * 0.262, 0.585, -0.025], [0.155, 0.085, 0.165], [0, 0, -sx * 0.45]);
      this.dressing.push(cap);
    }
    this.dressing.push(mesh(chest, lathe([[0.1, 0.5], [0.17, 0.69], [0.152, 0.715], [0.09, 0.56]], 8), m.cloth, [0, 0, -0.012], [1.18, 1, 0.9], [0, 0, 0], true));
    // bandolier: a strap across the chest studded with glowing shells
    const strap = mesh(chest, G.box(), m.leather, [0, 0.3, this.front(0, 0.3) + 0.02], [0.075, 0.84, 0.03], [0, 0, 0.58], true);
    this.dressing.push(strap);
    for (let i = 0; i < 6; i++) {
      const t = (i - 2.5) * 0.12;
      const x = -Math.sin(0.58) * t * 1.0;
      const y = 0.3 + Math.cos(0.58) * t * 1.0;
      const sh = mesh(chest, G.mast(0.016, 0.014, 0.075, 5), this.gl(0.35), [x, y, this.front(x, y) + 0.046], 1, [0, 0, -0.58]);
      this.dressing.push(sh);
    }
    // quiver on the back with the fletching peeking over the shoulder
    const qv = grp(chest, [0.13, 0.22, -0.27], [0.1, 0, -0.38]);
    mesh(qv, G.mast(0.075, 0.062, 0.5, 7), m.leather, [0, -0.02, 0], 1, [0, 0, 0], true);
    mesh(qv, G.mast(0.08, 0.08, 0.035, 7), m.leatherDark, [0, 0.43, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const shaft = grp(qv, [Math.cos(a) * 0.028, 0.46, Math.sin(a) * 0.028], [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]);
      mesh(shaft, G.mast(0.0055, 0.0055, 0.2, 4), m.wrap);
      mesh(shaft, G.box(), this.gl(0.2), [0, 0.2, 0], [0.004, 0.06, 0.04]);
      mesh(shaft, G.box(), this.gl(0.2), [0, 0.2, 0], [0.04, 0.06, 0.004]);
    }
    // a long scarf: the mask's tail streams behind
    this.scarf(chest, [0.0, 0.6, -0.1], 0.14, 0.78, m.clothLight);
  }

  private scarf(chest: THREE.Group, at: [number, number, number], w: number, len: number, mat: THREE.Material): void {
    const g = grp(chest, at);
    g.name = `${this.kind}-back-cloth`;
    mesh(g, ragged([[0, w, len], [w * 0.7, w * 0.8, len * 0.78]], 0, 0.12), mat, [0, 0, 0], 1, [0, 0, 0], true);
    this.scarfTail.add(g, [0.1, 0, 0], 38, 2.6, 1.0, 1.05);
    this.cloakParts.push(g);
  }

  private torsoCavalier(chest: THREE.Group): void {
    const m = this.mat;
    const w = SPEC.cavalier.w;
    // breastplate with a ridge, a gorget and a faulded hem
    const bp: [number, number][] = [
      [0.205 * w, -0.1],
      [0.215 * w, 0.06],
      [0.255 * w, 0.22],
      [0.292 * w, 0.37],
      [0.302 * w, 0.47],
      [0.282 * w, 0.55],
      [0.2 * w, 0.625],
    ];
    this.dressing.push(mesh(chest, lathe(bp, 8), m.steel2, [0, 0, 0], [this.sx * 1.03, 1, this.sz * 1.06], [0, 0, 0], true));
    // centre ridge + glowing rim
    this.dressing.push(mesh(chest, G.box(), m.trim, [0, 0.33, this.front(0, 0.33) + 0.045], [0.03, 0.62, 0.05], [0.04, 0, 0]));
    for (const sx of [-1, 1]) {
      this.dressing.push(this.bar(chest, [sx * 0.19, 0.38, this.front(sx * 0.19, 0.38) + 0.015], [0.014, 0.4, 0.014], [0, sx * -0.55, sx * 0.12]));
    }
    // the sigil: a lance-point diamond
    const dia = this.bar(chest, [0, 0.31, this.front(0, 0.31) + 0.065], [0.1, 0.1, 0.012], [0, 0, Math.PI / 4], 0.3);
    this.dressing.push(dia);
    pulse(dia, 0.12, 2.6);
    this.dressing.push(this.bar(chest, [0, 0.46, this.front(0, 0.46) + 0.062], [0.014, 0.1, 0.012]));
    this.dressing.push(this.bar(chest, [0, 0.16, this.front(0, 0.16) + 0.056], [0.014, 0.1, 0.012]));
    // gorget: stacked collar plates
    for (let i = 0; i < 3; i++) this.dressing.push(mesh(chest, lathe([[0.15 - i * 0.01, 0.56 + i * 0.04], [0.17 - i * 0.012, 0.58 + i * 0.04], [0.16 - i * 0.012, 0.61 + i * 0.04], [0.14 - i * 0.01, 0.6 + i * 0.04]], 8), m.steel, [0, 0, -0.01], [1.2, 1, 0.95], [0, 0, 0], true));
    // cape from the pauldrons: long, ragged, indigo with a violet lining
    const cape = grp(chest, [0, 0.6, -0.2]);
    cape.name = 'cavalier-back-cloth';
    mesh(cape, ragged([[-0.26, 0.2, 0.96], [-0.09, 0.19, 1.1], [0.09, 0.19, 1.08], [0.26, 0.2, 0.92]], 0, 0.1), m.cloth, [0, 0, 0], 1, [0, 0, 0], true);
    mesh(cape, ragged([[-0.17, 0.12, 0.78], [0, 0.14, 0.9], [0.17, 0.12, 0.76]], -0.012, 0.1), m.lilac, [0, 0, 0], 1, [0, 0, 0]);
    this.scarfTail.add(cape, [0.06, 0, 0], 30, 2.4, 0.9, 0.9);
    this.cloakParts.push(cape);
    // the pauldrons: three stacked plates, big spikes, a lit rim
    for (const sx of [-1, 1]) this.pauldron(sx > 0 ? this.rig.leftArm : this.rig.rightArm, sx as 1 | -1, 1.0, 4);
  }

  /** A ceremonial armored seraph, with jointed wings of layered, ridged feathers. */
  private torsoCelestial(chest: THREE.Group): void {
    const m = this.mat;
    const armor = mesh(chest, lathe([[0.19, -0.06], [0.24, 0.22], [0.29, 0.46], [0.26, 0.57], [0.16, 0.62]], 12), m.steel2, [0, 0, 0], [this.sx, 1, this.sz], [0, 0, 0], true);
    this.dressing.push(armor);
    // Nested cuirass plates and the sunburst give the light body definition from a distance.
    const breast = mesh(chest, plate([[-.22,.48],[-.16,.20],[0,.08],[.16,.20],[.22,.48],[.13,.55],[0,.48],[-.13,.55]], .025), m.celestialBlue, [0, 0, .205]);
    this.dressing.push(breast);
    const inset = mesh(chest, plate([[-.16,.45],[-.11,.23],[0,.14],[.11,.23],[.16,.45],[0,.39]], .02), m.steel, [0, 0, .228]);
    this.dressing.push(inset);
    const sun = mesh(chest, new THREE.TorusGeometry(.075, .009, 8, 32), m.trim, [0, .33, .25]);
    this.dressing.push(sun);
    this.dressing.push(mesh(chest, new THREE.OctahedronGeometry(.043), this.gl(.5), [0, .33, .265]));
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      this.dressing.push(this.bar(chest, [Math.sin(a) * .105, .33 + Math.cos(a) * .105, .254], [.009, .045, .008], [0, 0, -a], .3));
    }
    // The CC0 Aether wing frame supplements our flexible feathers. Keep a
    // mounted sentinel so an async load cannot attach to a switched class.
    const assetMount = grp(chest, [0, .57, -.52]);
    assetMount.name = 'celestial-wing-asset';
    if (typeof window !== 'undefined' && window.location) void loadWingAsset().then(template => {
      if (!assetMount.parent) return;
      const model = template.clone(true); model.name = 'imported-aether-wings';
      model.scale.setScalar(.9); model.rotation.y = Math.PI;
      model.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry = node.geometry.clone(); node.userData.rigOwnedGeometry = true;
        const source = Array.isArray(node.material) ? node.material[0] : node.material;
        node.material = source.name.includes('Gold') ? m.trim : m.feather;
        node.castShadow = true; node.receiveShadow = true;
      });
      assetMount.add(model);
      this.assetWings = ['LeftWingPivot', 'RightWingPivot'].map(name => model.getObjectByName(name)).filter((x): x is THREE.Object3D => !!x);
      this.rig.onImportedHeroReady?.();
    }).catch(error => console.warn('Could not load celestial wing asset; keeping existing feathers.', error));
    for (const side of [-1, 1]) {
      // Layered wing-shaped pauldrons rather than the mage's spiked shoulders.
      this.dressing.push(mesh(chest, G.sphere(10), m.celestialBlue, [side * .29, .54, 0], [.18, .09, .15], [0, 0, side * .2], true));
      for (let i = 0; i < 3; i++) this.dressing.push(mesh(chest, G.sphere(8), i === 0 ? m.trim : m.steel2,
        [side * (.28 + i * .055), .57 - i * .025, .07], [.12, .037, .105], [0, 0, -side * .38], true));
      this.dressing.push(this.bar(chest, [side * .155, .25, .23], [.012, .21, .012], [0, 0, side * .45], .15));

      // Shoulder-pinned, two-joint wings: overlapping flight feathers, softer
      // secondaries and short coverts hide the hinge and follow its motion.
      const wing = grp(chest, [side * .18, .48, -.25]);
      wing.name = side < 0 ? 'celestial-wing-left' : 'celestial-wing-right';
      wing.rotation.y = side * 1.02; wing.rotation.z = -side * .56;
      this.celestialWings.push(wing);
      const tip = grp(wing, [side * .76, .52, -.035]);
      tip.name = 'celestial-wing-tip'; tip.rotation.y = side * .9; tip.rotation.z = -side * .75;
      this.celestialWingTips.push(tip);
      const inner: THREE.BufferGeometry[][] = [[], [], []];
      const outer: THREE.BufferGeometry[][] = [[], [], []];
      const feather = (layer: number, i: number, count: number, width: number, length: number, angle: number, yOffset: number, z: number): void => {
        const t = i / (count - 1);
        const x = .04 + 1.18 * t, y = .12 + .70 * Math.sin(t * 1.05) + yOffset;
        const isOuter = x >= .76;
        const pos = new THREE.Vector3(side * (x - (isOuter ? .76 : 0)), y - (isOuter ? .52 : 0), z + (isOuter ? .035 : 0));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(.05, side * .07, side * angle));
        const g = ANGEL_FEATHER.clone().applyMatrix4(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(width, length, 1)));
        (isOuter ? outer : inner)[layer].push(g);
      };
      for (let i = 0; i < 15; i++) {
        const t = i / 14;
        feather(0, i, 15, .24 - .035 * t, .73 + .57 * t, .13 + .68 * t, -.02, -.075);
      }
      for (let i = 0; i < 18; i++) {
        const t = i / 17;
        feather(1, i, 18, .19, .46 + .33 * t, .12 + .55 * t, .04, -.035);
      }
      for (let i = 0; i < 22; i++) {
        const t = i / 21;
        feather(2, i, 22, .15, .25 + .13 * t, .10 + .43 * t, .10, .012);
      }
      for (const [parent, lists] of [[wing, inner], [tip, outer]] as const) {
        lists.forEach((parts, layer) => {
          if (!parts.length) return;
          const geometry = mergeGeos(parts);
          parts.forEach(g => g.dispose());
          const f = mesh(parent, geometry, [m.featherShadow, m.feather, m.featherWarm][layer], [0, 0, 0], 1, [0, 0, 0], true);
          f.name = ['celestial-primary-feathers', 'celestial-secondary-feathers', 'celestial-covert-feathers'][layer];
          f.userData.rigOwnedGeometry = true;
          const position = geometry.getAttribute('position') as THREE.BufferAttribute;
          position.setUsage(THREE.DynamicDrawUsage);
          this.wingLayers.push({ geometry, rest: new Float32Array(position.array as ArrayLike<number>), side, phase: layer * .45 + (parent === tip ? .8 : 0) });
        });
      }
    }
  }

  public animateWings(time: number, speed: number, _combat: number, action: string, actionU: number, dt: number): void {
    // Folded in exploration and battle alike. Only an actual attack opens the
    // shoulder and tip hinges; an interrupted action eases back to the fold.
    const ultimate = action.startsWith('ult_');
    const attack = action.startsWith('light_') || ['cast', 'slash', 'slash_h', 'slash_up', 'heavy_slash', 'thrust', 'jump_slash', 'spin_slash', 'recoil', 'snipe', 'rapid', 'fan_fire', 'jump_shot'].includes(action);
    const smooth = (a: number, b: number, x: number): number => {
      const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const envelope = actionU < 0 ? 0 : smooth(0, .22, actionU) * (1 - smooth(ultimate ? .88 : .70, 1, actionU));
    const target = (ultimate ? 1 : attack ? .65 : 0) * envelope;
    this.wingSpread += (target - this.wingSpread) * (1 - Math.exp(-Math.max(0, dt) * 9));
    const fold = 1 - this.wingSpread;
    // Small, occasional beats remain visible in the folded posture without
    // spreading into the player's sightline during idle or movement.
    const period = speed > .1 ? 5.3 : 7.4;
    const cycle = ((time % period) + period) % period;
    const pulse = cycle < 1.8 ? Math.sin(Math.PI * cycle / 1.8) * Math.sin(Math.PI * cycle / .9) : 0;
    const beat = .018 * Math.sin(time * 1.15) + pulse * (speed > .1 ? .065 : .05);
    this.celestialWings.forEach((wing, i) => {
      const side = i === 0 ? -1 : 1;
      wing.rotation.y = side * (.14 + beat + fold * .88);
      wing.rotation.z = side * (.06 + beat * .8 - fold * .62);
      wing.rotation.x = .025 * Math.sin(time * 1.3) + pulse * .025;
      const tip = this.celestialWingTips[i];
      tip.rotation.y = side * (beat * .85 + .025 * Math.sin(time * 1.7 - .65) + fold * .9);
      tip.rotation.z = side * (beat * .6 - fold * .75);
    });
    this.assetWings.forEach((wing, i) => {
      const side = i === 0 ? -1 : 1;
      wing.rotation.y = side * (fold * .88 + beat);
      wing.rotation.z = side * (-fold * .58 + beat * .8);
    });
    // The feather surfaces bend behind the joints, like flexible cloth; they
    // are unique to this rig and returned to their authored rest shape at zero.
    for (const layer of this.wingLayers) {
      const attr = layer.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array, rest = layer.rest;
      for (let i = 0; i < arr.length; i += 3) {
        const x = rest[i], y = rest[i + 1];
        const flex = Math.min(1, Math.max(0, .42 - y + Math.abs(x) * .25));
        const wave = Math.sin(time * 2.0 - Math.abs(x) * 2.1 + layer.phase);
        arr[i] = x + layer.side * flex * .016 * wave;
        arr[i + 2] = rest[i + 2] + flex * (.035 * wave + .085 * pulse);
      }
      attr.needsUpdate = true;
    }
  }

  private headCelestial(head: THREE.Group): void {
    const m = this.mat;
    mesh(head, G.sphere(12), m.celestialBlue, [0, .04, -.02], [.17, .19, .16], [0, 0, 0], true);
    this.faceWedge(head, m.steel, m.steel2);
    // A narrow recessed visor separates the luminous eyes from the ivory faceplate.
    mesh(head, plate([[-.125,.075],[0,.045],[.125,.075],[.115,.02],[0,.005],[-.115,.02]], .012), m.celestialBlue, [0, 0, .191]);
    this.slitEyes(head, .12, .065);
    for (const side of [-1, 1]) {
      mesh(head, plate([[0,0],[.06,.025],[.09,.12],[.045,.09],[.02,.15],[-.01,.06]], .02), m.trim, [side * .13, .08, .06], [side, 1, 1], [0, 0, side * -.12]);
      this.bar(head, [side * .085, -.06, .19], [.008, .11, .008], [0, 0, -side * .35], .35);
    }
    mesh(head, new THREE.OctahedronGeometry(.036), this.gl(.5), [0, .17, .16]);
    // Three genuinely different crest choices, independent of the floating halo.
    const crown = grp(head); const laurel = grp(head); const diadem = grp(head);
    crown.name = 'celestial-crown'; laurel.name = 'celestial-laurel'; diadem.name = 'celestial-diadem';
    for (const side of [-1, 1]) {
      mesh(crown, coneAt([side * .1, .18, .02], [side * .35, 1, 0], .026, .15, 5), m.trim);
      for (let i = 0; i < 3; i++) mesh(laurel, G.sphere(6), m.trim, [side * (.13 + i * .01), .08 + i * .045, .09], [.025, .045, .01], [0, 0, -side * .55]);
      this.bar(diadem, [side * .075, .155, .14], [.11, .014, .01], [0, 0, side * .25], .15);
    }
    mesh(crown, coneAt([0, .19, .08], [0, 1, 0], .03, .19, 5), m.trim);
    mesh(diadem, new THREE.OctahedronGeometry(.035), this.gl(.55), [0, .18, .16]);
    this.headTop.push(crown, laurel, diadem);
    for (const o of [crown, laurel, diadem]) this.helmAll.add(o);
    this.helmSet = [[crown], [laurel], [diadem]];
  }

  private torsoMage(chest: THREE.Group): void {
    const m = this.mat;
    const w = SPEC.mage.w;
    const ar: [number, number][] = [
      [0.19 * w, -0.06],
      [0.205 * w, 0.1],
      [0.248 * w, 0.24],
      [0.285 * w, 0.37],
      [0.298 * w, 0.47],
      [0.275 * w, 0.55],
      [0.2 * w, 0.62],
    ];
    this.dressing.push(mesh(chest, lathe(ar, 8), m.blk2, [0, 0, 0], [this.sx * 1.03, 1, this.sz * 1.05], [0, 0, 0], true));
    // branch-like glow lines up the chest: a spine and two pairs of forking branches
    const lines: [number, number, number, number, number, number, number][] = [];
    const add = (x: number, y: number, len: number, rot: number, th = 0.011): void => {
      lines.push([x, y, this.front(x, y) + 0.034, th, len, 0.008, rot]);
    };
    add(0, 0.28, 0.6, 0);
    for (const sx of [-1, 1]) {
      add(sx * 0.06, 0.2, 0.14, sx * -0.85);
      add(sx * 0.11, 0.3, 0.13, sx * -0.7, 0.009);
      add(sx * 0.07, 0.42, 0.12, sx * -0.9);
      add(sx * 0.15, 0.48, 0.1, sx * -0.5, 0.008);
      add(sx * 0.19, 0.2, 0.08, sx * -0.4, 0.008);
    }
    this.dressing.push(mesh(chest, strips(lines), this.gl(0.25)));
    // high collar with a glowing rim
    this.dressing.push(mesh(chest, lathe([[0.1, 0.5], [0.185, 0.7], [0.168, 0.74], [0.09, 0.58]], 8), m.blk, [0, 0, -0.014], [1.15, 1, 0.92], [0, 0, 0], true));
    // the pauldrons are torn and spiked
    for (const sx of [-1, 1]) this.pauldron(sx > 0 ? this.rig.leftArm : this.rig.rightArm, sx as 1 | -1, .85, 3);
    // a hanging back cloth (the hood's tail)
    this.scarf(chest, [0, 0.66, -0.2], 0.16, 0.95, m.lilac);
  }

  private torsoAssassin(chest: THREE.Group): void {
    const m = this.mat;
    // grey wraps around the belly and the ribs
    for (let i = 0; i < 7; i++) {
      const y = -0.15 + i * 0.075;
      const r = this.prof.find(([, yy]) => yy >= y)?.[0] ?? 0.2;
      const band = mesh(chest, lathe([[r * 1.05, y - 0.03], [r * 1.07, y - 0.03], [r * 1.07, y + 0.03], [r * 1.05, y + 0.03]], 10), i % 2 ? m.wrap : m.wrapDark, [0, 0, 0], [this.sx, 1, this.sz], [0, i * 0.4, 0]);
      this.dressing.push(band);
    }
    // the spiral of aether on the chest
    const pts: THREE.Vector3[] = [];
    const cy = 0.41;
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      const a = t * Math.PI * 4.2;
      const rr = 0.012 + t * 0.085;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr * 1.05;
      pts.push(new THREE.Vector3(x, cy + y, this.front(x, cy + y) + 0.014));
    }
    const sp = mesh(chest, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.0095, 12, false), this.gl(0.2));
    this.dressing.push(sp);
    this.dressing.push(mesh(chest, G.sphere(6), this.gl(0.6), [0, cy, this.front(0, cy) + 0.02], [0.02, 0.02, 0.012]));
    // The old spiked collar, shoulder flames and floating scythe-wings are
    // deliberately absent: the fitted hood and cloak provide the silhouette.
    // a ragged cloak down the back
    const cloak = grp(chest, [0, 0.58, -0.17]);
    cloak.name = 'assassin-back-cloth';
    mesh(cloak, ragged([[-0.2, 0.17, 0.85], [-0.07, 0.15, 1.0], [0.07, 0.15, 0.96], [0.2, 0.17, 0.8]], 0, 0.1), m.robe, [0, 0, 0], 1, [0, 0, 0], true);
    this.scarfTail.add(cloak, [0.05, 0, 0], 32, 2.5, 0.95, 0.95);
    this.cloakParts.push(cloak);
  }

  /** the dō: a lacquered cuirass of horizontal lames with lit lacing and the sun sigil, a high collar, layered sode, a long haori */
  private torsoSamurai(chest: THREE.Group): void {
    const m = this.mat;
    const w = SPEC.samurai.w;
    const dou: [number, number][] = [
      [0.21 * w, -0.12],
      [0.216 * w, 0.04],
      [0.256 * w, 0.2],
      [0.292 * w, 0.36],
      [0.305 * w, 0.46],
      [0.285 * w, 0.545],
      [0.205 * w, 0.62],
    ];
    const rD = (y: number): number => {
      for (let i = 0; i < dou.length - 1; i++) {
        const [r0, y0] = dou[i];
        const [r1, y1] = dou[i + 1];
        if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
      }
      return 0.2;
    };
    // the cuirass front (z) at (x, y) and the yaw of its surface there
    const zD = (x: number, y: number): number => {
      const r = rD(y);
      return r * this.sz * 1.06 * 0.924 * Math.sqrt(Math.max(0, 1 - Math.pow(x / (r * this.sx * 1.03), 2)));
    };
    const yawD = (x: number, y: number): number => {
      const r = rD(y);
      const a = r * this.sx * 1.03;
      const b = r * this.sz * 1.06 * 0.924;
      return Math.atan2(x / (a * a), Math.max(0.001, zD(x, y)) / (b * b));
    };
    const sc: [number, number, number] = [this.sx * 1.03, 1, this.sz * 1.06];
    this.dressing.push(mesh(chest, lathe(dou, 8), m.lac, [0, 0, 0], sc, [0, 0, 0], true));
    // the lames: a raised ridge every hand's breadth, the lowest in crimson lacquer
    for (let i = 0; i < 6; i++) {
      const y = -0.04 + i * 0.1;
      const r = rD(y);
      this.dressing.push(mesh(chest, lathe([[r, y - 0.03], [r + 0.014, y], [r, y + 0.03]], 8), i === 0 ? m.lacRed : m.lac2, [0, 0, 0], sc));
    }
    // lit lacing between the ridges
    const lace: [number, number, number, number, number, number, number, number][] = [];
    for (const x of [-0.19, -0.1, 0.1, 0.19]) {
      for (let i = 0; i < 5; i++) {
        const y = 0.01 + i * 0.1;
        lace.push([x, y, zD(x, y) + 0.018, 0.014, 0.05, 0.01, 0, yawD(x, y)]);
      }
    }
    this.dressing.push(mesh(chest, strips(lace), this.gl(0.15)));
    // the sigil: a rising-sun ring on the breast, four ticks around it
    const sy = 0.385;
    const sz0 = zD(0, sy) + 0.03;
    const ring = mesh(chest, new THREE.TorusGeometry(0.068, 0.011, 12, 28), this.gl(0.2), [0, sy, sz0]);
    this.dressing.push(ring);
    pulse(ring, 0.12, 2.4);
    this.dressing.push(mesh(chest, G.sphere(6), this.gl(0.65), [0, sy, sz0 + 0.004], [0.032, 0.032, 0.014]));
    const ticks: [number, number, number, number, number, number, number, number][] = [];
    for (const [tx, ty, rz] of [[0, 0.115, 0], [0, -0.115, 0], [0.115, 0, Math.PI / 2], [-0.115, 0, Math.PI / 2]] as [number, number, number][]) {
      ticks.push([tx, sy + ty, zD(tx, sy + ty) + 0.028, 0.012, 0.04, 0.01, rz, 0]);
    }
    this.dressing.push(mesh(chest, strips(ticks), this.gl(0.2)));
    // a stand-up collar with a lit rim
    this.dressing.push(mesh(chest, lathe([[0.1, 0.5], [0.175, 0.7], [0.155, 0.73], [0.09, 0.56]], 8), m.lac2, [0, 0, -0.014], [1.16, 1, 0.92], [0, 0, 0], true));
    this.dressing.push(mesh(chest, new THREE.TorusGeometry(0.162, 0.0065, 12, 28), this.gl(0.2), [0, 0.722, -0.014], [1.16, 0.92, 1], [Math.PI / 2, 0, 0]));
    // sode on both shoulders
    for (const sx of [-1, 1]) this.sode(sx > 0 ? this.rig.leftArm : this.rig.rightArm, sx as 1 | -1);
    // haori: the long coat behind, black outside and crimson within; the sun burns on its back
    const cape = grp(chest, [0, 0.6, -0.2]);
    mesh(cape, ragged([[-0.25, 0.2, 0.74], [-0.08, 0.19, 0.84], [0.08, 0.19, 0.82], [0.25, 0.2, 0.7]], 0, 0.1), m.cloth, [0, 0, 0], 1, [0, 0, 0], true);
    mesh(cape, ragged([[-0.16, 0.12, 0.58], [0, 0.14, 0.7], [0.16, 0.12, 0.56]], -0.012, 0.1), m.lilac, [0, 0, 0], 1, [0, 0, 0]);
    const emb = grp(cape, [0, -0.27, -0.04], [0.1, 0, 0]);
    mesh(emb, new THREE.TorusGeometry(0.088, 0.011, 12, 28), this.gl(0.2));
    mesh(emb, G.sphere(6), this.gl(0.6), [0, 0, 0], [0.035, 0.035, 0.012]);
    this.scarfTail.add(cape, [0.06, 0, 0], 30, 2.4, 0.9, 0.9);
    this.cloakParts.push(cape);
  }

  /** sode: the layered rectangular shoulder guards (three lames hung from a lacquered cap, the lowest edge lit) */
  private sode(arm: THREE.Group, side: 1 | -1): void {
    const m = this.mat;
    const g = grp(arm, [0, 0.035, -0.004], [0, 0, -side * 0.18]);
    g.name = 'jointed-sode';
    this.dressing.push(g);
    mesh(g, G.sphere(8), m.lac2, [0, 0, 0], [0.165, 0.09, 0.155], [0, 0, 0], true);
    for (let i = 0; i < 3; i++) {
      const y = -0.065 - i * 0.078;
      const x = side * (0.075 + i * 0.026);
      const tilt = side * (0.16 + i * 0.05);
      mesh(g, G.box(), i === 1 ? m.lacRed : i % 2 ? m.lac : m.lac2, [x, y, 0], [0.035, 0.088, 0.3 - i * 0.02], [0, 0, tilt], true);
      if (i === 2) this.bar(g, [x + side * 0.022, y - 0.04, 0], [0.012, 0.012, 0.25], [0, 0, tilt]);
    }
  }

  /** a torn, spiked pauldron (the shoulder armour of the wizard art): a dome, a rim of spikes, a hanging rag */
  private pauldron(arm: THREE.Group, side: 1 | -1, big: number, spikes: number): void {
    const m = this.mat;
    const g = grp(arm, [0, 0.035, -0.005], [0, 0, -side * 0.38]);
    g.name = 'jointed-pauldron';
    this.dressing.push(g);
    mesh(g, G.sphere(8), this.kind === 'cavalier' ? m.steel2 : m.blk2, [0, 0, 0], [0.175 * big, 0.092 * big, 0.155 * big], [0, 0, 0], true);
    if (this.kind === 'cavalier') {
      for (let i = 1; i <= 2; i++) mesh(g, G.sphere(8), i % 2 ? m.steel : m.steel2, [side * i * 0.035, -0.045 * i, 0], [(0.17 - i * 0.012) * big, 0.07 * big, (0.15 - i * 0.01) * big], [0, 0, side * i * 0.14], true);
      mesh(g, lathe([[0.17 * big, -0.02], [0.176 * big, -0.02], [0.176 * big, 0.0], [0.17 * big, 0.0]], 10), this.gl(0.2), [0, 0.0, 0], [1, 1, 0.88]);
    }
    const sp: THREE.BufferGeometry[] = [];
    for (let i = 0; i < spikes; i++) {
      const a = spikes === 1 ? 0 : -0.65 + (1.3 * i) / (spikes - 1);
      const bx = Math.sin(a) * 0.1 * big;
      const bz = Math.cos(a) * 0.09 * big * (a === 0 ? 1 : 1);
      sp.push(coneAt([side * 0.03 * big + bx * 0.0, 0.06 * big, bz * 0.5 - 0.02], [side * 0.5, 1.0, Math.sin(a) * 0.9], 0.036 * big, (0.17 + (i % 2) * 0.07) * big, 5));
    }
    mesh(g, mergeGeos(sp), this.kind === 'cavalier' ? m.steel : m.blk, [0, 0, 0], 1, [0, 0, 0], true);
    if ((this.kind === 'mage' || this.kind === 'celestial')) {
      // the torn edge: a ragged strip hangs off the outside of the shoulder
      mesh(g, ragged([[side * 0.1, 0.08, 0.26], [side * 0.03, 0.07, 0.2]], 0.0, 0), m.robe, [0, -0.04, -0.03], 1, [0, side * 0.2, 0]);
      this.bar(g, [0, 0.065, 0.1], [0.14, 0.01, 0.01], [0, 0, 0]);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // head
  // ---------------------------------------------------------------------------------------------------------------------
  private buildHead(head: THREE.Group): void {
    const k = this.kind;
    if (k === 'marksman') this.headMarksman(head);
    else if (k === 'cavalier') this.headCavalier(head);
    else if (k === 'celestial') this.headCelestial(head);
    else if (k === 'mage') this.headMage(head);
    else if (k === 'samurai') this.headSamurai(head);
    else this.headAssassin(head);
    if (k === 'celestial') {
      const halo = mesh(head, new THREE.TorusGeometry(0.28, 0.012, 8, 36), this.gl(0.7), [0, 0.38, -0.08], 1, [Math.PI / 2, 0, 0]);
      halo.name = 'celestial-halo';
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        mesh(head, G.sphere(6), this.gl(0.9), [Math.cos(a) * 0.28, 0.38, -0.08 + Math.sin(a) * 0.28], 0.027);
      }
    }
  }

  /** the angular face wedge that mask / helm plates sit on (front at z ~ 0.182) */
  private faceWedge(head: THREE.Group, mat: THREE.Material, chinMat: THREE.Material = mat): void {
    mesh(head, frustum(0.19, 0.122, 0.13), mat, [0, 0.0, 0.052], [1, 1.28, 1], [0.04, 0, 0], true);
    mesh(head, frustum(0.16, 0.066, 0.14), chinMat, [0, -0.108, 0.058], [1, 0.62, 1], [0.1, 0, 0], true);
  }

  private slitEyes(head: THREE.Group, tilt = 0.28, w = 0.062): void {
    for (const sx of [-1, 1]) {
      const e = mesh(head, G.box(), this.gl(0.55), [sx * 0.05, 0.047, 0.186], [w, 0.014, 0.012], [0, 0, -sx * tilt]);
      this.headEyeBars.push(e.material as THREE.MeshBasicMaterial);
    }
  }
  private readonly headEyeBars: THREE.MeshBasicMaterial[] = [];

  /** kabuto: a lacquered bowl, a flaring neck guard of lames, a brow peak, wing flaps, the demon-mask face and a lit crescent crest */
  private headSamurai(head: THREE.Group): void {
    const m = this.mat;
    mesh(head, G.sphere(10), m.lac, [0, 0.05, -0.02], [0.172, 0.2, 0.188], [0, 0, 0], true);
    mesh(head, G.sphere(9), m.voidFace, [0, 0.03, 0.03], [0.132, 0.146, 0.142]);
    this.faceWedge(head, m.lac2, m.lac);
    mesh(head, G.box(), m.lac, [0, 0.105, 0.166], [0.19, 0.03, 0.06], [0.48, 0, 0], true);
    this.slitEyes(head, 0.44, 0.072);
    // the menpō: a fanged grille over the chin, lit cheek lines
    for (let i = 0; i < 3; i++) mesh(head, G.box(), m.voidFace, [0, -0.03 - i * 0.034, 0.19], [0.12 - i * 0.02, 0.012, 0.01]);
    for (const sx of [-1, 1]) {
      this.bar(head, [sx * 0.09, -0.04, 0.172], [0.008, 0.12, 0.008], [0.1, 0, sx * 0.3]);
      mesh(head, coneAt([sx * 0.04, -0.135, 0.186], [0, 1, 0.45], 0.012, 0.05, 4), m.trim);
      // the wing flaps turned back at the sides of the bowl
      mesh(head, G.box(), m.lac, [sx * 0.172, 0.06, -0.01], [0.028, 0.15, 0.13], [0, sx * 0.85, sx * 0.12], true);
    }
    // the shikoro: three lames flaring behind and beside the head
    const lame = (y0: number, r0: number, r1: number, drop: number, mat: THREE.Material): void => {
      const gap = 0.95;
      const g = new THREE.LatheGeometry([new THREE.Vector2(r0, y0), new THREE.Vector2(r1, y0 - drop)], 32, gap, Math.PI * 2 - gap * 2);
      mesh(head, g, mat, [0, 0, -0.02], 1, [0, 0, 0], true);
    };
    lame(0.01, 0.17, 0.205, 0.08, m.lacD);
    lame(-0.065, 0.195, 0.248, 0.08, m.lacD);
    lame(-0.125, 0.235, 0.29, 0.08, m.lacD);
    // the crest: a crescent moon that burns, on a dark backing, set on a short stem
    const N = 10;
    const a0 = -Math.PI + 0.22;
    const a1 = -0.22;
    const moon = (R: number, fat: number): [number, number][] => {
      const o: [number, number][] = [];
      for (let i = 0; i <= N; i++) {
        const a = a0 + (a1 - a0) * (i / N);
        o.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      for (let i = N; i >= 0; i--) {
        const a = a0 + (a1 - a0) * (i / N);
        const rr = R * (1 - fat * Math.sin(Math.PI * (i / N)));
        o.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      return o;
    };
    const crest = grp(head, [0, 0.385, 0.095], [-0.24, 0, 0]);
    mesh(crest, plate(moon(0.235, 0.5), 0.05), m.lac2, [0, 0, -0.012], 1, [0, 0, 0], true);
    // (a big unlit crescent: a touch dimmer than the trim, or the bloom turns it salmon instead of crimson)
    const face = mesh(crest, plate(moon(0.213, 0.46), 0.03), this.gl(0, 1, 0.6), [0, 0.002, 0.014]);
    pulse(face, 0.1, 2.1);
    mesh(crest, G.box(), m.lac2, [0, -0.215, -0.01], [0.06, 0.13, 0.07], [0, 0, 0], true);
    this.headTop.push(crest);
    // style 2: kuwagata, two swept horns on the brow instead of the moon
    const horns = grp(head, [0, 0.19, 0.15], [-0.2, 0, 0]);
    for (const sx of [-1, 1]) {
      const h = grp(horns, [sx * 0.02, 0, 0]);
      h.scale.x = sx;
      // (thick at the root, swept out and up to a point: a stag-beetle horn, drawn for +x and mirrored)
      mesh(h, plate([[-0.03, 0], [0.03, 0], [0.075, 0.06], [0.105, 0.15], [0.108, 0.27], [0.072, 0.2], [0.045, 0.13], [0, 0.085], [-0.03, 0.065]], 0.028), m.lac2, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(h, plate([[0.036, 0.01], [0.078, 0.065], [0.108, 0.15], [0.111, 0.27], [0.101, 0.27], [0.098, 0.155], [0.07, 0.075], [0.03, 0.02]], 0.012), this.gl(0.1, 1, 0.85), [0, 0, 0.013]);
    }
    horns.visible = false;
    this.helmAll.add(crest);
    this.helmAll.add(horns);
    this.helmSet = [[crest], [horns], []];
  }

  private headMage(head: THREE.Group): void {
    const m = this.mat;
    // the hood and a tall peak that bends back
    mesh(head, G.sphere(10), m.blk, [0, 0.055, -0.035], [0.18, 0.205, 0.205], [0, 0, 0], true);
    const peak = mesh(head, G.cone(6), m.blk, [0, 0.2, -0.09], [0.12, 0.52, 0.12], [-0.8, 0, 0], true);
    // Articulated linework rides the peak itself, so the short/halo styles still work.
    this.inlay(peak, [[[-.55,.1],[-.34,.28],[0,.42],[.34,.28],[.55,.1]], [[-.32,.29],[0,.60],[.32,.29]]], .62, this.gl(.12, 1, .7), .04);
    this.headTop.push(peak);
    this.peakMesh = peak;
    // a dark opening and the mask inside it
    mesh(head, G.sphere(9), m.voidFace, [0, 0.03, 0.02], [0.138, 0.152, 0.152]);
    this.faceWedge(head, m.blk2, m.blk);
    mesh(head, G.box(), m.blk, [0, 0.092, 0.168], [0.18, 0.032, 0.056], [0.25, 0, 0], true);
    this.slitEyes(head, 0.3, 0.066);
    // thin glowing lines down the cheeks and over the brow
    for (const sx of [-1, 1]) {
      this.bar(head, [sx * 0.075, -0.045, 0.176], [0.008, 0.11, 0.008], [0.1, 0, sx * 0.2]);
      this.bar(head, [sx * 0.045, -0.12, 0.172], [0.008, 0.06, 0.008], [0.3, 0, sx * -0.3]);
    }
    this.bar(head, [0, 0.12, 0.172], [0.05, 0.008, 0.008]);
    // hood rim: a dark lip around the opening
    mesh(head, new THREE.TorusGeometry(0.17, 0.02, 12, 28), m.blk, [0, 0.035, 0.07], [1, 1.12, 1], [0.05, 0, 0]);
    // style 2: no peak, a ring of light over the hood
    const halo = grp(head, [0, 0.37, -0.05], [-0.15, 0, 0]);
    mesh(halo, new THREE.TorusGeometry(0.2, 0.011, 12, 56), this.gl(0.25), [0, 0, 0], 1, [Math.PI / 2, 0, 0]);
    mesh(halo, new THREE.TorusGeometry(0.27, 0.005, 12, 56), this.gl(0.1, 1, 0.8), [0, 0, 0], 1, [Math.PI / 2, 0, 0]);
    halo.visible = false;
    this.helmAll.add(peak);
    this.helmAll.add(halo);
    this.helmSet = [[peak], [peak], [halo]];
  }

  private headAssassin(head: THREE.Group): void {
    const m = this.mat;
    // a sharp hood with a peaked brow and a trailing point
    mesh(head, G.sphere(10), m.robe, [0, 0.055, -0.04], [0.172, 0.2, 0.2], [0, 0, 0], true);
    const tail = mesh(head, G.cone(6), m.robe, [0, 0.06, -0.19], [0.1, 0.36, 0.1], [-1.5, 0, 0], true);
    this.headTop.push(tail);
    const brow = mesh(head, G.cone(5), m.robe, [0, 0.145, 0.13], [0.15, 0.2, 0.12], [1.25, 0, 0], true);
    this.headTop.push(brow);
    // the void face with lightning cracks
    mesh(head, G.sphere(9), m.voidFace, [0, 0.03, 0.04], [0.128, 0.148, 0.145], [0, 0, 0], true);
    const ck: [number, number, number, number, number, number, number][] = [];
    const zz = 0.176;
    const seg = (x: number, y: number, len: number, rot: number, th = 0.008): void => {
      ck.push([x, y, zz, th, len, 0.006, rot]);
    };
    seg(0.0, 0.1, 0.05, 0.5);
    seg(-0.018, 0.065, 0.05, -0.55);
    seg(0.008, 0.03, 0.05, 0.6);
    seg(-0.014, -0.012, 0.05, -0.45);
    seg(0.02, -0.055, 0.06, 0.4);
    seg(0.06, 0.082, 0.04, 1.2, 0.006);
    seg(-0.06, 0.012, 0.045, -1.2, 0.006);
    seg(0.065, -0.03, 0.04, 1.1, 0.006);
    this.dressing.push(mesh(head, strips(ck), this.gl(0.4)));
    for (const sx of [-1, 1]) {
      const e = mesh(head, G.box(), this.gl(0.75), [sx * 0.046, 0.05, 0.18], [0.04, 0.015, 0.012], [0, 0, -sx * 0.35]);
      this.headEyeBars.push(e.material as THREE.MeshBasicMaterial);
    }
    // hood rim
    mesh(head, new THREE.TorusGeometry(0.165, 0.018, 12, 28), m.robe, [0, 0.04, 0.075], [1, 1.12, 1], [0.05, 0, 0]);
    // style 2: two swept horns instead of the trailing point and the peaked brow
    const horns = grp(head, [0, 0, 0]);
    for (const sx of [-1, 1]) mesh(horns, coneAt([sx * 0.1, 0.13, -0.02], [sx * 0.55, 0.75, -0.55], 0.042, 0.32, 5), m.trim, [0, 0, 0], 1, [0, 0, 0], true);
    horns.visible = false;
    this.helmAll.add(tail);
    this.helmAll.add(brow);
    this.helmAll.add(horns);
    this.helmSet = [[tail, brow], [brow], [horns]];
  }

  private headCavalier(head: THREE.Group): void {
    const m = this.mat;
    // great helm: skull, a long faceplate, cheek plates, a crest and swept horns
    mesh(head, G.sphere(10), m.steel, [0, 0.04, -0.02], [0.165, 0.19, 0.18], [0, 0, 0], true);
    this.faceWedge(head, m.steel2, m.steel);
    mesh(head, G.box(), m.steel, [0, 0.092, 0.17], [0.2, 0.03, 0.06], [0.2, 0, 0], true);
    // visor slit + breaths
    const slit = mesh(head, G.box(), this.gl(0.5), [0, 0.046, 0.194], [0.15, 0.02, 0.012]);
    this.headEyeBars.push(slit.material as THREE.MeshBasicMaterial);
    for (let i = 0; i < 3; i++) mesh(head, G.box(), m.voidFace, [0, -0.02 - i * 0.034, 0.188], [0.1 - i * 0.015, 0.012, 0.01]);
    this.bar(head, [0, 0.0, 0.186], [0.008, 0.07, 0.01]);
    const hornMeshes: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      mesh(head, G.box(), m.steel, [sx * 0.15, -0.01, 0.0], [0.03, 0.16, 0.2], [0, 0, sx * 0.05], true);
      const horn = coneAt([sx * 0.15, 0.1, -0.02], [sx * 0.9, 0.7, -0.2], 0.04, 0.26, 5);
      const hm = mesh(head, horn, m.trim, [0, 0, 0], 1, [0, 0, 0], true);
      this.headTop.push(hm);
      hornMeshes.push(hm);
    }
    const ridge = mesh(head, G.box(), m.steel2, [0, 0.215, -0.02], [0.03, 0.05, 0.36], [0.2, 0, 0], true);
    this.headTop.push(ridge);
    // the flame crest
    const flame = this.fire(head, [0, 0.22, -0.12], 0.62, 3, 0.4, [-0.5, 0, 0]);
    this.headTop.push(flame);
    for (const o of [...hornMeshes, ridge, flame]) this.helmAll.add(o);
    this.helmSet = [[...hornMeshes, ridge, flame], [...hornMeshes, ridge], [ridge]];
  }

  private headMarksman(head: THREE.Group): void {
    const m = this.mat;
    // a hood close under a wide hat, a scarf mask up to the eyes, goggles with glowing lenses
    mesh(head, G.sphere(10), m.cloth, [0, 0.04, -0.03], [0.165, 0.185, 0.185], [0, 0, 0], true);
    mesh(head, G.sphere(9), m.voidFace, [0, 0.04, 0.03], [0.128, 0.14, 0.14]);
    mesh(head, frustum(0.18, 0.118, 0.12), m.wrapDark, [0, -0.025, 0.06], [1, 0.95, 1], [0.04, 0, 0], true); // the scarf over the nose and chin
    mesh(head, frustum(0.16, 0.066, 0.14), m.wrap, [0, -0.11, 0.058], [1, 0.6, 1], [0.1, 0, 0], true);
    mesh(head, G.box(), m.wrapDark, [0, 0.0, 0.18], [0.15, 0.012, 0.03]);
    for (const sx of [-1, 1]) {
      const e = mesh(head, G.box(), this.gl(0.55), [sx * 0.05, 0.05, 0.186], [0.05, 0.016, 0.012], [0, 0, -sx * 0.18]);
      this.headEyeBars.push(e.material as THREE.MeshBasicMaterial);
    }
    // hat: crown + band + a wide, slightly drooping brim
    const hat = grp(head, [0, 0.14, -0.015], [-0.07, 0, 0]);
    hat.name = 'marksman-hat';
    mesh(hat, G.mast(0.17, 0.125, 0.15, 10), m.blk, [0, 0, 0], 1, [0, 0, 0], true);
    mesh(hat, G.mast(0.175, 0.172, 0.04, 10), m.leather, [0, 0.0, 0]);
    this.bar(hat, [0, 0.02, 0.17], [0.05, 0.02, 0.012]);
    // Machined band, sight marks and clasp are part of the hat, so Hood/Plume and gear switches stay correct.
    this.inlay(hat, [[[-.14,.026],[-.075,.035],[0,.03],[.075,.035],[.14,.026]]], .176, m.trim, .007);
    for (const x of [-.12, -.09, .09, .12]) mesh(hat, G.sphere(6), m.trim, [x,.03,.177], [.008,.008,.004]);
    mesh(hat, new THREE.OctahedronGeometry(.023), this.gl(.35), [0,.035,.19], [1,1,.35]);
    const brim = mesh(hat, G.mast(0.32, 0.3, 0.018, 14), m.blk, [0, -0.005, 0.02], [1, 1, 1.0], [0, 0, 0], true);
    brim.rotation.x = 0.04;
    mesh(hat, G.mast(0.322, 0.322, 0.008, 14), m.blk2, [0, -0.012, 0.02]);
    const lens = this.gl(0.4);
    this.headEyeBars.push(lens);
    for (const sx of [-1, 1]) {
      const l = mesh(hat, G.sphere(7), lens, [sx * 0.065, 0.045, 0.172], [0.032, 0.032, 0.012]);
      void l;
      mesh(hat, G.mast(0.036, 0.036, 0.012, 8), m.trim, [sx * 0.065, 0.045, 0.168], 1, [Math.PI / 2, 0, 0]);
    }
    this.headTop.push(hat);
    // style 2: a plume pinned to the hat band
    const feather = grp(hat, [0.14, 0.03, 0.08], [-0.35, 0, -0.75]);
    mesh(feather, plate([[0, 0], [0.032, 0.06], [0.04, 0.17], [0.02, 0.29], [0, 0.4], [-0.014, 0.3], [-0.034, 0.17], [-0.026, 0.06]], 0.008), this.gl(0.1, 1, 0.85));
    mesh(feather, G.box(), m.trim, [0, 0.19, 0], [0.006, 0.4, 0.012]);
    feather.visible = false;
    this.helmAll.add(hat);
    this.helmAll.add(feather);
    this.helmSet = [[hat], [], [hat, feather]];
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // eyes: glow flare for the overdrive ultimates + the world anchors the cameras use
  // ---------------------------------------------------------------------------------------------------------------------
  private buildEyes(head: THREE.Group): void {
    const node = new THREE.Group();
    const halos: THREE.Sprite[] = [];
    const streaks: THREE.Sprite[] = [];
    for (const sx of [-1, 1]) {
      const ex = sx * 0.048;
      const h = glowSprite(0xffffff, 0.09, 0);
      h.position.set(ex, 0.045, 0.196);
      node.add(h);
      halos.push(h);
      const s = streakSprite(0xffffff, 0.3, 0.02, 0);
      s.position.set(ex, 0.045, 0.2);
      node.add(s);
      streaks.push(s);
    }
    node.visible = false;
    head.add(node);
    this.eye = { halos, streaks, bars: this.headEyeBars, node };
  }

  public setEyeGlow(k: number, color = 0xfbbf24): void {
    const g = this.eye;
    if (!g) return;
    g.node.visible = k > 0.002;
    if (!g.node.visible) return;
    const kk = Math.min(1.15, k);
    const c = new THREE.Color(color);
    for (const h of g.halos) {
      (h.material as THREE.SpriteMaterial).color.copy(c).multiplyScalar(1.2);
      (h.material as THREE.SpriteMaterial).opacity = Math.min(0.7, k * 0.6);
      h.scale.setScalar(0.034 + 0.034 * kk);
    }
    for (const s of g.streaks) {
      (s.material as THREE.SpriteMaterial).color.copy(c).multiplyScalar(1.5);
      (s.material as THREE.SpriteMaterial).opacity = Math.min(0.85, k * 0.9);
      s.scale.set(0.08 + 0.34 * kk, 0.0035 + 0.0045 * kk, 1);
    }
  }

  public eyeWorld(out: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3 {
    const h = this.headRef;
    h.updateWorldMatrix(true, false);
    out.set(0, 0.045, 0.18).applyMatrix4(h.matrixWorld);
    if (dir) dir.set(0, 0, 1).transformDirection(h.matrixWorld);
    return out;
  }

  public scabbardWorld(mouth: THREE.Vector3, axisToTip: THREE.Vector3): void {
    const g = this.scabbardGroup;
    this.pelvis.updateWorldMatrix(true, false);
    g.updateWorldMatrix(true, false);
    if (this.kind === 'samurai') mouth.set(0, 0, 0).applyMatrix4(g.matrixWorld);
    else mouth.set(0.25, 0.1, 0.05).applyMatrix4(this.pelvis.matrixWorld);
    axisToTip.set(0, 0, -1).transformDirection(g.matrixWorld);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // arms
  // ---------------------------------------------------------------------------------------------------------------------
  private buildArms(): void {
    const k = this.kind;
    const m = this.mat;
    const { leftArm, leftForearm, rightArm, rightForearm } = this.rig;
    const upper = k === 'assassin' ? m.skin : k === 'cavalier' ? m.steel : k === 'marksman' ? m.cloth : m.blk;
    const fore = k === 'assassin' ? m.skin : k === 'cavalier' ? m.steel2 : k === 'marksman' ? m.leather : m.blk2;
    const big = k === 'cavalier' ? 1.14 : k === 'assassin' ? 0.88 : k === 'samurai' ? 1.06 : 1.0;
    const one = (arm: THREE.Group, fo: THREE.Group, foreLen: number, side: 1 | -1): void => {
      mesh(arm, G.sphere(8), k === 'cavalier' ? m.steel2 : upper, [0, 0.005, 0], [0.13 * big, 0.125 * big, 0.125 * big], [0, 0, 0], true);
      mesh(arm, G.taper(0.1 * big, 0.082 * big, RN.armL1, 7), upper, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(fo, G.sphere(7), k === 'cavalier' ? m.steel2 : upper, [0, 0, 0], 0.088 * big, [0, 0, 0], true);
      mesh(fo, G.taper(0.086 * big, 0.068 * big, foreLen, 7), upper === m.skin ? m.skin : fore, [0, 0, 0], 1, [0, 0, 0], true);
      if (k === 'assassin') {
        // wraps up the forearm
        for (let i = 0; i < 5; i++) mesh(fo, G.taper(0.082 - i * 0.002, 0.08 - i * 0.002, 0.035, 7), i % 2 ? m.wrap : m.wrapDark, [0, -0.06 - i * 0.045, 0], 1, [0.05 * side * (i % 2 ? 1 : -1), i * 0.5, 0.06]);
      } else if (k === 'cavalier') {
        mesh(fo, G.taper(0.1, 0.078, foreLen * 0.78, 6), m.steel2, [0, -foreLen * 0.06, 0], 1, [0, 0, 0], true);
        mesh(fo, coneAt([0, -0.02, -0.03], [0, 0.1, -1], 0.03, 0.12, 5), m.trim);
        mesh(fo, lathe([[0.1, -0.2], [0.105, -0.2], [0.105, -0.18], [0.1, -0.18]], 8), this.gl(0.2), [0, 0, 0], [1, 1, 1]);
      } else if ((k === 'mage' || k === 'celestial')) {
        // gauntlet plates with a lit ring, and aether fire licking from the back of the hand
        mesh(fo, G.taper(0.098, 0.082, foreLen * 0.6, 6), m.blk2, [0, -foreLen * 0.28, 0], 1, [0, 0, 0], true);
        mesh(fo, lathe([[0.083, -0.19], [0.09, -0.19], [0.09, -0.175], [0.083, -0.175]], 8), this.gl(0.25), [0, -0.03, 0], [1, 1, 1]);
        for (const sx of [-1, 1]) void sx;
      } else if (k === 'samurai') {
        // kote: lacquered sleeve armour - a bracer, two ridges and a lit ring at the wrist
        mesh(fo, G.taper(0.1, 0.084, foreLen * 0.7, 6), m.lac2, [0, -foreLen * 0.04, 0], 1, [0, 0, 0], true);
        for (let i = 0; i < 2; i++) mesh(fo, lathe([[0.098 - i * 0.008, -0.07 - i * 0.075], [0.108 - i * 0.008, -0.085 - i * 0.075], [0.098 - i * 0.008, -0.1 - i * 0.075]], 6), m.lac, [0, 0, 0], 1, [0, 0, 0]);
        mesh(fo, lathe([[0.083, -0.19], [0.09, -0.19], [0.09, -0.175], [0.083, -0.175]], 8), this.gl(0.25), [0, -0.03, 0], [1, 1, 1]);
      } else {
        // marksman: leather bracer + a glowing buckle
        mesh(fo, G.taper(0.092, 0.075, foreLen * 0.55, 7), m.leatherDark, [0, -foreLen * 0.34, 0], 1, [0, 0, 0], true);
        this.bar(fo, [0, -foreLen * 0.5, 0.082], [0.03, 0.025, 0.01]);
      }
      mesh(fo, G.taper(0.083, 0.077, 0.07, 7), k === 'cavalier' ? m.steel : k === 'samurai' ? m.lac : m.glove, [0, -foreLen + 0.055, 0]);
    };
    one(leftArm, leftForearm, RN.armL2L, 1);
    one(rightArm, rightForearm, RN.armL2R, -1);
    const fl = grp(this.leftHand);
    fl.scale.x = -1;
    this.buildFist(fl);
    this.buildFist(this.fist);
    if ((k === 'mage' || k === 'celestial')) {
      this.castingFist = fl;
      const hand = grp(this.leftHand);
      hand.name = 'casting-open-hand';
      hand.visible = false;
      this.castingHand = hand;
      // Flat palm and spread fingers, extending along the wrist, in the same glove material as the closed fist.
      mesh(hand, G.box(), m.glove, [0, 0, -0.055], k === 'celestial' ? [0.09, 0.04, 0.11] : [0.12, 0.045, 0.14]);
      for (let i = 0; i < 4; i++) {
        const len = (k === 'celestial' ? [0.065, 0.08, 0.085, 0.07] : [0.09, 0.12, 0.13, 0.105])[i];
        const spacing = k === 'celestial' ? .024 : .034;
        mesh(hand, G.sphere(7), m.glove, [(i - 1.5) * spacing, 0, (k === 'celestial' ? -.10 : -.13) - len * .43], [0.014, 0.019, len * .62]);
      }
      mesh(hand, G.sphere(7), m.glove, k === 'celestial' ? [-.055, 0, -.06] : [-.078, 0, -.08], k === 'celestial' ? [.03, .018, .018] : [.045, .021, .02], [0, -.55, 0]);
      if (k === 'celestial') {
        const right = hand.clone(true);
        right.name = 'casting-open-hand-right';
        right.scale.x = -1;
        this.rig.weaponSocket.add(right);
        this.rightCastingHand = right;
      } else {
        this.fire(this.fist, [-0.02, 0.07, -0.02], 0.3, 3, 2.1, [-0.3, 0, 0]);
        this.fire(fl, [-0.02, 0.07, -0.02], 0.3, 3, 4.2, [-0.3, 0, 0]);
      }
    }
  }

  /** The right open palm lives under the weapon socket; cancel its sword
   * spring so the empty hand can follow its own natural wrist orientation. */
  public setCastingHandRotation(rotation: THREE.Quaternion): void {
    this.rightCastingHand?.quaternion.copy(rotation);
  }

  public setCastingHandOpen(open: boolean): void {
    if (this.castingHand) this.castingHand.visible = open;
    if (this.castingFist) this.castingFist.visible = !open;
    if (this.rightCastingHand) { this.rightCastingHand.visible = open; this.fist.visible = !open; }
  }

  private buildFist(fist: THREE.Group): void {
    const k = this.kind;
    const m = this.mat;
    const glove = k === 'cavalier' ? m.steel : m.glove;
    mesh(fist, G.mast(0.054, 0.052, 0.112, 7), glove, [0, 0, -0.056], 1, [Math.PI / 2, 0, 0], true);
    for (let i = 0; i < 4; i++) mesh(fist, G.sphere(5), k === 'cavalier' ? m.steel2 : glove, [-0.052, 0.0, -0.04 + i * 0.026], [0.024, 0.026, 0.021]);
    mesh(fist, G.sphere(5), glove, [0, 0.054, 0.02], [0.026, 0.026, 0.05]);
    if (k === 'cavalier') mesh(fist, G.box(), m.trim, [-0.06, 0.0, 0.0], [0.016, 0.07, 0.1]);
    if (k === 'samurai') mesh(fist, G.box(), m.lac2, [-0.06, 0.0, 0.0], [0.016, 0.066, 0.1]);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // pelvis: belts, coat tails, tatters, tabard
  // ---------------------------------------------------------------------------------------------------------------------
  private buildPelvis(): void {
    const k = this.kind;
    const m = this.mat;
    const pel = this.pelvis;
    const pants = k === 'cavalier' ? m.steel : k === 'assassin' ? m.robe : m.blk;
    mesh(pel, lathe([[0.001, -0.12], [0.19, -0.1], [0.225, 0.04], [0.215, 0.17], [0.001, 0.18]], 8), pants, [0, 0, 0], [1.12, 1, 0.92], [0, 0, 0], true);
    const belt = k === 'cavalier' ? m.steel2 : k === 'assassin' ? m.leatherDark : k === 'samurai' ? m.lilac : m.leatherDark;
    mesh(pel, lathe([[0.236, 0.03], [0.25, 0.04], [0.25, 0.13], [0.236, 0.14]], 10), belt, [0, 0, 0], [1.12, 1, 0.94], [0, 0, 0], true);
    // the round gem on the belt buckle
    const gem = mesh(pel, G.oct(), this.gl(0.4), [0, 0.085, 0.255], [0.05, 0.05, 0.025], [0, 0, 0]);
    pulse(gem, 0.2, 3);
    const halo = glowSprite(this.glow, 0.2, 0.55);
    halo.position.set(0, 0.085, 0.265);
    pel.add(halo);
    this.glowSprites.push(halo);

    const tails = (list: { x: number; z: number; len: number; w: number; mat: THREE.Material; chain: SpringChain; k?: number; infl?: number; rot?: number }[]): void => {
      for (const t of list) {
        const g = grp(pel, [t.x, 0.1, t.z]);
        if (t.z < -0.1) this.cloakParts.push(g);
        mesh(g, ragged([[0, t.w, t.len]], 0, t.rot ?? 0), t.mat, [0, 0, 0], 1, [0, t.x > 0 ? 0.3 : t.x < 0 ? -0.3 : 0, 0], true);
        t.chain.add(g, [0, 0, 0], t.k ?? 48, 3.0, t.infl ?? 1.1, 1.0);
      }
    };
    const mk = (): SpringChain => {
      const c = new SpringChain();
      this.cuffTies.push(c);
      return c;
    };
    if (k === 'celestial') {
      // Long tailored tabards, with a dark inset and fine gold edges instead of the mage's ragged robes.
      for (const side of [-1, 1]) {
        const panel = grp(pel, [side * .14, .10, .22]);
        const outline: [number, number][] = [[-.11, 0], [.11, 0], [.10, -.45], [0, -.68], [-.10, -.45]];
        mesh(panel, plate(outline, .012), m.cloth, [0, 0, 0], 1, [0, 0, 0], true);
        mesh(panel, plate([[-.055, -.03], [.055, -.03], [.05, -.39], [0, -.52], [-.05, -.39]], .008), m.celestialBlue, [0, 0, .012]);
        this.bar(panel, [0, -.26, .025], [.009, .42, .008], [0, 0, 0], .2);
        (side < 0 ? this.sash : this.ropeTail).add(panel, [0, 0, 0], 55, 3.2, .7, .8);
      }
      const mantle = grp(pel, [0, .09, -.23]);
      mantle.name = 'celestial-back-cloth';
      mesh(mantle, plate([[-.23,0],[.23,0],[.19,-.66],[0,-.86],[-.19,-.66]], .01), m.clothDark, [0, 0, 0], 1, [0, 0, 0], true);
      this.ropeTail2.add(mantle, [0, 0, 0], 46, 3, .8, .8);
      this.cloakParts.push(mantle);
    } else if (k === 'mage') {
      // ragged coat tails, indigo on the outside, violet inside (the wizard's coat)
      const indigo = m.clothDark;
      const vio = m.lilac;
      tails([
        { x: -0.18, z: -0.22, len: 0.95, w: 0.2, mat: indigo, chain: mk(), rot: 0.14 },
        { x: -0.06, z: -0.25, len: 1.05, w: 0.18, mat: vio, chain: mk(), rot: 0.14 },
        { x: 0.07, z: -0.25, len: 1.0, w: 0.18, mat: indigo, chain: mk(), rot: 0.14 },
        { x: 0.19, z: -0.22, len: 0.9, w: 0.2, mat: vio, chain: mk(), rot: 0.14 },
        { x: -0.27, z: -0.02, len: 0.78, w: 0.16, mat: vio, chain: mk(), rot: 0.06 },
        { x: 0.27, z: -0.02, len: 0.8, w: 0.16, mat: indigo, chain: mk(), rot: 0.06 },
        { x: -0.15, z: 0.22, len: 0.55, w: 0.14, mat: indigo, chain: this.sash, k: 55, infl: 0.9, rot: -0.04 },
        { x: 0.15, z: 0.22, len: 0.5, w: 0.12, mat: vio, chain: this.ropeTail, k: 55, infl: 0.9, rot: -0.04 },
      ]);
    } else if (k === 'assassin') {
      const robe = m.robe;
      tails([
        { x: -0.17, z: -0.2, len: 0.98, w: 0.19, mat: robe, chain: mk(), rot: 0.12 },
        { x: -0.02, z: -0.25, len: 1.05, w: 0.17, mat: robe, chain: mk(), rot: 0.12 },
        { x: 0.14, z: -0.22, len: 0.92, w: 0.19, mat: robe, chain: mk(), rot: 0.12 },
        { x: -0.27, z: 0.04, len: 0.8, w: 0.15, mat: robe, chain: mk(), rot: 0.05 },
        { x: 0.27, z: 0.04, len: 0.84, w: 0.15, mat: robe, chain: mk(), rot: 0.05 },
        { x: -0.12, z: 0.23, len: 0.62, w: 0.13, mat: robe, chain: this.sash, k: 55, infl: 0.9, rot: -0.04 },
        { x: 0.13, z: 0.23, len: 0.7, w: 0.13, mat: robe, chain: this.ropeTail, k: 55, infl: 0.9, rot: -0.04 },
      ]);
    } else if (k === 'marksman') {
      const coat = m.cloth;
      tails([
        { x: -0.15, z: -0.23, len: 0.86, w: 0.24, mat: coat, chain: mk(), rot: 0.13 },
        { x: 0.15, z: -0.23, len: 0.86, w: 0.24, mat: coat, chain: mk(), rot: 0.13 },
        { x: -0.27, z: 0.1, len: 0.66, w: 0.15, mat: m.clothDark, chain: mk(), rot: 0.05 },
        { x: 0.27, z: 0.1, len: 0.66, w: 0.15, mat: m.clothDark, chain: mk(), rot: 0.05 },
      ]);
      // a holster on the right thigh belt + a tassel
      mesh(pel, G.box(), m.leather, [-0.27, -0.06, 0.05], [0.06, 0.2, 0.12], [0, 0, 0.08], true);
      this.bar(pel, [-0.3, 0.0, 0.05], [0.01, 0.07, 0.07]);
    } else if (k === 'samurai') {
      // kusazuri: a skirt of hanging lacquered plates (short at the front and back where the legs swing, long at the
      // sides, each with a lit lower edge), the obi ends in front and the haori's ragged tails behind
      const N = 10;
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * Math.PI * 2;
        const side = Math.abs(Math.cos(a));
        const len = 0.29 - 0.13 * side;
        const rad = 0.262;
        const g = grp(pel, [Math.sin(a) * rad * 1.1, 0.045, Math.cos(a) * rad * 0.94], [-(0.12 + 0.2 * side), a, 0]);
        mesh(g, G.box(), i % 2 ? m.lac : m.lac2, [0, -len / 2, 0], [0.152, len, 0.026], [0, 0, 0], true);
        this.bar(g, [0, -len + 0.005, 0.0], [0.15, 0.012, 0.03]);
      }
      tails([
        { x: -0.15, z: -0.25, len: 0.6, w: 0.22, mat: m.cloth, chain: mk(), rot: 0.13 },
        { x: 0.0, z: -0.28, len: 0.66, w: 0.2, mat: m.lacRed, chain: mk(), rot: 0.13 },
        { x: 0.15, z: -0.25, len: 0.58, w: 0.22, mat: m.cloth, chain: mk(), rot: 0.13 },
        { x: -0.11, z: 0.26, len: 0.42, w: 0.07, mat: m.lacRed, chain: this.sash, k: 55, infl: 0.9, rot: -0.04 },
        { x: 0.11, z: 0.26, len: 0.48, w: 0.07, mat: m.lacRed, chain: this.ropeTail, k: 55, infl: 0.9, rot: -0.04 },
      ]);
    } else {
      // cavalier: faulds (three rings of plate), tabard front + back
      for (let r = 0; r < 3; r++) {
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const rad = 0.255 + r * 0.01;
          if (Math.abs(Math.sin(a)) < 0.3 && Math.cos(a) > 0.2 && r > 0) continue;
          mesh(pel, G.box(), r % 2 ? m.steel : m.steel2, [Math.sin(a) * rad * 1.1, 0.0 - r * 0.075, Math.cos(a) * rad * 0.94], [0.12, 0.09, 0.03], [0.1, a, 0], true);
        }
      }
      const front = grp(pel, [0, 0.1, 0.27]);
      mesh(front, ragged([[0, 0.28, 0.78]], 0, -0.03), m.cloth, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(front, strips([[0, -0.4, 0.005, 0.02, 0.62, 0.006]]), this.gl(0.2));
      mesh(front, G.box(), this.gl(0.3), [0, -0.22, 0.004], [0.07, 0.07, 0.006], [0, 0, Math.PI / 4]);
      this.sash.add(front, [0, 0, 0], 50, 3.2, 0.8, 0.9);
      const back = grp(pel, [0, 0.1, -0.26]);
      mesh(back, ragged([[0, 0.3, 0.8]], 0, 0.06), m.clothDark, [0, 0, 0], 1, [0, 0, 0], true);
      this.ropeTail.add(back, [0, 0, 0], 52, 3.3, 0.9, 0.9);
      this.cloakParts.push(back);
    }
  }
  private readonly glowSprites: THREE.Sprite[] = [];

  // ---------------------------------------------------------------------------------------------------------------------
  // legs
  // ---------------------------------------------------------------------------------------------------------------------
  private buildLegs(): void {
    const k = this.kind;
    const m = this.mat;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const bag = k === 'cavalier' ? 1.04 : k === 'assassin' ? 0.84 : k === 'samurai' ? 0.98 : 0.92;
    const pants = k === 'cavalier' ? m.steel : k === 'assassin' ? m.robe : m.blk;
    const knee = k === 'cavalier' ? m.steel2 : k === 'marksman' ? m.leather : k === 'samurai' ? m.lac2 : m.blk2;
    const boot = m.boot;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      mesh(leg, G.sphere(8), pants, [0, 0, 0], [0.165 * bag + 0.01, 0.15, 0.165 * bag + 0.01]);
      mesh(leg, G.taper(0.15 * bag, 0.122 * bag, RN.L1, 7), pants, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(shin, G.sphere(7), knee, [0, 0, 0.015], [((k === 'mage' || k === 'celestial') || k === 'assassin' ? 0.118 : 0.138) * bag + 0.01, (k === 'mage' || k === 'celestial') || k === 'assassin' ? 0.12 : 0.138, ((k === 'mage' || k === 'celestial') || k === 'assassin' ? 0.122 : 0.14) * bag + 0.01], [0, 0, 0], true);
      mesh(shin, G.taper(0.12 * bag, 0.088, 0.26, 7), pants, [0, 0, 0], 1, [0, 0, 0], true);
      // boot: shaft, a cuff band and a lit ring
      mesh(shin, G.taper(0.095, 0.09, 0.2, 7), boot, [0, -0.215, 0], 1, [0, 0, 0], true);
      mesh(shin, G.taper(0.102, 0.102, 0.038, 7), k === 'cavalier' ? m.steel2 : k === 'samurai' ? m.lac2 : m.blk2, [0, -0.22, 0]);
      mesh(shin, G.taper(0.098, 0.098, 0.012, 7), this.gl(0.2), [0, -0.385, 0]);
      for (const f of [-1, 1]) this.bar(shin, [f * 0.03, -0.3, 0.09], [0.008, 0.12, 0.008], [0, 0, 0]);
      // foot: heel block, wedge, toe and a lit sole
      mesh(foot, G.box(), m.blk, [0, -0.03, -0.035], [0.15, 0.09, 0.15], [0, 0, 0], true);
      mesh(foot, frustum(0.16, 0.1, 0.21), boot, [0, -0.035, 0.035], [1, 0.52, 1], [0.02, 0, 0], true);
      mesh(foot, G.sphere(6), k === 'cavalier' ? m.steel2 : m.blk2, [0, -0.04, 0.235], [0.068, 0.04, 0.06]);
      mesh(foot, G.box(), this.gl(0.15), [0, -0.077, 0.04], [0.15, 0.012, 0.34]);
      if (k === 'cavalier') {
        mesh(shin, G.taper(0.122, 0.092, 0.3, 6), m.steel2, [0, -0.02, 0.012], 1, [0, 0, 0], true);
        mesh(shin, coneAt([0, 0.0, 0.1], [0, 0.15, 1], 0.04, 0.15, 5), m.trim);
        mesh(foot, coneAt([0, -0.045, 0.26], [0, 0.0, 1], 0.045, 0.13, 4), m.steel2);
      } else if (k === 'celestial') {
        mesh(shin, plate([[-.09,0],[.09,0],[.07,-.24],[0,-.30],[-.07,-.24]], .016), m.steel2, [0, -.03, .105], 1, [0, 0, 0], true);
        this.bar(shin, [0, -.16, .125], [.009, .21, .008], [0, 0, 0], .2);
        mesh(shin, new THREE.OctahedronGeometry(.035), m.trim, [0, -.04, .13]);
      } else if (k === 'samurai') {
        // suneate: lacquered shin guards with a ridge, and a lit band under the knee
        mesh(shin, G.taper(0.122, 0.09, 0.3, 6), m.lac2, [0, -0.02, 0.012], 1, [0, 0, 0], true);
        mesh(shin, G.box(), m.lac, [0, -0.17, 0.112], [0.03, 0.26, 0.03], [0.1, 0, 0]);
        mesh(shin, lathe([[0.128, -0.045], [0.134, -0.045], [0.134, -0.03], [0.128, -0.03]], 8), this.gl(0.2), [0, 0, 0.004], [1, 1, 1]);
        mesh(foot, G.sphere(6), m.lac, [0, -0.015, 0.2], [0.07, 0.05, 0.09]);
      } else if (k === 'assassin') {
        for (let i = 0; i < 3; i++) mesh(shin, G.taper(0.1 - i * 0.003, 0.098 - i * 0.003, 0.034, 7), i % 2 ? m.wrapDark : m.wrap, [0, -0.1 - i * 0.05, 0], 1, [0.05 * side, i * 0.6, 0.05]);
      } else if (k === 'marksman') {
        mesh(shin, G.taper(0.104, 0.1, 0.03, 7), m.leather, [0, -0.255, 0]);
        mesh(shin, G.taper(0.104, 0.1, 0.03, 7), m.leather, [0, -0.33, 0]);
      }
    };
    one(leftLeg, leftShin, this.leftFoot, 1);
    one(rightLeg, rightShin, this.rightFoot, -1);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // customisation / equipment hooks
  // ---------------------------------------------------------------------------------------------------------------------
  /** coat colour = the cloth; the second colour is the aether (glow) colour */
  public setCustomization(coatColor: number, glow: number): void {
    const M = this.M;
    const g = Number.isFinite(glow) ? glow : this.glow; // (the swatches are suggestions: any aether colour is welcome)
    this.glow = g;
    M.recolor(this.mat.cloth, coatColor);
    M.recolor(this.mat.clothDark, tint(coatColor, -0.04, 0, 0));
    M.recolor(this.mat.clothLight, tint(coatColor, 0.1, 0.08, 0));
    const c = new THREE.Color(g);
    for (const { m, hot, dim } of this.glowMats) m.color.copy(c).lerp(WHITE, hot).multiplyScalar(dim);
    this.flame.core.color.copy(c);
    this.flame.hot.color.copy(c).lerp(WHITE, 0.45);
    for (const s of this.glowSprites) (s.material as THREE.SpriteMaterial).color.copy(c);
    if ((this.kind === 'mage' || this.kind === 'celestial')) M.recolor(this.mat.lilac, tint(g, -0.1, 0, 0));
    else if (this.kind === 'cavalier') M.recolor(this.mat.lilac, tint(g, -0.12, -0.05, 0));
    else if (this.kind === 'samurai') {
      M.recolor(this.mat.lilac, tint(g, -0.1, -0.04, 0));
      M.recolor(this.mat.lacRed, tint(g, -0.3, -0.1, 0));
    }
    this.paintEyes();
    // Keep a class-matched cape in sync when coat colours change outside the creator.
    if (this.capeMaterial && this.look.capeColor === 0) {
      const cloth = this.kind === 'assassin' ? this.mat.robe : this.kind === 'mage' || this.kind === 'celestial' ? this.mat.clothDark : this.mat.cloth;
      M.recolor(this.capeMaterial, cloth.color.getHex());
    }
  }

  /** the katana's saya at the left hip (the iaido ultimate draws from it): black lacquer, lit bands, a metal mouth */
  private buildScabbard(): void {
    const m = this.mat;
    const L = 0.98;
    const outer = this.scabbardGroup;
    outer.position.set(0.255, 0.165, 0.07);
    outer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.0, -0.3, -0.95).normalize());
    const inner = new THREE.Group();
    outer.add(inner);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const s = (i / 10) * L;
      pts.push(new THREE.Vector3(0, -0.04 * Math.pow(s / L, 2.0), -s));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    mesh(inner, new THREE.TubeGeometry(curve, 32, 0.0245, 12, false), m.lac, [0, 0, 0], [0.82, 1.0, 1.0], [0, 0, 0], true);
    mesh(inner, G.mast(0.03, 0.03, 0.045, 7), m.trim, [0, 0, 0.03], [0.84, 1, 1], [-Math.PI / 2, 0, 0]);
    for (const s of [0.34, 0.37, 0.62, 0.65]) {
      const pt = curve.getPointAt(s / L);
      mesh(inner, new THREE.TorusGeometry(0.0255, 0.0045, 12, 28), this.gl(0.2), [pt.x, pt.y, pt.z], [0.84, 1.0, 1], [0, 0, 0]);
    }
    const endP = curve.getPointAt(1);
    mesh(inner, G.sphere(6), m.trim, [endP.x, endP.y, endP.z - 0.012], [0.024, 0.024, 0.04]);
    this.scabbardSwing.add(inner, [0, 0, 0], 120, 7.5, 0.22, 0.12);
  }

  override setBodyArmorEquipped(on: boolean): void {
    super.setBodyArmorEquipped(on);
    // The old fitted underbody remains available beneath an equipment overlay.
    this.torsoMesh.visible = on;
  }

  override setHeadgearEquipped(on: boolean): void {
    this.hatOn = on;
    this.refreshHelm();
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // the look (start screen: Colour + Style tabs)
  // ---------------------------------------------------------------------------------------------------------------------
  /** plate tone, eye colour, helm style and cloak (the build is the rig's scale) */
  public applyLook(look: HeroLook): void {
    this.look = sanitizeLook(look);
    this.paintArmor();
    this.paintEyes();
    const trim = TRIM_TONES[this.look.trim].color;
    this.M.recolor(this.mat.trim, trim ?? this.baseCol.trim);
    this.M.recolor(this.mat.gold, trim ?? this.baseCol.gold);
    const skin = SKIN_TONES[this.look.skin].color;
    this.M.recolor(this.mat.face, skin ?? this.baseCol.face);
    this.M.recolor(this.mat.faceLight, skin === null ? this.baseCol.faceLight : tint(skin, .1, .05, 0));
    if (this.capeMaterial) {
      const original = this.kind === 'assassin' ? this.mat.robe : this.kind === 'mage' || this.kind === 'celestial' ? this.mat.clothDark : this.mat.cloth;
      this.M.recolor(this.capeMaterial, CAPE_TONES[this.look.capeColor].color ?? original.color.getHex());
    }
    if (this.capeGroup) this.capeGroup.scale.y = [1, .72, .46][this.look.capeStyle];
    this.refreshHelm();
    for (const o of this.cloakParts) o.visible = this.look.cloak;
  }

  private paintArmor(): void {
    const tone = ARMOR_TONES[this.look.armor] ?? ARMOR_TONES[0];
    const tmp = { h: 0, s: 0, l: 0 };
    const lum = (hex: number): number => new THREE.Color(hex).getHSL(tmp).l;
    const refL = lum(ARMOR_TONES[0].color);
    const names = ['blk', 'blk2', 'steel', 'steel2', 'lac', 'lac2', 'lacD', 'boot', 'glove', 'leather', 'leatherDark'];
    if (this.kind === 'assassin') names.push('robe');
    for (const n of names) {
      const mat = this.mat[n];
      const base = this.baseCol[n];
      if (!mat || base === undefined) continue;
      // every plate keeps its own offset from the class's near-black, so the pieces still read as separate parts
      this.M.recolor(mat, this.look.armor === 0 ? base : tint(tone.color, (lum(base) - refL) * 0.9, 0, 0));
    }
  }

  private paintEyes(): void {
    const tone = EYE_TONES[this.look.eyes] ?? EYE_TONES[0];
    const c = new THREE.Color(this.glow);
    for (const m of this.headEyeBars) {
      if (tone.color !== null) {
        m.color.set(tone.color);
        continue;
      }
      const gm = this.glowMats.find((x) => x.m === m);
      m.color.copy(c);
      if (gm) m.color.lerp(WHITE, gm.hot).multiplyScalar(gm.dim);
    }
  }

  /** Optional ornaments can remain visible above an imported face without its old helmet shell. */
  public importedHeadOrnaments(): { parent: THREE.Object3D; parts: THREE.Object3D[]; glow: THREE.Object3D | undefined } {
    return { parent: this.legacyHead, parts: [...this.helmAll].filter(o => !o.name.startsWith('blender-')), glow: this.eye?.node };
  }

  private refreshHelm(): void {
    for (const o of this.headTop) o.visible = !this.hatOn;
    const set = this.helmSet[this.look.helm] ?? this.helmSet[0];
    for (const o of this.helmAll) o.visible = !this.hatOn && set.includes(o);
    if (this.peakMesh) this.peakMesh.scale.y = this.look.helm === 1 ? 0.3 : 0.52;
  }

  override setScabbardVisible(on: boolean): void {
    this.scabbardGroup.visible = on && this.kind === 'samurai';
  }

  override setFlash(on: boolean): void {
    this.M.flash(on ? 0.5 : 0);
  }
}
