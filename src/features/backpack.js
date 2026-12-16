/* global fsAlert -- the game's own alert function (a global of its page) */
import { lockedCount, lockedSet, pruneLocks, setLocks, warnLocked } from '../core/baglocks.js';
import { createBagPanel } from '../core/bagpanel.js';
import { craftColor, filterItems, searchWords, useVerb as lockVerb } from '../core/bagrules.js';
import { CRAFT_COLORS } from '../core/items.js';
import { SET } from '../core/settings.js';
import { $ } from '../core/util.js';
import { searchSelect } from './searchselect.js';
import { openBackpackSettings } from './settingsui.js';

const DEBOUNCE_MS = 100;

const getInstance = () => $('#backpackContainer').data('hcs-backpack');

// The game's own search box (#backpack_filterName); we only change how it matches: every
// word has to appear in the name, in any order.
const getWords = () => searchWords($('#backpack_filterName').val());

// our filter panel inside the game's Filters panel
let panel = null;

// The corner triangle the game draws on equipped items (.item-rarity-wrapper::after, colour from --craft-color), here with
// the same colours as the Craft filter.
function paintCraftTriangles(bp) {
  const byInv = {};
  (bp.srcData || []).forEach((it) => { byInv[it.a] = it; });
  $('#backpackContainer .backpackItem').each(function () {
    const it = byInv[this.getAttribute('data-inv')];
    const wrap = this.parentNode;
    if (!it || !wrap || !wrap.classList.contains('item-rarity-wrapper')) return;
    const color = craftColor(it, CRAFT_COLORS);
    if (color) wrap.style.setProperty('--craft-color', color);
    else wrap.style.removeProperty('--craft-color'); // cannot be crafted: no triangle
  });
}

// Item types picked in the icon row at the top (empty = "All"). One at a time, like the
// original tabs, unless "Match any" is on. Combines with every other filter.
const typeSet = new Set();

// "All folders" acts as a pseudo-folder at the end of the folder icons. A hidden checkbox
// (#bpSearchAll) keeps its state, so the filter code only has to read that.
const FOLDER_ON = 'https://cdn2.fallensword.com/ui/misc/folder_on.png';

const FOLDER_OFF = 'https://cdn2.fallensword.com/ui/misc/folder.png';

function ensureAllFolders() {
  const $f = $('#backpackFolders');
  if (!$f.length || $('#bpAllFolders').length) return;
  $f.append(
    '<div class="backpackFolder" id="bpAllFolders" title="Show the items of every folder">' +
    '<img class="bpAllFoldersImg" src="' + FOLDER_OFF + '" alt="All folders" style="cursor:pointer;">' +
    '<br>All folders<input type="checkbox" id="bpSearchAll" style="display:none"></div>'
  );
  syncFolders();
}

// While "All folders" is on, the real folder icons look unselected.
function syncFolders() {
  const on = $('#bpSearchAll').prop('checked');
  $('#bpAllFolders img').attr('src', on ? FOLDER_ON : FOLDER_OFF);
  if (on) {
    $('#backpackFolders .backpackFolderImage').attr('src', FOLDER_OFF);
  } else {
    const bp = getInstance($('#backpackContainer')[0]);
    if (bp) $('#backpack-folder-' + bp.folderId).attr('src', FOLDER_ON);
  }
}

// Item size (CSS zoom on the item grid) and the number of items per page.
function applyDisplay(bp) {
  $('body').removeClass('bpSize50 bpSize75').toggleClass('bpTypesNew', SET.typeStyle === 'new').toggleClass('bpNoEmpty', !SET.empty).toggleClass('bpModernPager', SET.modernPager);
  if (SET.size !== 100) $('body').addClass('bpSize' + SET.size);
  if (bp) bp.options.perPage = SET.perPage;
}

// Gear icon in the backpack header, opens the settings window.
function ensureGear() {
  if ($('#bpSettingsBtn').length && $('#bpRefreshBtn').length) return;
  const $h = $('#backpack_current').closest('.innerColumnHeader');
  if (!$h.length) return;
  // Goes into the "[ Folders | Manage | X ]" list, right before the X.
  const $x = $h.find('.float_right a[href*="togglesection"]').last();
  const $gear = $('#bpSettingsBtn').length ? $() : $('<a href="#" id="bpSettingsBtn" title="Backpack settings"></a>');
  const $refresh = $('<a href="#" id="bpRefreshBtn" title="Refresh bag"></a>');
  if ($x.length) $x.before($refresh, '&nbsp;|&nbsp;', $gear, $gear.length ? '&nbsp;|&nbsp;' : '');
  else $h.children('strong').first().after($refresh, $gear);
}

