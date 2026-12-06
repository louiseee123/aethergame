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

test('Celestial Justice Blast has a grounded gather and forward beam pose', async () => {
  const { SCRIPTS } = await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const { ultPose, newUltExtras } = await vite.ssrLoadModule('/src/world/ronin/UltPoses.ts');
  const THREE = await import('three');
  assert.equal(ultFor('Light', 'magic'), 'radiance');
  assert.equal(ultFor('Staff', 'magic'), 'blast');
  assert.notEqual(SCRIPTS.radiance, SCRIPTS.blast);
  assert.deepEqual(ULT.radiance.impacts, [.60, .63, .66, .69, .72, .75, .78, .81, .84]);
  assert.equal(ULT.radiance.name, 'Justice Blast'); assert.equal(ULT.radiance.dur, 14);
  const makePose = () => ({ pelvisX:0,pelvisY:0,pelvisZ:0,pelvisYaw:0,pelvisRoll:0,pelvisPitch:0,chestYaw:0,chestPitch:0,chestRoll:0,headYaw:0,headPitch:0,headRoll:0,air:0,lift:0,spin:0,flip:0,tilt:0,carry:0,twoHand:0,leftOnRope:0,footL:{x:0,z:0,yaw:0,lift:0,pitch:0},footR:{x:0,z:0,yaw:0,lift:0,pitch:0},handR:new THREE.Vector3(),handL:new THREE.Vector3(),poleR:new THREE.Vector3(),poleL:new THREE.Vector3(),swordF:new THREE.Vector3(),swordUp:new THREE.Vector3() });
  const gather = makePose(), fire = makePose();
  const extras = newUltExtras();
  ultPose('radiance', .45, gather, 6, extras);
  ultPose('radiance', .7, fire, 9.8, newUltExtras());
  assert.equal(gather.lift, 0); assert.equal(gather.air, 0); assert.equal(extras.hideWeapon, true);
  assert.ok(fire.handR.z > gather.handR.z + .3 && fire.handL.z > gather.handL.z + .3);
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
    for (const i of [38,39,40,41,42,43,44]) assert.deepEqual(idle.slice(i*3,i*3+3), start.slice(i*3,i*3+3), `${cls} shoulder edge pinned`);
    assert.ok([2,3,4,47,48].some(i => Math.abs(idle[i*3+2]-start[i*3+2]) > .001), `${cls} hem flutters`);
    assert.equal(surface.userData.sourceAsset, 'KayKit Adventurers cape CC0');
    const beforePause = sample();
    rig.updateLocomotion(0, 0, false, false, 'melee');
    assert.deepEqual(sample(), beforePause, `${cls} pauses`);
    for(let i=0;i<180;i++) rig.updateLocomotion(1/60, 1, false, false, 'melee');
    const run = sample();
    const middleHemZ = 3*3+2;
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
  for (const vertex of [6, 14, 21, 26]) {
    // The cape origin is at chest z=-.205. Its middle lies beyond the back plate.
    assert.ok(-.205 + p.getZ(vertex) < -.28, `vertex ${vertex} clears the backplate`);
  }
  for(let i=0;i<120;i++) cloth.update(1/60, 0, 0);
  const baseline = p.getX(3);
  for(let i=0;i<120;i++) cloth.update(1/60, 0, .14);
  assert.ok(p.getX(3) - baseline > .08);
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

test('expanded appearance round-trips, resets and recolours each class without leaking between rigs', async () => {
  const { sanitizeLook, TRIM_TONES, SKIN_TONES, CAPE_TONES } = await vite.ssrLoadModule('/src/data/heroLook.ts');
  const { CharacterStats } = await vite.ssrLoadModule('/src/systems/CharacterStats.ts');
  const stats = new CharacterStats();
  stats.look = { ...DEFAULT_LOOK, trim:2, skin:4, capeColor:2, capeStyle:2 };
  const loaded = new CharacterStats(); loaded.deserialize(stats.serialize());
  assert.deepEqual(loaded.look, stats.look);
  assert.deepEqual(sanitizeLook({armor:1}), {...DEFAULT_LOOK,armor:1});
  assert.equal(sanitizeLook({trim:Infinity, skin:-4, capeColor:999, capeStyle:NaN}).capeStyle, 0);
  const rig = new CharacterRig({ archetype:'ronin', coatColor:0x222222, trimColor:0x888888 });
  for (const cls of ['samurai','marksman','cavalier','mage','assassin','celestial']) {
    const def=classDef(cls); rig.setHeroClass(cls,def.swatches[0],def.glow,stats.look);
    const model=rig.ronin, cape=rig.root.getObjectByName(`${cls}-back-cloth`);
    assert.equal(model.mat.trim.color.getHex(),TRIM_TONES[2].color,cls);
    assert.equal(model.mat.face.color.getHex(),SKIN_TONES[4].color,cls);
    assert.equal(model.capeMaterial.color.getHex(),CAPE_TONES[2].color,cls);
    assert.equal(cape.scale.y,.46,cls);
    rig.setCustomization(0x773322,def.glow);
    assert.equal(model.capeMaterial.color.getHex(),CAPE_TONES[2].color,'independent dye');
    rig.setLook({...DEFAULT_LOOK});
    assert.equal(model.mat.trim.color.getHex(),model.baseCol.trim);
    assert.equal(model.mat.face.color.getHex(),model.baseCol.face);
    assert.equal(cape.scale.y,1);
    const cloth=cls==='assassin'?model.mat.robe:cls==='mage'||cls==='celestial'?model.mat.clothDark:model.mat.cloth;
    assert.equal(model.capeMaterial.color.getHex(),cloth.color.getHex());
    rig.setCustomization(0x336699,def.glow);
    assert.equal(model.capeMaterial.color.getHex(),cloth.color.getHex(),'class dye follows coat changes');
  }
});

test('Assassin has two short independently animated daggers and a dedicated voiced ultimate', async () => {
  const { SCRIPTS } = await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const { CineOverlay } = await vite.ssrLoadModule('/src/ui/CineOverlay.ts');
  const rig=new CharacterRig({archetype:'ronin',coatColor:0x222222,trimColor:0x888888});
  const def=classDef('assassin'); rig.setHeroClass('assassin',def.swatches[0],def.glow);
  const w=cloneWeapon(def.equip); rig.equipWeaponModel(w);
  assert.equal(w.id,'shade_fangs');
  assert.equal(ultFor(w.subType,w.category,'assassin'),'daggers');
  assert.equal(ultFor('Dual Blades','melee','samurai'),'flurry');
  assert.notEqual(SCRIPTS.daggers,SCRIPTS.flurry);
  assert.equal(rig.roninAnim.pairedDaggers,true);
  assert.ok(rig.muzzlePoint && rig.offhandMuzzlePoint && rig.offhandTrailBase);
  assert.notEqual(rig.offhandMuzzlePoint,rig.muzzlePoint);
  assert.ok(rig.skin.leftHand.getObjectByName('dagger-blade'));
  assert.ok(rig.weaponSocket.getObjectByName('dagger-blade'));
  assert.ok(rig.muzzlePoint.position.z < .7);
  rig.playActionAnimation('ult_daggers',ULT.daggers.dur);
  const positions=[];
  for (let i=0;i<720;i++) {
    rig.updateLocomotion(1/60,0,false,true,w.category);
    if (i%60===0) { finiteRig(rig.root); const a=rig.skin.leftHand.getWorldPosition(new (await import('three')).Vector3()); positions.push(a); }
  }
  assert.ok(positions.some(p=>p.distanceTo(positions[0])>.15),'offhand moves through cinematic');
  const calls=[], saved=CineOverlay.say; CineOverlay.say=(text)=>calls.push(text);
  try {
    const c={ sound:{ voices:{assassin:line=>calls.push(line)} } };
    for(const cue of SCRIPTS.daggers.cues(c)) if ([.025,.34,.68].includes(cue.u)) cue.fn();
    assert.deepEqual(calls,['veil','The shadows do not hide me. They carry me.','strike','Two blades. One heartbeat.','finale','Now, let the dark close in.']);
  } finally { CineOverlay.say=saved; }
  rig.equipWeaponModel(cloneWeapon(classDef('samurai').equip));
  assert.equal(rig.offhandMuzzlePoint,null);
  assert.equal(rig.roninAnim.pairedDaggers,false);
});

test('Assassin ultimate director plays all voice cues and applies every contact once, then cleans up', async () => {
  const THREE = await import('three');
  const { UltimateDirector } = await vite.ssrLoadModule('/src/systems/UltimateDirector.ts');
  const { CineOverlay } = await vite.ssrLoadModule('/src/ui/CineOverlay.ts');
  const { CineGrade } = await vite.ssrLoadModule('/src/world/CineGrade.ts');
  const { ImpactFx } = await vite.ssrLoadModule('/src/world/ImpactFrames.ts');
  const { TimeScale } = await vite.ssrLoadModule('/src/core/TimeScale.ts');
  const rig = new CharacterRig({archetype:'ronin',coatColor:0x222222,trimColor:0x888888});
  const def=classDef('assassin'); rig.setHeroClass('assassin',def.swatches[0],def.glow); const w=cloneWeapon(def.equip); rig.equipWeaponModel(w);
  const enemy=new THREE.Group(); enemy.position.z=3; enemy.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshBasicMaterial()));
  const lines=[], subtitles=[], hits=[], trails=[], errors=[], frames=[];
  const methods=['begin','flash','hit','speed','scope','end','say'];
  const originals=Object.fromEntries(methods.map(k=>[k,CineOverlay[k]]));
  const punch=CineGrade.punch, trigger=ImpactFx.trigger, oldRAF=globalThis.requestAnimationFrame, oldWarn=console.warn;
  const stop=TimeScale.hitStop, slow=TimeScale.slowMo;
  try {
    for(const k of methods) CineOverlay[k]=()=>{};
    CineOverlay.say=t=>subtitles.push(t); CineGrade.punch=()=>{}; ImpactFx.trigger=()=>{};
    TimeScale.hitStop=()=>{}; TimeScale.slowMo=()=>{}; console.warn=(...args)=>errors.push(args.join(' '));
    const camera=new THREE.PerspectiveCamera();
    const ctl={collectProps:()=>[],freeDistance:()=>Infinity,startCinematic:()=>{},endCinematic:()=>{},triggerShake:()=>{}};
    const vfx=new Proxy({ startBladeTrail:(tip,base)=>trails.push([tip,base]) },{get:(target,key)=>target[key]??(()=>{})});
    const voices={prepareAssassin:()=>{},assassin:k=>lines.push(k),stop:()=>{}};
    const sound=new Proxy({voices},{get:(target,key)=>target[key]??(()=>{})});
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{rig.actionPoseTimer-=.25;cb(performance.now()); if(rig.actionProgress >= 0) frames.push({u:rig.actionProgress, visible:rig.root.visible, z:rig.root.position.z, yaw:rig.root.rotation.y, foeYaw:enemy.rotation.y});});
    const director=new UltimateDirector(camera,ctl,vfx,sound);
    director.fx=new Proxy({}, {get:()=>()=>{}});
    const home=rig.root.position.clone(), enemyHome=enemy.position.clone();
    await director.play({player:{root:rig.root,human:rig,beast:null,home},enemy:{root:enemy,human:null,beast:null,home:enemyHome},weapon:w,color:0xa78bfa,lethal:false,onHit:(i,n)=>hits.push([i,n])});
    assert.deepEqual(lines,['veil','strike','finale']); assert.equal(subtitles.length,3);
    assert.deepEqual(hits,[[0,2],[1,2]]);
    const middle = frames.find(x=>x.u>.40 && x.u<.45);
    assert.equal(middle.visible,false, 'the hero really vanishes');
    assert.ok(Math.abs(middle.foeYaw-Math.PI)>.05,'the enemy searches');
    const reveal = frames.find(x=>x.u>.69 && x.u<.72);
    assert.equal(reveal.visible,true); assert.ok(reveal.z>enemyHome.z,'hero appears behind the foe');
    assert.ok(Math.abs(reveal.yaw-Math.PI)<.001,'hero faces the enemy back');
    assert.equal(rig.root.visible,true, 'visibility is restored');
    assert.equal(trails.length,2); assert.equal(trails[1][0],rig.offhandMuzzlePoint);
    assert.deepEqual(errors,[]); assert.equal(director.active,false);
    assert.ok(rig.root.position.distanceTo(home)<1e-6 && enemy.position.distanceTo(enemyHome)<1e-6);
    // A tab pause/aborted animation while invisible must not strand the hero or lose damage.
    const interruptedHits=[]; let hiddenSeen=false;
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{
      if (hiddenSeen) rig.actionPoseTimer=0; else rig.actionPoseTimer-=.25;
      cb(performance.now());
      if (!rig.root.visible) hiddenSeen=true;
    });
    await director.play({player:{root:rig.root,human:rig,beast:null,home},enemy:{root:enemy,human:null,beast:null,home:enemyHome},weapon:w,color:0xa78bfa,lethal:false,onHit:(i,n)=>interruptedHits.push([i,n])});
    assert.equal(hiddenSeen,true); assert.equal(rig.root.visible,true);
    assert.deepEqual(interruptedHits,[[0,2],[1,2]]); assert.equal(director.active,false);
  } finally {
    Object.assign(CineOverlay,originals); CineGrade.punch=punch; ImpactFx.trigger=trigger;
    TimeScale.hitStop=stop; TimeScale.slowMo=slow; globalThis.requestAnimationFrame=oldRAF; console.warn=oldWarn;
  }
});

