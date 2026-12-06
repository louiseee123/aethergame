import * as THREE from 'three';
import type { ArmorDefinition, WeaponDefinition } from '../core/types';
import type { CharacterStats } from '../systems/CharacterStats';
import { CharacterRig } from '../world/CharacterRig';

/** A single, isolated rendering of the same hero rig and equipment data; never touches the gameplay rig or camera. */
export class CharacterPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  private readonly rig: CharacterRig;
  private readonly platform: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private angle = 0.35;
  private zoom = 1;
  private pointers = new Map<number, THREE.Vector2>();
  private pinch = 0;
  private modelKey = '';
  private weaponKey = '';
  private hatKey = '';
  private armorKey = '';
  private width = 0;
  private height = 0;
  private readonly observer: ResizeObserver;

  constructor(stats: CharacterStats) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const canvas = this.renderer.domElement;
    canvas.className = 'character-preview-canvas';
    canvas.setAttribute('aria-label', '3D character preview. Drag to rotate; use the buttons to change view.');
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.scene.add(new THREE.HemisphereLight(0xd9d3ff, 0x251a29, 2.1));
    const light = new THREE.DirectionalLight(0xffe7c5, 3.0);
    light.position.set(-3, 5, 5);
    this.scene.add(light);
    const rim = new THREE.DirectionalLight(0xa779ff, 2.3);
    rim.position.set(3, 3, -4);
    this.scene.add(rim);
    this.platform = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.98, 0.12, 48), new THREE.MeshStandardMaterial({ color: 0x211b2d, metalness: 0.55, roughness: 0.45 }));
    this.platform.position.y = -0.08;
    this.scene.add(this.platform);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.83, 0.012, 8, 64), new THREE.MeshBasicMaterial({ color: 0xc39a55 }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = -0.01;
    this.scene.add(this.ring);
    this.rig = new CharacterRig({ archetype: 'ronin', coatColor: stats.coatColor, hairOrHatColor: stats.hairColor, trimColor: 0xc8d0da });
    this.rig.previewRig = true;
    this.rig.onImportedHeroReady = () => this.draw();
    // Match the world hero: equipment affects stats, not the character's appearance.
    this.rig.gearOverlay = false;
    this.scene.add(this.rig.root);
    this.observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) { this.resize(rect.width, rect.height); this.draw(); }
    });
  }

  attach(container: HTMLElement): void {
    this.observer.disconnect();
    container.appendChild(this.renderer.domElement);
    this.observer.observe(container);
    const bounds = container.getBoundingClientRect();
    this.resize(bounds.width, bounds.height);
    this.draw();
  }

  sync(stats: CharacterStats, weapon: WeaponDefinition, hat: ArmorDefinition | null, armor: ArmorDefinition | null): void {
    let changed = false;
    const modelKey = JSON.stringify([stats.heroClass, stats.coatColor, stats.hairColor, stats.look]);
    if (modelKey !== this.modelKey) {
      this.rig.setHeroClass(stats.heroClass, stats.coatColor, stats.hairColor, stats.look);
      this.modelKey = modelKey;
      changed = true;
      this.weaponKey = this.hatKey = this.armorKey = '';
    }
    const weaponKey = JSON.stringify(weapon);
    const hatKey = JSON.stringify(hat);
    const armorKey = JSON.stringify(armor);
    if (weaponKey !== this.weaponKey) { this.rig.equipWeaponModel(weapon); this.weaponKey = weaponKey; changed = true; }
    if (hatKey !== this.hatKey) { this.rig.equipHeadgearDefinition(hat); this.hatKey = hatKey; changed = true; }
    if (armorKey !== this.armorKey) { this.rig.equipArmorDefinition(armor); this.armorKey = armorKey; changed = true; }
    // Settle the actual class idle once, without a second animation loop.
    if (changed) for (let i = 0; i < 75; i++) this.rig.updateLocomotion(1 / 60, 0, false, false, weapon.category);
    this.draw();
  }

  front(): void { this.angle = 0; this.draw(); }
  back(): void { this.angle = Math.PI; this.draw(); }
  reset(): void { this.angle = 0.35; this.zoom = 1; this.draw(); }

  private resize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private draw(): void {
    this.rig.root.rotation.y = this.angle;
    // Pull back on narrow screens so the whole character fits.
    const fit = Math.max(1, 0.68 / Math.max(0.1, this.camera.aspect));
    this.camera.position.set(0, 1.15, 4.8 * this.zoom * fit);
    this.camera.lookAt(0, 0.94, 0);
    this.renderer.render(this.scene, this.camera);
  }

  private down = (event: PointerEvent): void => {
    this.pointers.set(event.pointerId, new THREE.Vector2(event.clientX, event.clientY));
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.pinch = this.pointers.size === 2 ? this.pointerDistance() : 0;
  };
  private move = (event: PointerEvent): void => {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX - previous.x;
    previous.set(event.clientX, event.clientY);
    if (this.pointers.size === 1) this.angle += dx * 0.012;
    else if (this.pointers.size === 2) {
      const next = this.pointerDistance();
      if (this.pinch > 0 && next > 0) this.zoom = THREE.MathUtils.clamp(this.zoom * this.pinch / next, 0.65, 1.6);
      this.pinch = next;
    }
    this.draw();
  };
  private up = (event: PointerEvent): void => { this.pointers.delete(event.pointerId); this.pinch = 0; };
  private wheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(event.deltaY * 0.001), 0.65, 1.6);
    this.draw();
  };
  private pointerDistance(): number {
    const points = [...this.pointers.values()];
    return points.length === 2 ? points[0].distanceTo(points[1]) : 0;
  }

  dispose(): void {
    const c = this.renderer.domElement;
    this.observer.disconnect();
    c.removeEventListener('pointerdown', this.down); c.removeEventListener('pointermove', this.move);
    c.removeEventListener('pointerup', this.up); c.removeEventListener('pointercancel', this.up); c.removeEventListener('wheel', this.wheel);
    this.platform.geometry.dispose(); (this.platform.material as THREE.Material).dispose();
    this.ring.geometry.dispose(); (this.ring.material as THREE.Material).dispose();
    this.rig.disposeImportedHero();
    // Preview owns its generated geometry and materials. Textures may be shared with the world, so do not dispose them.
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.rig.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    c.remove();
  }
}
