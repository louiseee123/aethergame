/**
 * Models of the new weapon families (spear / lance, bow, staff, gauntlet, wraith blades).
 * Contract (same as the bespoke weapons): +Z runs along the weapon, the right hand holds the origin, `muzzle` sits at the
 * business end (blade trails, muzzle flashes and bolts leave from it), broad faces point along +/-Y.
 */
import * as THREE from 'three';
import type { WeaponDefinition } from '../../core/types';
import { plate } from '../chunky/ChunkySkin';
import { flameWisp, glowSprite, pulse, spin } from '../chunky/ClassFx';

const std = (color: number, rough = 0.4, metal = 0.7, emissive = 0, ei = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei });
const basic = (color: number, opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

function flat(outline: [number, number][], thick: number, bevel = 0): THREE.BufferGeometry {
  // plate(): outline in XY, thickness along Z -> lay it flat: outline y becomes +Z, thickness along Y
  const g = plate(outline, thick, bevel);
  g.rotateX(Math.PI / 2);
  return g;
}

/** adds `o` to `parent`; only the given position components are overwritten (rods and rings carry their own z) */
function put<T extends THREE.Object3D>(parent: THREE.Object3D, o: T, x?: number, y?: number, z?: number): T {
  if (x !== undefined) o.position.x = x;
  if (y !== undefined) o.position.y = y;
  if (z !== undefined) o.position.z = z;
  parent.add(o);
  return o;
}

/** a cylinder lying along +Z from z0 to z1 */
function rod(r0: number, r1: number, z0: number, z1: number, mat: THREE.Material, seg = 10): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r1, r0, z1 - z0, seg, 1);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.z = (z0 + z1) / 2;
  m.castShadow = true;
  return m;
}

function ring(r: number, tube: number, z: number, mat: THREE.Material, seg = 12): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, seg), mat);
  m.position.z = z;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
// Curved paired blades: narrow hooked steel, not floating body wings.
// The blade lies in the XZ plane: length +Z, the tip hooks toward +X, the cutting edge is the concave (+X) side.
// ---------------------------------------------------------------------------------------------------------------------
export interface CrescentOpts {
  /** length along the weapon axis (+Z) */
  len: number;
  /** how far the tip hooks sideways (+X) */
  bend: number;
  width: number;
  body: number;
  edge: number;
  glow: number;
}

