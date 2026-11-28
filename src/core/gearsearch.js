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
// How: the slots are filled in order; the first empty slot gets either a single item or a whole set that starts there. For every
// combination of filled slots only the partial builds that could still become the best are kept: with "prefer sets" only those with
// the most set slots (and sets), and of those, the ones that no other one beats in every chosen enhancement and the tie break. The
// 100% cap is why more than one has to be kept. If there are ever too many to keep (MAX_FRONT), the least promising ones are
// dropped and the answer says that it may not be the best one (exact: false).

export const SLOTS = ['Helmet', 'Armor', 'Gloves', 'Boots', 'Weapon', 'Shield', 'Ring', 'Amulet', 'Rune'];
export const QUALITIES = ['Common', 'Rare', 'Unique', 'Legendary', 'Super Elite', 'Crystalline', 'Epic'];
export const STAT_NAMES = ['attack', 'defense', 'armor', 'damage'];
export const CAP = 100;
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
  const s = item.s.map((v, i) => v + (has.includes(i) ? each : 0) + (item.c ? item.c[i] || 0 : 0));
  return Object.assign({}, item, { s, e: item.e.map(([n, p]) => [n, p + FORGE_ENH]) });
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
function weightsOf(opts) {
  const order = opts.statOrder && opts.statOrder.length ? opts.statOrder : STAT_NAMES;
  const stat = [0, 0, 0, 0];
  order.forEach((name, i) => { const k = STAT_NAMES.indexOf(name); if (k !== -1) stat[k] = Math.max(0, STAT_NAMES.length - i); });
  const mode = opts.mode || 'stats';
  const names = mode === 'stats' ? [] : (opts.enhOrder || []).slice();
  const enh = names.map((n, i) => names.length - i);
  return { mode, stat, names, enh };
}

const statScore = (s, w) => s[0] * w.stat[0] + s[1] * w.stat[1] + s[2] * w.stat[2] + s[3] * w.stat[3];
const enhScore = (vec, w) => { let t = 0; for (let i = 0; i < vec.length; i += 1) t += Math.min(CAP, vec[i]) * w.enh[i]; return t; };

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
  list.forEach((it) => { add(it); mask |= 1 << it.slot; });
  if (bonus) add(bonus);
  // the tie break, always "more is better": the weighted stats, or less of the chosen enhancements in total (so less thrown away)
  const tie = w.mode === 'enhOnly' ? -raw : w.mode === 'enhStats' ? stats : 0;
  return {
    items: list, mask, vec: vec.map((v) => Math.min(CAP, v)), tie,
    value: w.mode === 'stats' ? stats : 0,
    setSlots: bonus ? list.length : 0, setCount: bonus ? 1 : 0,
  };
}

// a is at least as good as b whatever is added to both later
function covers(a, b) {
  if (a.value < b.value || a.tie < b.tie) return false;
  for (let i = 0; i < a.vec.length; i += 1) if (a.vec[i] < b.vec[i]) return false;
  return true;
}
// how promising: used for the order, and to choose which to drop when there are too many
const promise = (o, w) => (w.mode === 'stats' ? o.value : enhScore(o.vec, w) * 1e7 + o.tie);

