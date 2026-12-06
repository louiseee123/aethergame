import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { HeroClassId } from './core/types';
import { classDef, CLASS_ORDER } from './data/classes';
import { cloneWeapon } from './data/weapons';
import { COMPANIONS_DB } from './data/companions';
import { HOSTILE_CREATURES } from './data/hostileCreatures';
import { SoundManager } from './core/SoundManager';
import { addVillageProp } from './world/islands/VillagePropAssets';
import { CharacterRig } from './world/CharacterRig';
import { AnimalRig } from './world/AnimalRig';
import { createMonster, type MonsterBase } from './world/monster';
import { ULT, ultFor } from './world/ronin/ultBeats';
import type { RoninAction } from './world/ronin/RoninAnimator';

type Category = 'heroes' | 'companions' | 'bosses' | 'hostiles' | 'props';
type Entry = { id: string; title: string; subtitle: string; description: string; symbol: string; expected?: string };
const entries: Record<Category, Entry[]> = {
  heroes: CLASS_ORDER.map(id => ({ id, title: classDef(id).name, subtitle: classDef(id).tag, description: classDef(id).blurb, symbol: ({samurai:'⚔', marksman:'⌖', cavalier:'♜', mage:'✧', assassin:'◇', celestial:'✦', boxer:'✊'} as Record<string,string>)[id] })),
  companions: [
    ...([['glimmerbee','Armabee'],['cloudpuff','Alpaking'],['ripplefin','Squidle'],['cycloon','Hywirl'],['cindrake','Dragon'],['wispkin','Ghost'],['pebblit','Goleling'],['bubbletide','Glub']] as const).map(([id,model])=>({id,title:COMPANIONS_DB[id].name,subtitle:COMPANIONS_DB[id].title.toUpperCase(),description:COMPANIONS_DB[id].lore,symbol:'✦',expected:`imported-companion-${model}`})),
    {id:'emberfox',title:'Emberfox',subtitle:'COPPERWOOD FOX',description:'A nimble fox from the old orchard.',symbol:'✦',expected:'imported-companion-Fox'},
    {id:'raptor',title:'Bramble Raptor',subtitle:'FLEETFOOT HUNTER',description:'An alert, quick-footed dinosaur.',symbol:'⚔',expected:'imported-companion-Velociraptor'},
    {id:'amberwasp',title:'Amber Wasp',subtitle:'ORCHARD SENTINEL',description:'A flying guardian of the fields.',symbol:'✳',expected:'imported-companion-Wasp'},
    {id:'starling',title:'Starling',subtitle:'LITTLE STAR VISITOR',description:'A curious traveler from beyond the clouds.',symbol:'✦',expected:'imported-companion-Alien'},
    {id:'duskbat',title:'Duskbat',subtitle:'TWILIGHT FLUTTERER',description:'A bat that chases glowing moths.',symbol:'☾',expected:'imported-companion-Bat'},
    {id:'sporeling',title:'Sporeling',subtitle:'MUSHROOM WANDERER',description:'A curious mushroom creature that gathers dew beneath its cap.',symbol:'♣',expected:'imported-companion-Mushroom'},
    {id:'pricklet',title:'Pricklet',subtitle:'DESERT SPROUT',description:'A brave little cactus that stores sunlight for chilly nights.',symbol:'✳',expected:'imported-companion-Cactus'},
    {id:'sunwing',title:'Sunwing',subtitle:'GOLDEN SKYLING',description:'A tiny dragon that rides warm updrafts and collects shiny stones.',symbol:'✦',expected:'imported-companion-YellowDragon'},
  ],
  bosses: [
    {id:'thornking',title:'Thornking',subtitle:'FRONTIER · BRIAR KING',description:'An enchanted crown of thorns.',symbol:'✳',expected:'imported-boss-Cactoro'},
    {id:'sporecrown',title:'Sporecrown',subtitle:'FRONTIER · SPORE SOVEREIGN',description:'A giant monarch of the mushroom groves.',symbol:'♣',expected:'imported-boss-MushroomKing'},
    {id:'starwyrm',title:'Astravolt',subtitle:'FRONTIER · COMET WYRM',description:'A winged comet of the wilds.',symbol:'✦',expected:'imported-boss-Dragon_Evolved'},
    {id:'tyrant',title:'Oldfang',subtitle:'FRONTIER · TYRANT',description:'An ancient dinosaur predator.',symbol:'♛',expected:'imported-boss-Trex'},
    {id:'spider_queen',title:'Silkfang',subtitle:'FRONTIER · SPIDER QUEEN',description:'An eight-legged queen of the wilds.',symbol:'✳',expected:'imported-boss-Spider'},
    {id:'cyclops',title:'Bront the One-Eyed',subtitle:'FRONTIER · CYCLOPS',description:'An optional highland boss.',symbol:'◉',expected:'imported-boss-Cyclops'},
    {id:'yeti',title:'Snowmaw',subtitle:'FRONTIER · YETI',description:'An optional wandering boss.',symbol:'❄',expected:'imported-boss-Yeti'},
    {id:'gearbark',title:'Gearbark Colossus',subtitle:'OAKRIDGE · GOLEM',description:'The animated golem visual used for the first island monster.',symbol:'♜',expected:'imported-boss-golem'},
    {id:'oni',title:'Kurogane-Oni',subtitle:'SAKURA ZENITH · DEMON',description:'A horned demon visual for the iron ogre of Sakura Zenith.',symbol:'♛',expected:'imported-boss-demon'},
  ],
  hostiles: Object.values(HOSTILE_CREATURES).map(h=>({id:h.id,title:h.name,subtitle:'HOSTILE · NOT CATCHABLE',description:`A dangerous ${h.model.toLowerCase()} that patrols the frontier.`,symbol:'☠',expected:`imported-companion-${h.model}`})),
  props: ['Well','MarketStand','Apple','Fountain','Anvil'].map(id=>({id,title:({Well:'Village well',MarketStand:'Market stall',Apple:'Market apple',Fountain:'Plaza fountain',Anvil:'Blacksmith anvil'} as Record<string,string>)[id],subtitle:'VILLAGE PROP · CC0',description:'A model used in the village.',symbol:'⌂',expected:`imported-village-${id}`})),
};
const $ = <T extends Element>(query: string): T => document.querySelector<T>(query)!;
const view = $<HTMLElement>('#view'), list = $<HTMLElement>('#asset-list'), status = $<HTMLElement>('#model-status');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
view.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x252d25);
const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .7; pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xe8f3dc, 0x36302b, 1.45));
const key = new THREE.DirectionalLight(0xffefd1, 2.6); key.position.set(5, 10, 7); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left=-10; key.shadow.camera.right=10; key.shadow.camera.top=10; key.shadow.camera.bottom=-10; key.shadow.camera.far=40; key.shadow.bias=-.0003; scene.add(key);
const rim = new THREE.DirectionalLight(0xbbd8ad, 1.6); rim.position.set(-6, 5, -5); scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0x303a30,roughness:.95})); floor.rotation.x=-Math.PI/2; floor.position.y=-.08; floor.receiveShadow=true; scene.add(floor);
const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.7,1.78,.12,96),new THREE.MeshStandardMaterial({color:0x444c3d,roughness:.8,metalness:.12})); plinth.position.y=-.08; plinth.receiveShadow=true; scene.add(plinth);
const ring = new THREE.Mesh(new THREE.TorusGeometry(1.53,.012,8,96),new THREE.MeshBasicMaterial({color:0xa08b69})); ring.rotation.x=Math.PI/2; ring.position.y=-.012; scene.add(ring);
const camera = new THREE.PerspectiveCamera(34,1,.03,200);
const controls = new OrbitControls(camera,renderer.domElement); controls.enableDamping=true; controls.enablePan=false; controls.maxPolarAngle=Math.PI/2+.05;
let category: Category='heroes', current: CharacterRig | AnimalRig | MonsterBase | null=null, selected: Entry | null=null;
let propStage: THREE.Group | null=null;
const studioSound=new SoundManager();
let motion: 'idle' | 'walk' = 'idle', selectedAt=0, revision=0, fitHeight=2;
let weaponCategory: 'melee' | 'firearm' = 'melee';

