import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const characters = ['Warrior', 'Ranger', 'Wizard', 'Rogue', 'Cleric', 'Monk'] as const;
const models = new Map<string, Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>>();
const picker = document.querySelector<HTMLSelectElement>('#character')!;
const animation = document.querySelector<HTMLSelectElement>('#animation')!;
const status = document.querySelector<HTMLElement>('#status')!;
const title = document.querySelector<HTMLElement>('#title')!;
const view = document.querySelector<HTMLElement>('#view')!;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202738);
scene.add(new THREE.HemisphereLight(0xf1f3ff, 0x554436, 2.2));
const key = new THREE.DirectionalLight(0xffe9cc, 2.5); key.position.set(3, 6, 5); scene.add(key);
const fill = new THREE.DirectionalLight(0x9db7ff, 1); fill.position.set(-4, 3, -2); scene.add(fill);
const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.72, .12, 64), new THREE.MeshStandardMaterial({color:0x444b5b, roughness:.85})); floor.position.y=-.07; scene.add(floor);
const renderer = new THREE.WebGLRenderer({antialias:true}); renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.outputColorSpace=THREE.SRGBColorSpace; view.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(38, 1, .01, 100); camera.position.set(2.4, 1.8, 4.4);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 1, 0); controls.minDistance=2; controls.maxDistance=8; controls.enableDamping=true; controls.update();
let displayed: THREE.Group | null = null, mixer: THREE.AnimationMixer | null = null, clips: THREE.AnimationClip[] = [], current = '', revision = 0;
const loader = new GLTFLoader();
function load(name: string) {
  let asset = models.get(name);
  if (!asset) { asset = loader.loadAsync(`${import.meta.env.BASE_URL}assets/quaternius-rpg/${name}.gltf`); models.set(name, asset); asset.catch(() => models.delete(name)); }
  return asset;
}
function play(name: string): void {
  if (!mixer || !displayed) return;
  const clip = clips.find(c => c.name === name); if (!clip) return;
  mixer.stopAllAction();
  const action = mixer.clipAction(clip); action.reset();
  if (name === 'Death') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
  action.play(); current=name;
}
async function show(name: string): Promise<void> {
  if (!characters.includes(name as typeof characters[number])) return;
  const request = ++revision; title.textContent = `${name} · Quaternius`; status.textContent = 'Loading original model…'; animation.disabled=true;
  try {
    const gltf = await load(name); if (request !== revision) return;
    if (displayed) { mixer?.stopAllAction(); scene.remove(displayed); }
    const root = gltf.scene; root.updateMatrixWorld(true);
    // Imported files vary in scale and pivot. Normalize uniformly without changing the rig.
    root.position.set(0,0,0); root.scale.setScalar(1); root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root); const size=box.getSize(new THREE.Vector3()); const center=box.getCenter(new THREE.Vector3());
    const scale = 1.9 / Math.max(size.y, .001); root.scale.setScalar(scale); root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    root.traverse(obj => { if ((obj as THREE.Mesh).isMesh) { obj.castShadow=true; obj.receiveShadow=true; } });
    displayed=root; scene.add(root); clips=gltf.animations; mixer=new THREE.AnimationMixer(root);
    animation.replaceChildren(...clips.map(clip => { const option=document.createElement('option'); option.value=clip.name; option.textContent=clip.name.replaceAll('_',' '); return option; }));
    const initial=clips.find(c=>c.name==='Idle')?.name ?? clips[0]?.name;
    if (initial) { animation.value=initial; play(initial); }
    animation.disabled=clips.length===0;
    status.textContent = `${clips.length} original animations · Drag to rotate`;
  } catch (error) { if (request === revision) { status.textContent='Model could not be loaded.'; console.error(error); } }
}
picker.addEventListener('change',()=>void show(picker.value));
animation.addEventListener('change',()=>play(animation.value));
window.addEventListener('resize',resize);
function resize(): void { const w=view.clientWidth, h=view.clientHeight || view.parentElement!.clientHeight; renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
view.style.width='100%'; view.style.height='100%'; resize();
let then=performance.now();
function frame(now:number):void { const dt=Math.min((now-then)/1000,.05); then=now; mixer?.update(dt); controls.update(); renderer.render(scene,camera); requestAnimationFrame(frame); }
requestAnimationFrame(frame); void show(picker.value);
// Exposed for the browser smoke test, not used by the game.
(window as Window & { characterLab?: unknown }).characterLab = { get current() { return current; }, get model() { return displayed?.name; } };
