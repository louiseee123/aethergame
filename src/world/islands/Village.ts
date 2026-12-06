// The spawn town of every island: same plan, rebuilt in the island's architecture kit.
import * as THREE from 'three';
import { Ctx, awning, buildHouse, lanternPost } from './Architecture';
import type { HouseSpec, Role } from './Architecture';
import { rng, solidMat } from './Batch';
import { barrelGeometries } from './ModelKit';
import { broadleaf, conifer } from './Props';
import { addVillageProp } from './VillagePropAssets';
import { FountainFlow } from './FountainFlow';
import { addDungeonPiece } from './ImportedStructure';
import { replaceBarrel } from './LootAssets';
import { buildVillageHome, buildVillageService } from './VillageHomes';
import type { Kit } from './kits';

export interface VillageEnv {
  group: THREE.Group;
  h(x: number, z: number): number;
  collide(minX: number, maxX: number, minZ: number, maxZ: number, maxY: number, blocksSight: boolean): void;
  occlude(m: THREE.Mesh): void;
  register(mat: THREE.MeshBasicMaterial, kind: 'win' | 'fire'): void;
  light(x: number, y: number, z: number, color: number, intensity: number, range: number, kind: 'lamp' | 'fire'): void;
  smoke(p: THREE.Vector3): void;
  gear(radius: number, x: number, y: number, z: number, ry: number, color: number): void;
  crystal(o: THREE.Object3D): void;
  animate(fn: (dt: number) => void): void;
}

const P = Math.PI;
let GROUND: (x: number, z: number) => number = () => 0;
const proxyMat = new THREE.MeshBasicMaterial({ visible: false });

function faceTo(x: number, z: number, tx = 0, tz = 5): number {
  return Math.round(Math.atan2(tx - x, tz - z) / (P / 2)) * (P / 2);
}

