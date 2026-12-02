import { withFst } from '../core/game.js';
import { loadSettings } from '../core/settings.js';
import { $, esc } from '../core/util.js';

// ---------------------------------------------------------------- hunting: Bestiary progress in the action list
// Next to the name of every creature in the action list: how many more kills finish its Bestiary entry (a tick when it is
// finished, "New" when it is not in the Bestiary yet). Hovering it says the kills so far and when the next stage comes.
// The numbers are the ones the Bestiary page carries for every creature (kills, and the kills each of the 4 stages needs, which
// depend on the creature's rarity). They are read from that page when the list is first drawn; after that every win the game
// reports counts here at once (one kill, times the multiplier of the Doubler when it is active; a titan counts times the Titan
// Doubler instead, and a global event creature, the ones with "(Global)" after their name, is not doubled), and while you are fighting the page is read again every 10 seconds.
const REFRESH_EVERY = 10000; // while fighting
const ACTIVE_FOR = 30000; // how long after the last fight the page keeps being read
const DOUBLER = 26; // the ids of the buffs
const TITAN_DOUBLER = 167;
const TITAN = 4; // the creature type of a titan in the action list (creature-N)
const GLOBAL_EVENT = /\(Global\)\s*$/i; // the name of a global event creature

let entries = null; // creature id -> entry of the Bestiary
let names = null; // name -> entry, for the creatures that are told apart by their name only
let loading = null;
function load() {
  if (loading) return loading;
  loading = fetch(withFst('/index.php?cmd=bestiary'), { credentials: 'same-origin' })
    .then((r) => r.text())
    .then((t) => {
      const el = new DOMParser().parseFromString(t, 'text/html').getElementById('bestiary-data');
      entries = new Map(JSON.parse(el.textContent).entries.map((e) => [e.id, e]));
      names = null;
    })
    .catch((e) => console.debug('[Toolkit] could not read the Bestiary progress', e))
    .then(() => { loading = null; });
  return loading;
}
// a row with no Attack link (a titan) has no number: it is found by its name, when only one creature has it
function byName(name) {
  if (!names) {
    names = new Map();
    entries.forEach((e) => { if (e.name) names.set(e.name, names.has(e.name) ? null : e); });
  }
  return names.get(name) || null;
}

// the multiplier a kill counts with, from the tooltip of the buff ("4x Stamina usage in combat in return for 4x gold/xp")
function multiplier(type, global) {
  if (global) return 1;
  const id = type === TITAN ? TITAN_DOUBLER : DOUBLER;
  try {
    const now = Date.now() / 1000;
    const buff = GameData.player().buffs.find((b) => b.id === id && (!b.expires || b.expires > now));
    const m = buff && /(\d+)\s*x/i.exec(buff.tooltip || '');
    return m ? Number(m[1]) : 1;
  } catch (e) { return 1; }
}

const fmt = (n) => n.toLocaleString('en-US');
// { text, tip } for a creature's entry
function describe(e) {
  if (!e || !e.thresholds) return { text: 'New', tip: 'Not in your Bestiary yet: the first kill starts its entry.' };
  const stages = Object.keys(e.thresholds).map(Number).sort((a, b) => a - b);
  const final = e.thresholds[stages[stages.length - 1]];
  const left = Math.max(0, final - e.kills);
  const next = stages.find((s) => e.thresholds[s] > e.kills);
  const lines = [esc(e.name) + ': ' + fmt(e.kills) + ' kill' + (e.kills === 1 ? '' : 's')];
  lines.push(left ? fmt(left) + ' more to finish the entry (' + fmt(final) + ' in all)' : 'The entry is finished.');
  if (next && next !== stages[stages.length - 1]) lines.push('Stage ' + next + ' in ' + fmt(e.thresholds[next] - e.kills) + ' more (at ' + fmt(e.thresholds[next]) + ')');
  return { text: left ? fmt(left) : '✓', tip: lines.join('<br>') };
}

export function initCreatureProgress() {
  if (!loadSettings().creatureProgress) return;
  const style = document.createElement('style');
  style.textContent = '#actionList .fsbCrProg{margin-left:6px !important;font-size:10px !important;font-weight:bold;color:#7a4a00;cursor:help;white-space:nowrap;}' +
    '#actionList .fsbCrProg.done{color:#2f7a1a;}#actionList .fsbCrProg.new{color:#1f4f99;}';
  document.head.appendChild(style);

  let rows = new Map(); // place in the action list -> { entry, type }, as drawn last: a fight's result names the place
  function decorate() {
    if (!entries) return;
    const seen = new Map();
    document.querySelectorAll('#actionList li.actionListItem.creature').forEach((li) => {
      const header = li.querySelector('.header');
      if (!header) return;
      const attack = li.querySelector('a.attack');
      const m = attack && /action-attack-creature-(\d+)/.exec(attack.className);
      const type = Number((/creature-(\d+)/.exec(li.className) || [])[1]);
      const icon = li.querySelector('a.icon');
      const name = (icon && icon.getAttribute('data-name')) || '';
      const entry = m ? entries.get(Number(m[1])) : byName(name);
      // a creature the Bestiary does not list is new; a row that cannot be told apart gets nothing
      if (!m && !entry) return;
      seen.set(li.getAttribute('data-action-index'), { id: m ? Number(m[1]) : entry.id, type, global: GLOBAL_EVENT.test(name) });
      const d = describe(entry);
      let badge = header.querySelector('.fsbCrProg');
      if (!badge) {
        badge = document.createElement('span');
        header.appendChild(badge);
      }
      const cls = 'fsbCrProg tip-static' + (d.text === '✓' ? ' done' : d.text === 'New' ? ' new' : '');
      // only touched when it changes: this runs for every change of the list, its own included
      if (badge.className !== cls) badge.className = cls;
      if (badge.textContent !== d.text) badge.textContent = d.text;
      if (badge.getAttribute('data-tipped') !== d.tip) badge.setAttribute('data-tipped', d.tip);
    });
    rows = seen;
  }

  let fought = 0;
  let timer = 0;
  // every win the game reports: the kills count at once
  function onResult(_e, data) {
    try {
      const res = data && data.response;
      if (!res || res.response !== 0 || !res.data || res.data.winner !== 0 || (res.data.type !== 0 && res.data.type !== 2)) return;
      fought = Date.now();
      const row = rows.get(String(data.passback));
      const entry = row && entries && entries.get(row.id);
      if (!row) return;
      if (!entry || !entry.thresholds) { // its first kill: what it needs is only known to the Bestiary page
        clearTimeout(timer);
        timer = setTimeout(() => load().then(decorate), 1500);
        return;
      }
      entry.kills += multiplier(row.type, row.global);
      requestAnimationFrame(decorate);
    } catch (e) { console.debug('[Toolkit] could not count a kill', e); }
  }

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; decorate(); });
  };
  let tries = 0;
  const wait = setInterval(() => {
    tries++;
    const box = document.getElementById('actionContainer');
    if (box) {
      clearInterval(wait);
      load().then(decorate);
      new MutationObserver(schedule).observe(box, { childList: true, subtree: true });
      if ($ && typeof $.subscribe === 'function') $.subscribe('2-success.action-response', onResult);
      // the Bestiary's own numbers, now and then while fighting: they put right whatever the count here missed
      setInterval(() => { if (Date.now() - fought < ACTIVE_FOR && !document.hidden) load().then(decorate); }, REFRESH_EVERY);
    } else if (tries > 60) {
      clearInterval(wait);
    }
  }, 500);
}
