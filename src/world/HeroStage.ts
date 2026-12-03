// The character stage of the start screen: a dark studio of its own (not the village), a lit dais with an aether circle, rim lights
// in the hero's glow colour, and an orbit camera the player can drag, spin, zoom and reset. The hero's real rig is lifted onto the
// stage while the start screen is up and put back (same place, same parent) when the adventure begins.
import * as THREE from 'three';
import type { CharacterRig } from './CharacterRig';

const DAIS_Y = 0.14;
const FOV = 30;
const AUTO_SPEED = 0.34; // rad/s of the idle turntable
const DEFAULT_AZ = 0.5;
const DEFAULT_EL = 0.1;
const ZOOM_MIN = 0.42;
const ZOOM_MAX = 1.7;
const tau = Math.PI * 2;

function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** a soft round dot / glow (white, alpha falls off to the rim) */
function softDot(): THREE.CanvasTexture {
  return canvasTex(128, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
  });
}

/** the aether circle drawn on the dais: rings, runic ticks, spokes and diamonds (white on clear; the material tints it) */
function circleTex(): THREE.CanvasTexture {
  return canvasTex(768, (c, s) => {
    const R = s / 2;
    c.translate(R, R);
    c.strokeStyle = '#fff';
    c.fillStyle = '#fff';
    c.lineCap = 'round';
    const ring = (r: number, w: number, dash: number[] = []): void => {
      c.lineWidth = w;
      c.setLineDash(dash);
      c.beginPath();
      c.arc(0, 0, R * r, 0, tau);
      c.stroke();
    };
    ring(0.97, 5);
    ring(0.9, 2.5);
    ring(0.93, 9, [3, 17]);
    ring(0.66, 3);
    ring(0.62, 2, [14, 10]);
    ring(0.36, 3);
    c.setLineDash([]);
    // 48 fine ticks and 12 long ones between the outer rings
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * tau;
      const long = i % 4 === 0;
      c.lineWidth = long ? 4 : 2;
      c.beginPath();
      c.moveTo(Math.cos(a) * R * (long ? 0.74 : 0.8), Math.sin(a) * R * (long ? 0.74 : 0.8));
      c.lineTo(Math.cos(a) * R * 0.88, Math.sin(a) * R * 0.88);
      c.stroke();
    }
    // two interlaced triangles (a hexagram) and spokes
    for (const off of [0, Math.PI / 3]) {
      c.lineWidth = 3;
      c.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = off - Math.PI / 2 + (k / 3) * tau;
        const x = Math.cos(a) * R * 0.6;
        const y = Math.sin(a) * R * 0.6;
        if (k) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
      c.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * tau + Math.PI / 8;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(Math.cos(a) * R * 0.37, Math.sin(a) * R * 0.37);
      c.lineTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62);
      c.stroke();
      c.save();
      c.rotate(a);
      c.translate(R * 0.5, 0);
      c.rotate(Math.PI / 4);
      c.fillRect(-9, -9, 18, 18);
      c.restore();
    }
  });
}

/** a tall soft shaft of light (bright at the top, gone at the floor) */
function shaftTex(): THREE.CanvasTexture {
  return canvasTex(64, (c, s) => {
    const g = c.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, s, s);
  });
}

const DOME_VERT = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DOME_FRAG = `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow; varying vec3 vP;
void main(){
  float h = normalize(vP).y;
  vec3 c = mix(uMid, uTop, smoothstep(0.0, 0.85, h));
  c = mix(c, uLow, smoothstep(0.0, -0.45, h));
  gl_FragColor = vec4(c, 1.0);
}`;

export class HeroStage {
  readonly scene = new THREE.Scene();
  active = false;

