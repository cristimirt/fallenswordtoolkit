// ---------------------------------------------------------------- gear builder: the search
// Finds the best builds: one item for each of the nine slots. No page code in here (tools/test-gearsearch.mjs runs it in Node and
// checks it against trying every possible build).
//
// An item: { id, n: name, q: quality, t: slot, l: level, s: STATS, e: [[enhancement, percent], ...], set: set id or 0 }
// A set:   { n: name, s: STATS, e: [...] }  (what the complete set adds). Its pieces are all the items with its id.
// STATS:   [attack, defense, armor, damage, hp, stamina, stamina gain, xp gain, gold gain]
//
// A build is ranked by, in this order:
//   with "prefer sets":  slots filled by complete sets, then the number of complete sets
//   always:              filled slots, then the score, then the tie break
// mode 'stats':      score = weighted stats
// mode 'enhStats':   score = weighted chosen enhancements, each counted up to 100%; tie break = weighted stats
// mode 'enhOnly':    score = the same; tie break = the least percent of the chosen enhancements thrown away. A slot where nothing
//                    helps is left "free" (in the build's `free` list): any item can go there
//
// opts.boost (core/bonuses.js makeBoost, or nothing): what is added to the gear. Item buffs change single items (boostItem). What the guild gives of an enhancement leaves the
// gear that much less room under its limit (100%, unless a structure raises it), and the stats are weighed by what a point of gear is
// worth after the guild's percentages.
//
// Some skills depend on the loadout as a whole (how many complete sets, whether every item is part of a set, whether the levels are
// close), so that a point of gear is not worth the same in every build. The search then runs once for each such case (`h`), counting
// only builds that meet it, with the weights that hold then; a build that meets more than its case is only worth more, so the best of
// all the cases is the best there is. There can be thousands of cases (one for every stretch of levels), so a case whose upper limit is
// no better than what is found already is not searched, and what a search of a case found is kept: with more items left out, nothing in
// it can rank higher, and while that build has none of them it is still the best of its case.
//
// How: the slots are filled in order; the first empty slot gets either a single item or a whole set that starts there. For every
// combination of filled slots only the partial builds that could still become the best are kept: with "prefer sets" only those with
// the most set slots (and sets), and of those, the ones that no other one beats in every chosen enhancement and the tie break. The
// 100% cap is why more than one has to be kept. If there are ever too many to keep (MAX_FRONT), the least promising ones are
// dropped and the answer says that it may not be the best one (exact: false).

import { LEVEL_SPREAD, boostItem, boostStats, byLoadout, gearWeights } from './bonuses.js';

export const SLOTS = ['Helmet', 'Armor', 'Gloves', 'Boots', 'Weapon', 'Shield', 'Ring', 'Amulet', 'Rune'];
export const QUALITIES = ['Common', 'Rare', 'Unique', 'Legendary', 'Super Elite', 'Crystalline', 'Epic'];
export const STAT_NAMES = ['attack', 'defense', 'armor', 'damage'];
export const CAP = 100;
// the limit of an enhancement, with what raises it among the bonuses
export const capOf = (boost, name) => (boost && boost.caps[name]) || CAP;
export const MAX_FRONT = 600;

