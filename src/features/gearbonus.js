import { BASE_BUFFS, BOOSTED, FIGHT_BUFFS, GAIN_BUFFS, GEAR_BUFFS, HP_BUFF, ITEM_BUFFS, LEVEL_SPREAD, MOVE_BUFFS, PIECE_BUFFS, buffKind, buffedBase, makeBoost, readAchievement, readRelic, readStructure } from '../core/bonuses.js';
import { loadSkills, skillIcon, skillList } from '../core/buffs.js';
import { ENHANCEMENTS } from '../core/enhancements.js';
import { withFst } from '../core/game.js';
import { $, esc } from '../core/util.js';
import { effect as effectAt } from '../core/skilleffect.js';

// ---------------------------------------------------------------- loadout builder: what is added to the totals
// The switches "Base stats", "Guild structures", "Guild relics" and "Guild achievements", and the buffs you add, each at a level: "Add
// buffs..." opens a panel with every skill of the game (as on the Skills Guide), to search; added ones are edited and removed in the
// list. All is kept with the search options. Which buffs are counted is core/bonuses.js buffKind. What the switches add is read from the game's own pages when first needed, and again each time the
// window is opened or on "Read again", as a guild can lose a relic: your Attributes page, the guild's page (structures with their
// levels, and relics) and its achievements. Only pages are read. The sums are core/bonuses.js. gearbuilder.js makes it with `g`:
// { attr, num, opts, toggleHtml, enhChip, box(), changed() }.
const ENH_NAMES = Object.keys(ENHANCEMENTS);
const KINDS = { base: ['Counted, on base values', 'ok'], waiting: ['Not counted yet', 'wait'], fight: ['Counted, from the start of a fight', 'ok'], upgrade: ['Counted, on items\u2019 upgrades', 'ok'], gear: ['Counted', 'ok'], none: ['Changes nothing in these totals', 'no'] };
// what the skills that look at the gear take, in the tag and in words
const NEEDS = { sets: ['Counted, per complete set', 'for each complete set'], allSet: ['Counted when every item is in a set', 'when every item is part of a set (complete or not)'], close: ['Counted when item levels are close', 'when every item\u2019s level is within ' + LEVEL_SPREAD + ' of the others\u2019'] };
// "a", "a and b", "a, b and c"
const listed = (names) => (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0] || '');
const named = (list, name) => list.find((x) => x[0] === name);
const LEVEL_MAX = 5; // digits
const SWITCHES = [['structures', 'Guild structures', ''], ['relics', 'Guild relics', 'Your guild can lose a relic: "Read again" shows what it holds now.'], ['achievements', 'Guild achievements', 'Those your guild has completed.']];
const TYPE_DELAY = 500;

