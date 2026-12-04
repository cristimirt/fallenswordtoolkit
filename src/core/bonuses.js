// ---------------------------------------------------------------- loadout builder: what is added to the gear's totals
// Your own base values (the points of the Attributes page), the skills that raise only those, and what your guild gives: structures,
// relics and achievements. No page code in here (tools/test-bonuses.mjs runs it in Node).
//
// A stat on the profile, as checked against the game:
//   gear (items, with what the item skills add to them, and complete sets' bonuses) + base values + the fixed points of structures,
//   then these steps, each rounded up: the skills that count your complete sets (Keen Edge, Shield Wall: their percents for all the
//   sets added together), the Coordinated ones, relics' percent, structures' percent, achievements' percent.
// The Coordinated step comes after the set step and before the structures'; whether it comes before or after the relics', which gave the
// same numbers, is not known, nor is it for the set step of Keen Edge (Shield Wall's comes before). Smashing Hammer, Armor Boost and
// Vitality are taken to be in the set step like those two, and Balanced Attack and Balanced Defense to be a step like Coordinated's,
// after it, when all the items' levels are within 25 of each other (the game's words; its wiki says "the same level"). None of these
// five has been seen.
// The base-stat skills: their percent of the base value is added up and rounded up (checked in the game with Rage and Fury; whether
// each is rounded by itself instead is not known, which could make a point of difference).
// Some skills only act in a fight, so the profile never shows them, and how the game puts them together has not been seen. Here:
//   1. the percents of the whole stat (Constitution, Sanctuary, Counter Attack) go on, after all of the above;
//   2. everything else that takes from a stat is worked out from the stats as they are then, not from each other: what moves over to
//      another stat (Nightmare Visage, Relentless, Aegis Shield, Barricade, Entrench, Severe Condition; never more than a stat has,
//      in that order) and what is added to HP on top (Fortitude, Anchored);
//   3. Chi Strike adds its percent of the HP that comes out of that to Damage.
// Each rounded up. FallenSwordHelper works Constitution before Fortitude and Nightmare Visage, and Fortitude before Chi Strike, like
// this; it rounds up in one of its calculators and down in another.
// Epic Craft and Epic Forge raise what craft and hell forge add to an item's stats (checked in the game): every single value of every
// item by itself, rounded up. Items only have these when they are counted upgraded (or as you wear them). Enchant Weapon (checked,
// at 100%, so how it rounds is not known) adds its percent of the weapon's own stats with craft, Epic Craft and hell forge, but not
// what Epic Forge adds, and nothing of a set's bonus. The skills for the other pieces (Iron Fist, Enchant Shield, Cursed Ring...)
// are taken to work the same way; two for one piece add up.
// Enhancements: what the guild gives is added to the gear's. Each counts up to 100%; Thieves Guild and Armorer raise that limit.

// the stats these touch, in the order of an item's stats
export const BOOSTED = ['Attack', 'Defense', 'Armor', 'Damage', 'HP'];
const statOf = (word) => BOOSTED.findIndex((x) => x.toLowerCase() === String(word).trim().toLowerCase().replace(/^armour$/, 'armor'));

// [skill, percent of the base value per skill level (in tenths), the stats]
export const BASE_BUFFS = [
  ['Rage', 2, [0]],
  ['Fury', 1, [0, 3]],
  ['Berserk', 2, [3]],
  ['Evade', 1, [1]],
  ['Rock Skin', 1, [1, 2]],
  ['Fortify', 1, [2]],
  ['Aura of Protection', 1, [1, 2, 4]],
  ['Great Vigor', 2, [4]],
  ['Stout Hearted', 5, [4]],
];

// [skill, percent of the whole stat per skill level (in tenths), the stats], from the start of every fight
export const FIGHT_BUFFS = [
  ['Constitution', 1, [1]],
  ['Sanctuary', 1, [2]],
  ['Counter Attack', 2.5, [0, 3]], // against creatures; its price, in stamina, changes no stat
];
// in a fight, [skill, percent per skill level (in hundredths) of each of these stats, the stats, the stat they move over to]
export const MOVE_BUFFS = [
  ['Nightmare Visage', 25, [0], 1],
  ['Relentless', 15, [3], 0],
  ['Aegis Shield', 15, [1], 2],
  ['Barricade', 15, [3], 1],
  ['Entrench', 25, [3], 2],
  ['Severe Condition', 25, [0, 1, 2, 3], 4],
];
// in a fight, [skill, percent per level (in hundredths) of this stat, the stat, the stat it is added to on top]
export const GAIN_BUFFS = [
  ['Fortitude', 10, 1, 4],
  ['Anchored', 5, 3, 4],
];
export const HP_BUFF = ['Chi Strike', 10, 4, 3]; // the same, worked out after all those

