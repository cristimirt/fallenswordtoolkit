import { CRAFT_NAMES, SORT_KEYS, UNCRAFTED_COLOR, sortItems } from './bagrules.js';
import { CRAFT_COLORS, RARITIES } from './items.js';
import { FILTERS, SET, recall, remember } from './settings.js';
import { $ } from './util.js';

// ---------------------------------------------------------------- the backpack's filter panel
// Sort, level range, Match Any, Advanced filters, the quality and property buttons and the Hellforge / Craft dropdowns. The
// backpack of the profile page and the backpack window each make their own with createBagPanel(): the markup, the styles and
// what the buttons do are here, once. What is found with the panel is up to its backpack (core/bagrules).

const CSS =
  '.bpFilters{margin-top:6px;}' +
  '.bpSortRow,.bpLvlRow{display:flex;align-items:center;gap:6px;margin:0 0 6px;}.bpLvlRow{flex-wrap:wrap;}' +
  '.bpLvlRow label{min-width:34px;}' +
  '.bpSortRow .bpDd{flex:1;min-width:0;margin:0;}.bpSortRow .bpDdBtn{width:100%;min-width:0;}' +
  '.bpSortDir{padding:0 8px;min-width:30px;font-size:20px;line-height:1;}' +
  '.bpLvlRow input[type=text]{width:40px;}' +
  '.bpFilters:not(.bpAdvOn) .bpAdvBox{display:none;}' +
  '.bpFilters .bpModeOn{background:#c8dc86;border-color:#4f6f12;}' +
  '.bpRow{clear:both;padding:0 0 4px 0;}.bpRow:empty{display:none;}' +
  '.bpToggle{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;' +
  // same look as the game's .custombutton (the paper texture is copied from the Clear button at run time, see paintSkin)
  'min-width:26px;height:20px;padding:1px 6px;margin:0 5px 6px 0;vertical-align:middle;cursor:pointer;' +
  'user-select:none;-webkit-user-select:none;font:12px Helvetica,Arial;color:var(--fst-dark, #201703);' +
  'background:var(--fst-ccd9e4b, #cd9e4b) repeat-x;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:2px;' +
  'box-shadow:0 0 3px 0 #000;}' +
  '.bpToggle:hover{filter:brightness(1.12);}' +
  // the other buttons get the toggles' dark border instead of the game's pale one (the green 'on' keeps its own)
  '.bpClearAll,.bpSortDir,.bpOrMode,.bpAdvBtn{border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}' +
  // dropdowns and inputs: same dark border and glow
  '.bpDd .bpDdBtn,.bpDd .bpDdList,.bpBuffList{border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);box-shadow:0 0 3px 0 #000;}' +
  '.bpLevelMin,.bpLevelMax{border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent) !important;box-shadow:0 0 3px 0 #000 !important;}' +
  '.bpClearAll:hover,.bpSortDir:hover,.bpOrMode:hover,.bpAdvBtn:hover{filter:brightness(1.12);}' +
  '.bpToggle.bp-on{background:#c8dc86;border-color:#4f6f12;}' +
  '.bpToggle:focus{outline:1px dotted var(--fst-dark, #201703);}' +
  '.bpDia{display:block;width:11px;height:11px;box-sizing:border-box;border:1px solid var(--fst-c1a1208, #1a1208);' +
  'transform:rotate(45deg);}' +
  '.bpRarity{min-width:22px;width:22px;height:20px;padding:0;margin-bottom:6px;}' +
  '.bpRarity .bpDia{width:9px;height:9px;}' +
  // parchment dropdowns: orange paper, dark brown text (the colours of the sidebar)
  '.bpDd{position:relative;display:inline-block;margin:0 6px 4px 0;vertical-align:middle;}' +
  '.bpDdBtn{box-sizing:border-box;min-width:132px;height:24px;padding:0 6px;display:flex;align-items:center;' +
  'justify-content:space-between;gap:6px;cursor:pointer;user-select:none;-webkit-user-select:none;' +
  'background:var(--fst-paper-3, #e8c88e);border:1px solid var(--fst-ink-3, #6b5230);border-radius:4px;color:var(--fst-ink, #3b2a14);font:bold 11px Arial,sans-serif;}' +
  '.bpDdBtn:hover,.bpDd.bp-open .bpDdBtn{background:var(--fst-cf0d6a2, #f0d6a2);border-color:var(--fst-ink, #3b2a14);}' +
  '.bpDdBtn:focus{outline:1px dotted var(--fst-ink, #3b2a14);}' +
  '.bpDdArrow{font-size:9px;opacity:.8;}' +
  '.bpDdList{display:none;position:absolute;left:0;top:100%;margin:2px 0 0;padding:2px;min-width:100%;' +
  'box-sizing:border-box;list-style:none;background:var(--fst-paper-3, #e8c88e);border:1px solid var(--fst-ink-3, #6b5230);border-radius:4px;' +
  'z-index:60;box-shadow:0 3px 8px rgba(0,0,0,.4);}' +
  '.bpDd.bp-open .bpDdList{display:block;}' +
  '.bpDdList li{display:flex;align-items:center;height:22px;margin:0;padding:0 6px;cursor:pointer;' +
  'white-space:nowrap;gap:6px;color:var(--fst-ink, #3b2a14);font:bold 11px Arial,sans-serif;}' +
  '.bpDdList li:hover{background:var(--fst-cf3dfb2, #f3dfb2);}' +
  '.bpDdList li.bp-cur{background:var(--fst-gold, #d9b774);}' +
  '.bpDim{opacity:.75;}' +
  '.bpSw{display:inline-block;flex:none;width:11px;height:11px;box-sizing:border-box;border:1px solid var(--fst-ink, #3b2a14);border-radius:2px;}' +
  '.bpHfRow{display:inline-flex;align-items:center;}' +
  // the game draws its hellforge diamonds with CSS too (.item-forge-diamond); same look, own class
  '.bpHfDia{display:inline-block;width:9px;height:9px;margin:0 3px;flex:none;transform:rotate(45deg);' +
  'background:conic-gradient(from -45deg,var(--fst-cff8e36, #ff8e36) 0deg,var(--fst-cff8e36, #ff8e36) 90deg,var(--fst-ccc5212, #cc5212) 90deg,var(--fst-ccc5212, #cc5212) 180deg,var(--fst-ce8681e, #e8681e) 180deg,var(--fst-ce8681e, #e8681e) 270deg,var(--fst-cffa75c, #ffa75c) 270deg,var(--fst-cffa75c, #ffa75c) 360deg);' +
  'box-shadow:0 0 0 1px #000,inset 1px 1px 0 color-mix(in srgb, var(--fst-cfff0d2, #fff0d2) 30%, transparent);}';

