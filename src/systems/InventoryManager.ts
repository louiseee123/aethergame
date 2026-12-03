import { InventoryEntry, ItemDefinition } from '../core/types';
import { ITEMS_DB } from '../data/items';

export class InventoryManager {
  private items: Map<string, number> = new Map();
  public gold: number = 90;

  constructor() {
    // Starter supplies including Aether-Orb beast taming spheres & jerky!
    this.addItem('health_potion', 3);
    this.addItem('capture_snare', 5);
    this.addItem('silver_snare', 1);
    this.addItem('beast_treat', 2);
    this.addItem('adrenaline', 1);
    this.addItem('smoke_bomb', 1);
    this.addItem('aether_gear', 2);
  }

  public addItem(itemId: string, qty = 1): void {
    if (!ITEMS_DB[itemId] || qty <= 0) return;
    const prev = this.items.get(itemId) || 0;
    this.items.set(itemId, prev + qty);
  }

  public removeItem(itemId: string, qty = 1): boolean {
    const prev = this.items.get(itemId) || 0;
    if (prev < qty) return false;
    const next = prev - qty;
    if (next <= 0) {
      this.items.delete(itemId);
    } else {
      this.items.set(itemId, next);
    }
    return true;
  }

  public getCount(itemId: string): number {
    return this.items.get(itemId) || 0;
  }

  public getAllEntries(): { entry: InventoryEntry; def: ItemDefinition }[] {
    const out: { entry: InventoryEntry; def: ItemDefinition }[] = [];
    for (const [itemId, quantity] of this.items.entries()) {
      const def = ITEMS_DB[itemId];
      if (def && quantity > 0) {
        out.push({ entry: { itemId, quantity }, def });
      }
    }
    return out;
  }

  public getCombatItems(): { entry: InventoryEntry; def: ItemDefinition }[] {
    return this.getAllEntries().filter((x) => x.def.usableInCombat && x.def.category !== 'capture');
  }

  public getCaptureOrbs(): { entry: InventoryEntry; def: ItemDefinition }[] {
    return this.getAllEntries().filter((x) => x.def.category === 'capture');
  }

  public addGold(amount: number): void {
    this.gold = Math.max(0, this.gold + Math.round(amount));
  }

  public spendGold(amount: number): boolean {
    if (this.gold < amount) return false;
    this.gold -= amount;
    return true;
  }

  public serialize() {
    const entries: InventoryEntry[] = [];
    for (const [itemId, quantity] of this.items.entries()) {
      entries.push({ itemId, quantity });
    }
    return {
      gold: this.gold,
      entries,
    };
  }

  public deserialize(data: ReturnType<InventoryManager['serialize']>): void {
    this.gold = data.gold ?? 90;
    this.items.clear();
    for (const e of data.entries || []) {
      if (ITEMS_DB[e.itemId] && e.quantity > 0) {
        this.items.set(e.itemId, e.quantity);
      }
    }
  }
}
