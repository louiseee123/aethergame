import * as THREE from 'three';
import type { SoundManager } from '../core/SoundManager';
import { CineOverlay } from '../ui/CineOverlay';
import type { PlayerController } from './PlayerController';
import type { ThirdPersonCameraController } from './ThirdPersonCameraController';

/** After the Sovereign falls, a distant monster answers from its sealed lair. */
export class AftermathCinematic {
  public active = false;
  private elapsed = 0;
  private sounded = false;
  private button: HTMLButtonElement | null = null;
  private readonly hero = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private voice = 'gearbark';
  private fallen = false;
  private done: () => void = () => {};
  constructor(private readonly camera: ThirdPersonCameraController, private readonly sound: SoundManager, private readonly player: PlayerController) {}

  start(target: THREE.Vector3, voice: string, fallen: boolean, done: () => void): void {
    this.elapsed = 0; this.sounded = false; this.active = true; this.voice = voice; this.fallen = fallen; this.done = done;
    this.hero.copy(this.player.position);
    this.direction.subVectors(target, this.hero).setY(0);
    if (this.direction.lengthSq() < 0.01) this.direction.set(0, 0, 1);
    this.direction.normalize();
    this.player.setControlsEnabled(false);
    CineOverlay.begin(0xc47b48, '', '', 'menace');
    const button = document.createElement('button');
    button.className = 'arrival-skip'; button.textContent = 'Skip cinematic  ·  Esc';
    button.addEventListener('click', () => this.skip());
    document.body.appendChild(button); this.button = button;
    this.camera.startCinematic((_u, out) => {
      const t = this.elapsed;
      out.pos.copy(this.hero).addScaledVector(this.direction, -4.7);
      out.pos.y = Math.max(this.hero.y + 2.7, this.camera.groundAt(out.pos.x, out.pos.z) + 0.8);
      out.look.copy(this.hero).addScaledVector(this.direction, 45); out.look.y = this.hero.y + 2.0;
      const roar = THREE.MathUtils.smoothstep(t, 1.0, 1.35) * (1 - THREE.MathUtils.smoothstep(t, 3.2, 4.7));
      out.fov = 53 + 5 * roar; out.shake = 0.3 * roar; out.roll = Math.sin(t * 15) * 0.025 * roar;
    }, () => Math.min(1, this.elapsed / 5.8));
  }
  update(dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;
    if (!this.sounded && this.elapsed >= 1) {
      this.sounded = true;
      this.sound.playMonsterRoar(1, this.voice);
      this.sound.playSlamBoom();
      CineOverlay.say(this.fallen ? '[A final roar shakes the world]' : '[A distant roar shakes the ground]', 3300);
      CineOverlay.showTitle(this.fallen ? 'The monster falls' : 'The sealed lair', this.fallen ? 'The world trembles' : 'Something answers');
    }
    if (this.elapsed >= 5.8) this.skip();
  }
  skip(): void {
    if (!this.active) return;
    this.active = false;
    this.button?.remove(); this.button = null;
    CineOverlay.end(); this.camera.endCinematic(); this.camera.setExplorationMode();
    this.done();
  }
}