export const qualityIndex = (q) => QUALITIES.indexOf(String(q).replace(/\s*\(.*$/, '').trim());

// An item as it would be fully hell forged (five times) and perfectly crafted.
// Hell forge (checked against forged items in the game): to its stats, 50 points plus 5 for every 50 item levels, or a tenth of its
// stats when that is more, split evenly over the stats it has (attack, defense, armor, damage, HP, stamina; rounded up), and 10 added
// to every enhancement. Perfect craft: the most the official guide lists for each stat (item.c; 0 when it cannot be crafted); it
// does not change enhancements. Set bonuses get neither.
export const FORGE_ENH = 10;
export function forgeEach(item) {
  const has = [0, 1, 2, 3, 4, 5].filter((i) => item.s[i]);
  if (!has.length) return { has, each: 0 };
  const total = Math.max(50 + 5 * Math.floor(item.l / 50), has.reduce((t, i) => t + item.s[i], 0) / 10);
  return { has, each: Math.ceil(total / has.length - 1e-9) };
}
export function upgrade(item) {
  const { has, each } = forgeEach(item);
  const up = [item.s.map((v, i) => (item.c ? item.c[i] || 0 : 0)), item.s.map((v, i) => (has.includes(i) ? each : 0))]; // craft, hell forge
  const s = item.s.map((v, i) => v + up[0][i] + up[1][i]);
  return Object.assign({}, item, { s, up, e: item.e.map(([n, p]) => [n, p + FORGE_ENH]) });
}

// Made once from the collected data: items with their slot number, and every set with its pieces. A set can only be completed when it
// has at least two pieces and each is in a different slot.
export function prepareData(items, sets) {
  const list = [];
  const byId = new Map();
  const pieces = new Map();
  items.forEach((raw) => {
    const slot = SLOTS.indexOf(raw.t);
    if (slot === -1) return;
    const it = Object.assign({}, raw, { slot, quality: qualityIndex(raw.q) });
    list.push(it);
    byId.set(it.id, it);
    if (it.set) { if (!pieces.has(it.set)) pieces.set(it.set, []); pieces.get(it.set).push(it); }
  });
  const setMap = new Map();
  pieces.forEach((members, id) => {
    const info = sets[id];
    if (!info) return;
    const mask = members.reduce((m, it) => m | (1 << it.slot), 0);
    const usable = members.length >= 2 && new Set(members.map((it) => it.slot)).size === members.length;
    setMap.set(id, { id, n: info.n, s: info.s, e: info.e, members, mask, usable });
  });
  return { items: list, byId, sets: setMap };
}

const lowestBit = (m) => 31 - Math.clz32(m & -m);
const bits = (m) => { let n = 0; for (let x = m; x; x &= x - 1) n += 1; return n; };

// order: stat names from the most to the least important; the first gets weight 4, then 3, 2, 1
// ctx: what the build meets of what the skills take (core/bonuses.js boostStats)
function weightsOf(opts, ctx = {}) {
  const order = opts.statOrder && opts.statOrder.length ? opts.statOrder : STAT_NAMES;
  const stat = [0, 0, 0, 0, 0]; // HP is not ranked: it only counts where a skill turns it into one that is
  order.forEach((name, i) => { const k = STAT_NAMES.indexOf(name); if (k !== -1) stat[k] = Math.max(0, STAT_NAMES.length - i); });
  const mode = opts.mode || 'stats';
  const names = mode === 'stats' ? [] : (opts.enhOrder || []).slice();
  const enh = names.map((n, i) => names.length - i);
  const boost = opts.boost || null;
  const weights = gearWeights(boost, stat, ctx);
  // where the weights differ between builds, what is added to the gear counts in the score too, so that the builds compare fairly
  const offset = byLoadout(boost) ? weights.reduce((t, v, k) => t + v * boost.add[k], 0) : 0;
  // how much of each chosen enhancement the gear can still add before it reaches its limit
  const room = names.map((n) => Math.max(0, capOf(boost, n) - ((boost && boost.enh[n]) || 0)));
  return { mode, stat: weights, offset, need: ctx.sets || 0, names, enh, room, boost };
}

// what a build meets: how many complete sets it has, and whether every item is in a set / of about the same level (a free slot, where
// any item will do, promises neither)
function contextOf(worn, sets, free) {
  const sure = worn.length > 0 && !(free && free.length);
  const levels = worn.map((it) => it.l);
  return { sets: sets.length, allSet: sure && worn.every((it) => it.set), close: sure && Math.max(...levels) - Math.min(...levels) <= LEVEL_SPREAD };
}

const statScore = (s, w) => s[0] * w.stat[0] + s[1] * w.stat[1] + s[2] * w.stat[2] + s[3] * w.stat[3] + s[4] * w.stat[4];
const enhScore = (vec, w) => { let t = 0; for (let i = 0; i < vec.length; i += 1) t += Math.min(w.room[i], vec[i]) * w.enh[i]; return t; };

// what a single item, or a whole set with its bonus, brings
function optionOf(list, bonus, w) {
  const vec = new Array(w.names.length).fill(0);
  let stats = 0;
  let raw = 0;
  const add = (o) => {
    stats += statScore(o.s, w);
    for (let i = 0; i < o.e.length; i += 1) {
      const k = w.names.indexOf(o.e[i][0]);
      if (k !== -1) { vec[k] += o.e[i][1]; raw += o.e[i][1]; }
    }
  };
  let mask = 0;
  list.forEach((it) => { add(boostItem(it, w.boost)); mask |= 1 << it.slot; });
  if (bonus) add(bonus);
  // the tie break, always "more is better": the weighted stats, or less of the chosen enhancements in total (so less thrown away)
  const tie = w.mode === 'enhOnly' ? -raw : w.mode === 'enhStats' ? stats : 0;
  return {
    items: list, mask, vec: vec.map((v, k) => Math.min(w.room[k], v)), tie,
    value: w.mode === 'stats' ? stats : 0,
    setSlots: bonus ? list.length : 0, setCount: bonus ? 1 : 0,
  };
}

// a is at least as good as b whatever is added to both later; need: how many complete sets the case asks for
function covers(a, b, need) {
  if (need && Math.min(need, a.setCount) < Math.min(need, b.setCount)) return false;
  if (a.value < b.value || a.tie < b.tie) return false;
  for (let i = 0; i < a.vec.length; i += 1) if (a.vec[i] < b.vec[i]) return false;
  return true;
}
// how promising: used for the order, and to choose which to drop when there are too many
const promise = (o, w) => (w.mode === 'stats' ? o.value : enhScore(o.vec, w) * 1e10 + o.tie);

// the options that no other one covers
function pareto(options, w) {
  if (options.length < 2) return options;
  if (!w.names.length && !w.need) {
    let best = options[0];
    for (let i = 1; i < options.length; i += 1) if (options[i].value > best.value) best = options[i];
    return [best];
  }
  // sorted so that whatever covers an option comes before it
  const sum = (o) => o.vec.reduce((t, v) => t + v, 0);
  const sets = (o) => (w.need ? Math.min(w.need, o.setCount) : 0);
  const sorted = options.map((o) => [o, sum(o)]).sort((a, b) => sets(b[0]) - sets(a[0]) || b[1] - a[1] || b[0].value - a[0].value || b[0].tie - a[0].tie).map((p) => p[0]);
  const kept = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const o = sorted[i];
    let beaten = false;
    for (let j = 0; j < kept.length; j += 1) if (covers(kept[j], o, w.need)) { beaten = true; break; }
    if (!beaten) kept.push(o);
  }
  return kept;
}

