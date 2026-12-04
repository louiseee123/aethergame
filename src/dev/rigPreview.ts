// Dev-only harness page (served at /rig-preview.html). Renders a single CharacterRig with the same
// lighting/tone-mapping recipe as the game so the model & animation can be inspected from any angle
// (and driven deterministically by headless screenshot scripts).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CharacterRig } from '../world/CharacterRig';
import { cloneWeapon } from '../data/weapons';
import { cloneArmor } from '../data/armors';
import { AnimalRig } from '../world/AnimalRig';
import type { FoeHat } from '../world/ronin/FoeModel';
import { COMPANIONS_DB } from '../data/companions';
import { makeNpcProp } from '../world/NpcActor';
import { createMonster, MONSTER_BY_ID } from '../world/monster';
import { monsterPortrait } from '../world/monster/portrait';
import type { MonsterBase } from '../world/monster';
import { classDef } from '../data/classes';
import { setBladeWorld } from '../world/ronin/BladeCollision';
import { sanitizeLook } from '../data/heroLook';
import type { HeroClassId } from '../core/types';

const params = new URLSearchParams(location.search);
const archetype = (params.get('arch') as 'ronin' | 'duelist' | 'foe' | null) ?? 'ronin';
const weaponId = params.get('weapon') ?? 'wanderer_katana';
const width = Number(params.get('w') ?? 720);
const height = Number(params.get('h') ?? 900);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(width, height);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe3e8);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.62;

scene.add(new THREE.HemisphereLight(0xeef6ff, 0x55493a, 0.88));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.38);
sun.position.set(6, 9, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -4;
sun.shadow.camera.right = 4;
sun.shadow.camera.top = 4;
sun.shadow.camera.bottom = -4;
sun.shadow.bias = -0.0005;
scene.add(sun);
scene.add(sun.target);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Reference tick marks every metre so stride / foot-slide can be eyeballed in side views.
const tickMat = new THREE.MeshBasicMaterial({ color: 0x6b6558 });
for (let i = -20; i <= 20; i++) {
  const tick = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.004, 0.03), tickMat);
  tick.position.set(0, 0.002, i);
  scene.add(tick);
}

const camera = new THREE.PerspectiveCamera(32, width / height, 0.05, 100);

const hatParam = (params.get('hat') ?? 'tricorn') as FoeHat;
const rig = new CharacterRig({
  coatColor: Number(params.get('coat') ?? 0x1e3a5f),
  trimColor: Number(params.get('trim') ?? 0xd99e2b),
  hairOrHatColor: Number(params.get('hair') ?? 0x18181b),
  hatType: archetype === 'ronin' ? 'none' : (hatParam as never),
  scale: Number(params.get('scale') ?? 1.0),
  archetype,
  foeStyle:
    archetype === 'foe'
      ? {
          hat: hatParam,
          coat: Number(params.get('coat') ?? 0x6b4c35),
          trim: Number(params.get('trim') ?? 0xa38b6d),
          build: Number(params.get('build') ?? 1),
          female: params.get('female') === '1',
          creature: (params.get('creature') as 'skeleton' | 'golem' | 'frog' | null) ?? undefined,
          pal: params.get('pal') ?? undefined,
          civ: params.get('civ')
            ? {
                kind: params.get('civ') as never,
                region: Number(params.get('region') ?? 0),
                variant: Number(params.get('variant') ?? 0),
                accent: params.get('accent') ? Number(params.get('accent')) : undefined,
              }
            : undefined,
        }
      : undefined,
});
scene.add(rig.root);
// the game points the blade guard at the island's terrain and walls; here it is the flat preview floor
setBladeWorld([], () => 0);
// ?overlay=0 = the game's hero: hats and armour are worn (stats) but nothing is drawn over the body
if (params.get('overlay') === '0') rig.gearOverlay = false;
// ?class=samurai|marksman|cavalier|mage|assassin puts on a hero class body (coat= / glow= override its colours)
const heroClass = params.get('class') as HeroClassId | null;
if (heroClass && archetype === 'ronin') {
  const cd = classDef(heroClass);
  rig.setHeroClass(heroClass, params.get('coat') ? Number(params.get('coat')) : cd.swatches[0], params.get('glow') ? Number(params.get('glow')) : cd.glow);
}
const weapon = cloneWeapon(weaponId, 0);
if (params.get('civ')) {
  const pr = makeNpcProp((params.get('prop') ?? 'none') as never, Number(params.get('trim') ?? 0xd99e2b));
  if (pr) rig.weaponSocket.add(pr);
} else {
  rig.equipWeaponModel(weapon);
}