export function buildVillage(env: VillageEnv, kit: Kit, islandSeed: number): void {
  const c = new Ctx(kit, {
    smoke: (p) => env.smoke(p),
    light: (p, col, i, r, k) => env.light(p.x, p.y, p.z, col, i, r, k),
  });
  const rnd = rng(900 + islandSeed * 31);
  GROUND = (x, z) => env.h(x, z);

  const footprint = (x: number, z: number, w: number, d: number, h: number, face: number, sight = true): void => {
    const odd = Math.abs(Math.round(face / (P / 2))) % 2 === 1;
    const hw = (odd ? d : w) / 2 + 0.3;
    const hd = (odd ? w : d) / 2 + 0.3;
    const y = env.h(x, z);
    env.collide(x - hw, x + hw, z - hd, z + hd, y + h + 1, sight);
    if (sight) {
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, h, hd * 2), proxyMat);
      proxy.position.set(x, y + h / 2, z);
      proxy.updateMatrixWorld(true);
      env.occlude(proxy);
    }
  };

  const house = (x: number, z: number, w: number, d: number, h: number, role: Role, seed: number, face = faceTo(x, z)): number => {
    const y = env.h(x, z);
    c.at(x, y, z, face);
    const top = buildHouse(c, { w, d, h, role, seed } as HouseSpec);
    footprint(x, z, w, d, h, face);
    return top;
  };

  // Each imported prop swaps its own independent fallback, without touching the
  // static village batch or the existing collision/interaction layout.
  const propFallback = (build: (ctx: Ctx, group: THREE.Group) => void): THREE.Group => {
    const group = new THREE.Group(); group.name = 'village-prop-fallback'; env.group.add(group);
    const sub = new Ctx(kit, c.emit); build(sub, group);
    const solid = sub.b.mesh(solidMat(true)); if (solid) group.add(solid);
    const fireMat = new THREE.MeshBasicMaterial({vertexColors:true}); env.register(fireMat,'fire');
    const fire = sub.fire.mesh(fireMat,false,false); if (fire) group.add(fire);
    sub.b.dispose(); sub.win.dispose(); sub.fire.dispose(); return group;
  };

  // ---- the four service buildings keep their old slots ---------------------------------------------------
  const service = (x: number, z: number, w: number, d: number, h: number, role: 'hall' | 'shop' | 'forge', seed: number): void => {
    if (islandSeed !== 0) { house(x, z, w, d, h, role, seed); return; }
    const face = faceTo(x, z);
    buildVillageService(env.group, kit, x, env.h(x,z), z, face, w, d, h, seed, role);
    footprint(x, z, w, d, h, face);
  };
  service(0, 18, 12, 7.5, 5.2, 'hall', 1);
  service(-13, 1, 7.3, 6.4, 4.6, 'shop', 2);
  service(12, 6, 7.5, 6.5, 4.2, 'forge', 3);
  if (islandSeed === 0) {
    const stable = buildVillageHome(env.group, kit, 11, env.h(11,14.8), 14.8, faceTo(11,14.8), 6.4, 4.6, 3.4, 4);
    addVillageProp(env.group, stable, 'barn', [11,env.h(11,14.8),14.8], 5.3, faceTo(11,14.8));
    footprint(11, 14.8, 6.4, 5.5, 4.2, faceTo(11,14.8));
  } else house(11, 14.8, 6.4, 4.6, 3.4, 'stable', 4);

  // ---- clock tower with its spinning gear ------------------------------------------------------------------
  tower(env, c, kit, -12, 12);
  footprint(-12, 12, 4.5, 4.5, 11, 0);

  // ---- ring of homes ---------------------------------------------------------------------------------------
  const homes: [number, number, number, number, number][] = [
    [-21, 9, 5.8, 5.0, 3.6],
    [20, 12, 6.4, 5.2, 3.8],
    [-22, -6, 5.8, 5.4, 3.6],
    [-15, -14, 5.2, 4.8, 3.4],
    [-17, 21, 6.0, 5.0, 3.6],
    [17, 23, 5.6, 5.0, 3.5],
    [-30, 8, 5.4, 4.8, 3.4],
    [-30, 20, 5.6, 4.8, 3.5],
    [29, 10, 5.8, 5.0, 3.5],
    [29, 23, 5.4, 4.8, 3.4],
    [-31, -7, 5.4, 4.6, 3.4],
    [30, -8, 5.6, 4.8, 3.5],
  ];
  homes.forEach(([x, z, w, d, h], i) => {
    if (islandSeed !== 0) { house(x, z, w, d, h, 'home', 10 + i); return; }
    const face = faceTo(x, z);
    if (i === 4) {
      const fallback = buildVillageHome(env.group, kit, x, env.h(x,z), z, face, w, d, h, 10 + i);
      addVillageProp(env.group, fallback, 'chapel', [x,env.h(x,z),z], 5.2, face);
      footprint(x,z,w,d,7,face);
      return;
    }
    if (i === 7) {
      const fallback = buildVillageHome(env.group, kit, x, env.h(x,z), z, face, w, d, h, 10 + i);
      addVillageProp(env.group, fallback, 'windmill', [x,env.h(x,z),z], 5.2, face, root => {
        const sails = root.getObjectByName('sails');
        if (sails) env.animate(dt => { sails.rotation.z += dt * .28; });
      });
      footprint(x, z, w, d, 9, face);
      return;
    }
    // Expand the physical footprint with the visual, so collision stays honest.
    const size = 1.08 + (i % 3) * .02;
    buildVillageHome(env.group, kit, x, env.h(x, z), z, face, w * size, d * size, h * size, 10 + i);
    footprint(x, z, w * size, d * size, h * size, face);
  });

  if (islandSeed === 0) {
    // The carpenter's workshop combines the four modular wall pieces. Until all
    // are ready, a complete house remains visible rather than a half-built shed.
    const x = -6, z = 28.5, y = env.h(x,z);
    const fallback = buildVillageHome(env.group, kit, x, y, z, 0, 5.6, 5.6, 3.6, 35);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.95,1.7,4), new THREE.MeshStandardMaterial({color:0x8c6650,roughness:.9}));
    roof.name = 'polyfork-workshop-roof'; roof.position.set(x,y+4.35,z); roof.rotation.y=P/4;
    roof.castShadow=true; roof.receiveShadow=true; roof.visible=false; env.group.add(roof);
    const pieces: THREE.Group[] = []; let ready = 0;
    const done = (): void => {
      if (++ready !== 4) return;
      fallback.visible = false; roof.visible = true; pieces.forEach(part => { part.visible = true; });
    };
    for (const [kind,px,pz,width,yaw] of [
      ['wall-corner',x,z,4.7,0], ['wall-window',x,z+2.35,4.7,0],
      ['wall-door',x+2.35,z-1.175,2.35,P/2], ['wall-straight',x+2.35,z+1.175,2.35,P/2],
    ] as const) {
      const part = addVillageProp(env.group,null,kind,[px,y,pz],width,yaw,done); part.visible=false; pieces.push(part);
    }
    footprint(x,z,5.6,5.6,5.4,0);
    addVillageProp(env.group,null,'wheelbarrow',[-10,env.h(-10,30),30],1.45,-.6);
    addVillageProp(env.group,null,'crate',[-9,env.h(-9,29),29],.85,.2);
  }

  // ---- plaza paving ----------------------------------------------------------------------------------------
  c.at(0, 0, 5, 0);
  c.b.geo(new THREE.CylinderGeometry(11.5, 11.5, 0.07, 44), kit.plaza, 0, 0.035, 0);
  for (const [r0, r1, col] of [[9.2, 9.7, kit.plaza2], [6.4, 6.8, kit.plaza2], [3.4, 3.8, kit.plaza2]] as [number, number, number][])
    c.b.geo(new THREE.RingGeometry(r0, r1, 48), col, 0, 0.095, 0, { rx: -P / 2 });
  for (let i = 0; i < 8; i++) c.b.box(0.45, 0.03, 11, kit.plaza2, 0, 0.1, 0, { ry: (i * P) / 8 });
  for (let i = 0; i < 26; i++) {
    const a = rnd() * P * 2;
    const r = 3.8 + rnd() * 7;
    c.b.box(0.5 + rnd() * 0.5, 0.04, 0.5 + rnd() * 0.5, rnd() < 0.5 ? kit.plaza2 : kit.base, Math.cos(a) * r, 0.1, Math.sin(a) * r, { ry: rnd() * 3 });
  }
  // Laid stone courses give the common plaza a readable, crafted surface.
  // The kit supplies the colors, so the pattern belongs to each island's architecture.
  for (const [radius, count] of [[4.5, 24], [7.1, 36], [10.0, 48]] as [number, number][]) {
    for (let i = 0; i < count; i++) {
      const a = (i + 0.5 * (count % 3)) * P * 2 / count;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      c.b.box(radius * P * 2 / count * 0.91, 0.025, 0.52, i % 4 === 0 ? kit.plaza2 : kit.plaza,
        x, 0.085, z, { ry: -a + P / 2 });
    }
  }
  // the road north
  c.at(0, 0, -20, 0);
  c.b.box(7.4, 0.06, 40, kit.plaza2, 0, 0.03, 0);
  for (let i = 0; i < 36; i++) c.b.box(0.5 + rnd() * 0.5, 0.05, 0.5 + rnd() * 0.5, rnd() < 0.5 ? kit.plaza : kit.base, (rnd() - 0.5) * 6.6, 0.07, (rnd() - 0.5) * 38, { ry: rnd() * 3 });

  // Side lanes connect the outer homes without crowding the central square.
  for (const side of [-1, 1]) {
    c.at(side * 20.8, 0, 16.5, 0);
    c.b.box(11.4, 0.06, 2.0, kit.plaza2, 0, 0.03, 0);
    c.at(side < 0 ? -26 : 24.7, 0, 6.5, 0);
    c.b.box(1.8, 0.06, 19, kit.plaza2, 0, 0.03, 0);
  }

  // One continuous perimeter: only the northern road gate is open.
  const wallRun = (x: number, z: number, length: number, alongZ: boolean): void => {
    const count = Math.ceil(length / 5);
    const step = length / count;
    for (let i = 0; i < count; i++) {
      const offset = -length / 2 + (i + 0.5) * step;
      const px = x + (alongZ ? 0 : offset), pz = z + (alongZ ? offset : 0);
      const y = env.h(px, pz);
      c.at(px, y, pz, alongZ ? P / 2 : 0);
      c.b.box(step + 0.12, 1.55, 1.5, kit.base, 0, 0.62, 0);
      c.b.box(step + 0.08, 2.8, 1.0, kit.wall, 0, 2.65, 0);
      c.b.box(step + 0.18, 0.23, 1.35, kit.trim, 0, 4.15, 0);
      for (let j = 0; j < 3; j++) {
        const sx = (j - 1) * step / 3;
        c.b.box(step / 5, 0.65, 1.15, kit.base, sx, 4.56, 0);
      }
      c.b.box(0.28, 3.2, 1.35, kit.trim, -step / 2, 2.4, 0);
      c.b.box(0.18, 0.18, 1.6, kit.accent2, -step / 2, 1.6, 0);
    }
    footprint(x, z, length, 1.5, 5, alongZ ? P / 2 : 0);
  };
  const horizontal = (a: number, b: number, z: number): void => wallRun((a + b) / 2, z, b - a, false);
  const vertical = (x: number, a: number, b: number): void => wallRun(x, (a + b) / 2, b - a, true);
  horizontal(-38, -6, -20); horizontal(6, 38, -20);
  for (const x of [-38, 38]) vertical(x, -20, 34);
  horizontal(-38, 38, 34);
  // Gate towers frame the open road, with lit beacons and timber bracing.
  for (const x of [-8, 8]) {
    const y = env.h(x, -20);
    const buildTower = (t: Ctx): void => {
      t.at(x, y, -20, 0);
      t.b.box(3.6, 5.9, 3.6, kit.base, 0, 2.85, 0);
      t.b.box(4.0, 0.35, 4.0, kit.trim, 0, 5.9, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.b.box(0.65, 0.9, 0.65, kit.wall, sx * 1.6, 6.48, sz * 1.6);
      t.b.box(0.22, 4, 0.18, kit.trim, 0, 3.2, -1.84, { rz: 0.55 });
      t.b.cyl(0.38, 0.3, 0.36, 8, kit.trim, 0, 6.35, 0);
      t.fire.sph(0.4, kit.glow, 0, 6.75, 0, { sy: 1.5 }, 7, 6);
    };
    if (islandSeed === 0) {
      const fallback = propFallback(sub => buildTower(sub));
      addVillageProp(env.group, fallback, 'watchtower', [x,y,-20], 3.6, x < 0 ? P : 0);
    } else buildTower(c);
    env.light(x, y + 6.7, -20, kit.glow, 1.0, 14, 'fire');
    footprint(x, -20, 3.6, 3.6, 7, 0);
  }

  // ---- fountain ---------------------------------------------------------------------------------------------
  const fountainFallback = propFallback((sub, group)=>fountain({...env,group}, sub, kit));
  addVillageProp(env.group,fountainFallback,'Fountain',[0,env.h(0,5),5],5.4,0,root=>{
    const flow=new FountainFlow(); root.add(flow.group);env.animate(dt=>flow.update(dt));
  });

  // ---- street lights -----------------------------------------------------------------------------------------
  c.at(0, 0, 0, 0);
  for (const lz of [-4, -14, -26]) for (const lx of [-4.6, 4.6]) { c.at(0, env.h(lx, lz), 0, 0); lanternPost(c, lx, lz); }
  for (const [lx, lz] of [[-7.5, 8], [7.5, 2], [-7, -3]] as [number, number][]) lanternPost(c, lx, lz, 2.8);

  // ---- market stall, well, boards, benches, hay ----------------------------------------------------------------
  const stallFallback = propFallback(sub=>stall(sub,kit,5.9,-.4,-.75));
  addVillageProp(env.group,stallFallback,'MarketStand',[5.9,env.h(5.9,-.4),-.4],3.2,-.75,root=>{
    for(const [x,z] of [[-.8,-.05],[-.4,.1],[0,-.1],[.4,.08],[.8,-.05]] as [number,number][])
      addVillageProp(root,null,'Apple',[x,.86,z],.27,Math.random()*Math.PI*2);
  });
  footprint(5.9, -0.4, 3.4, 3.4, 2.4, 0, false);
  const wellFallback = propFallback(sub=>well(sub,kit,9,-4.5));
  addVillageProp(env.group,wellFallback,islandSeed === 0 ? 'well' : 'Well',[9,env.h(9,-4.5),-4.5],2.1);
  env.collide(7.9, 10.1, -5.6, -3.4, 1.4, false);
  noticeBoard(c, kit, 5.4, 10.0);
  for (const [bx, bz, br] of [[-3.8, 0.6, P / 2], [-4.2, 9.2, P / 2], [3.8, -2.0, -P / 2]] as [number, number, number][]) bench(c, kit, bx, bz, br);
  // blacksmith yard
  const anvilFallback = propFallback(sub=>anvil(sub,kit,6.1,6.5));
  addVillageProp(env.group,anvilFallback,islandSeed === 0 ? 'anvil' : 'Anvil',[6.1,env.h(6.1,6.5),6.5],1.3,.3);
  if (islandSeed === 0) { const fallback = propFallback(sub => trough(sub, kit, 6.6, 3.7)); addVillageProp(env.group, fallback, 'water-trough', [6.6,env.h(6.6,3.7),3.7], 1.6); }
  else trough(c, kit, 6.6, 3.7);
  weaponRack(c, kit, 7.4, 8.6, -P / 2);
  if (islandSeed === 0) {
    // A full-sized smithy beside the existing forge, with matching collision.
    addVillageProp(env.group, null, 'blacksmith', [19,env.h(19,1),1], 5.0, -P/2);
    footprint(19, 1, 5, 4, 4, -P/2);
    addVillageProp(env.group, null, 'bread-oven', [-25.5,env.h(-25.5,10.5),10.5], 1.3, P/2);
    addVillageProp(env.group, null, 'cart', [31.5,env.h(31.5,16.5),16.5], 2.1, P/2);
    for (const [x,z] of [[-35,3],[-34,26],[34,3],[34,27],[-19,29],[20,30]] as [number,number][])
      addVillageProp(env.group, null, 'bush', [x,env.h(x,z),z], 1.2, x*.2);
    for (const [x,z,yaw] of [[14,18,.5],[15,19.3,2.2],[13.6,19.6,-1.1]] as [number,number,number][]) {
      addVillageProp(env.group, null, 'chicken', [x,env.h(x,z),z], .47, yaw, root => {
        const head = root.getObjectByName('Head');
        if (head) { const base = head.rotation.x; let t = yaw; env.animate(dt => { t += dt; head.rotation.x = base + Math.sin(t*2.1)*.1; }); }
      });
    }
  }
  // apothecary yard
  table(c, kit, -7.4, -0.8, P / 2, 'bottles');
  if (islandSeed === 0) {
    villageBarrel(env, -8.3, 3.7);
    villageBarrel(env, -8.1, 4.6);
  } else {
    barrel(c, kit, -8.3, 3.7);
    barrel(c, kit, -8.1, 4.6);
  }
  barrel(c, kit, -7.3, 4.9, true);
  // watch yard
  dummy(c, kit, -6.3, 15.4);
  weaponRack(c, kit, -5.0, 14.3, 0);
  banner(c, kit, -3.8, 11.0, 0);
  // stable yard
  for (const [hx, hz] of [[6.4, 14.0], [7.0, 15.2]] as [number, number][]) hay(c, kit, hx, hz, rnd());
  if (islandSeed === 0) { const fallback = propFallback(sub => trough(sub, kit, 14.8, 12.9)); addVillageProp(env.group, fallback, 'water-trough', [14.8,env.h(14.8,12.9),12.9], 1.7); }
  else trough(c, kit, 14.8, 12.9);
  // Watch supplies and defensive stores set just inside the northern wall.
  for (const [x, z] of [[-27, -16], [27, -16]] as [number, number][]) {
    crates(c, kit, x, z, rnd());
    weaponRack(c, kit, x + (x < 0 ? 2 : -2), z + 1, 0);
    banner(c, kit, x, z + 2.7, 0);
  }
  // entrance banners
  banner(c, kit, -5.4, -1.2, 0.2);
  banner(c, kit, 5.4, -1.2, -0.2);
  // planters & crates round the square
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * P * 2 + P / 4;
    planter(c, kit, Math.cos(a) * 4.7, 5 + Math.sin(a) * 4.7, a);
  }
  for (const [cx, cz] of [[-10.6, 6.6], [10.2, 10.0], [-3.8, 18.2]] as [number, number][]) crates(c, kit, cx, cz, rnd());
  // a few trees to soften the edge
  for (const [tx, tz] of [[-24, 16], [24, 20], [-25, -1], [-9, 24], [8, 27], [-20, -17]] as [number, number][]) {
    tree(c, kit, tx, tz, rnd);
    env.collide(tx - 0.55, tx + 0.55, tz - 0.55, tz + 0.55, env.h(tx, tz) + 4, false);
  }

  for (const [x, z] of [[-25, 13], [25, 13], [-25, 21], [25, 21]] as [number, number][]) {
    c.at(0, env.h(x, z), 0, 0);
    lanternPost(c, x, z, 2.8);
  }

  // ---- bake ------------------------------------------------------------------------------------------------------
  const solid = c.b.mesh(solidMat(true));
  if (solid) env.group.add(solid);
  const winMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  env.register(winMat, 'win');
  const wm = c.win.mesh(winMat, false, false);
  if (wm) env.group.add(wm);
  const fireMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  env.register(fireMat, 'fire');
  const fm = c.fire.mesh(fireMat, false, false);
  if (fm) env.group.add(fm);
  c.b.dispose();
  c.win.dispose();
  c.fire.dispose();
}

