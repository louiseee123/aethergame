// Hand-built, batched exploration props. Their owners keep all interaction and reward logic.
import * as THREE from 'three';
import { Batch, rng, solidMat } from './Batch';

/** A six-sided mineral prism with a pointed crown, not a rounded capsule. */
function crystalGeometry(radius: number, height: number): THREE.BufferGeometry {
  const vertices: number[] = [];
  const n = 6, shoulder = height * .68;
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n, b = (i + 1) * Math.PI * 2 / n;
    const p = [Math.cos(a) * radius, 0, Math.sin(a) * radius];
    const q = [Math.cos(b) * radius, 0, Math.sin(b) * radius];
    const r = [p[0] * .9, shoulder, p[2] * .9];
    const s = [q[0] * .9, shoulder, q[2] * .9];
    vertices.push(...p, ...r, ...q, ...q, ...r, ...s, ...r, 0, height, 0, ...s);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.computeVertexNormals();
  return geo;
}

/** Varied crystal prisms rise from a fractured ore-bearing rock with small exposed seams. */
export function createCrystalVein(rockColor: number, crystalColor: number, seed: number): THREE.Group {
  const group = new THREE.Group(); group.name = 'crystal-ore-model';
  const rnd = rng(seed); const stone = new Batch(), crystals = new Batch(), glints = new Batch();
  const rock = new THREE.IcosahedronGeometry(1, 1);
  const dark = new THREE.Color(rockColor).multiplyScalar(.65).getHex();
  const light = new THREE.Color(rockColor).lerp(new THREE.Color(0xd5d5c5), .22).getHex();
  stone.geo(rock, dark, 0, .22, 0, { sx: .95, sy: .38, sz: .8, ry: .3 });
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7 + rnd() * .25;
    const d = .35 + rnd() * .25;
    stone.geo(rock, i % 2 ? rockColor : light, Math.cos(a) * d, .17, Math.sin(a) * d,
      { sx: .28 + rnd() * .22, sy: .18 + rnd() * .12, sz: .26 + rnd() * .2, ry: rnd() * 6, rz: rnd() * .25 });
  }
  rock.dispose();
  const colors = [crystalColor, new THREE.Color(crystalColor).lerp(new THREE.Color(0xffffff), .32).getHex(), new THREE.Color(crystalColor).multiplyScalar(.7).getHex()];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.399 + rnd() * .2;
    const d = i === 0 ? 0 : .18 + rnd() * .43;
    const height = i === 0 ? 1.4 : .45 + rnd() * .72;
    const radius = i === 0 ? .23 : .11 + rnd() * .11;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const geo = crystalGeometry(radius, height);
    crystals.geo(geo, colors[i % colors.length], x, .22, z, { rz: -Math.cos(a) * d * .6, rx: Math.sin(a) * d * .6, ry: rnd() }); geo.dispose();
  }
  // Small broken chips and mineral seams nestle in the stone around the main cluster.
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7 + .2, d = .54 + rnd() * .12;
    const chip = crystalGeometry(.045 + rnd() * .04, .12 + rnd() * .12);
    glints.geo(chip, colors[i % 2], Math.cos(a) * d, .22, Math.sin(a) * d,
      { rz: -Math.cos(a) * .45, rx: Math.sin(a) * .45, ry: a });
    chip.dispose();
  }
  const rockMesh = stone.mesh(solidMat(true));
  const gemMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: crystalColor, emissiveIntensity: .32, roughness: .24, metalness: .2, flatShading: true });
  const crystalMesh = crystals.mesh(gemMat);
  const glintMesh = glints.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }));
  if (rockMesh) { rockMesh.name = 'ore-rock'; group.add(rockMesh); }
  if (crystalMesh) { crystalMesh.name = 'ore-crystals'; group.add(crystalMesh); }
  if (glintMesh) { glintMesh.name = 'ore-glints'; group.add(glintMesh); }
  stone.dispose(); crystals.dispose(); glints.dispose();
  return group;
}

/** Low-poly flame volume, narrowing and curling as it rises. */
function flameGeometry(): THREE.BufferGeometry {
  const rings = [0, .12, .3, .52, .76, 1], radii = [.38, .48, .43, .3, .17, 0];
  const vertices: number[] = []; const n = 8;
  const point = (ring: number, i: number): number[] => {
    const a = (i % n) * Math.PI * 2 / n, y = rings[ring];
    const r = radii[ring] * (1 + .13 * Math.sin(i * 2.4 + ring));
    return [Math.cos(a) * r + y * y * .15, y, Math.sin(a) * r];
  };
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
    const a = point(j, i), b = point(j, i + 1), c = point(j + 1, i), d = point(j + 1, i + 1);
    vertices.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.computeVertexNormals(); return geo;
}

