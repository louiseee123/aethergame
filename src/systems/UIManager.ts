import { WAYGATES } from '../data/worldLayout';
import * as THREE from 'three';
import {
  CombatAction,
  CustomizationProfile,
  EnchantmentId,
  HeroClassId,
  LootRarity,
  QuestObjective,
  StatStageModifiers,
  StatusEffectInstance,
  WeaponCategory,
} from '../core/types';
import { ARMORS_DB } from '../data/armors';
import { CLASS_ORDER, GLOW_SWATCHES, HERO_CLASSES, classDef } from '../data/classes';
import { COMPANIONS_DB } from '../data/companions';
import { ENCHANTMENTS_DB, GEAR_ENCHANTMENT_IDS, WEAPON_ENCHANTMENT_IDS } from '../data/enchantments';
import { ISLANDS_DB } from '../data/islands';
import { WORLD_BOUND, DEN_X, DEN_Z, LAIR_PATH, BASTION, BASTION_GUARDIANS, BASTION_ROUTES } from '../data/worldLayout';
import { ITEMS_DB } from '../data/items';
import { getEffectiveWeaponCrit, getEffectiveWeaponDamage, RARITY_CONFIG, RARITY_ORDER, WEAPONS_DB } from '../data/weapons';
import { weaponIconFilter, weaponIconUrl } from '../world/ronin/weaponIcons';
import { InteractableObject, WorldRegion } from '../world/WorldEnvironment';
import { CharacterStats, UpgradableStat } from './CharacterStats';
import { BattleRewardSummary, CombatManager, CombatUIState } from './CombatManager';
import { CompanionManager } from './CompanionManager';
import { EnemyAIController } from './EnemyAIController';
import { EquipmentManager } from './EquipmentManager';
import { InventoryManager } from './InventoryManager';
import { SaveSystem } from './SaveSystem';
import { WeaponManager } from './WeaponManager';
import { MenuOverlay } from '../ui/MenuOverlay';
import { CreatorPanel } from '../ui/CreatorPanel';
import { HomeScreen } from '../ui/HomeScreen';
import type { CreatorState, StageControl, StagePose } from '../ui/CreatorPanel';
import { DialogueBox } from '../ui/DialogueBox';
import { bossPortrait } from '../world/BossFx';
import type { BossKind } from '../data/bossLines';
import { monsterPortrait } from '../world/monster/portrait';
import { MONSTER_BY_ISLAND } from '../data/monsters';
import type { DialogueHooks, DialogueSpec } from '../ui/DialogueBox';
import type { DlgAct, DlgNode, DlgScript } from '../data/npcs';
import { glyph } from '../ui/glyphs';
import { beastIcon, gearIcon, iconImg, itemIcon, runeIcon, weaponIcon } from '../ui/icons/ItemIcons';
import { LAIR_KEYS } from '../data/lairKeys';
import { tooltip } from '../ui/Tooltip';

/** everything the pause / settings panel can change (all of it is remembered between sessions) */
export interface GameSettings {
  /** sound effects, ambience and voices: 0..1 */
  sound: number;
  muted: boolean;
  /** the score: 0..1 */
  music: number;
  musicOn: boolean;
  shadows: boolean;
  impact: boolean;
}

export interface UIManagerActions {
  /** the start screen's creator changed something: dress the live hero on the stage */
  onPreviewHero?: (st: CreatorState) => void;
  /** a pose button on the stage */
  onStagePose?: (kind: StagePose) => void;
  /** the voice buttons: play a line at this pitch */
  onVoicePreview?: (rate: number) => void;
  /** the 3D stage (drag / spin / zoom) */
  stage?: StageControl;
  onStartNewGame: (profile: CustomizationProfile) => void;
  onContinueSavedGame: () => boolean;
  onSaveRequested: () => void;
  onTalentChanged?: () => void;
  onCombatActionSelected: (action: CombatAction) => void;
  onVictoryContinue: () => void;
  onDefeatRespawn: () => void;
  onModalVisibilityChange: (open: boolean) => void;
  onSelectActiveCompanion: (index: number) => void;
  onSelectSecondCompanion: (index: number) => void;
  /** the Beasts tab: this beast is ready to evolve (the game pays the shards and plays the film) */
  onEvolveCompanion?: (index: number) => void;
  /** a pat on the head for the beast that is out */
  onPetCompanion?: () => void;
  onFastTravelTo: (x: number, z: number, name: string) => void;
  onTeleportToIsland: (islandIndex: number) => void;
  getIslandProgress: () => { currentIslandIndex: number; unlockedIslandIndex: number };
  getKnownRunes: () => ReadonlySet<string>;
  onToggleMount: () => void;
  onCycleWeather: () => string;
  onSkipTime: () => string;
  onTouchMoveVector: (x: number, z: number) => void;
  onTouchDodge: () => void;
  onTouchJump: () => void;
  onTouchStealthToggle: () => boolean;
  onTouchSprintToggle: () => boolean;
  onTouchSwapWeapon: () => void;
  onTouchPrimaryInteractOrAmbush: () => void;
  onToggleMute: () => boolean;
  /** the score on / off (separate from the sound toggle) */
  onToggleMusic: () => boolean;
  getMusicEnabled: () => boolean;
  /** the how-to-play primer (the dock's scroll) */
  onOpenHelp?: () => void;
  onToggleImpactFrames: () => boolean;
  getImpactFramesEnabled: () => boolean;
  /** the pause / settings panel: the world holds still while it is open */
  onPauseChange?: (paused: boolean) => void;
  getSettings: () => GameSettings;
  onSettingsChanged: (patch: Partial<GameSettings>) => void;
  onUiSound?: (kind: 'tick' | 'tab' | 'select' | 'buy' | 'deny' | 'open' | 'close' | 'equip') => void;
  onBlip?: (voice: number) => void;
  onSpeak?: (role: string, text: string) => number;
  onHush?: () => void;
}

export class UIManager {
  private root: HTMLElement;
  private startModal!: HTMLElement;
  private homeScreen!: HomeScreen;
  private homeRoot!: HTMLElement;
  private newGameConfirm!: HTMLElement;
  private pendingNewGame: (() => void) | null = null;
  private creator: CreatorPanel | null = null;
  private explorationHud!: HTMLElement;
  private challengeOverlay!: HTMLElement;
  private combatRoot!: HTMLElement;
  private resultModal!: HTMLElement;
  private menuModal!: HTMLElement;
  private pauseModal!: HTMLElement;
  private paintPause: () => void = () => {};
  private overlay!: MenuOverlay;
  private dialogue!: DialogueBox;
  private promptKey = '';

  // Exploration HUD refs
  private hudNameEl!: HTMLElement;
  private hudLvlEl!: HTMLElement;
  private hudHpBar!: HTMLElement;
  private hudHpText!: HTMLElement;
  private hudStamBar!: HTMLElement;
  private hudStamText!: HTMLElement;
  private hudXpBar!: HTMLElement;
  private hudXpText!: HTMLElement;
  private hudGoldText!: HTMLElement;
  private hudWeaponText!: HTMLElement;
  private hudCompanionBox!: HTMLElement;
  private hudPetsBtn!: HTMLElement;
  private hudCompassEl!: HTMLElement;
  private hudIslandPill!: HTMLElement;
  private hudClockPill!: HTMLElement;
  private hudRegionName!: HTMLElement;
  private hudRegionSub!: HTMLElement;
  private hudQuestList!: HTMLElement;
  private hudAlertPill!: HTMLElement;
  private hudToastBox!: HTMLElement;
  private hudInteractPrompt!: HTMLElement;
  private hudLootFeed!: HTMLElement;
  private hudOrbChip!: HTMLElement;
  private hudStatPts!: HTMLElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private expandedMapCtx!: CanvasRenderingContext2D;
  private resetMobileControls: () => void = () => {};
  private mapModal!: HTMLElement;
  private mapCenter = { x: 0, z: 0 };
  private mapZoom = 1;
  private mapDetails = false;
  private mapDrag: { id: number; x: number; y: number } | null = null;

  // Combat UI refs
  private turnBannerEl!: HTMLElement;
  private enemyCardEl!: HTMLElement;
  private playerCardEl!: HTMLElement;
  private battleLogEl!: HTMLElement;
  private commandDeckEl!: HTMLElement;
  private currentSubmenu: 'root' | 'skills' | 'companion' | 'items' | 'capture' = 'root';
  private latestCombatState: CombatUIState | null = null;
  private latestCombatManager: CombatManager | null = null;

  private activeMenuTab:
    | 'weapons'
    | 'wardrobe'
    | 'enchant'
    | 'companions'
    | 'realms'
    | 'waygates'
    | 'items'
    | 'stats'
    | 'skills'
    | 'forge'
    | 'shop' = 'weapons';
  private selectedEnchantTarget: { kind: 'weapon' | 'head' | 'body'; idx: number } = {
    kind: 'weapon',
    idx: 0,
  };
  private toastTimeout: number | null = null;

  constructor(
    container: HTMLElement,
    private stats: CharacterStats,
    private weapons: WeaponManager,
    private equipment: EquipmentManager,
    private inventory: InventoryManager,
    private companions: CompanionManager,
    private actions: UIManagerActions
  ) {
    this.root = container;
    this.buildDOM();
    this.overlay = new MenuOverlay(this.menuModal, {
      stats,
      weapons,
      equipment,
      inventory,
      companions,
      getIslandProgress: () => actions.getIslandProgress(),
      getKnownRunes: () => actions.getKnownRunes(),
      onTalentChanged: () => actions.onTalentChanged?.(),
      onSelectActiveCompanion: (i) => actions.onSelectActiveCompanion(i),
      onSelectSecondCompanion: (i) => actions.onSelectSecondCompanion(i),
      onEvolveCompanion: (i) => actions.onEvolveCompanion?.(i),
      onFastTravelTo: (x, z, n) => actions.onFastTravelTo(x, z, n),
      onTeleportToIsland: (i) => actions.onTeleportToIsland(i),
      onToggleMount: () => actions.onToggleMount(),
      getWaygates: () => this.waygateList(),
      toast: (m, ms, icon) => this.showToast(m, ms, icon),
      lootFeed: (t, sub, r) => this.pushLootFeed(t, sub, r),
      sfx: (k) => actions.onUiSound?.(k),
      close: () => this.closeMenuModal(),
    });
    this.dialogue = new DialogueBox(this.root);
  }

