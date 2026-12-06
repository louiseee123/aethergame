import { HOSTILE_SPAWNS } from '../data/hostileCreatures';
import { buildBackHamlet } from './islands/BackHamlet';
import { addVillageProp } from './islands/VillagePropAssets';
import { AnimalRig } from './AnimalRig';
import { COMPANIONS_DB } from '../data/companions';
import { frontierBossesForIsland } from '../data/monsters';
import { WORLD_SIZE, WORLD_BOUND, LAIR_PATH, COLOSSEUM, WAYGATES, ASCENSION_GATE, BASTION, BASTION_GUARDIANS, BASTION_PATROLS, BASTION_ROUTES, VILLAGE_FISHING } from '../data/worldLayout';
import * as THREE from 'three';

import { LootRarity } from '../core/types';
import { ISLANDS_DB, IslandDefinition } from '../data/islands';
import { KITS, STRUCT } from './islands/kits';
import { barrelGeometries, mergeColored, part } from './islands/ModelKit';
import type { SkyUniforms } from './islands/Water';
import { buildVillage } from './islands/Village';
import type { VillageEnv } from './islands/Village';
import { createSmokeSystem } from './islands/Smoke';
import type { SmokeSystem } from './islands/Smoke';
import { NpcActor } from './NpcActor';
import { applyGroundShader, makeTerrain } from './islands/Terrain';
import { buildBiome, makeBiomeMats, makeFree, tacticalRocks } from './islands/Biomes';
import { buildLair } from './islands/Lair';
import { GroundCover } from './islands/GroundCover';
import { buildTrail } from './islands/Trail';
import { CampfireModel, createCrystalVein } from './islands/ResourceModels';
import { BarrelBreak } from './islands/BarrelBreak';
import { replaceBarrel, replaceChest } from './islands/LootAssets';
import { buildRuinedBastion } from './islands/Bastion';
import { buildBastionApproach } from './islands/BastionApproach';
import { buildFishery } from './islands/Fishery';
import { dressOutposts } from './islands/OutpostDetails';
import { buildVillageWindmill } from './islands/VillageWindmill';
import type { LairPlan } from './islands/Lair';
import { LairGate } from './islands/LairGate';
import { MONSTER_BY_ISLAND } from '../data/monsters';
import { LAIR_HOARD } from '../data/lairKeys';
import { LEGENDS } from '../data/companionsLegendary';
import { backyardSpawnsForIsland, ISLAND_BEAST_SLOTS } from '../data/backyard';
import type { BiomeEnv } from './islands/Biomes';
import type { TerrainDef } from './islands/Terrain';
import { CAST, ROLE_META, ROLE_ORDER } from '../data/npcs';
import type { NpcRole, Person, RoleMeta } from '../data/npcs';

export interface ObstacleCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  blocksSight: boolean;
}

export interface InteractableObject {
  id: string;
  type:
    | 'npc_blacksmith'
    | 'npc_captain'
    | 'npc_apothecary'
    | 'npc_beastmaster'
    | 'npc_elder'
    | 'npc_merchant'
    | 'npc_villager'
    | 'chest'
    | 'crate'
    | 'aether_vein'
    | 'herb_patch'
    | 'campfire'
    | 'lore_obelisk'
    | 'shrine'
    | 'waygate'
    | 'astral_nexus'
    | 'colosseum_gauntlet'
    | 'aether_ring_trial'
    | 'fishing_spot'
    | 'moon_pond'
    | 'lair_gate';
  /** the hoard chest of this island's lair (index of the island) */
  lair?: number;
  name: string;
  promptText: string;
  position: THREE.Vector3;
  radius: number;
  used?: boolean;
  /** a standing feature that has nothing more to give (no prompt, no map mark) without being spent like a chest */
  done?: boolean;
  rarity?: LootRarity;
  loreText?: string;
  meshGroup: THREE.Group;
  lootGold?: number;
  lootItemId?: string;
  lootItemQty?: number;
  lootSecondaryItemId?: string;
  lootWeaponId?: string;
  lootArmorId?: string;
  /** townsperson behind this interactable (dialogue source) */
  npc?: { role: NpcRole; person: Person; meta: RoleMeta; actor: NpcActor };
}

export interface WorldRegion {
  id: string;
  name: string;
  subtitle: string;
  center: THREE.Vector2;
  radius: number;
}