export const BONUS_CSS =
  '#fsbGb .gbBonus .gbSw{margin-top:5px;}#fsbGb .gbBonus details{padding:2px 0 0;}#fsbGb .gbBuffs{margin-top:3px;}' +
  '#fsbGb .gbBuffs li{display:flex;flex-wrap:wrap;align-items:center;gap:0 5px;margin-bottom:3px;padding:2px 4px 2px 6px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:3px;}#fsbGb .gbBuffs li>span{flex:1;min-width:0;overflow-wrap:anywhere;cursor:help;}#fsbGb .gbBuffs li>small{flex-basis:100%;}' +
  '#fsbGb input.gbLevel{width:56px;background:var(--fst-paper, #f6e8c4);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:1px 4px;font:12px Arial,sans-serif;}' +
  '#fsbGb .gbKind{font-size:10px;opacity:.75;}#fsbGb .gbKind.ok{color:#2f6a0a;opacity:1;}#fsbGb .gbKind.wait{color:var(--fst-ca0480a, #a0480a);opacity:1;}' +
  '#fsbGb .gbBonus .gbBad{color:#a00000;margin-top:4px;}' +
  '#fsbGb .gbCBonus{padding:2px 10px 4px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 13.3%, transparent);}#fsbGb .gbCBonus>details{padding:2px 0;}' +
  '#fsbGb .gbCBonus .gbBonus{max-width:320px;padding-bottom:4px;}' +
  // the panel with every buff
  '#fsbGb .gbBuffOv{position:absolute;left:0;top:0;right:0;bottom:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:10px;background:color-mix(in srgb, var(--fst-c0a0602, #0a0602) 45%, transparent);border-radius:3px;}' +
  '#fsbGb .gbBuffPop{display:flex;flex-direction:column;width:640px;max-width:100%;height:100%;background:var(--fst-paper-2, #e9d3a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 0 10px 0 #000;}' +
  '#fsbGb .gbBuffHead{display:flex;align-items:center;gap:8px;padding:6px 8px;background:var(--fst-gold-3, #c9a869);border-radius:3px 3px 0 0;}#fsbGb .gbBuffHead b{flex:1;font-size:13px;}' +
  '#fsbGb .gbBuffBar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:7px 10px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);}#fsbGb .gbBuffBar .gbText{flex:1;min-width:150px;}#fsbGb .gbBuffBar .gbSw{margin:0;}' +
  '#fsbGb .gbBuffList{flex:1;min-height:0;overflow-y:auto;padding:8px;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
  '#fsbGb .gbBuff{display:flex;align-items:center;gap:9px;margin-bottom:6px;padding:6px 8px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:4px;}#fsbGb .gbBuff.on{border-color:#3f7a12;box-shadow:0 0 0 1px #3f7a12;}' +
  '#fsbGb .gbBuff img{flex:none;width:36px;height:36px;border-radius:3px;background:var(--fst-c2e261c, #2e261c);}#fsbGb .gbBuffMain{flex:1;min-width:0;line-height:1.4;}#fsbGb .gbBuffMain small{display:block;}#fsbGb .gbAt{color:#2f6a0a;font-weight:bold;}' +
  '#fsbGb .gbBuffDo{flex:none;display:flex;align-items:center;gap:5px;}#fsbGb .gbBuffDo .gbBtn{min-width:62px;}' +
  '@media (max-width:720px){#fsbGb .gbBuffOv{padding:4px;}#fsbGb .gbBuff{flex-wrap:wrap;}#fsbGb .gbBuffDo{margin-left:auto;}}';

// the page as a document of its own: nothing in it is loaded or run
const readPage = (data) => new Promise((resolve, reject) => {
  $.ajax({ url: withFst('/index.php'), data, dataType: 'text', success: (text) => resolve(new DOMParser().parseFromString(text, 'text/html')), error: () => reject(new Error('the page did not load')) });
});
const plain = (html) => String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// the Attributes page: a row for each stat, its name and the base value you have put into it
async function readBase() {
  const doc = await readPage({ cmd: 'levelup' });
  const base = BOOSTED.map(() => null);
  doc.querySelectorAll('tr').forEach((tr) => {
    if (tr.cells.length !== 3) return;
    const label = tr.cells[0].querySelector('span');
    const k = label ? BOOSTED.indexOf(label.textContent.trim()) : -1;
    const value = tr.cells[1].textContent.replace(/[\s,]/g, '');
    if (k !== -1 && /^\d+$/.test(value)) base[k] = Number(value);
  });
  if (base.includes(null)) throw new Error('your base stats were not found on the Attributes page');
  return base;
}

