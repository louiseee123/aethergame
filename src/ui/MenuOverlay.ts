import { effectiveCritChance, effectiveCritDamage } from '../systems/DamageCalculator';
import { TALENT_TREES } from '../data/talents';
// The one menu box: a centred overlay with picture tiles for everything the hero owns.
//   Pack   - every weapon / hat / armour / consumable / material as an icon tile (filter + sort, hover for the numbers)
//   Runes, Beasts, Forge, Shop, Realms, Waygates, Stats - the same tile language, almost no sentences.
// Hover (mouse) or first tap (touch) shows a compact tooltip; click / second tap does the action.
import type { ArmorDefinition, EnchantmentId, ItemDefinition, LootRarity, OwnedCompanion, WeaponDefinition } from '../core/types';
import { ARMORS_DB } from '../data/armors';
import { companionDefAt, COMPANIONS_DB } from '../data/companions';
import { bondTier, EVOLUTION_STAGE_NAMES } from '../data/companionEvolutions';
import { LEGENDS } from '../data/companionsLegendary';
import { classDef, shopWeaponsFor } from '../data/classes';
import { ENCHANTMENTS_DB, GEAR_ENCHANTMENT_IDS, LAIR_RUNE_IDS, WEAPON_ENCHANTMENT_IDS } from '../data/enchantments';
import { LAIR_HOARD } from '../data/lairKeys';
import { ISLANDS_DB } from '../data/islands';
import { ITEMS_DB } from '../data/items';
import { SKILLS_DB } from '../data/skills';
import { getEffectiveWeaponCrit, getEffectiveWeaponDamage, RARITY_CONFIG, RARITY_ORDER, WEAPONS_DB } from '../data/weapons';
import type { CharacterStats, UpgradableStat } from '../systems/CharacterStats';
import type { CompanionManager } from '../systems/CompanionManager';
import type { EquipmentManager } from '../systems/EquipmentManager';
import type { InventoryManager } from '../systems/InventoryManager';
import type { WeaponManager } from '../systems/WeaponManager';
import { glyph } from './glyphs';
import { beastIcon, gearIcon, iconImg, itemIcon, runeIcon, weaponIcon } from './icons/ItemIcons';
import type { IconSpec } from './icons/ItemIcons';
import { tooltip } from './Tooltip';
import { CharacterPreview } from './CharacterPreview';

export type LegacyTab = 'weapons' | 'wardrobe' | 'enchant' | 'companions' | 'realms' | 'waygates' | 'items' | 'stats' | 'skills' | 'forge' | 'shop';
type Tab = 'pack' | 'runes' | 'beasts' | 'forge' | 'shop' | 'realms' | 'gates' | 'stats' | 'skills';
type Cat = 'all' | 'weapon' | 'gear' | 'item' | 'mat';
type Sort = 'rarity' | 'name' | 'power' | 'new';
type SfxKind = 'tick' | 'tab' | 'select' | 'buy' | 'deny' | 'open' | 'close' | 'equip';

export interface OverlayDeps {
  stats: CharacterStats;
  weapons: WeaponManager;
  equipment: EquipmentManager;
  inventory: InventoryManager;
  companions: CompanionManager;
  getIslandProgress: () => { currentIslandIndex: number; unlockedIslandIndex: number };
  /** lair runes found so far */
  getKnownRunes: () => ReadonlySet<string>;
  onTalentChanged: () => void;
  onSelectActiveCompanion: (index: number) => void;
  onSelectSecondCompanion: (index: number) => void;
  /** the beast is ready to evolve: the game pays for it and plays the film */
  onEvolveCompanion?: (index: number) => void;
  /** a pat on the head for the beast that is out */
  onPetCompanion?: () => void;
  onFastTravelTo: (x: number, z: number, name: string) => void;
  onTeleportToIsland: (islandIndex: number) => void;
  onToggleMount: () => void;
  getWaygates: () => { name: string; x: number; z: number }[];
  toast: (msg: string, ms?: number, icon?: string) => void;
  lootFeed: (title: string, sub: string, rarity: LootRarity) => void;
  sfx: (kind: SfxKind) => void;
  close: () => void;
}

interface PackEntry {
  kind: 'weapon' | 'hat' | 'armor' | 'item' | 'mat';
  key: string;
  idx: number;
  id: string;
  name: string;
  rarity: LootRarity;
  power: number;
  order: number;
  equipped: boolean;
  qty?: number;
  icon: IconSpec;
  badge?: string;
  rune?: number;
  /** a weapon the hero's class can't wield */
  locked?: boolean;
}

interface TileOpts {
  key?: string;
  icon?: IconSpec;
  rar?: LootRarity | 'none';
  /** css colour override for the frame (runes) */
  color?: string;
  act?: string;
  data?: Record<string, string | number>;
  qty?: number;
  badge?: string;
  eq?: boolean;
  owned?: boolean;
  dim?: boolean;
  sel?: boolean;
  rune?: number;
  price?: number;
  lowFunds?: boolean;
  size?: 'sm' | 'md' | 'lg';
  empty?: string;
  extra?: string;
  cls?: string;
}

const KIND_ORDER = ['weapon', 'hat', 'armor', 'item', 'mat'];
const CATS: { id: Cat; label: string; icon: string }[] = [
  { id: 'all', label: 'All', icon: 'bag' },
  { id: 'weapon', label: 'Weapons', icon: 'sword' },
  { id: 'gear', label: 'Gear', icon: 'armor' },
  { id: 'item', label: 'Items', icon: 'potion' },
  { id: 'mat', label: 'Materials', icon: 'gem' },
];
const SORTS: { id: Sort; label: string; icon: string }[] = [
  { id: 'rarity', label: 'Rarity', icon: 'star' },
  { id: 'name', label: 'Name', icon: 'scroll' },
  { id: 'power', label: 'Power', icon: 'bolt' },
  { id: 'new', label: 'New', icon: 'spark' },
];
const STAT_ROWS: { key: UpgradableStat; short: string; icon: string; gain: string }[] = [
  { key: 'maxHp', short: 'HP', icon: 'heart', gain: '+18 HP' },
  { key: 'attack', short: 'ATK', icon: 'sword', gain: '+3 ATK' },
  { key: 'defense', short: 'DEF', icon: 'shield', gain: '+3 DEF' },
  { key: 'speed', short: 'SPD', icon: 'bolt', gain: '+2 SPD' },
  { key: 'accuracy', short: 'ACC', icon: 'target', gain: '+3% ACC' },
  { key: 'critChance', short: 'CRIT', icon: 'crit', gain: '+0.5% raw CRIT (diminishing returns above 30%)' },
  { key: 'critDamage', short: 'CRIT DMG', icon: 'flash', gain: '+5% raw CRIT DMG (diminishing returns above 180%)' },
];

const rc = (r: LootRarity): string => RARITY_CONFIG[r]?.cssColor ?? '#cbd5e1';
const cssHex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

function rgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function short(s: string, n: number): string {
  const first = (s.split(/[.!?](?:\s|$)/)[0] ?? s).trim();
  const t = first.length <= n ? first : `${first.slice(0, n - 1).trimEnd()}…`;
  return t.replace(/<[^>]+>/g, '');
}

const delta = (n: number, unit = ''): string => (n === 0 ? '' : `<i class="d ${n > 0 ? 'up' : 'dn'}">${n > 0 ? '+' : ''}${n}${unit}</i>`);
const signed = (n: number, unit = ''): string => `${n >= 0 ? '+' : ''}${n}${unit}`;
const row = (icon: string, val: string, d = '', cls = ''): string => `<div class="tr ${cls}">${glyph(icon, 15)}<b>${val}</b>${d}</div>`;

export class MenuOverlay {
  public isOpen = false;
  private tab: Tab = 'pack';
  private cat: Cat = 'all';
  private sort: Sort = 'rarity';
  private shopCat: 'items' | 'gear' | 'weapons' = 'items';
  private target: { kind: 'weapon' | 'head' | 'body'; idx: number } = { kind: 'weapon', idx: 0 };
  private forgeIdx = 0;
  private beastIdx = 0;
  private preview: CharacterPreview | null = null;
  private search = '';
  private selectedTalent: string | null = null;
  private tips = new Map<string, { html: string; rc: string }>();
  private touchKey: string | null = null;
  private hoverKey: string | null = null;
  private lastPt = { x: 0, y: 0 };
  private extraTabs = new Set<Tab>();