const setOrder = (a, b, preferSets) => (preferSets ? a.setSlots - b.setSlots || a.setCount - b.setCount : 0);

// for every group R of still empty slots: the most that `value` can add up to on them
function mostOn(singles, setsByFirst, value) {
  const most = new Float64Array(1 << SLOTS.length);
  for (let r = 1; r < most.length; r += 1) {
    const slot = lowestBit(r);
    let best = most[r & (r - 1)];
    const lists = [singles[slot], setsByFirst[slot]];
    for (let j = 0; j < 2; j += 1) {
      for (let i = 0; i < lists[j].length; i += 1) {
        const o = lists[j][i];
        if ((o.mask & r) === o.mask) { const v = value(o) + most[r ^ o.mask]; if (v > best) best = v; }
      }
    }
    most[r] = best;
  }
  return most;
}

// the most `value` can add up to over all the slots in a build with at least `need` complete sets; -Infinity when there is none
function mostWithSets(singles, setsByFirst, value, need) {
  const wide = need + 1;
  const most = new Float64Array(wide << SLOTS.length).fill(-Infinity);
  most[0] = 0;
  // of those over the same slots (which all hold as many sets), only the most counts
  const lists = singles.map((list, slot) => {
    const byMask = new Map();
    [list, setsByFirst[slot]].forEach((options) => options.forEach((o) => {
      const v = value(o);
      const known = byMask.get(o.mask * 2 + o.setCount);
      if (!known) byMask.set(o.mask * 2 + o.setCount, [o.mask, o.setCount, v]);
      else if (v > known[2]) known[2] = v;
    }));
    return Array.from(byMask.values());
  });
  for (let r = 1; r < 1 << SLOTS.length; r += 1) {
    const slot = lowestBit(r);
    for (let k = 0; k < wide; k += 1) most[r * wide + k] = most[(r & (r - 1)) * wide + k];
    const list = lists[slot];
    for (let i = 0; i < list.length; i += 1) {
      const mask = list[i][0];
      if ((mask & r) !== mask) continue;
      const sets = list[i][1];
      const v = list[i][2];
      for (let k = 0; k < wide; k += 1) {
        const sum = v + most[(r ^ mask) * wide + (k > sets ? k - sets : 0)];
        if (sum > most[r * wide + k]) most[r * wide + k] = sum;
      }
    }
  }
  return most[most.length - 1];
}
// more than any score or tie break, so that what is multiplied by it ranks above them
const ABOVE = 1e11;

