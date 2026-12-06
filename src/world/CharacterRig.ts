import * as THREE from 'three';
import { ArmorDefinition, HeadgearModelStyle, HeroClassId, WeaponDefinition } from '../core/types';
import { ENCHANTMENTS_DB } from '../data/enchantments';
import { RuneAura, runeHasAura } from './RuneFx';
import { RARITY_CONFIG } from '../data/weapons';
import { buildKatana } from './ronin/RoninModel';
import { measureBlade } from './ronin/BladeCollision';
import { CLASS_SCALE, createHeroSkin } from './chunky/ClassHero';
import { DEFAULT_LOOK, HEIGHT_SCALE, sanitizeLook } from '../data/heroLook';
import type { HeroLook } from '../data/heroLook';
import type { HeroSkin } from './chunky/HeroSkin';
import { loadImportedHero, type ImportedHeroAsset } from './chunky/ImportedHeroAssets';
import { FullImportedHero } from './chunky/FullImportedHero';
import { attachImportedWeapon, disposeImportedWeapon } from './ronin/ImportedWeapon';
import { buildClassWeapon, buildWraithBlade, gauntletCap, boxingGlove, buildBoxingGlove } from './ronin/ClassWeapons';
import { createCreatureSkin } from './chunky';
import { buildGreatsword, buildRevolver, buildScythe } from './ronin/WeaponModels';
import { RoninAnimator } from './ronin/RoninAnimator';
import type { RoninAction } from './ronin/RoninAnimator';
import { FoeModel } from './ronin/FoeModel';
import type { FoeStyle } from './ronin/FoeModel';
import type { HumanoidSkin } from './ronin/Humanoid';

export interface CharacterModelOptions {
  coatColor: number;
  trimColor: number;
  hairOrHatColor?: number;
  hatType?: HeadgearModelStyle;
  scale?: number;
  /** 'ronin' builds the bespoke Wandering-Wind-Ronin hero (bare-chested, rope belt, spiky pauldron...). */
  archetype?: 'ronin' | 'duelist' | 'foe';
  /** appearance for archetype 'foe' (enemy humanoids): outfit chosen by hat, palette, build */
  foeStyle?: FoeStyle;
  /** Optional asset loader for isolated previews and deterministic tests. */
  heroLoader?: (cls: HeroClassId) => Promise<ImportedHeroAsset>;
}

export class CharacterRig {
  public root: THREE.Group = new THREE.Group();
  public bodyPivot: THREE.Group = new THREE.Group();
  public chestGroup: THREE.Group = new THREE.Group();
  public headGroup: THREE.Group = new THREE.Group();
  public headgearSocket: THREE.Group = new THREE.Group();
  public armorSocket: THREE.Group = new THREE.Group();

  public leftArm: THREE.Group = new THREE.Group();
  public leftForearm: THREE.Group = new THREE.Group();
  public rightArm: THREE.Group = new THREE.Group();
  public rightForearm: THREE.Group = new THREE.Group();

  public leftLeg: THREE.Group = new THREE.Group();
  public leftShin: THREE.Group = new THREE.Group();
  public rightLeg: THREE.Group = new THREE.Group();
  public rightShin: THREE.Group = new THREE.Group();

  public weaponSocket: THREE.Group = new THREE.Group();
  public muzzlePoint: THREE.Object3D = new THREE.Object3D();
  /** blade-trail root override (set by bespoke weapon models; null = the weapon socket) */
  public trailBase: THREE.Object3D | null = null;
  /** Second dagger's live trail anchors; null for one-handed equipment. */
  public offhandMuzzlePoint: THREE.Object3D | null = null;
  public offhandTrailBase: THREE.Object3D | null = null;

  private coatMat: THREE.MeshStandardMaterial;
  private trimMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private coatTailMesh: THREE.Mesh;
  private capeMesh: THREE.Mesh | null = null;
  private enchantOrbitGroup: THREE.Group | null = null;
  /** the living aura of the rune imbued in the weapon in hand */
  private runeAura: RuneAura | null = null;
  private gearEnchantHalo: THREE.Mesh | null = null;

  private currentWeaponMesh: THREE.Group | null = null;
  private weaponRevision = 0;
  private weaponRequestedVisible = true;
  private weaponTemporaryHides = 0;
  /** Non-null for the bespoke ronin hero: replaces the duelist mesh set + FK animation (see ./ronin). */
  private ronin: HeroSkin | null = null;
  private importedHero: FullImportedHero | null = null;
  private readonly heroLoader: (cls: HeroClassId) => Promise<ImportedHeroAsset>;
  private importedRevision = 0;
  private pendingProxyVisibility: boolean | null = null;
  /** Whether the full class model is still loading, visible, or unavailable. */
  public importedHeroState: 'loading' | 'ready' | 'fallback' = 'fallback';
  /** Static inventory previews can repaint when the asynchronous model arrives. */
  public onImportedHeroReady: (() => void) | null = null;
  /** the hero class whose body is worn (samurai until chosen) */
  public heroClass: HeroClassId = 'samurai';
  private baseScale = 1;
  private lastWeapon: WeaponDefinition | null = null;
  private lastHat: ArmorDefinition | null = null;
  private lastArmor: ArmorDefinition | null = null;
  /** Whether the head and body gear sockets draw their equipped models. */
  public gearOverlay = true;
  /** Isolated menu rigs use body collision, but must not collide with world terrain or buildings. */
  public previewRig = false;
  private lastCoat = 0x1c1726;
  private lastLook: HeroLook = { ...DEFAULT_LOOK };
  private lastHair = 0x2e211c;
  /** the same gauntlet on the off hand */
  private leftExtra: THREE.Object3D | null = null;
  /** colour of the bolts / arrows of a class ranged weapon (null = the stock tracer) */
  public rangedTint: number | null = null;
  /** 'bow' / 'staff': what the ranged strikes look and sound like (null = a firearm) */
  public rangedKind: 'bow' | 'staff' | null = null;
  private foe: FoeModel | null = null;
  private skin: HumanoidSkin | null = null;
  private roninAnim: RoninAnimator | null = null;
  private walkTime: number = Math.random() * 6;
  private crouchBlend: number = 0;
  private hitFlashTimer: number = 0;
  private flinchTimer: number = 0;
  private actionPoseTimer: number = 0;
  private actionPoseDuration: number = 0.45;
  private actionPoseType: RoninAction = 'none';
  private actionSide = 1;

