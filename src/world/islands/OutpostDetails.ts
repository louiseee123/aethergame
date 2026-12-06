import * as THREE from 'three';
import { Batch, rng, solidMat } from './Batch';
import type { StructPal } from './kits';
interface Env { group:THREE.Group; h(x:number,z:number):number; pal:StructPal; island:number; collide(x0:number,x1:number,z0:number,z1:number,top:number,sight:boolean):void }
/** Dressed versions of the existing structures: gameplay colliders and loot remain owned by WorldEnvironment. */
export function dressOutposts(env:Env):void {
  const {pal:p}=env, b=new Batch(), rng0=rng(7144+env.island*13);
  // Artificer's ruined mill: exposed courses, floor, broken roof beams and gear housings.
  const walls:[number,number,number,number,number][]=[[-46,-68,9,4.6,1.4],[-58,-68,7,4.2,1.4],[-60,-76,1.4,5,12],[-44,-78,1.4,3.8,10]];
  for(const [x,z,w,h,d] of walls){
    const y=env.h(x,z), alongX=w>d, len=Math.max(w,d), n=Math.ceil(len/1.4);
    for(let row=0;row<Math.floor(h/.7);row++) for(let i=0;i<n;i++){
      if(row>h/.7-2 && rng0()<.32)continue;
      const off=-len/2+(i+.5)*len/n, col=new THREE.Color(p.brick).lerp(new THREE.Color(p.stone),rng0()*.28).getHex();
      for(const s of [-1,1]) if(alongX)b.box(len/n-.04,.64,.12,col,x+off,y+.35+row*.7,z+s*(d/2+.05));
      else b.box(.12,.64,len/n-.04,col,x+s*(w/2+.05),y+.35+row*.7,z+off);
    }
    b.box(w+.25,.22,d+.25,p.stone,x,y+h-.2,z);
  }
  const my=env.h(-52,-76);
  // Framing spans above the clear floor; the war chest and approach remain unobstructed.
  for(const x of [-59.1,-45.1]) b.box(.35,4.6,.35,p.wood,x,my+2.3,-73.7);
  // An open, collapsed entry awning reads as a workshop instead of an anonymous wall.
  for (const x of [-54,-50]) {
    b.box(.32,3,.32,p.wood,x,env.h(x,-65)+1.5,-65);
    b.box(.55,.35,.55,p.stone,x,env.h(x,-65)+.18,-65);
  }
  b.box(4.6,.35,.4,p.wood,-52,my+3,-65);
  for (let i=0;i<5;i++) b.box(.6,.12,3.4,p.wood,-53.7+i*.85,my+3.15,-66.5,{rx:.22,ry:(rng0()-.5)*.09});
  b.box(1.7,.9,.15,p.wood,-52,my+3.4,-64.8);
  const gearMark = new THREE.TorusGeometry(.32,.08,5,8);
  b.geo(gearMark,p.brass,-52,my+3.4,-64.68); gearMark.dispose();
  b.box(13.8,.35,.35,p.wood,-52.1,my+4.5,-73.7);
  b.box(13.5,.25,.25,p.wood,-52.1,my+4.7,-78.5,{rz:.06});
  for(const x of [-57,-54,-51,-48]) b.box(.25,.22,5.5,p.wood,x,my+4.4,-76.1,{rx:.12});
  // Distinctive mill wheel axle, rusted cogs and supply piles.
  for(const z of [-79,-75,-71]) b.box(.35,.35,2.8,p.wood,-61.5,my+1.1,z,{rz:.28});
  b.cyl(.4,.4,2.4,8,p.rust,-60.9,my+3.5,-76,{rz:Math.PI/2});
  for(let i=0;i<9;i++) b.box(.7,.1,.55,p.stone,-57+(i%3)*3,my+.05,-82+Math.floor(i/3)*1.05,{ry:rng0()*.35});
  b.box(1.3,.9,1.1,p.wood,-57.7,my+.5,-80.8,{ry:.2});
  b.box(1.4,.12,1.2,p.brass,-57.7,my+.99,-80.8,{ry:.2});
  // Aether shrine in the woods: a broken sanctuary and pilgrim path, not random poles.
  const sy=env.h(-72,-32);
  env.collide(-75.5,-68.5,-37.4,-36.4,sy+4.9,true);
  b.box(7,.35,1,p.stone,-72,sy+.18,-36.9);
  b.box(6.5,1.2,.7,p.brick,-72,sy+.8,-37);
  for(const x of [-75,-69]){
    b.box(.9,4.6,.9,p.stone,x,sy+2.3,-37);
    b.box(1.2,.3,1.2,p.brass,x,sy+4.6,-37);
  }
  b.box(5.2,.55,1.1,p.stone,-72,sy+4.6,-37);
  b.box(2.4,.18,.7,p.brass,-72,sy+4.95,-37);
  for(let i=0;i<5;i++){
    const x=-72+(rng0()-.5)*1.1,z=-25+i*-1.0;
    b.box(1.1,.1,.75,p.stone,x,env.h(x,z)+.06,z,{ry:(rng0()-.5)*.3});
  }
  for(const x of [-77,-67]){
    b.cyl(.18,.34,1.6,6,p.brick,x,env.h(x,-31)+.8,-31);
    b.sph(.22,0x8dffbd,x,env.h(x,-31)+1.8,-31,{},7,5);
  }
  // Stockade: pointed posts, bracing, banners and supply piles distinguish it from a bare box.
  for(const z of [-15,-33]) for(let i=0;i<11;i++){
    const x=40.2+i*.76,y=env.h(x,z);
    b.box(.13,2.8,.12,p.brick,x,y+1.5,z+.48);
    if(i%2===0)b.cone(.23,.55,4,p.wood,x,y+3.4,z,{ry:Math.PI/4});
  }
  for(const z of [-31,-17]){
    const y=env.h(68,z); b.box(.3,4,.3,p.brick,68,y+2,z);
    b.box(.12,1.5,1.1,p.tent,67.4,y+2.4,z);
  }
  for(const [x,z] of [[51,-17],[58,-28],[63,-20]] as const){const y=env.h(x,z);b.box(1,.8,1,p.wood,x,y+.4,z);b.box(1.05,.1,1.05,p.brass,x,y+.85,z);}
  const mesh=b.mesh(solidMat(true));if(mesh){mesh.name='outposts-architectural-details';mesh.castShadow=true;mesh.receiveShadow=true;env.group.add(mesh);}b.dispose();
}