test('dagger attacks close to melee range with both weapons attached and no projectile', async () => {
  const THREE = await import('three');
  const { CombatChoreography } = await vite.ssrLoadModule('/src/systems/CombatChoreography.ts');
  const { TimeScale } = await vite.ssrLoadModule('/src/core/TimeScale.ts');
  const { ImpactFx } = await vite.ssrLoadModule('/src/world/ImpactFrames.ts');
  const rig=new CharacterRig({archetype:'ronin',coatColor:0x222222,trimColor:0x888888});
  const def=classDef('assassin');rig.setHeroClass('assassin',def.swatches[0],def.glow);
  const w=cloneWeapon(def.equip);rig.equipWeaponModel(w);
  const effects=[], sounds=[]; const vfx=new Proxy({}, {get:(_,k)=>(...args)=>effects.push([k,...args])});
  const sound=new Proxy({}, {get:(_,k)=>(...args)=>sounds.push([k,...args])});
  const choreo=new CombatChoreography(vfx,sound), oldRAF=globalThis.requestAnimationFrame;
  const oldStop=TimeScale.hitStop, oldFx=ImpactFx.trigger;
  try {
    TimeScale.hitStop=()=>{}; ImpactFx.trigger=()=>{};
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{rig.actionPoseTimer-=.016;cb(performance.now());});
    for(const dist of [4,7,10]) {
      const foe=new THREE.Group();foe.position.z=dist;
      const attacker={root:rig.root,human:rig,beast:null,home:new THREE.Vector3()};
      const target={root:foe,human:null,beast:null,home:foe.position.clone(),radius:.4};
      let range=Infinity, count=0;
      await choreo.attack(attacker,target,'slash',{connects:true,reaction:'hit',crit:false,heavy:false,color:0xaa88ff,onImpact:()=>{range=rig.root.position.distanceTo(target.home);count++;}});
      assert.equal(count,1); assert.ok(range<=1.0,`close strike at distance ${dist}: ${range}`);
      assert.ok(rig.weaponSocket.getObjectByName('dagger-blade'));
      assert.ok(rig.skin.leftHand.getObjectByName('dagger-blade'));
    }
    assert.ok(!effects.some(e=>e[0]==='spawnMuzzleFlashAndTracer'),'daggers never fire a projectile');
    assert.ok(effects.filter(e=>e[0]==='startBladeTrail').length>=6,'both hands trail');
  } finally { globalThis.requestAnimationFrame=oldRAF;TimeScale.hitStop=oldStop;ImpactFx.trigger=oldFx; }
});

test('blade trails break on teleports instead of drawing a projectile across the arena', async () => {
  const THREE=await import('three');
  const { CombatVFX }=await vite.ssrLoadModule('/src/world/CombatVFX.ts');
  const vfx=new CombatVFX(new THREE.Scene()), tip=new THREE.Object3D(), base=new THREE.Object3D();
  vfx.startBladeTrail(tip,base,0xaa77ff,1);
  vfx.update(.016); tip.position.x=.2;vfx.update(.016);
  assert.equal(vfx.trails[0].samples.length,4);
  tip.position.x=8;base.position.x=8;vfx.update(.016);
  assert.equal(vfx.trails[0].samples.length,2);
  vfx.update(2); vfx.update(.3);
  assert.equal(vfx.trails.length,0);
});

test('player controller preserves the staged root through a combat render frame', async () => {
  const THREE=await import('three');
  const {PlayerController}=await vite.ssrLoadModule('/src/systems/PlayerController.ts');
  const root=new THREE.Group();root.position.set(1,2,3);root.rotation.y=2;
  const actor={dodgeCooldown:0,landingTimer:0,isCrouching:false,skyfall:false,controlsEnabled:false,
    stamina:20,maxStamina:100,position:new THREE.Vector3(10,0,10),mountSaddleOffset:0,facingYaw:0,
    rig:{root,updateLocomotion(){}},fall(){},equippedCategory:'melee',isMounted:false};
  PlayerController.prototype.update.call(actor,1/60,0,true);
  assert.deepEqual(root.position.toArray(),[1,2,3]); assert.equal(root.rotation.y,2);
  PlayerController.prototype.update.call(actor,1/60,0,false);
  assert.deepEqual(root.position.toArray(),[10,0,10]); assert.equal(root.rotation.y,0);
});