  private buildDOM(): void {
    this.root.innerHTML = `
      <!-- The title screen leads into the live character creator. -->
      <div id="home-screen"></div>
      <div id="start-modal" class="modal-backdrop hidden"></div>
      <div id="new-game-confirm" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="new-game-confirm-title" aria-describedby="new-game-confirm-copy">
        <div class="new-game-card">
          <div class="new-game-icon">${glyph('shield', 26)}</div>
          <p class="new-game-kicker">A NEW CHAPTER</p>
          <h2 id="new-game-confirm-title">Begin a new adventure?</h2>
          <p id="new-game-confirm-copy">Your existing save may be overwritten as you progress. Continue your journey instead if you want to keep it.</p>
          <div class="new-game-actions"><button id="new-game-cancel" type="button">Go back</button><button id="new-game-confirm-yes" type="button">Begin anyway</button></div>
        </div>
      </div>

      <!-- EXPLORATION HUD -->
      <div id="exploration-hud" class="hidden">
        <div class="h-tl">
          <div class="h-plate">
            <div class="h-crest"><small>LV</small><b id="hud-lvl">1</b></div>
            <div class="h-bars">
              <div class="h-hp"><i id="hud-hp-bar" class="bar-fill-hp"></i><span class="h-hpn">${glyph('heart', 13)}<b id="hud-hp-text">120</b></span></div>
              <div class="h-thin stam"><i id="hud-stam-bar" class="bar-fill-stam"></i></div>
              <div class="h-thin xp"><i id="hud-xp-bar" class="bar-fill-xp"></i></div>
            </div>
            <button id="hud-weapon-text" class="h-weapon" type="button" aria-label="Pack"></button>
          </div>
          <div class="h-chips">
            <span id="hud-gold-text" class="h-chip gold"></span>
            <span id="hud-orb-chip" class="h-chip"></span>
            <button id="hud-stat-pts" class="h-chip pts hidden" type="button"></button>
            <span id="hud-mount-badge" class="h-chip mount hidden"></span>
          </div>
          <div id="hud-companion-box" class="h-pet hidden"></div>
          <span id="hud-name" class="hidden"></span><span id="hud-stam-text" class="hidden"></span><span id="hud-xp-text" class="hidden"></span>
        </div>

        <div class="h-tc">
          <div id="hud-compass" class="h-compass"></div>
          <div id="hud-alert-pill" class="alert-pill hidden"></div>
          <div id="hud-toast-box" class="h-toast hidden"></div>
        </div>

        <div class="h-tr">
          <div class="h-world-controls">
            <button id="btn-cycle-sky" type="button" title="Change weather (T)" aria-label="Change weather">${glyph('sun', 18)} <span>Weather</span></button>
            <button id="btn-time-skip" type="button" title="Skip time (Y)" aria-label="Skip time">${glyph('clock', 18)} <span>Time</span></button>
          </div>
          <button id="btn-open-map" class="h-mm" type="button" aria-label="Open map" aria-haspopup="dialog"><canvas id="minimap-canvas" width="158" height="158"></canvas></button>
          <div class="h-pills">
            <button id="hud-island-pill" class="h-pill isle" type="button"></button>
            <span id="hud-clock-pill" class="h-pill clk"></span>
          </div>
          <div class="h-region"><span id="hud-region-name"></span><span id="hud-region-sub" class="hidden"></span></div>
          <div id="hud-quest-list" class="h-quests"></div>
        </div>

        <!-- ANIMATED LOOT FEED STACK -->
        <div id="hud-loot-feed" class="h-loot"></div>

        <button id="hud-interact-prompt" class="h-prompt hidden" type="button"></button>

        <!-- DEDICATED MOBILE & TOUCH CONTROLS LAYER -->
        <div id="mobile-touch-controls" class="mobile-touch-layer">
          <!-- Virtual Left Analog Thumbstick -->
          <div id="touch-joystick-zone" class="touch-joystick-zone">
            <div class="touch-joystick-base">
              <div id="touch-joystick-knob" class="touch-joystick-knob"></div>
            </div>
            
          </div>

          <!-- Right Action Cluster -->
          <div class="touch-action-cluster">
            <button id="touch-btn-interact" class="touch-action-btn primary-interact hidden" type="button" aria-label="Interact">${glyph('chat', 22)}<span>Interact</span></button>
            <button id="touch-btn-dodge" class="touch-action-btn dash-btn" type="button" aria-label="Dash">${glyph('bolt', 22)}<span>Dash</span></button>
            <button id="touch-btn-jump" class="touch-action-btn" type="button" aria-label="Jump">${glyph('jump', 22)}<span>Jump</span></button>
            <button id="touch-btn-stealth" class="touch-action-btn" type="button" aria-label="Sneak" aria-pressed="false">${glyph('eye', 22)}<span>Sneak</span></button>
            <button id="touch-btn-more" class="touch-action-btn" type="button" aria-label="More actions" aria-expanded="false">${glyph('swap', 22)}<span>More</span></button>
            <button id="touch-btn-mount" class="touch-action-btn mobile-extra teal-ring" type="button" aria-label="Ride">${glyph('horse', 22)}<span>Ride</span></button>
            <button id="touch-btn-warp" class="touch-action-btn mobile-extra warp-btn" type="button" aria-label="Realms">${glyph('planet', 22)}<span>Realms</span></button>
            <button id="touch-btn-swap" class="touch-action-btn mobile-extra" type="button" aria-label="Swap weapon">${glyph('swap', 22)}<span>Swap</span></button>
            <button id="touch-btn-pet" class="touch-action-btn mobile-extra" type="button" aria-label="Pet companion">${glyph('heart', 22)}<span>Pet</span></button>
          </div>
        </div>

        <div class="h-keys desktop-hint-only">
          <span><kbd>WASD</kbd></span><span><kbd>Q</kbd>${glyph('bolt', 12)}</span><span><kbd>E</kbd>${glyph('chat', 12)}</span><span><kbd>F</kbd>${glyph('sword', 12)}</span><span><kbd>M</kbd>${glyph('horse', 12)}</span>
        </div>
        <div class="h-dock">
          <button id="btn-open-inv" class="dk" data-n="Pack" data-k="I">${glyph('bag', 24)}</button>
          <button id="btn-open-skills" class="dk" data-n="Skills" data-k="K" aria-label="Skills">${glyph('spark', 24)}</button>
          <button id="btn-pause" class="dk" data-n="Pause" data-k="Esc">${glyph('pause', 24)}</button>
          <button id="btn-open-enchant" class="dk" data-n="Runes" data-k="U">${glyph('rune', 24)}</button>
          <button id="btn-open-pets" class="dk" data-n="Beasts" data-k="B">${glyph('paw', 24)}</button>
          <button id="btn-open-realms" class="dk" data-n="Realms" data-k="P">${glyph('planet', 24)}</button>
          <button id="btn-open-waygates" class="dk" data-n="Waygates">${glyph('warp', 24)}</button>
          <button id="btn-open-help" class="dk" data-n="How to play">${glyph('scroll', 24)}</button>
          <i class="sep"></i>
          <button id="btn-quick-save" class="dk" data-n="Save" data-k="F5">${glyph('save', 24)}</button>
          <i class="sep"></i>
          <button id="btn-open-gear" class="hidden" aria-hidden="true"></button>
        </div>
      </div>

      <div id="map-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="map-title">
        <section class="map-card">
          <div class="map-header"><div><small>THE FRONTIER</small><h2 id="map-title">Island map</h2></div>
            <button id="btn-close-map" type="button" aria-label="Close map">×</button></div>
          <canvas id="expanded-map-canvas" width="600" height="600" tabindex="0" aria-label="Island map. Drag to pan, use arrow keys to move and plus or minus to zoom."></canvas>
          <div class="map-tools"><div class="map-legend"><span><i class="map-you"></i>You</span><span><i class="map-objective"></i>Objective</span><span><i class="map-enemy"></i>Danger</span><span><i class="map-gate"></i>Waygate</span><span id="map-detail-legend" hidden><i class="map-beast"></i>Beast · <i class="map-place"></i>Finds &amp; people</span></div><div class="map-zoom"><button type="button" id="map-details" aria-pressed="false">Show details</button><button type="button" id="map-zoom-out" aria-label="Zoom out">−</button><button type="button" id="map-fit">Fit island</button><button type="button" id="map-zoom-in" aria-label="Zoom in">+</button></div></div>
          <p>Drag to explore · Scroll to zoom · North ↑</p>
        </section>
      </div>

      <!-- DUEL CHALLENGE SPLASH -->
      <div id="challenge-overlay" class="hidden">
        <div id="challenge-portrait" class="ch-por hidden"></div>
        <div id="challenge-headline-text" class="challenge-headline"></div>
        <div id="challenge-quote" class="challenge-quote"></div>
      </div>

      <!-- TURN-BASED COMBAT INTERFACE -->
      <div id="combat-ui" class="hidden">
        <div id="combat-turn-banner" class="turn-pill you"></div>
        <div id="combat-enemy-card" class="cb-card cb-enemy"></div>
        <div id="combat-player-card" class="cb-card cb-player"></div>

        <!-- REAL-TIME AEGIS PARRY / PERFECT DODGE OVERLAY -->
        <div id="parry-prompt-overlay" class="parry-prompt-overlay hidden">
          <div class="parry-ring-wrap">
            <div id="parry-shrink-ring" class="parry-shrink-ring"></div>
            <button id="btn-active-parry" type="button" class="parry-core-btn">
              PARRY!
            </button>
          </div>
          <div id="parry-attack-label" class="parry-attack-label"></div>
        </div>

        <div class="combat-bottom-bar">
          <div id="combat-battle-log" class="cb-log"></div>
          <div id="combat-command-deck" class="cb-deck"></div>
        </div>
      </div>

      <!-- VICTORY / DEFEAT MODAL -->
      <div id="result-modal" class="modal-backdrop hidden"></div>

      <!-- INVENTORY / COMPANIONS / STATS / BLACKSMITH / SHOP MODAL -->
      <div id="menu-modal" class="modal-backdrop hidden"></div>

      <!-- PAUSE / SETTINGS -->
      <div id="pause-modal" class="modal-backdrop hidden">
        <div class="pz-box">
          <div class="pz-head">
            <span class="pz-title">${glyph('pause', 18)} Paused</span>
            <button id="pz-close" class="ov-x" type="button" aria-label="Resume">${glyph('close', 16)}</button>
          </div>
          <div class="pz-body">
            <div class="pz-row">
              <span class="pz-lab">${glyph('sound', 16)} Sound</span>
              <input id="pz-sound" class="pz-range" type="range" min="0" max="100" step="1" aria-label="Sound volume" />
              <b id="pz-sound-val" class="pz-val">80</b>
              <button id="pz-sound-on" class="pz-tog" type="button">On</button>
            </div>
            <div class="pz-row">
              <span class="pz-lab">${glyph('music', 16)} Music</span>
              <input id="pz-music" class="pz-range" type="range" min="0" max="100" step="1" aria-label="Music volume" />
              <b id="pz-music-val" class="pz-val">50</b>
              <button id="pz-music-on" class="pz-tog" type="button">On</button>
            </div>
            <div class="pz-row">
              <span class="pz-lab">${glyph('sun', 16)} Shadows</span>
              <button id="pz-shadows" class="pz-tog wide" type="button">On</button>
            </div>
            <div class="pz-row">
              <span class="pz-lab">${glyph('flash', 16)} Impact frames</span>
              <button id="pz-impact" class="pz-tog wide" type="button">On</button>
            </div>
          </div>
          <div class="pz-foot">
            <button id="pz-resume" class="pz-btn primary" type="button">${glyph('play', 14)} Resume</button>
            <button id="pz-save" class="pz-btn" type="button">${glyph('save', 14)} Save</button>
            <button id="pz-help" class="pz-btn" type="button">${glyph('scroll', 14)} How to play</button>
          </div>
          <div class="pz-keys">
            <span><kbd>WASD</kbd> move</span><span><kbd>Q</kbd> dash</span><span><kbd>Space</kbd> jump</span><span><kbd>C</kbd> sneak</span><span><kbd>E</kbd> interact</span><span><kbd>I</kbd> pack</span><span><kbd>Esc</kbd> pause</span>
          </div>
        </div>
      </div>
    `;

    this.startModal = this.root.querySelector('#start-modal')!;
    this.homeRoot = this.root.querySelector('#home-screen')!;
    this.newGameConfirm = this.root.querySelector('#new-game-confirm')!;
    this.explorationHud = this.root.querySelector('#exploration-hud')!;
    this.challengeOverlay = this.root.querySelector('#challenge-overlay')!;
    this.combatRoot = this.root.querySelector('#combat-ui')!;
    this.resultModal = this.root.querySelector('#result-modal')!;
    this.menuModal = this.root.querySelector('#menu-modal')!;
    this.pauseModal = this.root.querySelector('#pause-modal')!;

    this.hudNameEl = this.root.querySelector('#hud-name')!;
    this.hudLvlEl = this.root.querySelector('#hud-lvl')!;
    this.hudHpBar = this.root.querySelector('#hud-hp-bar')!;
    this.hudHpText = this.root.querySelector('#hud-hp-text')!;
    this.hudStamBar = this.root.querySelector('#hud-stam-bar')!;
    this.hudStamText = this.root.querySelector('#hud-stam-text')!;
    this.hudXpBar = this.root.querySelector('#hud-xp-bar')!;
    this.hudXpText = this.root.querySelector('#hud-xp-text')!;
    this.hudGoldText = this.root.querySelector('#hud-gold-text')!;
    this.hudWeaponText = this.root.querySelector('#hud-weapon-text')!;
    this.hudCompanionBox = this.root.querySelector('#hud-companion-box')!;
    this.hudPetsBtn = this.root.querySelector('#btn-open-pets')!;
    this.hudCompassEl = this.root.querySelector('#hud-compass')!;
    this.hudIslandPill = this.root.querySelector('#hud-island-pill')!;
    this.hudClockPill = this.root.querySelector('#hud-clock-pill')!;
    this.hudRegionName = this.root.querySelector('#hud-region-name')!;
    this.hudRegionSub = this.root.querySelector('#hud-region-sub')!;
    this.hudQuestList = this.root.querySelector('#hud-quest-list')!;
    this.hudAlertPill = this.root.querySelector('#hud-alert-pill')!;
    this.hudToastBox = this.root.querySelector('#hud-toast-box')!;
    this.hudInteractPrompt = this.root.querySelector('#hud-interact-prompt')!;
    this.hudLootFeed = this.root.querySelector('#hud-loot-feed')!;
    this.hudOrbChip = this.root.querySelector('#hud-orb-chip')!;
    this.hudStatPts = this.root.querySelector('#hud-stat-pts')!;

    const mmCanvas = this.root.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = mmCanvas.getContext('2d')!;
    this.expandedMapCtx = (this.root.querySelector('#expanded-map-canvas') as HTMLCanvasElement).getContext('2d')!;
    this.mapModal = this.root.querySelector('#map-modal')!;

    this.turnBannerEl = this.root.querySelector('#combat-turn-banner')!;
    this.enemyCardEl = this.root.querySelector('#combat-enemy-card')!;
    this.playerCardEl = this.root.querySelector('#combat-player-card')!;
    this.battleLogEl = this.root.querySelector('#combat-battle-log')!;
    this.commandDeckEl = this.root.querySelector('#combat-command-deck')!;

    this.wireStartScreenEvents();
    this.wireExplorationButtons();
    this.wirePausePanel();
    this.wireCombatKeyboardShortcuts();
  }

  private wireCombatKeyboardShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (this.combatRoot.classList.contains('hidden')) return;
      const st = this.latestCombatState;
      const cm = this.latestCombatManager;
      if (!st || !cm || !st.awaitingPlayerInput) return;

      const clickIfEnabled = (selector: string) => {
        const btn = this.commandDeckEl.querySelector<HTMLButtonElement>(selector);
        if (btn && !btn.disabled) {
          e.preventDefault();
          btn.click();
        }
      };

      if (this.currentSubmenu !== 'root' && (e.code === 'Escape' || e.code === 'Backspace')) {
        clickIfEnabled('#cmd-back');
        return;
      }

