// Checks src/core/gearsearch.js against trying every possible build, on many small made-up games.
//     node tools/test-gearsearch.mjs [number of games]
import { SLOTS, allowedItems, compareRank, evaluate, findBuilds, prepareData } from '../src/core/gearsearch.js';

let seed = 1;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (list) => list[int(0, list.length - 1)];
const ENH = ['Master Crafter', 'Master Blacksmith', 'Master Inventor', 'Dodge'];
const enhList = (chance, steps) => ENH.filter(() => rnd() < chance).map((n) => [n, 5 * int(1, steps)]);
const statList = (top) => [int(0, top), int(0, top), int(0, top), int(0, top), int(0, top), 0, 0, 0, 0];

function game() {
  const items = [];
  const sets = {};
  let id = 0;
  const add = (slot, set) => {
    id += 1;
    items.push({ id, n: 'item ' + id, q: pick(['Common', 'Rare', 'Epic']), t: SLOTS[slot], l: int(1, 100), s: statList(40), e: enhList(.35, 12), set, up: [statList(30).slice(0, 6), statList(30).slice(0, 6)] });
  };
  const busy = int(4, 9); // slots that have anything
  for (let slot = 0; slot < busy; slot += 1) for (let i = int(0, 8) ? int(1, 2) : 0; i > 0; i -= 1) add(slot, 0);
  for (let set = 1, n = int(0, 6); set <= n; set += 1) {
    const free = Array.from({ length: busy }, (x, i) => i).sort(() => rnd() - .5);
    free.slice(0, int(2, Math.min(4, busy))).forEach((slot) => add(slot, set));
    sets[set] = { n: 'set ' + set, s: statList(60), e: enhList(.4, 14) };
  }
  return prepareData(items, sets);
}

// bonuses of every kind: some enhancements partly or wholly filled by the guild, some limits raised, percentages on the stats
function bonus() {
  const five = (f) => [f(), f(), f(), f(), f()];
  const enh = {};
  const caps = {};
  ENH.forEach((n) => { if (rnd() < .4) enh[n] = 5 * int(1, 26); if (rnd() < .2) caps[n] = 100 + 5 * int(1, 6); });
  const some = (chance, top) => (rnd() < chance ? five(() => (rnd() < .5 ? int(1, top) : 0)) : five(() => 0));
  const piece = {};
  SLOTS.forEach((type) => { if (rnd() < .15) piece[type] = int(1, 1500); });
  // in a fight, stats move to one another (sometimes more of one than there is) or are added on top
  const other = (from) => (from + int(1, 4)) % 5;
  const list = (chance, most, top) => (rnd() < chance ? Array.from({ length: int(1, most) }, () => { const from = int(0, 4); return [from, other(from), int(1, top)]; }) : []);
  return { add: five(() => int(0, 60)), item: [rnd() < .5 ? int(1, 900) : 0, rnd() < .5 ? int(1, 900) : 0], piece, sets: some(.5, 4000), allSet: some(.4, 6000), close: some(.4, 6000), moves: list(.4, 4, 6000), gains: list(.3, 2, 5000), chi: rnd() < .3 ? int(1, 5000) : 0, stages: [0, 1, 2, 3].map(() => five(() => (rnd() < .4 ? int(1, 100) : 0))), enh, caps };
}

function everyBuild(data, opts) {
  const usable = allowedItems(data, opts);
  const perSlot = SLOTS.map((n, slot) => {
    const l = usable.filter((it) => it.slot === slot);
    // 'enhOnly': where something adds none of the chosen enhancements, the slot may also be left free
    if (opts.mode === 'enhOnly' && l.some((it) => !it.e.some((e) => opts.enhOrder.includes(e[0])))) l.push('free');
    return l.length ? l : [null];
  });
  if (perSlot.reduce((t, l) => t * l.length, 1) > 150000) return null;
  const all = [];
  const items = [];
  const walk = (slot) => {
    if (slot === SLOTS.length) {
      if (items.some(Boolean)) {
        const free = items.map((it, i) => (it === 'free' ? i : -1)).filter((i) => i !== -1);
        all.push(evaluate(data, items.map((it) => (it === 'free' ? null : it)), opts, free));
      }
      return;
    }
    perSlot[slot].forEach((it) => { items[slot] = it; walk(slot + 1); });
  };
  walk(0);
  return all.sort((a, b) => compareRank(b.rank, a.rank));
}

// the same rule for "different enough" as the search, written again here
function different(a, b, opts) {
  const preferSets = opts.preferSets;
  const key = (x) => x.sets.map((s) => s.id).sort().join(',');
  if (preferSets && (a.sets.length || b.sets.length)) return key(a) !== key(b);
  const mine = new Set(a.items.filter(Boolean).map((it) => it.id));
  // 'enhOnly': only the items with a chosen enhancement count
  const theirs = b.items.filter((it) => it && (opts.mode !== 'enhOnly' || it.e.some((e) => opts.enhOrder.includes(e[0]))));
  const need = Math.min(2, theirs.length);
  return need > 0 && theirs.filter((it) => !mine.has(it.id)).length >= need;
}

const games = Number(process.argv[2]) || 600;
let checked = 0;
let builds = 0;
const failures = [];
for (let g = 1; g <= games; g += 1) {
  seed = g * 7919 + 13;
  const data = game();
  const enhOrder = ENH.slice().sort(() => rnd() - .5).slice(0, int(1, 3));
  const opts = {
    mode: pick(['stats', 'enhStats', 'enhOnly']), preferSets: rnd() < .5, enhOrder,
    statOrder: ['attack', 'defense', 'armor', 'damage'].sort(() => rnd() - .5), count: 5, timeLimit: 600000,
  };
  if (rnd() < .3) { opts.minLevel = int(1, 30); opts.maxLevel = int(60, 100); }
  if (rnd() < .3) opts.excludedItems = new Set(data.items.filter(() => rnd() < .1).map((it) => it.id));
  if (rnd() < .2) opts.excludedSets = new Set([1]);
  if (rnd() < .5) opts.boost = bonus();
  const all = everyBuild(data, opts);
  if (!all) continue;
  checked += 1;
  const found = findBuilds(data, opts).builds;
  // place by place: each build of the list must rank as high as the best build that differs enough from those before it
  const accepted = [];
  for (let i = 0; i <= found.length && i < opts.count; i += 1) {
    const should = all.find((b) => accepted.every((a) => different(b, a, opts)));
    const got = found[i];
    if (!should && !got) break;
    if (!should || !got || compareRank(should.rank, got.rank) !== 0 || !accepted.every((a) => different(got, a, opts))) {
      failures.push({ game: g, place: i + 1, mode: opts.mode, preferSets: opts.preferSets, should: should && should.rank, got: got && got.rank });
      break;
    }
    accepted.push(got);
    builds += 1;
  }
}
console.log('games checked: ' + checked + ', builds checked: ' + builds + ', wrong: ' + failures.length);
if (failures.length) { console.log(failures.slice(0, 8)); process.exit(1); }
