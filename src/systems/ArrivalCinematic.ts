import * as THREE from 'three';
import { VoiceBank } from '../core/VoiceBank';
import { SoundManager } from '../core/SoundManager';
import { CineOverlay } from '../ui/CineOverlay';
import { PlayerController } from './PlayerController';
import { ThirdPersonCameraController } from './ThirdPersonCameraController';

const smooth = (a: number, b: number, t: number): number => {
  const x = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

/** A third-person arrival: follow the fall, meet the hero, then reveal the village's reaction. */
export class ArrivalCinematic {
  public active = false;
  private t = 0;
  private landedAt = -1;
  private beat = 0;
  private boxerRoarSpoken = false;
  private skipButton: HTMLButtonElement | null = null;
  private inspectionStarted = false;
  private readonly origin = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private villageYaw = 0;
  private rootWasVisible = true;

  constructor(
    private player: PlayerController,
    private camera: ThirdPersonCameraController,
    private voices: VoiceBank,
    private sound: SoundManager,
    _scene: THREE.Scene,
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
    this.inspectionStarted = false;
    this.rootWasVisible = this.player.rig.root.visible;
    this.origin.copy(this.player.position);
    this.origin.y = this.camera.groundAt(this.origin.x, this.origin.z);
    this.villageYaw = this.player.facingYaw;
    // Render the actual selected class throughout the sequence; no camera-space proxy arms.
    this.player.rig.root.visible = this.rootWasVisible;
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
      const portraitScreen = window.innerWidth < window.innerHeight;
      const forward = new THREE.Vector3(Math.sin(this.villageYaw), 0, Math.cos(this.villageYaw));
      const right = new THREE.Vector3(forward.z, 0, -forward.x);
      // A three-quarter tracking shot keeps the entire falling hero in view.
      out.pos.copy(pos).addScaledVector(forward, -7.2).addScaledVector(right, 3.2);
      out.pos.y += 3.5;
      this.target.copy(pos).add(new THREE.Vector3(0, 1.15, 0));
      let fov = 55;
      if (!airborne) {
        // Circle gently around the hero for their first look at this new body.
        const inspect = smooth(1.2, 4.6, since) * (1 - smooth(10.0, 12.8, since));
        // Orbit around the hero rather than lerping through their head/body.
        const crowd = smooth(10.0, 13.0, since);
        const behindAngle = Math.atan2(3.2, -7.2);
        const frontAngle = Math.atan2(3.8, 4.2);
        const angle = THREE.MathUtils.lerp(behindAngle, frontAngle, inspect);
        const distance = THREE.MathUtils.lerp(THREE.MathUtils.lerp(Math.hypot(7.2, 3.2), Math.hypot(4.2, 3.8), inspect), Math.hypot(9, 4.2), crowd);
        out.pos.copy(pos).addScaledVector(forward, Math.cos(angle) * distance).addScaledVector(right, Math.sin(angle) * distance);
        out.pos.y += THREE.MathUtils.lerp(THREE.MathUtils.lerp(3.5, 2.6, inspect), 5.2, crowd);
        this.target.y = pos.y + 1.25;
        const village = new THREE.Vector3(0, this.origin.y + 1.7, 4);
        this.target.lerp(village, crowd * (portraitScreen ? .13 : .45));
        fov = THREE.MathUtils.lerp(52, 60, crowd);
        // Finish on an establishing view before returning control.
        const reveal = smooth(19.5, 25.3, since);
        out.pos.lerp(new THREE.Vector3(0, this.origin.y + 22, -48), reveal);
        this.target.lerp(new THREE.Vector3(0, this.origin.y + 3, 7), reveal);
        fov = THREE.MathUtils.lerp(fov, 58, reveal);
      }
      out.look.copy(this.target);
      out.fov = portraitScreen ? Math.max(fov, 68) : fov;
      const roar = smooth(12.0, 12.35, since) * (1 - smooth(14.3, 16.0, since));
      out.roll = airborne ? Math.sin(this.t * 5) * .012 : Math.sin(since * 1.1) * .004 + Math.sin(since * 16) * .012 * roar;
      out.shake = airborne ? .02 : (since < .35 ? .07 * (1 - since / .35) : 0) + .18 * roar;
      out.pos.y = Math.max(out.pos.y, this.camera.groundAt(out.pos.x, out.pos.z) + .8);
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
    if (t >= 2.4 && !this.inspectionStarted) {
      this.inspectionStarted = true;
      this.player.rig.playActionAnimation('arrival_inspect', 5.5);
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
      this.player.rig.playActionAnimation('hit', .7);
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
    this.player.rig.stopActionAnimation();
    this.player.rig.root.visible = this.rootWasVisible;
    this.voices.stop();
    this.skipButton?.remove();
    this.skipButton = null;
    CineOverlay.end();
    this.camera.endCinematic();
    // Hand back to the normal follow camera without leaving the hero hidden.
    this.camera.beginArrivalShot(this.player.position, this.player.facingYaw, 0.8);
    this.finish();
  }
}
