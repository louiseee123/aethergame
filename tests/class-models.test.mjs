import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// The class rigs use shared canvas glow textures. The geometry and animation tests need no WebGL renderer.
globalThis.document = { createElement(type) {
  assert.equal(type, 'canvas');
  return { width: 0, height: 0, getContext() { return {
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {}, set fillStyle(_value) {},
  }; } };
} };
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { CharacterRig } = await vite.ssrLoadModule('/src/world/CharacterRig.ts');
const { classDef } = await vite.ssrLoadModule('/src/data/classes.ts');
const { cloneWeapon } = await vite.ssrLoadModule('/src/data/weapons.ts');
const { DEFAULT_LOOK } = await vite.ssrLoadModule('/src/data/heroLook.ts');
const { ultFor, ULT } = await vite.ssrLoadModule('/src/world/ronin/ultBeats.ts');

function finiteRig(root) {
  root.updateMatrixWorld(true);
  root.traverse(object => {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite), object.name || object.type);
  });
}

test('class models stay attached and animate through customization, class and equipment changes', () => {
  const rig = new CharacterRig({ archetype: 'ronin', coatColor: 0x222222, trimColor: 0x888888 });
  for (const cls of ['samurai', 'marksman', 'cavalier', 'mage', 'assassin', 'celestial']) {
    const def = classDef(cls);
    rig.setHeroClass(cls, def.swatches[0], def.glow, DEFAULT_LOOK);
    const weapon = cloneWeapon(def.equip); rig.equipWeaponModel(weapon);
    const torso = rig.root.getObjectByName(`blender-${cls}-torso`);
    const emblem = rig.root.getObjectByName(`${cls}-back-emblem`);
    assert.ok(torso?.children.length && emblem, cls);
    assert.equal(torso.parent, rig.chestGroup);
    assert.equal(rig.root.getObjectByName(`${cls}-sculpted-torso`), undefined, 'no duplicate floating plates');
    rig.ronin.setBodyArmorEquipped(true); assert.equal(torso.visible, false); assert.equal(rig.ronin.torsoMesh.visible, true);
    rig.ronin.setBodyArmorEquipped(false); assert.equal(torso.visible, true); assert.equal(rig.ronin.torsoMesh.visible, false);
    rig.setLook({ ...DEFAULT_LOOK, cloak: false, helm: 1, armor: 2, eyes: 2 });
    assert.equal(emblem.parent.visible, false);
    rig.setLook({ ...DEFAULT_LOOK, cloak: true, helm: 2 });
    assert.equal(emblem.parent.visible, true);
    if (cls === 'celestial') assert.equal(rig.root.getObjectByName('celestial-wing-left').visible, true);
    for (const [speed, crouch, combat] of [[0, false, false], [1, false, false], [.3, true, false], [0, false, true]]) {
      for (let i=0; i<30; i++) rig.updateLocomotion(1/60,speed,crouch,combat,weapon.category);
      finiteRig(rig.root);
    }
    const strike = cls === 'marksman' ? 'shoot' : cls === 'mage' || cls === 'celestial' ? 'cast' : cls === 'cavalier' ? 'thrust' : 'slash';
    for (const action of ['guard', strike, 'hit', ULT[ultFor(weapon.subType,weapon.category)].action]) {
      rig.playActionAnimation(action,.8);
      for(let i=0; i<12; i++) rig.updateLocomotion(1/60,0,false,true,weapon.category);
      finiteRig(rig.root);
    }
    rig.stopActionAnimation();
  }
});

