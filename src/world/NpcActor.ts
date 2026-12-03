// A living townsperson: a dressed humanoid rig that idles, works at its trade, waves at passers-by and turns to face you.
import * as THREE from 'three';
import { CharacterRig } from './CharacterRig';
import { bustPhoto } from '../ui/icons/ItemIcons';
import type { NpcLook, NpcProp, Person, RoleMeta } from '../data/npcs';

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
  if (prop) rig.weaponSocket.add(prop);
  return rig;
}

/** portrait photo for the dialogue box (cached per person) */
export function npcPortrait(key: string, look: NpcLook, meta: RoleMeta, region: number): string {
  return bustPhoto(`npc:${key}`, () => {
    const rig = buildNpcRig(look, meta, region);
    rig.updateLocomotion(0.05, 0, false, false, 'melee');
    rig.updateLocomotion(0.05, 0, false, false, 'melee');
    rig.root.updateMatrixWorld(true);
    const head = new THREE.Vector3();
    rig.headGroup.getWorldPosition(head);
    head.y += 0.12;
    return { obj: rig.root, focus: rig.headGroup, opts: { center: head, size: 1.0, dist: 1.0, yaw: 0.28, lift: 0.0, fov: 24, aim: 0.0 } };
  });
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
    }
    // settle into the idle pose
    for (let i = 0; i < 3; i++) this.rig.updateLocomotion(0.05, 0, false, false, 'melee');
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

  /** the danger is over: a few joyful waves */
  public cheer(): void {
    this.cheerT = 7;
    this.idleT = Math.random() * 1.2;
    this.threat = null;
  }

  public update(dt: number, player: THREE.Vector3 | undefined, t: number): void {
    const dx = player ? player.x - this.root.position.x : 0;
    const dz = player ? player.z - this.root.position.z : 0;
    const dist = player ? Math.hypot(dx, dz) : 999;
    const near = dist < 52;
    if (this.root.visible !== near) this.root.visible = near;
    if (!near) return;

    // face the player when close, otherwise watch the monster (if there is one), otherwise drift back to the resting direction
    const alarmed = this.threat !== null && this.cheerT <= 0;
    const watch = this.threat ? Math.atan2(this.threat.x - this.root.position.x, this.threat.z - this.root.position.z) : this.home;
    const want = dist < 9 ? Math.atan2(dx, dz) : watch;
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
      this.rig.updateLocomotion(dt, 0, false, false, 'melee');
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