type P2 = [number, number];
/** spine curve, edge curve and inner offset curves of a sickle (outline coordinates: x = sideways, y = along the blade) */
function sickle(len: number, bend: number, width: number, n = 20): { spine: P2[]; edge: P2[]; at: (k: number) => P2[] } {
  const S = (t: number): P2 => [bend * t * t, len * t];
  const N = (t: number): P2 => {
    const tx = 2 * bend * t;
    const ty = len;
    const l = Math.hypot(tx, ty);
    return [ty / l, -tx / l];
  };
  const w = (t: number): number => width * Math.pow(1 - t, 0.8) * (1 + 0.32 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
  const at = (k: number): P2[] => {
    const out: P2[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = S(t);
      const nn = N(t);
      out.push([s[0] + nn[0] * w(t) * k, s[1] + nn[1] * w(t) * k]);
    }
    return out;
  };
  return { spine: at(0), edge: at(1), at };
}

export function crescentBlade(o: CrescentOpts): THREE.Group {
  const g = new THREE.Group();
  const sk = sickle(o.len, o.bend, o.width);
  const body = new THREE.Mesh(flat([...sk.spine, ...sk.edge.slice().reverse()], 0.018, 0.003), std(o.body, 0.3, 0.6, o.glow, 0.12));
  body.castShadow = true;
  g.add(body);
  // a vein of aether through the middle of the blade (both faces) ...
  const a = sk.at(0.4);
  const b = sk.at(0.52);
  const vein = [...a.slice(1, -3), ...b.slice(1, -3).reverse()];
  for (const sy of [1, -1]) {
    const m = new THREE.Mesh(flat(vein, 0.004), basic(o.glow, 0.85));
    m.material.blending = THREE.AdditiveBlending;
    m.position.y = sy * 0.0105;
    g.add(m);
  }
  // ... and the honed edge, lit
  const inner = sk.at(0.9);
  const strip = [...sk.edge.slice(0, -1), ...inner.slice(0, -1).reverse()];
  g.add(new THREE.Mesh(flat(strip, 0.02), basic(o.edge)));
  return g;
}

export function buildWraithBlade(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const v = weapon.visualStyle;
  const glow = glowHex ?? v.primaryColor;
  const len = v.barrelOrBladeLength;
  // grip: wrapped grey cloth over a dark core, a small crescent guard, a pommel gem
  put(g, rod(0.026, 0.026, -0.2, 0.1, std(0x6f6a7a, 0.9, 0.05)));
  for (let i = 0; i < 4; i++) put(g, ring(0.03, 0.006, -0.17 + i * 0.07, std(0x2b2538, 0.8, 0.1)));
  const guard = put(g, new THREE.Mesh(flat([[-0.04, -0.07], [-0.065, 0], [-0.04, 0.07], [0.0, 0.05], [0.0, -0.05]], 0.02), std(v.accentColor, 0.4, 0.6)), 0, 0, 0.09);
  guard.castShadow = true;
  const pom = put(g, new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), basic(glow)), 0, 0, -0.22);
  spin(pom, 'z', 2);
  // A short, double-edged dagger with an actual point and ridge. Each hand
  // gets one independent copy; item stats and saved weapon IDs are unchanged.
  const L = THREE.MathUtils.clamp(len * .57, .34, .55);
  const outline: P2[] = [[0,0],[-.055,.045],[-.052,L*.63],[0,L],[.052,L*.63],[.055,.045]];
  const steel = new THREE.Mesh(flat(outline, .016, .002), std(v.primaryColor, .3, .78, glow, .08));
  steel.position.z = .12; steel.castShadow = true; steel.name = 'dagger-blade'; g.add(steel);
  const ridge = new THREE.Mesh(flat([[0,.045],[-.006,.08],[0,L*.93],[.006,.08]],.019), basic(glow,.8));
  ridge.position.z=.12; g.add(ridge);
  muzzle.position.set(0, 0, .12 + L);
  g.add(muzzle);
  g.userData.haloAnchor = new THREE.Vector3(0, 0, 0);
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// spear / lance (Cavalier)
// ---------------------------------------------------------------------------------------------------------------------
export function buildSpear(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const v = weapon.visualStyle;
  const len = v.barrelOrBladeLength;
  const lance = len >= 1.8;
  const glow = glowHex ?? v.primaryColor;
  const steel = std(v.primaryColor, 0.28, 0.85, glowHex ?? 0, glowHex ? 0.45 : 0);
  const wood = std(v.accentColor, 0.55, 0.15);
  const dark = std(0x17121f, 0.5, 0.5);
  const headLen = lance ? 0.62 : 0.42;
  // shaft + leather grip + butt
  put(g, rod(0.021, 0.025, -0.32, len, wood, 10));
  put(g, rod(0.03, 0.03, -0.12, 0.14, std(0x241a2e, 0.85, 0.05), 10));
  for (let i = 0; i < 3; i++) put(g, ring(0.034, 0.005, -0.08 + i * 0.09, dark));
  const butt = put(g, new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13, 8), steel), 0, 0, -0.38);
  butt.rotation.x = -Math.PI / 2;
  // violet binding bands down the shaft
  for (const z of lance ? [0.5, 0.95, 1.4] : [0.55, 0.95]) put(g, ring(0.027, 0.005, z, basic(glow)));
  // head: collar, leaf blade with a central ridge, a gem in the collar
  put(g, rod(0.03, 0.04, len - 0.02, len + 0.07, dark, 8));
  const outline: [number, number][] = lance
    ? [[0, 0], [0.04, 0.02], [0.062, 0.12], [0.05, 0.3], [0.026, 0.48], [0, headLen], [-0.026, 0.48], [-0.05, 0.3], [-0.062, 0.12], [-0.04, 0.02]]
    : [[0, 0], [0.04, 0.02], [0.075, 0.1], [0.082, 0.19], [0.05, 0.31], [0, headLen], [-0.05, 0.31], [-0.082, 0.19], [-0.075, 0.1], [-0.04, 0.02]];
  const head = put(g, new THREE.Mesh(flat(outline, 0.014, 0.003), steel), 0, 0, len + 0.05);
  head.castShadow = true;
  put(g, rod(0.007, 0.004, len + 0.06, len + headLen, std(0x0e0a16, 0.4, 0.6)), 0, 0.011);
  const gem = put(g, new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), basic(glow)), 0, 0, len + 0.03);
  pulse(gem, 0.18, 4);
  put(g, glowSprite(glow, 0.22, 0.55), 0, 0, len + 0.04);
  // pennon: a ragged strip of dusk cloth flying from under the head
  const flag = new THREE.Shape();
  flag.moveTo(0, 0);
  flag.lineTo(-0.34, -0.03);
  flag.lineTo(-0.27, -0.07);
  flag.lineTo(-0.36, -0.11);
  flag.lineTo(0, -0.12);
  const pen = new THREE.Mesh(new THREE.ShapeGeometry(flag), new THREE.MeshStandardMaterial({ color: v.accentColor, emissive: glow, emissiveIntensity: 0.4, side: THREE.DoubleSide, roughness: 0.8 }));
  pen.rotation.set(0, Math.PI / 2, 0);
  put(g, pen, 0, 0.0, len - 0.06);
  const pbase = pen.rotation.y;
  pen.onBeforeRender = () => {
    const t = performance.now() * 0.001;
    pen.rotation.y = pbase + Math.sin(t * 4.2) * 0.22;
    pen.rotation.x = Math.sin(t * 3.1 + 1) * 0.12;
  };
  if (lance) {
    // vamplate: a flared cone hand-guard
    const vp = put(g, new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 10, 1, true), std(v.accentColor, 0.35, 0.7, glow, 0.2)), 0, 0, 0.26);
    vp.rotation.x = -Math.PI / 2;
    (vp.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    put(g, ring(0.14, 0.008, 0.36, basic(glow)));
  }
  muzzle.position.set(0, 0, len + headLen + 0.04);
  g.add(muzzle);
  g.userData.haloAnchor = new THREE.Vector3(0, 0.02, 0.1);
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// bow (Marksman): riser vertical (Y), limbs curving back toward the archer (-Z), string behind, arrow along +Z
// ---------------------------------------------------------------------------------------------------------------------
export function buildBow(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const root = new THREE.Group();
  const g = new THREE.Group();
  g.rotation.x = -0.3; // sits in the hand like the pistol grip does
  root.add(g);
  const v = weapon.visualStyle;
  const glow = glowHex ?? 0xb48cff;
  const len = v.barrelOrBladeLength;
  const h = len * 0.5;
  const d = len * 0.2;
  const limb = std(v.primaryColor, 0.35, 0.45, glowHex ?? 0, glowHex ? 0.35 : 0);
  const dark = std(v.accentColor, 0.5, 0.4);
  const pts: THREE.Vector3[] = [];
  for (let i = -10; i <= 10; i++) {
    const u = Math.abs(i) / 10;
    const flick = Math.max(0, (u - 0.86) / 0.14);
    pts.push(new THREE.Vector3(0, h * (i / 10), -d * Math.pow(u, 2.1) + 0.07 * flick * flick));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.019, 6, false), limb);
  tube.castShadow = true;
  g.add(tube);
  // limb inlay: a glowing vein along both limbs
  const vein = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.007, 4, false), basic(glow));
  vein.position.z = 0.012;
  g.add(vein);
  // riser + grip wrap + arrow rest
  const riser = put(g, new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.26, 5, 8), dark), 0, 0, 0.005);
  riser.castShadow = true;
  for (let i = 0; i < 3; i++) {
    const w = put(g, new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.005, 5, 10), std(0x6f6a7a, 0.9, 0.05)), 0, -0.07 + i * 0.07, 0.005);
    w.rotation.x = Math.PI / 2;
  }
  put(g, new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.09), dark), 0.026, 0.12, 0.03);
  const gem = put(g, new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), basic(glow)), 0, 0.17, 0.03);
  pulse(gem, 0.2, 3.5);
  // tips + string
  for (const sy of [-1, 1]) {
    const tip = put(g, new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), dark), 0, sy * h, -d + 0.07);
    tip.scale.z = 1.3;
  }
  const strLen = 2 * h;
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, strLen, 4), basic(glow, 0.9));
  str.position.set(0, 0, -d + 0.07);
  g.add(str);
  // nocked arrow with a glowing head and three vanes
  put(g, rod(0.006, 0.006, -d + 0.07, 0.62, std(0xd9d2e8, 0.6, 0.1), 5), 0, 0);
  const head = put(g, new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.09, 6), basic(glow)), 0, 0, 0.66);
  head.rotation.x = Math.PI / 2;
  for (let k = 0; k < 3; k++) {
    const vane = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.034, 0.1), basic(0x8f6bff));
    vane.rotation.z = (k / 3) * Math.PI * 2;
    vane.position.set(0, 0, -d + 0.15);
    g.add(vane);
  }
  put(g, glowSprite(glow, 0.2, 0.5), 0, 0, 0.66);
  muzzle.position.set(0, 0, 0.7);
  g.add(muzzle);
  root.userData.haloAnchor = new THREE.Vector3(0, 0, 0);
  return root;
}

