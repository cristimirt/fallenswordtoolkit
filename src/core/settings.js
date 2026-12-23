// ---------------------------------------------------------------- settings
// Stored in localStorage under the FST_ prefix (Fallen Sword Toolkit), per character: FST_<character>|<name>, so that players who
// share a computer and a browser have their own settings and history. The character is the name in the top bar of the game.
// Earlier versions used FSB_ (FSB_<name>, without a character, and for a while FSB_<character>|<name>). The first time a game page
// is opened after the update, every name of the toolkit is moved to FST_, and the old keys are removed: the ones without a
// character go to the character who opens that page first. Names of other scripts that use FSB_ are left alone.
export const FST = 'FST_';
const OLD = 'FSB_';
const MIGRATED_KEY = FST + '@migrated';
// the names the toolkit keeps (win_<id> too); what an earlier version kept and the toolkit no longer uses is just removed
const OWN_NAMES = new Set(['settings', 'abLog', 'advOpen', 'blueprintView', 'blueprints', 'combatMax', 'combatSnap', 'combatTemp', 'filtersOpen', 'footprints', 'footprintsOn', 'fstCat', 'gearDraft', 'gearExcl', 'gearFind', 'gearOpts', 'gearSaved', 'gsComposed2', 'gsMembers', 'gsPos', 'gsSize', 'gsTab', 'gsView', 'loyaltyTips', 'lockPruned', 'locked', 'matchAny', 'medals', 'medalsTried', 'msgView', 'msgHistory3', 'msgRel', 'pathfinderDest', 'pathfinderOpen', 'pathfinderPortals', 'pathfinderPos', 'pathfinderUrl', 'pathfinderWaysOnly', 'qbPos', 'qbSort', 'rarityPips', 'sgCLvl', 'sgComp', 'sgLearn', 'sgLvl', 'sgPot', 'sgQ', 'sgSort', 'sgSrc', 'sgType', 'sidebar', 'skillList2', 'sortDesc', 'sortKey', 'sortOrder']);
const GONE_NAMES = new Set(['@owner', 'msgHistory', 'msgHistory2']);
const isOwnName = (n) => OWN_NAMES.has(n) || n.indexOf('win_') === 0;

let who = '';
function migrate() {
  try {
    if (localStorage.getItem(MIGRATED_KEY)) return;
    localStorage.setItem(MIGRATED_KEY, who);
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); if (k.indexOf(OLD) === 0) keys.push(k); }
    keys.forEach((k) => {
      const rest = k.slice(OLD.length), bar = rest.indexOf('|');
      const name = bar < 0 ? rest : rest.slice(bar + 1);
      if (!isOwnName(name) && !GONE_NAMES.has(name)) return;
      if (isOwnName(name)) {
        const to = FST + (bar < 0 ? who : rest.slice(0, bar)) + '|' + name;
        if (localStorage.getItem(to) === null) localStorage.setItem(to, localStorage.getItem(k));
      }
      localStorage.removeItem(k);
    });
  } catch (err) { /* storage unavailable */ }
}
export function charName() {
  if (who) return who;
  for (const w of [window, window.top]) {
    try {
      const e = w.document.getElementById('statbar-character');
      const n = e && e.textContent.trim();
      if (n) { who = n; migrate(); return who; }
    } catch (err) { /* another site's frame */ }
  }
  return '';
}
// the storage key of a name, for the character who plays now
export const keyFor = (k) => FST + (charName() ? charName() + '|' : '') + k;
const stored = (k) => localStorage.getItem(keyFor(k));

const settingsKey = () => keyFor('settings');

// [key, label, group]: group q = quality row, p = property buttons, d = dropdowns.
export const FILTERS = [
  ['rarity', 'Quality', 'q'],
  ['eq', 'Equippable', 'p'],
  ['use', 'Usable', 'p'],
  ['box', 'Container', 'p'],
  ['dup', 'Duplicates', 'p'],
  ['tg', 'Guild Tagged', 'p'],
  ['bound', 'Bound', 'p'],
  ['set', 'Set', 'p'],
  ['hf', 'Hellforge Level', 'd'],
  ['craft', 'Craft Level', 'd'],
];

export const PER_PAGE_CHOICES = [10, 20, 30, 40, 50, 100];

export const SIZE_CHOICES = [50, 75, 100];

export const THEMES = ['auto', 'orange', 'gray']; // colour theme: follow the game, or force one

 // item icon size, percent