  constructor(private host: HTMLElement, private d: OverlayDeps) {
    host.addEventListener('click', (e) => this.onClick(e));
    host.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (!input.matches('.pk-search')) return;
      const start = input.selectionStart, end = input.selectionEnd;
      this.search = input.value;
      this.render();
      const replacement = this.host.querySelector<HTMLInputElement>('.pk-search');
      replacement?.focus();
      if (start !== null && end !== null) replacement?.setSelectionRange(start, end);
    });
    host.addEventListener('scroll', () => { this.touchKey = null; tooltip().hide(); }, true);
    host.addEventListener('pointerover', (e) => this.onOver(e as PointerEvent));
    host.addEventListener('pointermove', (e) => {
      const pe = e as PointerEvent;
      this.lastPt = { x: pe.clientX, y: pe.clientY };
      if (pe.pointerType !== 'touch') tooltip().moveTo(pe.clientX, pe.clientY);
    });
    host.addEventListener('pointerout', (e) => {
      const pe = e as PointerEvent;
      if (pe.pointerType === 'touch') return;
      const to = pe.relatedTarget as HTMLElement | null;
      if (!to || !to.closest || !to.closest('[data-tip]')) {
        this.hoverKey = null;
        tooltip().hide();
      }
    });
  }

  // ===================================================================================================
  // public
  // ===================================================================================================
  open(legacy: LegacyTab): void {
    this.extraTabs.clear();
    switch (legacy) {
      case 'weapons':
        this.tab = 'pack';
        this.cat = 'weapon';
        break;
      case 'wardrobe':
        this.tab = 'pack';
        this.cat = 'gear';
        break;
      case 'items':
        this.tab = 'pack';
        this.cat = 'item';
        break;
      case 'enchant':
        this.tab = 'runes';
        break;
      case 'companions':
        this.tab = 'beasts';
        break;
      case 'waygates':
        this.tab = 'gates';
        this.extraTabs.add('gates');
        break;
      case 'shop':
        this.tab = 'shop';
        this.extraTabs.add('shop');
        break;
      default:
        this.tab = legacy;
    }
    this.isOpen = true;
    this.touchKey = null;
    this.render();
  }

  close(): void {
    this.isOpen = false;
    this.preview?.dispose();
    this.preview = null;
    tooltip().hide();
    this.hoverKey = null;
    this.touchKey = null;
  }

  render(): void {
    if (!this.isOpen) return;
    const grid = this.host.querySelector('.pk-grid, .tl-scroll, .skill-tree-scroll') as HTMLElement | null;
    const keepScroll = grid ? grid.scrollTop : 0;
    this.tips.clear();
    const d = this.d;
    const gear = d.inventory.getCount('aether_gear');
    const shards = d.inventory.getCount('aether_shard');
    const orbs = d.inventory.getCount('capture_snare') + d.inventory.getCount('silver_snare') + d.inventory.getCount('master_snare');
    const wal = (id: string, label: string, n: number, color: string): string => {
      this.tip(`w:${id}`, `<div class="tn">${label}</div>`, color);
      return `<span class="wal" data-tip="w:${id}">${iconImg(itemIcon(id), 'ic')}<b>${n}</b></span>`;
    };

    const tabs: { id: Tab; label: string; icon: string; key?: string }[] = [
      { id: 'pack', label: 'Pack', icon: 'bag', key: 'I' },
      { id: 'skills', label: 'Skills', icon: 'spark', key: 'K' },
      { id: 'runes', label: 'Runes', icon: 'rune', key: 'U' },
      { id: 'beasts', label: 'Beasts', icon: 'paw', key: 'B' },
      { id: 'forge', label: 'Forge', icon: 'hammer' },
      { id: 'realms', label: 'Realms', icon: 'planet', key: 'P' },
      { id: 'stats', label: 'Stats', icon: 'chart' },
    ];
    if (this.extraTabs.has('shop') || this.tab === 'shop') tabs.splice(4, 0, { id: 'shop', label: 'Shop', icon: 'coins' });
    if (this.extraTabs.has('gates') || this.tab === 'gates') tabs.splice(4, 0, { id: 'gates', label: 'Gates', icon: 'warp' });

    const pts = d.stats.unspentStatPoints;
    const tabsHtml = tabs
      .map(
        (t) =>
          `<button class="ov-tab ${this.tab === t.id ? 'on' : ''}" data-act="tab" data-tab="${t.id}" title="${t.label}" aria-label="${t.label}">${glyph(t.icon, 18)}<span>${t.label}</span>${
            t.id === 'stats' && pts > 0
              ? `<em class="pip">${pts}</em>`
              : t.id === 'skills' && d.stats.talentPoints > 0
                ? `<em class="pip">${d.stats.talentPoints}</em>`
              : t.id === 'beasts' && d.companions.anyEvolutionReady(shards)
                ? `<em class="pip evo">${glyph('spark', 11)}</em>`
                : ''
          }${t.key ? `<kbd>${t.key}</kbd>` : ''}</button>`
      )
      .join('');

    let body = '';
    switch (this.tab) {
      case 'pack':
        body = this.renderPack();
        break;
      case 'runes':
        body = this.renderRunes();
        break;
      case 'beasts':
        body = this.renderBeasts();
        break;
      case 'forge':
        body = this.renderForge();
        break;
      case 'shop':
        body = this.renderShop();
        break;
      case 'realms':
        body = this.renderRealms();
        break;
      case 'gates':
        body = this.renderGates();
        break;
      case 'skills':
        body = this.renderSkillTree();
        break;
      case 'stats':
        body = this.renderStats();
        break;
    }

    this.host.innerHTML = `
      <div class="ov-box">
        <div class="ov-head">
          <div class="ov-tabs">${tabsHtml}</div>
          <div class="ov-wallet">
            <span class="wal gold" data-tip="w:gold">${iconImg(itemIcon('crowns'), 'ic')}<b>${d.inventory.gold}</b></span>
            ${wal('aether_gear', 'Brass Gears', gear, '#fbbf24')}
            ${wal('aether_shard', 'Aether Crystals', shards, '#38bdf8')}
            ${wal('capture_snare', 'Capture Orbs', orbs, '#2dd4bf')}
          </div>
          <button class="ov-x" data-act="close" aria-label="Close">${glyph('close', 16)}</button>
        </div>
        <div class="ov-body">${body}</div>
      </div>`;
    this.tip('w:gold', '<div class="tn">Crowns</div>', '#fad673');
    const previewMount = this.host.querySelector<HTMLElement>('.character-preview-mount');
    if (previewMount) {
      try {
        this.preview ??= new CharacterPreview(d.stats);
        this.preview.attach(previewMount);
        this.preview.sync(d.stats, d.weapons.equippedWeapon, d.equipment.equippedHat, d.equipment.equippedArmor);
      } catch (error) {
        console.warn('Character preview unavailable', error);
        this.preview?.dispose();
        this.preview = null;
        previewMount.textContent = '3D preview unavailable on this device';
      }
    }

    // Reveal the active tab inside the horizontal strip, without moving the page or losing the body scroll.
    const tabStrip = this.host.querySelector<HTMLElement>('.ov-tabs');
    const activeTab = tabStrip?.querySelector<HTMLElement>('.ov-tab.on');
    if (tabStrip && activeTab && tabStrip.scrollWidth > tabStrip.clientWidth) {
      const strip = tabStrip.getBoundingClientRect(), active = activeTab.getBoundingClientRect();
      tabStrip.scrollLeft += active.left - strip.left - (strip.width - active.width) / 2;
    }

    const g2 = this.host.querySelector('.pk-grid, .tl-scroll, .skill-tree-scroll') as HTMLElement | null;
    if (g2) g2.scrollTop = keepScroll;

    // re-open the tooltip of whatever the cursor is still resting on
    tooltip().hide();
    if (this.hoverKey && matchMedia('(hover: hover)').matches) {
      const el = document.elementFromPoint(this.lastPt.x, this.lastPt.y) as HTMLElement | null;
      const t = el?.closest?.('[data-tip]') as HTMLElement | null;
      if (t) this.showTipFor(t, false);
    }
  }

  // ===================================================================================================
  // building blocks
  // ===================================================================================================
  private tip(key: string, html: string, color: string): void {
    this.tips.set(key, { html, rc: color });
  }

  private tile(o: TileOpts): string {
    const col = o.color ?? (o.rar && o.rar !== 'none' ? rc(o.rar) : '#8b94a8');
    const data = Object.entries(o.data ?? {})
      .map(([k, v]) => ` data-${k}="${v}"`)
      .join('');
    const runeDot = o.rune !== undefined ? `<s class="rn" style="background:${cssHex(o.rune)};box-shadow:0 0 8px ${cssHex(o.rune)}"></s>` : '';
    const cls = ['tile', o.size ?? 'md', o.eq ? 'eq' : '', o.dim ? 'dim' : '', o.sel ? 'sel' : '', o.empty ? 'empty' : '', o.cls ?? ''].filter(Boolean).join(' ');
    return `<button class="${cls}" ${o.key ? `data-tip="${o.key}"` : ''}${o.act ? ` data-act="${o.act}"` : ''}${data} style="--rc:${col};--ra:${rgba(col, 0.3)}">
      ${o.icon ? iconImg(o.icon) : o.empty ? `<span class="ph">${glyph(o.empty, 26)}</span>` : ''}
      ${o.eq ? `<i class="eqb">${glyph('check', 12)}</i>` : ''}${o.owned ? `<i class="eqb own">${glyph('check', 12)}</i>` : ''}
      ${o.badge ? `<u class="up">${o.badge}</u>` : ''}${runeDot}
      ${o.qty && o.qty > 1 ? `<b class="qty">${o.qty}</b>` : ''}
      ${o.price !== undefined ? `<em class="price ${o.lowFunds ? 'low' : ''}">${glyph('coin', 12)}${o.price}</em>` : ''}${o.extra ?? ''}
    </button>`;
  }

  private stars(r: LootRarity): string {
    return RARITY_CONFIG[r]?.stars ?? '★';
  }

  private runeLine(id: EnchantmentId | undefined): string {
    if (!id) return '';
    const e = ENCHANTMENTS_DB[id];
    if (!e) return '';
    return `<div class="tx" style="color:${e.cssColor}">${glyph('rune', 14)}<b>${e.name}</b><span>${short(e.description, 52)}</span></div>`;
  }

  // ---------- tooltips ----------
  private weaponTip(w: WeaponDefinition, idx: number, hint: string): string {
    const cur = this.d.weapons.equippedWeapon;
    const isEq = idx === this.d.weapons.getEquippedIndex();
    const dmg = getEffectiveWeaponDamage(w);
    const crit = getEffectiveWeaponCrit(w);
    const dd = isEq ? 0 : dmg - getEffectiveWeaponDamage(cur);
    const da = isEq ? 0 : w.accuracy - cur.accuracy;
    const dc = isEq ? 0 : crit - getEffectiveWeaponCrit(cur);
    const ds = isEq ? 0 : w.speedModifier - cur.speedModifier;
    const skills = w.skillIds
      .map((s) => SKILLS_DB[s]?.name)
      .filter(Boolean)
      .slice(0, 4)
      .map((n) => `<span>${n}</span>`)
      .join('');
    return `<div class="tn">${w.name}${w.upgradeLevel > 0 ? `<span class="plus">+${w.upgradeLevel}</span>` : ''}</div>
      <div class="tt">${w.subType} · <span style="color:${rc(w.rarity)}">${this.stars(w.rarity)} ${w.rarity}</span></div>
      <div class="tg">${row('sword', String(dmg), delta(dd))}${row('target', `${w.accuracy}%`, delta(da))}${row('crit', `${crit}%`, delta(dc))}${row('bolt', signed(w.speedModifier), delta(ds))}</div>
      ${w.resonanceLevel ? `<div class="tt">Resonance ${w.resonanceLevel}/5 · +${w.resonanceLevel * 8}% weapon power</div>` : ''}${this.runeLine(w.enchantmentId)}${skills ? `<div class="tk">${skills}</div>` : ''}
      <div class="th">${hint}</div>`;
  }

  private gearStatRows(a: ArmorDefinition, cmp: ArmorDefinition | null): string {
    const c = (f: (x: ArmorDefinition) => number): string => (cmp === null ? '' : delta(f(a) - f(cmp)));
    const stats: [string, string, number, (x: ArmorDefinition) => number, string][] = [
      ['heart', 'HP', a.bonusMaxHp, (x) => x.bonusMaxHp, ''],
      ['shield', 'DEF', a.bonusDefense, (x) => x.bonusDefense, ''],
      ['sword', 'ATK', a.bonusAttack, (x) => x.bonusAttack, ''],
      ['bolt', 'SPD', a.bonusSpeed, (x) => x.bonusSpeed, ''],
      ['crit', 'CRIT', a.bonusCritChance, (x) => x.bonusCritChance, '%'],
    ];
    return stats
      .filter(([, , v, f]) => v !== 0 || (cmp !== null && f(cmp) !== 0))
      .map(([ic, , v, f, unit]) => row(ic, signed(v, unit), c(f)))
      .join('');
  }

  private gearTip(a: ArmorDefinition, equipped: boolean, hint: string): string {
    const cmp = equipped ? null : a.slot === 'head' ? this.d.equipment.equippedHat : this.d.equipment.equippedArmor;
    return `<div class="tn">${a.name}</div>
      <div class="tt">${a.slot === 'head' ? 'Headgear' : 'Body armour'} · <span style="color:${rc(a.rarity)}">${this.stars(a.rarity)} ${a.rarity}</span></div>
      <div class="tg">${this.gearStatRows(a, cmp)}</div>${this.runeLine(a.enchantmentId)}
      <div class="th">${hint}</div>`;
  }

  private itemEffects(def: ItemDefinition): string {
    const out: string[] = [];
    if (def.healAmount) out.push(row('heart', `+${def.healAmount}`));
    if (def.healPercent) out.push(row('paw', `${def.healPercent}%`, '<i class="d up">beast</i>'));
    if (def.cureStatuses) out.push(row('spark', 'Cleanse'));
    if (def.combatBuff) {
      const ic = { attack: 'sword', accuracy: 'target', defense: 'shield', speed: 'bolt' }[def.combatBuff.stat as string] ?? 'star';
      out.push(row(ic, `+${def.combatBuff.stages}`, '<i class="d up">battle</i>'));
    }
    if (def.guaranteedEscape) out.push(row('bolt', 'Escape'));
    if (def.capturePower) out.push(row('orb', `×${def.capturePower}`, '<i class="d up">catch</i>'));
    if (!out.length) return `<div class="tx plain">${short(def.description, 64)}</div>`;
    return `<div class="tg">${out.join('')}</div>`;
  }

  private itemTip(def: ItemDefinition, qty: number, hint: string): string {
    const r = def.rarity ?? 'Common';
    const catLabel = { healing: 'Healing', consumable: 'Battle', capture: 'Capture', material: 'Material', quest: 'Trophy' }[def.category];
    return `<div class="tn">${def.name}${qty > 1 ? `<span class="plus">×${qty}</span>` : ''}</div>
      <div class="tt">${catLabel} · <span style="color:${rc(r)}">${this.stars(r)} ${r}</span></div>
      ${this.itemEffects(def)}<div class="th">${hint}</div>`;
  }

  private beastTip(c: OwnedCompanion, active: boolean): string {
    const def = this.d.companions.definitionOf(c) ?? COMPANIONS_DB[c.speciesId];
    const stage = c.stage ?? 0;
    return `<div class="tn">${c.nickname}<span class="plus">Lv.${c.level}</span></div>
      <div class="tt">${def.name}${stage > 0 ? ` · <span style="color:#c084fc">${EVOLUTION_STAGE_NAMES[stage]}</span>` : ''} · <span style="color:${rc(def.rarity)}">${this.stars(def.rarity)} ${def.rarity}</span></div>
      <div class="tg">${row('heart', `${c.hp}/${c.maxHp}`)}${row('sword', String(c.attack))}${row('shield', String(c.defense))}${row('bolt', String(c.speed))}${row('heart', `${c.bond}%`, '', 'bond')}</div>
      <div class="tx plain">${short(def.passiveAuraText.split(':')[0], 40)}</div>
      <div class="tk"><span>${def.signatureSkill.name}</span></div>
      <div class="th">${active ? 'Click · Dismiss' : 'Click · Summon'}</div>`;
  }

  /** the dots that show how far a beast has evolved (filled up to its stage) */
  private stagePips(stage: number, maxStage: number): string {
    if (maxStage <= 0) return '';
    let out = '<span class="st-pips">';
    for (let i = 0; i <= maxStage; i++) out += `<i class="${i <= stage ? 'on' : ''}"></i>`;
    return `${out}</span>`;
  }

  // ===================================================================================================
  // PACK
  // ===================================================================================================
  private gearPower(a: ArmorDefinition): number {
    return a.bonusMaxHp * 0.4 + a.bonusDefense * 2 + a.bonusAttack * 2.5 + a.bonusSpeed * 1.5 + a.bonusCritChance * 1.2;
  }

  private packEntries(): PackEntry[] {
    const d = this.d;
    const out: PackEntry[] = [];
    d.weapons.weapons.forEach((w, i) =>
      out.push({
        kind: 'weapon', key: `w${i}`, idx: i, id: w.id, name: w.name, rarity: w.rarity, power: getEffectiveWeaponDamage(w), order: i,
        equipped: i === d.weapons.getEquippedIndex(), icon: weaponIcon(w, this.d.weapons.cls), badge: w.upgradeLevel > 0 ? `+${w.upgradeLevel}` : undefined,
        rune: w.enchantmentId ? ENCHANTMENTS_DB[w.enchantmentId]?.glowColor : undefined, locked: !d.weapons.canUse(w),
      })
    );
    d.equipment.hats.forEach((a, i) =>
      out.push({
        kind: 'hat', key: `h${i}`, idx: i, id: a.id, name: a.name, rarity: a.rarity, power: this.gearPower(a), order: i,
        equipped: i === d.equipment.getEquippedHatIndex(), icon: gearIcon(a),
        rune: a.enchantmentId ? ENCHANTMENTS_DB[a.enchantmentId]?.glowColor : undefined,
      })
    );
    d.equipment.armors.forEach((a, i) =>
      out.push({
        kind: 'armor', key: `a${i}`, idx: i, id: a.id, name: a.name, rarity: a.rarity, power: this.gearPower(a), order: i,
        equipped: i === d.equipment.getEquippedArmorIndex(), icon: gearIcon(a),
        rune: a.enchantmentId ? ENCHANTMENTS_DB[a.enchantmentId]?.glowColor : undefined,
      })
    );
    d.inventory.getAllEntries().forEach(({ entry, def }, i) =>
      out.push({
        kind: def.category === 'material' || def.category === 'quest' ? 'mat' : 'item', key: `i:${def.id}`, idx: i, id: def.id, name: def.name,
        rarity: def.rarity ?? 'Common', power: def.value, order: i, equipped: false, qty: entry.quantity, icon: itemIcon(def.id),
      })
    );
    return out;
  }

  private renderPack(): string {
    const d = this.d;
    const all = this.packEntries();
    const inCat = (e: PackEntry): boolean =>
      this.cat === 'all' ? true : this.cat === 'weapon' ? e.kind === 'weapon' : this.cat === 'gear' ? e.kind === 'hat' || e.kind === 'armor' : this.cat === 'item' ? e.kind === 'item' : e.kind === 'mat';
    const query = this.search.trim().toLocaleLowerCase();
    const list = all.filter((e) => inCat(e) && (!query || e.name.toLocaleLowerCase().includes(query)));
    const rank = (r: LootRarity): number => RARITY_ORDER.indexOf(r);
    list.sort((a, b) => {
      let c = 0;
      if (this.sort === 'rarity') c = rank(b.rarity) - rank(a.rarity) || b.power - a.power;
      else if (this.sort === 'name') c = a.name.localeCompare(b.name);
      else if (this.sort === 'power') c = b.power - a.power || rank(b.rarity) - rank(a.rarity);
      else c = b.order - a.order;
      return c || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name);
    });

    const counts: Record<Cat, number> = { all: all.length, weapon: 0, gear: 0, item: 0, mat: 0 };
    for (const e of all) counts[e.kind === 'weapon' ? 'weapon' : e.kind === 'hat' || e.kind === 'armor' ? 'gear' : e.kind === 'item' ? 'item' : 'mat']++;

    const rail = CATS.map(
      (c) => `<button class="rail-btn ${this.cat === c.id ? 'on' : ''}" data-act="cat" data-cat="${c.id}">${glyph(c.icon, 22)}<span>${c.label}</span><b>${counts[c.id]}</b></button>`
    ).join('');
    const seg = SORTS.map(
      (s) => `<button class="${this.sort === s.id ? 'on' : ''}" data-act="sort" data-sort="${s.id}">${glyph(s.icon, 13)}<span>${s.label}</span></button>`
    ).join('');

    const tiles = list
      .map((e) => {
        const hint =
          e.kind === 'weapon' ? (e.equipped ? 'Equipped' : e.locked ? `Locked · ${classDef(d.weapons.cls).name} can't wield` : 'Click · Equip') : e.kind === 'hat' || e.kind === 'armor' ? (e.equipped ? 'Click · Remove' : 'Click · Wear') : ITEMS_DB[e.id]?.usableInWorld ? 'Click · Use' : ITEMS_DB[e.id]?.category === 'material' || ITEMS_DB[e.id]?.category === 'quest' ? 'Material' : 'Battle item';
        if (e.kind === 'weapon') this.tip(e.key, this.weaponTip(d.weapons.weapons[e.idx], e.idx, hint), rc(e.rarity));
        else if (e.kind === 'hat') this.tip(e.key, this.gearTip(d.equipment.hats[e.idx], e.equipped, hint), rc(e.rarity));
        else if (e.kind === 'armor') this.tip(e.key, this.gearTip(d.equipment.armors[e.idx], e.equipped, hint), rc(e.rarity));
        else this.tip(e.key, this.itemTip(ITEMS_DB[e.id], e.qty ?? 1, hint), rc(e.rarity));
        return this.tile({
          key: e.key, icon: e.icon, rar: e.rarity, act: 'pk', data: { kind: e.kind, idx: e.idx, id: e.id }, qty: e.qty, badge: e.badge, eq: e.equipped, rune: e.rune,
          dim: e.locked, extra: e.locked ? `<i class="lk">${glyph('lock', 13)}</i>` : '',
        });
      })
      .join('');

    // equipped panel
    const wq = d.weapons.equippedWeapon;
    const hat = d.equipment.equippedHat;
    const arm = d.equipment.equippedArmor;
    this.tip('eq:w', this.weaponTip(wq, d.weapons.getEquippedIndex(), 'Equipped'), rc(wq.rarity));
    const slotTile = (a: ArmorDefinition | null, kind: 'hat' | 'armor', empty: string): string => {
      if (!a) {
        this.tip(`eq:${kind}`, `<div class="tn">Empty</div><div class="tt">${kind === 'hat' ? 'Headgear' : 'Body armour'}</div>`, '#8b94a8');
        return this.tile({ key: `eq:${kind}`, rar: 'none', empty, cls: 'slot' });
      }
      this.tip(`eq:${kind}`, this.gearTip(a, true, 'Click · Remove'), rc(a.rarity));
      return this.tile({ key: `eq:${kind}`, icon: gearIcon(a), rar: a.rarity, act: 'unequip', data: { kind }, rune: a.enchantmentId ? ENCHANTMENTS_DB[a.enchantmentId]?.glowColor : undefined, cls: 'slot' });
    };
    const bonus = d.equipment.getCombinedBonuses();
    const b = d.stats.base;
    const stat = (icon: string, val: number | string, key: string, label: string, extra: string): string => {
      this.tip(`st:${key}`, `<div class="tn">${label}</div>${extra ? `<div class="tt">${extra}</div>` : ''}`, '#fad673');
      return `<div class="st" data-tip="st:${key}">${glyph(icon, 16)}<b>${val}</b></div>`;
    };
    const side = `
      <div class="side-title">${glyph('check', 12)}<span>Character · Equipped</span></div>
      <div class="character-preview-mount"></div>
      <div class="preview-controls" aria-label="Character view controls">
        <button data-act="preview-front">Front</button><button data-act="preview-back">Back</button><button data-act="preview-reset">Reset</button>
      </div>
      <div class="preview-hint">Drag to rotate · scroll or pinch to zoom</div>
      <div class="eq-slots">
        ${this.tile({ key: 'eq:w', icon: weaponIcon(wq, this.d.weapons.cls), rar: wq.rarity, size: 'lg', badge: wq.upgradeLevel > 0 ? `+${wq.upgradeLevel}` : undefined, rune: wq.enchantmentId ? ENCHANTMENTS_DB[wq.enchantmentId]?.glowColor : undefined, cls: 'slot' })}
        ${slotTile(hat, 'hat', 'hat')}
        ${slotTile(arm, 'armor', 'armor')}
      </div>
      <div class="stat-grid">
        ${stat('heart', b.maxHp + bonus.bonusMaxHp, 'hp', 'Health', `Base ${b.maxHp} · Gear ${signed(bonus.bonusMaxHp)}`)}
        ${stat('sword', b.attack + bonus.bonusAttack, 'atk', 'Attack', `Base ${b.attack} · Gear ${signed(bonus.bonusAttack)}`)}
        ${stat('shield', b.defense + bonus.bonusDefense, 'def', 'Defense', `Base ${b.defense} · Gear ${signed(bonus.bonusDefense)}`)}
        ${stat('bolt', b.speed + bonus.bonusSpeed, 'spd', 'Speed', `Base ${b.speed} · Gear ${signed(bonus.bonusSpeed)}`)}
        ${stat('crit', `${effectiveCritChance(b.critChance + bonus.bonusCritChance).toFixed(1)}%`, 'crit', 'Crit chance', `Base ${b.critChance}% · Gear ${signed(bonus.bonusCritChance)}% raw; weapon and skills apply in battle. Diminishing returns above 30%.`)}
        ${stat('target', `${b.accuracy}%`, 'acc', 'Accuracy', '')}
      </div>`;

    return `<div class="pk">
      <div class="pk-rail">${rail}</div>
      <div class="pk-main">
        <div class="pk-bar"><input class="pk-search" type="search" aria-label="Search inventory" placeholder="Search pack" value="${this.search.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"><div class="seg">${seg}</div></div>
        <div class="pk-grid">${tiles || '<div class="empty-note">Nothing here yet</div>'}</div>
      </div>
      <div class="pk-side">${side}</div>
    </div>`;
  }

  // ===================================================================================================
  // RUNES
  // ===================================================================================================
  private targetItem(): { w?: WeaponDefinition; g?: ArmorDefinition; rar: LootRarity; icon: IconSpec; name: string; ench?: EnchantmentId } {
    const d = this.d;
    const { kind, idx } = this.target;
    if (kind === 'weapon') {
      const w = d.weapons.weapons[Math.min(idx, d.weapons.weapons.length - 1)];
      return { w, rar: w.rarity, icon: weaponIcon(w, this.d.weapons.cls), name: w.name, ench: w.enchantmentId };
    }
    const list = kind === 'head' ? d.equipment.hats : d.equipment.armors;
    const g = list[Math.min(idx, list.length - 1)] ?? list[0];
    return { g, rar: g.rarity, icon: gearIcon(g), name: g.name, ench: g.enchantmentId };
  }

  private renderRunes(): string {
    const d = this.d;
    const { kind } = this.target;
    const maxLen = kind === 'weapon' ? d.weapons.weapons.length : kind === 'head' ? d.equipment.hats.length : d.equipment.armors.length;
    this.target.idx = Math.max(0, Math.min(this.target.idx, Math.max(0, maxLen - 1)));
    const tgt = this.targetItem();
    const shards = d.inventory.getCount('aether_shard');
    const known = d.getKnownRunes();
    // the ten lair runes show up as locked silhouettes until the hoard of their island has been opened
    const ids = kind === 'weapon' ? [...WEAPON_ENCHANTMENT_IDS, ...LAIR_RUNE_IDS] : GEAR_ENCHANTMENT_IDS;

    const pickTile = (k: 'weapon' | 'head' | 'body', i: number, icon: IconSpec, rar: LootRarity, ench: EnchantmentId | undefined, label: string): string => {
      const key = `pt:${k}${i}`;
      this.tip(key, `<div class="tn">${label}</div>${this.runeLine(ench)}`, rc(rar));
      return this.tile({ key, icon, rar, act: 'rtarget', data: { kind: k, idx: i }, sel: this.target.kind === k && this.target.idx === i, rune: ench ? ENCHANTMENTS_DB[ench]?.glowColor : undefined, size: 'sm' });
    };
    const picks = [
      ...d.weapons.weapons.map((w, i) => pickTile('weapon', i, weaponIcon(w, this.d.weapons.cls), w.rarity, w.enchantmentId, w.name)),
      ...d.equipment.hats.map((h, i) => pickTile('head', i, gearIcon(h), h.rarity, h.enchantmentId, h.name)),
      ...d.equipment.armors.map((a, i) => pickTile('body', i, gearIcon(a), a.rarity, a.enchantmentId, a.name)),
    ].join('');

    const runes = ids
      .map((eid) => {
        const e = ENCHANTMENTS_DB[eid];
        if (LAIR_RUNE_IDS.includes(eid) && !known.has(eid)) {
          const isl = LAIR_HOARD.findIndex((h) => h.runeId === eid);
          const key = `rn:${eid}`;
          this.tip(key, `<div class="tn">${glyph('lock', 14)} Lair rune</div><div class="tt">${ISLANDS_DB[isl]?.name.split(': ')[1] ?? ''}</div>`, '#8b94a8');
          return `<div class="rcell">${this.tile({ key, rar: 'none', empty: 'lock', cls: 'slot', size: 'lg', dim: true })}<div class="costs"></div></div>`;
        }
        const has = tgt.ench === eid;
        const afford = !has && d.inventory.gold >= e.costGold && shards >= e.costShards;
        const key = `rn:${eid}`;
        this.tip(
          key,
          `<div class="tn" style="color:${e.cssColor}">${e.name}</div><div class="tt">${e.targetType === 'weapon' ? 'Weapon rune' : 'Gear ward'}</div>
           <div class="tx plain">${short(e.description, 90)}</div>
           <div class="tg">${row('coin', String(e.costGold), '', d.inventory.gold >= e.costGold ? '' : 'bad')}${row('gem', String(e.costShards), '', shards >= e.costShards ? '' : 'bad')}</div>
           <div class="th">${has ? 'Imbued' : afford ? 'Click · Imbue' : 'Not enough'}</div>`,
          e.cssColor
        );
        const cost = `<span class="cost ${d.inventory.gold >= e.costGold ? '' : 'low'}">${glyph('coin', 11)}${e.costGold}</span><span class="cost ${shards >= e.costShards ? '' : 'low'}">${glyph('gem', 11)}${e.costShards}</span>`;
        return `<div class="rcell">${this.tile({ key, icon: runeIcon(eid, e.glowColor), rar: 'none', color: e.cssColor, act: 'imbue', data: { eid }, eq: has, dim: !has && !afford, size: 'lg' })}<div class="costs">${has ? '' : cost}</div></div>`;
      })
      .join('');

    return `<div class="rn-wrap">
      <div class="rn-pick"><div class="side-title">${glyph('bag', 12)}<span>Choose item</span></div><div class="pick-grid tl-scroll">${picks}</div></div>
      <div class="rn-main">
        <div class="rn-target">
          ${this.tile({ icon: tgt.icon, rar: tgt.rar, size: 'lg', rune: tgt.ench ? ENCHANTMENTS_DB[tgt.ench]?.glowColor : undefined, cls: 'static' })}
          <div class="rn-tname"><b style="color:${rc(tgt.rar)}">${tgt.name}</b><span>${tgt.ench ? `${glyph('rune', 13)} ${ENCHANTMENTS_DB[tgt.ench]?.name}` : 'No rune'}</span></div>
        </div>
        <div class="rune-grid">${runes}</div>
      </div>
    </div>`;
  }

  // ===================================================================================================
  // BEASTS
  // ===================================================================================================
  /**
   * The five Legends: a lit tile for each one that walks with the hero, a dark silhouette for the rest. A locked one shows two
   * pictures (where, what to do) and the one short line of the deed on hover.
   */
  private legendStrip(): string {
    const have = new Set(this.d.companions.roster.map((c) => c.speciesId));
    const cells = LEGENDS.map((L, i) => {
      const def = COMPANIONS_DB[L.id];
      if (!def) return '';
      const key = `lg${i}`;
      if (have.has(L.id)) {
        this.tip(key, `<div class="tn">${def.name}</div><div class="tt"><span style="color:${rc(def.rarity)}">${this.stars(def.rarity)} ${def.rarity}</span></div>`, rc(def.rarity));
        return `<div class="lg-cell">${this.tile({ key, icon: beastIcon(def), rar: def.rarity, size: 'sm', cls: 'static', owned: true })}</div>`;
      }
      this.tip(key, `<div class="tn">${glyph('lock', 13)} <span style="color:${rc(def.rarity)}">${this.stars(def.rarity)} ${def.rarity}</span></div><div class="tx plain">${L.deed}</div>`, rc(def.rarity));
      return `<div class="lg-cell">${this.tile({ key, icon: beastIcon(def), rar: def.rarity, size: 'sm', cls: 'static lg-lock' })}<div class="lg-hint">${glyph(L.hint[0], 15)}${glyph(L.hint[1], 15)}</div></div>`;
    }).join('');
    return `<div class="lg-strip"><span class="lg-title">${glyph('star', 15)}</span>${cells}</div>`;
  }

  private renderBeasts(): string {
    const d = this.d;
    const roster = d.companions.roster;
    const shards = d.inventory.getCount('aether_shard');
    if (!roster.length) {
      return `<div class="empty-state">${glyph('paw', 54)}<b>No beasts yet</b><span>Weaken a wild beast, then throw an orb ${iconImg(itemIcon('capture_snare'), 'ic mini')}</span></div><div class="lg-foot">${this.legendStrip()}</div>`;
    }
    this.beastIdx = Math.max(0, Math.min(this.beastIdx, roster.length - 1));
    const active = d.companions.getActiveIndex();
    const second = d.companions.second?.getActiveIndex() ?? -1;
    const tiles = roster
      .map((c, i) => {
        const def = d.companions.definitionOf(c) ?? COMPANIONS_DB[c.speciesId];
        const key = `b${i}`;
        this.tip(key, this.beastTip(c, i === active), rc(def.rarity));
        const hp = Math.round((c.hp / c.maxHp) * 100);
        const st = d.companions.evolutionStatus(i, shards);
        const extra = `${this.stagePips(st?.stage ?? 0, st?.maxStage ?? 0)}${st?.ready ? `<u class="evo-dot" title="Ready to evolve">${glyph('spark', 12)}</u>` : ''}`;
        return `<div class="bcell">${this.tile({ key, icon: beastIcon(def), rar: def.rarity, act: 'bsel', data: { idx: i }, sel: i === this.beastIdx, eq: i === active || i === second, badge: `Lv${c.level}`, size: 'lg', extra })}<div class="hpbar"><i style="width:${hp}%"></i></div></div>`;
      })
      .join('');
    const c = roster[this.beastIdx];
    const def = d.companions.definitionOf(c) ?? COMPANIONS_DB[c.speciesId];
    const isActive = this.beastIdx === active;
    const isSecond = this.beastIdx === second;
    const treats = d.inventory.getCount('beast_treat');
    const fish = d.inventory.getCount('pond_fish');
    const st = d.companions.evolutionStatus(this.beastIdx, shards);
    const stage = st?.stage ?? 0;
    const tier = bondTier(c.bond);
    const xpPct = Math.max(0, Math.min(100, Math.round((c.xp / Math.max(1, c.xpToNext)) * 100)));
    const hpPct = Math.max(0, Math.min(100, Math.round((c.hp / Math.max(1, c.maxHp)) * 100)));

    // ---- the next form: what it becomes, what it gains, what it needs ----
    let evo = '';
    if (st?.next) {
      const next = st.next;
      const nextDef = companionDefAt(c.speciesId, stage + 1) ?? def;
      const after = d.companions.previewStats(this.beastIdx);
      const up = (icon: string, from: number, to: number): string =>
        `<div class="tr">${glyph(icon, 14)}<b>${to}</b>${delta(to - from)}</div>`;
      const req = (ok: boolean, label: string): string => `<span class="rq ${ok ? 'ok' : 'no'}">${glyph(ok ? 'check' : 'lock', 12)}${label}</span>`;
      evo = `<div class="bs-evo">
        <div class="bs-evo-head">${glyph('spark', 14)}<span>Next form</span>
          <button class="abtn gem evo-btn" data-act="bevolve" data-idx="${this.beastIdx}" ${st.ready ? '' : 'disabled'}>${glyph('spark', 14)}<span>${st.ready ? 'Evolve' : 'Not ready'}</span></button>
        </div>
        <div class="bs-evo-row">
          <div class="bs-evo-pic" style="--rc:${rc(nextDef.rarity)}">${iconImg(beastIcon(nextDef), 'ic')}</div>
          <div class="bs-evo-info">
            <b>${nextDef.name}</b>
            <span>${nextDef.title}</span>
            ${after ? `<div class="bs-evo-stats">${up('heart', c.maxHp, after.maxHp)}${up('sword', c.attack, after.attack)}${up('shield', c.defense, after.defense)}${up('bolt', c.speed, after.speed)}</div>` : ''}
          </div>
        </div>
        <div class="bs-evo-sig">${glyph('flash', 13)}<b>${next.signatureSkill.name}</b><span>${short(next.signatureSkill.description, 74)}</span></div>
        <div class="bs-reqs">
          ${req(st.levelMet, `Lv ${next.level}`)}${req(st.bondMet, `Bond ${next.bond}%`)}${req(st.shardsMet, `${next.shards} ${iconImg(itemIcon('aether_shard'), 'ic mini')}`)}
        </div>
      </div>`;
    } else if (stage > 0) {
      evo = `<div class="bs-evo max"><div class="bs-evo-head">${glyph('star', 14)}<span>Final form</span></div><div class="tx plain">${def.lore}</div></div>`;
    }

    return `<div class="bs-wrap">
      <div class="bs-grid tl-scroll">${tiles}${this.legendStrip()}</div>
      <div class="bs-detail tl-scroll">
        <div class="bs-top">
          <div class="bs-portrait" style="--rc:${rc(def.rarity)}">${iconImg(beastIcon(def), 'ic')}${this.stagePips(stage, st?.maxStage ?? 0)}</div>
          <div class="bs-id">
            <div class="bs-name"><b>${c.nickname}</b><span>${def.name}${stage > 0 ? ` · ${EVOLUTION_STAGE_NAMES[stage]}` : ''}</span></div>
            <div class="bs-bar hp"><i style="width:${hpPct}%"></i><span>HP ${c.hp}/${c.maxHp}</span></div>
            <div class="bs-bar xp"><i style="width:${xpPct}%"></i><span>Lv ${c.level} · ${Math.floor(c.xp)}/${c.xpToNext} XP</span></div>
            <div class="bs-bar bond"><i style="width:${c.bond}%"></i><span>${glyph('heart', 11)} ${tier.name} · ${c.bond}%</span></div>
          </div>
        </div>
        <div class="bs-actions">
          <button class="abtn ${isActive ? '' : 'go'}" data-act="bsummon" data-idx="${this.beastIdx}">${glyph(isActive ? 'close' : 'paw', 16)}<span>${isActive ? 'Dismiss' : 'Summon'}</span></button>
          ${!isActive ? `<button class="abtn ${isSecond ? '' : 'go'}" data-act="bsummon2" data-idx="${this.beastIdx}">${glyph('paw', 16)}<span>${isSecond ? 'Dismiss companion 2' : 'Set companion 2'}</span></button>` : ''}
          ${isActive && !def.visual.flies ? `<button class="abtn go" data-act="bride" data-idx="${this.beastIdx}">${glyph('horse', 16)}<span>Ride</span></button>` : ''}
          <button class="abtn" data-act="bfeed" data-idx="${this.beastIdx}" ${treats <= 0 ? 'disabled' : ''}>${iconImg(itemIcon('beast_treat'), 'ic mini')}<span>Feed ${treats}</span></button>
          <button class="abtn" data-act="bfish" data-idx="${this.beastIdx}" ${fish <= 0 ? 'disabled' : ''} title="Feed fish for XP, bond and healing">${iconImg(itemIcon('pond_fish'), 'ic mini')}<span>Fish ${fish} · +XP</span></button>
          ${isActive ? `<button class="abtn" data-act="bpet" data-idx="${this.beastIdx}">${glyph('heart', 16)}<span>Pet <kbd>H</kbd></span></button>` : ''}
        </div>
        <div class="bs-stats">${row('heart', String(c.maxHp))}${row('sword', String(c.attack))}${row('shield', String(c.defense))}${row('bolt', String(c.speed))}</div>
        <div class="bs-moves">
          <div class="bs-move"><b>${glyph('flash', 13)}${def.signatureSkill.name}</b><span>${def.signatureSkill.description}</span></div>
          <div class="bs-move"><b>${glyph('rune', 13)}${def.passiveAuraText.split(':')[0]}</b><span>${def.passiveAuraText.split(':')[1]?.replace(' while active', '').trim() ?? ''}</span></div>
        </div>
        ${evo}
      </div>
    </div>`;
  }

  // ===================================================================================================
  // FORGE
  // ===================================================================================================
  private renderForge(): string {
    const d = this.d;
    this.forgeIdx = Math.max(0, Math.min(this.forgeIdx, d.weapons.weapons.length - 1));
    const gears = d.inventory.getCount('aether_gear');
    const shards = d.inventory.getCount('aether_shard');
    const tiles = d.weapons.weapons
      .map((w, i) => {
        const key = `fw${i}`;
        this.tip(key, this.weaponTip(w, i, 'Click · Select'), rc(w.rarity));
        return this.tile({ key, icon: weaponIcon(w, this.d.weapons.cls), rar: w.rarity, act: 'fsel', data: { idx: i }, sel: i === this.forgeIdx, badge: w.upgradeLevel > 0 ? `+${w.upgradeLevel}` : undefined, eq: i === d.weapons.getEquippedIndex(), size: 'sm' });
      })
      .join('');
    const w = d.weapons.weapons[this.forgeIdx];
    const maxed = w.upgradeLevel >= 5;
    const costGold = 45 * (w.upgradeLevel + 1);
    const canTemper = !maxed && d.inventory.gold >= costGold && gears >= 1;
    const dmg = getEffectiveWeaponDamage(w);
    const nextDmg = Math.round((dmg * (1 + (w.upgradeLevel + 1) * 0.16)) / (1 + w.upgradeLevel * 0.16));
    const asc = d.weapons.canAscendRarity(this.forgeIdx);
    const curRank = Math.max(0, RARITY_ORDER.indexOf(w.rarity));
    const ascShards = 1 + Math.floor(curRank / 2);
    const ascGold = 90 + curRank * 75;
    const cores = d.inventory.getCount('astral_core');
    const requiresCore = asc.nextRarity === 'Ascendant';
    const canAscend = asc.canAscend && d.inventory.gold >= ascGold && shards >= ascShards && (!requiresCore || cores >= 1);
    const resonance = w.resonanceLevel ?? 0;
    const resonanceGold = 250 + resonance * 150;
    const resonanceShards = 3 + resonance;
    const canResonate = maxed && resonance < 5 && cores >= 1 && gears >= 2 && shards >= resonanceShards && d.inventory.gold >= resonanceGold;
    const resonanceDamage = getEffectiveWeaponDamage({ ...w, resonanceLevel: Math.min(5, resonance + 1) });
    const pips = Array.from({ length: 5 }, (_, i) => `<i class="${i < w.upgradeLevel ? 'on' : ''}"></i>`).join('');
    const chip = (icon: string, n: number, ok: boolean): string => {
      const label: Record<string, string> = { coin: 'Crowns', gem: 'Raw Aether Crystals', gear: 'Tempered Brass Gears', rune: 'Astral Cores' };
      return `<span class="cost ${ok ? '' : 'low'}" title="${n} ${label[icon] ?? icon}" aria-label="${n} ${label[icon] ?? icon}">${glyph(icon, 13)}${n}</span>`;
    };
    return `<div class="fg-wrap">
      <div class="fg-pick"><div class="side-title">${glyph('sword', 12)}<span>Weapon</span></div><div class="pick-grid tl-scroll">${tiles}</div></div>
      <div class="fg-main">
        <div class="fg-hero">${this.tile({ icon: weaponIcon(w, this.d.weapons.cls), rar: w.rarity, size: 'lg', cls: 'static', rune: w.enchantmentId ? ENCHANTMENTS_DB[w.enchantmentId]?.glowColor : undefined })}
          <div class="fg-info"><b style="color:${rc(w.rarity)}">${w.name}</b><div class="pips">${pips}</div>
          <div class="fg-dmg">${glyph('sword', 18)}<b>${dmg}</b>${maxed ? '' : `<span class="arrow">→</span><b class="up">${nextDmg}</b>`}</div>
          <small>Resonance ${resonance}/5 · +${resonance * 8}% weapon power</small></div>
        </div>
        <div class="fg-actions">
          <button class="abtn big go" data-act="temper" ${canTemper ? '' : 'disabled'}>${glyph('hammer', 20)}<span>${maxed ? 'Max' : 'Temper'}</span>${maxed ? '' : `<div class="costs">${chip('coin', costGold, d.inventory.gold >= costGold)}${chip('gear', 1, gears >= 1)}</div>`}</button>
          <button class="abtn big ${asc.canAscend ? 'gem' : ''}" data-act="ascend" ${canAscend ? '' : 'disabled'}>${glyph('star', 20)}<span>${asc.canAscend ? `<em style="color:${rc(asc.nextRarity as LootRarity)}">${asc.nextRarity}</em>` : w.rarity === 'Mythic' ? 'Requires +5' : 'Ascendant'}</span>${asc.canAscend ? `<div class="costs">${chip('coin', ascGold, d.inventory.gold >= ascGold)}${chip('gem', ascShards, shards >= ascShards)}${requiresCore ? chip('rune', 1, cores >= 1) : ''}</div>` : ''}</button>
          <button class="abtn big" data-act="resonate" ${canResonate ? '' : 'disabled'}>${glyph('rune', 20)}<span>${resonance >= 5 ? 'Resonance max' : `Resonate ${resonance + 1}/5`}</span><small>${!maxed ? 'Requires temper +5' : resonance >= 5 ? 'Fully resonant' : `${dmg} to ${resonanceDamage} damage`}</small>${resonance < 5 ? `<div class="costs">${chip('coin', resonanceGold, d.inventory.gold >= resonanceGold)}${chip('gem', resonanceShards, shards >= resonanceShards)}${chip('gear', 2, gears >= 2)}${chip('rune', 1, cores >= 1)}</div>` : ''}</button>
          <button class="abtn" data-act="refine" ${shards > 0 ? '' : 'disabled'}>${iconImg(itemIcon('aether_shard'), 'ic mini')}<span>Sell ${shards}</span><div class="costs"><span class="cost">${glyph('coin', 13)}+${shards * 55}</span></div></button>
        </div>
        <p class="fg-note">Astral Cores: ${cores}. Find them in distant frontier caches and monster hoards. Resonance adds 8% weapon power per rank after +5; runes and rarity still apply.</p>
      </div>
    </div>`;
  }

  // ===================================================================================================
  // SHOP
  // ===================================================================================================
  private renderShop(): string {
    const d = this.d;
    const prog = d.getIslandProgress();
    const u = prog.unlockedIslandIndex;
    const itemIds = ['capture_snare', 'silver_snare', 'master_snare', 'beast_treat', 'aether_shard', 'health_potion', 'medkit', 'adrenaline', 'smoke_bomb'];
    const armorIds = ['syndicate_tophat', 'mistwood_hood', 'cavalier_plume_hat', 'clockwork_harness', 'sunspire_cuirass'];
    const weaponIds = [
      'aether_revolver', 'coach_shotgun', 'knight_longsword', 'windsteel_katana',
      ...(u >= 1 ? ['sunfire_cannon', 'solar_halberd'] : []),
      ...(u >= 2 ? ['cryo_rail_arbalest', 'frostbite_twinblade'] : []),
      ...(u >= 3 ? ['hellfire_gatling', 'magma_reaver'] : []),
      ...(u >= 4 ? ['emerald_viper_pistols', 'venom_scythe'] : []),
      ...(u >= 5 ? ['thunder_arc_cannon', 'stormcaller_lance'] : []),
      ...(u >= 6 ? ['leviathan_harquebus', 'muramasa_eclipse'] : []),
      ...(u >= 8 ? ['celestial_sunblade', 'omega_star_cannon', 'aeon_singularity_scythe'] : []),
      ...shopWeaponsFor(d.weapons.cls, u),
    ].filter((id) => d.weapons.canUse(WEAPONS_DB[id]));
    const gold = d.inventory.gold;
    let tiles = '';
    if (this.shopCat === 'items') {
      tiles = itemIds
        .map((id) => {
          const it = ITEMS_DB[id];
          const key = `s:${id}`;
          this.tip(key, this.itemTip(it, d.inventory.getCount(id), `Buy · ${it.value}`), rc(it.rarity ?? 'Common'));
          return this.tile({ key, icon: itemIcon(id), rar: it.rarity ?? 'Common', act: 'buy-item', data: { id }, price: it.value, lowFunds: gold < it.value, qty: d.inventory.getCount(id), dim: gold < it.value });
        })
        .join('');
    } else if (this.shopCat === 'gear') {
      tiles = armorIds
        .map((id) => {
          const a = ARMORS_DB[id];
          const owned = d.equipment.ownsGear(id);
          const key = `s:${id}`;
          this.tip(key, this.gearTip(a, false, owned ? 'Owned' : `Buy · ${a.value}`), rc(a.rarity));
          return this.tile({ key, icon: gearIcon(a), rar: a.rarity, act: 'buy-armor', data: { id }, price: owned ? undefined : a.value, owned, lowFunds: gold < a.value, dim: owned || gold < a.value });
        })
        .join('');
    } else {
      tiles = weaponIds
        .map((id) => {
          const w = WEAPONS_DB[id];
          if (!w) return '';
          const idxOwned = d.weapons.weapons.findIndex((ow) => ow.id === id);
          const owned = idxOwned >= 0;
          const key = `s:${id}`;
          this.tip(key, this.weaponTip(owned ? d.weapons.weapons[idxOwned] : w, owned ? idxOwned : -1, owned ? 'Owned' : `Buy · ${w.value}`), rc(w.rarity));
          return this.tile({ key, icon: weaponIcon(w, this.d.weapons.cls), rar: w.rarity, act: 'buy-weapon', data: { id }, price: owned ? undefined : w.value, owned, lowFunds: gold < w.value, dim: owned || gold < w.value });
        })
        .join('');
    }
    const seg = (['items', 'gear', 'weapons'] as const)
      .map((c) => `<button class="${this.shopCat === c ? 'on' : ''}" data-act="shopcat" data-cat="${c}">${glyph(c === 'items' ? 'potion' : c === 'gear' ? 'armor' : 'sword', 14)}<span>${c === 'items' ? 'Items' : c === 'gear' ? 'Gear' : 'Weapons'}</span></button>`)
      .join('');
    return `<div class="sh-wrap"><div class="pk-bar"><div class="seg">${seg}</div></div><div class="pk-grid tl-scroll shop">${tiles}</div></div>`;
  }

  // ===================================================================================================
  // REALMS / GATES / STATS
  // ===================================================================================================
  private renderRealms(): string {
    const { currentIslandIndex, unlockedIslandIndex } = this.d.getIslandProgress();
    const cards = ISLANDS_DB.map((isl) => {
      const unlocked = isl.index <= unlockedIslandIndex;
      const current = isl.index === currentIslandIndex;
      const bossW = WEAPONS_DB[isl.bossOverride.weaponId];
      const p = isl.palette;
      const title = isl.name.split(': ')[1] ?? isl.name;
      const key = `is${isl.index}`;
      this.tip(
        key,
        `<div class="tn">${title}</div><div class="tt">${isl.recommendedLevels}</div>
         <div class="tg">${row('skull', isl.bossOverride.name.split(' ').slice(-2).join(' '))}${row('flash', `×${isl.statMultiplier.toFixed(2)}`)}${bossW ? row('sword', bossW.name) : ''}</div>
         <div class="th">${current ? 'You are here' : unlocked ? 'Click · Travel' : 'Defeat the previous boss'}</div>`,
        cssHex(p.crystalColor)
      );
      const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][isl.index];
      return `<button class="isl ${unlocked ? '' : 'locked'} ${current ? 'cur' : ''}" data-tip="${key}" data-act="isl" data-isl="${isl.index}"
        style="--sky:${cssHex(p.skyColor)};--hill:${cssHex(p.hillColor)};--grass:${cssHex(p.grassColor)};--rock:${cssHex(p.rockColor)};--cry:${cssHex(p.crystalColor)}">
        <div class="isl-art"><i class="sun"></i><i class="hl a"></i><i class="hl b"></i><i class="cr"></i></div>
        <span class="num">${roman}</span>
        <span class="nm">${title.replace(/^The /, '').split(' ').slice(0, 2).join(' ')}</span>
        <span class="st">${current ? glyph('pin', 16) : unlocked ? glyph('warp', 16) : glyph('lock', 16)}</span>
        <span class="lv">${isl.recommendedLevels.replace(/Levels?\s*/i, 'Lv ')}</span>
      </button>`;
    }).join('');
    return `<div class="rl-wrap tl-scroll"><div class="isl-grid">${cards}</div></div>`;
  }

  private renderGates(): string {
    const gates = this.d.getWaygates();
    const tiles = gates
      .map(
        (g, i) => `<button class="gate" data-act="gate" data-x="${g.x}" data-z="${g.z}" data-name="${g.name}">${glyph('warp', 34)}<span>${g.name}</span><b>${i + 1}</b></button>`
      )
      .join('');
    return `<div class="gt-wrap">${tiles}</div>`;
  }

  private renderSkillTree(): string {
    const s = this.d.stats;
    const nodes = TALENT_TREES[s.heroClass] ?? [];
    const branches = Array.from({ length: 6 }, (_, i) => nodes.slice(i * 3, i * 3 + 3));
    // A selection is local to the menu, not the save; class changes and resets cannot leave it pointing at a foreign art.
    const selected = nodes.find(n => n.id === this.selectedTalent) ?? nodes[0];
    if (!selected) return '<div class="skill-tree-scroll">No class arts available.</div>';
    this.selectedTalent = selected.id;
    const activeBranch = branches.find(branch => branch.some(n => n.id === selected.id))!;
    const owned = (id: string): boolean => s.talentUnlocked.includes(id);
    const state = (n: typeof selected): string => {
      if (owned(n.id)) return 'Learned';
      const reasons: string[] = [];
      if (s.level < n.level) reasons.push(`Reach level ${n.level}`);
      if (n.prerequisite && !owned(n.prerequisite)) reasons.push(`Learn ${nodes.find(p => p.id === n.prerequisite)?.skill.name ?? 'previous rank'}`);
      if (s.talentPoints < 1) reasons.push('Need 1 skill point');
      return reasons.length ? reasons.join(' · ') : 'Ready to learn';
    };
    const ready = !owned(selected.id) && s.level >= selected.level && (!selected.prerequisite || owned(selected.prerequisite)) && s.talentPoints > 0;
    const slots = s.talentSlots.map((id, i) => {
      const art = nodes.find(n => n.id === id);
      return `<div class="skill-slot"><kbd>${i + 1}</kbd><span><small>Battle slot ${i + 1}</small><b>${art ? art.skill.name : 'Weapon art'}</b></span></div>`;
    }).join('');
    const nav = branches.map(branch => {
      if (!branch.length) return '';
      const count = branch.filter(n => owned(n.id)).length;
      const active = branch === activeBranch;
      return `<button type="button" class="skill-branch-choice ${active ? 'on' : ''}" data-act="talent-branch" data-id="${branch[0].id}" aria-pressed="${active}"><span class="skill-branch-icon">${glyph('spark', 17)}</span><span><b>${branch[0].branch}</b><small>${count} of 3 learned</small></span><span class="skill-progress" aria-hidden="true">${branch.map(n => `<i class="${owned(n.id) ? 'filled' : ''}"></i>`).join('')}</span></button>`;
    }).join('');
    const ranks = activeBranch.map(n => {
      const on = n.id === selected.id;
      const status = owned(n.id) ? 'Learned' : s.level < n.level ? `Level ${n.level}` : n.prerequisite && !owned(n.prerequisite) ? 'Previous rank' : s.talentPoints < 1 ? 'Needs a point' : 'Available';
      return `<button type="button" class="skill-rank ${owned(n.id) ? 'learned' : ''} ${on ? 'on' : ''}" data-act="talent-select" data-id="${n.id}" aria-pressed="${on}"><span class="skill-rank-number">${owned(n.id) ? '✓' : n.rank}</span><span class="skill-rank-copy"><small>${n.rank === 3 ? 'Mastery' : `Rank ${n.rank}`}</small><b>${n.skill.name}</b><em>${status}</em></span></button>`;
    }).join('');
    const art = selected.skill;
    const cd = art.cooldown === 0 ? 'None' : `${art.cooldown} turn${art.cooldown === 1 ? '' : 's'}`;
    const accuracy = art.accuracy >= 999 ? 'Guaranteed' : `${art.accuracy}%`;
    const stats = art.powerMultiplier > 0
      ? `<span><small>Power</small><b>${Math.round(art.powerMultiplier * 100)}%</b></span><span><small>Base accuracy</small><b>${accuracy}</b></span>`
      : '<span><small>Type</small><b>Support</b></span>';
    const extras = [art.priority ? `Priority ${signed(art.priority)}` : '', art.critBonus ? `Crit ${signed(art.critBonus, '%')}` : ''].filter(Boolean);
    const assigned = s.talentSlots.indexOf(selected.id);
    const action = owned(selected.id)
      ? `<div class="skill-slot-actions"><div><b>${assigned >= 0 ? `Equipped in slot ${assigned + 1}` : 'Choose a battle slot'}</b><small>${assigned >= 0 ? 'Select the same slot to clear it, or another to move it.' : 'Selecting an occupied slot replaces or swaps its art.'}</small></div><div class="skill-assign">${[0, 1, 2, 3].map(i => `<button type="button" data-act="talent-slot" data-id="${selected.id}" data-slot="${i}" class="${s.talentSlots[i] === selected.id ? 'on' : ''}" aria-label="${s.talentSlots[i] === selected.id ? 'Clear' : 'Assign'} ${selected.skill.name} ${s.talentSlots[i] === selected.id ? 'from' : 'to'} slot ${i + 1}" aria-pressed="${s.talentSlots[i] === selected.id}">${i + 1}</button>`).join('')}</div></div>`
      : `<div class="skill-learn-actions"><span>${state(selected)}</span><button type="button" class="skill-learn" data-act="talent-learn" data-id="${selected.id}" ${ready ? '' : 'disabled'}>Learn · 1 point</button></div>`;
    return `<div class="skill-tree-scroll"><div class="skill-tree-intro"><div><span class="skill-eyebrow">CLASS ARTS · LEVEL ${s.level}</span><h2>${classDef(s.heroClass).name} Skill Tree</h2><p>Learn an art to fill an empty slot automatically; you can change it anytime.</p></div><div class="skill-points"><div><b>${s.talentPoints}</b><span>skill point${s.talentPoints === 1 ? '' : 's'}<small>available</small></span></div><button type="button" data-act="talent-reset" ${s.talentUnlocked.length ? '' : 'disabled'}>Reset tree</button></div></div>
      <div class="skill-section-heading"><b>Quick arts · battle Skills menu</b><span>Empty slots use weapon arts</span></div><div class="skill-slots">${slots}</div>
      <div class="skill-workspace"><div class="skill-paths"><div class="skill-section-heading"><b>Choose a path</b><span>6 paths</span></div><div class="skill-branch-list">${nav}</div></div>
      <section class="skill-detail"><div class="skill-detail-title"><div><span class="skill-eyebrow">${selected.branch} PATH</span><h3>${selected.branch}</h3></div><span class="skill-path-count">${activeBranch.filter(n => owned(n.id)).length} / 3 learned</span></div><div class="skill-rank-list">${ranks}</div>
        <article class="skill-focus"><div class="skill-focus-title"><div><span class="skill-eyebrow">${selected.rank === 3 ? 'MASTERY' : `RANK ${selected.rank}`} · LEVEL ${selected.level}</span><h4>${art.name}</h4></div><span class="skill-state ${owned(selected.id) ? 'learned' : ready ? 'ready' : ''}">${owned(selected.id) ? 'Learned' : ready ? 'Available' : 'Locked'}</span></div><p>${art.description}</p><div class="skill-metrics">${stats}<span><small>Cooldown</small><b>${cd}</b></span>${extras.map(e => `<span><small>Bonus</small><b>${e}</b></span>`).join('')}</div>${action}</article>
      </section></div><p class="skill-footnote">Earn 1 skill point at level 1, then every 2 levels (up to 18). Rank 2 unlocks at level 4; mastery at level 9. Learn each rank in order. Accuracy is a base value; equipment, stats and effects change the final hit chance.</p></div>`;
  }

  private renderStats(): string {
    const d = this.d;
    const s = d.stats;
    const b = s.base;
    const vals: Record<UpgradableStat, string> = {
      maxHp: `${b.hp}/${b.maxHp}`,
      attack: `${b.attack}`,
      defense: `${b.defense}`,
      speed: `${b.speed}`,
      accuracy: `${b.accuracy}%`,
      critChance: `${effectiveCritChance(b.critChance).toFixed(1)}%`,
      critDamage: `${Math.round(effectiveCritDamage(b.critDamage) * 100)}%`,
    };
    const xp = Math.min(100, Math.round((s.xp / s.xpToNext) * 100));
    const rows = STAT_ROWS.map((r) => {
      const key = `sr:${r.key}`;
      this.tip(key, `<div class="tn">${r.short}</div><div class="tg">${row('plus', r.gain)}</div>`, '#fad673');
      return `<div class="sr" data-tip="${key}">${glyph(r.icon, 22)}<span class="lb">${r.short}</span><b>${vals[r.key]}</b><button class="plusb" data-act="invest" data-stat="${r.key}" ${s.unspentStatPoints <= 0 ? 'disabled' : ''}>${glyph('plus', 16)}</button></div>`;
    }).join('');
    return `<div class="sx-wrap">
      <div class="sx-crest"><div class="lvl"><small>LV</small><b>${s.level}</b></div>
        <div class="xpbar"><i style="width:${xp}%"></i></div><div class="xpn">${s.xp} / ${s.xpToNext}</div>
        <div class="pts ${s.unspentStatPoints > 0 ? 'has' : ''}">${glyph('plus', 18)}<b>${s.unspentStatPoints}</b></div></div>
      <div class="sx-rows">${rows}</div>
    </div>`;
  }

  // ===================================================================================================
  // events
  // ===================================================================================================
  private showTipFor(el: HTMLElement, anchored: boolean): void {
    const key = el.dataset.tip;
    if (!key) return;
    const t = this.tips.get(key);
    if (!t) return;
    this.hoverKey = key;
    if (anchored) tooltip().showAt(t.html, t.rc, el);
    else tooltip().show(t.html, t.rc, this.lastPt.x, this.lastPt.y);
  }

  private onOver(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    this.lastPt = { x: e.clientX, y: e.clientY };
    const el = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
    if (!el || !this.host.contains(el)) return;
    if (el.dataset.tip === this.hoverKey) return;
    this.d.sfx('tick');
    this.showTipFor(el, false);
  }

  private onClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target.classList.contains('modal-backdrop') && target === this.host) {
      this.d.close();
      return;
    }
    const el = target.closest?.('[data-act]') as HTMLElement | null;
    if (!el || !this.host.contains(el)) { this.touchKey = null; tooltip().hide(); return; }
    // touch: first tap previews the tile, second tap performs the action
    const isTouch = !matchMedia('(hover: hover)').matches;
    const key = el.dataset.tip;
    if (isTouch && key && el.classList.contains('tile') && this.touchKey !== key && this.tips.has(key)) {
      this.touchKey = key;
      const tip = this.tips.get(key)!;
      tooltip().showAt(`${tip.html}<div class="th">Tap again to select</div>`, tip.rc, el);
      this.d.sfx('tick');
      return;
    }
    this.touchKey = null;
    tooltip().hide();
    this.act(el.dataset.act!, el);
  }

  private act(name: string, el: HTMLElement): void {
    const d = this.d;
    const ds = el.dataset;
    const n = (v: string | undefined): number => Number(v ?? 0);
    switch (name) {
      case 'preview-front': this.preview?.front(); return;
      case 'preview-back': this.preview?.back(); return;
      case 'preview-reset': this.preview?.reset(); return;
      case 'close':
        d.close();
        return;
      case 'tab':
        this.tab = ds.tab as Tab;
        d.sfx('tab');
        break;
      case 'cat':
        this.cat = ds.cat as Cat;
        d.sfx('tab');
        break;
      case 'sort':
        this.sort = ds.sort as Sort;
        d.sfx('tab');
        break;
      case 'pk':
        this.actPack(ds.kind!, n(ds.idx), ds.id!);
        break;
      case 'unequip':
        if (ds.kind === 'hat') d.equipment.equipHatByIndex(-1);
        else d.equipment.equipArmorByIndex(-1);
        d.sfx('equip');
        break;
      case 'rtarget':
        this.target = { kind: ds.kind as 'weapon' | 'head' | 'body', idx: n(ds.idx) };
        d.sfx('select');
        break;
      case 'imbue':
        this.actImbue(ds.eid as EnchantmentId);
        break;
      case 'bsel':
        this.beastIdx = n(ds.idx);
        d.sfx('select');
        break;
      case 'bsummon': {
        const idx = n(ds.idx);
        d.onSelectActiveCompanion(idx === d.companions.getActiveIndex() ? -1 : idx);
        d.sfx('select');
        break;
      }
      case 'bsummon2': {
        const idx = n(ds.idx);
        d.onSelectSecondCompanion(idx === d.companions.second?.getActiveIndex() ? -1 : idx);
        d.sfx('select');
        break;
      }
      case 'bride':
        d.close();
        d.onToggleMount();
        return;
      case 'bevolve': {
        const idx = n(ds.idx);
        if (!d.companions.evolutionStatus(idx, d.inventory.getCount('aether_shard'))?.ready) {
          d.sfx('deny');
          return;
        }
        // the game closes the menu and plays the film
        d.onEvolveCompanion?.(idx);
        return;
      }
      case 'bpet':
        d.onPetCompanion?.();
        d.sfx('select');
        break;
      case 'bfish': {
        const idx = n(ds.idx);
        if (!d.companions.roster[idx] || !d.inventory.removeItem('pond_fish', 1)) { d.sfx('deny'); break; }
        const fed = d.companions.feedFish(idx);
        if (!fed) { d.inventory.addItem('pond_fish', 1); d.sfx('deny'); break; }
        d.toast(`${fed.name}: +${fed.xp} XP, +${fed.healed} HP, bond ${fed.bond}%${fed.leveledUp ? ` · Level ${fed.newLevel}!` : ''}`, 3000, 'paw');
        d.sfx('buy');
        d.onTalentChanged(); // persist both the snack and the beast's progress
        break;
      }
      case 'bfeed': {
        const c = d.companions.roster[n(ds.idx)];
        if (c && d.inventory.removeItem('beast_treat', 1)) {
          c.hp = c.maxHp;
          c.bond = Math.min(100, c.bond + 15);
          d.toast(`${c.nickname}: full HP, bond ${c.bond}%`, 1800);
          d.sfx('buy');
        } else d.sfx('deny');
        break;
      }
      case 'fsel':
        this.forgeIdx = n(ds.idx);
        d.sfx('select');
        break;
      case 'temper':
        this.actTemper();
        break;
      case 'ascend':
        this.actAscend();
        break;
      case 'resonate':
        this.actResonate();
        break;
      case 'refine': {
        const q = d.inventory.getCount('aether_shard');
        if (q > 0) {
          d.inventory.removeItem('aether_shard', q);
          d.inventory.addGold(q * 55);
          d.toast(`+${q * 55} Crowns`, 1500);
          d.sfx('buy');
        }
        break;
      }
      case 'shopcat':
        this.shopCat = ds.cat as 'items' | 'gear' | 'weapons';
        d.sfx('tab');
        break;
      case 'buy-item': {
        const it = ITEMS_DB[ds.id!];
        if (it && d.inventory.spendGold(it.value)) {
          d.inventory.addItem(it.id, 1);
          d.sfx('buy');
        } else d.sfx('deny');
        break;
      }
      case 'buy-armor': {
        const a = ARMORS_DB[ds.id!];
        if (a && !d.equipment.ownsGear(a.id) && d.inventory.spendGold(a.value)) {
          d.equipment.addGear(a.id);
          if (a.slot === 'head') d.equipment.equipHatByIndex(d.equipment.hats.length - 1);
          else d.equipment.equipArmorByIndex(d.equipment.armors.length - 1);
          d.toast(`${a.name} equipped`, 1600);
          d.sfx('buy');
        } else d.sfx('deny');
        break;
      }
      case 'buy-weapon': {
        const w = WEAPONS_DB[ds.id!];
        if (w && d.weapons.canUse(w) && !d.weapons.weapons.some((x) => x.id === w.id) && d.inventory.spendGold(w.value)) {
          d.weapons.addWeapon(w.id, 0);
          d.toast(`${w.name} acquired`, 1600);
          d.sfx('buy');
        } else d.sfx('deny');
        break;
      }
      case 'isl':
        if (!el.classList.contains('locked') && !el.classList.contains('cur')) {
          d.close();
          d.onTeleportToIsland(n(ds.isl));
          return;
        }
        d.sfx('deny');
        break;
      case 'gate':
        d.close();
        d.onFastTravelTo(Number(ds.x), Number(ds.z), ds.name ?? 'Waygate');
        return;
      case 'talent-branch':
      case 'talent-select':
        if ((TALENT_TREES[d.stats.heroClass] ?? []).some(node => node.id === ds.id)) { this.selectedTalent = ds.id ?? null; d.sfx('tick'); }
        break;
      case 'talent-learn':
        if (d.stats.learnTalent(ds.id ?? '')) { d.sfx('select'); d.onTalentChanged(); }
        else d.sfx('deny');
        break;
      case 'talent-slot':
        if (d.stats.assignTalent(ds.id ?? '', Number(ds.slot))) { d.sfx('equip'); d.onTalentChanged(); }
        else d.sfx('deny');
        break;
      case 'talent-reset':
        if (d.stats.talentUnlocked.length && window.confirm('Reset this skill tree? All class skill points will be returned.')) {
          d.stats.resetTalents(); d.sfx('select'); d.onTalentChanged();
        }
        break;
      case 'invest':
        if (d.stats.investStatPoint(ds.stat as UpgradableStat)) d.sfx('select');
        else d.sfx('deny');
        break;
    }
    this.render();
    if (name === 'talent-branch' || name === 'talent-select') {
      // Rendering replaces the buttons. Restore keyboard focus and bring the selected path into view on phones.
      const selected = this.host.querySelector<HTMLElement>(`[data-act="${name}"][data-id="${ds.id}"]`);
      selected?.focus({ preventScroll: true });
      if (name === 'talent-branch' && matchMedia('(max-width: 700px)').matches) {
        this.host.querySelector('.skill-detail')?.scrollIntoView({ block: 'start', behavior: 'auto' });
      }
    } else if (name === 'talent-learn') {
      this.host.querySelector<HTMLElement>('.skill-assign button')?.focus({ preventScroll: true });
    } else if (name === 'talent-slot') {
      this.host.querySelector<HTMLElement>(`[data-act="talent-slot"][data-slot="${ds.slot}"]`)?.focus({ preventScroll: true });
    }
  }

  private actPack(kind: string, idx: number, id: string): void {
    const d = this.d;
    if (kind === 'weapon') {
      if (d.weapons.equipByIndex(idx)) d.sfx('equip');
      else {
        // another class's weapon: shown, but it stays in the pack
        d.sfx('deny');
        d.toast(classDef(d.weapons.cls).name, 1300, 'lock');
      }
    } else if (kind === 'hat') {
      d.equipment.equipHatByIndex(idx === d.equipment.getEquippedHatIndex() ? -1 : idx);
      d.sfx('equip');
    } else if (kind === 'armor') {
      d.equipment.equipArmorByIndex(idx === d.equipment.getEquippedArmorIndex() ? -1 : idx);
      d.sfx('equip');
    } else if (kind === 'item') {
      const def = ITEMS_DB[id];
      if (!def || !def.usableInWorld) {
        d.sfx('deny');
        d.toast('Use it in battle', 1100);
        return;
      }
      if (id === 'beast_treat') {
        const fed = d.companions.feedActiveCompanion();
        if (fed) {
          d.inventory.removeItem(id, 1);
          d.toast(`Bond ${fed.bond}%`, 1400);
          d.sfx('buy');
        } else {
          d.toast('Summon a beast first', 1400);
          d.sfx('deny');
        }
        return;
      }
      if (def.healAmount && d.stats.base.hp < d.stats.base.maxHp) {
        d.inventory.removeItem(id, 1);
        const healed = d.stats.heal(def.healAmount);
        d.toast(`+${healed} HP`, 1400);
        d.sfx('buy');
      } else {
        d.toast('HP is full', 1100);
        d.sfx('deny');
      }
    } else {
      d.sfx('deny');
    }
  }

  private actImbue(eid: EnchantmentId): void {
    const d = this.d;
    const ench = ENCHANTMENTS_DB[eid];
    if (!ench) return;
    const tgt = this.targetItem();
    if (LAIR_RUNE_IDS.includes(eid) && !d.getKnownRunes().has(eid)) {
      d.sfx('deny');
      return;
    }
    if (tgt.ench === eid || d.inventory.getCount('aether_shard') < ench.costShards || d.inventory.gold < ench.costGold) {
      d.sfx('deny');
      return;
    }
    d.inventory.spendGold(ench.costGold);
    d.inventory.removeItem('aether_shard', ench.costShards);
    const { kind, idx } = this.target;
    if (kind === 'weapon') d.weapons.imbueEnchantment(idx, eid);
    else d.equipment.imbueEnchantment(kind, idx, eid);
    d.toast(`${tgt.name}: ${ench.name}`, 1800);
    d.sfx('buy');
  }

  private actTemper(): void {
    const d = this.d;
    const w = d.weapons.weapons[this.forgeIdx];
    if (!w || w.upgradeLevel >= 5) return;
    const costGold = 45 * (w.upgradeLevel + 1);
    if (d.inventory.getCount('aether_gear') >= 1 && d.inventory.spendGold(costGold)) {
      d.inventory.removeItem('aether_gear', 1);
      d.weapons.upgradeWeapon(this.forgeIdx);
      d.onTalentChanged();
      d.toast(`${w.name} +${w.upgradeLevel}`, 1600);
      d.sfx('buy');
    } else d.sfx('deny');
  }

  private actAscend(): void {
    const d = this.d;
    const w = d.weapons.weapons[this.forgeIdx];
    const asc = d.weapons.canAscendRarity(this.forgeIdx);
    if (!w || !asc.canAscend) return;
    const curRank = Math.max(0, RARITY_ORDER.indexOf(w.rarity));
    const shards = 1 + Math.floor(curRank / 2);
    const gold = 90 + curRank * 75;
    const core = asc.nextRarity === 'Ascendant';
    if (d.inventory.getCount('aether_shard') >= shards && (!core || d.inventory.getCount('astral_core') >= 1) && d.inventory.spendGold(gold)) {
      d.inventory.removeItem('aether_shard', shards);
      if (core) d.inventory.removeItem('astral_core', 1);
      d.weapons.ascendWeaponRarity(this.forgeIdx);
      d.onTalentChanged();
      d.lootFeed(w.name, `Ascended`, w.rarity);
      d.sfx('buy');
    } else d.sfx('deny');
  }
  private actResonate(): void {
    const d = this.d;
    const w = d.weapons.weapons[this.forgeIdx];
    if (!w || w.upgradeLevel < 5 || (w.resonanceLevel ?? 0) >= 5) return;
    const rank = w.resonanceLevel ?? 0;
    const gold = 250 + rank * 150, shards = 3 + rank;
    if (d.inventory.getCount('astral_core') < 1 || d.inventory.getCount('aether_gear') < 2 ||
        d.inventory.getCount('aether_shard') < shards || d.inventory.gold < gold) { d.sfx('deny'); return; }
    d.inventory.spendGold(gold);
    d.inventory.removeItem('astral_core', 1);
    d.inventory.removeItem('aether_gear', 2);
    d.inventory.removeItem('aether_shard', shards);
    d.weapons.resonateWeapon(this.forgeIdx);
    d.onTalentChanged();
    d.toast(`${w.name} · Resonance ${w.resonanceLevel}`, 1800);
    d.sfx('buy');
  }

}