// ---------------------------------------------------------------------------------------------------------------------
// staff (Mage): grip near the middle, a floating crystal in a claw crown
// ---------------------------------------------------------------------------------------------------------------------
export function buildStaff(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const v = weapon.visualStyle;
  const len = v.barrelOrBladeLength;
  const glow = glowHex ?? v.primaryColor;
  const back = 0.55;
  const top = len - back;
  const wood = std(v.accentColor, 0.5, 0.25);
  const metal = std(v.primaryColor, 0.3, 0.8, glowHex ?? 0, glowHex ? 0.4 : 0.08);
  // shaft: a dark, slightly gnarled pole with violet binding rings
  put(g, rod(0.022, 0.03, -back, top, wood, 8));
  for (let i = 0; i < 5; i++) {
    const z = -back + 0.15 + i * ((len - 0.45) / 4);
    put(g, ring(0.032, 0.006, z, basic(glow, 0.9)));
  }
  put(g, rod(0.033, 0.033, -0.12, 0.12, std(0x241a2e, 0.85, 0.05), 8)); // wrapped grip
  const bt = put(g, new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 6), metal), 0, 0, -back - 0.06);
  bt.rotation.x = -Math.PI / 2;
  // crown: five claws curling around the crystal
  put(g, rod(0.036, 0.05, top - 0.04, top + 0.06, metal, 8));
  const cz = top + 0.2;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const claw = new THREE.Group();
    claw.rotation.z = a;
    const pts = [new THREE.Vector3(0.035, 0, top + 0.05), new THREE.Vector3(0.085, 0, top + 0.12), new THREE.Vector3(0.1, 0, top + 0.22), new THREE.Vector3(0.055, 0, top + 0.31)];
    claw.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.011, 5, false), metal));
    g.add(claw);
  }
  // the crystal: spins, pulses, carries three orbiting shards
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), basic(glow));
  crystal.scale.z = 1.4;
  crystal.position.z = cz;
  g.add(crystal);
  spin(crystal, 'z', 1.3);
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), basic(glow, 0.22));
  shell.material.blending = THREE.AdditiveBlending;
  crystal.add(shell);
  pulse(shell, 0.14, 2.4);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const sh = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), basic(0xe0a8ff));
    sh.position.set(Math.cos(a) * 0.19, Math.sin(a) * 0.19, (k - 1) * 0.06);
    crystal.add(sh);
  }
  put(g, glowSprite(glow, 0.7, 0.6), 0, 0, cz);
  muzzle.position.set(0, 0, cz + 0.05);
  g.add(muzzle);
  g.userData.haloAnchor = new THREE.Vector3(0, 0, 0.1);
  return g;
}

