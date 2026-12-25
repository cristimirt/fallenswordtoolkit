import { bagRequest, fetchBagData } from '../core/bagapi.js';
import { withFst } from '../core/game.js';
import { CDN, GRID, SMALL, TALL, emptyTileCss } from '../core/gearlayout.js';
import { SLOTS } from '../core/gearsearch.js';
import { info } from '../core/info.js';
import { RARITIES } from '../core/items.js';
import { openWindow } from '../core/modal.js';
import { loadSettings, recall, remember } from '../core/settings.js';
import { toggleHtml, useToggleStyle } from '../core/toggle.js';
import { $, esc, openDialog } from '../core/util.js';

// ---------------------------------------------------------------- Combat Sets window
// "Combat Sets" in the Inventory header of your profile opens a window, in place of the game's small drop-down. On the left, a
// panel laid out like the gear you wear: what you wear now (with a button to save it as a new combat set), or, once a set is picked
// in the table, the items of that set. On the right, a table of your combat sets (searchable by the name of a set or of one of its
// items) with how many items each has, those with fewer than 9 marked incomplete (the game takes an item out of a set when you no
// longer have it), and the counters: saved, incomplete, and the most the game lets you have.
// The game gives no number for that last one. "Find the maximum" saves your equipped gear as temporary sets, one after the other,
// until the game stops adding them, remembers the number and deletes the temporary ones. The ids of those are kept while it runs,
// so that if the page is closed half way, the next time the window opens it offers to delete what was left.
// It all goes through the game's own forms (cmd=profile&subcmd=managecombatset: Use, Delete; a new set sends dosavecombatset with its name),
// and the sets and what you have come from the same app calls the game's own pages use.
const MAX_KEY = 'combatMax'; // { max, at }
const TEMP_KEY = 'combatTemp'; // [ids] of the temporary sets of a search that did not end
const SNAP_KEY = 'combatSnap'; // { set id: [[item's own id, item id], ...] }: what each set held when it was last seen whole
const MAX_TRIES = 600;

const attr = (text) => esc(text).replace(/"/g, '&quot;');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (key, fallback) => { try { const v = JSON.parse(recall(key)); return v == null ? fallback : v; } catch (e) { return fallback; } };

const appJson = (subcmd) => new Promise((resolve) => {
  $.ajax({ url: withFst('/app.php?cmd=profile&subcmd=' + subcmd + '&browser=1&v=9'), dataType: 'json', cache: false, success: resolve, error: () => resolve(null) });
});

// the game's form: submit is Use, Delete or Save; the id of a new set is -1, and then `name` is its name. -> { ok, html } or { ok: false, m }
const fstOf = () => { try { return new URL(withFst('/index.php'), location.href).searchParams.get('fst') || ''; } catch (e) { return ''; } };
const manage = (submit, id, name) => new Promise((resolve) => {
  $.ajax({
    url: withFst('/index.php'),
    method: 'POST',
    // a new set is two steps in the game: Save (with -1) leads to a page that asks for the name, and its form sends dosavecombatset
    data: submit === 'Save' && id === -1 ? { fst: fstOf(), cmd: 'profile', subcmd: 'dosavecombatset', name } : { fst: fstOf(), cmd: 'profile', subcmd: 'managecombatset', combatSetId: id, submit },
    dataType: 'html',
    success: (html) => resolve({ ok: true, html }),
    error: (xhr, status, err) => resolve({ ok: false, m: 'The request failed (' + (err || status) + ').' }),
  });
});
// what the game said back, when it put it in a message box
function messageOf(html) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const el = doc.querySelector('.notification-message, .notification, #errorMessage, .error-message, .message-error');
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  } catch (e) { return ''; }
}

// Save on a set that exists may ask for a name first, like a new one does: the form it shows (dosavecombatset) is then sent with the
// set's own name. -> the fields to send, or null when the page has no such form
function nameForm(html, name) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const sub = doc.querySelector('input[name="subcmd"][value="dosavecombatset"]');
    if (!sub) return null;
    const data = {};
    (sub.closest('form') || doc).querySelectorAll('input[name]').forEach((i) => { if (i.type === 'hidden' || i.type === 'text') data[i.name] = i.value; });
    Array.from(doc.querySelectorAll('input[name]')).forEach((i) => { if ((i.type === 'hidden' || i.type === 'text') && !(i.name in data)) data[i.name] = i.value; });
    data.name = name;
    data.fst = fstOf();
    return data;
  } catch (e) { return null; }
}

