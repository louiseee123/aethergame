import * as THREE from 'three';
import type { CharacterRig } from '../world/CharacterRig';

/** Cast, five seconds on the water, a strike, then a visibly wriggling catch. */
export const FISHING_CAST = 1.0;
export const FISHING_BOB_END = 6.0;
export const FISHING_REEL_END = 7.35;
export const FISHING_DURATION = 8.0;

export class FishingSequence {
  private elapsed = 0;
  private readonly rod = new THREE.Group();
  private readonly float = new THREE.Group();
  private readonly fish = new THREE.Group();
  private readonly ripple: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly line: THREE.Line;
  private readonly tip = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly weaponVisibility: () => void;
  private finished = false;

  constructor(private readonly scene: THREE.Scene, private readonly rig: CharacterRig, private readonly water: THREE.Vector3) {
    this.weaponVisibility = rig.hideWeaponTemporarily();
    const wood = new THREE.MeshStandardMaterial({ color: 0x996035, roughness: .8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x382a25, roughness: .65 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xbba16a, metalness: .5, roughness: .5 });
    // The socket's +Z is the weapon axis. A tapered, long cane and small reel make the rod unmistakable.
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.018, .055, 2.65, 8), wood);
    shaft.rotation.x = -Math.PI / 2; shaft.position.z = 1.22; this.rod.add(shaft);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(.065, .065, .38, 8), dark);
    grip.rotation.x = Math.PI / 2; grip.position.z = .03; this.rod.add(grip);
    const reel = new THREE.Mesh(new THREE.TorusGeometry(.12, .035, 8, 16), gold);
    reel.position.set(.08, -.12, .28); reel.rotation.y = Math.PI / 2; this.rod.add(reel);
    for (const z of [.55, 1.2, 1.85, 2.45]) {
      const eye = new THREE.Mesh(new THREE.TorusGeometry(.055, .012, 6, 12), gold);
      eye.position.set(0, -.05, z); this.rod.add(eye);
    }
    this.rod.name = 'fishing-rod-in-hand'; (rig.actionHandSocket ?? rig.weaponSocket).add(this.rod);
    const white = new THREE.MeshStandardMaterial({ color: 0xf8f2dc });
    const red = new THREE.MeshStandardMaterial({ color: 0xe64d3e });
    const bob = new THREE.Mesh(new THREE.SphereGeometry(.13, 16, 12), white); this.float.add(bob);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.132, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), red); this.float.add(cap);
    this.float.name = 'fishing-bobber'; scene.add(this.float);
    this.ripple = new THREE.Mesh(new THREE.RingGeometry(.26, .3, 32), new THREE.MeshBasicMaterial({ color: 0xd7faff, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false }));
    this.ripple.name = 'fishing-ripple'; this.ripple.rotation.x = -Math.PI / 2;
    this.ripple.position.copy(water).setY(water.y + .025); scene.add(this.ripple);
    const silver = new THREE.MeshStandardMaterial({ color: 0x81bdc5, metalness: .3, roughness: .4 });
    const belly = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 12), silver);
    belly.scale.set(1.65, .7, .65); this.fish.add(belly);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(.18, .27, 3), silver);
    tail.rotation.z = -Math.PI / 2; tail.position.x = -.39; this.fish.add(tail);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), dark);
    eye.position.set(.2, .07, .13); this.fish.add(eye);
    this.fish.name = 'fishing-catch'; this.fish.visible = false; scene.add(this.fish);
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xd9e8e1 }));
    this.line.frustumCulled = false; this.line.name = 'fishing-line'; scene.add(this.line);
    // Keep the pose alive slightly beyond the sequence so floating-point timer drift cannot cancel a landed catch.
    rig.playActionAnimation('fish', FISHING_DURATION + .25);
    this.updateVisuals();
  }

  /** Returns true exactly once when the fish is landed. */
  update(dt: number): boolean {
    if (this.finished) return false;
    this.elapsed = Math.min(FISHING_DURATION, this.elapsed + Math.max(0, dt));
    this.updateVisuals();
    if (this.elapsed < FISHING_DURATION) return false;
    this.dispose();
    return true;
  }

  private updateVisuals(): void {
    const t = this.elapsed;
    this.rod.updateWorldMatrix(true, false);
    this.tip.set(0, 0, 2.55).applyMatrix4(this.rod.matrixWorld);
    const cast = THREE.MathUtils.smoothstep(t, .28, FISHING_CAST);
    this.end.copy(this.tip).lerp(this.water, cast);
    if (t < FISHING_CAST) this.end.y += Math.sin(cast * Math.PI) * 1.3;
    else if (t < FISHING_BOB_END) this.end.y += .07 * Math.sin(t * 3.2) + .025 * Math.sin(t * 7.1);
    else {
      const reel = THREE.MathUtils.smoothstep(t, FISHING_BOB_END, FISHING_REEL_END);
      const near = this.tip.clone().lerp(this.rig.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)), .65);
      this.end.copy(this.water).lerp(near, reel);
      this.end.y += Math.sin(reel * Math.PI) * 1.15;
      this.fish.visible = true;
      this.fish.position.copy(this.end).add(new THREE.Vector3(0, -.23, 0));
      this.fish.rotation.set(.18 * Math.sin(t * 18), .4 * Math.sin(t * 13), .2 * Math.sin(t * 16));
    }
    this.float.position.copy(this.end);
    this.ripple.visible = t >= FISHING_CAST && t < FISHING_BOB_END + .35;
    const pulse = (Math.max(0, t - FISHING_CAST) % 1.15) / 1.15;
    this.ripple.scale.setScalar((t >= FISHING_BOB_END ? 2.4 : 1) * (1 + pulse));
    this.ripple.material.opacity = .55 * (1 - pulse);
    const a = this.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    a.setXYZ(0, this.tip.x, this.tip.y, this.tip.z);
    a.setXYZ(1, (this.tip.x + this.end.x) / 2, (this.tip.y + this.end.y) / 2 - (t < FISHING_BOB_END ? .24 : .05), (this.tip.z + this.end.z) / 2);
    a.setXYZ(2, this.end.x, this.end.y, this.end.z); a.needsUpdate = true;
  }

  dispose(): void {
    if (this.finished) return;
    this.finished = true;
    this.rod.removeFromParent(); this.float.removeFromParent(); this.fish.removeFromParent(); this.ripple.removeFromParent(); this.line.removeFromParent();
    for (const root of [this.rod, this.float, this.fish, this.ripple, this.line]) root.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of materials) m.dispose();
    });
    this.weaponVisibility();
    if (this.rig.currentAction === 'fish') this.rig.stopActionAnimation();
  }
}