// [skill, percent per skill level (in tenths), which of an item's upgrades: 0 craft, 1 hell forge]
export const ITEM_BUFFS = [
  ['Epic Craft', 5, 0],
  ['Epic Forge', 5, 1],
];
// [skill, percent per level (in tenths) of that piece's stats, the piece]
export const PIECE_BUFFS = [
  ['Enchant Weapon', 1, 'Weapon'],
  ['Enchant Helmet', 1, 'Helmet'],
  ['Enchanted Armor', 1, 'Armor'],
  ['Iron Fist', 1, 'Gloves'],
  ['Enchant Boots', 1, 'Boots'],
  ['Enchant Shield', 1, 'Shield'],
  ['Enchant Ring', 1, 'Ring'],
  ['Cursed Ring', 2, 'Ring'],
  ['Enchant Amulet', 1, 'Amulet'],
  ['Enchant Rune', 1, 'Rune'],
  ['Cursed Rune', 2, 'Rune'],
];
// [skill, percent per level (in hundredths), the stats, what it takes: 'sets' (for each complete set), 'allSet' (every item is part of
// a set, complete or not), 'close' (every item's level within LEVEL_SPREAD of the others')]
export const GEAR_BUFFS = [
  ['Keen Edge', 10, [0], 'sets'],
  ['Shield Wall', 5, [1], 'sets'],
  ['Smashing Hammer', 5, [3], 'sets'],
  ['Armor Boost', 5, [2], 'sets'],
  ['Vitality', 10, [4], 'sets'],
  ['Coordinated Attack', 5, [0, 3], 'allSet'],
  ['Coordinated Defense', 5, [1, 2], 'allSet'],
  ['Balanced Attack', 5, [0, 3], 'close'],
  ['Balanced Defense', 5, [1, 2], 'close'],
];
export const LEVEL_SPREAD = 25;

// Skills that change the stats or enhancements shown here in ways whose sums are not worked out yet (what they apply to, in which
// order, and how it rounds has to be seen in the game with them active). They can be added, and are not counted until then.
export const WAITING_BUFFS = [
  'Attune', 'All For One', // sets
  'Trendy', 'Invigorate', // what the gear is like
  'Defensive Aura', 'Layered Armor', // every item's own stats
  'Empower', 'Bastion', 'Critical Strike', 'Degrade', 'Reinforce', 'Retaliate', 'Righteous', 'Riposte', 'Sharpen', 'Side Step', 'Stalker', 'Undermine', // enhancements
  'Mighty Vigor', // the level of what you can wear
  'Perfect Fit', 'Tough as Nails', // all stats with complete sets only; part of Armor added to HP
  'Croak', 'Greed', 'Cloudy Crafter', 'Master Caster', // enhancement limits
];
const key = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
const BASE_KEYS = new Set(BASE_BUFFS.map((x) => key(x[0])));
const FIGHT_KEYS = new Set(FIGHT_BUFFS.concat(MOVE_BUFFS, GAIN_BUFFS, [HP_BUFF]).map((x) => key(x[0])));
const ITEM_KEYS = new Set(ITEM_BUFFS.map((x) => key(x[0])));
const GEAR_KEYS = new Set(GEAR_BUFFS.concat(PIECE_BUFFS).map((x) => key(x[0])));
const WAITING_KEYS = new Set(WAITING_BUFFS.map(key));
// 'base': counted, on your base values; 'fight': counted, as a fight starts; 'upgrade': counted, on items' craft or hell forge; 'gear':
// counted, as far as the loadout meets what it takes; 'waiting': changes these totals, not counted yet; 'none': changes nothing shown
// here (it works in combat, by chance, on gold, XP and the like)
const KIND_KEYS = [['base', BASE_KEYS], ['fight', FIGHT_KEYS], ['upgrade', ITEM_KEYS], ['gear', GEAR_KEYS], ['waiting', WAITING_KEYS]];
export const buffKind = (name) => { const found = KIND_KEYS.find((x) => x[1].has(key(name))); return found ? found[0] : 'none'; };