test('shadow-step searches, reappears behind scaled foes, and restores interrupted poses', async () => {
  const THREE=await import('three');
  const { SCRIPTS }=await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  for (const radius of [.5,3]) {
    const hero=new THREE.Group(), foe=new THREE.Group(), spoken=[];
    const human={currentAction:'none',playActionAnimation(a){this.currentAction=a;},stopActionAnimation(){this.currentAction='none';}};
    const c={st:{},hero:{root:hero},foe:{root:foe,human,beast:null},H:new THREE.Vector3(),E:new THREE.Vector3(0,0,5),f:new THREE.Vector3(0,0,1),foeR:radius,
      setHeroYaw:y=>hero.rotation.y=y, placeHeroSafe:(pos,y)=>{hero.position.copy(pos);hero.rotation.y=y;},
      sound:{voices:{stop:()=>spoken.push('stop')}}, vfx:{},color:0xaa77ff};
    SCRIPTS.daggers.tick(c,.1,0);
    SCRIPTS.daggers.tick(c,.4,0);assert.equal(hero.visible,false);assert.ok(Math.abs(foe.rotation.y-Math.PI)>.05);
    SCRIPTS.daggers.cues(c).find(cue=>cue.u===.32).fn();assert.equal(human.currentAction,'search');
    SCRIPTS.daggers.tick(c,.68,0);assert.equal(hero.visible,true);assert.equal(hero.position.z,5+radius+.65);
    assert.equal(hero.rotation.y,Math.PI);assert.equal(human.currentAction,'none');
    SCRIPTS.daggers.tick(c,.92,0);assert.equal(hero.visible,false);
    SCRIPTS.daggers.end(c);assert.equal(hero.visible,true);assert.deepEqual(spoken,['stop']);
  }
});


test('Celestial wings are matte layered surfaces with idle and walking beats and owned geometry', () => {
  const def=classDef('celestial'), rig=new CharacterRig({archetype:'ronin',coatColor:def.swatches[0],trimColor:def.glow});
  rig.setHeroClass('celestial',def.swatches[0],def.glow);
  const wing=rig.root.getObjectByName('celestial-wing-left'), tip=wing.getObjectByName('celestial-wing-tip');
  const primary=wing.getObjectByName('celestial-primary-feathers');
  assert.ok(tip && primary && wing.getObjectByName('celestial-secondary-feathers') && wing.getObjectByName('celestial-covert-feathers'));
  assert.equal(primary.material.metalness,0); assert.ok(primary.material.roughness>.8);
  const geometry=primary.geometry, before=geometry.attributes.position.array.slice();
  let disposed=0; geometry.addEventListener('dispose',()=>disposed++);
  const sample=(speed)=>{const angles=[]; for(let i=0;i<500;i++){rig.updateLocomotion(.02,speed,false,false,'magic');angles.push(wing.rotation.y);} return Math.max(...angles)-Math.min(...angles)};
  assert.ok(sample(0)>.06,'folded wings still flutter at idle'); assert.ok(sample(.5)>.08,'folded wings flutter while walking');
  assert.ok(before.some((v,i)=>Math.abs(v-geometry.attributes.position.array[i])>1e-4),'feathers flex');
  rig.setHeroClass('samurai',classDef('samurai').swatches[0],classDef('samurai').glow);
  assert.equal(disposed,1,'wing geometry disposed on rebuild');
});

test('Justice Blast cues the selected voice, hand charge, beam and nine contacts once', async () => {
  const THREE=await import('three');
  const {UltimateDirector}=await vite.ssrLoadModule('/src/systems/UltimateDirector.ts');
  const {CineOverlay}=await vite.ssrLoadModule('/src/ui/CineOverlay.ts');
  const {CineGrade}=await vite.ssrLoadModule('/src/world/CineGrade.ts');
  const {ImpactFx}=await vite.ssrLoadModule('/src/world/ImpactFrames.ts');
  const {TimeScale}=await vite.ssrLoadModule('/src/core/TimeScale.ts');
  const d=classDef('celestial'), rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('celestial',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const foe=new THREE.Group();foe.position.z=5;foe.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshBasicMaterial()));
  const lines=[],hits=[],fx=[],errors=[]; let stops=0,prepare=0;
  const names=['begin','flash','hit','speed','scope','end','say'];const old=Object.fromEntries(names.map(k=>[k,CineOverlay[k]]));
  const punch=CineGrade.punch,trigger=ImpactFx.trigger,raf=globalThis.requestAnimationFrame,warn=console.warn,stop=TimeScale.hitStop,slow=TimeScale.slowMo;
  try {
    for(const k of names) CineOverlay[k]=()=>{};CineGrade.punch=()=>{};ImpactFx.trigger=()=>{};TimeScale.hitStop=()=>{};TimeScale.slowMo=()=>{};console.warn=(...v)=>errors.push(v.join(' '));
    const ctl={collectProps:()=>[],freeDistance:()=>Infinity,startCinematic:()=>{},endCinematic:()=>{},triggerShake:()=>{}};
    const vfx=new Proxy({}, {get:()=>()=>{}}),voices={prepareJustice:()=>prepare++,justice:k=>lines.push(k),stop:()=>stops++};
    const sound=new Proxy({voices},{get:(t,k)=>t[k]??(()=>{})});
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{rig.actionPoseTimer-=.14;rig.updateLocomotion(.001,0,false,true,w.category);cb(performance.now());});
    const director=new UltimateDirector(new THREE.PerspectiveCamera(),ctl,vfx,sound);
    director.fx=new Proxy({}, {get:(_,key)=>(...args)=>fx.push([key,...args])});
    const home=rig.root.position.clone(),enemyHome=foe.position.clone();
    await director.play({player:{root:rig.root,human:rig,beast:null,home},enemy:{root:foe,human:null,beast:null,home:enemyHome},weapon:w,color:0xffd36b,lethal:false,onHit:(i,n)=>hits.push([i,n])});
    assert.equal(prepare,1);assert.deepEqual(lines,['charge','fire','end']);assert.ok(stops>=1);
    assert.deepEqual(hits,Array.from({length:9},(_,i)=>[i,9]));assert.equal(fx.filter(x=>x[0]==='justiceBeam').length,1);
    assert.equal(fx.filter(x=>x[0]==='chargeGlow').length,1);
    const beam=fx.find(x=>x[0]==='justiceBeam');assert.ok(beam[1].z<beam[2].z && beam[2].z>enemyHome.z+25, 'beam continues beyond the enemy');
    assert.equal(director.active,false);assert.ok(rig.root.position.distanceTo(home)<1e-6);assert.deepEqual(errors,[]);
  } finally {Object.assign(CineOverlay,old);CineGrade.punch=punch;ImpactFx.trigger=trigger;globalThis.requestAnimationFrame=raf;console.warn=warn;TimeScale.hitStop=stop;TimeScale.slowMo=slow;}
});


