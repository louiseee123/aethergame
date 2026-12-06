// A living townsperson: a dressed humanoid rig that idles, works at its trade, waves at passers-by and turns to face you.
import * as THREE from 'three';
import { CharacterRig } from './CharacterRig';
import { bustPhoto } from '../ui/icons/ItemIcons';
import type { NpcLook, NpcProp, Person, RoleMeta } from '../data/npcs';
import { loadVillager, readyVillager, VillagerVisual, villagerKind } from './VillagerAssets';

const mat = (color: number, rough = 0.7, metal = 0.1): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

/** Carried tools. The long axis is local +Y (the animator points the carried item along the hand's "blade" direction). */
export function makeNpcProp(kind: NpcProp, trim: number): THREE.Group | null {
  if (kind === 'none') return null;
  const g = new THREE.Group();
  const wood = mat(0x6b4a2b, 0.8, 0.02);
  if (kind === 'hammer') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.5, 8), wood);
    shaft.position.y = 0.17;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.085, 0.085), mat(0x3b3f48, 0.35, 0.8));
    head.position.y = 0.43;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.095, 0.095), mat(0x7a7f8a, 0.3, 0.85));
    cap.position.set(0.09, 0.43, 0);
    g.add(shaft, head, cap);
  } else if (kind === 'staff') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 1.4, 8), wood);
    shaft.position.y = 0.25;
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), new THREE.MeshBasicMaterial({ color: trim }));
    top.position.y = -0.5;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 6, 16), mat(0xc99e32, 0.3, 0.8));
    ring.position.y = -0.44;
    ring.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 8), mat(0x4a4a4f, 0.4, 0.7));
    tip.position.y = 0.96;
    tip.rotation.x = Math.PI;
    g.add(shaft, top, ring, tip);
  } else if (kind === 'basket') {
    const straw = mat(0xc9a45a, 0.95, 0);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.17, 14, 1, true), straw);
    body.material.side = THREE.DoubleSide;
    body.position.y = 0.2;
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), straw);
    bottom.rotation.x = Math.PI / 2;
    bottom.position.y = 0.285;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 6, 14, Math.PI), straw);
    handle.position.y = 0.12;
    handle.rotation.set(Math.PI, 0, 0);
    const greens = mat(0x5da05a, 0.8, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 5), i % 2 ? greens : mat(0xe879f9, 0.7, 0));
      leaf.position.set(Math.cos(a) * 0.07, 0.1, Math.sin(a) * 0.07);
      leaf.rotation.set(Math.PI + Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4);
      g.add(leaf);
    }
    g.add(body, bottom, handle);
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
  });
  // the animator carries items along the socket's local +Z (like gun barrels); the tools above are modelled along +Y
  g.rotation.x = Math.PI / 2;
  const outer = new THREE.Group();
  outer.add(g);
  return outer;
}

export function buildNpcRig(look: NpcLook, meta: RoleMeta, region: number): CharacterRig {
  const rig = new CharacterRig({
    coatColor: look.coat,
    trimColor: look.trim,
    archetype: 'foe',
    scale: look.scale ?? 1.06,
    foeStyle: {
      hat: 'none',
      coat: look.coat,
      trim: look.trim,
      skin: look.skin,
      hair: look.hair,
      build: look.build,
      female: look.female,
      civ: { kind: meta.kind, region, variant: look.variant, shirt: look.shirt, pants: look.pants, accent: look.accent ?? look.trim },
    },
  });
  const prop = makeNpcProp(meta.prop, look.trim);
  if (prop) { prop.name = 'npc-trade-prop'; rig.weaponSocket.add(prop); }
  return rig;
}