// ---------------------------------------------------------------------------------------------------------
function tower(env: VillageEnv, c: Ctx, kit: Kit, x: number, z: number): void {
  const y = env.h(x, z);
  const f = faceTo(x, z);
  c.at(x, y, z, f);
  const b = c.b;
  const H = 10;
  b.box(5.4, 1.0, 5.4, kit.base, 0, 0.5, 0);
  b.box(4.4, H, 4.4, kit.style === 'timber' || kit.style === 'forge' ? kit.base : kit.wall, 0, 1 + H / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.7, H + 0.3, 0.7, kit.trim, sx * 2.1, 1 + H / 2, sz * 2.1);
  for (const yy of [3.2, 6.4]) b.box(4.7, 0.25, 4.7, kit.trim, 0, yy, 0);
  // belfry
  const by = 1 + H;
  b.box(4.9, 0.3, 4.9, kit.trim, 0, by + 0.15, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.4, 2.2, 0.4, kit.trim, sx * 2.0, by + 1.4, sz * 2.0);
  b.sph(0.55, kit.accent2, 0, by + 1.2, 0, { sy: 1.2 }, 8, 6);
  // A single clockwork drives four legible faces. These live outside the static
  // village batch so both hands can actually turn rather than being painted on.
  const clock = new THREE.Group(); clock.name = 'village-clockwork';
  clock.position.set(x, y, z); clock.rotation.y = f; env.group.add(clock);
  const hands: { minute: THREE.Group; hour: THREE.Group }[] = [];
  const handMaterial = new THREE.MeshStandardMaterial({ color: kit.trim, metalness: .65, roughness: .35 });
  for (let i = 0; i < 4; i++) {
    c.push(0, 8.2, 0, (i * P) / 2);
    b.cyl(0.95, 0.95, 0.14, 16, kit.trim, 0, 0, 2.26, { rx: P / 2 });
    c.win.cyl(0.82, 0.82, 0.1, 16, kit.glow, 0, 0, 2.3, { rx: P / 2 });
    for (let mark = 0; mark < 12; mark++) {
      const a = mark * P / 6;
      b.box(mark % 3 === 0 ? .1 : .06, mark % 3 === 0 ? .16 : .1, .035, kit.trim,
        Math.sin(a) * .68, Math.cos(a) * .68, 2.37, { rz: -a });
    }
    c.pop();
    const face = new THREE.Group(); face.rotation.y = i * P / 2; face.position.y = 8.2; clock.add(face);
    const makeHand = (length: number, width: number): THREE.Group => {
      const pivot = new THREE.Group(); pivot.position.z = 2.39;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(width, length, .055), handMaterial);
      hand.position.y = length * .38; pivot.add(hand); face.add(pivot); return pivot;
    };
    const minute = makeHand(.68, .055), hour = makeHand(.45, .09);
    hour.position.z += .065;
    hands.push({ minute, hour });
    const hub = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), handMaterial); hub.position.z = 2.43; face.add(hub);
  }
  let clockTime = 0;
  env.animate(dt => { clockTime += Math.max(0, dt); for (const {minute, hour} of hands) {
    minute.rotation.z = -clockTime * P * 2 / 120;
    hour.rotation.z = -.7 - clockTime * P * 2 / 1440;
  } });
  // KayKit metal shields lend the lower storey some heraldic detail without
  // changing the tower's footprint or adding a new obstacle.
  for (const i of [0, 2]) {
    const a = i * P / 2;
    addDungeonPiece(clock, 'banner_shield_brown', Math.sin(a) * 2.25, 2.15, Math.cos(a) * 2.25, 1.25, a);
  }
  for (let i = 0; i < 4; i += 2) {
    c.push(0, 4.6, 0, (i * P) / 2);
    c.win.box(0.5, 1.5, 0.1, kit.glow, 0, 0, 2.2);
    c.pop();
  }
  // roof
  const top = by + 2.6;
  switch (kit.style) {
    case 'adobe':
      b.dome(2.6, kit.roof, 0, top - 0.3, 0, { sy: 0.9 });
      b.cone(0.12, 1.0, 6, kit.accent2, 0, top + 2.3, 0);
      break;
    case 'mushroom':
      b.dome(3.6, kit.roof, 0, top - 0.5, 0, { sy: 0.7 }, 14);
      c.fire.sph(0.25, kit.accent, 0, top + 1.9, 0, {}, 6, 5);
      break;
    case 'crystal':
      b.cone(1.9, 5.2, 6, kit.roof, 0, top + 2.2, 0);
      c.fire.oct(0.4, kit.glow, 0, top + 5.2, 0);
      break;
    case 'pagoda':
      b.cone(1, 2.4, 4, kit.roof, 0, top + 0.6, 0, { ry: P / 4, sx: 4.3, sz: 4.3 });
      b.cone(1, 1.6, 4, kit.roof, 0, top + 2.6, 0, { ry: P / 4, sx: 2.6, sz: 2.6 });
      b.cone(0.09, 1.4, 6, kit.accent2, 0, top + 4.2, 0);
      break;
    case 'dome':
      b.dome(2.7, kit.roof, 0, top - 0.3, 0, { sy: 0.95 }, 16);
      for (let i = 0; i < 4; i++) b.tor(2.68, 0.07, kit.trim, 0, top - 0.3, 0, { ry: (i * P) / 4, sy: 0.95 }, 20);
      b.cone(0.1, 1.1, 6, kit.trim, 0, top + 2.5, 0);
      break;
    case 'temple':
      b.dome(2.5, kit.trim, 0, top - 0.3, 0, { sy: 0.8 });
      b.tor(1.7, 0.1, kit.trim, 0, top + 3.0, 0, { rx: 0.3 }, 22);
      c.fire.sph(0.4, kit.glow, 0, top + 3.0, 0, {}, 8, 6);
      break;
    case 'monolith':
      b.cone(1, 3.0, 4, kit.wall2, 0, top + 0.9, 0, { ry: P / 4, sx: 3.5, sz: 3.5 });
      b.box(0.9, 0.9, 0.9, kit.wall2, 0, top + 4.2, 0, { rx: 0.6, ry: 0.6 });
      c.fire.box(0.5, 0.5, 0.5, kit.accent, 0, top + 4.2, 0, { rx: 0.6, ry: 0.6 });
      break;
    case 'forge':
      b.cone(3.2, 3.4, 8, kit.roof, 0, top + 0.9, 0);
      c.fire.cyl(0.5, 0.5, 0.1, 8, kit.accent, 0, top + 2.65, 0);
      c.smoke(0, top + 3.1, 0);
      break;
    default:
      b.cone(1, 3.4, 4, kit.roof, 0, top + 1.0, 0, { ry: P / 4, sx: 3.6, sz: 3.6 });
      b.cyl(0.05, 0.05, 1.6, 4, kit.trim, 0, top + 3.6, 0);
      b.box(1.0, 0.5, 0.05, kit.accent, 0.5, top + 4.0, 0);
  }
  c.lamp(0, 3, 3, kit.glow, 4, 11);
  // the big brass gear that turns on the face looking at the plaza
  for (const sgn of [-1, 1]) {
    const g = c.b.world(sgn * 2.35, 5.7, 0);
    env.gear(1.25, g.x, g.y, g.z, f + (sgn * P) / 2, 0xc99e32);
  }
}