// item id -> { n, slot, q } from data/gear.json: for what the backpack data does not know (what you wear)
let gearLoading = null;
function loadGear() {
  if (!gearLoading) {
    gearLoading = fetch(info.base + 'data/gear.json')
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((j) => new Map(j.items.map(([id, n, q, t]) => [id, { n, slot: t, q }])))
      .catch(() => { gearLoading = null; return new Map(); });
  }
  return gearLoading;
}

// The game takes an item out of a combat set when you no longer have it, so a copy of every set is kept in this browser, to tell
// what went missing. A set that only lost items keeps its copy and the lost ones are `lost`; one that has an item the copy did not
// (you changed the set) or that has them all again becomes the new copy. "Forget" (forgetLost) accepts a set as it is now.
// -> sets, each with `lost`: [{ a, b }]
function remembered(sets) {
  const snap = readJson(SNAP_KEY, {});
  const next = {};
  sets.forEach((s) => {
    const was = Array.isArray(snap[s.id]) ? snap[s.id] : null;
    const now = new Set(s.items.map((x) => x.a));
    let keep = s.items.map((x) => [x.a, x.b]);
    s.lost = [];
    if (was && s.items.every((x) => was.some((w) => w[0] === x.a))) {
      s.lost = was.filter((w) => !now.has(w[0])).map((w) => ({ a: w[0], b: w[1] }));
      if (s.lost.length) keep = was;
    }
    next[s.id] = keep;
  });
  remember(SNAP_KEY, JSON.stringify(next));
  return sets;
}
function forgetLost(set, items) {
  const snap = readJson(SNAP_KEY, {});
  snap[set.id] = items.map((x) => [x.a, x.b]);
  remember(SNAP_KEY, JSON.stringify(snap));
}

// the game's combat sets, for the Loadout Builder: [{ id, name, items: [{ a: the item's own id, b: its item id }], lost }], or null
export async function readCombatSets() {
  const cs = await appJson('viewcombatset');
  if (!cs || !cs.r) return null;
  return remembered(cs.r.map((s) => ({ id: s.id, name: s.name, items: s.items.map((x) => ({ a: x.a, b: x.b })) })));
}

