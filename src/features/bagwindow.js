/* global fsConfirm, fsAlert -- the game's own dialogs (globals of its pages) */
import { bagChanged, bagRequest, fetchBagData } from '../core/bagapi.js';
import { lockedCount, lockedSet, pruneLocks, setLocks, warnLocked } from '../core/baglocks.js';
import { createBagPanel } from '../core/bagpanel.js';
import { craftColor, filterItems, inFolder, sameKind, searchWords, useVerb } from '../core/bagrules.js';
import { setInventoryCount, inventoryCount, withFst } from '../core/game.js';
import { CRAFT_COLORS, RARITIES } from '../core/items.js';
import { wikiSearchUrl } from '../core/links.js';
import { openWindow } from '../core/modal.js';
import { SET, recall, remember } from '../core/settings.js';
import { toggleHtml, useToggleStyle } from '../core/toggle.js';
import { typeButtonsCss, typeButtonsHtml } from '../core/typebuttons.js';
import { $, esc, showInfo } from '../core/util.js';
import { openMenu } from '../core/menu.js';
import { COMPONENTS_CSS, createComponents } from './bagcomponents.js';
import { openGiftWindow } from './giftwindow.js';
import { searchSelect } from './searchselect.js';
import { openBackpackSettings } from './settingsui.js';

// ---------------------------------------------------------------- the backpack window
// The backpack icon in the bar at the top leads to the game's small "manage" page. Here it opens the backpack in a window of the
// toolkit, built from the game's own bag data: its folders, item types, search, grid, pages, item menu and selection bar, with
// everything the toolkit adds to the backpack of the profile page (the same filter panel, sort, locks and settings). Items keep
// the game's own tooltips.

const CDN = () => (window.HCS && window.HCS.defines && window.HCS.defines.cdn) || 'https://cdn2.fallensword.com/';
const FOLDER_ON = 'https://cdn2.fallensword.com/ui/misc/folder_on.png';
const FOLDER_OFF = 'https://cdn2.fallensword.com/ui/misc/folder.png';
// the same switch as the game's own Filters button, so it is open or closed in both
const FILTERS_KEY = 'filtersOpen';
const DROP_LIMIT = 250; // the game's limit for destroying at once

const SCROLLBAR = (s) =>
  s + '::-webkit-scrollbar{width:12px;height:12px;}' +
  s + '::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);box-shadow:inset 1px 0 3px color-mix(in srgb, var(--fst-dark, #201703) 40%, transparent);}' +
  s + '::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:2px solid var(--fst-gold, #d9b774);border-radius:6px;}' +
  s + '::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}' +
  s + '::-webkit-scrollbar-corner{background:var(--fst-gold, #d9b774);}';