test('Celestial uses its own palm and radiant volley choreography, not mage casts', async () => {
  const { CombatChoreography }=await vite.ssrLoadModule('/src/systems/CombatChoreography.ts');
  const d=classDef('celestial'), rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('celestial',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const c={root:rig.root,human:rig,beast:null,home:rig.root.position.clone()},ch=new CombatChoreography({},{});
  assert.equal(ch.chooseStrike(c,w,undefined,0),'light_palm');assert.equal(ch.chooseStrike(c,w,undefined,1),'light_palm_left');
  assert.equal(ch.chooseStrike(c,w,{animationType:'rapid_shoot'},0),'light_volley');
  assert.equal(ch.chooseStrike(c,w,{animationType:'fan_fire'},0),'light_nova');
  assert.equal(ch.impactCount(c,'light_volley'),3);assert.equal(ch.impactCount(c,'light_nova'),6);
  for(const action of ['light_palm','light_palm_left','light_volley','light_nova']) {
    rig.playActionAnimation(action,1);for(let i=0;i<55;i++){rig.updateLocomotion(1/60,0,false,true,w.category);if(i%10===0)finiteRig(rig.root);}rig.stopActionAnimation();
  }
});

test('Celestial wings stay folded outside attacks and open both hinges for attacks and ultimates', async () => {
  const THREE=await import('three');const d=classDef('celestial'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('celestial',d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));
  const left=rig.root.getObjectByName('celestial-wing-left'),right=rig.root.getObjectByName('celestial-wing-right'),tip=left.getObjectByName('celestial-wing-tip');
  const bounds=()=>{rig.root.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(left).union(new THREE.Box3().setFromObject(right));return box.max.x-box.min.x;};
  for(let i=0;i<180;i++)rig.updateLocomotion(1/60,0,false,false,'magic');const idle=bounds();
  assert.ok(Math.abs(left.rotation.y)>.8 && Math.abs(tip.rotation.y)>.7,'both joints start folded');
  for(let i=0;i<180;i++)rig.updateLocomotion(1/60,0,false,true,'magic');const combat=bounds();
  assert.ok(Math.abs(combat-idle)<.35,`idle and battle remain similarly folded: ${idle}, ${combat}`);
  for(let i=0;i<180;i++)rig.updateLocomotion(1/60,.5,false,false,'magic');assert.ok(bounds()<idle*1.25,'walking stays folded');
  rig.playActionAnimation('light_palm',1.4);for(let i=0;i<39;i++)rig.updateLocomotion(1/60,0,false,true,'magic');
  const attack=bounds();assert.ok(attack>combat*1.1,`attack spreads wings: ${attack} vs ${combat}`);
  const attackTip=Math.abs(tip.rotation.y);assert.ok(attackTip<.7,'outer hinge opens for attack');
  rig.stopActionAnimation();for(let i=0;i<60;i++)rig.updateLocomotion(1/60,0,false,true,'magic');assert.ok(bounds()<attack*.9,'interrupted attack folds back');
  rig.playActionAnimation('ult_radiance',14);for(let i=0;i<260;i++)rig.updateLocomotion(1/60,0,false,true,'magic');
  const ultimate=bounds();assert.ok(ultimate>attack*1.1,`ultimate spreads widest: ${ultimate} vs ${attack}`);
  rig.stopActionAnimation();for(let i=0;i<90;i++)rig.updateLocomotion(1/60,0,false,true,'magic');assert.ok(bounds()<ultimate*.75,'folds after ultimate');
});


test('ultimate damage pulses preserve the total, finish lethal targets last, and reconcile interruptions', async () => {
  const {ultimateDamageSlice:slice}=await vite.ssrLoadModule('/src/systems/ultimateDamage.ts');
  for(const [total, initial, lethal] of [[101,250,false],[101,25,true],[29,1,true]]) {
    let applied=0,hp=initial, count=9;
    for(let i=0;i<count;i++) {
      const part=slice(total,applied,hp,lethal,i,count,true);applied+=part;hp=Math.max(0,hp-part);
      if(lethal && i<count-1) assert.ok(hp>=1,'target survives until last pulse');
    }
    assert.equal(applied,total);assert.equal(hp,Math.max(0,initial-total));
    assert.equal(slice(total,applied,hp,lethal,0,1,true),0,'finish cannot double-apply');
  }
  const partial=slice(100,0,200,false,2,9,true);assert.equal(partial,33);
  assert.equal(slice(100,partial,167,false,0,1,true),67,'interrupted film reconciles remainder');
  assert.equal(slice(100,0,200,false,0,2,false),0,'other ultimate damage still lands at last contact');
  assert.equal(slice(100,0,200,false,1,2,false),100);
});


test('Celestial volley launches from alternating hands and preserves hit and miss callbacks', async () => {
  const THREE=await import('three');const {CombatChoreography}=await vite.ssrLoadModule('/src/systems/CombatChoreography.ts');
  const {TimeScale}=await vite.ssrLoadModule('/src/core/TimeScale.ts');const {ImpactFx}=await vite.ssrLoadModule('/src/world/ImpactFrames.ts');
  const d=classDef('celestial'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass('celestial',d.swatches[0],d.glow);
  const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);const root=new THREE.Group();root.position.z=5;
  const attacker={root:rig.root,human:rig,beast:null,home:rig.root.position.clone()},target={root,human:null,beast:null,home:root.position.clone()};
  const calls=[],hands=[],hits=[];const vfx=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});const sound=new Proxy({}, {get:()=>()=>{}});
  const oldHand=rig.handWorld.bind(rig);rig.handWorld=(out,side)=>{hands.push(side);return oldHand(out,side)};
  const raf=globalThis.requestAnimationFrame,stop=TimeScale.hitStop,trigger=ImpactFx.trigger;
  try {
    TimeScale.hitStop=()=>{};ImpactFx.trigger=()=>{};
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{rig.updateLocomotion(.03,0,false,true,w.category);cb(performance.now());});
    const choreo=new CombatChoreography(vfx,sound);
    await choreo.attack(attacker,target,'light_volley',{onImpact:(i,n)=>hits.push([i,n]),connects:true,reaction:'hit',crit:false,heavy:false,color:0xffd36b});
    assert.deepEqual(hands,['right','left','right']);assert.deepEqual(hits,[[0,3],[1,3],[2,3]]);
    assert.equal(calls.filter(c=>c[0]==='spawnCelestialLance').length,3);
    assert.equal(calls.filter(c=>c[0]==='spawnMuzzleFlashAndTracer').length,0);
    calls.length=0;hits.length=0;
    await choreo.attack(attacker,target,'light_palm',{onImpact:(i,n)=>hits.push([i,n]),connects:false,reaction:'hit',crit:false,heavy:false,color:0xffd36b});
    assert.deepEqual(hits,[[0,1]]);assert.equal(calls.filter(c=>c[0]==='spawnImpactPop').length,0);
  } finally {globalThis.requestAnimationFrame=raf;TimeScale.hitStop=stop;ImpactFx.trigger=trigger;}
});

test('Celestial hands track the forearms during idle, walking and running, then face forward for casting', async () => {
  const THREE = await import('three');
  const d=classDef('celestial'), rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('celestial',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const right=rig.root.getObjectByName('casting-open-hand-right'), left=rig.skin.leftHand;
  const wristAxes=()=>{
    const l=new THREE.Vector3(0,0,-1).applyQuaternion(left.quaternion);
    const r=new THREE.Vector3(0,0,-1).applyQuaternion(right.quaternion).applyQuaternion(rig.weaponSocket.quaternion);
    return {l,r};
  };
  for(const [speed,combat] of [[0,false],[0,true],[.57,false],[1,false]]) {
    for(let i=0;i<240;i++) {
      rig.root.position.z+=speed*7.4/60;rig.updateLocomotion(1/60,speed,false,combat,w.category);
      const {l,r}=wristAxes();
      assert.ok(l.dot(new THREE.Vector3(0,-1,0))>.98,`left wrist follows forearm at ${speed}`);
      assert.ok(r.dot(new THREE.Vector3(0,-1,0))>.98,`right wrist is independent of socket spring at ${speed}`);
    }
  }
  // The authored hands counter-swing, instead of the old one-sided sword carry.
  const anim=rig.roninAnim; anim.phase=0;anim.poseGait(anim.pGait,{});
  const a={l:anim.pGait.handL.z,r:anim.pGait.handR.z};anim.phase=Math.PI;anim.poseGait(anim.pGait,{});
  assert.ok(a.l<anim.pGait.handL.z && a.r>anim.pGait.handR.z,'arms swing in opposition');
  for(let i=0;i<120;i++)rig.updateLocomotion(1/60,0,false,true,w.category);
  rig.playActionAnimation('light_volley',1.4);
  for(let i=0;i<35;i++)rig.updateLocomotion(1/60,0,false,true,w.category);
  const lq=rig.leftArm.quaternion.clone().multiply(rig.leftForearm.quaternion).multiply(left.quaternion);
  const rq=rig.rightArm.quaternion.clone().multiply(rig.rightForearm.quaternion).multiply(rig.weaponSocket.quaternion).multiply(right.quaternion);
  assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(lq).z>.97,'left palm faces target');
  assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(rq).z>.97,'right palm faces target');
  rig.stopActionAnimation();for(let i=0;i<25;i++)rig.updateLocomotion(1/60,0,false,true,w.category);
  const {l,r}=wristAxes();assert.ok(l.y<-.98 && r.y<-.98,'both return to relaxed wrists after interruption');
});

