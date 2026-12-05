import * as THREE from 'three';
import { SoundManager } from '../core/SoundManager';
import { CharacterRig } from '../world/CharacterRig';
import { CombatVFX } from '../world/CombatVFX';
import { WorldEnvironment } from '../world/WorldEnvironment';

export type LocomotionMode = 'idle' | 'walk' | 'run' | 'sprint' | 'crouch' | 'dodge' | 'mounted';

/**
 * Where the hero enters every village: on the road at the north gate, turned towards the clock tower and the Astral
 * gate, with the Marshal and the hall beyond the plaza. Neither the well nor the fountain is behind the hero here.
 */
export const ARRIVAL_POINT = { x: -1, z: -8, yaw: (-30 * Math.PI) / 180 };

export class PlayerController {
  public rig: CharacterRig;
  public position: THREE.Vector3 = new THREE.Vector3(ARRIVAL_POINT.x, 0, ARRIVAL_POINT.z);
  public velocityY: number = 0;
  public isGrounded: boolean = true;
  public isCrouching: boolean = false;
  public isWalkingToggle: boolean = false;
  public isMounted: boolean = false;
  public mountSaddleOffset: number = 0;
  public locomotionMode: LocomotionMode = 'idle';
  public facingYaw: number = ARRIVAL_POINT.yaw;
  public lastAnimRatio: number = 0;

  // skyfall arrival: the hero drops out of the sky and lands in a crouch
  private skyfall = false;
  private skyfallTrail = 0;
  private landingTimer = 0;
  /** called once, with the landing spot, the moment a skyfall touches down */
  public onSkyfallLanded: ((pos: THREE.Vector3) => void) | null = null;
  /** called when an Aether-step starts / ends (the camera punches its lens on the way out) */
  public onDodge: ((phase: 'start' | 'end') => void) | null = null;

  // Stamina & Aether-Step Dodge Dash
  public stamina: number = 100;
  public readonly maxStamina: number = 100;
  private dodgeTimer: number = 0;
  private dodgeCooldown: number = 0;
  private dodgeDir: THREE.Vector2 = new THREE.Vector2(0, -1);
  private afterimageTick: number = 0;

  // Virtual Mobile Touch Joystick & Sprint Toggle
  private touchMoveX: number = 0;
  private touchMoveZ: number = 0;
  public mobileSprintLocked: boolean = false;

  private keys: Set<string> = new Set();
  private footstepTimer: number = 0;
  private controlsEnabled: boolean = true;
  private equippedCategory: 'firearm' | 'melee' = 'firearm';

  constructor(
    scene: THREE.Scene,
    private world: WorldEnvironment,
    private sound: SoundManager,
    private vfx: CombatVFX
  ) {
    this.rig = new CharacterRig({
      coatColor: 0x5a463c,
      trimColor: 0xc8d0da,
      hairOrHatColor: 0x2e211c,
      hatType: 'none',
      scale: 1.0,
      archetype: 'ronin',
    });
    this.position.set(ARRIVAL_POINT.x, this.world.getTerrainHeight(ARRIVAL_POINT.x, ARRIVAL_POINT.z), ARRIVAL_POINT.z);
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.facingYaw;
    scene.add(this.rig.root);

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);
      if (!this.controlsEnabled) return;