let styled = false;
function ensurePanelStyle() {
  if (styled) return;
  styled = true;
  $('head').append('<style id="bpPanelStyle">' + CSS + '</style>');
  // a click anywhere else closes an open dropdown
  document.addEventListener('click', (e) => {
    const dd = e.target && typeof e.target.closest === 'function' ? e.target.closest('.bpDd') : null;
    $('.bpDd.bp-open').filter(function () { return this !== dd; }).removeClass('bp-open');
  }, true);
}

// Quality: one diamond button per rarity
const rarityUnit = () => '<span class="bpUnit" data-f="rarity"><span style="margin-right: 4px; vertical-align: middle;">Quality:</span>' +
  RARITIES.map(([name, color], i) =>
    '<span class="bpToggle bpRarity" role="button" tabindex="0" data-r="' + i + '" title="' + name + '">' +
    '<i class="bpDia" style="background:' + color + ';"></i></span>').join('') + '</span>';

const propButton = (key, text, tip) =>
  '<span class="bpToggle bpProp bpUnit" data-f="' + key + '" data-p="' + key + '" role="button" tabindex="0" title="' + tip + '">' + text + '</span>';

// Dropdowns: options are [value, html, tooltip]; the first one means "any".
const hfIcons = (n) => '<span class="bpHfRow">' + '<i class="bpHfDia"></i>'.repeat(n) + '</span>';
const hfOptions = () => [
  ['', '<span class="bpDim">Hellforge: any</span>', 'Any hellforge level'],
  ['none', 'Not hellforged', 'Not hellforged'],
  ['1', hfIcons(1), 'Hellforge 1/5'],
  ['2', hfIcons(2), 'Hellforge 2/5'],
  ['3', hfIcons(3), 'Hellforge 3/5'],
  ['4', hfIcons(4), 'Hellforge 4/5'],
  ['5', hfIcons(5), 'Fully hellforged'],
];
const craftOptions = () => [
  ['', '<span class="bpDim">Craft: any</span>', 'Any craft'],
  ['na', '<span class="bpDim">Not craftable</span>', 'Items that cannot be crafted'],
  ['un', '<i class="bpSw" style="background:' + UNCRAFTED_COLOR + '"></i>Uncrafted', 'Craftable items that were never crafted'],
].concat(CRAFT_NAMES.map((n, i) => [String(i), '<i class="bpSw" style="background:' + CRAFT_COLORS[i] + '"></i>' + n, n]));
const sortOptions = () => SORT_KEYS.map((k, i) => [k[0], i === 0 ? '<span class="bpDim">Sort by: Default</span>' : k[1], i === 0 ? 'Backpack order' : 'Sort by ' + k[1].toLowerCase()]);