function fountain(env: VillageEnv, c: Ctx, kit: Kit): void {
  const y = env.h(0, 5);
  c.at(0, y, 5, 0);
  const b = c.b;
  b.cyl(3.25, 3.35, 0.18, 20, kit.trim, 0, 0.09, 0);
  b.cyl(2.9, 3.1, 0.75, 20, kit.base, 0, 0.375, 0);
  b.tor(2.72, 0.16, kit.trim, 0, 0.77, 0, { rx: P / 2 }, 32);
  b.tor(2.35, 0.035, 0xbbeeff, 0, 0.745, 0, { rx: P / 2 }, 32);
  b.tor(1.72, 0.025, 0xa7e6ff, 0, 0.75, 0, { rx: P / 2 }, 32);
  b.cyl(2.5, 2.5, 0.12, 20, 0x3aa6e0, 0, 0.69, 0);
  c.fire.cyl(2.35, 2.35, 0.03, 20, 0x4ccbff, 0, 0.72, 0);
  b.cyl(0.6, 0.85, 1.4, 10, kit.wall2, 0, 1.2, 0);
  b.cyl(1.15, 0.5, 0.35, 12, kit.wall, 0, 2.0, 0);
  // Carved coping stones and six brass spouts frame the flowing water.
  for (let i = 0; i < 12; i++) {
    const a = i * P / 6;
    b.box(0.38, 0.16, 0.28, kit.wall2, Math.cos(a) * 2.83, 0.8, Math.sin(a) * 2.83, { ry: -a });
    if (i % 2 === 0) {
      b.sph(0.12, kit.trim, Math.cos(a) * 0.84, 2.16, Math.sin(a) * 0.84, {}, 8, 6);
    }
  }
  b.tor(1.05, 0.09, kit.trim, 0, 2.18, 0, { rx: P / 2 }, 20);
  const m = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.75, 0),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.8, roughness: 0.15 })
  );
  m.position.set(0, y + 3.1, 5);
  env.group.add(m);
  env.crystal(m);
  const flow = new FountainFlow();
  flow.group.position.set(0, y, 5);
  env.group.add(flow.group);
  env.animate((dt) => flow.update(dt));
  env.collide(-2.7, 2.7, 2.3, 7.7, 1.5, false);
}

