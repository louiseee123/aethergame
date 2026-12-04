// Shared base of the faceted low-poly humanoids (the shark-man hero and the three creature Sovereigns).
// Like RoninModel / FoeModel they are "skins" on the one shared skeleton (RN): the rig's joint groups are re-parented into
// the skeleton here and the subclasses only dress them, so RoninAnimator drives every one of them unchanged.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import type { HumanoidSkin } from '../ronin/Humanoid';
import { RN } from '../ronin/RoninModel';
import { SpringChain } from '../ronin/RoninKit';
import { G, MonsterMaterials, coneAt, grp, mergeGeos, mesh, rbox } from '../monster/MonsterKit';

export type V3 = [number, number, number];
export { G, coneAt, grp, mergeGeos, mesh };

// ---------------------------------------------------------------------------------------------------------------------
// faceted geometry helpers (shared + cached; characters are few)
// ---------------------------------------------------------------------------------------------------------------------
const gcache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = gcache.get(key);
  if (!g) {
    g = make();
    gcache.set(key, g);
  }
  return g;
}

/** square frustum lying along +Z: back face at z=0 (half-size rBack*0.707), front face at z=len (half-size rFront*0.707) */
export function frustum(rBack: number, rFront: number, len: number, sides = 4): THREE.BufferGeometry {
  const n = sides <= 4 ? 18 : Math.min(44, sides * 2);
  return cached(`fr${rBack}_${rFront}_${len}_${n}`, () => {
    const g = new THREE.CylinderGeometry(rFront, rBack, len, n, 1);
    g.rotateY(Math.PI / n); // a flat face (not an edge) looks forward
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, len / 2);
    return g;
  });
}

/** smooth body of revolution (profile = [radius, y] pairs, bottom to top) */
export function lathe(profile: [number, number][], sides = 8): THREE.BufferGeometry {
  const n = sides <= 8 ? 32 : Math.min(56, sides * 2);
  return cached(`lt${n}_${profile.map((p) => p.join(',')).join(';')}`, () => {
    const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), n);
    g.rotateY(Math.PI / n); // a flat face (not an edge) looks forward
    return g;
  });
}

/** many small strips / straps / tassels as ONE geometry: [x, y, z, w, h, d, rotZ, rotY] (centre, size, tilt) */
export function strips(list: [number, number, number, number, number, number, number?, number?][]): THREE.BufferGeometry {
  const parts = list.map(([x, y, z, w, h, d, rz = 0, ry = 0]) => {
    const g = rbox(w, h, d).clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(1, 1, 1)));
    return g;
  });
  return mergeGeos(parts);
}

/** ragged cloth strips hanging from y=0: [x, width, length]; pointed, torn ends */
export function ragged(list: [number, number, number][], z = 0, bend = 0): THREE.BufferGeometry {
  const parts = list.map(([x, w, len], i) => {
    const s = new THREE.Shape();
    s.moveTo(x - w / 2, 0);
    s.lineTo(x + w / 2, 0);
    s.lineTo(x + w / 2, -len * 0.82);
    s.lineTo(x + w * (i % 2 ? 0.1 : -0.1), -len);
    s.lineTo(x - w / 2, -len * 0.88);
    s.closePath();
    const g = new THREE.ShapeGeometry(s);
    g.translate(0, 0, z);
    if (bend) g.rotateX(bend);
    return g;
  });
  return mergeGeos(parts);
}

/** a lumpy rock: icosahedron with every vertex pushed in/out a little (deterministic per seed) */
export function boulder(seed: number, detail = 1, jitter = 0.2, squash: V3 = [1, 1, 1]): THREE.BufferGeometry {
  const d = detail + 2;
  return cached(`bd${seed}_${d}_${jitter}_${squash.join(',')}`, () => {
    const g = new THREE.IcosahedronGeometry(1, d); // (already non-indexed: every face has its own vertices)
    const p = g.attributes.position as THREE.BufferAttribute;
    const seen = new Map<string, number>();
    let s = seed * 7919 + 13;
    const rnd = (): number => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    // a handful of random plane waves: coherent lumps (every seed has its own silhouette) plus a little grit
    const waves = [0, 1, 2, 3, 4].map(() => ({
      k: new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(1.5 + rnd() * 2.8),
      ph: rnd() * Math.PI * 2,
      a: 0.5 + rnd() * 0.5,
    }));
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const key = `${v.x.toFixed(4)}|${v.y.toFixed(4)}|${v.z.toFixed(4)}`;
      let f = seen.get(key);
      if (f === undefined) {
        let w = 0;
        for (const wv of waves) w += Math.sin(v.dot(wv.k) + wv.ph) * wv.a;
        f = 1 + jitter * ((w / waves.length) * 1.3 + (rnd() - 0.5) * 0.35);
        seen.set(key, f);
      }
      p.setXYZ(i, v.x * f * squash[0], v.y * f * squash[1], v.z * f * squash[2]);
    }
    g.deleteAttribute('uv');
    g.computeVertexNormals(); // every face keeps its own normal: stone reads better cut than melted
    return g;
  });
}

