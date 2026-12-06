// A ruined fortress around the sovereign's open combat courtyard. The walls use real
// collision footprints; loose rubble is visual only so it cannot trap the player.
import * as THREE from 'three';
import { addDungeonPiece } from './ImportedStructure';
import { Batch, rng, solidMat } from './Batch';
import type { StructPal } from './kits';

interface BastionEnv {
  group: THREE.Group;
  h(x: number, z: number): number;
  collide(x0: number, x1: number, z0: number, z1: number, top: number, sight: boolean): void;
  occlude(mesh: THREE.Mesh): void;
  light(x: number, y: number, z: number, color: number, intensity: number, range: number, kind: 'fire'): void;
  pal: StructPal;
  island: number;
}

export function buildRuinedBastion(env: BastionEnv): void {
  const root = new THREE.Group(); root.name = 'sovereign-ruined-bastion'; env.group.add(root);
  const masonry = new Batch(), accent = new Batch(); const rnd = rng(6217 + env.island * 77);
  const dark = new THREE.Color(env.pal.obsidian);
  const wall = dark.clone().lerp(new THREE.Color(env.pal.stone), .42);
  const tones = [wall.getHex(), wall.clone().multiplyScalar(.83).getHex(), wall.clone().lerp(new THREE.Color(env.pal.brick), .32).getHex(), wall.clone().multiplyScalar(1.14).getHex()];
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const footprint = (x: number, z: number, w: number, d: number, h: number): void => {
    const y = env.h(x, z);
    env.collide(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h, true);
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), proxyMat);
    proxy.position.set(x, y + h / 2, z); root.add(proxy); env.occlude(proxy);
  };
  // Large surviving masses, faced with individual uneven ashlar stones.
  const blockwork = (x: number, z: number, w: number, d: number, h: number, broken: boolean): void => {
    const y = env.h(x, z);
    masonry.box(w, h * .75, d, tones[1], x, y + h * .375, z);
    const rows = Math.floor(h / .72);
    for (let row = 0; row < rows; row++) {
      const yy = y + .36 + row * .72;
      const top = row >= rows - 2;
      for (const side of [-1, 1]) {
        const count = Math.ceil(w / 1.15), unit = w / count;
        for (let col = 0; col < count; col++) {
          if (broken && top && rnd() < (row === rows - 1 ? .57 : .23)) continue;
          const px = x - w / 2 + (col + .5) * unit;
          masonry.box(unit - .035, .66, .15, tones[Math.floor(rnd() * tones.length)], px, yy, z + side * (d / 2 + .01));
        }
        const countZ = Math.ceil(d / 1.1), unitZ = d / countZ;
        for (let col = 0; col < countZ; col++) {
          if (broken && top && rnd() < (row === rows - 1 ? .58 : .23)) continue;
          masonry.box(.15, .66, unitZ - .035, tones[Math.floor(rnd() * tones.length)], x + side * (w / 2 + .01), yy, z - d / 2 + (col + .5) * unitZ);
        }
      }
    }
    // Uneven broken masonry rises above the intact core.
    for (let i = 0; i < Math.ceil(w / 1.1); i++) {
      if (rnd() < .43) continue;
      const px = x - w / 2 + (i + .5) * w / Math.ceil(w / 1.1);
      masonry.box(.85, .4 + rnd() * .45, d * .8, tones[i % tones.length], px, y + h * .78, z, { rz: (rnd() - .5) * .12 });
    }
    footprint(x, z, w, d, h * .75);
  };
  // The split gatehouse frames an unobstructed road and boss approach.
  blockwork(-11, -76, 5.8, 5.6, 10.2, true);
  blockwork(11, -76, 5.8, 5.6, 8.8, true);
  const archY = env.h(0, -76) + 4.8;
  // The once-grand arch is split open at the crown, with two surviving spans.
  const rightArch = new THREE.TorusGeometry(8.05, .65, 7, 15, 1.15);
  masonry.geo(rightArch, tones[0], 0, archY, -76, { sz: 1.35 }); rightArch.dispose();
  const leftArch = new THREE.TorusGeometry(8.05, .65, 7, 18, Math.PI - 1.62);
  masonry.geo(leftArch, tones[0], 0, archY, -76, { rz: 1.62, sz: 1.35 }); leftArch.dispose();
  for (const side of [-1, 1]) {
    masonry.box(.8, 4.8, 1.65, tones[1], side * 8.05, env.h(0, -76) + 2.4, -76);
    for (let i = 0; i < 3; i++) masonry.box(1, .17, 1.8, tones[3], side * 8.05, env.h(0, -76) + 1.2 + i * 1.3, -76);
  }
  // Broken curtain walls leave their central courtyard and approach open.
  for (const side of [-1, 1]) {
    blockwork(side * 17.5, -88, 2.4, 9, 4.6, true);
    blockwork(side * 17.5, -100, 2.4, 7, 3.7, true);
    blockwork(side * 10, -107, 4.5, 4.5, side < 0 ? 8.1 : 6.7, true);
  }
  blockwork(0, -110, 16, 3, 6.5, true);
  // Fractured buttresses, rubble and angled remnants around the outside edges.
  for (const side of [-1, 1]) {
    const ground = env.h(side * 15, -78);
    masonry.box(2, 3.5, 2.6, tones[1], side * 14.5, ground + 1.75, -77, { rz: side * .12 });
    for (let i = 0; i < 11; i++) {
      const x = side * (18.5 + rnd() * 3.2), z = -79 - rnd() * 27;
      masonry.box(.5 + rnd() * .7, .25 + rnd() * .4, .5 + rnd() * .7, tones[i % tones.length], x, env.h(x, z) + .2, z, { ry: rnd() * 3, rz: (rnd() - .5) * .35 });
    }
    // Torn banners and the last lit brazier remain from the occupied bastion.
    const by = env.h(side * 11, -76);
    accent.box(.18, 3.4, .3, env.pal.wood, side * 11, by + 5.4, -72.95);
    accent.box(1.35, 1.65, .08, env.pal.tent, side * 11, by + 4.75, -72.85);
    accent.box(.16, 1.25, .05, env.pal.brass, side * 11, by + 4.8, -72.78);
    accent.sph(.25, 0xff8d24, side * 8.5, by + 3.2, -72.7, { sy: 1.4 }, 7, 5);
    env.light(side * 8.5, by + 3.3, -72.7, 0xff8a30, 4, 12, 'fire');
    addDungeonPiece(root, 'banner_shield_brown', side * 11, by + 4.0, -72.9, 2.2);
    addDungeonPiece(root, 'wall_broken', side * 17.5, env.h(side * 17.5, -88) + 3.4, -88, 1.5, Math.PI / 2);
  }
  // Fallen arcade and remnants of rooms give the courtyard a layered, lived-in silhouette.
  for (const side of [-1, 1]) {
    for (const z of [-84, -99]) {
      const x = side * 13.7, y = env.h(x,z);
      masonry.cyl(.52,.7,3.8,8,tones[0],x,y+1.9,z);
      masonry.cyl(.85,.65,.4,8,tones[3],x,y+3.9,z);
      masonry.box(1.8,.35,1.8,tones[1],x,y+.18,z);
      accent.box(.12,1.9,.1,env.pal.brass,x,y+2,z+.6);
    }
    const x = side * 14.4, z = -94, y = env.h(x,z);
    masonry.box(1.1,2.2,3.5,tones[1],x,y+1.1,z,{rz:side*.18});
    for (let i=0;i<4;i++) {
      const xx=side*(20+i*.8), zz=-90-i*1.6;
      masonry.box(.9+ rnd()*.6,.3+rnd()*.5,1.0,tones[i%tones.length],xx,env.h(xx,zz)+.22,zz,{ry:rnd()*3,rz:(rnd()-.5)*.3});
    }
    // The remains of a watch post: a cracked wooden rack and a brazier.
    accent.box(.22,2.3,.22,env.pal.wood,side*14.7,y+1.15,-101);
    accent.box(2.2,.2,.25,env.pal.wood,side*14.7,y+1.45,-101);
    accent.cyl(.45,.3,.45,8,env.pal.brass,side*15.5,y+1,-102);
    accent.sph(.25,0xff8d24,side*15.5,y+1.5,-102,{sy:1.5},7,5);
    env.light(side*15.5,y+1.6,-102,0xff8a30,3,10,'fire');
  }
  // Broken masonry stepping stones point toward the sovereign without obstructing combat.
  for (let z=-80; z>=-101; z-=2.5) for (const side of [-1,1]) {
    const x=side*(2.2+rnd()*.7), y=env.h(x,z);
    masonry.box(1.3,.10,1.1,tones[Math.floor(rnd()*tones.length)],x,y+.08,z,{ry:(rnd()-.5)*.3});
  }
  // Gold fragments mark the long-abandoned ceremonial arch and the rear wall.
  for (let i = 0; i < 5; i++) {
    const a = .42 + i * (Math.PI - .84) / 4;
    if (a > 1.1 && a < 1.7) continue;
    accent.box(.18, .85, .16, env.pal.brass, Math.cos(a) * 8.08, archY + Math.sin(a) * 8.08, -75.05, { rz: a - Math.PI / 2 });
  }
  const body = masonry.mesh(solidMat(true)); const details = accent.mesh(solidMat(true));
  if (body) { body.name = 'bastion-weathered-masonry'; body.castShadow = true; root.add(body); }
  if (details) { details.name = 'bastion-torn-banners'; root.add(details); }
  masonry.dispose(); accent.dispose();
}