function stall(c: Ctx, kit: Kit, x: number, z: number, ry: number): void {
  c.at(x, GROUND(x, z), z, ry);
  const b = c.b;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(0.07, 0.08, 2.5, 6, kit.trim, sx * 1.5, 1.25, sz * 0.9);
  b.box(3.2, 0.12, 1.3, kit.trim, 0, 0.95, 0.2);
  b.box(3.0, 0.9, 0.9, kit.wall2, 0, 0.45, 0.2);
  awning(c, 0, 2.55, -0.1, 3.5, 2.2, 6);
  const cols = [0xef4444, 0xfacc15, 0x84cc16, 0xf97316];
  for (let i = 0; i < 9; i++) b.sph(0.15, cols[i % 4], -1.2 + (i % 5) * 0.55, 1.12, 0.05 + Math.floor(i / 5) * 0.4, {}, 6, 5);
  // Slatted counter, produce trays, jars and hanging wares give the stall a lived-in silhouette.
  for (let i = 0; i < 7; i++) b.box(0.035, 0.68, 0.035, kit.trim, -1.25 + i * 0.42, 0.48, 0.68);
  for (const tx of [-0.85, 0, 0.85]) {
    b.box(0.7, 0.12, 0.55, kit.base, tx, 1.06, 0.18);
    for (const dz of [-0.28, 0.28]) b.box(0.72, 0.14, 0.04, kit.trim, tx, 1.14, 0.18 + dz);
  }
  for (const tx of [-1.1, 0, 1.1]) {
    b.cyl(0.13, 0.17, 0.28, 8, kit.wall2, tx, 1.28, -0.36);
    b.cyl(0.07, 0.1, 0.09, 8, kit.accent2, tx, 1.46, -0.36);
  }
  for (const sx of [-1, 1]) {
    b.box(0.08, 0.08, 2, kit.trim, sx * 1.5, 2.35, 0);
    b.cyl(0.035, 0.035, 0.5, 5, kit.accent2, sx * 1.25, 2.05, -0.85);
    b.sph(0.15, kit.accent, sx * 1.25, 1.76, -0.85, { sy: 1.3 }, 6, 5);
  }
  b.box(0.7, 0.5, 0.7, kit.wall, 1.7, 0.25, 0.5);
  for (const h of [0.12, 0.38]) b.box(0.74, 0.04, 0.74, kit.trim, 1.7, h, 0.5);
}

