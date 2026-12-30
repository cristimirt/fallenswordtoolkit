import { withFst } from '../core/game.js';
import { info } from '../core/info.js';
import { DEFAULT_SETTINGS, FILTERS, PER_PAGE_CHOICES, SET, SIZE_CHOICES, loadSettings, lvlOrNull, mergeSettings, recall, reloadSettings, remember, saveSettings } from '../core/settings.js';
import { THEME_CHOICES, applyTheme } from '../core/theme.js';
import { refreshMapData } from '../core/mapdata.js';
import { $, esc, openDialog } from '../core/util.js';
import { abLocks, autoBreakMatches, fetchBag } from './autobreak.js';
import { applySettingsFile, buildSettingsFile, readSettingsFile } from './settingsfile.js';
import { readFromNotepad, saveToNotepad } from './notesettings.js';

// ---------------------------------------------------------------- settings UI
// The settings are shown in two places: the quick settings of the backpack (only what belongs to the backpack, with a Save button)
// and the FST tab of the preferences page (everything, each change is saved at once). Both are built from the same pieces.
const SET_UI_CSS =
  '.bpMore{margin-top:12px;}' +
  '.bpSetH{margin:10px 0 4px;font-weight:bold;border-bottom:1px solid color-mix(in srgb, var(--fst-edge-2, #8a6a3a) 60%, transparent);}' +
  '.bpSwRow{display:flex;align-items:center;gap:6px;margin:3px 0;}' +
  '.bpSwitch{display:inline-flex;align-items:center;gap:8px;cursor:pointer;}' +
  '.bpSwitch input{position:absolute;opacity:0;width:0;height:0;}' +
  '.bpSlider{cursor:pointer;position:relative;flex:none;width:34px;height:18px;box-sizing:border-box;border:1px solid var(--fst-c6a5333, #6a5333);border-radius:9px;' +
  'background:var(--fst-c3b2f20, #3b2f20);transition:background .15s,border-color .15s;}' +
  '.bpSlider::before{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--fst-cbfae8c, #bfae8c);' +
  'transition:transform .15s,background .15s;}' +
  '.bpSwitch input:checked + .bpSlider{background:var(--fst-cb9832a, #b9832a);border-color:var(--fst-ce0b252, #e0b252);}' +
  '.bpSwitch input:checked + .bpSlider::before{transform:translateX(16px);background:var(--fst-cfff6dc, #fff6dc);}' +
  '.bpSwitch input:focus-visible + .bpSlider{outline:1px dotted var(--fst-ce0b252, #e0b252);outline-offset:2px;}' +
  '.bpTip{margin-left:2px;font-weight:normal;cursor:help;}.bpTip .bpQ{border-bottom:1px dotted currentColor;}' +
  '#bpTipBox{display:none;position:fixed;z-index:100000;max-width:260px;padding:6px 9px;border:1px solid var(--fst-edge-2, #8a6a3a);border-radius:6px;' +
  'background:var(--fst-c2b2217, #2b2217);color:var(--fst-cf1e3c0, #f1e3c0);font:12px/1.4 Arial,sans-serif;box-shadow:0 3px 10px rgba(0,0,0,.5);pointer-events:none;}' +
  '.bpZoneT{margin:6px 0 2px;font-size:11px;font-weight:bold;}' +
  '.bpAbLvl{width:70px;margin:0 8px 0 4px;}' +
  '#bpAbLogWin{position:fixed;z-index:100000;right:20px;top:80px;width:380px;background:var(--fst-c1a160e, #1a160e);border:1px solid var(--fst-c6b5a33, #6b5a33);border-radius:4px;color:var(--fst-ce0c493, #e0c493);font-size:12px;box-shadow:0 4px 18px rgba(0,0,0,.6)}' +
  '#bpAbLogWin .bpAbBar{display:flex;justify-content:space-between;padding:6px 10px;background:var(--fst-dark-3, #2b2417);font-weight:bold}#bpAbLogWin a{color:var(--fst-cf0c75e, #f0c75e);margin-left:8px;text-decoration:none}' +
  '#bpAbLogWin .bpAbBody{max-height:320px;overflow-y:auto;padding:4px 10px}#bpAbLogWin .bpAbRow{padding:3px 0;border-bottom:1px solid var(--fst-dark-3, #2b2417)}.bpAbT,.bpAbL{color:var(--fst-c9a8c6a, #9a8c6a)}.bpAbF{color:var(--fst-ce0c493, #e0c493)}' +
  '#bpAbLogWin .bpAbBody::-webkit-scrollbar{width:12px}#bpAbLogWin .bpAbBody::-webkit-scrollbar-track{background:var(--fst-dark-2, #0f0d09);border-left:1px solid var(--fst-dark-3, #2b2417)}' +
  '#bpAbLogWin .bpAbBody::-webkit-scrollbar-thumb{background:var(--fst-c6b5a33, #6b5a33);border-radius:6px;border:3px solid var(--fst-dark-2, #0f0d09)}#bpAbLogWin .bpAbBody::-webkit-scrollbar-thumb:hover{background:var(--fst-c8d7646, #8d7646)}' +
  '.bpZone{min-height:34px;box-sizing:border-box;padding:4px 4px 0;border:2px dashed var(--fst-edge-2, #8a6a3a);border-radius:4px;background:rgba(0,0,0,.06);}' +
  '.bpZone:empty::before{content:attr(data-empty);display:block;padding:4px 2px;font-size:11px;opacity:.6;}' +
  '.bpZone.bpOver{background:rgba(200,220,134,.35);border-color:#4f6f12;}' +
  '.bpChip{display:inline-block;margin:0 4px 4px 0;padding:3px 8px;cursor:grab;user-select:none;-webkit-user-select:none;' +
  'font:bold 11px Arial,sans-serif;color:var(--fst-c3a2a12, #3a2a12);background:var(--fst-ce6d6ab, #e6d6ab);border:2px solid var(--fst-edge-2, #8a6a3a);border-radius:4px;}' +
  '.bpChoice{display:inline-block;min-width:34px;box-sizing:border-box;margin:0 4px 4px 0;padding:3px 8px;text-align:center;cursor:pointer;' +
  'user-select:none;-webkit-user-select:none;font:bold 11px Arial,sans-serif;color:var(--fst-c3a2a12, #3a2a12);background:var(--fst-ce6d6ab, #e6d6ab);border:2px solid var(--fst-edge-2, #8a6a3a);border-radius:4px;}' +
  '.bpChoice:hover{background:var(--fst-cf0e3bf, #f0e3bf);}.bpChoice.bp-on{background:#c8dc86;border-color:#4f6f12;box-shadow:inset 0 2px 4px rgba(0,0,0,.35);}' +
  '.bpChip:hover{background:var(--fst-cf0e3bf, #f0e3bf);}.bpChip.bpDragging{opacity:.4;}' +
  // the quick settings window
  '.bpSettingsDlg .ui-dialog-titlebar{cursor:move;position:relative;}' +
  '#bpSetBody{max-height:calc(100vh - 220px);overflow-y:auto;padding-right:6px;}' +
  '#bpSetBody::-webkit-scrollbar{width:12px}#bpSetBody::-webkit-scrollbar-track{background:var(--fst-dark-2, #0f0d09);border-left:1px solid var(--fst-dark-3, #2b2417)}' +
  '#bpSetBody::-webkit-scrollbar-thumb{background:var(--fst-c6b5a33, #6b5a33);border-radius:6px;border:3px solid var(--fst-dark-2, #0f0d09)}#bpSetBody::-webkit-scrollbar-thumb:hover{background:var(--fst-c8d7646, #8d7646)}' +
  '#bpSettingsWin{text-align:left;}' +
  'html.bpNoScroll,html.bpNoScroll body{overflow:hidden !important;}' +
  '.bpSettingsDlg .ui-dialog-titlebar-close{display:none !important;}' +
  '.bpSetX{position:absolute;top:2px;right:6px;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:6px;' +
  'background:transparent;color:var(--fst-cf3e3b8, #f3e3b8);font-size:26px;font-weight:bold;line-height:1;cursor:pointer;opacity:1;}' +
  '.bpSetX:hover{background:color-mix(in srgb, var(--fst-ce0b252, #e0b252) 25%, transparent);border-color:var(--fst-ce0b252, #e0b252);color:#fff;}';