test('Celestial Radiance has its own synchronized overdrive and animated ascent', async () => {
  const { SCRIPTS } = await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const { ultPose, newUltExtras } = await vite.ssrLoadModule('/src/world/ronin/UltPoses.ts');
  const THREE = await import('three');
  assert.equal(ultFor('Light', 'magic'), 'radiance');
  assert.equal(ultFor('Staff', 'magic'), 'blast');
  assert.notEqual(SCRIPTS.radiance, SCRIPTS.blast);
  assert.deepEqual(ULT.radiance.impacts, [.52, .63, .76]);
  const makePose = () => ({ pelvisX:0,pelvisY:0,pelvisZ:0,pelvisYaw:0,pelvisRoll:0,pelvisPitch:0,chestYaw:0,chestPitch:0,chestRoll:0,headYaw:0,headPitch:0,headRoll:0,air:0,lift:0,spin:0,flip:0,tilt:0,carry:0,twoHand:0,leftOnRope:0,footL:{x:0,z:0,yaw:0,lift:0,pitch:0},footR:{x:0,z:0,yaw:0,lift:0,pitch:0},handR:new THREE.Vector3(),handL:new THREE.Vector3(),poleR:new THREE.Vector3(),poleL:new THREE.Vector3(),swordF:new THREE.Vector3(),swordUp:new THREE.Vector3() });
  const up = makePose(), down = makePose();
  ultPose('radiance', .45, up, 3, newUltExtras());
  ultPose('radiance', .99, down, 6.6, newUltExtras());
  assert.ok(up.lift > 1 && up.air > .9); assert.ok(down.lift < .1);
  assert.ok(up.handR.x < 0 && up.handL.x > 0);
  const rig = new CharacterRig({ archetype:'ronin', coatColor:0xeeeeee, trimColor:0xffcc77 });
  const def = classDef('celestial'); rig.setHeroClass('celestial', def.swatches[0], def.glow); const w=cloneWeapon(def.equip); rig.equipWeaponModel(w);
  rig.playActionAnimation('ult_radiance', ULT.radiance.dur);
  for (let i=0;i<400;i++) { rig.updateLocomotion(1/60,0,false,true,w.category); if(i%20===0) finiteRig(rig.root); }
  rig.stopActionAnimation(); finiteRig(rig.root);
});

test('Blender parts are articulated, customizable and owned by each rig across class rebuilds', () => {
  const make = () => new CharacterRig({ archetype: 'ronin', coatColor: 0x222222, trimColor: 0x888888 });
  const a = make(), b = make();
  const def = classDef('samurai');
  a.setHeroClass('samurai', def.swatches[0], def.glow, DEFAULT_LOOK);
  b.setHeroClass('samurai', def.swatches[0], def.glow, DEFAULT_LOOK);
  const pick = rig => rig.root.getObjectByName('blender-samurai-torso').children[0].geometry;
  const ga = pick(a), gb = pick(b);
  assert.notEqual(ga, gb, 'preview and world do not share disposable geometry');
  let disposedA = 0, disposedB = 0;
  ga.addEventListener('dispose', () => disposedA++); gb.addEventListener('dispose', () => disposedB++);
  const other = classDef('mage');
  a.setHeroClass('mage', other.swatches[0], other.glow);
  assert.equal(disposedA, 1); assert.equal(disposedB, 0);
  a.setHeroClass('samurai', def.swatches[0], def.glow);
  assert.notEqual(pick(a), gb);
  for (const cls of ['samurai', 'marksman', 'cavalier', 'mage', 'assassin', 'celestial']) {
    const d = classDef(cls); a.setHeroClass(cls, d.swatches[0], d.glow);
    for (const [part, parent] of [['torso', a.chestGroup], ['leftArm', a.leftArm], ['rightArm', a.rightArm], ['leftForearm', a.leftForearm], ['rightForearm', a.rightForearm], ['leftLeg', a.leftLeg], ['rightLeg', a.rightLeg], ['leftShin', a.leftShin], ['rightShin', a.rightShin], ['head', a.headGroup]]) {
      const group = a.root.getObjectByName(`blender-${cls}-${part}`);
      assert.equal(group?.parent, parent, `${cls} ${part}`);
      assert.ok(group.children.length, `${cls} ${part} geometry`);
      group.traverse(node => { if (node.isMesh) assert.ok(Array.from(node.geometry.attributes.position.array).every(Number.isFinite)); });
    }
    for (let helm=0; helm<3; helm++) {
      a.setLook({ ...DEFAULT_LOOK, helm, armor: 2, eyes: 2, cloak: false });
      for (let n=0; n<3; n++) assert.equal(a.root.getObjectByName(`blender-${cls}-head${n}`).visible, helm===n, `${cls} helm ${helm}`);
    }
    a.ronin.setHeadgearEquipped(true);
    for (let n=0; n<3; n++) assert.equal(a.root.getObjectByName(`blender-${cls}-head${n}`).visible, false);
    a.ronin.setHeadgearEquipped(false);
    a.ronin.setBodyArmorEquipped(true); assert.equal(a.root.getObjectByName(`blender-${cls}-torso`).visible, false);
    a.ronin.setBodyArmorEquipped(false); assert.equal(a.root.getObjectByName(`blender-${cls}-torso`).visible, true);
    for(let i=0;i<30;i++) a.updateLocomotion(1/60, 1, false, false, 'melee');
    finiteRig(a.root);
  }
});