// Can a partial build still reach `goal` (the rank of a build that is known to exist)? Answers from limits that are never too low,
// so no build that could win is dropped.
function makeCheck(singles, setsByFirst, w, preferSets, goal) {
  const full = (1 << SLOTS.length) - 1;
  const filled = mostOn(singles, setsByFirst, (o) => (o.items.length || (o.free ? 1 : 0)));
  if (goal[0] < filled[full]) return null;
  const setKey = preferSets ? mostOn(singles, setsByFirst, (o) => o.setSlots * 100 + o.setCount) : null;
  const goalKey = goal[1] * 100 + goal[2];
  // For every choice of chosen enhancements S: those outside S can at most reach the cap, those in S can at most get what they have
  // plus the most that they can get together on the empty slots. The lowest of these limits holds.
  const k = w.names.length;
  const choices = [];
  for (let pick = 1; pick < (1 << k); pick += 1) {
    const inside = [];
    let capped = 0;
    for (let j = 0; j < k; j += 1) { if (pick & (1 << j)) inside.push(j); else capped += w.room[j] * w.enh[j]; }
    const most = mostOn(singles, setsByFirst, (o) => inside.reduce((t, j) => t + o.vec[j] * w.enh[j], 0));
    choices.push({ inside, capped, most });
  }
  const mostTie = w.mode === 'enhStats' ? mostOn(singles, setsByFirst, (o) => o.tie) : null;
  const allCapped = w.enh.reduce((t, v, j) => t + v * w.room[j], 0);
  return (x, mask) => {
    const rest = full & ~mask;
    if (x.filled + filled[rest] < goal[0]) return false;
    if (setKey) {
      const key = x.setSlots * 100 + x.setCount + setKey[rest];
      if (key !== goalKey) return key > goalKey;
    }
    let limit = allCapped;
    for (let c = 0; c < choices.length; c += 1) {
      const ch = choices[c];
      let v = ch.capped + ch.most[rest];
      for (let i = 0; i < ch.inside.length; i += 1) v += x.vec[ch.inside[i]] * w.enh[ch.inside[i]];
      if (v < limit) limit = v;
    }
    if (limit !== goal[3]) return limit > goal[3];
    // as good at best: then the tie break decides. What is thrown away can only grow.
    let tie = x.tie;
    if (mostTie) tie += mostTie[rest];
    else for (let j = 0; j < k; j += 1) tie += x.vec[j];
    return tie >= goal[4];
  };
}

// the best single build from these single items (per slot) and set options
function solve(singles, setsByFirst, w, preferSets, stats, width, check) {
  const full = (1 << SLOTS.length) - 1;
  // states[mask]: partial builds where exactly the slots of mask are decided (filled, or left empty when nothing fits)
  const pending = Array.from({ length: full + 1 }, () => []);
  // how many complete sets can still come on the empty slots
  const setsLeft = w.need ? mostOn(singles, setsByFirst, (o) => o.setCount) : null;
  pending[0].push({ vec: new Array(w.names.length).fill(0), tie: 0, value: 0, setSlots: 0, setCount: 0, filled: 0, option: null, prev: null });
  let exact = true;
  const front = (list) => {
    let best = list[0];
    for (let i = 1; i < list.length; i += 1) {
      if ((list[i].filled - best.filled || setOrder(list[i], best, preferSets)) > 0) best = list[i];
    }
    let top = list.filter((x) => x.filled === best.filled && !setOrder(x, best, preferSets));
    if (width && top.length > width * 4) top = top.slice().sort((a, b) => promise(b, w) - promise(a, w)).slice(0, width * 4);
    top = pareto(top, w);
    const most = width || MAX_FRONT;
    if (top.length > most) {
      if (!width) exact = false;
      top = top.slice().sort((a, b) => promise(b, w) - promise(a, w)).slice(0, most);
    }
    return top;
  };
  for (let mask = 0; mask < full; mask += 1) {
    if (!pending[mask].length) continue;
    const states = front(pending[mask]);
    pending[mask] = null;
    if (stats) stats.states += states.length;
    const slot = lowestBit(~mask);
    const moves = singles[slot].concat(setsByFirst[slot].filter((o) => !(o.mask & mask)));
    if (!singles[slot].length) moves.push({ items: [], mask: 1 << slot, vec: new Array(w.names.length).fill(0), tie: 0, value: 0, setSlots: 0, setCount: 0, empty: true });
    for (let m = 0; m < moves.length; m += 1) {
      const o = moves[m];
      const target = pending[mask | o.mask];
      for (let i = 0; i < states.length; i += 1) {
        const p = states[i];
        const vec = new Array(p.vec.length);
        for (let k = 0; k < vec.length; k += 1) vec[k] = Math.min(w.room[k], p.vec[k] + o.vec[k]);
        const next = {
          vec, tie: p.tie + o.tie, value: p.value + o.value, setSlots: p.setSlots + o.setSlots, setCount: p.setCount + o.setCount,
          filled: p.filled + (o.empty ? 0 : bits(o.mask)), option: o, prev: p,
        };
        if (setsLeft && next.setCount + setsLeft[full & ~(mask | o.mask)] < w.need) continue;
        if (check && !check(next, mask | o.mask)) continue;
        target.push(next);
        // keep the lists short while they grow
        if (target.length > 4000) { const t = front(target); target.length = 0; Array.prototype.push.apply(target, t); }
      }
    }
  }
  if (!pending[full].length) return null;
  // in 'enhOnly' the tie of a partial build is minus its percent in total; of a finished one, adding what counts gives minus what
  // is thrown away
  const tieOf = (x) => (w.mode === 'enhOnly' ? x.tie + x.vec.reduce((t, v) => t + v, 0) : x.tie);
  const rank = (a, b) => a.filled - b.filled || setOrder(a, b, preferSets) || (w.mode === 'stats' ? a.value - b.value : enhScore(a.vec, w) - enhScore(b.vec, w)) || tieOf(a) - tieOf(b);
  let best = null;
  front(pending[full]).forEach((x) => { if (x.setCount >= w.need && (!best || rank(x, best) > 0)) best = x; });
  if (!best) return null;
  const items = new Array(SLOTS.length).fill(null);
  const asSets = new Set(); // the sets taken whole
  const freeSlots = [];
  for (let x = best; x && x.option; x = x.prev) {
    x.option.items.forEach((it) => { items[it.slot] = it; });
    if (x.option.free) freeSlots.push(lowestBit(x.option.mask));
    if (x.option.setCount) asSets.add(x.option.items[0].set);
  }
  // how the search ranked it, in the same form as evaluate() does
  const score = w.mode === 'stats' ? best.value : enhScore(best.vec, w);
  const rankList = [best.filled, preferSets ? best.setSlots : 0, preferSets ? best.setCount : 0, score, w.mode === 'stats' ? 0 : tieOf(best)];
  return { items, free: freeSlots.sort((a, b) => a - b), asSets, exact, rank: rankList };
}