  // ---- the orbit camera -------------------------------------------------------------------------------------------
  az = DEFAULT_AZ;
  private el = DEFAULT_EL;
  private elGoal = DEFAULT_EL;
  private azVel = 0;
  private zoom = 1; // user zoom factor (1 = framed to fit)
  private zoomGoal = 1;
  private dist = 5;
  private frameBoost = 1; // long weapons ask for a wider frame
  private auto = true;
  private dragging = false;
  private idle = 0;
  private resetting = false;
  private t = 0;
  private zone: HTMLElement | null = null;
  private plateEl: HTMLElement | null = null;
  private barEl: HTMLElement | null = null;
  private zoneKey = '';
  private zoneAcc = 0;

  // ---- the hero ---------------------------------------------------------------------------------------------------
  private rig: CharacterRig | null = null;
  private prevParent: THREE.Object3D | null = null;
  private readonly prevPos = new THREE.Vector3();
  private prevRotY = 0;
  private prevFov = 58;
  private readonly target = new THREE.Vector3(0, 1.1, 0);

  // ---- the set ----------------------------------------------------------------------------------------------------
  private readonly glow = new THREE.Color(0x8f5cff);
  private readonly glowGoal = new THREE.Color(0x8f5cff);
  private readonly dome: THREE.ShaderMaterial;
  private readonly fog: THREE.FogExp2;
  private readonly key: THREE.DirectionalLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly rimA: THREE.PointLight;
  private readonly rimB: THREE.PointLight;
  private readonly tinted: THREE.MeshBasicMaterial[] = [];
  private readonly circleA: THREE.Mesh;
  private readonly circleB: THREE.Mesh;
  private readonly moon: THREE.Sprite;
  private readonly moonRing: THREE.Mesh;
  private readonly pts: THREE.Points;
  private readonly seeds: Float32Array;