// Soft, rounded boxing gloves for the Bisaya Boxer, not the Mage's spiked plates.
export function boxingGlove(weapon: WeaponDefinition, glowHex?: number): THREE.Group {
  const group = new THREE.Group(); group.name = 'boxer-glove';
  const leather = std(0xb91f35, .42, .02, glowHex ?? 0, glowHex ? .12 : 0);
  const leatherDark = std(0x741a2b, .6, .01);
  const cuff = std(0xf1eee6, .72, .01);
  const seam = std(0xe8d8c0, .8, .01);
  const gold = std(0xe6b941, .55, .05);
  // A rounded, closed glove profile: wider over the knuckles, narrowing into
  // the wrist. The lathe is laid on the fist's +Z axis.
  const profile: [number, number][] = [[.002,-.15],[.085,-.15],[.105,-.10],[.122,-.04],[.139,.025],[.14,.095],[.115,.145],[.06,.175],[.002,.18]];
  const geo = new THREE.LatheGeometry(profile.map(([r,z]) => new THREE.Vector2(r,z)), 32);
  geo.rotateX(Math.PI / 2);
  // Rotate X maps +Y to +Z; this keeps the actual knuckles at +Z.
  const glove = put(group,new THREE.Mesh(geo,leather),-.025,.015,0);
  glove.scale.y = .88; glove.castShadow = true; glove.name='boxer-glove-body';
  const thumb = put(group,new THREE.Mesh(new THREE.SphereGeometry(1,24,16),leather),.075,-.035,-.015);
  thumb.scale.set(.05,.06,.085); thumb.rotation.y=-.30; thumb.castShadow=true; thumb.name='boxer-glove-thumb';
  const band = put(group,rod(.10,.103,-.19,-.105,cuff,24),-.025,.015); band.name='boxer-glove-cuff';
  put(group,rod(.103,.103,-.19,-.18,leatherDark,24),-.025,.015);
  // A shallow cuff patch and stitching, kept close to the surface.
  const patch = put(group,new THREE.Mesh(new THREE.BoxGeometry(.08,.012,.06),gold),-.025,.118,-.145);
  patch.name='boxer-glove-patch';
  // Curved piping sits on the leather surface rather than floating above it.
  const seamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.135,.090,.083),new THREE.Vector3(-.100,.121,.09),
    new THREE.Vector3(-.025,.140,.095),new THREE.Vector3(.050,.121,.09),new THREE.Vector3(.085,.090,.083),
  ]);
  const piping = put(group,new THREE.Mesh(new THREE.TubeGeometry(seamCurve,24,.0025,6,false),seam));
  piping.name='boxer-glove-stitching';
  // An understated stitched badge follows the top of the glove.
  const badge = put(group,new THREE.Mesh(new THREE.SphereGeometry(1,20,12),cuff),-.025,.132,.005);
  badge.scale.set(.032,.004,.025); badge.name='boxer-glove-badge';
  const badgeMark = put(group,new THREE.Mesh(new THREE.SphereGeometry(1,16,10),gold),-.025,.136,.005);
  badgeMark.scale.set(.012,.002,.01);
  void weapon;
  return group;
}