  constructor(opts: CharacterModelOptions) {
    this.heroLoader = opts.heroLoader ?? loadImportedHero;
    const scale = opts.scale ?? 1.0;
    this.baseScale = scale;
    this.root.scale.setScalar(scale);

    this.coatMat = new THREE.MeshStandardMaterial({
      color: opts.coatColor,
      roughness: 0.48,
      metalness: 0.22,
      side: THREE.DoubleSide,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: opts.trimColor,
      roughness: 0.22,
      metalness: 0.85,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xebbda2,
      roughness: 0.62,
      metalness: 0.04,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: 0xe2dfd7,
      roughness: 0.72,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x3b2314,
      roughness: 0.48,
      metalness: 0.14,
    });
    const aetherCoreMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    });
    const trouserMat = new THREE.MeshStandardMaterial({
      color: 0x1e1d26,
      roughness: 0.72,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x261810,
      roughness: 0.42,
      metalness: 0.18,
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: opts.hairOrHatColor ?? 0x3b2818,
      roughness: 0.52,
      metalness: 0.14,
    });

    this.root.add(this.bodyPivot);

    // Smooth High-Poly Sculpted Waist / Pelvis Capsule
    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.22, 12, 20), trouserMat);
    pelvis.rotation.z = Math.PI / 2;
    pelvis.position.y = 0.74;
    pelvis.castShadow = true;
    this.bodyPivot.add(pelvis);

    // Articulated Upper Chest Group (Sculpted LatheGeometry Heroic V-Taper Coat Torso!)
    this.chestGroup.position.set(0, 0.82, 0);
    this.bodyPivot.add(this.chestGroup);

    const torsoProfile = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.215, 0.02),
      new THREE.Vector2(0.205, 0.16),
      new THREE.Vector2(0.255, 0.36),
      new THREE.Vector2(0.285, 0.54),
      new THREE.Vector2(0.23, 0.63),
      new THREE.Vector2(0.11, 0.65),
    ];
    const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 28), this.coatMat);
    torso.scale.set(1.08, 1.0, 0.76);
    torso.position.y = 0.0;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.chestGroup.add(torso);

    // Crisp Inner Dress-Shirt V-Placket & Cravat Ascot Tie
    const shirtFront = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.28, 16), shirtMat);
    shirtFront.scale.set(1.0, 1.0, 0.45);
    shirtFront.position.set(0, 0.48, 0.165);
    this.chestGroup.add(shirtFront);

    const cravatGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), aetherCoreMat);
    cravatGem.position.set(0, 0.54, 0.198);
    this.chestGroup.add(cravatGem);

    // Swept High-Collar Coat Lapels & Double-Breasted Brass Coat Buttons!
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.165, 0.13, 24, 1, true, Math.PI * 0.22, Math.PI * 1.56),
      this.coatMat
    );
    collar.scale.set(1.05, 1, 0.92);
    collar.position.set(0, 0.66, -0.01);
    const collarTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.175, 0.022, 10, 24, Math.PI * 1.5),
      this.trimMat
    );
    collarTrim.rotation.x = Math.PI / 2;
    collarTrim.rotation.z = Math.PI * 0.75;
    collarTrim.position.set(0, 0.71, -0.01);
    this.chestGroup.add(collar, collarTrim);

    for (const side of [-0.095, 0.095]) {
      const lapel = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.24, 8, 14), this.trimMat);
      lapel.rotation.z = side > 0 ? 0.24 : -0.24;
      lapel.rotation.x = -0.1;
      lapel.position.set(side, 0.45, 0.192);
      this.chestGroup.add(lapel);

      for (let b = 0; b < 3; b++) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), this.trimMat);
        btn.position.set(side * 0.78, 0.18 + b * 0.1, 0.202 - b * 0.004);
        this.chestGroup.add(btn);
      }
    }

    // Diagonal Gunslinger Leather Bandolier + Brass Cartridge Loops + Glowing Aether Lantern Vial!
    const bandolier = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.026, 10, 28), leatherMat);
    bandolier.scale.set(0.92, 1.18, 0.72);
    bandolier.rotation.z = 0.64;
    bandolier.rotation.y = 0.12;
    bandolier.position.set(0, 0.34, 0.01);
    this.chestGroup.add(bandolier);

    for (let c = 0; c < 4; c++) {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.055, 10), this.trimMat);
      shell.rotation.z = -0.6;
      shell.position.set(-0.12 + c * 0.065, 0.46 - c * 0.075, 0.212);
      this.chestGroup.add(shell);
    }

    // Flowing Split Duelist Trenchcoat Tails with Gold Trim Hem!
    this.coatTailMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.235, 0.35, 0.48, 24, 1, true, Math.PI * 0.58, Math.PI * 0.84),
      this.coatMat
    );
    this.coatTailMesh.position.set(0, -0.14, -0.02);
    this.coatTailMesh.castShadow = true;
    const tailHem = new THREE.Mesh(
      new THREE.TorusGeometry(0.345, 0.016, 10, 24, Math.PI * 0.84),
      this.trimMat
    );
    tailHem.rotation.x = Math.PI / 2;
    tailHem.rotation.z = Math.PI * 0.08;
    tailHem.position.set(0, -0.23, 0);
    this.coatTailMesh.add(tailHem);
    this.chestGroup.add(this.coatTailMesh);

    // Sculpted Leather Utility Belt, Ornate Aether-Crest Buckle, Hip Holster & Glowing Hip Lantern!
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.248, 0.095, 28), leatherMat);
    belt.scale.set(1.07, 1, 0.79);
    belt.position.y = 0.03;
    this.chestGroup.add(belt);

    const buckleFrame = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.018, 12, 22), this.trimMat);
    buckleFrame.position.set(0, 0.03, 0.202);
    const buckleCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), aetherCoreMat);
    buckleCore.position.set(0, 0.03, 0.208);
    this.chestGroup.add(buckleFrame, buckleCore);

    // Left Hip Glowing Aether Wayfinder Vial & Right Hip Leather Satchel Pouch
    const lanternCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 14), this.trimMat);
    lanternCap.position.set(0.26, 0.04, 0.05);
    const lanternGlass = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.06, 10, 14), aetherCoreMat);
    lanternGlass.position.set(0.26, -0.02, 0.05);
    const hipPouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.065, 10, 14), leatherMat);
    hipPouch.rotation.z = 0.2;
    hipPouch.position.set(-0.26, -0.01, 0.04);
    this.chestGroup.add(lanternCap, lanternGlass, hipPouch);

    // Layered Regal Shoulder Epaulettes with Braided Rim
    for (const side of [-1, 1]) {
      const epPad = new THREE.Mesh(new THREE.SphereGeometry(0.138, 20, 16), this.coatMat);
      epPad.scale.set(1.15, 0.52, 1.06);
      epPad.position.set(side * 0.33, 0.6, 0);
      const epRim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.022, 10, 22, Math.PI * 1.25), this.trimMat);
      epRim.rotation.x = Math.PI / 2;
      epRim.rotation.z = side > 0 ? -Math.PI * 0.62 : Math.PI * 0.38;
      epRim.position.set(side * 0.34, 0.59, 0);
      this.chestGroup.add(epPad, epRim);
    }

    // Dynamic 3D Body Armor Socket attached to Chest!
    this.chestGroup.add(this.armorSocket);

    // Smooth High-Poly Sculpted Head, Neck, Jawline, Ears, Brows, Eyes & Layered Hair!
    this.headGroup.position.set(0, 0.81, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.105, 0.14, 20), skinMat);
    neck.position.set(0, -0.14, -0.01);
    this.headGroup.add(neck);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.215, 32, 28), skinMat);
    headMesh.scale.set(0.94, 1.07, 0.99);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 16), skinMat);
    chin.scale.set(0.95, 0.82, 1.08);
    chin.position.set(0, -0.11, 0.085);
    this.headGroup.add(chin);

    for (const earX of [-0.2, 0.2]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), skinMat);
      ear.scale.set(0.45, 1.15, 0.78);
      ear.position.set(earX, 0.01, -0.01);
      this.headGroup.add(ear);
    }

    const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.052, 10, 16), skinMat);
    nose.rotation.x = Math.PI * 0.36;
    nose.position.set(0, 0.005, 0.215);
    this.headGroup.add(nose);

    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const irisMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const side of [0.078, -0.078]) {
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.056, 8, 12), this.hairMat);
      brow.rotation.z = Math.PI / 2 + (side > 0 ? -0.15 : 0.15);
      brow.position.set(side, 0.086, 0.196);

      const upperLash = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.048, 6, 10), pupilMat);
      upperLash.rotation.z = Math.PI / 2 + (side > 0 ? -0.06 : 0.06);
      upperLash.position.set(side, 0.055, 0.202);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.038, 18, 14), eyeWhiteMat);
      sclera.scale.set(1.22, 0.88, 0.52);
      sclera.position.set(side, 0.036, 0.192);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 12), irisMat);
      iris.scale.set(1.0, 1.0, 0.55);
      iris.position.set(side, 0.036, 0.208);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), pupilMat);
      pupil.position.set(side, 0.036, 0.218);
      const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 8), catchlightMat);
      catchlight.position.set(side + 0.009, 0.045, 0.223);
      this.headGroup.add(brow, upperLash, sclera, iris, pupil, catchlight);
    }

    const hairDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.234, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.64),
      this.hairMat
    );
    hairDome.rotation.x = -0.24;
    hairDome.position.set(0, 0.028, -0.018);
    this.headGroup.add(hairDome);

    // Swept ExtrudeGeometry JRPG-style Hero Hair Bangs, Side-Locks & Crown Spikes!
    const bangShape = new THREE.Shape();
    bangShape.moveTo(0, 0);
    bangShape.quadraticCurveTo(0.035, -0.06, 0.012, -0.14);
    bangShape.quadraticCurveTo(-0.02, -0.07, -0.028, 0);
    bangShape.closePath();
    const bangGeo = new THREE.ExtrudeGeometry(bangShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });

    for (const [lx, rotZ, rotX, sc] of [
      [-0.135, 0.34, 0.22, 1.1],
      [-0.06, 0.14, 0.18, 1.0],
      [0.02, -0.12, 0.16, 1.08],
      [0.1, -0.28, 0.2, 0.96],
      [0.155, -0.45, 0.26, 1.12],
    ]) {
      const bang = new THREE.Mesh(bangGeo, this.hairMat);
      bang.scale.setScalar(sc);
      bang.position.set(lx, 0.195, 0.185);
      bang.rotation.set(rotX, 0, rotZ);
      this.headGroup.add(bang);
    }

    // Rear feathered neck hair spikes
    for (let k = -2; k <= 2; k++) {
      const napeSpike = new THREE.Mesh(bangGeo, this.hairMat);
      napeSpike.scale.set(1.15, 1.2, 1.0);
      napeSpike.position.set(k * 0.055, 0.02, -0.215);
      napeSpike.rotation.set(-0.48, 0, k * -0.16);
      this.headGroup.add(napeSpike);
    }

    // Dynamic 3D Hat/Helm Socket attached to Head!
    this.headGroup.add(this.headgearSocket);
    this.buildHeadgearStyle(opts.hatType || 'none', 0x241c18, opts.trimColor);
    this.chestGroup.add(this.headGroup);

    // Smooth Capsule Articulated Left Arm (Shoulder + Elbow + Flared Gauntlet Vambrace + Gloved Hand)
    this.leftArm.position.set(0.36, 0.57, 0);
    const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.2, 12, 18), this.coatMat);
    lUpper.position.y = -0.15;
    lUpper.castShadow = true;
    this.leftForearm.position.set(0, -0.31, 0);
    const lLower = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.2, 18), leatherMat);
    lLower.position.y = -0.13;
    lLower.castShadow = true;
    const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.082, 0.075, 18), this.trimMat);
    lCuff.position.y = -0.05;
    const lWristBand = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.015, 10, 18), this.trimMat);
    lWristBand.rotation.x = Math.PI / 2;
    lWristBand.position.y = -0.22;
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 14), leatherMat);
    lHand.scale.set(0.95, 1.15, 0.82);
    lHand.position.y = -0.29;
    const lThumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.04, 8, 10), leatherMat);
    lThumb.rotation.z = -0.5;
    lThumb.position.set(-0.048, -0.28, 0.03);
    this.leftForearm.add(lLower, lCuff, lWristBand, lHand, lThumb);
    this.leftArm.add(lUpper, this.leftForearm);
    this.chestGroup.add(this.leftArm);

    // Smooth Capsule Articulated Right Arm + Gauntlet + Weapon Socket
    this.rightArm.position.set(-0.36, 0.57, 0);
    const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.2, 12, 18), this.coatMat);
    rUpper.position.y = -0.15;
    rUpper.castShadow = true;
    this.rightForearm.position.set(0, -0.31, 0);
    const rLower = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.2, 18), leatherMat);
    rLower.position.y = -0.13;
    rLower.castShadow = true;
    const rCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.082, 0.075, 18), this.trimMat);
    rCuff.position.y = -0.05;
    const rWristBand = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.015, 10, 18), this.trimMat);
    rWristBand.rotation.x = Math.PI / 2;
    rWristBand.position.y = -0.22;
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 14), leatherMat);
    rHand.scale.set(0.95, 1.15, 0.82);
    rHand.position.y = -0.29;
    this.weaponSocket.position.set(0, -0.29, 0.07);
    this.rightForearm.add(rLower, rCuff, rWristBand, rHand, this.weaponSocket);
    this.rightArm.add(rUpper, this.rightForearm);
    this.chestGroup.add(this.rightArm);

    // Smooth Capsule Articulated Legs (Thigh + Brass Poleyn Knee-Plate + Flared Cavalier Boot + Buckles!)
    const buildSmoothLeg = (legGroup: THREE.Group, shinGroup: THREE.Group, xPos: number) => {
      legGroup.position.set(xPos, 0.72, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.098, 0.22, 12, 18), trouserMat);
      thigh.position.y = -0.18;
      thigh.castShadow = true;

      const kneeGuard = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), this.trimMat);
      kneeGuard.scale.set(0.92, 1.08, 0.72);
      kneeGuard.position.set(0, -0.35, 0.045);

      shinGroup.position.set(0, -0.36, 0);
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.078, 0.26, 20), bootMat);
      calf.position.y = -0.13;
      calf.castShadow = true;

      const bootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.094, 0.07, 20), bootMat);
      bootFlare.position.y = -0.02;

      const bootCuff = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.016, 10, 20), this.trimMat);
      bootCuff.rotation.x = Math.PI / 2;
      bootCuff.position.y = 0.01;

      const bootStrap = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.013, 8, 18), this.trimMat);
      bootStrap.rotation.x = Math.PI / 2;
      bootStrap.position.y = -0.2;

      const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.15, 12, 16), bootMat);
      bootFoot.rotation.x = Math.PI / 2;
      bootFoot.scale.set(1.0, 1.0, 0.85);
      bootFoot.position.set(0, -0.285, 0.055);
      bootFoot.castShadow = true;

      shinGroup.add(calf, bootFlare, bootCuff, bootStrap, bootFoot);
      legGroup.add(thigh, kneeGuard, shinGroup);
      this.root.add(legGroup);
    };

    buildSmoothLeg(this.leftLeg, this.leftShin, 0.145);
    buildSmoothLeg(this.rightLeg, this.rightShin, -0.145);

    if (opts.archetype === 'ronin') this.convertToRonin(opts);
    else if (opts.archetype === 'foe') this.convertToFoe(opts);
  }

  /**
   * Swaps the duelist body for the Wandering Wind Ronin. The shared joint groups (chest, head, arms, legs, sockets)
   * are emptied and re-parented into the ronin skeleton so every outside system (combat, mounts, VFX, sockets)
   * keeps working against the exact same public rig API.
   */
  private convertToRonin(opts: CharacterModelOptions): void {
    this.stripDuelistBody();
    // designed at ~2.1 m (with his tall frame + plume); shrink uniformly so he stands ~1.95 m next to the duelists
    this.root.scale.multiplyScalar(0.93);
    this.lastCoat = opts.coatColor;
    this.lastHair = opts.hairOrHatColor ?? this.lastHair;
    this.ronin = createHeroSkin(this.heroClass, this, { coatColor: opts.coatColor, hairColor: opts.hairOrHatColor ?? this.lastHair });
    this.skin = this.ronin;
    this.roninAnim = new RoninAnimator(this, this.ronin, 'ronin', true);
    this.requestImportedHero();
    if (opts.hatType && opts.hatType !== 'none') this.buildHeadgearStyle(opts.hatType, 0x241c18, opts.trimColor);
    this.ronin.setHeadgearEquipped(!!opts.hatType && opts.hatType !== 'none');
  }

  /**
   * Enemy humanoid: the same joint API, skeleton and IK/spring animator as the hero, but a connected, smoothly skinned
   * body in one of seven outfits (see ./ronin/FoeModel).
   */
  private convertToFoe(opts: CharacterModelOptions): void {
    this.stripDuelistBody();
    const style: FoeStyle = opts.foeStyle ?? {
      hat: (opts.hatType && opts.hatType !== 'none' ? opts.hatType : 'bandana') as FoeStyle['hat'],
      coat: opts.coatColor,
      trim: opts.trimColor,
    };
    this.root.scale.multiplyScalar(0.92);
    if (style.creature) {
      // a creature Sovereign: its own chunky body on the same skeleton and animator
      const sk = createCreatureSkin(style.creature, this, style.pal);
      this.skin = sk;
      this.roninAnim = new RoninAnimator(this, sk, sk.persona);
      return;
    }
    this.foe = new FoeModel(this, style);
    this.skin = this.foe;
    this.roninAnim = new RoninAnimator(this, this.foe, this.foe.persona);
  }

  /**
   * Puts on the body of a hero class (start screen picker / loading a save). The rig object, its joints and every
   * reference to it stay valid: the joint groups are emptied and re-parented into the new skin, a fresh animator is
   * made, and the weapon / hat / armour in hand are put back on.
   */
  public setHeroClass(cls: HeroClassId, coat?: number, hair?: number, look?: HeroLook): void {
    if (!this.ronin) return;
    if (coat !== undefined) this.lastCoat = coat;
    if (hair !== undefined) this.lastHair = hair;
    if (look) this.lastLook = sanitizeLook(look);
    if (cls === this.heroClass && coat === undefined && !look) return;
    const rebuild = cls !== this.heroClass;
    this.heroClass = cls;
    if (!rebuild) {
      this.ronin.setCustomization(this.lastCoat, this.lastHair);
      this.ronin.applyLook(this.lastLook);
      this.importedHero?.setAppearance(this.lastCoat, this.lastLook);
      this.importedHero?.suppressOldBody();
      this.applyBodyScale();
      return;
    }
    this.stripDuelistBody();
    this.currentWeaponMesh = null;
    this.leftExtra = null;
    this.offhandMuzzlePoint = this.offhandTrailBase = null;
    this.enchantOrbitGroup = null;
    this.runeAura?.dispose();
    this.runeAura = null;
    this.trailBase = null;
    this.applyBodyScale();
    this.ronin = createHeroSkin(cls, this, { coatColor: this.lastCoat, hairColor: this.lastHair, look: this.lastLook });
    this.skin = this.ronin;
    this.roninAnim = new RoninAnimator(this, this.ronin, 'ronin', true);
    this.equipHeadgearDefinition(this.lastHat);
    this.equipArmorDefinition(this.lastArmor);
    if (this.lastWeapon) this.equipWeaponModel(this.lastWeapon);
    this.requestImportedHero();
  }

  /** the hero's cosmetic look: plate tone, eye colour, helm style, cloak and build */
  public setLook(look: HeroLook): void {
    this.lastLook = sanitizeLook(look);
    this.ronin?.applyLook(this.lastLook);
    this.importedHero?.setAppearance(this.lastCoat, this.lastLook);
    this.importedHero?.suppressOldBody();
    this.applyBodyScale();
  }

  public get heroLook(): HeroLook {
    return this.lastLook;
  }

  /** root scale = the rig's base scale x the class body x the chosen build */
  private applyBodyScale(): void {
    this.root.scale.setScalar(this.baseScale * CLASS_SCALE[this.heroClass] * HEIGHT_SCALE[this.lastLook.height]);
  }

  private revealProxyAfterLoad(): void {
    if (this.pendingProxyVisibility !== null) {
      this.bodyPivot.visible = this.pendingProxyVisibility;
      this.pendingProxyVisibility = null;
    }
  }

  private requestImportedHero(): void {
    const skin = this.ronin, cls = this.heroClass, revision = ++this.importedRevision;
    // Non-browser tools keep the existing gameplay rig as a complete fallback.
    if (!skin || (this.heroLoader === loadImportedHero && (typeof window === 'undefined' || typeof window.fetch !== 'function'))) return;
    // The legacy skeleton still runs as the gameplay/ultimate proxy, but it must not flash
    // on screen while the real model is being fetched or during a quick class switch.
    if (this.pendingProxyVisibility === null) this.pendingProxyVisibility = this.bodyPivot.visible;
    this.bodyPivot.visible = false;
    this.importedHeroState = 'loading';
    void this.heroLoader(cls).then(template => {
      if (revision !== this.importedRevision || this.ronin !== skin || this.heroClass !== cls) return;
      this.importedHero?.dispose(); this.importedHero = null;
      const replacement = new FullImportedHero(template, this, skin, cls);
      this.importedHero = replacement;
      replacement.setAppearance(this.lastCoat, this.lastLook); replacement.setEyeGlow(this.eyeGlowK);
      replacement.setWeaponVisible(this.weaponRequestedVisible && this.weaponTemporaryHides === 0);
      this.importedHeroState = 'ready';
      this.revealProxyAfterLoad();
      this.onImportedHeroReady?.();
    }).catch(error => {
      // Stale loads must not reveal the proxy of a newer class or undo its state.
      if (revision !== this.importedRevision || this.ronin !== skin || this.heroClass !== cls) return;
      this.importedHeroState = 'fallback';
      this.revealProxyAfterLoad();
      this.onImportedHeroReady?.();
      console.warn(`Could not load ${cls} imported character; keeping the original rig.`, error);
    });
  }

  /** Release owned model copies and invalidate in-flight loads (e.g. when a preview closes). */
  public disposeImportedHero(): void {
    this.weaponRevision++;
    this.importedRevision++; this.importedHero?.dispose(); this.importedHero = null;
    this.revealProxyAfterLoad(); this.importedHeroState = 'fallback';
    this.onImportedHeroReady = null;
  }

  /** empties the legacy FK duelist body (joint groups survive and are re-parented into the new skeleton) */
  private stripDuelistBody(): void {
    this.importedRevision++; this.importedHero?.dispose(); this.importedHero = null;
    // Class switching removes the old joint children. Free the rig-owned Blender
    // copies and the dynamic cape before detaching them; source templates remain intact.
    this.bodyPivot.traverse((node) => {
      if ((node as THREE.Mesh).isMesh && (node.userData.blenderArmorOwned || node.userData.rigOwnedGeometry)) {
        (node as THREE.Mesh).geometry.dispose();
      }
    });
    const joints: THREE.Group[] = [
      this.chestGroup,
      this.headGroup,
      this.headgearSocket,
      this.armorSocket,
      this.leftArm,
      this.leftForearm,
      this.rightArm,
      this.rightForearm,
      this.leftLeg,
      this.leftShin,
      this.rightLeg,
      this.rightShin,
      this.weaponSocket,
    ];
    for (const j of joints) {
      j.clear();
      j.removeFromParent();
      j.position.set(0, 0, 0);
      j.rotation.set(0, 0, 0);
      j.scale.set(1, 1, 1);
    }
    this.bodyPivot.clear();
    this.capeMesh = null;
    this.gearEnchantHalo = null;
  }

  public equipHeadgearDefinition(hat: ArmorDefinition | null): void {
    this.lastHat = hat;
    // Head equipment still applies its stats, but heroes no longer display hats or helms.
    if (!this.gearOverlay || this.ronin) {
      this.headgearSocket.clear();
      this.ronin?.setHeadgearEquipped(false);
      return;
    }
    if (!hat) {
      this.buildHeadgearStyle('none', 0, 0);
      return;
    }
    const enchantGlow = hat.enchantmentId ? ENCHANTMENTS_DB[hat.enchantmentId]?.glowColor : undefined;
    this.buildHeadgearStyle(
      hat.visual.headStyle || 'tricorn',
      hat.visual.primaryColor,
      hat.visual.accentColor,
      enchantGlow
    );
  }

  private buildHeadgearStyle(
    hatType: HeadgearModelStyle,
    primaryHex: number,
    accentHex: number,
    enchantGlowHex?: number
  ): void {
    this.headgearSocket.clear();
    if (hatType === 'none') return;

    const mainMat = new THREE.MeshStandardMaterial({
      color: primaryHex,
      roughness: hatType === 'helm' || hatType === 'crown_helm' ? 0.28 : 0.65,
      metalness: hatType === 'helm' || hatType === 'crown_helm' ? 0.8 : 0.2,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      metalness: 0.75,
      roughness: 0.25,
      emissive: enchantGlowHex ?? 0x000000,
      emissiveIntensity: enchantGlowHex ? 0.65 : 0,
    });

    if (hatType === 'tricorn') {
      // Smooth curved Cavalier/Pirate Tricorn with upturned Torus rims & feather!
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), mainMat);
      crown.position.y = 0.19;
      const brimBase = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.41, 0.028, 32), mainMat);
      brimBase.scale.set(1.02, 1, 1.08);
      brimBase.position.y = 0.22;
      brimBase.castShadow = true;
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
        const fold = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 14, 28, Math.PI * 0.85), mainMat);
        fold.position.set(Math.cos(ang) * 0.16, 0.27, Math.sin(ang) * 0.16);
        fold.rotation.y = -ang + Math.PI / 2;
        fold.rotation.x = 0.45;
        this.headgearSocket.add(fold);
      }
      const cockade = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.018, 12, 20), accentMat);
      cockade.position.set(0.2, 0.29, 0.09);
      cockade.rotation.y = Math.PI * 0.35;
      this.headgearSocket.add(crown, brimBase, cockade);
    } else if (hatType === 'tophat') {
      // Sculpted Flared Aristocrat Top Hat + Brass Aether Goggles with Cyan Lenses!
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.37, 0.032, 32), mainMat);
      brim.scale.set(0.94, 1, 1.08);
      brim.position.y = 0.21;
      const brimCurl = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.022, 12, 32), mainMat);
      brimCurl.rotation.x = Math.PI / 2;
      brimCurl.scale.set(0.94, 1.08, 1);
      brimCurl.position.y = 0.22;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.195, 0.36, 28), mainMat);
      top.position.y = 0.39;
      top.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.206, 0.202, 0.058, 28), accentMat);
      band.position.y = 0.25;
      const lensMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      for (const gx of [-0.078, 0.078]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 12, 22), accentMat);
        rim.position.set(gx, 0.27, 0.205);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.046, 16, 12), lensMat);
        lens.scale.set(1, 1, 0.35);
        lens.position.set(gx, 0.27, 0.208);
        this.headgearSocket.add(rim, lens);
      }
      this.headgearSocket.add(brim, brimCurl, top, band);
    } else if (hatType === 'plumed_cavalier') {
      const wideBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.03, 32), mainMat);
      wideBrim.position.y = 0.22;
      wideBrim.rotation.z = 0.14;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.225, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), mainMat);
      crown.position.y = 0.2;
      // Multi-segment curved Ostrich Feather Plume!
      for (let f = 0; f < 4; f++) {
        const feather = new THREE.Mesh(new THREE.CapsuleGeometry(0.042 - f * 0.006, 0.14, 10, 16), accentMat);
        feather.position.set(-0.17 - f * 0.03, 0.33 + f * 0.07, -0.04 - f * 0.09);
        feather.rotation.set(-0.65 - f * 0.22, 0, 0.32);
        this.headgearSocket.add(feather);
      }
      this.headgearSocket.add(wideBrim, crown);
    } else if (hatType === 'helm' || hatType === 'crown_helm') {
      // Smooth Rounded Armet / Sallet Greathelm with Visor Crest & Glowing Eye Slit!
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.252, 28, 22), mainMat);
      dome.scale.set(0.96, 1.08, 1.04);
      dome.position.y = 0.08;
      dome.castShadow = true;
      const cheekGuard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.242, 0.225, 0.22, 24, 1, false, -Math.PI * 0.72, Math.PI * 1.44),
        mainMat
      );
      cheekGuard.position.y = -0.03;
      const crest = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.026, 12, 28, Math.PI), accentMat);
      crest.rotation.y = Math.PI / 2;
      crest.position.y = 0.09;
      const visorSlit = new THREE.Mesh(
        new THREE.TorusGeometry(0.238, 0.022, 10, 24, Math.PI * 0.65),
        new THREE.MeshBasicMaterial({ color: enchantGlowHex ?? 0x38bdf8 })
      );
      visorSlit.rotation.x = Math.PI / 2;
      visorSlit.rotation.z = Math.PI * 0.175;
      visorSlit.position.set(0, 0.045, 0.02);
      this.headgearSocket.add(dome, cheekGuard, crest, visorSlit);
      if (hatType === 'crown_helm') {
        const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.024, 12, 28), accentMat);
        crownRing.rotation.x = Math.PI / 2;
        crownRing.position.y = 0.24;
        this.headgearSocket.add(crownRing);
        for (let i = 0; i < 5; i++) {
          const ang = -0.9 + i * 0.45;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(0.036, i === 2 ? 0.26 : 0.19, 14), accentMat);
          spire.position.set(Math.sin(ang) * 0.22, 0.35, Math.cos(ang) * 0.22);
          spire.rotation.x = 0.12;
          this.headgearSocket.add(spire);
        }
      }
    } else if (hatType === 'hood') {
      // Sculpted Draped Ranger Cowl & Scarf!
      const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.265, 26, 20), mainMat);
      cowl.scale.set(1.02, 1.12, 1.16);
      cowl.position.set(0, 0.07, -0.035);
      const cowlRim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.032, 14, 28), accentMat);
      cowlRim.rotation.x = 0.25;
      cowlRim.position.set(0, 0.04, 0.09);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 16), mainMat);
      tail.rotation.x = -0.85;
      tail.position.set(0, 0.12, -0.28);
      this.headgearSocket.add(cowl, cowlRim, tail);
    } else if (hatType === 'bandana') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.218, 0.038, 14, 28), accentMat);
      band.rotation.x = Math.PI / 2 - 0.1;
      band.position.y = 0.13;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), accentMat);
      knot.position.set(0, 0.11, -0.23);
      this.headgearSocket.add(band, knot);
    }
  }

  public equipArmorDefinition(armor: ArmorDefinition | null): void {
    this.lastArmor = armor;
    this.armorSocket.clear();
    this.capeMesh = null;
    this.gearEnchantHalo = null;
    if (!this.gearOverlay) {
      this.ronin?.setBodyArmorEquipped(false);
      return;
    }
    this.ronin?.setBodyArmorEquipped(!!armor && !!armor.visual.armorStyle && armor.visual.armorStyle !== 'none');

    if (!armor || !armor.visual.armorStyle || armor.visual.armorStyle === 'none') {
      return;
    }

    const style = armor.visual.armorStyle;
    const isMetal =
      style === 'sunspire_plate' || style === 'inquisitor_aegis' || style === 'clockwork_harness';

    const enchant = armor.enchantmentId ? ENCHANTMENTS_DB[armor.enchantmentId] : undefined;

    const mainMat = new THREE.MeshStandardMaterial({
      color: armor.visual.primaryColor,
      metalness: isMetal ? 0.82 : 0.25,
      roughness: isMetal ? 0.24 : 0.65,
      side: THREE.DoubleSide,
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: armor.visual.accentColor,
      metalness: 0.78,
      roughness: 0.22,
      emissive: enchant ? enchant.glowColor : armor.visual.accentColor,
      emissiveIntensity: enchant ? 0.75 : style === 'clockwork_harness' || style === 'inquisitor_aegis' ? 0.5 : 0.1,
    });

    if (style === 'brigandine_vest') {
      // Sculpted Contoured Studded Brigandine Cuirass + Cross-Chest Bandolier!
      const vestShell = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.248, 0.52, 24), mainMat);
      vestShell.scale.set(1.08, 1, 0.78);
      vestShell.position.y = 0.34;
      vestShell.castShadow = true;
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.028, 10, 26), accentMat);
      strap.scale.set(0.95, 1.18, 0.75);
      strap.rotation.z = 0.58;
      strap.position.set(0, 0.35, 0.01);
      for (const sx of [-0.16, 0, 0.16]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), accentMat);
        rivet.position.set(sx, 0.46, 0.215);
        this.armorSocket.add(rivet);
      }
      this.armorSocket.add(vestShell, strap);
    } else if (style === 'clockwork_harness') {
      // Sculpted Artificer Exo-Harness + Glowing Aether Arc-Reactor Core + Twin Steam Cylinders!
      const rigShell = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.255, 0.46, 24), mainMat);
      rigShell.scale.set(1.09, 1, 0.79);
      rigShell.position.y = 0.36;
      const coreBezel = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.02, 12, 24), mainMat);
      coreBezel.position.set(0, 0.39, 0.215);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), accentMat);
      core.scale.set(1, 1, 0.45);
      core.position.set(0, 0.39, 0.218);
      for (const bx of [-0.14, 0.14]) {
        const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.32, 10, 16), mainMat);
        tank.position.set(bx, 0.38, -0.23);
        const gauge = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.012, 8, 18), accentMat);
        gauge.rotation.x = Math.PI / 2;
        gauge.position.set(bx, 0.48, -0.23);
        this.armorSocket.add(tank, gauge);
      }
      this.armorSocket.add(rigShell, coreBezel, core);
    } else if (style === 'shadow_mantle') {
      // Sculpted Draped Phantom Shoulder Mantle + Curved Billowing Cloak!
      const mantle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.39, 0.22, 24, 1, false),
        mainMat
      );
      mantle.scale.set(1.12, 1, 0.8);
      mantle.position.y = 0.55;
      const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accentMat);
      clasp.position.set(0, 0.54, 0.23);
      const capeGeo = new THREE.CylinderGeometry(0.28, 0.48, 0.94, 24, 6, true, Math.PI * 0.65, Math.PI * 0.7);
      const capeMat = mainMat.clone();
      capeMat.side = THREE.DoubleSide;
      const cape = new THREE.Mesh(capeGeo, capeMat);
      cape.position.set(0, 0.12, -0.03);
      cape.castShadow = true;
      this.capeMesh = cape;
      this.armorSocket.add(mantle, clasp, cape);
    } else if (style === 'sunspire_plate' || style === 'inquisitor_aegis') {
      // Sculpted Heroic Knight Breastplate (LatheGeometry) + Layered Winged Pauldrons + Tassets!
      const platePts = [
        new THREE.Vector2(0.24, 0.06),
        new THREE.Vector2(0.265, 0.22),
        new THREE.Vector2(0.325, 0.42),
        new THREE.Vector2(0.28, 0.58),
      ];
      const cuirass = new THREE.Mesh(new THREE.LatheGeometry(platePts, 26), mainMat);
      cuirass.scale.set(1.08, 1, 0.79);
      cuirass.castShadow = true;

      const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), accentMat);
      crest.scale.set(1, 1.3, 0.5);
      crest.position.set(0, 0.41, 0.235);

      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(
          new THREE.SphereGeometry(0.185, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
          mainMat
        );
        pauldron.position.set(side * 0.39, 0.57, 0);
        pauldron.rotation.z = side * -0.35;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.022, 10, 22), accentMat);
        rim.rotation.x = Math.PI / 2;
        rim.rotation.y = side * 0.35;
        rim.position.set(side * 0.39, 0.54, 0);

        // Hip Tasset Plates
        const tasset = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.15, 0.24, 14, 1, true, -0.6, 1.2),
          mainMat
        );
        tasset.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        tasset.rotation.z = side * 0.18;
        tasset.position.set(side * 0.17, -0.05, 0);

        this.armorSocket.add(pauldron, rim, tasset);
      }

      this.armorSocket.add(cuirass, crest);

      if (style === 'inquisitor_aegis') {
        const cloakGeo = new THREE.CylinderGeometry(0.3, 0.54, 1.02, 24, 6, true, Math.PI * 0.62, Math.PI * 0.76);
        const cloakMat = accentMat.clone();
        cloakMat.side = THREE.DoubleSide;
        cloakMat.emissiveIntensity = 0.22;
        const warCloak = new THREE.Mesh(cloakGeo, cloakMat);
        warCloak.position.set(0, 0.09, -0.03);
        warCloak.castShadow = true;
        this.capeMesh = warCloak;
        this.armorSocket.add(warCloak);
      }
    }

    // Add ground/waist arcane enchantment rune ring when Armor is Enchanted!
    if (enchant) {
      const runeRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.52, 0.022, 8, 24),
        new THREE.MeshBasicMaterial({
          color: enchant.glowColor,
          transparent: true,
          opacity: 0.72,
        })
      );
      runeRing.rotation.x = Math.PI / 2;
      runeRing.position.y = -0.76; // Hovers right above boots!
      this.gearEnchantHalo = runeRing;
      this.armorSocket.add(runeRing);
    }
  }

  public setCustomization(coatColor: number, hairColor: number): void {
    this.lastCoat = coatColor;
    this.lastHair = hairColor;
    this.coatMat.color.setHex(coatColor);
    this.hairMat.color.setHex(hairColor);
    this.ronin?.setCustomization(coatColor, hairColor);
    this.importedHero?.setAppearance(this.lastCoat, this.lastLook);
    this.importedHero?.suppressOldBody();
  }

  public equipWeaponModel(weapon: WeaponDefinition): void {
    const weaponRevision = ++this.weaponRevision;
    this.lastWeapon = weapon;
    if (this.currentWeaponMesh) {
      disposeImportedWeapon(this.currentWeaponMesh);
      this.weaponSocket.remove(this.currentWeaponMesh);
    }
    if (this.leftExtra) disposeImportedWeapon(this.leftExtra);
    this.leftExtra?.removeFromParent();
    this.leftExtra = null;
    this.offhandMuzzlePoint = this.offhandTrailBase = null;
    this.rangedTint = null;
    this.rangedKind = null;
    this.enchantOrbitGroup = null;
    this.runeAura?.dispose();
    this.runeAura = null;
    this.trailBase = null;
    let haloAnchor: THREE.Vector3 | null = null;

    const group = new THREE.Group();
    const enchant = weapon.enchantmentId ? ENCHANTMENTS_DB[weapon.enchantmentId] : undefined;

    const primaryMat = new THREE.MeshStandardMaterial({
      color: weapon.visualStyle.primaryColor,
      metalness: weapon.category === 'melee' ? 0.86 : 0.72,
      roughness: 0.22,
      emissive: enchant ? enchant.glowColor : 0x000000,
      emissiveIntensity: enchant ? 0.55 : 0,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: weapon.visualStyle.accentColor,
      metalness: 0.4,
      roughness: 0.55,
    });

    const len = weapon.visualStyle.barrelOrBladeLength;
    const glowMat = new THREE.MeshBasicMaterial({
      color: enchant ? enchant.glowColor : weapon.visualStyle.primaryColor,
    });

    const own = this.skin?.ownWeapon?.(weapon, this.muzzlePoint) ?? null;
    if (own) {
      group.add(own);
    } else if (weapon.subType === 'Light') {
      // No physical implement: a small star suspended just beyond the open casting palm.
      const radiance = new THREE.Group();
      radiance.name = 'conjured-light';
      radiance.position.z = 0.18;
      const color = enchant?.glowColor ?? weapon.visualStyle.primaryColor;
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 1), new THREE.MeshBasicMaterial({ color: 0xfff7dc, toneMapped: false }));
      const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.009, 6, 24), ringMat);
      const cross = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 24), ringMat.clone());
      cross.rotation.x = Math.PI / 2;
      radiance.add(core, ring, cross);
      group.add(radiance);
      this.muzzlePoint.position.set(0, 0, 0.2);
      group.add(this.muzzlePoint);
      this.rangedTint = color;
      this.rangedKind = 'staff';
    } else if (this.heroClass === 'assassin' && weapon.subType === 'Dual Blades') {
      group.add(buildWraithBlade(weapon, this.muzzlePoint, enchant?.glowColor));
    } else if (weapon.subType === 'Revolver') {
      group.add(buildRevolver(weapon, this.muzzlePoint, enchant ? enchant.glowColor : undefined));
    } else if (weapon.subType === 'Heavy Blade') {
      group.add(buildGreatsword(weapon, this.muzzlePoint, enchant ? enchant.glowColor : undefined));
    } else if (weapon.subType === 'Aether Scythe') {
      const scythe = buildScythe(weapon, this.muzzlePoint, enchant ? enchant.glowColor : undefined);
      this.trailBase = (scythe.userData.trailBase as THREE.Object3D | undefined) ?? null;
      haloAnchor = (scythe.userData.haloAnchor as THREE.Vector3 | undefined) ?? null;
      group.add(scythe);
    } else if (weapon.subType === 'Spear' || weapon.subType === 'Bow' || weapon.subType === 'Staff' || weapon.subType === 'Gauntlet' || weapon.subType === 'Wraith Blades') {
      // the class weapons (ronin/ClassWeapons.ts)
      const glow = enchant ? enchant.glowColor : undefined;
      const cw = this.heroClass === 'boxer' && weapon.subType === 'Gauntlet'
        ? buildBoxingGlove(weapon, this.muzzlePoint, glow)
        : buildClassWeapon(weapon, this.muzzlePoint, glow)!;
      this.trailBase = (cw.userData.trailBase as THREE.Object3D | undefined) ?? null;
      haloAnchor = (cw.userData.haloAnchor as THREE.Vector3 | undefined) ?? null;
      group.add(cw);
      if (weapon.subType === 'Staff' || weapon.subType === 'Bow') {
        this.rangedTint = glow ?? (weapon.subType === 'Staff' ? 0xa78bfa : 0xb48cff);
        this.rangedKind = weapon.subType === 'Staff' ? 'staff' : 'bow';
      }
      if (weapon.subType === 'Gauntlet' && this.skin?.leftHand) {
        // the off hand wears the twin of the gauntlet (the left fist is built mirrored)
        const wrap = new THREE.Group();
        wrap.scale.x = -1;
        wrap.add(this.heroClass === 'boxer' ? boxingGlove(weapon, glow) : gauntletCap(weapon, glow));
        this.skin.leftHand.add(wrap);
        this.leftExtra = wrap;
      }
    } else if (weapon.category === 'firearm') {
      // Sculpted ergonomic pistol/rifle grip
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.14, 10, 14), accentMat);
      grip.rotation.x = -0.34;
      grip.position.set(0, -0.04, 0);
      group.add(grip);

      if (weapon.subType === 'Gatling Carbine') {
        // Multi-barrel rotary Gatling assembly!
        const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.28, 18), accentMat);
        receiver.rotation.x = Math.PI / 2;
        receiver.position.set(0, 0.08, 0.16);
        group.add(receiver);

        for (let b = 0; b < 5; b++) {
          const ang = (b * Math.PI * 2) / 5;
          const subBarrel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.018, 0.018, len, 12),
            primaryMat
          );
          subBarrel.rotation.x = Math.PI / 2;
          subBarrel.position.set(
            Math.cos(ang) * 0.045,
            0.08 + Math.sin(ang) * 0.045,
            0.2 + len * 0.5
          );
          group.add(subBarrel);
        }
        const clampRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 10, 20), primaryMat);
        clampRing.position.set(0, 0.08, 0.15 + len * 0.85);
        group.add(clampRing);
      } else if (weapon.subType === 'Plasma Cannon') {
        // Heavy Aether-Core Bombard with glowing energy coils!
        const bodyTube = new THREE.Mesh(
          new THREE.CylinderGeometry(0.072, 0.088, len * 0.88, 20),
          accentMat
        );
        bodyTube.rotation.x = Math.PI / 2;
        bodyTube.position.set(0, 0.09, len * 0.45);
        group.add(bodyTube);

        for (let c = 0; c < 3; c++) {
          const coil = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.018, 12, 24), glowMat);
          coil.position.set(0, 0.09, 0.22 + c * 0.22);
          group.add(coil);
        }
        const muzzleCrown = new THREE.Mesh(
          new THREE.SphereGeometry(0.068, 16, 16),
          glowMat
        );
        muzzleCrown.position.set(0, 0.09, len * 0.9);
        group.add(muzzleCrown);
      } else if (weapon.subType === 'Rail-Arbalest') {
        // Sleek Crossbow-Railgun Hybrid with curved prod limbs!
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, len, 16), primaryMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(0, 0.08, len * 0.5);
        const bowArc = new THREE.Mesh(
          new THREE.TorusGeometry(0.32, 0.022, 10, 24, Math.PI * 0.85),
          primaryMat
        );
        bowArc.rotation.x = Math.PI / 2;
        bowArc.rotation.z = -Math.PI * 0.425;
        bowArc.position.set(0, 0.08, len * 0.65);
        group.add(rail, bowArc);
      } else {
        // High-poly Rifled Barrel, Revolving Cylinder & Scope!
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, len, 18), primaryMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 0.08, len * 0.5);
        barrel.castShadow = true;
        group.add(barrel);

        const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.17, 16), primaryMat);
        chamber.rotation.x = Math.PI / 2;
        chamber.position.set(0, 0.075, 0.11);
        group.add(chamber);

        if (weapon.subType === 'Sniper Rifle') {
          const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 14), accentMat);
          scope.rotation.x = Math.PI / 2;
          scope.position.set(0, 0.15, 0.28);
          group.add(scope);
        }
      }

      this.muzzlePoint.position.set(0, 0.085, len + 0.06);
      group.add(this.muzzlePoint);
    } else if (weapon.subType === 'Katana') {
      // Bespoke curved katana: diamond-wrapped tsuka, silver wind-cloud tsuba + pommel, two-tone blue-steel blade
      group.add(buildKatana(weapon, this.muzzlePoint, enchant ? enchant.glowColor : undefined));
    } else {
      // High-Poly Sculpted Melee Weapons (Scythes, Halberds, Twinblades, Katanas & Greatswords!)
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.28, 16), accentMat);
      hilt.rotation.x = Math.PI / 2;
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), primaryMat);
      pommel.position.set(0, 0, -0.15);
      group.add(hilt, pommel);

      const guard = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 10, 20), accentMat);
      guard.scale.set(1.25, 0.45, 0.55);
      guard.position.set(0, 0, 0.12);
      group.add(guard);

      if (weapon.subType === 'Halberd') {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, len, 16), accentMat);
        pole.rotation.x = Math.PI / 2;
        pole.position.set(0, 0, 0.1 + len * 0.48);

        const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 16), primaryMat);
        spearTip.rotation.x = Math.PI / 2;
        spearTip.position.set(0, 0, 0.1 + len + 0.12);

        const crescentAxe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.22, 0.026, 20, 1, false, 0, Math.PI),
          primaryMat
        );
        crescentAxe.rotation.z = Math.PI / 2;
        crescentAxe.position.set(0, 0.04, 0.1 + len * 0.82);
        group.add(pole, spearTip, crescentAxe);
      } else if (weapon.subType === 'Twinblade') {
        // Double-ended glaive with forward AND backward tapered blades!
        const fwdBlade = new THREE.Mesh(new THREE.ConeGeometry(0.058, len * 0.72, 14), primaryMat);
        fwdBlade.scale.set(0.38, 1, 1);
        fwdBlade.rotation.x = Math.PI / 2;
        fwdBlade.position.set(0, 0, 0.14 + len * 0.36);

        const backBlade = new THREE.Mesh(new THREE.ConeGeometry(0.052, len * 0.58, 14), primaryMat);
        backBlade.scale.set(0.38, 1, 1);
        backBlade.rotation.x = -Math.PI / 2;
        backBlade.position.set(0, 0, -0.14 - len * 0.29);
        group.add(fwdBlade, backBlade);
      } else {
        // Smooth Tapered High-Poly Sword / Katana / Greatsword Blade with Fuller & Sharp Tip!
        const rad = 0.052;
        const bladeBody = new THREE.Mesh(
          new THREE.CylinderGeometry(rad * 0.65, rad, len * 0.78, 14),
          primaryMat
        );
        bladeBody.scale.set(1.0, 1.0, 0.24);
        bladeBody.rotation.x = Math.PI / 2;
        bladeBody.position.set(0, 0, 0.12 + len * 0.39);
        bladeBody.castShadow = true;

        const bladeTip = new THREE.Mesh(
          new THREE.ConeGeometry(rad * 0.65, len * 0.26, 14),
          primaryMat
        );
        bladeTip.scale.set(1.0, 1.0, 0.24);
        bladeTip.rotation.x = Math.PI / 2;
        bladeTip.position.set(0, 0, 0.12 + len * 0.9);
        group.add(bladeBody, bladeTip);
      }

      this.muzzlePoint.position.set(0, 0, 0.12 + len * 0.88);
      group.add(this.muzzlePoint);
    }

    // Capture only the physical surface, before rarity rings and rune effects are added.
    const importedFallback = [...group.children];

    // Paired assassin blades belong in separate hands, not both in the right-hand socket.
    if (this.ronin && this.heroClass === 'assassin' && this.skin?.leftHand && (weapon.subType === 'Wraith Blades' || weapon.subType === 'Dual Blades')) {
      const offhand = new THREE.Group();
      offhand.name = 'offhand-weapon';
      offhand.rotation.x = Math.PI / 2;
      offhand.scale.x = -1;
      this.muzzlePoint.name = 'dagger-tip';
      offhand.add(group.clone(true));
      this.offhandMuzzlePoint = offhand.getObjectByName('dagger-tip') ?? null;
      this.offhandTrailBase = offhand;
      this.skin.leftHand.add(offhand);
      this.leftExtra = offhand;
    }

    // how far the weapon reaches from the grip (the blade guard keeps it out of the body, the ground and walls)
    const bladeExtent = weapon.subType === 'Light' ? null : measureBlade(group);

    // Orbiting Elemental Enchantment Motes AND High-Rarity Weapon Halos (Epic / Masterwork / Legendary / Mythic)!
    const rarInfo = RARITY_CONFIG[weapon.rarity];
    const hasHighRarity =
      weapon.rarity === 'Epic' ||
      weapon.rarity === 'Masterwork' ||
      weapon.rarity === 'Legendary' ||
      weapon.rarity === 'Mythic' ||
      weapon.rarity === 'Ascendant';

    if (!own && (enchant || hasHighRarity)) {
      const orbit = new THREE.Group();
      // the rarity ring sits len*0.35 behind the orbit centre; bespoke models pin that ring onto their grip/shaft
      if (haloAnchor) orbit.position.set(haloAnchor.x, haloAnchor.y, haloAnchor.z + len * 0.35);
      else orbit.position.set(0, 0.04, len * 0.55);

      if (enchant && !runeHasAura(weapon.enchantmentId!)) {
        const moteMat = new THREE.MeshBasicMaterial({ color: enchant.glowColor });
        for (let i = 0; i < 3; i++) {
          const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), moteMat);
          const ang = (i * Math.PI * 2) / 3;
          mote.position.set(Math.cos(ang) * 0.14, Math.sin(ang) * 0.14, (i - 1) * 0.12);
          orbit.add(mote);
        }
      }

      if (hasHighRarity && rarInfo) {
        const rarRingMat = new THREE.MeshBasicMaterial({
          // a runed weapon wears its rune's colour (the rune's own aura is the show)
          color: enchant && weapon.enchantmentId && runeHasAura(weapon.enchantmentId) ? enchant.glowColor : rarInfo.colorHex,
          transparent: true,
          opacity: 0.78,
        });
        const hiltRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.012, 10, 28), rarRingMat);
        hiltRing.position.z = -len * 0.35;
        orbit.add(hiltRing);

        if (weapon.rarity === 'Legendary' || weapon.rarity === 'Mythic' || weapon.rarity === 'Ascendant') {
          const outerCrown = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.014, 10, 32), rarRingMat);
          outerCrown.rotation.x = 0.65;
          outerCrown.position.z = -len * 0.35;
          orbit.add(outerCrown);
        }
      }

      this.enchantOrbitGroup = orbit;
      group.add(orbit);
    }

    this.currentWeaponMesh = group;
    this.weaponSocket.add(group);
    attachImportedWeapon(weapon, group, importedFallback, () => this.weaponRevision === weaponRevision && this.currentWeaponMesh === group && group.parent === this.weaponSocket, () => this.onImportedHeroReady?.());
    if (this.leftExtra && weapon.id === 'kaykit_twin_daggers') {
      const offhand = this.leftExtra;
      const inner = offhand.children[0] as THREE.Group;
      attachImportedWeapon(weapon, inner, [...inner.children], () => this.weaponRevision === weaponRevision && this.leftExtra === offhand && !!offhand.parent, () => this.onImportedHeroReady?.());
    }
    // the rune's own aura: sparks, coils, lightning, a sigil (foes' bespoke weapons carry none)
    // (the staff's grip sits 0.55 m up the shaft, the bow is a round shape: the aura follows the business end)
    const auraLen = weapon.subType === 'Staff' ? len - 0.5 : weapon.subType === 'Bow' ? len * 0.7 : weapon.subType === 'Spear' ? len + 0.2 : len;
    if (enchant && weapon.enchantmentId && !own) this.runeAura = new RuneAura(weapon.enchantmentId, group, auraLen, enchant.glowColor);
    if (this.roninAnim) this.roninAnim.setWeapon(weapon, bladeExtent);
    const bigArm = weapon.subType === 'Heavy Blade' || weapon.subType === 'Aether Scythe' || weapon.subType === 'Halberd' || weapon.subType === 'Twinblade';
    this.skin?.setScabbardVisible(weapon.category === 'melee' && !bigArm);
    this.importedHero?.suppressOldBody();
  }

  /** hides / shows the weapon in hand (ultimates sheathe and holster it for a beat) */
  public setWeaponVisible(on: boolean): void {
    this.weaponRequestedVisible = on;
    const visible = on && this.weaponTemporaryHides === 0;
    if (this.importedHero) { this.importedHero.setWeaponVisible(visible);
      if (this.currentWeaponMesh) this.currentWeaponMesh.visible = false;
      if (this.leftExtra) this.leftExtra.visible = false; return; }
    if (this.currentWeaponMesh) this.currentWeaponMesh.visible = visible;
    if (this.leftExtra) this.leftExtra.visible = visible;
  }

  /** Hide both kinds of weapon even if the asynchronous full model arrives mid-action. */
  public hideWeaponTemporarily(): () => void {
    const weapon = this.currentWeaponMesh, extra = this.leftExtra;
    const w = weapon?.visible, e = extra?.visible;
    this.weaponTemporaryHides++;
    this.importedHero?.setWeaponVisible(false);
    if (weapon) weapon.visible = false;
    if (extra) extra.visible = false;
    let restored = false;
    return () => {
      if (restored) return; restored = true;
      this.weaponTemporaryHides = Math.max(0, this.weaponTemporaryHides - 1);
      if (this.weaponTemporaryHides) return;
      if (this.importedHero) this.importedHero.setWeaponVisible(this.weaponRequestedVisible);
      else {
        if (weapon && w !== undefined) weapon.visible = w && this.weaponRequestedVisible;
        if (extra && e !== undefined) extra.visible = e && this.weaponRequestedVisible;
      }
    };
  }

  /** aether glow over the hero's eyes (0 = off) */
  /** last eye glow level (0 = off): the ultimate poses lift the chin while the eyes burn */
  public eyeGlowK = 0;

  public setEyeGlow(k: number, color = 0xfbbf24): void {
    this.eyeGlowK = k;
    this.ronin?.setEyeGlow(k, color);
    this.importedHero?.setEyeGlow(k,color);
  }

  /** how much bigger than a human face the hero's is (the ultimate cameras scale their eye framing by it) */
  public get eyeScale(): number {
    return this.ronin ? this.ronin.eyeScale : 1;
  }

  /** world position between the eyes + the way the face looks */
  public eyeWorld(out: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3 {
    return this.importedHero ? this.importedHero.eyeWorld(out,dir) : this.ronin ? this.ronin.eyeWorld(out, dir) : out.set(0, 1.8, 0);
  }

  /** Cinematic punchlines turn the actual rendered head, not just the invisible proxy. */
  public lookAtCamera(target: THREE.Vector3): void {
    this.headGroup.updateWorldMatrix(true,false); this.headGroup.lookAt(target);
    this.importedHero?.lookAtCamera(target);
  }

  /** Off-hand model, including any class-specific gauntlet. */
  /** Equipped off-hand item; visual retargeting must not hide it with the old hand. */
  public get offhandWeaponModel(): THREE.Object3D | null { return this.leftExtra; }

  public get leftHandModel(): THREE.Group | null {
    return this.skin?.leftHand ?? null;
  }

  /** Animated hand positions for first-person cinematic framing. */
  public handWorld(out: THREE.Vector3, side: 'left' | 'right'): THREE.Vector3 {
    const hand = this.importedHero ? (side === 'left' ? this.importedHero.model.getObjectByName('FistL') : this.importedHero.hand) : side === 'left' ? this.skin?.leftHand : this.weaponSocket;
    return hand ? hand.getWorldPosition(out) : out.copy(this.root.position).add(new THREE.Vector3(0, 1, 0));
  }

  /** the hero's scabbard mouth + axis (mouth -> tip) in world space; false for rigs without one */
  public scabbardWorld(mouth: THREE.Vector3, axis: THREE.Vector3): boolean {
    if (!this.ronin) return false;
    this.ronin.scabbardWorld(mouth, axis);
    return true;
  }

  /** Restore the hidden proxy only on a detached first-person copy, not on the live character. */
  public restoreArrivalCopy(source: THREE.Object3D, copy: THREE.Object3D): void {
    this.importedHero?.restoreProxyCopyVisibility(source,copy);
    if (this.importedHero && (source === this.currentWeaponMesh || source === this.leftExtra)) copy.visible = false;
  }
  public get usesFullImportedHero(): boolean { return this.importedHero !== null; }

  /** Live visual anchors use the imported hand and weapon; gameplay retains its original socket. */
  public get actionHandSocket(): THREE.Object3D { return this.importedHero?.actionSocket ?? this.weaponSocket; }
  public get effectTip(): THREE.Object3D { return this.importedHero?.tip ?? this.muzzlePoint; }
  public get visualRangedKind(): 'bow' | 'staff' | null {
    if (this.importedHero && this.heroClass === 'marksman') return 'bow';
    if (this.importedHero && (this.heroClass === 'mage' || this.heroClass === 'celestial')) return 'staff';
    return this.rangedKind;
  }
  public get effectBase(): THREE.Object3D { return this.importedHero?.hand ?? this.trailBase ?? this.weaponSocket; }
  public get visibleWeaponModel(): THREE.Object3D | null { return this.importedHero ? this.importedHero.weapon : this.currentWeaponMesh; }

  /** the weapon model currently in hand (used by the icon baker to photograph it) */
  public get weaponModel(): THREE.Group | null {
    return this.currentWeaponMesh;
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.25;
    this.flinchTimer = 0.32;
  }

  public playActionAnimation(type: Exclude<RoninAction, 'none'>, duration = 0.45): void {
    this.actionPoseType = type;
    this.importedHero?.restartAction();
    this.actionPoseDuration = Math.max(0.15, duration);
    this.actionPoseTimer = duration;
    this.actionSide = Math.random() < 0.5 ? -1 : 1;
    if (type !== 'death') this.roninAnim?.revive();
  }

  public stopActionAnimation(): void {
    this.actionPoseTimer = 0;
    this.actionPoseType = 'none';
  }

  /** 0..1 progress of the running action animation, -1 when none is playing (choreography keys root motion off it) */
  public get actionProgress(): number {
    if (this.actionPoseTimer <= 0 || this.actionPoseType === 'none') return -1;
    return Math.min(1, Math.max(0, 1 - this.actionPoseTimer / this.actionPoseDuration));
  }

  public get actionDuration(): number { return this.actionPoseDuration; }

  public get currentAction(): RoninAction {
    return this.actionPoseTimer > 0 ? this.actionPoseType : 'none';
  }

  /** Collapse and stay down until revive() (enemies keel over, the hero falls on defeat). Idempotent. */
  public playDeath(duration = 1.1): void {
    if (this.isDead) return;
    this.playActionAnimation('death', duration);
  }

  /** true from the moment the collapse starts until revive() */
  public get isDead(): boolean {
    return (this.actionPoseType === 'death' && this.actionPoseTimer > 0) || !!this.roninAnim?.isDead;
  }

  public revive(): void {
    this.roninAnim?.revive();
    this.actionPoseTimer = 0;
    this.actionPoseType = 'none';
  }

  public updateLocomotion(
    dt: number,
    moveSpeedRatio: number,
    isCrouching: boolean,
    isCombatIdle: boolean,
    weaponCategory: 'firearm' | 'melee',
    isMounted = false
  ): void {
    // Rotate weapon enchantment motes & armor rune halo
    if (this.enchantOrbitGroup) {
      this.enchantOrbitGroup.rotation.z += dt * 4.8;
    }
    this.runeAura?.update(dt);
    if (this.gearEnchantHalo) {
      this.gearEnchantHalo.rotation.z += dt * 1.6;
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.coatMat.emissive.setHex(0xaa2222);
    } else {
      this.coatMat.emissive.setHex(0x000000);
    }

    const light = this.currentWeaponMesh?.getObjectByName('conjured-light');
    if (light) {
      const casting = this.actionPoseTimer > 0 && (this.actionPoseType === 'cast' || this.actionPoseType.startsWith('light_') || this.actionPoseType.startsWith('ult_'));
      const target = casting ? 1.4 : (isCombatIdle ? .45 : .28);
      const scale = THREE.MathUtils.lerp(light.scale.x, target, 1 - Math.exp(-dt * 9));
      light.scale.setScalar(scale);
      light.rotation.z += dt * 1.5;
    }

    // Smooth crouch blend
    const targetCrouch = isCrouching ? 1 : 0;
    this.crouchBlend = THREE.MathUtils.lerp(this.crouchBlend, targetCrouch, 1 - Math.exp(-dt * (isCrouching ? 8 : 6)));
    this.bodyPivot.position.y = -this.crouchBlend * 0.25;

    // Hit stagger / flinch backward impulse
    let flinchPitch = 0;
    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
      flinchPitch = -Math.sin((this.flinchTimer / 0.32) * Math.PI) * 0.34;
    }

    // Bespoke ronin hero: IK + spring-driven animation replaces the whole FK pose pipeline below
    if (this.roninAnim) {
      let actionU = -1;
      let action: typeof this.actionPoseType = 'none';
      if (this.actionPoseTimer > 0) {
        this.actionPoseTimer = Math.max(0, this.actionPoseTimer - dt);
        actionU = 1 - this.actionPoseTimer / this.actionPoseDuration;
        action = this.actionPoseType;
      }
      this.roninAnim.update({
        dt,
        speed: moveSpeedRatio,
        crouchBlend: this.crouchBlend,
        combat: isCombatIdle,
        category: weaponCategory,
        mounted: isMounted,
        flinchPitch,
        hitFlash: this.hitFlashTimer > 0,
        action,
        actionU,
        actionSide: this.actionSide,
        capeMesh: this.capeMesh,
      });
      this.importedHero?.suppressOldBody();
      this.importedHero?.setFlash(this.hitFlashTimer > 0);
      this.importedHero?.update(dt, moveSpeedRatio, isCombatIdle, isMounted, action === 'none' && this.roninAnim.isDead ? 'death' : action === 'none' && this.flinchTimer > 0 ? 'hit' : action, action === 'none' && this.flinchTimer > 0 ? .32 : this.actionPoseDuration, isCrouching);
      return;
    }

    // Special Multi-Phase Combat Action Pose Override (Anticipation -> Snap -> Follow-Through!)
    if (this.actionPoseTimer > 0) {
      this.actionPoseTimer = Math.max(0, this.actionPoseTimer - dt);
      const u = 1 - this.actionPoseTimer / this.actionPoseDuration; // 0 -> 1 normalized progress

      if (this.actionPoseType === 'recoil') {
        // Two-stage firearm brace -> sharp muzzle kickback -> smooth settle!
        const kick = u < 0.22 ? Math.sin((u / 0.22) * (Math.PI / 2)) : Math.cos(((u - 0.22) / 0.78) * (Math.PI / 2));
        this.bodyPivot.position.z = -0.09 * kick;
        this.chestGroup.rotation.x = -0.24 * kick + flinchPitch;
        this.chestGroup.rotation.y = 0.32 - 0.12 * kick;
        this.headGroup.rotation.y = -0.22;
        this.rightArm.rotation.x = -1.52 - 0.48 * kick;
        this.rightArm.rotation.y = 0.08;
        this.rightForearm.rotation.x = -0.24 * kick;
        this.leftArm.rotation.x = -1.12 - 0.18 * kick;
        this.leftArm.rotation.y = -0.38;
        this.leftForearm.rotation.x = -0.52;
        this.leftLeg.rotation.x = -0.24;
        this.rightLeg.rotation.x = 0.28;
      } else if (this.actionPoseType === 'slash' || this.actionPoseType === 'heavy_slash') {
        const heavy = this.actionPoseType === 'heavy_slash';
        // Phase 1 (0..0.28): Coiled wind-up; Phase 2 (0.28..0.68): Explosive whip cleave; Phase 3: Follow-through!
        let swing = 0;
        if (u < 0.28) {
          swing = -Math.sin((u / 0.28) * (Math.PI / 2)); // -1 windup
        } else {
          const t2 = Math.min(1, (u - 0.28) / 0.52);
          swing = -1 + 2 * (1 - Math.pow(1 - t2, 3)); // Whip from -1 to +1
        }
        this.bodyPivot.position.y = heavy && u > 0.2 && u < 0.65 ? Math.sin(((u - 0.2) / 0.45) * Math.PI) * 0.28 : -0.06;
        this.chestGroup.rotation.y = -swing * (heavy ? 0.88 : 0.68);
        this.chestGroup.rotation.x = (swing > 0 ? (heavy ? 0.36 : 0.22) : -0.18) + flinchPitch;
        this.headGroup.rotation.y = swing * 0.35;
        this.rightArm.rotation.x = -1.35 + swing * (heavy ? 1.45 : 1.18);
        this.rightArm.rotation.z = -0.48 - swing * 0.42;
        this.rightForearm.rotation.x = -0.28 + swing * 0.22;
        this.leftArm.rotation.x = -0.55 - swing * 0.35;
        this.leftArm.rotation.z = 0.32;
        this.leftLeg.rotation.x = -0.38 * Math.max(0, swing);
        this.leftShin.rotation.x = 0.42 * Math.max(0, swing);
        this.rightLeg.rotation.x = 0.36 * Math.max(0, swing);
        if (this.capeMesh) this.capeMesh.rotation.x = 0.55 + Math.abs(swing) * 0.35;
      } else if (this.actionPoseType === 'guard') {
        const brace = Math.sin(Math.min(1, u * 3) * (Math.PI / 2));
        this.bodyPivot.position.y = -0.1 * brace;
        this.chestGroup.rotation.y = -0.38 * brace;
        this.chestGroup.rotation.x = 0.14 * brace + flinchPitch;
        this.rightArm.rotation.x = -1.32 * brace;
        this.rightArm.rotation.z = 0.62 * brace;
        this.rightForearm.rotation.x = -0.82 * brace;
        this.leftArm.rotation.x = -1.18 * brace;
        this.leftForearm.rotation.x = -0.68 * brace;
        this.leftLeg.rotation.x = -0.25 * brace;
        this.rightLeg.rotation.x = 0.28 * brace;
      } else if (this.actionPoseType === 'fish') {
        const t = u * 8.25;
        const back = THREE.MathUtils.smoothstep(t, .05, .35) * (1 - THREE.MathUtils.smoothstep(t, .36, .85));
        const yank = THREE.MathUtils.smoothstep(t, 6, 6.22) * (1 - THREE.MathUtils.smoothstep(t, 7.3, 7.9));
        const reel = t > 6.25 ? Math.sin(t * 13) * yank : 0;
        this.chestGroup.rotation.x = -.18 * back - .28 * yank;
        this.rightArm.rotation.x = -1.2 - .8 * back - .7 * yank;
        this.rightForearm.rotation.x = -.55 - .3 * yank;
        this.leftArm.rotation.x = -1.1 - .3 * yank + .12 * reel;
        this.leftForearm.rotation.x = -.65 + .25 * reel;
      } else if (this.actionPoseType === 'cast') {
        const lift = Math.sin(u * Math.PI);
        this.bodyPivot.position.y = 0.12 * lift;
        this.chestGroup.rotation.x = -0.22 * lift;
        this.leftArm.rotation.x = -2.35 * lift;
        this.leftArm.rotation.z = 0.35 * lift;
        this.rightArm.rotation.x = -1.95 * lift;
        this.rightArm.rotation.z = -0.35 * lift;
      } else if (this.actionPoseType === 'dodge') {
        // Dynamic low-profile Aether-step dash pose!
        this.bodyPivot.position.y = -0.14;
        this.chestGroup.rotation.x = 0.64;
        this.chestGroup.rotation.y = 0.28;
        this.headGroup.rotation.x = -0.35;
        this.leftArm.rotation.x = 0.85;
        this.rightArm.rotation.x = 0.72;
        this.leftLeg.rotation.x = -0.72;
        this.leftShin.rotation.x = 0.78;
        this.rightLeg.rotation.x = 0.62;
        this.rightShin.rotation.x = 0.38;
        if (this.capeMesh) this.capeMesh.rotation.x = 1.05;
      } else if (this.actionPoseType === 'overdrive') {
        // Levitating skyward Overdrive awakening pose!
        const levitate = Math.sin(u * Math.PI);
        this.bodyPivot.position.y = 0.38 * levitate;
        this.chestGroup.rotation.x = -0.38 * levitate;
        this.chestGroup.rotation.y = Math.sin(u * Math.PI * 2) * 0.22;
        this.headGroup.rotation.x = -0.28 * levitate;
        this.rightArm.rotation.x = -2.65 * levitate;
        this.rightArm.rotation.z = -0.38;
        this.leftArm.rotation.x = -2.45 * levitate;
        this.leftArm.rotation.z = 0.38;
        if (this.capeMesh) this.capeMesh.rotation.x = 0.85;
      } else if (this.actionPoseType === 'interact') {
        // Kneel down & reach forward with both hands to unlock ChestLid -> then raise prize!
        const kneel = u < 0.6 ? Math.sin((u / 0.6) * (Math.PI / 2)) : Math.cos(((u - 0.6) / 0.4) * (Math.PI / 2));
        this.bodyPivot.position.y = -0.32 * kneel;
        this.chestGroup.rotation.x = 0.48 * kneel;
        this.leftLeg.rotation.x = -0.95 * kneel;
        this.leftShin.rotation.x = 1.15 * kneel;
        this.rightLeg.rotation.x = 0.42 * kneel;
        this.rightShin.rotation.x = 0.95 * kneel;
        if (u < 0.65) {
          this.leftArm.rotation.x = -1.35 * kneel;
          this.rightArm.rotation.x = -1.35 * kneel;
          this.leftForearm.rotation.x = -0.45 * kneel;
          this.rightForearm.rotation.x = -0.45 * kneel;
        } else {
          const triumph = (u - 0.65) / 0.35;
          this.rightArm.rotation.x = -2.35 * triumph;
          this.leftArm.rotation.x = -1.95 * triumph;
        }
      } else if (this.actionPoseType === 'mine') {
        // Overhead two-handed pick/weapon strike smashing into Crystal Vein or Supply Cask!
        const strike = u < 0.38 ? -Math.sin((u / 0.38) * (Math.PI / 2)) : Math.sin(((u - 0.38) / 0.62) * Math.PI);
        this.bodyPivot.position.y = strike > 0 ? -0.18 * strike : 0.08 * -strike;
        this.chestGroup.rotation.x = strike * 0.62;
        this.rightArm.rotation.x = -1.65 + strike * 1.35;
        this.leftArm.rotation.x = -1.55 + strike * 1.25;
        this.leftLeg.rotation.x = -0.35 * Math.max(0, strike);
        this.rightLeg.rotation.x = 0.35 * Math.max(0, strike);
      } else if (this.actionPoseType === 'forage') {
        // Quick crouch reach-and-gather animation for Herbs & Campfire!
        const dip = Math.sin(u * Math.PI);
        this.bodyPivot.position.y = -0.36 * dip;
        this.chestGroup.rotation.x = 0.55 * dip;
        this.leftLeg.rotation.x = -0.88 * dip;
        this.leftShin.rotation.x = 1.05 * dip;
        this.rightLeg.rotation.x = -0.72 * dip;
        this.rightShin.rotation.x = 0.95 * dip;
        this.leftArm.rotation.x = -1.45 * dip;
        this.leftForearm.rotation.x = -0.35 * dip;
      }
      if (this.actionPoseTimer <= 0) {
        this.actionPoseType = 'none';
        this.bodyPivot.position.z = 0;
        this.headGroup.rotation.set(0, 0, 0);
      }
      return;
    }

    // Mounted Cavalry Saddle Pose when riding a Tamed Beast Companion!
    if (isMounted) {
      this.walkTime += dt * (4 + moveSpeedRatio * 7);
      const saddleBounce = moveSpeedRatio > 0.05 ? Math.abs(Math.sin(this.walkTime)) * 0.07 : 0;
      this.bodyPivot.position.y = saddleBounce;

      // Astride saddle legs
      this.leftLeg.rotation.x = -0.78;
      this.leftLeg.rotation.z = 0.36;
      this.leftShin.rotation.x = 0.82;

      this.rightLeg.rotation.x = -0.78;
      this.rightLeg.rotation.z = -0.36;
      this.rightShin.rotation.x = 0.82;

      this.chestGroup.rotation.x = moveSpeedRatio * 0.18 + flinchPitch;
      this.chestGroup.rotation.y = 0;

      // Left hand holds reins, right hand holds weapon poised
      this.leftArm.rotation.x = -0.75;
      this.leftArm.rotation.z = -0.15;
      this.leftForearm.rotation.x = -0.45;

      this.rightArm.rotation.x = -0.42 + Math.sin(this.walkTime) * 0.08;
      this.rightArm.rotation.z = -0.12;
      this.rightForearm.rotation.x = -0.32;

      this.coatTailMesh.rotation.x = 0.38 + moveSpeedRatio * 0.32;
      if (this.capeMesh) {
        this.capeMesh.rotation.x = 0.45 + moveSpeedRatio * 0.42 + Math.sin(this.walkTime * 2) * 0.12;
      }
      return;
    }

    // Natural Articulated Locomotion (Elbows, Knees, Torso Lean, Coat/Cape Billow!)
    if (moveSpeedRatio > 0.05) {
      const freq = 7.8 + moveSpeedRatio * 4.6;
      this.walkTime += dt * freq;
      const stride = Math.sin(this.walkTime);
      const amp = Math.min(0.82, 0.36 + moveSpeedRatio * 0.3);

      // Reset leg Z spread from mounted riding if dismounted
      this.leftLeg.rotation.z = 0;
      this.rightLeg.rotation.z = 0;

      // Thighs & Realistic Knee Bend (only bends backward when lifting leg!)
      this.leftLeg.rotation.x = stride * amp;
      this.leftShin.rotation.x = Math.max(0, -stride) * amp * 1.05;

      this.rightLeg.rotation.x = -stride * amp;
      this.rightShin.rotation.x = Math.max(0, stride) * amp * 1.05;

      // Counter-rotating shoulders, elbows, and forward sprint lean
      this.chestGroup.rotation.x = moveSpeedRatio * 0.14 + this.crouchBlend * 0.25 + flinchPitch;
      this.chestGroup.rotation.y = stride * 0.11;

      this.leftArm.rotation.x = -stride * amp * 0.78;
      this.leftArm.rotation.z = 0.06;
      this.leftForearm.rotation.x = -0.35 - Math.max(0, -stride) * 0.35;

      this.rightArm.rotation.x = stride * amp * 0.62 - 0.22;
      this.rightArm.rotation.y = 0;
      this.rightArm.rotation.z = -0.06;
      this.rightForearm.rotation.x = -0.38 - Math.max(0, stride) * 0.28;

      // Vertical stride bounce + Coat/Cape wind billow
      this.bodyPivot.position.y += Math.abs(Math.cos(this.walkTime)) * 0.055;
      this.coatTailMesh.rotation.x = 0.22 + moveSpeedRatio * 0.25 + Math.sin(this.walkTime * 2) * 0.08;
      if (this.capeMesh) {
        this.capeMesh.rotation.x = 0.28 + moveSpeedRatio * 0.34 + Math.sin(this.walkTime * 2) * 0.1;
      }
    } else {
      // Expressive Idle & Combat Ready Stances
      this.walkTime += dt * 2.3;
      const breathe = Math.sin(this.walkTime) * 0.035;

      this.leftLeg.rotation.z = 0;
      this.rightLeg.rotation.z = 0;
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, isCombatIdle ? -0.12 : 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, isCombatIdle ? 0.14 : 0, dt * 10);
      this.leftShin.rotation.x = THREE.MathUtils.lerp(this.leftShin.rotation.x, isCombatIdle ? 0.12 : 0, dt * 10);
      this.rightShin.rotation.x = THREE.MathUtils.lerp(this.rightShin.rotation.x, isCombatIdle ? 0.08 : 0, dt * 10);

      this.coatTailMesh.rotation.x = THREE.MathUtils.lerp(this.coatTailMesh.rotation.x, 0.06 + breathe, dt * 6);
      if (this.capeMesh) {
        this.capeMesh.rotation.x = THREE.MathUtils.lerp(this.capeMesh.rotation.x, 0.08 + breathe * 1.4, dt * 6);
      }

      if (isCombatIdle) {
        if (weaponCategory === 'firearm') {
          // Gunslinger over-the-shoulder aiming ready stance
          this.chestGroup.rotation.y = THREE.MathUtils.lerp(this.chestGroup.rotation.y, 0.22, dt * 8);
          this.chestGroup.rotation.x = THREE.MathUtils.lerp(this.chestGroup.rotation.x, 0.04 + flinchPitch, dt * 8);
          this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, -1.22 + breathe, dt * 8);
          this.rightArm.rotation.y = THREE.MathUtils.lerp(this.rightArm.rotation.y, 0.1, dt * 8);
          this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, 0, dt * 8);
          this.rightForearm.rotation.x = THREE.MathUtils.lerp(this.rightForearm.rotation.x, -0.22, dt * 8);
          this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, -0.68, dt * 8);
          this.leftForearm.rotation.x = THREE.MathUtils.lerp(this.leftForearm.rotation.x, -0.52, dt * 8);
        } else {
          // Poised sword duelist guard stance
          this.chestGroup.rotation.y = THREE.MathUtils.lerp(this.chestGroup.rotation.y, -0.24, dt * 8);
          this.chestGroup.rotation.x = THREE.MathUtils.lerp(this.chestGroup.rotation.x, 0.08 + flinchPitch, dt * 8);
          this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, -0.82 + breathe, dt * 8);
          this.rightArm.rotation.y = THREE.MathUtils.lerp(this.rightArm.rotation.y, -0.18, dt * 8);
          this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, -0.14, dt * 8);
          this.rightForearm.rotation.x = THREE.MathUtils.lerp(this.rightForearm.rotation.x, -0.48, dt * 8);
          this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, -0.52, dt * 8);
          this.leftForearm.rotation.x = THREE.MathUtils.lerp(this.leftForearm.rotation.x, -0.45, dt * 8);
        }
      } else {
        this.chestGroup.rotation.y = THREE.MathUtils.lerp(this.chestGroup.rotation.y, 0, dt * 8);
        this.chestGroup.rotation.x = THREE.MathUtils.lerp(
          this.chestGroup.rotation.x,
          this.crouchBlend * 0.28 + flinchPitch,
          dt * 8
        );
        this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, breathe, dt * 8);
        this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, 0.05, dt * 8);
        this.leftForearm.rotation.x = THREE.MathUtils.lerp(this.leftForearm.rotation.x, -0.18, dt * 8);

        this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, -0.18 - breathe, dt * 8);
        this.rightArm.rotation.y = THREE.MathUtils.lerp(this.rightArm.rotation.y, 0, dt * 8);
        this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, -0.05, dt * 8);
        this.rightForearm.rotation.x = THREE.MathUtils.lerp(this.rightForearm.rotation.x, -0.24, dt * 8);
      }
    }
  }
}
