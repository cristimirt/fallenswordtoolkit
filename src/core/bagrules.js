import { norm } from './items.js';

// ---------------------------------------------------------------- backpack rules
// What the backpack of the profile page and the backpack window share: filtering, sorting and what a lock forbids. Nothing here
// touches the page. The items are the game's own (cmd=profile&subcmd=fetchinv): a inventory id, b item id, n name, l level,
// t type, r rarity, o order, f folder, s set, tg guild tagged, bn bound, eq equippable, u usable, c container, hf hell forge,
// cf craft, ca crafted values, cd current durability, x composed potion.

export const UNCRAFTED_COLOR = '#888888';

// item.cf = how many steps below Perfect an item's craft is (absent = not craftable).
// An item that was never crafted also has cf = 6, so "crafted" is told apart by
// the presence of the craft attribute list (item.ca).
export const CRAFT_NAMES = ['Perfect', 'Excellent', 'Very Good', 'Good', 'Average', 'Poor', 'Very Poor'];

export const isCrafted = (it) => it.cf !== undefined && Array.isArray(it.ca) && it.ca.length > 0;

// the colour of the craft triangle, or '' for an item that cannot be crafted (no triangle)
export const craftColor = (it, colors) => (isCrafted(it) && colors[it.cf] ? colors[it.cf] : it.cf !== undefined ? UNCRAFTED_COLOR : '');

// The simple property buttons. "dup" is handled separately: it needs the other matches.
export const PROP_TESTS = {
  eq: (it) => !!it.eq,
  use: (it) => !!(it.u && !it.c),
  box: (it) => !!it.c,
  tg: (it) => !!it.tg,
  bound: (it) => !!it.bn,
  set: (it) => !!it.s,
};

// Items that share the same base item (composed potions also share a design hash).
export const dupKey = (it) => (it.t === 15 && it.x ? 'c' + it.x.h : 'i' + it.b);

// the game's rule: in "Main" (-1) are the items without a folder; a folder has its own; anything else shows all
export const inFolder = (it, folderId) => (folderId == -1 ? !(it.f > 0) : !(folderId > 0) || it.f == folderId);

// what the "All" entries of an item's menu act on: the same kind of item (composed potions: the same design)
export function sameKind(items, item) {
  return items.filter((it) => it.b == item.b && (item.t !== 15 || !item.x || !item.x.h || (it.t === 15 && it.x && it.x.h == item.x.h)));
}

// c: { min, max (-1 = no limit), setOnly, words (lower case), rarities (Set), props (Set), hf ('', 'none', '1'..'5'),
// craft ('', 'na', 'un', '0'..'6'), types (Set), folder (null = all folders) }
// -> { items, counts (per type, every filter applied except the type), total (before the type filter) }
export function filterItems(items, c) {
  const matched = [];
  for (const it of items) {
    if (c.min !== -1 && it.l < c.min) continue;
    if (c.max !== -1 && it.l > c.max) continue;
    if (c.setOnly && !it.s) continue;

    if (c.rarities.size && !c.rarities.has(it.r === undefined ? 0 : it.r)) continue;
    if (c.hf === 'none' && it.hf > 0) continue;
    if (c.hf !== '' && c.hf !== 'none' && (it.hf || 0) !== parseInt(c.hf, 10)) continue;
    if (c.craft === 'na' && it.cf !== undefined) continue;
    if (c.craft === 'un' && !(it.cf !== undefined && !isCrafted(it))) continue;
    if (c.craft !== '' && c.craft !== 'na' && c.craft !== 'un' && !(isCrafted(it) && it.cf === parseInt(c.craft, 10))) continue;

    if (c.folder !== null && !inFolder(it, c.folder)) continue;

    if (c.words.length) {
      const name = norm(it.n);
      if (!c.words.every((w) => name.includes(w))) continue;
    }

    matched.push(it);
  }

  // Property buttons: an item is kept if it matches ANY selected button. (With
  // "Match any" off only one button can be selected, so this is just that one.)
  // Duplicates = items you have 2+ of among everything that passed the other filters.
  let result = matched;
  if (c.props.size) {
    let dups = null;
    if (c.props.has('dup')) {
      dups = new Map();
      for (const it of matched) dups.set(dupKey(it), (dups.get(dupKey(it)) || 0) + 1);
    }
    result = matched.filter((it) => {
      for (const k of c.props) {
        if (k === 'dup' ? dups.get(dupKey(it)) > 1 : PROP_TESTS[k](it)) return true;
      }
      return false;
    });
  }

  // Per-type counts for the icon row: every filter applied except the type itself.
  const counts = {};
  for (const it of result) counts[it.t] = (counts[it.t] || 0) + 1;
  const total = result.length;
  if (c.types.size) result = result.filter((it) => c.types.has(it.t));

  return { items: result, counts, total };
}

export const searchWords = (text) => norm(text).split(/\s+/).filter(Boolean);

// The sort order: [key, label, the game's number for it]. Direction false = low to high / A to Z.
export const SORT_KEYS = [
  ['order', 'Backpack order', 0],
  ['level', 'Level', 1],
  ['name', 'Name', 3],
  ['rarity', 'Rarity', 4],
  ['dur', 'Durability', 5],
];

const nameCmp = (x, y) => {
  const p = (x.n || '').toLowerCase(), q = (y.n || '').toLowerCase();
  return p < q ? -1 : p > q ? 1 : 0;
};
const SORT_CMP = {
  order: (x, y) => x.o - y.o,
  level: (x, y) => x.l - y.l || nameCmp(x, y),
  name: (x, y) => nameCmp(x, y) || x.l - y.l,
  rarity: (x, y) => (x.r || 0) - (y.r || 0) || nameCmp(x, y),
};

// Every order has its own comparator here, so each one runs both ways. Items without durability always go last. Sorts in place.
export function sortItems(items, key, desc) {
  const dir = desc ? -1 : 1;
  if (key === 'dur') {
    return items.sort((x, y) => {
      const xn = x.cd === undefined || x.cd === null, yn = y.cd === undefined || y.cd === null;
      if (xn || yn) return xn && yn ? x.o - y.o : xn ? 1 : -1;
      return dir * (x.cd - y.cd) || x.o - y.o;
    });
  }
  const cmp = SORT_CMP[key] || SORT_CMP.order;
  return items.sort((x, y) => dir * cmp(x, y) || x.o - y.o);
}

// What a use of a locked item is called when its settings forbid it (null = allowed). Components (type 12) are "extracted"
// by the same request as a use, so their own setting decides.
export function useVerb(item, settings) {
  if (item && item.t === 12) return settings.lockExtract ? 'extracted' : null;
  return settings.lockUse ? 'used' : null;
}