const dropdown = (key, options, unit) =>
  '<div class="bpDd' + (unit ? ' bpUnit' : '') + '" data-dd="' + key + '"' + (unit ? ' data-f="' + key + '"' : '') + ' data-value="' + options[0][0] + '">' +
  '<div class="bpDdBtn" tabindex="0" role="button"><span class="bpDdCur">' + options[0][1] + '</span>' +
  '<span class="bpDdArrow">&#9662;</span></div>' +
  '<ul class="bpDdList">' +
  options.map((o, i) => '<li data-value="' + o[0] + '" title="' + o[2] + '"' + (i === 0 ? ' class="bp-cur"' : '') + '>' + o[1] + '</li>').join('') +
  '</ul></div>';

const ROWS = '<div class="bpRow" data-g="q"></div><div class="bpRow" data-g="p"></div><div class="bpRow" data-g="d"></div>';

const panelHtml = () =>
  '<div class="bpFilters">' +
  '<div class="bpSortRow">' + dropdown('sort', sortOptions(), false) +
  '<input class="custombutton bpSortDir" type="button" value="▴" title="Ascending (click for descending)">' +
  '<input class="custombutton bpClearAll" type="button" value="Clear" title="Clear every filter" style="padding: 3px 6px; margin: 0;"></div>' +
  '<div class="bpLvlRow"><label>Level</label>' +
  '<input class="custominput bpLevelMin" type="text" inputmode="numeric" autocomplete="off" aria-label="Minimum level">' +
  '<span>–</span>' +
  '<input class="custominput bpLevelMax" type="text" inputmode="numeric" autocomplete="off" aria-label="Maximum level">' +
  '<input class="custombutton bpOrMode" type="button" value="Match Any" ' +
  'title="Allow several buttons per group (item type, quality, properties) and show items that match any of them" ' +
  'style="padding: 1px 6px; margin: 0 0 0 auto;">' +
  '<input class="custombutton bpAdvBtn" type="button" value="Advanced ▾" ' +
  'title="Show or hide the advanced filters" style="padding: 1px 6px; margin: 0;"></div>' +
  '<div class="bpAlways">' + ROWS + '</div>' +
  '<div class="bpAdvBox">' + ROWS + '</div>' +
  '<div class="bpPool" style="display: none;">' + rarityUnit() +
  propButton('eq', 'Equippable', 'Items that can be equipped') +
  propButton('use', 'Usable', 'Usable items (not containers)') +
  propButton('box', 'Container', 'Containers and gift boxes') +
  propButton('dup', 'Duplicates', 'Only items you have two or more of') +
  propButton('tg', 'Guild Tagged', 'Items tagged in the guild store') +
  propButton('bound', 'Bound', 'Bound items only') +
  propButton('set', 'Set', 'Items that belong to a set') +
  dropdown('hf', hfOptions(), true) + dropdown('craft', craftOptions(), true) + '</div>' +
  '</div>';