export function ensureSetCss() {
  if (!$('#bpSetCss').length) $('head').append('<style id="bpSetCss">' + SET_UI_CSS + '</style>');
}

export let draftAlways = new Set();

 // the filters in "always visible" while the form is open
export let onSettingEdit = null;

 // the FST tab sets this: called after a filter was moved or a choice was clicked
// [?] with a dotted question mark; the text is shown by the #bpTipBox handlers below
const tip = (text) => '<span class="bpTip" data-tip="' + text + '">[<span class="bpQ">?</span>]</span>';

const sw = (id, on, label, help, attrs) =>
  '<div class="bpSwRow"><label class="bpSwitch"><input type="checkbox"' + (id ? ' id="' + id + '"' : '') + (attrs || '') + (on ? ' checked' : '') + '><span class="bpSlider"></span>' + label + '</label>' + (help ? ' ' + tip(help) : '') + '</div>';

const choiceHtml = (group, values, cur, unit) =>
  '<div>' + values.map((n) => '<span class="bpChoice' + (n === cur ? ' bp-on' : '') + '" data-g="' + group + '" data-v="' + n + '" role="button" tabindex="0">' + n + unit + '</span>').join('') + '</div>';

const themeChoiceHtml = (cur) =>
  '<div>' + THEME_CHOICES.map((c) => '<span class="bpChoice' + (c[0] === cur ? ' bp-on' : '') + '" data-g="theme" data-v="' + c[0] + '" role="button" tabindex="0">' + c[1] + '</span>').join('') + '</div>';

const themeVal = (fallback) => {
  const v = inForm('.bpChoice[data-g="theme"].bp-on').attr('data-v');
  return THEME_CHOICES.some((c) => c[0] === v) ? v : fallback;
};

const choiceVal = (group, fallback) => {
  const n = parseInt(inForm('.bpChoice[data-g="' + group + '"].bp-on').attr('data-v'), 10);
  return isNaN(n) ? fallback : n;
};

const chipsHtml = (inZone) =>
  FILTERS.filter((f) => draftAlways.has(f[0]) === inZone)
    .map((f) => '<span class="bpChip" draggable="true" data-f="' + f[0] + '" title="Drag to the other area (or click to move it)">' + f[1] + '</span>')
    .join('');

// On the preferences page both forms can be there at once, with the same ids: each is only read and drawn inside its own.
const TAB = '#fstSettings';
const QUICK = '#bpSetBody';
let formRoot = TAB; // the form being used: the FST tab, or the quick settings while they are open
const inForm = (selector) => $(formRoot).find(selector);

export function renderZones() {
  inForm('#bpZoneAlways').html(chipsHtml(true));
  inForm('#bpZoneAdv').html(chipsHtml(false));
}

function moveChip(key, toAlways) {
  if (toAlways) draftAlways.add(key); else draftAlways.delete(key);
  renderZones();
  if (onSettingEdit) onSettingEdit();
}