function well(c: Ctx, kit: Kit, x: number, z: number): void {
  c.at(x, GROUND(x, z), z, 0);
  const b = c.b;
  b.cyl(1.0, 1.1, 1.0, 12, kit.base, 0, 0.5, 0);
  b.cyl(0.8, 0.8, 0.1, 12, 0x2a6a9a, 0, 0.92, 0);
  for (const s of [-1, 1]) b.box(0.14, 2.5, 0.14, kit.trim, s * 0.95, 1.7, 0);
  b.box(0.18, 0.18, 2.2, kit.trim, 0, 2.9, 0, { ry: P / 2 });
  b.prism(1.7, 0.8, 2.6, kit.roof, 0, 2.85, 0, { ry: P / 2 });
  b.cyl(0.07, 0.07, 1.1, 6, kit.accent2, 0, 2.2, 0, { rz: P / 2 });
  b.box(0.4, 0.34, 0.4, kit.wall2, 0.2, 1.5, 0);
}

function noticeBoard(c: Ctx, kit: Kit, x: number, z: number): void {
  c.at(x, GROUND(x, z), z, -0.3);
  c.b.cyl(0.07, 0.07, 2.2, 6, kit.trim, -0.7, 1.1, 0);
  c.b.cyl(0.07, 0.07, 2.2, 6, kit.trim, 0.7, 1.1, 0);
  c.b.box(1.9, 1.3, 0.1, kit.wall2, 0, 1.55, 0);
  c.b.box(2.0, 0.12, 0.2, kit.roof, 0, 2.28, 0);
  const cols = [0xf1ead8, 0xe8d9b0, 0xdbe7ee];
  for (let i = 0; i < 4; i++) c.b.box(0.42, 0.52, 0.03, cols[i % 3], -0.62 + (i % 2) * 0.62 + (i > 1 ? 0.3 : 0), 1.8 - Math.floor(i / 2) * 0.55, 0.08, { rz: (i - 1.5) * 0.06 });
}

function bench(c: Ctx, kit: Kit, x: number, z: number, ry: number): void {
  c.at(x, GROUND(x, z), z, ry);
  c.b.box(2.0, 0.12, 0.55, kit.wall2, 0, 0.55, 0);
  for (const s of [-1, 1]) c.b.box(0.12, 0.55, 0.5, kit.trim, s * 0.85, 0.27, 0);
  c.b.box(2.0, 0.5, 0.08, kit.wall2, 0, 0.95, -0.25, { rx: -0.1 });
}

function anvil(c: Ctx, kit: Kit, x: number, z: number): void {
  c.at(x, GROUND(x, z), z, 0.3);
  c.b.cyl(0.4, 0.5, 0.55, 8, kit.trim, 0, 0.28, 0);
  c.b.box(0.5, 0.18, 0.95, 0x30343b, 0, 0.64, 0);
  c.b.box(0.34, 0.22, 0.5, 0x30343b, 0, 0.8, 0);
  c.b.cone(0.17, 0.55, 5, 0x30343b, 0, 0.72, 0.72, { rx: P / 2 });
  c.fire.box(0.2, 0.04, 0.3, 0xff6a1a, 0, 0.9, 0.02);
}

