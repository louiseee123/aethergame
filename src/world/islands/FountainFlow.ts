import * as THREE from 'three';

/** Animated droplets and concentric ripples for the village fountain. No colliders or per-drop objects. */
export class FountainFlow {
  public readonly group = new THREE.Group();
  private readonly positions: Float32Array;
  private readonly drops: THREE.Points;
  private readonly rings: THREE.InstancedMesh;
  private readonly opacity: THREE.InstancedBufferAttribute;
  private readonly dummy = new THREE.Object3D();
  private time = 0;
  private readonly touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  private static readonly streams = 6;
  private static readonly perStream = 12;

  constructor() {
    this.group.name = 'fountain-flow';
    const count = FountainFlow.streams * FountainFlow.perStream;
    this.positions = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      uniforms: { uViewport: { value: 350 } },
      transparent: true, depthWrite: false,
      vertexShader: `uniform float uViewport;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(0.10 * uViewport * projectionMatrix[1][1] / max(0.1, -mv.z), 1.0, 18.0);
        }`,
      fragmentShader: `void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = (1.0 - smoothstep(0.23, 0.5, d)) * 0.85;
        gl_FragColor = vec4(0.65, 0.9, 1.0, alpha);
      }`,
    });
    this.drops = new THREE.Points(geo, material);
    this.drops.name = 'fountain-droplets';
    this.drops.frustumCulled = false;
    this.group.add(this.drops);

    const ringGeometry = new THREE.RingGeometry(0.18, 0.23, 24);
    ringGeometry.rotateX(-Math.PI / 2);
    this.opacity = new THREE.InstancedBufferAttribute(new Float32Array(FountainFlow.streams * 2), 1).setUsage(THREE.DynamicDrawUsage);
    ringGeometry.setAttribute('aOpacity', this.opacity);
    const ringMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute float aOpacity; varying float vOpacity;
        void main() { vOpacity = aOpacity; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vOpacity;
        void main() { gl_FragColor = vec4(0.55, 0.88, 1.0, vOpacity); }`,
    });
    this.rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, FountainFlow.streams * 2);
    this.rings.name = 'fountain-ripples';
    this.rings.frustumCulled = false;
    this.group.add(this.rings);
    this.update(0);
  }

  /** `dt` follows the game simulation so pausing freezes the water. */
  public update(dt: number): void {
    this.time += Math.max(0, dt);
    const speed = .55;
    for (let stream = 0; stream < FountainFlow.streams; stream++) {
      const a = stream * Math.PI * 2 / FountainFlow.streams;
      const x = Math.cos(a), z = Math.sin(a);
      for (let i = 0; i < FountainFlow.perStream; i++) {
        const f = (this.time * speed + i / FountainFlow.perStream) % 1;
        const radius = .83 + f * 1.18;
        const k = (stream * FountainFlow.perStream + i) * 3;
        this.positions[k] = x * radius;
        this.positions[k + 1] = 2.18 + Math.sin(f * Math.PI) * .36 - f * 1.43;
        this.positions[k + 2] = z * radius;
      }
      for (let wave = 0; wave < 2; wave++) {
        const f = (this.time * speed + wave * .5) % 1;
        const index = stream * 2 + wave;
        this.dummy.position.set(x * 2.01, .755, z * 2.01);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(.25 + f * 1.25);
        this.dummy.updateMatrix();
        this.rings.setMatrixAt(index, this.dummy.matrix);
        this.opacity.setX(index, (1 - f) * .55);
      }
    }
    this.drops.geometry.attributes.position.needsUpdate = true;
    this.rings.instanceMatrix.needsUpdate = true;
    this.opacity.needsUpdate = true;
    if (typeof window !== 'undefined') {
      const ratio = Math.min(window.devicePixelRatio || 1, this.touch ? 1.5 : 2);
      (this.drops.material as THREE.ShaderMaterial).uniforms.uViewport.value = window.innerHeight * ratio * .5;
    }
  }
}
