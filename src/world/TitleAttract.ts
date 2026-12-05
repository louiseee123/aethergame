import * as THREE from 'three';
import type { CharacterRig } from './CharacterRig';
import type { WorldEnvironment } from './WorldEnvironment';

/** A non-interactive flythrough of the actual starting island, not a second game or a save. */
export class TitleAttract {
  private elapsed = 0;
  private readonly target = new THREE.Vector3();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  public update(dt: number, camera: THREE.PerspectiveCamera, rig: CharacterRig, world: WorldEnvironment, weapon: 'firearm' | 'melee'): void {
    if (!this.reducedMotion.matches) this.elapsed += dt;
    const t = this.elapsed;
    // A small, continuous circuit on the village road. This moves only the visual rig;
    // the real player's position, controls, inventory, quests and save are untouched.
    const a = t * 0.13;
    const x = 2.3 * Math.sin(a);
    const z = -22 + 6.5 * Math.cos(a);
    const y = world.getTerrainHeight(x, z);
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = Math.atan2(2.3 * Math.cos(a), -6.5 * Math.sin(a));
    rig.updateLocomotion(dt, this.reducedMotion.matches ? 0 : 0.65, false, false, weapon, false);

    // An immediately visible lateral sweep, gentle dolly and drifting look point create
    // parallax against the village. The periodic moves have no cuts or reversal snaps.
    // The hero remains on the menu's open side rather than sliding behind the copy.
    const orbit = 0.10 + 0.35 * Math.sin(t * 0.22);
    const portrait = camera.aspect < 1;
    const distance = 8.5 + 0.65 * Math.sin(t * 0.11);
    const drift = Math.sin(t * 0.22);
    const offset = portrait ? 0.6 * drift : 2.8 + 0.75 * drift;
    // Keep the moving camera inside the roadside lanterns. A soft limit prevents
    // a nearby post crossing in front of the hero without snapping the pan.
    const cameraX = 3.7 * Math.tanh((x + Math.sin(orbit) * distance) / 3.7);
    const cameraZ = z + Math.cos(orbit) * distance;
    const len = Math.hypot(cameraX - x, cameraZ - z);
    const dx = (cameraX - x) / len, dz = (cameraZ - z) / len;
    camera.position.set(cameraX, y + 3.9 + 0.25 * Math.sin(t * 0.052), cameraZ);
    this.target.set(x - dz * offset, y + (portrait ? -2.2 : 1.35) + (portrait ? 0 : 0.12 * Math.sin(t * 0.043)), z + dx * offset);
    camera.lookAt(this.target);
    camera.updateMatrixWorld();
  }
}