// for the export of the settings: every set with all it should hold (what went missing too), or null when they cannot be read
export async function exportCombatSets() {
  const [sets, bag] = await Promise.all([readCombatSets(), fetchBagData()]);
  if (!sets) return null;
  const names = new Map(((bag && bag.items) || []).map((x) => [x.a, x.n]));
  return sets.map((s) => ({ id: s.id, name: s.name,
    items: s.items.concat(s.lost).map((x) => Object.assign({ inv: x.a, item: x.b }, names.has(x.a) ? { name: names.get(x.a) } : {})) }));
}
const CSS = (() => {
  const s = '.fsbCsWin ';
  return s + '*{box-sizing:border-box;}' +
    s + '.csMain{flex:1;min-height:0;display:flex;background:var(--fst-paper-2, #e9d3a0);}' +
    s + '.csSide{width:236px;flex:none;display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px;border-right:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);overflow-y:auto;}' +
    s + '.csSide h4{margin:0;font-size:13px;text-align:center;overflow-wrap:anywhere;}' +
    s + '.csRight{flex:1;min-width:0;display:flex;flex-direction:column;}' +
    s + '.csBar{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:7px 8px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);}' +
    s + '.csChip{display:inline-block;padding:0 7px;background:var(--fst-paper-2, #e9d3a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:9px;line-height:18px;white-space:nowrap;}' +
    s + '.csChip.bad{background:var(--fst-cf2c4b8, #f2c4b8);border-color:#a00000;color:#7a0000;}' +
    s + '.csScroll{flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
    s + '.csSide{scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
    s + '::-webkit-scrollbar{width:9px;height:9px;}' + s + '::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);border-radius:4px;box-shadow:inset 0 0 2px color-mix(in srgb, var(--fst-dark, #201703) 60%, transparent);}' +
    s + '::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;}' + s + '::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}' +
    s + 'table{width:100%;border-collapse:collapse;}' +
    s + 'th{position:sticky;top:0;z-index:1;padding:3px 8px;background:var(--fst-gold-3, #c9a869);text-align:left;cursor:pointer;user-select:none;white-space:nowrap;}' +
    s + 'th.num,' + s + 'td.num{text-align:right;}' +
    s + 'td{padding:3px 8px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 13.3%, transparent);}' +
    s + 'tbody tr{cursor:pointer;}' + s + 'tbody tr:hover td{background:var(--fst-paper-1, #f3e2b8);}' + s + 'tbody tr.sel td{background:var(--fst-cd9bd82, #d9bd82);}' +
    s + 'td.bad{color:#a00000;font-weight:bold;}' + s + 'td.ok{color:#2f6a0a;}' +
    s + '.csTag{margin-left:6px;padding:0 5px;background:#c9dc9a;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;font-size:10px;font-weight:bold;}' +
    s + '.csBtn{cursor:pointer;background:var(--fst-paper-2, #e9d3a0);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:2px 9px;font:12px Arial,sans-serif;box-shadow:0 0 2px #00000066;}' +
    s + '.csBtn:hover:not(:disabled){background:var(--fst-cf6e6bd, #f6e6bd);}' + s + '.csBtn:disabled{opacity:.5;cursor:default;}' +
    s + '.csBtn.go{padding:4px 10px;font-weight:bold;background:#c9dc9a;}' + s + '.csBtn.go:hover:not(:disabled){background:#d6e8a8;}' +
    s + '.csBtn.del{background:var(--fst-cf2c4b8, #f2c4b8);}' + s + '.csBtn.del:hover:not(:disabled){background:var(--fst-cf7d3c9, #f7d3c9);}' +
    s + '.csIn{background:var(--fst-paper, #f6e8c4);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:2px 6px;font:12px Arial,sans-serif;width:190px;max-width:100%;}' +
    s + '.csSw{display:inline-flex;align-items:center;gap:6px;cursor:pointer;}' +
    s + '.csGear{display:grid;grid-template-columns:repeat(3,60px);gap:10px;align-items:center;justify-items:center;padding:2px;}' +
    s + '.csTile{position:relative;display:flex;align-items:center;justify-content:center;width:60px;height:60px;border-radius:2px;background:rgba(70,76,84,.25);box-shadow:inset 0 0 0 1px rgba(70,76,84,.45),0 1px 2px rgba(0,0,0,.3);}' +
    s + '.csTile.tall{height:90px;}' + s + '.csTile.small{width:45px;height:45px;}' + s + '.csTile img{display:block;max-width:100%;max-height:100%;cursor:help;}' +
    s + '.csTile .csDia{position:absolute;left:50%;top:-2px;margin-left:-4.5px;z-index:1;display:block;width:9px;height:9px;transform:rotate(45deg);box-shadow:0 0 0 1px #000;}' +
    s + '.csTile.empty{background:rgba(0,0,0,.08);box-shadow:inset 0 0 0 1px rgba(0,0,0,.2);}' +
    s + '.csTile.out{background:rgba(160,0,0,.18);box-shadow:inset 0 0 0 1px #a00000;}' + s + '.csTile.out img{opacity:.35;}' +
    emptyTileCss('.fsbCsWin', 'csTile') +
    s + '.csNote{width:100%;line-height:1.4;font-size:11px;}' + s + '.csNote.bad,' + s + '.csNote .bad{color:#a00000;}' +
    s + '.csOver{display:flex;gap:6px;width:100%;}' + s + '.csOver select{flex:1;min-width:0;width:auto;}' +
    s + '.csBtns{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;}' +
    s + '.csMsg{flex:none;min-height:18px;padding:4px 8px;border-top:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);line-height:1.35;}' + s + '.csMsg.bad{color:#a00000;font-weight:bold;}' +
    s + '.csEmpty{padding:24px 12px;text-align:center;opacity:.8;}' +
    '@media (max-width:720px){' + s + '.csMain{flex-direction:column;overflow-y:auto;}' + s + '.csSide{width:auto;border-right:0;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);overflow:visible;}' + s + '.csScroll{min-height:240px;}}';
})();

export function initCombatSets() {
  if (window.top !== window.self || !loadSettings().combatSets) return;
  // the link of the game opens its own drop-down: a click on it opens this window instead
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href*="toggleCombatSetManagement"]');
    if (!a) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openCombatSets();
  }, true);
}