const CSS =
  '.fsbBag{flex:1;min-height:0;display:flex;flex-direction:column;}' +
  '.fsbBagScroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:6px 10px 10px;text-align:center;}' +
  SCROLLBAR('.fsbBagScroll') +
  '.fsbBagFolders{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 4px;}' +
  '.fsbBagFolder{min-width:60px;cursor:pointer;font-size:12px;}' +
  '.fsbBagFolder img{border:0;}' +
  typeButtonsCss('.fsbBag') +
  '.fsbBag .gsTypes{justify-content:center;gap:4px;margin:8px 0;}' +
  '.fsbBag.bbOldTypes .gsCnt{display:none;}.fsbBag.bbOldTypes .gsTyp.z{opacity:1;}' +
  '.fsbBagSearch{display:flex;gap:6px;align-items:center;max-width:360px;margin:0 auto;}' +
  '.fsbBagQuery{flex:1;min-width:0;box-sizing:border-box;height:22px;padding:0 5px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent) !important;box-shadow:0 0 3px 0 #000;}' +
  '.fsbBagSearch .custombutton{border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);margin:0;}' +
  '.fsbBagPanel{max-width:360px;margin:0 auto;text-align:left;}.fsbBagPanel[hidden]{display:none;}' +
  // pages
  '.fsbBagPager{display:flex;flex-wrap:wrap;justify-content:center;gap:3px;padding:6px 0 2px;}.fsbBagPager:empty{display:none;}' +
  '.fsbBagPager a{display:inline-flex;align-items:center;justify-content:center;min-width:14px;padding:0 3px;font-size:11px;cursor:pointer;}' +
  '.fsbBagPager a.bbCur{font-weight:bold;text-decoration:underline;}' +
  '.bbModern .fsbBagPager a{box-sizing:border-box;min-width:22px;height:20px;padding:0 5px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:2px;line-height:1;' +
  'background:var(--fst-ccd9e4b, #cd9e4b);box-shadow:0 0 3px 0 #000;color:var(--fst-dark, #201703);font-weight:700;text-decoration:none;user-select:none;}' +
  '.bbModern .fsbBagPager a:hover{filter:brightness(1.12);}' +
  '.bbModern .fsbBagPager a.bbCur{background:var(--fst-c9c6f26, #9c6f26);color:var(--fst-cfff6dc, #fff6dc);box-shadow:0 0 3px 0 #000,inset 0 1px 3px rgba(0,0,0,.5);}' +
  '.bbModern .fsbBagPager a.bbOff{opacity:.4;cursor:default;pointer-events:none;box-shadow:none;}' +
  // the grid: as many 64px columns as fit
  '.fsbBagGrid{display:grid;grid-template-columns:repeat(auto-fill,64px);grid-auto-rows:114px;justify-content:center;padding-top:6px;}' +
  '.fsbBagGrid.bbSize50{zoom:.5;}.fsbBagGrid.bbSize75{zoom:.75;}' +
  '.fsbBagGrid.bbNone{display:block;padding:24px 0;}' +
  '.fsbBagSlot{box-sizing:border-box;width:64px;height:114px;padding:5px 2px 0;display:flex;flex-direction:column;align-items:center;gap:4px;}' +
  '.fsbBagItem{position:relative;display:block;width:60px;height:90px;flex:none;cursor:pointer;}' +
  '.fsbBagItem .inventory-item{display:block;width:60px;height:90px;background-position:center;background-repeat:no-repeat;}' +
  '.fsbBagItem.bbSel{background-color:rgba(0,200,0,.4) !important;box-shadow:inset 0 0 0 2px #2f6d0a !important;}' +
  '.fsbBagItem.bpLocked::after{content:"\\1F512";position:absolute;left:1px;top:1px;z-index:2;font-size:11px;line-height:1;pointer-events:none;filter:drop-shadow(0 0 1px #000);}' +
  '.fsbBagEmpty{display:block;width:60px;height:90px;border-radius:2px;background:var(--item-slot-empty-bg);box-shadow:inset 0 0 0 1px var(--item-slot-empty-edge);}' +
  '.fsbBagSlot .fsbTg{opacity:.55;}.fsbBagSlot:hover .fsbTg,.fsbBag.bbPicking .fsbBagSlot .fsbTg{opacity:1;}' +
  // the selection bar stays at the bottom of the window
  '.fsbBagMulti{flex:none;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:5px;padding:6px 10px;border-top:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);background:var(--fst-gold-3, #c9a869);}' +
  '.fsbBagMulti[hidden]{display:none;}.fsbBagMulti .bbBreak{flex-basis:100%;height:0;}' +
  '.fsbBagMulti .custombutton{margin:0;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}' +
  '.fsbBagMulti .bpBuffList{top:auto;bottom:100%;}' +
  '.fsbBagMulti .bbDestroy{background:linear-gradient(var(--fst-cd98f78, #d98f78),#b0523c) !important;border-color:#7a2a1c !important;color:var(--fst-cfff3ea, #fff3ea) !important;text-shadow:0 1px 0 rgba(60,10,0,.5);}' +
  '.fsbBag.bbBusy .fsbBagGrid,.fsbBag.bbBusy .fsbBagMulti,.fsbBag.bbBusy .fsbBagFolders{pointer-events:none;opacity:.6;cursor:progress;}' +
  COMPONENTS_CSS;

let styled = false;
function ensureStyle() {
  if (styled) return;
  styled = true;
  $('head').append('<style id="fsbBagStyle">' + CSS + '</style>');
  useToggleStyle();
}

const filtersOpen = () => recall(FILTERS_KEY) === '1';
const setFiltersOpen = (on) => remember(FILTERS_KEY, on ? '1' : '0');

// whether the player has the game's rarity pips on: the profile page's backpack knows, and it is remembered from there
const rarityBorders = () => {
  const page = window.__fsBackpack;
  if (!page || !page.options) return recall('rarityPips') !== '0';
  const on = page.options.showRarityBorders !== false;
  remember('rarityPips', on ? '1' : '0');
  return on;
};

const tipFor = (it) => 'fetchitem.php?item_id=' + it.b + '&inv_id=' + it.a + '&t=0&extra=' + (it.eq ? 9 : it.u && !it.c ? 5 : 0);