function setView(height: number): void {
  fitHeight=height; const dist=Math.max(3.9,height*2.2); controls.target.set(0,height*.48,0);
  camera.position.set(dist*.22,height*.65,dist); controls.minDistance=Math.max(1.8,height*1.25); controls.maxDistance=height*7+5; controls.update();
  const size=height>3 ? 2.2 : 1; plinth.scale.setScalar(size); ring.scale.setScalar(size);
}
function clean(): void {
  if (propStage) {
    propStage.traverse(o=>{const m=o as THREE.Mesh;if(!m.isMesh)return;m.geometry.dispose();for(const mat of Array.isArray(m.material)?m.material:[m.material])mat.dispose();});
    propStage.removeFromParent(); propStage=null;
  }
  if (!current) return;
  const old=current; current=null; old.root.removeFromParent();
  if (old instanceof CharacterRig) old.disposeImportedHero();
  else if (old instanceof AnimalRig) { old.dispose(); return; }
  else old.disposeImported();
  const geometries=new Set<THREE.BufferGeometry>(), materials=new Set<THREE.Material>();
  old.root.traverse(node=>{const m=node as THREE.Mesh;if(!m.isMesh)return;geometries.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material])materials.add(mat);});
  geometries.forEach(g=>g.dispose()); materials.forEach(m=>m.dispose());
}
function select(entry: Entry): void {
  const turn=++revision; clean(); selected=entry; selectedAt=performance.now(); motion='idle';
  $<HTMLElement>('#model-name').textContent=entry.title; $<HTMLElement>('#model-desc').textContent=entry.description;
  status.textContent='Loading the full model…';
  document.querySelectorAll<HTMLButtonElement>('.actions button').forEach(b=>b.classList.toggle('active',b.dataset.action==='idle'));
  if(category==='heroes') {
    const id=entry.id as HeroClassId, def=classDef(id);
    const rig=new CharacterRig({archetype:'ronin',coatColor:def.swatches[0],trimColor:def.glow});
    const weapon=cloneWeapon(def.equip); weaponCategory=weapon.category;
    rig.previewRig=true; rig.gearOverlay=false; rig.setHeroClass(id,def.swatches[0],def.glow); rig.equipWeaponModel(weapon);
    current=rig; rig.onImportedHeroReady=()=>{if(turn===revision) status.textContent=rig.importedHeroState==='ready'?'Full in-game model · original animations':rig.importedHeroState==='loading'?'Loading the full model…':'Model unavailable · showing fallback';};
    scene.add(rig.root);setView(2.15);
  } else if(category==='hostiles') {
    const h=HOSTILE_CREATURES[entry.id];const rig=new AnimalRig(h.rig,{importedKind:h.model,tint:h.tint});current=rig;rig.root.visible=false;scene.add(rig.root);setView(3.3); controls.target.y=.9; camera.position.y=1.6; controls.update();
  } else if(category==='props') {
    propStage=new THREE.Group();scene.add(propStage);addVillageProp(propStage,null,entry.id as 'Well'|'MarketStand'|'Apple'|'Fountain'|'Anvil',[0,0,0],entry.id==='Fountain'?3:2);setView(entry.id==='Fountain'?2:2.8);
  } else if(category==='companions') {
    const rig=new AnimalRig(COMPANIONS_DB[entry.id]); current=rig; rig.root.visible=false; scene.add(rig.root);setView(2);
  } else {
    const rig=createMonster(entry.id); current=rig; rig.root.visible=false; scene.add(rig.root);setView(rig.height);
  }
  document.querySelectorAll<HTMLButtonElement>('.actions button').forEach(b=>b.disabled=category==='props');
  renderList();
}
function renderList(): void {
  list.replaceChildren(...entries[category].map(entry=>{
    const button=document.createElement('button');button.className=`asset-item${entry===selected?' active':''}`;
    button.innerHTML=`<span class="asset-icon">${entry.symbol}</span><span class="asset-copy"><strong>${entry.title}</strong><small>${entry.subtitle}</small></span><span class="asset-arrow">↗</span>`;
    button.addEventListener('click',()=>select(entry));return button;
  }));
  $<HTMLElement>('#count').textContent=String(entries[category].length).padStart(2,'0');
  $<HTMLElement>('#kind-label').textContent=category==='heroes'?'HERO':category==='companions'?'COMPANION':category==='bosses'?'BOSS':category==='hostiles'?'HOSTILE':'VILLAGE PROP';
}
function action(name: string): void {
  if(!current)return;
  if(name==='idle'||name==='walk') {
    motion=name; current.revive();
    document.querySelectorAll<HTMLButtonElement>('.actions button').forEach(b=>b.classList.toggle('active',b.dataset.action===name));
    return;
  }
  if(name==='death') {motion='idle'; current instanceof CharacterRig ? current.playDeath(1.2) : current.die();}
  else if(current instanceof CharacterRig) {
    current.revive(); const weapon=cloneWeapon(classDef(current.heroClass).equip);
    const special=ULT[ultFor(weapon.subType,weapon.category,current.heroClass)];
    const attack: Exclude<RoninAction,'none'>=current.heroClass==='boxer'?'boxer_cross':current.heroClass==='marksman'?'recoil':'slash';
    current.playActionAnimation(name==='dash'?'dodge':name==='special'?special.action as Exclude<RoninAction,'none'>:attack,name==='dash'?.6:name==='special'?Math.min(special.dur,3):1);
  } else {current.revive();current.playAction(name==='dash'?'dodge':name==='special'?'roar':current.attackAction(true),name==='dash'?.6:name==='special'?1.8:1.1);}
  document.querySelectorAll<HTMLButtonElement>('.actions button').forEach(b=>b.classList.toggle('active',b.dataset.action===name));
}
document.querySelectorAll<HTMLButtonElement>('.tab').forEach(button=>button.addEventListener('click',()=>{
  category=button.dataset.category as Category;document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t===button));select(entries[category][0]);
}));
document.querySelectorAll<HTMLButtonElement>('.actions button').forEach(button=>button.addEventListener('click',()=>action(button.dataset.action!)));
document.querySelectorAll<HTMLButtonElement>('[data-creature-sound]').forEach(button=>button.addEventListener('click',()=>studioSound.playCreatureCall(button.dataset.creatureSound, .9)));
$<HTMLButtonElement>('#reset-view').addEventListener('click',()=>{setView(fitHeight);if(category==='hostiles'){controls.target.y=.9;camera.position.y=1.6;controls.update();}});
document.querySelectorAll<HTMLAudioElement>('audio').forEach(audio=>audio.addEventListener('play',()=>document.querySelectorAll<HTMLAudioElement>('audio').forEach(other=>{if(other!==audio)other.pause();})));
const resize=()=>{const width=Math.max(1,view.clientWidth),height=Math.max(1,view.clientHeight);renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();};
new ResizeObserver(resize).observe(view); resize(); select(entries.heroes[0]);
let last=performance.now();
function frame(now: number): void {
  const dt=Math.min((now-last)/1000,.05);last=now;
  if(current instanceof CharacterRig) current.updateLocomotion(dt,motion==='walk'?.55:0,false,false,weaponCategory);
  else if(current) {
    current.updateAnimation(dt,motion==='walk'?.55:0,false);
    if(selected?.expected && !current.root.visible) {
      if(current.root.getObjectByName(selected.expected)){current.root.visible=true;status.textContent='Full in-game model · original animations';}
      else if(now-selectedAt>15000){current.root.visible=true;status.textContent='Model unavailable · showing fallback';}
    }
  }
  if(propStage && selected?.expected) {
    if(propStage.getObjectByName(selected.expected)) status.textContent='Village model · static prop';
    else if(now-selectedAt>15000) status.textContent='Model unavailable';
  }
  controls.update();renderer.render(scene,camera);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
(window as Window & { assetStudio?: unknown }).assetStudio={get category(){return category},get selected(){return selected?.id},get rig(){return current},get status(){return status.textContent}};
