import { SLOTS, capOf, evaluate } from '../core/gearsearch.js';
import { RARITIES } from '../core/items.js';
import { NAME_MAX } from '../core/loadoutfile.js';
import { recall, remember } from '../core/settings.js';
import { esc } from '../core/util.js';

// ---------------------------------------------------------------- loadout builder: the Customizer tab
// A loadout you put together yourself: the 3x3 grid, where × takes an item out and an empty slot opens a search for one that fits it
// (name, level, rarity, set, and stats or enhancements it must have, with how it would change your totals). It can start empty, from
// what you wear, from a search result or from a saved loadout; started sets are listed with what they still miss. Saving uses the
// Loadout Builder's own list: a name that is there already (whatever its capitals) is replaced only after asking. What is being
// edited is kept in this browser (FST_gearDraft) until another loadout takes its place. gearbuilder.js makes it with `g`: the window's
// own drawing helpers and state.
const DRAFT_KEY = 'gearDraft';
const FIND_KEY = 'gearFind';
const PAGE = 40;
const UNDO_MAX = 40;
const SUGGEST_MAX = 8;

export const CUSTOM_CSS =
  '#fsbGb .gbMain.gbFull .gbSide{display:none;}' +
  '#fsbGb .gbText,#fsbGb .gbCust select{background:var(--fst-paper, #f6e8c4);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:3px 5px;font:12px Arial,sans-serif;}' +
  '#fsbGb .gbCust select{width:auto;max-width:200px;}' +
  '#fsbGb .gbCRow{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 13.3%, transparent);}' +
  '#fsbGb .gbCRow .gbName{width:220px;}#fsbGb .gbCRow .gbBtn.go{flex:none;padding:2px 16px;}#fsbGb .gbCRow .gbSw{margin:0 0 0 auto;}' +
  '#fsbGb .gbDirty{color:var(--fst-ca0480a, #a0480a);}' +
  '#fsbGb .gbAsk{margin:6px 10px 0;}#fsbGb .gbAsk .gbBtn{margin-left:6px;}' +
  '#fsbGb .gbSect{margin:7px 0 0;font-weight:bold;}' +
  '#fsbGb .gbSet li.miss>span,#fsbGb .gbSet li.miss>i{opacity:.55;}#fsbGb .gbSet li .gbBtn{margin-left:auto;padding:0 8px;line-height:16px;}' +
  '#fsbGb .gbSet li .gbHave{margin-left:auto;color:#2f6a0a;font-weight:bold;}#fsbGb .gbSet li.ask{flex-wrap:wrap;}#fsbGb .gbSet li .gbSwap{flex-basis:100%;padding:2px 0 3px 25px;}#fsbGb .gbSet li .gbSwap .gbBtn{margin:0 0 0 6px;}' +
  // the search for an item: filters beside the results
  '#fsbGb .gbFindOv{position:absolute;left:0;top:0;right:0;bottom:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:10px;background:color-mix(in srgb, var(--fst-c0a0602, #0a0602) 45%, transparent);border-radius:3px;}' +
  '#fsbGb .gbFind{display:flex;flex-direction:column;width:940px;max-width:100%;height:100%;background:var(--fst-paper-2, #e9d3a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 0 10px 0 #000;}' +
  '#fsbGb .gbFindHead{display:flex;align-items:center;gap:8px;padding:6px 8px;background:var(--fst-gold-3, #c9a869);border-radius:3px 3px 0 0;}#fsbGb .gbFindHead b{flex:1;font-size:13px;}#fsbGb .gbFindHead .gbFilterBtn{display:none;}' +
  '#fsbGb .gbFindMain{flex:1;min-height:0;display:flex;}' +
  '#fsbGb .gbFilters{flex:none;width:250px;overflow-y:auto;padding:2px 8px 10px;border-right:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}' +
  '#fsbGb .gbHits{flex:1;min-width:0;overflow-y:auto;padding:8px;}' +
  '#fsbGb .gbFilters,#fsbGb .gbHits{scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
  '#fsbGb .gbFilters .gbText,#fsbGb .gbFilters select{width:100%;}#fsbGb .gbFilters input[type=number]{width:70px;}' +
  '#fsbGb .gbSug{margin-top:3px;}#fsbGb .gbSug button{display:block;width:100%;text-align:left;margin-top:2px;}' +
  '#fsbGb .gbMust li{display:flex;align-items:center;gap:5px;margin-bottom:3px;padding:2px 4px 2px 6px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:3px;}#fsbGb .gbMust b{flex:1;min-width:0;font-weight:normal;overflow-wrap:anywhere;}#fsbGb .gbMust input[type=number]{width:62px;}' +
  '#fsbGb .gbSortRow{display:flex;gap:5px;}#fsbGb .gbSortRow select{flex:1;min-width:0;}' +
  '#fsbGb .gbHit{display:flex;align-items:center;gap:9px;margin-bottom:6px;padding:6px 8px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:4px;}' +
  '#fsbGb .gbPic{flex:none;display:flex;align-items:center;justify-content:center;width:50px;min-height:50px;}#fsbGb .gbPic img{display:block;max-width:50px;max-height:64px;cursor:help;}' +
  '#fsbGb .gbHitMain{flex:1;min-width:0;line-height:1.55;}#fsbGb .gbHitName{display:flex;flex-wrap:wrap;align-items:center;gap:3px 8px;}#fsbGb .gbHitName b{overflow-wrap:anywhere;}' +
  '#fsbGb .gbTag{padding:0 5px;background:var(--fst-ce8b9a0, #e8b9a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:3px;font-size:10px;}' +
  '#fsbGb .gbGain{margin-top:2px;}#fsbGb .gbGain .up{color:#2f6a0a;font-weight:bold;margin-right:8px;white-space:nowrap;}#fsbGb .gbGain .down{color:#a00000;font-weight:bold;margin-right:8px;white-space:nowrap;}' +
  '#fsbGb .gbHit>.gbBtn{flex:none;padding:4px 14px;font-weight:bold;background:#c9dc9a;}' +
  '#fsbGb .gbPages{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;padding:4px 0;}' +
  '@media (max-width:720px){#fsbGb .gbFindOv{padding:4px;}#fsbGb .gbFindHead .gbFilterBtn{display:inline-block;}#fsbGb .gbFindMain{flex-direction:column;}#fsbGb .gbFilters{display:none;width:auto;border-right:0;}#fsbGb .gbFind.filtering .gbFilters{display:block;flex:1;}#fsbGb .gbFind.filtering .gbHits{display:none;}#fsbGb .gbHit{flex-wrap:wrap;}#fsbGb .gbHit>.gbBtn{margin-left:auto;}}';

