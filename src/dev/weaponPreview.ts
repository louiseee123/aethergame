// Dev-only harness (served at /weapon-preview.html): shows one weapon model on its own with the grip origin and
// +X/+Y/+Z axes marked, so the bespoke weapon builders can be checked from any angle.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { cloneWeapon } from '../data/weapons';
import { buildGreatsword, buildRevolver, buildScythe } from '../world/ronin/WeaponModels';

const params = new URLSearchParams(location.search);
const width = Number(params.get('w') ?? 640);
const height = Number(params.get('h') ?? 640);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(width, height);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x30343b);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.62;
scene.add(new THREE.HemisphereLight(0xeef6ff, 0x55493a, 0.88));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.38);
sun.position.set(4, 7, 5);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(30, width / height, 0.02, 50);
const holder = new THREE.Group();
scene.add(holder);

const axes = new THREE.Group();
const mk = (dir: THREE.Vector3, col: number): void => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 6), new THREE.MeshBasicMaterial({ color: col }));
  m.position.copy(dir.clone().multiplyScalar(0.25));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  axes.add(m);
};
mk(new THREE.Vector3(1, 0, 0), 0xff4444);
mk(new THREE.Vector3(0, 1, 0), 0x44ff44);
mk(new THREE.Vector3(0, 0, 1), 0x4488ff);
const handBall = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffff00 }));
axes.add(handBall);
scene.add(axes);

const muzzle = new THREE.Object3D();
const muzzleDot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff00ff }));
let trailDot: THREE.Mesh | null = null;

const view = { yaw: 90, pitch: 10, dist: 2.4, tx: 0, ty: 0, tz: 0.3, fov: 30, axes: true };

function applyView(): void {
  camera.fov = view.fov;
  camera.updateProjectionMatrix();
  const yaw = THREE.MathUtils.degToRad(view.yaw);
  const pitch = THREE.MathUtils.degToRad(view.pitch);
  camera.position.set(
    view.tx + Math.sin(yaw) * Math.cos(pitch) * view.dist,
    view.ty + Math.sin(pitch) * view.dist,
    view.tz + Math.cos(yaw) * Math.cos(pitch) * view.dist
  );
  camera.lookAt(view.tx, view.ty, view.tz);
  axes.visible = view.axes;
  muzzleDot.visible = view.axes;
  if (trailDot) trailDot.visible = view.axes;
}

const api = {
  ready: true,
  show(id: string): void {
    holder.clear();
    muzzle.removeFromParent();
    muzzleDot.removeFromParent();
    trailDot?.removeFromParent();
    trailDot = null;
    const w = cloneWeapon(id, 0);
    let g: THREE.Group;
    if (w.subType === 'Revolver') g = buildRevolver(w, muzzle);
    else if (w.subType === 'Heavy Blade') g = buildGreatsword(w, muzzle);
    else g = buildScythe(w, muzzle);
    holder.add(g);
    muzzle.add(muzzleDot);
    const tb = g.userData.trailBase as THREE.Object3D | undefined;
    if (tb) {
      trailDot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0x00ffff }));
      tb.add(trailDot);
    }
  },
  setView(v: Partial<typeof view>): void {
    Object.assign(view, v);
  },
  shot(): void {
    applyView();
    renderer.render(scene, camera);
  },
};
(window as unknown as { wp: typeof api }).wp = api;
api.show(params.get('weapon') ?? 'voidreaper_scythe');
api.shot();