test('cloaks are pinned, deform independently down their length, respond to movement and survive rebuilds', () => {
  for (const cls of ['samurai', 'marksman', 'cavalier', 'mage', 'assassin', 'celestial']) {
    const rig = new CharacterRig({ archetype:'ronin', coatColor:0x333333, trimColor:0x888888 });
    const d = classDef(cls); rig.setHeroClass(cls, d.swatches[0], d.glow, DEFAULT_LOOK);
    const cape = rig.root.getObjectByName(`${cls}-back-cloth`);
    const surface = cape.getObjectByName('flowing-cape-surface');
    assert.equal(cape.parent, rig.chestGroup);
    assert.ok(surface.material.side === 2, 'cloth is visible from either side');
    const position = surface.geometry.getAttribute('position');
    const sample = () => Array.from(position.array);
    const start = sample();
    for(let i=0;i<120;i++) rig.updateLocomotion(1/60, 0, false, false, 'melee');
    const idle = sample();
    assert.deepEqual(idle.slice(0, 19*3), start.slice(0, 19*3), `${cls} shoulder edge pinned`);
    assert.ok(idle.slice(-19*3).some((v,i) => Math.abs(v-start[start.length-19*3+i]) > .001), `${cls} hem flutters`);
    const beforePause = sample();
    rig.updateLocomotion(0, 0, false, false, 'melee');
    assert.deepEqual(sample(), beforePause, `${cls} pauses`);
    for(let i=0;i<180;i++) rig.updateLocomotion(1/60, 1, false, false, 'melee');
    const run = sample();
    const middleHemZ = (24*19+9)*3+2;
    assert.ok(run[middleHemZ] < idle[middleHemZ] - .08, `${cls} trails behind during movement`);
    assert.ok(run.every(Number.isFinite));
    rig.setLook({ ...DEFAULT_LOOK, cloak:false }); assert.equal(cape.visible, false);
    rig.setLook({ ...DEFAULT_LOOK, cloak:true }); assert.equal(cape.visible, true);
    let disposed = 0; surface.geometry.addEventListener('dispose', () => disposed++);
    const next = classDef(cls === 'mage' ? 'samurai' : 'mage');
    rig.setHeroClass(next.id, next.swatches[0], next.glow);
    assert.equal(disposed, 1, `${cls} cape geometry disposed when switching`);
  }
});

test('Blender sleeve and leg shells face outwards and reach the moving joint pivots', async () => {
  const { blenderArmor } = await vite.ssrLoadModule('/src/world/chunky/BlenderArmor.ts');
  const data = blenderArmor('mage');
  for (const [key, end] of [['leftArm:cloth', -.30], ['leftLeg:cloth', -.48], ['leftShin:cloth', -.38]]) {
    const geo = data.get(key), p = geo.attributes.position, idx = geo.index;
    assert.ok(geo && p && idx);
    let outward=0, inward=0, low=Infinity, high=-Infinity;
    for(let i=0;i<p.count;i++){low=Math.min(low,p.getY(i));high=Math.max(high,p.getY(i));}
    assert.ok(high >= .01 && low <= end, `${key} spans its joint`);
    for(let i=0;i<idx.count;i+=3){
      const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
      const ex=p.getX(b)-p.getX(a),ey=p.getY(b)-p.getY(a),ez=p.getZ(b)-p.getZ(a);
      const fx=p.getX(c)-p.getX(a),fy=p.getY(c)-p.getY(a),fz=p.getZ(c)-p.getZ(a);
      const dot=(ey*fz-ez*fy)*(p.getX(a)+p.getX(b)+p.getX(c)) + (ex*fy-ey*fx)*(p.getZ(a)+p.getZ(b)+p.getZ(c));
      if(dot>1e-8)outward++; else if(dot< -1e-8)inward++;
    }
    assert.ok(outward > inward*5, `${key} should not be inside-out`);
  }
});