// Optional beast mount (?mount=timber_wolf|ember_lynx|ironhide_bear|aether_stag) to check saddle seating.
const mountId = params.get('mount');
const mountRig = mountId && COMPANIONS_DB[mountId] ? new AnimalRig(COMPANIONS_DB[mountId]) : null;
if (mountRig) scene.add(mountRig.root);
const saddleY = mountRig ? mountRig.saddleHeight : 0;
// Standalone creature mode (?animal=timber_wolf|ember_lynx|ironhide_bear|aether_stag|clockwork_hawk): hides the human rig.
const animalId = params.get('animal');
const animalRig = animalId && COMPANIONS_DB[animalId] ? new AnimalRig(COMPANIONS_DB[animalId]) : null;
if (animalRig) {
  scene.add(animalRig.root);
  rig.root.visible = false;
}
// Island monster mode (?monster=gearbark|scorpion|wyrm|drake|hydra|wyvern|oni|kraken|griffin|voidmaw). `ref=1` keeps the 1.85 m hero
// standing beside it for scale; `mscale` overrides the in-game scale.
const monsterId = params.get('monster');
const monster: MonsterBase | null =
  monsterId && MONSTER_BY_ID[monsterId] ? createMonster(monsterId, params.get('mscale') ? Number(params.get('mscale')) : undefined) : null;
const monsterZ = { z: 0 };
if (monster) {
  scene.add(monster.root);
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  if (params.get('ref') === '1') {
    rig.root.position.set(Number(params.get('refx') ?? -5.5), 0, 0);
    rig.root.rotation.y = Math.PI / 2;
  } else rig.root.visible = false;
}
function stepMonster(dt: number, ratio: number, combat: boolean): void {
  if (!monster) return;
  monster.root.position.set(0, 0, monsterZ.z);
  monster.updateAnimation(dt, ratio, combat);
}
function focus(): THREE.Vector3 {
  return monster ? monster.root.position : rig.root.position;
}
function stepAnimal(dt: number, ratio: number, combat: boolean): void {
  if (!animalRig) return;
  animalRig.root.position.set(rig.root.position.x, 0, rig.root.position.z);
  animalRig.updateAnimation(dt, ratio, combat);
}
function stepMount(dt: number, ratio: number, mounted: boolean): void {
  rig.root.position.y = mounted && mountRig ? saddleY : 0;
  if (!mountRig) return;
  mountRig.root.visible = mounted;
  mountRig.root.position.set(rig.root.position.x, 0, rig.root.position.z);
  mountRig.root.rotation.y = rig.root.rotation.y;
  mountRig.updateAnimation(dt, ratio > 0.05 ? Math.max(0.85, ratio) : 0);
}

let free: { p: number[]; l: number[]; fov: number } | null = null;
const state = {
  z: 0,
  yaw: 0,
  view: { yaw: 0, pitch: 8, dist: 5.2, ty: 0.98, fov: 32, tx: 0, tz: 0 },
};

function applyView(): void {
  const v = state.view;
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  const yaw = THREE.MathUtils.degToRad(v.yaw);
  const pitch = THREE.MathUtils.degToRad(v.pitch);
  const cx = focus().x + v.tx;
  const cz = focus().z + v.tz;
  camera.position.set(
    cx + Math.sin(yaw) * Math.cos(pitch) * v.dist,
    v.ty + Math.sin(pitch) * v.dist,
    cz + Math.cos(yaw) * Math.cos(pitch) * v.dist
  );
  camera.lookAt(cx, v.ty, cz);
  const f = focus();
  const k = monster ? 2.6 : 1;
  sun.position.set(f.x + 6 * k, 9 * k, f.z + 5 * k);
  sun.target.position.copy(f);
  sun.target.updateMatrixWorld();
}

interface SimOptions {
  seconds: number;
  ratio?: number;
  mps?: number;
  crouch?: boolean;
  combat?: boolean;
  mounted?: boolean;
  dt?: number;
  action?: string;
  actionDuration?: number;
  actionAt?: number;
  die?: boolean;
  revive?: boolean;
}

