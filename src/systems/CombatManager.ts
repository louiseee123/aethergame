import * as THREE from 'three';
import {
  CombatAction,
  GameState,
  LootRarity,
  SkillDefinition,
  StatBuffKey,
  StatStageModifiers,
  StatusEffectInstance,
} from '../core/types';
import { GameStateManager } from '../core/GameStateManager';
import { SoundManager } from '../core/SoundManager';
import { heroMomentBark } from '../core/VoiceBank';
import { ENCHANTMENTS_DB } from '../data/enchantments';
import { ITEMS_DB } from '../data/items';
import { SKILLS_DB } from '../data/skills';
import { BOSSES } from '../data/bosses';
import type { BossProfile } from '../data/bosses';
import { BOSS_LINES } from '../data/bossLines';
import type { BossKind } from '../data/bossLines';
import { foeVoice } from '../data/foeBarks';
import type { FoeKind } from '../data/foeBarks';
import { RARITY_ORDER, WEAPONS_DB } from '../data/weapons';
import { CombatVFX } from '../world/CombatVFX';
import { CineOverlay } from '../ui/CineOverlay';
import { COMPANIONS_DB } from '../data/companions';
import { weaponEffectColor } from '../world/ronin/weaponIcons';
import { CombatChoreography } from './CombatChoreography';
import { boxerArt } from './boxerArts';
import { UltimateDirector } from './UltimateDirector';
import { ultimateDamageSlice } from './ultimateDamage';
import { COMBOS, makeTrioCombo, makeBoxerCombo } from './comboScripts';
import type { Combatant } from './CombatChoreography';
import { TimeScale } from '../core/TimeScale';
import { CharacterStats } from './CharacterStats';
import { CompanionManager } from './CompanionManager';
import { CombatantSnapshot, DamageCalculator, levelDisadvantage } from './DamageCalculator';
import { EnemyAIController } from './EnemyAIController';
import { EnemyCombatAI } from './EnemyCombatAI';
import { EquipmentManager } from './EquipmentManager';
import { ExperienceManager, LevelUpResult } from './ExperienceManager';
import { InventoryManager } from './InventoryManager';
import { PlayerController } from './PlayerController';
import { StatusEffectManager } from './StatusEffectManager';
import { ThirdPersonCameraController } from './ThirdPersonCameraController';
import { TurnManager } from './TurnManager';
import { WeaponManager } from './WeaponManager';

/** Only ordinary gauntlet attacks use the punch pool; skills have their own voice path. */
export function boxerAttackBark(heroClass: string, actionType: string, weaponSubType: string): string | null {
  return heroClass === 'boxer' && actionType === 'attack' && weaponSubType === 'Gauntlet' ? 'boxer_punch' : null;
}

export function parryBark(heroClass: string): string {
  return heroClass === 'boxer' ? 'boxer_parry' : 'parry';
}

export function parryRiposteStrike(heroClass: string, subType: string, category: string): 'boxer_cross' | 'light_palm' | 'cast' | 'shoot' | 'slash_h' {
  if (heroClass === 'boxer' && subType === 'Gauntlet') return 'boxer_cross';
  return subType === 'Light' ? 'light_palm' : subType === 'Staff' ? 'cast' : category === 'firearm' ? 'shoot' : 'slash_h';
}

export interface BattleRewardSummary {
  enemyName: string;
  enemyArchetype: string;
  /** an island monster went down (the town is safe) */
  enemyIsMonster?: boolean;
  enemyIsOptionalMonster?: boolean;
  /** the monster fell for the first time: the name of the hoard that now waits in its den (the victory screen shows it) */
  hoard?: string;
  xpGained: number;
  goldGained: number;
  itemsObtained: string[];
  weaponsObtained: string[];
  armorsObtained: string[];
  capturedBeastName?: string;
  companionLevelUp?: string;
  levelUp: LevelUpResult;
}

export interface CombatUIHooks {
  onCombatStart: (state: CombatUIState) => void;
  onCombatStateUpdated: (state: CombatUIState) => void;
  onBattleLog: (message: string, emphasis?: 'normal' | 'crit' | 'miss' | 'status' | 'system') => void;
  onFloatingText: (worldPos: THREE.Vector3, text: string, style: 'damage' | 'crit' | 'miss' | 'heal' | 'buff') => void;
  onPromptReactionDefense: (attackName: string, windowMs: number) => Promise<'parry' | 'graze' | 'none'>;
  onVictory: (summary: BattleRewardSummary) => void;
  onDefeat: (goldLost: number) => void;
  onEscaped: () => void;
  /** a Sovereign speaks (phase II roar, last words) */
  onBossLine?: (kind: BossKind, text: string, bossIsland: number, bossName: string) => void;
}

export interface CombatUIState {
  turnNumber: number;
  awaitingPlayerInput: boolean;
  activeActorBanner: string;
  playerName: string;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerOverdrive: number;
  playerComboCount: number;
  canQuickSwapStrike: boolean;
  playerWeaponName: string;
  playerWeaponSubType: string;
  playerStatuses: StatusEffectInstance[];
  playerStages: StatStageModifiers;
  playerCooldowns: Record<string, number>;
  companionPrompt: { nickname: string; hp: number; maxHp: number; signatureName: string; signatureCooldown: number; comboName: string; comboCooldown: number; partner: string | null } | null;
  companionInfo: {
    nickname: string;
    speciesTitle: string;
    level: number;
    /** 0 = base form, 1 / 2 = evolved */
    stage: number;
    hp: number;
    maxHp: number;
    signatureName: string;
    signatureDesc: string;
    signatureCooldown: number;
    auraText: string;
    comboName: string;
    comboDesc: string;
    comboColor: number;
    comboCooldown: number;
    species: string;
  } | null;
  enemyName: string;
  enemyTitle: string;
  enemyLevel: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyPoise: number;
  enemyMaxPoise: number;
  enemyStaggered: boolean;
  enemyWeaponName: string;
  enemyStatuses: StatusEffectInstance[];
  enemyStages: StatStageModifiers;
  isBoss: boolean;
  /** an island monster: a boss-grade fight you may still flee from */
  isMonster?: boolean;
  isWildBeast: boolean;
  wildSpeciesId?: string;
  estimatedCatchChance?: number;
  bossPhase2: boolean;
}

const delay = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
/**
 * Wait `ms` of *simulated* time. A staged beat (a finisher, the taming reveal) must play out in full: slow-motion stretches
 * this wait the way it stretches the animation, and a machine that renders slowly cannot cut the beat short.
 */
