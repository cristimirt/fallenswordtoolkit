import { recall, remember } from './settings.js';

// ---------------------------------------------------------------- what the export of the settings carries besides them
// What was made by hand and is kept in this browser only: saved loadouts, private player notes, favorite blueprints, the Loadout
// Builder's choices and the Customizer's draft, and the copy of the combat sets. An import adds to what is here; a file without
// one of these leaves it alone.

const read = (key, fallback) => { try { const v = JSON.parse(recall(key)); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; } };
const write = (key, value) => remember(key, JSON.stringify(value));
const list = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const count = (n, one) => (n ? n + ' ' + one + (n === 1 ? '' : 's') : '');

export function exportData() {
  return {
    loadouts: list(read('gearSaved', [])),
    playerNotes: read('playerNotes', {}),
    favoriteBlueprints: list(read('blueprintFavs', [])),
    loadoutBuilder: { options: read('gearOpts', null), excluded: read('gearExcl', null), draft: read('gearDraft', null) },
  };
}

// loadouts: one with the same name as a kept one replaces it, the others stay
function importLoadouts(value) {
  const good = list(value).filter((x) => obj(x) && typeof x.name === 'string' && Array.isArray(x.items) && x.items.every(Number.isFinite));
  if (!good.length) return 0;
  const names = new Set(good.map((x) => x.name.toLowerCase()));
  const kept = list(read('gearSaved', [])).filter((x) => !names.has(String(x.name).toLowerCase()));
  const ids = new Set(kept.map((x) => x.id));
  write('gearSaved', kept.concat(good.map((x, i) => (ids.has(x.id) ? Object.assign({}, x, { id: x.id + '-' + i }) : x))));
  return good.length;
}

// notes: the file's note of a player replaces the kept one, the notes of other players stay
function importNotes(value) {
  const good = Object.values(obj(value) || {}).filter((x) => obj(x) && typeof x.n === 'string' && x.n && typeof x.t === 'string' && x.t);
  if (!good.length) return 0;
  const notes = read('playerNotes', {});
  good.forEach((x) => { notes[x.n.toLowerCase()] = { n: x.n, t: x.t.slice(0, 500), id: String(x.id || '') }; });
  write('playerNotes', notes);
  return good.length;
}

function importFavorites(value) {
  const good = list(value).filter((id) => typeof id === 'string' && /^\d+$/.test(id));
  if (good.length) write('blueprintFavs', Array.from(new Set(list(read('blueprintFavs', [])).concat(good))));
  return good.length;
}

// the builder: the search options are replaced, the excluded items and sets added, and the draft replaced unless the file's is empty
function importBuilder(value) {
  const v = obj(value) || {};
  if (obj(v.options)) write('gearOpts', Object.assign(read('gearOpts', {}), v.options));
  if (obj(v.excluded)) {
    const kept = read('gearExcl', {});
    const add = (kind) => {
      const all = new Map(list(kept[kind]).map((x) => [x[0], x]));
      list(v.excluded[kind]).forEach((x) => { if (Array.isArray(x) && typeof x[1] === 'string') all.set(x[0], x); });
      return Array.from(all.values());
    };
    write('gearExcl', { items: add('items'), sets: add('sets') });
  }
  if (obj(v.draft) && list(v.draft.items).some(Boolean)) write('gearDraft', v.draft);
}

// the combat sets: only this browser's copy is filled in, the game's sets are not touched. A set of the file replaces the copy
// when it holds everything the copy does (so what was lost before this browser saw the set is known again)
function importCombatSets(value) {
  const snap = read('combatSnap', {});
  list(value).forEach((s) => {
    const items = list(obj(s) && s.items).filter((x) => obj(x) && Number.isFinite(x.inv) && Number.isFinite(x.item)).map((x) => [x.inv, x.item]);
    if (items.length && list(snap[s.id]).every((h) => items.some((i) => i[0] === h[0]))) snap[s.id] = items;
  });
  write('combatSnap', snap);
}

// -> what came in, in words ('' when nothing to tell)
export function importData(file) {
  const said = [
    count(importLoadouts(file.loadouts), 'saved loadout'),
    count(importNotes(file.playerNotes), 'player note'),
    count(importFavorites(file.favoriteBlueprints), 'favorite blueprint'),
  ].filter(Boolean);
  importBuilder(file.loadoutBuilder);
  importCombatSets(file.combatSets);
  return said.join(', ');
}