// Is any filter (level, search, buttons, dropdowns, type icons) narrowing the grid?
function filtersActive() {
  return panel.active() || $('#backpack_filterSet').prop('checked') || getWords().length > 0 || typeSet.size > 0;
}

// Shows how many items each type icon would show under the current filters (and
// dims the icons with none). The type filter itself is not applied to the counts.
function updateTypeCounts(counts, total) {
  $('#backpack_tabs a.backpackTabLink').each(function () {
    const $a = $(this);
    const t = parseInt($a.attr('data-type'), 10);
    const n = t === -1 ? total : counts[t] || 0;
    const $li = $a.closest('li');
    let $badge = $li.children('.bpCount');
    if (!$badge.length) $badge = $('<span class="bpCount"></span>').appendTo($li);
    $badge.text(n > 0 ? n : '');
    $li.toggleClass('bp-empty', n === 0);
  });
}

// ---------------------------------------------------------------- patching
// what the panel's buttons do on this backpack (set in init)
let resort = () => {};
let refreshGrid = () => {};

function init(bp) {
  if (bp.__searchPatched) return;
  bp.__searchPatched = true;
  window.__fsBackpack = bp; // handy for debugging in the console

  injectUI();

  // A page reload after equip/use comes back with backpack_type=<n>: keep it as a filter.
  const startType = parseInt(bp.type, 10);
  if (!isNaN(startType) && startType !== -1) typeSet.add(startType);
  bp.type = -1;

  // The game keeps one div per item type (spinner until first clicked). We
  // render everything into the "All" grid, so the others are not needed.
  $('.backpackTab').not('#backpackTab_-1').remove();

  // 1) Replacement for _applyFilter: same rules as the original (level range from our panel rows, folder) + multi-word name search + our extra filters
  //    + optional "all folders".
  bp._applyFilter = function () {
    panel.updateAdvButton();
    // "All folders" only matters while a search or an extra filter is active;
    // otherwise the checkbox would just dump every item into the grid.
    const allFolders = $('#bpSearchAll').prop('checked');
    const found = filterItems(this.srcData || [], Object.assign(panel.criteria(), {
      setOnly: $('#backpack_filterSet').prop('checked'),
      words: getWords(),
      types: typeSet,
      folder: this.options.foldersEnabled && !allFolders ? this.folderId : null,
    }));
    updateTypeCounts(found.counts, found.total);
    const result = found.items;

    // Everything is rendered into the single "All" grid (type -1); the type
    // icons are just another filter, so no per-type tab data is needed. The order is the
    // game's own (its Sort select sorts bp.srcData).
    const tabData = [];
    if (result.length) tabData[-1] = result;

    this.tabData = tabData;
    this.type = -1;
    this._showPage(-1, this.page);
  };

  // The selection bar (#backpack-multi-options) is the game's: a searchable folder select, "Move" instead of "Go", and the
  // buttons on two rows (a line break after Move). It is only touched, never rebuilt, so this can run again and again.
  function ensureMultiBar() {
    const $bar = $('#backpack-multi-options');
    if (!$bar.length) return;
    const sel = document.getElementById('target-folder');
    if (sel) searchSelect(sel, 'Search folder...', 'No folder matches');
    $('#backpack-move-selected-button').val('Move');
    if (!$bar.children('.bpBr').length) $('<span class="bpBr"></span>').insertAfter('#backpack-move-selected-button');
  }
  ensureMultiBar();
  // the game builds the bar the first time something is selected (and again after the bag reloads)
  const origMulti = bp._updateMultiOptions.bind(bp);
  bp._updateMultiOptions = function () {
    const r = origMulti.apply(this, arguments);
    ensureMultiBar();
    return r;
  };

  // 2) Wrap _showPage: after the game renders the grid, bring our extras up to date
  //    (type icons, folder icon, header icons, the copy of the page links).
  const origShowPage = bp._showPage.bind(bp);
  bp._showPage = function (type, page) {
    type = -1; // only the "All" grid is ever rendered
    origShowPage(type, page);
    paintCraftTriangles(bp);
    if (bp.bpPaintLocks) bp.bpPaintLocks();
    if (bp.bpPruneLocks) bp.bpPruneLocks();
    ensureMultiBar();
    syncTypeIcons();
    ensureAllFolders();
    ensureGear();
    syncFolders();
    syncTopPager();

    const $tab = $('#backpackTab_' + type);
    if (!$tab.find('.backpackItemList').length) {
      $tab.html(filtersActive() ? '[ No items match your filters ]' : '[ No items in this folder ]');
    }
  };

  // Sort: the panel's select + direction button (the game's are hidden). The game's _sortData is called when the bag loads,
  // so it is replaced; bp.ordering still holds the game's number for the key.
  bp._sortData = function () {
    this.ordering = panel.sortNumber();
    panel.sort(this.srcData);
  };
  if (bp.srcData && bp.srcData.length) bp._sortData();

  // The game changes pages by itself (its own page links hide/show the page blocks, without calling _showPage).
  // Watch the grid so the copy of the page links always follows the page that is showing.
  let obsT = 0;
  const gridEl = document.getElementById('backpackTab_-1') || document.getElementById('backpackContainer');
  if (gridEl && window.MutationObserver) {
    new MutationObserver(() => {
      clearTimeout(obsT);
      obsT = setTimeout(syncTopPager, 30);
    }).observe(gridEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  // The game redraws the folder list and the header after reloading the bag (Refresh bag, Break Down, Destroy): put our
  // "All folders" icon and the header icons back whenever they are missing.
  let restoreT = 0;
  if (window.MutationObserver) {
    new MutationObserver(() => {
      if ($('#bpAllFolders').length && $('#bpSettingsBtn').length && $('#bpRefreshBtn').length) return;
      clearTimeout(restoreT);
      restoreT = setTimeout(() => { ensureAllFolders(); ensureGear(); }, 40);
    }).observe(document.body, { childList: true, subtree: true });
  }

  // The game marks the icon that is "selected"; with toggles several can be on.
  function syncTypeIcons() {
    $('.backpackTabLink').each(function () {
      const t = parseInt($(this).attr('data-type'), 10);
      const sel = t === -1 ? typeSet.size === 0 : typeSet.has(t);
      $(this).toggleClass('tab-selected', sel);
      $(this).closest('li').toggleClass('bp-on', sel);
    });
  }

  // 3) Events
  resort = () => {
    bp.page = 0;
    bp._sortData();
    bp._applyFilter();
  };
  let timer = null;
  const refresh = (immediate) => {
    clearTimeout(timer);
    const run = () => {
      bp.page = 0; // always start from the first page of the results
      bp._applyFilter();
    };
    if (immediate === true) run();
    else timer = setTimeout(run, DEBOUNCE_MS);
  };
  refreshGrid = refresh;

  // Item type icons: capture phase, so the game's own tab handler never runs.
  document.addEventListener(
    'click',
    (e) => {
      const li = e.target && typeof e.target.closest === 'function' ? e.target.closest('#backpack_tabs li.backpackTabHeader') : null;
      const a = li ? li.querySelector('a.backpackTabLink') : null;
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      const t = parseInt(a.getAttribute('data-type'), 10);
      if (isNaN(t) || t === -1) typeSet.clear(); // "All"
      else if (panel.orMode()) { if (typeSet.has(t)) typeSet.delete(t); else typeSet.add(t); }
      else { typeSet.clear(); typeSet.add(t); } // exclusive, like the original tabs
      refresh(true);
    },
    true
  );

  // "All folders" (the game's own search box filters as you type, through our _applyFilter)
  $(document).on('click', '#bpAllFolders', () => {
    $('#bpSearchAll').prop('checked', !$('#bpSearchAll').prop('checked'));
    syncFolders();
    refresh(true);
  });
  // Picking a real folder switches "All folders" off (capture phase: runs before the
  // game's own handler, which then marks the folder as selected).
  document.addEventListener(
    'click',
    (e) => {
      if (e.target && e.target.classList && e.target.classList.contains('backpackFolderImage')) {
        $('#bpSearchAll').prop('checked', false);
        $('#bpAllFolders img').attr('src', FOLDER_OFF);
      }
    },
    true
  );
  applyDisplay(bp);
  panel.updateAdvButton();

  // The level range is the panel's; the game's own "Set?" is hidden but still obeyed.
  $(document).on('input keyup change', '#backpack_filterSet', () => refresh());

  // The game leaves out "<" on the first page and ">" on the last one, so the links shift around as you page. Put a disabled
  // stand-in there instead. It is not an hcsPaginate_pageLink, so the game's click handler ignores it.
  function keepStepLinks(box) {
    const links = [...box.children];
    const nums = links.filter((a) => /^\d+$/.test(a.textContent.trim()));
    if (!nums.length) return;
    const has = (t) => links.some((a) => a.textContent.trim() === t);
    const off = (t) => {
      const a = document.createElement('a');
      a.className = 'bpPagerOff';
      a.textContent = t;
      return a;
    };
    if (!has('<')) box.insertBefore(off('<'), nums[0]);
    if (!has('>')) nums[nums.length - 1].after(off('>'));
  }

  // A copy of the page links above the grid. The copy has no handlers of its own: a click is passed on to the
  // matching link of the game's own pagination (same position), so paging behaves exactly the same.
  function syncTopPager() {
    let $t = $('#bpTopPager');
    if (!SET.modernPager) {
      $t.remove();
      $('#backpackContainer .bpPagerOff').remove();
      return;
    }
    if (!$t.length) $t = $('<div id="bpTopPager" class="bpRow"></div>').insertAfter('#backpack_filterPanel');
    const $src = $('#backpackPages_-1 > .hcsPaginate_pageLinks').first();
    if (!$src.length || !$src.children().length) { $t.empty(); return; }
    keepStepLinks($src[0]);
    const $c = $src.clone();
    $c.find('[id]').removeAttr('id');
    $c.removeClass('hcsPaginate_hidden');
    $t.empty().append($c);
  }
  $(document).on('click', '#bpTopPager a', function (e) {
    e.preventDefault();
    const idx = $('#bpTopPager a').index(this);
    const real = $('#backpackPages_-1 > .hcsPaginate_pageLinks').first().find('a').get(idx);
    if (real) real.click();
  });

  // Shift+click: select every item between the last one picked and the one clicked (or unselect them all when the clicked item
  // was selected already). The game only knows Ctrl+click and the
  // checkboxes, which toggle `backpack-selected` on the item and keep bp.selectedCount; this does the same for a whole range.
  // It runs in the capture phase so the game's own click handler (plain click = equip / use) never sees the shift-click.
  let selAnchor = null; // data-inv of the last item picked
  const itemOf = (el) => (el.classList.contains('backpackCheckbox') ? el.parentNode.querySelector('.backpackItem') : el);
  document.addEventListener('mousedown', (e) => {
    // no text selection while shift-clicking
    if (e.shiftKey && e.target.closest && e.target.closest('#backpackContainer .backpackItem, #backpackContainer .backpackCheckbox')) e.preventDefault();
  }, true);
  document.addEventListener('click', (e) => {
    const hit = e.target.closest && e.target.closest('#backpackContainer .backpackItem, #backpackContainer .backpackCheckbox');
    const item = hit && itemOf(hit);
    if (!item) return;
    if (!e.shiftKey) {
      if (e.ctrlKey || e.metaKey || hit.classList.contains('backpackCheckbox')) selAnchor = item.getAttribute('data-inv');
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const all = [...document.querySelectorAll('#backpackContainer .backpackItem')];
    const to = all.indexOf(item);
    let from = all.findIndex((x) => x.getAttribute('data-inv') === selAnchor);
    if (from < 0) { // no anchor: continue from the last selected item
      for (let i = all.length - 1; i >= 0 && from < 0; i--) if (all[i].classList.contains('backpack-selected')) from = i;
    }
    if (from < 0) from = to;
    const unselect = item.classList.contains('backpack-selected');
    let changed = 0;
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
      if (all[i].classList.contains('backpack-selected') === unselect) { all[i].classList.toggle('backpack-selected', !unselect); changed++; }
    }
    bp.selectedCount += unselect ? -changed : changed;
    bp._updateMultiOptions();
    selAnchor = item.getAttribute('data-inv');
  }, true);

  // ------------------------------------------------------------ locked items
  // A locked item cannot be destroyed or broken down, from the buttons under the bag or from the right-click menu (the game's
  // "All" entries too: they act on every item of that type). The locks are inventory ids kept in localStorage, so they stay
  // for good; a small padlock is drawn on the item. The menu is the game's jQuery contextMenu, so "Lock" / "Unlock" is
  // added to the list when it opens, and the destroy / break down entries are caught before the game's confirm box.
  const isLocked = (inv) => lockedSet().has(String(inv));
  function paintLocks() {
    const locked = lockedSet();
    $('#backpackContainer .backpackItem').each(function () {
      this.classList.toggle('bpLocked', locked.has(String(this.getAttribute('data-inv'))));
    });
  }
  bp.bpPaintLocks = paintLocks;
  bp.bpPruneLocks = () => pruneLocks(bp.srcData);
  document.addEventListener('fsb:locks', paintLocks);
  // item ids affected by an action on one item: just it, or (the "All" entries) every item of the same type
  function idsFor(inv, wholeType) {
    if (!wholeType) return [String(inv)];
    const me = (bp.srcData || []).filter((x) => String(x.a) === String(inv))[0];
    if (!me) return [String(inv)];
    return bp.srcData.filter((x) => x.b === me.b).map((x) => String(x.a));
  }

  // the item the menu was opened on
  let ctxInv = null;
  document.addEventListener('contextmenu', (e) => {
    const it = e.target.closest && e.target.closest('#backpackContainer .backpackItem');
    ctxInv = it ? it.getAttribute('data-inv') : null;
  }, true);

  // "Lock" / "Unlock" in the game's menu
  if (window.MutationObserver) {
    new MutationObserver((muts) => {
      muts.forEach((m) => m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1 || !ctxInv) return;
        const root = n.matches && n.matches('ul.context-menu-root') ? n : n.querySelector && n.querySelector('ul.context-menu-root');
        if (!root || root.querySelector('.bpLockItem')) return;
        const sel = ctxMenuTargets();
        const on = !isLocked(ctxInv);
        const li = document.createElement('li');
        li.className = 'context-menu-item bpLockItem';
        li.innerHTML = '<span>' + (on ? 'Lock' : 'Unlock') + (sel.length > 1 ? ' (' + sel.length + ' items)' : '') + '</span>';
        const before = Array.from(root.children).filter((c) => /^Destroy/.test(c.textContent.trim()))[0];
        root.insertBefore(li, before || null);
        // the plugin walks every li of the menu when it closes and reads its data (blurItem: "autoHide" of undefined), so the new
        // entry gets the same data as its neighbour
        const mate = before || root.firstElementChild;
        if (mate) $(li).data({ contextMenu: $(mate).data('contextMenu'), contextMenuRoot: $(mate).data('contextMenuRoot'), contextMenuKey: 'bpLock' });
        li.addEventListener('mouseenter', () => { Array.from(root.children).forEach((c) => c.classList.remove('context-menu-hover')); li.classList.add('context-menu-hover'); });
        li.addEventListener('mouseleave', () => li.classList.remove('context-menu-hover'));
        let done = false;
        const act = (e) => {
          if (e.button !== 0) return; // the release of the right button that opened the menu is not a pick
          e.preventDefault();
          e.stopPropagation();
          if (done) return;
          done = true;
          try { setLocks(sel, on); } finally { hideMenu(); }
        };
        li.addEventListener('mouseup', act);
        li.addEventListener('click', act);
      }));
    }).observe(document.body, { childList: true, subtree: true });
  }
  function hideMenu() {
    // the contextMenu plugin closes a menu on this event; its own 'hide' call on the trigger is the fallback
    $('ul.context-menu-root').trigger('contextmenu:hide');
    const it = document.querySelector('#backpackContainer .backpackItem[data-inv="' + ctxInv + '"]');
    if (it) { try { $(it).contextMenu('hide'); } catch (err) { /* already closed */ } }
  }
  // the item, or all selected items when it is one of them
  function ctxMenuTargets() {
    const it = document.querySelector('#backpackContainer .backpackItem[data-inv="' + ctxInv + '"]');
    if (it && it.classList.contains('backpack-selected') && bp.selectedCount > 1) {
      return $('#backpackContainer .backpack-selected').map(function () { return this.getAttribute('data-inv'); }).get();
    }
    return [String(ctxInv)];
  }

  // What each entry of the game's menu does and whether a lock stops it (use / extract only when their setting is on).
  // "Extract Item" is the game's own _useItem on a component, "All" entries act on every item of the type.
  function menuRule(label) {
    const m = /^(Destroy|Break Down)( All)?$/.exec(label);
    if (m) return { whole: !!m[2], verb: null };
    if (SET.lockUse && /^Use( Item)?$/.test(label)) return { whole: false, verb: 'used' };
    if (SET.lockUse && /^Open All/.test(label)) return { whole: true, verb: 'opened' };
    if (SET.lockExtract && label === 'Extract Item') return { whole: false, verb: 'extracted' };
    if (SET.lockExtract && /^Extract All/.test(label)) return { whole: true, verb: 'extracted' };
    return null;
  }
  // destroy / break down / use / extract in the menu: stop it before the game's "are you sure"
  ['mouseup', 'click'].forEach((type) => {
    document.addEventListener(type, (e) => {
      const li = e.target.closest && e.target.closest('ul.context-menu-list > li.context-menu-item');
      if (e.button !== 0 || !li || !ctxInv || li.classList.contains('bpLockItem')) return;
      const label = li.textContent.trim();
      const rule = menuRule(label);
      if (!rule) return;
      const n = lockedCount(idsFor(ctxInv, rule.whole));
      if (!n) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hideMenu();
      warnLocked(n, rule.verb);
    }, true);
  });
  // the buttons under the bag (act on the selected items)
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#backpack-destroy-selected-button, #backpack-frag-selected-button');
    if (!b) return;
    const n = lockedCount(bp._getSelectedInvIds().map(String));
    if (!n) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    warnLocked(n);
  }, true);
  // last guard: whatever else calls the game's own methods
  [['_destroyItem', false], ['_fragItem', false], ['_destroyItemType', true], ['_fragItemType', true]].forEach(([name, whole]) => {
    const orig = bp[name].bind(bp);
    bp[name] = function (inv) {
      const n = lockedCount(idsFor(inv, whole));
      if (n) { warnLocked(n); return undefined; }
      return orig.apply(this, arguments);
    };
  });
  // using an item (click on a potion, the "Use" link, the menu): only when the setting is on
  // components (type 12) are "extracted" by the same method, so their own setting decides
  // what a use of this item is called when a lock forbids it (null = allowed)
  function useVerb(inv) {
    if (!isLocked(inv)) return null;
    return lockVerb((bp.srcData || []).filter((x) => String(x.a) === String(inv))[0], SET);
  }
  const origUse = bp._useItem.bind(bp);
  bp._useItem = function (inv) {
    const verb = useVerb(inv);
    if (verb) { warnLocked(1, verb); return undefined; }
    return origUse.apply(this, arguments);
  };
  // a plain click on a usable item makes the game ask "Are you sure you want to use this item?": stop it before the question
  // (Ctrl / Shift / Meta clicks and the checkboxes select, they are left alone)
  document.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    const item = e.target.closest && e.target.closest('#backpackContainer .backpackItem');
    if (!item || !item.classList.contains('backpackContextMenuUsable')) return; // gear is equipped by that click, not used
    const verb = useVerb(item.getAttribute('data-inv'));
    if (!verb) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    warnLocked(1, verb);
  }, true);
  // Fallen Sword Helper's "Use" button under an item calls its own ajax, not the game's method: catch the click first
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#backpackContainer button.fastUse');
    if (!b) return;
    const first = b.parentNode && b.parentNode.parentNode && b.parentNode.parentNode.children[0];
    const verb = first && first.dataset ? useVerb(first.dataset.inv) : null;
    if (!verb) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    warnLocked(1, verb);
  }, true);
  [['_extractItemByType', 'lockExtract', 'extracted'], ['_openAllByType', 'lockUse', 'opened']].forEach(([name, flag, verb]) => {
    if (typeof bp[name] !== 'function') return;
    const orig = bp[name].bind(bp);
    bp[name] = function (inv) {
      const n = lockedCount(idsFor(inv, true));
      if (SET[flag] && n) { warnLocked(n, verb); return undefined; }
      return orig.apply(this, arguments);
    };
  });
  ['_destroySelected', '_fragSelected'].forEach((name) => {
    const orig = bp[name].bind(bp);
    bp[name] = function () {
      const n = lockedCount(bp._getSelectedInvIds().map(String));
      if (n) { warnLocked(n); return undefined; }
      return orig.apply(this, arguments);
    };
  });
  paintLocks();

  document.addEventListener('fsb:bagsettings', () => {
    applyDisplay(bp);
    panel.layout();
    bp.page = 0;
    bp._applyFilter(); // redraws the grid and the type icons
  });
  $(document).on('click', '#bpSettingsBtn', (e) => {
    e.preventDefault();
    openBackpackSettings();
  });
  // the game calls this after every change to the bag (equip, move, destroy, reload): the backpack window follows
  if (typeof bp._updateItemCount === 'function') {
    const origCount = bp._updateItemCount.bind(bp);
    bp._updateItemCount = function () {
      const r = origCount.apply(this, arguments);
      document.dispatchEvent(new CustomEvent('fsb:bagchanged', { detail: { from: 'page' } }));
      return r;
    };
  }
  // Refresh bag: asks the game for the backpack again (the same call it makes after an equip or a break down).
  $(document).on('click', '#bpRefreshBtn', (e) => {
    e.preventDefault();
    const $b = $('#bpRefreshBtn');
    if ($b.hasClass('bp-spin')) return;
    $b.addClass('bp-spin');
    bp._loadData();
    setTimeout(() => $b.removeClass('bp-spin'), 1200);
  });

  // If the data was already loaded before we patched, redraw once so our filters apply to what is on screen.
  if (bp.srcData && bp.srcData.length) bp._applyFilter();
}

