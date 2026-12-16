import { ENHANCEMENTS } from '../core/enhancements.js';
import { itemIdOf } from '../core/itemtips.js';
import { guideUrl, wikiUrl } from '../core/links.js';
import { loadMapData, PF_SITE } from '../core/mapdata.js';
import { $, esc } from '../core/util.js';

// ---------------------------------------------------------------- Bestiary: what a creature's page leaves out
// On the page of one creature: what each of its enhancements does (on hover, under a dotted line), links to the Guide and the
// Wiki for the creature and for each of its drops, and for each known habitat the realm's level (from the Path Finder's map
// data) with links to the Guide, the Wiki and the Path Finder. Which of these there are depends on how far the game has
// unlocked the creature's notes. The game draws the page itself and draws it again for every creature that is opened.
// On the Collection tab, the tooltip of a medal gets the reward on a row of its own, and its state on another.

const attr = (s) => esc(s).replace(/"/g, '&quot;');
const norm = (s) => String(s || '').trim().toLowerCase();

const link = (url, text, tip) => '<a href="' + attr(url) + '" target="_blank" rel="noopener" title="' + attr(tip) + '">' + text + '</a>';
// a row of small buttons; entries: [url, text, tooltip]
function buttons(entries) {
  const row = document.createElement('span');
  row.className = 'fsbBeLinks';
  row.innerHTML = entries.map((e) => link(e[0], e[1], e[2])).join('');
  return row;
}
// the Guide button needs the number of the thing in the Guide, so there is none when that is not known
const guideAndWiki = (name, kind, id) => (id ? [[guideUrl(kind, id), 'Guide', 'Guide page of ' + name]] : []).concat([[wikiUrl(name), 'Wiki', 'Wiki page of ' + name]]);

// true the first time it is asked about an element
const fresh = (el) => !el.hasAttribute('data-fsb-be') && (el.setAttribute('data-fsb-be', ''), true);

// the creature that is open: the address has its number, also after opening another one from the list
const creatureId = () => Number(new URLSearchParams(location.search).get('creature_id')) || 0;

function addName(root) {
  const h = root.querySelector('.bestiary-hero-copy > h2');
  const id = creatureId();
  // an undiscovered creature has no name ("An unwritten entry")
  if (!h || !root.querySelector('img.bestiary-portrait') || !fresh(h)) return;
  const name = h.textContent.trim();
  h.appendChild(buttons(guideAndWiki(name, 'creature', id)));
}

function addEnhancements(root) {
  root.querySelectorAll('tr.bestiary-enhancement > th').forEach((th) => {
    if (!fresh(th)) return;
    const name = th.textContent.trim();
    const key = Object.keys(ENHANCEMENTS).find((k) => norm(k) === norm(name));
    if (!key) return;
    const span = document.createElement('span');
    span.className = 'fsbBeEnh';
    span.tabIndex = 0;
    span.textContent = name;
    span.setAttribute('title', ENHANCEMENTS[key]); // shown as the game's tooltip (core/tips.js)
    th.textContent = '';
    th.appendChild(span);
  });
}

function addDrops(root) {
  root.querySelectorAll('tr.bestiary-loot .bestiary-item-label').forEach((label) => {
    if (!fresh(label)) return;
    const name = label.textContent.trim();
    label.parentNode.appendChild(buttons(guideAndWiki(name, 'item', itemIdOf(label.getAttribute('data-tipped') || ''))));
  });
}

let areas = null; // realm name -> area of the Path Finder's map data
let asked = false;
function addHabitats(root) {
  const cells = Array.from(root.querySelectorAll('table[aria-label="Known habitats"] tbody td')).filter((td) => !td.hasAttribute('data-fsb-be'));
  if (!cells.length) return;
  if (!areas && !asked) {
    asked = true;
    // without the map data the rows still get their links, only without the level and the Guide page of the realm itself
    loadMapData()
      .then((d) => { areas = new Map(d.areas.filter((a) => a.kind === 'realm').map((a) => [norm(a.name), a])); })
      .catch(() => { areas = new Map(); })
      .then(() => addHabitats(root));
  }
  if (!areas) return;
  cells.forEach((td) => {
    fresh(td);
    const name = td.textContent.trim();
    const area = areas.get(norm(name));
    if (area && area.level) {
      const level = document.createElement('span');
      level.className = 'fsbBeLevel';
      level.textContent = ' (' + area.level + ')';
      td.appendChild(level);
    }
    const realmGuide = area && area.guideId
      ? 'https://guide.fallensword.com/index.php?cmd=realms&subcmd=view&realm_id=' + area.guideId
      : 'https://guide.fallensword.com/index.php?cmd=realms&search_name=' + encodeURIComponent(name);
    td.appendChild(buttons([
      [realmGuide, 'Guide', 'Guide page of ' + name],
      [wikiUrl(name), 'Wiki', 'Wiki page of ' + name],
      [PF_SITE + '#area=' + encodeURIComponent(area ? area.name : name), 'Path Finder', 'The way to ' + name + ' on the Path Finder website'],
    ]));
  });
}

// the medals of the Collection tab: their data is in the page, by the number of the medal (in the medal's link) and the
// place of the tier among the medal's pictures
let medals = null;
function medalTier(el) {
  if (!medals) {
    try { medals = new Map(Object.values(JSON.parse(document.getElementById('bestiary-data').textContent).medals).map((m) => [String(m.id), m])); } catch (e) { return null; }
  }
  const medal = medals.get((/#medal-(\d+)/.exec(el.getAttribute('href') || '') || [])[1]);
  const tier = medal && medal.tiers[Array.prototype.indexOf.call(el.parentNode.children, el)];
  return tier ? { medal, tier } : null;
}

const row = (text, color) => '<div' + (color ? ' style="color:' + color + '"' : '') + '>' + esc(text) + '</div>';

function medalTip(e) {
  const el = e.target.closest && e.target.closest('a.bestiary-medal');
  // only once the game has given it its tooltip: until then, try again on the next visit of the pointer
  if (!el || el.hasAttribute('data-fsb-be') || !$.fn.qtip || el.getAttribute('data-hasqtip') === null) return;
  const found = medalTier(el);
  const api = found && $(el).qtip('api');
  if (!api) return;
  fresh(el);
  const { medal, tier } = found;
  const state = tier.granted ? row('Granted', '#9fe06a') : row(medal.preview ? 'Preview only' : tier.earned ? 'Earned' : 'Locked');
  api.set('content.text', row(tier.name + ': ' + tier.requirement) + row('Reward: ' + tier.reward_text) + state);
}

export function initBestiary() {
  const root = document.getElementById('bestiary-detail');
  if (!root) return; // not the bestiary
  const css = document.createElement('style');
  css.textContent =
    '#bestiary-detail .fsbBeLinks{display:inline-flex;flex-wrap:wrap;gap:3px;margin-left:8px;vertical-align:middle}' +
    '#bestiary-detail .fsbBeLinks a{display:inline-block;padding:2px 5px;border:1px solid var(--fst-ink-2, #4f3717);border-radius:3px;background:var(--fst-ce9d6a8, #e9d6a8);color:var(--fst-ink-2, #4f3717);font:700 10px/1.2 Verdana,Arial,sans-serif;text-decoration:none;white-space:nowrap}' +
    '#bestiary-detail .fsbBeLinks a:hover{background:var(--fst-cf6e7bf, #f6e7bf)}' +
    // under the names in the narrow tables
    '#bestiary-detail td .fsbBeLinks{display:flex;margin:3px 0 1px}' +
    '#bestiary-detail tr.bestiary-loot .fsbBeLinks{margin-left:25px}' +
    '#bestiary-detail .fsbBeEnh{border-bottom:1px dotted currentColor;cursor:help}';
  document.head.appendChild(css);
  // caught on the way down, so that the rows are there before the tooltip is drawn
  document.addEventListener('mouseover', medalTip, true);
  const decorate = () => { addName(root); addEnhancements(root); addDrops(root); addHabitats(root); };
  new MutationObserver(decorate).observe(root, { childList: true, subtree: true });
  decorate();
}