export function buildBoxingGlove(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const group = new THREE.Group(); group.add(boxingGlove(weapon, glowHex));
  muzzle.position.set(-.025,.015,.17); group.add(muzzle);
  return group;
}

// ---------------------------------------------------------------------------------------------------------------------
// magic gauntlets (Mage): an armoured, flame-crowned fist (the left hand gets the same cap)
// ---------------------------------------------------------------------------------------------------------------------
export function gauntletCap(weapon: WeaponDefinition, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const v = weapon.visualStyle;
  const glow = glowHex ?? v.primaryColor;
  const plate1 = std(v.accentColor, 0.32, 0.75, glow, 0.14);
  const trim = std(v.primaryColor, 0.28, 0.85, glowHex ?? 0, glowHex ? 0.45 : 0.06);
  const knuck = put(g, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.17, 0.2), plate1), -0.03, 0.01, -0.035);
  knuck.castShadow = true;
  // chamfered back plate and a raised ridge
  const back = put(g, new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.16), trim), -0.03, 0.1, -0.05);
  back.castShadow = true;
  put(g, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), trim), -0.03, 0.01, 0.075);
  // three knuckle spikes on the front face
  for (let i = -1; i <= 1; i++) {
    const sp = put(g, new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.1, 5), trim), -0.03 + i * 0.05, 0.01, 0.14);
    sp.rotation.x = Math.PI / 2;
  }
  // wrist cuff
  put(g, rod(0.1, 0.095, -0.17, -0.105, trim, 8), -0.03, 0.01);
  // core gem + rune strips
  const gem = put(g, new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), basic(glow)), -0.03, 0.13, -0.04);
  pulse(gem, 0.2, 3.2);
  for (const sx of [-1, 1]) put(g, new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.12, 0.17), basic(glow, 0.85)), -0.03 + sx * 0.101, 0.01, -0.035);
  put(g, glowSprite(glow, 0.3, 0.5), -0.03, 0.12, -0.04);
  // flame wisps flaring up from the knuckles, as in the mage art
  const fl = flameWisp(glow, 0.3, 3, 1.3);
  fl.position.set(-0.03, 0.11, 0.04);
  fl.rotation.x = -0.35;
  g.add(fl);
  return g;
}

export function buildGauntlet(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  g.add(gauntletCap(weapon, glowHex));
  muzzle.position.set(-0.03, 0.01, 0.22);
  g.add(muzzle);
  // punches leave a long violet streak back along the arm
  const base = new THREE.Object3D();
  base.position.set(-0.03, 0.01, -0.5);
  g.add(base);
  g.userData.trailBase = base;
  g.userData.haloAnchor = new THREE.Vector3(0, 0.0, 0.0);
  return g;
}

/** models for the new subtypes; null = not a class weapon */
export function buildClassWeapon(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group | null {
  switch (weapon.subType) {
    case 'Spear':
      return buildSpear(weapon, muzzle, glowHex);
    case 'Bow':
      return buildBow(weapon, muzzle, glowHex);
    case 'Staff':
      return buildStaff(weapon, muzzle, glowHex);
    case 'Gauntlet':
      return buildGauntlet(weapon, muzzle, glowHex);
    case 'Wraith Blades':
      return buildWraithBlade(weapon, muzzle, glowHex);
    default:
      return null;
  }
}