// everything about a build, from its items alone (free: the slots where any item will do)
export function evaluate(data, items, opts, free) {
  const worn = items.filter(Boolean);
  const have = new Set(worn.map((it) => it.id));
  const sets = [];
  new Set(worn.map((it) => it.set).filter(Boolean)).forEach((id) => {
    const set = data.sets.get(id);
    if (set && set.usable && set.members.every((it) => have.has(it.id))) sets.push(set);
  });
  const gear = new Array(9).fill(0);
  const gearEnh = {};
  worn.map((it) => boostItem(it, opts.boost)).concat(sets).forEach((o) => {
    o.s.forEach((v, i) => { gear[i] += v; });
    o.e.forEach(([name, pct]) => { gearEnh[name] = (gearEnh[name] || 0) + pct; });
  });
  const ctx = contextOf(worn, sets, free);
  const w = weightsOf(opts, ctx);
  // the totals have the bonuses in them; the ranking below is worked out from the gear's own numbers, as the search does it
  const guild = (w.boost && w.boost.enh) || {};
  const enh = Object.assign({}, guild);
  Object.keys(gearEnh).forEach((n) => { enh[n] = (enh[n] || 0) + gearEnh[n]; });
  // what the gear adds of an enhancement, up to its limit, and what of the gear's goes over it
  const useful = (n) => Math.min(Math.max(0, capOf(w.boost, n) - (guild[n] || 0)), gearEnh[n] || 0);
  const waste = {};
  Object.keys(gearEnh).forEach((n) => { if (gearEnh[n] > useful(n)) waste[n] = gearEnh[n] - useful(n); });
  const chosen = w.names.map((name) => ({ name, total: enh[name] || 0, counted: Math.min(capOf(w.boost, name), enh[name] || 0), wasted: waste[name] || 0 }));
  const weighted = statScore(gear, w) + w.offset;
  const score = w.mode === 'stats' ? weighted : w.names.reduce((t, n, i) => t + useful(n) * w.enh[i], 0);
  const tie = w.mode === 'enhStats' ? weighted : w.mode === 'enhOnly' ? -chosen.reduce((t, c) => t + c.wasted, 0) : 0;
  const setSlots = sets.reduce((t, s) => t + s.members.length, 0);
  const key = [opts.preferSets ? setSlots : 0, opts.preferSets ? sets.length : 0];
  const filled = worn.length + (free ? free.length : 0);
  return {
    items, sets: sets.map((s) => ({ id: s.id, n: s.n, pieces: s.members.length })), stats: boostStats(gear, w.boost, ctx), enh, chosen, weighted, score, tie,
    waste, caps: (w.boost && w.boost.caps) || {},
    setSlots, free: free || [], filled, rank: [filled].concat(key, [score, tie]),
  };
}

