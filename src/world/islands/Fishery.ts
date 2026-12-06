import * as THREE from 'three';
import { VILLAGE_FISHING as F } from '../../data/worldLayout';
import { Batch, solidMat } from './Batch';
import type { StructPal } from './kits';

interface FisheryEnv {
  group: THREE.Group;
  h(x: number,z: number): number;
  pal: StructPal;
  collide(x0: number,x1: number,z0: number,z1: number,top: number,sight: boolean): void;
  light(x: number,y: number,z: number,color: number,intensity: number,range: number,kind: 'lamp'): void;
}

/** Small lakeside fishing hut with a shore-to-water pier. */
export function buildFishery(env: FisheryEnv): THREE.Group {
  const root = new THREE.Group(); root.name = 'village-fishing-hole'; env.group.add(root);
  const b = new Batch(); const p = env.pal, x = F.hutX, z = F.hutZ, y = env.h(x,z);
  // Fishing hut: boarded walls, pitched roof, little open door, window and tool racks.
  b.box(4.8,.4,4.1,p.stone,x,y+.2,z);
  b.box(.25,2.8,3.8,p.wood,x-2.1,y+1.8,z);
  b.box(.25,2.8,3.8,p.wood,x+2.1,y+1.8,z);
  b.box(4.4,2.8,.25,p.wood,x,y+1.8,z-1.8);
  b.box(1.25,2.8,.25,p.wood,x-1.55,y+1.8,z+1.8);
  b.box(1.25,2.8,.25,p.wood,x+1.55,y+1.8,z+1.8);
  b.box(2,.75,.25,p.wood,x,y+3.2,z+1.8);
  b.box(1.7,2.15,.1,p.obsidian,x,y+1.55,z+1.83);
  b.box(1.5,.1,.12,p.brass,x,y+2.55,z+1.9);
  b.prism(5.2,1.7,4.5,p.tent,x,y+3.15,z);
  for (let i=0;i<7;i++) b.box(.1,2.5,.09,p.brick,x-1.95+i*.64,y+1.75,z-1.94);
  b.box(.15,2.2,.18,p.brass,x-2.25,y+2,z+1.8);
  b.box(.7,.75,.12,0xf6c77a,x+1.55,y+2.25,z+1.98);
  b.box(.8,.1,.15,p.wood,x+1.55,y+2.25,z+2.06);
  b.box(.1,.8,.15,p.wood,x+1.55,y+2.25,z+2.06);
  // Weathered board siding, roof ribs, shutters and an overhanging porch.
  for (let i=0;i<8;i++) {
    const off=-1.75+i*.5;
    b.box(.12,2.6,.09,p.brick,x+off,y+1.75,z-1.96);
    b.box(.09,2.6,.12,p.brick,x-2.24,y+1.75,z+off);
    b.box(.09,2.6,.12,p.brick,x+2.24,y+1.75,z+off);
  }
  for (let i=0;i<7;i++) {
    const zz=z-1.8+i*.6;
    b.box(2.75,.09,.1,p.wood,x-1.14,y+3.96,zz,{rz:.58});
    b.box(2.75,.09,.1,p.wood,x+1.14,y+3.96,zz,{rz:-.58});
  }
  b.box(.42,.85,.16,p.tent,x+1.1,y+2.25,z+2.04,{ry:-.12});
  b.box(.42,.85,.16,p.tent,x+2,y+2.25,z+2.04,{ry:.12});
  b.box(3.6,.18,1.4,p.wood,x,y+2.85,z+2.55,{rx:.15});
  for (const dx of [-1.6,1.6]) b.box(.15,2.5,.15,p.wood,x+dx,y+1.3,z+3.1);
  b.box(1.9,.18,1.05,p.stone,x,y+.1,z+2.35);
  // Net hangs under the eaves, with floats and a line of tied knots.
  for (let i=0;i<5;i++) b.box(.035,1.1,.035,p.brass,x-2.25,y+2.1,z-.95+i*.42,{rx:.12});
  for (let i=0;i<4;i++) b.box(.035,.035,1.8,p.brass,x-2.27,y+1.65+i*.28,z-.1);
  env.collide(x-2.4,x+2.4,z-2,z+2,y+4.8,true);
  // Narrow planked jetty, with posts descending to the bank and no collision barrier.
  const level = env.h(F.dockX,F.dockZ) + .22;
  for (let i=0;i<10;i++) b.box(2.6,.18,.55,i%3===0?p.brick:p.wood,F.dockX,level,F.dockZ-i*.5);
  for(const sx of [-1,1]) for(const sz of [0,2,4]) {
    b.cyl(.1,.13,1.25,6,p.wood,F.dockX+sx*1.05,level-.5,F.dockZ-sz);
  }
  // Tackle chest, creel and spare rod by the door.
  b.box(1.2,.65,.7,p.wood,x-3.3,y+.36,z+1.1);
  b.box(1.25,.1,.75,p.brass,x-3.3,y+.73,z+1.1);
  b.cyl(.32,.45,.7,8,p.brick,x-3.15,y+.35,z-1.1);
  b.cyl(.035,.055,3.3,6,p.wood,x-2.8,y+1.6,z+.1,{rz:.28});
  b.box(.08,2.0,.08,p.brass,x-2.4,y+2.5,z+.1,{rz:.28});
  // A little warm lamp and a place to sit on the approach.
  b.box(1.8,.16,.5,p.wood,11.4,env.h(11.4,-80)+.6,-80);
  for(const dx of [-.7,.7]) b.box(.12,.6,.12,p.wood,11.4+dx,env.h(11.4,-80)+.3,-80);
  b.cyl(.08,.12,2.2,6,p.wood,x+3.2,y+1.1,z+1.5);
  b.sph(.28,0xffcc70,x+3.2,y+2.45,z+1.5,{},7,5);
  env.light(x+3.2,y+2.5,z+1.5,0xffbb68,2.4,12,'lamp');
  // A separate net-mending shed and a little boat pulled up on the far bank,
  // inspired by working lakeside shanties rather than a second generic house.
  const sx=F.shedX, sz=F.shedZ, sy=env.h(sx,sz);
  b.box(4.6,.26,4.0,p.stone,sx,sy+.13,sz);
  b.box(4.4,2.7,.24,p.wood,sx,sy+1.5,sz-1.8);
  for(const side of [-1,1]) {
    b.box(.24,2.7,3.7,p.wood,sx+side*2.1,sy+1.5,sz);
    b.box(.22,2.8,.22,p.brick,sx+side*2.1,sy+1.55,sz+1.8);
  }
  b.prism(4.9,1.25,4.5,p.tent,sx,sy+2.8,sz);
  for(let i=0;i<7;i++) b.box(.08,2.3,.1,p.brick,sx-1.85+i*.62,sy+1.5,sz-1.95);
  b.box(2.8,.18,1.1,p.wood,sx,sy+1,sz+.6);
  for(const side of [-1,1]) b.box(.12,1,.12,p.wood,sx+side*1.2,sy+.5,sz+.85);
  for(let i=0;i<6;i++) b.box(.045,1.6,.045,p.brass,sx-1.8+i*.72,sy+1.55,sz+1.93);
  for(let i=0;i<5;i++) b.box(3.6,.045,.045,p.brass,sx,sy+.9+i*.3,sz+1.94);
  for(let i=0;i<5;i++) b.sph(.08,0xf2bf71,sx-1.45+i*.7,sy+2.35,sz+1.97,{},5,4);
  b.box(.14,2.3,.18,p.wood,sx-2.7,sy+1.2,sz+1.4,{rz:.2});
  b.box(.45,.8,.12,p.wood,sx-2.95,sy+.45,sz+1.4,{rz:.2});
  env.collide(sx-2.3,sx+2.3,sz-2,sz+2,sy+4.4,true);
  // Beached skiff: a rounded keel with gunwales, seats and rope; not a walking obstacle.
  const bx=7.5, bz=-100.5, by=env.h(bx,bz);
  const hull=new THREE.SphereGeometry(1,12,8);
  b.geo(hull,p.wood,bx,by+.32,bz,{sx:1.2,sy:.38,sz:2.6,ry:.35});hull.dispose();
  for(const side of [-1,1]) b.box(.18,.18,4.6,p.brick,bx+side*.8,by+.55,bz,{ry:.35});
  for(const dz of [-.8,.7]) b.box(1.6,.1,.35,p.stone,bx,by+.64,bz+dz,{ry:.35});
  b.cyl(.035,.04,3.2,6,p.wood,bx+1.2,by+.8,bz,{rx:1.1,rz:.2});
  b.box(.6,.12,1,p.wood,bx+1.35,by+.3,bz+1.4,{ry:.35});
  for(const [xx,zz] of [[4,-95],[8,-104],[1,-104]] as const) {
    const yy=env.h(xx,zz);b.box(.6,.25,.5,p.stone,xx,yy+.12,zz,{ry:.3});
  }
  const mesh=b.mesh(solidMat(true)); if(mesh){ mesh.castShadow=true;mesh.receiveShadow=true; root.add(mesh); } b.dispose();
  // Visible float marks the interaction on the dock.
  const float = new THREE.Group(); float.name = 'fishing-spot'; float.position.set(F.dockX,level + .09,F.dockZ-1.1);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,.4,8),new THREE.MeshStandardMaterial({color:0xe85d40}));
  m.position.set(1.1,.45,-1.7);float.add(m);root.add(float);
  return float;
}