test('Cavalier spear uses forward two-hand thrusts and a separate ultimate', async () => {
  const THREE=await import('three');
  const {CombatChoreography}=await vite.ssrLoadModule('/src/systems/CombatChoreography.ts');
  const {ultPose,newUltExtras}=await vite.ssrLoadModule('/src/world/ronin/UltPoses.ts');
  const d=classDef('cavalier'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('cavalier',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  assert.equal(w.subType,'Spear');assert.equal(ultFor('Spear','melee','cavalier'),'horizon');
  assert.equal(ultFor('Spear','melee','samurai'),'whirl');assert.equal(ultFor('Halberd','melee','cavalier'),'whirl');
  const ch=new CombatChoreography({},{}),c={root:rig.root,human:rig,beast:null,home:rig.root.position.clone()};
  for(const type of ['spin_slash','thrust','slash','heavy_slash','jump_slash']) assert.match(ch.chooseStrike(c,w,{animationType:type},0),/^spear_/);
  assert.equal(ch.chooseStrike(c,w,{animationType:'spin_slash'},0),'spear_flurry');
  assert.equal(ch.impactCount(c,'spear_flurry'),3);
  for(const combat of [false,true]) { for(let i=0;i<150;i++)rig.updateLocomotion(1/60,0,false,combat,w.category);finiteRig(rig.root); }
  for(const action of ['spear_jab','spear_heavy','spear_flurry','ult_horizon']) {
    rig.playActionAnimation(action,2);for(let i=0;i<110;i++){rig.updateLocomotion(1/60,0,false,true,w.category);if(i%20===0)finiteRig(rig.root);}rig.stopActionAnimation();
  }
  const pose=()=>({pelvisX:0,pelvisY:0,pelvisZ:0,pelvisYaw:0,pelvisRoll:0,pelvisPitch:0,chestYaw:0,chestPitch:0,chestRoll:0,headYaw:0,headPitch:0,headRoll:0,air:0,lift:0,spin:0,flip:0,tilt:0,carry:0,twoHand:0,shaft:0,leftOnRope:0,footL:{},footR:{},handR:new THREE.Vector3(),handL:new THREE.Vector3(),poleR:new THREE.Vector3(),poleL:new THREE.Vector3(),swordF:new THREE.Vector3(),swordUp:new THREE.Vector3()});
  const at=pose(),x=newUltExtras();ultPose('horizon',.45,at,1,x);assert.equal(x.hideWeapon,true);assert.equal(at.twoHand,1);assert.equal(at.shaft,1);assert.ok(at.swordF.z>.8);assert.equal(at.spin,0);
  ultPose('horizon',.64,at,1,x);assert.equal(x.hideWeapon,false);assert.ok(at.handL.distanceTo(at.handR)>.39);
  assert.deepEqual(ULT.horizon.impacts,[.64,.69,.74,.79,.84]);
});

test('Horizon Spear flies, blinks behind the foe, catches and cleans up on interruption', async () => {
  const THREE=await import('three');const {SCRIPTS}=await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const d=classDef('cavalier'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass('cavalier',d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));
  const scene=new THREE.Group();scene.add(rig.root);const H=new THREE.Vector3(),E=new THREE.Vector3(0,0,5),f=new THREE.Vector3(0,0,1);
  const c={hero:rig,H,E,f,foeR:.5,st:{},sound:{voices:{stop(){}}},placeHeroSafe:(p,y)=>{rig.root.position.copy(p);rig.root.rotation.y=y},setHeroYaw:y=>rig.root.rotation.y=y};
  const script=SCRIPTS.horizon;script.tick(c,.30,0);const spear=c.st.horizonSpear;assert.ok(spear);assert.equal(spear.visible,false);
  script.tick(c,.38,0);assert.equal(spear.visible,true);const start=spear.position.clone();
  script.tick(c,.46,0);assert.equal(rig.root.visible,false);assert.ok(spear.position.distanceTo(start)>.5);
  script.tick(c,.53,0);assert.equal(rig.root.visible,true);assert.ok(rig.root.position.z>E.z);assert.ok(Math.abs(rig.root.rotation.y-Math.PI)<1e-6);
  script.tick(c,.57,0);assert.equal(spear.visible,false);
  script.end(c);assert.equal(spear.parent,null);assert.equal(rig.root.visible,true);assert.equal(rig.weaponModel.visible,true);
  const c2={...c,st:{}};script.tick(c2,.30,0);script.tick(c2,.46,0);const interrupted=c2.st.horizonSpear;script.end(c2);assert.equal(interrupted.parent,null);assert.equal(rig.root.visible,true);assert.equal(rig.weaponModel.visible,true);
});

test('Horizon Spear director fires the voiced sequence and five contacts exactly once', async () => {
  const THREE=await import('three');const {UltimateDirector}=await vite.ssrLoadModule('/src/systems/UltimateDirector.ts');
  const {CineOverlay}=await vite.ssrLoadModule('/src/ui/CineOverlay.ts');const {CineGrade}=await vite.ssrLoadModule('/src/world/CineGrade.ts');
  const {ImpactFx}=await vite.ssrLoadModule('/src/world/ImpactFrames.ts');const {TimeScale}=await vite.ssrLoadModule('/src/core/TimeScale.ts');
  const d=classDef('cavalier'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass('cavalier',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const scene=new THREE.Group();scene.add(rig.root);const foe=new THREE.Group();foe.position.z=5;foe.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshBasicMaterial()));scene.add(foe);
  const names=['begin','flash','hit','speed','scope','end','say'], old=Object.fromEntries(names.map(k=>[k,CineOverlay[k]]));
  const punch=CineGrade.punch,trigger=ImpactFx.trigger,raf=globalThis.requestAnimationFrame,warn=console.warn,stop=TimeScale.hitStop,slow=TimeScale.slowMo;
  const lines=[],hits=[],errors=[];let prepare=0, sawFlight=false,sawBlink=false,sawRear=false;
  try {
    for(const k of names)CineOverlay[k]=()=>{};CineGrade.punch=()=>{};ImpactFx.trigger=()=>{};TimeScale.hitStop=()=>{};TimeScale.slowMo=()=>{};console.warn=(...v)=>errors.push(v.join(' '));
    const ctl={collectProps:()=>[],freeDistance:()=>Infinity,startCinematic:()=>{},endCinematic:()=>{},triggerShake:()=>{}};
    const vfx=new Proxy({}, {get:()=>()=>{}}), voices={prepareCavalier:()=>prepare++,cavalier:k=>lines.push(k),stop:()=>{}};
    const sound=new Proxy({voices},{get:(t,k)=>t[k]??(()=>{})});
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{rig.actionPoseTimer-=.10;rig.updateLocomotion(.001,0,false,true,w.category);sawFlight ||= scene.children.some(x=>x!==rig.root&&x!==foe&&x.visible);sawBlink ||= !rig.root.visible;sawRear ||= rig.root.visible&&rig.root.position.z>5;cb(performance.now());});
    const director=new UltimateDirector(new THREE.PerspectiveCamera(),ctl,vfx,sound);director.fx=new Proxy({}, {get:()=>()=>{}});
    const home=rig.root.position.clone(),enemyHome=foe.position.clone();
    await director.play({player:{root:rig.root,human:rig,beast:null,home},enemy:{root:foe,human:null,beast:null,home:enemyHome},weapon:w,color:0xffd36b,lethal:false,onHit:(i,n)=>hits.push([i,n])});
    assert.equal(prepare,1);assert.deepEqual(lines,['throw','reveal','flurry']);assert.deepEqual(hits,Array.from({length:5},(_,i)=>[i,5]));
    assert.ok(sawFlight&&sawBlink&&sawRear);assert.equal(scene.children.length,2);assert.equal(rig.root.visible,true);assert.equal(rig.weaponModel.visible,true);assert.ok(rig.root.position.distanceTo(home)<1e-6);assert.deepEqual(errors,[]);
  } finally {Object.assign(CineOverlay,old);CineGrade.punch=punch;ImpactFx.trigger=trigger;globalThis.requestAnimationFrame=raf;console.warn=warn;TimeScale.hitStop=stop;TimeScale.slowMo=slow;}
});

test('Bisaya Boxer has a shirtless articulated body, trunks and paired boxing gauntlets', async () => {
  const THREE=await import('three');const d=classDef('boxer');
  assert.equal(d.name,'Bisaya Boxer');assert.deepEqual(d.subTypes,['Gauntlet']);
  const rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('boxer',d.swatches[0],d.glow,DEFAULT_LOOK);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  assert.equal(w.id,'ring_gloves');assert.equal(w.subType,'Gauntlet');
  const shorts=rig.root.getObjectByName('boxer-trunks'),waist=rig.root.getObjectByName('boxer-waistband');
  assert.ok(shorts&&waist);assert.equal(shorts.parent,rig.ronin.pelvis);
  assert.ok(rig.root.getObjectByName('boxer-short-hair'));assert.equal(rig.root.getObjectByName('fighter-vest-hem').visible,false);
  assert.ok(rig.ronin.dressing.every(x=>!x.visible),'no vest over the bare torso');
  assert.ok(rig.weaponModel.getObjectByName('boxer-glove'));assert.ok(rig.skin.leftHand.getObjectByName('boxer-glove'));
  for(const [speed,combat] of [[0,false],[0,true],[.5,false],[1,false]]) for(let i=0;i<90;i++)rig.updateLocomotion(1/60,speed,false,combat,w.category);
  for(const action of ['slash','thrust','spin_slash']) {rig.playActionAnimation(action,1);for(let i=0;i<45;i++)rig.updateLocomotion(1/60,0,false,true,w.category);finiteRig(rig.root);rig.stopActionAnimation();}
  rig.setHeroClass('boxer',0xb32332,d.glow);assert.equal(shorts.material.color.getHex(),0xb32332);
  rig.setLook({...DEFAULT_LOOK,skin:4,helm:1});assert.equal(rig.ronin.torsoMesh.material.color.getHex(),0x81513d);
  rig.setHeroClass('mage');rig.equipWeaponModel(cloneWeapon('spark_gauntlets'));assert.equal(rig.weaponModel.getObjectByName('boxer-glove'),undefined);
  rig.setHeroClass('boxer',d.swatches[0],d.glow);rig.equipWeaponModel(w);assert.ok(rig.weaponModel.getObjectByName('boxer-glove'));
  assert.ok(rig.skin.leftHand.getObjectByName('boxer-glove'));finiteRig(rig.root);
  const a=new THREE.Vector3();assert.ok(rig.ronin.eyeWorld(a).toArray().every(Number.isFinite));
});

test('Boxer gauntlet equipment changes both gloves, inventory models, enchantment and reload', async () => {
  const THREE=await import('three');
  const { WeaponManager }=await vite.ssrLoadModule('/src/systems/WeaponManager.ts');
  const { MenuOverlay }=await vite.ssrLoadModule('/src/ui/MenuOverlay.ts');
  const d=classDef('boxer');
  const rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('boxer',d.swatches[0],d.glow);
  const weapons=new WeaponManager();weapons.startKit('boxer');
  weapons.onWeaponChanged(w=>rig.equipWeaponModel(w));rig.equipWeaponModel(weapons.equippedWeapon);
  const ids=['ring_gloves','spark_gauntlets','ironsoul_knuckles','riftbound_gauntlets','phantom_fists','eclipse_gauntlets','lair_astral_fists'];
  weapons.ensureOwned(ids);
  const sounds=[];const menu={d:{weapons,sfx:s=>sounds.push(s),toast(){}},render(){}};
  menu.actPack=MenuOverlay.prototype.actPack;
  const bodyColors=new Set(); let oldRight=null,oldLeft=null;
  for(const id of ids) {
    const idx=weapons.weapons.findIndex(w=>w.id===id);
    MenuOverlay.prototype.act.call(menu,'pk',{dataset:{kind:'weapon',idx:String(idx),id}});
    const right=rig.weaponModel.getObjectByName('boxer-glove'),left=rig.leftHandModel.getObjectByName('boxer-glove');
    assert.equal(weapons.equippedWeapon.id,id);assert.equal(right.userData.weaponId,id);assert.equal(left.userData.weaponId,id);
    assert.notEqual(right,oldRight);assert.notEqual(left,oldLeft);
    if(oldRight) assert.equal(oldRight.parent.parent.parent,null,'old right model detached');
    if(oldLeft) assert.equal(oldLeft.parent.parent,null,'old left model detached');
    oldRight=right;oldLeft=left;
    const color=right.getObjectByName('boxer-glove-body').material.color.getHex();bodyColors.add(color);
    assert.equal(left.getObjectByName('boxer-glove-body').material.color.getHex(),color);
    rig.playActionAnimation('boxer_combo',.8);for(let i=0;i<24;i++)rig.updateLocomotion(1/60,0,false,true,'melee');finiteRig(rig.root);
    assert.equal(rig.weaponModel.getObjectByName('boxer-glove'),right);assert.equal(rig.leftHandModel.getObjectByName('boxer-glove'),left);
  }
  assert.equal(bodyColors.size,ids.length,'every gauntlet has a distinct colourway');
  assert.ok(rig.weaponModel.getObjectByName('boxer-astral-ray'));assert.ok(rig.leftHandModel.getObjectByName('boxer-astral-wing'));
  const last=weapons.getEquippedIndex();assert.ok(weapons.imbueEnchantment(last,'frost_coil'));
  for(const hand of [rig.weaponModel,rig.leftHandModel]) assert.equal(hand.getObjectByName('boxer-gauntlet-core').material.color.getHex(),0x38bdf8);
  const saved=weapons.serialize();const loaded=new WeaponManager();loaded.setClass('boxer');
  const newRig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});newRig.setHeroClass('boxer',d.swatches[0],d.glow);
  loaded.onWeaponChanged(w=>newRig.equipWeaponModel(w));loaded.deserialize(saved);
  assert.equal(loaded.equippedWeapon.id,'lair_astral_fists');assert.equal(loaded.equippedWeapon.enchantmentId,'frost_coil');
  for(const hand of [newRig.weaponModel,newRig.leftHandModel]) {
    assert.equal(hand.getObjectByName('boxer-glove').userData.weaponId,'lair_astral_fists');
    assert.equal(hand.getObjectByName('boxer-gauntlet-core').material.color.getHex(),0x38bdf8);
  }
  assert.ok(sounds.every(s=>s==='equip'));
});

