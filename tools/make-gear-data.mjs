// Makes data/gear.json, which the Loadout Builder loads, from what tools/collect-gear.js read from the guide. For each piece of gear:
//     [id, name, rarity, slot, level, stats, enhancements, set id or 0, craft bonuses or 0, sources or 0]
// rarity and slot are places in QUALITIES and SLOTS (core/gearsearch.js); stats and craft bonuses (what a perfect craft adds) are
// [attack, defense, armor, damage, hp, stamina, stamina gain, xp gain, gold gain]; an enhancement is [place in `enh`, percent].
// A set's name and bonuses are in `sets`, once: { id: [name, stats, enhancements] }.
// Sources, only the kinds it has: { d: [[creature id, drop chance in percent], ...], s: [shop ids], q: [quest ids],
// c: [crate names], r: [ids of the recipes that make it] }. The names are in `creatures` { id: [name, where it is found] },
// `shops` and `quests` { id: name }, and `recipes` { id: [name, where the recipe is got, in the same form] }.
//     node tools/make-gear-data.mjs <downloaded file> [date, YYYY-MM-DD]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUALITIES, SLOTS, prepareData } from '../src/core/gearsearch.js';

const [source, date] = process.argv.slice(2);
if (!source) { console.error('which file? node tools/make-gear-data.mjs <downloaded file>'); process.exit(1); }
const raw = JSON.parse(fs.readFileSync(source, 'utf8'));
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'gear.json');

// the guide also lists the developers' own test gear, which no player can get and which would win many searches
const TEST_SETS = /^(Blessings of the Cow Gods|Johns Set Do NOT USE)$/i;
const TEST_ITEMS = /^Hoofs Test /i;
const testSets = new Set(raw.sets.filter(([, s]) => TEST_SETS.test(s.n)).map(([id]) => Number(id)));
const real = raw.items.filter(([, it]) => !testSets.has(it.set) && !TEST_ITEMS.test(it.n));
console.log('left out as test gear: ' + (raw.items.length - real.length) + ' items, ' + testSets.size + ' sets');

const enhNames = [];
const enh = (list) => list.map(([name, pct]) => {
  if (!enhNames.includes(name)) enhNames.push(name);
  return [enhNames.indexOf(name), pct];
});
// where an item or a recipe is got, from its page ([[heading, rows], ...]: collect-gear.js's pageInfo)
const names = { creatures: {}, shops: {}, quests: {} };
const recipePages = new Map((raw.others || []).map(([id, x]) => [Number(id), x.info]));
const recipes = {};
function sources(info, of) {
  if (!info) throw new Error('item ' + of + ': its page was not read in full; run the collector again');
  const out = {};
  const add = (key, value) => { const list = out[key] || (out[key] = []); if (!list.some((x) => JSON.stringify(x) === JSON.stringify(value))) list.push(value); };
  const named = (kind, id, name) => {
    if (names[kind][id] !== undefined && names[kind][id] !== name) throw new Error(kind + ' ' + id + ' has two names: ' + names[kind][id] + ' / ' + name);
    names[kind][id] = name;
  };
  info.forEach(([heading, rows]) => rows.forEach((row) => {
    const cells = Array.isArray(row) ? row : row.c;
    const [kind, id, text] = (row.a && row.a[0]) || [];
    const odd = () => { throw new Error('item ' + of + ': an unknown row under ' + heading + ': ' + JSON.stringify(row)); };
    if (heading === 'Dropped By') {
      // a crate is listed here too, as "Steel Chest [world chest drop]"
      if (kind === undefined) { const m = /^(.*?) \[world chest drop\]$/.exec(cells[0]); if (m) add('c', m[1]); else odd(); return; }
      if (kind !== 'creature' || !/%$/.test(cells[1])) odd();
      const where = cells[2] || '';
      const was = names.creatures[id];
      if (was && (was[0] !== text || (where && was[1] && was[1] !== where))) throw new Error('creature ' + id + ' is listed in two ways');
      names.creatures[id] = [text, where || (was ? was[1] : '')];
      add('d', [id, parseFloat(cells[1])]);
    } else if (heading === 'Sold At') { if (kind !== 'shop') odd(); named('shops', id, text); add('s', id); }
    else if (heading === 'Quest Reward') { if (kind !== 'quest') odd(); named('quests', id, text); add('q', id); }
    else if (heading === 'Found In Crates') add('c', cells[0]);
    else if (heading === 'Created by Recipe') {
      if (kind !== 'item') odd();
      if (!recipes[id]) {
        if (!recipePages.has(id)) throw new Error('the page of recipe ' + id + ' was not read');
        recipes[id] = [text, sources(recipePages.get(id), id)];
      }
      add('r', id);
    } else if (heading === 'Extra Info') odd(); // empty on every page so far: look at it if that changes
  }));
  return Object.keys(out).length ? out : 0;
}