test('cape stays behind the backplate and leans into a sustained turn', async () => {
  const THREE = await import('three');
  const { FlowingCape } = await vite.ssrLoadModule('/src/world/chunky/FlowingCape.ts');
  const cloth = new FlowingCape(new THREE.MeshBasicMaterial({side:THREE.DoubleSide}), {width:.6,length:1.1});
  const p = cloth.mesh.geometry.attributes.position;
  for (const row of [4, 6, 8, 10]) {
    // The cape origin is at chest z=-.205. Its middle lies beyond the back plate.
    assert.ok(-.205 + p.getZ(row * 19 + 9) < -.28, `row ${row} clears the backplate`);
  }
  for(let i=0;i<120;i++) cloth.update(1/60, 0, 0);
  const baseline = p.getX(24*19+9);
  for(let i=0;i<120;i++) cloth.update(1/60, 0, .14);
  assert.ok(p.getX(24*19+9) - baseline > .08);
  cloth.mesh.geometry.dispose(); cloth.mesh.material.dispose();
});

test('legacy shoulder guards sit on the moving shoulder joints, not the chest', () => {
  for (const [cls, name] of [['samurai', 'jointed-sode'], ['mage', 'jointed-pauldron'], ['cavalier', 'jointed-pauldron']]) {
    const rig = new CharacterRig({ archetype:'ronin', coatColor:0x222222, trimColor:0x888888 });
    const d = classDef(cls); rig.setHeroClass(cls, d.swatches[0], d.glow);
    const guards = rig.root.getObjectsByProperty('name', name);
    assert.equal(guards.length, 2);
    assert.ok(guards.some(g => g.parent === rig.leftArm));
    assert.ok(guards.some(g => g.parent === rig.rightArm));
    rig.ronin.setBodyArmorEquipped(true); assert.ok(guards.every(g => !g.visible));
    rig.ronin.setBodyArmorEquipped(false); assert.ok(guards.every(g => g.visible));
  }
});

test('reference-inspired idles keep staggered feet grounded during breathing', async () => {
  const THREE = await import('three');
  for (const cls of ['samurai','marksman','cavalier','mage','assassin','celestial']) {
    const rig = new CharacterRig({archetype:'ronin', coatColor:0x222222, trimColor:0x888888});
    const d=classDef(cls), weapon=cloneWeapon(d.equip); rig.setHeroClass(cls,d.swatches[0],d.glow); rig.equipWeaponModel(weapon);
    for (let i=0;i<150;i++) rig.updateLocomotion(1/60,0,false,false,weapon.category);
    rig.root.updateMatrixWorld(true);
    const left=rig.ronin.leftFoot.getWorldPosition(new THREE.Vector3()), right=rig.ronin.rightFoot.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(left.z-right.z)>.15, `${cls} has staggered feet`);
    assert.ok(Math.abs(left.y-right.y)<.025, `${cls} has both feet on the floor`);
    for(let i=0;i<120;i++) rig.updateLocomotion(1/60,0,false,false,weapon.category);
    rig.root.updateMatrixWorld(true);
    assert.ok(left.distanceTo(rig.ronin.leftFoot.getWorldPosition(new THREE.Vector3())) < .025, `${cls} left foot planted`);
    assert.ok(right.distanceTo(rig.ronin.rightFoot.getWorldPosition(new THREE.Vector3())) < .025, `${cls} right foot planted`);
  }
});