export function createCustomizer(g) {
  const { attr, num, STAT_LABELS, GRID } = g;
  const none = () => SLOTS.map(() => 0);
  const goodIds = (list) => Array.isArray(list) && list.length === SLOTS.length && list.every((id) => Number.isSafeInteger(id) && id >= 0);
  const fresh = () => ({ items: none(), base: none(), name: '', free: [] });

  // ---------- what is being edited ----------
  let draft = fresh();
  try {
    const kept = JSON.parse(recall(DRAFT_KEY) || 'null');
    if (kept && goodIds(kept.items) && goodIds(kept.base)) draft = { items: kept.items, base: kept.base, name: String(kept.name || '').slice(0, NAME_MAX), free: Array.isArray(kept.free) ? kept.free : [] };
  } catch (e) { /* starts empty */ }
  const keep = () => remember(DRAFT_KEY, JSON.stringify(draft));
  const copyOf = () => JSON.parse(JSON.stringify(draft));
  let undo = [];
  // a question above the loadout: { kind: 'load', label, run } | { kind: 'replace', id, name } | { kind: 'swap', id }
  let ask = null;
  let note = '';
  let loading = '';
  const dirty = () => draft.items.join() !== draft.base.join();
  const filled = () => draft.items.some(Boolean);

  const totals = (items) => {
    const p = g.preparedFor(g.isUpgraded());
    return evaluate(p, items.map((id) => p.byId.get(id) || null), g.viewOpts(), []);
  };
  const itemOf = (id) => g.preparedFor(g.isUpgraded()).byId.get(id);
  const title = () => draft.name.trim() || 'Your loadout';

  // a change you can undo
  function change(fn) {
    undo = undo.concat(copyOf()).slice(-UNDO_MAX);
    fn();
    ask = null;
    note = '';
    keep();
    g.redraw();
  }
  function put(id) {
    const it = itemOf(id);
    if (!it) return;
    change(() => { draft.items[it.slot] = id; draft.free = draft.free.filter((i) => i !== it.slot); });
  }
  // another loadout takes this one's place: asked first when there are changes that are not saved
  function replaceWith(label, run) {
    if (dirty()) { ask = { kind: 'load', label, run }; note = ''; g.redraw(); } else run();
  }
  const start = (items, name, free) => change(() => { draft = { items: items.slice(), base: items.slice(), name: name || '', free: (free || []).slice() }; });

  // from a card of the window: a search result, or with `entry` a saved one
  // (a combat set has no `entry`, which is a saved loadout: it only gives its name)
  function customize(loadout, entry, name) {
    const items = entry ? entry.items.slice() : g.idsOf(loadout);
    g.show();
    const run = () => start(items, entry ? entry.name : name || '', entry ? entry.free : loadout.free);
    replaceWith(entry ? entry.name : name || 'the search result', run);
  }
  function fromCombat(id) {
    const set = g.combatSets().find((x) => x.id === id);
    if (!set) return;
    replaceWith(set.name, () => {
      start(set.items, set.name, []);
      const lost = set.unknown.length;
      if (lost) { note = lost + (lost === 1 ? ' item of this combat set is' : ' items of this combat set are') + ' not in the item data and could not be added.'; g.redraw(); }
    });
  }
  function fromSaved(id) {
    const entry = g.savedList().find((x) => x.id === id);
    if (entry) replaceWith(entry.name, () => start(entry.items, entry.name, entry.free));
  }
  async function fromWorn() {
    if (loading) return;
    loading = 'worn';
    g.redraw();
    let side = null;
    try { side = await g.wornSide(); } catch (e) { side = null; }
    loading = '';
    if (!side) { note = 'Your equipped gear could not be loaded. Try again.'; g.redraw(); return; }
    const p = g.preparedFor(false);
    const items = none();
    let unknown = 0;
    side.worn.forEach((o) => { const it = p.byId.get(Number(o.b)); if (it) items[it.slot] = it.id; else unknown += 1; });
    replaceWith('your equipped gear', () => {
      start(items, '', []);
      if (unknown) { note = unknown + (unknown === 1 ? ' equipped item is' : ' equipped items are') + ' not in the item data and could not be added.'; g.redraw(); }
    });
    g.redraw();
  }

  // ---------- saving ----------
  const suggested = () => g.nextName();
  function save(replaceId) {
    if (!filled()) return;
    const name = (draft.name.trim() || suggested()).slice(0, NAME_MAX);
    const same = g.findByName(name);
    if (same && same.id !== replaceId) { ask = { kind: 'replace', id: same.id, name: same.name }; note = ''; g.redraw(); return; }
    g.putSaved(name, draft.items.slice(), draft.free.filter((i) => !draft.items[i]), same ? same.id : 0);
    draft.name = name;
    draft.base = draft.items.slice();
    ask = null;
    note = 'Saved as ' + name + '.';
    keep();
    g.redraw();
  }

  // ---------- the tab ----------
  // the sets that have some of their items here and not all: what they still miss
  function startedSets() {
    const p = g.preparedFor(g.isUpgraded());
    const have = new Set(draft.items.filter(Boolean));
    const ids = Array.from(new Set(draft.items.map((id) => (p.byId.get(id) || {}).set).filter(Boolean)));
    const sets = ids.map((id) => p.sets.get(id)).filter((s) => s && s.usable && !s.members.every((it) => have.has(it.id)));
    if (!sets.length) return '';
    const row = (it) => {
      const mine = have.has(it.id);
      const asking = ask && ask.kind === 'swap' && ask.id === it.id;
      const old = asking && itemOf(draft.items[it.slot]);
      return '<li class="' + (mine ? '' : 'miss') + (asking ? ' ask' : '') + '">' + g.slotIcon(it) + g.diamond(it) + '<span ' + g.cardTip(it) + '>' + esc(it.n) + '</span>' + g.infoButton(it) +
        (mine ? '<span class="gbHave" title="In your loadout">&#10003;</span>' : asking ? '<div class="gbSwap">Replace ' + esc(old ? old.n : 'the item there') + '?<button type="button" class="gbBtn" data-cswap="' + it.id + '">Replace</button><button type="button" class="gbBtn" data-act="cKeep">Keep</button></div>'
          : '<button type="button" class="gbBtn" data-cadd="' + it.id + '" aria-label="' + attr('Add ' + it.n) + '">Add</button>') + '</li>';
    };
    return '<div class="gbSect">Sets you have started</div><div class="gbSets">' + sets.map((s) => {
      const held = s.members.filter((it) => have.has(it.id));
      return '<div class="gbSet" data-hl="' + held.map((it) => it.id).join(' ') + '"><div class="gbSetHead"><b' + g.setTip(s.id) + '>' + esc(s.n) + '</b><span class="gbW">' + held.length + ' of ' + s.members.length + '</span></div><ul>' +
        s.members.slice().sort((a, b) => GRID.indexOf(a.slot) - GRID.indexOf(b.slot)).map(row).join('') + '</ul></div>';
    }).join('') + '</div>';
  }

  function summary(b) {
    if (!filled()) return '<div class="gbNote">Click an empty slot to search for an item, or start from a loadout above.</div>';
    const stats = STAT_LABELS.map((label, i) => (b.stats[i] || i < 4 ? '<span class="gbChip">' + label + ' <b>' + num(b.stats[i]) + '</b></span>' : '')).join('');
    const enh = Object.keys(b.enh).sort((x, y) => b.enh[y] - b.enh[x] || x.localeCompare(y))
      .map((n) => g.enhChip(n, b.enh[n] + '%' + (b.waste[n] ? ' <span class="waste">(' + b.waste[n] + '% wasted)</span>' : ''), 'gbChip')).join('');
    return '<div>' + stats + '</div>' + (enh ? '<div class="gbSect">Enhancements <span class="gbW">(each counts up to its limit, mostly 100%)</span></div><div>' + enh + '</div>' : '') +
      '<div class="gbSect">Items' + (b.sets.length ? ' <span class="gbW">(' + b.sets.length + (b.sets.length === 1 ? ' complete set, ' : ' complete sets, ') + b.setSlots + ' of 9 slots)</span>' : '') + '</div>' +
      g.itemBoxes(b, () => '', () => '') + startedSets();
  }

  function question() {
    if (!ask || ask.kind === 'swap') return '';
    if (ask.kind === 'load') return '<div class="gbWarn gbAsk" role="alert">Your changes to ' + esc(title()) + ' are not saved. Load ' + esc(ask.label) + ' anyway?<button type="button" class="gbBtn" data-act="cLoad">Load it</button><button type="button" class="gbBtn" data-act="cKeep">Keep editing</button></div>';
    return '<div class="gbWarn gbAsk" role="alert">You already have a loadout called <b>' + esc(ask.name) + '</b>. Replace it?<button type="button" class="gbBtn" data-act="cReplace">Replace</button><button type="button" class="gbBtn" data-act="cKeep">Cancel</button></div>';
  }

  function html() {
    const b = totals(draft.items);
    const saved = g.savedList();
    const options = (first) => '<option value="">' + first + '</option>' + saved.map((x) => '<option value="' + x.id + '">' + esc(x.name) + '</option>').join('');
    const combat = g.combatSets();
    const combatOptions = (first, prefix) => '<option value="">' + first + '</option>' + combat.map((x) => '<option value="' + prefix + x.id + '">' + esc(x.name) + '</option>').join('');
    const grid = g.gearGrid(b.items,
      (i) => (draft.items[i] ? 'an item that is no longer in the item data. Click to choose another' : 'click to add an item'),
      (it) => ({ cls: '', buttons: '<button type="button" class="gbDrop" data-crm="' + it.slot + '" title="Take it out of the loadout" aria-label="' + attr('Remove ' + it.n) + '">&times;</button>' }),
      (i) => ' data-cslot="' + i + '" aria-label="' + attr('Add: ' + SLOTS[i]) + '"');
    return '<div class="gbCard gbCust">' +
      '<div class="gbCRow"><span>Start from:</span><button type="button" class="gbBtn" data-act="cNew">An empty loadout</button><button type="button" class="gbBtn" data-act="cWorn"' + (loading ? ' disabled' : '') + '>' + (loading ? 'Loading...' : 'My equipped gear') + '</button>' +
      (saved.length ? '<select data-cload aria-label="Start from a saved loadout">' + options('A saved loadout...') + '</select>' : '') +
      (combat.length ? '<select data-cloadc aria-label="Start from a Combat Set">' + combatOptions('A Combat Set...', '') + '</select>' : '') + g.upgradedSwitch() + '</div>' +
      g.bonusHtml() + question() +
      '<div class="gbCRow"><input type="text" class="gbName" data-cname maxlength="' + NAME_MAX + '" placeholder="' + attr(suggested()) + '" value="' + attr(draft.name) + '" aria-label="Name of the loadout">' +
      '<button type="button" class="gbBtn go" data-act="cSave"' + (filled() ? '' : ' disabled') + '>Save Loadout</button>' +
      (note ? '<span class="gbDone" role="status">' + esc(note) + '</span>' : dirty() ? '<span class="gbDirty">Changes not saved</span>' : '') + '</div>' +
      '<div class="gbCRow"><button type="button" class="gbBtn" data-act="cUndo"' + (undo.length ? '' : ' disabled') + '>&#8630; Undo</button><button type="button" class="gbBtn" data-act="cClear"' + (filled() ? '' : ' disabled') + '>Clear all</button>' +
      '<button type="button" class="gbBtn" data-act="cVsWorn"' + (filled() ? '' : ' disabled') + '>Compare with equipped</button>' +
      (saved.length && filled() ? '<select data-cvs aria-label="Compare with a saved loadout">' + options('Compare with a saved loadout...') + '</select>' : '') +
      (combat.length && filled() ? '<select data-cvsc aria-label="Compare with a Combat Set">' + combatOptions('Compare with a Combat Set...', '') + '</select>' : '') + '</div>' +
      '<div class="gbBody">' + grid + '<div class="gbSum">' + summary(b) + '</div></div></div>';
  }

  async function compareWorn(button) {
    button.disabled = true;
    button.textContent = 'Loading...';
    try { g.openCompare([await g.wornSide(), { key: 'c' }]); } catch (e) { button.textContent = 'Could not load. Try again'; button.disabled = false; }
  }

  // ---------- the search for an item ----------
  const blank = () => ({ min: '', max: null, qualities: [], source: g.opts.source, worn: true, setText: '', setId: 0, must: [], sort: 'level', dir: -1 });
  let f = null; // the filters: kept from one slot to the next, and in this browser
  let finder = null; // while open: { slot, name, page, guild: 'loading' | 'ok' | 'failed', from: what opened it }
  let wait = 0;
  function filters() {
    if (f) return f;
    f = blank();
    try {
      const kept = JSON.parse(recall(FIND_KEY) || '{}');
      Object.keys(f).forEach((k) => { if (kept[k] !== undefined) f[k] = kept[k]; });
      if (!Array.isArray(f.must)) f.must = [];
      if (!Array.isArray(f.qualities)) f.qualities = [];
    } catch (e) { /* the defaults */ }
    return f;
  }
  const keepFilters = () => remember(FIND_KEY, JSON.stringify(f));
  // the level of your character, from the game's status bar (0: not found)
  function myLevel() {
    const el = document.querySelector('#statbar-level-tooltip-general');
    const m = el && /Level\D*?([\d,]+)/.exec(el.textContent);
    return m ? Number(m[1].replace(/,/g, '')) : 0;
  }
  const maxLevel = () => (f.max === null ? (myLevel() || '') : f.max);
  // a key of a filter or of the order: 'level', 'name', 's<stat>' or 'e:<enhancement>'
  const label = (key) => (key === 'level' ? 'Level' : key === 'name' ? 'Name' : key[0] === 's' ? STAT_LABELS[+key.slice(1)] : key.slice(2));
  const valueOf = (it, key) => (key === 'level' ? it.l : key[0] === 's' ? it.s[+key.slice(1)] || 0 : it.e.reduce((t, [n, p]) => t + (n === key.slice(2) ? p : 0), 0));
  const choices = (chosen, skip) => {
    const one = (key) => (skip.includes(key) ? '' : '<option value="' + attr(key) + '"' + (chosen === key ? ' selected' : '') + '>' + esc(label(key)) + '</option>');
    return '<optgroup label="Stats">' + STAT_LABELS.map((x, i) => one('s' + i)).join('') + '</optgroup><optgroup label="Enhancements">' + g.data().enh.map((n) => one('e:' + n)).join('') + '</optgroup>';
  };

  const owned = (id) => {
    const holders = g.guild() && g.guild().items.get(id);
    return !!holders && (f.worn || holders.some((h) => !h.worn || h.player === g.guild().me));
  };
  function matches() {
    const p = g.preparedFor(g.isUpgraded());
    const text = finder.name.trim().toLowerCase();
    const setText = f.setText.trim().toLowerCase();
    const min = parseInt(f.min, 10) || 0;
    const max = parseInt(maxLevel(), 10) || Infinity;
    const must = f.must.map((m) => ({ key: m.key, min: m.min === '' ? null : Number(m.min) }));
    const list = p.items.filter((it) => {
      if (it.slot !== finder.slot || it.l < min || it.l > max) return false;
      if (f.qualities.length && !f.qualities.includes(it.quality)) return false;
      if (text && !it.n.toLowerCase().includes(text)) return false;
      if (f.setId) { if (it.set !== f.setId) return false; } else if (setText) {
        const set = it.set && p.sets.get(it.set);
        if (!set || !set.n.toLowerCase().includes(setText)) return false;
      }
      if (f.source === 'guild' && !owned(it.id)) return false;
      return must.every((m) => { const v = valueOf(it, m.key); return m.min === null || Number.isNaN(m.min) ? v > 0 : v >= m.min; });
    });
    const by = f.sort;
    return list.sort((a, b) => (by === 'name' ? f.dir * a.n.localeCompare(b.n) : f.dir * (valueOf(a, by) - valueOf(b, by)) || b.l - a.l || a.n.localeCompare(b.n)));
  }

  // the sets with an item for this slot whose name has what is typed
  function suggestions() {
    const text = f.setText.trim().toLowerCase();
    if (f.setId || !text) return '';
    const p = g.preparedFor(false);
    const found = Array.from(p.sets.values()).filter((s) => s.n.toLowerCase().includes(text) && s.members.some((it) => it.slot === finder.slot)).sort((a, b) => a.n.localeCompare(b.n));
    if (!found.length) return '<div class="gbNote">No set with that name has an item for this slot.</div>';
    return found.slice(0, SUGGEST_MAX).map((s) => '<button type="button" class="gbBtn" data-fset="' + s.id + '">' + esc(s.n) + '</button>').join('') + (found.length > SUGGEST_MAX ? '<div class="gbNote">' + (found.length - SUGGEST_MAX) + ' more: type more of the name.</div>' : '');
  }

  function filtersHtml() {
    const set = f.setId && g.preparedFor(false).sets.get(f.setId);
    const seg = (v, text) => '<button type="button" class="gbBtn' + (f.source === v ? ' on' : '') + '" data-fsource="' + v + '">' + text + '</button>';
    return '<div class="gbH">Name</div><input type="text" class="gbText" data-fname placeholder="any name" value="' + attr(finder.name) + '" aria-label="Name of the item">' +
      '<div class="gbH">Item level</div><input type="number" min="1" data-fnum="min" placeholder="min" value="' + attr(f.min) + '" aria-label="Lowest level"> &ndash; <input type="number" min="1" data-fnum="max" placeholder="max" value="' + attr(maxLevel()) + '" aria-label="Highest level">' +
      '<div class="gbH">Qualities <span class="gbW">(none picked = all)</span></div><div class="gbRars">' + RARITIES.map((r, i) => '<button type="button" class="gbRar' + (f.qualities.includes(i) ? ' on' : '') + '" data-frar="' + i + '" title="' + r[0] + '"><i class="gbDia" style="background:' + r[1] + '"></i></button>').join('') + '</div>' +
      '<div class="gbH">Items from</div><div class="gbSeg">' + seg('all', 'All items') + seg('guild', 'Guild tagged') + '</div>' +
      (f.source === 'guild' ? '<label class="gbSw">' + g.toggleHtml('data-fworn', f.worn) + '<span>Include gear others are wearing</span></label>' : '') +
      '<div class="gbH">Set</div>' + (set ? '<ol class="gbMust"><li><b>' + esc(set.n) + '</b><button type="button" class="gbMini" data-act="fNoSet" title="Any set" aria-label="Remove the set filter">&times;</button></li></ol>'
        : '<input type="text" class="gbText" data-fsettext placeholder="type to find a set" value="' + attr(f.setText) + '" aria-label="Name of the set"><div class="gbSug">' + suggestions() + '</div>') +
      '<div class="gbH">Must have</div><ol class="gbMust">' + f.must.map((m, i) => '<li><b>' + esc(label(m.key)) + '</b><input type="number" data-fmin="' + i + '" placeholder="at least" value="' + attr(m.min) + '" aria-label="' + attr('Lowest ' + label(m.key)) + '"><button type="button" class="gbMini" data-fdrop="' + i + '" title="Remove" aria-label="' + attr('Remove ' + label(m.key)) + '">&times;</button></li>').join('') + '</ol>' +
      '<select data-fmust aria-label="Add a stat or enhancement the item must have"><option value="">Add a stat or enhancement...</option>' + choices('', f.must.map((m) => m.key)) + '</select>' +
      '<div class="gbH">Sort by</div><div class="gbSortRow"><select data-fsort aria-label="Sort by"><option value="level"' + (f.sort === 'level' ? ' selected' : '') + '>Level</option><option value="name"' + (f.sort === 'name' ? ' selected' : '') + '>Name</option>' + choices(f.sort, []) + '</select>' +
      '<button type="button" class="gbBtn" data-act="fDir" title="Turn the order around">' + (f.sort === 'name' ? (f.dir > 0 ? 'A&ndash;Z' : 'Z&ndash;A') : (f.dir < 0 ? 'High first' : 'Low first')) + '</button></div>' +
      '<div style="margin-top:10px"><button type="button" class="gbBtn" data-act="fReset">Reset filters</button></div>';
  }

  // what the totals would gain with the item in its (empty) slot, set bonuses included; only 100% of an enhancement counts
  function gains(it, before) {
    const items = draft.items.slice();
    items[it.slot] = it.id;
    const after = totals(items);
    const part = (d, text) => (d ? '<span class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '&minus;') + num(Math.abs(d)) + text + '</span> ' : '');
    let html = STAT_LABELS.map((x, i) => part(after.stats[i] - before.stats[i], ' ' + x)).join('');
    const full = [];
    Object.keys(after.enh).forEach((n) => {
      const cap = capOf(g.viewOpts().boost, n);
      const d = Math.min(cap, after.enh[n]) - Math.min(cap, before.enh[n] || 0);
      if (d) html += part(d, '% ' + esc(n)); else if (after.enh[n] !== (before.enh[n] || 0)) full.push(n);
    });
    const done = after.sets.filter((s) => !before.sets.some((x) => x.id === s.id));
    return '<div class="gbGain">Your loadout gains: ' + (html || '<span class="gbW">nothing</span>') +
      (full.length ? '<div class="gbW">Already at the limit: ' + esc(full.join(', ')) + '</div>' : '') +
      (done.length ? '<div class="gbDone">Completes ' + esc(done.map((s) => s.n).join(', ')) + '</div>' : '') + '</div>';
  }

  function hitsHtml() {
    if (f.source === 'guild' && finder.guild !== 'ok') return '<div class="gbMsg' + (finder.guild === 'failed' ? ' bad' : '') + '">' + (finder.guild === 'failed' ? 'The guild\'s items could not be loaded.<br><button type="button" class="gbBtn" data-act="fRetry">Try again</button>' : 'Loading the guild\'s items...') + '</div>';
    const list = matches();
    if (!list.length) return '<div class="gbMsg">No item fits these filters.</div>';
    const pages = Math.ceil(list.length / PAGE);
    finder.page = Math.min(finder.page, pages - 1);
    const p = g.preparedFor(g.isUpgraded());
    const without = draft.items.slice();
    without[finder.slot] = 0;
    const before = totals(without);
    const pager = pages > 1 ? '<div class="gbPages"><button type="button" class="gbBtn" data-fpage="-1"' + (finder.page ? '' : ' disabled') + '>&#9664; Previous</button><span>Page ' + (finder.page + 1) + ' of ' + pages + '</span><button type="button" class="gbBtn" data-fpage="1"' + (finder.page < pages - 1 ? '' : ' disabled') + '>Next &#9654;</button></div>' : '';
    return '<div class="gbStatus">' + num(list.length) + (list.length === 1 ? ' item fits' : ' items fit') + (g.isUpgraded() ? ', shown fully upgraded' : '') + '.</div>' +
      list.slice(finder.page * PAGE, (finder.page + 1) * PAGE).map((it) => {
        const set = it.set && p.sets.get(it.set);
        const own = STAT_LABELS.map((x, i) => (it.s[i] ? '<span class="gbChip">' + x + ' <b>' + num(it.s[i]) + '</b></span>' : '')).join('') + it.e.map(([n, v]) => g.enhChip(n, v + '%', 'gbChip')).join('');
        const shut = g.hasId(g.excl.items, it.id) || (it.set && g.hasId(g.excl.sets, it.set));
        return '<div class="gbHit"><span class="gbPic"><img src="' + g.itemImage(it.id) + '" alt="" ' + g.cardTip(it) + '></span><div class="gbHitMain"><div class="gbHitName">' + g.diamond(it) + '<b>' + esc(it.n) + '</b>' + g.infoButton(it) +
          '<span class="gbW">level ' + num(it.l) + '</span>' + (set ? '<span' + g.setTip(set.id) + '>' + esc(set.n) + '</span>' : '') + (shut ? '<span class="gbTag" title="Left out of automatic searches">excluded from searches</span>' : '') + '</div><div>' + own + '</div>' + gains(it, before) + '</div>' +
          '<button type="button" class="gbBtn" data-fadd="' + it.id + '" aria-label="' + attr('Add ' + it.n) + '">Add</button></div>';
      }).join('') + pager;
  }

  function drawHits(top) {
    const el = g.q('.gbHits');
    if (!el) return;
    el.innerHTML = hitsHtml();
    if (top) el.scrollTop = 0;
  }
  function drawFinder() {
    const el = g.q('.gbFilters');
    if (!el) return;
    const at = el.scrollTop;
    el.innerHTML = filtersHtml();
    el.scrollTop = at;
    drawHits(true);
  }
  // after a filter changed
  function refilter(redrawFilters) {
    keepFilters();
    finder.page = 0;
    clearTimeout(wait);
    if (redrawFilters) drawFinder(); else wait = setTimeout(() => { if (finder) drawHits(true); }, 180);
  }
  async function readGuild() {
    const mine = finder;
    mine.guild = 'loading';
    drawHits();
    try { await g.loadGuild(); mine.guild = 'ok'; } catch (e) { mine.guild = 'failed'; }
    if (finder === mine && f.source === 'guild') drawHits();
  }

  function openFinder(slot, from) {
    closeFinder();
    filters();
    finder = { slot, name: '', page: 0, guild: '', from };
    // a set picked for another slot may have nothing for this one
    const set = f.setId && g.preparedFor(false).sets.get(f.setId);
    if (f.setId && !(set && set.members.some((it) => it.slot === slot))) { f.setId = 0; f.setText = ''; }
    const el = document.createElement('div');
    el.className = 'gbFindOv';
    el.innerHTML = '<div class="gbFind" role="dialog" aria-modal="true" aria-label="' + attr('Find an item: ' + SLOTS[slot]) + '"><div class="gbFindHead">' + g.slotIcon({ slot }) + '<b>Add: ' + SLOTS[slot] + '</b><button type="button" class="gbBtn gbFilterBtn" data-act="fShow">Filters</button><button type="button" class="gbX" data-act="fClose" title="Close">&times;</button></div>' +
      '<div class="gbFindMain"><div class="gbFilters"></div><div class="gbHits"></div></div></div>';
    el.addEventListener('click', (e) => { if (e.target === el) closeFinder(); });
    g.box().appendChild(el);
    drawFinder();
    if (f.source === 'guild') readGuild(); // read every time: gear moves around
    const input = g.q('[data-fname]');
    if (input && window.innerWidth > 720) input.focus({ preventScroll: true }); // not on a phone: it would bring up the keyboard
  }
  function closeFinder() {
    clearTimeout(wait);
    const el = g.q('.gbFindOv');
    const from = finder && finder.from;
    finder = null;
    if (!el) return false;
    el.remove();
    if (from && from.isConnected) from.focus({ preventScroll: true });
    return true;
  }

  // ---------- what is clicked and typed (true: it was the Customizer's) ----------
  function click(t) {
    const d = t.dataset;
    const act = d.act || '';
    if (finder && t.closest('.gbFindOv')) {
      if (act === 'fClose') closeFinder();
      else if (d.fadd) { const id = +d.fadd; closeFinder(); put(id); }
      else if (d.frar !== undefined) { const r = +d.frar; f.qualities = f.qualities.includes(r) ? f.qualities.filter((x) => x !== r) : f.qualities.concat(r); refilter(true); }
      else if (d.fsource) { const was = f.source; f.source = d.fsource; refilter(true); if (f.source === 'guild' && was !== 'guild' && finder.guild !== 'ok') readGuild(); }
      else if (d.fset) { f.setId = +d.fset; f.setText = ''; refilter(true); }
      else if (act === 'fNoSet') { f.setId = 0; refilter(true); }
      else if (d.fdrop !== undefined) { f.must.splice(+d.fdrop, 1); refilter(true); }
      else if (act === 'fDir') { f.dir = -f.dir; refilter(true); }
      else if (act === 'fReset') { f = blank(); finder.name = ''; refilter(true); if (f.source === 'guild' && finder.guild !== 'ok') readGuild(); }
      else if (act === 'fRetry') readGuild();
      else if (d.fpage) { finder.page += +d.fpage; drawHits(true); }
      else if (act === 'fShow') { const on = t.closest('.gbFind').classList.toggle('filtering'); t.textContent = on ? 'Show the items' : 'Filters'; if (!on) drawHits(); }
      else return false;
      return true;
    }
    if (d.cslot !== undefined) openFinder(+d.cslot, t);
    else if (d.crm !== undefined) change(() => { draft.items[+d.crm] = 0; });
    else if (d.cadd) { const it = itemOf(+d.cadd); if (it && itemOf(draft.items[it.slot])) { ask = { kind: 'swap', id: it.id }; g.redraw(); } else put(+d.cadd); }
    else if (d.cswap) put(+d.cswap);
    else if (act === 'cNew') replaceWith('an empty loadout', () => start(none(), '', []));
    else if (act === 'cWorn') fromWorn();
    else if (act === 'cSave') save(0);
    else if (act === 'cReplace') save(ask ? ask.id : 0);
    else if (act === 'cKeep') { ask = null; g.redraw(); }
    else if (act === 'cLoad') { const run = ask && ask.run; ask = null; if (run) run(); }
    else if (act === 'cUndo') { const last = undo.pop(); if (last) { draft = last; ask = null; note = ''; keep(); g.redraw(); } }
    else if (act === 'cClear') change(() => { draft.items = none(); draft.free = []; });
    else if (act === 'cVsWorn') compareWorn(t);
    else return false;
    return true;
  }
  function changeValue(t) {
    const d = t.dataset;
    if (d.cload !== undefined) { if (t.value) { const id = +t.value; t.value = ''; fromSaved(id); } return true; }
    if (d.cloadc !== undefined) { if (t.value) { const id = +t.value; t.value = ''; fromCombat(id); } return true; }
    if (d.cvsc !== undefined) { if (t.value) g.openCompare([{ key: 'c' }, { key: 'g' + t.value }]); return true; }
    if (d.cvs !== undefined) { if (t.value) g.openCompare([{ key: 'c' }, { key: 's' + t.value }]); return true; }
    if (!finder) return false;
    if (d.fmust !== undefined) { if (t.value) { f.must.push({ key: t.value, min: '' }); refilter(true); } } else if (d.fsort !== undefined) { f.sort = t.value; f.dir = t.value === 'name' ? 1 : -1; refilter(true); } else if (d.fworn !== undefined) { f.worn = t.checked; refilter(true); } else return !!t.closest('.gbFindOv');
    return true;
  }
  function input(t) {
    const d = t.dataset;
    if (d.cname !== undefined) {
      draft.name = t.value;
      note = '';
      keep();
      if (ask && ask.kind === 'replace') { ask = null; g.redraw(); const again = g.q('[data-cname]'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } }
      return true;
    }
    if (!finder) return false;
    if (d.fname !== undefined) finder.name = t.value;
    else if (d.fnum) f[d.fnum] = t.value;
    else if (d.fmin !== undefined && f.must[+d.fmin]) f.must[+d.fmin].min = t.value;
    else if (d.fsettext !== undefined) { f.setText = t.value; const sug = g.q('.gbSug'); if (sug) sug.innerHTML = suggestions(); } else return false;
    refilter(false);
    return true;
  }
  function enter(t) {
    if (t.dataset.cname === undefined) return false;
    save(0);
    return true;
  }

  return {
    html, click, change: changeValue, input, enter, customize, closeFinder,
    // the loadout as a side of a comparison
    side: () => ({ title: title(), loadout: () => totals(draft.items), unknown: draft.items.filter((id) => id && !g.preparedFor(false).byId.has(id)) }),
    // the window closed: the loadout stays, the questions do not
    closed: () => { finder = null; clearTimeout(wait); ask = null; note = ''; },
  };
}