  constructor(
    private readonly renderPass: { scene: THREE.Scene },
    private readonly mainScene: THREE.Scene,
    env: THREE.Texture | null
  ) {
    const s = this.scene;
    s.background = new THREE.Color(0x05060b);
    if (env) {
      s.environment = env;
      s.environmentIntensity = 0.7;
    }
    this.fog = new THREE.FogExp2(0x0a0c16, 0.04);
    s.fog = this.fog;

    // sky dome: near-black at the top, a haze of the glow colour at the horizon, dark floor below
    this.dome = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color(0x03040a) }, uMid: { value: new THREE.Color(0x120f24) }, uLow: { value: new THREE.Color(0x07080f) } },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 18), this.dome);
    dome.renderOrder = -10;
    s.add(dome);

    // floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(60, 64),
      new THREE.MeshStandardMaterial({ color: 0x0b0d17, roughness: 0.82, metalness: 0.2 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);

    // the dais: a low drum of dark metal with a lit rim and the aether circle on top
    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(1.32, 1.46, DAIS_Y, 56),
      new THREE.MeshStandardMaterial({ color: 0x1b1f2e, roughness: 0.62, metalness: 0.18 }) // (a shiny dais mirrors the room-map lamps: from some sides it went white)
    );
    dais.position.y = DAIS_Y / 2;
    dais.receiveShadow = true;
    s.add(dais);
    const tintMat = (o: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial => {
      const m = new THREE.MeshBasicMaterial({ color: this.glow, toneMapped: false, ...o });
      this.tinted.push(m);
      return m;
    };
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.33, 0.016, 6, 112), tintMat());
    rim.rotation.x = Math.PI / 2;
    rim.position.y = DAIS_Y + 0.002;
    s.add(rim);
    const circle = circleTex();
    const flat = (r: number, y: number, o: THREE.MeshBasicMaterialParameters): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), tintMat({ map: circle, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.renderOrder = -5;
      s.add(m);
      return m;
    };
    this.circleA = flat(1.24, DAIS_Y + 0.004, { opacity: 0.8 });
    this.circleB = flat(3.3, 0.006, { opacity: 0.32 });
    const dot = softDot();
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), tintMat({ map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.004;
    pool.renderOrder = -6;
    s.add(pool);

    // a soft shaft of light from above
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1.7, 7, 40, 1, true),
      tintMat({ map: shaftTex(), transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    shaft.position.y = 3.5 + DAIS_Y;
    shaft.renderOrder = -4;
    s.add(shaft);

    // the moon: a big soft disc and a thin ring that always stand behind the hero as seen from the camera
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: this.glow, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.moon.scale.setScalar(9);
    this.moon.renderOrder = -8;
    s.add(this.moon);
    this.moonRing = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.0, 96), tintMat({ transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
    this.moonRing.renderOrder = -7;
    s.add(this.moonRing);

    // drifting motes of aether
    const N = 90;
    this.seeds = new Float32Array(N * 4);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.seeds[i * 4] = Math.random() * tau; // angle
      this.seeds[i * 4 + 1] = 0.55 + Math.random() * 1.7; // radius
      this.seeds[i * 4 + 2] = Math.random(); // height phase
      this.seeds[i * 4 + 3] = 0.08 + Math.random() * 0.2; // rise speed
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.pts = new THREE.Points(
      pg,
      new THREE.PointsMaterial({ map: dot, size: 0.1, color: this.glow, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    this.pts.frustumCulled = false;
    s.add(this.pts);

    // lights: base, a key and a fill that ride with the camera (every angle is lit), two rims in the glow colour
    s.add(new THREE.HemisphereLight(0xa9b7e6, 0x1a1428, 0.8));
    this.key = new THREE.DirectionalLight(0xfff1de, 3.3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -2.6;
    sc.right = sc.top = 2.6;
    sc.near = 0.5;
    sc.far = 16;
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;
    s.add(this.key, this.key.target);
    this.fill = new THREE.DirectionalLight(0xa9c2ff, 1.25);
    s.add(this.fill, this.fill.target);
    this.rimA = new THREE.PointLight(0xffffff, 16, 9, 2);
    this.rimB = new THREE.PointLight(0xffffff, 16, 9, 2);
    s.add(this.rimA, this.rimB);
  }

  // ====================================================================================================================
  // putting the hero on / taking the hero off
  // ====================================================================================================================
  enter(rig: CharacterRig, camera: THREE.PerspectiveCamera): void {
    if (this.active) return;
    this.rig = rig;
    this.prevParent = rig.root.parent;
    this.prevPos.copy(rig.root.position);
    this.prevRotY = rig.root.rotation.y;
    this.prevFov = camera.fov;
    this.scene.add(rig.root);
    rig.root.position.set(0, DAIS_Y, 0);
    rig.root.rotation.set(0, 0, 0);
    this.renderPass.scene = this.scene;
    camera.fov = FOV;
    camera.updateProjectionMatrix();
    this.az = DEFAULT_AZ;
    this.el = this.elGoal = DEFAULT_EL;
    this.zoom = this.zoomGoal = 1;
    this.idle = 0;
    this.zoneKey = '';
    this.active = true;
  }

  exit(camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;
    this.active = false;
    const rig = this.rig;
    if (rig) {
      (this.prevParent ?? this.mainScene).add(rig.root);
      rig.root.position.copy(this.prevPos);
      rig.root.rotation.set(0, this.prevRotY, 0);
    }
    this.renderPass.scene = this.mainScene;
    camera.clearViewOffset();
    camera.fov = this.prevFov;
    camera.updateProjectionMatrix();
    this.rig = null;
  }

  // ====================================================================================================================
  // the view: drag / spin / zoom / reset
  // ====================================================================================================================
  /** the stage area on screen (the part of the window the card leaves free): the hero is centred in it */
  setZone(el: HTMLElement | null, plate: HTMLElement | null = null, bar: HTMLElement | null = null): void {
    this.zone = el;
    this.plateEl = plate;
    this.barEl = bar;
    this.zoneKey = '';
  }

  /** long weapons (spears, staffs) ask for a wider frame: 1 = a sword, 1.3 = a polearm */
  setWeaponReach(boost: number): void {
    this.frameBoost = Math.max(1, Math.min(1.5, boost));
  }

  bindInput(el: HTMLElement): void {
    const pts = new Map<number, { x: number; y: number }>();
    let pinch0 = 0;
    let zoom0 = 1;
    let lastT = 0;
    const span = (): number => {
      const a = [...pts.values()];
      return a.length < 2 ? 0 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
    };
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragging = true;
      this.resetting = false;
      this.idle = 0;
      this.azVel = 0;
      lastT = performance.now();
      if (pts.size === 2) {
        pinch0 = span();
        zoom0 = this.zoomGoal;
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p || !this.active) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size >= 2) {
        const sp = span();
        if (pinch0 > 8 && sp > 0) this.zoomGoal = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom0 * (pinch0 / sp)));
        return;
      }
      const now = performance.now();
      const da = -dx * 0.0085;
      this.az += da;
      this.azVel = da / Math.max(0.008, (now - lastT) / 1000);
      lastT = now;
      this.elGoal = Math.min(0.62, Math.max(-0.1, this.elGoal + dy * 0.0042));
      this.idle = 0;
    });
    const up = (e: PointerEvent): void => {
      pts.delete(e.pointerId);
      if (pts.size === 0) this.dragging = false;
      // a throw that stops dead is a stop
      if (performance.now() - lastT > 90) this.azVel = 0;
      this.azVel = Math.max(-5, Math.min(5, this.azVel));
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.zoomBy(Math.exp(e.deltaY * 0.0011));
      },
      { passive: false }
    );
    el.addEventListener('dblclick', () => this.resetView());
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === 'ArrowLeft') this.spin(-1);
      else if (e.key === 'ArrowRight') this.spin(1);
      else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') this.zoomBy(0.86);
      else if (e.key === 'ArrowDown' || e.key === '-') this.zoomBy(1.16);
    });
  }

  spin(dir: -1 | 1): void {
    this.azVel = dir * 3.1;
    this.idle = 0;
    this.resetting = false;
  }

  zoomBy(f: number): void {
    this.zoomGoal = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoomGoal * f));
    this.idle = 0;
  }

  toggleAuto(): boolean {
    this.auto = !this.auto;
    this.idle = 0;
    return this.auto;
  }

  get autoOn(): boolean {
    return this.auto;
  }

  resetView(): void {
    this.resetting = true;
    this.azVel = 0;
    this.idle = 0;
  }

  /** the aether colour of the set (lights, circle, motes, haze) eases to it */
  setGlow(hex: number): void {
    this.glowGoal.set(hex);
  }

  // ====================================================================================================================
  // per frame
  // ====================================================================================================================
  update(dt: number, camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;
    this.t += dt;
    const k = (rate: number): number => 1 - Math.exp(-rate * dt);

    // --- glow colour ease
    this.glow.lerp(this.glowGoal, k(5));
    for (const m of this.tinted) m.color.copy(this.glow);
    (this.moon.material as THREE.SpriteMaterial).color.copy(this.glow);
    (this.pts.material as THREE.PointsMaterial).color.copy(this.glow);
    this.rimA.color.copy(this.glow);
    this.rimB.color.copy(this.glow);
    const mid = this.dome.uniforms.uMid.value as THREE.Color;
    mid.setRGB(0.045 + this.glow.r * 0.1, 0.04 + this.glow.g * 0.1, 0.07 + this.glow.b * 0.12);
    this.fog.color.copy(mid);

    // --- the orbit
    if (this.resetting) {
      let d = DEFAULT_AZ - this.az;
      d -= Math.round(d / tau) * tau;
      this.az += d * k(6);
      this.elGoal = DEFAULT_EL;
      this.zoomGoal = 1;
      if (Math.abs(d) < 0.01 && Math.abs(this.zoom - 1) < 0.01) this.resetting = false;
    } else if (!this.dragging) {
      this.az += this.azVel * dt;
      this.azVel *= Math.exp(-3.3 * dt);
      this.idle += dt;
      if (this.auto && this.idle > 2.6) this.az += AUTO_SPEED * Math.min(1, (this.idle - 2.6) / 1.4) * dt;
    }
    this.el += (this.elGoal - this.el) * k(9);
    this.zoom += (this.zoomGoal - this.zoom) * k(9);

    // --- frame the hero in the free part of the window
    const rig = this.rig;
    const hs = rig ? rig.root.scale.y : 0.95;
    this.target.set(0, DAIS_Y + 0.98 * hs, 0);
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.zoneAcc += dt;
    let zr: DOMRect | null = null;
    if (this.zone && (this.zoneKey === '' || this.zoneAcc > 0.3)) {
      this.zoneAcc = 0;
      zr = this.zone.getBoundingClientRect();
    }
    if (zr) {
      // the band between the name plate and the control bar is where the hero stands
      const top = this.plateEl ? Math.max(zr.top, this.plateEl.getBoundingClientRect().bottom + 6) : zr.top;
      const bot = this.barEl ? Math.min(zr.bottom, this.barEl.getBoundingClientRect().top - 4) : zr.bottom;
      const key = `${W}x${H}:${Math.round(zr.left)},${Math.round(zr.width)},${Math.round(top)},${Math.round(bot)}`;
      if (key !== this.zoneKey) {
        this.zoneKey = key;
        if (zr.width > 40 && bot - top > 60) {
          const cx = zr.left + zr.width / 2;
          const cy = (top + bot) / 2;
          camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
          // the whole hero (about 2 m with the weapon in hand) takes ~88% of that band
          const frameH = (2.05 * H) / (0.88 * (bot - top));
          this.fitDist = THREE.MathUtils.clamp(frameH / (2 * Math.tan((FOV * Math.PI) / 360)), 3.4, 12);
        } else {
          camera.clearViewOffset();
          this.fitDist = 5;
        }
      }
    }
    this.dist = this.fitDist * this.frameBoost * this.zoom;

    const T = this.target;
    const ce = Math.cos(this.el);
    camera.position.set(T.x + Math.sin(this.az) * ce * this.dist, T.y + Math.sin(this.el) * this.dist + 0.1, T.z + Math.cos(this.az) * ce * this.dist);
    camera.lookAt(T);

    // --- the set follows the camera
    const fwd = new THREE.Vector3(T.x - camera.position.x, 0, T.z - camera.position.z).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x); // screen-right on the ground plane
    const kp = new THREE.Vector3().copy(camera.position).addScaledVector(right, -1.9).add(new THREE.Vector3(0, 1.6, 0));
    this.key.position.copy(kp);
    this.key.target.position.copy(T);
    this.fill.position.copy(camera.position).addScaledVector(right, 2.6).add(new THREE.Vector3(0, 0.2, 0));
    this.fill.target.position.copy(T);
    const back = new THREE.Vector3().copy(fwd);
    this.rimA.position.set(T.x + back.x * 2.2 - back.z * 1.6, T.y + 0.7, T.z + back.z * 2.2 + back.x * 1.6);
    this.rimB.position.set(T.x + back.x * 2.2 + back.z * 1.6, T.y + 0.5, T.z + back.z * 2.2 - back.x * 1.6);
    this.moon.position.set(T.x + back.x * 4.6, T.y + 0.25, T.z + back.z * 4.6);
    this.moonRing.position.set(T.x + back.x * 4.4, T.y + 0.25, T.z + back.z * 4.4);
    this.moonRing.lookAt(camera.position.x, T.y + 0.25, camera.position.z);

    // --- slow turning of the circles, a breathing of the pool, the motes
    this.circleA.rotation.z += dt * 0.22;
    this.circleB.rotation.z -= dt * 0.1;
    const arr = this.pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < arr.count; i++) {
      const a = this.seeds[i * 4] + this.t * 0.18 * (i % 2 ? 1 : -1);
      const r = this.seeds[i * 4 + 1];
      const h = (this.seeds[i * 4 + 2] + this.t * this.seeds[i * 4 + 3] * 0.3) % 1;
      arr.setXYZ(i, Math.cos(a) * r, DAIS_Y + h * 3.4, Math.sin(a) * r);
    }
    arr.needsUpdate = true;
  }

  private fitDist = 5;
}