test('arm clearance redirects a penetrating FK pose while retaining a two-handed endpoint', async () => {
  const THREE = await import('three');
  const { armPenetration, clearArm } = await vite.ssrLoadModule('/src/world/ronin/ArmClearance.ts');
  const shoulder = new THREE.Vector3(.345,.56,0), pole = new THREE.Vector3(1,0,1);
  const upper = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), -1.1);
  const lower = new THREE.Quaternion();
  const before = armPenetration(shoulder,upper,lower,.31,.34);
  assert.ok(before > .1);
  clearArm(shoulder,.31,.34,pole,upper,lower);
  assert.ok(armPenetration(shoulder,upper,lower,.31,.34) < before * .3);
  const endpoint = (u,l) => new THREE.Vector3(0,-.31,0).applyQuaternion(u).add(shoulder)
    .add(new THREE.Vector3(0,-.34,0).applyQuaternion(u.clone().multiply(l)));
  upper.setFromAxisAngle(new THREE.Vector3(0,0,1), -1.1); lower.identity();
  const original = endpoint(upper,lower);
  clearArm(shoulder,.31,.34,pole,upper,lower,true);
  assert.ok(original.distanceTo(endpoint(upper,lower)) < .02, 'two-hand grip stays on the weapon');
});

test('animated hero arm clearance remains bounded across movement and combat', async () => {
  const THREE = await import('three');
  const { armPenetration } = await vite.ssrLoadModule('/src/world/ronin/ArmClearance.ts');
  for (const cls of ['samurai','marksman','cavalier','mage','assassin','celestial']) {
    const rig = new CharacterRig({archetype:'ronin',coatColor:0x222222,trimColor:0x888888});
    const d = classDef(cls), weapon = cloneWeapon(d.equip);
    rig.setHeroClass(cls,d.swatches[0],d.glow); rig.equipWeaponModel(weapon);
    for (const [speed,combat,action] of [[0,false,null],[1,false,null],[0,true,null],[0,true,cls==='marksman'?'shoot':cls==='mage'||cls==='celestial'?'cast':cls==='cavalier'?'thrust':'slash']]) {
      if (action) rig.playActionAnimation(action,.8);
      let total=0;
      for(let i=0;i<120;i++) {
        rig.updateLocomotion(1/60,speed,false,combat,weapon.category);
        total += armPenetration(new THREE.Vector3(-.345,.56,0),rig.rightArm.quaternion,rig.rightForearm.quaternion,.31,.30);
        total += armPenetration(new THREE.Vector3(.345,.56,0),rig.leftArm.quaternion,rig.leftForearm.quaternion,.31,.34);
      }
      assert.ok(total / 240 < .2, `${cls} ${action ?? (speed ? 'run' : combat ? 'combat' : 'idle')} clearance: ${total / 240}`);
      rig.stopActionAnimation();
    }
  }
});

test('assassin hood and paired blades replace the floating wing silhouette', async () => {
  const { blenderArmor } = await vite.ssrLoadModule('/src/world/chunky/BlenderArmor.ts');
  const def=classDef('assassin'), rig=new CharacterRig({archetype:'ronin',coatColor:def.swatches[0],trimColor:def.glow});
  rig.setHeroClass('assassin',def.swatches[0],def.glow); rig.equipWeaponModel(cloneWeapon(def.equip));
  assert.ok(rig.root.getObjectByName('offhand-weapon'));
  assert.equal(rig.root.getObjectByName('assassin-scythe-wing'),undefined);
  const parts=blenderArmor('assassin');
  for(const style of ['head0','head1','head2']) {
    const hood=parts.get(`${style}:robe`); assert.ok(hood);
    hood.computeBoundingBox();
    assert.ok(hood.boundingBox.max.x < .23 && hood.boundingBox.min.x > -.23, `${style} hugs the head`);
  }
  assert.ok(parts.get('torso:leather'));
});