// the pieces of the forms
export const part = {
  type: (v) =>
    '<div class="bpSetH">Item type filter</div>' +
    sw('bpSetType', v.typeStyle === 'new', 'Item counts on the type icons', 'On shows how many items each type has and dims the types you have none of. Off keeps the game&#39;s own icons.'),
  filters: () =>
    '<div class="bpSetH">Filters ' + tip('Drag a filter to the other area, or click it. Always visible filters are shown at all times; the others appear when you press &quot;Advanced filters&quot; (the button is hidden when nothing is advanced). The game&#39;s own search box and Filters panel (level, set, sort) are always there.') + '</div>' +
    '<div class="bpZoneT">Always visible</div><div class="bpZone" id="bpZoneAlways" data-zone="a" data-empty="Drop filters here"></div>' +
    '<div class="bpZoneT">Advanced filters</div><div class="bpZone" id="bpZoneAdv" data-zone="v" data-empty="Drop filters here"></div>',
  display: (v) =>
    '<div class="bpSetH">Display</div>' +
    '<div class="bpZoneT">Items per page ' + tip('How many items the backpack shows on one page.') + '</div>' + choiceHtml('perPage', PER_PAGE_CHOICES, v.perPage, '') +
    '<div class="bpZoneT">Item size ' + tip('Scales the item icons in the backpack. Smaller icons fit more on the screen.') + '</div>' + choiceHtml('size', SIZE_CHOICES, v.size, '%') +
    sw('bpSetEmpty', v.empty, 'Show empty slots', 'Fills the last page with empty slots, up to the number of items per page.') +
    sw('bpSetModernPager', v.modernPager, 'Modern pagination', 'Rounded page buttons. The &quot;&lt;&quot; and &quot;&gt;&quot; buttons stay in place and are greyed out when there is no previous or next page, instead of disappearing. Also adds a copy of the page buttons above the items.'),
  locks: (v) =>
    '<div class="bpSetH">Locked items</div>' +
    sw('bpSetLockUse', v.lockUse, 'Locked items cannot be used', 'A locked item is always protected from Destroy and Break Down. With this on it also cannot be used (potions and other usable items), so you have to unlock it first. Equipping is never blocked.') +
    sw('bpSetLockExtract', v.lockExtract, 'Block extracting', 'With this on, a locked item cannot be extracted (components), and Extract All is refused when any item of that type is locked.'),
  autoBreak: (v) =>
    '<div class="bpSetH">Automatic break down</div>' +
    sw('bpSetAutoBreak', v.autoBreak, 'Break down items automatically', 'On every game page, every 5 seconds, every piece of equipment (helmet, armor, gloves, boots, weapon, shield, ring, amulet, rune) that matches the rarities and levels below is broken down. Locked, bound and guild tagged items and containers are never touched. Breaking down cannot be undone.') +
    sw('bpSetAutoBreakDry', v.autoBreakDry, 'Dry run', 'Nothing is broken down: the items that would be are listed in the browser console (F12) instead.') +
    [[0, 'Common'], [1, 'Rare'], [2, 'Unique']].map((r) => sw('', v.autoBreakRar.indexOf(r[0]) !== -1, r[1] + ' items', 'Equipment of this rarity is broken down.', ' class="bpAbRar" data-r="' + r[0] + '"')).join('') +
    '<div class="bpZoneT">Level range ' + tip('Only items from this minimum to this maximum level are broken down. Leave a box empty for no limit.') + '</div>' +
    '<div class="bpSwRow">Min <input type="number" min="0" id="bpSetAbMin" class="bpAbLvl" value="' + (v.autoBreakMin === null ? '' : v.autoBreakMin) + '"> Max <input type="number" min="0" id="bpSetAbMax" class="bpAbLvl" value="' + (v.autoBreakMax === null ? '' : v.autoBreakMax) + '"></div>' +
    '<div class="bpSwRow"><a href="#" id="bpAbLogBtn">View the log of broken down items</a> ' + tip('Every item that was broken down automatically, with the fragments it gave. The last 300 are kept.') + '</div>',
  quickBuff: (v) =>
    '<div class="bpSetH">Quick Buff</div>' +
    sw('bpSetQuickBuff', v.quickBuffPopup, 'Open Quick Buff in a pop-up', 'Instead of a separate browser window, Quick Buff opens in a window on the page that you can drag around.') +
    sw('bpSetQuickBuffInfo', v.quickBuffInfo, 'Buff information in the pop-up', 'In the Quick Buff pop-up: your Sustain and Fury Caster enhancements, whether Guild Buffer, Buff Master, Extend and Reinforce are on, the buffs a target already has (with their level) next to each buff, and the last activity and stamina of the target.'),
  look: (v) =>
    '<div class="bpSetH">Looks</div>' +
    '<div class="bpZoneT">Colour theme ' + tip('Auto follows the game: the grayscale look when you use the game&#39;s Grayscale theme, the orange look with its other themes. Orange and Grayscale use that look whatever the game uses. Applies at once.') + '</div>' + themeChoiceHtml(v.theme) +
    sw('fstSendFilters', v.sendFilters, 'Send Items filters and names', 'On the Player to Player Trading page: the backpack&#39;s filters over your items, and the name under every item. A ticked item is never hidden. Reload the page after changing this.') +
    sw('fstNotifStyle', v.notifStyle, 'Restyled notifications', 'The &quot;new logs&quot; and &quot;new Guild Chat messages&quot; notices in the menu get a softer look that matches the rest of the page, instead of the game&#39;s black box with a light border. Applied from the next page load.') +
    sw('fstTipCache', v.tipCache, 'Remember item tooltips for 10 seconds', 'Hovering an item again within 10 seconds shows the tooltip it had a moment ago, without asking the game again. A craft or upgrade shows up after those 10 seconds. Applied from the next page load.') +
    sw('fstBlueprints', v.blueprintList, 'All blueprints', 'On the Inventing page, every blueprint of every folder in one list: search by name or ingredient, filter, sort, see what you have of each ingredient, invent and move blueprints. The game&#39;s folder view is one click away. Applied from the next page load.') +
    sw('fstPlayerNotes', v.playerNotes, 'Private player notes', 'On a profile page you can write a note about that player that only you see. It also shows in the tooltip of the name, for example in the guild members list. The notes stay in this browser, separate for each character. Reload the page after changing this.') +
    sw('fstNotepadTabs', v.notepadTabs, 'Notepad tabs', 'Splits the game&#39;s Notepad into tabs that you can add, rename and delete, all saved by its Save Changes button (50,000 characters in total). Your toolkit settings can be saved to a tab of it from the General section here. Reload the page after changing this.') +
    sw('fstMessaging', v.messaging, 'Modern Messages view', 'On the Messages page, a Classic / Modern switch. Modern groups the messages by player, received and sent together, with search through all the text, search by player, a date range, unread, sorting and a quick reply. The history is read from the game once (a button on the page) and kept in this browser; new messages are added when you open the page. The Classic view is the game&#39;s own page. Applied from the next page load.') +
    sw('fstGearBuilder', v.gearBuilder, 'Loadout Builder', 'A Loadout Builder link in the Inventory header of your profile. It suggests complete loadouts from all the items in the game, or from your guild&#39;s tagged ones, ranked by the stats or enhancements you choose, with or without preferring complete sets, saves the ones you want to keep (the game&#39;s Combat Sets are not changed), exports and imports them, shows an item&#39;s details, where to get it and its guide and wiki links (the i button next to it), and compares them with each other or with what you have equipped. Its totals can include your base stats and your guild&#39;s structures, relics and achievements, and you can add any buff to it (counted so far: those that raise your base stats, Epic Craft and Epic Forge, those for a single piece, those that depend on your sets or item levels, and those that only act in a fight; each added buff says whether it is counted). Its Customizer tab lets you build or change a loadout yourself, with a search for each slot. Applied from the next page load.') +
    sw('fstCombatSets', v.combatSets, 'Combat Sets window', 'Combat Sets in the Inventory header of your profile opens a window instead of the small drop-down: what you wear (or the items of the set you pick) laid out like your gear, a searchable table of your combat sets with the incomplete ones (fewer than 9 items) marked, counters for saved, incomplete and maximum sets, buttons to save what you wear as a new set or over an existing one, to repair a set that lost items (equips it and the items that came back, then saves them over it), to use or delete one, and a button that finds the maximum by saving temporary sets until the game refuses one (then deletes them). Applied from the next page load.') +
    sw('fstSkillGuide', v.skillGuide, 'Improved Skills Guide', 'The Skill Guide page (Character > Skills > View Skill Guide) lists every skill with its type, whether it can be learned, the potions that have it (with level, duration and where they come from), whether it can be in a composed potion and from which composing level, with filters and a box to simulate the bonus at a skill level. Each potion has Wiki and Guide buttons, and an Auction House button when it is not bound (read from its tooltip, which is kept for 30 days). The potion data comes from the wiki and was collected on 2026-11-20. Applied from the next page load.') +
    sw('fstArenaShop', v.arenaShop, 'Improved Arena Token Shop', 'The Arena Token Shop shows the name of every item under it, and has a search box and item type filters.') +
    sw('fstComposeGold', v.composeGold, 'Withdraw gold for composed potions', 'When a composed potion cannot be started or instantly finished because you do not have enough gold, you are offered to withdraw what is missing from the bank and do it. The Composing page also gets an Automatic Bank Withdrawal switch, which does that before the request is sent. Applied from the next page load.') +
    sw('fstBazaar', v.bazaarInfo, 'Improved Potion Bazaar', 'The name and buffs of every potion shown under it. Without the Fallen Sword Helper\'s own multi-buy, Buy also asks how many.') +
    sw('fstLoyalty', v.loyaltyInfo, 'Improved Loyalty rewards page', 'The Loyalty page shows next to every item its name, type and quality and, for potions, the buffs with their level and duration; it has a search box and item type filters; and Buy asks how many, then buys them in the background and says how many were bought, or why not. What it reads about the items is kept for 30 days.') +
    sw('fstLadder', v.ladderInfo, 'Improved PvP Ladder rewards page', 'On the PvP Rewards page of the PvP Ladder: item details next to every item, a search box and item type filters.'),
  guild: (v) =>
    '<div class="bpSetH">Guild Store</div>' +
    sw('fstRelicList', v.relicList, 'Improved Relic Control list', 'All the relics in one list that you can sort and filter by level, guild and bonuses, with pages that turn without loading again. Reload the page after changing this.') +
    sw('fstGuildStore', v.guildStore, 'Improved Guild Store window', 'The Store link of the Guild menu opens a window that lists the items of the guild store with their name, type, level and quality, has search and filters, can list the guild tagged items in the backpacks of the other members, and can deposit items from your backpack. Off: the game&#39;s own window. Takes effect on the next page load.'),
  map: (v) =>
    '<div class="bpSetH">World map</div>' +
    sw('fstBreakBtn', v.breakBtn, 'Quick Breakdown Button', 'A small hammer next to the loot you get from creatures in the action list: it breaks the item down instead of destroying it. Shown from the next page load.') +
    sw('fstCreatureProgress', v.creatureProgress, 'Bestiary progress in the action list and the Scout Tower', 'Under every titan on the Scout Tower report, its level and a tick when its Bestiary entry is finished, the kills still needed, or New. Next to every creature in the action list: how many more kills finish its Bestiary entry (a tick when it is finished, &quot;New&quot; when it is not in the Bestiary yet). Point at it for the kills so far and the next stage. Every win counts at once (times the Doubler or the Titan Doubler, when active), and the Bestiary is read again every 10 seconds while you fight. Shown from the next page load.') +
    sw('fstRowGuard', v.rowGuard, 'Attack only from the icon', 'In the action list, a click on a creature&#39;s row, anywhere but on its icons, does not attack: only the attack icon does. Off: the game&#39;s own behaviour, where a click anywhere on the row attacks. The icon that a click on the row would use is lit while the pointer is on it. Applies at once.') +
    sw('fstRowView', v.rowView, 'View info when clicking the row', 'In the action list, a click on a creature&#39;s row, anywhere but on its icons, looks at the creature (the View info icon) instead of attacking, and that icon is lit while the pointer is on the row. Goes before the switch above. Applies at once.') +
    sw('fstWikiBtn', v.wikiBtn, 'Map Wiki button', 'A &quot;W&quot; button on the world page that opens the wiki page of the map you are on. Shown from the next page load.') +
    sw('fstFootprints', v.footprints, 'Remember Footprints', 'The game&#39;s Footprints button on the world page stays on after you reload the page, and the tiles it marked are kept for each map and put back. Pressing the button clears them, as in the game. Takes effect on the next page load.'),
  pf: (v) =>
    '<div class="bpSetH">Path Finder</div>' +
    sw('fstPortalSearch', v.portalSearch, 'Portal search', 'A search box in the portal window, over the list of destinations: type part of a name, a level or a range of levels. Applied from the next page load.') +
    sw('fstMapTips', v.mapTips, 'World map tooltips', 'On a world map, the tooltip of a place is shown under it (not in the corner of the page), with the minimum level of the zone. Applied from the next page load.') +
    sw('fstPfOn', v.pfEnabled, 'Path Finder', 'The Path Finder button on the world page, which opens a panel that shows the way to any area, step by step. Shown from the next page load.') +
    sw('fstPfPortals', recall('pathfinderPortals') !== '0', 'Use portals', 'Use portals to reach other world maps when working out the way. Off: the way never uses a portal. Same as the switch in the Path Finder panel.') +
    sw('fstPfWays', recall('pathfinderWaysOnly') === '1', 'Only the Cathedral of Ways portal', 'All the other portals, except the one in the Cathedral of Ways, are ignored when working out the way. Same as the switch in the Path Finder panel.') +
    '<div class="bpSwRow"><a href="#" id="fstPfUpdate">Update the Path Finder data</a> ' + tip('The areas, stairs and portals that the Path Finder uses are read from its website every time a page is loaded. This asks the website again right now, without the copy the browser keeps for some minutes, and says how recent the data is. Use it when the website has just been updated.') + '</div>',
};