async function readGuildBonuses() {
  const [page, medals] = await Promise.all([readPage({ cmd: 'guild', subcmd: 'manage' }), readPage({ cmd: 'guild', subcmd: 'achievements' })]);
  if (!/Structures\s*\(\d+\s*\/\s*\d+\)/.test(page.body.textContent)) throw new Error('your guild page was not found (are you in a guild?)');
  const structures = [];
  const seen = new Set();
  page.querySelectorAll('a.tip-static[data-tipped]').forEach((a) => {
    const name = a.textContent.trim();
    const row = name && a.closest('table') && a.closest('table').closest('tr');
    const level = row && row.cells[1] ? row.cells[1].textContent.trim() : '';
    if (!/^\d+$/.test(level) || seen.has(name)) return;
    seen.add(name);
    const gives = readStructure(plain(a.getAttribute('data-tipped')), Number(level), ENH_NAMES);
    if (gives) structures.push(gives);
  });
  const relics = Array.from(page.querySelectorAll('[data-tipped]'))
    .map((el) => el.getAttribute('data-tipped'))
    .filter((tip) => /Relic Bonuses/.test(tip))
    .map((tip) => readRelic(tip.split(/<br\s*\/?>/i).map(plain), ENH_NAMES));
  const shown = Array.from(medals.querySelectorAll('img[data-tipped]')).map((el) => plain(el.getAttribute('data-tipped'))).filter((text) => /Reward:/.test(text));
  if (!shown.length) throw new Error('your guild\'s achievements were not found');
  return { structures, relics, achievements: shown.map(readAchievement).filter(Boolean) };
}

const READERS = { base: readBase, guild: readGuildBonuses };
const WHAT = { base: 'your base stats', guild: 'your guild\'s bonuses' };