function injectUI() {
  if (panel) return;

  if (!$('#bpStyle').length) {
    $('head').append(
      '<style id="bpStyle">' +
        // item type icons: the game's own sprites, each in a button frame with a gap
        'body.bpTypesNew #backpack_tabs ul{width:auto !important;max-width:100%;margin:0 auto !important;padding:0;' +
        'display:flex;flex-wrap:wrap;justify-content:center;gap:4px;list-style:none;}' +
        'body.bpTypesNew #backpack_tabs li.backpackTabHeader{position:relative;box-sizing:border-box;margin:0 !important;padding:2px;' +
        'display:block;cursor:pointer;background:var(--fst-ce6d6ab, #e6d6ab);border:2px solid var(--fst-edge-2, #8a6a3a);border-radius:4px;' +
        'box-shadow:inset 0 1px 0 rgba(255,255,255,.5);}' +
        // 18x18 crops the shadow that is baked into the right/bottom of the game's icon sprites
        'body.bpTypesNew #backpack_tabs li.backpackTabHeader a.backpackTabLink{display:block;width:18px !important;' +
        'height:18px !important;}' +
        'body.bpTypesNew #backpack_tabs li.backpackTabHeader:hover{background:var(--fst-cf0e3bf, #f0e3bf);}' +
        'body.bpTypesNew #backpack_tabs li.backpackTabHeader.bp-on{background:#c8dc86;border-color:#4f6f12;' +
        'box-shadow:inset 0 2px 4px rgba(0,0,0,.35);}' +
        'body.bpTypesNew #backpack_tabs li.backpackTabHeader.bp-empty:not(.bp-on){opacity:.4;}' +
        '.bpCount{display:none;}body.bpTypesNew .bpCount{display:block;position:absolute;right:-4px;bottom:-5px;min-width:13px;height:13px;padding:0 3px;' +
        'box-sizing:border-box;border-radius:7px;background:var(--fst-c2b2620, #2b2620);border:1px solid var(--fst-edge-2, #8a6a3a);color:#fff;' +
        'font:bold 9px/11px Arial,sans-serif;text-align:center;pointer-events:none;}' +
        'body.bpTypesNew .bpCount:empty{display:none;}' +
        // the game's own sort / level / set rows and its Clear / Apply buttons are replaced by ours
        '#backpack_filterPanel > .backpackFilterRow{display:none !important;}' +
        // a bit of room inside the game's search box
        '#backpack_filterName{box-sizing:border-box;min-height:22px;padding:0px 5px !important;}' +
        'body.bpNoEmpty .backpackSlot:has(> .backpackEmptySlot){display:none !important;}#bpTopPager{text-align:center;}' +
        // page links as rounded buttons (game links keep their own look elsewhere)
        'body.bpModernPager #backpackContainer div.hcsPaginate_pageLinks{display:flex;flex-wrap:wrap;justify-content:center;gap:3px;padding-top:4px;}' +
        'body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;' +
        'min-width:22px;height:20px;margin:0;padding:0 5px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:2px;font-size:11px;line-height:1;' +
        'background:var(--fst-ccd9e4b, #cd9e4b) repeat-x;box-shadow:0 0 3px 0 #000;color:var(--fst-dark, #201703);font-weight:700;' +
        'text-shadow:none;text-decoration:none;user-select:none;transition:background .12s,box-shadow .12s;}' +
        'body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a:hover{filter:brightness(1.12);}' +
        'body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a:active,body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a.hcsPaginate_selected{' +
        'background:var(--fst-c9c6f26, #9c6f26);border-color:color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);color:var(--fst-cfff6dc, #fff6dc);box-shadow:0 0 3px 0 #000,inset 0 1px 3px rgba(0,0,0,.5);}' +
        'body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a.bpPagerOff,body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a.bpPagerOff:hover{' +
        'opacity:.4;cursor:default;pointer-events:none;filter:none;box-shadow:none;}' +
        '#bpSettingsBtn{font-size:14px;line-height:1;text-decoration:none;cursor:pointer;color:#fff;' +
        'text-shadow:-1px 0 0 #000,0 1px 0 #000,1px 0 0 #000,0 -1px 0 #000;}' +
        '#bpSettingsBtn::before{content:"\\2699";}' +
        '#bpRefreshBtn{font-size:14px;line-height:1;text-decoration:none;cursor:pointer;color:#fff;display:inline-block;' +
        'text-shadow:-1px 0 0 #000,0 1px 0 #000,1px 0 0 #000,0 -1px 0 #000;}' +
        '#bpRefreshBtn::before{content:"\\21BB";}#bpRefreshBtn.bp-spin{animation:bpSpin .8s linear infinite;pointer-events:none;}' +
        '@keyframes bpSpin{to{transform:rotate(360deg);}}' +
        // the game's grid is 5 columns of 64px; zoomed out it gets more columns so it still fills the width
        'body.bpSize50 .backpackTabContent{zoom:.5;grid-template-columns:repeat(10,64px);}' +
        'body.bpSize75 .backpackTabContent{zoom:.75;grid-template-columns:repeat(6,64px);}' +
        // locked items: a small padlock in the corner
        '.backpackItem.bpLocked::after{content:"\\1F512";position:absolute;left:1px;top:1px;font-size:11px;line-height:1;pointer-events:none;' +
        'filter:drop-shadow(0 0 1px #000);}' +
        '#backpack_filterToggle,#backpack-multi-options .custombutton,#backpack-multi-options .bpBuffBox input{border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}' +
        '#backpack_filterName{border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent) !important;box-shadow:0 0 3px 0 #000 !important;}' +
        '#backpack_filterToggle:hover,#backpack-multi-options .custombutton:hover{filter:brightness(1.12);}' +
        // the bar that shows when items are selected: row 1 count / folder / Move, row 2 Break Down / Destroy / Clear
        '#backpack-multi-options .bpBr{display:block;height:4px;}' +
        '#backpack-multi-options .custombutton{margin:0 2px;}' +
        '#backpack-multi-options .bpBuffBox{margin-right:6px;}' +
        '#backpack-destroy-selected-button{background:linear-gradient(var(--fst-cd98f78, #d98f78),#b0523c) !important;border-color:#7a2a1c !important;' +
        'color:var(--fst-cfff3ea, #fff3ea) !important;text-shadow:0 1px 0 rgba(60,10,0,.5);}' +
        '#backpack-destroy-selected-button:hover{background:linear-gradient(var(--fst-ce6a08a, #e6a08a),#c0604a) !important;}' +
        // the game gives the grid a fixed height for 20 items; with another items-per-page it has to grow,
        // or the grid runs over the Components section below it. Game 4.4.4 also sets min-height:434px on #backpack,
        // which left a big empty space under a bag with few items, so the minimum goes too
        '#backpack,#backpackContainer .backpackTab,#backpackContainer ul.backpackItemList{height:auto !important;min-height:0 !important;}' +
      '</style>'
    );
  }

  panel = createBagPanel({
    onFilter: (now) => refreshGrid(now),
    onSort: () => resort(),
    onClear: () => {
      typeSet.clear();
      $('#backpack_filterName').val('');
      $('#backpack_filterSet').prop('checked', false);
    },
    onSingle: () => { // Match Any off: one type again
      const first = [...typeSet][0];
      typeSet.clear();
      if (first !== undefined) typeSet.add(first);
    },
  });
  ensureAllFolders();
  ensureGear();
  // Our rows (sort, level range and the filters) live inside the game's Filters panel, so the Filters button opens and closes
  // them; the game's own rows in there are hidden. The search box stays the game's.
  $('#backpack_filterPanel').append(panel.el);
  panel.paintSkin();
}

export function installBackpack() {
  // ---------------------------------------------------------------- bootstrap
  let tries = 0;
  const poll = setInterval(() => {
    tries++;
    // Not a backpack page: give up quickly. (The game's search box is the marker; it replaced the old .backpackFilter row.)
    if (!$('#backpack_filterName').length) {
      if (tries > 8) clearInterval(poll);
      return;
    }
    const bp = getInstance();
    if (bp) {
      clearInterval(poll);
      init(bp);
    } else if (tries > 60) {
      clearInterval(poll);
      console.warn('[FS Backpack Search] hcs-backpack instance not found on #backpackContainer');
    }
  }, 250);
}