      if (code === 'KeyC') {
        if (this.isMounted) {
          this.setMounted(false, 0);
        }
        this.isCrouching = !this.isCrouching;
      } else if (code === 'AltLeft' || code === 'CapsLock') {
        this.isWalkingToggle = !this.isWalkingToggle;
      } else if ((code === 'KeyQ' || code === 'ControlLeft') && !e.repeat) {
        this.tryTriggerAetherDodge();
      } else if (code === 'Space' && this.isGrounded) {
        this.isCrouching = false;
        this.velocityY = this.isMounted ? 8.8 : 7.6;
        this.isGrounded = false;
        this.vfx.spawnFootstepDust(this.position, true);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  public get isDodging(): boolean {
    return this.dodgeTimer > 0;
  }

  public setMounted(mounted: boolean, saddleOffset: number): void {
    this.isMounted = mounted;
    this.mountSaddleOffset = mounted ? saddleOffset : 0;
    if (mounted) {
      this.isCrouching = false;
    }
  }

  /**
   * Battle entry while mounted: the hero comes off the saddle. The saddle's height becomes a short drop to the ground,
   * so the hero is never left hanging at riding height.
   */
  public dismountForDuel(): void {
    if (this.skyfall) return;
    if (this.isMounted) {
      this.position.y += this.mountSaddleOffset;
      this.setMounted(false, 0);
      this.isGrounded = false;
    }
    // a jump caught in mid-air ends right here: no more climbing, straight down to the ground
    if (!this.isGrounded) this.velocityY = Math.min(this.velocityY, 0);
    this.dodgeTimer = 0; // a spur burst in progress ends with the ride
    const ground = this.world.getTerrainHeight(this.position.x, this.position.z);
    if (this.position.y < ground) this.position.y = ground;
  }

  /** Feet on the ground right now (the duel proper begins: whatever was still in the air is put down) */
  public settleOnGround(): void {
    if (this.skyfall) return;
    if (this.isMounted) this.setMounted(false, 0);
    const ground = this.world.getTerrainHeight(this.position.x, this.position.z);
    const wasAir = !this.isGrounded || this.position.y > ground + 0.02;
    this.position.y = ground;
    this.velocityY = 0;
    this.isGrounded = true;
    if (wasAir) {
      this.landingTimer = Math.max(this.landingTimer, 0.2);
      this.vfx.spawnFootstepDust(this.position, true);
    }
    this.rig.root.position.set(this.position.x, ground, this.position.z);
  }

  public setTouchMoveVector(x: number, z: number): void {
    this.touchMoveX = x;
    this.touchMoveZ = z;
  }

  public triggerTouchJump(): void {
    if (!this.controlsEnabled || !this.isGrounded) return;
    this.isCrouching = false;
    this.velocityY = this.isMounted ? 8.8 : 7.6;
    this.isGrounded = false;
    this.vfx.spawnFootstepDust(this.position, true);
  }

  public triggerTouchDodge(): void {
    if (!this.controlsEnabled) return;
    this.tryTriggerAetherDodge();
  }

  public toggleTouchStealth(): boolean {
    if (!this.controlsEnabled) return this.isCrouching;
    if (this.isMounted) {
      this.setMounted(false, 0);
    }
    this.isCrouching = !this.isCrouching;
    return this.isCrouching;
  }

  public toggleMobileSprint(): boolean {
    this.mobileSprintLocked = !this.mobileSprintLocked;
    return this.mobileSprintLocked;
  }

  private tryTriggerAetherDodge(): void {
    if (this.dodgeTimer > 0 || this.dodgeCooldown > 0 || this.stamina < 24) return;
    if (this.isMounted) {
      // Mounted spur burst!
      this.stamina = Math.max(0, this.stamina - 24);
      this.dodgeTimer = 0.28;
      this.dodgeCooldown = 0.7;
      this.dodgeDir.set(Math.sin(this.facingYaw), Math.cos(this.facingYaw));
      this.sound.playDodgeWhoosh();
      this.vfx.spawnAuraRing(this.position, 0x2dd4bf);
      return;
    }

    this.isCrouching = false;
    this.stamina = Math.max(0, this.stamina - 28);
    this.dodgeTimer = 0.26;
    this.dodgeCooldown = 0.65;
    this.afterimageTick = 0;
    this.dodgeDir.set(Math.sin(this.facingYaw), Math.cos(this.facingYaw));
    // the body animation outlasts the burst by a beat: the last quarter is the heel plant, skid and rise
    this.rig.playActionAnimation('dodge', 0.34);
    this.sound.playDodgeWhoosh();
    this.vfx.spawnDashBurst(this.position, this.facingYaw, 0x38bdf8);
    this.onDodge?.('start');
  }

  /** true while the hero is dropping in from the sky */
  public get isArriving(): boolean {
    return this.skyfall;
  }

  /**
   * Drop the hero in from `height` metres above the ground at (x, z), facing `yaw`. Input is ignored until the
   * landing; `onSkyfallLanded` fires on touchdown (shockwave, camera shake, ...).
   */
  public beginSkyfall(x: number, z: number, yaw: number, height = 12): void {
    const ground = this.world.getTerrainHeight(x, z);
    this.position.set(x, ground + Math.max(2, height), z);
    this.facingYaw = yaw;
    this.velocityY = -5;
    this.isGrounded = false;
    this.isCrouching = false;
    this.skyfall = true;
    this.skyfallTrail = 0;
    this.landingTimer = 0;
    this.locomotionMode = 'idle';
    this.lastAnimRatio = 0;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = yaw;
  }

  /** Skipping the opening must never leave the hero suspended in the air. */
  public finishSkyfall(): void {
    if (!this.skyfall) return;
    this.skyfall = false;
    this.position.y = this.world.getTerrainHeight(this.position.x, this.position.z);
    this.velocityY = 0;
    this.isGrounded = true;
    this.rig.root.position.copy(this.position);
  }

  public setControlsEnabled(enabled: boolean): void {
    this.controlsEnabled = enabled;
    if (!enabled) {
      this.touchMoveX = this.touchMoveZ = 0;
      this.locomotionMode = 'idle';
      this.lastAnimRatio = 0;
    }
  }

  public setEquippedCategory(cat: 'firearm' | 'melee'): void {
    this.equippedCategory = cat;
  }

  public faceTowards(target: THREE.Vector3): void {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    this.facingYaw = Math.atan2(dx, dz);
    this.rig.root.rotation.y = this.facingYaw;
  }

  public update(dt: number, cameraYaw: number, inCombatPose: boolean): void {
    if (this.dodgeCooldown > 0) {
      this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    }
    if (this.landingTimer > 0) {
      this.landingTimer = Math.max(0, this.landingTimer - dt);
    }
    // the pose sinks into a crouch while dropping and for a beat after the touchdown
    const crouched = this.isCrouching || this.landingTimer > 0;

    if (this.skyfall) {
      this.velocityY -= 30 * dt;
      this.position.y += this.velocityY * dt;
      this.skyfallTrail -= dt;
      if (this.skyfallTrail <= 0) {
        this.skyfallTrail = 0.045;
        this.vfx.spawnDashAfterimage(this.position, this.facingYaw, 0x7dd3fc);
      }
      const ground = this.world.getTerrainHeight(this.position.x, this.position.z);
      if (this.position.y <= ground) {
        this.position.y = ground;
        this.velocityY = 0;
        this.isGrounded = true;
        this.skyfall = false;
        this.landingTimer = 0.42;
        this.onSkyfallLanded?.(this.position);
      }
      this.rig.root.position.set(this.position.x, this.position.y + this.mountSaddleOffset, this.position.z);
      this.rig.root.rotation.y = this.facingYaw;
      this.rig.updateLocomotion(dt, 0, true, false, this.equippedCategory, false);
      return;
    }

    if (!this.controlsEnabled) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 25 * dt);
      this.lastAnimRatio = 0;
      // a film, a dialogue or a duel can take over in mid-air: the hero still comes down to the ground
      this.fall(dt);
      // During a duel the choreography owns the rendered root. Reapplying the
      // exploration mark here erased lunges and cinematic teleports before render.
      if (!inCombatPose) {
        this.rig.root.position.set(this.position.x, this.position.y + this.mountSaddleOffset, this.position.z);
        this.rig.root.rotation.y = this.facingYaw;
      }
      this.rig.updateLocomotion(dt, 0, crouched, inCombatPose, this.equippedCategory, this.isMounted);
      return;
    }