// the options that no other one covers
function pareto(options, w) {
  if (options.length < 2) return options;
  if (!w.names.length) {
    let best = options[0];
    for (let i = 1; i < options.length; i += 1) if (options[i].value > best.value) best = options[i];
    return [best];
  }
  // sorted so that whatever covers an option comes before it
  const sum = (o) => o.vec.reduce((t, v) => t + v, 0);
  const sorted = options.map((o) => [o, sum(o)]).sort((a, b) => b[1] - a[1] || b[0].tie - a[0].tie).map((p) => p[0]);
  const kept = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const o = sorted[i];
    let beaten = false;
    for (let j = 0; j < kept.length; j += 1) if (covers(kept[j], o)) { beaten = true; break; }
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
    for (let j = 0; j < k; j += 1) { if (pick & (1 << j)) inside.push(j); else capped += CAP * w.enh[j]; }
    const most = mostOn(singles, setsByFirst, (o) => inside.reduce((t, j) => t + o.vec[j] * w.enh[j], 0));
    choices.push({ inside, capped, most });
  }
  const mostTie = w.mode === 'enhStats' ? mostOn(singles, setsByFirst, (o) => o.tie) : null;
  const allCapped = w.enh.reduce((t, v) => t + v * CAP, 0);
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
        for (let k = 0; k < vec.length; k += 1) vec[k] = Math.min(CAP, p.vec[k] + o.vec[k]);
        const next = {
          vec, tie: p.tie + o.tie, value: p.value + o.value, setSlots: p.setSlots + o.setSlots, setCount: p.setCount + o.setCount,
          filled: p.filled + (o.empty ? 0 : bits(o.mask)), option: o, prev: p,
        };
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
  front(pending[full]).forEach((x) => { if (!best || rank(x, best) > 0) best = x; });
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
  const w = weightsOf(opts);
  const worn = items.filter(Boolean);
  const have = new Set(worn.map((it) => it.id));
  const sets = [];
  new Set(worn.map((it) => it.set).filter(Boolean)).forEach((id) => {
    const set = data.sets.get(id);
    if (set && set.usable && set.members.every((it) => have.has(it.id))) sets.push(set);
  });
  const stats = new Array(9).fill(0);
  const enh = {};
  worn.concat(sets).forEach((o) => {
    o.s.forEach((v, i) => { stats[i] += v; });
    o.e.forEach(([name, pct]) => { enh[name] = (enh[name] || 0) + pct; });
  });
  const chosen = w.names.map((name) => ({ name, total: enh[name] || 0, counted: Math.min(CAP, enh[name] || 0), wasted: Math.max(0, (enh[name] || 0) - CAP) }));
  const weighted = statScore(stats, w);
  const score = w.mode === 'stats' ? weighted : chosen.reduce((t, c, i) => t + c.counted * w.enh[i], 0);
  const tie = w.mode === 'enhStats' ? weighted : w.mode === 'enhOnly' ? -chosen.reduce((t, c) => t + c.wasted, 0) : 0;
  const setSlots = sets.reduce((t, s) => t + s.members.length, 0);
  const key = [opts.preferSets ? setSlots : 0, opts.preferSets ? sets.length : 0];
  const filled = worn.length + (free ? free.length : 0);
  return {
    items, sets: sets.map((s) => ({ id: s.id, n: s.n, pieces: s.members.length })), stats, enh, chosen, weighted, score, tie,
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

// opts: minLevel, maxLevel, qualities, available, excludedItems, excludedSets, preferSets, mode, statOrder, enhOrder, count,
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
  const allSingles = usable.map((it) => Object.assign(optionOf([it], null, w), { slot: it.slot }));
  const allSets = [];
  data.sets.forEach((set) => {
    if (set.usable && set.members.every((it) => allowed.has(it.id))) allSets.push(optionOf(set.members, set, w));
  });
  const hasUseless = SLOTS.map((name, slot) => allSingles.some((o) => o.slot === slot && o.tie === 0));
  const stats = { states: 0 };
  let solves = 0;
  let exact = true;
  let outOfTime = false;

  // the best the search can find without the items of `banned`; the pieces of the sets in `whole` are only taken as the whole set
  const attempt = (banned, whole) => {
    solves += 1;
    const free = (o) => !banned.size || o.items.every((it) => !banned.has(it.id));
    const singles = SLOTS.map((name, slot) => {
      let list = allSingles.filter((o) => o.slot === slot && free(o) && !whole.has(o.items[0].set));
      if (w.mode === 'enhOnly') {
        // all the items that add nothing are the same thing here: a free slot (which stays when the search leaves some of them out)
        list = list.filter((o) => o.tie !== 0);
        if (hasUseless[slot]) list.push({ items: [], mask: 1 << slot, vec: new Array(w.names.length).fill(0), tie: 0, value: 0, setSlots: 0, setCount: 0, free: true });
      }
      return pareto(list, w);
    });
    const byMask = new Map();
    allSets.forEach((o) => { if (free(o)) { if (!byMask.has(o.mask)) byMask.set(o.mask, []); byMask.get(o.mask).push(o); } });
    const setsByFirst = SLOTS.map(() => []);
    byMask.forEach((list, mask) => {
      // sets over the same slots: all are alike in set slots and count, so only those not covered by another matter
      pareto(list, w).forEach((o) => setsByFirst[lowestBit(mask)].push(o));
    });
    // with chosen enhancements, many partial builds have to be kept. So first find a good build quickly (keeping only a few), and
    // then drop everything that cannot reach it
    let check = null;
    if (w.names.length) {
      const quick = solve(singles, setsByFirst, w, preferSets, stats, 12);
      if (quick) check = makeCheck(singles, setsByFirst, w, preferSets, quick.rank);
    }
    const found = solve(singles, setsByFirst, w, preferSets, stats, 0, check);
    if (!found || (!found.items.some(Boolean) && !found.free.length)) return null;
    if (!found.exact) exact = false;
    return { banned, whole, found, build: evaluate(data, found.items, opts, found.free) };
  };

  // the best build without the items of `banned`. Items picked one by one can make up a set, whose bonus then comes with them. In
  // 'enhOnly' that can throw more away than the search counted on, so the build may not be the best after all: then look both
  // at having that set whole and at leaving out each of its pieces.
  const best = (banned) => {
    const open = [];
    const first = attempt(banned, new Set());
    if (first) open.push(first);
    let fallback = null;
    for (let splits = 0; open.length; splits += 1) {
      let at = 0;
      for (let i = 1; i < open.length; i += 1) if (compareRank(open[i].found.rank, open[at].found.rank) > 0) at = i;
      const node = open.splice(at, 1)[0];
      if (compareRank(node.build.rank, node.found.rank) >= 0) return node.build;
      if (!fallback || compareRank(node.build.rank, fallback.rank) > 0) fallback = node.build;
      const extra = node.build.sets.find((set) => !node.found.asSets.has(set.id));
      if (!extra || splits >= 60) { exact = false; break; }
      const children = data.sets.get(extra.id).members.map((it) => attempt(new Set(node.banned).add(it.id), node.whole));
      children.push(attempt(node.banned, new Set(node.whole).add(extra.id)));
      children.forEach((child) => { if (child) open.push(child); });
    }
    return fallback;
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