/** portrait photo for the dialogue box (cached per person) */
export function npcPortrait(key: string, look: NpcLook, meta: RoleMeta, region: number): string {
  const template = readyVillager(villagerKind(look, meta, region));
  let portraitVisual: VillagerVisual | null = null;
  const result = bustPhoto(`npc:${key}:${template ? 'imported' : 'fallback'}`, () => {
    if (template) {
      const visual = new VillagerVisual(template, look, null, false);
      portraitVisual = visual; visual.update(.05, 0, 'none'); visual.model.updateMatrixWorld(true);
      const head = visual.model.getObjectByName('Head') ?? visual.model;
      const center = head.getWorldPosition(new THREE.Vector3()); center.y += .10;
      return { obj: visual.model, focus: head, opts: { center, size: .8, dist: 1.0, yaw: .28, lift: 0, fov: 24, aim: 0 } };
    }
    const rig = buildNpcRig(look, meta, region);
    rig.updateLocomotion(0.05, 0, false, false, 'melee');
    rig.updateLocomotion(0.05, 0, false, false, 'melee');
    rig.root.updateMatrixWorld(true);
    const head = new THREE.Vector3(); rig.headGroup.getWorldPosition(head); head.y += 0.12;
    return { obj: rig.root, focus: rig.headGroup, opts: { center: head, size: 1.0, dist: 1.0, yaw: 0.28, lift: 0.0, fov: 24, aim: 0.0 } };
  });
  if (portraitVisual) {
    const visual = portraitVisual as VillagerVisual;
    visual.dispose(); visual.model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      if (Array.isArray(node.material)) node.material.forEach(m => m.dispose()); else node.material.dispose();
    });
  }
  return result;
}

// ---- stakes: while a monster stalks the town its citizens watch it, wave their arms and call for help --------------------
const alarmMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
const alarmGeo = { cone: new THREE.ConeGeometry(0.1, 0.34, 7), dot: new THREE.SphereGeometry(0.065, 8, 6) };
const bubbleCache = new Map<string, THREE.CanvasTexture>();

/** a speech bubble texture (cached per line) */
function bubbleTexture(text: string): THREE.CanvasTexture {
  const hit = bubbleCache.get(text);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 112;
  const g = c.getContext('2d')!;
  g.font = 'bold 40px "Trebuchet MS", "DejaVu Sans", sans-serif';
  const w = Math.min(296, g.measureText(text).width + 40);
  const x = (320 - w) / 2;
  g.fillStyle = 'rgba(255,250,238,0.97)';
  g.strokeStyle = '#7f1d1d';
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(x, 8, w, 64, 20);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(148, 70);
  g.lineTo(160, 98);
  g.lineTo(176, 70);
  g.fill();
  g.fillStyle = '#fffaee';
  g.fillRect(150, 66, 24, 8);
  g.fillStyle = '#7f1d1d';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 160, 42, w - 24);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  bubbleCache.set(text, t);
  return t;
}

export class NpcActor {
  public readonly root = new THREE.Group();
  public readonly rig: CharacterRig;
  private readonly marker: THREE.Mesh | null;
  private visual: VillagerVisual | null = null;
  private groundShadow: THREE.Mesh | null = null;
  private disposed = false;
  private yaw: number;
  private readonly home: number;
  private idleT: number;
  private waveCool = 0;
  private bob = Math.random() * 6;
  private readonly idle?: RoleMeta['idle'];
  /** where the town's monster is (null: no threat) - the citizens watch it and plead for help */
  public threat: THREE.Vector3 | null = null;
  private cheerT = 0;
  private alarm: THREE.Group | null = null;
  private bubble: THREE.Sprite | null = null;
  private bubbleT = 0;
  private panicT = 0;
  private panicDuration = 0;
  private panicDirection = new THREE.Vector3();
  private intro: {
    position: THREE.Vector3; direction: THREE.Vector3; focus: THREE.Vector3;
    originalPosition: THREE.Vector3; originalYaw: number; originalVisible: boolean; originalRigVisible: boolean;
    markerVisible: boolean; alarmVisible: boolean; bubbleVisible: boolean;
    elapsed: number; delay: number; line: string; started: boolean; running: boolean; index: number;
    ground: (x: number, z: number) => number;
    move: (position: THREE.Vector3, dx: number, dz: number) => void;
  } | null = null;