// what the forms hold (a piece that is not on the screen is not read)
const chk = (id, was) => { const $e = inForm('#' + id); return $e.length ? $e.prop('checked') : was; };

export const readBackpack = () => ({
  typeStyle: inForm('#bpSetType').prop('checked') ? 'new' : 'old',
  always: FILTERS.map((f) => f[0]).filter((k) => draftAlways.has(k)),
  perPage: choiceVal('perPage', DEFAULT_SETTINGS.perPage),
  size: choiceVal('size', DEFAULT_SETTINGS.size),
  empty: inForm('#bpSetEmpty').prop('checked'),
  modernPager: inForm('#bpSetModernPager').prop('checked'),
  lockUse: inForm('#bpSetLockUse').prop('checked'),
  lockExtract: inForm('#bpSetLockExtract').prop('checked'),
});

const readOthers = (was) => ({
  autoBreak: chk('bpSetAutoBreak', was.autoBreak),
  autoBreakDry: chk('bpSetAutoBreakDry', was.autoBreakDry),
  autoBreakRar: inForm('#bpSetAutoBreak').length ? inForm('.bpAbRar:checked').map(function () { return parseInt($(this).attr('data-r'), 10); }).get() : was.autoBreakRar,
  autoBreakMin: inForm('#bpSetAbMin').length ? lvlOrNull(inForm('#bpSetAbMin').val()) : was.autoBreakMin,
  autoBreakMax: inForm('#bpSetAbMax').length ? lvlOrNull(inForm('#bpSetAbMax').val()) : was.autoBreakMax,
  quickBuffPopup: chk('bpSetQuickBuff', was.quickBuffPopup),
  quickBuffInfo: chk('bpSetQuickBuffInfo', was.quickBuffInfo),
  breakBtn: chk('fstBreakBtn', was.breakBtn),
  creatureProgress: chk('fstCreatureProgress', was.creatureProgress),
  wikiBtn: chk('fstWikiBtn', was.wikiBtn),
  rowGuard: chk('fstRowGuard', was.rowGuard),
  rowView: chk('fstRowView', was.rowView),
  pfEnabled: chk('fstPfOn', was.pfEnabled),
  mapTips: chk('fstMapTips', was.mapTips),
  portalSearch: chk('fstPortalSearch', was.portalSearch),
  gearBuilder: chk('fstGearBuilder', was.gearBuilder),
  combatSets: chk('fstCombatSets', was.combatSets),
  blueprintList: chk('fstBlueprints', was.blueprintList),
  messaging: chk('fstMessaging', was.messaging),
  playerNotes: chk('fstPlayerNotes', was.playerNotes),
  notepadTabs: chk('fstNotepadTabs', was.notepadTabs),
  theme: themeVal(was.theme),
  footprints: chk('fstFootprints', was.footprints),
  notifStyle: chk('fstNotifStyle', was.notifStyle),
  guildStore: chk('fstGuildStore', was.guildStore),
  relicList: chk('fstRelicList', was.relicList),
  sendFilters: chk('fstSendFilters', was.sendFilters),
  loyaltyInfo: chk('fstLoyalty', was.loyaltyInfo),
  ladderInfo: chk('fstLadder', was.ladderInfo),
  bazaarInfo: chk('fstBazaar', was.bazaarInfo),
  composeGold: chk('fstComposeGold', was.composeGold),
  arenaShop: chk('fstArenaShop', was.arenaShop),
  tipCache: chk('fstTipCache', was.tipCache),
  skillGuide: chk('fstSkillGuide', was.skillGuide),
});