function trough(c: Ctx, kit: Kit, x: number, z: number): void {
  c.at(x, GROUND(x, z), z, 0.1);
  c.b.box(1.9, 0.5, 0.8, kit.trim, 0, 0.25, 0);
  c.b.box(1.7, 0.08, 0.6, 0x3a86b8, 0, 0.45, 0);
}

function weaponRack(c: Ctx, kit: Kit, x: number, z: number, ry: number): void {
  c.at(x, GROUND(x, z), z, ry);
  c.b.box(2.0, 0.1, 0.5, kit.trim, 0, 0.12, 0);
  for (const s of [-1, 1]) c.b.box(0.12, 1.5, 0.12, kit.trim, s * 0.95, 0.8, 0);
  c.b.box(2.0, 0.1, 0.14, kit.trim, 0, 1.3, 0);
  for (let i = 0; i < 4; i++) {
    c.b.cyl(0.03, 0.03, 1.4, 4, 0xc3c8d0, -0.6 + i * 0.4, 0.85, 0.06, { rz: 0.04 * (i - 1.5) });
    c.b.box(0.18, 0.05, 0.05, kit.accent2, -0.6 + i * 0.4, 0.25 + 0.02, 0.06);
  }
}

function table(c: Ctx, kit: Kit, x: number, z: number, ry: number, load: 'bottles' | 'wares'): void {
  c.at(x, GROUND(x, z), z, ry);
  c.b.box(1.9, 0.1, 0.9, kit.wall2, 0, 0.85, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.b.box(0.1, 0.85, 0.1, kit.trim, sx * 0.8, 0.42, sz * 0.35);
  const cols = [0x34d399, 0xf472b6, 0x60a5fa, 0xfacc15];
  for (let i = 0; i < 6; i++) {
    c.b.sph(0.14, cols[i % 4], -0.7 + i * 0.28, 1.05, (i % 2) * 0.2 - 0.1, {}, 6, 5);
    c.b.cyl(0.05, 0.05, 0.16, 5, 0xd8d2c0, -0.7 + i * 0.28, 1.24, (i % 2) * 0.2 - 0.1);
  }
  if (load === 'wares') c.b.box(0.5, 0.3, 0.5, kit.accent, 0.6, 1.05, 0);
}

/** Individual fallback means the imported casks can replace just their own
 * visuals without rebuilding the rest of the batched village. */
function villageBarrel(env: VillageEnv, x: number, z: number): void {
  const root = new THREE.Group(); root.name = 'village-cask';
  root.position.set(x, env.h(x, z), z); root.rotation.y = x * 3.1;
  const geo = barrelGeometries({ seed: Math.round(Math.abs(x * 31 + z * 17)) + 1 });
  const wood = new THREE.Mesh(geo.wood, solidMat(true)), metal = new THREE.Mesh(geo.metal, solidMat(true));
  wood.castShadow = metal.castShadow = true; root.add(wood, metal); env.group.add(root);
  replaceBarrel(root, [wood, metal]);
}

/** a cooper's barrel by the apothecary's table (lying = a small keg on its side) */
function barrel(c: Ctx, kit: Kit, x: number, z: number, lying = false): void {
  void kit;
  if (lying) {
    const keg = barrelGeometries({ r: 0.3, h: 0.62, staves: 12, seed: 5 });
    c.at(x, GROUND(x, z) + 0.3, z, 0.6);
    c.b.keep(keg.wood, 0.31, 0, 0, { rz: P / 2 });
    c.b.keep(keg.metal, 0.31, 0, 0, { rz: P / 2 });
    return;
  }
  const g = barrelGeometries({ seed: Math.round(Math.abs(x * 31 + z * 17)) + 1 });
  c.at(x, GROUND(x, z), z, x * 3.1);
  c.b.keep(g.wood);
  c.b.keep(g.metal);
}

function crates(c: Ctx, kit: Kit, x: number, z: number, r: number): void {
  c.at(x, GROUND(x, z), z, r * 3);
  c.b.box(0.9, 0.9, 0.9, 0x8a6a40, 0, 0.45, 0);
  c.b.box(0.8, 0.8, 0.8, 0x7a5a34, 0.9, 0.4, 0.1, { ry: 0.3 });
  c.b.box(0.7, 0.7, 0.7, 0x9a7a4a, 0.3, 1.25, 0.05, { ry: 0.5 });
  c.b.cyl(0.07, 0.07, 0.9, 5, kit.accent, -0.2, 0.9, 0.46, { rz: P / 2 });
}

function hay(c: Ctx, kit: Kit, x: number, z: number, r: number): void {
  c.at(x, GROUND(x, z), z, r * 3);
  c.b.cyl(0.6, 0.6, 0.9, 10, 0xd9b84a, 0, 0.45, 0, { rz: P / 2 });
  c.b.cyl(0.62, 0.62, 0.05, 10, 0x8a6a2b, 0, 0.45, 0.2, { rz: P / 2 });
}

function dummy(c: Ctx, kit: Kit, x: number, z: number): void {
  c.at(x, GROUND(x, z), z, 0.4);
  c.b.cyl(0.07, 0.09, 1.8, 6, kit.trim, 0, 0.9, 0);
  c.b.box(1.0, 0.1, 0.1, kit.trim, 0, 1.4, 0);
  c.b.cyl(0.3, 0.33, 0.7, 8, 0xd9c28b, 0, 1.3, 0);
  c.b.sph(0.24, 0xd9c28b, 0, 1.92, 0, {}, 8, 6);
  c.b.box(0.5, 0.5, 0.05, 0x9a3b2c, 0, 1.3, 0.3);
  c.b.box(0.35, 0.35, 0.05, 0xf1ead8, 0, 1.3, 0.33);
}

function banner(c: Ctx, kit: Kit, x: number, z: number, ry: number): void {
  c.at(x, GROUND(x, z), z, ry);
  c.b.cyl(0.07, 0.1, 4.6, 6, kit.trim, 0, 2.3, 0);
  c.b.sph(0.14, kit.accent2, 0, 4.7, 0, {}, 6, 5);
  c.b.box(0.1, 0.1, 1.0, kit.trim, 0, 4.2, 0.5);
  c.b.box(0.06, 2.4, 0.9, kit.accent, 0, 3.0, 0.5);
  c.b.cone(0.45, 0.6, 3, kit.accent, 0, 1.5, 0.5, { rz: P });
  c.b.box(0.07, 0.3, 0.3, kit.accent2, 0, 3.6, 0.5, { rx: 0.7 });
}

function planter(c: Ctx, kit: Kit, x: number, z: number, a: number): void {
  c.at(x, GROUND(x, z), z, -a);
  c.b.box(1.4, 0.5, 0.6, kit.wall2, 0, 0.25, 0);
  c.b.box(1.3, 0.1, 0.5, 0x4a3a28, 0, 0.52, 0);
  const cols = [0xf472b6, 0xfacc15, 0xf87171, 0xc084fc, kit.accent];
  for (let i = 0; i < 6; i++) c.b.sph(0.14, cols[i % 5], -0.55 + i * 0.22, 0.7 + (i % 2) * 0.08, (i % 3) * 0.1 - 0.1, {}, 5, 4);
}

function tree(c: Ctx, kit: Kit, x: number, z: number, rnd: () => number): void {
  const s = 0.9 + rnd() * 0.5;
  c.at(x, GROUND(x, z), z, rnd() * 6);
  const b = c.b;
  switch (kit.style) {
    case 'adobe':
      for (let i = 0; i < 3; i++) b.cyl(0.14 * s, 0.2 * s, 4.2 * s, 6, 0x8a6a3a, i * 0.35 - 0.3, 2.1 * s, 0, { rz: (i - 1) * 0.18 });
      for (let i = 0; i < 7; i++) b.cone(0.28 * s, 2.0 * s, 4, kit.leaf, 0, 4.3 * s, 0, { rz: Math.cos(i) * 1.3, rx: Math.sin(i) * 1.3, ry: i });
      break;
    case 'longhouse':
      conifer(b, rnd, { trunk: 0x4a3525, a: kit.leaf, b: 0x3f7d3a, snow: true }, s * 0.85);
      break;
    case 'forge':
      b.cyl(0.18 * s, 0.32 * s, 3.2 * s, 6, 0x1c1a1c, 0, 1.6 * s, 0);
      for (let i = 0; i < 4; i++) b.cyl(0.05 * s, 0.1 * s, 1.5 * s, 5, 0x1c1a1c, 0, 2.7 * s, 0, { rz: 0.9 * (i % 2 ? 1 : -1), rx: (i - 1.5) * 0.5 });
      c.fire.sph(0.12 * s, kit.accent, 0.6 * s, 3.2 * s, 0.2 * s, {}, 5, 4);
      break;
    case 'mushroom':
      b.cyl(0.25 * s, 0.4 * s, 2.4 * s, 7, kit.wall, 0, 1.2 * s, 0);
      b.dome(1.7 * s, kit.roof2, 0, 2.3 * s, 0, { sy: 0.6 });
      for (let i = 0; i < 4; i++) b.sph(0.18 * s, 0xf6efd8, Math.cos(i * 1.6) * 0.9 * s, 2.3 * s + 0.65 * s, Math.sin(i * 1.6) * 0.9 * s, { sy: 0.4 }, 5, 4);
      break;
    case 'crystal':
      for (let i = 0; i < 4; i++) b.cone(0.35 * s, (1.6 + i * 0.5) * s, 5, i % 2 ? kit.roof2 : kit.roof, Math.cos(i * 1.7) * 0.5 * s, (0.8 + i * 0.25) * s, Math.sin(i * 1.7) * 0.5 * s, { rz: Math.cos(i * 1.7) * -0.3, rx: Math.sin(i * 1.7) * 0.3 });
      break;
    case 'pagoda':
      b.cyl(0.2 * s, 0.34 * s, 2.4 * s, 6, 0x4a352a, 0, 1.2 * s, 0, { rz: 0.1 });
      for (let i = 0; i < 6; i++) b.sph((0.9 + (i % 2) * 0.3) * s, i % 2 ? kit.leaf : 0xf9c6d6, Math.cos(i * 1.1) * 0.9 * s, (2.8 + (i % 3) * 0.3) * s, Math.sin(i * 1.1) * 0.9 * s, { sy: 0.75 }, 8, 6);
      break;
    case 'dome':
      for (let i = 0; i < 5; i++) b.cyl(0.08 * s, 0.14 * s, (1.4 + i * 0.25) * s, 5, kit.leaf, Math.cos(i * 1.3) * 0.5 * s, (0.7 + i * 0.12) * s, Math.sin(i * 1.3) * 0.5 * s, { rz: Math.cos(i * 1.3) * 0.35, rx: Math.sin(i * 1.3) * 0.35 });
      break;
    case 'temple':
      b.cyl(0.2 * s, 0.3 * s, 2.2 * s, 7, 0xd9c28b, 0, 1.1 * s, 0);
      for (let i = 0; i < 5; i++) b.sph(0.85 * s, i % 2 ? kit.leaf : 0xf3d77a, Math.cos(i * 1.3) * 0.7 * s, (2.8 + (i % 2) * 0.3) * s, Math.sin(i * 1.3) * 0.7 * s, { sy: 0.8 }, 8, 6);
      break;
    case 'monolith':
      for (let i = 0; i < 3; i++) {
        b.box(0.5 * s, (2.2 + i) * s, 0.5 * s, kit.wall2, Math.cos(i * 2.1) * 0.6, (1.1 + i * 0.5) * s, Math.sin(i * 2.1) * 0.6, { ry: i, rz: 0.1 * (i - 1) });
        c.fire.box(0.1 * s, (1.8 + i) * s, 0.55 * s, kit.accent, Math.cos(i * 2.1) * 0.6, (1.1 + i * 0.5) * s, Math.sin(i * 2.1) * 0.6, { ry: i, rz: 0.1 * (i - 1) });
      }
      break;
    default:
      broadleaf(b, rnd, { trunk: 0x4a3525, a: kit.leaf, b: 0x4f9a46 }, s * 0.85);
  }
}