test('face details wrap the head shell and remain attached through movement and actions', async () => {
  const { blenderArmor } = await vite.ssrLoadModule('/src/world/chunky/BlenderArmor.ts');
  const rings=[[-.15,.10,.10],[-.11,.145,.145],[.04,.17,.16],[.16,.15,.15],[.24,.11,.10],[.27,.025,.025]];
  function shellDepth(x,y) {
    let i=0; while(i<rings.length-2 && y>rings[i+1][0]) i++;
    const [y0,rx0,rz0]=rings[i], [y1,rx1,rz1]=rings[i+1];
    const t=Math.max(0,Math.min(1,(y-y0)/(y1-y0))), rx=rx0+(rx1-rx0)*t, rz=rz0+(rz1-rz0)*t;
    return rz*Math.sqrt(Math.max(0,1-(x/rx)**2));
  }
  for(const cls of ['samurai','marksman','cavalier','mage','assassin','celestial']) {
    const d=classDef(cls),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
    rig.setHeroClass(cls,d.swatches[0],d.glow); const weapon=cloneWeapon(d.equip);rig.equipWeaponModel(weapon);
    const head=rig.root.getObjectByName(`blender-${cls}-head`);
    assert.equal(head.parent,rig.headGroup);
    const geometry=blenderArmor(cls);
    for(const name of ['eyes',...(['marksman','assassin'].includes(cls)?['face']:[])]) {
      const p=geometry.get(`head:${name}`).attributes.position;
      for(let i=0;i<p.count;i++) {
        const offset=p.getZ(i)-shellDepth(p.getX(i),p.getY(i));
        assert.ok(offset > 0 && offset < .04, `${cls} ${name} follows the face (${offset})`);
      }
    }
    rig.playActionAnimation('hit',.6);
    for(let i=0;i<45;i++) {rig.root.position.z+=.05;rig.updateLocomotion(1/60,.55,false,false,weapon.category);}
    assert.equal(head.parent,rig.headGroup);finiteRig(head);
  }
});

test('walk and run have distinct contact, compression, recovery and flight frames', () => {
  for(const cls of ['samurai','marksman','cavalier','mage','assassin','celestial']) {
    const d=classDef(cls),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
    const weapon=cloneWeapon(d.equip);rig.setHeroClass(cls,d.swatches[0],d.glow);rig.equipWeaponModel(weapon);
    const sample = speed => {
      for(let i=0;i<180;i++){rig.root.position.z+=speed/60;rig.updateLocomotion(1/60,speed/7.4,false,false,weapon.category);}
      const a=rig.roninAnim, frames=[];
      for(const ph of [0,Math.PI/4,Math.PI/2,Math.PI*3/4,Math.PI]) {
        a.phase=ph;a.poseGait(a.pGait,{});
        const p=a.pGait;frames.push({y:p.pelvisY, lean:p.chestPitch, l:{...p.footL},r:{...p.footR},lh:p.handL.z});
      }
      return {d:a.gp.D,frames};
    };
    const walk=sample(4.2),run=sample(7.4);
    assert.ok(walk.d>.5 && run.d<.5, `${cls} walk overlaps contacts and run has flight`);
    assert.ok(walk.frames[1].y<walk.frames[0].y && walk.frames[3].y>walk.frames[2].y, `${cls} walk settles then pushes`);
    assert.ok(run.frames[1].y<run.frames[0].y && run.frames[3].y>run.frames[1].y, `${cls} run compresses and rises`);
    assert.ok(run.frames[3].l.lift>.1 && run.frames[3].r.lift>.1,`${cls} run flight`);
    assert.ok(run.frames[0].lean > walk.frames[0].lean+.1,`${cls} run leans forward`);
    assert.ok(walk.frames[0].l.z>0 && walk.frames[0].lh<walk.frames[4].lh,`${cls} opposite arm leads`);
  }
});

test('feet stay approximately planted while the hero travels during the stance sweep', async () => {
  const THREE = await import('three');
  for(const speed of [4.2,7.4]) {
    const d=classDef('samurai'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
    const weapon=cloneWeapon(d.equip);rig.setHeroClass(d.id,d.swatches[0],d.glow);rig.equipWeaponModel(weapon);
    let prev=null,drift=0,count=0;
    for(let i=0;i<480;i++) {
      rig.root.position.z+=speed/120;rig.updateLocomotion(1/120,speed/7.4,false,false,weapon.category);rig.root.updateMatrixWorld(true);
      const a=rig.roninAnim,phase=(a.phase/(Math.PI*2))%1,p=rig.ronin.leftFoot.getWorldPosition(new THREE.Vector3());
      if(i>120 && phase>.12 && phase<a.gp.D*.8) {
        if(prev && prev.phase<phase){drift+=p.distanceTo(prev.p);count++;} prev={p,phase};
      } else prev=null;
    }
    assert.ok(count>20 && drift/count<.01, `${speed}m/s planted-foot drift`);
  }
});