const api = {
  ready: true,
  archetype,
  rig,
  setView(v: Partial<typeof state.view>): void {
    Object.assign(state.view, v);
  },
  setWeapon(id: string): void {
    rig.equipWeaponModel(cloneWeapon(id, 0));
  },
  /** the cosmetic look (armour tone, eyes, helm style, cloak, height) */
  setLook(look: Record<string, unknown>): void {
    rig.setLook(sanitizeLook(look as never));
  },
  /** switch the hero class body at runtime (coat / glow default to the class's own) */
  setClass(cls: string, coat?: number, glow?: number): void {
    const cd = classDef(cls);
    rig.setHeroClass(cls as HeroClassId, coat ?? cd.swatches[0], glow ?? cd.glow);
  },
  /** dress the rig in a wardrobe piece: a hat id (watchman_tricorn ...) or a body armour id (frontier_brigandine ...) */
  wear(id: string): void {
    const a = cloneArmor(id);
    if (a.visual.headStyle && a.visual.headStyle !== 'none') rig.equipHeadgearDefinition(a);
    else rig.equipArmorDefinition(a);
  },
  /** dev probe: the creature's head (world) and the first live flame puffs (for particle debugging) */
  probe(): unknown {
    if (!animalRig) return null;
    const a = (animalRig as unknown as { anim: { puffs: { pw: Float32Array; life: Float32Array; vel: Float32Array }; head: THREE.Object3D } }).anim;
    const hp = a.head.getWorldPosition(new THREE.Vector3());
    const hq = a.head.getWorldQuaternion(new THREE.Quaternion());
    const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(hq);
    const live: number[][] = [];
    for (let i = 0; i < a.puffs.life.length && live.length < 6; i++) if (a.puffs.life[i] > 0) live.push([...a.puffs.pw.slice(i * 3, i * 3 + 3), ...a.puffs.vel.slice(i * 3, i * 3 + 3)].map((x) => Math.round(x * 100) / 100));
    return { head: hp.toArray().map((x) => Math.round(x * 100) / 100), fw: fw.toArray().map((x) => Math.round(x * 100) / 100), live, scale: animalRig.root.scale.x };
  },
  meshCount(): number {
    let n = 0;
    rig.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.visible) n++;
    });
    return n;
  },
  /** triangle / vertex count of everything on screen (the model, its weapon, a mount, an animal, a monster) */
  stats(): { meshes: number; triangles: number; vertices: number; calls: number } {
    let meshes = 0;
    let triangles = 0;
    let vertices = 0;
    const seen = new Set<THREE.BufferGeometry>();
    const visit = (o: THREE.Object3D): void => {
      if (!o.visible) return;
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        meshes++;
        const g = m.geometry;
        if (!seen.has(g)) {
          seen.add(g);
          const n = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0;
          triangles += Math.round(n / 3);
          vertices += g.attributes.position ? g.attributes.position.count : 0;
        }
      }
      for (const c of o.children) visit(c);
    };
    for (const c of scene.children) if (c !== ground) visit(c);
    return { meshes, triangles, vertices, calls: renderer.info.render.calls };
  },
  /** Advances the rig by `seconds` of simulated time (60 Hz by default), translating the root at `mps`. */
  sim(o: SimOptions): void {
    const dt = o.dt ?? 1 / 60;
    const steps = Math.max(1, Math.round(o.seconds / dt));
    const category = cloneWeapon(weaponId, 0).category;
    for (let i = 0; i < steps; i++) {
      if (o.action && o.actionAt !== undefined && Math.abs(i * dt - o.actionAt) < dt * 0.5) {
        if (monster) monster.playAction(o.action as never, o.actionDuration ?? 0.9);
        else if (animalRig) animalRig.playAction(o.action as never, o.actionDuration ?? 0.6);
        else rig.playActionAnimation(o.action as never, o.actionDuration ?? 0.45);
      }
      if (o.die && monster && i === 0) monster.die();
      if (o.revive && monster && i === 0) monster.revive();
      if (o.die && animalRig && i === 0) animalRig.die();
      if (o.revive && animalRig && i === 0) animalRig.revive();
      if (monster) monsterZ.z += (o.mps ?? 0) * dt;
      else rig.root.position.z += (o.mps ?? 0) * dt;
      stepMount(dt, o.ratio ?? 0, !!o.mounted);
      stepAnimal(dt, o.ratio ?? 0, !!o.combat);
      stepMonster(dt, o.ratio ?? 0, !!o.combat);
      rig.updateLocomotion(dt, monster ? 0 : (o.ratio ?? 0), !!o.crouch, !!o.combat, category, !!o.mounted);
    }
  },
  /** Like sim() but records world-space samples every step: [t, rootZ, lfx,lfy,lfz, rfx,rfy,rfz, tipx,tipy,tipz, headY, handRx,handRy,handRz]. */
  trace(o: SimOptions): number[][] {
    const dt = o.dt ?? 1 / 60;
    const steps = Math.max(1, Math.round(o.seconds / dt));
    const category = cloneWeapon(weaponId, 0).category;
    const ron = (rig as unknown as { ronin?: { leftFoot: THREE.Object3D; rightFoot: THREE.Object3D } }).ronin;
    const rows: number[][] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const h = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (let i = 0; i < steps; i++) {
      if (o.action && o.actionAt !== undefined && Math.abs(i * dt - o.actionAt) < dt * 0.5) {
        rig.playActionAnimation(o.action as never, o.actionDuration ?? 0.45);
      }
      rig.root.position.z += (o.mps ?? 0) * dt;
      stepMount(dt, o.ratio ?? 0, !!o.mounted);
      rig.updateLocomotion(dt, o.ratio ?? 0, !!o.crouch, !!o.combat, category, !!o.mounted);
      rig.root.updateMatrixWorld(true);
      if (ron) {
        ron.leftFoot.getWorldPosition(a);
        ron.rightFoot.getWorldPosition(b);
      }
      rig.muzzlePoint.getWorldPosition(c);
      rig.headGroup.getWorldPosition(h);
      rig.weaponSocket.getWorldPosition(w);
      rows.push([i * dt, rig.root.position.z, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, h.y, w.x, w.y, w.z]);
    }
    return rows;
  },
  /** Height of the mount's back under the rider (ray cast straight down through the saddle point) plus the saddle y used. */
  backHeights(): { saddle: number; hits: (number | string)[] } {
    if (!mountRig) return { saddle: 0, hits: [] };
    mountRig.root.visible = true;
    mountRig.root.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    const out: (number | string)[] = [];
    for (let dz = -0.8; dz <= 0.81; dz += 0.2) {
      rc.set(new THREE.Vector3(rig.root.position.x, 4, rig.root.position.z + dz), new THREE.Vector3(0, -1, 0));
      const hits = rc.intersectObject(mountRig.root, true);
      const first = hits[0];
      const col = first && (first.object as THREE.Mesh).material ? ((first.object as THREE.Mesh).material as THREE.MeshStandardMaterial).color?.getHexString() : '-';
      out.push(first ? Number(first.point.y.toFixed(2)) : -1);
      out.push(col as unknown as number);
      // lowest hit = underside; second hit (if any) = body below an armour plate
      if (hits.length > 1) out.push(Number(hits[hits.length - 1].point.y.toFixed(2)));
    }
    return { saddle: saddleY, hits: out };
  },
  /** Per-step world-space paw contact points of a quadruped: [t, rootZ, x0,y0,z0, ... x3,y3,z3] (FL FR HL HR). */
  traceAnimal(o: SimOptions): number[][] {
    const dt = o.dt ?? 1 / 60;
    const steps = Math.max(1, Math.round(o.seconds / dt));
    const rows: number[][] = [];
    const quad = animalRig ? (animalRig as unknown as { quad?: { legs: { foot: THREE.Object3D; d: { L3: number } }[] } }).quad : undefined;
    if (!animalRig || !quad) return rows;
    const v = new THREE.Vector3();
    for (let i = 0; i < steps; i++) {
      rig.root.position.z += (o.mps ?? 0) * dt;
      stepAnimal(dt, o.ratio ?? 0, !!o.combat);
      animalRig.root.updateMatrixWorld(true);
      const row = [i * dt, animalRig.root.position.z];
      for (const leg of quad.legs) {
        v.set(0, -leg.d.L3, 0.03);
        leg.foot.localToWorld(v);
        row.push(v.x, v.y, v.z);
      }
      rows.push(row);
    }
    return rows;
  },
  /** monster dimensions + draw cost (mesh count) for QA */
  monsterInfo(): { id: string; height: number; radius: number; meshes: number; calls: number } | null {
    if (!monster) return null;
    let meshes = 0;
    monster.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes++;
    });
    const m = monster as unknown as { H: number; R: number };
    return { id: monsterId ?? '', height: m.H, radius: m.R, meshes, calls: renderer.info.render.calls };
  },
  /** challenge-splash portrait of any island monster (png data URL) */
  portrait(id: string): string {
    return monsterPortrait(id);
  },
  /** world-space bounding box of the monster root (metres) */
  monsterBox(): number[] | null {
    if (!monster) return null;
    monster.root.updateMatrixWorld(true);
    const bx = new THREE.Box3().setFromObject(monster.root);
    return [bx.min.x, bx.min.y, bx.min.z, bx.max.x, bx.max.y, bx.max.z];
  },
  /** hero eye glow (ultimates) */
  eye(k: number, color = 0xfbbf24): void {
    rig.setEyeGlow(k, color);
  },
  /** joint transforms of the rig and a few animator internals (dev diagnostics) */
  joints(): Record<string, unknown> {
    const r3 = (o: THREE.Object3D): number[] => [o.rotation.x, o.rotation.y, o.rotation.z].map((x) => Math.round(x * 100) / 100);
    const an = (rig as unknown as { roninAnim?: { deathHold: boolean; xfT: number; pelvisYSm: number; airBlend: number; lastActKey: string } }).roninAnim;
    return {
      body: rig.bodyPivot.position.toArray().map((x) => Math.round(x * 100) / 100),
      bodyRot: r3(rig.bodyPivot),
      chestRot: r3(rig.chestGroup),
      pelvisRot: r3((rig as unknown as { ronin: { pelvis: THREE.Object3D } }).ronin.pelvis),
      action: rig.currentAction,
      timer: Math.round(rig.actionProgress * 100) / 100,
      anim: an ? { hold: an.deathHold, xf: Math.round(an.xfT * 100) / 100, pelvisY: Math.round(an.pelvisYSm * 100) / 100, air: Math.round(an.airBlend * 100) / 100, key: an.lastActKey } : null,
    };
  },
  /** stand the rig back up after a death collapse */
  revive(): void {
    rig.revive();
  },
  /** blade guard telemetry: deepest penetration (m) and correction (rad) of the last frame, plus the blade's world end points */
  blade(): { depth: number; turn: number; hit: number; on: boolean; grip: number[]; tip: number[] } {
    rig.root.updateMatrixWorld(true);
    const a = (rig as unknown as { roninAnim?: { bladeStats: { depth: number; turn: number; hit: number; on: boolean }; blade: { tip: number } | null } }).roninAnim;
    const g = new THREE.Vector3();
    const t = new THREE.Vector3();
    rig.weaponSocket.getWorldPosition(g);
    t.set(0, 0, a?.blade?.tip ?? 1).applyMatrix4(rig.weaponSocket.matrixWorld);
    return { depth: a?.bladeStats.depth ?? 0, turn: a?.bladeStats.turn ?? 0, hit: a?.bladeStats.hit ?? -3, on: !!a?.blade, grip: g.toArray(), tip: t.toArray() };
  },
  /** world-space eye / scabbard anchors, to aim close-up cameras at */
  anchors(): { eye: number[]; eyeDir: number[]; mouth: number[]; axis: number[] } {
    rig.root.updateMatrixWorld(true);
    const e = new THREE.Vector3();
    const d = new THREE.Vector3();
    const m = new THREE.Vector3();
    const a = new THREE.Vector3();
    rig.eyeWorld(e, d);
    rig.scabbardWorld(m, a);
    return { eye: e.toArray(), eyeDir: d.toArray(), mouth: m.toArray(), axis: a.toArray() };
  },
  /** free camera (overrides the orbit view until freeCam(null)) */
  freeCam(c: { p: number[]; l: number[]; fov: number } | null): void {
    free = c;
  },
  shot(): void {
    if (free) {
      camera.fov = free.fov;
      camera.updateProjectionMatrix();
      camera.position.fromArray(free.p);
      camera.lookAt(free.l[0], free.l[1], free.l[2]);
      const f = focus();
      const k = monster ? 2.6 : 1;
      sun.position.set(f.x + 6 * k, 9 * k, f.z + 5 * k);
      sun.target.position.copy(f);
      sun.target.updateMatrixWorld();
    } else applyView();
    renderer.render(scene, camera);
  },
};

(window as unknown as { preview: typeof api }).preview = api;
api.shot();
