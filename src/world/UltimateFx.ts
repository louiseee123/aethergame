// One-off spectacle for the Overdrive ultimates: slash lines, beams, pillars, vortices, debris, souls, glints ...
// Everything is additive, unlit and short-lived; the heavy lifting (lifetime, fade, disposal) is CombatVFX.addEffect().
import * as THREE from 'three';
import type { CombatVFX } from './CombatVFX';

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const easeOut = (x: number): number => 1 - Math.pow(1 - clamp01(x), 3);

// ---------------------------------------------------------------------------------------------------------------------
// shared canvas textures
// ---------------------------------------------------------------------------------------------------------------------
const texCache: Record<string, THREE.CanvasTexture> = {};
function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  let t = texCache[key];
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache[key] = t;
  return t;
}
const glowTex = (): THREE.CanvasTexture =>
  canvasTex('glow', 64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.7)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
const starTex = (): THREE.CanvasTexture =>
  canvasTex('star', 128, 128, (g) => {
    g.translate(64, 64);
    const arm = (rot: number, len: number, w: number): void => {
      g.save();
      g.rotate(rot);
      const gr = g.createLinearGradient(-len, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-len, 0);
      g.quadraticCurveTo(0, -w, len, 0);
      g.quadraticCurveTo(0, w, -len, 0);
      g.fill();
      g.restore();
    };
    arm(0, 62, 5);
    arm(Math.PI / 2, 62, 5);
    arm(Math.PI / 4, 34, 3);
    arm(-Math.PI / 4, 34, 3);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 22);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 22, 0, Math.PI * 2);
    g.fill();
  });
/** horizontal blade of light: razor core, soft shoulders, tapered ends */
const lineTex = (): THREE.CanvasTexture =>
  canvasTex('line', 256, 64, (g) => {
    const gx = g.createLinearGradient(0, 0, 256, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.12, 'rgba(255,255,255,0.85)');
    gx.addColorStop(0.5, 'rgba(255,255,255,1)');
    gx.addColorStop(0.88, 'rgba(255,255,255,0.85)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gx;
    g.fillRect(0, 0, 256, 64);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, 64);
    gy.addColorStop(0, 'rgba(0,0,0,0)');
    gy.addColorStop(0.36, 'rgba(0,0,0,0.25)');
    gy.addColorStop(0.47, 'rgba(0,0,0,1)');
    gy.addColorStop(0.53, 'rgba(0,0,0,1)');
    gy.addColorStop(0.64, 'rgba(0,0,0,0.25)');
    gy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gy;
    g.fillRect(0, 0, 256, 64);
  });
const pillarTex = (): THREE.CanvasTexture =>
  canvasTex('pillar', 32, 128, (g) => {
    const gy = g.createLinearGradient(0, 0, 0, 128);
    gy.addColorStop(0, 'rgba(255,255,255,0)');
    gy.addColorStop(0.2, 'rgba(255,255,255,0.55)');
    gy.addColorStop(0.8, 'rgba(255,255,255,0.9)');
    gy.addColorStop(1, 'rgba(255,255,255,0.1)');
    g.fillStyle = gy;
    g.fillRect(0, 0, 32, 128);
    g.globalCompositeOperation = 'destination-in';
    const gx = g.createLinearGradient(0, 0, 32, 0);
    gx.addColorStop(0, 'rgba(0,0,0,0.2)');
    gx.addColorStop(0.5, 'rgba(0,0,0,1)');
    gx.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = gx;
    g.fillRect(0, 0, 32, 128);
  });
