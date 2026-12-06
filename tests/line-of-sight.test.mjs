import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});after(()=>vite.close());
const {EnemyDetectionSystem}=await vite.ssrLoadModule('/src/systems/EnemyDetectionSystem.ts');
const {EnemyAIController}=await vite.ssrLoadModule('/src/systems/EnemyAIController.ts');
const {DuelInitiationSystem}=await vite.ssrLoadModule('/src/systems/DuelInitiationSystem.ts');
const {GameState}=await vite.ssrLoadModule('/src/core/types.ts');
const wall={minX:-.2,maxX:.2,minZ:-2,maxZ:2,maxY:3,blocksSight:true};
const origin=new THREE.Vector3(-1.5,0,0), target=new THREE.Vector3(1.5,0,0);
const config={enemyPos:origin,playerPos:target,enemyFacingYaw:Math.PI/2,detectionRadius:12,fovDegrees:120,playerIsCrouching:false};

test('solid collision walls block vision even when no render mesh is available; FOV and height remain meaningful',()=>{
  const world={obstacles:[wall],occluderMeshes:[]};const d=new EnemyDetectionSystem(world);
  assert.equal(d.canSeePlayer(config).hasLineOfSight,false);
  assert.equal(d.canSeePlayer({...config,playerPos:new THREE.Vector3(-1.5,0,4),enemyFacingYaw:0}).hasLineOfSight,true);
  assert.equal(d.canSeePlayer({...config,enemyFacingYaw:-Math.PI/2}).inFov,false);
  assert.equal(d.hasClearSight(new THREE.Vector3(-1.5,5,0),new THREE.Vector3(1.5,5,0)),true);
  world.obstacles=[{...wall,blocksSight:false}]; assert.equal(d.canSeePlayer(config).hasLineOfSight,true);
  world.obstacles=[{...wall,minX:4,maxX:5}];assert.equal(d.canSeePlayer(config).hasLineOfSight,true,'wall behind target must not block');
});

test('render occluders without gameplay boxes still block the ray',()=>{
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(.4,3,4),new THREE.MeshBasicMaterial());mesh.position.y=1.5;mesh.updateMatrixWorld(true);
  const d=new EnemyDetectionSystem({obstacles:[],occluderMeshes:[mesh]});
  assert.equal(d.canSeePlayer(config).hasLineOfSight,false);
});

test('a pursuing enemy cannot initiate a duel across cover even during its lost-sight grace period',()=>{
  const world={obstacles:[wall],occluderMeshes:[]}; const detector=new EnemyDetectionSystem(world);
  const e={state:'approaching',position:origin.clone(),facingYaw:Math.PI/2,detectionRadius:12,fovDegrees:120,encounterCooldown:0,
    lostSightGraceTimer:1.4,suspicionProgress:1, monster:null,bodyHeight:1.85,isWildBeast:false,
    fovConeMesh:{},fovConeMat:{color:{setHex(){}},opacity:0},qMarkMesh:{},exMarkMesh:{},rootObject:new THREE.Group(),
    smoothTurnTo(){},updatePose(){},world};
  const events=EnemyAIController.prototype.updateWorldAI.call(e,.1,target,false,detector,false);
  assert.equal(events.reachedDuelDistance,false);assert.equal(events.canceledApproach,false);assert.equal(e.state,'approaching');
  const later=EnemyAIController.prototype.updateWorldAI.call(e,1.5,target,false,detector,false);
  assert.equal(later.canceledApproach,true);assert.equal(e.state,'returning');
  world.obstacles=[];e.state='approaching';e.lostSightGraceTimer=1;
  assert.equal(EnemyAIController.prototype.updateWorldAI.call(e,.1,target,false,detector,false).reachedDuelDistance,true);
});

test('ambush selection and direct ambush initiation also respect cover',()=>{
  const world={obstacles:[wall],occluderMeshes:[]};const detection=new EnemyDetectionSystem(world);
  const duel=Object.create(DuelInitiationSystem.prototype);duel.player={position:target,isCrouching:true};duel.detectionSystem=detection;
  duel.stateManager={state:GameState.Exploration}; let started=0;duel.beginDuelChallengeSequence=()=>started++;
  const enemy={position:origin,state:'patrol',isMonster:false};
  assert.equal(duel.findStealthAmbushTarget([enemy]),null);
  duel.triggerStealthAmbush(enemy,[enemy]);assert.equal(started,0);
  world.obstacles=[];assert.equal(duel.findStealthAmbushTarget([enemy]),enemy);duel.triggerStealthAmbush(enemy,[enemy]);assert.equal(started,1);
});