// n and tenths-of-a-percent of it on top, rounded up
const more = (n, tenths) => n + Math.ceil((n * tenths) / 1000);
const zeros = () => BOOSTED.map(() => 0);
const levelOf = (buffs, name) => Math.max(0, Math.floor(Number(buffs && buffs[name]) || 0));
// the same with hundredths of a percent
const moreFine = (n, hundredths) => n + Math.ceil((n * hundredths) / 10000);

// per stat, the percent (in tenths) that a list of skills like the above gives at these levels ({ skill: level })
function tenthsOf(list, levels) {
  const tenths = zeros();
  list.forEach(([name, per, stats]) => {
    const level = levelOf(levels, name);
    stats.forEach((k) => { tenths[k] += per * level; });
  });
  return tenths;
}

// base values with the base-stat skills at these levels ({ skill: level })
export function buffedBase(base, levels) {
  const tenths = tenthsOf(BASE_BUFFS, levels);
  return base.map((v, k) => more(v, tenths[k]));
}

// what one guild structure gives at its level, read from the words of its tooltip; null: nothing that counts here
// -> { flat: [5], pct: [5], enh: { name: percent }, caps: { name: limit } }
export function readStructure(text, level, enhNames) {
  const t = String(text).replace(/\s+/g, ' ');
  const out = { flat: zeros(), pct: zeros(), enh: {}, caps: {} };
  let found = false;
  const enhName = (words) => enhNames.find((n) => n.toLowerCase() === words.trim().toLowerCase());
  // "Increases the defense and armor of all guild members by +2 per level", "... by +0.1% per level"
  const stats = /Increases the ([A-Za-z ]+?) of all guild members by \+([\d.]+)(%?) per level/i.exec(t);
  if (stats) {
    stats[1].split(/ and |,/).forEach((word) => {
      const k = statOf(word);
      if (k === -1) return;
      if (stats[3]) out.pct[k] += Math.round(Number(stats[2]) * 10) * level; else out.flat[k] += Number(stats[2]) * level;
      found = true;
    });
  }
  let m;
  // Thieves Guild: the first two levels add to the enhancement, those above raise its limit
  if ((m = /Increases the (.+?) enhancement of all guild members by \+(\d+)% per level\.?\s*Level 3\+: Increases the maximum percentage \(above 100%\) of the .+? enhancement by \+(\d+)% per structure level above 2/i.exec(t))) {
    const name = enhName(m[1]);
    if (name) {
      out.enh[name] = Number(m[2]) * Math.min(level, 2);
      if (level > 2) out.caps[name] = 100 + Number(m[3]) * (level - 2);
      found = true;
    }
  } else if ((m = /Increases the maximum percentage \(above 100%\) of the (.+?) enhancement by \+(\d+)% per structure level/i.exec(t))) {
    const name = enhName(m[1]);
    if (name) { out.caps[name] = 100 + Number(m[2]) * level; found = true; }
  } else if ((m = /(?:Increases|Improves) the (.+?) enhancement (?:of all guild members )?by (\d+)% (?:per|for each) level/i.exec(t))) {
    const name = enhName(m[1]);
    if (name) { out.enh[name] = Number(m[2]) * level; found = true; }
  } else if ((m = /by (\d+) for each level \((.+?) Enhancement\)/i.exec(t))) { // Fury Shrine
    const name = enhName(m[2]);
    if (name) { out.enh[name] = Number(m[1]) * level; found = true; }
  }
  return found ? out : null;
}

// a relic's tooltip, one bonus to a line: "+5% Attack", "+100 Dodge" (stamina, gains and the like are left out)
export function readRelic(lines, enhNames) {
  const out = { pct: zeros(), enh: {} };
  lines.forEach((line) => {
    const m = /^\s*\+\s*([\d.,]+)\s*(%?)\s+(.+?)\s*$/.exec(line);
    if (!m) return;
    const value = Number(m[1].replace(/,/g, ''));
    const k = statOf(m[3]);
    if (m[2] && k !== -1) { out.pct[k] += Math.round(value * 10); return; }
    const name = enhNames.find((n) => n.toLowerCase() === m[3].toLowerCase());
    if (name) out.enh[name] = (out.enh[name] || 0) + value;
  });
  return out;
}