// Drag and drop between the two areas; a click moves the chip too (touch screens).
let dragKey = null;

// ------------------------------------------------------------ quick settings (backpack only)
// Only what belongs to the backpack is here, with a Save button. Everything else is in the FST tab of the preferences page
// (the link at the bottom). The pieces of the form are shared with that tab (see "settings UI" below).
const bpPopupHtml = (v) =>
  '<div id="bpSettingsWin">' +
  part.type(v) + part.filters() + part.display(v) + part.locks(v) +
  '<div class="bpSwRow bpMore"><a href="' + esc(withFst('/index.php?cmd=settings')) + '#fstSettings">More settings</a></div>' +
  '</div>';

let gameDraggable = false;
let tabEdit = null; // what the FST tab does after a change, while the quick settings are open
function settingsClosed() {
  try { $('#dialog_msg').dialog('option', 'draggable', gameDraggable); } catch (e) { /* ignore */ }
  $('#dialog_msg').closest('.ui-dialog').css({ top: '', left: '' });
  $(document).off('mousedown.bpSet');
  $('html').removeClass('bpNoScroll');
  $('body').css('padding-right', '');
  $('#dialog_msg').closest('.ui-dialog').removeClass('bpSettingsDlg').find('.bpSetX').remove();
  $('#bpTipBox').hide();
  $(QUICK).remove(); // nothing of the form stays behind
  // the FST tab, when it is on this page, gets its own state back
  formRoot = TAB;
  onSettingEdit = tabEdit;
  draftAlways = new Set(loadSettings().always);
  renderZones();
}
export function openBackpackSettings() {
  ensureSetCss();
  if (formRoot === TAB) tabEdit = onSettingEdit;
  formRoot = QUICK;
  draftAlways = new Set(SET.always);
  onSettingEdit = null;
  const buttons = [
    {
      text: 'Save',
      click: function () {
        mergeSettings(readBackpack());
        $(this).dialog('close');
        document.dispatchEvent(new CustomEvent('fsb:bagsettings'));
      },
    },
    {
      text: 'Defaults',
      click: function () {
        draftAlways = new Set(DEFAULT_SETTINGS.always);
        $('#bpSetBody').html(bpPopupHtml(DEFAULT_SETTINGS));
        renderZones();
      },
    },
    { text: 'Cancel', click: function () { $(this).dialog('close'); } },
  ];
  try { gameDraggable = $('#dialog_msg').dialog('option', 'draggable'); } catch (e) { /* keep the last value */ }
  openDialog({ title: 'Backpack settings', buttons, width: 440, draggable: true, close: settingsClosed },'<div id="bpSetBody">' + bpPopupHtml(SET) + '</div>');
  renderZones();
  // the page behind stays where it is while the window is open
  const gap = window.innerWidth - document.documentElement.clientWidth;
  $('html').addClass('bpNoScroll');
  if (gap > 0) $('body').css('padding-right', gap + 'px');
  // a close button in the top right corner: closes without saving
  const $win = $('#dialog_msg').closest('.ui-dialog').addClass('bpSettingsDlg');
  $win.find('.bpSetX').remove();
  $('<button type="button" class="bpSetX" title="Close without saving" aria-label="Close without saving">&times;</button>')
    .appendTo($win.find('.ui-dialog-titlebar'))
    .on('click', () => $('#dialog_msg').dialog('close'));
  // a click anywhere outside the window closes it, also without saving
  $(document).off('mousedown.bpSet').on('mousedown.bpSet', (e) => {
    if (!$(e.target).closest('.ui-dialog').length) $('#dialog_msg').dialog('close');
  });
}