function openCombatSets() {
  if (!document.getElementById('fsbCsStyle')) {
    const st = document.createElement('style');
    st.id = 'fsbCsStyle';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  useToggleStyle();
  let closed = false;
  let changed = false;
  const win = openWindow({
    id: 'combatsets', title: 'Combat Sets', width: 860, height: 640, className: 'fsbCsWin',
    onClose: () => { closed = true; if (changed) location.reload(); },
  });
  if (!win.isNew) return;
  const el = win.body;
  el.innerHTML = '<div class="csMain"><div class="csSide"></div><div class="csRight"><div class="csBar"></div><div class="csScroll"></div><div class="csMsg"></div></div></div>';
  const side = el.querySelector('.csSide');
  const bar = el.querySelector('.csBar');
  const scroll = el.querySelector('.csScroll');
  const msg = el.querySelector('.csMsg');

  let sets = []; // [{ id, name, items: [item], missing, worn }]
  let wornItems = [];
  let selected = null; // the id of the set shown on the left; null: what you wear now
  let query = '';
  let onlyIncomplete = false;
  let sortKey = 'name';
  let sortDir = 1;
  let busy = false;
  let stop = false;
  let note = '';
  let draftName = '';
  let max = readJson(MAX_KEY, null);
  let leftover = readJson(TEMP_KEY, []);

  const say = (text, bad) => { if (closed) return; msg.className = 'csMsg' + (bad ? ' bad' : ''); msg.innerHTML = text; };
  const setBusy = (b) => { busy = b; draw(); };

  // ---------- data ----------
  async function load() {
    const [cs, inv, bag, gear] = await Promise.all([appJson('viewcombatset'), appJson('loadinventory'), fetchBagData(), loadGear()]);
    if (!cs || !cs.r || !inv || !inv.r || !bag) throw new Error('your combat sets or items could not be loaded');
    remembered(cs.r);
    const worn = inv.r.equipment;
    const wornList = Array.isArray(worn) ? worn : Object.values(worn || {});
    const bagBy = new Map(bag.items.map((i) => [i.a, i]));
    const describe = (x) => {
      const b = bagBy.get(x.a);
      const g = gear.get(x.b);
      const slot = b && typeof b.t === 'number' && b.t >= 0 && b.t < SLOTS.length ? b.t : g ? g.slot : -1;
      return { a: x.a, b: x.b, name: (b && b.n) || (g && g.n) || 'Item #' + x.b, slot, q: b && typeof b.r === 'number' ? b.r : g ? g.q : -1, gone: false };
    };
    wornItems = wornList.map(describe);
    const key = (list) => list.map((i) => i.a).sort((p, q) => p - q).join(',');
    const wornKey = key(wornItems);
    sets = cs.r.map((s) => {
      const items = s.items.map(describe);
      const lost = s.lost.map((x) => Object.assign(describe(x), { gone: true })); // the copy knows them, the game does not
      return { id: s.id, name: s.name, items: items.concat(lost), lost, count: items.length, missing: Math.max(0, SLOTS.length - items.length), worn: items.length > 0 && key(items) === wornKey };
    });
    if (selected !== null && !sets.some((s) => s.id === selected)) selected = null;
    if (max && sets.length > max.max) { max = { max: sets.length, at: max.at }; remember(MAX_KEY, JSON.stringify(max)); }
    leftover = readJson(TEMP_KEY, []).filter((id) => sets.some((s) => s.id === id));
    remember(TEMP_KEY, JSON.stringify(leftover));
  }
  async function reload() {
    try { await load(); } catch (e) { say(esc(e.message), true); }
    draw();
  }

  // ---------- the panel on the left ----------
  const dia = (it) => (it.q >= 0 ? '<i class="csDia" style="background:' + (RARITIES[it.q] || ['', '#888'])[1] + '" title="' + attr((RARITIES[it.q] || [''])[0]) + '"></i>' : '');
  function gridHtml(items) {
    const placed = new Set();
    const tiles = GRID.map((slot) => {
      const it = items.find((i) => i.slot === slot);
      const size = TALL.includes(SLOTS[slot]) ? ' tall' : SMALL.includes(SLOTS[slot]) ? ' small' : '';
      if (!it) return '<div class="csTile empty at' + SLOTS[slot] + size + '" title="' + attr(SLOTS[slot] + ': nothing') + '"></div>';
      placed.add(it);
      const tip = 'fetchitem.php?item_id=' + it.b + '&amp;inv_id=' + (it.gone ? -1 : it.a) + '&amp;t=2&amp;p=-1';
      return '<div class="csTile' + size + (it.gone ? ' out' : '') + '"><img class="tip-dynamic" data-tipped="' + tip + '" src="' + CDN + 'items/' + it.b + '.gif" alt="' + attr(SLOTS[slot] + ': ' + it.name) + '">' + dia(it) + '</div>';
    }).join('');
    const rest = items.filter((i) => !placed.has(i));
    return '<div class="csGear">' + tiles + '</div>' + (rest.length ? '<div class="csNote">Not shown above: ' + rest.map((i) => '<span>' + esc(i.name) + '</span>').join(', ') + '</div>' : '');
  }
  function drawSide() {
    const set = selected === null ? null : sets.find((s) => s.id === selected);
    const items = set ? set.items : wornItems;
    let h = '<h4>' + (set ? esc(set.name) : 'Equipped now') + '</h4>' + gridHtml(items);
    if (set && !set.count) h += '<div class="csNote bad">This set has no items.</div>';
    else if (set && set.missing) h += '<div class="csNote bad">Incomplete: ' + set.count + ' of ' + SLOTS.length + ' items. The game takes an item out of a set when you no longer have it.</div>';
    else if (set) h += '<div class="csNote">All ' + set.count + ' items' + (set.worn ? ', equipped now.' : '.') + '</div>';
    if (set && set.lost.length) h += '<div class="csNote bad">Lost since this set was last seen whole (red above): ' + set.lost.map((i) => esc(i.name)).join(', ') + '. <button type="button" class="csBtn" data-act="forget" title="Treat the set as it is now: these items stop being listed">Forget them</button></div>';
    else h += '<div class="csNote">' + items.length + (items.length === 1 ? ' item' : ' items') + ' equipped. Saving makes a new combat set of them.</div><input type="text" class="csIn csName" maxlength="40" placeholder="Name of the new set" value="' + attr(draftName) + '"' + (busy ? ' disabled' : '') + '>';
    if (note) h += '<div class="csNote">' + note + '</div>';
    if (!set && sets.length) h += '<div class="csOver"><select class="csIn csPick" aria-label="Combat set to overwrite">' + sets.map((s) => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('') + '</select><button type="button" class="csBtn" data-act="over" title="Replaces the items of that set with what you wear now"' + (busy || !items.length ? ' disabled' : '') + '>Overwrite</button></div>';
    h += '<div class="csBtns">' + (set
      ? '<button type="button" class="csBtn go" data-act="use"' + (busy || set.worn ? ' disabled' : '') + '>Use this set</button>' + (set.lost.length ? '<button type="button" class="csBtn go" data-act="repair" title="Equips the set and the items that came back, then saves them over the set"' + (busy ? ' disabled' : '') + '>Repair</button>' : '') + '<button type="button" class="csBtn del" data-act="del"' + (busy ? ' disabled' : '') + '>Delete</button><button type="button" class="csBtn" data-act="now">Show what I wear</button>'
      : '<button type="button" class="csBtn go" data-act="save"' + (busy || !items.length ? ' disabled' : '') + '>Save as a new combat set</button>') + '</div>';
    side.innerHTML = h;
  }

  // ---------- the counters and the table ----------
  function drawBar() {
    const incomplete = sets.filter((s) => s.missing).length;
    const free = max ? Math.max(0, max.max - sets.length) : null;
    const when = max && max.at ? 'Measured ' + new Date(max.at).toLocaleDateString() + '. It grows when you buy Combat Sets upgrades; measure again then.' : 'Not measured yet.';
    bar.innerHTML = '<span class="csChip" title="Combat sets saved in the game">Saved <b>' + sets.length + '</b></span>' +
      '<span class="csChip' + (incomplete ? ' bad' : '') + '" title="Sets with fewer than ' + SLOTS.length + ' items: the game takes an item out of a set when you no longer have it">Incomplete <b>' + incomplete + '</b></span>' +
      '<span class="csChip" title="' + attr(when) + '">Max <b>' + (max ? max.max : '?') + '</b>' + (free !== null ? ' (' + free + ' free)' : '') + '</span>' +
      (busy ? '<button type="button" class="csBtn" data-act="stop">Stop</button>' : '<button type="button" class="csBtn" data-act="max" title="Saves your equipped gear as temporary sets until the game refuses one, then deletes them">Find the maximum</button>') +
      '<input type="search" class="csIn" placeholder="Search sets and items" value="' + attr(query) + '" style="margin-left:auto">' +
      '<label class="csSw">' + toggleHtml('data-only', onlyIncomplete) + 'Only incomplete</label>' +
      (leftover.length ? '<div style="flex-basis:100%" class="csNote bad">' + leftover.length + ' temporary set' + (leftover.length === 1 ? '' : 's') + ' of an earlier search ' + (leftover.length === 1 ? 'is' : 'are') + ' still saved. <button type="button" class="csBtn del" data-act="clean"' + (busy ? ' disabled' : '') + '>Delete ' + (leftover.length === 1 ? 'it' : 'them') + '</button></div>' : '');
  }
  const visible = () => {
    const q = query.trim().toLowerCase();
    const list = sets.filter((s) => (!onlyIncomplete || s.missing) && (!q || s.name.toLowerCase().includes(q) || s.items.some((i) => i.name.toLowerCase().includes(q))));
    const val = { name: (s) => s.name.toLowerCase(), items: (s) => s.count, status: (s) => s.missing };
    return list.sort((a, b) => { const x = val[sortKey](a); const y = val[sortKey](b); return (x < y ? -1 : x > y ? 1 : 0) * sortDir || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1); });
  };
  function drawTable() {
    const list = visible();
    const arrow = (k) => (sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : '');
    scroll.innerHTML = list.length
      ? '<table><thead><tr><th data-sort="name">Name' + arrow('name') + '</th><th class="num" data-sort="items">Items' + arrow('items') + '</th><th data-sort="status">Status' + arrow('status') + '</th></tr></thead><tbody>' +
        list.map((s) => '<tr data-id="' + s.id + '"' + (s.id === selected ? ' class="sel"' : '') + '><td>' + esc(s.name) + (s.worn ? '<span class="csTag">equipped</span>' : '') + '</td><td class="num">' + s.count + '</td>' +
          (s.missing ? '<td class="bad"' + (s.lost.length ? ' title="' + attr('Lost: ' + s.lost.map((i) => i.name).join(', ')) + '"' : '') + '>' + (s.count ? 'Incomplete (' + s.missing + ' missing' + (s.lost.length ? ': ' + s.lost.map((i) => esc(i.name)).join(', ') : '') + ')' : 'Empty') + '</td>' : '<td class="ok">Complete</td>') + '</tr>').join('') + '</tbody></table>'
      : '<div class="csEmpty">' + (sets.length ? 'No combat set matches.' : 'You have no combat sets yet. Save what you wear on the left.') + '</div>';
  }
  function draw() {
    if (closed) return;
    drawSide();
    drawBar();
    drawTable();
  }

  // ---------- actions ----------
  // the game's dialog, which shows the markup of the question (fsConfirm would print its tags)
  const ask = (text, yes) => {
    if (!$('#dialog_msg').length || typeof $('#dialog_msg').dialog !== 'function') { if (window.confirm(text.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]*>/g, ''))) yes(); return; }
    openDialog({ title: 'Please confirm', buttons: [
      { text: 'Cancel', click: function () { $(this).dialog('close'); } },
      { text: 'OK', click: function () { $(this).dialog('close'); yes(); } },
    ] }, '<div style="text-align:center">' + text + '</div>');
  };
  async function run(label, submit, id, name) {
    setBusy(true);
    say(label);
    const r = await manage(submit, id, name);
    changed = true;
    await reload();
    setBusy(false);
    return r;
  }
  async function saveNew() {
    const input = side.querySelector('.csName');
    const name = input ? input.value.trim() : '';
    if (!name) { say('Type a name for the new combat set first.', true); if (input) input.focus(); return; }
    const before = new Set(sets.map((s) => s.id));
    const r = await run('Saving what you wear as a new combat set...', 'Save', -1, name);
    const made = sets.find((s) => !before.has(s.id));
    if (made) { draftName = ''; selected = made.id; draw(); say('Saved as <b>' + esc(made.name) + '</b>.'); } else say(esc(!r.ok ? r.m : messageOf(r.html) || 'The game did not add a combat set. You may have reached the maximum.'), true);
  }
  async function useSet(set) {
    const r = await run('Equipping ' + esc(set.name) + '...', 'Use', set.id);
    const now = sets.find((s) => s.id === set.id);
    if (r.ok && now && now.worn) say('<b>' + esc(set.name) + '</b> is equipped now. The page updates when you close this window.'); else say(esc(!r.ok ? r.m : messageOf(r.html) || 'The game did not equip the set.'), true);
  }
  // Save on a set that exists, with what you wear now. -> { ok, m }
  async function overwriteWith(set) {
    const r = await manage('Save', set.id);
    if (!r.ok) return r;
    const form = nameForm(r.html, set.name);
    if (!form) return { ok: true, html: r.html };
    return new Promise((resolve) => {
      $.ajax({ url: withFst('/index.php'), method: 'POST', data: form, dataType: 'html', success: (html) => resolve({ ok: true, html }), error: (x, s, e) => resolve({ ok: false, m: 'The request failed (' + (e || s) + ').' }) });
    });
  }
  const sameItems = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const wornIds = async () => {
    const inv = await appJson('loadinventory');
    const w = inv && inv.r && inv.r.equipment;
    return w ? (Array.isArray(w) ? w : Object.values(w)) : null;
  };
  function overwriteSet() {
    const pick = side.querySelector('.csPick');
    const set = pick && sets.find((s) => s.id === Number(pick.value));
    if (!set) return;
    ask('Replace the items of the combat set <b>' + esc(set.name) + '</b> with what you wear now?', async () => {
      const count = sets.length;
      setBusy(true);
      say('Saving over ' + esc(set.name) + '...');
      const r = await overwriteWith(set);
      changed = true;
      await reload();
      setBusy(false);
      const now = sets.find((s) => s.id === set.id);
      const worn = wornItems.map((i) => i.a);
      if (now && sets.length === count && sameItems(now.items.filter((i) => !i.gone).map((i) => i.a), worn)) { selected = set.id; draw(); say('<b>' + esc(set.name) + '</b> now holds what you wear.'); } else say(esc(!r.ok ? r.m : messageOf(r.html) || 'The set does not hold what you wear now: the game did not overwrite it.'), true);
    });
  }
  // a set with items it lost, which are back in your backpack: wear it, wear them, save the result over the set, wear what you had
  function repairSet(set) {
    const names = (list) => list.map((i) => esc(i.name)).join(', ');
    ask('Repair <b>' + esc(set.name) + '</b>? This equips the set and then ' + names(set.lost) + ', saves what you wear over the set, and puts your previous combat set back on if you were wearing one.', async () => {
      setBusy(true);
      say('Looking for the lost items in your backpack...');
      const bag = await fetchBagData();
      // by item id: an item's own id changes whenever it is sent to someone or to the guild
      const free = bag ? bag.items.slice() : [];
      const found = set.lost.map((l) => { const at = free.findIndex((x) => x.b === l.b); return { l, item: at === -1 ? null : free.splice(at, 1)[0] }; });
      const away = found.filter((f) => !f.item).map((f) => f.l);
      const back = found.filter((f) => f.item).map((f) => ({ name: f.l.name, b: f.l.b, a: f.item.a }));
      if (!bag || away.length) { setBusy(false); say(esc(!bag ? 'Your backpack could not be read.' : 'Not in your backpack (yet): ') + (bag ? names(away) : ''), true); return; }
      const prior = sets.find((s) => s.worn && s.id !== set.id);
      changed = true;
      say('Equipping ' + esc(set.name) + '...');
      await manage('Use', set.id);
      for (let i = 0; i < back.length; i += 1) {
        say('Equipping ' + esc(back[i].name) + '...');
        const r = await bagRequest({ subcmd: 'equipitem', inventory_id: back[i].a });
        if (r && r.r === 1) { await reload(); setBusy(false); say('Could not equip ' + esc(back[i].name) + ': ' + esc(r.m || 'the game refused') + '. Nothing was saved.', true); return; }
      }
      const worn = await wornIds();
      if (!worn || !back.every((i) => worn.some((x) => x.a === i.a))) { await reload(); setBusy(false); say('The recovered items are not equipped, so nothing was saved.', true); return; }
      say('Saving over ' + esc(set.name) + '...');
      const r = await overwriteWith(set);
      await reload();
      const now = sets.find((s) => s.id === set.id);
      const fixed = r.ok && now && !now.lost.length && now.count >= set.count + back.length;
      if (fixed && prior) { say('Putting ' + esc(prior.name) + ' back on...'); await manage('Use', prior.id); await reload(); }
      setBusy(false);
      if (fixed) { selected = set.id; draw(); say('<b>' + esc(set.name) + '</b> is repaired: ' + now.count + ' items' + (prior ? '; ' + esc(prior.name) + ' is back on.' : '. It is what you wear now.')); } else say(esc(!r.ok ? r.m : messageOf(r.html) || 'The set was not repaired. It may need to be saved over by hand.'), true);
    });
  }
  function deleteSet(set) {
    ask('Delete the combat set <b>' + esc(set.name) + '</b>? Your items are not touched.', async () => {
      const r = await run('Deleting ' + esc(set.name) + '...', 'Delete', set.id);
      if (!sets.some((s) => s.id === set.id)) { selected = null; draw(); say('Deleted <b>' + esc(set.name) + '</b>.'); } else say(esc(!r.ok ? r.m : messageOf(r.html) || 'The game did not delete the set.'), true);
    });
  }
  async function deleteIds(ids) {
    for (let i = 0; i < ids.length; i += 1) {
      say('Deleting temporary set ' + (i + 1) + ' of ' + ids.length + '...');
      await manage('Delete', ids[i]);
      await sleep(150);
    }
    changed = true;
    await reload();
  }
  async function cleanLeftover() {
    setBusy(true);
    const ids = leftover.slice();
    await deleteIds(ids);
    setBusy(false);
    say(leftover.length ? 'Some temporary sets could not be deleted: ' + leftover.length + ' left.' : 'The temporary sets are deleted.', !!leftover.length);
  }
  async function findMax() {
    setBusy(true);
    stop = false;
    const before = new Set(sets.map((s) => s.id));
    const created = [];
    let reached = false;
    let why = '';
    while (!reached) {
      if (stop) { why = 'Stopped before the game refused a set, so the maximum is not known yet.'; break; }
      if (created.length >= MAX_TRIES) { why = 'No limit reached after ' + MAX_TRIES + ' sets; stopped.'; break; }
      say('Saving temporary set ' + (created.length + 1) + '... (' + (before.size + created.length) + ' sets now)');
      const r = await manage('Save', -1, 'Toolkit temp ' + (created.length + 1));
      const cs = await appJson('viewcombatset');
      if (!cs || !cs.r) { why = 'The sets could not be read again, so the search stopped.'; break; }
      const fresh = cs.r.map((s) => s.id).filter((id) => !before.has(id) && !created.includes(id));
      if (fresh.length) {
        created.push(...fresh);
        remember(TEMP_KEY, JSON.stringify(created));
      } else {
        reached = true;
        if (!r.ok) why = r.m;
      }
      await sleep(200);
    }
    const total = before.size + created.length;
    await deleteIds(created);
    if (reached) {
      max = { max: total, at: Date.now() };
      remember(MAX_KEY, JSON.stringify(max));
    }
    setBusy(false);
    if (reached) say('The game allows <b>' + total + '</b> combat sets. The ' + created.length + ' temporary ' + (created.length === 1 ? 'one is' : 'ones are') + ' deleted.' + (leftover.length ? ' ' + leftover.length + ' could not be deleted: use the button above.' : ''), !!leftover.length);
    else say(esc(why) + (leftover.length ? ' ' + leftover.length + ' temporary sets are still saved.' : ''), true);
  }

  // ---------- events ----------
  el.addEventListener('click', (e) => {
    const t = e.target;
    const row = t.closest('tbody tr[data-id]');
    if (row) { selected = Number(row.getAttribute('data-id')); note = ''; drawSide(); drawTable(); return; }
    const th = t.closest('th[data-sort]');
    if (th) { const k = th.getAttribute('data-sort'); if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; } drawTable(); return; }
    const b = t.closest('button[data-act]');
    if (!b || busy && b.getAttribute('data-act') !== 'stop') return;
    const set = sets.find((s) => s.id === selected);
    switch (b.getAttribute('data-act')) {
      case 'save': saveNew(); break;
      case 'use': if (set) useSet(set); break;
      case 'del': if (set) deleteSet(set); break;
      case 'now': selected = null; draw(); break;
      case 'over': overwriteSet(); break;
      case 'repair': if (set) repairSet(set); break;
      case 'forget': if (set) { forgetLost(set, set.items.filter((i) => !i.gone)); reload(); } break;
      case 'clean': cleanLeftover(); break;
      case 'stop': stop = true; say('Stopping after this set...'); break;
      case 'max':
        ask('Find the most combat sets the game lets you have?<br><br>Your equipped gear is saved as temporary combat sets, one after the other, until the game refuses one. Then every temporary set is deleted. Nothing else changes. This can take a minute.', findMax);
        break;
      default:
    }
  });
  el.addEventListener('input', (e) => { if (e.target.matches('.csName')) draftName = e.target.value; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.csName') && !busy) saveNew(); });
  el.addEventListener('input', (e) => { if (e.target.matches('input[type=search]')) { query = e.target.value; drawTable(); } });
  el.addEventListener('change', (e) => { if (e.target.matches('input[data-only]')) { onlyIncomplete = e.target.checked; drawTable(); } });

  say('Loading your combat sets...');
  reload().then(() => { if (!msg.classList.contains('bad') && !busy) say(''); });
}