const stripeTex = (): THREE.CanvasTexture =>
  canvasTex(
    'stripe',
    256,
    128,
    (g) => {
      g.clearRect(0, 0, 256, 128);
      for (let i = 0; i < 14; i++) {
        const x = (i / 14) * 256 + Math.sin(i * 7.3) * 6;
        const w = 4 + ((i * 37) % 11);
        const gr = g.createLinearGradient(x - w, 0, x + w, 0);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.5, `rgba(255,255,255,${0.35 + ((i * 53) % 60) / 100})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.save();
        g.translate(x, 64);
        g.transform(1, 0, -0.9, 1, 0, 0); // slanted: reads as spiralling wind once it rotates
        g.fillRect(-w, -64, w * 2, 128);
        g.restore();
      }
      g.globalCompositeOperation = 'destination-in';
      const gy = g.createLinearGradient(0, 0, 0, 128);
      gy.addColorStop(0, 'rgba(0,0,0,0)');
      gy.addColorStop(0.25, 'rgba(0,0,0,1)');
      gy.addColorStop(0.75, 'rgba(0,0,0,1)');
      gy.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gy;
      g.fillRect(0, 0, 256, 128);
    },
    true
  );
/** speed smear: dark-to-bright along +X (the comet tail points back along the path), soft edges in Y */
const smearTex = (): THREE.CanvasTexture =>
  canvasTex('smear', 256, 64, (g) => {
    const gx = g.createLinearGradient(0, 0, 256, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    gx.addColorStop(0.9, 'rgba(255,255,255,0.8)');
    gx.addColorStop(1, 'rgba(255,255,255,0.15)');
    g.fillStyle = gx;
    g.fillRect(0, 0, 256, 64);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, 64);
    gy.addColorStop(0, 'rgba(0,0,0,0)');
    gy.addColorStop(0.3, 'rgba(0,0,0,0.85)');
    gy.addColorStop(0.5, 'rgba(0,0,0,1)');
    gy.addColorStop(0.7, 'rgba(0,0,0,0.85)');
    gy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gy;
    g.fillRect(0, 0, 256, 64);
  });
const crackTex = (): THREE.CanvasTexture =>
  canvasTex('crack', 256, 256, (g) => {
    g.translate(128, 128);
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    let seed = 7;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 15; i++) {
      let a = (i / 15) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
      let x = 0;
      let y = 0;
      g.lineWidth = 4.2;
      g.beginPath();
      g.moveTo(0, 0);
      for (let s = 0; s < 9; s++) {
        a += (rnd() - 0.5) * 0.7;
        x += Math.cos(a) * (10 + rnd() * 9);
        y += Math.sin(a) * (10 + rnd() * 9);
        g.lineTo(x, y);
        g.lineWidth = Math.max(0.8, 4.2 - s * 0.4);
      }
      g.stroke();
    }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.2, 'rgba(255,255,255,0.25)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(-128, -128, 256, 256);
  });

const additive = (tex: THREE.Texture | null, color: number, opacity = 1, hot = 1.6): THREE.MeshBasicMaterial => {
  const m = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(color).multiplyScalar(hot),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  return m;
};

const DEBRIS_GEO = new THREE.IcosahedronGeometry(1, 0);
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

export class UltimateFx {
  private debrisMats = new Map<number, THREE.MeshStandardMaterial>();

  constructor(private readonly vfx: CombatVFX) {}

  // -------------------------------------------------------------------------------------------------------------------
  /** a four-point star flare that blooms and dies (blade glints, muzzle flares, the eye flare) */
  public glint(pos: THREE.Vector3, color: number, size = 0.5, life = 0.35, spin = 0.6): void {
    const mat = new THREE.SpriteMaterial({
      map: starTex(),
      color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(1.7),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      rotation: Math.random() * Math.PI,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.renderOrder = 8;
    this.vfx.addEffect({
      mesh: sp,
      life,
      maxLife: life,
      dispose: true,
      tick: (dt, k) => {
        const t = 1 - k;
        const s = size * (0.25 + 1.5 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5)) * (0.55 + 0.45 * k);
        sp.scale.set(s, s, 1);
        mat.opacity = k < 0.5 ? k * 2 : 1;
        mat.rotation += spin * dt;
      },
    });
  }

  /** soft round flash (muzzle bloom, impact core) */
  public bloom(pos: THREE.Vector3, color: number, size = 1.2, life = 0.22): void {
    const mat = new THREE.SpriteMaterial({
      map: glowTex(),
      color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(1.8),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.renderOrder = 8;
    this.vfx.addEffect({
      mesh: sp,
      life,
      maxLife: life,
      dispose: true,
      tick: (_dt, k) => {
        const s = size * (1.4 - 0.9 * k);
        sp.scale.set(s, s, 1);
        mat.opacity = Math.min(1, k * 1.6);
      },
    });
  }

  /** a soft speed smear along a dash (replaces the solid ghost cylinder): bright where the hero arrived, fading behind */
  public smear(from: THREE.Vector3, to: THREE.Vector3, color: number, height = 1.9, life = 0.38): void {
    const dist = from.distanceTo(to);
    if (dist < 0.3) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = additive(smearTex(), color, 0.55, 1.5);
    const mesh = new THREE.Mesh(geo, mat);
    const core = new THREE.Mesh(geo, additive(smearTex(), 0xffffff, 0.8, 2.0));
    core.scale.set(1, 0.16, 1);
    core.position.z = 0.003;
    mesh.add(core);
    _x.subVectors(to, from).setY(0).normalize();
    _z.set(0, 1, 0).cross(_x).normalize(); // plane normal: horizontal, perpendicular to the path
    _y.crossVectors(_z, _x).normalize();
    _m.makeBasis(_x, _y, _z);
    mesh.quaternion.setFromRotationMatrix(_m);
    mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2 + height * 0.5, (from.z + to.z) / 2);
    mesh.renderOrder = 6;
    this.vfx.addEffect({
      mesh,
      life,
      maxLife: life,
      dispose: false,
      tick: (_dt, k) => {
        mesh.scale.set(dist, height * (0.55 + 0.45 * k), 1);
        mat.opacity = 0.55 * k;
        (core.material as THREE.MeshBasicMaterial).opacity = 0.8 * k;
      },
    });
    setTimeout(() => {
      geo.dispose();
      mat.dispose();
      (core.material as THREE.Material).dispose();
    }, life * 1000 + 600);
  }

  /**
   * A razor line of light across the screen: lies in the plane facing the camera, along `dir`, centred on `center`.
   * `length` is the full length; it whips out in the first fifth of its life then thins and fades.
   */
  public slashLine(center: THREE.Vector3, dir: THREE.Vector3, length: number, color: number, camPos: THREE.Vector3, thickness = 0.28, life = 0.5): void {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = additive(lineTex(), color, 1, 1.9);
    const mesh = new THREE.Mesh(geo, mat);
    _x.copy(dir).normalize();
    _z.subVectors(camPos, center).normalize();
    _y.crossVectors(_z, _x).normalize();
    _z.crossVectors(_x, _y).normalize();
    _m.makeBasis(_x, _y, _z);
    mesh.quaternion.setFromRotationMatrix(_m);
    mesh.position.copy(center);
    mesh.renderOrder = 7;
    // white-hot core in front of the coloured glow
    const core = new THREE.Mesh(geo, additive(lineTex(), 0xffffff, 1, 2.2));
    core.position.z = 0.002;
    mesh.add(core);
    this.vfx.addEffect({
      mesh,
      life,
      maxLife: life,
      dispose: false,
      tick: (_dt, k) => {
        const t = 1 - k;
        const grow = easeOut(t / 0.22);
        const thin = 1 - clamp01((t - 0.22) / 0.78);
        mesh.scale.set(length * grow, thickness * (0.25 + 0.75 * thin), 1);
        mat.opacity = Math.min(1, k * 2.2);
        (core.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 3);
      },
    });
    // the shared plane geometry + the materials are freed with the effect
    setTimeout(() => {
      geo.dispose();
      mat.dispose();
      (core.material as THREE.Material).dispose();
    }, life * 1000 + 600);
  }

  /** a straight beam of light between two points (cannon, rail, verdict ray) */
  public beam(from: THREE.Vector3, to: THREE.Vector3, radius: number, color: number, life = 0.5, growIn = 0.1): void {
    const len = from.distanceTo(to);
    const geo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, 0.5);
    const outer = new THREE.Mesh(geo, additive(null, color, 0.7, 1.8));
    const inner = new THREE.Mesh(geo, additive(null, 0xffffff, 1, 2.4));
    const g = new THREE.Group();
    g.add(outer, inner);
    g.position.copy(from);
    g.lookAt(to);
    outer.renderOrder = inner.renderOrder = 7;
    this.vfx.addEffect({
      mesh: g,
      life,
      maxLife: life,
      dispose: true,
      tick: (_dt, k) => {
        const t = 1 - k;
        const gr = easeOut(t / growIn);
        const sh = 1 - Math.pow(clamp01((t - 0.15) / 0.85), 1.5);
        const flick = 1 + 0.08 * Math.sin(t * 90);
        outer.scale.set(radius * sh * flick, radius * sh * flick, len * gr);
        inner.scale.set(radius * 0.38 * sh, radius * 0.38 * sh, len * gr);
        (outer.material as THREE.MeshBasicMaterial).opacity = 0.7 * Math.min(1, k * 2);
      },
    });
    // the cylinder geometry is shared by both meshes: free it only once
    const geoDispose = geo.dispose.bind(geo);
    geo.dispose = (): void => undefined;
    setTimeout(geoDispose, life * 1000 + 600);
  }

  /** A warm, translucent beam with a narrower luminous core for Justice Blast. */
  public justiceBeam(from: THREE.Vector3, to: THREE.Vector3, radius: number, color: number, life = 3.4): void {
    const len = from.distanceTo(to);
    const geo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
    geo.rotateX(Math.PI / 2); geo.translate(0, 0, .5);
    const outerMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff9e5, transparent: true, opacity: .88, depthWrite: false, side: THREE.DoubleSide });
    const outer = new THREE.Mesh(geo, outerMat), core = new THREE.Mesh(geo.clone(), coreMat);
    const group = new THREE.Group(); group.add(outer, core); group.position.copy(from); group.lookAt(to);
    outer.renderOrder = core.renderOrder = 7;
    this.vfx.addEffect({ mesh: group, life, maxLife: life, dispose: true, tick: (_dt, k) => {
      const t = 1 - k, grow = easeOut(t / .08), fade = Math.min(1, k / .16);
      const flicker = 1 + .07 * Math.sin(t * 60);
      outer.scale.set(radius * flicker * fade, radius * flicker * fade, len * grow);
      core.scale.set(radius * .43 * fade, radius * .43 * fade, len * grow);
      outerMat.opacity = .42 * fade; coreMat.opacity = .88 * fade;
    }});
  }

  /** the finishing flourish: a soft column of light, a ground shockwave, sparks and a flare (replaces the solid overdrive cylinder) */
  public burst(pos: THREE.Vector3, color: number, k = 1): void {
    this.pillar(pos, 7 * k, 0.5 * k, color, 0.8);
    this.vfx.spawnShockwave(pos.clone(), color, 1.3 * Math.min(k, 2));
    this.vfx.spawnImpactSparks(pos.clone().setY(pos.y + 0.8), true);
    this.glint(pos.clone().setY(pos.y + 1.1 * k), color, 1.5 * k, 0.5);
  }

  /** a column of light from the sky to the ground (heaven's verdict, the slam's aftershock) */
  public pillar(pos: THREE.Vector3, height: number, radius: number, color: number, life = 1.0): void {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
    geo.translate(0, 0.5, 0);
    const outer = new THREE.Mesh(geo, additive(pillarTex(), color, 0.75, 1.7));
    const core = new THREE.Mesh(geo, additive(pillarTex(), 0xffffff, 1, 2.2));
    const g = new THREE.Group();
    g.add(outer, core);
    g.position.copy(pos);
    outer.renderOrder = core.renderOrder = 7;
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.2, 1, 40), additive(glowTex(), color, 0.9, 1.7));
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.06;
    g.add(halo);
    this.vfx.addEffect({
      mesh: g,
      life,
      maxLife: life,
      dispose: false,
      tick: (_dt, k) => {
        const t = 1 - k;
        const open = easeOut(t / 0.12);
        const close = k < 0.45 ? k / 0.45 : 1;
        const r = radius * open * (0.25 + 0.75 * close) * (1 + 0.05 * Math.sin(t * 60));
        outer.scale.set(r, height, r);
        core.scale.set(r * 0.42, height, r * 0.42);
        halo.scale.setScalar(r * 2.6);
        (outer.material as THREE.MeshBasicMaterial).opacity = 0.75 * Math.min(1, close * 1.2);
        (core.material as THREE.MeshBasicMaterial).opacity = Math.min(1, close * 1.4);
        (halo.material as THREE.MeshBasicMaterial).opacity = 0.9 * close;
      },
    });
    setTimeout(() => {
      geo.dispose();
      halo.geometry.dispose();
      for (const m of [outer.material, core.material, halo.material]) (m as THREE.Material).dispose();
    }, life * 1000 + 600);
  }

  /** whirling wind column around `center` (the polearm whirl, the reaper's soul-storm) */
  public vortex(center: THREE.Vector3, radius: number, height: number, color: number, life = 1.4, follow?: THREE.Object3D, strength = 1): void {
    const geo = new THREE.CylinderGeometry(1, 0.38, 1, 28, 1, true);
    geo.translate(0, 0.5, 0);
    const layers: THREE.Mesh[] = [];
    const g = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const tex = stripeTex().clone();
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 1);
      tex.needsUpdate = true;
      const m = new THREE.Mesh(geo, additive(tex, i ? 0xffffff : color, (i ? 0.55 : 0.85) * strength, 1.7));
      m.renderOrder = 6;
      m.scale.set(radius * (1 - i * 0.28), height * (1 - i * 0.1), radius * (1 - i * 0.28));
      g.add(m);
      layers.push(m);
    }
    g.position.copy(center);
    this.vfx.addEffect({
      mesh: g,
      life,
      maxLife: life,
      dispose: false,
      tick: (dt, k) => {
        const t = 1 - k;
        const open = easeOut(t / 0.2) * (k < 0.25 ? k / 0.25 : 1);
        if (follow) follow.getWorldPosition(g.position);
        layers.forEach((m, i) => {
          m.rotation.y += dt * (i ? -17 : 13);
          const tex = (m.material as THREE.MeshBasicMaterial).map!;
          tex.offset.y += dt * (i ? 0.9 : 0.5);
          (m.material as THREE.MeshBasicMaterial).opacity = (i ? 0.55 : 0.85) * strength * Math.min(1, open * 1.2);
          const s = (i ? 0.72 : 1) * radius * (0.35 + 0.65 * open);
          m.scale.set(s, height * (i ? 0.9 : 1) * (0.5 + 0.5 * open), s);
        });
      },
    });
    setTimeout(() => {
      geo.dispose();
      for (const m of layers) {
        (m.material as THREE.MeshBasicMaterial).map?.dispose();
        (m.material as THREE.Material).dispose();
      }
    }, life * 1000 + 600);
  }

  /** a huge glowing crescent (reaper finisher, judgement arc) */
  public crescent(center: THREE.Vector3, rotation: THREE.Euler, radius: number, color: number, life = 0.5): void {
    const geo = new THREE.TorusGeometry(1, 0.075, 8, 48, Math.PI * 1.15);
    const outer = new THREE.Mesh(geo, additive(null, color, 0.95, 1.8));
    const inner = new THREE.Mesh(geo, additive(null, 0xffffff, 1, 2.3));
    inner.scale.setScalar(0.985);
    inner.scale.z = 0.55;
    const g = new THREE.Group();
    g.add(outer, inner);
    g.position.copy(center);
    g.rotation.copy(rotation);
    outer.renderOrder = inner.renderOrder = 7;
    this.vfx.addEffect({
      mesh: g,
      life,
      maxLife: life,
      dispose: false,
      tick: (_dt, k) => {
        const t = 1 - k;
        const s = radius * (0.55 + 0.6 * easeOut(t / 0.35));
        g.scale.set(s, s, s * (0.6 + 0.4 * k));
        (outer.material as THREE.MeshBasicMaterial).opacity = 0.95 * Math.min(1, k * 2.2);
        (inner.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 3);
      },
    });
    setTimeout(() => {
      geo.dispose();
      (outer.material as THREE.Material).dispose();
      (inner.material as THREE.Material).dispose();
    }, life * 1000 + 600);
  }

  /** radial ground cracks lit from within */
  public groundCrack(pos: THREE.Vector3, radius: number, color: number, life = 1.4): void {
    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = additive(crackTex(), color, 1, 1.9);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * Math.PI;
    m.position.copy(pos).setY(pos.y + 0.05);
    m.renderOrder = 5;
    this.vfx.addEffect({
      mesh: m,
      life,
      maxLife: life,
      dispose: false,
      tick: (_dt, k) => {
        const t = 1 - k;
        m.scale.setScalar(radius * (0.3 + 0.7 * easeOut(t / 0.2)));
        mat.opacity = Math.min(1, k * 1.8);
      },
    });
    setTimeout(() => {
      geo.dispose();
      mat.dispose();
    }, life * 1000 + 600);
  }

  /** chunks of the ground thrown outward and up, tumbling */
  public debris(pos: THREE.Vector3, count: number, color: number, power = 1, spread = 1): void {
    let mat = this.debrisMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.45), roughness: 0.85, metalness: 0.05, emissive: new THREE.Color(color), emissiveIntensity: 0.18 });
      this.debrisMats.set(color, mat);
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (2.5 + Math.random() * 5.5) * power * spread;
      const mesh = new THREE.Mesh(DEBRIS_GEO, mat);
      const s = 0.07 + Math.random() * 0.2 * power;
      mesh.scale.setScalar(s);
      mesh.position.copy(pos).add(V(Math.cos(a) * 0.5, 0.15, Math.sin(a) * 0.5));
      mesh.castShadow = false;
      const vel = V(Math.cos(a) * sp, (3.5 + Math.random() * 6.5) * power, Math.sin(a) * sp);
      const spin = V(Math.random() * 9 - 4.5, Math.random() * 9 - 4.5, Math.random() * 9 - 4.5);
      const life = 1.1 + Math.random() * 0.9;
      this.vfx.addEffect({
        mesh,
        life,
        maxLife: life,
        tick: (dt, k) => {
          vel.y -= 16 * dt;
          mesh.position.addScaledVector(vel, dt);
          if (mesh.position.y < pos.y + 0.05 && vel.y < 0) {
            mesh.position.y = pos.y + 0.05;
            vel.y *= -0.3;
            vel.x *= 0.6;
            vel.z *= 0.6;
          }
          mesh.rotation.x += spin.x * dt;
          mesh.rotation.y += spin.y * dt;
          mesh.scale.setScalar(s * Math.min(1, k * 3));
        },
      });
    }
  }

  /** wisps drawn from `from` toward a live target (the reaper harvests souls to heal the hero) */
  public souls(from: THREE.Vector3, target: THREE.Object3D, color: number, count = 14, delay = 0): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex(),
        color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3).multiplyScalar(1.8),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sp = new THREE.Sprite(mat);
      const start = from.clone().add(V((Math.random() - 0.5) * 1.2, 0.3 + Math.random() * 1.7, (Math.random() - 0.5) * 1.2));
      const ctrl = start.clone().add(V((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3));
      const dest = V();
      const life = 0.9 + Math.random() * 0.5;
      const lag = delay + Math.random() * 0.35;
      const s0 = 0.2 + Math.random() * 0.28;
      let age = -lag;
      sp.position.copy(start);
      sp.visible = false;
      sp.renderOrder = 8;
      this.vfx.addEffect({
        mesh: sp,
        life: life + lag,
        maxLife: life + lag,
        dispose: true,
        tick: (dt) => {
          age += dt;
          if (age < 0) return;
          sp.visible = true;
          const u = clamp01(age / life);
          target.getWorldPosition(dest);
          dest.y += 1.1;
          const e = u * u * (3 - 2 * u);
          const q = 1 - e;
          sp.position.set(
            q * q * start.x + 2 * q * e * ctrl.x + e * e * dest.x,
            q * q * start.y + 2 * q * e * ctrl.y + e * e * dest.y,
            q * q * start.z + 2 * q * e * ctrl.z + e * e * dest.z
          );
          sp.scale.setScalar(s0 * (1 - 0.6 * u));
          mat.opacity = u > 0.85 ? (1 - u) / 0.15 : 1;
        },
      });
    }
  }

  /** a ring of light converging on a point (charging cannon, the aether gathering for a blow) */
  public converge(target: THREE.Object3D, color: number, life = 0.9, count = 16, radius = 1.2): void {
    const pos = V();
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex(),
        color: new THREE.Color(color).multiplyScalar(1.8),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = 8;
      const a = (i / count) * Math.PI * 2 + Math.random();
      const el = (Math.random() - 0.5) * 1.6;
      const off = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const d = life * (0.7 + Math.random() * 0.3);
      let age = -Math.random() * life * 0.45;
      this.vfx.addEffect({
        mesh: sp,
        life,
        maxLife: life,
        dispose: true,
        tick: (dt) => {
          age += dt;
          if (age < 0) {
            sp.visible = false;
            return;
          }
          sp.visible = true;
          const u = clamp01(age / d);
          target.getWorldPosition(pos);
          const r = radius * (1 - u * u);
          sp.position.copy(pos).addScaledVector(off, r);
          sp.scale.setScalar(0.12 + 0.14 * u);
          mat.opacity = u < 0.9 ? 1 : 1 - (u - 0.9) / 0.1;
        },
      });
    }
  }

  /** the glow that sits on a muzzle / blade tip while charging: grows with k */
  public chargeGlow(target: THREE.Object3D, color: number, life = 1.0, maxSize = 1.1): void {
    const mat = new THREE.SpriteMaterial({
      map: glowTex(),
      color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3).multiplyScalar(1.9),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = 8;
    this.vfx.addEffect({
      mesh: sp,
      life,
      maxLife: life,
      dispose: true,
      tick: (_dt, k) => {
        target.getWorldPosition(sp.position);
        const t = 1 - k;
        const s = maxSize * (0.1 + 0.9 * t * t) * (1 + 0.1 * Math.sin(t * 70));
        sp.scale.set(s, s, 1);
        mat.opacity = 0.35 + 0.65 * t;
      },
    });
  }

  /** the bullet of the sniper bullet-cam: a glowing slug with a streak behind it; the caller moves `group` */
  public makeBullet(color: number): THREE.Group {
    const g = new THREE.Group();
    const slug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.13, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2c2).multiplyScalar(2), toneMapped: false })
    );
    slug.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 10), slug.material);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.095;
    const trail = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), additive(lineTex(), color, 0.9, 1.8));
    trail.scale.set(1.8, 0.1, 1);
    trail.position.z = -0.95;
    trail.rotation.y = Math.PI / 2; // lies along z
    const trail2 = trail.clone();
    trail2.rotation.z = Math.PI / 2;
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(color).multiplyScalar(1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    halo.scale.setScalar(0.4);
    g.add(slug, nose, trail, trail2, halo);
    g.traverse((o) => (o.renderOrder = 8));
    return g;
  }

  /** frees what makeBullet() built */
  public disposeBullet(g: THREE.Group): void {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
  }
}
