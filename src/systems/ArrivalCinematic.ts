import * as THREE from 'three';
import { VoiceBank } from '../core/VoiceBank';
import { SoundManager } from '../core/SoundManager';
import { CineOverlay } from '../ui/CineOverlay';
import { PlayerController } from './PlayerController';
import { ThirdPersonCameraController } from './ThirdPersonCameraController';
import { ArrivalViewModel } from './ArrivalViewModel';

const smooth = (a: number, b: number, t: number): number => {
  const x = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

/** The opening is entirely from the hero's eyes, from the fall to the first look back at the village. */
export class ArrivalCinematic {
  public active = false;
  private t = 0;
  private landedAt = -1;
  private beat = 0;
  private boxerRoarSpoken = false;
  private skipButton: HTMLButtonElement | null = null;
  private viewModel: ArrivalViewModel | null = null;
  private readonly origin = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private villageYaw = 0;
  private rootWasVisible = true;

  constructor(
    private player: PlayerController,
    private camera: ThirdPersonCameraController,
    private voices: VoiceBank,
    private sound: SoundManager,
    private scene: THREE.Scene,
    private threat: () => { position: THREE.Vector3; voice: string } | null,
    private finish: () => void,
    private onRoar: () => void,
    private prepareCrowd: () => void,
    private restoreCrowd: () => void
  ) {}

  start(): void {
    this.active = true;
    this.prepareCrowd();
    this.t = 0;
    this.landedAt = -1;
    this.beat = 0;
    this.boxerRoarSpoken = false;
    this.rootWasVisible = this.player.rig.root.visible;
    this.origin.copy(this.player.position);
    this.origin.y = this.camera.groundAt(this.origin.x, this.origin.z);
    this.villageYaw = this.player.facingYaw;
    this.viewModel = new ArrivalViewModel(this.scene, this.camera.camera, this.player.rig);
    this.player.rig.root.visible = false;
    this.player.setControlsEnabled(false);
    CineOverlay.begin(0x7dd3fc, '', '', 'bond');
    const button = document.createElement('button');
    button.textContent = 'Skip cinematic  ·  Esc';
    button.className = 'arrival-skip';
    button.addEventListener('click', () => this.skip());
    document.body.appendChild(button);
    this.skipButton = button;
    this.camera.startCinematic((_u, out) => {
      const airborne = this.landedAt < 0;
      const since = airborne ? 0 : this.t - this.landedAt;
      const pos = this.player.position;
      // The falling view tracks the actual player, looking down toward the approaching road.
      out.pos.set(pos.x, pos.y + 1.7, pos.z);
      const target = this.threat()?.position ?? null;
      const threatYaw = target ? Math.atan2(target.x - pos.x, target.z - pos.z) : this.villageYaw;
      const delta = Math.atan2(Math.sin(threatYaw - this.villageYaw), Math.cos(threatYaw - this.villageYaw));
      // Stay in the hero's eyes through the roar: look up from the weapon and sweep
      // across the people scattering immediately in front of the landing spot.
      const panic = smooth(11.7, 12.6, since) * (1 - smooth(19.5, 21.0, since));
      const glance = Math.sin(Math.max(0, since - 12) * 0.65) * 0.18 * panic;
      const yaw = this.villageYaw + delta * 0.12 * panic + (0 - this.villageYaw) * 0.8 * panic + glance;
      this.target.set(out.pos.x + Math.sin(yaw) * 15, out.pos.y, out.pos.z + Math.cos(yaw) * 15);
      if (airborne) {
        this.target.y = this.origin.y + 0.6;
      } else {
        const lookDown = smooth(2.5, 3.8, since) * (1 - smooth(11.7, 12.7, since));
        this.target.y += 0.1 - 2.3 * lookDown;
      }
      // Only after the hero notices the people do we lift out into the wide reveal.
      const reveal = smooth(19.5, 25.3, since);
      out.pos.lerp(new THREE.Vector3(0, this.origin.y + 22, -48), reveal);
      this.target.lerp(new THREE.Vector3(0, this.origin.y + 3, 7), reveal);
      out.look.copy(this.target);
      out.fov = THREE.MathUtils.lerp(airborne ? 74 : 68, 58, reveal);
      const roar = smooth(12.0, 12.35, since) * (1 - smooth(14.3, 16.0, since));
      out.roll = airborne ? Math.sin(this.t * 8) * 0.035 : Math.sin(since * 1.1) * 0.008 + Math.sin(since * 16) * 0.022 * roar;
      out.shake = airborne ? 0.035 : (since < 0.35 ? 0.08 * (1 - since / 0.35) : 0) + 0.32 * roar;
      out.pos.y = Math.max(out.pos.y, this.camera.groundAt(out.pos.x, out.pos.z) + 0.5);
    }, () => Math.min(1, this.t / 30));
  }

  landed(): void {
    if (!this.active) return;
    this.landedAt = this.t;
    CineOverlay.flash(0xc9eeff, 550, 0.65);
  }

  update(dt: number): void {
    if (!this.active) return;
    this.t += dt;
    const airborne = this.landedAt < 0;
    const t = airborne ? 0 : this.t - this.landedAt;
    this.viewModel?.update(airborne ? this.t : t, airborne);
    const townReveal = !airborne && t >= 20.5;
    this.viewModel?.setVisible(airborne || t < 19.5);
    this.player.rig.root.visible = townReveal ? this.rootWasVisible : false;
    if (airborne) return;
    if (t >= 1 && this.beat < 1) {
      this.beat = 1;
      if (this.player.rig.heroClass === 'boxer') {
        CineOverlay.say('Hala, bai, nganong naabot man ko diri, yawa?', 5000);
        this.voices.boxerArrival('arrival');
      } else {
        CineOverlay.say('Where... am I?', 3000);
        this.voices.arrival('where');
      }
    }
    if (t >= 4 && this.beat < 2) {
      this.beat = 2;
      if (this.player.rig.heroClass !== 'boxer') {
        CineOverlay.say('These hands... and this weapon. None of it feels familiar.', 5200);
        this.voices.arrival('hands');
      }
    }
    if (t >= 12 && this.beat < 3) {
      this.beat = 3;
      const threat = this.threat();
      this.sound.playMonsterRoar(1, threat?.voice ?? 'gearbark');
      this.onRoar();
      this.sound.playSlamBoom();
      CineOverlay.say('[A tremendous roar shakes the ground]', 3200);
    }
    if (this.player.rig.heroClass === 'boxer' && t >= 12.6 && !this.boxerRoarSpoken) {
      this.boxerRoarSpoken = true;
      CineOverlay.say('Hala ataya, unsa man to? Yawa na ni ron, nanagan man to sila, boanga, patay ko ani ron!', 9100);
      this.voices.boxerArrival('roar');
    }
    if (t >= 19.5 && this.beat < 4) {
      this.beat = 4;
      if (this.player.rig.heroClass !== 'boxer') {
        CineOverlay.say("Those people down there... they need help. Whatever brought me here, I won't let this realm fall.", 8300);
        this.voices.arrival('realm');
      }
    }
    if (t >= 25 && this.beat < 5) {
      this.beat = 5;
      CineOverlay.showTitle('A new beginning', 'Chronicles of Iron & Aether');
    }
    if (t >= 28.5) this.end();
  }

  skip(): void {
    if (!this.active) return;
    this.player.finishSkyfall();
    this.player.rig.stopActionAnimation();
    this.end();
  }

  private end(): void {
    if (!this.active) return;
    this.active = false;
    this.restoreCrowd();
    this.viewModel?.dispose();
    this.viewModel = null;
    this.player.rig.root.visible = this.rootWasVisible;
    this.voices.stop();
    this.skipButton?.remove();
    this.skipButton = null;
    CineOverlay.end();
    this.camera.endCinematic();
    // Cut out of the first-person head before restoring third-person control; easing from inside the
    // helmet can otherwise fill the screen with the hero's own geometry after a skip.
    this.camera.beginArrivalShot(this.player.position, this.player.facingYaw, 0.8);
    this.finish();
  }
}
