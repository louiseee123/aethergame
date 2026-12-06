import * as THREE from 'three';

interface BladeTrail {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  tip: THREE.Object3D;
  base: THREE.Object3D;
  samples: THREE.Vector3[];
  color: THREE.Color;
  active: number;
  fade: number;
}

export interface ActiveVfx {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  velocity?: THREE.Vector3;
  scaleGrow?: number;
  /** custom per-frame driver (k = remaining life 1 -> 0); when given the generic opacity fade is skipped */
  tick?: (dt: number, k: number) => void;
  /** free the geometry / materials of the mesh tree when the effect ends (effects that own unique buffers) */
  dispose?: boolean;
  /** Captured once so translucent effects fade from their authored opacity. */
  baseOpacity?: number;
  /** Cleanup for effects that share geometry with a live model. */
  onExpire?: () => void;
}

export class CombatVFX {
  private group: THREE.Group = new THREE.Group();
  private effects: ActiveVfx[] = [];
  private trails: BladeTrail[] = [];
  private dashTextures: {spark:THREE.Texture; smoke:THREE.Texture; magic:THREE.Texture; trace:THREE.Texture} | null = null;

  /** Kenney CC0 sprites are shared by all short-lived dash motes, never disposed with an individual sprite. */
  private dashParticle(kind: 'spark' | 'smoke' | 'magic' | 'trace', pos: THREE.Vector3, color: number, size: number, life: number, velocity: THREE.Vector3): void {
    if (typeof document === 'undefined' || typeof window === 'undefined' || typeof Image === 'undefined') return;
    if (!this.dashTextures) {
      const loader=new THREE.TextureLoader(), base=`${import.meta.env.BASE_URL}assets/dash-particles/`;
      const load=(name:string)=>{const t=loader.load(`${base}${name}.png`);t.colorSpace=THREE.SRGBColorSpace;return t;};
      this.dashTextures={spark:load('spark_01'),smoke:load('smoke_05'),magic:load('magic_03'),trace:load('trace_01')};
    }
    const material=new THREE.SpriteMaterial({map:this.dashTextures[kind],color,transparent:true,opacity:kind==='smoke'?.42:.85,depthWrite:false,blending:kind==='smoke'?THREE.NormalBlending:THREE.AdditiveBlending});
    const sprite=new THREE.Sprite(material);sprite.name=`dash-particle-${kind}`;sprite.position.copy(pos);sprite.scale.set(size,size,1);
    this.addEffect({mesh:sprite,life,maxLife:life,onExpire:()=>material.dispose(),tick:(dt,k)=>{sprite.position.addScaledVector(velocity,dt);material.opacity=(kind==='smoke'?.42:.85)*k;sprite.scale.setScalar(size*(1+(1-k)*.65));}});
  }

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Root for isolated cinematic render layers; effects remain owned by CombatVFX. */
  public get cinematicRoot(): THREE.Object3D { return this.group; }

  /** `tint` + `kind`: a bow's thin streak or a staff's orb-bolt in the weapon's own colour (null = a firearm) */
  public spawnMuzzleFlashAndTracer(from: THREE.Vector3, to: THREE.Vector3, isCrit = false, tint: number | null = null, kind: 'bow' | 'staff' | null = null): void {
    const own = tint !== null;
    const flashR = kind === 'bow' ? 0.11 : kind === 'staff' ? 0.21 : 0.26;
    const flashCol = own ? new THREE.Color(tint!).lerp(new THREE.Color(0xffffff), 0.5).getHex() : isCrit ? 0xf5d0fe : 0xffd166;
    const ringCol = own ? tint! : isCrit ? 0xe879f9 : 0x38bdf8;
    const lineCol = own ? tint! : isCrit ? 0xe879f9 : 0xfef08a;
    const lineR = kind === 'bow' ? (isCrit ? 0.038 : 0.026) : kind === 'staff' ? (isCrit ? 0.09 : 0.062) : isCrit ? 0.055 : 0.036;
    // Multi-layered muzzle flare + shockwave ring!
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(flashR, 16, 14),
      new THREE.MeshBasicMaterial({ color: flashCol, transparent: true, opacity: 0.95 })
    );
    flash.position.copy(from);
    this.group.add(flash);
    this.effects.push({ dispose: true, mesh: flash, life: 0.16, maxLife: 0.16, scaleGrow: 4.0 });