// a guild achievement's tooltip: { stat, tenths, done }, or null when it gives no percent of a stat here
export function readAchievement(text) {
  const t = String(text).replace(/\s+/g, ' ');
  const m = /Reward:\s*\+([\d.]+)%\s+([A-Za-z]+)\b/i.exec(t);
  const k = m ? statOf(m[2]) : -1;
  return k === -1 ? null : { stat: k, tenths: Math.round(Number(m[1]) * 10), done: /\(100(\.0+)?%\)/.test(t) };
}

// what the switches and the fight skills add. `on`: { base, structures, relics, achievements }; `have`: { base: [5], buffs: { skill: level },
// guild: { structures: [readStructure()...], relics: [readRelic()...], achievements: [readAchievement()...] } } (parts not
// read yet are left out). -> null when it adds nothing, else { add: [5], stages: [[tenths, 5] x 4], item: [craft, hell forge, in
// tenths], piece: { piece: tenths }, sets, allSet, close: [hundredths, 5] each, moves, gains: [[from, to, hundredths]], chi: hundredths,
// enh: {}, caps: {} }
export function makeBoost(on, have) {
  const add = zeros();
  // relics, structures, achievements: the order the game applies them in; then the fight skills, which need no switch
  const stages = [zeros(), zeros(), zeros(), tenthsOf(FIGHT_BUFFS, have.buffs)];
  const item = [0, 0];
  const piece = {};
  PIECE_BUFFS.forEach(([name, per, type]) => { const tenths = per * levelOf(have.buffs, name); if (tenths) piece[type] = (piece[type] || 0) + tenths; });
  ITEM_BUFFS.forEach(([name, per, part]) => { item[part] += per * levelOf(have.buffs, name); });
  const gear = { sets: zeros(), allSet: zeros(), close: zeros() };
  GEAR_BUFFS.forEach(([name, per, stats, needs]) => { stats.forEach((k) => { gear[needs][k] += per * levelOf(have.buffs, name); }); });
  const share = (per, name) => Math.min(10000, per * levelOf(have.buffs, name)); // of a stat, so never more than all of it
  const moves = [];
  MOVE_BUFFS.forEach(([name, per, stats, to]) => { const h = share(per, name); if (h) stats.forEach((from) => moves.push([from, to, h])); });
  const gains = GAIN_BUFFS.map(([name, per, from, to]) => [from, to, share(per, name)]).filter((x) => x[2]);
  const chi = share(HP_BUFF[1], HP_BUFF[0]);
  const enh = {};
  const caps = {};
  const addEnh = (list) => Object.keys(list).forEach((n) => { enh[n] = (enh[n] || 0) + list[n]; });
  if (on.base && have.base) buffedBase(have.base, have.buffs).forEach((v, k) => { add[k] += v; });
  const guild = have.guild;
  if (guild && on.relics) {
    guild.relics.forEach((r) => { r.pct.forEach((v, k) => { stages[0][k] += v; }); addEnh(r.enh); });
  }
  if (guild && on.structures) {
    guild.structures.forEach((s) => {
      s.flat.forEach((v, k) => { add[k] += v; });
      s.pct.forEach((v, k) => { stages[1][k] += v; });
      addEnh(s.enh);
      Object.keys(s.caps).forEach((n) => { caps[n] = Math.max(caps[n] || 100, s.caps[n]); });
    });
  }
  if (guild && on.achievements) {
    guild.achievements.forEach((a) => { if (a.done) stages[2][a.stat] += a.tenths; });
  }
  const sorted = (o) => Object.keys(o).sort().reduce((t, n) => { t[n] = o[n]; return t; }, {}); // so that two alike read alike
  const any = add.some(Boolean) || item.some(Boolean) || Object.keys(piece).length || moves.length || gains.length || chi || Object.values(gear).some((x) => x.some(Boolean)) || stages.some((s) => s.some(Boolean)) || Object.keys(enh).length || Object.keys(caps).length;
  return any ? { add, stages, item, piece: sorted(piece), sets: gear.sets, allSet: gear.allSet, close: gear.close, moves, gains, chi, enh: sorted(enh), caps: sorted(caps) } : null;
}

