// An original ring fighter inspired by Filipino boxing: bare athletic upper
// body, short black hair, satin trunks, boots and paired boxing gauntlets.
// Built on the same articulated skeleton and skin materials as other heroes.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import { RN } from '../ronin/RoninModel';
import { FighterHero } from './FighterHero';
import { G, lathe, mesh, tint } from './ChunkySkin';
import { CAPE_TONES, DEFAULT_LOOK, SKIN_TONES } from '../../data/heroLook';
import type { HeroLook } from '../../data/heroLook';
import type { HeroSkin } from './HeroSkin';
import { FlowingCape } from './FlowingCape';

export class BoxerHero extends FighterHero implements HeroSkin {
  private readonly trunks: THREE.MeshStandardMaterial;
  private readonly trunksLight: THREE.MeshStandardMaterial;
  private readonly hairCap: THREE.Mesh;
  private readonly cape: FlowingCape;
  private readonly capeGroup: THREE.Group;
  private readonly capeMaterial: THREE.MeshStandardMaterial;

  constructor(rig: CharacterRig, opts: { shorts: number; look?: HeroLook }) {
    super(rig, { coatColor: opts.shorts, hairOrHatColor: 0x171319 });
    // The inherited torso/arms are bare, but its open vest is not part of a
    // boxer's kit. Keep the skin and joints; remove only the clothing pieces.
    for (const item of this.dressing) item.visible = false;
    const hem = rig.chestGroup.getObjectByName('fighter-vest-hem'); if (hem) hem.visible = false;
    for (const spike of this.hairSpikes) spike.visible = false;
    const originalCap = rig.headGroup.getObjectByName('fighter-hair-cap'); if (originalCap) originalCap.visible = false;
    this.scabbardGroup.visible = false;
    for (const obj of [...this.pelvis.children]) if (obj !== rig.leftLeg && obj !== rig.rightLeg && obj !== this.scabbardGroup) obj.removeFromParent();
    for (const [leg, shin, foot] of [[rig.leftLeg, rig.leftShin, this.leftFoot], [rig.rightLeg, rig.rightShin, this.rightFoot]]) {
      for (const obj of [...leg.children]) if (obj !== shin) obj.removeFromParent();
      for (const obj of [...shin.children]) if (obj !== foot) obj.removeFromParent();
      foot.clear();
    }
    this.trunks = this.M.make(opts.shorts, { rough: .58, metal: .03 });
    this.trunksLight = this.M.make(tint(opts.shorts, .09), { rough: .6, metal: .02 });
    const white = this.M.make(0xf1eee5, { rough: .75 });
    const gold = this.M.make(0xf1c64e, { rough: .55, metal: .15 });
    const boot = this.M.make(0x20242b, { rough: .75 });
    const dark = this.M.make(0x16141a, { rough: .8 });
    const body = mesh(this.pelvis, lathe([[.001,-.17],[.20,-.16],[.24,-.04],[.24,.12],[.001,.14]],12), this.trunks, [0,0,0],[1.15,1,.92]);
    body.name = 'boxer-trunks';
    const waist = mesh(this.pelvis, lathe([[.244,.07],[.253,.075],[.253,.165],[.24,.17]],12), white,[0,0,0],[1.15,1,.92]);
    waist.name = 'boxer-waistband';
    mesh(this.pelvis,G.box(),gold,[0,.118,.239],[.085,.055,.018]);
    for (const [leg, shin, foot, side] of [[rig.leftLeg,rig.leftShin,this.leftFoot,1],[rig.rightLeg,rig.rightShin,this.rightFoot,-1]] as [THREE.Group,THREE.Group,THREE.Group,number][]) {
      const shorts = mesh(leg,G.taper(.16,.175,.29,9),this.trunks,[0,0,0],1,[0,0,0],true);shorts.name='boxer-short-leg';
      mesh(leg,G.taper(.18,.18,.025,9),white,[0,-.275,0]);
      mesh(leg,G.box(),this.trunksLight,[side*.151,-.13,.04],[.03,.23,.08],[0,0,side*.07]);
      mesh(leg,G.taper(.113,.095,RN.L1-.27,8),this.p.skin,[0,-.27,0]);
      mesh(shin,G.sphere(8),this.p.skin,[0,0,0],[.101,.105,.10]);
      mesh(shin,G.taper(.103,.07,.30,8),this.p.skin,[0,-.02,0]);
      mesh(shin,G.taper(.085,.09,.16,8),boot,[0,-.25,0]);
      mesh(shin,G.taper(.09,.09,.025,8),white,[0,-.25,0]);
      mesh(foot,G.box(),boot,[0,-.03,.055],[.15,.09,.27],[0,0,0],true);
      mesh(foot,G.box(),dark,[0,-.078,.055],[.16,.018,.29]);
      for (let i=0;i<3;i++) mesh(foot,G.box(),white,[0,.018,.04+i*.045],[.09,.008,.009]);
    }
    // Replace the inherited angular face, rather than layering details over
    // its mismatched wedges. Everything is anchored in the head joint frame.
    for (const child of rig.headGroup.children) {
      if (child !== this.eyeGlow && child !== rig.headgearSocket) child.visible = false;
    }
    const head = rig.headGroup;
    const face = mesh(head, G.sphere(12), this.p.skin, [0,.012,0], [.145,.19,.145], [0,0,0], true);
    face.name = 'boxer-face';
    // Analytic ellipsoid surface: eyes, brows and facial hair are placed on
    // the curved face, with a little overlap to prevent gaps when animated.
    const front = (x: number, y: number): number => .145 * Math.sqrt(Math.max(0, 1 - (x/.145)**2 - ((y-.012)/.19)**2));
    const ink = this.p.hair;
    for (const side of [-1, 1]) {
      const ear = mesh(head, G.sphere(8), this.p.skin, [side*.142,.005,-.005], [.025,.042,.023]); ear.name = 'boxer-ear';
      const x = side*.053;
      const eyeZ = front(x,.047);
      const eye = mesh(head, G.sphere(8), this.p.white, [x,.047,eyeZ-.001], [.023,.009,.004], [0,side*.35,0]);
      eye.name = 'boxer-eye';
      const pupil = mesh(head, G.sphere(8), this.p.iris, [x,.047,eyeZ+.004], [.007,.007,.003], [0,side*.35,0]);
      pupil.name = 'boxer-pupil';
      const brow = mesh(head, G.sphere(8), ink, [x,.073,front(x,.073)-.002], [.032,.006,.004], [0,side*.35,-side*.10]);
      brow.name = 'boxer-brow';
      const whisker = mesh(head, G.sphere(8), ink, [side*.024,-.054,front(side*.024,-.054)-.001], [.025,.006,.004], [0,side*.15,-side*.10]);
      whisker.name = 'boxer-moustache';
    }
    const nose = mesh(head, G.sphere(10), this.p.skin, [0,-.003,front(0,-.003)-.003], [.019,.032,.020]); nose.name='boxer-nose';
    const mouth = mesh(head, G.sphere(8), this.p.skinDark, [0,-.077,front(0,-.077)-.001], [.032,.005,.004]); mouth.name='boxer-mouth';
    const chin = mesh(head, G.sphere(8), ink, [0,-.113,front(0,-.113)-.002], [.026,.013,.005]); chin.name='boxer-goatee';
    // Close-fitting cap follows exactly the same ellipsoid as the skull.
    this.hairCap = mesh(head,new THREE.SphereGeometry(1,32,18,0,Math.PI*2,0,1.05),ink,[0,.012,0],[.147,.192,.147]);
    this.hairCap.name='boxer-short-hair'; this.hairCap.userData.rigOwnedGeometry = true;
    this.eyeGlow.position.z = -.037;
    this.capeMaterial = this.M.make(opts.shorts, { rough: .9, side: THREE.DoubleSide });
    this.cape = new FlowingCape(this.capeMaterial, { width:.53, length:.86, split:.06 });
    this.capeGroup = new THREE.Group(); this.capeGroup.name = 'boxer-back-cloth';
    this.capeGroup.position.set(0,.70,-.205); this.capeGroup.add(this.cape.mesh); rig.chestGroup.add(this.capeGroup);
    this.applyLook(opts.look ?? DEFAULT_LOOK);
  }