  constructor(public readonly person: Person, public readonly meta: RoleMeta, region: number, x: number, y: number, z: number) {
    this.rig = buildNpcRig(person.look, meta, region);
    this.root.position.set(x, y, z);
    this.root.add(this.rig.root);
    this.home = Math.atan2(meta.faces[0] - x, meta.faces[1] - z);
    this.yaw = this.home;
    this.rig.root.rotation.y = this.yaw;
    this.idle = meta.idle;
    this.idleT = 1 + Math.random() * 4;
    if (meta.marker) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), new THREE.MeshBasicMaterial({ color: person.look.trim }));
      m.scale.y = 1.5;
      m.position.y = 2.35;
      this.root.add(m);
      this.marker = m;
    } else {
      this.marker = null;
    }
    if (!meta.marker) {
      // townsfolk without a service role cast a soft blob instead of a full shadow (saves ~100 draw calls each)
      this.rig.root.traverse((o) => {
        (o as THREE.Mesh).castShadow = false;
      });
      const blob = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.04;
      this.root.add(blob);
      this.groundShadow = blob;
    }
    const prop = this.rig.weaponSocket.getObjectByName('npc-trade-prop') ?? null;
    if (typeof window !== 'undefined' && window.location) void loadVillager(villagerKind(person.look, meta, region)).then(template => {
      if (this.disposed) return;
      const visual = new VillagerVisual(template, person.look, prop, meta.marker);
      // Hide only the old visual meshes, not the root or gameplay joints.
      this.rig.root.traverse(node => { if (node instanceof THREE.Mesh || node instanceof THREE.Sprite) node.visible = false; });
      this.rig.root.add(visual.model); this.visual = visual;
    }).catch(error => console.warn('Could not load villager model; keeping the existing NPC.', error));
    // settle into the idle pose
    for (let i = 0; i < 3; i++) this.rig.updateLocomotion(0.05, 0, false, false, 'melee');
  }

  public dispose(): void {
    this.disposed = true;
    this.visual?.dispose(); this.visual = null;
  }

  public speak(): void {
    this.rig.playActionAnimation('talk', 1.0);
  }

  public wave(): void {
    this.rig.playActionAnimation('wave', 1.3);
  }

  /** a short line in a bubble above the head */
  public shout(text: string, secs = 2.4): void {
    if (!this.bubble) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
      sp.scale.set(2.0, 0.7, 1);
      sp.position.y = 2.95;
      sp.renderOrder = 998;
      this.root.add(sp);
      this.bubble = sp;
    }
    (this.bubble.material as THREE.SpriteMaterial).map = bubbleTexture(text);
    (this.bubble.material as THREE.SpriteMaterial).needsUpdate = true;
    this.bubble.visible = true;
    this.bubbleT = secs;
    if (this.rig.currentAction === 'none') this.rig.playActionAnimation('wave', 1.1);
  }

  /** Startled villagers retreat a short distance, but their interaction anchor never moves. */
  public panic(from: THREE.Vector3, line: string, duration = 12): void {
    this.panicDuration = duration;
    this.panicT = duration;
    this.panicDirection.set(this.root.position.x - from.x, 0, this.root.position.z - from.z);
    if (this.panicDirection.lengthSq() < 0.01) this.panicDirection.set(Math.sin(this.home), 0, Math.cos(this.home));
    this.panicDirection.normalize();
    this.cheerT = 0;
    this.rig.playActionAnimation('hit', 0.6);
    this.shout(line, 3.5);
  }

  /** Keep quest anchors fixed: animate only the visible actor during the film. */
  public prepareIntro(index: number, ground: (x: number, z: number) => number, focus: THREE.Vector3,
    move: (position: THREE.Vector3, dx: number, dz: number) => void): void {
    if (this.intro) return;
    const position = this.root.position.clone().add(this.rig.root.position);
    const side = position.x < -2 ? -1 : position.x > 2 ? 1 : index % 2 ? 1 : -1;
    const direction = new THREE.Vector3(side * (1 + (index % 3) * .12), 0, .25 + (index % 4) * .2).normalize();
    this.intro = {
      position, direction, focus: focus.clone(), originalPosition: this.rig.root.position.clone(),
      originalYaw: this.rig.root.rotation.y, originalVisible: this.root.visible, originalRigVisible: this.rig.root.visible,
      markerVisible: this.marker?.visible ?? false, alarmVisible: this.alarm?.visible ?? false, bubbleVisible: this.bubble?.visible ?? false,
      elapsed: -1, delay: (index % 7) * .16, index,
      line: ['Run!', 'A monster!', 'Take cover!', 'Help us!'][index % 4], started: false, running: false, ground, move,
    };
    this.rig.stopActionAnimation();
    this.root.visible = true;
    this.rig.root.visible = true;
    if (this.marker) this.marker.visible = false;
    if (this.alarm) this.alarm.visible = false;
    if (this.bubble) this.bubble.visible = false;
  }

  public cueIntroCrowd(): void {
    if (this.intro && this.intro.elapsed < 0) this.intro.elapsed = 0;
  }

  public restoreAfterIntro(): void {
    const intro = this.intro;
    if (!intro) return;
    this.intro = null;
    this.panicT = 0;
    this.panicDuration = 0;
    this.rig.root.position.copy(intro.originalPosition);
    if (this.groundShadow) this.groundShadow.position.set(0, .04, 0);
    this.rig.root.rotation.y = intro.originalYaw;
    this.yaw = intro.originalYaw;
    this.rig.root.visible = intro.originalRigVisible;
    this.root.visible = intro.originalVisible;
    this.rig.stopActionAnimation();
    if (this.marker) this.marker.visible = intro.markerVisible;
    if (this.alarm) this.alarm.visible = intro.alarmVisible;
    if (this.bubble) { this.bubble.visible = intro.bubbleVisible; this.bubble.position.set(0, 2.95, 0); }
    this.bubbleT = 0;
  }

  private updateIntro(dt: number): void {
    const intro = this.intro!;
    const delta = Math.max(0, Math.min(dt, .1));
    let speed = 0, gesture = 'none';
    let want = Math.atan2(intro.focus.x - intro.position.x, intro.focus.z - intro.position.z);
    if (intro.elapsed >= 0) {
      intro.elapsed += delta;
      const phase = intro.elapsed - intro.delay;
      if (phase >= 0 && !intro.started) {
        intro.started = true;
        this.rig.playActionAnimation('hit', .65);
        this.shout(intro.line, 3.5);
      }
      if (phase >= 0 && phase < .65) gesture = 'startle';
      if (phase >= .65 && phase < 5.65) {
        if (!intro.running) { intro.running = true; this.rig.stopActionAnimation(); }
        const previousX = intro.position.x, previousZ = intro.position.z;
        const pace = 2.3 + (intro.index % 4) * .22;
        intro.move(intro.position, intro.direction.x * pace * delta, intro.direction.z * pace * delta);
        intro.position.y = intro.ground(intro.position.x, intro.position.z);
        const dx = intro.position.x - previousX, dz = intro.position.z - previousZ;
        speed = delta > 0 ? Math.min(1.15, Math.hypot(dx, dz) / delta / 2.5) : 0;
        if (Math.hypot(dx, dz) > .001) want = Math.atan2(dx, dz);
        gesture = speed > .1 ? 'flee' : 'startle';
      } else if (phase >= 5.65) {
        gesture = 'talk'; // catch their breath and look back toward the arrival
      }
    } else if (intro.index % 4 === 0) {
      gesture = 'talk';
    }
    this.rig.root.position.set(intro.position.x - this.root.position.x, intro.position.y - this.root.position.y, intro.position.z - this.root.position.z);
    let turn = want - this.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.yaw += turn * Math.min(1, delta * (speed > .1 ? 5 : 2.2));
    this.rig.root.rotation.y = this.yaw;
    if (this.groundShadow) this.groundShadow.position.set(this.rig.root.position.x, this.rig.root.position.y + .04, this.rig.root.position.z);
    this.rig.updateLocomotion(delta, speed, false, false, 'melee');
    this.visual?.update(delta, speed, gesture);
    if (this.bubble && this.bubble.visible) {
      this.bubble.position.set(this.rig.root.position.x, this.rig.root.position.y + 2.95, this.rig.root.position.z);
      this.bubbleT -= delta;
      if (this.bubbleT <= 0) this.bubble.visible = false;
    }
  }

  /** the danger is over: a few joyful waves */
  public cheer(): void {
    this.panicT = 0;
    this.cheerT = 7;
    this.idleT = Math.random() * 1.2;
    this.threat = null;
  }

  public update(dt: number, player: THREE.Vector3 | undefined, t: number): void {
    if (this.intro) {
      this.root.visible = true;
      this.updateIntro(dt);
      return;
    }
    this.panicT = Math.max(0, this.panicT - dt);
    const elapsed = this.panicDuration - this.panicT;
    // A quick recoil followed by a bounded retreat and a gradual return, keeping all quest anchors usable.
    const retreat = this.panicT > 0 ? Math.min(1, Math.max(0, (elapsed - 0.45) / 1.4), this.panicT / 2.8) : 0;
    const move = 1 - Math.exp(-dt * 3.5);
    this.rig.root.position.x += (this.panicDirection.x * retreat * 0.9 - this.rig.root.position.x) * move;
    this.rig.root.position.z += (this.panicDirection.z * retreat * 0.9 - this.rig.root.position.z) * move;
    const dx = player ? player.x - this.root.position.x : 0;
    const dz = player ? player.z - this.root.position.z : 0;
    const dist = player ? Math.hypot(dx, dz) : 999;
    const near = dist < 52;
    if (this.root.visible !== near) this.root.visible = near;
    if (!near) return;

    // face the player when close, otherwise watch the monster (if there is one), otherwise drift back to the resting direction
    const alarmed = (this.threat !== null || this.panicT > 0) && this.cheerT <= 0;
    const watch = this.threat ? Math.atan2(this.threat.x - this.root.position.x, this.threat.z - this.root.position.z) : this.home;
    const fleeing = this.panicT > 0 && elapsed > 0.45 && elapsed < 2.2;
    const want = fleeing ? Math.atan2(this.panicDirection.x, this.panicDirection.z) : this.panicT > 0 ? watch : dist < 9 ? Math.atan2(dx, dz) : watch;
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * (dist < 9 ? 3.2 : 1.4));
    this.rig.root.rotation.y = this.yaw;

    if (dist < 26) {
      this.idleT -= dt;
      this.waveCool -= dt;
      if (this.cheerT > 0) this.cheerT -= dt;
      if (this.idleT <= 0 && this.rig.currentAction === 'none' && (alarmed || this.cheerT > 0)) {
        // arms up: help! (or hooray)
        this.rig.playActionAnimation('wave', alarmed ? 1.0 : 1.2);
        this.idleT = alarmed ? 2.4 + Math.random() * 3.2 : 1.3 + Math.random() * 1.2;
      } else if (this.idleT <= 0 && this.rig.currentAction === 'none') {
        if (this.idle === 'mine') {
          this.rig.playActionAnimation('mine', 0.95);
          this.idleT = 2.6 + Math.random() * 3.4;
        } else if (this.idle === 'forage') {
          this.rig.playActionAnimation('forage', 1.7);
          this.idleT = 6 + Math.random() * 5;
        } else if (this.idle === 'wave' && dist < 11 && this.waveCool <= 0) {
          this.wave();
          this.waveCool = 14;
          this.idleT = 5;
        } else {
          this.idleT = 2 + Math.random() * 3;
        }
      }
      this.rig.updateLocomotion(dt, fleeing ? 0.65 : 0, false, false, 'melee');
      this.visual?.update(dt, fleeing ? .65 : 0, this.rig.currentAction);
    }
    // the red alarm mark over the head of a frightened citizen
    if (alarmed && !this.alarm) {
      const a = new THREE.Group();
      const cone = new THREE.Mesh(alarmGeo.cone, alarmMat);
      cone.rotation.x = Math.PI;
      cone.position.y = 0.2;
      const dot = new THREE.Mesh(alarmGeo.dot, alarmMat);
      a.add(cone, dot);
      a.position.y = this.marker ? 2.85 : 2.55;
      this.root.add(a);
      this.alarm = a;
    }
    if (this.alarm) {
      this.alarm.visible = alarmed;
      this.alarm.rotation.y += dt * 3;
      this.alarm.position.y = (this.marker ? 2.85 : 2.55) + Math.sin(t * 7 + this.bob) * 0.05;
    }
    if (this.bubble && this.bubbleT > 0) {
      this.bubbleT -= dt;
      const m = this.bubble.material as THREE.SpriteMaterial;
      m.opacity = Math.min(1, this.bubbleT * 3);
      this.bubble.position.y = 2.95 + Math.sin(t * 5 + this.bob) * 0.03;
      if (this.bubbleT <= 0) this.bubble.visible = false;
    }
    if (this.marker) {
      this.marker.rotation.y += dt * 1.8;
      this.marker.position.y = 2.35 + Math.sin(t * 2.2 + this.bob) * 0.07;
    }
  }
}
