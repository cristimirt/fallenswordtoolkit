import { withFst } from './game.js';
import { recall, remember } from './settings.js';
import { $ } from './util.js';

// ---------------------------------------------------------------- the medals and what they reward
// The game describes every medal only on its Medal Collection page (index.php?cmd=profile&subcmd=collection), as JSON in
// the script tag #mc-data. A copy is kept in the browser (FSB_medals) so that every page has it: it is read from that page
// when there is none, and again whenever the page itself is visited. Only what is the same for every player is kept.

const KEY = 'medals';
const TRIED = 'medalsTried'; // when reading it last failed or was asked for, so that a failure is not repeated on every page
const FORMAT = 1;
const RETRY = 60 * 60 * 1000;

const pick = (from, keys) => keys.reduce((to, k) => { if (from[k] !== undefined) to[k] = from[k]; return to; }, {});
const values = (v) => (Array.isArray(v) ? v : Object.keys(v || {}).map((k) => v[k]));

// the game's data without anything about the player it was shown for
function definitions(data) {
  const medals = values(data && data.medals).map((m) => Object.assign(
    pick(m, ['id', 'name', 'set', 'description', 'scope', 'note', 'legacy', 'retired', 'bestiary']),
    { tiers: values(m.tiers).map((t) => pick(t, ['tier', 'name', 'target', 'goal', 'reward', 'reward_text', 'total_text', 'art', 'art_small'])) }
  ));
  if (!medals.length) return null;
  return {
    format: FORMAT,
    artBase: data.art_base || 'media/medal-collection/',
    damageScope: (data.rewards && data.rewards.damage_scope) || '',
    sets: values(data.sets).map((s) => pick(s, ['id', 'name', 'description', 'bestiary', 'legacy', 'medals'])),
    medals,
  };
}

function fromDocument(doc) {
  const tag = doc.getElementById('mc-data');
  if (!tag) return null;
  try { return definitions(JSON.parse(tag.textContent)); } catch (e) { return null; }
}

let copy; // the stored copy once it has been read; null when there is none

// -> { sets, medals: [{ id, name, tiers: [{ tier, name, goal, reward, reward_text, total_text }] }], damageScope } or null
export function medalData() {
  if (copy === undefined) {
    try { copy = JSON.parse(recall(KEY)); } catch (e) { copy = null; }
    if (!copy || copy.format !== FORMAT) copy = null;
  }
  return copy;
}

export const medalById = (id) => {
  const data = medalData();
  return (data && data.medals.filter((m) => String(m.id) === String(id))[0]) || null;
};

function store(data) {
  copy = data;
  remember(KEY, JSON.stringify(data));
}

let asked = false; // once a page is enough

// reads the collection page and keeps its data; unless "now", not again within an hour of the last try
function download(now) {
  if (asked || (!now && Date.now() - (+recall(TRIED) || 0) < RETRY)) return;
  asked = true;
  remember(TRIED, String(Date.now()));
  $.ajax({
    url: withFst('/index.php?cmd=profile&subcmd=collection'),
    dataType: 'text',
    success: (html) => {
      // parsed on its own: nothing in it runs or loads
      const data = fromDocument(new DOMParser().parseFromString(html, 'text/html'));
      if (data) store(data);
    },
  });
}

// a medal that the copy does not know (the game got new ones): read it again
export const refreshMedals = () => download(false);

export function initMedalData() {
  if (window.top !== window.self) return;
  const here = fromDocument(document);
  if (here) store(here);
  else if (!medalData()) download(false);
}