export function createBonuses(g) {
  const on = g.opts.bonus = Object.assign({ base: false, structures: false, relics: false, achievements: false, buffs: {} }, g.opts.bonus);
  let have = { base: null, guild: null };
  let reading = {}; // part -> the promise while it is read
  let errors = {};
  const open = {}; // which of the folded lists are open, over redraws
  let wait = 0;
  let panel = null; // while the panel with every buff is open: { text, mine: only those that change totals, state, levels: typed ones, from }

  const needed = () => [on.base ? 'base' : '', on.structures || on.relics || on.achievements ? 'guild' : ''].filter(Boolean);
  const ready = () => needed().every((part) => have[part]);
  const boost = () => makeBoost(on, { base: have.base, buffs: on.buffs, guild: have.guild });

  function read(part) {
    if (reading[part]) return reading[part];
    delete errors[part];
    const mine = have; // a window closed in between starts afresh
    const done = READERS[part]().then((value) => { if (have === mine) have[part] = value; })
      .catch((e) => { if (have === mine) errors[part] = e.message; })
      .then(() => { if (have === mine) { delete reading[part]; g.changed(); } });
    reading[part] = done;
    return done;
  }
  // reads what the switches ask for and is not there yet; -> whether it is all there
  async function load() {
    await Promise.all(needed().filter((part) => !have[part]).map(read));
    return ready();
  }

  // what the switches add, in words, for a note above totals ('' when nothing is on)
  function note() {
    const parts = [];
    if (on.base && have.base) parts.push(added().some((n) => buffKind(n) === 'base') ? 'your base stats with the base-stat buffs' : 'your base stats');
    if (have.guild) SWITCHES.forEach(([key, label]) => { if (on[key]) parts.push(label.toLowerCase()); });
    const missing = needed().filter((part) => !have[part]).map((part) => WHAT[part]);
    const fight = added().filter((n) => buffKind(n) === 'fight');
    if (fight.length) parts.push(listed(fight) + ' (as in a fight: your profile doesn’t show ' + (fight.length > 1 ? 'them' : 'it') + ')');
    const item = added().filter((n) => buffKind(n) === 'upgrade');
    if (item.length && g.opts.upgraded) parts.push(listed(item) + ' on items\u2019 craft and hell forge');
    const pieces = added().filter((n) => named(PIECE_BUFFS, n));
    if (pieces.length) parts.push(listed(pieces) + ' on ' + (pieces.length > 1 ? 'their pieces' : 'its piece'));
    const gear = added().filter((n) => named(GEAR_BUFFS, n));
    if (gear.length) parts.push(listed(gear) + ' where a loadout meets what ' + (gear.length > 1 ? 'they take' : 'it takes'));
    return (parts.length ? 'Totals include ' + parts.join(', ') + '.' : '') + (missing.length ? ' Not included yet: ' + missing.join(' and ') + '.' : '');
  }

  const sw = (key, label, tip) => '<label class="gbSw"' + (tip ? ' title="' + g.attr(tip) + '"' : '') + '>' + g.toggleHtml('data-bsw="' + key + '"', on[key]) + '<span>' + label + '</span></label>';
  const folded = (key, title, body) => '<details' + (open[key] ? ' open' : '') + '><summary data-bsum="' + key + '">' + title + '</summary>' + body + '</details>';

  const added = () => Object.keys(on.buffs).filter((n) => on.buffs[n] > 0).sort((x, y) => x.localeCompare(y));
  const countedTip = (name) => {
    const per = (tenths) => '+' + tenths + '% per level ';
    const piece = named(PIECE_BUFFS, name);
    if (piece) return per(piece[1] / 10) + 'to your ' + piece[2].toLowerCase() + '\u2019s own stats, with its craft, Epic Craft and hell forge (not what Epic Forge adds, nor set bonuses)';
    const stats = (list) => listed(list.map((k) => BOOSTED[k]));
    const move = named(MOVE_BUFFS, name);
    if (move) return move[1] / 100 + '% per level of your ' + stats(move[2]) + ' goes over to your ' + BOOSTED[move[3]] + ', in a fight';
    const gain = named(GAIN_BUFFS.concat([HP_BUFF]), name);
    if (gain) return per(gain[1] / 100) + 'of your ' + BOOSTED[gain[2]] + ' is added to your ' + BOOSTED[gain[3]] + ', in a fight';
    const gear = named(GEAR_BUFFS, name);
    if (gear) return per(gear[1] / 100) + 'to your ' + stats(gear[2]) + ', ' + NEEDS[gear[3]][1];
    const item = ITEM_BUFFS.find((x) => x[0] === name);
    if (item) return '+' + item[1] / 10 + '% per level to what ' + (item[2] ? 'hell forge' : 'craft') + ' adds to an item\u2019s stats';
    const base = BASE_BUFFS.find((x) => x[0] === name);
    const found = base || FIGHT_BUFFS.find((x) => x[0] === name);
    return found ? '+' + found[1] / 10 + '% per level to your ' + (base ? 'base ' : '') + found[2].map((k) => BOOSTED[k]).join(', ') + (base ? '' : ', from the start of a fight') : '';
  };
  const kindTag = (name) => {
    const kind = buffKind(name);
    const needs = kind === 'base' && !on.base ? 'Base stats' : kind === 'upgrade' && !g.opts.upgraded ? 'Fully upgraded' : '';
    const gear = named(GEAR_BUFFS, name);
    const piece = named(PIECE_BUFFS, name);
    const [text, cls] = needs ? ['Needs ' + needs + ' on', 'wait'] : gear ? [NEEDS[gear[3]][0], 'ok'] : piece ? ['Counted, on your ' + piece[2].toLowerCase(), 'ok'] : KINDS[kind];
    return '<small class="gbKind ' + cls + '">' + text + '</small>';
  };
  const levelBox = (attrName, name, value) => '<input type="text" inputmode="numeric" class="gbLevel" maxlength="' + LEVEL_MAX + '" ' + attrName + '="' + g.attr(name) + '" placeholder="level" value="' + g.attr(String(value || '')) + '" aria-label="' + g.attr(name + ' level') + '">';

  function baseHtml() {
    if (!on.base) return '';
    const now = have.base && buffedBase(have.base, on.buffs);
    return have.base ? '<div class="gbNote">' + BOOSTED.map((label, k) => label + ' <b>' + g.num(now[k]) + '</b>' + (now[k] !== have.base[k] ? ' (' + g.num(have.base[k]) + ' + ' + g.num(now[k] - have.base[k]) + ')' : '')).join(', ') + '</div>' : '';
  }

  function buffsHtml() {
    const names = added();
    const rows = names.map((name) => '<li><span title="' + g.attr(countedTip(name) || name) + '">' + esc(name) + '</span>' + levelBox('data-bbuff', name, on.buffs[name]) +
      '<button type="button" class="gbMini" data-bdrop="' + g.attr(name) + '" title="Remove" aria-label="' + g.attr('Remove ' + name) + '">&times;</button>' + kindTag(name) + '</li>').join('');
    return '<div class="gbH">Buffs' + (names.length ? ' <span class="gbW">(' + names.length + ' added)</span> <button type="button" class="gbMini" data-act="bNoBuffs">remove all</button>' : '') + '</div>' +
      (rows ? '<ul class="gbBuffs">' + rows + '</ul>' : '') + '<button type="button" class="gbBtn" data-act="bAdd">Add buffs...</button>';
  }

  // what the switches that are on get from the guild
  function guildHtml() {
    if (!have.guild || !(on.structures || on.relics || on.achievements)) return '';
    const only = makeBoost({ base: false, structures: on.structures, relics: on.relics, achievements: on.achievements }, have);
    if (!only) return '<div class="gbNote">Your guild adds nothing that counts here.</div>';
    const percent = BOOSTED.map((label, k) => { const list = only.stages.map((s) => s[k]).filter(Boolean).map((t) => '+' + t / 10 + '%'); return only.add[k] || list.length ? '<div>' + label + ': ' + (only.add[k] ? ['+' + g.num(only.add[k])] : []).concat(list).join(', ') + '</div>' : ''; }).join('');
    const enh = Object.keys(only.enh).map((n) => g.enhChip(n, '+' + only.enh[n] + '%', 'gbChip')).join('');
    const limits = Object.keys(only.caps).map((n) => esc(n) + ' ' + only.caps[n] + '%').join(', ');
    return folded('guild', 'What your guild adds', '<div class="gbNote">' + percent + '</div>' + (enh ? '<div>' + enh + '</div>' : '') + (limits ? '<div class="gbNote">Higher limits: ' + limits + '</div>' : ''));
  }

  function statusHtml() {
    const busy = needed().filter((part) => reading[part]);
    const bad = needed().filter((part) => errors[part]);
    return (busy.length ? '<div class="gbNote" role="status">Reading ' + busy.map((part) => WHAT[part]).join(' and ') + '...</div>' : '') +
      bad.map((part) => '<div class="gbBad" role="alert">Could not read ' + WHAT[part] + ': ' + esc(errors[part]) + '. <button type="button" class="gbBtn" data-act="bRead">Try again</button></div>').join('');
  }

  function html() {
    return '<div class="gbBonus">' + sw('base', 'Base stats', 'The points you have put into your stats on the Attributes page.') + baseHtml() +
      SWITCHES.map(([key, label, tip]) => sw(key, label, tip)).join('') + statusHtml() + guildHtml() +
      (needed().length && ready() ? '<div class="gbNote">Added to Attack, Defense, Armor, Damage, HP and the enhancements. <button type="button" class="gbMini" data-act="bRead">Read again</button></div>' : '') + buffsHtml() + '</div>';
  }
  // the same, folded into the Customizer (which has no search options beside it)
  const foldedHtml = () => '<div class="gbCBonus">' + folded('custom', 'Added to the totals: ' + (note() ? esc(note().replace(/^Totals include /, '').replace(/\.$/, '')) : 'the gear alone'), html()) + '</div>';

  // ---------- the panel with every buff ----------
  const effect = (skill, level) => {
    const at = level ? effectAt(skill.name, skill.desc, level) : '';
    return at ? 'At level ' + g.num(level) + ': <span class="gbAt">' + esc(at) + '</span>' : '';
  };
  function buffRow(skill) {
    const mine = on.buffs[skill.name];
    const level = mine || panel.levels[skill.name];
    return '<div class="gbBuff' + (mine ? ' on' : '') + '" data-buff="' + g.attr(skill.name) + '"><img src="' + skillIcon(skill.id) + '" alt="" loading="lazy"><div class="gbBuffMain"><b>' + esc(skill.name) + '</b> ' +
      kindTag(skill.name) + '<small>' + esc(skill.desc) + '</small><small data-effect>' + effect(skill, level) + '</small></div><div class="gbBuffDo">' + levelBox('data-plevel', skill.name, level) +
      (mine ? '<button type="button" class="gbBtn" data-bdrop="' + g.attr(skill.name) + '" aria-label="' + g.attr('Remove ' + skill.name) + '">Remove</button>'
        : '<button type="button" class="gbBtn" data-bput="' + g.attr(skill.name) + '"' + (level ? '' : ' disabled') + ' aria-label="' + g.attr('Add ' + skill.name) + '">Add</button>') + '</div></div>';
  }
  function drawList(top) {
    const el = g.box() && g.box().querySelector('.gbBuffList');
    if (!el) return;
    const at = el.scrollTop;
    if (panel.state !== 'ok') {
      el.innerHTML = '<div class="gbMsg' + (panel.state === 'failed' ? ' bad' : '') + '">' + (panel.state === 'failed' ? 'The list of skills could not be loaded.<br><button type="button" class="gbBtn" data-act="bRetry">Try again</button>' : 'Loading the skills...') + '</div>';
      return;
    }
    const text = panel.text.trim().toLowerCase();
    const list = skillList().filter((x) => (!panel.mine || buffKind(x.name) !== 'none') && (!text || (x.name + ' ' + x.desc).toLowerCase().includes(text)));
    // those whose name has what is typed come before those that only mention it
    if (text) list.sort((a, b) => b.name.toLowerCase().includes(text) - a.name.toLowerCase().includes(text));
    el.innerHTML = list.length ? list.map(buffRow).join('') : '<div class="gbMsg">No buff fits.</div>';
    el.scrollTop = top ? 0 : at;
  }
  async function readSkills() {
    const mine = panel;
    mine.state = 'loading';
    drawList();
    try { await loadSkills(); } catch (e) { /* none read */ }
    if (panel !== mine) return;
    mine.state = skillList().length ? 'ok' : 'failed';
    drawList();
  }
  function openPanel(from) {
    closePanel();
    panel = { text: '', mine: false, state: '', levels: {}, from };
    const el = document.createElement('div');
    el.className = 'gbBuffOv';
    el.innerHTML = '<div class="gbBuffPop" role="dialog" aria-modal="true" aria-label="Add buffs"><div class="gbBuffHead"><b>Add buffs</b><button type="button" class="gbX" data-act="bClose" title="Close">&times;</button></div>' +
      '<div class="gbBuffBar"><input type="text" class="gbText" data-bsearch placeholder="Search by name or by what it does" autocomplete="off" spellcheck="false" aria-label="Search the buffs">' +
      '<label class="gbSw">' + g.toggleHtml('data-bmine', false) + '<span>Only those that change stats or enhancements</span></label></div><div class="gbBuffList"></div></div>';
    el.addEventListener('click', (e) => { if (e.target === el) closePanel(); });
    g.box().appendChild(el);
    readSkills();
    if (window.innerWidth > 720) el.querySelector('[data-bsearch]').focus({ preventScroll: true }); // not on a phone: it would bring up the keyboard
  }
  function closePanel() {
    const el = g.box() && g.box().querySelector('.gbBuffOv');
    const from = panel && panel.from;
    panel = null;
    if (!el) return false;
    el.remove();
    // the button that opened it may have been drawn again since
    const again = from && (from.isConnected ? from : g.box().querySelector('[data-act="bAdd"]'));
    if (again) again.focus({ preventScroll: true });
    return true;
  }
  function addBuff(name) {
    const level = panel && panel.levels[name];
    if (!level) return;
    on.buffs[name] = level;
    drawList();
    g.changed(true);
  }
  function drop(name) {
    delete on.buffs[name];
    if (panel) delete panel.levels[name];
    drawList();
    g.changed(true);
  }

  // ---------- what is clicked and typed (true: it was one of these) ----------
  function click(t) {
    const d = t.dataset;
    const act = d.act;
    if (act === 'bRead') { needed().forEach((part) => { have[part] = null; read(part); }); g.changed(); }
    else if (act === 'bNoBuffs') { on.buffs = {}; g.changed(true); }
    else if (act === 'bAdd') openPanel(t);
    else if (act === 'bClose') closePanel();
    else if (act === 'bRetry') readSkills();
    else if (d.bput !== undefined) addBuff(d.bput);
    else if (d.bdrop !== undefined) drop(d.bdrop);
    else return false;
    return true;
  }
  // a fold was clicked: it opens or shuts by itself, this only remembers it
  const fold = (summary) => { open[summary.dataset.bsum] = !summary.parentNode.open; };
  function change(t) {
    const d = t.dataset;
    if (d.bmine !== undefined) { if (panel) { panel.mine = t.checked; drawList(true); } return true; }
    // a level box left empty: the buff stays as it was
    if (d.bbuff !== undefined) { if (!t.value.trim()) t.value = on.buffs[d.bbuff] || ''; return true; }
    if (d.plevel !== undefined || d.bsearch !== undefined) return true;
    if (d.bsw === undefined) return false;
    on[d.bsw] = t.checked;
    g.changed(true);
    load();
    return true;
  }
  const levelIn = (t) => {
    const digits = t.value.replace(/\D/g, '');
    if (digits !== t.value) t.value = digits;
    return parseInt(digits, 10) || 0;
  };
  const later = () => {
    clearTimeout(wait);
    wait = setTimeout(() => g.changed(true), TYPE_DELAY); // not at every key
  };
  function input(t) {
    const d = t.dataset;
    if (d.bsearch !== undefined) {
      if (panel) { panel.text = t.value; drawList(true); }
      return true;
    }
    if (d.plevel !== undefined) {
      if (!panel) return true;
      const name = d.plevel;
      const level = levelIn(t);
      panel.levels[name] = level;
      const row = t.closest('.gbBuff');
      const skill = skillList().find((x) => x.name === name);
      row.querySelector('[data-effect]').innerHTML = skill ? effect(skill, level) : '';
      const button = row.querySelector('[data-bput]');
      if (button) button.disabled = !level;
      else if (level) { on.buffs[name] = level; later(); } // added already: the new level counts
      return true;
    }
    if (d.bbuff === undefined) return false;
    const level = levelIn(t);
    if (level) { on.buffs[d.bbuff] = level; later(); } // removing is the × button's, not an empty box's
    return true;
  }
  // Enter in a level box of the panel adds the buff
  function enter(t) {
    if (t.dataset.plevel === undefined) return false;
    addBuff(t.dataset.plevel);
    const again = g.box().querySelector('[data-plevel="' + t.dataset.plevel + '"]');
    if (again) again.focus({ preventScroll: true });
    return true;
  }

  return {
    html, foldedHtml, note, boost, load, ready, click, change, input, enter, closePanel, fold,
    // what could not be read, for the search that needs it
    problem: () => needed().filter((part) => errors[part]).map((part) => WHAT[part] + ' (' + errors[part] + ')').join(' and '),
    // the window closed: all is read again the next time
    closed: () => { panel = null; clearTimeout(wait); have = { base: null, guild: null }; reading = {}; errors = {}; },
  };
}