// ---------------------------------------------------------------- the FST tab of the preferences page
// Every setting of the script, in categories. Each change is saved at once (like the tabs of the other scripts), except that
// turning on the automatic break down first shows how many items would go. Needs the tabs of the game's own preferences page.

export function initFstTab() {
  if (!/[?&]cmd=settings(&|$)/.test(location.search)) return;
  const CATS = [['general', 'General'], ['backpack', 'Backpack'], ['break', 'Break down'], ['map', 'Map'], ['pf', 'Path Finder'], ['guild', 'Guild']];
  const panel = (c, v) => ({
    general: part.quickBuff(v) + part.look(v) +
      '<div class="bpSetH">All settings</div><div class="bpSwRow"><a href="#" id="fstReset">Restore the default settings</a> ' + tip('Puts every setting of the Fallen Sword Toolkit back to how it was when you installed it. Item locks and the log are kept.') + '</div>' +
      '<div class="bpSwRow"><a href="#" id="fstClearLog">Clear logs</a> ' + tip('Deletes the list of items that the automatic break down has broken down.') + '</div>' +
      '<div class="bpSetH">Settings in your Notepad ' + tip('Keeps a copy of your toolkit settings (with item locks, saved loadouts, combat sets, player notes, favorite blueprints and Loadout Builder choices) in the game\'s Notepad, in a tab named FST settings, so that you can load it in another browser. Nothing is copied by itself: save again after you change something. The rest of your Notepad stays as it is.') + '</div>' +
      '<div class="fstIoBtns"><button type="button" class="fstBtn go" id="fstNpSave">Save settings to Notepad</button><button type="button" class="fstBtn" id="fstNpLoad">Load settings from Notepad</button></div><div id="fstNpMsg"></div>' +
      '<div class="bpSwRow"><a href="#" id="fstIo">Export/Import settings</a> ' + tip('Shows your settings, item locks, saved loadouts, combat sets, player notes, favorite blueprints and Loadout Builder choices as text that you can copy, download, or replace with a file, for example to use on another browser. Applying a file does not change the combat sets in the game.') + '</div>' +
      '<div id="fstIoBox" style="display:none"><textarea id="fstIoText" spellcheck="false" aria-label="Settings as JSON"></textarea>' +
      '<div class="fstIoBtns"><button type="button" class="fstBtn go" id="fstIoApply">Apply settings</button><button type="button" class="fstBtn" id="fstIoDown">Download JSON</button><button type="button" class="fstBtn" id="fstIoUp">Upload JSON</button>' +
      '<input type="file" id="fstIoFile" accept=".json,application/json" style="display:none"></div><div id="fstIoMsg"></div></div>',
    backpack: part.type(v) + part.filters() + part.display(v) + part.locks(v),
    break: part.autoBreak(v),
    map: part.map(v),
    pf: part.pf(v),
    guild: part.guild(v),
  }[c]);
  let cat = recall('fstCat');
  if (!CATS.some((c) => c[0] === cat)) cat = CATS[0][0];
  const msg = (t) => { $('#fstMsg').text(t); };
  function render() {
    const v = loadSettings();
    draftAlways = new Set(v.always);
    $('#fstBody').html(
      '<div class="fstNav">' + CATS.map((c) => '<span class="fstCat' + (c[0] === cat ? ' bp-on' : '') + '" data-c="' + c[0] + '" role="button" tabindex="0">' + c[1] + '</span>').join('') + '</div>' +
      CATS.map((c) => '<div class="fstPanel" data-c="' + c[0] + '"' + (c[0] === cat ? '' : ' style="display:none"') + '>' + panel(c[0], v) + '</div>').join(''));
    renderZones();
  }
  let busy = false;
  async function save() {
    if (busy) return;
    busy = true;
    try {
      const cur = loadSettings();
      const patch = Object.assign({}, readBackpack(), readOthers(cur));
      const next = Object.assign({}, cur, patch);
      const same = ['autoBreak', 'autoBreakDry', 'autoBreakMin', 'autoBreakMax'].every((k) => cur[k] === next[k]) && cur.autoBreakRar.join() === next.autoBreakRar.join();
      if (!same && next.autoBreak && !next.autoBreakDry && next.autoBreakRar.length) {
        const items = await fetchBag();
        const locked = abLocks();
        const n = items ? autoBreakMatches(items, next, (id) => locked.has(String(id))).length : 0;
        if (n && !window.confirm('Automatic break down is on: ' + n + ' item' + (n === 1 ? '' : 's') + ' in your backpack match and will be broken down right away. This cannot be undone. Continue?')) { render(); return; }
      }
      mergeSettings(patch);
      applyTheme();
      if ($('#fstPfPortals').length) remember('pathfinderPortals', $('#fstPfPortals').prop('checked') ? '1' : '0');
      if ($('#fstPfWays').length) remember('pathfinderWaysOnly', $('#fstPfWays').prop('checked') ? '1' : '0');
      msg('Saved.');
    } finally { busy = false; }
  }
  onSettingEdit = save;
  // after the quick settings have closed (this is sent while they still are open)
  document.addEventListener('fsb:bagsettings', () => setTimeout(() => { if (document.getElementById('fstSettings')) render(); }, 0));

  function build(tabs) {
    ensureSetCss();
    $('head').append('<style id="fstStyle">' +
      '#settingsTabs.ui-tabs .ui-tabs-nav .ui-tabs-anchor{padding:.5em .7em;}' + // the tabs of the preferences page fit next to each other
      '#fstSettings{padding:10px 14px;color:var(--fst-ink, #3b2a14);text-align:left}' +
      '#fstSettings .fstTitle{font-size:16px;font-weight:bold;margin:0 0 8px}#fstSettings .fstTitle small{font-size:11px;font-weight:normal;opacity:.7}' +
      '#fstSettings .fstNav{margin:0 0 6px}' +
      '#fstSettings .fstCat{display:inline-block;min-width:34px;box-sizing:border-box;margin:0 4px 4px 0;padding:4px 12px;text-align:center;cursor:pointer;user-select:none;-webkit-user-select:none;' +
      'font:bold 12px Arial,sans-serif;color:var(--fst-c3a2a12, #3a2a12);background:var(--fst-ce6d6ab, #e6d6ab);border:2px solid var(--fst-edge-2, #8a6a3a);border-radius:4px;}' +
      '#fstSettings .fstCat:hover{background:var(--fst-cf0e3bf, #f0e3bf)}#fstSettings .fstCat.bp-on{background:#c8dc86;border-color:#4f6f12;box-shadow:inset 0 2px 4px rgba(0,0,0,.35)}' +
      '#fstSettings .fstPanel{max-width:520px;padding-bottom:6px}' +
      '#fstSettings .fstMsg{min-height:18px;margin:8px 0 0;font-weight:bold;color:#2c6a12}' +
      '#fstSettings a{color:var(--fst-ink-4, #5a3a10)}' +
      '#fstSettings #fstIoText{display:block;box-sizing:border-box;width:100%;height:200px;margin:4px 0 6px;padding:6px;resize:vertical;font:11px/1.35 Consolas,monospace;color:var(--fst-ink, #3b2a14);background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
      '#fstSettings #fstIoText::-webkit-scrollbar{width:9px;height:9px;}#fstSettings #fstIoText::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);border-radius:4px;box-shadow:inset 0 0 2px color-mix(in srgb, var(--fst-dark, #201703) 60%, transparent);}' +
      '#fstSettings #fstIoText::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;}#fstSettings #fstIoText::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}' +
      '#fstSettings .fstIoBtns{display:flex;flex-wrap:wrap;gap:6px;}#fstSettings #fstIoMsg,#fstSettings #fstNpMsg{min-height:18px;margin-top:6px;font-weight:bold;}' +
      '#fstSettings .fstBtn{cursor:pointer;background:var(--fst-paper-2, #e9d3a0);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:3px 12px;font:bold 12px Arial,sans-serif;box-shadow:0 0 2px #00000066;}' +
      '#fstSettings .fstBtn:hover{background:var(--fst-paper-1, #f3e2b8);}#fstSettings .fstBtn.go{background:#c9dc9a;}#fstSettings .fstBtn.go:hover{background:#d6e8a8;}' +
      '</style>');
    $(tabs).find('.ui-tabs-nav').append('<li><a href="#fstSettings">FST</a></li>');
    $(tabs).append('<div id="fstSettings"><div class="fstTitle">Fallen Sword Toolkit <small>version ' + esc(info.version) + ', build ' + esc(info.build) + '</small></div><div id="fstBody"></div><div class="fstMsg" id="fstMsg"></div></div>');
    render();
    $(tabs).tabs('refresh');
    // the link "More settings" of the backpack lands here
    if (location.hash === '#fstSettings') $(tabs).tabs('option', 'active', $(tabs).find('.ui-tabs-nav li').index($(tabs).find('a[href="#fstSettings"]').parent()));
  }

  $(document).on('change', '#fstSettings input[type=checkbox], #fstSettings input[type=number]', save);
  $(document).on('keydown', '#fstSettings input[type=number]', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }); // not the game's form
  $(document).on('click keydown', '#fstSettings .fstCat', function (e) {
    if (e.type === 'keydown') {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
    }
    cat = $(this).attr('data-c');
    remember('fstCat', cat);
    $('#fstSettings .fstCat').removeClass('bp-on');
    $(this).addClass('bp-on');
    $('#fstSettings .fstPanel').hide().filter('[data-c="' + cat + '"]').show();
  });
  $(document).on('click', '#fstPfUpdate', async (e) => {
    e.preventDefault();
    msg('Updating the Path Finder data...');
    try {
      const d = await refreshMapData();
      msg('Path Finder data updated: built ' + (d.built || 'on an unknown date') + ', ' + d.areas.length + ' areas.');
    } catch (err) { msg('Could not get the Path Finder data (' + err.message + '). Try again later.'); }
  });
  $(document).on('click', '#fstClearLog', (e) => {
    e.preventDefault();
    if (!window.confirm('Delete the break down log?')) return;
    remember('abLog', '[]');
    msg('Logs cleared.');
  });
  $(document).on('click', '#fstReset', (e) => {
    e.preventDefault();
    if (!window.confirm('Put all the Fallen Sword Toolkit settings back to their defaults?')) return;
    saveSettings(Object.assign({}, DEFAULT_SETTINGS, { always: DEFAULT_SETTINGS.always.slice(), autoBreakRar: DEFAULT_SETTINGS.autoBreakRar.slice() }));
    reloadSettings();
    applyTheme();
    remember('pathfinderWaysOnly', '0');
    remember('pathfinderPortals', '1');
    render();
    msg('Defaults restored.');
  });

  // export / import (what is in the file: features/settingsfile.js)
  const fullExport = async () => {
    ioMsg('Reading your combat sets...');
    const out = await buildSettingsFile();
    return { text: JSON.stringify(out.file, null, 2), failed: out.failed };
  };
  const noSets = 'Your combat sets could not be read: they are not in this export.';
  const showExport = async (done) => {
    const out = await fullExport();
    $('#fstIoText').val(out.text);
    ioMsg(out.failed ? noSets : done, out.failed);
  };
  const ioMsg = (t, bad) => { $('#fstIoMsg').text(t).css('color', bad ? '#a00000' : '#2c6a12'); };
  // returns the object in the text, or null with the reason shown
  function readFile(text) {
    const read = readSettingsFile(text);
    if (read.error) ioMsg(read.error, true);
    return read.file || null;
  }
  $(document).on('click', '#fstIo', (e) => {
    e.preventDefault();
    const $b = $('#fstIoBox');
    if ($b.is(':visible')) { $b.hide(); return; }
    $('#fstIoText').val('');
    $b.show();
    showExport('');
  });
  $(document).on('click', '#fstIoDown', async () => {
    const out = await fullExport();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out.text], { type: 'application/json' }));
    a.download = 'fallen-sword-toolkit-settings.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    ioMsg(out.failed ? noSets : 'Settings downloaded.', out.failed);
  });
  $(document).on('click', '#fstIoUp', () => { $('#fstIoFile').val('').trigger('click'); });
  $(document).on('change', '#fstIoFile', function () {
    const f = this.files && this.files[0];
    if (!f) return;
    if (f.size > 2e6) { ioMsg('That file is too big to be a settings file.', true); return; }
    const r = new FileReader();
    r.onload = () => {
      const o = readFile(r.result);
      if (!o) return;
      $('#fstIoText').val(JSON.stringify(o, null, 2));
      ioMsg('The file was loaded into the box. Click "Apply settings" to use it.');
    };
    r.onerror = () => ioMsg('The file could not be read.', true);
    r.readAsText(f);
  });
  // the same file kept in the Notepad (features/notesettings.js)
  const npMsg = (text, bad) => { $('#fstNpMsg').text(text).css('color', bad ? '#a00000' : '#2c6a12'); };
  const npBusy = (on) => $('#fstNpSave, #fstNpLoad').prop('disabled', on);
  $(document).on('click', '#fstNpSave', async () => {
    npBusy(true);
    npMsg('Saving your settings to the Notepad...');
    try {
      const out = await saveToNotepad();
      npMsg(out.failed ? 'Saved to the Notepad without your combat sets, which could not be read.' : 'Settings saved to your Notepad.', out.failed);
    } catch (e) { npMsg('Not saved: ' + e.message + '.', true); }
    npBusy(false);
  });
  $(document).on('click', '#fstNpLoad', async () => {
    if (!window.confirm('Replace the settings in this browser with those saved in your Notepad?')) return;
    npBusy(true);
    npMsg('Reading your Notepad...');
    try {
      const came = applySettingsFile(await readFromNotepad());
      render();
      npMsg('Settings loaded from your Notepad' + (came ? ', with ' + came : '') + '. Reload the page to see all of it.');
    } catch (e) { npMsg('Not loaded: ' + e.message + '.', true); }
    npBusy(false);
  });
  $(document).on('click', '#fstIoApply', () => {
    const o = readFile($('#fstIoText').val());
    if (!o) return;
    const came = applySettingsFile(o);
    render();
    $('#fstIoBox').show();
    showExport('Settings applied' + (came ? ', with ' + came : '') + '. Reload the page to see all of it.');
  });

  // the game builds its tabs after the page is loaded (and other scripts add their own): wait for them
  let tries = 0;
  const wait = setInterval(() => {
    const tabs = document.getElementById('settingsTabs');
    if (tabs && $(tabs).hasClass('ui-tabs') && $(tabs).find('.ui-tabs-nav').length) {
      // the Fallen Sword Helper finds its tab by the id the tabs widget gave it (ui-id-9): its tab has to be added first, so ours waits for it
      // (for 10 seconds at most, in case the helper is not installed)
      if (!tabs.querySelector('a[href="#fshSettings"]') && ++tries <= 20) return;
      clearInterval(wait);
      if (!document.getElementById('fstSettings')) build(tabs);
    } else if (++tries > 40) clearInterval(wait);
  }, 500);
}

