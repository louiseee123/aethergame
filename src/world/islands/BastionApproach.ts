import * as THREE from 'three';
import { addDungeonPiece } from './ImportedStructure';
import { BASTION, BASTION_GUARDIANS, BASTION_ROUTES } from '../../data/worldLayout';
import { Batch, rng, solidMat } from './Batch';
import type { StructPal } from './kits';
import type { ObstacleCollider } from '../WorldEnvironment';

interface Env {
  group: THREE.Group;
  obstacles: ObstacleCollider[];
  h(x: number, z: number): number;
  pal: StructPal;
  light(x: number, y: number, z: number, color: number, intensity: number, range: number, kind: 'fire'): void;
}

/** Bastion curtain walls and a solid, removable portcullis. The enclosed rectangle prevents flanking the gate. */
export function buildBastionApproach(env: Env): { gate: THREE.Group; collider: ObstacleCollider } {
  const root = new THREE.Group(); root.name = 'bastion-outer-works'; env.group.add(root);
  const stone = new Batch(), detail = new Batch(), rnd = rng(79843);
  const wall = env.pal.obsidian, edge = env.pal.stone;
  const gy = env.h(0, BASTION.z);
  const wallSection = (x: number, z: number, w: number, d: number): void => {
    const y = env.h(x, z);
    stone.box(w, 5.3, d, wall, x, y + 2.65, z);
    stone.box(w + .3, .45, d + .3, edge, x, y + 4.9, z);
    const length = Math.max(w, d), alongX = w > d, count = Math.ceil(length / 2.2);
    for (let k = 0; k < count; k++) {
      if (k % 3 === 0) continue;
      const off = -length / 2 + (k + .5) * length / count;
      stone.box(alongX ? 1.2 : w + .1, .9, alongX ? d + .1 : 1.2, edge, x + (alongX ? off : 0), y + 5.55, z + (alongX ? 0 : off));
    }
    // Weathered face stones break up the solid silhouette without adding collision seams.
    for (let row=0; row<4; row++) {
      for (let k=0; k<count; k++) {
        const off = -length/2 + (k+.5)*length/count;
        for (const side of [-1,1]) {
          const color = new THREE.Color(edge).multiplyScalar(.7 + rnd()*.3).getHex();
          if (alongX) stone.box(length/count-.08,1.05,.1,color,x+off,y+.6+row*1.08,z+side*(d/2+.04));
          else stone.box(.1,1.05,length/count-.08,color,x+side*(w/2+.04),y+.6+row*1.08,z+off);
        }
      }
    }
    env.obstacles.push({ minX: x-w/2, maxX: x+w/2, minZ: z-d/2, maxZ: z+d/2, maxY: y+7, blocksSight: true });
  };
  const front = BASTION.entranceZ, back = BASTION.backZ, width = BASTION.halfWidth;
  wallSection(-21, front, 26, 2.4); wallSection(21, front, 26, 2.4);
  wallSection(-width, (front+back)/2, 2.4, front-back);
  wallSection(width, (front+back)/2, 2.4, front-back);
  wallSection(0, back, width*2, 2.4);
  // Entrance towers, flanking buttresses, banners and lamps add layers before the inner gatehouse.
  for (const side of [-1,1]) {
    const x = side * 10;
    stone.box(4.5, 8, 5, edge, x, gy+4, front);
    stone.box(5, .6, 5.5, wall, x, gy+7.7, front);
    stone.box(2.2, 2.4, 2.2, wall, side*29, gy+1.2, front+3);
    env.obstacles.push({ minX:x-2.25, maxX:x+2.25, minZ:front-2.5, maxZ:front+2.5, maxY:gy+8, blocksSight:true });
    detail.box(1.3, 2.4, .1, env.pal.tent, x, gy+5, front+2.6);
    detail.box(.18, 1.7, .12, env.pal.brass, x, gy+5, front+2.68);
    detail.cyl(.24,.36,.55,8,env.pal.brass, side*7.1, gy+3, front+2.3);
    detail.sph(.28,0xff8b24,side*7.1,gy+3.5,front+2.3,{sy:1.4},7,5);
    env.light(side*7.1,gy+3.6,front+2.5,0xff852e,4,14,'fire');
    // Hang heraldry on the existing solid tower face, well away from the gate.
    addDungeonPiece(root, 'banner_patternA_red', x, gy + 4.0, front + 3.05, 2.6);
    addDungeonPiece(root, 'pillar_decorated', x, gy + 8.0, front, 2.2);
  }
  // Two camps are visible from a distance and leave room for future quest / miniboss content.
  for (const g of BASTION_GUARDIANS) {
    const y = env.h(g.x,g.z);
    stone.cyl(6.1,6.5,.24,12,edge,g.x,y+.12,g.z);
    for (let i=0;i<7;i++) {
      const a=i*Math.PI*2/7, x=g.x+Math.cos(a)*7.5, z=g.z+Math.sin(a)*7.5, y0=env.h(x,z);
      detail.box(.25,2.5,.25,env.pal.wood,x,y0+1.25,z,{rz:(rnd()-.5)*.2});
      if(i%2===0) detail.box(1,1.2,.08,env.pal.tent,x,y0+1.7,z,{ry:-a});
    }
    // Abandoned weapon racks, broken barricades and supply piles ring the duel space.
    for (const side of [-1, 1]) {
      const sx=g.x+side*9, sz=g.z-4;
      detail.box(.28,2.4,.3,env.pal.wood,sx,y+1.2,sz);
      detail.box(3,.2,.24,env.pal.wood,sx,y+1.5,sz);
      for (let i=-1;i<=1;i++) {
        detail.box(.09,1.6,.1,0xaeb5b3,sx+i*.8,y+1.25,sz+.2,{rz:.15});
        detail.box(.45,.09,.12,env.pal.brass,sx+i*.8,y+.8,sz+.2);
      }
      stone.box(1.2,.8,1.1,env.pal.wood,sx,y+.4,sz-2,{ry:.2});
    }
    detail.cyl(.2,.35,2.3,7,env.pal.brass,g.x-4,y+1.15,g.z+4);
    detail.sph(.35,0xffa037,g.x-4,y+2.55,g.z+4,{sy:1.5},7,5);
    env.light(g.x-4,y+2.6,g.z+4,0xff852e,3.5,16,'fire');
  }
  // Broken flagstones trace both branching routes; the ground paint carries the path between them.
  for (const route of BASTION_ROUTES) for (let k=0;k<route.length-1;k++) {
    const [ax,az]=route[k],[bx,bz]=route[k+1], len=Math.hypot(bx-ax,bz-az), steps=Math.ceil(len/4.2);
    for(let i=0;i<steps;i++) {
      const t=(i+.5)/steps, x=ax+(bx-ax)*t+(rnd()-.5)*2, z=az+(bz-az)*t+(rnd()-.5)*2;
      stone.box(1.2+rnd()*.7,.10,.9+rnd()*.6,edge,x,env.h(x,z)+.07,z,{ry:rnd()*.6});
    }
  }
  const sm=stone.mesh(solidMat(true)), dm=detail.mesh(solidMat(true));
  if(sm){sm.name='bastion-outer-masonry';sm.castShadow=true;sm.receiveShadow=true;root.add(sm);}
  if(dm){dm.name='bastion-approach-details';dm.castShadow=true;root.add(dm);}
  stone.dispose(); detail.dispose();
  const gate = new THREE.Group(); gate.name = 'bastion-sealed-portcullis'; root.add(gate);
  const iron = new THREE.MeshStandardMaterial({color:0x31343a,metalness:.75,roughness:.4});
  const gold = new THREE.MeshStandardMaterial({color:env.pal.brass,metalness:.6,roughness:.45});
  const bar = (w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material):void=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat); mesh.position.set(x,y,z); mesh.castShadow=true;gate.add(mesh);
  };
  for(let i=-6;i<=6;i++) bar(.3,6,.35,i,gy+3,front,iron);
  for(const y of [1,3.1,5.5]) bar(13,.3,.5,0,gy+y,front,iron);
  bar(2,1.8,.6,0,gy+3.2,front+.2,gold);
  const collider: ObstacleCollider={minX:-7.75,maxX:7.75,minZ:front-1.2,maxZ:front+1.2,maxY:gy+8,blocksSight:true};
  env.obstacles.push(collider);
  return {gate,collider};
}