function slotHtml(it, locked, picked, borders) {
  const art = CDN() + (it.t === 15 && it.x ? 'composing/' + it.x.d + '_' + it.x.c + '.png' : 'items/' + it.b + '.gif');
  let html = '<span class="inventory-item inventory-item-size-2x3" data-inv="' + it.a + '" style="background-image:url(\'' + encodeURI(art) + '\')"></span>';
  if (borders) {
    const color = craftColor(it, CRAFT_COLORS);
    let forge = '';
    if (it.eq && it.hf > 0) forge = '<div class="item-level-indicators"><div class="item-level-row">' + '<div class="item-level-circle filled hellforge"></div>'.repeat(Math.min(5, it.hf)) + '</div></div>';
    html = '<span class="item-rarity-wrapper" data-rarity="' + (it.r || 0) + '" style="--rarity-color:' + (RARITIES[it.r || 0] || RARITIES[0])[1] + ';' + (color ? '--craft-color:' + color + ';' : '') + '">' + html + forge + '</span>';
  }
  return '<div class="fsbBagSlot"><a href="#" class="inventory-item-slot inventory-item-size-2x3 tip-dynamic fsbBagItem' + (locked ? ' bpLocked' : '') + (picked ? ' bbSel' : '') + '" data-inv="' + it.a + '" data-tipped="' + esc(tipFor(it)) + '" aria-label="' + esc(it.n).replace(/"/g, '&quot;') + '">' + html + '</a>' +
    '<label>' + toggleHtml('class="fsbBagPick" data-inv="' + it.a + '" aria-label="Select"', picked) + '</label></div>';
}

const emptySlot = '<div class="fsbBagSlot"><span class="fsbBagEmpty"></span></div>';

function pagerHtml(page, pages, modern) {
  if (pages < 2) return '';
  const link = (to, text, cls) => '<a' + (cls ? ' class="' + cls + '"' : '') + (to === null ? '' : ' data-page="' + to + '"') + '>' + text + '</a>';
  // five page numbers around the current one
  const first = Math.max(0, Math.min(page - 2, pages - 5));
  let html = link(0, '&lt;&lt;');
  if (page > 0) html += link(page - 1, '&lt;'); else if (modern) html += link(null, '&lt;', 'bbOff');
  for (let i = first; i < Math.min(pages, first + 5); i += 1) html += link(i, i + 1, i === page ? 'bbCur' : '');
  if (page < pages - 1) html += link(page + 1, '&gt;'); else if (modern) html += link(null, '&gt;', 'bbOff');
  return html + link(pages - 1, '&gt;&gt;');
}

const TOOLS = () =>
  '<a href="' + esc(withFst('/index.php?cmd=profile&subcmd=folders')) + '" data-link="folders">Folders</a>' +
  '<a href="' + esc(withFst('/index.php?cmd=profile&subcmd=dropitems')) + '" data-link="manage">Manage</a>' +
  '<button type="button" data-act="refresh" title="Refresh bag">↻</button><button type="button" data-act="gear" title="Backpack settings">⚙</button>';

function buildBag(win) {
  ensureStyle();
  const $root = $(
    '<div class="fsbBag"><div class="fsbBagScroll">' +
    '<div class="fsbBagFolders"></div><div class="fsbBagTypes"></div>' +
    '<div class="fsbBagSearch"><input type="search" class="custominput fsbBagQuery" placeholder="Search items..." autocomplete="off" aria-label="Search items">' +
    '<input type="button" class="custombutton fsbBagFilterBtn" value="Filters"></div>' +
    '<div class="fsbBagPanel"></div>' +
    '<div class="fsbBagPager fsbBagTop"></div><div class="fsbBagGrid bbNone">Loading backpack...</div><div class="fsbBagPager fsbBagBottom"></div>' +
    '<div class="fsbComp"></div>' +
    '</div><div class="fsbBagMulti" hidden></div></div>'
  ).appendTo(win.body);
  const find = (s) => $root.find(s);

  let items = null;
  let folders = [];
  let folderId = -1;
  let allFolders = false;
  let page = 0;
  let found = []; // what passes the filters, all pages
  const types = new Set();
  const picked = new Set(); // inventory ids (as text) of the selected items
  let anchor = null; // the item picked last, where Shift+click starts
  let loadSeq = 0;
  let busy = false;
  let timer = 0;

  const itemBy = (inv) => (items || []).filter((x) => String(x.a) === String(inv))[0];
  const idsOf = (list) => list.map((x) => String(x.a));
  // every item of the same kind, for the lock check of the "All" entries
  const kindIds = (it) => idsOf(items.filter((x) => x.b === it.b));
  // the ones the "All" entries of destroy and move act on: the same kind in the folder in view
  const kindHere = (it) => idsOf(sameKind(items, it).filter((x) => inFolder(x, allFolders ? (it.f > 0 ? it.f : -1) : folderId)));
  const refuseLocked = (ids, verb) => {
    const n = lockedCount(ids);
    if (n) warnLocked(n, verb);
    return n > 0;
  };

  // an extract adds a component, so they are read again whenever the bag has changed
  const components = createComponents(find('.fsbComp'), () => {
    const profile = window.__fsBackpack;
    if (profile && profile._refreshEquipped) profile._refreshEquipped(); // the profile page's own Components section
  });

  const panel = createBagPanel({
    onFilter: (now) => refilter(now),
    onSort: () => { if (items) { panel.sort(items); refilter(true); } },
    onClear: () => { types.clear(); find('.fsbBagQuery').val(''); },
    onSingle: () => {
      const first = [...types][0];
      types.clear();
      if (first !== undefined) types.add(first);
    },
  });
  find('.fsbBagPanel').append(panel.el);
  panel.paintSkin();
  const showPanel = (on) => {
    find('.fsbBagPanel').prop('hidden', !on);
    find('.fsbBagFilterBtn').val(on ? 'Filters ▴' : 'Filters ▾');
  };
  showPanel(filtersOpen());

  // ------------------------------------------------------------ drawing
  function applyDisplay() {
    $root.toggleClass('bbOldTypes', SET.typeStyle !== 'new').toggleClass('bbModern', SET.modernPager);
    find('.fsbBagGrid').removeClass('bbSize50 bbSize75').toggleClass('bbSize' + SET.size, SET.size !== 100);
  }

  function paintTitle() {
    const bar = inventoryCount();
    win.setTitle('Backpack' + (items ? ' (' + items.length + (bar ? '/' + bar[1] : '') + ')' : ''));
  }

  function paintFolders() {
    const icon = (id, name, on, title) => '<div class="fsbBagFolder" data-folder="' + id + '" role="button" tabindex="0"' + (title ? ' title="' + title + '"' : '') + '><img src="' + (on ? FOLDER_ON : FOLDER_OFF) + '" alt=""><br>' + esc(name) + '</div>';
    find('.fsbBagFolders').html(!folders.length ? '' :
      folders.map((f) => icon(esc(f.a), f.n, !allFolders && String(f.a) === String(folderId))).join('') +
      icon('all', 'All folders', allFolders, 'Show the items of every folder'));
  }

  function paintGrid() {
    const per = SET.perPage;
    const pages = Math.max(1, Math.ceil(found.length / per));
    page = Math.max(0, Math.min(page, pages - 1));
    const $grid = find('.fsbBagGrid');
    if (window.removeTooltips) window.removeTooltips();
    if (!found.length) {
      const filtered = panel.active() || types.size > 0 || find('.fsbBagQuery').val().trim() !== '';
      $grid.addClass('bbNone').text(filtered ? '[ No items match your filters ]' : '[ No items in this folder ]');
    } else {
      const locked = lockedSet();
      const borders = rarityBorders();
      const shown = found.slice(page * per, (page + 1) * per);
      $grid.removeClass('bbNone').html(shown.map((it) => slotHtml(it, locked.has(String(it.a)), picked.has(String(it.a)), borders)).join('') +
        (SET.empty ? emptySlot.repeat(per - shown.length) : ''));
    }
    const pager = pagerHtml(page, pages, SET.modernPager);
    find('.fsbBagTop').html(SET.modernPager ? pager : '');
    find('.fsbBagBottom').html(pager);
  }

  // the filters again: the grid, the type icons and their counts
  function applyFilter() {
    panel.updateAdvButton();
    if (!items) return;
    const result = filterItems(items, Object.assign(panel.criteria(), {
      words: searchWords(find('.fsbBagQuery').val()),
      types,
      folder: folders.length && !allFolders ? folderId : null,
    }));
    found = result.items;
    find('.fsbBagTypes').html('<div class="gsTypes">' + typeButtonsHtml(types, result.counts, items.map((x) => x.t)) + '</div>');
    paintGrid();
  }

  // a changed filter starts at the first page again, with nothing selected (as the game's backpack does)
  function refilter(now) {
    clearTimeout(timer);
    const run = () => {
      page = 0;
      clearSelection();
      applyFilter();
    };
    if (now) run();
    else timer = setTimeout(run, 100);
  }

  // ------------------------------------------------------------ selection
  function paintSelection() {
    find('.fsbBagItem').each(function () {
      const on = picked.has(this.getAttribute('data-inv'));
      this.classList.toggle('bbSel', on);
      $(this).closest('.fsbBagSlot').find('.fsbBagPick').prop('checked', on);
    });
    $root.toggleClass('bbPicking', picked.size > 0);
    paintMulti();
  }
  function paintMulti() {
    const $bar = find('.fsbBagMulti');
    if (!picked.size) { $bar.prop('hidden', true); return; }
    if (!$bar.children().length) {
      $bar.html('<strong class="fsbBagCount"></strong>' +
        (folders.length > 1 ? '<span>Move to:</span><span><select class="fsbBagTarget">' + folders.map((f) => '<option value="' + esc(f.a) + '">' + esc(f.n) + '</option>').join('') + '</select></span><input type="button" class="custombutton fsbBagMove" value="Move">' : '') +
        '<span class="bbBreak"></span><input type="button" class="custombutton fsbBagFrag" value="Break Down"><input type="button" class="custombutton bbDestroy" value="Destroy"><input type="button" class="custombutton fsbBagUnpick" value="Clear">');
      const select = $bar.find('select')[0];
      if (select) searchSelect(select, 'Search folder...', 'No folder matches');
    }
    $bar.find('.fsbBagCount').text(picked.size + ' selected:');
    $bar.prop('hidden', false);
  }
  function clearSelection() {
    picked.clear();
    anchor = null;
    paintSelection();
  }
  function pick(inv, on) {
    if (on) picked.add(inv); else picked.delete(inv);
    anchor = inv;
    paintSelection();
  }
  // Shift+click: everything from the item picked last to this one is selected (or unselected, when this one was selected)
  function pickRange(inv) {
    const all = idsOf(found);
    const to = all.indexOf(inv);
    let from = all.indexOf(anchor);
    if (from < 0) for (let i = all.length - 1; i >= 0 && from < 0; i -= 1) if (picked.has(all[i])) from = i;
    if (from < 0) from = to;
    const off = picked.has(inv);
    for (let i = Math.min(from, to); i <= Math.max(from, to); i += 1) { if (off) picked.delete(all[i]); else picked.add(all[i]); }
    anchor = inv;
    paintSelection();
  }

  // ------------------------------------------------------------ the bag's data
  function load() {
    loadSeq += 1;
    const seq = loadSeq;
    return fetchBagData().then((data) => {
      if (seq !== loadSeq || !$root[0].isConnected) return;
      if (!data) {
        if (!items) find('.fsbBagGrid').addClass('bbNone').text('The backpack could not be loaded. Press ↻ to try again.');
        else fsAlert('The backpack could not be refreshed. Please try again.');
        return;
      }
      const had = JSON.stringify(folders);
      items = data.items;
      folders = data.folders || [];
      if (JSON.stringify(folders) !== had) find('.fsbBagMulti').empty(); // its folder list is made again
      const owned = new Set(idsOf(items));
      Array.from(picked).forEach((id) => { if (!owned.has(id)) picked.delete(id); });
      panel.sort(items);
      pruneLocks(items);
      setInventoryCount(items.length);
      paintTitle();
      paintFolders();
      applyFilter();
      paintSelection();
    });
  }
  // after a change: this window and the profile page show the new bag (and, for equipment, the page its worn items)
  function changed(equipment) {
    const profile = window.__fsBackpack;
    if (equipment) {
      if (window.fsRefreshStats) window.fsRefreshStats();
      if (profile && profile._refreshEquipped) profile._refreshEquipped();
    }
    bagChanged();
  }

  // ------------------------------------------------------------ what can be done with items
  // one request at a time, so that a second click cannot repeat it
  function send(data, done) {
    if (busy) return;
    busy = true;
    $root.addClass('bbBusy');
    bagRequest(data).then((res) => {
      busy = false;
      $root.removeClass('bbBusy');
      if (res.r == 1) { showInfo(res.m); if (res.failed) changed(false); return; }
      done(res);
    });
  }
  const showAnswer = (res) => { if (res.m) showInfo(res.m); };

  const equip = (it) => send({ subcmd: 'equipitem', inventory_id: it.a }, () => changed(true));
  function use(it, byType) {
    // the game's own action: it shows the game's message when it refuses
    window.fsAction(Object.assign({ cmd: 'profile', subcmd: 'useitem', inventory_id: it.a }, byType ? { by_type: 1 } : {}), {
      reloadUrl: window.location.href,
      done: (res) => {
        if (res.m && window.fsToast) window.fsToast(res.m);
        changed(true);
      },
    });
  }
  const confirmUse = (it) => fsConfirm('Are you sure you want to use this item?', () => use(it, false));
  // the main action of an item, by a click or from its menu
  function useOrExtract(it, ask, byType) {
    const verb = useVerb(it, SET);
    if (verb && refuseLocked(byType ? kindIds(it) : [String(it.a)], verb)) return;
    if (ask) confirmUse(it);
    else use(it, byType);
  }
  // "Open All": one request after the other, with the game's progress window
  function openAll(it) {
    if (SET.lockUse && refuseLocked(kindIds(it), 'opened')) return;
    const n = kindIds(it).length;
    fsConfirm('Open all ' + n + ' x ' + it.n + '? The items go to your Item Mailbox, where they stay for 24 hours.', () => {
      const progress = window.fsProgress('Opening ' + it.n);
      let opened = 0;
      let left = 0;
      const finish = (problem) => {
        const text = problem
          ? problem + (opened > 0 ? ' ' + opened + ' were opened first, and their items are in your Item Mailbox.' : '')
          : 'Opened ' + opened + ' x ' + it.n + '. The items are in your Item Mailbox.' + (left > 0 ? ' ' + left + ' opening(s) are left.' : '');
        progress.finish(text, null);
        if (opened > 0) changed(true);
      };
      const next = (inv) => {
        bagRequest({ subcmd: 'useitem', inventory_id: inv, by_type: 1 }, 'POST').then((res) => {
          if (res.r != 0) { finish(res.failed ? 'The connection failed. Anything already opened is in your Item Mailbox.' : res.m || 'Something went wrong, please try again.'); return; }
          opened += res.opened;
          left = res.left;
          progress.update(opened, opened + left, 'Opened ' + opened + ' of ' + (opened + left));
          if (left > 0 && res.next && !progress.stopped) next(res.next);
          else finish();
        });
      };
      progress.update(0, n, 'Opening ' + n + ' x ' + it.n + '...');
      next(it.a);
    });
  }

  const tooMany = (ids) => {
    if (ids.length <= DROP_LIMIT) return false;
    showInfo('You can destroy at most ' + DROP_LIMIT + ' items at once.');
    return true;
  };
  // asks, then sends; the locks are checked again after the question (an item may have been locked meanwhile)
  const ask = (question, ids, data, done) => {
    if (refuseLocked(ids)) return;
    fsConfirm(question, () => { if (!refuseLocked(ids)) send(data, done); });
  };
  const removed = (res) => { clearSelection(); showAnswer(res); changed(false); };

  function destroySelected() {
    const ids = Array.from(picked);
    if (!ids.length || refuseLocked(ids) || tooMany(ids)) return;
    ask('Are you sure you want to destroy ' + ids.length + ' selected item' + (ids.length === 1 ? '' : 's') + '?', ids, { subcmd: 'dodropitems', removeIndex: ids }, removed);
  }
  function breakSelected() {
    const ids = Array.from(picked);
    if (!ids.length) return;
    ask('Are you sure you want to break down ' + ids.length + ' selected item' + (ids.length === 1 ? '' : 's') + '?', ids, { subcmd: 'dofragitems', fragIndex: ids }, removed);
  }
  const destroyOne = (it) => ask('Are you sure you want to destroy this item?', [String(it.a)], { subcmd: 'dodropitems', removeIndex: [it.a] }, removed);
  function destroyKind(it) {
    if (refuseLocked(kindIds(it))) return;
    const ids = kindHere(it);
    if (!ids.length || tooMany(ids)) return;
    ask('Are you sure you want to destroy all ' + ids.length + ' x ' + it.n + ' in this folder?', ids, { subcmd: 'dodropitems', removeIndex: ids }, removed);
  }
  const breakOne = (it) => ask('Are you sure you want to ' + (it.eq ? 'break down' : 'fragment') + ' this item?', [String(it.a)], { subcmd: 'dofragitems', fragIndex: [it.a] }, removed);
  const breakKind = (it) => ask('Are you sure you want to break down all items of this type?', kindIds(it), { subcmd: 'dofragitemstype', fragIndex: [it.a] }, removed);

  const move = (ids, folder) => {
    if (!ids.length) return;
    clearSelection();
    send({ subcmd: 'sendtofolder', inv_list: JSON.stringify(ids.map(Number)), folder_id: folder }, () => changed(false));
  };

  // ------------------------------------------------------------ the item menu (right click, or a long press)
  function itemMenu(inv, x, y) {
    const it = itemBy(inv);
    if (!it) return;
    const entries = [];
    if (it.eq) entries.push({ label: 'Equip Item', run: () => equip(it) });
    else if (it.u && !it.c) {
      if (it.t === 12) {
        entries.push({ label: 'Extract Item', run: () => useOrExtract(it, false, false) });
        entries.push({ label: 'Extract All [' + it.n + ']', run: () => useOrExtract(it, false, true) });
      } else {
        entries.push({ label: 'Use Item', run: () => useOrExtract(it, true, false) });
        if (it.t === 14) entries.push({ label: 'Open All [' + it.n + ']', run: () => openAll(it) });
      }
    }
    // Lock / Unlock: this item, or all the selected ones when it is one of them
    const locks = picked.has(inv) && picked.size > 1 ? Array.from(picked) : [inv];
    const on = !lockedSet().has(inv);
    entries.push({ label: (on ? 'Lock' : 'Unlock') + (locks.length > 1 ? ' (' + locks.length + ' items)' : ''), run: () => setLocks(locks, on) });
    entries.push({ label: 'Destroy Item', run: () => destroyOne(it) });
    entries.push({ label: 'Destroy All', run: () => destroyKind(it) });
    entries.push({ label: 'Break Down', run: () => breakOne(it) });
    entries.push({ label: 'Break Down All', run: () => breakKind(it) });
    entries.push({ label: 'Search Auction House', run: () => { window.location.href = withFst('/index.php?cmd=auctionhouse&search=' + encodeURIComponent(it.n)); } });
    entries.push({ label: 'Show in Guide', run: () => window.open('https://guide.fallensword.com/index.php?cmd=items&subcmd=view&item_id=' + encodeURIComponent(it.b), '_blank') });
    entries.push({ label: 'Show on Wiki', run: () => window.open(wikiSearchUrl(it.n), '_blank') });
    const others = folders.filter((f) => allFolders || String(f.a) !== String(folderId));
    if (folders.length > 1) {
      entries.push({ label: 'Send to Folder', sub: others.map((f) => ({ label: f.n, run: () => move([inv], f.a) })) });
      entries.push({ label: 'Send All to Folder', sub: others.map((f) => ({ label: f.n, run: () => move(kindHere(it), f.a) })) });
    }
    entries.push(null, { label: 'Cancel', run: () => {} });
    openMenu(entries, x, y, win.el);
  }

  // ------------------------------------------------------------ events
  $root.on('click', '.fsbBagItem', function (e) {
    e.preventDefault();
    const inv = this.getAttribute('data-inv');
    if (e.shiftKey) { e.stopPropagation(); pickRange(inv); return; }
    if (e.ctrlKey || e.metaKey) { e.stopPropagation(); pick(inv, !picked.has(inv)); return; }
    e.stopPropagation();
    const it = itemBy(inv);
    if (window.removeTooltips) window.removeTooltips();
    if (!it || busy) return;
    // taking from a container uses it up, so a lock that forbids using covers it
    if (it.c) { if (!(SET.lockUse && refuseLocked([String(it.a)], 'opened'))) openGiftWindow(it, () => changed(true)); }
    else if (it.eq) equip(it);
    else useOrExtract(it, it.t === 10 || it.t === 15, false);
  });
  $root.on('mousedown', '.fsbBagItem', (e) => { if (e.shiftKey) e.preventDefault(); }); // no text selection
  $root.on('contextmenu', '.fsbBagItem', function (e) {
    e.preventDefault();
    if (window.removeTooltips) window.removeTooltips();
    if (!busy) itemMenu(this.getAttribute('data-inv'), e.clientX, e.clientY);
  });
  $root.on('change', '.fsbBagPick', function () { pick(this.getAttribute('data-inv'), this.checked); });
  $root.on('click', '.fsbBagPager a[data-page]', function () {
    page = +this.getAttribute('data-page');
    paintGrid();
  });
  // a folder: shows it, or takes the selected items there
  const openFolder = (value) => {
    if (value === 'all') allFolders = !allFolders;
    else {
      if (picked.size && value !== String(folderId)) { move(Array.from(picked), value); return; }
      folderId = value;
      allFolders = false;
    }
    paintFolders();
    refilter(true);
  };
  $root.on('click', '.fsbBagFolder', function () { openFolder(this.getAttribute('data-folder')); });
  $root.on('keydown', '.fsbBagFolder', function (e) {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); openFolder(this.getAttribute('data-folder')); }
  });
  $root.on('click', '.fsbBagTypes .gsTyp', function () {
    const value = this.getAttribute('data-t');
    if (value === '') types.clear();
    else if (panel.orMode()) { if (types.has(+value)) types.delete(+value); else types.add(+value); }
    else { types.clear(); types.add(+value); }
    if (window.removeTooltips) window.removeTooltips();
    refilter(true);
  });
  $root.on('input search', '.fsbBagQuery', () => refilter(false));
  $root.on('keydown', '.fsbBagQuery', function (e) {
    if (e.key === 'Escape' && this.value) { // first Esc empties the box, the next one closes the window
      e.preventDefault();
      this.value = '';
      refilter(true);
    }
  });
  $root.on('click', '.fsbBagFilterBtn', () => {
    const on = find('.fsbBagPanel').prop('hidden');
    setFiltersOpen(on);
    showPanel(on);
  });
  $root.on('click', '.fsbBagMove', () => move(Array.from(picked), find('.fsbBagTarget').val()));
  $root.on('click', '.fsbBagFrag', breakSelected);
  $root.on('click', '.fsbBagMulti .bbDestroy', destroySelected);
  $root.on('click', '.fsbBagUnpick', clearSelection);

  $(win.el).on('click', '.fsbWinTools [data-act]', function () {
    if (this.getAttribute('data-act') === 'gear') openBackpackSettings();
    else reloadAll();
  });

  // ------------------------------------------------------------ what happens elsewhere
  let again = 0;
  const reloadAll = () => { load(); components.load(); };
  const reloadSoon = () => { clearTimeout(again); again = setTimeout(reloadAll, 150); };
  const onLocks = () => {
    const locked = lockedSet();
    find('.fsbBagItem').each(function () { this.classList.toggle('bpLocked', locked.has(this.getAttribute('data-inv'))); });
  };
  const onSettings = () => {
    applyDisplay();
    panel.layout();
    refilter(true);
  };
  document.addEventListener('fsb:bagchanged', reloadSoon);
  document.addEventListener('fsb:locks', onLocks);
  document.addEventListener('fsb:bagsettings', onSettings);
  // the game changes the count in the top bar when items come or go (loot, trades): the bag is read again
  const stat = document.getElementById('statbar-inventory');
  const watch = new MutationObserver(() => {
    const bar = inventoryCount();
    if (items && bar && bar[0] !== items.length) reloadSoon();
  });
  if (stat) watch.observe(stat, { childList: true, subtree: true, characterData: true });

  applyDisplay();
  reloadAll();
  return () => {
    components.stop();
    clearTimeout(timer);
    clearTimeout(again);
    loadSeq += 1;
    watch.disconnect();
    document.removeEventListener('fsb:bagchanged', reloadSoon);
    document.removeEventListener('fsb:locks', onLocks);
    document.removeEventListener('fsb:bagsettings', onSettings);
    if (window.removeTooltips) window.removeTooltips();
  };
}