export const compareRank = (a, b) => { for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

// the items that may be used
export function allowedItems(data, opts) {
  const min = opts.minLevel || 0;
  const max = opts.maxLevel || Infinity;
  const q = opts.qualities && opts.qualities.length ? new Set(opts.qualities) : null; // numbers: places in QUALITIES
  const available = opts.available || null; // Set of item ids (the guild's gear), or null for every item in the game
  const noItem = opts.excludedItems || new Set();
  const noSet = opts.excludedSets || new Set();
  return data.items.filter((it) => it.l >= min && it.l <= max && (!q || q.has(it.quality)) && (!available || available.has(it.id))
    && !noItem.has(it.id) && !(it.set && noSet.has(it.set)));
}

// Two builds of a list must be clearly different: with "prefer sets" they use other sets (when either uses any), otherwise at least
// two of their items differ (in 'enhOnly': two of the items that have a chosen enhancement). Returns null when different enough, or the ways out: each a group of item ids; a build that is
// different enough from `have` is missing all the items of at least one of these groups.
function tooClose(found, have, data, preferSets, w) {
  if (preferSets && (found.sets.length || have.sets.length)) {
    const key = (b) => b.sets.map((s) => s.id).sort((a, b2) => a - b2).join(',');
    if (key(found) !== key(have)) return null;
    // another set combination is missing one of these sets (it cannot just have more: that build would have ranked higher)
    const ids = [];
    have.sets.forEach((s) => data.sets.get(s.id).members.forEach((it) => ids.push([it.id])));
    return ids;
  }
  const mine = new Set(found.items.filter(Boolean).map((it) => it.id));
  const counts = (it) => w.mode !== 'enhOnly' || it.e.some((e) => w.names.indexOf(e[0]) !== -1);
  const theirs = have.items.filter((it) => it && counts(it)).map((it) => it.id);
  const need = Math.min(2, theirs.length);
  if (need && theirs.filter((id) => !mine.has(id)).length >= need) return null;
  if (need === 1) return [[theirs[0]]];
  const pairs = [];
  for (let i = 0; i < theirs.length; i += 1) for (let j = i + 1; j < theirs.length; j += 1) pairs.push([theirs[i], theirs[j]]);
  return pairs;
}

// opts: minLevel, maxLevel, qualities, available, excludedItems, excludedSets, preferSets, mode, statOrder, enhOrder, boost, count,
//       timeLimit (ms, for the builds after the first one)
// -> { builds: [...], exact, solves, ms }
export function findBuilds(data, opts) {
  const started = Date.now();
  const w = weightsOf(opts);
  const preferSets = !!opts.preferSets;
  const count = opts.count || 5;
  const timeLimit = opts.timeLimit || 8000;
  const usable = allowedItems(data, opts);
  const allowed = new Set(usable.map((it) => it.id));
  const hasUseless = SLOTS.map((name, slot) => usable.some((it) => it.slot === slot && !it.e.some((e) => w.names.indexOf(e[0]) !== -1)));
  const stats = { states: 0 };
  let solves = 0;
  let exact = true;
  let outOfTime = false;

  // the cases to search (see the top of this file). In 'enhOnly' the stats do not rank, so there is only the one.
  const boost = opts.boost;
  const varies = w.mode !== 'enhOnly' && byLoadout(boost);
  const has = (part) => varies && boost[part] && boost[part].some(Boolean);
  const mostSets = has('sets') ? Math.min(SLOTS.length >> 1, Array.from(data.sets.values()).filter((set) => set.usable && set.members.every((it) => allowed.has(it.id))).length) : 0;
  // the stretches of LEVEL_SPREAD levels that hold different items, each only when no other one holds all of its items
  const stretches = [null];
  if (has('close')) {
    const levels = Array.from(new Set(usable.map((it) => it.l))).sort((a, b) => a - b);
    let end = -1;
    levels.forEach((from) => {
      const to = levels.filter((l) => l <= from + LEVEL_SPREAD).pop();
      if (to > end) { stretches.push(from); end = to; }
    });
  }
  const cases = [];
  for (let sets = 0; sets <= mostSets; sets += 1) {
    (has('allSet') ? [false, true] : [false]).forEach((allSet) => {
      stretches.forEach((from) => cases.push({ ctx: { sets, allSet, close: from !== null }, from }));
    });
  }
  const meets = (it, c) => (!c.ctx.allSet || it.set) && (c.from === null || (it.l >= c.from && it.l <= c.from + LEVEL_SPREAD));
  // the items and whole sets weighed as in a case: the same for all the stretches of levels, so made once for each of the rest
  const weighed = new Map();
  const weighedFor = (ctx) => {
    const name = [ctx.sets, ctx.allSet, ctx.close].join();
    let made = weighed.get(name);
    if (!made) {
      const cw = varies ? weightsOf(opts, ctx) : w;
      const singles = usable.map((it) => Object.assign(optionOf([it], null, cw), { slot: it.slot }));
      const whole = [];
      data.sets.forEach((set) => {
        if (set.usable && set.members.every((it) => allowed.has(it.id))) whole.push(optionOf(set.members, set, cw));
      });
      made = { w: cw, singles, sets: whole };
      weighed.set(name, made);
    }
    return made;
  };
  // the ones a case may use
  const optionsOf = (c) => {
    if (!c.singles) {
      const made = weighedFor(c.ctx);
      c.w = made.w;
      c.singles = made.singles.filter((o) => meets(o.items[0], c));
      c.sets = made.sets.filter((o) => o.items.every((it) => meets(it, c)));
    }
    return c;
  };
  // the lists solve() takes, without the items of `banned` and with the sets of `whole` only whole
  const listsOf = (c, banned, whole) => {
    const free = (o) => !banned.size || o.items.every((it) => !banned.has(it.id));
    const singles = SLOTS.map((name, slot) => {
      let list = c.singles.filter((o) => o.slot === slot && free(o) && !whole.has(o.items[0].set));
      if (w.mode === 'enhOnly') {
        // all the items that add nothing are the same thing here: a free slot (which stays when the search leaves some of them out)
        list = list.filter((o) => o.tie !== 0);
        if (hasUseless[slot]) list.push({ items: [], mask: 1 << slot, vec: new Array(w.names.length).fill(0), tie: 0, value: 0, setSlots: 0, setCount: 0, free: true });
      }
      return pareto(list, c.w);
    });
    const byMask = new Map();
    c.sets.forEach((o) => { if (free(o)) { if (!byMask.has(o.mask)) byMask.set(o.mask, []); byMask.get(o.mask).push(o); } });
    const setsByFirst = SLOTS.map(() => []);
    byMask.forEach((list, mask) => {
      // sets over the same slots: all are alike in set slots and count, so only those not covered by another matter
      pareto(list, c.w).forEach((o) => setsByFirst[lowestBit(mask)].push(o));
    });
    return { singles, setsByFirst };
  };
  // a rank no build of the case can beat, or null when it has no build
  const limitOf = (c) => {
    optionsOf(c);
    const singles = SLOTS.map(() => []);
    c.singles.forEach((o) => singles[o.slot].push(o));
    const setsByFirst = SLOTS.map(() => []);
    c.sets.forEach((o) => setsByFirst[lowestBit(o.mask)].push(o));
    const need = c.ctx.sets || 0;
    const most = (value) => mostWithSets(singles, setsByFirst, value, need);
    const pieces = (o) => o.items.length;
    const filled = most(pieces);
    if (filled === -Infinity) return null;
    // [set slots and sets, the most of `value` among the builds that have those]
    const ranked = (value) => {
      if (!preferSets) return [0, most(value)];
      const sum = most((o) => (o.setSlots * 100 + o.setCount) * ABOVE + value(o));
      const key = Math.floor(sum / ABOVE + .5);
      return [key, sum - key * ABOVE];
    };
    let key;
    let score;
    let tie = 0;
    if (w.mode === 'stats') {
      const found = ranked((o) => o.value);
      key = found[0];
      score = found[1] + c.w.offset;
    } else {
      const allCapped = c.w.enh.reduce((t, v, j) => t + v * c.w.room[j], 0);
      const found = ranked((o) => enhScore(o.vec, c.w));
      key = found[0];
      score = Math.min(allCapped, found[1]);
      if (w.mode === 'enhStats') {
        // the most stats of a build that has that much of the enhancements: whatever a point of them is made to count in stats
        // (`worth`), such a build cannot have more stats than the most of both together, less what that much alone counts
        const enhOf = (o) => o.vec.reduce((t, v, j) => t + v * c.w.enh[j], 0);
        tie = Infinity;
        [0, 3000, 30000].forEach((worth) => { tie = Math.min(tie, ranked((o) => o.tie + worth * enhOf(o))[1] - worth * score); });
        tie += c.w.offset;
      }
    }
    return [filled, Math.floor(key / 100), key % 100, score, tie];
  };
  let order = cases;
  if (cases.length > 1) {
    cases.forEach((c) => { c.limit = limitOf(c); });
    order = cases.filter((c) => c.limit).sort((a, b) => compareRank(b.limit, a.limit));
  }

  // the best the search can find in a case without the items of `banned`; the pieces of the sets in `whole` are only taken as the
  // whole set
  const attempt = (c, banned, whole) => {
    solves += 1;
    const { singles, setsByFirst } = listsOf(optionsOf(c), banned, whole);
    // with chosen enhancements, many partial builds have to be kept. So first find a good build quickly (keeping only a few), and
    // then drop everything that cannot reach it
    let check = null;
    if (w.names.length) {
      const quick = solve(singles, setsByFirst, c.w, preferSets, stats, 12);
      if (quick) check = makeCheck(singles, setsByFirst, c.w, preferSets, quick.rank);
    }
    const found = solve(singles, setsByFirst, c.w, preferSets, stats, 0, check);
    if (!found || (!found.items.some(Boolean) && !found.free.length)) return null;
    if (!found.exact) exact = false;
    // as evaluate() counts it: with what is added to the gear, where the cases differ
    if (w.mode === 'stats') found.rank[3] += c.w.offset;
    if (w.mode === 'enhStats') found.rank[4] += c.w.offset;
    return { banned, whole, found, build: evaluate(data, found.items, opts, found.free) };
  };

  // the best build of a case without the items of `banned`. Items picked one by one can make up a set, whose bonus then comes with
  // them. In 'enhOnly' that can throw more away than the search counted on, so the build may not be the best after all: then look
  // both at having that set whole and at leaving out each of its pieces.
  const bestIn = (c, banned) => {
    const open = [];
    const first = attempt(c, banned, new Set());
    if (first) open.push(first);
    // no build of the case without these items ranks higher in the search than this
    const bound = first && first.found.rank.slice();
    let fallback = null;
    for (let splits = 0; open.length; splits += 1) {
      let at = 0;
      for (let i = 1; i < open.length; i += 1) if (compareRank(open[i].found.rank, open[at].found.rank) > 0) at = i;
      const node = open.splice(at, 1)[0];
      if (compareRank(node.build.rank, node.found.rank) >= 0) return { banned, bound, build: node.build };
      if (!fallback || compareRank(node.build.rank, fallback.rank) > 0) fallback = node.build;
      const extra = node.build.sets.find((set) => !node.found.asSets.has(set.id));
      if (!extra || splits >= 60) { exact = false; break; }
      const children = data.sets.get(extra.id).members.map((it) => attempt(c, new Set(node.banned).add(it.id), node.whole));
      children.push(attempt(c, node.banned, new Set(node.whole).add(extra.id)));
      children.forEach((child) => { if (child) open.push(child); });
    }
    return { banned, bound, build: fallback };
  };
  const within = (some, all) => { for (const id of some) if (!all.has(id)) return false; return true; };
  const best = (banned) => {
    let top = null;
    const take = (build) => { if (build && (!top || compareRank(build.rank, top.rank) > 0)) top = build; };
    for (let i = 0; i < order.length; i += 1) {
      const c = order[i];
      // without banned items a case can only do worse than its limit, and those after it have lower ones
      if (top && compareRank(c.limit, top.rank) <= 0) break;
      // what searching it gave with some of these items left out
      let known = null;
      let beaten = false;
      const earlier = c.earlier || (c.earlier = []);
      for (let j = 0; j < earlier.length && !known && !beaten; j += 1) {
        const e = earlier[j];
        if (!within(e.banned, banned)) continue;
        if (!e.bound || (top && compareRank(e.bound, top.rank) <= 0)) beaten = true;
        else if (e.build && !e.build.items.some((it) => it && banned.has(it.id))) known = e.build;
      }
      if (beaten) continue;
      if (!known) {
        const result = bestIn(c, banned);
        earlier.push(result);
        known = result.build;
      }
      take(known);
    }
    return top;
  };

  // best first: take the best build not yet looked at; when it is too much like one already in the list, look for the best builds
  // without what the two share
  const builds = [];
  const seen = new Set(['']);
  const queue = [];
  const first = best(new Set());
  if (first) queue.push({ banned: new Set(), build: first });
  const toFill = first ? first.filled : 0;
  while (queue.length && builds.length < count) {
    let at = 0;
    for (let i = 1; i < queue.length; i += 1) if (compareRank(queue[i].build.rank, queue[at].build.rank) > 0) at = i;
    const node = queue.splice(at, 1)[0];
    let ways = null;
    for (let i = 0; i < builds.length && !ways; i += 1) ways = tooClose(node.build, builds[i], data, preferSets, w);
    if (!ways) {
      builds.push(node.build);
      // the same ban list again now finds this very build, which is now too close to itself: so its ways out are looked at next
      queue.push(node);
      continue;
    }
    for (let i = 0; i < ways.length; i += 1) {
      if (builds.length && Date.now() - started > timeLimit) { outOfTime = true; break; }
      const banned = new Set(node.banned);
      ways[i].forEach((id) => banned.add(id));
      const key = Array.from(banned).sort((a, b) => a - b).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const build = best(banned);
      // a slot that something can go in is never left empty to make a build different
      if (build && build.filled === toFill) queue.push({ banned, build });
    }
  }
  // out of time: not every way to a different build was looked at, so the list after the first may not be the best one
  return { builds, exact: exact && !outOfTime, solves, states: stats.states, ms: Date.now() - started, timedOut: outOfTime };
}