// an item as the item buffs make it. Its `up` is [what craft adds, what hell forge adds], each in the order of its stats; an item
// without it (at its base values) has only what the skill for its piece adds.
const OWN_STATS = 6; // attack to stamina: the Gain stats are left alone
export function boostItem(item, boost) {
  const per = boost && boost.item;
  const own = (boost && boost.piece && boost.piece[item.t]) || 0;
  const upgrades = item.up && per && (per[0] || per[1]);
  if (!own && !upgrades) return item;
  const s = item.s.map((v, k) => {
    const added = upgrades ? item.up.map((part, j) => Math.ceil(((part[k] || 0) * per[j]) / 1000)) : [0, 0];
    // of the item with its craft and hell forge, and what Epic Craft adds (not Epic Forge)
    const enchanted = own && k < OWN_STATS ? Math.ceil(((v + added[0]) * own) / 1000) : 0;
    return v + added[0] + added[1] + enchanted;
  });
  return Object.assign({}, item, { s });
}

// whether any skill here depends on the loadout as a whole
export const byLoadout = (boost) => !!boost && ['sets', 'allSet', 'close'].some((x) => boost[x] && boost[x].some(Boolean));
// the percent steps those take for stat k, in hundredths. `ctx`: { sets: how many complete sets, allSet: whether every item is part of
// one, close: whether the items' levels are close enough }
const gearSteps = (boost, k, ctx) => [
  ((boost.sets && boost.sets[k]) || 0) * (ctx.sets || 0),
  ctx.allSet ? (boost.allSet && boost.allSet[k]) || 0 : 0,
  ctx.close ? (boost.close && boost.close[k]) || 0 : 0,
];

// what the skills that only act in a fight make of the stats (the top of this file: steps 2 and 3). `part` rounds. Without rounding
// it is a straight sum of what each stat brings by itself, which is what gearWeights() counts on
function inFight(stats, boost, part) {
  const share = (from, hundredths) => part((stats[from] * hundredths) / 10000);
  const out = stats.slice();
  const taken = zeros();
  (boost.moves || []).forEach(([from, to, hundredths]) => {
    const moved = Math.min(Math.max(0, stats[from] - taken[from]), share(from, hundredths));
    taken[from] += moved;
    out[from] -= moved;
    out[to] += moved;
  });
  (boost.gains || []).forEach(([from, to, hundredths]) => { out[to] += share(from, hundredths); });
  if (boost.chi) out[HP_BUFF[3]] += part((out[HP_BUFF[2]] * boost.chi) / 10000);
  return out;
}
const hasFight = (boost) => !!((boost.moves && boost.moves.length) || (boost.gains && boost.gains.length) || boost.chi);

// a loadout's stats with it all on top (the stats after HP stay as they are)
export function boostStats(stats, boost, ctx = {}) {
  if (!boost) return stats.slice();
  const out = stats.map((v, k) => (k < BOOSTED.length ? boost.stages.reduce((n, s) => more(n, s[k]), gearSteps(boost, k, ctx).reduce(moreFine, v + boost.add[k])) : v));
  if (hasFight(boost)) inFight(out.slice(0, BOOSTED.length), boost, Math.ceil).forEach((v, k) => { out[k] = v; });
  return out;
}
// What one more point on the gear is worth to the search in each of the five stats, given their `importance`: the importance itself
// while no percents apply, else in thousandths of it. In a fight, part of one stat can count as another.
export function gearWeights(boost, importance, ctx = {}) {
  if (!boost || !(hasFight(boost) || byLoadout(boost) || boost.stages.some((s) => s.some(Boolean)))) return importance.slice();
  return importance.map((x, k) => {
    const point = zeros();
    point[k] = gearSteps(boost, k, ctx).reduce((n, s) => n * (1 + s / 10000), boost.stages.reduce((n, s) => n * (1 + s[k] / 1000), 1000));
    return Math.round(inFight(point, boost, (v) => v).reduce((t, v, j) => t + v * (importance[j] || 0), 0));
  });
}