const waitSim = (ms: number) =>
  new Promise<void>((res) => {
    let left = ms;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      left -= Math.min(100, now - last) * TimeScale.value;
      last = now;
      if (left <= 0) res();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

export class CombatManager {
  /** The reveal owns the companion transform until the bond shot ends. */
  public tamingReveal = false;
  private enemyCtrl: EnemyAIController | null = null;
  private turnNumber: number = 1;
  private awaitingInput: boolean = false;
  private companionQueue: CompanionManager[] = [];
  private companionPrompt: CompanionManager | null = null;
  private pendingEnemyAction: CombatAction | null = null;
  private activeActorBanner: string = 'YOUR TURN';

  private playerStatuses: StatusEffectInstance[] = [];
  private enemyStatuses: StatusEffectInstance[] = [];
  private playerStages: StatStageModifiers = StatusEffectManager.createEmptyStages();
  private enemyStages: StatStageModifiers = StatusEffectManager.createEmptyStages();

  private playerCooldowns: Map<string, number> = new Map();
  private enemyCooldowns: Map<string, number> = new Map();
  private companionSigCooldowns = new Map<string, number>();
  private companionComboCooldown: number = 0;
  /** the hero has already shouted about his health in this fight */
  private lowSaid = false;
  /** the foe has called out about its health / the Sovereign has spoken about the first real wound; turns the Sovereign has acted */
  private foeLowSaid = false;
  private foeDieSaid = false;
  private bossHurtSaid = false;
  private bossActs = 0;
  private companionUsedCommandThisTurn: boolean = false;

  private playerCounterStance: boolean = false;
  private enemyCounterStance: boolean = false;
  private enemyRemainingHeals: number = 0;
  private bossPhase2Triggered: boolean = false;
  /** a Sovereign speaks at most once every few seconds (the big lines are exempt) */
  private bossQuietUntil = 0;
  /** which take of a two-take line comes next */
  private bossTakes: { skill: number; strike: number; foiled: number } = { skill: 0, strike: 0, foiled: 0 };
  private bossDesperateSaid = false;
  private foeGloatSaid = false;
  private stallTimer = 0;
  private bossProfile: BossProfile | null = null;
  private escapeAttempts: number = 0;
  private playerOverdrive: number = 35; // Starts at 35% charge and persists/builds dynamically!
  private playerComboCount: number = 0;
  private enemyPoise: number = 100;
  private enemyMaxPoise: number = 100;
  private enemyStaggeredTurns: number = 0;
  private readonly choreo: CombatChoreography;
  private readonly ultimate: UltimateDirector;

  constructor(
    private stateManager: GameStateManager,
    private stats: CharacterStats,
    private weapons: WeaponManager,
    private equipment: EquipmentManager,
    private inventory: InventoryManager,
    private companions: CompanionManager,
    private playerCtrl: PlayerController,
    private cameraCtrl: ThirdPersonCameraController,
    private vfx: CombatVFX,
    private sound: SoundManager,
    private uiHooks: CombatUIHooks
  ) {
    this.choreo = new CombatChoreography(vfx, sound);
    this.ultimate = new UltimateDirector(cameraCtrl.camera, cameraCtrl, vfx, sound);
  }

  /** Apply the same level-gap balance to hero attacks, pets, combos and counters. */
  private outgoingDamage(amount: number): number {
    if (!this.enemyCtrl) return Math.max(1, Math.round(amount));
    return Math.max(1, Math.round(amount * levelDisadvantage(this.stats.level, this.enemyCtrl.def.level)));
  }

  /** The duel stage's lunges, side-steps and knock-backs are kept out of the world's walls by this. */
  public setCollisionResolver(fn: (pos: THREE.Vector3, radius: number) => void): void {
    this.choreo.collide = fn;
    this.ultimate.setCollisionResolver(fn);
  }

  /** Stage handle for the choreography: root, rig and idle mark of either duelist. */
  private combatantOf(who: 'player' | 'enemy'): Combatant {
    if (who === 'player') {
      return { root: this.playerCtrl.rig.root, human: this.playerCtrl.rig, beast: null, home: this.playerCtrl.position.clone() };
    }
    const e = this.enemyCtrl!;
    return { root: e.rootObject, human: e.humanRig, beast: e.animalRig, home: e.position.clone(), radius: e.bodyRadius, height: e.bodyHeight };
  }

  public startDuel(enemy: EnemyAIController, ambushStrike = false): void {
    this.enemyCtrl = enemy;
    enemy.state = 'in_combat';
    enemy.def.attributes.hp = enemy.def.attributes.maxHp;

    this.turnNumber = 1;
    this.companionQueue = [];
    this.companionPrompt = null;
    this.pendingEnemyAction = null;
    this.awaitingInput = true;
    this.activeActorBanner = 'YOUR TURN — SELECT ACTION';

    this.playerStatuses = [];
    this.enemyStatuses = [];
    this.playerStages = StatusEffectManager.createEmptyStages();
    this.enemyStages = StatusEffectManager.createEmptyStages();
    this.playerCooldowns.clear();
    this.enemyCooldowns.clear();
    this.companionSigCooldowns.clear();
    this.companionComboCooldown = 0;
    this.lowSaid = false;
    this.foeLowSaid = false;
    this.foeDieSaid = false;
    this.bossHurtSaid = false;
    this.bossActs = 0;
    this.bossQuietUntil = 0;
    this.bossTakes = { skill: 0, strike: 0, foiled: 0 };
    this.bossDesperateSaid = false;
    this.foeGloatSaid = false;
    this.companionUsedCommandThisTurn = false;
    this.playerCounterStance = false;
    this.enemyCounterStance = false;
    this.enemyRemainingHeals = enemy.def.aiHealCharges;
    this.bossPhase2Triggered = false;
    this.escapeAttempts = 0;
    this.playerOverdrive = Math.max(35, this.playerOverdrive);
    this.playerComboCount = 0;
    this.enemyMaxPoise = enemy.def.isBoss ? 160 : 100;
    this.enemyPoise = this.enemyMaxPoise;
    this.enemyStaggeredTurns = 0;

    // each Sovereign's passive: starting stages, evasion, regeneration, poison, burning, a sharper parry window ...
    this.bossProfile = enemy.def.isBoss && enemy.def.bossIsland !== undefined ? BOSSES[Math.min(BOSSES.length - 1, enemy.def.bossIsland)] : null;
    const bp = this.bossProfile?.passive;
    if (bp) {
      for (const [k, v] of Object.entries(bp.playerStages ?? {})) StatusEffectManager.applyStageChange(this.playerStages, k as StatBuffKey, v as number);
      for (const [k, v] of Object.entries(bp.enemyStages ?? {})) StatusEffectManager.applyStageChange(this.enemyStages, k as StatBuffKey, v as number);
    }

    // PREEMPTIVE STEALTH AMBUSH BONUS!
    if (ambushStrike) {
      const ambushDmg = this.outgoingDamage(enemy.def.attributes.maxHp * (enemy.def.isBoss ? 0.05 : 0.2));
      enemy.def.attributes.hp = Math.max(1, enemy.def.attributes.hp - ambushDmg);
      this.enemyPoise = Math.max(0, this.enemyPoise - 55);
      StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'exposed', 2);
      StatusEffectManager.applyStageChange(this.playerStages, 'speed', 1);
      this.playerOverdrive = Math.min(100, this.playerOverdrive + 35);
      enemy.triggerHitFlash();
      this.vfx.spawnSlashArc(enemy.position, 0xfbbf24, true);
      this.vfx.spawnImpactSparks(enemy.position, true);
    }

    const gapFactor = levelDisadvantage(this.stats.level, enemy.def.level);
    const uiState = this.buildUIState();
    this.uiHooks.onCombatStart(uiState);
    if (gapFactor < 1) this.uiHooks.onBattleLog(`Level disadvantage: outgoing damage is ${Math.round(gapFactor * 100)}% against this foe. Level up to close the gap.`, 'system');
    // Let the Boxer react first; the opponent still gets their own engagement bark.
    const boxerLine = this.stats.heroClass === 'boxer' ? this.sound.voices?.hero('boxer_battle', { force: true }) ?? 0 : 0;
    this.foeBark('engage', { delay: Math.max(0.5, boxerLine + 0.25) });
    this.armStall();

    if (ambushStrike) {
      this.uiHooks.onBattleLog(
        `STEALTH AMBUSH! Preemptive strike deals ${this.outgoingDamage(enemy.def.attributes.maxHp * (enemy.def.isBoss ? 0.05 : 0.2))} damage, Exposes ${enemy.def.name}, and grants +35% Overdrive!`,
        'crit'
      );
      this.uiHooks.onFloatingText(enemy.position, 'AMBUSH STRIKE!', 'crit');
    }

    if (enemy.isWildBeast) {
      this.uiHooks.onBattleLog(
        `Wild Beast Encounter: ${enemy.def.name} (Lv.${enemy.def.level})! Lower its HP and throw an Aether-Orb to CAPTURE it!`,
        'system'
      );
    } else {
      this.uiHooks.onBattleLog(
        `Duel initiated against ${enemy.def.name} (Lv.${enemy.def.level} ${enemy.def.archetype})!`,
        'system'
      );
      if (bp) this.uiHooks.onBattleLog(`${bp.name}: ${bp.note}`, 'status');
    }

    if (this.companions.activeCompanion && this.companions.activeDefinition) {
      this.uiHooks.onBattleLog(
        `${this.companions.activeCompanion.nickname} (${this.companions.activeDefinition.passiveAuraText}) fights at your side!`,
        'status'
      );
    }
  }

  /** true once a Sovereign has entered its second phase (the theme changes with it) */
  public isBossPhase2(): boolean {
    return this.bossPhase2Triggered;
  }

  /** Four assigned class arts occupy the quick slots; empty slots fall back to weapon arts. */
  public getPlayerQuickSkills(): (SkillDefinition | null)[] {
    const equipped = this.stats.talentSlots.map(id => id && this.stats.talentUnlocked.includes(id) ? SKILLS_DB[id] ?? null : null);
    const fallback = this.weapons.getAvailableSkills(this.stats.level).filter(s => !equipped.some(e => e?.id === s.id));
    return equipped.map(s => s ?? fallback.shift() ?? null);
  }

  public getPlayerSkills(): SkillDefinition[] {
    const quick = this.getPlayerQuickSkills().filter((s): s is SkillDefinition => !!s);
    return [...quick, ...this.weapons.getAvailableSkills(this.stats.level).filter(s => !quick.some(q => q.id === s.id))];
  }

  public getCaptureChanceForOrb(itemId: string): number {
    if (!this.enemyCtrl || !this.enemyCtrl.def.wildSpeciesId) return 0;
    const item = ITEMS_DB[itemId];
    if (!item || !item.capturePower) return 0;
    return this.companions.calculateCaptureProbability(
      this.enemyCtrl.def.wildSpeciesId,
      this.enemyCtrl.def.attributes.hp,
      this.enemyCtrl.def.attributes.maxHp,
      this.enemyStatuses.length > 0,
      item.capturePower
    );
  }

  public async submitPlayerAction(action: CombatAction): Promise<void> {
    if (!this.awaitingInput || !this.enemyCtrl || this.stateManager.state !== GameState.Combat) {
      return;
    }
    if (this.companionPrompt) {
      const companion = this.companionPrompt;
      const comp = companion.activeCompanion;
      const move = action.companionMove;
      const partner = this.companionQueue.find(c => c.activeCompanion && c.activeCompanion.hp > 0 && c.activeRig);
      if (action.type !== 'companion_cmd' || !comp || !move || !['strike', 'guard', 'signature', 'combo', 'super'].includes(move)) return;
      if (move === 'signature' && (this.companionSigCooldowns.get(comp.uid) ?? 0) > 0) return;
      if ((move === 'combo' || move === 'super') && this.companionComboCooldown > 0) return;
      if (move === 'super' && !partner) return;
      window.clearTimeout(this.stallTimer);
      this.companionPrompt = null;
      this.awaitingInput = false;
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      if (move === 'super' && partner) {
        // Both animals spend their follow-up actions; the second cannot act again this turn.
        this.companionQueue = this.companionQueue.filter(c => c !== partner);
        this.vfx.spawnOverdriveBurst(this.playerCtrl.position, 0xffbb55);
        this.cameraCtrl.triggerShake(0.3, 0.3);
        this.uiHooks.onBattleLog(`SUPER COMBO: ${comp.nickname} and ${partner.activeCompanion!.nickname} join forces!`, 'crit');
        if (await this.executeCompanionCombo(companion, partner)) return;
      } else if (move === 'combo') {
        if (await this.executeCompanionCombo(companion)) return;
      } else if (move === 'strike' || move === 'signature') {
        if (await this.executeCompanionDirectedSkill(move === 'signature', companion)) return;
      } else {
        this.uiHooks.onBattleLog(`${comp.nickname} holds position.`, 'status');
      }
      await this.promptNextCompanionOrEndTurn();
      return;
    }

    if (action.type === 'overdrive' && this.playerOverdrive < 100) {
      this.uiHooks.onBattleLog(
        `Aether Overdrive requires 100% Resonance Charge (Currently ${this.playerOverdrive}%)!`,
        'status'
      );
      return;
    }
    if (action.type === 'skill') {
      if (!action.skillId || !this.getPlayerSkills().some(skill => skill.id === action.skillId)) {
        this.uiHooks.onBattleLog('That art is not equipped or available.', 'status');
        return;
      }
      const cd = this.playerCooldowns.get(action.skillId) || 0;
      if (cd > 0) {
        this.uiHooks.onBattleLog(`That skill is on cooldown for ${cd} more turn(s)!`, 'status');
        return;
      }
    }
    if ((action.type === 'item' || action.type === 'capture') && action.itemId) {
      if (this.inventory.getCount(action.itemId) <= 0) {
        this.uiHooks.onBattleLog('You have none of that item left!', 'status');
        return;
      }
    }
    if (action.type === 'capture' && !this.enemyCtrl.isWildBeast) {
      this.uiHooks.onBattleLog('Aether-Orbs can only tame marked wild companions, not hostile creatures or duelists!', 'crit');
      return;
    }
    if (action.type === 'companion_cmd') {
      if (!['strike', 'signature', 'combo'].includes(action.companionMove ?? '')) return;
      const comp = this.companions.activeCompanion;
      if (!comp || comp.hp <= 0) {
        this.uiHooks.onBattleLog('No active battle-ready companion available!', 'status');
        return;
      }
      if (action.companionMove === 'signature' && (this.companionSigCooldowns.get(comp.uid) ?? 0) > 0) {
        this.uiHooks.onBattleLog(`Companion signature ability is on cooldown!`, 'status');
        return;
      }
      if (action.companionMove === 'combo' && this.companionComboCooldown > 0) {
        this.uiHooks.onBattleLog(`Companion combo is recovering (${this.companionComboCooldown}T)!`, 'status');
        return;
      }
    }
    if (action.type === 'escape' && this.enemyCtrl.def.isBoss && !this.enemyCtrl.isMonster) {
      this.uiHooks.onBattleLog('Cannot escape from a Boss Duel! Fight with all your resolve!', 'crit');
      return;
    }

    window.clearTimeout(this.stallTimer);
    this.awaitingInput = false;
    this.playerCounterStance = false;
    this.enemyCounterStance = false;
    this.companionUsedCommandThisTurn = action.type === 'companion_cmd';

    const playerSnap = this.createPlayerSnapshot();
    const enemySnap = this.createEnemySnapshot();
    const enemySkills = this.getEnemyAvailableSkills();

    const enemyAction = EnemyCombatAI.chooseAction(
      this.enemyCtrl.def,
      enemySnap,
      playerSnap,
      enemySkills,
      this.enemyCooldowns,
      this.enemyRemainingHeals
    );

    this.companionQueue = [this.companions, this.companions.second]
      .filter((c): c is CompanionManager => !!c && !!c.activeCompanion && c.activeCompanion.hp > 0 && !!c.activeRig)
      .filter(c => !(this.companionUsedCommandThisTurn && c === this.companions));
    const hasParty = !!this.companions.activeCompanion || !!this.companions.second?.activeCompanion;
    if (hasParty) {
      // The party acts in order: hero, each companion, then the enemy.
      this.pendingEnemyAction = enemyAction;
      if (await this.executeSingleAction(action)) { this.pendingEnemyAction = null; return; }
    } else {
      // Keep the original speed/priority rules for solo duels.
      const [first, second] = TurnManager.determineTurnOrder(action, enemyAction, playerSnap, enemySnap);
      if (await this.executeSingleAction(first)) return;
      await delay(420);
      if (this.stats.base.hp > 0 && this.enemyCtrl.def.attributes.hp > 0 && await this.executeSingleAction(second)) return;
      this.pendingEnemyAction = null;
    }
    await this.promptNextCompanionOrEndTurn();
  }

  private async promptNextCompanionOrEndTurn(): Promise<void> {
    if (this.stateManager.state !== GameState.Combat || !this.enemyCtrl) return;
    const next = this.companionQueue.shift();
    if (next) {
      this.companionPrompt = next;
      this.awaitingInput = true;
      this.activeActorBanner = `COMPANION: ${next.activeCompanion!.nickname.toUpperCase()} — CHOOSE ACTION`;
      this.cameraCtrl.returnToDefaultCombatFraming();
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      return;
    }
    const enemyAction = this.pendingEnemyAction;
    this.pendingEnemyAction = null;
    if (enemyAction && this.stats.base.hp > 0 && this.enemyCtrl.def.attributes.hp > 0) {
      await delay(420);
      if (await this.executeSingleAction(enemyAction)) return;
    }
    await this.checkBossPhaseTransition();
    if (await this.processEndOfTurnPhase()) return;
    this.turnNumber += 1;
    this.awaitingInput = true;
    this.activeActorBanner = `TURN ${this.turnNumber} — YOUR ACTION`;
    this.cameraCtrl.returnToDefaultCombatFraming();
    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    this.armStall();
  }

  /** which recording the foe speaks with (null for beasts, monsters and Sovereigns: they roar or speak their own lines) */
  private foeVoiceInfo(): { tag: 'm' | 'f'; rate: number } | null {
    const e = this.enemyCtrl;
    if (!e || !e.humanRig || e.isWildBeast || e.isMonster || e.def.isBoss) return null;
    return foeVoice(e.def.id, e.def.visual.female, e.instanceId);
  }

  private foeBark(kind: FoeKind, o: { delay?: number; force?: boolean; chance?: number } = {}): void {
    const v = this.foeVoiceInfo();
    if (v) this.sound.voices?.foe(v.tag, kind, { ...o, rate: v.rate });
  }

  /** a Sovereign speaks: the portrait + typed line and the recording (the big lines pass `force`, the rest wait their turn) */
  private bossSay(kind: BossKind, text: string, delay = 0, force = false): void {
    const e = this.enemyCtrl;
    if (!e || !e.def.isBoss || e.isMonster || e.def.bossIsland === undefined || !text) return;
    const now = performance.now();
    if (!force) {
      if (now < this.bossQuietUntil) return;
      this.bossQuietUntil = now + 5200;
    }
    this.uiHooks.onBossLine?.(kind, text, e.def.bossIsland, e.def.name);
    this.sound.voices?.boss(e.def.bossIsland, text, delay);
  }

  /** one of a Sovereign's two-take lines (its special moves, its plain blows), now and then */
  private bossLine(kind: 'skill' | 'strike' | 'foiled', delay: number, chance: number): void {
    const e = this.enemyCtrl;
    if (!e || !e.def.isBoss || e.isMonster || e.def.bossIsland === undefined || Math.random() > chance) return;
    const takes = BOSS_LINES[e.def.bossIsland]?.[kind];
    if (!takes) return;
    const text = typeof takes === 'string' ? takes : takes[(this.bossTakes[kind] = (this.bossTakes[kind] + 1) % takes.length)];
    this.bossSay(kind, text, delay);
  }

  /** the foe gets impatient when the hero takes too long to act */
  private armStall(): void {
    window.clearTimeout(this.stallTimer);
    this.stallTimer = window.setTimeout(() => this.foeBark('stall'), 17000);
  }

  private async executeSingleAction(action: CombatAction): Promise<boolean> {
    if (!this.enemyCtrl) return true;

    const isPlayer = action.actor === 'player';
    const actorName = isPlayer ? this.stats.name : this.enemyCtrl.def.name;
    const targetName = isPlayer ? this.enemyCtrl.def.name : this.stats.name;
    const actorPos = isPlayer ? this.playerCtrl.position.clone() : this.enemyCtrl.position.clone();
    const targetPos = isPlayer ? this.enemyCtrl.position.clone() : this.playerCtrl.position.clone();
    const actorStatuses = isPlayer ? this.playerStatuses : this.enemyStatuses;

    if (!isPlayer && this.enemyCtrl.def.isBoss && this.enemyCtrl.def.bossIsland !== undefined) {
      // the key-bearer talks over the fight: on its second move, then every fourth
      this.bossActs += 1;
      if (this.bossActs === 2 || (this.bossActs > 2 && (this.bossActs - 2) % 4 === 0)) this.bossSay('taunt', BOSS_LINES[this.enemyCtrl.def.bossIsland]?.taunt ?? '', 0.3);
    }
    this.activeActorBanner = isPlayer
      ? `${this.stats.name.toUpperCase()} ACTS`
      : `${this.enemyCtrl.def.name.toUpperCase()} ACTS`;
    this.uiHooks.onCombatStateUpdated(this.buildUIState());

    if (StatusEffectManager.hasStatus(actorStatuses, 'stunned')) {
      this.uiHooks.onBattleLog(`${actorName} is STUNNED and cannot act this turn!`, 'status');
      this.uiHooks.onFloatingText(actorPos, 'STUNNED!', 'buff');
      await delay(720);
      return false;
    }

    // 1. CAPTURE WILD ANIMAL ACTION
    if (action.type === 'capture' && action.itemId && isPlayer) {
      const orb = ITEMS_DB[action.itemId];
      if (!orb || !this.enemyCtrl.def.wildSpeciesId) return false;

      this.inventory.removeItem(orb.id, 1);
      const chance = this.getCaptureChanceForOrb(orb.id);
      const roll = Math.random() * 100;
      const success = roll <= chance;
      const shakes = success ? 3 : Math.max(1, Math.floor((chance / 100) * 3));

      this.uiHooks.onBattleLog(
        `${actorName} hurls a ${orb.name} at ${this.enemyCtrl.def.name} (${chance}% Capture Chance)...`,
        'system'
      );

      this.cameraCtrl.triggerActionCutaway(actorPos, targetPos);
      this.sound.playBuff(true);
      // A Boxer celebrates only after a successful catch, not while throwing.
      if (this.stats.heroClass !== 'boxer') this.sound.voices?.hero('capture', { delay: 0.1 });

      const orbColor =
        orb.id === 'master_snare' ? 0xf59e0b : orb.id === 'silver_snare' ? 0x38bdf8 : 0xd97706;

      // The animal remains full-size during the throw, then is drawn into the orb on contact.
      const captureRoot = this.enemyCtrl.rootObject;
      const originalScale = captureRoot.scale.clone();
      this.playerCtrl.rig.playActionAnimation('cast', 0.8);
      await this.vfx.animateCaptureOrbThrow(actorPos, targetPos, orbColor, shakes, success, (amount) => {
        captureRoot.scale.copy(originalScale).multiplyScalar(Math.max(0.001, 1 - amount));
      });

      if (success) {
        this.sound.playVictory();
        this.sound.voices?.hero(heroMomentBark(this.stats.heroClass, 'tame'), { force: true, delay: 0.3 });
        const previousCompanion = this.companions.activeCompanion;
        const captured = this.companions.addCapturedCompanion(
          this.enemyCtrl.def.wildSpeciesId,
          this.enemyCtrl.def.level,
          this.playerCtrl.position
        );
        this.uiHooks.onBattleLog(
          `GOTCHA! ${captured.nickname} was tamed and joined your Companion Menagerie!`,
          'system'
        );
        this.uiHooks.onFloatingText(targetPos, 'CAPTURED!', 'heal');

        const xpGain = Math.round(this.enemyCtrl.def.xpReward * 1.15);
        const levelUp = ExperienceManager.awardXp(this.stats, xpGain);
        const compUp = this.companions.awardCompanionXp(Math.round(xpGain * 0.6));
        this.companions.second?.awardCompanionXp(Math.round(xpGain * 0.6));

        // Show the actual captured species, even when another companion is already equipped.
        const previousIndex = previousCompanion ? this.companions.roster.indexOf(previousCompanion) : -1;
        if (previousIndex >= 0) this.companions.setActiveCompanion(this.companions.roster.indexOf(captured), this.playerCtrl.position);
        this.enemyCtrl.rootObject.scale.copy(originalScale);
        this.poofAway(this.enemyCtrl);
        this.enemyCtrl.markDefeated();
        this.tamingReveal = true;
        const tamePos = this.companions.worldPosition.clone();
        if (this.companions.activeRig) {
          this.companions.activeRig.root.rotation.y = Math.atan2(actorPos.x - tamePos.x, actorPos.z - tamePos.z);
        }
        const wild = COMPANIONS_DB[this.enemyCtrl.def.wildSpeciesId];
        const tameColor = wild?.visual.eyeOrGlowColor ?? 0x2dd4bf;
        const ownShot = this.startTameShot(actorPos, tamePos, 4.8);
        const oldYaw = this.playerCtrl.facingYaw;
        this.playerCtrl.faceTowards(tamePos);
        this.playerCtrl.rig.playActionAnimation('bond', 4.5);
        CineOverlay.begin(tameColor, 'Beast Tamed', captured.nickname, 'bond');
        CineOverlay.flash(tameColor, 320, 0.5);
        this.sound.playMountSummon();
        this.cameraCtrl.triggerShake(0.22, 0.5);
        this.vfx.spawnShockwave(tamePos.clone(), tameColor, 2.2);
        this.vfx.spawnAuraRing(tamePos, tameColor);
        this.companions.activeRig?.setHappy(4.8);
        this.companions.activeRig?.playAction('taunt', 1.4);
        CineOverlay.say('A bond is forged.', 2800);
        await waitSim(2200);
        this.vfx.spawnAuraRing(tamePos, tameColor);
        CineOverlay.say('Together, we are stronger.', 2200);
        await waitSim(2600);
        this.playerCtrl.facingYaw = oldYaw;
        this.tamingReveal = false;
        if (previousIndex >= 0) this.companions.setActiveCompanion(previousIndex, this.playerCtrl.position);
        CineOverlay.end();
        if (ownShot) this.cameraCtrl.endCinematic();
        this.cameraCtrl.returnToDefaultCombatFraming();
        await delay(350);
        this.enemyCtrl.markDefeated();
        this.stateManager.transitionTo(GameState.Victory);

        this.uiHooks.onVictory({
          enemyName: this.enemyCtrl.def.name,
          enemyArchetype: this.enemyCtrl.def.archetype,
          xpGained: xpGain,
          goldGained: this.enemyCtrl.def.goldReward,
          itemsObtained: [],
          weaponsObtained: [],
          armorsObtained: [],
          capturedBeastName: `${captured.nickname} (Lv.${captured.level})`,
          companionLevelUp: compUp?.leveledUp ? `${compUp.name} reached Lv.${compUp.newLevel}!` : undefined,
          levelUp,
        });
        return true;
      } else {
        // Broke free! Restore scale
        this.enemyCtrl.rootObject.scale.copy(originalScale);
        this.vfx.spawnShockwave(targetPos.clone(), orbColor, 1.8);
        this.sound.playMiss();
        this.uiHooks.onBattleLog(
          `Aargh! ${this.enemyCtrl.def.name} broke free from the ${orb.name}! Weaken it further!`,
          'crit'
        );
        this.uiHooks.onFloatingText(targetPos, 'BROKE FREE!', 'miss');
        this.cameraCtrl.returnToDefaultCombatFraming();
        this.uiHooks.onCombatStateUpdated(this.buildUIState());
        await delay(600);
        return false;
      }
    }

    // 2. DIRECTED COMPANION COMMAND ACTION
    if (action.type === 'companion_cmd' && isPlayer) {
      if (action.companionMove === 'combo') return await this.executeCompanionCombo();
      return await this.executeCompanionDirectedSkill(action.companionMove === 'signature');
    }

    // 2B. ULTIMATE AETHER OVERDRIVE LIMIT BREAK!
    if (action.type === 'overdrive' && isPlayer) {
      return await this.executePlayerOverdriveUltimate();
    }

    // 2C. STANCE-SWAP COMBO STRIKE (Instant Firearm <-> Melee Swap + Dual Follow-Up!)
    if (action.type === 'swap_strike' && isPlayer) {
      return await this.executePlayerSwapStrike();
    }

    // 3. ESCAPE ACTION
    if (action.type === 'escape') {
      this.escapeAttempts += 1;
      const pSpeed = DamageCalculator.calculateEffectiveSpeed(this.createPlayerSnapshot());
      const eSpeed = DamageCalculator.calculateEffectiveSpeed(this.createEnemySnapshot());
      const escapeChance = Math.min(
        95,
        Math.max(25, Math.round(52 + (pSpeed - eSpeed) * 4 + this.escapeAttempts * 15))
      );

      this.uiHooks.onBattleLog(`${actorName} attempts to disengage (${escapeChance}% chance)...`, 'system');
      await delay(600);

      if (Math.random() * 100 <= escapeChance) {
        this.sound.playBuff(true);
        this.uiHooks.onBattleLog('Escaped safely from the encounter!', 'system');
        await this.handleEscapeSuccess();
        return true;
      } else {
        this.sound.playMiss();
        this.uiHooks.onBattleLog('Could not escape! Your opponent cuts off your retreat!', 'miss');
        await delay(500);
        return false;
      }
    }

    // 4. ITEM ACTION
    if (action.type === 'item' && action.itemId) {
      const item = ITEMS_DB[action.itemId];
      if (!item) return false;

      if (isPlayer) {
        this.inventory.removeItem(item.id, 1);
      } else {
        this.enemyRemainingHeals = Math.max(0, this.enemyRemainingHeals - 1);
        this.foeBark('heal', { delay: 0.2 });
      }

      this.uiHooks.onBattleLog(`${actorName} uses ${item.name}!`, 'status');
      this.vfx.spawnAuraRing(actorPos, 0x34d399);
      this.sound.playBuff(true);
      if (isPlayer) this.sound.voices?.hero('heal', { delay: 0.25 });

      if (item.id === 'beast_treat' && isPlayer) {
        const fed = this.companions.feedActiveCompanion();
        if (fed) {
          this.uiHooks.onBattleLog(
            `${this.companions.activeCompanion?.nickname} restored full HP and Bond rose to ${fed.bond}!`,
            'status'
          );
          this.uiHooks.onFloatingText(this.companions.worldPosition, 'FULL HP + BOND!', 'heal');
        }
        this.uiHooks.onCombatStateUpdated(this.buildUIState());
        await delay(650);
        return false;
      }

      if (item.guaranteedEscape && isPlayer) {
        if (this.enemyCtrl.def.isBoss && !this.enemyCtrl.isMonster) {
          this.uiHooks.onBattleLog('The Boss blows away the smoke screen!', 'crit');
          await delay(600);
          return false;
        }
        await delay(500);
        this.uiHooks.onBattleLog('Vanished in dense sulfur smoke!', 'system');
        await this.handleEscapeSuccess();
        return true;
      }

      if (item.healAmount) {
        if (isPlayer) {
          const healed = this.stats.heal(item.healAmount);
          this.uiHooks.onBattleLog(`${actorName} recovers ${healed} HP.`, 'status');
          this.uiHooks.onFloatingText(actorPos, `+${healed} HP`, 'heal');
        } else {
          const before = this.enemyCtrl.def.attributes.hp;
          this.enemyCtrl.def.attributes.hp = Math.min(
            this.enemyCtrl.def.attributes.maxHp,
            before + item.healAmount
          );
          const healed = this.enemyCtrl.def.attributes.hp - before;
          this.uiHooks.onBattleLog(`${actorName} restores ${healed} HP!`, 'status');
          this.uiHooks.onFloatingText(actorPos, `+${healed} HP`, 'heal');
        }
      }

      if (item.cureStatuses) {
        if (isPlayer) {
          this.playerStatuses = StatusEffectManager.removeNegativeStatuses(this.playerStatuses);
        } else {
          this.enemyStatuses = StatusEffectManager.removeNegativeStatuses(this.enemyStatuses);
        }
        this.uiHooks.onBattleLog(`${actorName} cured negative ailments!`, 'status');
      }

      if (item.combatBuff) {
        const stages = isPlayer ? this.playerStages : this.enemyStages;
        StatusEffectManager.applyStageChange(stages, item.combatBuff.stat, item.combatBuff.stages);
        this.uiHooks.onBattleLog(
          `${actorName}'s ${item.combatBuff.stat.toUpperCase()} rose sharply!`,
          'status'
        );
        this.uiHooks.onFloatingText(actorPos, `+${item.combatBuff.stat.toUpperCase()}`, 'buff');
      }

      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      await delay(680);
      return false;
    }

    // 5. STANDARD ATTACK OR WEAPON SKILL
    const skill = action.type === 'skill' && action.skillId ? SKILLS_DB[action.skillId] : undefined;
    const weapon = isPlayer ? this.weapons.equippedWeapon : this.enemyCtrl.weapon;
    const moveLabel =
      !isPlayer && this.enemyCtrl.isMonster
        ? skill
          ? skill.name
          : weapon.name
        : !isPlayer && this.enemyCtrl.def.hostileCreatureId
        ? skill ? skill.name : 'Feral Claw'
        : !isPlayer && this.enemyCtrl.isWildBeast
        ? skill
          ? 'Savage Pounce'
          : 'Feral Claw'
        : skill
        ? skill.name
        : `${weapon.name} Attack`;

    if (skill && skill.cooldown > 0) {
      if (isPlayer) {
        this.playerCooldowns.set(skill.id, skill.cooldown + 1);
      } else {
        this.enemyCooldowns.set(skill.id, skill.cooldown + 1);
      }
    }

    this.uiHooks.onBattleLog(`${actorName} uses ${moveLabel}!`, 'normal');
    if (!isPlayer && skill && skill.powerMultiplier !== 0) {
      // the special move gets a name: a Sovereign calls it out, a foe shouts something
      if (this.enemyCtrl.def.isBoss) this.bossLine('skill', 0.2, 1);
      else this.foeBark('skill', { delay: 0.2 });
    }

    if (skill && skill.powerMultiplier === 0) {
      const boxingArt = isPlayer ? boxerArt(this.stats.heroClass, weapon.subType, skill.id) : undefined;
      if (isPlayer) this.sound.voices?.hero(boxingArt ? `boxer_art_${boxingArt.voice}` : this.celestialVoice(skill.id) ?? 'heavy', { force: true });
      if (skill.isCounterStance) {
        if (isPlayer) this.playerCounterStance = true;
        else this.enemyCounterStance = true;
        this.uiHooks.onBattleLog(`${actorName} readies an iron Counter Stance!`, 'status');
      }
      this.sound.playBuff(true);
      this.vfx.spawnAuraRing(actorPos, 0x38bdf8);
      if (isPlayer) {
        this.playerCtrl.rig.playActionAnimation(boxingArt?.pose ?? (skill.isCounterStance ? 'guard' : 'cast'), 0.65);
      } else if (this.enemyCtrl.humanRig) {
        this.enemyCtrl.humanRig.playActionAnimation(skill.isCounterStance ? 'guard' : 'cast', 0.65);
      } else if (this.enemyCtrl.animalRig) {
        this.enemyCtrl.animalRig.playAction('roar', 0.8);
        if (this.enemyCtrl.isMonster) this.sound.playMonsterRoar(0.5, this.enemyCtrl.voiceKey, true);
      }

      this.applySkillSecondaryEffects(isPlayer, skill);
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      await delay(700);
      return false;
    }

    // Offensive Attack / Skill: camera cut-in, then a staged strike (telegraph -> strike -> impact -> reaction)
    const attackerSnap = isPlayer ? this.createPlayerSnapshot() : this.createEnemySnapshot();
    const defenderSnap = isPlayer ? this.createEnemySnapshot() : this.createPlayerSnapshot();
    const calc = DamageCalculator.resolveAttack(attackerSnap, defenderSnap, skill);
    const passive = this.bossProfile?.passive;
    if (isPlayer && passive?.evade && calc.hit && Math.random() < passive.evade) {
      (calc as { hit: boolean }).hit = false;
      this.uiHooks.onBattleLog(`${this.enemyCtrl.def.name} slips away!`, 'status');
    }
    const weaponEnchant = weapon.enchantmentId ? ENCHANTMENTS_DB[weapon.enchantmentId] : undefined;

    const attackerC = this.combatantOf(isPlayer ? 'player' : 'enemy');
    const targetC = this.combatantOf(isPlayer ? 'enemy' : 'player');
    const strike = this.choreo.chooseStrike(attackerC, weapon, skill, isPlayer ? this.playerComboCount : Math.floor(Math.random() * 3));
    const arcColor = weaponEnchant
      ? weaponEnchant.glowColor
      : !isPlayer && this.enemyCtrl.isMonster
      ? this.enemyCtrl.def.visual.coatColor
      : weaponEffectColor(weapon) ?? (isPlayer ? 0x38bdf8 : this.enemyCtrl.isWildBeast ? 0x2dd4bf : 0xf97316);
    const animT = skill?.animationType;
    const isHeavy = animT === 'heavy_slash' || animT === 'jump_slash' || animT === 'snipe' || animT === 'jump_shot' || animT === 'spin_slash';
    const speedBoost = StatusEffectManager.hasStatus(actorStatuses, 'focused') ? 1.08 : 1;

    // Camera: blades, leaps and beast charges get a lateral 3/4 shot that keeps both fighters in frame; gunfire keeps the
    // punchy over-the-shoulder zoom. Enemy attacks wind up over the player's shoulder, then cut to the side as they strike.
    // (the airborne Skyfall Volley also takes the lateral shot so the leap itself is readable)
    const rangedStrike = ['shoot', 'snipe', 'rapid', 'fan_fire', 'cast', 'cast_multi', 'cast_nova', 'light_palm', 'light_palm_left', 'light_volley', 'light_nova'].includes(strike);
    const lowShot = ['jump_slash', 'jump_shot', 'slam', 'dive', 'pounce'].includes(strike);
    if (isPlayer) this.cameraCtrl.triggerActionCutaway(actorPos, targetPos, { side: !rangedStrike, low: lowShot });
    else this.cameraCtrl.triggerActionCutaway(actorPos, targetPos);
    await delay(140);

    // REAL-TIME AEGIS PARRY WINDOW: opens while the enemy winds up (telegraph), closes right before the blow lands
    let parryResult: 'parry' | 'graze' | 'none' = 'none';
    let finalDmg = 0;
    let appliedSoFar = 0;

    const applyHit = (i: number, n: number): void | 'stagger' | 'kill' => {
      if (!calc.hit) {
        if (i === n - 1) {
          this.uiHooks.onBattleLog('THE ATTACK MISSED!', 'miss');
          this.uiHooks.onFloatingText(targetPos, 'MISS!', 'miss');
          if (isPlayer) this.foeBark('dodge', { delay: 0.15 });
          else this.bossLine('foiled', 0.25, 0.7);
        }
        return;
      }
      if (i === 0) {
        // Apply Hit (with Combo Scaling, Stagger Bonus & Active Parry Mitigation)!
        finalDmg = calc.finalDamage;
        if (isPlayer) {
          this.playerComboCount += 1;
          const comboMult = 1 + Math.min(0.5, (this.playerComboCount - 1) * 0.08);
          const staggerMult = this.enemyStaggeredTurns > 0 ? 1.5 : 1.0;
          const guard = passive?.damageMult && !this.bossPhase2Triggered ? passive.damageMult : 1;
          finalDmg = Math.max(1, Math.round(this.outgoingDamage(finalDmg * comboMult * staggerMult * guard)));
        } else if (parryResult === 'parry') {
          finalDmg = Math.max(0, Math.round(finalDmg * 0.2)); // 80% Perfect Parry Reduction!
          this.vfx.spawnParryClashBurst(targetPos);
          this.sound.playParry();
          this.sound.voices?.hero(parryBark(this.stats.heroClass), { force: true, delay: 0.1 });
          this.foeBark('parried', { delay: 0.3 });
          this.bossLine('foiled', 0.5, 0.6);
          this.playerOverdrive = Math.min(100, this.playerOverdrive + 28);
          this.uiHooks.onFloatingText(targetPos, '⚡ PERFECT PARRY! (-80%)', 'buff');
          this.uiHooks.onBattleLog(
            `⚡ PERFECT AEGIS PARRY! ${targetName} deflects ${moveLabel} (-80% Dmg, +28% Overdrive & Riposte)!`,
            'crit'
          );
        } else if (parryResult === 'graze') {
          finalDmg = Math.max(1, Math.round(finalDmg * 0.6)); // 40% Evasive Sidestep Reduction!
          this.vfx.spawnAuraRing(targetPos, 0x38bdf8);
          this.sound.voices?.hero('dodge', { delay: 0.1 });
          this.playerOverdrive = Math.min(100, this.playerOverdrive + 14);
          this.uiHooks.onFloatingText(targetPos, 'SIDESTEP (-40%)', 'buff');
          this.uiHooks.onBattleLog(`Quick Sidestep! ${targetName} reduces incoming damage by 40%!`, 'status');
        } else {
          this.playerComboCount = 0; // Unblocked hit resets combo chain
          this.sound.voices?.hero(this.stats.heroClass === 'boxer' ? 'boxer_hurt' : 'hurt', { delay: 0.12 });
        }
        if (isPlayer) {
          this.enemyCtrl!.triggerHitFlash();
          this.foeBark(calc.isCritical ? 'crit' : 'hurt', { delay: 0.1 });
        } else if (parryResult !== 'parry') this.playerCtrl.rig.triggerHitFlash();
        this.cameraCtrl.triggerShake(calc.isCritical || isHeavy ? 0.34 : 0.16, calc.isCritical || isHeavy ? 0.32 : 0.18);
      } else {
        this.cameraCtrl.triggerShake(0.1, 0.1);
      }

      // damage lands in slices so flurries / fan fire visibly chew through the health bar
      const cumulative = Math.round((finalDmg * (i + 1)) / n);
      const part = Math.max(0, cumulative - appliedSoFar);
      appliedSoFar = cumulative;
      if (isPlayer) {
        this.enemyCtrl!.def.attributes.hp = Math.max(0, this.enemyCtrl!.def.attributes.hp - part);
      } else {
        this.stats.base.hp = Math.max(0, this.stats.base.hp - part);
      }
      if (n > 1 && i < n - 1) {
        this.uiHooks.onFloatingText(targetPos, `-${part}`, 'damage');
        this.uiHooks.onCombatStateUpdated(this.buildUIState());
        return;
      }

      // ---- final contact: bonuses, poise, logs ----
      if (isPlayer) {
        this.playerOverdrive = Math.min(100, this.playerOverdrive + (calc.isCritical ? 34 : 24));
      } else {
        this.playerOverdrive = Math.min(100, this.playerOverdrive + 18);
      }
      let broke = false;
      if (isPlayer && this.enemyStaggeredTurns <= 0 && this.enemyCtrl!.def.attributes.hp > 0) {
        // POISE / GUARD BREAK SYSTEM!
        const poiseDmg = (animT === 'heavy_slash' || animT === 'jump_slash' ? 48 : skill ? 36 : 26) + (calc.isCritical ? 16 : 0);
        this.enemyPoise = Math.max(0, this.enemyPoise - poiseDmg);
        if (this.enemyPoise <= 0) {
          this.enemyStaggeredTurns = 2;
          StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'stunned', 1);
          StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'exposed', 2);
          this.vfx.spawnGuardBreakShatter(targetPos);
          this.sound.playGuardBreak();
          this.sound.voices?.hero('gbreak', { delay: 0.25 });
          this.cameraCtrl.triggerShake(0.42, 0.38);
          TimeScale.hitStop(140);
          this.uiHooks.onBattleLog(`💥 GUARD SHATTERED! ${targetName} is Stunned & Takes 1.5x Damage!`, 'crit');
          this.uiHooks.onFloatingText(targetPos, '💥 GUARD BREAK!', 'crit');
          broke = true;
        }
      }
      if (calc.isCritical) {
        this.uiHooks.onBattleLog(
          `CRITICAL HIT! ${targetName} takes ${finalDmg} damage!${
            isPlayer && this.playerComboCount > 1 ? ` (${this.playerComboCount}-Hit Chain!)` : ''
          }`,
          'crit'
        );
        this.uiHooks.onFloatingText(targetPos, `CRIT -${finalDmg}!`, 'crit');
      } else {
        this.uiHooks.onBattleLog(`${targetName} takes ${finalDmg} damage.`, 'normal');
        this.uiHooks.onFloatingText(targetPos, `-${finalDmg}`, 'damage');
      }
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      if (!isPlayer && !this.lowSaid && this.stats.base.hp > 0 && this.stats.base.hp < this.stats.base.maxHp * 0.3) {
        this.lowSaid = true;
        this.sound.voices?.hero('low', { delay: 0.8 });
        // the foe presses its advantage: a Sovereign taunts the failing hero, a bandit gloats
        const isl = this.enemyCtrl!.def.bossIsland;
        if (!this.bossDesperateSaid && this.enemyCtrl!.def.isBoss && !this.enemyCtrl!.isMonster && isl !== undefined) {
          this.bossDesperateSaid = true;
          this.bossSay('desperate', BOSS_LINES[isl]?.desperate ?? '', 1.2, true);
        } else if (!this.foeGloatSaid) {
          this.foeGloatSaid = true;
          this.foeBark('gloat', { delay: 1.4 });
        }
      }
      if (isPlayer && this.enemyCtrl!.def.attributes.hp > 0) {
        const hpr = this.enemyCtrl!.def.attributes.hp / this.enemyCtrl!.def.attributes.maxHp;
        if (!this.foeLowSaid && hpr < 0.3) {
          this.foeLowSaid = true;
          this.foeBark('low', { delay: 0.7 });
        }
        if (!this.bossHurtSaid && hpr < 0.72 && this.enemyCtrl!.def.isBoss && this.enemyCtrl!.def.bossIsland !== undefined) {
          this.bossHurtSaid = true;
          this.bossSay('hurt', BOSS_LINES[this.enemyCtrl!.def.bossIsland]?.hurt ?? '', 0.6, true);
        }
      }
      const lethal = isPlayer ? this.enemyCtrl!.def.attributes.hp <= 0 : this.stats.base.hp <= 0;
      return lethal ? 'kill' : broke ? 'stagger' : undefined;
    };

    await this.choreo.attack(attackerC, targetC, strike, {
      connects: calc.hit,
      reaction: () => (parryResult === 'parry' ? 'guard' : parryResult === 'graze' ? 'dodge' : 'hit'),
      crit: calc.isCritical,
      heavy: isHeavy,
      color: arcColor,
      speed: speedBoost,
      onStrikeStart: () => {
        if (isPlayer) {
          const art = boxerArt(this.stats.heroClass, weapon.subType, skill?.id);
          const line = (art ? `boxer_art_${art.voice}` : null) ?? boxerAttackBark(this.stats.heroClass, action.type, weapon.subType) ?? (this.stats.heroClass === 'cavalier' && weapon.subType === 'Spear' ? 'cavalier_attack' : null) ?? this.celestialVoice(skill?.id) ?? (skill?.id.startsWith('talent_') ? 'talent_attack' : null);
          this.sound.voices?.hero(line ?? (calc.hit && calc.isCritical ? 'crit' : isHeavy ? 'heavy' : 'atk'), line === 'boxer_punch' ? {} : line ? { force: true } : skill ? { chance: 1 } : {});
        }
        else {
          this.foeBark(isHeavy ? 'heavy' : 'atk');
          this.bossLine('strike', 0, isHeavy ? 0.6 : 0.3);
        }
        if (!isPlayer && !rangedStrike) this.cameraCtrl.triggerActionCutaway(actorPos, targetPos, { side: true, low: lowShot });
      },
      telegraph: isPlayer
        ? undefined
        : async () => {
            if (calc.hit) {
              this.activeActorBanner = `⚡ TAP [SPACE / PARRY] NOW! (${moveLabel})`;
              this.uiHooks.onCombatStateUpdated(this.buildUIState());
              parryResult = await this.uiHooks.onPromptReactionDefense(moveLabel, Math.round(780 * (passive?.parryScale ?? 1)));
            } else {
              await delay(560);
            }
          },
      onImpact: applyHit,
    });

    if (!calc.hit) {
      if (isPlayer) this.playerComboCount = 0;
      this.cameraCtrl.returnToDefaultCombatFraming();
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      await delay(420);
      return false;
    }

    // PERFECT PARRY AUTOMATIC RIPOSTE COUNTER-STRIKE & POISE SHRED (a real animated counter, not a floating number)
    if (!isPlayer && (parryResult as string) === 'parry' && this.stats.base.hp > 0 && this.enemyCtrl.def.attributes.hp > 0) {
      await delay(180);
      const riposteDmg = this.outgoingDamage(Math.max(12, this.stats.base.attack * 1.15));
      const riposteStrike = parryRiposteStrike(this.stats.heroClass, this.weapons.equippedWeapon.subType, this.weapons.equippedWeapon.category);
      await this.choreo.attack(this.combatantOf('player'), this.combatantOf('enemy'), riposteStrike, {
        connects: true,
        reaction: 'hit',
        crit: true,
        heavy: true,
        color: 0x38bdf8,
        onImpact: () => {
          if (!this.enemyCtrl) return;
          this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - riposteDmg);
          this.enemyPoise = Math.max(0, this.enemyPoise - 40);
          this.enemyCtrl.triggerHitFlash();
          this.uiHooks.onBattleLog(`⚡ AEGIS RIPOSTE! ${targetName} counters for ${riposteDmg} damage & -40 Poise!`, 'crit');
          this.uiHooks.onFloatingText(actorPos, `RIPOSTE -${riposteDmg}!`, 'crit');
          this.uiHooks.onCombatStateUpdated(this.buildUIState());
          if (this.enemyPoise <= 0 && this.enemyStaggeredTurns <= 0 && this.enemyCtrl.def.attributes.hp > 0) {
            this.enemyStaggeredTurns = 2;
            StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'exposed', 2);
            this.vfx.spawnGuardBreakShatter(actorPos);
            this.sound.playGuardBreak();
            this.uiHooks.onFloatingText(actorPos, '💥 PARRY BREAK!', 'crit');
            return 'stagger';
          }
          return this.enemyCtrl.def.attributes.hp <= 0 ? 'kill' : undefined;
        },
      });
    }

    // WEAPON ENCHANTMENT ON-HIT TRIGGERS (Lifesteal + Elemental Status Proc!)
    if (isPlayer && weaponEnchant) {
      if (weaponEnchant.lifestealFraction && finalDmg > 0) {
        const drained = Math.max(2, Math.round(finalDmg * weaponEnchant.lifestealFraction));
        const healed = this.stats.heal(drained);
        if (healed > 0) {
          this.vfx.spawnAuraRing(actorPos, weaponEnchant.glowColor);
          this.uiHooks.onBattleLog(
            `${weaponEnchant.name} siphons +${healed} HP back to ${actorName}!`,
            'status'
          );
          this.uiHooks.onFloatingText(actorPos, `SIPHON +${healed}`, 'heal');
        }
      }
      if (
        calc.hit && this.enemyCtrl.def.attributes.hp > 0 &&
        weaponEnchant.onHitStatus &&
        Math.random() <= weaponEnchant.onHitStatus.chance
      ) {
        const res = StatusEffectManager.addOrRefreshStatus(
          this.enemyStatuses,
          weaponEnchant.onHitStatus.id,
          weaponEnchant.onHitStatus.turns
        );
        this.vfx.spawnAuraRing(targetPos, weaponEnchant.glowColor);
        this.uiHooks.onBattleLog(
          `${weaponEnchant.name} Enchantment inflicts ${res.instance.name} on ${targetName}!`,
          'status'
        );
        this.uiHooks.onFloatingText(targetPos, `${res.instance.name.toUpperCase()}!`, 'buff');
      }
    }

    // GEAR ENCHANTMENT THORNS REFLECT TRIGGER (when Enemy strikes Player!)
    if (!isPlayer && this.stats.base.hp > 0) {
      const gearTotals = this.equipment.getCombinedBonuses();
      if (gearTotals.thornsReflectFraction > 0 && finalDmg > 0) {
        const thornsDmg = this.outgoingDamage(Math.max(3, finalDmg * gearTotals.thornsReflectFraction));
        this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - thornsDmg);
        this.enemyCtrl.triggerHitFlash();
        this.vfx.spawnImpactSparks(actorPos, false);
        this.uiHooks.onBattleLog(
          `Retribution Arc-Ward reflects ${thornsDmg} damage back at ${actorName}!`,
          'crit'
        );
        this.uiHooks.onFloatingText(actorPos, `THORNS -${thornsDmg}`, 'crit');
      }
    }

    if (skill) {
      this.applySkillSecondaryEffects(isPlayer, skill, calc.hit);
    }

    const defenderSurvived = isPlayer
      ? this.enemyCtrl.def.attributes.hp > 0
      : this.stats.base.hp > 0;

    if (calc.counterDamageToAttacker > 0 && defenderSurvived) {
      await delay(300);
      this.sound.playSwordSlash(false);
      this.vfx.spawnSlashArc(actorPos, 0xfacc15, false);
      const counterDamage = isPlayer ? calc.counterDamageToAttacker : this.outgoingDamage(calc.counterDamageToAttacker);
      if (isPlayer) {
        this.playerCtrl.rig.triggerHitFlash();
        if (this.stats.heroClass === 'boxer') this.sound.voices?.hero('boxer_hurt', { delay: 0.12 });
        this.stats.base.hp = Math.max(0, this.stats.base.hp - counterDamage);
      } else {
        this.enemyCtrl.triggerHitFlash();
        this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - counterDamage);
      }
      this.uiHooks.onBattleLog(
        `COUNTER STANCE! ${targetName} parries and strikes back for ${counterDamage} damage!`,
        'crit'
      );
      this.uiHooks.onFloatingText(actorPos, `COUNTER -${counterDamage}`, 'crit');
    }

    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    await delay(580);
    this.cameraCtrl.returnToDefaultCombatFraming();

    return await this.checkBattleEndCondition();
  }

  private async executePlayerSwapStrike(): Promise<boolean> {
    if (!this.enemyCtrl) return false;

    const oldW = this.weapons.equippedWeapon;
    const newW = this.weapons.quickSwapCategory();
    const actorPos = this.playerCtrl.position.clone();
    const targetPos = this.enemyCtrl.position.clone();

    this.activeActorBanner = `STANCE-SWAP COMBO: ${newW.name.toUpperCase()}!`;
    this.uiHooks.onBattleLog(
      `${this.stats.name} executes a flash Stance-Swap from ${oldW.name} to ${newW.name} (+SPD & Dual Strike)!`,
      'crit'
    );
    StatusEffectManager.applyStageChange(this.playerStages, 'speed', 1);
    this.sound.playBuff(true);
    this.vfx.spawnAuraRing(actorPos, 0xe879f9);
    this.cameraCtrl.triggerActionCutaway(actorPos, targetPos, { side: newW.category !== 'firearm' });
    await delay(220);

    // flash-draw into the new weapon: thrusts for the spear, a blade flurry or rapid burst otherwise
    await this.choreo.attack(this.combatantOf('player'), this.combatantOf('enemy'), this.stats.heroClass === 'cavalier' && newW.subType === 'Spear' ? 'spear_flurry' : newW.subType === 'Light' ? 'light_volley' : newW.subType === 'Staff' ? 'cast_multi' : newW.category === 'firearm' ? 'rapid' : 'spin_slash', {
      connects: true,
      reaction: 'hit',
      crit: true,
      heavy: true,
      color: 0xe879f9,
      onStrikeStart: () => { if (this.stats.heroClass === 'cavalier' && newW.subType === 'Spear') this.sound.voices?.hero('cavalier_attack', { force: true }); },
      onImpact: () => undefined,
    });

    const pSnap = this.createPlayerSnapshot();
    const eSnap = this.createEnemySnapshot();
    const calc = DamageCalculator.resolveAttack(pSnap, eSnap);
    this.playerComboCount += 2;
    const staggerMult = this.enemyStaggeredTurns > 0 ? 1.5 : 1.0;
    const dmg = this.outgoingDamage(Math.max(10, (calc.hit ? calc.finalDamage : pSnap.attributes.attack) * 1.28 * staggerMult));

    this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - dmg);
    this.enemyPoise = Math.max(0, this.enemyPoise - 45);
    this.playerOverdrive = Math.min(100, this.playerOverdrive + 30);

    this.enemyCtrl.triggerHitFlash();
    this.cameraCtrl.triggerShake(0.32, 0.28);

    this.uiHooks.onBattleLog(
      `Stance-Swap Combo lands for ${dmg} damage & -45 Poise! (${this.playerComboCount}-Hit Chain!)`,
      'crit'
    );
    this.uiHooks.onFloatingText(targetPos, `SWAP COMBO -${dmg}!`, 'crit');

    if (this.enemyPoise <= 0 && this.enemyStaggeredTurns <= 0 && this.enemyCtrl.def.attributes.hp > 0) {
      this.enemyStaggeredTurns = 2;
      StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'stunned', 1);
      StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'exposed', 2);
      this.vfx.spawnGuardBreakShatter(targetPos);
          this.sound.playGuardBreak();
      this.uiHooks.onBattleLog(`💥 GUARD SHATTERED! ${this.enemyCtrl.def.name} is Stunned & Exposed!`, 'crit');
      this.uiHooks.onFloatingText(targetPos, '💥 GUARD BREAK!', 'crit');
    }

    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    await delay(520);
    this.cameraCtrl.returnToDefaultCombatFraming();
    return await this.checkBattleEndCondition();
  }

  private celestialVoice(skillId?: string): string | null {
    if (this.stats.heroClass !== 'celestial') return null;
    const branch = skillId?.match(/^talent_celestial_([0-5])_[1-3]$/)?.[1];
    const lines = ['radiance', 'starsight', 'sanctuary', 'orbit', 'judgment', 'ascension'];
    if (branch !== undefined) return `celestial_${lines[Number(branch)]}`;
    const arts: Record<string, string> = { light_bolt: 'radiance', light_barrage: 'orbit', light_lance: 'judgment', light_nova: 'ascension', light_starfall: 'starsight', light_focus: 'sanctuary' };
    return `celestial_${skillId && arts[skillId] ? arts[skillId] : 'attack'}`;
  }

  private async executePlayerOverdriveUltimate(): Promise<boolean> {
    if (!this.enemyCtrl) return false;
    this.playerOverdrive = 0;

    const w = this.weapons.equippedWeapon;
    const ench = w.enchantmentId ? ENCHANTMENTS_DB[w.enchantmentId] : undefined;
    const ultColor = ench ? ench.glowColor : this.playerCtrl.rig.rangedTint ?? (this.stats.heroClass === 'assassin' ? w.visualStyle.primaryColor : w.category === 'firearm' ? 0x38bdf8 : 0xfbbf24);
    const { name: ultName } = UltimateDirector.nameFor(w, this.stats.heroClass);

    const actorPos = this.playerCtrl.position.clone();
    const targetPos = this.enemyCtrl.position.clone();

    this.activeActorBanner = `OVERDRIVE ULTIMATE: ${ultName.toUpperCase()}`;
    if (!(this.stats.heroClass === 'boxer' && w.subType === 'Gauntlet') && !(this.stats.heroClass === 'assassin' && (w.subType === 'Wraith Blades' || w.subType === 'Dual Blades')) && !(this.stats.heroClass === 'cavalier' && w.subType === 'Spear') && w.subType !== 'Light')
      this.sound.voices?.hero(this.stats.heroClass === 'celestial' ? 'celestial_ultimate' : 'ult', { force: true });
    this.uiHooks.onBattleLog(`${this.stats.name} awakens 100% Aether Resonance: ${ultName}!`, 'crit');
    this.uiHooks.onCombatStateUpdated(this.buildUIState());

    // Guaranteed devastating Ultimate Damage + Companion Synergy Strike + Self Heal!  (rolled up-front so the cinematic
    // knows whether the last cut is a killing blow)
    const snap = this.createPlayerSnapshot();
    const eDef = this.enemyCtrl.def.attributes.defense;
    let rawUlt = (snap.attributes.attack * 2.15 + w.baseDamage * 1.95) * (34 / (34 + eDef * 0.55));
    const comp = this.companions.activeCompanion;
    const synergy = !!(comp && comp.hp > 0);
    if (comp && synergy) rawUlt += comp.attack * 1.35;
    const ultDamage = this.outgoingDamage(Math.max(28, rawUlt));
    const lethal = ultDamage >= this.enemyCtrl.def.attributes.hp;

    let appliedUlt = 0;
    const lightBeam = w.subType === 'Light';
    const sustained = lightBeam || (this.stats.heroClass === 'cavalier' && w.subType === 'Spear');
    // Spread the same precomputed total over the beam contacts. Keep a lethal
    // target standing until the final pulse, and reconcile any skipped cues.
    const land = (i: number, n: number): void => {
      if (!this.enemyCtrl) return;
      const part = ultimateDamageSlice(ultDamage, appliedUlt, this.enemyCtrl.def.attributes.hp, lethal, i, n, sustained);
      if (!part) return;
      appliedUlt += part;
      this.enemyCtrl.triggerHitFlash();
      this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - part);
      if (this.enemyCtrl.def.attributes.hp <= 0) this.enemyCtrl.playDeath();
      if (sustained && i < n - 1) {
        this.uiHooks.onFloatingText(targetPos, `-${part}`, 'damage');
        this.uiHooks.onCombatStateUpdated(this.buildUIState());
      }
    };

    try {
      await this.ultimate.play({
        player: this.combatantOf('player'),
        enemy: this.combatantOf('enemy'),
        weapon: w,
        color: ultColor,
        lethal,
        onHit: land,
      });
    } finally {
      land(0, 1);
    }

    if (synergy && comp) {
      this.uiHooks.onBattleLog(`${comp.nickname} synchronizes with your Overdrive for a Twin-Fang Resonance burst!`, 'status');
    }
    const selfHeal = this.stats.heal(Math.round(this.stats.base.maxHp * 0.2));
    StatusEffectManager.applyStageChange(this.playerStages, 'attack', 1);

    if (this.enemyCtrl.def.attributes.hp > 0) {
      StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'exposed', 2);
    }

    this.uiHooks.onBattleLog(
      `OVERDRIVE IMPACT! ${this.enemyCtrl.def.name} suffers ${ultDamage} True Aether Damage & Exposed! (+${selfHeal} HP restored)`,
      'crit'
    );
    this.uiHooks.onFloatingText(targetPos, `OVERDRIVE -${ultDamage}!`, 'crit');
    if (selfHeal > 0) {
      this.uiHooks.onFloatingText(actorPos, `+${selfHeal} HP`, 'heal');
    }

    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    await delay(620);
    this.cameraCtrl.returnToDefaultCombatFraming();

    return await this.checkBattleEndCondition();
  }

  private async executeCompanionDirectedSkill(isSignature: boolean, companion = this.companions, superFollowup = false): Promise<boolean> {
    const comp = companion.activeCompanion;
    const def = companion.activeDefinition;
    const rig = companion.activeRig;
    if (!comp || !def || !rig || !this.enemyCtrl) return false;

    const sig = def.signatureSkill;
    const moveName = isSignature ? sig.name : superFollowup ? 'Super Combo Finale' : 'Coordinated Fang Strike';
    const mult = isSignature ? sig.powerMultiplier : superFollowup ? 1.6 : 1.1;

    if (isSignature) {
      this.companionSigCooldowns.set(comp.uid, sig.cooldown + 1);
    }

    this.activeActorBanner = superFollowup ? `SUPER COMBO: ${comp.nickname.toUpperCase()}` : `COMPANION: ${comp.nickname.toUpperCase()}`;
    this.uiHooks.onBattleLog(`${comp.nickname} unleashes ${moveName}!`, superFollowup ? 'crit' : 'status');
    this.uiHooks.onCombatStateUpdated(this.buildUIState());

    const startPos = companion.worldPosition.clone();
    const targetPos = this.enemyCtrl.position.clone();
    this.cameraCtrl.triggerActionCutaway(startPos, targetPos, { side: true, low: true });

    const bondMult = 1 + (comp.bond / 100) * 0.2;
    const rawDmg =
      comp.attack * 1.45 * mult * bondMult * (28 / (28 + this.enemyCtrl.def.attributes.defense));
    const finalDmg = this.outgoingDamage(Math.max(5, rawDmg * (0.94 + Math.random() * 0.14)));
    const companionC: Combatant = { root: rig.root, human: null, beast: rig, home: startPos.clone() };
    companion.strikeControl = true;
    try {
      await this.choreo.attack(companionC, this.combatantOf('enemy'), rig.attackAction(isSignature), {
        connects: true,
        reaction: 'hit',
        crit: isSignature,
        heavy: isSignature,
        quiet: true,
        color: def.visual.eyeOrGlowColor,
        onImpact: () => {
          if (!this.enemyCtrl) return;
          this.enemyCtrl.triggerHitFlash();
          this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - finalDmg);
          this.cameraCtrl.triggerShake(isSignature ? 0.3 : 0.18, 0.2);
          this.sound.voices?.hero('ally', { delay: 0.25 });
          this.uiHooks.onBattleLog(`${this.enemyCtrl.def.name} takes ${finalDmg} companion damage!`, 'crit');
          this.uiHooks.onFloatingText(targetPos, `${comp.nickname} -${finalDmg}!`, 'crit');
          this.uiHooks.onCombatStateUpdated(this.buildUIState());
          return this.enemyCtrl.def.attributes.hp <= 0 ? 'kill' : undefined;
        },
      });
    } finally {
      companion.strikeControl = false;
    }

    if (isSignature) {
      if (
        this.enemyCtrl.def.attributes.hp > 0 &&
        sig.targetStatus &&
        Math.random() <= sig.targetStatus.chance
      ) {
        const res = StatusEffectManager.addOrRefreshStatus(
          this.enemyStatuses,
          sig.targetStatus.id,
          sig.targetStatus.turns
        );
        this.uiHooks.onBattleLog(
          `${this.enemyCtrl.def.name} is afflicted with ${res.instance.name}!`,
          'status'
        );
      }
      if (this.enemyCtrl.def.attributes.hp > 0 && sig.targetDebuff) {
        StatusEffectManager.applyStageChange(
          this.enemyStages,
          sig.targetDebuff.stat,
          sig.targetDebuff.stages
        );
        this.uiHooks.onBattleLog(
          `${this.enemyCtrl.def.name}'s ${sig.targetDebuff.stat.toUpperCase()} fell!`,
          'status'
        );
      }
      if (sig.playerBuff) {
        StatusEffectManager.applyStageChange(
          this.playerStages,
          sig.playerBuff.stat,
          sig.playerBuff.stages
        );
        this.uiHooks.onBattleLog(
          `${this.stats.name}'s ${sig.playerBuff.stat.toUpperCase()} rose from ${comp.nickname}'s roar!`,
          'status'
        );
      }
      if (sig.healPlayerAmount) {
        const healed = this.stats.heal(sig.healPlayerAmount);
        this.vfx.spawnAuraRing(this.playerCtrl.position, 0x4ade80);
        this.uiHooks.onBattleLog(
          `${comp.nickname}'s Sylvan Surge restores ${healed} HP to ${this.stats.name}!`,
          'status'
        );
        this.uiHooks.onFloatingText(this.playerCtrl.position, `+${healed} HP`, 'heal');
      }
    }

    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    await delay(520);
    this.cameraCtrl.returnToDefaultCombatFraming();
    return await this.checkBattleEndCondition();
  }

  /**
   * The companion combo: a short film (comboScripts.ts) in which the hero and his beast work the foe together, a different one for
   * every species. The damage is paid out contact by contact as the film lands them; the species' rider effect follows.
   */
  private async executeCompanionCombo(companion = this.companions, partner?: CompanionManager): Promise<boolean> {
    const comp = companion.activeCompanion;
    const def = companion.activeDefinition;
    const rig = companion.activeRig;
    if (!comp || !def || !rig || !this.enemyCtrl) return false;
    const baseCombo = COMBOS[def.species];
    if (!baseCombo) return await this.executeCompanionDirectedSkill(false, companion);
    const partnerRig = partner?.activeRig;
    const partnerComp = partner?.activeCompanion;
    const partnerDef = partner?.activeDefinition;
    const trio = !!(partner && partnerRig && partnerComp && partnerDef);
    const stagedCombo = partner && partnerRig && partnerComp && partnerDef
      ? makeTrioCombo(baseCombo, partnerRig, partnerDef.visual.eyeOrGlowColor, (v) => { partner.gaitOverride = v; })
      : baseCombo;
    const combo = this.stats.heroClass === 'boxer' ? makeBoxerCombo(stagedCombo, trio, partnerRig?.root) : stagedCombo;
    this.companionComboCooldown = partnerRig ? 5 : 4;

    const w = this.weapons.equippedWeapon;
    const snap = this.createPlayerSnapshot();
    const eDef = this.enemyCtrl.def.attributes.defense;
    const bondMult = 1 + (comp.bond / 100) * 0.2;
    // an evolved beast hits harder in the combo: +15% per stage
    const evoMult = 1 + 0.15 * (comp.stage ?? 0);
    const raw = (snap.attributes.attack * 1.25 + w.baseDamage * 1.15 + comp.attack * 1.9 * bondMult) * combo.power * evoMult * (34 / (34 + eDef * 0.55));
    const primaryDamage = this.outgoingDamage(Math.max(24, raw * (0.95 + Math.random() * 0.1)));
    // Preserve the previous super combo's second-pet finale damage, now delivered inside the film.
    const partnerRaw = partnerComp ? partnerComp.attack * 1.45 * 1.6 * (1 + partnerComp.bond / 100 * 0.2) * (28 / (28 + eDef)) : 0;
    const partnerDamage = partnerComp ? this.outgoingDamage(Math.max(5, partnerRaw * (0.94 + Math.random() * 0.14))) : 0;
    const total = primaryDamage + partnerDamage;
    const lethal = total >= this.enemyCtrl.def.attributes.hp;
    const n = combo.def.impacts.length;
    const targetPos = this.enemyCtrl.position.clone();

    this.activeActorBanner = `COMBO: ${combo.def.name.toUpperCase()}`;
    if (this.stats.heroClass !== 'boxer') this.sound.voices?.hero(partnerRig ? 'trinity' : `combo_${def.species}`, { force: true });
    this.uiHooks.onBattleLog(`${this.stats.name} and ${comp.nickname} unleash ${combo.def.name}!`, 'crit');
    this.uiHooks.onCombatStateUpdated(this.buildUIState());

    let dealt = 0;
    let next = 0;
    const apply = (i: number): void => {
      const e = this.enemyCtrl;
      if (!e) return;
      const last = i === n - 1;
      const want = last ? total - dealt : Math.round(total * (combo.shares[i] ?? 1 / n));
      // only the last contact may kill (the film plays out as directed)
      const dmg = Math.max(0, Math.min(want, last ? e.def.attributes.hp : Math.max(0, e.def.attributes.hp - 1)));
      dealt += dmg;
      e.triggerHitFlash();
      e.def.attributes.hp = Math.max(0, e.def.attributes.hp - dmg);
      if (last && e.def.attributes.hp <= 0) e.playDeath();
      this.uiHooks.onFloatingText(targetPos, last ? `COMBO -${dealt}!` : `-${dmg}`, 'crit');
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
    };

    companion.strikeControl = true;
    const partnerStart = partnerRig?.root.position.clone();
    const partnerRotation = partnerRig?.root.rotation.clone();
    if (partner) partner.strikeControl = true;
    try {
      await this.ultimate.play(
        {
          player: this.combatantOf('player'),
          enemy: this.combatantOf('enemy'),
          weapon: w,
          color: combo.color,
          lethal,
          onHit: (i) => {
            while (next <= i && next < n) apply(next++);
          },
          beast: rig,
          gait: (v) => {
            companion.gaitOverride = v;
          },
        },
        combo
      );
    } finally {
      companion.strikeControl = false;
      companion.gaitOverride = null;
      if (partner) { partner.strikeControl = false; partner.gaitOverride = null; }
      if (partnerRig && partnerStart && partnerRotation) {
        partnerRig.cancelAction();
        partnerRig.root.visible = true;
        partnerRig.root.position.copy(partnerStart);
        partnerRig.root.rotation.copy(partnerRotation);
      }
      while (next < n) apply(next++);
    }

    const e = this.enemyCtrl;
    this.uiHooks.onBattleLog(`${e.def.name} takes ${dealt} damage from the combo!`, 'crit');
    if (e.def.attributes.hp > 0) {
      const rider = (id: 'bleeding' | 'exposed' | 'stunned' | 'weakened', turns: number, chance = 1): void => {
        if (Math.random() > chance) return;
        const res = StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, id, turns);
        this.uiHooks.onBattleLog(`${e.def.name} is afflicted with ${res.instance.name}!`, 'status');
      };
      if (combo.extra === 'bleed') rider('bleeding', 3);
      else if (combo.extra === 'expose') rider('exposed', 2);
      else if (combo.extra === 'stun') rider('stunned', 1, 0.6);
      else if (combo.extra === 'weaken') rider('weakened', 3);
    }
    if (combo.extra === 'heal') {
      const healed = this.stats.heal(Math.round(this.stats.base.maxHp * 0.15));
      this.vfx.spawnAuraRing(this.playerCtrl.position, 0x4ade80);
      this.uiHooks.onBattleLog(`${comp.nickname}'s aether restores ${healed} HP to ${this.stats.name}!`, 'status');
      this.uiHooks.onFloatingText(this.playerCtrl.position, `+${healed} HP`, 'heal');
    }

    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    this.sound.voices?.hero('ally', { chance: 0.7, delay: 0.2 });
    await delay(520);
    this.cameraCtrl.returnToDefaultCombatFraming();
    return await this.checkBattleEndCondition();
  }

  private async executeCompanionAutoAssist(): Promise<boolean> {
    const comp = this.companions.activeCompanion;
    const def = this.companions.activeDefinition;
    const rig = this.companions.activeRig;
    if (!comp || !def || !rig || comp.hp <= 0 || !this.enemyCtrl) return false;

    // IMPORTANT UX GUARD: If fighting a Tamable Wild Beast that is already below 35% HP,
    // your loyal companion holds back from knocking it out so you can throw an Aether-Orb!
    const enemyHpRatio = this.enemyCtrl.def.attributes.hp / this.enemyCtrl.def.attributes.maxHp;
    if (this.enemyCtrl.isWildBeast && enemyHpRatio <= 0.35) {
      this.uiHooks.onBattleLog(
        `${comp.nickname}growls and holds back so you can Capture ${this.enemyCtrl.def.name}!`,
        'status'
      );
      return false;
    }

    this.activeActorBanner = `ALLY ASSIST: ${comp.nickname.toUpperCase()}`;
    this.uiHooks.onCombatStateUpdated(this.buildUIState());

    const startPos = this.companions.worldPosition.clone();
    const targetPos = this.enemyCtrl.position.clone();
    const assistDmg = Math.max(
      4,
      Math.round(comp.attack * 0.72 * (28 / (28 + this.enemyCtrl.def.attributes.defense)))
    );
    const assistC: Combatant = { root: rig.root, human: null, beast: rig, home: startPos.clone() };
    this.companions.strikeControl = true;
    try {
      await this.choreo.attack(assistC, this.combatantOf('enemy'), rig.attackAction(false), {
        connects: true,
        reaction: 'hit',
        crit: false,
        heavy: false,
        quiet: true,
        color: def.visual.eyeOrGlowColor,
        onImpact: () => {
          if (!this.enemyCtrl) return;
          this.enemyCtrl.triggerHitFlash();
          this.enemyCtrl.def.attributes.hp = Math.max(0, this.enemyCtrl.def.attributes.hp - assistDmg);
          this.uiHooks.onBattleLog(`${comp.nickname} follows up with a loyal strike for ${assistDmg} damage!`, 'status');
          this.uiHooks.onFloatingText(targetPos, `ALLY -${assistDmg}`, 'buff');
          this.sound.voices?.hero('ally', { chance: 0.35, delay: 0.25 });
          return this.enemyCtrl.def.attributes.hp <= 0 ? 'kill' : undefined;
        },
      });
    } finally {
      this.companions.strikeControl = false;
    }
    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    await delay(360);

    return await this.checkBattleEndCondition();
  }

  private applySkillSecondaryEffects(actorIsPlayer: boolean, skill: SkillDefinition, targetHit = true): void {
    if (!this.enemyCtrl) return;
    const actorName = actorIsPlayer ? this.stats.name : this.enemyCtrl.def.name;
    const targetName = actorIsPlayer ? this.enemyCtrl.def.name : this.stats.name;
    const actorStages = actorIsPlayer ? this.playerStages : this.enemyStages;
    const targetStages = actorIsPlayer ? this.enemyStages : this.playerStages;
    const actorStatuses = actorIsPlayer ? this.playerStatuses : this.enemyStatuses;
    const targetStatuses = actorIsPlayer ? this.enemyStatuses : this.playerStatuses;
    const actorPos = actorIsPlayer ? this.playerCtrl.position : this.enemyCtrl.position;
    const targetPos = actorIsPlayer ? this.enemyCtrl.position : this.playerCtrl.position;

    if (!actorIsPlayer) {
      // a foe that powers itself up or curses the hero says so
      const up = !!(skill.selfBuff || skill.selfStatus);
      const down = !!(skill.targetDebuff || skill.targetStatus);
      if (up && (!down || Math.random() < 0.5)) this.foeBark('buff', { delay: 0.35 });
      else if (down) this.foeBark('debuff', { delay: 0.5 });
    }

    if (skill.selfBuff) {
      const res = StatusEffectManager.applyStageChange(actorStages, skill.selfBuff.stat, skill.selfBuff.stages);
      if (!res.capped) {
        this.uiHooks.onBattleLog(
          `${actorName}'s ${skill.selfBuff.stat.toUpperCase()} increased!`,
          'status'
        );
        this.uiHooks.onFloatingText(actorPos, `+${skill.selfBuff.stat.toUpperCase()}`, 'buff');
      }
    }

    if (targetHit && skill.targetDebuff) {
      const res = StatusEffectManager.applyStageChange(
        targetStages,
        skill.targetDebuff.stat,
        skill.targetDebuff.stages
      );
      if (!res.capped) {
        this.uiHooks.onBattleLog(
          `${targetName}'s ${skill.targetDebuff.stat.toUpperCase()} fell!`,
          'status'
        );
        this.uiHooks.onFloatingText(targetPos, `${skill.targetDebuff.stat.toUpperCase()} DOWN`, 'buff');
      }
    }

    if (skill.healFraction) {
      if (actorIsPlayer) {
        const healed = this.stats.heal(Math.round(this.stats.base.maxHp * skill.healFraction));
        if (healed > 0) this.uiHooks.onFloatingText(actorPos, `+${healed}`, 'heal');
      } else {
        const d = this.enemyCtrl.def.attributes;
        const amt = Math.min(d.maxHp - d.hp, Math.round(d.maxHp * skill.healFraction));
        if (amt > 0) {
          d.hp += amt;
          this.uiHooks.onBattleLog(`${actorName} recovers ${amt} HP!`, 'status');
          this.uiHooks.onFloatingText(actorPos, `+${amt}`, 'heal');
        }
      }
    }

    if (skill.selfStatus && Math.random() <= skill.selfStatus.chance) {
      const res = StatusEffectManager.addOrRefreshStatus(
        actorStatuses,
        skill.selfStatus.id,
        skill.selfStatus.turns
      );
      this.uiHooks.onBattleLog(`${actorName} gained ${res.instance.name}!`, 'status');
    }

    const targetAlive = actorIsPlayer
      ? this.enemyCtrl.def.attributes.hp > 0
      : this.stats.base.hp > 0;

    if (targetHit && targetAlive && skill.targetStatus && Math.random() <= skill.targetStatus.chance) {
      const res = StatusEffectManager.addOrRefreshStatus(
        targetStatuses,
        skill.targetStatus.id,
        skill.targetStatus.turns
      );
      this.uiHooks.onBattleLog(`${targetName} is afflicted with ${res.instance.name}!`, 'status');
      this.uiHooks.onFloatingText(targetPos, res.instance.name.toUpperCase(), 'buff');
    }
  }

  private async checkBossPhaseTransition(): Promise<void> {
    if (!this.enemyCtrl || !this.enemyCtrl.def.isBoss || this.bossPhase2Triggered) return;
    const hpRatio = this.enemyCtrl.def.attributes.hp / this.enemyCtrl.def.attributes.maxHp;
    if (hpRatio > 0 && hpRatio <= 0.5) {
      this.bossPhase2Triggered = true;
      this.sound.playDuelChallenge();
      const prof = this.bossProfile;
      this.vfx.spawnAuraRing(this.enemyCtrl.position, prof?.aura ?? 0xff5500);
      this.vfx.spawnOverdriveBurst(this.enemyCtrl.position, prof?.aura ?? 0xff5500);
      this.enemyCtrl.bossGear?.enrage();
      if (this.enemyCtrl.monster) {
        // a colossus in a rage: it bellows and the ground shakes
        this.enemyCtrl.monster.playAction('roar', 1.5);
        this.cameraCtrl.triggerShake(0.34, 0.6);
        this.sound.playMonsterRoar(1, this.enemyCtrl.voiceKey);
      } else if (this.enemyCtrl.def.isBoss && this.enemyCtrl.def.bossIsland !== undefined) {
        // a Sovereign's war cry as its second phase begins
        this.sound.playBossRoar(this.enemyCtrl.voiceKey, 0.9);
      }
      StatusEffectManager.applyStageChange(this.enemyStages, 'attack', 1);
      StatusEffectManager.applyStageChange(this.enemyStages, 'speed', 1);
      StatusEffectManager.addOrRefreshStatus(this.enemyStatuses, 'focused', 3);
      if (prof?.p2?.heal) {
        const d = this.enemyCtrl.def.attributes;
        d.hp = Math.min(d.maxHp, d.hp + Math.round(d.maxHp * prof.p2.heal));
      }
      if (prof?.p2?.playerDebuff) StatusEffectManager.applyStageChange(this.playerStages, prof.p2.playerDebuff[0], prof.p2.playerDebuff[1]);
      this.uiHooks.onBattleLog(
        this.enemyCtrl.def.phase2Quote || `${this.enemyCtrl.def.name} enters Phase II!`,
        'crit'
      );
      if (this.enemyCtrl.def.bossIsland !== undefined) this.bossSay('phase2', BOSS_LINES[this.enemyCtrl.def.bossIsland]?.p2 ?? this.enemyCtrl.def.phase2Quote ?? '', 0.4, true);
      this.uiHooks.onFloatingText(this.enemyCtrl.position, this.enemyCtrl.isMonster ? 'ENRAGED!' : 'PHASE II: OVERDRIVE!', 'crit');
      this.uiHooks.onCombatStateUpdated(this.buildUIState());
      // A short phase reveal belongs to the key-holder's duel, and yields cleanly to any film already using the camera.
      const foe = this.enemyCtrl;
      const ownShot = !this.cameraCtrl.cinematicActive && !foe.isMonster;
      if (ownShot) {
        const start = performance.now(), duration = 2600;
        const target = foe.position.clone();
        const dir = this.playerCtrl.position.clone().sub(target).setY(0).normalize();
        if (dir.lengthSq() < .01) dir.set(0,0,1);
        const side = new THREE.Vector3(-dir.z,0,dir.x);
        const height = Math.max(1.8, foe.bodyHeight);
        CineOverlay.begin(prof?.aura ?? 0xffbb66, '', '', 'menace');
        CineOverlay.showTitle('PHASE II', foe.def.name);
        this.cameraCtrl.startCinematic((_u, out) => {
          const t = Math.min(1, (performance.now()-start)/duration);
          out.pos.copy(target).addScaledVector(dir, 4.6-1.0*t).addScaledVector(side, 1.8-0.5*t);
          out.pos.y = target.y + height * (.65 + .12*t);
          out.look.copy(target).setY(target.y + height*.72);
          out.fov = 43 - t*7; out.roll = .025*(1-t); out.shake = .012;
        }, () => Math.min(1,(performance.now()-start)/duration));
      }
      try { await delay(ownShot ? 2600 : 850); }
      finally { if (ownShot) { this.cameraCtrl.endCinematic(); CineOverlay.end(); } }
    }
  }

  /**
   * The taming beat's own two-shot: the hero and the new beast face to face, both fully in frame, the lens drifting in.
   * The beast takes the right of the frame (its name card sits on the left) unless a prop or a wall is in the way there.
   * Returns false when another film already owns the camera.
   */
  private startTameShot(heroPos: THREE.Vector3, beastPos: THREE.Vector3, secs: number): boolean {
    if (this.cameraCtrl.cinematicActive) return false;
    const u = beastPos.clone().sub(heroPos).setY(0);
    const span = u.length();
    if (span < 0.05) u.set(1, 0, 0);
    else u.divideScalar(span);
    const up = new THREE.Vector3(0, 1, 0);
    const mid = heroPos.clone().lerp(beastPos, 0.5);
    // how tall is the new beast? a great bear needs the lens further back than a cat
    const rig = this.companions.activeRig;
    const box = rig ? new THREE.Box3().setFromObject(rig.root) : null;
    const tall = box && isFinite(box.max.y) ? Math.max(0.5, box.max.y - box.min.y) : 1.2;
    const fitH = Math.max(1, (tall + 0.5) / 2.1);
    // portrait phones need the lens further back to hold both figures
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const fit = Math.max(1, 1.5 / aspect) * fitH;
    // the pair sits in the middle of the picture (the letterbox bars eat the top and bottom of the frame)
    const look = mid.clone().addScaledVector(up, Math.max(0.9, tall * 0.45));
    const beastLook = beastPos.clone().addScaledVector(up, Math.max(0.9, tall * 0.45));
    const far = 5.9 * fit;
    // the lens stands square to the pair; of the two sides keep the one with more room (props, walls, stalls)
    const sides = [-1, 1].map((k) => new THREE.Vector3(u.z * k, 0, -u.x * k));
    const room = (n: THREE.Vector3): number => {
      const a = look.clone().addScaledVector(n, far).addScaledVector(u, -0.9);
      const b = look.clone().addScaledVector(n, 4.3 * fit).addScaledVector(u, -1.3);
      return Math.min(this.cameraCtrl.obstacleDistance(look, a), this.cameraCtrl.obstacleDistance(look, b));
    };
    const d0 = room(sides[0]);
    const d1 = room(sides[1]);
    const n = d0 >= d1 ? sides[0] : sides[1];
    const free = Math.max(d0, d1);
    const pull = free === Infinity ? 1 : Math.min(1, Math.max(1.4, free - 0.35) / far);
    const t0 = performance.now();
    const progress = (): number => Math.min(1, (performance.now() - t0) / (secs * 1000));
    this.cameraCtrl.startCinematic((_p, out) => {
      const e = progress();
      const k = 1 - Math.pow(1 - e, 2.4); // ease-out push-in
      const dist = (5.9 - 1.3 * k) * fit * pull;
      const turn = 0.1 + 0.16 * k; // a few degrees around the pair, toward the beast's face
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      const dx = n.x * c - u.x * s;
      const dz = n.z * c - u.z * s;
      out.pos.set(look.x + dx * dist, look.y + 0.5 - 0.2 * k, look.z + dz * dist);
      const floor = this.cameraCtrl.groundAt(out.pos.x, out.pos.z) + 0.5;
      if (out.pos.y < floor) out.pos.y = floor;
      out.look.copy(look).lerp(beastLook, 0.3 + 0.2 * k);
      out.fov = 46 - 6 * k;
      out.shake = 0;
      out.roll = 0;
    }, progress);
    return true;
  }

  /** the body goes up in a cloud of dust right before the model is taken out of the world */
  private poofAway(foe: EnemyAIController): void {
    const big = foe.isMonster || foe.def.isBoss;
    const n = big ? 4 : 2;
    const r = Math.max(0.4, foe.bodyRadius) * 0.8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.6;
      this.tmpPoof.set(foe.position.x + Math.cos(a) * r * (i ? 1 : 0), foe.position.y, foe.position.z + Math.sin(a) * r * (i ? 1 : 0));
      this.vfx.spawnFootstepDust(this.tmpPoof, true);
    }
  }
  private readonly tmpPoof = new THREE.Vector3();

  private async processEndOfTurnPhase(): Promise<boolean> {
    if (!this.enemyCtrl) return true;

    const pTick = StatusEffectManager.processEndOfTurn(
      this.stats.name,
      this.stats.base.maxHp,
      this.stats.base.hp,
      this.playerStatuses
    );
    this.stats.base.hp = pTick.newHp;
    this.playerStatuses = pTick.remaining;
    for (const log of pTick.logs) {
      this.uiHooks.onBattleLog(log, 'status');
    }
    if (pTick.bleedDamage > 0) {
      this.uiHooks.onFloatingText(this.playerCtrl.position, `BLEED -${pTick.bleedDamage}`, 'damage');
    }

    const eTick = StatusEffectManager.processEndOfTurn(
      this.enemyCtrl.def.name,
      this.enemyCtrl.def.attributes.maxHp,
      this.enemyCtrl.def.attributes.hp,
      this.enemyStatuses,
      (this.enemyCtrl.def.isBoss ? 0.03 : 0.09) * levelDisadvantage(this.stats.level, this.enemyCtrl.def.level)
    );
    this.enemyCtrl.def.attributes.hp = eTick.newHp;
    this.enemyStatuses = eTick.remaining;
    for (const log of eTick.logs) {
      this.uiHooks.onBattleLog(log, 'status');
    }
    if (eTick.bleedDamage > 0) {
      this.uiHooks.onFloatingText(this.enemyCtrl.position, `BLEED -${eTick.bleedDamage}`, 'damage');
    }

    // Sovereign passives tick once per round
    const bpass = this.bossProfile?.passive;
    if (bpass && this.enemyCtrl.def.attributes.hp > 0 && this.stats.base.hp > 0) {
      const ed = this.enemyCtrl.def.attributes;
      if (bpass.regenPct && ed.hp < ed.maxHp) {
        const amt = Math.min(ed.maxHp - ed.hp, Math.max(2, Math.round(ed.maxHp * bpass.regenPct)));
        ed.hp += amt;
        this.uiHooks.onFloatingText(this.enemyCtrl.position, `+${amt}`, 'heal');
      }
      if (bpass.burn) {
        const dmg = Math.max(2, Math.round(this.stats.base.maxHp * bpass.burn));
        this.stats.base.hp = Math.max(1, this.stats.base.hp - dmg);
        this.uiHooks.onFloatingText(this.playerCtrl.position, `BURN -${dmg}`, 'damage');
        this.uiHooks.onBattleLog(`${bpass.name} scorches you for ${dmg}!`, 'status');
      }
      if (bpass.toxin && Math.random() < bpass.toxin) {
        StatusEffectManager.addOrRefreshStatus(this.playerStatuses, 'bleeding', 2);
        this.uiHooks.onBattleLog(`${bpass.name}: you are poisoned!`, 'status');
      }
    }

    for (const [k, v] of this.playerCooldowns.entries()) {
      if (v <= 1) this.playerCooldowns.delete(k);
      else this.playerCooldowns.set(k, v - 1);
    }
    for (const [k, v] of this.enemyCooldowns.entries()) {
      if (v <= 1) this.enemyCooldowns.delete(k);
      else this.enemyCooldowns.set(k, v - 1);
    }
    if (this.companionComboCooldown > 0) this.companionComboCooldown = Math.max(0, this.companionComboCooldown - 1);
    for (const [id, cooldown] of this.companionSigCooldowns) {
      if (cooldown <= 1) this.companionSigCooldowns.delete(id);
      else this.companionSigCooldowns.set(id, cooldown - 1);
    }
    if (this.enemyStaggeredTurns > 0) {
      this.enemyStaggeredTurns = Math.max(0, this.enemyStaggeredTurns - 1);
      if (this.enemyStaggeredTurns === 0 && this.enemyCtrl && this.enemyCtrl.def.attributes.hp > 0) {
        this.enemyPoise = this.enemyMaxPoise;
        this.uiHooks.onBattleLog(`${this.enemyCtrl.def.name} recovers their Guard Poise!`, 'system');
      }
    }

    // Sanctuary Life-Weave Gear Enchantment End-of-Turn Regen!
    const gearTotals = this.equipment.getCombinedBonuses();
    if (gearTotals.turnRegenPct > 0 && this.stats.base.hp > 0 && this.stats.base.hp < this.stats.base.maxHp) {
      const regenAmt = Math.max(3, Math.round(this.stats.base.maxHp * gearTotals.turnRegenPct));
      const healed = this.stats.heal(regenAmt);
      if (healed > 0) {
        this.vfx.spawnAuraRing(this.playerCtrl.position, 0x22c55e);
        this.uiHooks.onBattleLog(`Sanctuary Life-Weave Enchantment regenerates +${healed} HP!`, 'status');
        this.uiHooks.onFloatingText(this.playerCtrl.position, `REGEN +${healed}`, 'heal');
      }
    }

    this.uiHooks.onCombatStateUpdated(this.buildUIState());
    if (pTick.bleedDamage > 0 || eTick.bleedDamage > 0) {
      await delay(480);
    }

    return await this.checkBattleEndCondition();
  }

  private async checkBattleEndCondition(): Promise<boolean> {
    if (!this.enemyCtrl) return true;

    if (this.enemyCtrl.def.attributes.hp <= 0) {
      if (!this.enemyCtrl.isDying) {
        this.enemyCtrl.playDeath();
        TimeScale.slowMo(0.35, 520);
      }
      // (the killing blow may already have sent the foe into its collapse: the last words are said once either way)
      if (!this.foeDieSaid) {
        this.foeDieSaid = true;
        if (this.enemyCtrl.animalRig && !this.enemyCtrl.isMonster) this.sound.playCreatureCall(this.enemyCtrl.animalRig.audioKind, .5);
        this.foeBark('die', { force: true, delay: 0.25 });
      }
      this.sound.playVictory();
      this.sound.voices?.hero(heroMomentBark(this.stats.heroClass, 'win'), { force: true, delay: 0.9 });
      this.stateManager.transitionTo(GameState.Victory);
      if (this.enemyCtrl.isMonster) {
        // a colossus goes down: the ground shakes twice
        const p = this.enemyCtrl.position.clone();
        const col = this.enemyCtrl.def.visual.coatColor;
        this.cameraCtrl.triggerShake(0.45, 0.9);
        this.vfx.spawnShockwave(p, col, 3.2);
        window.setTimeout(() => {
          this.vfx.spawnShockwave(p, col, 2.2);
          this.sound.playSlamBoom();
          this.cameraCtrl.triggerShake(0.35, 0.6);
        }, 1100);
      }

      const def = this.enemyCtrl.def;
      let bonusGold = def.goldReward;
      const itemsObtained: string[] = [];
      const weaponsObtained: string[] = [];
      const armorsObtained: string[] = [];

      for (const drop of def.lootTable) {
        if (Math.random() <= drop.chance) {
          if (drop.itemId && ITEMS_DB[drop.itemId]) {
            this.inventory.addItem(drop.itemId, 1);
            itemsObtained.push(ITEMS_DB[drop.itemId].name);
          }
          if (drop.weaponId) {
            const baseW = WEAPONS_DB[drop.weaponId];
            let rolledRarity: LootRarity | undefined = baseW?.rarity;
            if (baseW) {
              const baseIdx = RARITY_ORDER.indexOf(baseW.rarity);
              const bossBonus = def.isBoss ? 0.3 : 0;
              const roll = Math.random() + bossBonus;
              const tierBoost = roll > 0.96 ? 2 : roll > 0.72 ? 1 : 0;
              rolledRarity = RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, baseIdx + tierBoost)];
            }
            const wRes = this.weapons.addWeapon(drop.weaponId, 0, rolledRarity);
            if (wRes.added) {
              weaponsObtained.push(`[${wRes.weapon.rarity}] ${wRes.weapon.name}`);
            } else if (wRes.upgradedRarity) {
              weaponsObtained.push(`✦ Ascended [${wRes.weapon.rarity}] ${wRes.weapon.name}`);
            } else {
              bonusGold += wRes.duplicateGold;
            }
          }
          if (drop.armorId) {
            const aRes = this.equipment.addGear(drop.armorId);
            if (aRes.added) {
              armorsObtained.push(aRes.item.name);
            } else {
              bonusGold += aRes.duplicateGold;
            }
          }
        }
      }

      this.inventory.addGold(bonusGold);
      const levelUp = ExperienceManager.awardXp(this.stats, def.xpReward);
      const compRes = this.companions.awardCompanionXp(Math.round(def.xpReward * 0.75));
      this.companions.second?.awardCompanionXp(Math.round(def.xpReward * 0.75));

      if (def.isBoss && def.bossIsland !== undefined) this.bossSay('defeat', BOSS_LINES[def.bossIsland]?.defeat ?? BOSSES[Math.min(BOSSES.length - 1, def.bossIsland)].defeat, 0.5, true);
      window.clearTimeout(this.stallTimer);
      await waitSim(this.enemyCtrl.isMonster ? 2500 : 1250);
      this.poofAway(this.enemyCtrl);
      this.enemyCtrl.markDefeated();

      this.uiHooks.onVictory({
        enemyName: def.name,
        enemyArchetype: def.archetype,
        enemyIsMonster: !!def.isMonster,
        enemyIsOptionalMonster: !!def.optionalMonster,
        xpGained: def.xpReward,
        goldGained: bonusGold,
        itemsObtained,
        weaponsObtained,
        armorsObtained,
        companionLevelUp: compRes?.leveledUp ? `${compRes.name} leveled up to Lv.${compRes.newLevel}!` : undefined,
        levelUp,
      });
      return true;
    }

    if (this.stats.base.hp <= 0) {
      if (!this.playerCtrl.rig.isDead) {
        this.playerCtrl.rig.playDeath(1.1);
        TimeScale.slowMo(0.4, 600);
      }
      this.sound.playBuff(false);
      this.foeBark('win', { force: true, delay: 0.7 });
      const isl = this.enemyCtrl.def.bossIsland;
      if (this.enemyCtrl.def.isBoss && !this.enemyCtrl.isMonster && isl !== undefined) {
        this.bossSay('victory', BOSS_LINES[isl]?.victory ?? '', 0.6, true);
      }
      window.clearTimeout(this.stallTimer);
      this.stateManager.transitionTo(GameState.Defeat);
      const goldPenalty = Math.min(this.inventory.gold, Math.round(this.inventory.gold * 0.15));
      this.inventory.spendGold(goldPenalty);
      await delay(1300);
      this.uiHooks.onDefeat(goldPenalty);
      return true;
    }

    return false;
  }

  private async handleEscapeSuccess(): Promise<void> {
    if (this.enemyCtrl) {
      this.enemyCtrl.resetAfterEscape();
    }
    this.stateManager.transitionTo(GameState.ReturningToExploration);
    this.cameraCtrl.setExplorationMode();
    this.playerCtrl.setControlsEnabled(true);
    this.uiHooks.onEscaped();
    this.stateManager.transitionTo(GameState.Exploration);
  }

  private tweenCharacterPosition(
    obj: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    durationMs: number
  ): Promise<void> {
    return new Promise((resolve) => {
      const start = performance.now();
      const step = () => {
        const elapsed = performance.now() - start;
        const t = Math.min(1, elapsed / durationMs);
        obj.position.lerpVectors(from, to, t);
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  private createPlayerSnapshot(): CombatantSnapshot {
    // Apply Active Animal Companion's Passive Aura + Equipped Hat/Armor & Gear Enchantments!
    const aura = this.companions.activeDefinition?.passiveBonus;
    const gear = this.equipment.getCombinedBonuses();

    const baseWithBonuses = {
      ...this.stats.base,
      maxHp: this.stats.base.maxHp + gear.bonusMaxHp,
      attack: this.stats.base.attack + (aura?.attackBonus || 0) + gear.bonusAttack,
      defense: this.stats.base.defense + (aura?.defenseBonus || 0) + gear.bonusDefense,
      speed: this.stats.base.speed + (aura?.speedBonus || 0) + gear.bonusSpeed,
      critChance: this.stats.base.critChance + (aura?.critBonus || 0) + gear.bonusCritChance,
    };

    return {
      name: this.stats.name,
      level: this.stats.level,
      attributes: baseWithBonuses,
      weapon: this.weapons.equippedWeapon,
      stages: { ...this.playerStages },
      statuses: this.playerStatuses,
      counterStanceActive: this.playerCounterStance,
    };
  }

  private createEnemySnapshot(): CombatantSnapshot {
    const enemy = this.enemyCtrl!;
    return {
      name: enemy.def.name,
      level: enemy.def.level,
      attributes: { ...enemy.def.attributes },
      weapon: enemy.weapon,
      stages: { ...this.enemyStages },
      statuses: this.enemyStatuses,
      counterStanceActive: this.enemyCounterStance,
    };
  }

  private getEnemyAvailableSkills(): SkillDefinition[] {
    if (!this.enemyCtrl) return [];
    const ids = [
      ...this.enemyCtrl.weapon.skillIds,
      ...(this.enemyCtrl.def.extraSkillIds || []),
    ];
    const unique = Array.from(new Set(ids));
    return unique.map((id) => SKILLS_DB[id]).filter(Boolean);
  }

  private buildUIState(): CombatUIState {
    const enemy = this.enemyCtrl!;
    const cdObj: Record<string, number> = {};
    for (const [k, v] of this.playerCooldowns.entries()) {
      cdObj[k] = v;
    }

    const w = this.weapons.equippedWeapon;
    const wEnch = w.enchantmentId ? ` [${ENCHANTMENTS_DB[w.enchantmentId]?.name}]` : '';
    const wName = (w.upgradeLevel > 0 ? `${w.name} +${w.upgradeLevel}` : w.name) + wEnch;

    const comp = this.companions.activeCompanion;
    const compDef = this.companions.activeDefinition;

    let estimatedCatchChance: number | undefined;
    if (enemy.def.wildSpeciesId) {
      estimatedCatchChance = this.companions.calculateCaptureProbability(
        enemy.def.wildSpeciesId,
        enemy.def.attributes.hp,
        enemy.def.attributes.maxHp,
        this.enemyStatuses.length > 0,
        1.0
      );
    }

    return {
      turnNumber: this.turnNumber,
      awaitingPlayerInput: this.awaitingInput,
      companionPrompt: this.companionPrompt?.activeCompanion && this.companionPrompt.activeDefinition ? {
        nickname: this.companionPrompt.activeCompanion.nickname, hp: this.companionPrompt.activeCompanion.hp, maxHp: this.companionPrompt.activeCompanion.maxHp,
        signatureName: this.companionPrompt.activeDefinition.signatureSkill.name,
        signatureCooldown: this.companionSigCooldowns.get(this.companionPrompt.activeCompanion.uid) ?? 0,
        comboName: COMBOS[this.companionPrompt.activeDefinition.species]?.def.name ?? 'Combo',
        comboCooldown: this.companionComboCooldown,
        partner: this.companionQueue.find(c => c.activeCompanion && c.activeCompanion.hp > 0 && c.activeRig)?.activeCompanion?.nickname ?? null,
      } : null,
      activeActorBanner: this.activeActorBanner,
      playerName: this.stats.name,
      playerLevel: this.stats.level,
      playerHp: this.stats.base.hp,
      playerMaxHp: this.stats.base.maxHp,
      playerOverdrive: this.playerOverdrive,
      playerComboCount: this.playerComboCount,
      canQuickSwapStrike:
        this.weapons.weapons.some((x) => x.category === 'firearm' && this.weapons.canUse(x)) &&
        this.weapons.weapons.some((x) => x.category === 'melee' && this.weapons.canUse(x)),
      playerWeaponName: wName,
      playerWeaponSubType: w.subType,
      playerStatuses: [...this.playerStatuses],
      playerStages: { ...this.playerStages },
      playerCooldowns: cdObj,
      companionInfo:
        comp && compDef
          ? {
              nickname: comp.nickname,
              speciesTitle: compDef.name,
              level: comp.level,
              stage: comp.stage ?? 0,
              hp: comp.hp,
              maxHp: comp.maxHp,
              signatureName: compDef.signatureSkill.name,
              signatureDesc: compDef.signatureSkill.description,
              signatureCooldown: this.companionSigCooldowns.get(comp.uid) ?? 0,
              auraText: compDef.passiveAuraText,
              comboName: COMBOS[compDef.species]?.def.name ?? '',
              comboDesc: COMBOS[compDef.species]?.desc ?? '',
              comboColor: COMBOS[compDef.species]?.color ?? 0xfad673,
              comboCooldown: this.companionComboCooldown,
              species: compDef.species,
            }
          : null,
      enemyName: enemy.def.name,
      enemyTitle: enemy.def.title,
      enemyLevel: enemy.def.level,
      enemyHp: enemy.def.attributes.hp,
      enemyMaxHp: enemy.def.attributes.maxHp,
      enemyPoise: this.enemyPoise,
      enemyMaxPoise: this.enemyMaxPoise,
      enemyStaggered: this.enemyStaggeredTurns > 0,
      enemyWeaponName: enemy.isWildBeast || enemy.def.hostileCreatureId ? 'Natural Fangs & Claws' : enemy.weapon.name,
      enemyStatuses: [...this.enemyStatuses],
      enemyStages: { ...this.enemyStages },
      isBoss: Boolean(enemy.def.isBoss),
      isMonster: enemy.isMonster,
      isWildBeast: enemy.isWildBeast,
      wildSpeciesId: enemy.def.wildSpeciesId,
      estimatedCatchChance,
      bossPhase2: this.bossPhase2Triggered,
    };
  }
}
