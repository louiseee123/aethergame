import { ARMORS_DB } from '../data/armors';
import { COMPANIONS_DB } from '../data/companions';
import { ENCHANTMENTS_DB } from '../data/enchantments';
import { ITEMS_DB } from '../data/items';
import { WEAPONS_DB } from '../data/weapons';
import { beastIcon, gearIcon, iconImg, itemIcon, runeIcon, weaponIcon } from '../ui/icons/ItemIcons';

const out = document.getElementById('out')!;
const sections: [string, [string, string][]][] = [];
const t0 = performance.now();
sections.push(['weapons', Object.values(WEAPONS_DB).map((w) => [w.name, iconImg(weaponIcon(w))])]);
sections.push(['gear', Object.values(ARMORS_DB).map((a) => [a.name, iconImg(gearIcon(a))])]);
sections.push(['items', Object.values(ITEMS_DB).map((i) => [i.name, iconImg(itemIcon(i.id))])]);
sections.push(['runes', Object.values(ENCHANTMENTS_DB).map((e) => [e.name, iconImg(runeIcon(e.id, e.glowColor))])]);
sections.push(['beasts', Object.values(COMPANIONS_DB).map((c) => [c.name, iconImg(beastIcon(c))])]);
out.innerHTML = sections
  .map(([h, cells]) => `<h4>${h}</h4><div class="grid">${cells.map(([n, img]) => `<div class="cell"><div class="t">${img}</div>${n.slice(0, 22)}</div>`).join('')}</div>`)
  .join('');
(window as any).iconsMs = Math.round(performance.now() - t0);
(window as any).iconsReady = true;