  override setCustomization(shorts: number, _glow: number): void {
    if (!this.trunks) return;
    this.M.recolor(this.trunks,shorts);this.M.recolor(this.trunksLight,tint(shorts,.09));
  }
  public applyLook(look: HeroLook): void {
    const skin=SKIN_TONES[look.skin]?.color ?? 0xc98e69;
    this.M.recolor(this.p.skin,skin);
    this.M.recolor(this.p.skinLight,tint(skin,.055));
    this.M.recolor(this.p.skinDark,tint(skin,-.075));
    this.M.recolor(this.p.hair,0x171319);this.M.recolor(this.p.hairLight,0x242026);
    this.hairCap.scale.y = [.192, .188, .198][look.helm] ?? .192;
    if (this.capeGroup) {
      this.capeGroup.visible = look.cloak;
      this.capeGroup.scale.y = [1,.72,.46][look.capeStyle] ?? 1;
      this.M.recolor(this.capeMaterial, CAPE_TONES[look.capeColor]?.color ?? this.trunks.color.getHex());
    }
  }
  public animateCloth(dt: number, speed: number, turn: number): void { this.cape.update(dt,speed,turn); }
  override eyeWorld(out: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3 {
    const head = this.rig.headGroup;
    head.updateWorldMatrix(true, false);
    out.set(0,.047,.145).applyMatrix4(head.matrixWorld);
    if (dir) dir.set(0,0,1).transformDirection(head.matrixWorld);
    return out;
  }
  override setBodyArmorEquipped(_on: boolean): void { for (const item of this.dressing) item.visible = false; }
  override setHeadgearEquipped(on: boolean): void { for (const s of this.hairSpikes) s.visible=false; if(this.hairCap)this.hairCap.visible=!on; }
  override setScabbardVisible(_on: boolean): void { this.scabbardGroup.visible=false; }
}