/** Stone fire ring, charred logs, lively layered flames and rising sparks. */
export class CampfireModel {
  public readonly group = new THREE.Group();
  private readonly flames: THREE.Mesh[] = [];
  private readonly sparks: THREE.Points;
  private readonly sparkPositions = new Float32Array(18 * 3);
  private time = 0;

  constructor(seed: number) {
    this.group.name = 'campfire-model';
    const rnd = rng(seed), batch = new Batch();
    // Ash bed, irregular stones, radial logs and their exposed end-grain.
    batch.cyl(.83, .93, .08, 14, 0x302621, 0, .04, 0);
    const rock = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI * 2 / 12 + (rnd() - .5) * .12;
      batch.geo(rock, i % 3 ? 0x746d60 : 0x4d4941, Math.cos(a) * .82, .13, Math.sin(a) * .82,
        { sx: .23 + rnd() * .09, sy: .15 + rnd() * .06, sz: .23 + rnd() * .1, ry: rnd() * 6 });
    }
    rock.dispose();
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5 + .25;
      batch.push(Math.cos(a) * .15, .19 + (i % 2) * .07, Math.sin(a) * .15, -a);
      batch.cyl(.115, .15, 1.32, 8, i % 2 ? 0x4b2a1b : 0x38251c, 0, 0, 0, { rz: Math.PI / 2 });
      for (const side of [-1, 1]) {
        batch.cyl(.1, .1, .014, 8, 0x9b6a3c, side * .66, 0, 0, { rz: Math.PI / 2 });
        batch.cyl(.043, .043, .018, 8, 0x5c3b29, side * .672, 0, 0, { rz: Math.PI / 2 });
      }
      for (const z of [-.06, .06]) batch.box(1.05, .025, .025, 0x241712, 0, .11, z);
      batch.pop();
    }
    for (let i = 0; i < 15; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * .55;
      batch.sph(.06 + rnd() * .06, i % 2 ? 0xb83b0b : 0xe46b0d, Math.cos(a) * r, .12, Math.sin(a) * r, { sy: .55 }, 6, 4);
    }
    const base = batch.mesh(solidMat(true));
    if (base) { base.name = 'campfire-stones-and-logs'; this.group.add(base); }
    batch.dispose();
    const flame = flameGeometry();
    const outer = new THREE.MeshBasicMaterial({ color: 0xf35a0d });
    const inner = new THREE.MeshBasicMaterial({ color: 0xffc339 });
    const white = new THREE.MeshBasicMaterial({ color: 0xffe591 });
    for (let i = 0; i < 6; i++) {
      const f = new THREE.Mesh(flame, i === 5 ? white : i >= 3 ? inner : outer);
      const a = i * 2.399, radius = i === 5 ? 0 : .13 + (i % 2) * .11;
      f.position.set(Math.cos(a) * radius, .25, Math.sin(a) * radius);
      f.rotation.y = a;
      f.userData.baseHeight = i === 5 ? .52 : i >= 3 ? .7 : 1.0 + i * .09;
      f.scale.set(i === 5 ? .44 : .65, f.userData.baseHeight, i === 5 ? .44 : .65);
      f.name = 'campfire-flame'; this.flames.push(f); this.group.add(f);
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffbd52, size: .09, transparent: true, opacity: .9, depthWrite: false }));
    this.sparks.name = 'campfire-sparks'; this.sparks.frustumCulled = false; this.group.add(this.sparks);
    this.update(0);
  }

  public update(dt: number): void {
    this.time += Math.max(0, dt);
    this.flames.forEach((flame, i) => {
      const phase = this.time * (5.2 + i * .4) + i * 2.1;
      flame.scale.y = flame.userData.baseHeight * (1 + .13 * Math.sin(phase));
      flame.rotation.z = Math.sin(phase * .7) * .09;
      flame.rotation.x = Math.cos(phase * .8) * .06;
    });
    for (let i = 0; i < 18; i++) {
      const t = (this.time * .42 + i / 18) % 1, angle = i * 2.399 + this.time * .5;
      const r = .1 + t * .32;
      this.sparkPositions[i * 3] = Math.cos(angle) * r;
      this.sparkPositions[i * 3 + 1] = .5 + t * 1.8;
      this.sparkPositions[i * 3 + 2] = Math.sin(angle) * r;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
  }
}