    // Active Aether-Step Dodge / Mounted Spur Dash
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      const dashSpeed = this.isMounted ? 20.5 : 18.5;
      // the step is swept against the world's colliders in small slices: a dash can never pass through a wall
      this.world.moveWithCollision(
        this.position,
        this.dodgeDir.x * dashSpeed * dt,
        this.dodgeDir.y * dashSpeed * dt,
        0.55
      );

      this.afterimageTick += dt;
      if (this.afterimageTick >= 0.04) {
        this.afterimageTick = 0;
        if (this.isMounted) {
          this.vfx.spawnDashAfterimage(this.position, this.facingYaw, 0x2dd4bf);
        } else {
          this.vfx.spawnDashStreak(this.position, this.facingYaw, 0x38bdf8);
        }
      }
      if (this.dodgeTimer === 0 && !this.isMounted) {
        // skid out of the step: a small ring and dust where the heel dug in
        this.vfx.spawnShockwave(this.position, 0x7dd3fc, 0.5);
        this.onDodge?.('end');
      }

      const groundY = this.world.getTerrainHeight(this.position.x, this.position.z);
      this.position.y = groundY;
      this.rig.root.position.set(
        this.position.x,
        this.position.y + this.mountSaddleOffset,
        this.position.z
      );
      this.rig.root.rotation.y = this.facingYaw;
      this.lastAnimRatio = 1.6;
      this.rig.updateLocomotion(
        dt,
        1.6,
        false,
        false,
        this.equippedCategory,
        this.isMounted
      );
      return;
    }

    let moveX = this.touchMoveX;
    let moveZ = this.touchMoveZ;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const inputMag = Math.min(1, Math.hypot(moveX, moveZ));
    const hasInput = inputMag > 0.08;
    const autoJoystickSprint = Math.hypot(this.touchMoveX, this.touchMoveZ) > 0.88;
    const wantsSprint =
      (this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.mobileSprintLocked ||
        autoJoystickSprint) &&
      !this.isCrouching &&
      this.stamina > 4;

    let speed = 0;
    let animRatio = 0;

    if (hasInput) {
      if (this.isMounted) {
        speed = (wantsSprint ? 15.2 : 11.4) * inputMag;
        animRatio = (wantsSprint ? 1.55 : 1.1) * inputMag;
        this.locomotionMode = 'mounted';
        if (wantsSprint) {
          this.stamina = Math.max(0, this.stamina - 10 * dt);
        } else {
          this.stamina = Math.min(this.maxStamina, this.stamina + 16 * dt);
        }
      } else if (this.isCrouching) {
        speed = 3.8 * inputMag;
        animRatio = 0.45 * inputMag;
        this.locomotionMode = 'crouch';
        this.stamina = Math.min(this.maxStamina, this.stamina + 20 * dt);
      } else if (wantsSprint) {
        speed = 10.8 * inputMag;
        animRatio = 1.45 * inputMag;
        this.locomotionMode = 'sprint';
        this.stamina = Math.max(0, this.stamina - 15 * dt);
      } else if (this.isWalkingToggle || inputMag < 0.55) {
        speed = 4.2 * Math.max(0.55, inputMag);
        animRatio = 0.55;
        this.locomotionMode = 'walk';
        this.stamina = Math.min(this.maxStamina, this.stamina + 22 * dt);
      } else {
        speed = 7.4 * inputMag;
        animRatio = 1.0 * inputMag;
        this.locomotionMode = 'run';
        this.stamina = Math.min(this.maxStamina, this.stamina + 18 * dt);
      }

      // Compute camera-relative movement direction
      const inputAngle = Math.atan2(moveX, moveZ);
      const worldMoveAngle = cameraYaw + inputAngle;
      const dirX = Math.sin(worldMoveAngle);
      const dirZ = Math.cos(worldMoveAngle);
      this.dodgeDir.set(dirX, dirZ);

      this.world.moveWithCollision(this.position, dirX * speed * dt, dirZ * speed * dt, 0.55);

      // Smoothly rotate character towards movement direction (+Z local forward)
      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * Math.min(1, dt * 13);

      // Footsteps & dust puffs
      if (this.isGrounded) {
        this.footstepTimer -= dt * (wantsSprint || this.isMounted ? 1.65 : this.isCrouching ? 0.65 : 1.0);
        if (this.footstepTimer <= 0) {
          this.footstepTimer = 0.34;
          if (!this.isCrouching) {
            this.sound.playFootstep(wantsSprint || this.isMounted);
            if (wantsSprint || this.isMounted) {
              this.vfx.spawnFootstepDust(this.position, this.isMounted);
            }
          }
        }
      }
    } else {
      this.locomotionMode = this.isMounted ? 'mounted' : this.isCrouching ? 'crouch' : 'idle';
      this.stamina = Math.min(this.maxStamina, this.stamina + 24 * dt);
    }

    // Gravity & Jump ground clamping
    this.fall(dt);

    this.lastAnimRatio = animRatio;
    this.rig.root.position.set(
      this.position.x,
      this.position.y + this.mountSaddleOffset,
      this.position.z
    );
    this.rig.root.rotation.y = this.facingYaw;
    this.rig.updateLocomotion(
      dt,
      animRatio,
      crouched,
      false,
      this.equippedCategory,
      this.isMounted
    );
  }

  /** gravity: the hero drops until the island's ground catches them (a landing kicks up dust and a short crouch) */
  private fall(dt: number): void {
    const groundY = this.world.getTerrainHeight(this.position.x, this.position.z);
    if (!this.isGrounded || this.position.y > groundY + 0.01) {
      this.velocityY -= 19.5 * dt;
      this.position.y += this.velocityY * dt;
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocityY = 0;
        this.isGrounded = true;
        this.landingTimer = Math.max(this.landingTimer, 0.18);
        this.vfx.spawnFootstepDust(this.position, true);
      }
    } else {
      this.position.y = groundY;
    }
  }
}