export class WorldEnvironment {
  public group: THREE.Group = new THREE.Group();
  public currentIsland: IslandDefinition = ISLANDS_DB[0];
  public obstacles: ObstacleCollider[] = [];
  public occluderMeshes: THREE.Mesh[] = [];
  public interactables: InteractableObject[] = [];
  /** the seal on the monster's den (null on islands without one) */
  public lairGate: LairGate | null = null;
  /** asked while the island is built: has this island's lair been opened already? */
  public isLairOpen: (island: number) => boolean = () => false;
  public regions: WorldRegion[] = [];
  private barrelBreaks: BarrelBreak[] = [];
  private bastionSeal: { gate: THREE.Group; collider: ObstacleCollider } | null = null;
  /** Height of the dock's plank tops; null on islands without a liquid lake. */
  private fishingDeckHeight: number | null = null;
  private animatedGears: THREE.Object3D[] = [];
  private animatedGimbalX: THREE.Object3D[] = [];
  private animatedGimbalY: THREE.Object3D[] = [];
  private beaconCrystals: THREE.Object3D[] = [];
  private activeInteractAnims: {
    kind: 'chest' | 'shatter' | 'forage' | 'pulse';
    obj: InteractableObject;
    elapsed: number;
    duration: number;
  }[] = [];
  private foliageBushes: { group: THREE.Group; x: number; z: number; phase: number; rustle: number }[] = [];
  private skyAirships: { group: THREE.Group; radius: number; speed: number; angle: number; alt: number; center: THREE.Vector2 }[] = [];
  private ambientMotes: THREE.Points | null = null;
  /** lanterns, hearths and fires that throw light after dark (read by DayNightCycle's point-light pool) */
  public nightLights: { pos: THREE.Vector3; color: number; intensity: number; range: number; kind: 'lamp' | 'fire' }[] = [];
  private glowMats: { mat: THREE.MeshBasicMaterial; day: THREE.Color; night: THREE.Color }[] = [];
  private motePositions: Float32Array | null = null;
  private smoke: SmokeSystem | null = null;
  /** the townsfolk standing in the plaza (the game lays a soft contact shadow under each) */
  public npcs: NpcActor[] = [];
  private townAnimals: AnimalRig[] = [];
  public terrain!: TerrainDef;
  /** the sky that the world's water mirrors: zenith / horizon colour, the sun (or moon) and its light (set by the day/night cycle) */
  public readonly skyU: SkyUniforms = {
    zenith: { value: new THREE.Color(0x5f8fcf) },
    horizon: { value: new THREE.Color(0xc7d9e8) },
    sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() },
    sunCol: { value: new THREE.Color(0xfff1d6) },
  };
  private biomeAnimators: ((t: number, dt: number, player?: THREE.Vector3) => void)[] = [];
  /** shared clock for ground / foliage shaders */
  public readonly timeU = { value: 0 };
  private readonly nightU = { value: 0 };

  constructor(scene: THREE.Scene, initialIslandIndex = 0) {
    scene.add(this.group);
    this.rebuildForIsland(initialIslandIndex);
  }

  public rebuildForIsland(islandIndex: number): IslandDefinition {
    const safeIdx = Math.max(0, Math.min(ISLANDS_DB.length - 1, islandIndex));
    this.currentIsland = ISLANDS_DB[safeIdx];
    this.terrain = makeTerrain(safeIdx, this.currentIsland.palette);

    // Cancel outstanding villager loads before removing the previous island.
    for (const npc of this.npcs) npc.dispose();
    for (const animal of this.townAnimals) animal.dispose();
    this.townAnimals = [];
    // Clear previous island meshes, colliders, occluders & interactables cleanly (and free their GPU buffers)
    while (this.group.children.length > 0) {
      const old = this.group.children[0];
      this.group.remove(old);
      old.traverse((c) => {
        if (typeof c.userData.disposeWindmillTextures === 'function') c.userData.disposeWindmillTextures();
        const m = c as THREE.Mesh;
        // Instanced meshes own GPU instance buffers in addition to their geometry.
        if (m instanceof THREE.InstancedMesh) m.dispose();
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
    }
    this.barrelBreaks = [];
    this.bastionSeal = null;
    this.fishingDeckHeight = null;
    this.obstacles = [];
    this.occluderMeshes = [];
    this.interactables = [];
    this.lairGate = null;
    this.animatedGears = [];
    this.animatedGimbalX = [];
    this.animatedGimbalY = [];
    this.beaconCrystals = [];
    this.activeInteractAnims = [];
    this.foliageBushes = [];
    this.skyAirships = [];
    this.ambientMotes = null;
    this.motePositions = null;
    this.nightLights = [];
    this.glowMats = [];
    this.smoke = createSmokeSystem();
    this.group.add(this.smoke.points);
    this.npcs = [];
    this.biomeAnimators = [];

    this.setupRegions();
    this.buildTerrainAndRoads();
    this.buildOakridgeSettlement();
    this.buildWhisperingPinesAndShrine();
    this.buildOutlawCamp();
    this.buildAbandonedClockworkMill();
    dressOutposts({group:this.group, h:(x,z)=>this.getTerrainHeight(x,z), pal:STRUCT[safeIdx], island:safeIdx,
      collide:(a,b,c,d,y,sight)=>this.addBoxCollider(a,b,c,d,y,sight)});
    this.buildFoundryCitadel();
    this.placeFishingHole();
    this.placeLootChests();
    this.placeWorldInteractionsAndResources();
    this.placeWaygatePortals();
    this.placeAstralWorldGate();
    this.placeColosseumAndSkyTrials();
    this.placeMoonPond();
    this.buildIslandBiome();
    buildTrail({ group: this.group, terrain: this.terrain, island: safeIdx, roadColor: this.currentIsland.palette.roadColor, obstacles: this.obstacles, interactables: this.interactables });
    this.buildClockworkSkyshipsAndMotes();

    return this.currentIsland;
  }

  public getTerrainHeight(x: number, z: number): number {
    const ground = this.terrain.height(x, z);
    // These are the tops of the authored paving, not the underlying terrain.
    // Keep the little stone relief under the feet while allowing a shallow step
    // onto the plaza and lanes. Elsewhere preserve the terrain's own height.
    let paving = -Infinity;
    if (Math.hypot(x, z - 5) <= 11.5) paving = .12;
    if (Math.abs(x) <= 3.7 && z >= -40 && z <= 0) paving = Math.max(paving, .095);
    for (const side of [-1, 1]) {
      if (Math.abs(x - side * 20.8) <= 5.7 && Math.abs(z - 16.5) <= 1) paving = Math.max(paving, .06);
      if (Math.abs(x - (side < 0 ? -26 : 24.7)) <= .9 && Math.abs(z - 6.5) <= 9.5) paving = Math.max(paving, .06);
    }
    const f = VILLAGE_FISHING;
    // The shrine's low octagonal dais is a walkable surface, not a decorative floor to sink through.
    const dx = Math.abs(x + 72), dz = Math.abs(z + 32);
    if (dx <= 4.2 && dz <= 4.2 && dx + dz <= 4.2 * Math.SQRT2) {
      return Math.max(ground, this.terrain.height(-72, -32) + .6);
    }
    if (this.fishingDeckHeight !== null && Math.abs(x - f.dockX) <= 1.3 && z <= f.dockZ + .275 && z >= f.dockZ - 4.775) {
      return Math.max(ground, this.fishingDeckHeight);
    }
    if (Math.hypot(x - COLOSSEUM.x, z - COLOSSEUM.z) <= COLOSSEUM.floorRadius) {
      return Math.max(ground, this.terrain.height(COLOSSEUM.x, COLOSSEUM.z) + COLOSSEUM.floorHeight);
    }
    return Math.max(ground, paving);
  }

  /** Liquid lake sites; the village lake also has a dedicated fishing-dock interaction. */
  public getFishableWaterSites(): ReadonlyArray<Readonly<import('./islands/Terrain').LakeSite>> {
    return this.terrain.lakes.filter((lake) => lake.waterId !== undefined);
  }

  public setSky(zenith: THREE.Color, horizon: THREE.Color, dir: THREE.Vector3, col: THREE.Color, intensity: number): void {
    this.skyU.zenith.value.copy(zenith);
    this.skyU.horizon.value.copy(horizon);
    this.skyU.sunDir.value.copy(dir);
    this.skyU.sunCol.value.copy(col).multiplyScalar(Math.min(1.6, intensity));
  }

  private setupRegions(): void {
    const isl = this.currentIsland;
    this.regions = [
      {
        id: 'oakridge_haven',
        name: `${isl.name.split(': ')[1] || isl.name} — Sanctuary`,
        subtitle: `${isl.subtitle} (Safe Zone)`,
        center: new THREE.Vector2(0, 6),
        radius: 26,
      },
      {
        id: 'sunlit_crossroads',
        name: 'Central Borderlands',
        subtitle: `Patrolled Frontier (${isl.recommendedLevels})`,
        center: new THREE.Vector2(0, -35),
        radius: 28,
      },
      {
        id: 'whispering_woods',
        name: 'Western Wilds & Shrine',
        subtitle: `Untamed Biome (${isl.recommendedLevels})`,
        center: new THREE.Vector2(-58, -22),
        radius: 34,
      },
      {
        id: 'redrock_camp',
        name: 'Eastern Garrison Stockade',
        subtitle: `Fortified Outpost (${isl.recommendedLevels})`,
        center: new THREE.Vector2(56, -24),
        radius: 30,
      },
      {
        id: 'abandoned_mill',
        name: 'Ancient Artificer Ruins',
        subtitle: `Relic Vaults (${isl.recommendedLevels})`,
        center: new THREE.Vector2(-52, -74),
        radius: 28,
      },
      {
        id: 'foundry_citadel',
        name: `${isl.bossOverride.name}'s Bastion`,
        subtitle: `${isl.bossOverride.title}`,
        center: new THREE.Vector2(BASTION.x, BASTION.z),
        radius: 32,
      },
    ];
  }

  public getRegionAt(x: number, z: number): WorldRegion {
    for (const r of this.regions) {
      if (Math.hypot(x - r.center.x, z - r.center.y) <= r.radius) {
        return r;
      }
    }
    return {
      id: 'frontier_wilds',
      name: 'Brass Frontier Wilds',
      subtitle: 'Uncharted Borderlands',
      center: new THREE.Vector2(x, z),
      radius: 999,
    };
  }

  private buildTerrainAndRoads(): void {
    const size = WORLD_SIZE;
    const segs = this.terrain.segs;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors: number[] = [];
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = this.terrain.height(vx, vz);
      pos.setY(i, vy);
      this.terrain.paint(vx, vz, vy, col);
      colors.push(col.r, col.g, col.b);
    }

    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    applyGroundShader(terrainMat, this.terrain.detail, this.timeU);
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);

    // Outer world boundary cliffs/walls
    const bound = WORLD_BOUND;
    this.addBoxCollider(-bound - 4, bound + 4, -bound - 4, -bound, 12, false);
    this.addBoxCollider(-bound - 4, bound + 4, bound, bound + 4, 12, false);
    this.addBoxCollider(-bound - 4, -bound, -bound, bound, 12, false);
    this.addBoxCollider(bound, bound + 4, -bound, bound, 12, false);
  }

  /** Unlit glow material that brightens after dark: `dayHex` in daylight, `nightHex` x `boost` at night (boost > 1 feeds the bloom). */
  private glowMaterial(dayHex: number, nightHex: number, boost: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ color: dayHex, ...extra });
    this.glowMats.push({ mat, day: new THREE.Color(dayHex), night: new THREE.Color(nightHex).multiplyScalar(boost) });
    return mat;
  }

  private addNightLight(x: number, y: number, z: number, color: number, intensity: number, range: number, kind: 'lamp' | 'fire'): void {
    this.nightLights.push({ pos: new THREE.Vector3(x, y, z), color, intensity, range, kind });
  }

  /** Warm lit windows on a facade: dark glass by day, glowing at night. `face` = outward normal axis of the wall. */
  private addWindows(cx: number, cz: number, w: number, h: number, d: number, face: 'px' | 'nx' | 'pz' | 'nz', cols: number, rows: number, mat: THREE.Material): void {
    const yBase = this.getTerrainHeight(cx, cz);
    const alongX = face === 'pz' || face === 'nz';
    const span = alongX ? w : d;
    const geo = new THREE.PlaneGeometry(0.85, 1.15);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = ((c + 0.5) / cols - 0.5) * span * 0.78;
        const y = yBase + Math.min(h - 0.9, 1.9 + r * 2.0);
        const win = new THREE.Mesh(geo, mat);
        if (face === 'pz') win.position.set(cx + u, y, cz + d / 2 + 0.02);
        else if (face === 'nz') {
          win.position.set(cx + u, y, cz - d / 2 - 0.02);
          win.rotation.y = Math.PI;
        } else if (face === 'px') {
          win.position.set(cx + w / 2 + 0.02, y, cz + u);
          win.rotation.y = Math.PI / 2;
        } else {
          win.position.set(cx - w / 2 - 0.02, y, cz + u);
          win.rotation.y = -Math.PI / 2;
        }
        this.group.add(win);
      }
    }
  }

  /** Called by the day/night cycle: 0 = day, 1 = night. */
  public setNightGlow(n: number): void {
    this.nightU.value = n;
    for (const g of this.glowMats) g.mat.color.copy(g.day).lerp(g.night, n);
    this.smoke?.setNight(n);
    if (this.ambientMotes) {
      const mat = this.ambientMotes.material as THREE.PointsMaterial;
      mat.opacity = 0.34 + 0.62 * n;
      mat.size = 0.22 + 0.17 * n;
    }
  }

  private addSolidStructure(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    blocksSight = true
  ): THREE.Mesh {
    const yBase = this.getTerrainHeight(x, z);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, yBase + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    this.addBoxCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, yBase + h, blocksSight);
    if (blocksSight) {
      this.occluderMeshes.push(mesh);
    }
    return mesh;
  }

  private addBoxCollider(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    maxY: number,
    blocksSight: boolean
  ): void {
    this.obstacles.push({ minX, maxX, minZ, maxZ, maxY, blocksSight });
  }

  private buildOakridgeSettlement(): void {
    const self = this;
    const env: VillageEnv = {
      group: this.group,
      h: (x, z) => this.getTerrainHeight(x, z),
      collide: (a, b2, c, d, y, sight) => this.addBoxCollider(a, b2, c, d, y, sight),
      occlude: (m) => this.occluderMeshes.push(m),
      register: (mat, kind) => {
        const day = kind === 'win' ? new THREE.Color(0.2, 0.26, 0.34) : new THREE.Color(1, 1, 1);
        const night = kind === 'win' ? new THREE.Color(2.0, 2.0, 2.0) : new THREE.Color(2.3, 2.3, 2.3);
        mat.color.copy(day);
        this.glowMats.push({ mat, day, night });
      },
      light: (x, y, z, color, intensity, range, kind) => this.addNightLight(x, y, z, color, intensity, range, kind),
      smoke: (p) => self.smoke?.add(p),
      gear: (radius, x, y, z, ry, color) => {
        const g = this.createBrassGear(radius, new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: 0.28 }));
        g.position.set(x, y, z);
        g.rotation.y = ry;
        this.group.add(g);
        this.animatedGears.push(g);
      },
      crystal: (o) => this.beaconCrystals.push(o),
      animate: (fn) => this.biomeAnimators.push((_t, dt) => fn(dt)),
    };
    buildVillage(env, KITS[Math.min(KITS.length - 1, this.currentIsland.index)], this.currentIsland.index);
    if (this.currentIsland.index === 0) buildBackHamlet(env, KITS[0]);
    this.smoke?.finish();

    // Townsfolk: the four service NPCs plus an elder, a merchant and two villagers, all dressed for this island
    const cast = CAST[Math.min(CAST.length - 1, this.currentIsland.index)];
    for (const role of ROLE_ORDER) this.createNpc(role, cast[role]);
    const locals: [Person, RoleMeta][] = [
      [{ name: 'Mira Vale', title: 'Caravan Scout', look: { female: true, coat: 0x7b543e, trim: 0xe5bf68, hair: 0x6a3522 }, hi: 'The road needs a brave escort.', r: [] }, { ...ROLE_META.villager1, id: 'npc_quest_scout', at: [-24, 15], faces: [0, 5], marker: true }],
      [{ name: 'Tomas Reed', title: 'Quartermaster', look: { coat: 0x425d77, trim: 0xd7b86f, hair: 0x3f2c20 }, hi: 'Our supplies are scattered beyond town.', r: [] }, { ...ROLE_META.villager2, id: 'npc_quest_quartermaster', at: [24, 15], faces: [0, 5], marker: true }],
      [{ name: 'Lina', title: 'Gardener', look: { female:true, coat:0x6f8f54, trim:0xd4b878, hair:0x5a3528 }, hi:'I tend the little gardens along the wall.', r:['The watch shares its water with my plants.'] }, { ...ROLE_META.villager1, id:'npc_gardener', at:[-27,2.8], faces:[-24,2], marker:false }],
      [{ name: 'Hobb', title: 'Carpenter', look: { coat:0x71503a, trim:0xd1a663, hair:0x38271f }, hi:'A good roof keeps a family dry.', r:['The old mill needs more than a new beam.'] }, { ...ROLE_META.villager2, id:'npc_carpenter', at:[-27,25.5], faces:[-25,20], marker:false }],
      [{ name: 'Ari', title: 'Messenger', look: { female:true, coat:0x56738a, trim:0xe7bd6b, hair:0x392d28 }, hi:'Messages travel faster than I do.', r:['The north road forks to two wardkeeper camps.'] }, { ...ROLE_META.villager1, id:'npc_messenger', at:[23,4], faces:[18,5], marker:false }],
      [{ name: 'Perrin', title: 'Tailor', look: { coat:0x7c5373, trim:0xd5bc82, hair:0x5b4434 }, hi:'Thread and patience mend nearly anything.', r:['I have banners to mend for the watch.'] }, { ...ROLE_META.villager2, id:'npc_tailor', at:[22,27.5], faces:[20,22], marker:false }],
    ];
    locals.push(
      [{name:'Nera',title:'Stable Keeper',look:{female:true,coat:0x796346,trim:0xd4bb7d,hair:0x563927},hi:'Every traveler deserves a place to rest.',r:['The hounds belong to our beastmaster; they keep the town safe.']},{...ROLE_META.villager1,id:'npc_stable_keeper',at:[17,5],faces:[13,9],marker:false}],
      [{name:'Oren',title:'Lamp Lighter',look:{coat:0x405867,trim:0xd8b46f,hair:0x57412e},hi:'The lamps guide folk home after sunset.',r:['The old stone gate glows even when the lamps go out.']},{...ROLE_META.villager2,id:'npc_lamplighter',at:[-17,12],faces:[-10,8],marker:false}],
      [{name:'Sela',title:'Traveling Scribe',look:{female:true,coat:0x6f597b,trim:0xe2c88b,hair:0x3d2e25},hi:'I record the stories travelers bring home.',r:['The gate has seen more journeys than any of us.']},{...ROLE_META.villager1,id:'npc_scribe',at:[11,24],faces:[11,16],marker:false}]
    );
    for (const [person, meta] of locals) this.createNpc('villager1', person, meta);
    // Friendly, non-interactive companions belonging to the island's beastmaster.
    for (const [x,z,yaw,variant] of [[2.5,11,2.8,0],[7,11,3.3,1]] as const) {
      const base=COMPANIONS_DB.timber_wolf;
      const wolf=new AnimalRig({...base,visual:{...base.visual,scale:variant?.68:.74,primaryColor:variant?0x967a62:0x64748b}});
      wolf.root.name=`town-beastmaster-wolf-${variant+1}`;wolf.root.position.set(x,this.getTerrainHeight(x,z),z);wolf.root.rotation.y=yaw;
      this.group.add(wolf.root);this.townAnimals.push(wolf);
    }
    if (this.currentIsland.index === 0) {
      this.createNpc('villager1', { name:'Elsie', title:'Orchard Keeper', look:{ female:true, coat:0x8e6749, trim:0xd9bc76, hair:0xc49854, variant:2 },
        hi:'We brought the old orchard back to life after the caravan stopped coming.', r:['The foxes came back first. Now we share the fruit.', 'My brother keeps the old watch cottage warm for travelers.'] },
        { ...ROLE_META.villager1, id:'npc_orchard_keeper', at:[-10,42], faces:[-11,49], idle:'forage', marker:false });
      this.createNpc('villager2', { name:'Bram', title:'Retired Caravan Guard', look:{ coat:0x596b51, trim:0xc39b61, hair:0x45372a, variant:1 },
        hi:'This was the last rest stop before the frontier. We made it a home.', r:['Elsie replanted every row by hand.', 'Keep an eye out for raptors beyond the fields.'] },
        { ...ROLE_META.villager2, id:'npc_orchard_guard', at:[9,57], faces:[0,70], marker:false });
    }
    if (this.terrain.lakes.some(l => l.x === VILLAGE_FISHING.x && l.z === VILLAGE_FISHING.z && l.waterId)) {
      this.createNpc('villager1', { name:'Mara Reed', title:'Fisher', look:{ female:true, coat:0x486b78, trim:0xd1bb82, hair:0x443022 },
        hi:'A quiet lake is the best kind of welcome.', r:['The fish bite again if you give the water a little time.'] },
        { ...ROLE_META.villager1, id:'npc_fisher', at:[VILLAGE_FISHING.fisherX,VILLAGE_FISHING.fisherZ], faces:[VILLAGE_FISHING.x,VILLAGE_FISHING.z], radius:2.7, marker:true });
      this.createNpc('villager2', { name:'Iven', title:'Boatwright', look:{ coat:0x6b5948, trim:0xc5a26d, hair:0x514035 },
        hi:'I mend the boats and keep the nets from tangling.', r:['The skiff stays ashore when the wind picks up.','Mara catches the fish; I make sure the boat returns.'] },
        { ...ROLE_META.villager2, id:'npc_boatwright', at:[VILLAGE_FISHING.boatwrightX,VILLAGE_FISHING.boatwrightZ], faces:[VILLAGE_FISHING.shedX,VILLAGE_FISHING.shedZ], radius:2.7, marker:false });
    }
  }

  private createNpc(role: NpcRole, person: Person, meta: RoleMeta = ROLE_META[role]): void {
    const [x, z] = meta.at;
    const y = this.getTerrainHeight(x, z);
    const actor = new NpcActor(person, meta, this.currentIsland.index, x, y, z);
    this.group.add(actor.root);
    this.npcs.push(actor);
    this.addBoxCollider(x - 0.34, x + 0.34, z - 0.34, z + 0.34, y + 1.9, false);
    this.interactables.push({
      id: meta.id,
      type: meta.type,
      name: `${person.name}, ${person.title}`,
      promptText: `Talk to ${person.name} [E]`,
      position: new THREE.Vector3(x, y, z),
      radius: meta.radius,
      meshGroup: actor.root,
      npc: { role, person, meta, actor },
    });
  }

  private placeFishingHole(): void {
    const lake = this.terrain.lakes.find(l => l.x === VILLAGE_FISHING.x && l.z === VILLAGE_FISHING.z && l.waterId);
    if (!lake) return;
    this.fishingDeckHeight = this.terrain.height(VILLAGE_FISHING.dockX,VILLAGE_FISHING.dockZ) + .31;
    // Construction samples terrain only, avoiding feeding the new deck surface back into itself.
    const marker = buildFishery({ group:this.group, h:(x,z)=>this.terrain.height(x,z), pal:STRUCT[this.currentIsland.index],
      collide:(a,b,c,d,y,sight)=>this.addBoxCollider(a,b,c,d,y,sight),
      light:(x,y,z,color,intensity,range,kind)=>this.addNightLight(x,y,z,color,intensity,range,kind) });
    buildVillageWindmill({ group: this.group, h: (x,z) => this.terrain.height(x,z),
      collide: (a,b,c,d,y,sight) => this.addBoxCollider(a,b,c,d,y,sight),
      animate: (fn) => this.biomeAnimators.push((_t, dt) => fn(dt)) });
    if (this.currentIsland.index === 0) {
      // The waterwheel faces the lake; it is an ambient landmark, not a fishing obstruction.
      const mx = 25, mz = -100;
      // Sink the foundation into the uneven bank, never suspend it above a low corner.
      const my = Math.min(this.terrain.height(mx,mz), ...[-1.5,1.5].flatMap(dx => [-1.5,1.5].map(dz => this.terrain.height(mx+dx,mz+dz)))) - .08;
      addVillageProp(this.group, null, 'watermill', [mx,my,mz], 4, Math.PI, root => {
        // The wheel extends below the shell, so ground the building rather than
        // treating the wheel's lowest point as the foundation.
        const model = root.getObjectByName('imported-village-watermill');
        const shell = root.getObjectByName('mill-shell');
        if (model && shell) {
          root.updateWorldMatrix(true,true);
          const base = new THREE.Box3().setFromObject(shell).min.y;
          model.position.y -= base - root.getWorldPosition(new THREE.Vector3()).y;
        }
        const wheel = root.getObjectByName('wheel-spin');
        if (wheel) this.biomeAnimators.push((_t,dt) => { wheel.rotation.x -= dt * .35; });
      });
      this.addBoxCollider(mx-1.7,mx+1.7,mz-1.7,mz+1.7,my+6,true);
    }
    const x=VILLAGE_FISHING.dockX, z=VILLAGE_FISHING.dockZ-1.1;
    this.interactables.push({ id:`isl_${this.currentIsland.index}_fishing_dock`, type:'fishing_spot', name:'Reedwater Fishing Dock',
      promptText:'Fish from the dock [E]', position:new THREE.Vector3(x,this.getTerrainHeight(x,z),z), radius:3.1, meshGroup:marker });
  }

  private buildWhisperingPinesAndShrine(): void {
    const SP = STRUCT[Math.min(STRUCT.length - 1, this.currentIsland.index)];
    const ruinMat = new THREE.MeshStandardMaterial({ color: SP.stone, roughness: 0.9 });
    // Hidden Ancient Aether Shrine deep in Mistwood (-72, -32)
    const sx = -72;
    const sz = -32;
    const sy = this.terrain.height(sx, sz);

    const dais = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.6, 8), ruinMat);
    dais.position.set(sx, sy + 0.3, sz);
    dais.name = 'shrine-walkable-dais'; this.group.add(dais);
    // Solid central altar, kept separate from the pulsing crystal so prayer cannot move its collision.
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(.62, .72, .62, 8), ruinMat);
    altar.name = 'shrine-altar'; altar.position.set(sx, sy + .91, sz); altar.castShadow = true; altar.receiveShadow = true;
    this.group.add(altar);
    this.addBoxCollider(sx - .62, sx + .62, sz - .62, sz + .62, sy + 1.22, false);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const px = sx + Math.cos(ang) * 3.4;
      const pz = sz + Math.sin(ang) * 3.4;
      this.addSolidStructure(px, pz, 0.9, 3.8, 0.9, ruinMat, true);
    }

    const shrineGroup = new THREE.Group();
    shrineGroup.position.set(sx, sy, sz);
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x16a34a,
        emissiveIntensity: 0.9,
      })
    );
    crystal.position.y = 1.9;
    this.beaconCrystals.push(crystal);
    shrineGroup.add(crystal);
    this.group.add(shrineGroup);

    this.interactables.push({
      id: 'mistwood_shrine',
      type: 'shrine',
      name: 'Ancient Aether Sanctuary',
      promptText: 'Channel Healing Aether [E]',
      position: new THREE.Vector3(sx, sy, sz),
      radius: 3.6,
      meshGroup: shrineGroup,
    });
  }

  private buildOutlawCamp(): void {
    const SP = STRUCT[Math.min(STRUCT.length - 1, this.currentIsland.index)];
    const woodMat = new THREE.MeshStandardMaterial({ color: SP.wood, roughness: 0.9 });
    const tentMat = new THREE.MeshStandardMaterial({ color: SP.tent, roughness: 0.85 });

    // Palisade walls that also create tactical LOS cover!
    this.addSolidStructure(44, -15, 8.5, 3.2, 0.9, woodMat, true);
    this.addSolidStructure(44, -33, 8.5, 3.2, 0.9, woodMat, true);
    this.addSolidStructure(68, -24, 1.0, 3.5, 16.0, woodMat, true);

    // Outlaw tents & supply crates
    for (const [tx, tz] of [
      [56, -15],
      [61, -32],
    ]) {
      const y = this.getTerrainHeight(tx, tz);
      const tent = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.4, 4), tentMat);
      tent.position.set(tx, y + 1.7, tz);
      tent.castShadow = true;
      this.group.add(tent);
      this.addBoxCollider(tx - 2.2, tx + 2.2, tz - 2.2, tz + 2.2, y + 3.2, true);
      this.occluderMeshes.push(tent);
    }

    // The outlaw fire uses the same dressed, animated model as the resting fires.
    const cy = this.getTerrainHeight(55, -24);
    const fire = new CampfireModel(711);
    fire.group.position.set(55, cy, -24); this.group.add(fire.group);
    this.biomeAnimators.push((_t, dt) => fire.update(dt));
    this.smoke?.add(new THREE.Vector3(55, cy + 1.2, -24));
    this.addNightLight(55, cy + 1.3, -24, 0xff8a30, 9, 16, 'fire');
  }

  private buildAbandonedClockworkMill(): void {
    const SP = STRUCT[Math.min(STRUCT.length - 1, this.currentIsland.index)];
    const brickMat = new THREE.MeshStandardMaterial({ color: SP.brick, roughness: 0.9 });
    const rustMat = new THREE.MeshStandardMaterial({ color: SP.rust, metalness: 0.6, roughness: 0.5 });

    // Ruined walls creating stealth / line-of-sight corridors
    this.addSolidStructure(-46, -68, 9.0, 4.6, 1.4, brickMat, true);
    this.addSolidStructure(-58, -68, 7.0, 4.2, 1.4, brickMat, true);
    this.addSolidStructure(-60, -76, 1.4, 5.0, 12.0, brickMat, true);
    this.addSolidStructure(-44, -78, 1.4, 3.8, 10.0, brickMat, true);

    const gear = this.createBrassGear(3.2, rustMat);
    const gy = this.getTerrainHeight(-60, -76);
    gear.position.set(-61.0, gy + 3.5, -76);
    gear.rotation.y = Math.PI / 2;
    this.group.add(gear);
    this.animatedGears.push(gear);
  }

  private buildFoundryCitadel(): void {
    const shift = BASTION.z + 92;
    const staging = new THREE.Group(); staging.position.z = shift; this.group.add(staging);
    const pal = STRUCT[Math.min(STRUCT.length - 1, this.currentIsland.index)];
    buildRuinedBastion({
      group: staging,
      h: (x, z) => this.getTerrainHeight(x, z + shift),
      collide: (a, b, c, d, y, sight) => this.addBoxCollider(a, b, c + shift, d + shift, y, sight),
      occlude: mesh => this.occluderMeshes.push(mesh),
      light: (x, y, z, color, intensity, range, kind) => this.addNightLight(x, y, z + shift, color, intensity, range, kind),
      pal, island: this.currentIsland.index,
    });
    this.bastionSeal = buildBastionApproach({ group: this.group, obstacles: this.obstacles,
      h: (x,z) => this.getTerrainHeight(x,z), pal,
      light: (x,y,z,color,intensity,range,kind) => this.addNightLight(x,y,z,color,intensity,range,kind) });
  }

  /** The gate is a normal world collider, removed in place so all collision consumers stay in sync. */
  public setBastionOpen(open: boolean): void {
    const seal = this.bastionSeal;
    if (!seal) return;
    seal.gate.visible = !open;
    const at = this.obstacles.indexOf(seal.collider);
    if (open && at >= 0) this.obstacles.splice(at, 1);
    else if (!open && at < 0) this.obstacles.push(seal.collider);
  }

  private createBrassGear(radius: number, mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.3, 16), mat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    for (let i = 0; i < 8; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.28, radius * 2.3, 0.34), mat);
      tooth.rotation.z = (i * Math.PI) / 8;
      g.add(tooth);
    }
    return g;
  }

  /** the island's own flora, rocks, landmarks, water and weather (see islands/Biomes.ts) */
  private buildIslandBiome(): void {
    const taken: { x: number; z: number; r: number }[] = [];
    if (this.terrain.lakes.some(l => l.x === VILLAGE_FISHING.x && l.z === VILLAGE_FISHING.z && l.waterId))
      taken.push({ x: VILLAGE_FISHING.windmillX, z: VILLAGE_FISHING.windmillZ, r: 6 });
    if (this.currentIsland.index === 0) taken.push({ x:0, z:72, r:8 });
    if (this.currentIsland.index === 0 && this.terrain.lakes.some(l => l.x === VILLAGE_FISHING.x && l.z === VILLAGE_FISHING.z && l.waterId)) taken.push({ x:25, z:-100, r:5 });
    for (const i of this.interactables) taken.push({ x: i.position.x, z: i.position.z, r: i.type.startsWith('npc_') ? 2 : 4 });
    for (const gate of WAYGATES) {
      taken.push({ x: gate.x, z: gate.z, r: 7 });
      taken.push({ x: gate.spawnX, z: gate.spawnZ, r: 5 });
    }
    for (const w of [[-8, -8], [ASCENSION_GATE.x, ASCENSION_GATE.z], [-72, -32], [11, -48], [-18, -68]]) taken.push({ x: w[0], z: w[1], r: 5 });
    // Keep a navigable eastern approach to the remote lair clear of random scatter.
    for (let segment = 0; segment < LAIR_PATH.length - 1; segment++) {
      const [ax, az] = LAIR_PATH[segment], [bx, bz] = LAIR_PATH[segment + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 5);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        taken.push({ x: ax + (bx - ax) * u, z: az + (bz - az) * u, r: 8 });
      }
    }
    // Leave the branching wardkeeper routes and battle grounds clear of procedural scatter.
    for (const route of BASTION_ROUTES) for (let segment = 0; segment < route.length - 1; segment++) {
      const [ax,az] = route[segment], [bx,bz] = route[segment+1];
      const steps = Math.ceil(Math.hypot(bx-ax,bz-az)/6);
      for (let i=0;i<=steps;i++) { const u=i/steps; taken.push({x:ax+(bx-ax)*u,z:az+(bz-az)*u,r:8}); }
    }
    for (const g of BASTION_GUARDIANS) taken.push({x:g.x,z:g.z,r:13});
    for (const p of BASTION_PATROLS) taken.push({x:p.x,z:p.z,r:6});
    taken.push({x:BASTION.x,z:BASTION.z,r:47});
    for (const boss of frontierBossesForIsland(this.currentIsland.index)) taken.push({ x: boss.position[0], z: boss.position[1], r: 14 });
    // the roamers behind the village keep their waypoints free of trees and rocks
    for (const s of [...backyardSpawnsForIsland(this.currentIsland.index), ...HOSTILE_SPAWNS]) for (const [x, z] of s.waypoints) taken.push({ x, z, r: 2.6 });
    for (const wp of ISLAND_BEAST_SLOTS) for (const [x, z] of wp) taken.push({ x, z, r: 2.6 });
    const env: BiomeEnv = {
      group: this.group,
      island: this.currentIsland.index,
      pal: this.currentIsland.palette,
      terrain: this.terrain,
      skyU: this.skyU,
      h: (x, z) => this.getTerrainHeight(x, z),
      slope: (x, z) => {
        const dx = this.getTerrainHeight(x + 1.2, z) - this.getTerrainHeight(x - 1.2, z);
        const dz = this.getTerrainHeight(x, z + 1.2) - this.getTerrainHeight(x, z - 1.2);
        return Math.hypot(dx, dz) / 2.4;
      },
      collide: (a, b, c, d, y, sight) => this.addBoxCollider(a, b, c, d, y, sight),
      occlude: (m) => this.occluderMeshes.push(m as THREE.Mesh),
      obstacles: this.obstacles,
      taken,
      timeU: this.timeU,
      animators: this.biomeAnimators,
      light: (x, y, z, color, intensity, range, kind) => this.addNightLight(x, y, z, color, intensity, range, kind),
      smoke: (p) => this.smoke?.add(p),
      free: makeFree(taken, this.obstacles),
      mats: makeBiomeMats(this.timeU, this.nightU),
    };
    // the monster's den behind the village keeps the scatter clear
    const den = buildLair(env);
    if (den) {
      // Keep lush biome scatter out of the monster's blighted outskirts too.
      taken.push({ x: den.x, z: den.z, r: 52 });
      this.buildLairGate(den, env);
    }
    tacticalRocks(env);
    buildBiome(env);
    const groundCover = new GroundCover(env);
    this.biomeAnimators.push((_t, _dt, focus) => groundCover.update(focus));
    // the bog floods low ground: anything that would end up under water gets its own mossy hummock
    const wl = this.terrain.waterLevel;
    if (wl !== null) {
      const moss = new THREE.MeshStandardMaterial({ color: 0x3f6a3c, roughness: 1, flatShading: true });
      for (const it of this.interactables) {
        if (it.type.startsWith('npc_') || it.type === 'lair_gate') continue;
        const gy = this.getTerrainHeight(it.position.x, it.position.z);
        if (gy < wl + 0.12) {
          const mound = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 6), moss);
          mound.scale.set(1, 0.34, 1);
          mound.position.set(it.position.x, wl - 0.05, it.position.z);
          mound.receiveShadow = true;
          this.group.add(mound);
          const delta = wl + 0.28 - gy;
          it.meshGroup.position.y += delta;
          it.position.y += delta;
        }
      }
    }
    for (const it of this.interactables) if (it.type === 'campfire') {
      this.smoke?.add(new THREE.Vector3(it.position.x, it.position.y + 1.2, it.position.z));
    }
    this.smoke?.finish();
  }

  private placeLootChests(): void {
    const chestDefs: {
      id: string;
      name: string;
      rarity: LootRarity;
      x: number;
      z: number;
      gold: number;
      itemId?: string;
      itemQty?: number;
      secondaryItemId?: string;
      weaponId?: string;
      armorId?: string;
    }[] = [
      {
        id: `isl_${this.currentIsland.index}_chest_town_welcome`,
        name: 'Tamer Starter Coffer',
        rarity: 'Uncommon',
        x: 7.2,
        z: 11.4,
        gold: Math.round(65 * this.currentIsland.statMultiplier),
        itemId: 'silver_snare',
        itemQty: 2,
        secondaryItemId: 'aether_shard',
        armorId: 'syndicate_tophat',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_crossroads`,
        name: 'Wayfarer Supply Chest',
        rarity: 'Common',
        x: 14,
        z: -34,
        gold: Math.round(50 * this.currentIsland.statMultiplier),
        itemId: 'health_potion',
        itemQty: 2,
        secondaryItemId: 'capture_snare',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_meadow_ridge`,
        name: 'Brass Ranger Strongbox',
        rarity: 'Uncommon',
        x: -18,
        z: -40,
        gold: Math.round(75 * this.currentIsland.statMultiplier),
        itemId: 'silver_snare',
        itemQty: 2,
        secondaryItemId: 'aether_gear',
        armorId: 'clockwork_harness',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_outlaw_cache`,
        name: 'Outlaw Munitions Chest',
        rarity: 'Rare',
        x: 64,
        z: -24,
        gold: Math.round(95 * this.currentIsland.statMultiplier),
        weaponId: this.currentIsland.signatureChestWeaponIds[0],
        armorId: 'cavalier_plume_hat',
        itemId: 'aether_gear',
        itemQty: 2,
      },
      {
        id: `isl_${this.currentIsland.index}_chest_outlaw_north`,
        name: 'Smuggler Contraband Coffer',
        rarity: 'Uncommon',
        x: 52,
        z: -12,
        gold: Math.round(80 * this.currentIsland.statMultiplier),
        weaponId: 'coach_shotgun',
        itemId: 'adrenaline',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_mistwood`,
        name: 'Duelist Reliquary',
        rarity: 'Rare',
        x: -75,
        z: -28,
        gold: Math.round(90 * this.currentIsland.statMultiplier),
        weaponId: this.currentIsland.signatureChestWeaponIds[1],
        armorId: 'mistwood_hood',
        itemId: 'silver_snare',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_mistwood_deep`,
        name: 'Sylvan Tamer Vault',
        rarity: 'Masterwork',
        x: -66,
        z: -44,
        gold: Math.round(115 * this.currentIsland.statMultiplier),
        armorId: 'shadow_stalker_mantle',
        itemId: 'master_snare',
        itemQty: 2,
        secondaryItemId: 'medkit',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_mill_ruins`,
        name: 'Artificer Masterwork Vault',
        rarity: this.currentIsland.index >= 4 ? 'Mythic' : 'Masterwork',
        x: -54,
        z: -77,
        gold: Math.round(135 * this.currentIsland.statMultiplier),
        weaponId: this.currentIsland.signatureChestWeaponIds[2],
        itemId: 'aether_shard',
        itemQty: 2,
      },
      {
        id: `isl_${this.currentIsland.index}_chest_east_highlands`,
        name: 'Sunspire Knight Chest',
        rarity: 'Rare',
        x: 38,
        z: -66,
        gold: Math.round(110 * this.currentIsland.statMultiplier),
        weaponId: this.currentIsland.signatureChestWeaponIds[1],
        armorId: 'sunspire_cuirass',
        itemId: 'accuracy_booster',
      },
      {
        id: `isl_${this.currentIsland.index}_chest_citadel_courtyard`,
        name: 'Sovereign War Chest',
        rarity: this.currentIsland.index >= 3 ? 'Mythic' : 'Masterwork',
        x: -15,
        z: BASTION.z + 4,
        gold: Math.round(160 * this.currentIsland.statMultiplier),
        weaponId: this.currentIsland.signatureChestWeaponIds[0],
        armorId: 'sunspire_greathelm',
        itemId: 'master_snare',
      },
    ];

    // Discoverable supplies in the newly accessible outer wilds. Pick dry, walkable ground per biome;
    // these use the same persistent chest IDs and reward handling as the rest of the world.
    for (const side of [-1, 1]) {
      const spot = [0, 35, -35, 65, -65, 85, -85].map((z) => ({ x: side * 145, z }))
        .find(({ x, z }) => this.isRoamable(x, z));
      if (!spot) continue;
      chestDefs.push({
        id: `isl_${this.currentIsland.index}_chest_outer_${side < 0 ? 'west' : 'east'}`,
        name: side < 0 ? 'Western Frontier Cache' : 'Eastern Frontier Cache',
        rarity: 'Rare', x: spot.x, z: spot.z,
        gold: Math.round(90 * this.currentIsland.statMultiplier),
        itemId: 'aether_shard', itemQty: 2, secondaryItemId: 'health_potion',
      });
    }

    // Far frontier caches introduce the new endgame crafting material. IDs are new so
    // existing saves can discover them even when the original caches are already open.
    const reaches = [
      { name: 'Western Reach Cache', x: -205, zs: [115, 145, 75, -115, -155] },
      { name: 'Southern Reach Cache', x: -100, zs: [205, 190, 165, -205, -180] },
      { name: 'Eastern Reach Cache', x: 205, zs: [-145, -115, -80, 50] },
      { name: 'Northern Reach Cache', x: 90, zs: [-205, -185, -160, 200] },
    ];
    reaches.forEach((reach, i) => {
      const spot = reach.zs.map(z => ({ x: reach.x, z })).find(({ x, z }) => this.isRoamable(x, z));
      if (spot) chestDefs.push({ id: `isl_${this.currentIsland.index}_chest_reach_${i}`, name: reach.name,
        rarity: 'Ascendant', x: spot.x, z: spot.z, gold: Math.round(100 * this.currentIsland.statMultiplier),
        itemId: 'astral_core', secondaryItemId: 'aether_gear' });
    });

    // the hoard behind the island's monster (mythic haul, opened with the same chest code; Game grants the contents)
    const lairMon = MONSTER_BY_ISLAND[this.currentIsland.index];
    if (lairMon) {
      const [dcx, dcz] = lairMon.den.at;
      const da0 = Math.atan2(8 - dcz, -dcx);
      chestDefs.push({
        id: `isl_${this.currentIsland.index}_chest_lair`,
        name: LAIR_HOARD[this.currentIsland.index]?.name ?? 'Lair Hoard',
        rarity: this.currentIsland.index === 9 ? 'Ascendant' : 'Mythic',
        x: dcx + Math.cos(da0 + Math.PI) * 6.6,
        z: dcz + Math.sin(da0 + Math.PI) * 6.6,
        gold: 0,
      });
    }

    const rarityColors: Record<LootRarity, number> = {
      Common: 0x94a3b8,
      Uncommon: 0x22c55e,
      Rare: 0x38bdf8,
      Epic: 0xa855f7,
      Masterwork: 0xf59e0b,
      Legendary: 0xff5533,
      Mythic: 0xe879f9,
      Ascendant: 0x81e4d7,
    };

    // every chest is the same oak coffer; only the metal (and its glow) takes the rarity colour
    const oakMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 });
    const velvetInteriorMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.85 });
    const goldCoinsMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.92,
      roughness: 0.18,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
    });

    for (const c of chestDefs) {
      const y = this.getTerrainHeight(c.x, c.z);
      const chestGroup = new THREE.Group();
      chestGroup.position.set(c.x, y, c.z);

      const trimHex = rarityColors[c.rarity];
      const trimMat = new THREE.MeshStandardMaterial({
        color: trimHex,
        metalness: 0.88,
        roughness: 0.2,
        emissive: trimHex,
        emissiveIntensity: 0.28,
        vertexColors: true,
      });

      // A banded oak coffer on four feet: plank walls, iron corners and straps, ring handles, a vaulted lid, a padlock.
      // (W x D in plan, Y0..Y1 the body; the lid hinges on the back edge at Y1.)
      const W = 1.3;
      const D = 0.86;
      const Y0 = 0.1;
      const Y1 = 0.6;
      const hw = W / 2;
      const hd = D / 2;
      const WHITE = 0xffffff;

      const wood: THREE.BufferGeometry[] = [];
      const tones = [0x4a2c16, 0x55341b, 0x472a15];
      const plankH = (Y1 - Y0 - 0.06) / 3;
      // the dark core shows through the gaps between the planks
      wood.push(part(new THREE.BoxGeometry(W - 0.09, Y1 - Y0 - 0.06, D - 0.09), 0x24150a, 0, (Y0 + Y1) / 2 + 0.03, 0));
      wood.push(part(new THREE.BoxGeometry(W, 0.06, D), 0x35200f, 0, Y0 + 0.03, 0));
      for (let i = 0; i < 3; i++) {
        const py = Y0 + 0.06 + (i + 0.5) * plankH;
        for (const sz of [-1, 1]) wood.push(part(new THREE.BoxGeometry(W - 0.02, plankH - 0.008, 0.06), tones[i], 0, py, sz * (hd - 0.03)));
        for (const sx of [-1, 1]) wood.push(part(new THREE.BoxGeometry(0.06, plankH - 0.008, D - 0.12), tones[(i + 1) % 3], sx * (hw - 0.03), py, 0));
      }
      const bodyWood = new THREE.Mesh(mergeColored(wood), oakMat);
      bodyWood.castShadow = true;
      bodyWood.receiveShadow = true;

      const metal: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          // corner posts, feet and their rivets
          metal.push(part(new THREE.BoxGeometry(0.09, Y1 - Y0 + 0.02, 0.09), WHITE, sx * (hw - 0.035), (Y0 + Y1) / 2, sz * (hd - 0.035)));
          metal.push(part(new THREE.BoxGeometry(0.15, Y0, 0.15), WHITE, sx * (hw - 0.06), Y0 / 2, sz * (hd - 0.06)));
          for (const ry of [Y0 + 0.16, Y1 - 0.14]) metal.push(part(new THREE.SphereGeometry(0.022, 6, 4), WHITE, sx * (hw - 0.035), ry, sz * (hd + 0.012)));
        }
        // a ring handle on each end
        metal.push(part(new THREE.BoxGeometry(0.04, 0.07, 0.12), WHITE, sx * (hw + 0.018), 0.45, 0));
        metal.push(part(new THREE.TorusGeometry(0.095, 0.02, 8, 18), WHITE, sx * (hw + 0.035), 0.36, 0, { ry: Math.PI / 2 }));
      }
      for (const by of [Y0 + 0.045, Y1 - 0.035]) {
        for (const sz of [-1, 1]) metal.push(part(new THREE.BoxGeometry(W + 0.03, 0.055, 0.02), WHITE, 0, by, sz * (hd + 0.004)));
        for (const sx of [-1, 1]) metal.push(part(new THREE.BoxGeometry(0.02, 0.055, D + 0.03), WHITE, sx * (hw + 0.004), by, 0));
      }
      for (const sx of [-0.36, 0.36]) for (const sz of [-1, 1]) metal.push(part(new THREE.BoxGeometry(0.075, Y1 - Y0 - 0.02, 0.02), WHITE, sx, (Y0 + Y1) / 2, sz * (hd + 0.004)));
      // the lock plate on the front, with its keyhole
      metal.push(part(new THREE.BoxGeometry(0.2, 0.2, 0.025), WHITE, 0, 0.47, hd + 0.012));
      metal.push(part(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 10), 0x1a120b, 0, 0.49, hd + 0.03, { rx: Math.PI / 2 }));
      metal.push(part(new THREE.BoxGeometry(0.024, 0.07, 0.02), 0x1a120b, 0, 0.445, hd + 0.03));
      const bodyMetal = new THREE.Mesh(mergeColored(metal), trimMat);
      bodyMetal.castShadow = true;

      // Velvet & gold inside (revealed when the lid swings open)
      const velvet = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.024, D - 0.14), velvetInteriorMat);
      velvet.position.y = Y1 + 0.012;
      const goldMound = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        goldCoinsMat
      );
      goldMound.scale.set(1.5, 0.55, 0.95);
      goldMound.position.y = Y1 + 0.02;
      const innerOrb = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.16, 1),
        new THREE.MeshBasicMaterial({ color: trimHex })
      );
      innerOrb.position.set(0, 0.65, 0);
      innerOrb.name = 'chest_inner_orb';
      chestGroup.add(bodyWood, bodyMetal, velvet, goldMound, innerOrb);

      // Rear-hinged barrel-vaulted lid (rotates smoothly backward on X axis during opening)
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, Y1, -hd);
      lidPivot.name = 'chest_lid';
      const Rv = hd;

      const lidWood: THREE.BufferGeometry[] = [];
      lidWood.push(part(new THREE.CylinderGeometry(Rv, Rv, W - 0.03, 22, 1, false, 0, Math.PI), 0x4f3019, 0, 0, hd, { rz: Math.PI / 2 }));
      // the seams between the lid's planks
      for (const phi of [0.52, 1.05, 1.57, 2.09, 2.62]) {
        lidWood.push(part(new THREE.BoxGeometry(W - 0.06, 0.012, 0.022), 0x2a180c, 0, Math.sin(phi) * (Rv + 0.002), hd + Math.cos(phi) * (Rv + 0.002), { rx: Math.PI / 2 - phi }));
      }
      const lidWoodMesh = new THREE.Mesh(mergeColored(lidWood), oakMat);
      lidWoodMesh.castShadow = true;

      const lidMetal: THREE.BufferGeometry[] = [];
      for (const bx of [-0.36, 0, 0.36]) lidMetal.push(part(new THREE.TorusGeometry(Rv + 0.012, 0.03, 8, 22, Math.PI), WHITE, bx, 0, hd, { ry: Math.PI / 2 }));
      for (const sx of [-1, 1]) lidMetal.push(part(new THREE.TorusGeometry(Rv + 0.008, 0.04, 8, 22, Math.PI), WHITE, sx * (hw - 0.012), 0, hd, { ry: Math.PI / 2 }));
      // the hasp that drops over the front edge
      lidMetal.push(part(new THREE.BoxGeometry(0.15, 0.16, 0.03), WHITE, 0, -0.03, D + 0.02));
      const lidMetalMesh = new THREE.Mesh(mergeColored(lidMetal), trimMat);
      lidMetalMesh.castShadow = true;

      // Padlock hanging from the hasp (pops & spins away on unlock)
      const lock = new THREE.Group();
      lock.name = 'chest_lock';
      lock.position.set(0, -0.14, D + 0.05);
      lock.userData.y0 = lock.position.y;
      lock.userData.z0 = lock.position.z;
      lock.add(
        new THREE.Mesh(
          mergeColored([
            part(new THREE.BoxGeometry(0.13, 0.11, 0.05), WHITE, 0, -0.03, 0),
            part(new THREE.TorusGeometry(0.042, 0.014, 8, 14, Math.PI), WHITE, 0, 0.03, 0),
          ]),
          trimMat
        )
      );
      lidPivot.add(lidWoodMesh, lidMetalMesh, lock);

      // Vertical skyward loot beacon ring & floating rarity gem
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(1.0, 0.034, 10, 40),
        new THREE.MeshBasicMaterial({ color: trimHex, transparent: true, opacity: 0.72 })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.08;
      halo.name = 'chest_beacon';

      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.19, 0),
        new THREE.MeshBasicMaterial({ color: trimHex })
      );
      gem.position.y = 1.52;
      gem.name = 'chest_gem';
      this.beaconCrystals.push(gem);

      chestGroup.add(lidPivot, halo, gem);
      this.group.add(chestGroup);
      replaceChest(chestGroup, lidPivot, [bodyWood, bodyMetal, lidWoodMesh, lidMetalMesh], { velvet, gold: goldMound });

      this.interactables.push({
        id: c.id,
        type: 'chest',
        rarity: c.rarity,
        name: `${c.name} [${c.rarity}]`,
        promptText: `Unlock ${c.name} (${c.rarity} Loot) [E]`,
        position: new THREE.Vector3(c.x, y, c.z),
        radius: 3.1,
        used: false,
        meshGroup: chestGroup,
        lootGold: c.gold,
        lootItemId: c.itemId,
        lootItemQty: c.itemQty ?? 1,
        lootSecondaryItemId: c.secondaryItemId,
        lootWeaponId: c.weaponId,
        lootArmorId: c.armorId,
      });
      if (c.id.endsWith('_chest_lair')) {
        // the hoard is bigger, and a pillar of light (lit once the monster is down) points the way to it
        const it = this.interactables[this.interactables.length - 1];
        it.lair = this.currentIsland.index;
        it.radius = 4.4;
        chestGroup.scale.setScalar(1.55);
        const beamMat = new THREE.MeshBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.7, 40, 18, 1, true), beamMat);
        beam.position.y = 20.4 / 1.55;
        beam.name = 'chest_beam';
        beam.visible = false;
        chestGroup.add(beam);
        // it points the way from afar and melts away when the camera comes close (the view must not turn pink)
        this.biomeAnimators.push((t, _dt, p) => {
          if (!beam.visible) return;
          const d = p ? Math.hypot(p.x - it.position.x, p.z - it.position.z) : 99;
          beamMat.opacity = 0.34 * Math.min(1, Math.max(0, (d - 7) / 10)) * (0.85 + 0.15 * Math.sin(t * 2.2));
        });
      }
    }
  }

  /** the pillar of light over the hoard chest (lit when the monster is down) */
  public setLairBeam(on: boolean): void {
    const c = this.interactables.find((i) => i.lair !== undefined && i.type === 'chest');
    const beam = c?.meshGroup.getObjectByName('chest_beam');
    if (beam) beam.visible = on && !c?.used;
  }

  /** the seal between the tusks: its look follows the island's key (see data/lairKeys.ts) */
  private buildLairGate(plan: LairPlan, env: BiomeEnv): void {
    const idx = this.currentIsland.index;
    const opened = this.isLairOpen(idx);
    const gate = new LairGate(idx, { group: this.group, obstacles: this.obstacles, collide: env.collide }, plan.gate, opened);
    this.lairGate = gate;
    this.biomeAnimators.push((t, dt) => gate.update(t, dt));
    this.interactables.push({
      id: `isl_${idx}_lair_gate`,
      type: 'lair_gate',
      name: gate.def.seal,
      promptText: gate.def.seal,
      position: gate.frontWorld(1.8),
      radius: 5.4,
      used: opened,
      meshGroup: gate.group,
      lair: idx,
    });
  }

  private placeWorldInteractionsAndResources(): void {
    // 1. Glowing Raw Aether Crystal Veins (Harvestable for Aether Crystals & Brass Gears!)
    const veins: [string, number, number][] = [
      ['vein_meadows', -12, -26],
      ['vein_woods', -48, -34],
      ['vein_camp', 42, -26],
      ['vein_mill', -38, -68],
      ['vein_citadel', 16, -78],
    ];

    for (const [id, vx, vz] of veins) {
      const y = this.getTerrainHeight(vx, vz);
      const grp = createCrystalVein(this.currentIsland.palette.rockColor, this.currentIsland.palette.crystalColor,
        Math.round(Math.abs(vx * 73 + vz * 37)) + this.currentIsland.index * 1009);
      grp.position.set(vx, y, vz);
      this.group.add(grp);

      this.interactables.push({
        id: `isl_${this.currentIsland.index}_${id}`,
        type: 'aether_vein',
        rarity: 'Rare',
        name: 'Raw Aether Crystal Vein',
        promptText: 'Mine Aether Crystal Vein [E]',
        position: new THREE.Vector3(vx, y, vz),
        radius: 2.9,
        used: false,
        meshGroup: grp,
        lootGold: Math.round(25 * this.currentIsland.statMultiplier),
        lootItemId: 'aether_shard',
        lootSecondaryItemId: 'aether_gear',
      });
    }

    // 2. Smooth Bulging Wooden Cask Barrels with Iron Hoops along roads & camps
    const crates: [string, number, number, string][] = [
      ['crate_road_1', 6, -18, 'capture_snare'],
      ['crate_road_2', -7, -33, 'health_potion'],
      ['crate_camp_1', 53, -21, 'beast_treat'],
      ['crate_woods_1', -34, -20, 'capture_snare'],
      ['crate_mill_1', -49, -62, 'smoke_bomb'],
    ];
    const barrelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76, metalness: 0.05 });
    const bandMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.78, roughness: 0.3 });

    for (const [id, cx, cz, itemId] of crates) {
      const y = this.getTerrainHeight(cx, cz);
      const grp = new THREE.Group();
      grp.position.set(cx, y, cz);
      grp.rotation.y = cx * 1.7 + cz * 0.9;

      // a cooper's barrel: bent staves, a sunken lid, four iron hoops
      const g = barrelGeometries({ r: 0.43, h: 0.94, seed: Math.round(Math.abs(cx * 13 + cz * 7)) + 3 });
      const cask = new THREE.Mesh(g.wood, barrelMat);
      cask.castShadow = true;
      cask.receiveShadow = true;
      const hoops = new THREE.Mesh(g.metal, bandMat);
      grp.add(cask, hoops);
      this.group.add(grp);
      replaceBarrel(grp, [cask, hoops]);

      this.interactables.push({
        id: `isl_${this.currentIsland.index}_${id}`,
        type: 'crate',
        rarity: 'Common',
        name: 'Frontier Supply Cask',
        promptText: 'Smash & Loot Supply Cask [E]',
        position: new THREE.Vector3(cx, y, cz),
        radius: 2.7,
        used: false,
        meshGroup: grp,
        lootGold: Math.round(18 * this.currentIsland.statMultiplier),
        lootItemId: itemId,
      });
    }

    // 3. Wild Golden Sunleaf Herb Patches
    const herbs: [string, number, number][] = [
      ['herb_1', -14, -14],
      ['herb_2', -52, -16],
      ['herb_3', 24, -36],
      ['herb_4', -24, -56],
    ];
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
    });

    for (const [id, hx, hz] of herbs) {
      const y = this.getTerrainHeight(hx, hz);
      const grp = new THREE.Group();
      grp.position.set(hx, y, hz);
      for (let i = 0; i < 4; i++) {
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), leafMat);
        petal.position.set(Math.cos(i * 1.57) * 0.25, 0.22, Math.sin(i * 1.57) * 0.25);
        grp.add(petal);
      }
      this.group.add(grp);

      this.interactables.push({
        id,
        type: 'herb_patch',
        rarity: 'Common',
        name: 'Golden Sunleaf Herb',
        promptText: 'Forage Golden Sunleaf [E]',
        position: new THREE.Vector3(hx, y, hz),
        radius: 2.6,
        used: false,
        meshGroup: grp,
        lootItemId: 'sunleaf_herb',
        lootItemQty: 2,
      });
    }

    // 4. Ranger Campfires (Rest, Heal Party + Companions, & Auto-Save!)
    const campfires: [string, string, number, number][] = [
      ['campfire_crossroads', 'Crossroads Ranger Campfire', 11, -48],
      ['campfire_citadel_approach', 'Siege Lookout Campfire', -18, -68],
    ];
    for (const [id, name, fx, fz] of campfires) {
      const y = this.getTerrainHeight(fx, fz);
      this.addNightLight(fx, y + 1.1, fz, 0xff8a30, 9, 16, 'fire');
      const fire = new CampfireModel(Math.round(Math.abs(fx * 53 + fz * 23)) + 3);
      const grp = fire.group;
      grp.position.set(fx, y, fz);
      this.biomeAnimators.push((_t, dt) => fire.update(dt));
      this.group.add(grp);

      this.interactables.push({
        id,
        type: 'campfire',
        name,
        promptText: `Rest at ${name} (Heal You & Companions + Save) [E]`,
        position: new THREE.Vector3(fx, y, fz),
        radius: 3.3,
        meshGroup: grp,
      });
    }

    // 5. Ancient Lore Obelisks (Grants Exploration XP + World Lore!)
    const obelisks: [string, string, number, number, string][] = [
      [
        'obelisk_meadows',
        'Waystone of the First Tamer',
        -9,
        -19,
        'Inscription: "Weaken frontier beasts in honorable combat, then cast an Aether-Orb to bind heart and fang as one."',
      ],
      [
        'obelisk_citadel',
        'Edict of the Iron Foundry',
        8,
        -66,
        'Inscription: "High Inquisitor Vane harnesses pressurized steam-blades. Bring a loyal beast companion before crossing his gate."',
      ],
    ];
    const obMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });

    for (const [id, name, ox, oz, loreText] of obelisks) {
      const y = this.getTerrainHeight(ox, oz);
      const grp = new THREE.Group();
      grp.position.set(ox, y, oz);

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.5, 0.45), obMat);
      pillar.position.y = 1.25;
      pillar.castShadow = true;
      const rune = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 1.2, 0.48),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      rune.position.y = 1.35;
      grp.add(pillar, rune);
      this.group.add(grp);

      this.interactables.push({
        id,
        type: 'lore_obelisk',
        name,
        promptText: `Read ${name} (+30 XP) [E]`,
        position: new THREE.Vector3(ox, y, oz),
        radius: 3.0,
        used: false,
        loreText,
        meshGroup: grp,
      });
    }
  }

  private placeWaygatePortals(): void {
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a338,
      metalness: 0.85,
      roughness: 0.25,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.78,
    });
    const portalCoreMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });

    for (const wg of WAYGATES) {
      const y = this.getTerrainHeight(wg.x, wg.z);
      const grp = new THREE.Group();
      grp.position.set(wg.x, y, wg.z);

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.8, 0.28, 16), stoneMat);
      plinth.position.y = 0.14;
      plinth.receiveShadow = true;

      const archRing = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.12, 10, 28), brassMat);
      archRing.position.y = 1.65;
      archRing.castShadow = true;

      const innerGear = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.04, 8, 20), brassMat);
      innerGear.position.y = 1.65;
      this.animatedGears.push(innerGear);

      const portalDisc = new THREE.Mesh(new THREE.CircleGeometry(1.18, 24), portalCoreMat);
      portalDisc.position.y = 1.65;

      const topCrystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      topCrystal.position.y = 3.25;
      this.beaconCrystals.push(topCrystal);

      grp.add(plinth, archRing, innerGear, portalDisc, topCrystal);
      this.group.add(grp);

      this.interactables.push({
        id: wg.id,
        type: 'waygate',
        name: `${wg.name} Waygate`,
        promptText: `Activate ${wg.name} Waygate (Fast Travel & Realm Gate) [E]`,
        position: new THREE.Vector3(wg.x, y, wg.z),
        radius: 3.2,
        meshGroup: grp,
      });
    }
  }

  /**
   * Dramatic 3D Gyroscopic Astral World-Gate ("Teleport Thingy")!
   * Built at the Sanctuary Plaza AND the Sovereign Citadel Courtyard so players can walk up
   * or interact [E] to warp across any unlocked Island / World!
   */
  private placeAstralWorldGate(): void {
    const pal = this.currentIsland.palette;
    const accentHex = pal.crystalColor;

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.55,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.18,
      metalness: 0.92,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
    });
    const portalCoreMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.45,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });
    const runeMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.85,
    });

    // Both gates stand clear of every building, wall and pillar (the sanctuary one used to sit inside the clock tower).
    // The sanctuary gate is on its own paved terrace just west of the north road, facing the road.
    const locations = [
      {
        id: 'astral_nexus_sanctuary',
        name: 'Astral Realm Teleporter',
        x: -8.0,
        z: -8.0,
        ry: Math.PI / 2,
        terrace: true,
      },
      {
        id: 'astral_nexus_citadel',
        name: 'Sovereign Ascension Gate',
        x: ASCENSION_GATE.x,
        z: ASCENSION_GATE.z,
        ry: 0,
        terrace: false,
      },
    ];
    const kit = KITS[Math.min(KITS.length - 1, this.currentIsland.index)];
    const paveMat = new THREE.MeshStandardMaterial({ color: kit.plaza, roughness: 0.9 });
    const paveMat2 = new THREE.MeshStandardMaterial({ color: kit.plaza2, roughness: 0.9 });

    for (const loc of locations) {
      const y = this.getTerrainHeight(loc.x, loc.z);
      const gate = new THREE.Group();
      gate.position.set(loc.x, y, loc.z);
      gate.rotation.y = loc.ry;
      gate.name = `world-gate-${loc.id}`;
      const fallback = new THREE.Group(); fallback.name = 'world-gate-fallback'; gate.add(fallback);

      if (loc.terrace) {
        // a round paved terrace under the dais, with a ring of darker slabs and two stepping stones out to the road
        const terrace = new THREE.Mesh(new THREE.CylinderGeometry(4.25, 4.4, 0.07, 40), paveMat);
        terrace.position.set(loc.x, y + 0.035, loc.z);
        terrace.receiveShadow = true;
        const ring = new THREE.Mesh(new THREE.RingGeometry(3.55, 3.85, 48), paveMat2);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(loc.x, y + 0.075, loc.z);
        ring.receiveShadow = true;
        this.group.add(terrace, ring);
        for (const [ox, oz, sr] of [[4.6, 0.05, 0.2], [5.45, 0.25, -0.15], [5.05, -1.05, 0.4]]) {
          const sx = loc.x + ox;
          const sz = loc.z + oz;
          const stone = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.75), paveMat2);
          stone.position.set(sx, this.getTerrainHeight(sx, sz) + 0.04, sz);
          stone.rotation.y = sr;
          stone.receiveShadow = true;
          this.group.add(stone);
        }
      }

      // Tiered smooth circular dais
      const step1 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.1, 0.28, 36), stoneMat);
      step1.position.y = 0.14;
      step1.receiveShadow = true;
      const step2 = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.4, 0.28, 36), stoneMat);
      step2.position.y = 0.4;
      step2.receiveShadow = true;
      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(2.22, 0.07, 16, 48), goldMat);
      trimRing.rotation.x = Math.PI / 2;
      trimRing.position.y = 0.54;
      fallback.add(step1, step2, trimRing);

      // Twin curved obelisk pillars flanking the gyroscope
      for (const side of [-1.95, 1.95]) {
        const pillar = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 3.1, 14, 24), stoneMat);
        pillar.position.set(side, 2.05, 0);
        pillar.castShadow = true;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), goldMat);
        cap.position.set(side, 3.82, 0);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 14), portalCoreMat);
        orb.position.set(side, 4.22, 0);
        this.beaconCrystals.push(orb);
        fallback.add(pillar, cap, orb);
      }

      // Outer static celestial arch ring
      const outerArch = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.11, 20, 56), goldMat);
      outerArch.position.y = 2.48;
      fallback.add(outerArch);

      // Spinning Gyroscopic Gimbal Ring 1 (Z-spin)
      const gimbalZ = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.065, 18, 48), goldMat);
      gimbalZ.position.y = 2.48;
      for (let r = 0; r < 6; r++) {
        const ang = (r / 6) * Math.PI * 2;
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), runeMat);
        node.position.set(Math.cos(ang) * 1.42, Math.sin(ang) * 1.42, 0);
        gimbalZ.add(node);
      }
      this.animatedGears.push(gimbalZ);
      fallback.add(gimbalZ);

      // Spinning Gyroscopic Gimbal Ring 2 (Y-spin)
      const gimbalY = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.055, 16, 44), goldMat);
      gimbalY.position.y = 2.48;
      this.animatedGimbalY.push(gimbalY);
      fallback.add(gimbalY);

      // Spinning Gyroscopic Gimbal Ring 3 (X-spin)
      const gimbalX = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.048, 16, 40), runeMat);
      gimbalX.position.y = 2.48;
      this.animatedGimbalX.push(gimbalX);
      fallback.add(gimbalX);

      // Swirling Event-Horizon Portal Disc + Singularity Core Sphere
      const horizon = new THREE.Mesh(new THREE.CircleGeometry(0.86, 40), portalCoreMat);
      horizon.position.y = 2.48;
      const coreStar = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 24, 20),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      coreStar.position.y = 2.48;
      fallback.add(horizon, coreStar);

      this.group.add(gate);
      addVillageProp(gate, fallback, 'Arch', [0,0,0], 4.2, 0, root => {
        const silhouette=new THREE.Shape();silhouette.moveTo(-.78,0);silhouette.lineTo(.78,0);silhouette.lineTo(.78,1.95);silhouette.quadraticCurveTo(.78,2.72,0,2.72);silhouette.quadraticCurveTo(-.78,2.72,-.78,1.95);silhouette.closePath();
        const surface=new THREE.Mesh(new THREE.ShapeGeometry(silhouette,24),new THREE.MeshBasicMaterial({color:accentHex,transparent:true,opacity:.78,side:THREE.DoubleSide,depthWrite:false}));
        surface.name='world-gate-surface';surface.position.set(0,.06,.03);root.add(surface);
        const rune=new THREE.Mesh(new THREE.TorusGeometry(.54,.025,8,40),new THREE.MeshBasicMaterial({color:0xd7f8ff,transparent:true,opacity:.9,depthWrite:false}));
        rune.position.set(0,1.55,.06);root.add(rune);this.animatedGears.push(rune);
        const arcs=new THREE.Group();arcs.name='world-gate-runes';arcs.position.set(0,1.55,.08);root.add(arcs);
        for(let i=0;i<3;i++){const arc=new THREE.Mesh(new THREE.RingGeometry(.68,.71,16,1,i*Math.PI*2/3,1.05),new THREE.MeshBasicMaterial({color:0xe3faff,transparent:true,opacity:.8,side:THREE.DoubleSide,depthWrite:false}));arcs.add(arc);}
        this.biomeAnimators.push((t,dt)=>{arcs.rotation.z+=dt*.65;(surface.material as THREE.MeshBasicMaterial).opacity=.7+Math.sin(t*2)*.1;});
      });

      this.interactables.push({
        id: loc.id,
        type: 'astral_nexus',
        name: `${loc.name} (${this.currentIsland.name.split(': ')[0]})`,
        promptText: `Open ${loc.name} — Warp Between 10 Islands & Waygates [E]`,
        position: new THREE.Vector3(loc.x, y, loc.z),
        radius: 3.9,
        meshGroup: gate,
      });
    }
  }

  private placeColosseumAndSkyTrials(): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.2,
      metalness: 0.9,
      emissive: 0xd97706,
      emissiveIntensity: 0.3,
    });
    const crimsonBannerMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });

    // 1. Grand Gladiator Colosseum, outside the village.
    const cx = COLOSSEUM.x;
    const cz = COLOSSEUM.z;
    const cy = this.terrain.height(cx, cz);
    const colosseum = new THREE.Group();
    colosseum.position.set(cx, cy, cz);

    const arenaFloor = new THREE.Mesh(new THREE.CylinderGeometry(COLOSSEUM.floorRadius, 7.2, COLOSSEUM.floorHeight, 40), stoneMat);
    arenaFloor.position.y = COLOSSEUM.floorHeight / 2;
    arenaFloor.receiveShadow = true;
    const goldRim = new THREE.Mesh(new THREE.TorusGeometry(6.85, 0.14, 16, 48), goldMat);
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.34;
    colosseum.add(arenaFloor, goldRim);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      if (Math.abs(Math.cos(ang) - 1) < 0.25) continue; // entrance faces the village
      const px = Math.cos(ang) * 6.4;
      const pz = Math.sin(ang) * 6.4;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 3.6, 20), stoneMat);
      col.position.set(px, 1.8, pz);
      col.castShadow = true;
      const brazier = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 14), crimsonBannerMat);
      brazier.position.set(px, 3.85, pz);
      this.beaconCrystals.push(brazier);
      colosseum.add(col, brazier);
    }

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 1.15, 24), stoneMat);
    pedestal.position.y = 0.65;
    const floatingTrophy = new THREE.Mesh(new THREE.TorusKnotGeometry(0.34, 0.09, 64, 16), goldMat);
    floatingTrophy.position.y = 1.95;
    this.animatedGimbalY.push(floatingTrophy);
    colosseum.add(pedestal, floatingTrophy);
    this.group.add(colosseum);

    this.interactables.push({
      id: `isl_${this.currentIsland.index}_colosseum_gauntlet`,
      type: 'colosseum_gauntlet',
      rarity: 'Mythic',
      name: 'Grand Gladiator Colosseum',
      promptText: '⚔️ Enter Gladiator Gauntlet (3-Wave Arena Challenge!) [E]',
      position: new THREE.Vector3(cx, cy + COLOSSEUM.floorHeight, cz),
      radius: 4.4,
      meshGroup: colosseum,
    });

    // 2. Sky-Dash Aether Ring Course Starting Pylon at (-16, -6)
    const rx = -16;
    const rz = -6;
    const ry = this.getTerrainHeight(rx, rz);
    const trialGate = new THREE.Group();
    trialGate.position.set(rx, ry, rz);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.88 });
    const startArch = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.1, 16, 44), ringMat);
    startArch.position.y = 2.1;
    const innerSpin = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.055, 14, 36), goldMat);
    innerSpin.position.y = 2.1;
    this.animatedGears.push(innerSpin);
    trialGate.add(startArch, innerSpin);
    this.group.add(trialGate);

    this.interactables.push({
      id: `isl_${this.currentIsland.index}_aether_ring_trial`,
      type: 'aether_ring_trial',
      rarity: 'Rare',
      name: 'Sky-Dash Aether Ring Trial',
      promptText: '⚡ Start Aether Ring Dash Course (Mount/Dash Speedrun!) [E]',
      position: new THREE.Vector3(rx, ry, rz),
      radius: 3.8,
      meshGroup: trialGate,
    });
  }

  /** treats thrown into the moon pond so far (Game keeps this in step; the five pearls on the rim light up one by one) */
  public moonFed = 0;

  /**
   * Island III: a spring the frost never took, in the middle of the big ice sheet. By day it is a dark hole with a few koi in it; at
   * night the moon stands in the water and a pale beam climbs out of it. Five treats thrown in at night bring up the Aether Koi
   * (Game.feedMoonPond).
   */
  private placeMoonPond(): void {
    const info = LEGENDS.find((l) => l.means === 'pond');
    if (!info || this.currentIsland.index !== info.island) return;
    const px = -36;
    const pz = -38;
    const y0 = this.getTerrainHeight(px, pz) + 0.14; // the ice sheet's own surface
    const R = 3.4;
    const g = new THREE.Group();
    g.position.set(px, y0, pz);
    const rnd = ((): (() => number) => {
      let s = 90211;
      return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    })();

    // the water: a deep teal hole by day, moonlight at night
    const pool = new THREE.Mesh(new THREE.CircleGeometry(R, 56), this.glowMaterial(0x143a52, 0x8ff0ff, 0.5, { transparent: true, opacity: 0.8 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.05;
    g.add(pool);
    // the moon's own reflection (additive: black by day, so it is simply not there)
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 40),
      this.glowMaterial(0x000000, 0xf2fffb, 1.0, { transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    moon.rotation.x = -Math.PI / 2;
    moon.position.set(0.4, 0.08, -0.2);
    g.add(moon);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.6, 48),
      this.glowMaterial(0x000000, 0x7fffe0, 0.35, { transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(0.4, 0.085, -0.2);
    g.add(halo);

    // the rim: frost-grey stones with a few ice crystals leaning out of them
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc7dbe8, roughness: 0.62, flatShading: true });
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0xb8f0ff, emissive: 0x4fc4e8, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.2, flatShading: true });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rnd() * 0.1;
      const st = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 + rnd() * 0.22, 0), stoneMat);
      st.position.set(Math.cos(a) * (R + 0.2), 0.06 + rnd() * 0.12, Math.sin(a) * (R + 0.2));
      st.scale.set(1.15, 0.62 + rnd() * 0.3, 0.9);
      st.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      st.castShadow = true;
      g.add(st);
      if (i % 3 === 0) {
        const cr = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9 + rnd() * 0.9, 5), crystalMat);
        cr.position.set(Math.cos(a) * (R + 0.55), 0.45, Math.sin(a) * (R + 0.55));
        cr.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
        cr.castShadow = true;
        g.add(cr);
      }
    }

    // lily pads and three lotus lamps
    const padMat = new THREE.MeshStandardMaterial({ color: 0x3c7f6e, roughness: 0.7, side: THREE.DoubleSide });
    for (let i = 0; i < 8; i++) {
      const a = rnd() * 6.28;
      const rr = 1.9 + rnd() * 1.1;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.3 + rnd() * 0.14, 9), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(Math.cos(a) * rr, 0.095, Math.sin(a) * rr);
      g.add(pad);
    }
    const budMat = this.glowMaterial(0xe8c4d8, 0xfff0ff, 1.1);
    for (let i = 0; i < 3; i++) {
      const a = 0.8 + i * 2.1;
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), budMat);
      bud.scale.y = 1.3;
      bud.position.set(Math.cos(a) * 2.35, 0.2, Math.sin(a) * 2.35);
      g.add(bud);
    }

    // five moon pearls round the rim: they light up as the pond is fed
    const pearls: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + ((i - 2) * Math.PI * 0.26);
      const pm = new THREE.MeshBasicMaterial({ color: 0x2a4a5a, toneMapped: false });
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), pm);
      pearl.position.set(Math.cos(a) * (R + 1.05), 0.55, Math.sin(a) * (R + 1.05));
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.5, 6), stoneMat);
      post.position.set(pearl.position.x, 0.25, pearl.position.z);
      g.add(post, pearl);
      pearls.push(pearl);
    }

    // the moonbeam: a hollow cone, bright at the water and gone at the top (additive, so invisible by day)
    const beamGeo = new THREE.CylinderGeometry(1.1, 2.0, 22, 28, 1, true);
    const bc = new Float32Array(beamGeo.attributes.position.count * 3);
    for (let i = 0; i < beamGeo.attributes.position.count; i++) {
      const top = beamGeo.attributes.position.getY(i) > 0;
      const v = top ? 0 : 1;
      bc[i * 3] = v;
      bc[i * 3 + 1] = v;
      bc[i * 3 + 2] = v;
    }
    beamGeo.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    const beam = new THREE.Mesh(
      beamGeo,
      this.glowMaterial(0x000000, 0xa8fff0, 0.32, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true })
    );
    beam.position.y = 11;
    g.add(beam);

    // koi: three small ones swim under the surface, round and round
    const fish: { m: THREE.Group; tail: THREE.Object3D; r: number; sp: number; ph: number }[] = [];
    const koiCols: [number, number][] = [[0xff7a2f, 0xffffff], [0xfff3e6, 0xff7a2f], [0xffc24a, 0xfff3e6]];
    for (let i = 0; i < 3; i++) {
      const [c1, c2] = koiCols[i];
      const k = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshStandardMaterial({ color: c1, roughness: 0.5 }));
      body.scale.set(1.0, 0.24, 0.36);
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), new THREE.MeshStandardMaterial({ color: c2, roughness: 0.5 }));
      patch.scale.set(0.5, 0.26, 0.37);
      patch.position.set(-0.12, 0.012, 0);
      const tail = new THREE.Group();
      const tcone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 5), new THREE.MeshStandardMaterial({ color: c1, roughness: 0.5, transparent: true, opacity: 0.9 }));
      tcone.rotation.z = Math.PI / 2;
      tcone.scale.set(1, 1, 0.22);
      tcone.position.x = -0.28;
      tail.add(tcone);
      tail.position.x = -0.45;
      k.add(body, patch, tail);
      k.position.y = 0.025;
      g.add(k);
      fish.push({ m: k, tail, r: 1.0 + i * 0.72, sp: (0.34 + i * 0.1) * (i % 2 ? -1 : 1), ph: i * 2.1 });
    }
    this.group.add(g);

    // a lamp for the night: the pool lights the snow round it
    this.addNightLight(px, y0 + 1.8, pz, 0x9ff3ff, 1.5, 17, 'lamp');

    this.interactables.push({
      id: `isl_${info.island}_moon_pond`,
      type: 'moon_pond',
      rarity: 'Legendary',
      name: 'Moon Pond',
      promptText: 'Feed the Moon Pond [E]',
      position: new THREE.Vector3(px, y0, pz),
      radius: R + 2.4,
      meshGroup: g,
    });

    const bright = new THREE.Color(0xdffff8);
    const dim = new THREE.Color(0x2a4a5a);
    this.biomeAnimators.push((t) => {
      const night = this.nightU.value as number;
      for (const f of fish) {
        const a = t * f.sp + f.ph;
        const wob = 1 + 0.12 * Math.sin(t * 0.7 + f.ph);
        f.m.position.x = Math.cos(a) * f.r * wob;
        f.m.position.z = Math.sin(a) * f.r * wob;
        // heading = the tangent
        f.m.rotation.y = -a - Math.PI / 2 + (f.sp > 0 ? 0 : Math.PI);
        f.tail.rotation.y = Math.sin(t * 7 + f.ph) * 0.5;
      }
      for (let i = 0; i < pearls.length; i++) {
        const on = i < this.moonFed;
        const m = pearls[i].material as THREE.MeshBasicMaterial;
        m.color.copy(on ? bright : dim).multiplyScalar(on ? 1.5 + 0.35 * Math.sin(t * 3 + i) : 1);
        pearls[i].scale.setScalar(on ? 1.15 + 0.1 * Math.sin(t * 3 + i) : 1);
      }
      beam.scale.set(1 + 0.04 * Math.sin(t * 1.3), 1, 1 + 0.04 * Math.sin(t * 1.3 + 1));
      moon.scale.setScalar(1 + 0.03 * Math.sin(t * 1.7) + 0.05 * night);
    });
  }

  private buildClockworkSkyshipsAndMotes(): void {
    const idx = this.currentIsland.index;
    const AIR: ({ hull: number; balloon: number; brass: number; glow: number } | null)[] = [
      { hull: 0x5c3d28, balloon: 0xd6cfc2, brass: 0xd4a338, glow: 0x38bdf8 },
      { hull: 0x7a5a34, balloon: 0xe9d7a8, brass: 0xe0b050, glow: 0xffb347 },
      { hull: 0x4a4a58, balloon: 0xe8f0f8, brass: 0xb8c6d4, glow: 0x7ad4ff },
      { hull: 0x2a2224, balloon: 0x6a2a24, brass: 0xc99e32, glow: 0xff6a1a },
      { hull: 0x3a4a30, balloon: 0x9cc27a, brass: 0xc9b060, glow: 0x9dff9a },
      { hull: 0x3a2f5a, balloon: 0xb48cff, brass: 0xe0b8ff, glow: 0xe879f9 },
      { hull: 0x6a2a24, balloon: 0xf5ecdc, brass: 0xd9a82a, glow: 0xffe0a0 },
      null,
      { hull: 0xe2d9c4, balloon: 0xfaf6ec, brass: 0xe3b73a, glow: 0xffd23a },
      { hull: 0x1b1630, balloon: 0x2a2450, brass: 0x22d3ee, glow: 0x22d3ee },
    ];
    const MOTE: [number, number][] = [
      [0x38bdf8, 0xfbbf24],
      [0xffb347, 0xfbbf24],
      [0xbfe8ff, 0xffffff],
      [0xff6a1a, 0xfbbf24],
      [0x9dff9a, 0xe879f9],
      [0xe879f9, 0x7dd3fc],
      [0xffb8d0, 0xffffff],
      [0x9ff0ff, 0xffffff],
      [0xffd23a, 0xfff1b0],
      [0x22d3ee, 0xe879f9],
    ];
    const air = AIR[Math.min(AIR.length - 1, idx)];
    // 1. Two majestic Clockwork Brass Airships cruising across the frontier sky!
    const hullMat = new THREE.MeshStandardMaterial({
      color: air?.hull ?? 0x5c3d28,
      roughness: 0.65,
      metalness: 0.2,
    });
    const balloonMat = new THREE.MeshStandardMaterial({
      color: air?.balloon ?? 0xd6cfc2,
      roughness: 0.72,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: air?.brass ?? 0xd4a338,
      metalness: 0.85,
      roughness: 0.25,
    });
    const engineGlowMat = new THREE.MeshBasicMaterial({ color: air?.glow ?? 0x38bdf8 });

    const configs = air
      ? [
          { radius: 52, speed: 0.085, angle: 0.4, alt: 27, cx: 0, cz: -32 },
          { radius: 38, speed: -0.11, angle: 3.1, alt: 32, cx: -12, cz: -68 },
        ]
      : [];

    for (const cfg of configs) {
      const ship = new THREE.Group();
      ship.name = 'clockwork-airship';

      // Envelope dirigible balloon
      const balloon = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), balloonMat);
      balloon.scale.set(1.0, 0.92, 2.55);
      balloon.position.y = 2.6;

      // Brass harness bands
      for (const zOff of [-2.2, 0, 2.2]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.08, 8, 20), brassMat);
        band.position.set(0, 2.6, zOff);
        ship.add(band);
      }

      // A beveled boat-shaped gondola replaces the rectangular block. Its railings,
      // cabin and suspension cables make the silhouette read even at a distance.
      const hullProfile = new THREE.Shape();
      hullProfile.moveTo(-2.25, 0.18);
      hullProfile.lineTo(-1.9, -0.55);
      hullProfile.lineTo(-1.4, -0.76);
      hullProfile.lineTo(1.45, -0.76);
      hullProfile.lineTo(1.9, -0.48);
      hullProfile.lineTo(2.25, 0.18);
      hullProfile.closePath();
      const hullGeo = new THREE.ExtrudeGeometry(hullProfile, { depth: 1.05, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 1, steps: 1 });
      hullGeo.translate(0, 0, -0.525);
      hullGeo.rotateY(Math.PI / 2);
      const gondola = new THREE.Mesh(hullGeo, hullMat);
      gondola.name = 'airship-gondola';
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 4.15), brassMat);
      deck.position.y = 0.2;
      ship.add(deck);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 1.12), hullMat);
      cabin.position.set(0, 0.56, -0.5);
      const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 1.35), brassMat);
      cabinRoof.position.set(0, 0.92, -0.5);
      ship.add(cabin, cabinRoof);
      for (const side of [-1, 1]) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.25, 0.6), engineGlowMat);
        window.position.set(side * 0.485, 0.61, -0.5);
        ship.add(window);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 3.7), brassMat);
        rail.position.set(side * 0.66, 0.64, 0);
        ship.add(rail);
        for (const z of [-1.7, -0.85, 0.85, 1.7]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.06), brassMat);
          post.position.set(side * 0.66, 0.4, z);
          ship.add(post);
        }
        // Narrow rigging runs from the deck to the envelope harness.
        for (const z of [-1.8, 1.8]) {
          const from = new THREE.Vector3(side * 0.58, 0.28, z);
          const to = new THREE.Vector3(side * 1.35, 1.15, z);
          const delta = to.clone().sub(from);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, delta.length(), 5), brassMat);
          cable.position.copy(from).add(to).multiplyScalar(0.5);
          cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
          ship.add(cable);
        }
      }

      // Twin Aether Turbine Thrusters + Spinning Propellers
      for (const side of [-1.15, 1.15]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.2, 10), brassMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side, 0.2, -1.8);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), engineGlowMat);
        core.position.set(side, 0.2, -2.45);

        const prop = new THREE.Group();
        prop.position.set(side, 0.2, -2.55);
        const blade1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.04), brassMat);
        const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.04), brassMat);
        prop.add(blade1, blade2);
        this.animatedGears.push(prop);

        ship.add(pod, core, prop);
      }

      ship.add(balloon, gondola);
      this.group.add(ship);
      this.skyAirships.push({
        group: ship,
        radius: cfg.radius,
        speed: cfg.speed,
        angle: cfg.angle,
        alt: cfg.alt,
        center: new THREE.Vector2(cfg.cx, cfg.cz),
      });
    }

    // 2. Floating Golden-Cyan Aether Fireflies / Atmospheric Motes across the Frontier
    const count = 220;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const cCyan = new THREE.Color(MOTE[Math.min(MOTE.length - 1, idx)][0]);
    const cGold = new THREE.Color(MOTE[Math.min(MOTE.length - 1, idx)][1]);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 190;
      positions[i * 3 + 1] = 0.8 + Math.random() * 6.5;
      positions[i * 3 + 2] = 24 - Math.random() * 140;

      const col = i % 3 === 0 ? cCyan : cGold;
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const moteMat = new THREE.PointsMaterial({
      size: 0.26,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
    });

    this.motePositions = positions;
    this.ambientMotes = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.ambientMotes);
  }

  /**
   * Triggers smooth multi-stage 3D interaction animations on world objects!
   * - Chests: Padlock pops & spins off -> Hinged barrel-vaulted lid swings back with elastic bounce -> Inner Relic Orb levitates & spins!
   * - Crates & Crystal Veins: Violent wobble shake -> dramatic shatter scale-down!
   * - Herbs: Gentle bounce & pluck!
   * - Shrines / Obelisks / Waygates: Harmonic levitation & ring pulse!
   */
  public playInteractableAnimation(obj: InteractableObject): void {
    if (obj.type === 'chest') {
      const beacon = obj.meshGroup.getObjectByName('chest_beacon');
      if (beacon) beacon.visible = false;
      const gem = obj.meshGroup.getObjectByName('chest_gem');
      if (gem) gem.visible = false;
      this.activeInteractAnims.push({ kind: 'chest', obj, elapsed: 0, duration: 0.95 });
    } else if (obj.type === 'crate') {
      if (!obj.meshGroup.visible) return;
      obj.meshGroup.visible = false;
      const seed = Math.round(Math.abs(obj.position.x * 83 + obj.position.z * 37)) + 1;
      const debris = new BarrelBreak(obj.meshGroup.position, obj.meshGroup.rotation.y, seed);
      this.barrelBreaks.push(debris); this.group.add(debris.group);
    } else if (obj.type === 'aether_vein') {
      this.activeInteractAnims.push({ kind: 'shatter', obj, elapsed: 0, duration: 0.52 });
    } else if (obj.type === 'herb_patch') {
      this.activeInteractAnims.push({ kind: 'forage', obj, elapsed: 0, duration: 0.42 });
    } else {
      this.activeInteractAnims.push({ kind: 'pulse', obj, elapsed: 0, duration: 0.65 });
    }
  }

  /** the townsfolk watch a monster at `pos` (null: no threat any more) */
  public setNpcThreat(pos: THREE.Vector3 | null): void {
    for (const n of this.npcs) n.threat = pos;
  }

  public prepareIntroCrowd(focus: THREE.Vector3): void {
    this.npcs.forEach((npc, i) => npc.prepareIntro(i, (x, z) => this.getTerrainHeight(x, z), focus,
      (position, dx, dz) => { this.moveWithCollision(position, dx, dz, .38); }));
  }

  public cueIntroCrowd(): void {
    this.npcs.forEach((npc) => npc.cueIntroCrowd());
  }

  public restoreIntroCrowd(): void {
    this.npcs.forEach((npc) => npc.restoreAfterIntro());
  }

  /** A town-wide reaction to the opening roar, including service and quest NPCs. */
  public panicNpcs(threat: THREE.Vector3): void {
    const lines = ['Run!', 'A monster!', 'Take cover!', 'Help us!'];
    this.npcs.forEach((npc, i) => npc.panic(threat, lines[i % lines.length], 13 + (i % 3) * 0.4));
  }

  /** the monster is dead: everybody cheers */
  public cheerNpcs(): void {
    for (const n of this.npcs) {
      n.cheer();
      n.shout(Math.random() < 0.5 ? 'Hooray!' : 'Saved!', 3.4);
    }
  }

  /** the few citizens nearest to `near` cry out */
  public npcShout(near: THREE.Vector3, line: string, count = 2): void {
    const lines = [line, 'Help us!', 'Hero, please!', 'Run!'];
    const list = this.npcs
      .map((n) => ({ n, d: Math.hypot(n.root.position.x - near.x, n.root.position.z - near.z) }))
      .filter((o) => o.d < 40)
      .sort((a, b) => a.d - b.d)
      .slice(0, count);
    list.forEach((o, i) => o.n.shout(i === 0 ? line : lines[1 + Math.floor(Math.random() * 3)], 2.6));
  }

  public update(dt: number, playerPos?: THREE.Vector3): void {
    const npcT = performance.now() * 0.001;
    this.timeU.value = npcT;
    for (const n of this.npcs) n.update(dt, playerPos, npcT);
    for (const animal of this.townAnimals) animal.updateAnimation(dt, 0);
    for (const a of this.biomeAnimators) a(npcT, dt, playerPos);
    // Wind sway & interactive player rustle on bushes, ferns & glowing mushroom clusters!
    const windTime = performance.now() * 0.0022;
    for (let i = 0; i < this.foliageBushes.length; i++) {
      const b = this.foliageBushes[i];
      if (playerPos) {
        const dx = playerPos.x - b.x;
        const dz = playerPos.z - b.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 2.5) {
          b.rustle = Math.min(1.0, b.rustle + dt * 6.5);
        } else if (b.rustle > 0) {
          b.rustle = Math.max(0, b.rustle - dt * 2.4);
        }
      }
      const breeze = Math.sin(windTime + b.phase) * 0.035;
      const shake = b.rustle > 0.01 ? Math.sin(windTime * 9 + b.phase) * 0.24 * b.rustle : 0;
      b.group.rotation.z = breeze + shake;
      b.group.rotation.x = breeze * 0.6 - shake * 0.5;
    }

    // Independent fragments fade away instead of leaving a shrunken barrel behind.
    for (let i = this.barrelBreaks.length - 1; i >= 0; i--) {
      const debris = this.barrelBreaks[i];
      if (debris.update(dt)) { debris.dispose(); this.barrelBreaks.splice(i, 1); }
    }
    // Advance active 3D World Interaction Animations!
    for (let i = this.activeInteractAnims.length - 1; i >= 0; i--) {
      const anim = this.activeInteractAnims[i];
      anim.elapsed += dt;
      const u = Math.min(1, anim.elapsed / anim.duration);

      if (anim.kind === 'chest') {
        const lid = anim.obj.meshGroup.getObjectByName('chest_lid');
        const lock = anim.obj.meshGroup.getObjectByName('chest_lock');
        const innerOrb = anim.obj.meshGroup.getObjectByName('chest_inner_orb');

        // Phase 1 (0..0.22): Chest trembles & padlock pops upward!
        if (u < 0.22) {
          const p = u / 0.22;
          anim.obj.meshGroup.rotation.z = Math.sin(p * Math.PI * 6) * 0.06;
          if (lock) {
            lock.position.y = (lock.userData.y0 ?? -0.02) + p * 0.45;
            lock.position.z = (lock.userData.z0 ?? 0.81) + p * 0.35;
            lock.rotation.x = p * 4.5;
          }
        } else {
          anim.obj.meshGroup.rotation.z = 0;
          if (lock) lock.visible = false;
          // Phase 2 (0.22..1.0): Elastic back-out swing of the hinged barrel-vaulted lid + Rising Relic Orb!
          const t = (u - 0.22) / 0.78;
          const backOut = 1 + 1.8 * Math.pow(t - 1, 3) + 0.8 * Math.pow(t - 1, 2);
          if (lid) {
            lid.rotation.x = -1.95 * backOut;
          }
          if (innerOrb) {
            innerOrb.position.y = 0.65 + Math.sin(t * Math.PI * 0.85) * 0.95;
            innerOrb.rotation.y += dt * 7.5;
            innerOrb.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.45);
          }
        }
      } else if (anim.kind === 'shatter') {
        if (u < 0.45) {
          const shake = Math.sin(u * Math.PI * 10) * 0.16;
          anim.obj.meshGroup.rotation.z = shake;
          anim.obj.meshGroup.scale.setScalar(1 + u * 0.25);
        } else {
          const collapse = 1 - (u - 0.45) / 0.55;
          anim.obj.meshGroup.rotation.z = 0;
          const s = Math.max(0.18, collapse);
          anim.obj.meshGroup.scale.set(s, Math.max(0.1, s * 0.6), s);
        }
      } else if (anim.kind === 'forage') {
        const pop = u < 0.35 ? 1 + (u / 0.35) * 0.3 : Math.max(0.15, 1.3 * (1 - (u - 0.35) / 0.65));
        anim.obj.meshGroup.scale.setScalar(pop);
        anim.obj.meshGroup.rotation.y += dt * 6;
      } else if (anim.kind === 'pulse') {
        const wave = 1 + Math.sin(u * Math.PI) * 0.14;
        anim.obj.meshGroup.scale.setScalar(wave);
      }

      if (u >= 1) {
        if (anim.kind === 'pulse') anim.obj.meshGroup.scale.setScalar(1);
        this.activeInteractAnims.splice(i, 1);
      }
    }

    for (const g of this.animatedGears) {
      g.rotation.z += dt * 1.15;
    }
    for (const gy of this.animatedGimbalY) {
      gy.rotation.y += dt * 1.65;
      gy.rotation.z += dt * 0.45;
    }
    for (const gx of this.animatedGimbalX) {
      gx.rotation.x += dt * 2.1;
      gx.rotation.y -= dt * 0.8;
    }
    const t = performance.now() * 0.0025;
    for (const c of this.beaconCrystals) {
      c.rotation.y += dt * 1.4;
      c.position.y += Math.sin(t) * 0.0025;
    }

    // Cruise skyships along circular patrol routes
    for (const ship of this.skyAirships) {
      ship.angle += ship.speed * dt;
      const sx = ship.center.x + Math.cos(ship.angle) * ship.radius;
      const sz = ship.center.y + Math.sin(ship.angle) * ship.radius;
      const sy = ship.alt + Math.sin(ship.angle * 3) * 0.85;
      ship.group.position.set(sx, sy, sz);
      // Point nose along tangent direction!
      const tangentX = -Math.sin(ship.angle) * Math.sign(ship.speed);
      const tangentZ = Math.cos(ship.angle) * Math.sign(ship.speed);
      ship.group.rotation.y = Math.atan2(tangentX, tangentZ);
    }

    this.smoke?.update(dt);

    // Gently drift Aether firefly motes
    if (this.ambientMotes && this.motePositions) {
      const arr = this.motePositions;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += Math.sin(t + i) * 0.008;
      }
      this.ambientMotes.geometry.attributes.position.needsUpdate = true;
    }
  }

  /** dry, gentle ground a patrol can walk on (places the extra roamers behind the village) */
  public isRoamable(x: number, z: number): boolean {
    const h = this.getTerrainHeight(x, z);
    const wl = this.terrain.waterLevel;
    if (wl !== null && h < wl + 0.15) return false;
    for (const l of this.terrain.lakes) if (Math.hypot(x - l.x, z - l.z) < l.r + 1.5) return false;
    const dx = this.getTerrainHeight(x + 1.5, z) - this.getTerrainHeight(x - 1.5, z);
    const dz = this.getTerrainHeight(x, z + 1.5) - this.getTerrainHeight(x, z - 1.5);
    return Math.hypot(dx, dz) / 3 <= 0.6;
  }

  /**
   * Pushes a circle (the body) out of every obstacle it overlaps. Returns true when something was touched.
   * A centre that sits *inside* a box leaves through its nearest face, so a body can never get stuck in (or walk
   * through) a wall.
   */
  public resolveHorizontalCollision(pos: THREE.Vector3, radius: number): boolean {
    let hit = false;
    // a few passes: wedged into the corner between two walls, one push-out can leave the body still touching the other
    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (const obs of this.obstacles) {
        const closestX = Math.max(obs.minX, Math.min(pos.x, obs.maxX));
        const closestZ = Math.max(obs.minZ, Math.min(pos.z, obs.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;
        hit = true;
        moved = true;
        if (distSq > 1e-10) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        } else {
          // the centre is inside the box (a teleport, a knock-back, a slow frame): leave by the nearest face
          const toMinX = pos.x - obs.minX;
          const toMaxX = obs.maxX - pos.x;
          const toMinZ = pos.z - obs.minZ;
          const toMaxZ = obs.maxZ - pos.z;
          const m = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
          if (m === toMinX) pos.x = obs.minX - radius;
          else if (m === toMaxX) pos.x = obs.maxX + radius;
          else if (m === toMinZ) pos.z = obs.minZ - radius;
          else pos.z = obs.maxZ + radius;
        }
      }
      if (!moved) break;
    }
    return hit;
  }

  /**
   * Moves `pos` by (dx, dz) on the ground plane without ever passing through an obstacle.
   * The move is cut into steps shorter than the body radius and every step is resolved, so a fast dash - or a slow
   * frame that makes one huge step - stops (or slides) at a wall instead of tunnelling through it.
   * Returns true when a wall was touched.
   */
  public moveWithCollision(pos: THREE.Vector3, dx: number, dz: number, radius: number): boolean {
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-6) return this.resolveHorizontalCollision(pos, radius);
    const steps = Math.max(1, Math.ceil(dist / (radius * 0.4)));
    const sx = dx / steps;
    const sz = dz / steps;
    let hit = false;
    for (let i = 0; i < steps; i++) {
      pos.x += sx;
      pos.z += sz;
      if (this.resolveHorizontalCollision(pos, radius)) hit = true;
    }
    return hit;
  }
}