export const DEFAULT_SETTINGS = { typeStyle: 'new', always: ['tg'], perPage: 20, size: 100, empty: true, modernPager: true, lockUse: true, lockExtract: true, quickBuffPopup: true, quickBuffInfo: true, autoBreak: false, autoBreakDry: false, autoBreakRar: [0, 1], autoBreakMin: null, autoBreakMax: null, breakBtn: true, creatureProgress: true, wikiBtn: true, pfEnabled: true, rowGuard: true, rowView: false, footprints: true, notifStyle: true, guildStore: true, loyaltyInfo: true, ladderInfo: true, bazaarInfo: true, arenaShop: true, composeGold: true, composeAuto: false, tipCache: true, skillGuide: true, portalSearch: true, mapTips: true, gearBuilder: true, combatSets: true, blueprintList: true, messaging: true, playerNotes: true, relicList: true, sendFilters: true, mobileLayout: false, theme: 'auto' };

export const lvlOrNull = (v) => { const n = parseInt(v, 10); return isNaN(n) || n < 0 ? null : n; };

export function loadSettings() {
  let o = {};
  try { o = JSON.parse(stored('settings')) || {}; } catch (e) { /* ignore */ }
  const keys = FILTERS.map((f) => f[0]);
  return {
    typeStyle: o.typeStyle === 'old' ? 'old' : 'new',
    always: Array.isArray(o.always) ? o.always.filter((k) => keys.indexOf(k) !== -1) : DEFAULT_SETTINGS.always.slice(),
    perPage: PER_PAGE_CHOICES.indexOf(o.perPage) !== -1 ? o.perPage : DEFAULT_SETTINGS.perPage,
    size: SIZE_CHOICES.indexOf(o.size) !== -1 ? o.size : DEFAULT_SETTINGS.size,
    empty: o.empty !== false,
    // was two settings: topPager (the copy above the items) and, new in 1.10, the rounded links
    modernPager: o.modernPager !== undefined ? o.modernPager !== false : o.topPager !== false,
    lockUse: o.lockUse !== false,
    lockExtract: o.lockExtract !== false,
    quickBuffPopup: o.quickBuffPopup !== false,
    quickBuffInfo: o.quickBuffInfo !== false,
    autoBreak: o.autoBreak === true,
    autoBreakDry: o.autoBreakDry === true,
    autoBreakRar: Array.isArray(o.autoBreakRar) ? o.autoBreakRar.filter((r) => r === 0 || r === 1 || r === 2) : DEFAULT_SETTINGS.autoBreakRar.slice(),
    autoBreakMin: lvlOrNull(o.autoBreakMin),
    autoBreakMax: lvlOrNull(o.autoBreakMax),
    breakBtn: o.breakBtn !== false,
    creatureProgress: o.creatureProgress !== false,
    wikiBtn: o.wikiBtn !== false,
    pfEnabled: o.pfEnabled !== false,
    rowGuard: o.rowGuard !== false,
    rowView: o.rowView === true,
    footprints: o.footprints !== false,
    notifStyle: o.notifStyle !== false,
    guildStore: o.guildStore !== false,
    loyaltyInfo: o.loyaltyInfo !== false,
    arenaShop: o.arenaShop !== false,
    ladderInfo: o.ladderInfo !== false,
    bazaarInfo: o.bazaarInfo !== false,
    composeGold: o.composeGold !== false,
    portalSearch: o.portalSearch !== false,
    mapTips: o.mapTips !== false,
    gearBuilder: o.gearBuilder !== false,
    combatSets: o.combatSets !== false,
    blueprintList: o.blueprintList !== false,
    messaging: o.messaging !== false,
    playerNotes: o.playerNotes !== false,
    relicList: o.relicList !== false,
    sendFilters: o.sendFilters !== false,
    mobileLayout: o.mobileLayout === true,
    theme: THEMES.indexOf(o.theme) !== -1 ? o.theme : 'auto',
    composeAuto: o.composeAuto === true,
    tipCache: o.tipCache !== false,
    skillGuide: o.skillGuide !== false,
  };
}

export function saveSettings(v) {
  try { localStorage.setItem(settingsKey(), JSON.stringify(v)); } catch (e) { /* storage unavailable */ }
}

// changes some settings, keeps the others as they are saved now (another tab may have changed them)
export function mergeSettings(patch) {
  SET = Object.assign(loadSettings(), patch);
  saveSettings(SET);
  return SET;
}

export let SET = loadSettings();

// Last state of Match Any, Advanced filters, Sort by and Sort order: written whenever
// they change, read back when the page loads.
export const remember = (k, v) => { try { localStorage.setItem(keyFor(k), v); } catch (e) { /* storage unavailable */ } };

export const recall = (k) => { try { return stored(k); } catch (e) { return null; } };
// reads the stored settings again (after they were replaced as a whole)
export function reloadSettings() {
  SET = loadSettings();
  return SET;
}