/** flat polygon outline extruded to a slab (blades, shields, plates); outline in the XY plane, thickness along Z */
export function plate(outline: [number, number][], thick: number, bevel = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  outline.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  // every plate gets a soft edge: an explicit bevel grows the outline as before, the default one stays inside it
  const b = bevel > 0 ? bevel : Math.min(thick * 0.22, 0.012);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.0005, thick - (bevel > 0 ? 0 : b * 2)),
    bevelEnabled: true,
    bevelSize: b,
    bevelThickness: b,
    bevelOffset: bevel > 0 ? 0 : -b,
    bevelSegments: 3,
    curveSegments: 16,
  });
  g.translate(0, 0, -thick / 2);
  return g;
}

export const tint = (hex: number, dl: number, ds = 0, dh = 0): number => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL((hsl.h + dh + 1) % 1, THREE.MathUtils.clamp(hsl.s + ds, 0, 1), THREE.MathUtils.clamp(hsl.l + dl, 0, 1));
  return c.getHex();
};

export interface SkinOptions {
  headY: number;
  headScale: number;
}

export abstract class ChunkySkin implements HumanoidSkin {
  readonly pelvis = new THREE.Group();
  readonly leftFoot = new THREE.Group();
  readonly rightFoot = new THREE.Group();
  readonly leftHand = new THREE.Group();
  readonly fist = new THREE.Group();
  torsoMesh!: THREE.Mesh;
  abstract readonly breathBase: { x: number; y: number; z: number };

  // secondary-motion chains the animator drives (empty chains are fine)
  readonly ponytail: SpringChain[] = [];
  readonly fringe: SpringChain[] = [];
  readonly scarfTail = new SpringChain();
  readonly ropeTail = new SpringChain();
  readonly ropeTail2 = new SpringChain();
  readonly sash = new SpringChain();
  readonly gourdSwing = new SpringChain();
  readonly scabbardSwing = new SpringChain();
  readonly cuffTies: SpringChain[] = [];

  readonly M = new MonsterMaterials();
  /** the parts that body armour replaces */
  protected readonly dressing: THREE.Object3D[] = [];
  /** how much bigger the face is than a human one (cinematic cameras keep the same framing of the eyes) */
  eyeScale = 1;

  protected constructor(protected readonly rig: CharacterRig, opts: SkinOptions) {
    const { bodyPivot, chestGroup, headGroup } = rig;
    bodyPivot.add(this.pelvis);
    this.pelvis.position.set(0, RN.hipH, 0);
    bodyPivot.add(chestGroup);
    chestGroup.position.set(0, RN.hipH + RN.waistUp, 0);
    chestGroup.add(headGroup);
    headGroup.position.set(0, opts.headY, 0);
    headGroup.scale.setScalar(opts.headScale);
    chestGroup.add(rig.armorSocket);
  }

  /** arms: shoulder groups on the chest, forearms at the elbow, the left palm group, the weapon socket + fist on the right */
  protected hookArms(): void {
    const { leftArm, leftForearm, rightArm, rightForearm, chestGroup, weaponSocket } = this.rig;
    leftArm.position.set(RN.shoulderX, RN.shoulderY, 0);
    leftForearm.position.set(0, -RN.armL1, 0);
    chestGroup.add(leftArm);
    leftArm.add(leftForearm);
    this.leftHand.position.set(0, -RN.armL2L, 0);
    leftForearm.add(this.leftHand);
    rightArm.position.set(-RN.shoulderX, RN.shoulderY, 0);
    rightForearm.position.set(0, -RN.armL1, 0);
    chestGroup.add(rightArm);
    rightArm.add(rightForearm);
    weaponSocket.position.set(0, -RN.armL2R, 0);
    rightForearm.add(weaponSocket);
    weaponSocket.add(this.fist);
  }

  protected hookLegs(): void {
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      leg.position.set(side * RN.hipHalf, 0, 0);
      this.pelvis.add(leg);
      shin.position.set(0, -RN.L1, 0);
      leg.add(shin);
      foot.position.set(0, -RN.L2, 0);
      shin.add(foot);
    };
    one(leftLeg, leftShin, this.leftFoot, 1);
    one(rightLeg, rightShin, this.rightFoot, -1);
  }

  // ---- HumanoidSkin / rig hooks -------------------------------------------------------------------------------------
  setFlash(on: boolean): void {
    this.M.flash(on ? 0.9 : 0);
  }

  /** 'sword' fist wraps a hilt running along +Z; 'gun' grip hangs along -Y. */
  setGripStyle(style: 'sword' | 'gun'): void {
    this.fist.rotation.set(style === 'gun' ? Math.PI / 2 - 0.34 : 0, 0, 0);
  }

  setScabbardVisible(_v: boolean): void {
    /* creatures carry no scabbard */
  }

  setBodyArmorEquipped(on: boolean): void {
    for (const o of this.dressing) o.visible = !on;
  }

  setHeadgearEquipped(_on: boolean): void {
    /* overridden where a hat changes the head */
  }

  /** a weapon of the creature's own (bone cleaver, glaive ...); null = the generic weapon model */
  ownWeapon(_weapon: unknown, _muzzle: THREE.Object3D): THREE.Group | null {
    return null;
  }
}
