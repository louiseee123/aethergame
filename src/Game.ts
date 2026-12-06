import { HOSTILE_SPAWNS } from './data/hostileCreatures';
import { TimeScale } from './core/TimeScale';
import { COLOSSEUM, BASTION, BASTION_GUARDIANS, BASTION_PATROLS, bastionProgress } from './data/worldLayout';
import { TitleAttract } from './world/TitleAttract';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { EnemyDefinition, EnchantmentId, GameState, HeroClassId, LootRarity, QuestObjective } from './core/types';
import { GameStateManager } from './core/GameStateManager';
import { SoundManager } from './core/SoundManager';
import { VoiceBank } from './core/VoiceBank';
import { MusicEngine } from './core/MusicEngine';
import { TutorialOverlay } from './ui/TutorialOverlay';
import { ENEMIES_DB } from './data/enemies';
import { backyardSpawnsForIsland, VILLAGE_ROAD_PATROL, islandBeastSpawns } from './data/backyard';
import { ISLANDS_DB, IslandDefinition } from './data/islands';
import { BOSSES } from './data/bosses';
import { MONSTER_BY_ISLAND, frontierBossesForIsland, monsterEnemyDef } from './data/monsters';
import type { MonsterDef } from './data/monsters';
import { ITEMS_DB } from './data/items';
import { ENCHANTMENTS_DB } from './data/enchantments';
import { LAIR_HOARD, LAIR_KEY_BY_ISLAND, keyItemId } from './data/lairKeys';
import { RARITY_ORDER, WEAPONS_DB } from './data/weapons';
import { applyClassMods, classDef, hoardWeaponFor, nearestSwatch } from './data/classes';
import { BOSS_LINES } from './data/bossLines';
import { foeVoice } from './data/foeBarks';
import { CharacterStats } from './systems/CharacterStats';
import { CombatManager } from './systems/CombatManager';
import { BoxerWalkingChatter } from './systems/BoxerWalkingChatter';
import { CompanionManager } from './systems/CompanionManager';
import { FishingSequence } from './systems/FishingSequence';
import { DuelInitiationSystem } from './systems/DuelInitiationSystem';
import { EnemyAIController, EnemySpawnConfig } from './systems/EnemyAIController';
import { EnemyDetectionSystem } from './systems/EnemyDetectionSystem';
import { EquipmentManager } from './systems/EquipmentManager';
import { ExperienceManager } from './systems/ExperienceManager';
import { InventoryManager } from './systems/InventoryManager';
import { ARRIVAL_POINT, PlayerController } from './systems/PlayerController';
import { setBladeWorld } from './world/ronin/BladeCollision';
import { SaveSystem } from './systems/SaveSystem';
import { ThirdPersonCameraController } from './systems/ThirdPersonCameraController';
import { UIManager } from './systems/UIManager';
import type { GameSettings } from './systems/UIManager';
import { BlobShadows } from './world/BlobShadows';
import { UnsealCinematic } from './systems/UnsealCinematic';
import { ArrivalCinematic } from './systems/ArrivalCinematic';
import { AftermathCinematic } from './systems/AftermathCinematic';
import { LegendCinematic } from './systems/LegendCinematic';
import { EvolutionCinematic } from './systems/EvolutionCinematic';
import { EVOLUTION_STAGE_NAMES } from './data/companionEvolutions';
import { LEGEND_BY_ISLAND_HOARD, MANTA_SPARE } from './data/companionsLegendary';
import { COMPANIONS_DB } from './data/companions';
import { WeaponManager } from './systems/WeaponManager';
import { CombatVFX } from './world/CombatVFX';
import { DayNightCycle, SKY_MOODS } from './world/DayNightCycle';
import { ImpactFx } from './world/ImpactFrames';
import { InteractableObject, WorldEnvironment } from './world/WorldEnvironment';
import { HeroStage } from './world/HeroStage';
import { CineGrade } from './world/CineGrade';
import { VOICE_RATE, sanitizeLook } from './data/heroLook';
import { ULT, ultFor } from './world/ronin/ultBeats';
import type { RoninAction } from './world/ronin/RoninAnimator';
import { npcPortrait } from './world/NpcActor';
import { buildNpcDialogue, fisherDialogue } from './data/npcs';
import type { DlgAct, DlgScript } from './data/npcs';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private heroRimLight: THREE.PointLight;
  /** the start screen's character stage (the hero stands on it until the adventure begins) */
  public stage: HeroStage;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock: THREE.Clock = new THREE.Clock();

  private stateManager = new GameStateManager();
  private sound = new SoundManager();
  private voices = ((): VoiceBank => {
    const v = new VoiceBank(this.sound);
    this.sound.voices = v;
    return v;
  })();
  /** the score: title / exploration, battle, and one theme per Sovereign (see core/MusicEngine) */
  private music = new MusicEngine(this.sound);
  /** how to play: shown when a new adventure begins, and from the dock's scroll */
  private tutorial = new TutorialOverlay({
    onClose: () => {
      if (this.gameStarted && this.stateManager.isExplorationAllowed() && !this.ui.isModalOpen() && !this.ui.isDialogueOpen()) this.player.setControlsEnabled(true);
    },
    onRemember: (dontShow) => {
      if (!dontShow) return;
      try {
        localStorage.setItem('ci_tutorial_off', '1');
      } catch {
        /* storage unavailable */
      }
    },
    onSound: (k) => this.sound.playUi(k),
  });
  private stats = new CharacterStats();
  private weapons = new WeaponManager();
  private equipment = new EquipmentManager();
  private inventory = new InventoryManager();

  private world: WorldEnvironment;
  /** the soft pools of shade under every character (see BlobShadows) */
  private blobs!: BlobShadows;
  private vfx: CombatVFX;
  private player: PlayerController;
  private companions: CompanionManager;
  /** a new game opens the primer once the hero has landed (not during the drop) */
  private primerAfterArrival = false;
  private arrivalFilm!: ArrivalCinematic;
  private aftermathFilm!: AftermathCinematic;
  private pendingRoar: 'sovereign' | 'monster' | null = null;
  private cameraCtrl: ThirdPersonCameraController;
  private detectionSystem: EnemyDetectionSystem;
  private duelSystem: DuelInitiationSystem;
  private combatManager: CombatManager;
  private ui: UIManager;

  private enemies: EnemyAIController[] = [];
  private quests: QuestObjective[] = [];
  private nearestInteractable: InteractableObject | null = null;
  private gameStarted: boolean = false;
  private readonly titleAttract = new TitleAttract();
  private titleViewActive = false;
  /** the pause / settings panel is open: the world (and everything in it) holds still */
  private paused = false;
  private readonly boxerWalkingChatter = new BoxerWalkingChatter();
  private metNpcs = new Set<string>();
  /** how many times the hero has spoken to each townsperson (greetings rotate), who has already thanked him for the monster */
  private npcVisits = new Map<string, number>();
  private npcThanked = new Set<string>();
  /** the last intro take of each Sovereign (a rematch uses the other one) and when a foe last called out */
  private bossIntroTake = new Map<number, number>();
  private shoutAt = new WeakMap<object, number>();
  private beastmasterStarterClaimed: boolean = false;
  private currentIslandIndex: number = 0;
  private unlockedIslandIndex: number = 0;
  private pendingBossAscension: boolean = false;
  private globalDefeatedEnemyIds: Set<string> = new Set();
  private bastionHintAt = 0;
  private fishing: FishingSequence | null = null;
  private globalUsedInteractableIds: Set<string> = new Set();
  /** islands whose monster has been felled (their towns are safe for good) */
  private monstersSlain = new Set<number>();
  private lastShoutAt = 0;
  /** islands whose lair seal has been broken with the key */
  private lairsOpened = new Set<number>();
  /** lair runes found in the hoards (they unlock in the Runes tab) */
  private knownRunes = new Set<EnchantmentId>();
  private unseal!: UnsealCinematic;
  private unsealSkip = false;
  /** the film in which a Legend steps out of its relic (see awardLegend) */
  private legendFilm!: LegendCinematic;
  private legendSkip = false;
  /** the film in which a beast sheds its form and becomes what it was meant to be (see beginEvolution) */
  private evolutionFilm!: EvolutionCinematic;
  private evolutionStage = false;
  private stageHidden: THREE.Object3D[] = [];
  private evolutionSkip = false;
  /** seconds until the active beast next turns up something while exploring */
  private forageTimer = 45;
  /** treats thrown into the Moon Pond so far */
  private moonFed = 0;
  /** Legends whose film has played (the roster alone cannot say: it is filled before the film so that a save keeps the beast) */
  private legendShown = new Set<string>();

  // Gladiator Colosseum Gauntlet & Sky-Dash Aether Ring Trial state
  private colosseumWave: number = 0;
  private ringTrialActive: boolean = false;
  private ringTrialTimer: number = 0;
  private ringTrialIndex: number = 0;
  private ringTrialMeshes: THREE.Group[] = [];

  // Dynamic Frontier Sky & Weather Presets
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private weatherPresetIndex: number = 0;
  private dayNight!: DayNightCycle;
  private cycleToastsAt = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(this.renderPixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc7d9e8);
    this.scene.fog = new THREE.FogExp2(0xc7d9e8, 0.0058);

    // Procedural PBR Studio/Sky Environment Reflection Map so metallic armor, blades, brass & crystals gleam realistically!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();

    const initFov = window.innerWidth < window.innerHeight ? 66 : 58;
    this.camera = new THREE.PerspectiveCamera(
      initFov,
      window.innerWidth / window.innerHeight,
      0.1,
      360
    );

    this.setupLighting();
    this.heroRimLight = new THREE.PointLight(0x7dd3fc, 0.7, 9.5, 1.6);
    this.scene.add(this.heroRimLight);

    // Post-Processing Pipeline: RenderPass -> Subtle Selective UnrealBloomPass -> ACES Filmic OutputPass!
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this.renderPixelRatio());
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);
    this.stage = new HeroStage(renderPass, this.scene, this.scene.environment as THREE.Texture | null);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.28, // strength: crisp luminous bloom on emissive crystals, runes, lasers & rarities without washing out daylight
      0.52, // radius
      0.84  // high luminance threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    // impact frames: a full-screen pass after the OutputPass, enabled only for the few frames of a slash / gun crit
    CineGrade.attach(this.composer);
    ImpactFx.attach(this.composer, this.camera, this.sound, (i, d) => this.cameraCtrl?.triggerShake(i, d));
    try {
      ImpactFx.enabled = localStorage.getItem('ci_impact_frames') !== '0';
    } catch {
      /* storage unavailable */
    }
    ImpactFx.setSize(window.innerWidth * this.renderPixelRatio(), window.innerHeight * this.renderPixelRatio());
    CineGrade.setSize(window.innerWidth * this.renderPixelRatio(), window.innerHeight * this.renderPixelRatio());

    this.world = new WorldEnvironment(this.scene);
    this.world.isLairOpen = (i) => this.isLairOpen(i);
    this.blobs = new BlobShadows(this.scene, this.world);
    this.pointBladeGuardAtWorld();
    this.vfx = new CombatVFX(this.scene);
    this.player = new PlayerController(this.scene, this.world, this.sound, this.vfx);
    this.player.setControlsEnabled(false);
    this.companions = new CompanionManager(this.scene, this.world);
    this.stateManager.onChange(() => {
      if (this.fishing && !this.stateManager.isExplorationAllowed()) this.cancelFishing(false);
    });
    this.cameraCtrl = new ThirdPersonCameraController(this.camera, canvas, this.world);
    // the skyfall arrival ends with a shockwave on the village road; the primer waits for the touchdown
    this.player.onSkyfallLanded = (pos) => {
      this.vfx.spawnShockwave(pos, 0x7dd3fc, 1.7);
      this.vfx.spawnOverdriveBurst(pos, 0x38bdf8);
      this.sound.playSlamBoom();
      this.cameraCtrl.triggerShake(0.55, 0.42);
      this.arrivalFilm?.landed();
      if (!this.arrivalFilm?.active && this.primerAfterArrival) {
        this.primerAfterArrival = false;
        window.setTimeout(() => this.openTutorial(), 900);
      }
    };
    // Aether-step: the lens punches wider for the burst and the ground takes a light jolt
    this.player.onDodge = (phase) => {
      if (phase === 'start') {
        this.cameraCtrl.kickFov(10);
        this.cameraCtrl.triggerShake(0.1, 0.16);
      }
    };
    this.arrivalFilm = new ArrivalCinematic(this.player, this.cameraCtrl, this.voices, this.sound, this.scene,
      () => {
        const monster = MONSTER_BY_ISLAND[this.currentIslandIndex];
        if (!monster) return null;
        const [x, z] = monster.den.at;
        return { position: new THREE.Vector3(x, this.world.getTerrainHeight(x, z), z), voice: monster.id };
      },
      () => {
      if (this.primerAfterArrival) {
        this.primerAfterArrival = false;
        this.openTutorial();
      } else if (!this.ui.isModalOpen() && !this.ui.isDialogueOpen()) this.player.setControlsEnabled(true);
      this.ui.showToast('Find the Marshal', 4200, 'chat');
    }, () => this.world.cueIntroCrowd(), () => this.world.prepareIntroCrowd(this.player.position), () => this.world.restoreIntroCrowd());
    this.aftermathFilm = new AftermathCinematic(this.cameraCtrl, this.sound, this.player);
    this.unseal = new UnsealCinematic(this.cameraCtrl, this.sound);
    this.legendFilm = new LegendCinematic(this.scene, this.cameraCtrl, this.sound, this.vfx);
    this.evolutionFilm = new EvolutionCinematic(this.scene, this.cameraCtrl, this.sound, this.vfx);
    window.addEventListener('pointerdown', () => {
      if (this.unseal.active) this.unsealSkip = true;
      if (this.legendFilm.active) this.legendSkip = true;
      if (this.evolutionFilm.active) this.evolutionSkip = true;
      if (this.unseal.active || this.legendFilm.active || this.evolutionFilm.active) this.music.stopSting(0.6);
    });
    this.detectionSystem = new EnemyDetectionSystem(this.world);

    // Day / night: owns sky, sun/moon, fog, ambient, lamps. The island palette is its noon look.
    this.dayNight = new DayNightCycle(this.scene, this.renderer, this.camera, this.sunLight, this.hemiLight, this.bloomPass, this.heroRimLight);
    this.dayNight.attachWorld(this.world);
    this.dayNight.setPalette(this.world.currentIsland.palette);
    this.dayNight.snap();
    this.dayNight.onPhaseChange = (phase, night) => this.onDayPhase(phase, night);

    this.initQuests();
    this.spawnWorldEnemies();

    this.weapons.onWeaponChanged((w) => {
      this.player.rig.equipWeaponModel(w);
      this.player.setEquippedCategory(w.category);
      if (this.gameStarted) this.sound.playEquip();
    });
    this.player.rig.equipWeaponModel(this.weapons.equippedWeapon);
    this.player.setEquippedCategory(this.weapons.equippedWeapon.category);

    // Equipment provides its bonuses without covering the hero's chosen appearance.
    this.player.rig.gearOverlay = false;
    this.equipment.onEquipmentChanged((hat, armor) => {
      this.player.rig.equipHeadgearDefinition(hat);
      this.player.rig.equipArmorDefinition(armor);
      this.vfx.spawnAuraRing(this.player.position, 0xd4a338);
    });
    this.player.rig.equipHeadgearDefinition(this.equipment.equippedHat);
    this.player.rig.equipArmorDefinition(this.equipment.equippedArmor);
    // Give 2 starter Aether Crystals so players can try Arcane Enchanting right away!
    this.inventory.addItem('aether_shard', 2);

    this.ui = new UIManager(
      uiRoot,
      this.stats,
      this.weapons,
      this.equipment,
      this.inventory,
      this.companions,
      {
      stage: this.stage,
      onPreviewHero: (st) => {
        // the start-screen creator: the class body, its colours, look and weapon in hand, live on the stage
        this.player.rig.setHeroClass(st.cls, st.coat, st.glow, st.look);
        if (this.weapons.cls !== st.cls) this.weapons.startKit(st.cls, true);
        const wi = this.weapons.weapons.findIndex((w) => w.id === st.weapon);
        if (wi >= 0 && this.weapons.weapons[wi] !== this.weapons.equippedWeapon) this.weapons.equipByIndex(wi);
        this.voices?.setHeroRate(VOICE_RATE[st.look.voice] ?? 1);
        this.stage.setGlow(st.glow);
        const sub = this.weapons.equippedWeapon.subType;
        this.stage.setWeaponReach(sub === 'Light' ? 1.35 : sub === 'Spear' || sub === 'Halberd' ? 1.3 : sub === 'Staff' || sub === 'Twinblade' ? 1.14 : 1);
      },
      onStagePose: (kind) => {
        const w = this.weapons.equippedWeapon;
        const rig = this.player.rig;
        if (kind === 'strike') rig.playActionAnimation(strikeAction(w.subType, w.category), 0.75);
        else if (kind === 'ult') {
          const u = ULT[ultFor(w.subType, w.category, rig.heroClass)];
          rig.playActionAnimation(u.action as Exclude<RoninAction, 'none'>, Math.min(u.dur * 0.5, 3.4));
        } else if (kind === 'guard') rig.playActionAnimation('guard', 1.2);
        else rig.playActionAnimation('victory', 2);
      },
      onVoicePreview: (rate) => {
        this.voices?.setHeroRate(rate);
        this.voices?.hero('win', { force: true });
      },
      onStartNewGame: (profile) => {
        this.stage.exit(this.camera);
        this.pointBladeGuardAtWorld();
        this.stats.name = profile.name;
        const cls: HeroClassId = profile.heroClass ?? 'samurai';
        const coatHex = parseInt(profile.coatColor.replace('#', ''), 16);
        const glowHex = parseInt(profile.hairColor.replace('#', ''), 16);
        this.stats.coatColor = coatHex;
        this.stats.hairColor = glowHex;
        this.stats.heroClass = cls;
        this.stats.resetTalents();
        applyClassMods(this.stats.base, cls);
        this.stats.look = sanitizeLook(profile.look);
        this.player.rig.setHeroClass(cls, coatHex, glowHex, this.stats.look);
        this.weapons.startKit(cls, true);
        const sw = this.weapons.weapons.findIndex((w) => w.id === profile.startWeapon);
        if (sw >= 0) this.weapons.equipByIndex(sw);
        this.voices?.setHeroRate(VOICE_RATE[this.stats.look.voice] ?? 1);

        this.gameStarted = true;
        this.player.setControlsEnabled(false);
        this.sound.startAmbientWind();
        this.voices.prepareArrival(cls);
        this.arriveAtVillage(13);
        this.arrivalFilm.start();
        // the primer comes up over the first seconds of the adventure (unless the player asked never to see it again)
        let off = false;
        try {
          off = localStorage.getItem('ci_tutorial_off') === '1';
        } catch {
          /* storage unavailable */
        }
        if (!off) this.primerAfterArrival = true;
      },
      onContinueSavedGame: () => {
        try {
          if (!SaveSystem.hasSave()) return false;
          this.loadGameFromStorage();
        } catch (error) {
          console.error('Unable to load saved game', error);
          return false;
        }
        this.stage.exit(this.camera);
        // The stage restores its pre-creator position; keep the loaded world position instead.
        this.player.rig.root.position.copy(this.player.position);
        this.pointBladeGuardAtWorld();
        this.gameStarted = true;
        this.player.setControlsEnabled(true);
        this.sound.startAmbientWind();
        this.ui.showToast('Loaded', 1800, 'save');
        return true;
      },
      onSaveRequested: () => this.saveGameToStorage(),
      onTalentChanged: () => this.saveGameToStorage(true),
      onCombatActionSelected: (action) => {
        this.combatManager.submitPlayerAction(action);
      },
      onVictoryContinue: () => {
        TimeScale.reset();
        this.duelSystem.finishEncounter(this.enemies);
        this.cameraCtrl.setExplorationMode();
        this.player.setControlsEnabled(true);
        this.stateManager.transitionTo(GameState.Exploration);

        if (this.pendingBossAscension) {
          // the monster just fell for the first time. The hero stays where he is: the hoard chest (beam + compass) is the
          // next step, and the way on is offered once it is open (offerAscent)
          this.pendingBossAscension = false;
          // the class's reference-art weapon is earned here, not handed out at the start
          this.grantArmory(2600);
          if (this.currentIslandIndex + 1 >= ISLANDS_DB.length) {
            this.vfx.spawnOverdriveBurst(this.player.position, 0xe879f9);
            this.ui.showToast('10 / 10', 6000, 'star');
          } else {
            this.ui.showToast('Hoard', 3000, 'gem');
          }
        }

        if (this.pendingRoar) {
          const victory = this.pendingRoar;
          this.pendingRoar = null;
          const monster = MONSTER_BY_ISLAND[this.currentIslandIndex];
          if (monster && (victory === 'monster' || !this.isLairOpen(this.currentIslandIndex))) {
            const [x, z] = monster.den.at;
            this.aftermathFilm.start(new THREE.Vector3(x, this.world.getTerrainHeight(x, z), z), monster.id, victory === 'monster', () => {
              if (!this.ui.isModalOpen() && !this.ui.isDialogueOpen()) this.player.setControlsEnabled(true);
            });
          }
        }
        this.saveGameToStorage(true);
      },
      onDefeatRespawn: () => {
        this.duelSystem.finishEncounter(this.enemies);
        for (const e of this.enemies) {
          if (e.state === 'in_combat' || e.state === 'challenging') {
            e.reviveAtHome();
          }
        }
        this.player.rig.revive();
        TimeScale.reset();
        this.arriveAtVillage(9);
        this.stats.fullRestore();
        this.companions.healAllCompanions();
        this.cameraCtrl.setExplorationMode();
        this.player.setControlsEnabled(true);
        this.stateManager.transitionTo(GameState.Exploration);
      },
      onModalVisibilityChange: (open) => {
        if (open && this.fishing) this.cancelFishing(false);
        if (open) this.ui.clearTouchInput();
        if (this.stateManager.isExplorationAllowed()) {
          this.player.setControlsEnabled(!open);
        }
      },
        onEvolveCompanion: (idx) => {
          this.beginEvolution(idx);
        },
        onPetCompanion: () => {
          this.petCompanion();
        },
        onSelectSecondCompanion: (idx) => {
          if (this.companions.setSecondCompanion(idx, this.player.position)) {
            this.ui.showToast(idx < 0 ? 'Second companion dismissed' : `${this.companions.second?.activeCompanion?.nickname} joins you`, 1800, 'paw');
          }
        },
        onSelectActiveCompanion: (idx) => {
          if (this.player.isMounted) {
            this.player.setMounted(false, 0);
          }
          this.companions.setActiveCompanion(idx, this.player.position);
          const comp = this.companions.activeCompanion;
          if (comp) {
            this.vfx.spawnAuraRing(this.companions.worldPosition, 0x2dd4bf);
            this.sound.playBuff(true);
            this.ui.showToast(comp.nickname, 1800, 'paw');
          } else {
            this.ui.showToast('Dismissed', 1300, 'paw');
          }
        },
        onFastTravelTo: (tx, tz, destName) => {
          this.fastTravelTo(tx, tz, destName);
        },
        onTeleportToIsland: (islandIdx) => {
          this.teleportToIsland(islandIdx, false);
        },
        getIslandProgress: () => ({
          currentIslandIndex: this.currentIslandIndex,
          unlockedIslandIndex: this.unlockedIslandIndex,
        }),
        getKnownRunes: () => this.knownRunes,
        onToggleMount: () => {
          this.toggleBeastMount();
        },
        onCycleWeather: () => {
          return this.cycleWeatherPreset();
        },
        onSkipTime: () => this.skipTime(),
        onTouchMoveVector: (mx, mz) => {
          this.player.setTouchMoveVector(mx, mz);
        },
        onTouchDodge: () => {
          this.player.triggerTouchDodge();
        },
        onTouchJump: () => {
          this.player.triggerTouchJump();
        },
        onTouchStealthToggle: () => {
          const sneaking = this.player.toggleTouchStealth();
          this.ui.showToast(sneaking ? 'Sneaking' : 'Standing', 1300, 'spark');
          return sneaking;
        },
        onTouchSprintToggle: () => {
          return this.player.toggleMobileSprint();
        },
        onTouchSwapWeapon: () => {
          if (this.fishing) return;
          const nextW = this.weapons.quickSwapCategory();
          this.ui.showToast(nextW.name, 1500, 'swap');
        },
        onTouchPrimaryInteractOrAmbush: () => {
          if (this.fishing) { this.cancelFishing(true); this.ui.showToast('Fishing cancelled', 1200, 'fish'); return; }
          if (this.ui.isModalOpen()) return;
          const ambushTarget = this.duelSystem.findStealthAmbushTarget(this.enemies);
          if (ambushTarget) {
            this.duelSystem.triggerStealthAmbush(ambushTarget, this.enemies);
          } else {
            this.triggerInteraction();
          }
        },
        onToggleMute: () => this.sound.toggleMute(),
        onToggleMusic: () => {
          const on = !this.music.isEnabled();
          this.music.setEnabled(on);
          try {
            localStorage.setItem('ci_music', on ? '1' : '0');
          } catch {
            /* storage unavailable */
          }
          return on;
        },
        getMusicEnabled: () => this.music.isEnabled(),
        onOpenHelp: () => this.openTutorial(),
        onToggleImpactFrames: () => {
          ImpactFx.enabled = !ImpactFx.enabled;
          try {
            localStorage.setItem('ci_impact_frames', ImpactFx.enabled ? '1' : '0');
          } catch {
            /* storage unavailable */
          }
          return ImpactFx.enabled;
        },
        getImpactFramesEnabled: () => ImpactFx.enabled,
        onPauseChange: (paused) => {
          this.paused = paused;
          this.sound.setPaused(paused);
        },
        getSettings: () => ({
          sound: this.sound.getVolume(),
          muted: this.sound.isMuted(),
          music: this.music.getVolume(),
          musicOn: this.music.isEnabled(),
          shadows: this.renderer.shadowMap.enabled,
          impact: ImpactFx.enabled,
        }),
        onSettingsChanged: (patch) => this.applySettings(patch),
        onUiSound: (k) => {
          if (k === 'equip') this.sound.playEquip();
          else this.sound.playUi(k);
        },
        onBlip: (v) => this.sound.playBlip(v),
        onSpeak: (role, text) => this.voices.npc(role, text),
        onHush: () => this.voices.stop(),
    });

    // the hero's clips are fetched in the background (decoded when first spoken)
    this.voices.warmArrival();
    window.setTimeout(() => this.voices.warm(), 2500);
    this.combatManager = new CombatManager(
      this.stateManager,
      this.stats,
      this.weapons,
      this.equipment,
      this.inventory,
      this.companions,
      this.player,
      this.cameraCtrl,
      this.vfx,
      this.sound,
      {
        onCombatStart: (state) => this.ui.enterCombatUI(state, this.combatManager),
        onCombatStateUpdated: (state) => this.ui.renderCombatState(state, this.combatManager),
        onBattleLog: (msg, emp) => this.ui.appendBattleLog(msg, emp),
        onFloatingText: (pos, txt, style) =>
          this.ui.spawnFloatingCombatText(pos, this.camera, txt, style),
        onPromptReactionDefense: (atkName, winMs) =>
          this.ui.promptReactionDefense(atkName, winMs),
        onVictory: (summary) => {
          const beforeWard = bastionProgress(this.currentIslandIndex, this.stats.level, this.globalDefeatedEnemyIds);
          for (const e of this.enemies) {
            if (e.state === 'defeated') {
              this.globalDefeatedEnemyIds.add(e.instanceId);
            }
          }
          this.syncBastionGate();
          const afterWard = bastionProgress(this.currentIslandIndex, this.stats.level, this.globalDefeatedEnemyIds);
          if (afterWard.remaining.length < beforeWard.remaining.length) {
            this.ui.showToast(afterWard.open ? 'Both wards broken — the Bastion is open' : afterWard.remaining.length ? `Ward broken — ${afterWard.remaining.length} wardkeeper remaining` : `Wards broken — reach level ${afterWard.requiredLevel} to enter`, 3800, 'lock');
          }
          this.recordBattleQuestProgress(summary.enemyArchetype, Boolean(summary.capturedBeastName), !!summary.enemyIsMonster && !summary.enemyIsOptionalMonster);
          if (summary.enemyArchetype === 'Boss' && !summary.enemyIsMonster && !summary.capturedBeastName) this.onSovereignFelled();
          if (summary.enemyIsMonster && !summary.enemyIsOptionalMonster) {
            // the monster is the last fight of the island: felling it opens the way on (once)
            const first = this.unlockedIslandIndex <= this.currentIslandIndex;
            this.onMonsterFelled();
            if (first) {
              this.pendingBossAscension = true;
              if (this.currentIslandIndex + 1 < ISLANDS_DB.length) {
                this.unlockedIslandIndex = Math.max(this.unlockedIslandIndex, this.currentIslandIndex + 1);
              }
            }
            // nobody is carried off: the hoard in the den waits to be opened first (the way on is offered after it)
            if (first) summary.hoard = LAIR_HOARD[this.currentIslandIndex]?.name;
          }
          if (summary.enemyIsOptionalMonster) this.saveGameToStorage(true);
          for (const wName of summary.weaponsObtained) {
            this.ui.pushLootFeed(
              wName,
              summary.enemyArchetype === 'Boss' ? 'Sovereign Boss Trophy Weapon!' : 'New Weapon Added to Arsenal',
              summary.enemyArchetype === 'Boss' ? 'Mythic' : 'Rare'
            );
          }
          for (const aName of summary.armorsObtained) {
            this.ui.pushLootFeed(aName, 'New Hat / Armor Unlocked [G]', 'Rare');
          }
          for (const iName of summary.itemsObtained) {
            this.ui.pushLootFeed(iName, 'Battle Spoils', 'Uncommon');
          }
          if (summary.capturedBeastName) {
            this.ui.pushLootFeed(summary.capturedBeastName, 'Tamed Animal Companion!', 'Masterwork');
          }
          this.ui.showVictoryScreen(summary);
        },
        onDefeat: (goldLost) => {
          this.music.sting('defeat');
          this.ui.showDefeatScreen(goldLost);
        },
        onBossLine: (kind, text, island, name) => {
          if (kind === 'phase2') this.music.sting('phase2');
          this.ui.showBossLine(kind, text, island, name);
        },
        onEscaped: () => {
          TimeScale.reset();
          this.duelSystem.finishEncounter(this.enemies);
          this.ui.exitCombatUI();
          this.ui.showToast('Escaped', 1800, 'bolt');
        },
      }
    );

    this.duelSystem = new DuelInitiationSystem(
      this.stateManager,
      this.detectionSystem,
      this.player,
      this.cameraCtrl,
      this.world,
      this.sound,
      {
        onChallengeBanner: (enemy, isAmbush) => {
          this.sovereignIntro(enemy, isAmbush);
          this.ui.showChallengeSplash(enemy, isAmbush);
        },
        onRevealQuote: (enemy) => this.sovereignIntro(enemy, false, 0.2),
        onEnterCombat: (enemy, isAmbush) => this.combatManager.startDuel(enemy, isAmbush),
        onAlertStatusChanged: (txt, lvl) => this.ui.setAlertBanner(txt, lvl),
      }
    );

    this.combatManager.setCollisionResolver((pos, radius) => {
      this.world.resolveHorizontalCollision(pos, radius);
    });

    this.bindGlobalShortcuts();
    window.addEventListener('resize', () => this.onResize());
    // the score starts with the first click or key press (browsers keep audio locked until then)
    const unlockAudio = (): void => this.music.unlock();
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    try {
      if (localStorage.getItem('ci_music') === '0') this.music.setEnabled(false);
      const mv = Number(localStorage.getItem('ci_music_volume'));
      if (localStorage.getItem('ci_music_volume') !== null && Number.isFinite(mv)) this.music.setVolume(mv);
      const sv = Number(localStorage.getItem('ci_sound_volume'));
      if (localStorage.getItem('ci_sound_volume') !== null && Number.isFinite(sv)) this.sound.setVolume(sv);
      if (localStorage.getItem('ci_muted') === '1') this.sound.setMuted(true);
      if (localStorage.getItem('ci_shadows') === '0') this.setShadowsEnabled(false);
    } catch {
      /* storage unavailable */
    }
    // dev-only test hook (stripped from production builds): /?debug exposes the game to the automated screenshot harness
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('debug')) {
      (window as any).__game = this;
      (window as any).__impact = ImpactFx;
    }
    this.animate();
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x55493a, 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.38);
    this.sunLight.position.set(48, 72, 36);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
  }

  private applyIslandAtmosphere(island: IslandDefinition): void {
    // the realm's palette is its noon look; the day/night cycle bends it from there
    this.dayNight.setPalette(island.palette);
    this.dayNight.attachWorld(this.world);
    this.dayNight.snap();
  }

  /**
   * The hero's entrance into a village: a skyfall onto the road at the north gate, the camera cutting to a wide shot
   * behind them and easing in. Far from the well, with the plaza, the hall and the clock tower in view.
   */
  private arriveAtVillage(dropHeight = 12): void {
    const { x, z, yaw } = ARRIVAL_POINT;
    const y = this.world.getTerrainHeight(x, z);
    this.player.beginSkyfall(x, z, yaw, dropHeight);
    this.cameraCtrl.beginArrivalShot(this.player.position, yaw, 2.8);
    this.sound.playDodgeWhoosh();
    if (this.companions.activeRig) {
      this.companions.worldPosition.set(x + 1.8, y, z - 0.9);
      this.companions.activeRig.root.position.copy(this.companions.worldPosition);
    }
  }

  public teleportToIsland(targetIdx: number, fromBossAscension = false): void {
    if (this.evolutionFilm?.active) return;
    const clamped = Math.max(0, Math.min(ISLANDS_DB.length - 1, targetIdx));
    if (clamped > this.unlockedIslandIndex) {
      this.ui.showToast('Fell the lair monster first', 2200, 'lock');
      return;
    }

    // Record defeated/looted state from current island before leaving
    for (const e of this.enemies) {
      if (e.state === 'defeated') this.globalDefeatedEnemyIds.add(e.instanceId);
      e.dispose(this.scene);
    }
    this.enemies = [];
    for (const inter of this.world.interactables) {
      if (inter.used) this.globalUsedInteractableIds.add(inter.id);
    }

    this.currentIslandIndex = clamped;
    const island = this.world.rebuildForIsland(clamped);
    this.pointBladeGuardAtWorld();
    this.applyIslandAtmosphere(island);
    this.initQuests();
    this.spawnWorldEnemies();
    this.syncBastionGate();

    // Restore any previously used chests on this island (leave bosses/duelists fresh if revisiting unless already defeated)
    for (const inter of this.world.interactables) {
      if (this.globalUsedInteractableIds.has(inter.id)) {
        inter.used = true;
        if (inter.type === 'chest') {
          const lid = inter.meshGroup.getObjectByName('chest_lid');
          if (lid) lid.rotation.x = -0.95;
          const beacon = inter.meshGroup.getObjectByName('chest_beacon');
          if (beacon) beacon.visible = false;
          const gem = inter.meshGroup.getObjectByName('chest_gem');
          if (gem) gem.visible = false;
        } else if (inter.type === 'crate') {
          inter.meshGroup.visible = false;
        }
      }
    }
    this.world.setLairBeam(this.monstersSlain.has(clamped));

    // the hero drops in on the village road, the whole town in front of them
    this.arriveAtVillage(11);

    this.stats.fullRestore();
    this.companions.healAllCompanions();
    this.sound.playVictory();

    if (fromBossAscension) {
      this.ui.pushLootFeed(island.name.split(': ')[1] ?? island.name, island.subtitle, 'Mythic');
      this.ui.showToast(island.name.split(': ')[1] ?? island.name, 3600, 'planet');
    } else {
      this.ui.showToast(island.name.split(': ')[1] ?? island.name, 2800, 'planet');
    }

    this.saveGameToStorage(true);
  }

  private cycleWeatherPreset(): string {
    this.weatherPresetIndex = (this.weatherPresetIndex + 1) % SKY_MOODS.length;
    return this.dayNight.setMood(this.weatherPresetIndex);
  }

  /** Jump the clock to the next dawn / noon / dusk / midnight (Y key, Time button). */
  private skipTime(): string {
    const label = this.dayNight.skipToNextPhase();
    this.sound.playBuff(false);
    return label;
  }

  private onDayPhase(phase: string, night: boolean): void {
    if (!this.gameStarted) return;
    const now = performance.now();
    if (now - this.cycleToastsAt < 4000) return; // skipping the clock must not stack toasts
    let msg = '';
    if (phase === 'Dawn') msg = 'Dawn';
    else if (phase === 'Dusk') msg = 'Dusk';
    else if (phase === 'Night' && night) msg = 'Night';
    if (msg) {
      this.cycleToastsAt = now;
      this.ui.showToast(msg, 2200, msg === 'Night' ? 'clock' : 'sun');
    }
  }

  private toggleBeastMount(): void {
    if (!this.stateManager.isExplorationAllowed() || this.evolutionFilm.active) return;
    if (this.player.isMounted) {
      this.player.setMounted(false, 0);
      this.sound.playDodgeWhoosh();
      this.ui.showToast('Dismounted', 1300, 'horse');
      return;
    }
    if (!this.companions.activeCompanion) {
      this.ui.showToast('Summon a beast first', 2000, 'paw');
      return;
    }
    if (!this.companions.canMountActive()) {
      this.ui.showToast('Cannot ride this one', 2000, 'horse');
      return;
    }
    this.player.setMounted(true, this.companions.getMountSaddleHeight());
    if (this.stats.heroClass === 'boxer') this.voices.hero('boxer_mount', { force: true });
    this.sound.playMountSummon();
    this.vfx.spawnAuraRing(this.player.position, 0x2dd4bf);
    this.ui.showToast(this.companions.activeCompanion.nickname, 1500, 'horse');
  }

  private fastTravelTo(tx: number, tz: number, destName: string): void {
    const ty = this.world.getTerrainHeight(tx, tz);
    this.player.position.set(tx, ty, tz);
    this.player.rig.root.position.set(tx, ty + this.player.mountSaddleOffset, tz);
    if (this.companions.activeRig) {
      this.companions.worldPosition.set(tx + 1.4, ty, tz + 1.2);
      this.companions.activeRig.root.position.copy(this.companions.worldPosition);
    }
    this.sound.playMountSummon();
    this.vfx.spawnOverdriveBurst(this.player.position, 0x38bdf8);
    this.ui.showToast(destName, 1800, 'warp');
  }

  private initQuests(): void {
    const isl = ISLANDS_DB[this.currentIslandIndex] || ISLANDS_DB[0];
    const mult = isl.statMultiplier;
    const monster = MONSTER_BY_ISLAND[isl.index];
    // Side requests belong to their island and remain in the save when travelling away and back.
    const sideQuests = this.quests.filter(q => /^isl_\d+_side_/.test(q.id));
    this.quests = [
      ...sideQuests,
      ...(monster ? [this.monsterQuest(isl, monster)] : []),
      {
        id: `isl_${isl.index}_q_tame_beast`,
        title: 'Tame a Wild Animal Companion',
        description: 'Weaken a wild beast (Teal Cone) and capture it with an Aether-Orb.',
        targetType: 'capture_beast',
        targetKey: 'any',
        current: 0,
        required: 1,
        completed: false,
        rewardGold: Math.round(110 * mult),
        rewardXp: Math.round(85 * mult),
      },
      {
        id: `isl_${isl.index}_q_loot_caches`,
        title: `Plunder 3 Chests on ${isl.name.split(': ')[0]}`,
        description: 'Unlock glowing rarity chests across this realm.',
        targetType: 'open_chests',
        targetKey: 'chest',
        current: 0,
        required: 3,
        completed: false,
        rewardGold: Math.round(95 * mult),
        rewardXp: Math.round(75 * mult),
      },
      {
        id: `isl_${isl.index}_q_road_clear`,
        title: 'Defeat 2 Hostile Duelists',
        description: 'Win weapon duels against realm patrol wardens or marksmen.',
        targetType: 'defeat_archetype',
        targetKey: 'human',
        current: 0,
        required: 2,
        completed: false,
        rewardGold: Math.round(105 * mult),
        rewardXp: Math.round(85 * mult),
      },
      {
        id: `isl_${isl.index}_q_foundry_boss`,
        title: `Vanquish ${isl.bossOverride.name} [Sovereign]`,
        description: this.sovereignQuestText(isl),
        targetType: 'defeat_boss',
        targetKey: 'Boss',
        current: 0,
        required: 1,
        completed: false,
        rewardGold: Math.round(360 * mult),
        rewardXp: Math.round(300 * mult),
      },
    ];
    this.orderQuests();
  }

  private sovereignQuestText(isl: IslandDefinition): string {
    return `Defeat the Western and Eastern Wardkeepers, reach level 3, then enter the Northern Bastion and take ${isl.bossOverride.name}'s Lair Key.`;
  }

  /** the story is a line: the Sovereign (key) first, then the monster behind the seal, then the side tasks */
  private orderQuests(): void {
    const rank = (q: QuestObjective): number => (q.targetType === 'defeat_boss' ? 0 : q.targetType === 'defeat_monster' ? 1 : 2);
    const indexed = this.quests.map((q, i) => ({ q, i }));
    indexed.sort((a, b) => rank(a.q) - rank(b.q) || a.i - b.i);
    this.quests = indexed.map((x) => x.q);
    // saves from before the lairs: the old texts talked of an ascension at the bastion
    for (const q of this.quests) {
      const m = /^isl_(\d+)_q_(foundry_boss|monster)$/.exec(q.id);
      if (!m) continue;
      const isl = ISLANDS_DB[Number(m[1])];
      const mon = MONSTER_BY_ISLAND[Number(m[1])];
      if (!isl) continue;
      if (m[2] === 'foundry_boss') q.description = this.sovereignQuestText(isl);
      else if (mon) q.description = `Break the seal on the distant lair and fell ${mon.name}.`;
    }
  }

  private spawnWorldEnemies(): void {
    const spawns: EnemySpawnConfig[] = [
      // the land behind the village: more roaming beasts and patrols (data/backyard.ts), only where the ground is dry and gentle
      ...backyardSpawnsForIsland(this.currentIslandIndex).filter((s) => s.waypoints.every(([x, z]) => this.world.isRoamable(x, z))),
      ...HOSTILE_SPAWNS.filter((s) => s.waypoints.every(([x, z]) => this.world.isRoamable(x, z))),
      // the extra beasts: a different five on every island
      ...islandBeastSpawns(this.currentIslandIndex).filter((s) => s.waypoints.every(([x, z]) => this.world.isRoamable(x, z))),
      // === CAPTURABLE WILD FRONTIER ANIMALS (Teal Sight Cones) ===
      {
        instanceId: 'wild_wolf_meadow',
        definitionId: 'wild_timber_wolf',
        waypoints: [
          [-16, -22],
          [-22, -29],
        ],
        detectionRadius: 11.5,
      },
      {
        instanceId: 'wild_hawk_crossroads',
        definitionId: 'wild_stormhawk',
        waypoints: [
          [18, -22],
          [24, -30],
        ],
        detectionRadius: 12.0,
      },
      {
        instanceId: 'wild_lynx_canyon',
        definitionId: 'wild_cinder_lynx',
        waypoints: [
          [34, -44],
          [42, -50],
        ],
        detectionRadius: 12.0,
      },
      {
        instanceId: 'wild_stag_mistwood',
        definitionId: 'wild_aether_stag',
        waypoints: [
          [-60, -16],
          [-66, -20],
        ],
        detectionRadius: 11.5,
      },
      {
        instanceId: 'wild_bear_deepwoods',
        definitionId: 'wild_ironhide_bear',
        waypoints: [
          [-56, -44],
          [-48, -48],
        ],
        detectionRadius: 12.0,
      },

      // === HUMAN DUELISTS (Amber Sight Cones) ===
      VILLAGE_ROAD_PATROL,
      {
        instanceId: 'enemy_road_2',
        definitionId: 'highway_scavenger',
        waypoints: [
          [6, -43],
          [-5, -46],
        ],
        detectionRadius: 12.5,
        fovDegrees: 84,
      },
      {
        instanceId: 'enemy_camp_raider',
        definitionId: 'berserk_raider',
        waypoints: [
          [48, -20],
          [55, -29],
        ],
        detectionRadius: 13,
      },
      {
        instanceId: 'enemy_camp_marksman',
        definitionId: 'clockwork_marksman',
        waypoints: [
          [61, -18],
          [60, -28],
        ],
        detectionRadius: 14,
      },
      {
        instanceId: 'enemy_woods_warden',
        definitionId: 'ironclad_warden',
        waypoints: [
          [-42, -25],
          [-52, -28],
        ],
        detectionRadius: 12.5,
      },
      {
        instanceId: 'enemy_woods_ronin',
        definitionId: 'ronin_duelist',
        waypoints: [
          [-64, -28],
          [-64, -37],
        ],
        detectionRadius: 13.5,
      },
      {
        instanceId: 'enemy_mill_guard',
        definitionId: 'clockwork_marksman',
        waypoints: [
          [-48, -64],
          [-54, -73],
        ],
        detectionRadius: 13.5,
      },
      {
        instanceId: 'enemy_citadel_elite',
        definitionId: 'crimson_enforcer',
        waypoints: [
          [-5, BASTION.z + 20],
          [5, BASTION.z + 20],
        ],
        detectionRadius: 13.5,
      },
      {
        instanceId: 'enemy_boss_vane',
        definitionId: 'lord_vane_boss',
        waypoints: [
          [0, BASTION.z - 2],
          [0, BASTION.z + 1],
        ],
        detectionRadius: 15.5,
        fovDegrees: 100,
        initialYaw: 0,
      },
    ];

    for (const guardian of BASTION_GUARDIANS) spawns.push({
      instanceId: guardian.id, definitionId: guardian.definitionId,
      waypoints: [[guardian.x, guardian.z], [guardian.x + 3, guardian.z + 2]],
      detectionRadius: 13.5, fovDegrees: 110,
    });

    for (const patrol of BASTION_PATROLS) spawns.push({
      instanceId: patrol.id, definitionId: patrol.definitionId,
      waypoints: [[patrol.x, patrol.z], [patrol.x + 3, patrol.z + 1]], detectionRadius: 10.5,
    });

    const isl = ISLANDS_DB[this.currentIslandIndex] || ISLANDS_DB[0];
    const mult = isl.statMultiplier;
    const lvlAdd = isl.levelScaleOffset;

    for (const cfg of spawns) {
      const baseDef = ENEMIES_DB[cfg.definitionId];
      if (!baseDef) continue;

      const scopedCfg: EnemySpawnConfig = {
        ...cfg,
        instanceId: `isl_${isl.index}_${cfg.instanceId}`,
      };
      // a foe that was beaten stays gone: it is not even built again
      if (this.globalDefeatedEnemyIds.has(scopedCfg.instanceId)) continue;

      const scaledDef = {
        ...baseDef,
        level: baseDef.level + lvlAdd,
        attributes: {
          ...baseDef.attributes,
          maxHp: Math.round(baseDef.attributes.maxHp * mult),
          hp: Math.round(baseDef.attributes.maxHp * mult),
          attack: Math.round(baseDef.attributes.attack * mult),
          defense: Math.round(baseDef.attributes.defense * (1 + (mult - 1) * 0.65)),
          speed: baseDef.attributes.speed + Math.floor(lvlAdd * 0.6),
        },
        xpReward: Math.round(baseDef.xpReward * mult),
        goldReward: Math.round(baseDef.goldReward * mult),
      };

      const guardian = BASTION_GUARDIANS.find(g => g.id === cfg.instanceId);
      if (guardian) {
        scaledDef.name = guardian.name;
        scaledDef.title = 'Bastion Wardkeeper';
        scaledDef.challengeQuote = 'The seal will stand while a wardkeeper draws breath!';
      }
      // Customize the Island's Sovereign Boss with unique outfit, title, dialogue & Mythic/Masterwork Trophy Weapon!
      if (baseDef.isBoss) {
        const b = isl.bossOverride;
        scaledDef.name = b.name;
        scaledDef.title = b.title;
        scaledDef.weaponId = b.weaponId;
        // the key-bearer's own lines (data/bossLines.ts); the old island texts stay as the fallback
        const bl = BOSS_LINES[isl.index];
        scaledDef.challengeQuote = bl ? bl.intro[0] : b.challengeQuote;
        scaledDef.phase2Quote = bl ? bl.p2 : b.phase2Quote;
        const prof = BOSSES[Math.min(BOSSES.length - 1, isl.index)];
        scaledDef.bossIsland = isl.index;
        this.voices.warmBoss(isl.index);
        scaledDef.signatureSkillId = prof.signature;
        scaledDef.extraSkillIds = Array.from(new Set([...(baseDef.extraSkillIds ?? []), ...prof.skills, prof.signature]));
        scaledDef.visual = {
          ...baseDef.visual,
          coatColor: b.coatColor,
          trimColor: b.trimColor,
          hatType: b.hatType,
          scale: prof.look.scale ?? 1.28 + isl.index * 0.02,
          creature: prof.look.creature,
          pal: prof.look.pal,
          build: prof.look.build,
          female: prof.look.female,
          hairColor: prof.look.hair,
        };
        scaledDef.lootTable = [
          { weaponId: b.guaranteedWeaponDropId, chance: 1.0 },
          { armorId: 'vane_crown_helm', chance: 1.0 },
          { itemId: 'master_snare', chance: 1.0 },
          { itemId: 'aether_shard', chance: 1.0 },
          // the Sovereign carries the key to the lair of the island's monster
          { itemId: keyItemId(isl.index), chance: 1.0 },
        ];
      }

      const ctrl = new EnemyAIController(this.scene, this.world, scaledDef, scopedCfg);
      if (ctrl.humanRig && !scaledDef.isBoss) ctrl.onShout = (k) => this.foeShout(ctrl, k);
      else if (ctrl.animalRig && !ctrl.isMonster) ctrl.onShout = kind => {
        const distance = Math.hypot(ctrl.position.x-this.player.position.x, ctrl.position.z-this.player.position.z);
        if (distance < 45) this.sound.playCreatureCall(ctrl.animalRig?.audioKind, (1-distance/45) * (kind==='spot'?.9:.55));
      };
      if (scaledDef.isBoss && scaledDef.bossIsland !== undefined) {
        // a Sovereign's cry carries (the reveal cinematic cues it)
        ctrl.onRoar = (p, loud) => {
          const d = Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z);
          if (d > 90) return;
          this.sound.playBossRoar(ctrl.voiceKey, (1 - d / 90) * Math.min(1, loud));
          this.cameraCtrl.triggerShake(0.05 + 0.12 * (1 - d / 90) * loud, 0.4);
        };
      }
      this.enemies.push(ctrl);
    }

    // These encounters are saved by their island-scoped instance ID, not the story monster flags.
    for (const boss of frontierBossesForIsland(isl.index)) {
      const instanceId = `isl_${isl.index}_frontier_boss_${boss.id}`;
      if (this.globalDefeatedEnemyIds.has(instanceId)) continue;
      const base = monsterEnemyDef(boss.base);
      const def: EnemyDefinition = { ...base, optionalMonster: true, level: base.level + lvlAdd,
        attributes: { ...base.attributes, maxHp: Math.round(base.attributes.maxHp * mult), hp: Math.round(base.attributes.maxHp * mult), attack: Math.round(base.attributes.attack * mult), defense: Math.round(base.attributes.defense * (1 + (mult - 1) * .65)), speed: base.attributes.speed + Math.floor(lvlAdd * .6) },
        xpReward: Math.round(base.xpReward * mult), goldReward: Math.round(base.goldReward * mult) };
      const [x,z] = boss.position;
      const ctrl = new EnemyAIController(this.scene, this.world, def, { instanceId, definitionId: base.id,
        waypoints: [[x,z]], detectionRadius: 24, fovDegrees: 130, reactionTime: .85 });
      this.wireMonster(ctrl);
      this.enemies.push(ctrl);
    }

    // the island's monster: a colossal beast that stalks the edge of the town while the citizens beg for help
    const mon = MONSTER_BY_ISLAND[isl.index];
    if (mon && !this.monstersSlain.has(isl.index)) {
      const base = monsterEnemyDef(mon);
      const def: EnemyDefinition = {
        ...base,
        level: base.level + lvlAdd,
        attributes: {
          ...base.attributes,
          maxHp: Math.round(base.attributes.maxHp * mult),
          hp: Math.round(base.attributes.maxHp * mult),
          attack: Math.round(base.attributes.attack * mult),
          defense: Math.round(base.attributes.defense * (1 + (mult - 1) * 0.65)),
          speed: base.attributes.speed + Math.floor(lvlAdd * 0.6),
        },
        xpReward: Math.round(base.xpReward * mult),
        goldReward: Math.round(base.goldReward * mult),
      };
      const ctrl = new EnemyAIController(this.scene, this.world, def, {
        instanceId: `isl_${isl.index}_monster_${mon.id}`,
        definitionId: base.id,
        // the lair marks are nudged clear of rocks, trees and walls
        waypoints: mon.lair.map(([x, z]): [number, number] => {
          const v = new THREE.Vector3(x, 0, z);
          this.world.resolveHorizontalCollision(v, 2.2);
          return [v.x, v.z];
        }),
        detectionRadius: 26,
        fovDegrees: 130,
        reactionTime: 0.85,
        initialYaw: Math.atan2(-mon.den.at[0], 8 - mon.den.at[1]),
      });
      this.wireMonster(ctrl);
      if (!this.isLairOpen(isl.index)) {
        // asleep at the heart of its den, behind the seal, until the key is turned
        const [dx, dz] = mon.den.at;
        const a0 = Math.atan2(8 - dz, -dx);
        ctrl.dormant = true;
        ctrl.parkAt(dx, dz, Math.atan2(-Math.cos(a0), -Math.sin(a0)));
      }
      this.enemies.push(ctrl);
    }
  }

  /** has the lair of this island been opened (the seal broken, or the island is already behind us in an older save)? */
  private isLairOpen(idx: number): boolean {
    return this.lairsOpened.has(idx) || this.unlockedIslandIndex > idx;
  }

  /** the island's monster while it lives (null on islands without one, or once it is felled) */
  private liveMonster(): EnemyAIController | null {
    for (const e of this.enemies) if (e.isMonster && !e.def.optionalMonster && e.state !== 'defeated') return e;
    return null;
  }

  /** footfalls shake the ground, roars shake the camera and send the townsfolk shouting */
  private wireMonster(ctrl: EnemyAIController): void {
    const info = ctrl.def.optionalMonster ? undefined : MONSTER_BY_ISLAND[this.currentIslandIndex];
    ctrl.onStep = (p, k) => {
      const d = Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z);
      if (d > 70) return;
      const near = 1 - d / 70;
      this.vfx.spawnFootstepDust(p, true);
      this.sound.playMonsterStep(0.2 + 0.8 * near * k, ctrl.voiceKey);
      // the bigger it is, the harder the ground thumps
      const heft = Math.min(1.4, Math.max(0.5, ctrl.cineHeight / 4.5));
      if (this.stateManager.isExplorationAllowed()) this.cameraCtrl.triggerShake((0.015 + 0.1 * near * k) * heft, 0.16);
    };
    ctrl.onRoar = (p, loud) => {
      const d = Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z);
      if (d > 110) return;
      const near = 1 - d / 110;
      this.sound.playMonsterRoar(0.35 + 0.65 * near * loud, ctrl.voiceKey);
      this.cameraCtrl.triggerShake(0.04 + 0.22 * near * loud, 0.55);
      const now = performance.now();
      if (info && now - this.lastShoutAt > 9000 && d < 75 && this.stateManager.isExplorationAllowed()) {
        this.lastShoutAt = now;
        this.world.npcShout(this.player.position, info.shout);
      }
    };
  }

  /**
   * Beaten foes leave the world for good, once the fight is over and the victory screen has gone: the model is taken out of the
   * scene, its meshes are freed, and it drops out of every list (the minimap, the detection scans, the far-hide loop). The save
   * remembers the id, so it stays gone after loading and when coming back to the island.
   */
  private reapDefeated(): void {
    const gs = this.stateManager.state;
    if (gs !== GameState.Exploration && gs !== GameState.EnemyDetected && gs !== GameState.EnemyApproaching) return;
    const busy = this.duelSystem.activeCombatEnemy;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state !== 'defeated' || e === busy) continue;
      if (!e.instanceId.startsWith('colosseum_')) this.globalDefeatedEnemyIds.add(e.instanceId);
      e.dispose(this.scene);
      this.enemies.splice(i, 1);
    }
  }

  /** the monster is down: the citizens are saved, cheer, and the quest is ticked */
  private onMonsterFelled(): void {
    this.pendingRoar = 'monster';
    this.monstersSlain.add(this.currentIslandIndex);
    this.lairsOpened.add(this.currentIslandIndex);
    this.world.setNpcThreat(null);
    this.world.cheerNpcs();
    this.world.setLairBeam(true);
    this.ui.showToast('Town saved!', 3800, 'heart');
    this.saveGameToStorage(true);
  }

  /** the Sovereign is down: his key is in the pack (the victory screen shows it) */
  private onSovereignFelled(): void {
    if (!this.isLairOpen(this.currentIslandIndex) && this.liveMonster()) this.pendingRoar = 'sovereign';
    const k = LAIR_KEY_BY_ISLAND[this.currentIslandIndex];
    if (k) this.ui.pushLootFeed(k.name, 'Lair Key', 'Legendary');
    this.saveGameToStorage(true);
  }

  private monsterQuest(isl: IslandDefinition, mon: MonsterDef): QuestObjective {
    const mult = isl.statMultiplier;
    const done = this.monstersSlain.has(isl.index);
    return {
      id: `isl_${isl.index}_q_monster`,
      title: `Drive off ${mon.name}`,
      description: `Break the seal on the distant lair and fell ${mon.name}.`,
      targetType: 'defeat_monster',
      targetKey: 'monster',
      current: done ? 1 : 0,
      required: 1,
      completed: done,
      rewardGold: Math.round(260 * mult),
      rewardXp: Math.round(220 * mult),
    };
  }

  /** saves from before the monsters existed get the quest of the current island */
  /**
   * The pause / settings panel's switches. Everything here is applied at once and remembered for the next session.
   */
  private applySettings(patch: Partial<GameSettings>): void {
    const store = (k: string, v: string): void => {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* storage unavailable */
      }
    };
    if (patch.sound !== undefined) {
      this.sound.setVolume(patch.sound);
      store('ci_sound_volume', String(this.sound.getVolume()));
    }
    if (patch.muted !== undefined) {
      this.sound.setMuted(patch.muted);
      store('ci_muted', patch.muted ? '1' : '0');
    }
    if (patch.music !== undefined) {
      this.music.setVolume(patch.music);
      store('ci_music_volume', String(this.music.getVolume()));
    }
    if (patch.musicOn !== undefined) {
      this.music.setEnabled(patch.musicOn);
      store('ci_music', patch.musicOn ? '1' : '0');
    }
    if (patch.shadows !== undefined) {
      this.setShadowsEnabled(patch.shadows);
      store('ci_shadows', patch.shadows ? '1' : '0');
    }
    if (patch.impact !== undefined) {
      ImpactFx.enabled = patch.impact;
      store('ci_impact_frames', patch.impact ? '1' : '0');
    }
  }

  /** Turning the shadows off and on again needs every lit material rebuilt, so the game asks the shaders to recompile once. */
  private setShadowsEnabled(on: boolean): void {
    if (this.renderer.shadowMap.enabled === on) return;
    this.renderer.shadowMap.enabled = on;
    this.sunLight.castShadow = on;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else m.needsUpdate = true;
    });
  }

  private ensureMonsterQuest(): void {
    const isl = ISLANDS_DB[this.currentIslandIndex];
    const mon = MONSTER_BY_ISLAND[this.currentIslandIndex];
    if (!isl || !mon || this.quests.some((q) => q.targetType === 'defeat_monster')) return;
    this.quests.unshift(this.monsterQuest(isl, mon));
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.gameStarted) return;
      if (this.arrivalFilm.active) {
        if (e.code === 'Escape') { e.preventDefault(); this.arrivalFilm.skip(); }
        return;
      }

      if (this.aftermathFilm.active) {
        if (e.code === 'Escape') { e.preventDefault(); this.aftermathFilm.skip(); }
        return;
      }

      if (this.ui.isMapOpen()) {
        if (e.code === 'Escape') { e.preventDefault(); this.ui.closeMap(); }
        return;
      }

      if (this.fishing) {
        if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); this.cancelFishing(true); this.ui.showToast('Fishing cancelled', 1200, 'fish'); }
        return;
      }

      if (e.code === 'Escape') {
        // Esc toggles the pause / settings panel; with another panel open it closes that one first
        if (this.ui.isPauseOpen()) {
          this.ui.closePauseModal();
          return;
        }
        if (this.ui.isModalOpen()) {
          this.ui.closeMenuModal();
          return;
        }
        if (!this.stateManager.isExplorationAllowed()) return;
        this.ui.openPauseModal();
        return;
      }

      if (!this.stateManager.isExplorationAllowed()) return;

      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        if (this.ui.isModalOpen()) this.ui.closeMenuModal();
        else this.ui.openMenuModal('weapons');
      } else if (e.code === 'KeyK') {
        e.preventDefault();
        if (this.ui.isModalOpen()) this.ui.closeMenuModal();
        else this.ui.openMenuModal('skills');
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        if (this.ui.isModalOpen()) this.ui.closeMenuModal();
        else this.ui.openMenuModal('wardrobe');
      } else if (e.code === 'KeyU') {
        e.preventDefault();
        if (this.ui.isModalOpen()) this.ui.closeMenuModal();
        else this.ui.openMenuModal('enchant');
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        if (this.ui.isModalOpen()) this.ui.closeMenuModal();
        else this.ui.openMenuModal('realms');
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        if (this.ui.isModalOpen()) this.ui.closeMenuModal();
        else this.ui.openMenuModal('companions');
      } else if (e.code === 'KeyM' && !this.ui.isModalOpen()) {
        this.toggleBeastMount();
      } else if (e.code === 'KeyT' && !this.ui.isModalOpen()) {
        const label = this.cycleWeatherPreset();
        this.ui.showToast(label, 1600, 'sun');
      } else if (e.code === 'KeyY' && !this.ui.isModalOpen() && this.gameStarted) {
        const label = this.skipTime();
        this.ui.showToast(`${label} ${this.dayNight.clockText}`, 1600, 'clock');
      } else if (e.code === 'KeyH' && !this.ui.isModalOpen()) {
        this.petCompanion();
      } else if (e.code === 'KeyF' && !this.ui.isModalOpen()) {
        const ambushTarget = this.duelSystem.findStealthAmbushTarget(this.enemies);
        if (ambushTarget) {
          this.duelSystem.triggerStealthAmbush(ambushTarget, this.enemies);
        } else {
          this.ui.showToast('Sneak up on a foe', 1800, 'sword');
        }
      } else if (e.code === 'KeyR' && !this.ui.isModalOpen()) {
        const nextW = this.weapons.quickSwapCategory();
        this.ui.showToast(nextW.name, 1500, 'swap');
      } else if (e.code === 'KeyE' && !this.ui.isModalOpen()) {
        this.triggerInteraction();
      } else if (e.code === 'F5') {
        e.preventDefault();
        this.saveGameToStorage();
      }
    });
  }

  /** a humanoid foe calls out when it notices the hero / locks on (one recording per kind; not too often, not from far away) */
  private foeShout(e: EnemyAIController, kind: 'notice' | 'spot'): void {
    const now = performance.now();
    if (now - (this.shoutAt.get(e) ?? -1e9) < (kind === 'notice' ? 7000 : 12000)) return;
    if (Math.hypot(e.position.x - this.player.position.x, e.position.z - this.player.position.z) > 26) return;
    this.shoutAt.set(e, now);
    const v = foeVoice(e.def.id, e.def.visual.female, e.instanceId);
    this.voices.foe(v.tag, kind, { rate: v.rate });
  }

  /** the Sovereign opens the duel: one of its two takes (the other one on a rematch), typed on the card and spoken */
  private sovereignIntro(enemy: EnemyAIController, isAmbush: boolean, delay = 0.9): void {
    const d = enemy.def;
    if (!d.isBoss || d.bossIsland === undefined) return;
    const bl = BOSS_LINES[d.bossIsland];
    if (!bl) return;
    const prev = this.bossIntroTake.get(d.bossIsland);
    const take = prev === undefined ? (Math.random() < 0.5 ? 0 : 1) : 1 - prev;
    this.bossIntroTake.set(d.bossIsland, take);
    d.challengeQuote = bl.intro[take];
    if (!isAmbush) this.voices.boss(d.bossIsland, d.challengeQuote, delay);
  }

  /** conversation with a townsperson (portrait, typed lines, choices). Services open from the choices. */
  private startDialogue(obj: InteractableObject): void {
    const n = obj.npc;
    if (!n) return;
    const idx = this.currentIslandIndex;
    const isl = ISLANDS_DB[idx] ?? ISLANDS_DB[0];
    const next = ISLANDS_DB[idx + 1];
    const key = `${idx}:${obj.id}`;
    const first = !this.metNpcs.has(key);
    this.metNpcs.add(key);
    const visit = this.npcVisits.get(key) ?? 0;
    this.npcVisits.set(key, visit + 1);
    const slain = this.monstersSlain.has(idx);
    const thanked = this.npcThanked.has(key);
    if (slain && !thanked) this.npcThanked.add(key);
    let script = buildNpcDialogue(n.role, n.person, {
      visit,
      night: this.dayNight.isNight,
      cls: this.stats.heroClass,
      thanked,
      islandIdx: idx,
      boss: isl.bossOverride.name,
      bossDown: this.unlockedIslandIndex > idx,
      nextIsland: next ? next.name.split(': ')[1] : undefined,
      firstMeet: first,
      canGift: n.role === 'beastmaster' && !this.beastmasterStarterClaimed && this.companions.roster.length === 0,
      hero: this.stats.name,
      sealed: !this.isLairOpen(idx),
      hasKey: this.inventory.getCount(keyItemId(idx)) > 0,
      monster: MONSTER_BY_ISLAND[idx]
        ? {
            name: MONSTER_BY_ISLAND[idx].name,
            short: MONSTER_BY_ISLAND[idx].short,
            alive: this.liveMonster() !== null,
            slain: this.monstersSlain.has(idx),
            cry: MONSTER_BY_ISLAND[idx].cry,
            tip: MONSTER_BY_ISLAND[idx].tip,
            thanks: MONSTER_BY_ISLAND[idx].thanks,
          }
        : undefined,
    });
    if (obj.id === 'npc_fisher') script = fisherDialogue(this.inventory.getCount('fishing_rod') > 0);
    const sideQuest = this.sideQuestFor(obj.id);
    if (sideQuest) {
      const existing = this.quests.find(q => q.id === sideQuest.id);
      const say = existing
        ? existing.completed ? 'You did it! The whole town is grateful.' : `Thank you for helping. Progress: ${existing.current} of ${existing.required}.`
        : `${sideQuest.description} Will you help? Reward: ${sideQuest.rewardGold} coins and ${sideQuest.rewardXp} experience.`;
      const opts = existing ? [{ label: 'Goodbye', icon: 'close', act: 'end' as const }] : [
        { label: 'Accept', icon: 'scroll', act: 'accept_side_quest' as const, goto: 'accepted' },
        { label: 'Not now', icon: 'close', act: 'end' as const },
      ];
      script = { start: 'root', nodes: { root: { say, opts }, accepted: { say: 'Thank you! I have added the request to your journal.', opts: [{ label: 'Goodbye', icon: 'close', act: 'end' }] } } } satisfies DlgScript;
    }
    const portrait = npcPortrait(`${idx}:${obj.id}`, n.person.look, n.meta, idx);
    this.ui.openDialogue(
      {
        name: n.person.name,
        title: n.person.title,
        portrait,
        voice: n.meta.voice,
        role: n.role,
        accent: `#${new THREE.Color(n.person.look.trim).getHexString()}`,
      },
      script,
      {
        onAct: (act) => {
          if (act === 'fishing_rod' && obj.id === 'npc_fisher') {
            this.grantFishingRod();
          } else if (act === 'accept_side_quest' && sideQuest && !this.quests.some(q => q.id === sideQuest.id)) {
            this.quests.push(sideQuest);
            const saved = this.saveGameToStorage(true);
            this.ui.showToast(saved ? 'Side quest accepted' : 'Quest accepted, but saving failed', saved ? 1800 : 3500, 'scroll');
          } else this.onDialogueAct(act);
        },
        onNode: (node) => {
          if (node.emote === 'wave') n.actor.wave();
          else if (node.emote === 'talk') n.actor.speak();
        },
      }
    );
  }

  private sideQuestFor(id: string): QuestObjective | null {
    const island = ISLANDS_DB[this.currentIslandIndex] ?? ISLANDS_DB[0];
    const scout = id === 'npc_quest_scout';
    if (!scout && id !== 'npc_quest_quartermaster') return null;
    return {
      id: `isl_${island.index}_side_${scout ? 'scout' : 'supplies'}`,
      title: scout ? 'Safer Roads' : 'Lost Supplies',
      description: scout ? 'Defeat two hostile duelists threatening the town roads.' : 'Open two chests to recover supplies for the town.',
      targetType: scout ? 'defeat_archetype' : 'open_chests',
      targetKey: scout ? 'human' : 'chest', current: 0, required: 2, completed: false,
      rewardGold: Math.round(130 * island.statMultiplier), rewardXp: Math.round(100 * island.statMultiplier),
    };
  }

  private grantFishingRod(): void {
    if (this.inventory.getCount('fishing_rod') > 0) return;
    this.inventory.addItem('fishing_rod');
    const saved = this.saveGameToStorage(true);
    this.ui.pushLootFeed('Reedwater Fishing Rod', 'Gift from Mara the Fisher', 'Common');
    if (!saved) this.ui.showToast('Rod received, but saving failed', 3500, 'lock');
    this.sound.playBuff(true);
  }

  private onDialogueAct(act: DlgAct): void {
    if (act === 'heal') {
      this.stats.fullRestore();
      this.companions.healAllCompanions();
      this.sound.playBuff(true);
      this.vfx.spawnAuraRing(this.player.position, 0x4ade80);
      this.ui.showToast('Healed', 1600, 'heart');
    } else if (act === 'forge') {
      this.ui.openMenuModal('forge');
    } else if (act === 'shop') {
      this.ui.openMenuModal('shop');
    } else if (act === 'beasts') {
      this.companions.healAllCompanions();
      this.ui.openMenuModal('companions');
    } else if (act === 'gift') {
      if (!this.beastmasterStarterClaimed) {
        this.beastmasterStarterClaimed = true;
        this.inventory.addItem('silver_snare', 2);
        this.sound.playBuff(true);
        this.ui.pushLootFeed('Silver Resonance Orb x2', 'Gift from the Beastmaster', 'Rare');
      }
    }
  }

  private triggerInteraction(): void {
    const obj = this.nearestInteractable;
    if (!obj || this.aftermathFilm.active || this.unseal.active || this.legendFilm.active || this.evolutionFilm.active) return;

    // Smoothly turn the 3D Player Character to face the interacted object!
    const dx = obj.position.x - this.player.position.x;
    const dz = obj.position.z - this.player.position.z;
    if (Math.hypot(dx, dz) > 0.15) {
      this.player.facingYaw = Math.atan2(dx, dz);
      this.player.rig.root.rotation.y = this.player.facingYaw;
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

    if (obj.npc) {
      this.startDialogue(obj);
    } else if (obj.type === 'waygate') {
      this.player.rig.playActionAnimation('cast', 0.65);
      this.world.playInteractableAnimation(obj);
      this.sound.playMountSummon();
      this.vfx.spawnAuraRing(obj.position, 0x38bdf8);
      this.ui.openMenuModal('waygates');
    } else if (obj.type === 'astral_nexus') {
      this.player.rig.playActionAnimation('overdrive', 0.65);
      this.world.playInteractableAnimation(obj);
      this.sound.playMountSummon();
      this.vfx.spawnOverdriveBurst(obj.position, 0xe879f9);
      this.ui.openMenuModal('realms');
    } else if (obj.type === 'colosseum_gauntlet') {
      this.startColosseumGauntlet();
    } else if (obj.type === 'aether_ring_trial') {
      this.startAetherRingTrial();
    } else if (obj.type === 'lair_gate') {
      this.useLairGate(obj);
    } else if (obj.type === 'moon_pond') {
      this.feedMoonPond(obj);
    } else if (obj.type === 'fishing_spot') {
      this.fishAtDock(obj);
    } else if (obj.type === 'chest' && obj.lair !== undefined && !obj.used) {
      this.openLairHoard(obj);
    } else if (obj.type === 'shrine' || obj.type === 'campfire') {
      this.player.rig.playActionAnimation(obj.type === 'campfire' ? 'forage' : 'cast', 0.68);
      this.world.playInteractableAnimation(obj);
      this.sound.playVictory();
      this.stats.fullRestore();
      this.companions.healAllCompanions();
      this.vfx.spawnAuraRing(this.player.position, 0x4ade80);
      if (obj.type === 'campfire') {
        this.saveGameToStorage(true);
        this.ui.showToast('Rested', 2200, 'heart');
      } else {
        this.ui.showToast('Restored', 2000, 'heart');
      }
    } else if (obj.type === 'lore_obelisk' && !obj.used) {
      obj.used = true;
      this.player.rig.playActionAnimation('cast', 0.62);
      this.world.playInteractableAnimation(obj);
      this.sound.playBuff(true);
      this.vfx.spawnAuraRing(obj.position, 0x38bdf8);
      ExperienceManager.awardXp(this.stats, 30);
      this.ui.pushLootFeed('+30 Exploration XP', obj.name, 'Uncommon');
      this.ui.showToast(obj.loreText || 'Deciphered ancient frontier waystone!', 5500);
    } else if (
      (obj.type === 'chest' ||
        obj.type === 'crate' ||
        obj.type === 'aether_vein' ||
        obj.type === 'herb_patch') &&
      !obj.used
    ) {
      obj.used = true;
      const rarity = obj.rarity || 'Common';
      this.sound.playVictory();

      // Play synchronized 3D Player Character Animation + 3D World Prop Opening/Shattering/Foraging Animation!
      this.world.playInteractableAnimation(obj);
      if (obj.type === 'chest') {
        this.player.rig.playActionAnimation('interact', 0.85);
        this.incrementQuest('open_chests', 'chest');
      } else if (obj.type === 'crate' || obj.type === 'aether_vein') {
        this.player.rig.playActionAnimation('mine', 0.56);
        this.vfx.spawnImpactSparks(obj.position, true);
      } else {
        this.player.rig.playActionAnimation('forage', 0.52);
      }

      this.vfx.spawnLootFountain(obj.position, rarityColors[rarity]);

      const rewardsSummary: string[] = [];
      if (obj.lootGold) {
        this.inventory.addGold(obj.lootGold);
        rewardsSummary.push(`+${obj.lootGold} Crowns`);
      }
      if (obj.lootItemId && ITEMS_DB[obj.lootItemId]) {
        const qty = obj.lootItemQty || 1;
        const it = ITEMS_DB[obj.lootItemId];
        this.inventory.addItem(it.id, qty);
        const label = qty > 1 ? `${it.name} x${qty}` : it.name;
        rewardsSummary.push(label);
        this.ui.pushLootFeed(label, obj.name, it.rarity || rarity);
      }
      if (obj.lootSecondaryItemId && ITEMS_DB[obj.lootSecondaryItemId]) {
        const it2 = ITEMS_DB[obj.lootSecondaryItemId];
        this.inventory.addItem(it2.id, 1);
        rewardsSummary.push(it2.name);
        this.ui.pushLootFeed(it2.name, obj.name, it2.rarity || 'Uncommon');
      }
      if (obj.lootWeaponId) {
        // Dynamic Rarity Roll! Chests on higher islands or lucky rolls can drop +1 or +2 Rarity Tiers higher!
        const baseW = WEAPONS_DB[obj.lootWeaponId];
        let rolledRarity: LootRarity | undefined = baseW?.rarity;
        if (baseW) {
          const baseIdx = RARITY_ORDER.indexOf(baseW.rarity);
          const luckRoll = Math.random() + this.currentIslandIndex * 0.04;
          const bonusTiers = luckRoll > 0.92 ? 2 : luckRoll > 0.68 ? 1 : 0;
          rolledRarity = RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, baseIdx + bonusTiers)];
        }

        const wRes = this.weapons.addWeapon(obj.lootWeaponId, 0, rolledRarity);
        if (wRes.added) {
          rewardsSummary.push(`[${wRes.weapon.rarity}] ${wRes.weapon.name}`);
          this.ui.pushLootFeed(
            wRes.weapon.name,
            `${wRes.weapon.rarity} Weapon Unlocked!`,
            wRes.weapon.rarity
          );
        } else if (wRes.upgradedRarity) {
          rewardsSummary.push(`RARITY UPGRADED: ${wRes.weapon.name} -> ${wRes.weapon.rarity}!`);
          this.ui.pushLootFeed(
            `${wRes.weapon.name} [${wRes.weapon.rarity}]`,
            'Weapon Rarity Promoted!',
            wRes.weapon.rarity
          );
        } else {
          this.inventory.addGold(wRes.duplicateGold);
          rewardsSummary.push(`+${wRes.duplicateGold}c Salvage`);
        }
      }
      if (obj.lootArmorId) {
        const aRes = this.equipment.addGear(obj.lootArmorId);
        if (aRes.added) {
          // Automatically equip newly looted Hat or Armor onto the 3D character!
          if (aRes.item.slot === 'head') {
            this.equipment.equipHatByIndex(this.equipment.hats.length - 1);
          } else {
            this.equipment.equipArmorByIndex(this.equipment.armors.length - 1);
          }
          rewardsSummary.push(`${aRes.item.slot === 'head' ? 'HAT' : 'ARMOR'}: ${aRes.item.name}`);
          this.ui.pushLootFeed(
            aRes.item.name,
            `Equipped on 3D Character! [G]`,
            aRes.item.rarity
          );
        } else {
          this.inventory.addGold(aRes.duplicateGold);
          rewardsSummary.push(`+${aRes.duplicateGold}c Salvage`);
        }
      }

      if (obj.type === 'chest') {
        this.ui.showChestShowcaseBanner(obj.name, rarity, rewardsSummary);
      } else {
        this.ui.showChestShowcaseBanner(obj.name, rarity, rewardsSummary);
      }
      this.saveGameToStorage(true);
    }
  }

  /** the seal on the monster's den: it takes this island's key */
  private useLairGate(obj: InteractableObject): void {
    const idx = obj.lair ?? this.currentIslandIndex;
    const gate = this.world.lairGate;
    const def = LAIR_KEY_BY_ISLAND[idx];
    if (!gate || !gate.sealed || !def) return;
    if (this.inventory.getCount(def.id) <= 0) {
      this.ui.showToast(def.name, 2200, 'lock');
      this.sound.playUi('deny');
      this.cameraCtrl.triggerShake(0.06, 0.18);
      return;
    }
    if (this.player.isMounted) this.player.setMounted(false, 0);
    this.inventory.removeItem(def.id, 1);
    this.lairsOpened.add(idx);
    obj.used = true;
    this.ui.setInteractionPrompt(null);
    this.unsealSkip = false;
    this.voices.hero('unseal', { force: true });
    this.music.sting('omen');
    this.unseal.start0(gate, this.player, this.liveMonster(), {
      ground: (x, z) => this.world.getTerrainHeight(x, z),
      done: () => {
        this.saveGameToStorage(true);
      },
    });
  }

  /** the hoard behind the monster: a mythic weapon, a helm and a plate, a lair rune, shards and crowns */
  private openLairHoard(obj: InteractableObject): void {
    const idx = obj.lair ?? this.currentIslandIndex;
    const h = LAIR_HOARD[idx];
    if (!h) return;
    if (this.liveMonster() && !this.monstersSlain.has(idx)) {
      this.ui.showToast('Guarded', 1800, 'fang');
      this.sound.playUi('deny');
      return;
    }
    obj.used = true;
    this.sound.playVictory();
    this.voices.hero('chest', { force: true, delay: 0.5 });
    this.world.playInteractableAnimation(obj);
    this.player.rig.playActionAnimation('interact', 0.85);
    this.incrementQuest('open_chests', 'chest');
    this.world.setLairBeam(false);
    const col = LAIR_KEY_BY_ISLAND[idx]?.glow ?? 0xe879f9;
    this.vfx.spawnLootFountain(obj.position, 0xe879f9);
    this.vfx.spawnLootFountain(obj.position, col);
    this.vfx.spawnAuraRing(obj.position, col);
    this.vfx.spawnOverdriveBurst(obj.position, col);
    this.cameraCtrl.triggerShake(0.2, 0.5);

    const gold = Math.round(h.gold * (0.85 + this.currentIslandIndex * 0.03));
    this.inventory.addGold(gold);
    this.inventory.addItem('aether_shard', h.shards);
    this.inventory.addItem('astral_core', 1);
    // a Mythic of the hero's own weapon family (the island's own when the class can wield it)
    const hoardW = hoardWeaponFor(this.weapons.cls, idx, LAIR_HOARD.map((x) => x.weaponId));
    const wRes = this.weapons.addWeapon(hoardW, 0, idx === 9 ? 'Ascendant' : 'Mythic');
    if (!wRes.added && !wRes.upgradedRarity) this.inventory.addGold(wRes.duplicateGold);
    // the weapon comes with its island's rune already burning in it
    const wi = this.weapons.weapons.findIndex((w) => w.id === hoardW);
    if (wi >= 0) this.weapons.imbueEnchantment(wi, h.runeId);
    for (const id of [h.headId, h.bodyId]) {
      const aRes = this.equipment.addGear(id);
      if (aRes.added) {
        if (aRes.item.slot === 'head') this.equipment.equipHatByIndex(this.equipment.hats.length - 1);
        else this.equipment.equipArmorByIndex(this.equipment.armors.length - 1);
      } else this.inventory.addGold(aRes.duplicateGold);
    }
    this.knownRunes.add(h.runeId);
    this.ui.showLairHoard(h.name, col, [
      { kind: 'weapon', id: hoardW },
      { kind: 'item', id: 'astral_core', qty: 1 },
      { kind: 'armor', id: h.headId },
      { kind: 'armor', id: h.bodyId },
      { kind: 'rune', id: h.runeId },
      { kind: 'item', id: 'aether_shard', qty: h.shards },
      { kind: 'gold', id: 'crowns', qty: gold },
      // the last thing in the hoard is not an item: a Legend's relic (the film plays when the popup is put away)
      ...(LEGEND_BY_ISLAND_HOARD[idx] && !this.companions.owns(LEGEND_BY_ISLAND_HOARD[idx]) ? [{ kind: 'beast' as const, id: LEGEND_BY_ISLAND_HOARD[idx] }] : []),
    ], () => {
      // the last thing in the hoard is not an item: the film plays, then the way on is offered
      if (!this.awardLegend(LEGEND_BY_ISLAND_HOARD[idx], { spot: obj.position, then: () => this.offerAscent(idx) })) this.offerAscent(idx);
    });
    this.ui.pushLootFeed(ENCHANTMENTS_DB[h.runeId]?.name ?? 'Rune', 'Lair Rune [U]', ENCHANTMENTS_DB[h.runeId]?.rarity ?? 'Mythic');
    const legend = LEGEND_BY_ISLAND_HOARD[idx];
    if (legend && !this.companions.owns(legend)) this.reserveLegend(legend);
    this.saveGameToStorage(true);
  }

  /** a Legend is put on the roster the moment its deed is done (a save made during the film keeps it); the film brings it out */
  private reserveLegend(id: string): void {
    const def = COMPANIONS_DB[id];
    if (!def || this.companions.owns(id)) return;
    this.companions.addCapturedCompanion(id, Math.max(8, Math.min(60, this.stats.level)), this.player.position, false);
  }

  /** a beast is ready to become its next form: pay the shards, grow, and play the film */
  private beginEvolution(idx: number): void {
    if (this.evolutionFilm.active || this.legendFilm.active || this.unseal.active) return;
    if (!this.stateManager.isExplorationAllowed() || !this.gameStarted) return;
    const status = this.companions.evolutionStatus(idx, this.inventory.getCount('aether_shard'));
    const next = status?.next;
    if (!status || !next) {
      this.ui.showToast('Final form', 1600, 'star');
      this.sound.playUi('deny');
      return;
    }
    if (!status.ready) {
      const miss = !status.levelMet ? `Level ${next.level}` : !status.bondMet ? `Bond ${next.bond}%` : `${next.shards} Aether Shards`;
      this.ui.showToast(miss, 1900, 'lock');
      this.sound.playUi('deny');
      return;
    }
    // the one that evolves is the one standing beside the hero
    if (this.player.isMounted) this.player.setMounted(false, 0);
    if (this.companions.getActiveIndex() !== idx) this.companions.setActiveCompanion(idx, this.player.position);
    const rig = this.companions.activeRig;
    if (!rig) return;
    this.inventory.removeItem('aether_shard', next.shards);
    const res = this.companions.evolve(idx);
    if (!res) return;
    const stage = res.comp.stage ?? 1;
    this.ui.closeMenuModal();
    this.ui.setInteractionPrompt(null);
    this.evolutionSkip = false;
    this.voices.hero('tame', { force: true, delay: 6.4 });
    // the film plays on its own dark stage: the world steps out of the picture for its length, so no stall, lamp post or
    // townsperson can ever crowd the lens
    const stageY = this.world.getTerrainHeight(this.companions.worldPosition.x, this.companions.worldPosition.z);
    this.setEvolutionStage(true);
    this.music.sting('evolution');
    this.evolutionFilm.start({
      from: res.from,
      to: res.to,
      stage,
      rig,
      pos: this.companions.worldPosition.clone(),
      yaw: this.companions.facingYaw,
      hero: this.player,
      hooks: {
        ground: () => stageY,
        done: (newRig, pos, yaw) => {
          this.companions.activateWithRig(idx, newRig, pos, yaw);
          this.ui.pushLootFeed(res.to.name, `Evolved · ${EVOLUTION_STAGE_NAMES[stage] ?? 'Ascended'}`, res.to.rarity);
          this.ui.showToast(`${res.comp.nickname} evolved!`, 3200, 'star');
          this.saveGameToStorage(true);
        },
        leave: () => this.setEvolutionStage(false),
      },
    });
  }

  /** the evolution film takes over the picture: the world (and anything roaming it) is put away until it is over */
  private setEvolutionStage(on: boolean): void {
    if (on === this.evolutionStage) return;
    this.evolutionStage = on;
    this.world.group.visible = !on;
    this.dayNight.stageDark = on;
    if (on) {
      this.stageHidden = [];
      const secondRig = this.companions.second?.activeRig?.root;
      if (secondRig?.visible) {
        secondRig.visible = false;
        this.stageHidden.push(secondRig);
      }
      for (const e of this.enemies) {
        if (e.rootObject.visible) {
          e.rootObject.visible = false;
          this.stageHidden.push(e.rootObject);
        }
      }
      for (const g of this.ringTrialMeshes) {
        if (g.visible) {
          g.visible = false;
          this.stageHidden.push(g);
        }
      }
    } else {
      for (const o of this.stageHidden) o.visible = true;
      this.stageHidden = [];
    }
  }


  /** a pat on the head: the beast lights up and the bond grows a little */
  private petCompanion(): void {
    const comp = this.companions.activeCompanion;
    if (!comp || !this.companions.activeRig) {
      this.ui.showToast('Summon a beast first', 1500, 'paw');
      return;
    }
    if (this.player.position.distanceTo(this.companions.worldPosition) > 4.4) {
      this.ui.showToast(`${comp.nickname} is too far away`, 1500, 'paw');
      return;
    }
    const res = this.companions.petActive(performance.now() / 1000);
    if (!res) {
      this.ui.showToast(`${comp.nickname} is content`, 1200, 'heart');
      return;
    }
    const at = this.companions.worldPosition.clone();
    this.vfx.spawnAuraRing(at, 0xf472b6);
    this.sound.playBuff(true);
    this.ui.spawnFloatingCombatText(at, this.camera, `♥ +${res.gained}`, 'heal');
    this.ui.showToast(res.tierUp ? `${comp.nickname}: ${res.tier}!` : `${comp.nickname} · bond ${res.bond}%`, 1700, 'heart');
  }

  /** a beast that walks with the hero sniffs out a little something every so often (better finds the more it trusts him) */
  private updateCompanionLife(dt: number): void {
    const gs = this.stateManager.state;
    const exploring = gs === GameState.Exploration || gs === GameState.EnemyDetected;
    if (!exploring || !this.companions.activeCompanion || this.player.isMounted || this.ui.isModalOpen()) return;
    // time passes faster while the hero is on the move
    this.forageTimer -= dt * (0.35 + this.player.lastAnimRatio);
    if (this.forageTimer > 0) return;
    this.forageTimer = 55 + Math.random() * 40;
    const nick = this.companions.activeCompanion.nickname;
    const isl = ISLANDS_DB[this.currentIslandIndex];
    const find = this.companions.rollForage(isl?.statMultiplier ?? 1);
    const at = this.companions.worldPosition.clone();
    this.vfx.spawnAuraRing(at, 0xfde68a);
    this.companions.activeRig?.playAction('taunt', 0.9);
    this.sound.playBuff(true);
    if (find.kind === 'gold') {
      this.inventory.addGold(find.amount);
      this.ui.spawnFloatingCombatText(at, this.camera, `+${find.amount} Crowns`, 'buff');
      this.ui.pushLootFeed(`+${find.amount} Crowns`, `${nick} dug it up`, 'Common');
    } else {
      const it = ITEMS_DB[find.itemId];
      if (!it) return;
      this.inventory.addItem(it.id, find.qty);
      this.ui.spawnFloatingCombatText(at, this.camera, it.name, 'buff');
      this.ui.pushLootFeed(it.name, `${nick} dug it up`, it.rarity ?? 'Uncommon');
    }
  }

  /**
   * A Legend steps out of its relic and joins the hero. `then` runs when the film is over. Returns false when there is nothing to
   * show (an unknown id, or the beast already walks with the hero)
   */
  private awardLegend(id: string | undefined, o: { spot?: THREE.Vector3; then?: () => void } = {}): boolean {
    const def = id ? COMPANIONS_DB[id] : undefined;
    if (!id || !def) return false;
    const had = this.legendShown.has(id);
    this.reserveLegend(id);
    if (had) return false;
    this.legendShown.add(id);
    if (this.player.isMounted) this.player.setMounted(false, 0);
    this.ui.setInteractionPrompt(null);
    this.legendSkip = false;
    this.companions.setActiveVisible(false);
    this.voices.hero('tame', { force: true, delay: 7.4 });
    this.legendFilm.start(def, this.player, {
      spot: o.spot,
      ground: (x, z) => this.world.getTerrainHeight(x, z),
      free: (a, b) => this.duelSystem.sightClear(a, b),
      done: (rig, pos, yaw) => {
        const idx = this.companions.roster.findIndex((c) => c.speciesId === id);
        this.companions.activateWithRig(idx, rig, pos, yaw);
        this.companions.setActiveVisible(true);
        this.ui.pushLootFeed(def.name, def.rarity, def.rarity);
        this.saveGameToStorage(true);
        o.then?.();
      },
    });
    return true;
  }

  /** Start a cast without a cooldown; the reward is only granted after landing it. */
  private fishAtDock(obj: InteractableObject): void {
    if (this.fishing) return;
    if (this.inventory.getCount('fishing_rod') === 0) {
      this.ui.showToast('Speak to Mara the Fisher for a rod', 2600, 'fish'); return;
    }
    if (this.player.isMounted) { this.ui.showToast('Dismount to fish', 1800, 'fish'); return; }
    if (!this.player.isGrounded || this.player.isDodging) { this.ui.showToast('Stand still to fish', 1600, 'fish'); return; }
    const lake = this.world.getFishableWaterSites().reduce<(typeof this.world.getFishableWaterSites extends () => ReadonlyArray<infer T> ? T : never) | null>((best, l) =>
      !best || Math.hypot(l.x - obj.position.x, l.z - obj.position.z) < Math.hypot(best.x - obj.position.x, best.z - obj.position.z) ? l : best, null);
    if (!lake || lake.level === undefined) { this.ui.showToast('No fishable water nearby', 1800, 'fish'); return; }
    // Aim into open water, not onto the dock or the shoreline.
    const direction = new THREE.Vector2(this.player.position.x - lake.x, this.player.position.z - lake.z);
    if (direction.lengthSq() < .01) direction.set(0, 1);
    direction.normalize().multiplyScalar(lake.r * .32);
    const water = new THREE.Vector3(lake.x + direction.x, lake.level + .04, lake.z + direction.y);
    this.player.faceTowards(water);
    this.player.rig.root.rotation.y = this.player.facingYaw;
    this.player.setControlsEnabled(false);
    this.ui.clearTouchInput();
    this.fishing = new FishingSequence(this.scene, this.player.rig, water);
    this.ui.showToast('Casting… interact again to cancel', 2200, 'fish');
  }

  private cancelFishing(restoreControls: boolean): void {
    if (!this.fishing) return;
    this.fishing.dispose();
    this.fishing = null;
    if (restoreControls && this.gameStarted && this.stateManager.isExplorationAllowed() && !this.ui.isModalOpen() && !this.ui.isDialogueOpen()) this.player.setControlsEnabled(true);
  }

  private updateFishing(dt: number): void {
    if (!this.fishing) return;
    if (!this.stateManager.isExplorationAllowed() || this.player.isMounted || this.player.rig.currentAction !== 'fish') {
      this.cancelFishing(true); return;
    }
    if (!this.fishing.update(dt)) return;
    this.fishing = null;
    this.inventory.addItem('pond_fish');
    this.sound.playBuff(true);
    this.ui.pushLootFeed('Fresh Pond Fish', 'Feed a beast for XP and bond', 'Common');
    if (!this.saveGameToStorage(true)) this.ui.showToast('Fish caught, but saving failed', 3500, 'lock');
    if (this.stateManager.isExplorationAllowed() && !this.ui.isModalOpen() && !this.ui.isDialogueOpen()) this.player.setControlsEnabled(true);
  }

  /** one treat per visit, at night: five of them and the Aether Koi comes up out of the moon */
  private feedMoonPond(obj: InteractableObject): void {
    const id = 'aether_koi';
    if (this.companions.owns(id)) {
      this.ui.showToast(COMPANIONS_DB[id].name, 1600, 'check');
      return;
    }
    if (!this.dayNight.isNight) {
      this.ui.showToast('Night', 1800, 'moon');
      this.sound.playUi('deny');
      return;
    }
    if (this.inventory.getCount('beast_treat') < 1) {
      this.ui.showToast('Beast treat', 1800, 'paw');
      this.sound.playUi('deny');
      return;
    }
    this.inventory.removeItem('beast_treat', 1);
    this.moonFed = Math.min(5, this.moonFed + 1);
    this.world.moonFed = this.moonFed;
    this.player.rig.playActionAnimation('forage', 0.6);
    this.sound.playBuff(true);
    this.vfx.spawnAuraRing(obj.position, 0x7fffe0);
    this.ui.showToast(`${this.moonFed} / 5`, 1500, 'fish');
    if (this.moonFed >= 5) {
      this.reserveLegend(id);
      this.saveGameToStorage(true);
      window.setTimeout(() => {
        if (this.gameStarted) this.awardLegend(id, { spot: obj.position });
      }, 700);
    } else this.saveGameToStorage(true);
  }

  /**
   * The hoard is taken and its popup has been put away: now (and only now) the way on is offered, as a small card the hero
   * can answer or ignore (the Astral Gate in the plaza stays open either way).
   */
  private offerAscent(idx: number): void {
    const next = ISLANDS_DB[idx + 1];
    if (!next || this.unlockedIslandIndex < idx + 1) return;
    if (!this.gameStarted || this.currentIslandIndex !== idx || this.stateManager.state !== GameState.Exploration) return;
    this.ui.showAscendCard(next.name.split(': ')[1] ?? next.name, () => {
      if (this.currentIslandIndex !== idx) return;
      this.voices.hero('ascend', { force: true, delay: 0.4 });
      this.teleportToIsland(idx + 1, true);
    });
  }

  private syncBastionGate(): void {
    const progress = bastionProgress(this.currentIslandIndex, this.stats.level, this.globalDefeatedEnemyIds);
    this.world.setBastionOpen(progress.open);
  }

  /** where the story points the player next: the compass and the minimap follow it */
  private objective(): { icon: string; x: number; z: number } | null {
    const idx = this.currentIslandIndex;
    const mon = MONSTER_BY_ISLAND[idx];
    if (!mon) return null;
    const hasKey = this.inventory.getCount(keyItemId(idx)) > 0;
    const open = this.isLairOpen(idx);
    const slain = this.monstersSlain.has(idx);
    if (!open && !hasKey) {
      const progress = bastionProgress(idx, this.stats.level, this.globalDefeatedEnemyIds);
      if (!progress.open && progress.remaining.length) {
        const target = [...progress.remaining].sort((a,b) => Math.hypot(a.x-this.player.position.x,a.z-this.player.position.z)-Math.hypot(b.x-this.player.position.x,b.z-this.player.position.z))[0];
        return { icon: 'sword', x: target.x, z: target.z };
      }
      return { icon: 'skull', x: BASTION.x, z: BASTION.z };
    }
    const gate = this.world.lairGate;
    if (!open && hasKey && gate) {
      const p = gate.frontWorld(1.8);
      return { icon: 'key', x: p.x, z: p.z };
    }
    if (!slain) return { icon: 'fang', x: mon.den.at[0], z: mon.den.at[1] };
    const chest = this.world.interactables.find((i) => i.lair !== undefined && i.type === 'chest' && !i.used);
    if (chest) return { icon: 'gem', x: chest.position.x, z: chest.position.z };
    // the hoard is taken and the next island is still ahead: the Astral Gate in the plaza leads on
    if (this.unlockedIslandIndex === idx + 1 && ISLANDS_DB[idx + 1]) {
      const gate = this.world.interactables.find((i) => i.id === 'astral_nexus_sanctuary');
      if (gate) return { icon: 'warp', x: gate.position.x, z: gate.position.z };
    }
    return null;
  }

  private startColosseumGauntlet(): void {
    this.colosseumWave = 1;
    this.stats.fullRestore();
    this.companions.healAllCompanions();
    this.sound.playOverdriveUlt();
    this.vfx.spawnOverdriveBurst(this.player.position, 0xef4444);
    this.spawnNextColosseumGladiator();
  }

  private spawnNextColosseumGladiator(): void {
    const isl = ISLANDS_DB[this.currentIslandIndex] || ISLANDS_DB[0];
    const waveDefs = ['ronin_duelist', 'ironclad_warden', 'crimson_enforcer'];
    const defId = waveDefs[Math.min(waveDefs.length - 1, this.colosseumWave - 1)];
    const baseDef = ENEMIES_DB[defId];
    if (!baseDef) return;

    const mult = isl.statMultiplier * (1 + this.colosseumWave * 0.18);
    const gladiatorDef = {
      ...baseDef,
      name: `Wave ${this.colosseumWave}/3: Arena ${baseDef.name}`,
      title: `Colosseum Gladiator (${isl.name.split(': ')[0]})`,
      level: baseDef.level + isl.levelScaleOffset + this.colosseumWave,
      attributes: {
        ...baseDef.attributes,
        maxHp: Math.round(baseDef.attributes.maxHp * mult),
        hp: Math.round(baseDef.attributes.maxHp * mult),
        attack: Math.round(baseDef.attributes.attack * mult),
        defense: Math.round(baseDef.attributes.defense * (1 + (mult - 1) * 0.65)),
      },
      xpReward: Math.round(baseDef.xpReward * mult),
      goldReward: Math.round(baseDef.goldReward * mult),
    };

    const cfg: EnemySpawnConfig = {
      instanceId: `colosseum_wave_${Date.now()}`,
      definitionId: defId,
      waypoints: [
        [COLOSSEUM.x + 1.5, COLOSSEUM.z],
        [COLOSSEUM.x + 2, COLOSSEUM.z],
      ],
      detectionRadius: 18,
    };

    const glad = new EnemyAIController(this.scene, this.world, gladiatorDef, cfg);
    this.enemies.push(glad);
    this.ui.showToast(`${this.colosseumWave} / 3`, 2200, 'sword');
    this.duelSystem.triggerStealthAmbush(glad, this.enemies);
  }

  private startAetherRingTrial(): void {
    for (const m of this.ringTrialMeshes) this.scene.remove(m);
    this.ringTrialMeshes = [];

    const coords: [number, number][] = [
      [-14, -18],
      [-6, -28],
      [4, -38],
      [14, -46],
      [4, -58],
      [-6, -68],
    ];

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.92 });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < coords.length; i++) {
      const [rx, rz] = coords[i];
      const ry = this.world.getTerrainHeight(rx, rz);
      const grp = new THREE.Group();
      grp.position.set(rx, ry + 1.85, rz);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.11, 14, 36), ringMat);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 28), coreMat);
      grp.add(torus, disc);
      grp.visible = i === 0;
      this.scene.add(grp);
      this.ringTrialMeshes.push(grp);
    }

    this.ringTrialActive = true;
    this.ringTrialIndex = 0;
    this.ringTrialTimer = 38.0;
    this.sound.playMountSummon();
    this.vfx.spawnAuraRing(this.player.position, 0x2dd4bf);
    this.ui.showToast('38s · 6 rings', 2600, 'flash');
  }

  private updateAetherRingTrial(dt: number): void {
    if (!this.ringTrialActive) return;
    this.ringTrialTimer -= dt;

    const currentRing = this.ringTrialMeshes[this.ringTrialIndex];
    if (currentRing) {
      currentRing.rotation.z += dt * 2.5;
      const dist2D = Math.hypot(
        this.player.position.x - currentRing.position.x,
        this.player.position.z - currentRing.position.z
      );
      if (dist2D < 2.8) {
        this.sound.playBuff(true);
        this.vfx.spawnOverdriveBurst(currentRing.position, 0x2dd4bf);
        this.scene.remove(currentRing);
        this.ringTrialIndex += 1;

        if (this.ringTrialIndex >= this.ringTrialMeshes.length) {
          this.ringTrialActive = false;
          this.ringTrialMeshes = [];
          const isl = ISLANDS_DB[this.currentIslandIndex] || ISLANDS_DB[0];
          const prizeGold = Math.round(185 * isl.statMultiplier);
          const prizeXp = Math.round(140 * isl.statMultiplier);
          this.inventory.addGold(prizeGold);
          this.inventory.addItem('aether_shard', 2);
          ExperienceManager.awardXp(this.stats, prizeXp);
          this.sound.playVictory();
          this.ui.pushLootFeed(`${prizeGold} Crowns`, 'Ring trial', 'Masterwork');
          this.ui.showToast(`${this.ringTrialTimer.toFixed(1)}s left`, 3200, 'star');
          if (this.currentIslandIndex === 5 && this.ringTrialTimer < MANTA_SPARE && !this.companions.owns('tempest_manta')) {
            window.setTimeout(() => this.ui.showToast(`${MANTA_SPARE}s`, 2600, 'clock'), 1800);
          }
          // island VI: fast enough and the storm sends something back
          if (this.currentIslandIndex === 5 && this.ringTrialTimer >= MANTA_SPARE && !this.companions.owns('tempest_manta')) {
            this.reserveLegend('tempest_manta');
            this.saveGameToStorage(true);
            window.setTimeout(() => {
              if (this.gameStarted) this.awardLegend('tempest_manta');
            }, 1500);
          }
          return;
        } else {
          this.ringTrialMeshes[this.ringTrialIndex].visible = true;
          this.ui.showToast(`${this.ringTrialIndex} / 6`, 1100, 'flash');
        }
      }
    }

    if (this.ringTrialTimer <= 0) {
      this.ringTrialActive = false;
      for (const m of this.ringTrialMeshes) this.scene.remove(m);
      this.ringTrialMeshes = [];
      this.sound.playMiss();
      this.ui.showToast('Time up', 2400, 'clock');
    }
  }

  private recordBattleQuestProgress(archetype: string, wasCaptured: boolean, isMonster = false): void {
    if (wasCaptured) {
      this.incrementQuest('capture_beast', 'any');
      return;
    }
    if (isMonster) {
      this.incrementQuest('defeat_monster', 'monster');
      return;
    }
    if (archetype !== 'WildBeast') {
      this.incrementQuest('defeat_archetype', 'human');
    }
    if (archetype === 'Boss') {
      this.incrementQuest('defeat_boss', 'Boss');
    }
  }

  private incrementQuest(type: QuestObjective['targetType'], key: string): void {
    for (const q of this.quests) {
      if (q.completed) continue;
      if (/^isl_\d+_side_/.test(q.id) && !q.id.startsWith(`isl_${this.currentIslandIndex}_side_`)) continue;
      if (q.targetType === type && (q.targetKey === 'any' || q.targetKey === key)) {
        q.current = Math.min(q.required, q.current + 1);
        if (q.current >= q.required) {
          q.completed = true;
          this.inventory.addGold(q.rewardGold);
          ExperienceManager.awardXp(this.stats, q.rewardXp);
          this.sound.playVictory();
          this.ui.pushLootFeed(
            `Quest Complete: +${q.rewardGold}c`,
            q.title,
            'Masterwork'
          );
        }
      }
    }
  }

  /** Held weapons collide with this island's terrain and static boxes (world/ronin/BladeCollision). */
  private pointBladeGuardAtWorld(): void {
    setBladeWorld(this.world.obstacles, (x, z) => this.world.getTerrainHeight(x, z));
  }

  /** Delivers the class's reference-art armory piece (greatsword / revolver / lance / staff / scythe) to the arsenal once:
   *  the reward for felling the first island's monster (a new hero starts with a single Common weapon). */
  private grantArmory(delayMs: number): void {
    const fresh = this.weapons.ensureOwned(classDef(this.weapons.cls).armory);
    if (fresh.length === 0) return;
    window.setTimeout(() => {
      for (const w of fresh) this.ui.pushLootFeed(w.name, 'Armory', w.rarity);
      this.ui.showToast('New weapons', 3000, 'bag');
    }, delayMs);
  }

  private saveGameToStorage(silent = false): boolean {
    for (const e of this.enemies) {
      if (e.state === 'defeated') this.globalDefeatedEnemyIds.add(e.instanceId);
    }
    for (const i of this.world.interactables) {
      if (i.used) this.globalUsedInteractableIds.add(i.id);
    }

    const ok = SaveSystem.save({
      timestamp: Date.now(),
      currentIslandIndex: this.currentIslandIndex,
      unlockedIslandIndex: this.unlockedIslandIndex,
      playerPos: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
      },
      stats: this.stats.serialize(),
      weapons: this.weapons.serialize(),
      equipment: this.equipment.serialize(),
      inventory: this.inventory.serialize(),
      companions: this.companions.serialize(),
      defeatedEnemyIds: Array.from(this.globalDefeatedEnemyIds),
      usedInteractableIds: Array.from(this.globalUsedInteractableIds),
      monstersSlain: Array.from(this.monstersSlain),
      lairsOpened: Array.from(this.lairsOpened),
      knownRunes: Array.from(this.knownRunes),
      moonFed: this.moonFed,
      quests: this.quests,
      timeOfDay: this.dayNight.hour,
    });

    if (!silent) {
      if (ok) this.ui.showToast('Saved', 1500, 'save');
      else {
        this.sound.playUi('deny');
        this.ui.showToast('Save failed. Check browser storage.', 3500, 'save');
      }
    }
    return ok;
  }

  private loadGameFromStorage(): void {
    const data = SaveSystem.load();
    if (!data) return;

    this.unlockedIslandIndex = data.unlockedIslandIndex ?? 0;
    this.currentIslandIndex = Math.min(this.unlockedIslandIndex, data.currentIslandIndex ?? 0);
    this.globalDefeatedEnemyIds = new Set(data.defeatedEnemyIds || []);
    this.globalUsedInteractableIds = new Set(data.usedInteractableIds || []);
    this.monstersSlain = new Set(data.monstersSlain || []);
    this.lairsOpened = new Set(data.lairsOpened || []);
    this.knownRunes = new Set((data.knownRunes || []) as EnchantmentId[]);
    this.moonFed = Math.max(0, Math.min(5, data.moonFed ?? 0));
    this.world.moonFed = this.moonFed;

    // Rebuild the saved island biome & scaled enemies
    for (const e of this.enemies) e.dispose(this.scene);
    this.enemies = [];
    const island = this.world.rebuildForIsland(this.currentIslandIndex);
    this.pointBladeGuardAtWorld();
    this.applyIslandAtmosphere(island);
    if (typeof data.timeOfDay === 'number') {
      this.dayNight.setHour(data.timeOfDay);
      this.dayNight.snap();
    }
    this.spawnWorldEnemies();

    const legacy = !(data.stats as { heroClass?: string }).heroClass;
    this.stats.deserialize(data.stats);
    ExperienceManager.normalizeProgress(this.stats);
    if (legacy) {
      // a save from before classes: the wanderer was a swordsman, he becomes a Samurai in the nearest of the new colours
      this.stats.coatColor = nearestSwatch('samurai', this.stats.coatColor);
      this.stats.hairColor = classDef('samurai').glow;
    }
    this.weapons.setClass(this.stats.heroClass);
    this.player.rig.setHeroClass(this.stats.heroClass, this.stats.coatColor, this.stats.hairColor, this.stats.look);
    this.player.rig.setCustomization(this.stats.coatColor, this.stats.hairColor);
    this.voices?.setHeroRate(VOICE_RATE[this.stats.look.voice] ?? 1);
    this.weapons.deserialize(data.weapons);
    this.equipment.deserialize(data.equipment);
    this.inventory.deserialize(data.inventory);

    this.syncBastionGate();
    const locked = !bastionProgress(this.currentIslandIndex, this.stats.level, this.globalDefeatedEnemyIds).open;
    const inside = Math.abs(data.playerPos.x) < BASTION.halfWidth && data.playerPos.z < BASTION.entranceZ && data.playerPos.z > BASTION.backZ;
    if (locked && inside) this.player.position.set(0, this.world.getTerrainHeight(0, BASTION.entranceZ + 6), BASTION.entranceZ + 6);
    else this.player.position.set(data.playerPos.x, data.playerPos.y, data.playerPos.z);
    this.player.rig.root.position.copy(this.player.position);

    this.companions.deserialize(data.companions, this.player.position);

    for (const e of this.enemies) {
      if (this.globalDefeatedEnemyIds.has(e.instanceId)) {
        e.markDefeated();
      }
    }

    for (const inter of this.world.interactables) {
      if (this.globalUsedInteractableIds.has(inter.id)) {
        inter.used = true;
        if (inter.type === 'chest') {
          const lid = inter.meshGroup.getObjectByName('chest_lid');
          if (lid) lid.rotation.x = -1.95;
          const lock = inter.meshGroup.getObjectByName('chest_lock');
          if (lock) lock.visible = false;
          const beacon = inter.meshGroup.getObjectByName('chest_beacon');
          if (beacon) beacon.visible = false;
          const gem = inter.meshGroup.getObjectByName('chest_gem');
          if (gem) gem.visible = false;
        } else if (inter.type === 'crate') {
          inter.meshGroup.visible = false;
        } else if (inter.type !== 'lore_obelisk' && inter.type !== 'lair_gate') {
          inter.meshGroup.scale.set(0.25, 0.15, 0.25);
        }
      }
    }
    this.world.setLairBeam(this.monstersSlain.has(this.currentIslandIndex));

    if (data.quests && data.quests.length > 0) {
      this.quests = data.quests;
      this.ensureMonsterQuest();
      this.orderQuests();
    } else {
      this.initQuests();
    }
  }

  /** what the on-screen [E] pill shows for an interactable: a key, a picture and one word */
  private promptFor(o: InteractableObject): { key: string; icon: string; label: string; sub?: string } {
    const t = o.type as string;
    const table: Record<string, [string, string]> = {
      chest: ['gem', 'Open'],
      crate: ['hammer', 'Smash'],
      aether_vein: ['gem', 'Mine'],
      herb_patch: ['spark', 'Pick'],
      campfire: ['heart', 'Rest'],
      shrine: ['heart', 'Pray'],
      lore_obelisk: ['scroll', 'Read'],
      waygate: ['warp', 'Warp'],
      astral_nexus: ['planet', 'Realms'],
      colosseum_gauntlet: ['sword', 'Arena'],
      aether_ring_trial: ['flash', 'Rings'],
      moon_pond: ['fish', 'Feed'],
      fishing_spot: ['fish', 'Fish'],
    };
    if (t === 'lair_gate') {
      const k = LAIR_KEY_BY_ISLAND[o.lair ?? 0];
      const has = !!k && this.inventory.getCount(k.id) > 0;
      return { key: 'E', icon: has ? 'key' : 'lock', label: has ? 'Unseal' : 'Sealed', sub: k?.name };
    }
    if (t === 'moon_pond') {
      const night = this.dayNight.isNight;
      return { key: 'E', icon: night ? 'fish' : 'moon', label: night ? 'Feed' : 'Night', sub: night ? `${this.moonFed} / 5` : undefined };
    }
    if (t === 'chest' && o.lair !== undefined && this.liveMonster() && !this.monstersSlain.has(o.lair)) {
      return { key: 'E', icon: 'lock', label: 'Guarded' };
    }
    if (t.startsWith('npc_')) return { key: 'E', icon: 'chat', label: 'Talk', sub: o.name.split(' ').slice(-1)[0] };
    const [icon, label] = table[t] ?? ['chat', 'Use'];
    return { key: 'E', icon, label, sub: t === 'waygate' ? o.name.replace(/ (Waygate|Gate|Portal)$/i, '') : undefined };
  }

  private updateNearestInteractable(): void {
    if (!this.stateManager.isExplorationAllowed() || this.ui.isModalOpen() || this.arrivalFilm.active || this.aftermathFilm.active || this.unseal.active || this.legendFilm.active || this.evolutionFilm.active) {
      this.nearestInteractable = null;
      this.ui.setInteractionPrompt(null);
      return;
    }

    let best: InteractableObject | null = null;
    let bestDist = Infinity;

    for (const inter of this.world.interactables) {
      // the Moon Pond has given what it had: it stays a pretty pond, with no prompt and no mark on the map
      if (inter.type === 'moon_pond') inter.done = this.companions.owns('aether_koi');
      if (inter.used || inter.done) continue;
      const d = this.player.position.distanceTo(inter.position);
      if (d <= inter.radius && d < bestDist) {
        best = inter;
        bestDist = d;
      }
    }

    const ambushTarget = this.duelSystem.findStealthAmbushTarget(this.enemies);
    if (ambushTarget) {
      this.nearestInteractable = null;
      this.ui.setInteractionPrompt({ key: 'F', icon: 'sword', label: 'Ambush', sub: ambushTarget.def.name });
      return;
    }

    this.nearestInteractable = best;
    this.ui.setInteractionPrompt(best ? this.promptFor(best) : null);
  }

  /** Avoid rendering millions of extra pixels on high-DPI touch screens; desktop keeps its existing quality. */
  private renderPixelRatio(): number {
    const touchScreen = window.matchMedia('(pointer: coarse)').matches;
    return Math.min(window.devicePixelRatio || 1, touchScreen ? 1.5 : 2);
  }

  private onResize(): void {
    this.camera.fov = window.innerWidth < window.innerHeight ? 66 : 58;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    const pr = this.renderPixelRatio();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.resolution.set(window.innerWidth, window.innerHeight);
    ImpactFx.setSize(window.innerWidth * pr, window.innerHeight * pr);
    CineGrade.setSize(window.innerWidth * pr, window.innerHeight * pr);
  }

  private openTutorial(): void {
    if (!this.gameStarted || this.tutorial.isOpen || !this.stateManager.isExplorationAllowed() || this.ui.isDialogueOpen()) return;
    this.ui.clearTouchInput();
    this.player.setControlsEnabled(false);
    this.tutorial.open();
  }

  /**
   * The score follows the game: a folk theme on the title screen and while exploring (thinner after dark), the battle
   * theme in a duel, and a Sovereign's own theme from the moment it shows itself. Films and the result screens are quiet.
   */
  private updateMusic(): void {
    const m = this.music;
    m.setNight(this.dayNight.night);
    if (!this.gameStarted) {
      m.setMood('title');
      return;
    }
    const st = this.stateManager.state;
    const foe = this.duelSystem.activeCombatEnemy;
    if (foe && (st === GameState.DuelInitiation || st === GameState.Combat)) {
      const d = foe.def;
      if (d.isBoss && d.bossIsland !== undefined && !foe.isMonster) m.setMood('boss', { boss: d.bossIsland, phase2: this.combatManager.isBossPhase2() });
      else m.setMood('battle');
      return;
    }
    if (st === GameState.Victory || st === GameState.Defeat || this.aftermathFilm.active || this.unseal.active || this.legendFilm.active || this.evolutionFilm.active) {
      m.setMood('silent');
      return;
    }
    m.setMood('explore');
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    // hit-stop / finisher slow-mo scales every simulation system together (rig poses, VFX, camera); UI stays real-time
    const realFrameDt = this.clock.getDelta();
    const frameDt = Math.min(0.05, realFrameDt);
    // the pause panel freezes the whole simulation: the world, its people, its sounds and its clocks
    const rawDt = this.paused ? 0 : frameDt;
    const dt = rawDt * TimeScale.value;
    TimeScale.frameDt = dt;

    // the sky keeps its own real-time clock (hit-stop / slow-mo must not stall the sun); it holds still during duels
    const duelNow =
      this.stateManager.state === GameState.DuelInitiation ||
      this.stateManager.state === GameState.Combat ||
      this.stateManager.state === GameState.Victory ||
      this.stateManager.state === GameState.Defeat;
    if (duelNow && this.ui?.isDialogueOpen?.()) this.ui.closeDialogue();
    this.dayNight.paused =
      !this.gameStarted || duelNow || this.tutorial.isOpen || (this.ui?.isModalOpen?.() ?? false) || this.paused;
    this.dayNight.update(rawDt, this.player.position);
    // the film look of a cinematic (real time): the grade pass, and a flare of bloom on top of the day / night level
    CineGrade.update(rawDt);
    this.bloomPass.strength += CineGrade.bloomAdd;
    this.detectionSystem.visibilityScale = this.dayNight.stealthFactor;
    this.sound.setAmbience(this.dayNight.night, !duelNow && !this.paused);
    this.updateMusic();
    ImpactFx.update(rawDt);

    // The title flythrough is a real view of the village too: use its visual
    // hero as the focus so nearby townsfolk and atmosphere stay alive.
    const worldFocus = this.gameStarted ? this.player.position : this.ui.isHomeScreenOpen() ? this.player.rig.root.position : undefined;
    this.world.update(dt, worldFocus);
    this.vfx.update(dt);

    if (this.gameStarted) {
      const inCombatPose =
        this.stateManager.state === GameState.DuelInitiation ||
        this.stateManager.state === GameState.Combat;

      this.updateFishing(dt);
      const beforeX = this.player.position.x, beforeZ = this.player.position.z;
      this.player.update(dt, this.cameraCtrl.yaw, inCombatPose);
      this.syncBastionGate();
      const ward = bastionProgress(this.currentIslandIndex, this.stats.level, this.globalDefeatedEnemyIds);
      if (!ward.open && Math.abs(this.player.position.x) < 8 && Math.abs(this.player.position.z - BASTION.entranceZ) < 5 && performance.now() - this.bastionHintAt > 6000) {
        this.bastionHintAt = performance.now();
        const missing = ward.remaining.length ? `Defeat ${ward.remaining.map(g => g.name).join(' and ')}` : `Reach level ${ward.requiredLevel}`;
        this.ui.showToast(`Bastion sealed: ${missing}`, 3800, 'lock');
      }
      if (this.arrivalFilm.active) {
        this.arrivalFilm.update(dt);
        // The road patrols breathe and move in the distance without running detection during the opening.
        for (const enemy of this.enemies) {
          if (enemy.instanceId.endsWith('_enemy_road_1') || enemy.instanceId.endsWith('_enemy_road_2')) enemy.updatePose(dt, 0, false);
        }
      } else if (this.aftermathFilm.active) {
        this.aftermathFilm.update(dt);
      } else if (this.unseal.active) {
        this.unseal.update(dt, this.unsealSkip);
        this.unsealSkip = false;
      } else if (this.legendFilm.active) {
        this.legendFilm.update(dt, this.legendSkip);
        this.legendSkip = false;
      } else if (this.evolutionFilm.active) {
        this.evolutionFilm.update(dt, this.evolutionSkip);
        this.evolutionSkip = false;
      } else if (!this.ui.isDialogueOpen()) {
        // Conversations suspend enemy detection, so a player reading an NPC line
        // cannot be pulled into a duel before they have answered.
        this.duelSystem.update(dt, this.enemies);
      }
      const walkingBoxer = this.stats.heroClass === 'boxer' && this.voices.enabled &&
        this.stateManager.state === GameState.Exploration && !this.player.isMounted && this.player.isGrounded &&
        !this.paused && !this.tutorial.isOpen && !this.ui.isModalOpen() && !this.ui.isDialogueOpen() &&
        !this.arrivalFilm.active && !this.aftermathFilm.active && !this.unseal.active && !this.legendFilm.active && !this.evolutionFilm.active &&
        Math.hypot(this.player.position.x - beforeX, this.player.position.z - beforeZ) > dt * 0.15;
      this.boxerWalkingChatter.update(dt, walkingBoxer, () => this.voices.hero('boxer_walk'));
      this.reapDefeated();
      // the townsfolk watch the monster that stalks them
      const stalker = this.liveMonster();
      this.world.setNpcThreat(stalker && !stalker.dormant ? stalker.position : null);

      // Distant foes cost nothing: a rig is ~100 meshes, so beyond a range it leaves the scene graph altogether (no drawing, no
      // matrix updates) and comes back when the player nears. Colossal monsters are seen from far; people and beasts are not.
      // Between, far figures are re-posed only every 2nd / 3rd frame.
      for (const e of this.enemies) {
        if (e.state === 'defeated' || this.evolutionStage) continue;
        const d = Math.hypot(e.position.x - this.player.position.x, e.position.z - this.player.position.z);
        const calm = e.state === 'patrol' || e.state === 'returning' || e.state === 'suspicious';
        const hide = calm && d > (e.isMonster ? 170 : e.isWildBeast ? 62 : 58);
        if (hide) {
          if (e.rootObject.visible) e.rootObject.visible = false;
          if (e.rootObject.parent) this.scene.remove(e.rootObject);
        } else {
          if (!e.rootObject.parent) this.scene.add(e.rootObject);
          if (!e.rootObject.visible) e.rootObject.visible = true;
        }
        e.poseLod = e.isMonster ? 1 : d > 42 ? 3 : d > 28 ? 2 : 1;
      }

      // The duel opponent keeps animating through the whole fight (strikes, hit reactions, death) - the world-AI loop
      // that normally steps enemy rigs is suspended while a duel is running.
      const duelFoe = this.duelSystem.activeCombatEnemy;
      const gsNow = this.stateManager.state;
      if (
        duelFoe &&
        (gsNow === GameState.Combat ||
          gsNow === GameState.Victory ||
          gsNow === GameState.Defeat ||
          gsNow === GameState.ReturningToExploration)
      ) {
        duelFoe.updatePose(dt, 0, true);
      }

      // Update 3D Animal Companion following, riding mount, OR standing beside player in duels!
      // (the evolution film owns the beast's rig while it plays)
      if (this.combatManager.tamingReveal) {
        this.companions.activeRig?.updateAnimation(dt, 0, true);
      } else if (!this.evolutionFilm.active) {
        this.companions.updateWorldFollow(
          dt,
          this.player.position,
          this.player.facingYaw,
          inCombatPose,
          this.duelSystem.activeCombatEnemy?.position,
          this.player.isMounted,
          this.player.lastAnimRatio,
          this.player.velocityY
        );
        this.updateCompanionLife(dt);
      }

      this.cameraCtrl.update(dt, this.player.position, this.player.facingYaw);
      const heroVisualPos = inCombatPose ? this.player.rig.root.position : this.player.position;
      this.heroRimLight.position.set(
        heroVisualPos.x - Math.sin(this.cameraCtrl.yaw) * 1.4,
        heroVisualPos.y + 2.35,
        heroVisualPos.z - Math.cos(this.cameraCtrl.yaw) * 1.4
      );
      this.updateNearestInteractable();
      this.ui.setTouchSneakState(this.player.isCrouching);

      if (
        this.stateManager.state === GameState.Exploration ||
        this.stateManager.state === GameState.EnemyDetected ||
        this.stateManager.state === GameState.EnemyApproaching
      ) {
        const region = this.world.getRegionAt(this.player.position.x, this.player.position.z);
        this.ui.updateExplorationHUD(
          region,
          this.quests.filter(q => !/^isl_\d+_side_/.test(q.id) || q.id.startsWith(`isl_${this.currentIslandIndex}_side_`)),
          this.player.position,
          this.cameraCtrl.yaw,
          this.player.facingYaw,
          this.enemies,
          this.world.interactables,
          (this.player.stamina / this.player.maxStamina) * 100,
          this.player.isMounted,
          this.dayNight.moodName,
          `${this.dayNight.phaseIcon} ${this.dayNight.clockText} · ${this.dayNight.phase}`,
          this.objective()
        );
      }
    } else if (this.ui.isHomeScreenOpen()) {
      if (this.stage.active) this.stage.exit(this.camera);
      this.titleViewActive = true;
      this.camera.clearViewOffset();
      this.camera.fov = window.innerWidth < window.innerHeight ? 66 : 58;
      this.camera.updateProjectionMatrix();
      // Keep the title pan moving in real time even on a low-frame-rate device;
      // cap long tab-suspension gaps so returning to the menu cannot jump wildly.
      this.titleAttract.update(Math.min(1, realFrameDt), this.camera, this.player.rig, this.world, this.weapons.equippedWeapon.category);
      this.heroRimLight.position.copy(this.player.rig.root.position);
      this.heroRimLight.position.y += 2.4;
      this.heroRimLight.position.z += 1;
    } else {
      // Restore the real player transform before the studio saves it for the eventual game start.
      if (this.titleViewActive) {
        this.player.rig.root.position.copy(this.player.position);
        this.player.rig.root.rotation.set(0, this.player.facingYaw, 0);
        this.titleViewActive = false;
      }
      if (!this.stage.active) {
        this.stage.enter(this.player.rig, this.camera);
        // The studio is not at the village fountain: don't collide preview weapons with world geometry.
        setBladeWorld(null, null);
      }
      this.player.rig.updateLocomotion(dt, 0, false, false, this.weapons.equippedWeapon.category, false);
      this.stage.update(dt, this.camera);
    }

    // soft pools of shade under every character (the sun's shadow map supplies the long shadows)
    this.blobs.begin();
    if (this.gameStarted) {
      if (this.player.rig.root.visible) this.blobs.add(this.player.rig.root.position, this.player.isMounted ? 0.95 : 0.62);
      const cr = this.companions.activeRig;
      if (cr) this.blobs.add(this.companions.worldPosition, this.player.isMounted ? 0 : 0.78);
      for (const e of this.enemies) {
        if (e.state === 'defeated') continue;
        this.blobs.add(e.position, e.isMonster ? 2.3 : e.isWildBeast ? 0.95 : 0.6);
      }
    }
    if (!this.gameStarted && this.titleViewActive) this.blobs.add(this.player.rig.root.position, 0.62);
    for (const n of this.world.npcs) this.blobs.add(n.root.position, 0.55);
    this.blobs.end();

    this.composer.render();
  };
}

/** the pose a Strike button on the start stage plays for the weapon in hand */
function strikeAction(subType: string, category: string): Exclude<RoninAction, 'none'> {
  if (/Bow|Rifle|Sniper/i.test(subType)) return 'snipe';
  if (category === 'firearm' && !/Staff|Light/i.test(subType)) return 'rapid';
  if (/Staff|Light/i.test(subType)) return 'cast';
  if (/Gauntlet/i.test(subType)) return 'thrust';
  if (/Spear|Halberd|Polearm/i.test(subType)) return 'thrust';
  if (/Dual|Wraith|Twin/i.test(subType)) return 'slash_h';
  if (/Scythe/i.test(subType)) return 'spin_slash';
  if (/Heavy/i.test(subType)) return 'heavy_slash';
  return 'slash';
}