test('gauntlet designs are distinct and Mage retains its own plated fists', async () => {
  const { boxingGlove, gauntletCap }=await vite.ssrLoadModule('/src/world/ronin/ClassWeapons.ts');
  const parts={ironsoul_knuckles:'boxer-iron-stud',riftbound_gauntlets:'boxer-rift-mark',phantom_fists:'boxer-phantom-fin',eclipse_gauntlets:'boxer-eclipse-ring',lair_astral_fists:'boxer-astral-ray'};
  for(const [id,part] of Object.entries(parts)) {
    const w=cloneWeapon(id), glove=boxingGlove(w), mage=gauntletCap(w);
    assert.ok(glove.getObjectByName(part),id);assert.equal(glove.userData.weaponId,id);
    assert.equal(mage.name,'mage-gauntlet');assert.equal(mage.userData.weaponId,id);assert.ok(mage.getObjectByName('mage-gauntlet-finger'));
  }
});

test('boxer face features conform to and follow the head, and gloves remain paired', async () => {
  const THREE=await import('three');const d=classDef('boxer');
  const rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('boxer',d.swatches[0],d.glow,DEFAULT_LOOK);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const head=rig.headGroup,face=head.getObjectByName('boxer-face');assert.ok(face&&face.visible);
  for(const name of ['boxer-eye','boxer-pupil','boxer-brow','boxer-moustache','boxer-nose','boxer-mouth','boxer-goatee']) {
    const feature=head.getObjectByName(name);assert.ok(feature&&feature.visible,name);assert.equal(feature.parent,head);
    const p=feature.position;const surface=.145*Math.sqrt(Math.max(0,1-(p.x/.145)**2-((p.y-.012)/.19)**2));
    assert.ok(Math.abs(p.z-surface)<.012,`${name} sits on the facial surface`);
  }
  assert.equal(head.getObjectByName('fighter-hair-cap').visible,false);
  const eye=head.getObjectByName('boxer-eye');const local=eye.position.clone();
  rig.playActionAnimation('thrust',1);for(let i=0;i<35;i++)rig.updateLocomotion(1/60,0,false,true,'melee');
  assert.ok(eye.position.distanceTo(local)<1e-9);finiteRig(rig.root);
  for(const hand of [rig.weaponModel,rig.skin.leftHand])for(const name of ['boxer-glove-body','boxer-glove-thumb','boxer-glove-cuff','boxer-glove-stitching','boxer-glove-badge'])assert.ok(hand.getObjectByName(name),name);
  rig.setLook({...DEFAULT_LOOK,skin:5,helm:2});assert.equal(face.material.color.getHex(),0x52352e);assert.equal(eye.parent,head);
  const out=new THREE.Vector3(),dir=new THREE.Vector3();rig.ronin.eyeWorld(out,dir);assert.ok(out.toArray().every(Number.isFinite));assert.ok(Math.abs(dir.length()-1)<1e-6);
});