// onFilter(now): a filter changed (now = false while typing). onSort(): the order changed. onClear(): Clear was pressed (the
// backpack empties its own search box and type icons). onSingle(): Match Any was switched off.
export function createBagPanel({ onFilter, onSort, onClear, onSingle }) {
  ensurePanelStyle();
  const $ui = $(panelHtml());
  const find = (s) => $ui.find(s);
  const $dd = (key) => find('.bpDd[data-dd="' + key + '"]');
  const ddVal = (key) => $dd(key).attr('data-value') || '';
  function setDd(key, value) {
    const $d = $dd(key);
    const $li = $d.find('li').filter(function () { return $(this).attr('data-value') === value; }).first();
    if (!$li.length) return;
    $d.attr('data-value', value);
    $d.find('.bpDdCur').html($li.html());
    $d.find('li').removeClass('bp-cur');
    $li.addClass('bp-cur');
  }

  // ------------------------------------------------------------ sort: the choice is remembered for both backpacks
  let sortKey = 'order';
  let sortDesc = false;
  const readSort = () => {
    let saved = recall('sortKey');
    if (!saved) { // before 1.14: the game's number
      const old = SORT_KEYS.filter((k) => String(k[2]) === recall('sortOrder'))[0];
      if (old) { saved = old[0]; if (recall('sortOrder') === '2') sortDesc = true; }
    }
    if (SORT_KEYS.some((k) => k[0] === saved)) {
      sortKey = saved;
      if (recall('sortDesc') !== null) sortDesc = recall('sortDesc') === '1';
    }
  };
  const showSort = () => {
    setDd('sort', sortKey);
    find('.bpSortDir')
      .val(sortDesc ? '▾' : '▴')
      .attr('title', sortDesc ? 'Descending (click for ascending)' : 'Ascending (click for descending)');
  };
  const sortChanged = () => {
    remember('sortKey', sortKey);
    remember('sortDesc', sortDesc ? '1' : '0');
    showSort();
    onSort();
  };

  // ------------------------------------------------------------ Match Any and Advanced filters
  // "Match any": several buttons per group can be on, an item needs to match one of them.
  const orMode = () => find('.bpOrMode').hasClass('bpModeOn');
  // "Advanced filters": the filters the user put in the advanced group are hidden until it is on. Hidden filters that are
  // still active keep working and are counted on the button. With nothing in the group the button is not shown at all.
  const advOpen = () => $ui.hasClass('bpAdvOn');
  const unitActive = ($u) => ($u.hasClass('bpDd') ? $u.attr('data-value') !== '' : $u.hasClass('bp-on') || $u.find('.bp-on').length > 0);
  function updateAdvButton() {
    const $b = find('.bpAdvBtn');
    const $units = find('.bpAdvBox .bpUnit');
    $b.toggle($units.length > 0);
    const n = $units.filter(function () { return unitActive($(this)); }).length;
    const on = advOpen();
    $b.val('Advanced' + (n && !on ? ' (' + n + ')' : '') + (on ? ' ▴' : ' ▾')).toggleClass('bpModeOn', on || n > 0);
  }
  // Moves every filter into the always-visible or the advanced area, as set in the settings.
  function layout() {
    const always = new Set(SET.always);
    FILTERS.forEach(([key, , g]) => {
      find('.bpUnit[data-f="' + key + '"]').appendTo(find((always.has(key) ? '.bpAlways' : '.bpAdvBox') + ' .bpRow[data-g="' + g + '"]'));
    });
    updateAdvButton();
  }

  // ------------------------------------------------------------ the filters themselves
  function criteria() {
    const level = (s) => { const n = parseInt(find(s).val(), 10); return isNaN(n) ? -1 : n; };
    const rarities = new Set();
    find('.bpRarity.bp-on').each(function () { rarities.add(parseInt($(this).data('r'), 10)); });
    const props = new Set();
    find('.bpProp.bp-on').each(function () { props.add($(this).attr('data-p')); });
    return { min: level('.bpLevelMin'), max: level('.bpLevelMax'), setOnly: false, rarities, props, hf: ddVal('hf'), craft: ddVal('craft') };
  }
  const active = () => find('.bpLevelMin').val() !== '' || find('.bpLevelMax').val() !== '' ||
    find('.bpToggle.bp-on').length > 0 || ddVal('hf') !== '' || ddVal('craft') !== '';
  function reset() {
    find('.bpToggle').removeClass('bp-on');
    setDd('hf', '');
    setDd('craft', '');
    find('.bpDd').removeClass('bp-open');
    find('.bpLevelMin, .bpLevelMax').val('');
  }

  // ------------------------------------------------------------ events
  // By default each group (Quality / the property buttons) is exclusive, like the type icons: picking one drops the others.
  // With "Match any" on the buttons of a group can be combined.
  function toggleButton($b) {
    const turnOn = !$b.hasClass('bp-on');
    if (turnOn && !orMode()) find($b.hasClass('bpRarity') ? '.bpRarity' : '.bpProp').removeClass('bp-on');
    $b.toggleClass('bp-on', turnOn);
    onFilter(true);
  }
  $ui.on('click', '.bpToggle', function (e) {
    e.preventDefault();
    toggleButton($(this));
  });
  $ui.on('keydown', '.bpToggle', function (e) {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggleButton($(this));
    }
  });
  $ui.on('input keyup change', '.bpLevelMin, .bpLevelMax', () => onFilter(false));
  // Match Any switched off while several are selected keeps only the first of each group.
  $ui.on('click', '.bpOrMode', (e) => {
    e.preventDefault();
    find('.bpOrMode').toggleClass('bpModeOn');
    remember('matchAny', orMode() ? '1' : '0');
    if (!orMode()) {
      ['.bpRarity', '.bpProp'].forEach((s) => find(s + '.bp-on').slice(1).removeClass('bp-on'));
      onSingle();
    }
    onFilter(true);
  });
  $ui.on('click', '.bpAdvBtn', (e) => {
    e.preventDefault();
    find('.bpDd').removeClass('bp-open');
    $ui.toggleClass('bpAdvOn', !advOpen());
    remember('advOpen', advOpen() ? '1' : '0');
    updateAdvButton();
  });
  // One Clear button resets every filter. "All folders", "Match any" and the sort order are options, not filters, so they stay.
  $ui.on('click', '.bpClearAll', (e) => {
    e.preventDefault();
    reset();
    onClear();
    onFilter(true);
  });
  $ui.on('click', '.bpSortDir', (e) => {
    e.preventDefault();
    sortDesc = !sortDesc;
    sortChanged();
  });
  $ui.on('click', '.bpDdBtn', function (e) {
    e.preventDefault();
    const $d = $(this).closest('.bpDd');
    $d.toggleClass('bp-open', !$d.hasClass('bp-open'));
  });
  $ui.on('keydown', '.bpDdBtn', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $(this).trigger('click');
    } else if (e.key === 'Escape' && $(this).closest('.bpDd').hasClass('bp-open')) {
      e.preventDefault();
      e.stopPropagation(); // the window around the panel stays open
      find('.bpDd').removeClass('bp-open');
    }
  });
  $ui.on('click', '.bpDdList li', function () {
    const $d = $(this).closest('.bpDd');
    const key = $d.attr('data-dd');
    const value = $(this).attr('data-value');
    setDd(key, value);
    $d.removeClass('bp-open');
    if (key === 'sort') { // not a filter: it re-sorts the bag
      sortKey = value;
      sortDesc = sortKey === 'rarity'; // rarity starts with the best items
      sortChanged();
      return;
    }
    onFilter(true);
  });

  readSort();
  showSort();
  if (recall('advOpen') === '1') $ui.addClass('bpAdvOn');
  if (recall('matchAny') === '1') find('.bpOrMode').addClass('bpModeOn');
  layout();

  return {
    el: $ui,
    criteria,
    active,
    reset,
    layout,
    updateAdvButton,
    orMode,
    sort: (items) => sortItems(items, sortKey, sortDesc),
    sortNumber: () => SORT_KEYS.filter((k) => k[0] === sortKey)[0][2],
    // the toggles borrow the game's button texture, which only exists as a background-image of its own buttons: call it once
    // the panel is on the page
    paintSkin: () => {
      if (document.getElementById('bpSkin')) return;
      const clear = find('.bpClearAll')[0];
      const skin = clear && clear.isConnected ? window.getComputedStyle(clear).backgroundImage : '';
      if (skin && skin !== 'none') $('head').append('<style id="bpSkin">.bpToggle:not(.bp-on),body.bpModernPager #backpackContainer .hcsPaginate_pageLinks a:not(.hcsPaginate_selected){background-image:' + skin + ';}</style>');
    },
  };
}