const items = real.map(([id, it]) => {
  // an earlier collector split a name with brackets of its own at the first one: put it back together
  const split = String(it.q).includes(') (') ? /^(.*) \(([^()]+)$/.exec(it.n + ' (' + it.q) : null;
  const name = split ? split[1] : it.n;
  const quality = QUALITIES.indexOf(String(split ? split[2] : it.q).replace(/\s*\(.*$/, '').trim());
  const slot = SLOTS.indexOf(it.t);
  if (quality === -1 || slot === -1) throw new Error('item ' + id + ': unknown quality or type: ' + it.q + ' / ' + it.t);
  return [Number(id), name, quality, slot, it.l, it.s, enh(it.e), it.set || 0, it.c && it.c.some(Boolean) ? it.c : 0, sources(it.info, id)];
}).sort((a, b) => a[0] - b[0]);
const sets = {};
raw.sets.filter(([id]) => !testSets.has(Number(id))).sort((a, b) => a[0] - b[0]).forEach(([id, s]) => { sets[id] = [s.n, s.s, enh(s.e)]; });

// craft values: what a perfect craft adds to each stat (0: cannot be crafted). Without them for every item, the file says so.
const unread = real.filter(([, it]) => it.c === undefined).length;
console.log(real.filter(([, it]) => it.c && it.c.some(Boolean)).length + ' items can be crafted; craft values not read for ' + unread);
const json = { v: 1, collected: date || new Date().toISOString().slice(0, 10), enh: enhNames, items, sets };
fs.mkdirSync(path.dirname(out), { recursive: true });
// one entry per line, so that a later run shows what changed
const lines = (open, entries, shut) => open + '\n' + entries.join(',\n') + '\n' + shut;
const list = (rows) => lines('[', rows.map((x) => JSON.stringify(x)), ']');
const table = (map) => lines('{', Object.keys(map).map((k) => JSON.stringify(k) + ':' + JSON.stringify(map[k])), '}');
const head = { v: 2, craft: unread === 0, collected: json.collected, enh: enhNames };
fs.writeFileSync(out, JSON.stringify(head).slice(0, -1) + ',\n' + [['items', list(items)], ['sets', table(sets)], ['creatures', table(names.creatures)],
  ['shops', table(names.shops)], ['quests', table(names.quests)], ['recipes', table(recipes)]].map(([k, text]) => JSON.stringify(k) + ':' + text).join(',\n') + '}\n');
JSON.parse(fs.readFileSync(out, 'utf8'));
console.log('sources: ' + items.filter((x) => x[9]).length + ' items have one; ' + Object.keys(names.creatures).length + ' creatures, '
  + Object.keys(names.shops).length + ' shops, ' + Object.keys(names.quests).length + ' quests, ' + Object.keys(recipes).length + ' recipes');

// what is in it, and what looks odd
const data = prepareData(items.map(([id, n, q, t, l, s, e, set]) => ({ id, n, q: QUALITIES[q], t: SLOTS[t], l, s, e: e.map(([i, p]) => [enhNames[i], p]), set })),
  Object.fromEntries(Object.entries(sets).map(([k, [n, s, e]]) => [k, { n, s, e: e.map(([i, p]) => [enhNames[i], p]) }])).valueOf());
console.log(items.length + ' items, ' + Object.keys(sets).length + ' sets, ' + enhNames.length + ' enhancements, ' + Math.round(fs.statSync(out).size / 1024) + ' KB');
const bad = Array.from(data.sets.values()).filter((s) => !s.usable);
console.log('sets that cannot be completed (one piece, or two pieces for one slot): ' + bad.length);
bad.slice(0, 10).forEach((s) => console.log('  ' + s.n + ': ' + s.members.map((m) => m.n + ' [' + m.t + ']').join(', ')));
