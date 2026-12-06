import * as THREE from 'three';
import type { CharacterRig } from '../world/CharacterRig';

/** Camera-space copies of the selected hero's forearms, hands and equipped weapon.
 * They are kept separate from the world rig so the head, shoulders and near plane cannot hide them. */
export class ArrivalViewModel {
  private readonly root = new THREE.Group();
  private readonly left = new THREE.Group();
  private readonly right = new THREE.Group();
  private readonly materials = new Set<THREE.Material>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly fingers: THREE.Object3D[] = [];
  private closedHand: THREE.Object3D | null = null;
  private openHand: THREE.Group | null = null;
  private addedCamera = false;
  private readonly camera: THREE.Camera;

  constructor(scene: THREE.Scene, camera: THREE.Camera, rig: CharacterRig) {
    this.camera = camera;
    // The game camera normally has no parent, but its children must be in the render scene.
    if (!camera.parent) {
      scene.add(camera);
      this.addedCamera = true;
    }
    camera.add(this.root);
    this.root.add(this.left, this.right);
    // A transparent-pass depth reset isolates the first-person model from the world depth buffer.
    // Its parts can then depth-test against one another instead of drawing through each other.
    const clearGeo = new THREE.PlaneGeometry(0.01, 0.01);
    const clearMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, depthTest: false, colorWrite: false });
    this.geometries.add(clearGeo);
    this.materials.add(clearMat);
    const clear = new THREE.Mesh(clearGeo, clearMat);
    clear.position.z = -1;
    clear.frustumCulled = false;
    clear.renderOrder = 999;
    clear.onBeforeRender = (renderer) => renderer.clearDepth();
    this.root.add(clear);

    for (const child of rig.leftForearm.children) {
      const copy = child.clone(true);
      rig.restoreArrivalCopy(child, copy);
      if (child === rig.leftHandModel) {
        copy.rotation.set(rig.heroClass === 'boxer' ? Math.PI / 2 : 0, 0, 0);
        copy.scale.multiplyScalar(1.12);
        if (rig.heroClass !== 'boxer') {
          // The gameplay rig uses a closed fist. For the moment of discovery, open that hand
          // while retaining the selected class's bracer, glove material and any extra gauntlet.
          let glove: THREE.Material | null = null;
          copy.traverse((part) => {
            if (!glove && part instanceof THREE.Mesh) glove = Array.isArray(part.material) ? part.material[0] : part.material;
          });
          this.closedHand = copy.children[0] ?? null;
          const castingHand = copy.getObjectByName('casting-open-hand');
          if (castingHand) castingHand.visible = false;
          const offhandWeapon = copy.getObjectByName('offhand-weapon');
          if (offhandWeapon) offhandWeapon.visible = false;
          const source = glove ?? new THREE.MeshStandardMaterial({ color: 0x47404c });
          if (!glove) this.materials.add(source);
          const palm = new THREE.Group();
          const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0): THREE.Mesh => {
            this.geometries.add(geo);
            const mesh = new THREE.Mesh(geo, source);
            mesh.position.set(x, y, z);
            mesh.rotation.z = rz;
            palm.add(mesh);
            return mesh;
          };
          const palmMesh = add(new THREE.SphereGeometry(1, 10, 8), 0, -0.06, 0);
          palmMesh.scale.set(0.082, 0.1, 0.035);
          for (let i = 0; i < 4; i++) {
            const length = [0.095, 0.13, 0.14, 0.11][i];
            const finger = add(new THREE.CapsuleGeometry(0.017, length, 3, 7), (i - 1.5) * 0.037, -0.15 - length * 0.38, 0, (i - 1.5) * 0.045);
            // Bend from the knuckle, not the centre of the finger.
            const pivot = new THREE.Group();
            pivot.position.set(finger.position.x, -0.15, 0);
            finger.position.set(0, -length * 0.38, 0);
            palm.add(pivot);
            pivot.add(finger);
            this.fingers.push(pivot);
          }
          add(new THREE.CapsuleGeometry(0.021, 0.09, 3, 7), -0.09, -0.055, 0, -0.8);
          copy.add(palm);
          this.openHand = palm;
        }
      }
      this.left.add(copy);
    }
    for (const child of rig.rightForearm.children) {
      const copy = child.clone(true);
      rig.restoreArrivalCopy(child, copy);
      if (child === rig.weaponSocket) {
        // The first-person forearm points forward. Turn the grip so the weapon rises into view.
        copy.rotation.set(Math.PI / 2, 0, 0.12);
        const index = rig.weaponModel ? rig.weaponSocket.children.indexOf(rig.weaponModel) : -1;
        const weapon = index >= 0 ? copy.children[index] : null;
        if (weapon && rig.usesFullImportedHero) weapon.visible = false;
        if (weapon) {
          const size = new THREE.Box3().setFromObject(weapon).getSize(new THREE.Vector3());
          const longest = Math.max(size.x, size.y, size.z);
          if (longest > 0.82) weapon.scale.multiplyScalar(0.82 / longest);
        }
      }
      this.right.add(copy);
    }
    // Continue the cloned sleeves below the frame so the hands do not read as floating forearms.
    for (const [upper, forearm, view] of [[rig.leftArm, rig.leftForearm, this.left], [rig.rightArm, rig.rightForearm, this.right]] as const) {
      const sleeve = new THREE.Group();
      for (const child of upper.children) if (child !== forearm) {
        const copy = child.clone(true); rig.restoreArrivalCopy(child, copy); sleeve.add(copy);
      }
      sleeve.rotation.z = Math.PI;
      sleeve.scale.y = 3;
      view.add(sleeve);
    }
    for (const arm of [this.left, this.right]) {
      // Forearms enter from below the frame; their hands rise toward the centre instead of pointing end-on at the lens.
      arm.rotation.x = Math.PI;
      arm.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        // Never alter the shared world materials or geometry. Only the private material copies are disposed.
        const duplicate = (original: THREE.Material): THREE.Material => {
          const mat = original.clone();
          mat.transparent = true; // draw with the depth reset, after the world transparent pass
          mat.opacity = 1;
          mat.depthTest = true;
          mat.depthWrite = true;
          this.materials.add(mat);
          return mat;
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(duplicate) : duplicate(obj.material);
        obj.frustumCulled = false;
        obj.renderOrder = 1000;
        obj.castShadow = false;
        obj.receiveShadow = false;
      });
    }
    // Add a subtle fill to the open glove so individual fingers read against a dark bracer.
    for (const finger of this.fingers) finger.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material as THREE.MeshStandardMaterial;
        if (mat.color) mat.color.lerp(new THREE.Color(0x817b88), 0.22);
      }
    });
  }

  /** Airborne, left-hand inspection, right-hand/weapon inspection, then hands settle as the hero looks around. */
  public update(time: number, airborne: boolean): void {
    const rise = (a: number, b: number): number => {
      const t = THREE.MathUtils.clamp((time - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const leftFocus = rise(2.6, 4) * (1 - rise(7, 8.3));
    const rightFocus = rise(7, 8.3) * (1 - rise(11.6, 13));
    const settle = rise(12.5, 14);
    // Portrait screens have less horizontal space. Pull the arms in rather than cropping the hands off screen.
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const inset = Math.min(1, Math.max(0.55, aspect / 1.15));
    const sway = Math.sin(time * 2.4) * (airborne ? 0.025 : 0.009);
    this.left.position.set(
      THREE.MathUtils.lerp(-0.36 * inset, -0.11 * inset, leftFocus) + sway,
      -0.47 + 0.12 * leftFocus - 0.18 * rightFocus - 0.24 * settle,
      -0.85 - 0.25 * leftFocus
    );
    this.right.position.set(
      THREE.MathUtils.lerp(0.38 * inset, 0.12 * inset, rightFocus) - sway,
      -0.46 + 0.10 * rightFocus - 0.14 * leftFocus - 0.22 * settle,
      -0.88 - 0.40 * rightFocus
    );
    this.left.scale.setScalar(0.98 + 0.18 * leftFocus);
    this.right.scale.setScalar(0.96 + 0.18 * rightFocus);
    if (this.closedHand) this.closedHand.visible = leftFocus < 0.18;
    if (this.openHand) {
      this.openHand.visible = leftFocus >= 0.18;
      this.openHand.scale.y = 0.65 + 0.35 * leftFocus;
    }
    const curl = (0.5 + 0.5 * Math.sin((time - 4.1) * 3.2));
    this.fingers.forEach((finger, i) => { finger.rotation.x = (1 - leftFocus) * 0.9 + leftFocus * (0.12 + curl * (0.65 + i * 0.04)); });
    if (this.openHand) this.openHand.rotation.y = leftFocus * 0.25 * Math.sin((time - 3.5) * 1.4);
    this.left.rotation.z = -0.12 - 0.12 * leftFocus + sway;
    this.right.rotation.z = 0.12 + 0.12 * rightFocus - sway;
  }

  public setVisible(visible: boolean): void { this.root.visible = visible; }

  public dispose(): void {
    this.root.removeFromParent();
    for (const material of this.materials) material.dispose();
    this.materials.clear();
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries.clear();
    if (this.addedCamera) this.camera.removeFromParent();
  }
}