export function installSettingsui() {
  // tooltip for the [?] marks; one box in the page, so a window cannot clip it
  $(document).on('mouseenter', '.bpTip', function () {
    let $b = $('#bpTipBox');
    if (!$b.length) $b = $('<div id="bpTipBox"></div>').appendTo('body');
    const r = this.getBoundingClientRect();
    $b.text(this.getAttribute('data-tip')).show();
    const w = $b.outerWidth();
    $b.css({ left: Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8)), top: r.bottom + 6 });
  });
  $(document).on('mouseleave', '.bpTip', () => $('#bpTipBox').hide());
  $(document).on('dragstart', '.bpChip', function (e) {
    dragKey = $(this).attr('data-f');
    e.originalEvent.dataTransfer.setData('text/plain', dragKey);
    e.originalEvent.dataTransfer.effectAllowed = 'move';
    $(this).addClass('bpDragging');
  });
  $(document).on('dragend', '.bpChip', function () {
    $(this).removeClass('bpDragging');
    $('.bpZone').removeClass('bpOver');
  });
  $(document).on('dragover', '.bpZone', function (e) {
    e.preventDefault();
    e.originalEvent.dataTransfer.dropEffect = 'move';
    $(this).addClass('bpOver');
  });
  $(document).on('dragleave', '.bpZone', function (e) {
    if (!this.contains(e.originalEvent.relatedTarget)) $(this).removeClass('bpOver');
  });
  $(document).on('drop', '.bpZone', function (e) {
    e.preventDefault();
    $(this).removeClass('bpOver');
    if (dragKey) moveChip(dragKey, $(this).attr('data-zone') === 'a');
    dragKey = null;
  });
  $(document).on('click keydown', '.bpChoice', function (e) {
    if (e.type === 'keydown') {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
    }
    $(this).closest(QUICK + ',' + TAB).find('.bpChoice[data-g="' + $(this).attr('data-g') + '"]').removeClass('bp-on');
    $(this).addClass('bp-on');
    if (onSettingEdit) onSettingEdit();
  });
  $(document).on('click', '.bpChip', function () {
    const key = $(this).attr('data-f');
    moveChip(key, !draftAlways.has(key));
  });
}