      if (st.companionPrompt) {
        const ids = ['cmd-attack', 'cmd-signature', 'cmd-combo', 'cmd-super', 'cmd-hold'];
        const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
        if (idx >= 0) clickIfEnabled('#' + ids[idx]);
        return;
      }
      if (this.currentSubmenu === 'root') {
        if (e.code === 'Digit1') clickIfEnabled('#cmd-attack');
        else if (e.code === 'Digit2') clickIfEnabled('#cmd-skill');
        else if (e.code === 'Digit3') clickIfEnabled('#cmd-companion');
        else if (e.code === 'Digit4') clickIfEnabled('#cmd-item');
        else if (e.code === 'Digit5') clickIfEnabled('#cmd-capture');
        else if (e.code === 'Digit6') clickIfEnabled('#cmd-escape');
        else if (e.code === 'KeyX') clickIfEnabled('#cmd-overdrive');
        else if (e.code === 'KeyZ') clickIfEnabled('#cmd-swap-strike');
      } else {
        const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
        if (idx >= 0) {
          const target = this.currentSubmenu === 'skills'
            ? this.commandDeckEl.querySelector<HTMLButtonElement>(`[data-hotkey="${idx + 1}"]`)
            : this.commandDeckEl.querySelectorAll<HTMLButtonElement>('.deck-grid.skills .dtile')[idx];
          if (target && !target.disabled) {
            e.preventDefault();
            target.click();
          }
        }
      }
    });
  }

  private wireStartScreenEvents(): void {
    const hex = (n: number): string => '#' + n.toString(16).padStart(6, '0');
    const continueGame = (): void => {
      // Recheck at the moment of use in case the save was removed in another tab.
      if (!SaveSystem.hasSave()) { this.homeScreen.show(); this.startModal.classList.add('hidden'); return; }
      if (!this.actions.onContinueSavedGame()) {
        this.startModal.classList.add('hidden');
        this.homeScreen.showError('Unable to load this save. Your saved data has not been overwritten.');
        return;
      }
      this.homeScreen.hide();
      this.startModal.classList.add('hidden');
      this.explorationHud.classList.remove('hidden');
    };
    const closeConfirm = (): void => {
      this.pendingNewGame = null;
      this.newGameConfirm.classList.add('hidden');
      this.startModal.querySelector<HTMLButtonElement>('#btn-begin-adventure')?.focus({ preventScroll: true });
    };
    this.root.querySelector('#new-game-cancel')!.addEventListener('click', closeConfirm);
    this.root.querySelector('#new-game-confirm-yes')!.addEventListener('click', () => {
      const start = this.pendingNewGame;
      this.pendingNewGame = null;
      this.newGameConfirm.classList.add('hidden');
      start?.();
    });
    this.newGameConfirm.addEventListener('click', e => { if (e.target === this.newGameConfirm) closeConfirm(); });
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !this.newGameConfirm.classList.contains('hidden')) { e.preventDefault(); e.stopPropagation(); closeConfirm(); }
    }, true);
    this.creator = new CreatorPanel(this.startModal, {
      preview: (st) => this.actions.onPreviewHero?.(st),
      begin: (st) => {
        const start = (): void => {
          this.startModal.classList.add('hidden');
          this.explorationHud.classList.remove('hidden');
          this.actions.onStartNewGame({
            name: st.name,
            coatColor: hex(st.coat),
            hairColor: hex(st.glow),
            startingWeaponCategory: st.cls === 'marksman' || st.cls === 'mage' || st.cls === 'celestial' ? 'firearm' : 'melee',
            heroClass: st.cls,
            look: st.look,
            startWeapon: st.weapon,
          });
        };
        if (!SaveSystem.hasStoredSave()) { start(); return; }
        this.pendingNewGame = start;
        this.newGameConfirm.classList.remove('hidden');
        this.root.querySelector<HTMLButtonElement>('#new-game-cancel')?.focus({ preventScroll: true });
      },
      cont: continueGame,
      back: () => {
        this.startModal.classList.add('hidden');
        this.homeScreen.show();
        this.actions.onUiSound?.('close');
      },
      pose: (k) => this.actions.onStagePose?.(k),
      voice: (r) => this.actions.onVoicePreview?.(r),
      stage: this.actions.stage,
    });
    this.homeScreen = new HomeScreen(this.homeRoot, () => {
      this.homeScreen.hide();
      this.startModal.classList.remove('hidden');
      this.actions.onUiSound?.('open');
      // The stage was hidden while the title was showing; reset its framing when it becomes measurable.
      this.actions.stage?.setZone(this.startModal.querySelector<HTMLElement>('#stage-zone'), this.startModal.querySelector<HTMLElement>('#hero-plate'), this.startModal.querySelector<HTMLElement>('#stage-bar'));
      this.startModal.querySelector<HTMLButtonElement>('#btn-creator-back')?.focus({ preventScroll: true });
    }, continueGame);
  }

  private wireExplorationButtons(): void {
    this.root.querySelector('#btn-open-realms')!.addEventListener('click', () => {
      this.openMenuModal('realms');
    });
    this.hudIslandPill.addEventListener('click', () => {
      this.openMenuModal('realms');
    });
    this.root.querySelector('#btn-open-inv')!.addEventListener('click', () => {
      this.openMenuModal('weapons');
    });
    this.root.querySelector('#btn-open-gear')!.addEventListener('click', () => {
      this.openMenuModal('wardrobe');
    });
    this.root.querySelector('#btn-open-skills')!.addEventListener('click', () => {
      this.openMenuModal('skills');
    });
    this.root.querySelector('#btn-open-enchant')!.addEventListener('click', () => {
      this.openMenuModal('enchant');
    });
    this.root.querySelector('#btn-open-pets')!.addEventListener('click', () => {
      this.openMenuModal('companions');
    });
    this.root.querySelector('#btn-open-waygates')!.addEventListener('click', () => {
      this.openMenuModal('waygates');
    });
    this.root.querySelector('#btn-open-help')!.addEventListener('click', () => {
      if (!this.isModalOpen()) this.actions.onOpenHelp?.();
    });
    this.root.querySelector('#btn-cycle-sky')!.addEventListener('click', () => {
      const label = this.actions.onCycleWeather();
      this.showToast(label, 1800);
    });
    this.root.querySelector('#btn-time-skip')!.addEventListener('click', () => {
      const label = this.actions.onSkipTime();
      this.showToast(label, 1800);
    });
    this.root.querySelector('#btn-quick-save')!.addEventListener('click', () => {
      this.actions.onSaveRequested();
    });
    this.root.querySelector('#btn-open-map')!.addEventListener('click', () => this.openMap());
    this.root.querySelector('#btn-close-map')!.addEventListener('click', () => this.closeMap());
    const map = this.expandedMapCtx.canvas;
    const zoom = (factor: number): void => { this.mapZoom = THREE.MathUtils.clamp(this.mapZoom * factor, 1, 4); };
    this.root.querySelector('#map-details')!.addEventListener('click', e => {
      this.mapDetails = !this.mapDetails;
      const button = e.currentTarget as HTMLButtonElement;
      button.setAttribute('aria-pressed', String(this.mapDetails));
      button.textContent = this.mapDetails ? 'Hide details' : 'Show details';
      const detailLegend = this.root.querySelector('#map-detail-legend') as HTMLElement;
      detailLegend.hidden = !this.mapDetails;
    });
    this.root.querySelector('#map-zoom-in')!.addEventListener('click', () => zoom(1.35));
    this.root.querySelector('#map-zoom-out')!.addEventListener('click', () => zoom(1 / 1.35));
    this.root.querySelector('#map-fit')!.addEventListener('click', () => { this.mapCenter = { x: 0, z: 0 }; this.mapZoom = 1; });
    map.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
    map.addEventListener('pointerdown', e => { this.mapDrag = { id: e.pointerId, x: e.clientX, y: e.clientY }; map.setPointerCapture(e.pointerId); });
    map.addEventListener('pointermove', e => {
      if (!this.mapDrag || this.mapDrag.id !== e.pointerId) return;
      const rect = map.getBoundingClientRect(), worldPerPixel = (WORLD_BOUND * 2 + 50) / (rect.width * this.mapZoom);
      this.mapCenter.x -= (e.clientX - this.mapDrag.x) * worldPerPixel;
      this.mapCenter.z -= (e.clientY - this.mapDrag.y) * worldPerPixel;
      this.mapCenter.x = THREE.MathUtils.clamp(this.mapCenter.x, -WORLD_BOUND, WORLD_BOUND);
      this.mapCenter.z = THREE.MathUtils.clamp(this.mapCenter.z, -WORLD_BOUND, WORLD_BOUND);
      this.mapDrag.x = e.clientX; this.mapDrag.y = e.clientY;
    });
    const endDrag = (e: PointerEvent): void => { if (this.mapDrag?.id === e.pointerId) this.mapDrag = null; };
    map.addEventListener('pointerup', endDrag); map.addEventListener('pointercancel', endDrag); map.addEventListener('lostpointercapture', endDrag);
    map.addEventListener('keydown', e => {
      const step = 45 / this.mapZoom;
      if (e.key === 'ArrowLeft') this.mapCenter.x -= step;
      else if (e.key === 'ArrowRight') this.mapCenter.x += step;
      else if (e.key === 'ArrowUp') this.mapCenter.z -= step;
      else if (e.key === 'ArrowDown') this.mapCenter.z += step;
      else if (e.key === '+' || e.key === '=') zoom(1.35);
      else if (e.key === '-') zoom(1 / 1.35);
      else return;
      e.preventDefault();
      this.mapCenter.x = THREE.MathUtils.clamp(this.mapCenter.x, -WORLD_BOUND, WORLD_BOUND);
      this.mapCenter.z = THREE.MathUtils.clamp(this.mapCenter.z, -WORLD_BOUND, WORLD_BOUND);
    });
    this.mapModal.addEventListener('pointerdown', (event) => {
      if (event.target === this.mapModal) this.closeMap();
    });
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => {
      if (!this.isModalOpen()) this.openPauseModal();
    });

    // dock tooltips
    const dock = this.root.querySelector('.h-dock') as HTMLElement;
    const dockTip = (el: HTMLElement | null, x: number, y: number): void => {
      if (!el || !el.dataset.n) {
        tooltip().hide();
        return;
      }
      const k = el.dataset.k ? `<span class="plus">${el.dataset.k}</span>` : '';
      tooltip().show(`<div class="tn">${el.dataset.n}${k}</div>`, '#fad673', x, y - 44);
    };
    dock.addEventListener('pointerover', (e) => {
      if ((e as PointerEvent).pointerType === 'touch') return;
      dockTip((e.target as HTMLElement).closest('.dk'), (e as PointerEvent).clientX, (e as PointerEvent).clientY);
    });
    dock.addEventListener('pointerout', () => tooltip().hide());
    dock.addEventListener('click', () => tooltip().hide());
    this.root.querySelector('#hud-weapon-text')!.addEventListener('click', () => this.openMenuModal('weapons'));
    this.root.querySelector('#hud-stat-pts')!.addEventListener('click', () => this.openMenuModal('stats'));

    // Tappable Interaction / Ambush Prompt Pill (works on both mobile & desktop!)
    this.hudInteractPrompt.addEventListener('click', () => {
      this.actions.onTouchPrimaryInteractOrAmbush();
    });

    this.root.querySelectorAll<HTMLButtonElement>('.h-dock .dk[data-n]').forEach(button => button.setAttribute('aria-label', button.dataset.n!));
    this.wireMobileTouchControls();
  }

  private wireMobileTouchControls(): void {
    const joyZone = this.root.querySelector('#touch-joystick-zone') as HTMLElement;
    const joyKnob = this.root.querySelector('#touch-joystick-knob') as HTMLElement;
    let pointer: number | null = null;
    let centerX = 0, centerY = 0, maxRadius = 42;
    const updateStick = (clientX: number, clientY: number): void => {
      const dx=clientX-centerX, dy=clientY-centerY, dist=Math.hypot(dx,dy);
      const clamped=Math.min(maxRadius,dist), ratio=dist > 0 ? clamped/dist : 0;
      const kx=dx*ratio, ky=dy*ratio;
      joyKnob.style.transform=`translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
      // A small dead zone prevents tiny accidental movement on initial touch.
      const strength=Math.max(0,(clamped/maxRadius-.12)/.88);
      this.actions.onTouchMoveVector(dist ? dx/dist*strength : 0, dist ? dy/dist*strength : 0);
    };
    const resetStick = (): void => {
      pointer=null; joyKnob.style.transform='translate(-50%, -50%)';
      this.actions.onTouchMoveVector(0,0);
    };
    this.resetMobileControls = resetStick;
    joyZone.addEventListener('pointerdown', e => {
      if (pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); pointer=e.pointerId;
      const rect=joyZone.getBoundingClientRect(); centerX=rect.left+rect.width/2; centerY=rect.top+rect.height/2;
      maxRadius=Math.min(rect.width,rect.height)*.34;
      joyZone.setPointerCapture(e.pointerId); updateStick(e.clientX,e.clientY);
    });
    joyZone.addEventListener('pointermove', e => { if(e.pointerId===pointer) updateStick(e.clientX,e.clientY); });
    const finish = (e: PointerEvent): void => { if(e.pointerId===pointer) resetStick(); };
    joyZone.addEventListener('pointerup',finish); joyZone.addEventListener('pointercancel',finish);
    joyZone.addEventListener('lostpointercapture',finish);
    window.addEventListener('blur', resetStick);
    document.addEventListener('visibilitychange', () => { if(document.hidden) resetStick(); });
    // A single click handler supports touch, mouse and keyboard without duplicate actions.
    const bindTap = (sel: string, fn: (btn: HTMLButtonElement) => void): void => {
      const btn = this.root.querySelector(sel) as HTMLButtonElement | null;
      btn?.addEventListener('click', e => { e.stopPropagation(); fn(btn); });
    };
    bindTap('#touch-btn-more', btn => {
      const cluster=btn.closest('.touch-action-cluster')!;
      const expanded=cluster.classList.toggle('expanded');
      btn.setAttribute('aria-expanded', String(expanded));
      const label=btn.querySelector('span'); if(label) label.textContent=expanded ? 'Less' : 'More';
    });

    bindTap('#touch-btn-dodge', () => this.actions.onTouchDodge());
    bindTap('#touch-btn-jump', () => this.actions.onTouchJump());
    bindTap('#touch-btn-mount', () => this.actions.onToggleMount());
    bindTap('#touch-btn-warp', () => this.openMenuModal('realms'));
    bindTap('#touch-btn-swap', () => this.actions.onTouchSwapWeapon());
    bindTap('#touch-btn-pet', () => this.actions.onPetCompanion?.());
    bindTap('#touch-btn-interact', () => this.actions.onTouchPrimaryInteractOrAmbush());
    bindTap('#touch-btn-stealth', (btn) => {
      const sneaking = this.actions.onTouchStealthToggle();
      btn.classList.toggle('active-toggle', sneaking);
      btn.setAttribute('aria-pressed', String(sneaking));
    });
  }

  /** Clear a held stick when gameplay yields to a modal or cinematic. */
  public clearTouchInput(): void { this.resetMobileControls(); }

  public setTouchSneakState(active: boolean): void {
    const button = this.root.querySelector('#touch-btn-stealth') as HTMLButtonElement | null;
    if (!button || button.getAttribute('aria-pressed') === String(active)) return;
    button.classList.toggle('active-toggle', active);
    button.setAttribute('aria-pressed', String(active));
  }

  /** talk to somebody: portrait, typed lines, a few choices */
  public openDialogue(
    spec: DialogueSpec,
    script: DlgScript,
    h: { onAct: (act: DlgAct) => void; onNode?: (n: DlgNode) => void; onClose?: () => void }
  ): void {
    this.resetMobileControls();
    this.actions.onModalVisibilityChange(true);
    const hooks: DialogueHooks = {
      onAct: (act, close) => {
        if (act === 'end') close();
        else h.onAct(act);
      },
      onNode: h.onNode,
      onClose: () => {
        this.actions.onModalVisibilityChange(false);
        h.onClose?.();
      },
      blip: (v) => this.actions.onBlip?.(v),
      sfx: (k) => this.actions.onUiSound?.(k),
      speak: (r, t) => this.actions.onSpeak?.(r, t) ?? 0,
      hush: () => this.actions.onHush?.(),
    };
    this.dialogue.open(spec, script, hooks);
  }

  public closeDialogue(): void {
    this.dialogue.close();
  }

  public isDialogueOpen(): boolean {
    return this.dialogue?.isOpen() ?? false;
  }

  /** Whether the live title flythrough, rather than the creator studio, owns the view. */
  public isHomeScreenOpen(): boolean { return !this.homeRoot.classList.contains('hidden'); }

  public isModalOpen(): boolean {
    return (
      this.dialogue?.isOpen() ||
      !this.homeRoot.classList.contains('hidden') ||
      !this.newGameConfirm.classList.contains('hidden') ||
      !this.startModal.classList.contains('hidden') ||
      !this.menuModal.classList.contains('hidden') ||
      !this.resultModal.classList.contains('hidden') ||
      this.isPauseOpen() ||
      this.isMapOpen()
    );
  }

  public isMapOpen(): boolean {
    return !this.mapModal.classList.contains('hidden');
  }

  public openMap(): void {
    if (this.isModalOpen()) return;
    this.resetMobileControls();
    this.mapCenter = { x: 0, z: 0 }; this.mapZoom = 1;
    this.mapModal.classList.remove('hidden');
    this.actions.onModalVisibilityChange(true);
    this.actions.onUiSound?.('open');
    (this.root.querySelector('#btn-close-map') as HTMLButtonElement).focus();
  }

  public closeMap(): void {
    if (!this.isMapOpen()) return;
    this.mapModal.classList.add('hidden');
    this.actions.onModalVisibilityChange(false);
    this.actions.onUiSound?.('close');
    (this.root.querySelector('#btn-open-map') as HTMLButtonElement).focus();
  }

  // ============ PAUSE / SETTINGS ============
  private wirePausePanel(): void {
    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    const sound = q<HTMLInputElement>('#pz-sound');
    const music = q<HTMLInputElement>('#pz-music');
    const tog = (el: HTMLElement, on: boolean): void => {
      el.classList.toggle('off', !on);
      el.textContent = on ? 'On' : 'Off';
    };
    this.paintPause = (): void => {
      const st = this.actions.getSettings();
      sound.value = String(Math.round(st.sound * 100));
      q('#pz-sound-val').textContent = String(Math.round(st.sound * 100));
      music.value = String(Math.round(st.music * 100));
      q('#pz-music-val').textContent = String(Math.round(st.music * 100));
      tog(q('#pz-sound-on'), !st.muted);
      tog(q('#pz-music-on'), st.musicOn);
      tog(q('#pz-shadows'), st.shadows);
      tog(q('#pz-impact'), st.impact);
      sound.classList.toggle('dim', st.muted);
      music.classList.toggle('dim', !st.musicOn);
    };
    const change = (patch: Partial<GameSettings>): void => {
      this.actions.onSettingsChanged(patch);
      this.paintPause();
    };
    sound.addEventListener('input', () => change({ sound: Number(sound.value) / 100 }));
    music.addEventListener('input', () => change({ music: Number(music.value) / 100 }));
    q('#pz-sound-on').addEventListener('click', () => change({ muted: !this.actions.getSettings().muted }));
    q('#pz-music-on').addEventListener('click', () => change({ musicOn: !this.actions.getSettings().musicOn }));
    q('#pz-shadows').addEventListener('click', () => change({ shadows: !this.actions.getSettings().shadows }));
    q('#pz-impact').addEventListener('click', () => change({ impact: !this.actions.getSettings().impact }));
    q('#pz-close').addEventListener('click', () => this.closePauseModal());
    q('#pz-resume').addEventListener('click', () => this.closePauseModal());
    q('#pz-save').addEventListener('click', () => {
      this.actions.onSaveRequested();
      this.showToast('Saved', 1600, 'save');
    });
    q('#pz-help').addEventListener('click', () => {
      this.closePauseModal();
      this.actions.onOpenHelp?.();
    });
    // a click on the dimmed backdrop (not on the card) resumes too
    this.pauseModal.addEventListener('pointerdown', (e) => {
      if (e.target === this.pauseModal) this.closePauseModal();
    });
  }

  public openPauseModal(): void {
    if (this.isPauseOpen() || this.isModalOpen()) return;
    this.resetMobileControls();
    this.hideTooltipNow();
    this.paintPause();
    this.pauseModal.classList.remove('hidden');
    this.actions.onUiSound?.('open');
    this.actions.onModalVisibilityChange(true);
    this.actions.onPauseChange?.(true);
  }

  public closePauseModal(): void {
    if (!this.isPauseOpen()) return;
    this.pauseModal.classList.add('hidden');
    this.actions.onUiSound?.('close');
    this.actions.onModalVisibilityChange(false);
    this.actions.onPauseChange?.(false);
  }

  public isPauseOpen(): boolean {
    return !this.pauseModal.classList.contains('hidden');
  }

  public showToast(msg: string, durationMs = 2600, icon = 'spark'): void {
    const safe = msg.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);
    this.hudToastBox.innerHTML = `${glyph(icon, 18)}<span>${safe}</span>`;
    this.hudToastBox.classList.remove('hidden');
    this.hudToastBox.classList.remove('pop');
    void this.hudToastBox.offsetWidth;
    this.hudToastBox.classList.add('pop');
    if (this.toastTimeout) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.hudToastBox.classList.add('hidden');
    }, durationMs);
  }

  public pushLootFeed(title: string, subtitle: string, rarity: LootRarity = 'Common'): void {
    const card = document.createElement('div');
    card.className = `h-loot-chip ${rarity}`;
    const base = title.replace(/\s*[x×]\s*\d+$/i, '').trim();
    const qty = /[x×]\s*(\d+)$/i.exec(title)?.[1];
    const icon = this.iconForName(base);
    card.title = subtitle;
    card.innerHTML = `${icon ? `<span class="lc-ic">${icon}</span>` : `<span class="lc-ic">${glyph('gem', 22)}</span>`}<b>${base}</b>${qty ? `<em>×${qty}</em>` : ''}`;
    this.hudLootFeed.appendChild(card);

    // Keep max 4 visible cards
    while (this.hudLootFeed.children.length > 4) {
      this.hudLootFeed.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      card.style.opacity = '0';
      card.style.transition = 'opacity 0.35s ease';
      window.setTimeout(() => card.remove(), 360);
    }, 3600);
  }

  /** picture for a loot line, found by display name (items, weapons, hats and armour) */
  private iconForName(name: string): string {
    const it = Object.values(ITEMS_DB).find((i) => i.name === name);
    if (it) return iconImg(itemIcon(it.id), 'ic');
    const w = Object.values(WEAPONS_DB).find((x) => x.name === name);
    if (w) return iconImg(weaponIcon(w, this.stats.heroClass), 'ic');
    const a = Object.values(ARMORS_DB).find((x) => x.name === name);
    if (a) return iconImg(gearIcon(a), 'ic');
    const c = Object.values(COMPANIONS_DB).find((x) => x.name === name);
    if (c) return iconImg(beastIcon(c), 'ic');
    if (/xp/i.test(name)) return glyph('star', 22);
    if (/crown|gold/i.test(name)) return iconImg(itemIcon('crowns'), 'ic');
    return '';
  }

  /** the haul of a lair chest: big picture tiles that pop in one after the other (click to dismiss) */
  public showLairHoard(
    title: string,
    color: number,
    entries: { kind: 'weapon' | 'armor' | 'rune' | 'item' | 'gold' | 'beast'; id: string; qty?: number }[],
    onClose?: () => void
  ): void {
    const hex = `#${color.toString(16).padStart(6, '0')}`;
    const tiles = entries
      .map((e, i) => {
        let ic = '';
        let name = '';
        let rar: LootRarity = 'Mythic';
        if (e.kind === 'weapon') {
          const w = WEAPONS_DB[e.id];
          ic = iconImg(weaponIcon(w, this.stats.heroClass), 'ic big');
          name = w.name;
        } else if (e.kind === 'armor') {
          const a = ARMORS_DB[e.id];
          ic = iconImg(gearIcon(a), 'ic big');
          name = a.name;
        } else if (e.kind === 'rune') {
          const r = ENCHANTMENTS_DB[e.id as keyof typeof ENCHANTMENTS_DB];
          ic = iconImg(runeIcon(e.id, r.glowColor), 'ic big');
          name = r.name;
        } else if (e.kind === 'beast') {
          const b = COMPANIONS_DB[e.id];
          ic = iconImg(beastIcon(b), 'ic big');
          name = b.name;
          rar = b.rarity;
        } else if (e.kind === 'item') {
          ic = iconImg(itemIcon(e.id), 'ic big');
          rar = 'Rare';
        } else {
          ic = iconImg(itemIcon('crowns'), 'ic big');
          rar = 'Masterwork';
        }
        const q = e.qty ? `<em>×${e.qty}</em>` : '';
        return `<div class="lh-tile ${e.kind}" style="--rc:${RARITY_CONFIG[rar].cssColor};animation-delay:${0.25 + i * 0.28}s" title="${name}">${ic}${name ? `<span>${name}</span>` : ''}${q}</div>`;
      })
      .join('');
    const el = document.createElement('div');
    el.className = 'lair-hoard';
    el.style.setProperty('--hc', hex);
    el.innerHTML = `<div class="lh-head">${glyph('gem', 22)}<b>${title}</b></div><div class="lh-row">${tiles}</div>`;
    document.body.appendChild(el);
    let closed = false;
    const kill = (): void => {
      if (closed) return;
      closed = true;
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 450);
      if (onClose) window.setTimeout(onClose, 500);
    };
    el.addEventListener('click', kill);
    window.setTimeout(kill, 9000);
  }

  /** after the hoard: a small card with the next island and two picture buttons (go / stay) */
  public showAscendCard(islandName: string, onGo: () => void): void {
    document.querySelector('.ascend-card')?.remove();
    const el = document.createElement('div');
    el.className = 'ascend-card';
    el.innerHTML = `<span class="ac-ic">${glyph('planet', 30)}</span><b>${islandName}</b>
      <button type="button" class="ac-go" title="${islandName}">${glyph('warp', 22)}</button>
      <button type="button" class="ac-no" title="Stay">${glyph('close', 18)}</button>`;
    document.body.appendChild(el);
    this.actions.onUiSound?.('open');
    const bye = (): void => {
      el.classList.add('out');
      window.setTimeout(() => el.remove(), 320);
    };
    el.querySelector('.ac-go')!.addEventListener('click', () => {
      bye();
      onGo();
    });
    el.querySelector('.ac-no')!.addEventListener('click', bye);
    window.setTimeout(bye, 18000);
  }

  public showChestShowcaseBanner(chestTitle: string, rarity: LootRarity, rewardsList: string[]): void {
    const el = document.createElement('div');
    el.className = 'chest-showcase-popup';
    const chips = rewardsList
      .map((r) => {
        const clean = r.replace(/\s*[x×]\s*\d+$/i, '').trim();
        const q = /[x×]\s*(\d+)$/i.exec(r)?.[1];
        const goldM = /^\+?\s*(\d+)\s*(c|crowns?|gold)/i.exec(r);
        const ic = goldM ? iconImg(itemIcon('crowns'), 'ic') : this.iconForName(clean);
        const label = goldM ? goldM[1] : clean;
        return `<span class="cs-chip">${ic || glyph('gem', 22)}<b>${label}</b>${q ? `<em>×${q}</em>` : ''}</span>`;
      })
      .join('');
    el.innerHTML = `<div class="cs-gem ${rarity}">${glyph('gem', 26)}</div><div class="cs-row">${chips}</div>`;
    el.title = chestTitle;
    document.body.appendChild(el);
    window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.4s ease';
      window.setTimeout(() => el.remove(), 420);
    }, 2600);
  }

  public setAlertBanner(text: string | null, level: 'none' | 'suspicious' | 'approaching'): void {
    if (!text || level === 'none') {
      this.hudAlertPill.classList.add('hidden');
      return;
    }
    this.hudAlertPill.textContent = text;
    this.hudAlertPill.className = `alert-pill ${level}`;
  }

  public setInteractionPrompt(prompt: string | { key: string; icon: string; label: string; sub?: string } | null): void {
    const mobileActBtn = this.root.querySelector('#touch-btn-interact') as HTMLElement | null;
    if (!prompt) {
      this.hudInteractPrompt.classList.add('hidden');
      if (mobileActBtn) mobileActBtn.classList.add('hidden');
      this.promptKey = '';
      return;
    }
    const p = typeof prompt === 'string' ? { key: 'E', icon: 'chat', label: prompt.replace(/\s*\[[A-Z]\]\s*$/, '') } : prompt;
    const sig = `${p.key}|${p.icon}|${p.label}|${p.sub ?? ''}`;
    if (sig !== this.promptKey) {
      this.promptKey = sig;
      this.hudInteractPrompt.innerHTML = `<kbd>${p.key}</kbd>${glyph(p.icon, 20)}<span>${p.label}</span>${p.sub ? `<small>${p.sub}</small>` : ''}`;
      if (mobileActBtn) {
        mobileActBtn.innerHTML = `${glyph(p.icon, 22)}<span>${p.label.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)}</span>`;
        mobileActBtn.setAttribute('aria-label', p.label);
      }
    }
    this.hudInteractPrompt.classList.remove('hidden');
    mobileActBtn?.classList.remove('hidden');
  }

  public updateExplorationHUD(
    region: WorldRegion,
    quests: QuestObjective[],
    playerPos: THREE.Vector3,
    cameraYaw: number,
    playerYaw: number,
    enemies: EnemyAIController[],
    interactables: InteractableObject[],
    staminaPct = 100,
    isMounted = false,
    weatherLabel = 'Golden Frontier',
    clockLabel = '',
    objective: { icon: string; x: number; z: number } | null = null
  ): void {
    const hpNow = Math.round(this.stats.base.hp);
    const lvl = String(this.stats.level);
    if (this.hudLvlEl.textContent !== lvl) this.hudLvlEl.textContent = lvl;
    this.hudHpBar.style.width = `${Math.round(this.stats.hpRatio * 100)}%`;
    this.hudHpBar.classList.toggle('low', this.stats.hpRatio < 0.3);
    this.hudHpText.textContent = `${hpNow}/${this.stats.base.maxHp}`;
    this.hudStamBar.style.width = `${Math.round(staminaPct)}%`;
    this.hudStamBar.classList.toggle('low', staminaPct < 25);
    const xpPct = Math.min(100, Math.round((this.stats.xp / this.stats.xpToNext) * 100));
    this.hudXpBar.style.width = `${xpPct}%`;

    const mountBadge = this.root.querySelector('#hud-mount-badge') as HTMLElement;
    mountBadge.classList.toggle('hidden', !isMounted);
    if (isMounted && !mountBadge.innerHTML) mountBadge.innerHTML = glyph('horse', 16);

    if (this.hudClockPill.textContent !== clockLabel) this.hudClockPill.textContent = clockLabel;
    const islProg = this.actions.getIslandProgress();
    const curIsl = ISLANDS_DB[islProg.currentIslandIndex] || ISLANDS_DB[0];
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][curIsl.index] ?? String(curIsl.index + 1);
    const islName = (curIsl.name.split(': ')[1] ?? curIsl.name).replace(/^The /, '').split(' ').slice(0, 2).join(' ');
    const islHtml = `${glyph('planet', 14)}<b>${roman}</b><span>${islName}</span>`;
    if (this.hudIslandPill.dataset.sig !== islHtml) {
      this.hudIslandPill.dataset.sig = islHtml;
      this.hudIslandPill.innerHTML = islHtml;
    }

    const goldHtml = `${iconImg(itemIcon('crowns'), 'ic')}<b>${this.inventory.gold}</b>`;
    if (this.hudGoldText.dataset.sig !== goldHtml) {
      this.hudGoldText.dataset.sig = goldHtml;
      this.hudGoldText.innerHTML = goldHtml;
    }
    const orbsCount =
      this.inventory.getCount('capture_snare') +
      this.inventory.getCount('silver_snare') +
      this.inventory.getCount('master_snare');
    const orbHtml = `${iconImg(itemIcon('capture_snare'), 'ic')}<b>${orbsCount}</b>`;
    if (this.hudOrbChip.dataset.sig !== orbHtml) {
      this.hudOrbChip.dataset.sig = orbHtml;
      this.hudOrbChip.innerHTML = orbHtml;
    }

    const pts = this.stats.unspentStatPoints;
    this.hudStatPts.classList.toggle('hidden', pts <= 0);
    if (pts > 0) {
      const t = `${glyph('plus', 14)}<b>${pts}</b>`;
      if (this.hudStatPts.dataset.sig !== t) {
        this.hudStatPts.dataset.sig = t;
        this.hudStatPts.innerHTML = t;
      }
    }

    // equipped weapon picture
    const w = this.weapons.equippedWeapon;
    const wSig = `${this.stats.heroClass}|${w.id}|${w.rarity}|${w.visualStyle.primaryColor}|${w.visualStyle.accentColor}|${w.upgradeLevel}`;
    if (this.hudWeaponText.dataset.sig !== wSig) {
      this.hudWeaponText.dataset.sig = wSig;
      this.hudWeaponText.style.setProperty('--rc', RARITY_CONFIG[w.rarity]?.cssColor ?? '#94a3b8');
      this.hudWeaponText.innerHTML = `${iconImg(weaponIcon(w, this.stats.heroClass), 'ic')}${w.upgradeLevel > 0 ? `<u>+${w.upgradeLevel}</u>` : ''}<kbd>R</kbd>`;
    }

    // Active companion: a round portrait with a health ring, nothing else
    const second = this.companions.second?.activeCompanion ?? null;
    const comp = this.companions.activeCompanion ?? second;
    const compDef = this.companions.definitionOf(comp);
    if (comp && compDef) {
      const cHpPct = Math.round((comp.hp / comp.maxHp) * 100);
      const stage = comp.stage ?? 0;
      const sig = `${comp.uid}|${compDef.id}|${stage}|${second?.uid ?? ''}`;
      if (this.hudCompanionBox.dataset.sig !== sig) {
        this.hudCompanionBox.dataset.sig = sig;
        this.hudCompanionBox.innerHTML = `<div class="pet-pic" style="--rc:${RARITY_CONFIG[compDef.rarity]?.cssColor ?? '#2dd4bf'}">${iconImg(beastIcon(compDef), 'ic')}${
          stage > 0 ? `<u class="pet-st">${'I'.repeat(stage)}</u>` : ''
        }</div><div class="pet-bars"><div class="pet-hp"><i></i></div><div class="pet-xp"><i></i></div><span class="pet-lv">Lv ${comp.level}</span>${second && second !== comp ? '<span class="pet-second"></span>' : ''}</div>`;
      }
      const hpEl = this.hudCompanionBox.querySelector('.pet-hp i') as HTMLElement | null;
      if (hpEl) hpEl.style.width = `${cHpPct}%`;
      const xpEl = this.hudCompanionBox.querySelector('.pet-xp i') as HTMLElement | null;
      if (xpEl) xpEl.style.width = `${Math.max(0, Math.min(100, Math.round((comp.xp / Math.max(1, comp.xpToNext)) * 100)))}%`;
      const lvEl = this.hudCompanionBox.querySelector('.pet-lv');
      if (lvEl && lvEl.textContent !== `Lv ${comp.level}`) lvEl.textContent = `Lv ${comp.level}`;
      const secondEl = this.hudCompanionBox.querySelector('.pet-second');
      if (secondEl && second) secondEl.textContent = `+ ${second.nickname} ${second.hp}/${second.maxHp}`;
      this.hudCompanionBox.classList.toggle('evo', this.companions.anyEvolutionReady(this.inventory.getCount('aether_shard')));
      this.hudCompanionBox.classList.remove('hidden');
    } else {
      this.hudCompanionBox.classList.add('hidden');
      this.hudCompanionBox.dataset.sig = '';
    }
    // the Beasts button twinkles while one of them is ready to evolve
    this.hudPetsBtn.classList.toggle('rdy', this.companions.anyEvolutionReady(this.inventory.getCount('aether_shard')));

    // compass tape: current heading, nearest bastion distance
    const deg = (((THREE.MathUtils.radToDeg(-cameraYaw) % 360) + 360) % 360);
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const idx8 = Math.round(deg / 45) % 8;
    const prevDir = dirs[(idx8 + 7) % 8];
    const curDir = dirs[idx8];
    const nextDir = dirs[(idx8 + 1) % 8];
    // the compass points at the next step of the story: Sovereign -> the seal -> the monster -> the hoard
    const ob = objective ?? { icon: 'skull', x: BASTION.x, z: BASTION.z };
    const distCitadel = Math.round(Math.hypot(playerPos.x - ob.x, playerPos.z - ob.z));
    const compassHtml = `<span class="dim">${prevDir}</span><b>${curDir}</b><span class="dim">${nextDir}</span><i></i><span class="bastion">${glyph(ob.icon, 13)}${distCitadel}m</span>`;
    if (this.hudCompassEl.dataset.sig !== compassHtml) {
      this.hudCompassEl.dataset.sig = compassHtml;
      this.hudCompassEl.innerHTML = compassHtml;
    }

    const regionLabel = region.name.includes(' — ') ? region.name.split(' — ')[1] : region.name;
    if (this.hudRegionName.textContent !== regionLabel) this.hudRegionName.textContent = regionLabel;

    // quests: icon + count only
    const boss = ISLANDS_DB[islProg.currentIslandIndex]?.bossOverride.name ?? 'Boss';
    const bossShort = boss.split(' ').slice(-1)[0];
    const brief: Record<string, [string, string]> = {
      capture_beast: ['paw', 'Tame'],
      open_chests: ['gem', 'Chests'],
      defeat_archetype: ['sword', 'Foes'],
      defeat_boss: ['skull', bossShort],
      defeat_monster: ['fang', MONSTER_BY_ISLAND[islProg.currentIslandIndex]?.short ?? 'Monster'],
    };
    const questHtml = quests
      .map((q) => {
        const [ic, label] = brief[q.targetType] ?? ['star', q.title];
        const pips = Array.from({ length: Math.min(q.required, 6) }, (_, i) => `<i class="${i < q.current ? 'on' : ''}"></i>`).join('');
        return `<div class="qi ${q.completed ? 'done' : ''}" title="${q.title}">${glyph(q.completed ? 'check' : ic, 16)}<span>${label}</span><div class="qp">${pips}</div></div>`;
      })
      .join('');
    if (this.hudQuestList.dataset.sig !== questHtml) {
      this.hudQuestList.dataset.sig = questHtml;
      this.hudQuestList.innerHTML = questHtml;
    }

    this.drawMinimap(playerPos, playerYaw, enemies, interactables, ob);
  }

  private drawMinimap(
    playerPos: THREE.Vector3,
    playerYaw: number,
    enemies: EnemyAIController[],
    interactables: InteractableObject[],
    objective: { icon: string; x: number; z: number } | null = null
  ): void {
    this.paintMap(this.minimapCtx, 1.05, playerPos, playerYaw, enemies, interactables, objective);
    if (this.isMapOpen()) this.paintIslandMap(playerPos, playerYaw, enemies, interactables, objective);
  }

  /** A quiet, full-island overview: essential landmarks only; the HUD minimap retains nearby detail. */
  private paintIslandMap(player: THREE.Vector3, yaw: number, enemies: EnemyAIController[], interactables: InteractableObject[], objective: { x: number; z: number } | null): void {
    const ctx = this.expandedMapCtx, size = ctx.canvas.width, half = size / 2;
    const scale = size / (WORLD_BOUND * 2 + 50) * this.mapZoom;
    const point = (x: number, z: number) => ({ x: half + (x - this.mapCenter.x) * scale, y: half + (z - this.mapCenter.z) * scale });
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,size,size);
    ctx.fillStyle = '#0c1a26'; ctx.fillRect(0,0,size,size);
    const tl = point(-WORLD_BOUND,-WORLD_BOUND), br = point(WORLD_BOUND,WORLD_BOUND);
    ctx.fillStyle = '#263c38'; ctx.fillRect(tl.x,tl.y,br.x-tl.x,br.y-tl.y);
    ctx.strokeStyle = '#52716b'; ctx.lineWidth = 2; ctx.strokeRect(tl.x,tl.y,br.x-tl.x,br.y-tl.y);
    ctx.beginPath(); LAIR_PATH.forEach(([x,z],i) => { const p=point(x,z); if(i===0) ctx.moveTo(p.x,p.y); else ctx.lineTo(p.x,p.y); });
    ctx.strokeStyle = 'rgba(216,200,151,.45)'; ctx.lineWidth = 3; ctx.setLineDash([8,7]); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(225,154,103,.65)'; ctx.lineWidth = 2; ctx.setLineDash([5,5]);
    for (const route of BASTION_ROUTES) {
      ctx.beginPath(); route.forEach(([x,z],i) => { const p=point(x,z); if(i===0) ctx.moveTo(p.x,p.y); else ctx.lineTo(p.x,p.y); }); ctx.stroke();
    }
    ctx.setLineDash([]);
    const label = (x:number,z:number,text:string,color:string):void => {
      const p=point(x,z); if(p.x<12||p.x>size-12||p.y<12||p.y>size-12)return;
      ctx.fillStyle=color; ctx.beginPath(); ctx.arc(p.x,p.y,6,0,Math.PI*2); ctx.fill();
      ctx.font='600 15px sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#ecf1eb'; ctx.fillText(text,p.x,p.y-13);
    };
    label(0,6,'Haven','#8ad8ea'); label(BASTION.x,BASTION.z,'Bastion','#ed9c80'); for (const g of BASTION_GUARDIANS) label(g.x,g.z,g.name,'#e2b66d'); label(DEN_X,DEN_Z,'Lair','#e8bc89');
    for(const inter of interactables) if(inter.type==='waygate'&&!inter.used&&!inter.done) {
      const p=point(inter.position.x,inter.position.z); if(p.x<0||p.x>size||p.y<0||p.y>size)continue;
      ctx.strokeStyle='#7fd8ee'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(p.x,p.y,6,0,Math.PI*2); ctx.stroke();
    }
    if (this.mapDetails) {
      // Optional smaller marks expose the rest of the island without crowding the default view.
      for (const inter of interactables) {
        if (inter.used || inter.done || inter.type === 'waygate') continue;
        const p=point(inter.position.x,inter.position.z); if(p.x<3||p.x>size-3||p.y<3||p.y>size-3) continue;
        ctx.fillStyle='#d9c78f'; ctx.fillRect(p.x-2.5,p.y-2.5,5,5);
      }
      for (const e of enemies) {
        if(e.state==='defeated'||e.isMonster||e.def.isBoss) continue;
        const p=point(e.position.x,e.position.z); if(p.x<3||p.x>size-3||p.y<3||p.y>size-3) continue;
        ctx.fillStyle=e.isWildBeast ? '#5bd1be' : '#dc8078'; ctx.beginPath(); ctx.arc(p.x,p.y,3,0,Math.PI*2); ctx.fill();
      }
    }
    // The overview highlights major threats, not every nearby patrol or collectible.
    for(const e of enemies) if(e.state!=='defeated'&&(e.isMonster||e.def.isBoss)) {
      const p=point(e.position.x,e.position.z); if(p.x<0||p.x>size||p.y<0||p.y>size)continue;
      ctx.fillStyle='#e87b70'; ctx.fillRect(p.x-4,p.y-4,8,8);
    }
    if(objective) { const p=point(objective.x,objective.z); ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(Math.PI/4); ctx.fillStyle='#ffd77b'; ctx.fillRect(-6,-6,12,12); ctx.restore(); }
    const me=point(player.x,player.z); ctx.save(); ctx.translate(me.x,me.y); ctx.rotate(Math.atan2(Math.sin(yaw),-Math.cos(yaw))); ctx.fillStyle='#ffffff'; ctx.beginPath(); ctx.moveTo(0,-9); ctx.lineTo(7,7); ctx.lineTo(-7,7); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.restore();
  }

  private paintMap(
    ctx: CanvasRenderingContext2D, scale: number, playerPos: THREE.Vector3, playerYaw: number,
    enemies: EnemyAIController[], interactables: InteractableObject[], objective: { icon: string; x: number; z: number } | null
  ): void {
    const w = 158;
    const h = 158;
    // The expanded canvas is rendered at native resolution, but covers a wider area of the world.
    ctx.save();
    ctx.setTransform(ctx.canvas.width / w, 0, 0, ctx.canvas.height / h, 0, 0);
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);
    const bgGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, cx);
    bgGrad.addColorStop(0, '#132033');
    bgGrad.addColorStop(1, '#070b13');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Astrolabe concentric range rings + crosshair axes
    ctx.strokeStyle = 'rgba(212, 163, 56, 0.14)';
    ctx.lineWidth = 1;
    for (const r of [26, 52, 74]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, 6);
    ctx.lineTo(cx, h - 6);
    ctx.moveTo(6, cy);
    ctx.lineTo(w - 6, cy);
    ctx.stroke();

    const toMini = (wx: number, wz: number) => ({
      x: cx + (wx - playerPos.x) * scale,
      y: cy + (wz - playerPos.z) * scale,
    });

    // Safe Haven ring & Boss Citadel ring
    const townPt = toMini(0, 6);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(townPt.x, townPt.y, 19 * scale, 0, Math.PI * 2);
    ctx.stroke();

    const bossPt = toMini(BASTION.x, BASTION.z);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.beginPath();
    ctx.arc(bossPt.x, bossPt.y, 18 * scale, 0, Math.PI * 2);
    ctx.stroke();
    if (ctx === this.expandedMapCtx) {
      ctx.font = 'bold 4px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(195, 224, 236, .8)';
      ctx.fillText('N', cx, 6);
      if (townPt.x > 9 && townPt.x < w - 9 && townPt.y > 9 && townPt.y < h - 9) {
        ctx.fillStyle = '#9ddff5';
        ctx.fillText('HAVEN', townPt.x, townPt.y + 19 * scale + 6);
      }
      if (bossPt.x > 9 && bossPt.x < w - 9 && bossPt.y > 9 && bossPt.y < h - 9) {
        ctx.fillStyle = '#fca5a5';
        ctx.fillText('CITADEL', bossPt.x, bossPt.y + 18 * scale + 6);
      }
    }

    // the next step of the story: a pulsing gold marker (an arrow on the rim when it is out of range)
    if (objective) {
      const op = toMini(objective.x, objective.z);
      const dx = op.x - cx;
      const dy = op.y - cy;
      const dd = Math.hypot(dx, dy);
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
      ctx.save();
      ctx.strokeStyle = `rgba(250, 214, 115, ${0.55 + pulse * 0.45})`;
      ctx.fillStyle = 'rgba(250, 214, 115, 0.9)';
      ctx.lineWidth = 2;
      if (dd < 66) {
        ctx.beginPath();
        ctx.arc(op.x, op.y, 5 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(op.x, op.y - 4);
        ctx.lineTo(op.x + 3.5, op.y);
        ctx.lineTo(op.x, op.y + 4);
        ctx.lineTo(op.x - 3.5, op.y);
        ctx.closePath();
        ctx.fill();
      } else {
        const a = Math.atan2(dy, dx);
        const ex = cx + Math.cos(a) * 68;
        const ey = cy + Math.sin(a) * 68;
        ctx.translate(ex, ey);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Chests, Aether Veins & Campfires
    for (const inter of interactables) {
      if (inter.used || inter.done) continue;
      const p = toMini(inter.position.x, inter.position.z);
      if (p.x < 4 || p.x > w - 4 || p.y < 4 || p.y > h - 4) continue;

      if (inter.type === 'chest') {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
      } else if (inter.type === 'aether_vein') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      } else if (inter.type === 'campfire') {
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (inter.type === 'waygate') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (inter.type === 'astral_nexus') {
        ctx.strokeStyle = '#e879f9';
        ctx.fillStyle = 'rgba(232, 121, 249, 0.38)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (inter.type === 'colosseum_gauntlet') {
        ctx.strokeStyle = '#ef4444';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (inter.type === 'aether_ring_trial') {
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.8, 0, Math.PI * 2);
        ctx.stroke();
      } else if (inter.type === 'moon_pond') {
        ctx.strokeStyle = '#a8fff0';
        ctx.fillStyle = 'rgba(168, 255, 240, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Enemies (Teal dot for Tamable Wild Beasts, Red for Human Duelists, Orange for Boss)
    for (const e of enemies) {
      if (e.state === 'defeated') continue;
      const ep = toMini(e.position.x, e.position.z);
      if (ep.x < -8 || ep.x > w + 8 || ep.y < -8 || ep.y > h + 8) continue;

      ctx.fillStyle = e.isMonster ? '#e879f9' : e.def.isBoss ? '#f97316' : e.isWildBeast ? '#2dd4bf' : '#ef4444';
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, e.isMonster ? 5.8 : e.def.isBoss ? 4.8 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Companion green dot beside player
    if (this.companions.activeCompanion) {
      const cp = toMini(this.companions.worldPosition.x, this.companions.worldPosition.z);
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player directional arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(Math.sin(playerYaw), -Math.cos(playerYaw)));
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4.2, 4.2);
    ctx.lineTo(-4.2, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  private bossLineTimer = 0;
  private bossLineHide = 0;

  /** a Sovereign speaks mid-fight: portrait + typed line */
  public showBossLine(kind: BossKind, text: string, island: number, name: string): void {
    if (!text) return;
    let el = this.root.querySelector('#boss-line') as HTMLElement | null;
    if (!el) {
      el = document.createElement('div');
      el.id = 'boss-line';
      this.root.appendChild(el);
    }
    el.className = `boss-line ${kind}`;
    el.innerHTML = `<div class="bl-por"><img alt="" src="${bossPortrait(island)}" /></div><div class="bl-body"><b>${name}</b><span class="bl-text"></span></div>`;
    const t = el.querySelector('.bl-text') as HTMLElement;
    const chars = [...text];
    let i = 0;
    window.clearInterval(this.bossLineTimer);
    window.clearTimeout(this.bossLineHide);
    this.bossLineTimer = window.setInterval(() => {
      i++;
      t.textContent = chars.slice(0, i).join('');
      if (i % 2 === 0) this.actions.onBlip?.(0.2 + (i % 5) * 0.015);
      if (i >= chars.length) window.clearInterval(this.bossLineTimer);
    }, 24);
    this.bossLineHide = window.setTimeout(() => el!.classList.add('hidden'), Math.max(3000, chars.length * 75));
  }

  public showChallengeSplash(enemy: EnemyAIController, isAmbush = false): void {
    this.closeMap();
    this.explorationHud.classList.add('hidden');
    const headEl = this.challengeOverlay.querySelector('#challenge-headline-text')!;
    headEl.innerHTML = isAmbush
      ? `${glyph('flash', 30)}<span>Ambush!</span>`
      : enemy.def.hostileCreatureId
      ? `${glyph('fang', 30)}<span>${enemy.def.name}</span>`
      : enemy.isWildBeast
      ? `${glyph('paw', 30)}<span>Wild beast</span>`
      : enemy.isMonster
      ? `${glyph('fang', 30)}<span>${enemy.def.name}</span>`
      : enemy.def.isBoss
      ? `${glyph('skull', 30)}<span>${enemy.def.name}</span>`
      : `${glyph('sword', 30)}<span>Duel!</span>`;
    const quoteEl = this.challengeOverlay.querySelector('#challenge-quote')!;
    quoteEl.textContent = isAmbush || enemy.isWildBeast ? '' : `“${enemy.def.challengeQuote}”`;
    quoteEl.classList.toggle('boss', !!enemy.def.isBoss);
    const por = this.challengeOverlay.querySelector('#challenge-portrait') as HTMLElement;
    if (enemy.def.isBoss && enemy.def.bossIsland !== undefined && !isAmbush) {
      por.innerHTML = `<img alt="" src="${bossPortrait(enemy.def.bossIsland)}" />`;
      por.classList.remove('hidden');
    } else if (enemy.isMonster && enemy.def.monsterId) {
      por.innerHTML = `<img alt="" src="${monsterPortrait(enemy.def.monsterId)}" />`;
      por.classList.remove('hidden');
    } else {
      por.classList.add('hidden');
    }
    this.challengeOverlay.classList.remove('hidden');
  }

  public enterCombatUI(state: CombatUIState, combatManager: CombatManager): void {
    this.resetMobileControls();
    this.challengeOverlay.classList.add('hidden');
    this.explorationHud.classList.add('hidden');
    this.battleLogEl.innerHTML = '';
    this.currentSubmenu = 'root';
    this.combatRoot.classList.remove('hidden');
    this.renderCombatState(state, combatManager);
  }

  public exitCombatUI(): void {
    this.challengeOverlay.classList.add('hidden');
    this.combatRoot.classList.add('hidden');
    this.resultModal.classList.add('hidden');
    this.explorationHud.classList.remove('hidden');
  }

  public appendBattleLog(
    message: string,
    emphasis: 'normal' | 'crit' | 'miss' | 'status' | 'system' = 'normal'
  ): void {
    const short = this.shortLog(message);
    if (!short) return;
    const div = document.createElement('div');
    div.className = `log-line ${emphasis} ${short.who}`;
    div.innerHTML = `${glyph(short.icon, 14)}<span>${short.text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)}</span>`;
    this.battleLogEl.appendChild(div);
    while (this.battleLogEl.children.length > 3) this.battleLogEl.firstElementChild?.remove();
    window.setTimeout(() => {
      div.classList.add('old');
      window.setTimeout(() => div.remove(), 600);
    }, 4200);
  }

  /** every long combat sentence boiled down to an icon and a word or two; null = not worth a line */
  private shortLog(raw: string): { icon: string; text: string; who: 'me' | 'foe' | 'sys' } | null {
    const me = this.stats.name;
    const last = (n: string): string => (n === me ? 'You' : n.split(' ').slice(-1)[0]);
    const m = (re: RegExp): RegExpExecArray | null => re.exec(raw);
    let r: RegExpExecArray | null;
    const out = (icon: string, text: string, who: 'me' | 'foe' | 'sys' = 'sys') => ({ icon, text, who });
    if (/^STEALTH AMBUSH/.test(raw)) return out('sword', 'Ambush', 'me');
    if (/^Duel initiated|^Wild Beast Encounter/.test(raw)) return null;
    if (/fights at your side/.test(raw)) return null;
    if (/requires 100% Resonance/.test(raw)) return out('bolt', 'Not charged');
    if ((r = m(/on cooldown for (\d+)/)) || (r = m(/on cooldown \((\d+)T\)/))) return out('clock', `Cooldown ${r[1]}`);
    if (/none of that item left/.test(raw)) return out('bag', 'None left');
    if (/can only tame Wild/.test(raw)) return out('paw', 'Beasts only');
    if (/No active battle-ready companion/.test(raw)) return out('paw', 'No beast');
    if (/Cannot escape from a Boss/.test(raw)) return out('lock', 'No escape');
    if (/is STUNNED and cannot act/.test(raw)) return out('spark', 'Stunned');
    if ((r = m(/\((\d+)% Capture Chance\)/))) return out('paw', `Capture ${r[1]}%`, 'me');
    if ((r = m(/^GOTCHA! (.+?) was tamed/))) return out('star', r[1], 'me');
    if (/broke free from/.test(raw)) return out('paw', 'Broke free', 'foe');
    if ((r = m(/disengage \((\d+)%/))) return out('bolt', `Flee ${r[1]}%`, 'me');
    if (/^Escaped safely|^Vanished/.test(raw)) return out('bolt', 'Escaped', 'me');
    if (/^Could not escape/.test(raw)) return out('lock', 'Cut off', 'foe');
    if (/blows away the smoke/.test(raw)) return out('lock', 'No escape', 'foe');
    if (/restored full HP and Bond/.test(raw)) return out('heart', 'Fed', 'me');
    if ((r = m(/(?:recovers|restores) (\d+) HP/))) return out('heart', `+${r[1]}`, 'me');
    if (/cured negative ailments/.test(raw)) return out('heart', 'Cured', 'me');
    if ((r = m(/'s (\w+) (?:rose sharply|increased)!/))) return out('bolt', `${r[1][0]}${r[1].slice(1).toLowerCase()} up`, raw.startsWith(me) ? 'me' : 'foe');
    if (/readies an iron Counter Stance/.test(raw)) return out('shield', 'Counter stance', 'me');
    if (/THE ATTACK MISSED/.test(raw)) return out('target', 'Miss');
    if (/PERFECT AEGIS PARRY/.test(raw)) return out('shield', 'Perfect parry', 'me');
    if (/Quick Sidestep/.test(raw)) return out('shield', 'Sidestep', 'me');
    if (/GUARD SHATTERED/.test(raw)) return out('crit', 'Guard break');
    if ((r = m(/^CRITICAL HIT! (.+?) takes (\d+) damage!(?: \((\d+)-Hit Chain!\))?/)))
      return out('crit', `${last(r[1])} −${r[2]}${r[3] ? ` ×${r[3]}` : ''}`, r[1] === me ? 'foe' : 'me');
    if ((r = m(/^(.+?) takes (\d+) damage\./))) return out('sword', `${last(r[1])} −${r[2]}`, r[1] === me ? 'foe' : 'me');
    if ((r = m(/AEGIS RIPOSTE! .+? counters for (\d+)/))) return out('shield', `Riposte −${r[1]}`, 'me');
    if ((r = m(/siphons \+(\d+) HP/))) return out('heart', `+${r[1]}`, 'me');
    if ((r = m(/Enchantment inflicts (.+?) on/))) return out('rune', r[1], 'me');
    if ((r = m(/reflects (\d+) damage/))) return out('shield', `Reflect −${r[1]}`);
    if ((r = m(/^COUNTER STANCE! .+? for (\d+) damage/))) return out('shield', `Counter −${r[1]}`);
    if (/Stance-Swap from/.test(raw)) return out('swap', 'Stance swap', 'me');
    if ((r = m(/^(.+?) follows up with a loyal strike for (\d+)/))) return out('paw', `${r[1].split(' ').slice(-1)[0]} −${r[2]}`, 'me');
    if ((r = m(/^(.+?) gained (.+?)!$/))) return out('spark', r[2], r[1] === me ? 'me' : 'foe');
    if ((r = m(/^(.+?) uses (.+?)!$/))) {
      const mover = r[1] === me;
      const label = /\bAttack$/.test(r[2]) ? 'Attack' : r[2];
      return out(mover ? 'sword' : 'skull', label, mover ? 'me' : 'foe');
    }
    const t = raw.replace(/[^\x20-\x7E]/g, '').replace(/!+/g, '').trim();
    return out('spark', t.length > 30 ? `${t.slice(0, 29)}…` : t);
  }

  /** the long banner strings from the combat manager, boiled down to a word or two */
  private shortBanner(raw: string): { text: string; icon: string; tone: 'you' | 'foe' | 'alert' | 'ally' } {
    const up = raw.toUpperCase();
    if (up.includes('PARRY')) return { text: 'Parry!', icon: 'shield', tone: 'alert' };
    if (up.includes('STANCE-SWAP')) return { text: 'Swap combo', icon: 'swap', tone: 'you' };
    if (up.startsWith('OVERDRIVE')) return { text: raw.split(':')[1]?.trim() || 'Overdrive', icon: 'bolt', tone: 'you' };
    if (up.startsWith('COMPANION') || up.startsWith('ALLY')) return { text: raw.split(':')[1]?.trim() ?? 'Ally', icon: 'paw', tone: 'ally' };
    if (up.includes('YOUR TURN') || up.includes('YOUR ACTION')) return { text: 'Your turn', icon: 'sword', tone: 'you' };
    if (up.endsWith(' ACTS')) {
      const name = raw.slice(0, -5);
      return { text: name, icon: 'skull', tone: name.toUpperCase() === this.stats.name.toUpperCase() ? 'you' : 'foe' };
    }
    return { text: raw.replace(/[⚡]/g, '').trim(), icon: 'spark', tone: 'you' };
  }

  /**
   * Real-time Interactive Aegis Parry / Perfect Dodge Window!
   * When an enemy attacks, a glowing timing ring shrinks onto the central Parry Shield.
   * Pressing [Space], [Q], or tapping the shield inside the sweet spot triggers a PERFECT PARRY (-80% Dmg + Riposte)!
   */
  public promptReactionDefense(attackName: string, windowMs = 780): Promise<'parry' | 'graze' | 'none'> {
    return new Promise((resolve) => {
      const overlay = this.root.querySelector('#parry-prompt-overlay') as HTMLElement;
      const ring = this.root.querySelector('#parry-shrink-ring') as HTMLElement;
      const btn = this.root.querySelector('#btn-active-parry') as HTMLButtonElement;
      const label = this.root.querySelector('#parry-attack-label') as HTMLElement;
      if (!overlay || !ring || !btn) {
        resolve('none');
        return;
      }

      label.textContent = attackName;
      overlay.classList.remove('hidden');
      ring.style.transition = 'none';
      ring.style.transform = 'translate(-50%, -50%) scale(2.15)';
      ring.style.borderColor = '#38bdf8';

      requestAnimationFrame(() => {
        ring.style.transition = `transform ${windowMs}ms linear, border-color ${windowMs}ms linear`;
        ring.style.transform = 'translate(-50%, -50%) scale(0.88)';
        ring.style.borderColor = '#fde047';
      });

      const startT = performance.now();
      let settled = false;

      const finish = (res: 'parry' | 'graze' | 'none') => {
        if (settled) return;
        settled = true;
        overlay.classList.add('hidden');
        window.removeEventListener('keydown', onKey);
        btn.removeEventListener('pointerdown', onTap);
        resolve(res);
      };

      const evaluateTiming = () => {
        const ratio = (performance.now() - startT) / windowMs;
        // Sweet spot is 0.42..0.98 (generous & super satisfying!), early press is Sidestep Graze!
        if (ratio >= 0.4 && ratio <= 0.99) {
          finish('parry');
        } else {
          finish('graze');
        }
      };

      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Space' || e.code === 'KeyQ' || e.code === 'KeyE') {
          e.preventDefault();
          evaluateTiming();
        }
      };
      const onTap = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        evaluateTiming();
      };

      window.addEventListener('keydown', onKey);
      btn.addEventListener('pointerdown', onTap);

      window.setTimeout(() => {
        finish('none');
      }, windowMs);
    });
  }

  public renderCombatState(state: CombatUIState, combatManager: CombatManager): void {
    this.latestCombatState = state;
    this.latestCombatManager = combatManager;
    const bn = this.shortBanner(state.activeActorBanner);
    this.turnBannerEl.className = `turn-pill ${bn.tone}`;
    this.turnBannerEl.innerHTML = `<small>ROUND ${state.turnNumber}</small>${glyph(bn.icon, 16)}<span>${bn.text}</span>`;

    const ePct = Math.max(0, Math.round((state.enemyHp / state.enemyMaxHp) * 100));
    const pPct = Math.max(0, Math.round((state.playerHp / state.playerMaxHp) * 100));
    const poisePct = Math.max(0, Math.round((state.enemyPoise / state.enemyMaxPoise) * 100));
    const kindIcon = state.isMonster ? 'fang' : state.isBoss ? 'skull' : state.isWildBeast ? 'paw' : 'sword';

    this.enemyCardEl.className = `cb-card cb-enemy ${state.isWildBeast ? 'wild' : ''} ${state.isBoss ? 'boss' : ''}`;
    this.enemyCardEl.innerHTML = `
      <div class="cb-name">${glyph(kindIcon, 17)}<b>${state.enemyName}</b><span class="lvl">Lv ${state.enemyLevel}</span></div>
      <div class="cb-hp"><i style="width:${ePct}%"></i><span>${state.enemyHp}/${state.enemyMaxHp}</span></div>
      <div class="cb-poise ${state.enemyStaggered ? 'broken' : ''}">${glyph(state.enemyStaggered ? 'flash' : 'shield', 13)}<div class="trk"><i style="width:${poisePct}%"></i></div></div>
      <div class="cb-chips">
        ${state.isWildBeast && state.estimatedCatchChance !== undefined ? `<span class="chip pos">${iconImg(itemIcon('capture_snare'), 'ic mini')}${state.estimatedCatchChance}%</span>` : ''}
        ${state.bossPhase2 ? `<span class="chip neg">${glyph('flash', 13)}II</span>` : ''}
        ${state.enemyLevel > state.playerLevel + 3 ? `<span class="chip danger" title="Your damage is reduced against higher-level foes">LEVEL GAP +${state.enemyLevel - state.playerLevel}</span>` : ''}
        ${this.renderChips(state.enemyStatuses, state.enemyStages)}
      </div>
    `;

    const od = Math.max(0, Math.min(100, Math.round(state.playerOverdrive)));
    const chain = state.playerComboCount > 1 ? `<span class="chip gold">${glyph('flash', 13)}×${state.playerComboCount}</span>` : '';
    const ci = state.companionInfo;
    this.playerCardEl.className = 'cb-card cb-player';
    this.playerCardEl.innerHTML = `
      <div class="cb-name"><b>${state.playerName}</b><span class="lvl">Lv ${state.playerLevel}</span></div>
      <div class="cb-hp"><i style="width:${pPct}%"></i><span>${state.playerHp}/${state.playerMaxHp}</span></div>
      <div class="cb-od ${od >= 100 ? 'ready' : ''}">${glyph('bolt', 13)}<div class="trk"><i style="width:${od}%"></i></div><b>${od}</b></div>
      <div class="cb-chips">
        ${chain}
        ${ci ? `<span class="chip ally">${glyph('paw', 13)}${ci.nickname}</span>` : ''}
        ${this.companions.second?.activeCompanion ? `<span class="chip ally">${glyph('paw', 13)}${this.companions.second.activeCompanion.nickname}</span>` : ''}
        ${this.renderChips(state.playerStatuses, state.playerStages)}
      </div>
    `;

    this.renderCommandDeck(state, combatManager);
  }

  private renderChips(statuses: StatusEffectInstance[], stages: StatStageModifiers): string {
    const chips: string[] = [];
    const negIds = new Set(['bleeding', 'stunned', 'weakened', 'exposed']);
    const statusIcon: Record<string, string> = { bleeding: 'heart', stunned: 'flash', weakened: 'sword', exposed: 'shield' };
    for (const s of statuses) {
      const cls = negIds.has(s.id) ? 'neg' : 'pos';
      chips.push(`<span class="chip ${cls}" data-t="${s.name}" data-d="${s.description.replace(/"/g, '&quot;')}">${glyph(statusIcon[s.id] ?? 'spark', 13)}${s.turnsRemaining}</span>`);
    }
    const labels: [keyof StatStageModifiers, string][] = [
      ['attack', 'sword'],
      ['defense', 'shield'],
      ['speed', 'bolt'],
      ['accuracy', 'target'],
      ['critChance', 'crit'],
    ];
    for (const [k, ic] of labels) {
      const val = stages[k];
      if (val !== 0) {
        const cls = val > 0 ? 'pos' : 'neg';
        chips.push(`<span class="chip ${cls}" data-t="${String(k)}">${glyph(ic, 13)}${val > 0 ? '+' : ''}${val}</span>`);
      }
    }
    return chips.join('');
  }

  /** skill picture: one glyph per animation family */
  private skillGlyph(anim: string): string {
    const m: Record<string, string> = {
      shoot: 'target', rapid_shoot: 'target', snipe: 'target', fan_fire: 'flash', jump_shot: 'target',
      slash: 'sword', heavy_slash: 'hammer', thrust: 'sword', jump_slash: 'sword', spin_slash: 'flash', stance: 'shield', buff: 'star',
    };
    // the families of the classes read as their own pictures
    const sub = this.weapons.equippedWeapon.subType;
    if (sub === 'Light' && (m[anim] === 'target' || m[anim] === 'flash')) return 'spark';
    if (sub === 'Staff' && m[anim] === 'target') return 'w_staff';
    if (sub === 'Staff' && m[anim] === 'flash') return 'spark';
    if (sub === 'Bow' && m[anim] === 'target') return 'w_bow';
    if (sub === 'Gauntlet') return anim === 'stance' || anim === 'buff' ? m[anim] : 'w_fist';
    if (sub === 'Spear' && m[anim] === 'sword') return 'w_spear';
    if (sub === 'Wraith Blades' && m[anim] === 'sword') return 'w_blades';
    return m[anim] ?? 'sword';
  }

  private deckTile(o: { id?: string; icon?: string; img?: string; label: string; key?: string; cls?: string; disabled?: boolean; data?: Record<string, string>; chips?: string; tip?: string; cd?: number; style?: string }): string {
    const data = Object.entries(o.data ?? {}).map(([k, v]) => ` data-${k}="${v}"`).join('');
    return `<button ${o.id ? `id="${o.id}"` : ''} class="dtile ${o.cls ?? ''}" ${o.disabled ? 'disabled' : ''}${o.style ? ` style="${o.style}"` : ''}${data}${o.tip ? ` data-tip-html="${o.tip.replace(/"/g, '&quot;')}"` : ''}>
      ${o.key ? `<kbd>${o.key}</kbd>` : ''}
      <span class="di">${o.img ?? glyph(o.icon ?? 'sword', 30)}</span>
      <span class="dl">${o.label}</span>
      ${o.chips ? `<span class="dc">${o.chips}</span>` : ''}
      ${o.cd ? `<b class="dcd">${o.cd}</b>` : ''}
    </button>`;
  }

  /** the combo tile glows in the colour of its show */
  private comboStyle(color: number): string {
    const r = (color >> 16) & 255;
    const g = (color >> 8) & 255;
    const b = color & 255;
    return `--cc:rgb(${r},${g},${b});--ccg:rgba(${r},${g},${b},0.5)`;
  }

  private bindDeckTips(): void {
    this.commandDeckEl.querySelectorAll<HTMLElement>('[data-tip-html]').forEach((el) => {
      el.addEventListener('pointerenter', (e) => {
        if ((e as PointerEvent).pointerType === 'touch') return;
        tooltip().showAt(el.dataset.tipHtml!, '#fad673', el, true);
      });
      el.addEventListener('pointerleave', () => tooltip().hide());
      el.addEventListener('click', () => tooltip().hide());
    });
  }

  private renderCommandDeck(state: CombatUIState, combatManager: CombatManager): void {
    tooltip().hide();
    if (!state.awaitingPlayerInput) {
      this.commandDeckEl.innerHTML = `<div class="deck-wait">${glyph('clock', 22)}</div>`;
      return;
    }

    if (state.companionPrompt) {
      const pet = state.companionPrompt;
      this.currentSubmenu = 'root';
      this.commandDeckEl.innerHTML = `<div class="deck-head pet-turn-head"><b>${glyph('paw', 17)} ${pet.nickname} · ${pet.hp}/${pet.maxHp} HP</b><span>FOLLOW-UP</span></div><div class="deck-grid skills pet-actions">
        ${this.deckTile({ id: 'cmd-attack', icon: 'paw', label: 'Attack', key: '1', cls: 'pet' })}
        ${this.deckTile({ id: 'cmd-signature', icon: 'flash', label: pet.signatureName, key: '2', cls: 'cap', disabled: pet.signatureCooldown > 0, cd: pet.signatureCooldown })}
        ${this.deckTile({ id: 'cmd-combo', icon: 'combo', label: 'Combo', key: '3', cls: 'combo', disabled: pet.comboCooldown > 0, cd: pet.comboCooldown, tip: `<div class="tn">${pet.comboName}</div><div class="tx plain">Hero and companion strike together.</div>` })}
        ${pet.partner ? this.deckTile({ id: 'cmd-super', icon: 'star', label: 'Super Combo', key: '4', cls: 'super-combo', disabled: pet.comboCooldown > 0, cd: pet.comboCooldown, tip: `<div class="tn">Super Combo</div><div class="tx plain">You, ${pet.nickname}, and ${pet.partner} unite for Trinity Assault. Consumes both companion follow-ups.</div>` }) : ''}
        ${this.deckTile({ id: 'cmd-hold', icon: 'shield', label: 'Hold', key: '5' })}
      </div>`;
      const bind = (id: string, move: 'strike' | 'signature' | 'combo' | 'super' | 'guard') => this.commandDeckEl.querySelector(`#${id}`)?.addEventListener('click', () => this.actions.onCombatActionSelected({ actor: 'player', type: 'companion_cmd', companionMove: move, priority: 1 }));
      bind('cmd-attack', 'strike'); bind('cmd-signature', 'signature'); bind('cmd-combo', 'combo'); bind('cmd-super', 'super'); bind('cmd-hold', 'guard');
      this.bindDeckTips();
      return;
    }

    const back = (): string => `<button id="cmd-back" class="dback" type="button">${glyph('swap', 16)}<span>Back</span><kbd>Esc</kbd></button>`;
    const wireBack = (): void => {
      this.commandDeckEl.querySelector('#cmd-back')!.addEventListener('click', () => {
        this.currentSubmenu = 'root';
        this.renderCommandDeck(state, combatManager);
      });
    };

    if (this.currentSubmenu === 'root') {
      const w = this.weapons.equippedWeapon;
      const hasCompanion = Boolean(state.companionInfo);
      const captureOrbs = this.inventory.getCaptureOrbs();
      const totalOrbs = captureOrbs.reduce((acc, x) => acc + x.entry.quantity, 0);
      const odReady = state.playerOverdrive >= 100;
      const healCount = this.inventory.getCombatItems().reduce((n, x) => n + x.entry.quantity, 0);
      const wTip = `<div class="tn">${w.name}</div><div class="tt">${w.subType}</div><div class="tg"><div class="tr">${glyph('target', 15)}<b>${w.accuracy}%</b></div></div>`;
      // the Beast tile is the beast itself: its portrait, its form, its bond
      const petDef = this.companions.activeDefinition;
      const pet = this.companions.activeCompanion;
      const petImg = petDef && pet ? iconImg(beastIcon(petDef), 'ic') : null;
      const petStage = pet?.stage ?? 0;
      const petTip = petDef && pet ? `<div class="tn">${pet.nickname}<span class="plus">Lv.${pet.level}</span></div><div class="tt">${petDef.name}${petStage > 0 ? ` · ${'I'.repeat(petStage)}` : ''}</div><div class="tx plain">${petDef.signatureSkill.name}</div>` : '';

      this.commandDeckEl.innerHTML = `
        ${odReady || state.canQuickSwapStrike ? `<div class="deck-special">
          ${odReady ? `<button id="cmd-overdrive" class="spec ult" type="button">${glyph('bolt', 18)}<span>Ultimate</span><kbd>X</kbd></button>` : ''}
          ${state.canQuickSwapStrike ? `<button id="cmd-swap-strike" class="spec swp" type="button">${glyph('swap', 18)}<span>${this.weapons.cls === 'mage' ? (w.category === 'firearm' ? 'Fist' : 'Staff') : w.category === 'firearm' ? 'Blade' : 'Gun'} combo</span><kbd>Z</kbd></button>` : ''}
        </div>` : ''}
        <div class="deck-grid">
          ${this.deckTile({ id: 'cmd-attack', icon: w.category === 'firearm' ? 'target' : 'sword', img: iconImg(weaponIcon(w, this.stats.heroClass), 'ic'), label: 'Attack', key: '1', cls: 'atk', tip: wTip })}
          ${this.deckTile({ id: 'cmd-skill', icon: 'flash', label: 'Arts', key: '2', cls: 'art' })}
          ${this.deckTile({ id: 'cmd-companion', img: petImg ?? undefined, icon: petImg ? undefined : 'paw', label: 'Beast', key: '3', cls: 'pet', disabled: !hasCompanion, tip: petTip })}
          ${this.deckTile({ id: 'cmd-item', img: iconImg(itemIcon('health_potion'), 'ic'), label: 'Items', key: '4', chips: healCount > 0 ? String(healCount) : '' })}
          ${this.deckTile({ id: 'cmd-capture', img: iconImg(itemIcon('capture_snare'), 'ic'), label: 'Capture', key: '5', cls: state.isWildBeast ? 'cap' : '', disabled: !(state.isWildBeast && totalOrbs > 0), chips: state.isWildBeast ? String(totalOrbs) : '' })}
          ${this.deckTile({ id: 'cmd-escape', icon: 'bolt', label: 'Flee', key: '6', disabled: state.isBoss && !state.isMonster })}
        </div>
      `;
      this.bindDeckTips();

      this.commandDeckEl.querySelector('#cmd-overdrive')?.addEventListener('click', () => {
        this.actions.onCombatActionSelected({ actor: 'player', type: 'overdrive', priority: 2 });
      });
      this.commandDeckEl.querySelector('#cmd-swap-strike')?.addEventListener('click', () => {
        this.actions.onCombatActionSelected({ actor: 'player', type: 'swap_strike', priority: 1 });
      });
      this.commandDeckEl.querySelector('#cmd-attack')!.addEventListener('click', () => {
        this.actions.onCombatActionSelected({ actor: 'player', type: 'attack', priority: 0 });
      });
      this.commandDeckEl.querySelector('#cmd-skill')!.addEventListener('click', () => {
        this.currentSubmenu = 'skills';
        this.renderCommandDeck(state, combatManager);
      });
      if (hasCompanion) {
        this.commandDeckEl.querySelector('#cmd-companion')!.addEventListener('click', () => {
          this.currentSubmenu = 'companion';
          this.renderCommandDeck(state, combatManager);
        });
      }
      this.commandDeckEl.querySelector('#cmd-item')!.addEventListener('click', () => {
        this.currentSubmenu = 'items';
        this.renderCommandDeck(state, combatManager);
      });
      if (state.isWildBeast && totalOrbs > 0) {
        this.commandDeckEl.querySelector('#cmd-capture')!.addEventListener('click', () => {
          this.currentSubmenu = 'capture';
          this.renderCommandDeck(state, combatManager);
        });
      }
      if (!state.isBoss || state.isMonster) {
        this.commandDeckEl.querySelector('#cmd-escape')!.addEventListener('click', () => {
          this.actions.onCombatActionSelected({ actor: 'player', type: 'escape', priority: 3 });
        });
      }
      return;
    }

    if (this.currentSubmenu === 'skills') {
      const skills = combatManager.getPlayerSkills();
      const quick = combatManager.getPlayerQuickSkills();
      this.commandDeckEl.innerHTML = `
        <div class="deck-head">${back()}<span>Quick arts 1–4 · assign in Skills</span></div>
        <div class="deck-grid skills">
          ${skills
            .map((s) => {
              const i = quick.findIndex(q => q?.id === s.id);
              const cd = state.playerCooldowns[s.id] || 0;
              const acc = s.accuracy > 100 ? 100 : s.accuracy;
              const pwr = s.powerMultiplier > 0 ? Math.round(s.powerMultiplier * 100) : 0;
              const chips = `${pwr > 0 ? `<span>${glyph('sword', 11)}${pwr}</span>` : `<span>${glyph('shield', 11)}</span>`}<span>${glyph('target', 11)}${acc}</span>`;
              const tip = `<div class="tn">${s.name}</div><div class="tg">${pwr > 0 ? `<div class="tr">${glyph('sword', 15)}<b>${pwr}%</b></div>` : ''}<div class="tr">${glyph('target', 15)}<b>${acc}%</b></div>${s.critBonus ? `<div class="tr">${glyph('crit', 15)}<b>+${s.critBonus}%</b></div>` : ''}${s.cooldown ? `<div class="tr">${glyph('clock', 15)}<b>${s.cooldown}</b></div>` : ''}</div><div class="tx plain">${s.description.split(/[.!](?:\s|$)/)[0]}</div>`;
              return this.deckTile({ icon: this.skillGlyph(s.animationType), label: s.name, key: i >= 0 ? String(i + 1) : undefined, cls: 'skill-choice', disabled: cd > 0, data: { id: s.id, ...(i >= 0 ? { hotkey: String(i + 1) } : {}) }, chips, tip, cd });
            })
            .join('')}
        </div>`;
      wireBack();
      this.bindDeckTips();
      this.commandDeckEl.querySelectorAll<HTMLButtonElement>('.skill-choice').forEach((btn) => {
        btn.classList.add('submenu-choice');
        btn.addEventListener('click', () => {
          this.currentSubmenu = 'root';
          this.actions.onCombatActionSelected({ actor: 'player', type: 'skill', skillId: btn.dataset.id!, priority: 0 });
        });
      });
      return;
    }

    if (this.currentSubmenu === 'companion' && state.companionInfo) {
      const ci = state.companionInfo;
      const petDef = this.companions.activeDefinition;
      const pet = this.companions.activeCompanion;
      const petStage = pet?.stage ?? 0;
      const head = petDef && pet
        ? `<div class="pet-head"><div class="pet-pic" style="--rc:${RARITY_CONFIG[petDef.rarity]?.cssColor ?? '#2dd4bf'}">${iconImg(beastIcon(petDef), 'ic')}</div><div class="pet-head-t"><b>${pet.nickname}</b><span>${petDef.name}${petStage > 0 ? ` · ${'I'.repeat(petStage)}` : ''} · ${glyph('heart', 11)} ${pet.bond}%</span></div></div>`
        : '';
      const sigMult = petDef ? Math.round(petDef.signatureSkill.powerMultiplier * 100) : 0;
      this.commandDeckEl.innerHTML = `
        <div class="deck-head">${back()}${head}</div>
        <div class="deck-grid skills">
          ${this.deckTile({ icon: 'paw', label: 'Strike', key: '1', cls: 'comp-move pet', data: { move: 'strike' }, chips: '<span>×110</span>', tip: `<div class="tn">Coordinated Fang Strike</div><div class="tx plain">${pet?.nickname ?? 'Your beast'} lunges on your command (1.1x beast damage).</div>` })}
          ${this.deckTile({ icon: 'flash', label: ci.signatureName, key: '2', cls: 'comp-move cap', data: { move: 'signature' }, disabled: ci.signatureCooldown > 0, cd: ci.signatureCooldown, chips: `<span>×${sigMult}</span>`, tip: `<div class="tn">${ci.signatureName}</div><div class="tx plain">${ci.signatureDesc.split(/[.!](?:\s|$)/)[0]}</div>` })}
          ${ci.comboName ? this.deckTile({ icon: 'combo', label: 'Combo', key: '3', cls: 'comp-move combo', style: this.comboStyle(ci.comboColor), data: { move: 'combo' }, disabled: ci.comboCooldown > 0, cd: ci.comboCooldown, tip: `<div class=\"tn\">${ci.comboName}</div><div class=\"tx plain\">${ci.comboDesc}</div>` }) : ''}
        </div>`;
      wireBack();
      this.bindDeckTips();
      this.commandDeckEl.querySelectorAll<HTMLButtonElement>('.comp-move').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.currentSubmenu = 'root';
          this.actions.onCombatActionSelected({ actor: 'player', type: 'companion_cmd', companionMove: btn.dataset.move as 'strike' | 'signature' | 'combo', priority: 1 });
        });
      });
      return;
    }

    if (this.currentSubmenu === 'capture') {
      const orbs = this.inventory.getCaptureOrbs();
      this.commandDeckEl.innerHTML = `
        <div class="deck-head">${back()}</div>
        <div class="deck-grid skills">
          ${orbs
            .map(({ entry, def }, i) => {
              const pct = combatManager.getCaptureChanceForOrb(def.id);
              return this.deckTile({ img: iconImg(itemIcon(def.id), 'ic'), label: `${pct}%`, key: String(i + 1), cls: 'orb-choice cap', data: { id: def.id }, chips: `<span>×${entry.quantity}</span>`, tip: `<div class="tn">${def.name}</div><div class="tg"><div class="tr">${glyph('orb', 15)}<b>×${def.capturePower}</b></div></div>` });
            })
            .join('')}
        </div>`;
      wireBack();
      this.bindDeckTips();
      this.commandDeckEl.querySelectorAll<HTMLButtonElement>('.orb-choice').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.currentSubmenu = 'root';
          this.actions.onCombatActionSelected({ actor: 'player', type: 'capture', itemId: btn.dataset.id!, priority: 3 });
        });
      });
      return;
    }

    if (this.currentSubmenu === 'items') {
      const combatItems = this.inventory.getCombatItems();
      this.commandDeckEl.innerHTML = `
        <div class="deck-head">${back()}</div>
        <div class="deck-grid skills">
          ${
            combatItems.length === 0
              ? `<div class="deck-empty">${glyph('potion', 34)}</div>`
              : combatItems
                  .map(({ entry, def }, i) => {
                    const eff: string[] = [];
                    if (def.healAmount) eff.push(`<div class="tr">${glyph('heart', 15)}<b>+${def.healAmount}</b></div>`);
                    if (def.healPercent) eff.push(`<div class="tr">${glyph('paw', 15)}<b>${def.healPercent}%</b></div>`);
                    if (def.combatBuff) eff.push(`<div class="tr">${glyph(def.combatBuff.stat === 'attack' ? 'sword' : 'target', 15)}<b>+${def.combatBuff.stages}</b></div>`);
                    if (def.guaranteedEscape) eff.push(`<div class="tr">${glyph('bolt', 15)}<b>Flee</b></div>`);
                    if (def.cureStatuses) eff.push(`<div class="tr">${glyph('spark', 15)}<b>Cure</b></div>`);
                    return this.deckTile({ img: iconImg(itemIcon(def.id), 'ic'), label: def.name.split(' ').slice(-1)[0], key: i < 4 ? String(i + 1) : undefined, cls: 'item-choice', data: { id: def.id }, chips: `<span>×${entry.quantity}</span>`, tip: `<div class="tn">${def.name}</div><div class="tg">${eff.join('')}</div>` });
                  })
                  .join('')
          }
        </div>`;
      wireBack();
      this.bindDeckTips();
      this.commandDeckEl.querySelectorAll<HTMLButtonElement>('.item-choice').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.currentSubmenu = 'root';
          this.actions.onCombatActionSelected({ actor: 'player', type: 'item', itemId: btn.dataset.id!, priority: 3 });
        });
      });
    }
  }

  public spawnFloatingCombatText(
    worldPos: THREE.Vector3,
    camera: THREE.Camera,
    text: string,
    style: 'damage' | 'crit' | 'miss' | 'heal' | 'buff'
  ): void {
    const projected = worldPos.clone().add(new THREE.Vector3(0, 1.85, 0)).project(camera);
    if (projected.z > 1) return;

    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;

    const el = document.createElement('div');
    el.className = 'floating-num';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;

    if (style === 'crit') {
      el.style.color = '#ff4d4d';
      el.style.fontSize = '24px';
    } else if (style === 'heal') {
      el.style.color = '#4ade80';
    } else if (style === 'miss') {
      el.style.color = '#cbd5e1';
    } else if (style === 'buff') {
      el.style.color = '#38bdf8';
      el.style.fontSize = '16px';
    } else {
      el.style.color = '#fde047';
    }

    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  public showVictoryScreen(summary: BattleRewardSummary): void {
    this.combatRoot.classList.add('hidden');
    // the Sovereign's key gets a panel of its own
    const keyDef = LAIR_KEYS.find((k) => summary.itemsObtained.includes(k.name));
    const lootList = [...summary.weaponsObtained, ...summary.armorsObtained, ...summary.itemsObtained.filter((n) => n !== keyDef?.name)];
    const isBossVictory = summary.enemyArchetype === 'Boss' && !summary.capturedBeastName;
    const isMonsterVictory = !!summary.enemyIsMonster;
    const prog = this.actions.getIslandProgress();

    const loot = lootList
      .map((n) => {
        const clean = n.replace(/\s*[x×]\s*\d+$/i, '').trim();
        const q = /[x×]\s*(\d+)$/i.exec(n)?.[1];
        const ic = this.iconForName(clean);
        return `<span class="rs-loot" title="${clean}">${ic || glyph('gem', 30)}${q ? `<em>×${q}</em>` : ''}</span>`;
      })
      .join('');
    const title = summary.capturedBeastName ? 'Tamed!' : isMonsterVictory ? 'Town saved' : isBossVictory ? 'Boss down' : 'Victory';
    const heroIcon = summary.capturedBeastName ? 'paw' : isMonsterVictory ? 'heart' : isBossVictory ? 'skull' : 'sword';
    const beastDef = summary.capturedBeastName ? Object.values(COMPANIONS_DB).find((c) => c.name === summary.capturedBeastName) : undefined;

    this.resultModal.innerHTML = `
      <div class="rs-card ${isBossVictory || isMonsterVictory ? 'boss' : ''}">
        <div class="rs-hero">${beastDef ? iconImg(beastIcon(beastDef), 'ic big') : glyph(heroIcon, 54)}</div>
        <h2>${title}</h2>
        <div class="rs-row">
          <span class="rs-chip xp">${glyph('star', 22)}<b>+${summary.xpGained}</b></span>
          <span class="rs-chip gold">${iconImg(itemIcon('crowns'), 'ic')}<b>+${summary.goldGained}</b></span>
        </div>
        ${keyDef ? `<div class="rs-key" style="--kc:#${keyDef.glow.toString(16).padStart(6, '0')}" title="${keyDef.name}">${iconImg(itemIcon(keyDef.id), 'ic big')}<div class="rs-key-arrow">${glyph('lock', 18)}${glyph('fang', 22)}</div></div>` : ''}
        ${loot ? `<div class="rs-loots">${loot}</div>` : ''}
        ${summary.levelUp.levelsGained > 0 ? `<div class="rs-lvl">${glyph('spark', 22)}<span>Level ${summary.levelUp.newLevel}</span><b>+${summary.levelUp.statPointsAwarded}</b>${glyph('plus', 18)}</div>` : ''}
        ${summary.companionLevelUp ? `<div class="rs-lvl pet">${glyph('paw', 20)}<span>Lv up</span></div>` : ''}
        ${summary.hoard ? `<div class="rs-gate hoard" title="${summary.hoard}">${glyph('gem', 26)}<b>${summary.hoard}</b></div>` : ''}
        <button id="btn-victory-ok" class="rs-btn" type="button">${glyph('check', 22)}<span>Continue</span></button>
      </div>
    `;
    this.resultModal.classList.remove('hidden');
    this.actions.onModalVisibilityChange(true);
    this.actions.onUiSound?.('open');

    this.resultModal.querySelector('#btn-victory-ok')!.addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.explorationHud.classList.remove('hidden');
      this.actions.onModalVisibilityChange(false);
      this.actions.onVictoryContinue();
    });
  }

  public showDefeatScreen(goldPenalty: number): void {
    this.combatRoot.classList.add('hidden');
    this.resultModal.innerHTML = `
      <div class="rs-card defeat">
        <div class="rs-hero">${glyph('skull', 54)}</div>
        <h2>Defeated</h2>
        <div class="rs-row"><span class="rs-chip gold neg">${iconImg(itemIcon('crowns'), 'ic')}<b>−${goldPenalty}</b></span></div>
        <button id="btn-defeat-respawn" class="rs-btn" type="button">${glyph('heart', 22)}<span>Rise again</span></button>
      </div>
    `;
    this.resultModal.classList.remove('hidden');
    this.actions.onModalVisibilityChange(true);

    this.resultModal.querySelector('#btn-defeat-respawn')!.addEventListener('click', () => {
      this.resultModal.classList.add('hidden');
      this.explorationHud.classList.remove('hidden');
      this.actions.onModalVisibilityChange(false);
      this.actions.onDefeatRespawn();
    });
  }

  // ============ ARSENAL / WARDROBE / ENCHANTING / COMPANIONS / INVENTORY / STATS / FORGE / SHOP ============
  public openMenuModal(
    tab:
      | 'weapons'
      | 'wardrobe'
      | 'enchant'
      | 'companions'
      | 'realms'
      | 'waygates'
      | 'items'
      | 'stats'
      | 'skills'
      | 'forge'
      | 'shop' = 'weapons'
  ): void {
    this.resetMobileControls();
    this.activeMenuTab = tab;
    this.hideTooltipNow();
    this.menuModal.classList.remove('hidden');
    this.actions.onModalVisibilityChange(true);
    this.actions.onUiSound?.('open');
    this.overlay.open(tab);
  }

  public closeMenuModal(): void {
    if (this.menuModal.classList.contains('hidden')) return;
    this.overlay.close();
    this.menuModal.classList.add('hidden');
    this.actions.onUiSound?.('close');
    this.actions.onModalVisibilityChange(false);
  }

  private hideTooltipNow(): void {
    tooltip().hide();
  }

  private waygateList(): { name: string; x: number; z: number }[] {
    return WAYGATES.map(g => ({ name: g.name, x: g.spawnX, z: g.spawnZ }));
  }
}