    const shockRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.035, 12, 28),
      new THREE.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.9 })
    );
    shockRing.position.copy(from);
    shockRing.lookAt(to);
    this.group.add(shockRing);
    this.effects.push({ dispose: true, mesh: shockRing, life: 0.22, maxLife: 0.22, scaleGrow: 4.5 });

    const dist = from.distanceTo(to);
    const tracerGeo = new THREE.CylinderGeometry(lineR, lineR, dist, 12);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: lineCol,
      transparent: true,
      opacity: 0.94,
    });
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);
    tracer.position.copy(from).lerp(to, 0.5);
    tracer.lookAt(to);
    this.group.add(tracer);
    this.effects.push({ dispose: true, mesh: tracer, life: 0.22, maxLife: 0.22 });
    if (own) {
      // a white-hot core inside the streak; an arrowhead at the end of a bow shot; a burst orb where a bolt lands
      const coreGeo = new THREE.CylinderGeometry(lineR * 0.38, lineR * 0.38, dist, 8);
      coreGeo.rotateX(Math.PI / 2);
      const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }));
      core.position.copy(tracer.position);
      core.lookAt(to);
      this.group.add(core);
      this.effects.push({ dispose: true, mesh: core, life: 0.2, maxLife: 0.2 });
      if (kind === 'bow') {
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }));
        head.geometry.rotateX(Math.PI / 2);
        head.position.copy(to);
        head.lookAt(from);
        head.rotateY(Math.PI);
        this.group.add(head);
        this.effects.push({ dispose: true, mesh: head, life: 0.26, maxLife: 0.26 });
      } else {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), new THREE.MeshBasicMaterial({ color: flashCol, transparent: true, opacity: 0.85 }));
        orb.position.copy(to);
        this.group.add(orb);
        this.effects.push({ dispose: true, mesh: orb, life: 0.24, maxLife: 0.24, scaleGrow: 2.6 });
      }
    }
  }

  /** A hand-cast radiant spear and expanding halo, distinct from a staff bolt. */
  public spawnCelestialLance(from: THREE.Vector3, to: THREE.Vector3, color: number, heavy = false): void {
    const group = new THREE.Group(); group.position.copy(from); group.lookAt(to);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending });
    const white = new THREE.MeshBasicMaterial({ color: 0xfff9df, transparent: true, opacity: .95, depthWrite: false });
    const spear = new THREE.Mesh(new THREE.ConeGeometry(heavy ? .16 : .11, heavy ? .8 : .55, 6), white);
    spear.rotation.x = Math.PI / 2; group.add(spear);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(heavy ? .3 : .22, .018, 6, 24), mat); group.add(halo);
    const flare = new THREE.Mesh(new THREE.OctahedronGeometry(heavy ? .20 : .14), mat.clone()); group.add(flare);
    const delta = to.clone().sub(from); const life = .27;
    this.addEffect({ mesh: group, life, maxLife: life, dispose: true, tick: (_dt, k) => {
      const t = 1 - k; group.position.copy(from).addScaledVector(delta, t);
      halo.rotation.z += .16; flare.rotation.z -= .18;
      mat.opacity = .85 * Math.min(1, k * 4); white.opacity = .95 * Math.min(1, k * 4);
    }});
    const release = new THREE.Mesh(new THREE.TorusGeometry(.22, .016, 6, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .75, depthWrite: false, blending: THREE.AdditiveBlending }));
    release.position.copy(from); release.lookAt(to);
    this.addEffect({ mesh: release, life: .28, maxLife: .28, dispose: true, scaleGrow: 1.4 });
  }

  public spawnSlashArc(targetPos: THREE.Vector3, colorHex = 0x38bdf8, heavy = false, attackerPos?: THREE.Vector3, tilt = 0.5): void {
    // A tapered, translucent cut, oriented toward the attacker instead of a randomly rotated torus.
    const segments = 30, radius = heavy ? 1.0 : 0.72, width = heavy ? 0.23 : 0.15;
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    const color = new THREE.Color(colorHex);
    const coreColor = color.clone().lerp(new THREE.Color(0xffffff), 0.75);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, angle = -1.12 + t * 2.24;
      const w = Math.sin(Math.PI * t) * width;
      for (const edge of [0, 1]) {
        const r = radius + (edge ? w : -w * 0.32);
        positions.push(Math.sin(angle) * r, Math.cos(angle) * r - radius * 0.76, 0);
        const c = edge ? color : coreColor;
        colors.push(c.r, c.g, c.b);
      }
      if (i < segments) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .82, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    mesh.position.copy(targetPos).add(new THREE.Vector3(0, 1.12, 0));
    if (attackerPos && mesh.position.distanceToSquared(attackerPos) > .01) mesh.lookAt(attackerPos.x, mesh.position.y, attackerPos.z);
    mesh.rotateZ(tilt);
    this.group.add(mesh);
    this.effects.push({ dispose: true, mesh, life: heavy ? 0.32 : 0.25, maxLife: heavy ? 0.32 : 0.25, scaleGrow: heavy ? 1.0 : 0.6 });
  }


  /**
   * Live glowing ribbon that follows a blade for `duration` seconds (tip + a point near the hilt are sampled every frame),
   * then fades out. Additive, so older samples simply dim to black.
   */
  public startBladeTrail(tip: THREE.Object3D, base: THREE.Object3D, colorHex: number, duration = 0.5, samples = 22): void {
    const geo = new THREE.BufferGeometry();
    const n = samples * 2;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < samples - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.trails.push({ mesh, geo, tip, base, samples: [], color: new THREE.Color(colorHex), active: duration, fade: 1 });
  }

  /** Expanding ground ring + dust: landings, rear-up slams, hard impacts. */
  public spawnShockwave(pos: THREE.Vector3, colorHex = 0xfbbf24, scale = 1): void {
    for (let r = 0; r < 2; r++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.35 + r * 0.12, 0.5 + r * 0.16, 36),
        new THREE.MeshBasicMaterial({ color: r === 0 ? colorHex : 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(pos).add(new THREE.Vector3(0, 0.08 + r * 0.02, 0));
      ring.scale.setScalar(scale * (1 - r * 0.25));
      this.group.add(ring);
      this.effects.push({ dispose: true, mesh: ring, life: 0.45 + r * 0.12, maxLife: 0.45 + r * 0.12, scaleGrow: 7.5 * scale });
    }
    this.spawnFootstepDust(pos, true);
    this.spawnFootstepDust(pos, true);
  }

  /** Sharp white-hot flash + radial streaks at the exact point of contact (hit-confirm "pop"). */
  public spawnImpactPop(pos: THREE.Vector3, colorHex = 0xffffff, big = false): void {
    const p = pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(big ? 0.34 : 0.22, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false })
    );
    flash.position.copy(p);
    this.group.add(flash);
    this.effects.push({ dispose: true, mesh: flash, life: 0.12, maxLife: 0.12, scaleGrow: big ? 5 : 3.2 });
    const n = big ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const len = (big ? 0.9 : 0.6) * (0.6 + Math.random() * 0.6);
      const streak = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.03, len),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, depthWrite: false })
      );
      streak.position.copy(p);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize();
      streak.lookAt(p.clone().add(dir));
      this.group.add(streak);
      this.effects.push({ dispose: true, mesh: streak, life: 0.2, maxLife: 0.2, velocity: dir.multiplyScalar(5.5) });
    }
  }

  /** A narrow, straight lance of light rather than a sweeping sword arc. */
  public spawnSpearThrust(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const distance = from.distanceTo(to);
    if (distance < .01) return;
    const streak = new THREE.Mesh(new THREE.CylinderGeometry(.015, .045, distance, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .8, depthWrite: false }));
    streak.position.copy(from).lerp(to, .5);
    streak.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.addEffect({ mesh: streak, life: .18, maxLife: .18, dispose: true });
  }

  /** Speed streak along a dash / leap path. */
  public spawnDashTrail(from: THREE.Vector3, to: THREE.Vector3, colorHex = 0x38bdf8): void {
    const dist = from.distanceTo(to);
    if (dist < 0.3) return;
    const streak = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.07, dist),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.55, depthWrite: false })
    );
    streak.position.copy(from).lerp(to, 0.5).add(new THREE.Vector3(0, 1.0, 0));
    streak.lookAt(to.clone().add(new THREE.Vector3(0, 1.0, 0)));
    this.group.add(streak);
    this.effects.push({ dispose: true, mesh: streak, life: 0.26, maxLife: 0.26 });
  }

  /** Dark smoke and a thin aether ring where a shadow-step begins or ends. */
  public spawnShadowBlink(pos: THREE.Vector3, color: number): void {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.16, .22, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .65, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos).add(new THREE.Vector3(0, .05, 0));
    this.addEffect({ mesh: ring, life: .42, maxLife: .42, scaleGrow: 3.2, dispose: true });
    for (let i = 0; i < 12; i++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(.10 + Math.random() * .13, 1),
        new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? color : 0x171020, transparent: true, opacity: .62, depthWrite: false }));
      const a = i * Math.PI * 2 / 12;
      puff.position.copy(pos).add(new THREE.Vector3(Math.cos(a) * .15, .25 + Math.random() * 1.25, Math.sin(a) * .15));
      this.addEffect({ mesh: puff, life: .45 + Math.random() * .25, maxLife: .7,
        velocity: new THREE.Vector3(Math.cos(a) * .65, 2.0 + Math.random(), Math.sin(a) * .65), scaleGrow: .6, dispose: true });
    }
  }

  public spawnParryClashBurst(pos: THREE.Vector3): void {
    // Golden-cyan hexagonal parry shockwave dome + radial sparks!
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 20, 16),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.68,
        wireframe: true,
      })
    );
    dome.position.copy(pos).add(new THREE.Vector3(0, 1.15, 0));
    this.group.add(dome);
    this.effects.push({ dispose: true, mesh: dome, life: 0.38, maxLife: 0.38, scaleGrow: 3.4 });
    this.spawnImpactSparks(pos, true);
  }

  public spawnGuardBreakShatter(pos: THREE.Vector3): void {
    // Shattering crystalline shards flying outward when Enemy Poise breaks!
    for (let i = 0; i < 20; i++) {
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xe879f9 : 0x38bdf8,
          transparent: true,
          opacity: 1,
        })
      );
      shard.position.copy(pos).add(new THREE.Vector3(0, 1.25, 0));
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 8.5,
        2.2 + Math.random() * 5.2,
        (Math.random() - 0.5) * 8.5
      );
      this.group.add(shard);
      this.effects.push({ dispose: true, mesh: shard, life: 0.62, maxLife: 0.62, velocity: vel });
    }
    this.spawnAuraRing(pos, 0xe879f9);
  }

  public spawnImpactSparks(pos: THREE.Vector3, isCrit = false): void {
    // One animated particle buffer per burst, rather than a draw call and geometry for every spark.
    const count = isCrit ? 18 : 10;
    const positions = new Float32Array(count * 3);
    const velocities = Array.from({ length: count }, () => new THREE.Vector3((Math.random() - 0.5) * 6.5, 1.2 + Math.random() * 4.2, (Math.random() - 0.5) * 6.5));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: isCrit ? 0xffaa4a : 0xffd78a, size: isCrit ? 0.14 : 0.10, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.position.copy(pos).add(new THREE.Vector3(0, 1.2, 0));
    this.group.add(points);
    this.effects.push({ dispose: true, mesh: points, life: 0.44, maxLife: 0.44, tick: (dt, k) => {
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        const v = velocities[i];
        attr.setXYZ(i, attr.getX(i) + v.x * dt, attr.getY(i) + v.y * dt, attr.getZ(i) + v.z * dt);
        v.y -= 8 * dt;
      }
      attr.needsUpdate = true;
      mat.opacity = k * 0.95;
    } });
  }

  public spawnAuraRing(pos: THREE.Vector3, colorHex: number): void {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 })
    );
    torus.rotation.x = Math.PI / 2;
    torus.position.copy(pos).add(new THREE.Vector3(0, 0.25, 0));
    this.group.add(torus);
    this.effects.push({ dispose: true,
      mesh: torus,
      life: 0.55,
      maxLife: 0.55,
      velocity: new THREE.Vector3(0, 2.4, 0),
      scaleGrow: 0.8,
    });
  }

  public spawnLootFountain(pos: THREE.Vector3, rarityColorHex: number): void {
    // Rising light pillar + glittering loot fountain particles!
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.55, 4.2, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: rarityColorHex,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    beam.position.copy(pos).add(new THREE.Vector3(0, 2.1, 0));
    this.group.add(beam);
    this.effects.push({ dispose: true, mesh: beam, life: 0.95, maxLife: 0.95 });

    for (let i = 0; i < 18; i++) {
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? rarityColorHex : 0xfef08a,
          transparent: true,
          opacity: 1,
        })
      );
      gem.position.copy(pos).add(new THREE.Vector3(0, 0.85, 0));
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 4.5,
        3.8 + Math.random() * 4.2,
        (Math.random() - 0.5) * 4.5
      );
      this.group.add(gem);
      this.effects.push({ dispose: true, mesh: gem, life: 0.85, maxLife: 0.85, velocity: vel });
    }
  }

  public animateCaptureOrbThrow(
    from: THREE.Vector3,
    to: THREE.Vector3,
    orbHex: number,
    shakes: number,
    captured: boolean,
    onAbsorb?: (amount: number) => void
  ): Promise<void> {
    return new Promise((resolve) => {
      const orbGroup = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 14, 14),
        new THREE.MeshStandardMaterial({ color: orbHex, metalness: 0.8, roughness: 0.2 })
      );
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.225, 0.035, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 6, 32),
        new THREE.MeshBasicMaterial({ color: orbHex, transparent: true, opacity: 0.75 }));
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      core.position.z = 0.22;
      orbGroup.add(sphere, band, halo, core);
      this.group.add(orbGroup);

      const startPos = from.clone().add(new THREE.Vector3(0, 1.35, 0));
      const endPos = to.clone().add(new THREE.Vector3(0, 0.95, 0));
      const flightMs = 650;
      const absorbMs = 520;
      const shakeMs = 650;
      let absorbed = false;
      let lastShake = -1;
      const startT = performance.now();

      const tick = () => {
        const elapsed = performance.now() - startT;
        if (elapsed < flightMs) {
          const t = elapsed / flightMs;
          orbGroup.position.lerpVectors(startPos, endPos, t);
          orbGroup.position.y += Math.sin(t * Math.PI) * 1.85;
          orbGroup.rotation.x += 0.25;
          orbGroup.rotation.y += 0.2;
          halo.rotation.x += 0.12;
          requestAnimationFrame(tick);
          return;
        }

        if (elapsed < flightMs + absorbMs) {
          const a = Math.min(1, (elapsed - flightMs) / absorbMs);
          if (!absorbed) {
            absorbed = true;
            this.spawnShockwave(to.clone(), orbHex, 1.4);
            this.spawnAuraRing(to, orbHex);
          }
          onAbsorb?.(a);
          orbGroup.position.copy(endPos);
          orbGroup.scale.setScalar(1 + Math.sin(a * Math.PI) * 0.8);
          halo.rotation.z += 0.16;
          requestAnimationFrame(tick);
          return;
        }
        onAbsorb?.(1);
        const shakeElapsed = elapsed - flightMs - absorbMs;
        const totalShakeWindow = shakes * shakeMs;
        if (shakeElapsed < totalShakeWindow) {
          orbGroup.position.copy(endPos);
          orbGroup.position.y = to.y + 0.32;
          const phase = (shakeElapsed % shakeMs) / shakeMs;
          const n = Math.floor(shakeElapsed / shakeMs);
          if (n !== lastShake) {
            lastShake = n;
            this.spawnAuraRing(to, orbHex);
          }
          const pulse = Math.sin(phase * Math.PI);
          orbGroup.rotation.z = Math.sin(phase * Math.PI * 4) * 0.55 * (1 - phase);
          orbGroup.position.y += Math.abs(Math.sin(phase * Math.PI * 2)) * 0.12;
          orbGroup.scale.setScalar(1 + 0.18 * pulse);
          halo.rotation.y += 0.12;
          requestAnimationFrame(tick);
          return;
        }

        this.group.remove(orbGroup);
        orbGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
            materials.forEach((material) => material.dispose());
          }
        });
        if (captured) {
          this.spawnLootFountain(to, 0x2dd4bf);
        } else {
          this.spawnImpactSparks(to, false);
        }
        resolve();
      };

      requestAnimationFrame(tick);
    });
  }

  public spawnFootstepDust(pos: THREE.Vector3, large = false): void {
    const count = large ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(large ? 0.14 : 0.09, 6, 6),
        new THREE.MeshBasicMaterial({
          color: 0xd6cfc2,
          transparent: true,
          opacity: 0.55,
        })
      );
      puff.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.1, (Math.random() - 0.5) * 0.45)
      );
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 1.1,
        0.55 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.1
      );
      this.group.add(puff);
      this.effects.push({ dispose: true,
        mesh: puff,
        life: 0.36,
        maxLife: 0.36,
        velocity: vel,
        scaleGrow: 1.4,
      });
    }
  }

  /** A frozen copy of the visible pose, sharing live rig geometry but owning its fading material. */
  public spawnPoseAfterimage(root: THREE.Object3D, color = 0xffd36b): () => void {
    root.updateWorldMatrix(true, true);
    this.group.updateWorldMatrix(true, false);
    const intoGroup = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const ghost = new THREE.Group(); ghost.name = 'pose-afterimage';
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide });
    const baked: THREE.BufferGeometry[] = [];
    const collect = (node: THREE.Object3D): void => {
      if (!node.visible) return;
      if (node instanceof THREE.Mesh) {
        let geometry = node.geometry;
        if (node.userData.dynamicPoseGeometry && !(node instanceof THREE.SkinnedMesh)) { geometry = node.geometry.clone(); baked.push(geometry); }
        if (node instanceof THREE.SkinnedMesh) {
          // Freeze weighted vertices at this frame; sharing a live skeleton would animate the ghost.
          node.skeleton.update(); geometry = node.geometry.clone();
          const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
          const vertex = new THREE.Vector3();
          for (let i = 0; i < pos.count; i++) {
            vertex.fromBufferAttribute(pos, i); node.applyBoneTransform(i, vertex); pos.setXYZ(i, vertex.x, vertex.y, vertex.z);
          }
          pos.needsUpdate = true; geometry.deleteAttribute('skinIndex'); geometry.deleteAttribute('skinWeight'); baked.push(geometry);
        }
        const part = new THREE.Mesh(geometry, material);
        part.matrixAutoUpdate = false;
        part.matrix.multiplyMatrices(intoGroup, node.matrixWorld);
        part.frustumCulled = false;
        ghost.add(part);
      }
      for (const child of node.children) collect(child);
    };
    collect(root);
    let disposed = false;
    const release = (): void => {
      if (disposed) return;
      disposed = true;
      ghost.removeFromParent();
      material.dispose(); baked.forEach(geometry => geometry.dispose()); // rigid geometry remains shared
    };
    const fx: ActiveVfx = { mesh: ghost, life: .68, maxLife: .68, tick: (_dt, k) => { material.opacity = .34 * k; }, onExpire: release };
    this.addEffect(fx);
    return () => {
      release();
      const index = this.effects.indexOf(fx);
      if (index >= 0) this.effects.splice(index, 1);
    };
  }

  public spawnDashAfterimage(pos: THREE.Vector3, yaw: number, colorHex = 0x38bdf8): void {
    this.dashParticle('magic',pos.clone().add(new THREE.Vector3(0,.75,0)),colorHex,.75,.25,new THREE.Vector3(-Math.sin(yaw)*2,.3,-Math.cos(yaw)*2));
  }

  /** Launch of an Aether-step: a ring kicked out of the ground where the hero stood + wind streaks thrown forward. */
  public spawnDashBurst(pos: THREE.Vector3, yaw: number, colorHex = 0x38bdf8): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.46, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos).add(new THREE.Vector3(0, 0.07, 0));
    this.group.add(ring);
    this.effects.push({ dispose: true, mesh: ring, life: 0.34, maxLife: 0.34, scaleGrow: 6.5 });
    for (let i=0;i<9;i++) {
      const angle=i*Math.PI*2/9, side=Math.cos(angle), forward=Math.sin(angle);
      const at=pos.clone().add(new THREE.Vector3(fz*side*.35,.18+(i%3)*.2,-fx*side*.35));
      const velocity=new THREE.Vector3(fz*side*3-fx*(1+forward),1+(i%3),-fx*side*3-fz*(1+forward));
      this.dashParticle(i%3===0?'smoke':'spark',at,i%3===0?0xcad7da:colorHex,i%3===0?.55:.28,.32+i*.015,velocity);
    }
    this.dashParticle('magic',pos.clone().add(new THREE.Vector3(0,.5,0)),colorHex,1,.3,new THREE.Vector3());
    this.spawnFootstepDust(pos, true);
  }

  /** One slice of an Aether-step in flight: the low, forward-leaning afterimage left where the hero just was. */
  public spawnDashStreak(pos: THREE.Vector3, yaw: number, colorHex = 0x38bdf8): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    for(let i=0;i<3;i++) {
      const side=(i-1)*.28;
      const at=new THREE.Vector3(pos.x+fz*side-fx*.3,pos.y+.35+i*.3,pos.z-fx*side-fz*.3);
      this.dashParticle(i===1?'trace':'spark',at,i===1?colorHex:0xe7fbff,i===1?.48:.22,.22,new THREE.Vector3(-fx*3,.25,-fz*3));
    }
  }

  public spawnOverdriveBurst(pos: THREE.Vector3, primaryColor = 0x38bdf8): void {
    // Twin shockwave rings + vertical Aether pillar + 26 golden/cyan sparks!
    for (let r = 0; r < 2; r++) {
      const wave = new THREE.Mesh(
        new THREE.TorusGeometry(0.75 + r * 0.4, 0.09, 10, 28),
        new THREE.MeshBasicMaterial({
          color: r === 0 ? primaryColor : 0xfbbf24,
          transparent: true,
          opacity: 0.95,
        })
      );
      wave.rotation.x = Math.PI / 2;
      wave.position.copy(pos).add(new THREE.Vector3(0, 0.35 + r * 0.4, 0));
      this.group.add(wave);
      this.effects.push({ dispose: true,
        mesh: wave,
        life: 0.62,
        maxLife: 0.62,
        scaleGrow: 5.5 + r * 2.2,
      });
    }

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.72, 6.2, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: primaryColor,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
      })
    );
    pillar.position.copy(pos).add(new THREE.Vector3(0, 3.1, 0));
    this.group.add(pillar);
    this.effects.push({ dispose: true, mesh: pillar, life: 0.72, maxLife: 0.72, scaleGrow: 1.1 });

    for (let i = 0; i < 24; i++) {
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.13, 0),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? primaryColor : 0xfef08a,
          transparent: true,
          opacity: 1,
        })
      );
      shard.position.copy(pos).add(new THREE.Vector3(0, 1.15, 0));
      const angle = (i / 24) * Math.PI * 2;
      const spd = 4.5 + Math.random() * 4.5;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        2.5 + Math.random() * 4.5,
        Math.sin(angle) * spd
      );
      this.group.add(shard);
      this.effects.push({ dispose: true, mesh: shard, life: 0.65, maxLife: 0.65, velocity: vel });
    }
  }

  private updateTrails(dt: number): void {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let t = this.trails.length - 1; t >= 0; t--) {
      const tr = this.trails[t];
      const n = (tr.geo.attributes.position as THREE.BufferAttribute).count / 2;
      if (tr.active > 0) {
        tr.active -= dt;
        tr.tip.getWorldPosition(a);
        tr.base.getWorldPosition(b);
        // the hilt end of the ribbon sits a third of the way up the blade so the sweep reads as a crescent
        b.lerp(a, 0.35);
        // Root snaps (settling after a lunge or a blink) must not draw a long
        // ribbon across the arena that looks like a weapon being thrown.
        if (tr.samples.length && tr.samples[tr.samples.length - 2].distanceTo(a) > 1.1) tr.samples.length = 0;
        tr.samples.push(a.clone(), b.clone());
        if (tr.samples.length > n * 2) tr.samples.splice(0, 2);
      } else {
        tr.fade -= dt * 4.5;
        if (tr.samples.length >= 2) tr.samples.splice(0, 2);
        if (tr.fade <= 0 || tr.samples.length < 2) {
          this.group.remove(tr.mesh);
          tr.geo.dispose();
          (tr.mesh.material as THREE.Material).dispose();
          this.trails.splice(t, 1);
          continue;
        }
      }
      const pos = tr.geo.attributes.position as THREE.BufferAttribute;
      const col = tr.geo.attributes.color as THREE.BufferAttribute;
      const count = tr.samples.length / 2;
      for (let i = 0; i < n; i++) {
        const k = Math.min(count - 1, Math.max(0, i - (n - count)));
        const sa = tr.samples[Math.max(0, k * 2)] ?? tr.samples[0];
        const sb = tr.samples[Math.max(0, k * 2 + 1)] ?? tr.samples[1] ?? sa;
        pos.setXYZ(i * 2, sa.x, sa.y, sa.z);
        pos.setXYZ(i * 2 + 1, sb.x, sb.y, sb.z);
        const age = i < n - count ? 0 : (i - (n - count)) / Math.max(1, count - 1);
        const br = Math.pow(age, 1.6) * Math.max(0, tr.fade);
        col.setXYZ(i * 2, tr.color.r * br, tr.color.g * br, tr.color.b * br);
        col.setXYZ(i * 2 + 1, tr.color.r * br * 0.25, tr.color.g * br * 0.25, tr.color.b * br * 0.25);
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
    }
  }

  /** Adds a custom effect (see ActiveVfx): used by the ultimates for beams, pillars, vortices, debris ... */
  public addEffect(fx: ActiveVfx): void {
    this.group.add(fx.mesh);
    this.effects.push(fx);
  }

  public update(dt: number): void {
    this.updateTrails(dt);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        this.group.remove(fx.mesh);
        if (fx.dispose) {
          fx.mesh.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.geometry) m.geometry.dispose();
            const mat = m.material as THREE.Material | THREE.Material[] | undefined;
            if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
            else mat?.dispose();
          });
        }
        fx.onExpire?.();
        this.effects.splice(i, 1);
        continue;
      }
      if (fx.tick) {
        fx.tick(dt, Math.max(0, fx.life / fx.maxLife));
        continue;
      }
      if (fx.velocity) {
        fx.mesh.position.addScaledVector(fx.velocity, dt);
        fx.velocity.y -= 9.8 * dt * 0.6;
      }
      if (fx.scaleGrow) {
        fx.mesh.scale.addScalar(fx.scaleGrow * dt);
      }
      const meshMat = (fx.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (meshMat && 'opacity' in meshMat) {
        fx.baseOpacity ??= meshMat.opacity;
        meshMat.opacity = fx.baseOpacity * Math.max(0, fx.life / fx.maxLife);
      }
    }
  }
}
