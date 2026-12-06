// A small lived-in orchard behind Oakridge. These are real kit homes, not story-critical objects.
import * as THREE from 'three';
import { Batch, solidMat } from './Batch';
import { buildVillageHome } from './VillageHomes';
import { addVillageProp } from './VillagePropAssets';
import type { VillageEnv } from './Village';
import type { Kit } from './kits';

export const BACK_HAMLET = {
  homes: [[-11,49], [12,63]] as const,
  field: [0, 72] as const,
};

export function buildBackHamlet(env: VillageEnv, kit: Kit): void {
  const homes = BACK_HAMLET.homes;
  homes.forEach(([x,z], i) => {
    const y = env.h(x,z), w = 7, d = 6, h = 4;
    buildVillageHome(env.group, kit, x, y, z, Math.PI, w, d, h, 24 + i * 3);
    env.collide(x-w/2-.3,x+w/2+.3,z-d/2-.3,z+d/2+.3,y+h+1,true);
  });
  const details = new Batch();
  // A vegetable plot reclaimed from an abandoned caravan stop: rows, stakes and crates.
  const [fx,fz] = BACK_HAMLET.field, fy = env.h(fx,fz);
  const fieldFallback = new THREE.Group(); fieldFallback.name = 'orchard-field-fallback'; env.group.add(fieldFallback);
  const fieldDetails = new Batch();
  fieldDetails.box(9,.08,5,0x58412b,fx,fy+.07,fz);
  for (let row=0; row<3; row++) for(let n=0; n<7; n++) {
    const x=fx-3.6+n*1.2, z=fz-1.6+row*1.6, y=env.h(x,z);
    fieldDetails.box(.12,.55,.12,0x557037,x,y+.31,z);
    fieldDetails.sph(.3, n%3===0 ? 0x9aa343 : 0x5e8c42,x,y+.58,z,{sy:.65},6,4);
  }
  const fieldMesh = fieldDetails.mesh(solidMat(true)); if (fieldMesh) fieldFallback.add(fieldMesh); fieldDetails.dispose();
  const earth = addVillageProp(env.group,fieldFallback,'dirt-terrain-blob',[fx,fy-.42,fz],9,0,() => {
    for (let row=0; row<3; row++) for(let n=0; n<7; n++) {
      const x=fx-3.6+n*1.2, z=fz-1.6+row*1.6;
      addVillageProp(env.group,null,'wheat-plant',[x,env.h(x,z)+.15,z],.42,(n+row)*.4);
    }
  });
  // Match the sloping orchard rather than letting half the soil disappear underground.
  earth.rotation.z = Math.atan2(env.h(fx+4,fz)-env.h(fx-4,fz),8);
  earth.rotation.x = -Math.atan2(env.h(fx,fz+2)-env.h(fx,fz-2),4);
  for (const [x,z] of [[-5,67],[5,67],[-5,77],[5,77]]) {
    const y=env.h(x,z); details.box(.2,1.1,.2,0x73512f,x,y+.55,z);
  }
  for (const [x,z] of [[-14,45],[15,58],[6,69]]) {
    const y=env.h(x,z); details.box(.8,.8,.8,0x8d623b,x,y+.4,z,{ry:.12});
    details.box(.9,.1,.9,0x604027,x,y+.82,z);
  }
  // A sheltered water trough and an orchard bench hint at the settlers' everyday work.
  let x=5,z=55,y=env.h(x,z);
  details.box(2.4,.6,.9,0x725033,x,y+.35,z);
  details.box(2.05,.04,.65,0x6ca3a1,x,y+.67,z);
  x=-5;z=58;y=env.h(x,z);
  details.box(2.2,.22,.65,0x845a36,x,y+.55,z);
  details.box(.2,.55,.2,0x513b27,x-.8,y+.27,z); details.box(.2,.55,.2,0x513b27,x+.8,y+.27,z);
  const mesh=details.mesh(solidMat(true));
  if(mesh){mesh.name='back-hamlet-orchard-details';env.group.add(mesh);} details.dispose();
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.16,8,6),new THREE.MeshBasicMaterial({color:0xffd27d}));
  lamp.name='back-hamlet-lantern'; lamp.position.set(-7,env.h(-7,57)+1.4,57);env.group.add(lamp);
  env.light(-7,env.h(-7,57)+1.4,57,0xffc470,.8,9,'lamp');
}