test('boxer gloves track their forearms in idle, locomotion, attacks and the opening view', async () => {
  const THREE=await import('three');const {ArrivalViewModel}=await vite.ssrLoadModule('/src/systems/ArrivalViewModel.ts');
  const d=classDef('boxer'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('boxer',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const check=()=>{
    for(const hand of [rig.weaponSocket,rig.leftHandModel]){
      const axis=new THREE.Vector3(0,0,1).applyQuaternion(hand.quaternion);
      assert.ok(axis.dot(new THREE.Vector3(0,-1,0))>.99999,'glove follows forearm, not weapon aim');
      assert.ok(hand.getObjectByName('boxer-glove-cuff'));
    }
    finiteRig(rig.root);
  };
  for(const [speed,combat] of [[0,false],[0,true],[.5,false],[1,false]]){for(let i=0;i<90;i++)rig.updateLocomotion(1/60,speed,false,combat,'melee');check();}
  for(const action of ['slash','thrust','heavy_slash','spin_slash','guard','ult_flurry']){
    rig.playActionAnimation(action,1);for(let i=0;i<50;i++){rig.updateLocomotion(1/60,0,false,true,'melee');if(i%10===0)check();}rig.stopActionAnimation();
  }
  const previous=globalThis.window;globalThis.window={innerWidth:900,innerHeight:760};
  try {
    const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera();const view=new ArrivalViewModel(scene,cam,rig);
    view.update(4.5,false);assert.equal(view.openHand,null,'boxing gloves do not open into exposed fingers');
    assert.ok(view.left.getObjectByName('boxer-glove'));assert.ok(view.right.getObjectByName('boxer-glove'));
    const leftCopy=view.left.children.find(x=>x.getObjectByName('boxer-glove'));
    assert.ok(new THREE.Vector3(0,0,1).applyQuaternion(leftCopy.quaternion).dot(new THREE.Vector3(0,-1,0))>.99999);
    view.dispose();assert.equal(cam.parent,null);
  } finally {globalThis.window=previous;}
});

test('Boxer punch animations keep both gloves attached and animate alternating hands', async () => {
  const THREE=await import('three');
  const d=classDef('boxer'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('boxer',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  for(const action of ['boxer_jab','boxer_cross','boxer_hook','boxer_body','boxer_combo','boxer_flurry','boxer_guard','boxer_step']){
    rig.playActionAnimation(action,1); let leftMin=Infinity,leftMax=-Infinity,rightMin=Infinity,rightMax=-Infinity;
    for(let i=0;i<60;i++){
      rig.updateLocomotion(1/60,0,false,true,'melee');rig.root.updateMatrixWorld(true);
      const l=rig.handWorld(new THREE.Vector3(),'left'),r=rig.handWorld(new THREE.Vector3(),'right');
      leftMin=Math.min(leftMin,l.z);leftMax=Math.max(leftMax,l.z);rightMin=Math.min(rightMin,r.z);rightMax=Math.max(rightMax,r.z);
      for(const hand of [rig.weaponSocket,rig.leftHandModel]) assert.ok(new THREE.Vector3(0,0,1).applyQuaternion(hand.quaternion).dot(new THREE.Vector3(0,-1,0))>.9999);
      if(i%10===0)finiteRig(rig.root);
    }
    if(['boxer_jab','boxer_combo','boxer_flurry'].includes(action))assert.ok(leftMax-leftMin>.10,`${action}: left glove moves`);
    if(['boxer_cross','boxer_hook','boxer_combo','boxer_flurry'].includes(action))assert.ok(rightMax-rightMin>.10,`${action}: right glove moves`);
    rig.stopActionAnimation();
  }
});

test('Boxer Dempsey fake-out weaves toward the foe, draws a temporary gun and cleans up', async () => {
  const THREE=await import('three');const {SCRIPTS}=await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const d=classDef('boxer'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('boxer',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  assert.equal(ultFor('Gauntlet','melee','boxer'),'boxer_roll');assert.equal(ultFor('Gauntlet','melee','mage'),'flurry');
  assert.equal(ultFor('Spear','melee','boxer'),'whirl');assert.deepEqual(ULT.boxer_roll.impacts,[.63]);
  const H=new THREE.Vector3(),E=new THREE.Vector3(0,0,5),f=new THREE.Vector3(0,0,1),l=new THREE.Vector3(1,0,0),cam=new THREE.PerspectiveCamera();cam.position.set(2,1.6,4);
  let ghosts=0,cleaned=0;
  const c={hero:rig,H,E,f,l,cam,dist:5,foeR:.4,st:{},vfx:{spawnPoseAfterimage:()=>{ghosts++;return ()=>cleaned++}},sound:{voices:{stop(){}}},placeHeroSafe:(p,y)=>{rig.root.position.copy(p);rig.root.rotation.y=y}};
  const script=SCRIPTS.boxer_roll;
  script.tick(c,.25,0);const first=rig.root.position.clone();assert.equal(rig.root.getObjectByName('boxer-ultimate-pistol'),undefined);
  script.tick(c,.29,0);const second=rig.root.position.clone();assert.ok(first.x*second.x<0,'weave moves to opposite sides');assert.ok(second.z>first.z,'he advances');
  script.tick(c,.56,0);const gun=rig.root.getObjectByName('boxer-ultimate-pistol');assert.ok(gun);assert.equal(gun.parent,rig.weaponSocket);
  assert.ok(gun.getObjectByName('boxer-pistol-muzzle'));assert.ok(rig.weaponModel.visible);
  script.tick(c,.75,0);finiteRig(rig.root);script.end(c);assert.equal(gun.parent,null);assert.equal(rig.root.getObjectByName('boxer-ultimate-pistol'),undefined);assert.ok(rig.weaponModel.visible);assert.equal(ghosts,2);assert.equal(cleaned,2);
  rig.playActionAnimation('ult_boxer_roll',2);
  for(let i=0;i<115;i++){rig.updateLocomotion(1/60,0,false,true,'melee');if(i%10===0)finiteRig(rig.root);}
  rig.stopActionAnimation();
});

test('Boxer fake-out director plays both lines, shoots once, and restores state if interrupted', async () => {
  const THREE=await import('three');const {UltimateDirector}=await vite.ssrLoadModule('/src/systems/UltimateDirector.ts');
  const {CineOverlay}=await vite.ssrLoadModule('/src/ui/CineOverlay.ts');const {CineGrade}=await vite.ssrLoadModule('/src/world/CineGrade.ts');
  const {ImpactFx}=await vite.ssrLoadModule('/src/world/ImpactFrames.ts');const {TimeScale}=await vite.ssrLoadModule('/src/core/TimeScale.ts');
  const d=classDef('boxer'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass('boxer',d.swatches[0],d.glow);const w=cloneWeapon(d.equip);rig.equipWeaponModel(w);
  const scene=new THREE.Scene();scene.add(rig.root);const foe=new THREE.Group();foe.position.z=5;foe.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshBasicMaterial()));scene.add(foe);
  const names=['begin','flash','hit','speed','scope','end','say'],old=Object.fromEntries(names.map(k=>[k,CineOverlay[k]]));
  const punch=CineGrade.punch,trigger=ImpactFx.trigger,raf=globalThis.requestAnimationFrame,warn=console.warn,stop=TimeScale.hitStop,slow=TimeScale.slowMo;
  const lines=[],hits=[],errors=[],subtitles=[];let prepares=0,shots=0,sawGun=false,sawWeave=false,sawRing=false;
  try {
    for(const k of names)CineOverlay[k]=()=>{};CineOverlay.say=t=>subtitles.push(t);CineGrade.punch=()=>{};ImpactFx.trigger=()=>{};TimeScale.hitStop=()=>{};TimeScale.slowMo=()=>{};console.warn=(...v)=>errors.push(v.join(' '));
    const ctl={collectProps:()=>[],freeDistance:()=>Infinity,startCinematic:()=>{},endCinematic:()=>{},triggerShake:()=>{}};
    const vfx=new Proxy({cinematicRoot:new THREE.Group(),spawnMuzzleFlashAndTracer:()=>shots++},{get:(o,k)=>o[k]??(()=>{})});
    const voices={prepareBoxerUltimate:()=>prepares++,prepareBoxerCombo(){},boxerUltimate:k=>lines.push(k),stop:()=>{}};
    const sound=new Proxy({voices},{get:(o,k)=>o[k]??(()=>{})});
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{rig.actionPoseTimer-=.12;rig.updateLocomotion(.001,0,false,true,w.category);sawGun ||= !!rig.root.getObjectByName('boxer-ultimate-pistol');sawWeave ||= Math.abs(rig.root.position.x)>.15;sawRing ||= !!scene.getObjectByName('boxer-ring-stage');cb(performance.now());});
    const director=new UltimateDirector(new THREE.PerspectiveCamera(),ctl,vfx,sound);director.fx=new Proxy({}, {get:()=>()=>{}});
    const home=rig.root.position.clone(),enemyHome=foe.position.clone();
    const opts={player:{root:rig.root,human:rig,beast:null,home},enemy:{root:foe,human:null,beast:null,home:enemyHome},weapon:w,color:0xffd36b,lethal:false,onHit:(i,n)=>hits.push([i,n])};
    await director.play(opts);
    assert.equal(prepares,1);assert.deepEqual(lines,['roll','punchline']);assert.deepEqual(subtitles,['Awa lang ka, boanga ka!','Hahaha, ede tipaklong!']);
    assert.deepEqual(hits,[[0,1]]);assert.equal(shots,1);assert.ok(sawGun&&sawWeave&&sawRing);assert.ok(!scene.getObjectByName('boxer-ring-stage'));assert.ok(!rig.root.getObjectByName('boxer-ultimate-pistol'));assert.ok(rig.root.position.distanceTo(home)<1e-6);assert.equal(director.active,false);assert.deepEqual(errors,[]);
    let drawn=false;const interrupted=[];
    globalThis.requestAnimationFrame=cb=>setImmediate(()=>{if(drawn)rig.actionPoseTimer=0;else rig.actionPoseTimer-=.12;rig.updateLocomotion(.001,0,false,true,w.category);cb(performance.now());drawn ||= !!rig.root.getObjectByName('boxer-ultimate-pistol');});
    await director.play({...opts,onHit:(i,n)=>interrupted.push([i,n])});
    assert.equal(drawn,true);assert.deepEqual(interrupted,[[0,1]]);assert.ok(!scene.getObjectByName('boxer-ring-stage'));assert.ok(!rig.root.getObjectByName('boxer-ultimate-pistol'));assert.ok(rig.weaponModel.visible);assert.ok(rig.root.position.distanceTo(home)<1e-6);assert.equal(director.active,false);
    // A Boxer companion combo must keep its own staging, even with the same weapon.
    const previousDt=TimeScale.frameDt;let comboRing=false;
    try {
      TimeScale.frameDt=.1;
      globalThis.requestAnimationFrame=cb=>setImmediate(()=>{comboRing ||= !!scene.getObjectByName('boxer-ring-stage');cb(performance.now())});
      const combo={def:{...ULT.boxer_roll,dur:.2,impacts:[.5]},script:{eye:[0,0,0,0],keys:()=>[],cues:()=>[],hit(){}}};
      await director.play({...opts,onHit(){}},combo);
      assert.equal(comboRing,false);assert.equal(scene.getObjectByName('boxer-ring-stage'),undefined);
    } finally {TimeScale.frameDt=previousDt;}
  } finally {Object.assign(CineOverlay,old);CineGrade.punch=punch;ImpactFx.trigger=trigger;globalThis.requestAnimationFrame=raf;console.warn=warn;TimeScale.hitStop=stop;TimeScale.slowMo=slow;}
});

test('Boxer ultimate keeps the roll POV, reveals the gun and frames the target before impact', async () => {
  const THREE=await import('three');const {SCRIPTS}=await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const d=classDef('boxer'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass('boxer',d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));
  const scene=new THREE.Scene();scene.add(rig.root);
  const H=new THREE.Vector3(),E=new THREE.Vector3(0,0,5),f=new THREE.Vector3(0,0,1),l=new THREE.Vector3(1,0,0),up=new THREE.Vector3(0,1,0);
  const c={hero:rig,H,E,f,l,up,fp:E.clone(),foeNow:E.clone().add(new THREE.Vector3(0,1,0)),hp:new THREE.Vector3(),dist:5,foeR:.5,foeTop:2,foeMid:1,k:1,sg:1,st:{},cam:new THREE.PerspectiveCamera(),
    start:{pos:new THREE.Vector3(2,2,-3),look:new THREE.Vector3(),fov:45},eye:new THREE.Vector3(0,1.5,0),
    EYE_:(d,side,y)=>new THREE.Vector3(side,1.5+y,d),H_:(x,y,z)=>c.hp.clone().add(new THREE.Vector3(x,y,z)),M_:(x,y,z)=>new THREE.Vector3(x,y,2.5+z),
    sound:{voices:{stop(){}}},vfx:{spawnPoseAfterimage:()=>()=>{}},placeHeroSafe:(pos,y)=>{rig.root.position.copy(pos);rig.root.rotation.y=y;c.hp.copy(pos)}};
  const script=SCRIPTS.boxer_roll,keys=script.keys(c);
  const behind=keys.find(k=>k.u===.16),rollEnd=keys.find(k=>k.u===.53),reveal=keys.find(k=>k.u===.54),gunEnd=keys.find(k=>k.u===.61),target=keys.find(k=>k.u===.615),shotEnd=keys.find(k=>k.u===.675),punchline=keys.find(k=>k.u===.68);
  assert.equal(behind.cut,true);assert.equal(reveal.cut,true);assert.equal(gunEnd.cut,undefined);assert.equal(target.cut,true);assert.equal(shotEnd.cut,undefined);assert.equal(punchline.cut,true);
  assert.ok(target.u<ULT.boxer_roll.impacts[0] && ULT.boxer_roll.impacts[0]<shotEnd.u);
  for(const size of [.5,3,9]) for(const side of [-1,1]) for(const sway of [-.4,.4]) {
    c.foeR=size;c.foeTop=Math.max(2,size*2);c.sg=side;c.hp.set(sway,0,5-size-1.15);
    const pos=rollEnd.p();assert.ok(pos.clone().sub(c.fp).dot(f)>size,'camera stays behind the target');
    const t=(pos.z-c.fp.z)/(pos.z-c.hp.z);const x=pos.x+(c.hp.x-pos.x)*t;
    assert.ok(Math.abs(x)>size,'the sight line clears the opponent even during the sway');
    assert.ok(pos.toArray().every(Number.isFinite));
  }
  c.foeR=.5;c.foeTop=2;c.sg=1;c.hp.set(0,0,0);
  reveal.p();reveal.l();assert.equal(rig.root.getObjectByName('boxer-ultimate-pistol'),undefined,'camera evaluation does not reveal the prop early');
  script.tick(c,.56,0);const gun=rig.root.getObjectByName('boxer-ultimate-pistol');assert.ok(gun.getObjectByName('boxer-revolver-cylinder'));
  const centre=gun.localToWorld(new THREE.Vector3(0,.07,.34));
  for(const key of [reveal,gunEnd]){assert.ok(key.l().distanceTo(centre)<1e-6);assert.ok(key.p().distanceTo(centre)<1.5);assert.ok(key.fov<=32);}
  for(const [size,k] of [[.5,1],[3,3],[9,6]]) for(const side of [-1,1]) {
    c.foeR=size;c.k=k;c.foeTop=k*2;c.foeMid=k;c.sg=side;c.foeNow.set(0,k,5);
    for(const key of [target,shotEnd]) {
      const position=key.p(), look=key.l();
      assert.ok(position.clone().sub(c.fp).dot(f)<-size,'camera faces the front of the target');
      assert.ok(look.distanceTo(c.foeNow.clone().setY(k*1.16))<1e-6);assert.ok(key.fov<=39);
      const camera=new THREE.PerspectiveCamera(key.fov,16/9,.1,1000);camera.position.copy(position);camera.lookAt(look);camera.updateMatrixWorld();
      const projected=look.clone().project(camera);assert.ok(Math.abs(projected.x)<.01 && Math.abs(projected.y)<.01);
    }
    c.foeNow.z+=1;assert.equal(target.l().z,6,'shot tracks a recoiling enemy');
  }
  script.end(c);assert.equal(gun.parent,null);
});


test('Boxer shot lands at the visible target body and drives a reaction once', async () => {
  const THREE=await import('three');const {SCRIPTS}=await vite.ssrLoadModule('/src/systems/ultScripts.ts');
  const d=classDef('boxer'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass('boxer',d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));
  const calls=[],f=new THREE.Vector3(0,0,1),up=new THREE.Vector3(0,1,0),foeNow=new THREE.Vector3(0,2,5);
  const c={hero:rig,st:{},f,up,foeNow,fp:new THREE.Vector3(0,0,5),foeR:1,foeTop:3,foeMid:2,k:2,color:0xffd36b,
    vfx:{spawnMuzzleFlashAndTracer:(a,b)=>calls.push(['tracer',a.clone(),b.clone()]),spawnImpactSparks:p=>calls.push(['sparks',p.clone()]),spawnImpactPop:p=>calls.push(['pop',p.clone()])},
    fx:{bloom(){},glint:p=>calls.push(['glint',p.clone()])},sound:{playGunshot(){},playHit(){},voices:{stop(){}}},flash(){},frame(){},react:(...args)=>calls.push(['react',...args]),shake(){},stop(){}};
  SCRIPTS.boxer_roll.hit(c,0,1);
  const contact=foeNow.clone().addScaledVector(f,-.65);
  assert.ok(calls.find(x=>x[0]==='tracer')[2].distanceTo(contact)<1e-6);
  for(const name of ['sparks','pop']) assert.ok(calls.find(x=>x[0]===name)[1].clone().addScaledVector(up,1.2).distanceTo(contact)<1e-6);
  assert.deepEqual(calls.find(x=>x[0]==='react'),['react','blown',.85]);
  SCRIPTS.boxer_roll.end(c);
});

test('Boxer roll uses alternating footwork and a visible gun recoil', async () => {
  const THREE=await import('three');const {ultPose,newUltExtras}=await vite.ssrLoadModule('/src/world/ronin/UltPoses.ts');
  const pose=()=>({pelvisX:0,pelvisY:0,pelvisZ:0,pelvisYaw:0,pelvisRoll:0,pelvisPitch:0,chestYaw:0,chestPitch:0,chestRoll:0,headYaw:0,headPitch:0,headRoll:0,air:0,lift:0,spin:0,flip:0,tilt:0,carry:0,twoHand:0,shaft:0,leftOnRope:0,footL:{x:0,z:0,yaw:0,lift:0,pitch:0},footR:{x:0,z:0,yaw:0,lift:0,pitch:0},handR:new THREE.Vector3(),handL:new THREE.Vector3(),poleR:new THREE.Vector3(),poleL:new THREE.Vector3(),swordF:new THREE.Vector3(),swordUp:new THREE.Vector3()});
  const left=pose(),right=pose(),aim=pose(),recoil=pose();
  ultPose('boxer_roll',.18125,left,0,newUltExtras());ultPose('boxer_roll',.22375,right,0,newUltExtras());
  assert.ok(left.footL.lift>0 && left.footR.lift===0);assert.ok(right.footR.lift>0 && right.footL.lift===0);
  assert.ok(left.chestRoll*right.chestRoll<0);
  ultPose('boxer_roll',.625,aim,0,newUltExtras());ultPose('boxer_roll',.64,recoil,0,newUltExtras());
  assert.ok(recoil.handR.z<aim.handR.z-.1);assert.ok(recoil.handR.y>aim.handR.y+.05);assert.ok(recoil.chestPitch<aim.chestPitch-.1);
});


test('Boxer ring isolates the two fighters and effects, follows them, then restores layers and disposes its own resources', async () => {
  const THREE=await import('three');const {BoxerRingStage}=await vite.ssrLoadModule('/src/world/BoxerRingStage.ts');
  for (const radius of [.5,5,9]) {
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(), hero=new THREE.Group(),foe=new THREE.Group(),vfx=new THREE.Group(),world=new THREE.Group();
    scene.background=new THREE.Color(0x7392bb);scene.fog=new THREE.FogExp2(0x556677,.02);const background=scene.background,fog=scene.fog;
    const heroMesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()),foeMesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());hero.add(heroMesh);foe.add(foeMesh);hero.position.set(3,1,2);foe.position.set(3,1,8);scene.add(hero,foe,vfx,world);
    camera.layers.enable(3);heroMesh.layers.enable(4);const originalCamera=camera.layers.mask,originalHero=heroMesh.layers.mask;
    const stage=new BoxerRingStage(scene,camera,hero,foe,vfx,hero.position.clone(),foe.position.clone(),new THREE.Vector3(0,0,1),radius,Math.max(2,radius*2));
    assert.equal(scene.background,background);assert.equal(scene.fog,fog);assert.ok(scene.getObjectByName('boxer-ring-stage'));
    assert.ok(camera.layers.test(heroMesh.layers) && camera.layers.test(foeMesh.layers));assert.equal(camera.layers.test(world.layers),false);
    const ring=stage.root.getObjectByName('boxing-ring');assert.ok(ring.scale.y<.01);stage.sync(.3);assert.equal(ring.scale.y,1);
    assert.equal(stage.root.getObjectsByProperty('name','ring-post').length,4);assert.equal(stage.root.getObjectsByProperty('name','ring-rope').length,12);
    const bounds=new THREE.Box3().setFromObject(ring);assert.ok(bounds.min.z < hero.position.z-radius && bounds.max.z > foe.position.z+radius);
    const late=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());vfx.add(late);stage.sync(.5);assert.ok(camera.layers.test(late.layers));
    const spot=stage.root.getObjectByName('ring-hero-spotlight');hero.position.x+=2;stage.sync(.6);const targetPos=spot.target.getWorldPosition(new THREE.Vector3());assert.ok(Math.abs(targetPos.x-hero.position.x)<1e-6);
    stage.sync(.99);assert.ok(ring.scale.y<1);
    const mat=stage.root.getObjectByName('ring-mat');let geoDisposals=0,materialDisposals=0;mat.geometry.addEventListener('dispose',()=>geoDisposals++);mat.material.addEventListener('dispose',()=>materialDisposals++);
    stage.dispose();stage.dispose();assert.equal(scene.getObjectByName('boxer-ring-stage'),undefined);assert.equal(camera.layers.mask,originalCamera);assert.equal(heroMesh.layers.mask,originalHero);assert.equal(late.layers.mask,1);assert.equal(geoDisposals,1);assert.equal(materialDisposals,1);
    assert.equal(scene.background,background);assert.equal(scene.fog,fog);assert.equal(hero.parent,scene);assert.equal(foe.parent,scene);assert.equal(world.parent,scene);
    heroMesh.geometry.dispose();heroMesh.material.dispose();foeMesh.geometry.dispose();foeMesh.material.dispose();late.geometry.dispose();late.material.dispose();
  }
});