export function openBagWindow() {
  let dispose = null;
  const win = openWindow({ id: 'bag', title: 'Backpack', width: 540, height: 760, tools: TOOLS(), className: 'fsbBagWin', onClose: () => { if (dispose) dispose(); } });
  if (win.isNew) dispose = buildBag(win);
}

// the heading of the Backpack section: only your own profile page has one
function backpackHeading() {
  let el = document.getElementById('backpackContainer');
  while (el && !el.classList.contains('innerColumnHeader')) el = el.previousElementSibling;
  return el;
}

// the game's top bar stays on screen, its logo reaching a little under it: stop below that
function scrollBelowTopBar(el) {
  const header = document.querySelector('header.hc-header');
  const logo = header && getComputedStyle(header).position === 'fixed' ? header.querySelector('.hc-header-logo') : null;
  el.style.scrollMarginTop = (logo ? Math.max(0, Math.round(logo.getBoundingClientRect().bottom)) : 0) + 4 + 'px';
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function initBackpackWindow() {
  if (window.top !== window.self) return;
  document.addEventListener('click', (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // let new-tab clicks through
    const hit = e.target.closest && e.target.closest('#statbar-inventory');
    if (!hit) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // where the backpack is on the page already, go to it
    const heading = backpackHeading();
    if (heading) scrollBelowTopBar(heading);
    else openBagWindow();
  }, true);
}
