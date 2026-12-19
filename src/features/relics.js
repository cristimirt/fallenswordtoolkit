import { withFst } from '../core/game.js';
import { loadSettings, recall, remember } from '../core/settings.js';
import { toggleHtml, useToggleStyle } from '../core/toggle.js';
import { esc } from '../core/util.js';
import { searchSelect } from './searchselect.js';

// ---------------------------------------------------------------- Relic Control List
// The game shows the relics 50 to a page, and loads the whole page again to turn one. This reads every page once and shows them in
// its own list, still 50 to a page but turned without loading, that can be sorted (level, name,
// controlling guild, how long it is held) and filtered (level, guild, held or not, bonuses). Level and bonuses come from the
// tooltip of each relic. Only pages are read. The list is kept for a day (FST_relicCache, shared by the characters: the same
// relics for everyone); "Refresh" reads it again, and the switch turns the keeping off (FST_relicNoCache).
const CACHE_KEY = 'FST_relicCache';
const DAY = 24 * 60 * 60 * 1000;
const PAGE = '/index.php?cmd=guild&subcmd=reliclist';
const PER_PAGE = 50; // as the game

const attr = (s) => esc(s).replace(/"/g, '&quot;');

async function getDoc(n) {
  const res = await fetch(withFst(PAGE + '&page=' + n), { credentials: 'same-origin' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return new DOMParser().parseFromString(await res.text(), 'text/html');
}

const seconds = (text) => {
  const m = /(\d+) days?, (\d+) hours?, (\d+) mins?, (\d+) secs?/.exec(text);
  return m ? m[1] * 86400 + m[2] * 3600 + m[3] * 60 + Number(m[4]) : null;
};

function readRows(doc, at) {
  return Array.from(doc.querySelectorAll('#pCC tr > td > img[data-tipped]')).map((img) => {
    const tr = img.closest('tr');
    if (tr.cells.length < 4) return null;
    const link = tr.cells[2].querySelector('a[href*="guild_id="]');
    const logo = tr.cells[2].querySelector('img');
    const held = seconds(tr.cells[3].textContent);
    const guild = tr.cells[2].textContent.replace(/\s+/g, ' ').trim();
    return {
      n: tr.cells[1].textContent.trim(),
      img: img.getAttribute('src'),
      tip: img.getAttribute('data-tipped'),
      g: guild === 'n/a' ? '' : guild,
      gid: link ? (/guild_id=(\d+)/.exec(link.getAttribute('href')) || [])[1] : '',
      gimg: logo ? logo.getAttribute('src') : '',
      since: held === null ? null : at - held * 1000
    };
  }).filter(Boolean);
}

async function readAll(progress) {
  const at = Date.now();
  const first = await getDoc(0);
  const select = first.querySelector('#pCC select');
  const pages = select ? select.options.length : 1;
  let list = readRows(first, at);
  if (!list.length) throw new Error('no relics found on the page');
  for (let n = 1; n < pages; n++) {
    progress(n + 1, pages);
    const rows = readRows(await getDoc(n), Date.now());
    if (!rows.length) throw new Error('page ' + (n + 1) + ' could not be read');
    list = list.concat(rows);
  }
  return { at, list };
}

// the level and the bonuses written in a relic's tooltip
function details(r) {
  const lv = /Min Level:\s*([\d,]+)/i.exec(r.tip);
  r.lv = lv ? Number(lv[1].replace(/,/g, '')) : 0;
  r.bon = {};
  (r.tip.split(/Relic Bonuses(?:<\/b>)?/i)[1] || '').split(/<br\s*\/?>/i).forEach((line) => {
    const m = /^\+?(-?[\d,.]+)(%?)\s+(.+)$/.exec(line.replace(/<[^>]*>/g, '').trim());
    if (m) r.bon[m[3]] = '+' + m[1] + m[2];
  });
  return r;
}

function loadCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY));
    return c && Array.isArray(c.list) && Date.now() - c.at < DAY ? c : null;
  } catch (e) { return null; }
}
const dropCache = () => { try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* storage unavailable */ } };
const saveCache = (data) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) { dropCache(); } };

const span = (ms) => {
  const min = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor(min / 60) % 24;
  return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + (min % 60) + 'm';
};

// the value a column sorts by; null goes last in either direction
const VALUE = {
  name: (r) => r.n.toLowerCase(),
  level: (r) => r.lv,
  guild: (r) => (r.g ? r.g.toLowerCase() : null),
  held: (r) => (r.since === null ? null : -r.since) // bigger: held longer
};
const COLUMNS = [['name', 'Relic'], ['level', 'Level'], ['guild', 'Controlled by'], ['held', 'Controlled for']];

const CSS =
  '#fsbRelics{text-align:left;font-size:11px}' +
  '#fsbRelics a{text-decoration:underline}' +
  // while the pages are read: a turning ring and a bar
  '.fsbRlLoad{display:flex;flex-direction:column;align-items:center;gap:10px;padding:40px 0;font:bold 12px Arial,sans-serif}' +
  '.fsbRlSpin{width:34px;height:34px;box-sizing:border-box;border:4px solid var(--fst-gold-2, #b79862);border-top-color:var(--fst-ink-2, #4f3717);border-radius:50%;animation:fsbRlTurn .8s linear infinite}' +
  '@keyframes fsbRlTurn{to{transform:rotate(360deg)}}' +
  '.fsbRlBar{width:220px;height:8px;overflow:hidden;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:5px;background:var(--fst-paper-3, #e8c88e)}' +
  '.fsbRlBar i{display:block;height:100%;background:var(--fst-ink-2, #4f3717);transition:width .25s}' +
  // the filters: a panel with the look of the Auction House ones
  '.fsbRlPanel{margin:0 0 6px;padding:8px 8px 2px;border:1px solid var(--fst-gold-2, #b79862);border-radius:6px;background:color-mix(in srgb, var(--fst-gold-2, #b79862) 18%, transparent)}' +
  '#fsbRelics input[type=number],#fsbRelics .fsbRlPager select,#fsbRelics .bpBuffBox.bpAh input{box-sizing:border-box;height:24px;margin:0;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);' +
  'border-radius:4px;background-color:var(--fst-paper-3, #e8c88e);color:var(--fst-ink, #3b2a14);font:bold 11px Arial,sans-serif;box-shadow:0 0 3px 0 #000}' +
  '#fsbRelics input[type=number]{width:64px;padding:0 4px 0 7px}' +
  '#fsbRelics .fsbRlPager select{padding:0 3px;cursor:pointer}' +
  '#fsbRelics input[type=number]:hover,#fsbRelics input[type=number]:focus,#fsbRelics .fsbRlPager select:hover{background-color:var(--fst-cf0d6a2, #f0d6a2);border-color:var(--fst-ink, #3b2a14);outline:none}' +
  '#fsbRelics input::placeholder{color:var(--fst-c7a6a50, #7a6a50)}' +
  '#fsbRelics .bpBuffBox.bpAh{display:inline-block;width:210px}' +
  '#fsbRelics .bpBuffBox.bpAh input{width:100%;padding:0 20px 0 7px}' +
  '#fsbRelics .bpBuffBox.bpAh::after{top:10px}' +
  // buttons: the choices, the bonuses, Refresh and the like
  '#fsbRelics a.fsbRlBtn,.fsbRlChip{display:inline-block;box-sizing:border-box;padding:3px 9px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;' +
  'background:var(--fst-paper-3, #e8c88e);color:var(--fst-ink, #3b2a14);font:bold 11px Arial,sans-serif;text-decoration:none;cursor:pointer;user-select:none;box-shadow:0 1px 2px rgba(0,0,0,.45)}' +
  '#fsbRelics a.fsbRlBtn:hover,.fsbRlChip:hover{background:var(--fst-cf0d6a2, #f0d6a2);border-color:var(--fst-ink, #3b2a14)}' +
  '#fsbRelics a.fsbRlBtn.fsbRlOn,.fsbRlChip.fsbRlOn,.fsbRlChip.fsbRlOn:hover{background:var(--fst-ink-2, #4f3717);border-color:var(--fst-ink, #3b2a14);color:var(--fst-paper, #f6e8c4);box-shadow:inset 0 1px 3px rgba(0,0,0,.6)}' +
  '.fsbRlSeg{display:inline-flex}' +
  '#fsbRelics .fsbRlSeg a.fsbRlBtn{border-radius:0;margin-left:-1px}' +
  '#fsbRelics .fsbRlSeg a.fsbRlBtn:first-child{border-radius:4px 0 0 4px;margin-left:0}' +
  '#fsbRelics .fsbRlSeg a.fsbRlBtn:last-child{border-radius:0 4px 4px 0}' +
  '.fsbRlRow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:0 0 6px}' +
  '.fsbRlRow label{display:inline-flex;align-items:center;gap:4px}' +
  '#fsbRelics .fsbRlChip{margin:0 4px 5px 0}' +
  '#fsbRelics table{width:100%;border-collapse:collapse}' +
  '#fsbRelics th{padding:4px 3px;text-align:left;background:var(--fst-gold-2, #b79862);cursor:pointer;user-select:none;white-space:nowrap}' +
  '#fsbRelics td{padding:3px;vertical-align:middle;border-bottom:1px solid var(--fst-gold-2, #b79862)}' +
  '#fsbRelics td img.fsbRlPic{width:30px;height:30px;display:block}' +
  '#fsbRelics td img.fsbRlLogo{display:inline-block;width:16px;height:16px;vertical-align:middle;margin:0 4px 0 0}' +
  '.fsbRlBon{font-size:10px;opacity:.85}' +
  '.fsbRlPager{display:flex;justify-content:flex-end;align-items:center;gap:6px;margin:4px 0}' +
  '#fsbRelics .fsbRlPager a{text-decoration:none;font-weight:bold;padding:0 4px}' +
  '.fsbRlPager .fsbRlOff{opacity:.35;pointer-events:none}';

export function initRelics() {
  if (!/[?&]cmd=guild(&|$)/.test(location.search) || !/[?&]subcmd=reliclist(&|$)/.test(location.search)) return;
  if (!loadSettings().relicList) return;
  const outer = document.querySelector('#pCC > table');
  const own = outer && outer.tBodies[0] && outer.tBodies[0].rows;
  if (!own || own.length < 3) return;

  useToggleStyle();
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.appendChild(css);
  const box = document.createElement('div');
  box.id = 'fsbRelics';
  outer.parentNode.insertBefore(box, outer.nextSibling);

  let keep = recall('relicNoCache') !== '1';
  let data = keep ? loadCache() : null;
  if (!keep) dropCache();
  const filter = { min: '', max: '', guild: '', held: 'all', bonuses: new Set(), showBonuses: false };
  const sort = { by: 'name', dir: 1 };
  let page = 0; // back to the first one when the filters or the order change

  const shown = () => data.list.filter((r) =>
    (filter.min === '' || r.lv >= Number(filter.min)) && (filter.max === '' || r.lv <= Number(filter.max)) &&
    (!filter.guild || r.g === filter.guild) && (filter.held === 'all' || (filter.held === 'yes') === !!r.g) &&
    Array.from(filter.bonuses).every((b) => r.bon[b])
  ).sort((a, b) => {
    const x = VALUE[sort.by](a);
    const y = VALUE[sort.by](b);
    if (x === null || y === null) return x === y ? a.n.localeCompare(b.n) : x === null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : a.n.localeCompare(b.n)) * sort.dir;
  });

  function drawList() {
    const all = shown();
    const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
    page = Math.min(Math.max(page, 0), pages - 1);
    const rows = all.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
    const arrow = (to, label, off) => '<a href="#" data-page="' + to + '"' + (off ? ' class="fsbRlOff"' : '') + '>' + label + '</a>';
    const pager = pages < 2 ? '' : '<div class="fsbRlPager">' + arrow(0, '\u00AB', !page) + arrow(page - 1, '\u2039', !page) +
      '<label>Page <select data-f="page">' + Array.from({ length: pages }, (v, i) => '<option value="' + i + '"' + (i === page ? ' selected' : '') + '>' + (i + 1) + '</option>').join('') +
      '</select> of ' + pages + '</label>' + arrow(page + 1, '\u203A', page === pages - 1) + arrow(pages - 1, '\u00BB', page === pages - 1) + '</div>';
    box.querySelector('[data-count]').textContent = all.length + ' of ' + data.list.length + ' relics';
    const now = Date.now();
    box.querySelector('[data-list]').innerHTML = pager + '<table><thead><tr><th style="cursor:default"></th>' +
      COLUMNS.map(([k, label]) => '<th data-sort="' + k + '">' + label + (sort.by === k ? (sort.dir > 0 ? ' \u25B2' : ' \u25BC') : '') + '</th>').join('') +
      '</tr></thead><tbody>' + rows.map((r) => {
        const picked = Array.from(filter.bonuses).map((b) => r.bon[b] + ' ' + b).join(', ');
        const guild = !r.g ? 'n/a' : (r.gimg ? '<img class="fsbRlLogo" src="' + attr(r.gimg) + '" alt="" loading="lazy">' : '') +
          (r.gid ? '<a href="' + attr(withFst('/index.php?cmd=guild&subcmd=view&guild_id=' + r.gid)) + '">' + esc(r.g) + '</a>' : esc(r.g));
        const hover = ' class="tip-static" data-tipped="' + attr(r.tip) + '"';
        return '<tr><td><img' + hover.replace('class="', 'class="fsbRlPic ') + ' src="' + attr(r.img) + '" alt="" loading="lazy"></td>' +
          '<td><span' + hover + '>' + esc(r.n) + '</span>' + (picked ? '<div class="fsbRlBon">' + esc(picked) + '</div>' : '') + '</td>' +
          '<td>' + r.lv + '</td><td>' + guild + '</td><td>' + (r.since === null ? 'n/a' : span(now - r.since)) + '</td></tr>';
      }).join('') + '</tbody></table>' + pager;
  }

  function draw() {
    const guilds = Array.from(new Set(data.list.map((r) => r.g).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    const bonuses = Array.from(new Set(data.list.flatMap((r) => Object.keys(r.bon)))).sort();
    const opt = (v, label, cur) => '<option value="' + attr(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>';
    const held = (v, label) => '<a href="#" class="fsbRlBtn' + (filter.held === v ? ' fsbRlOn' : '') + '" data-held="' + v + '">' + label + '</a>';
    box.innerHTML =
      '<div class="fsbRlRow"><span>Read ' + span(Date.now() - data.at) + ' ago</span><a href="#" class="fsbRlBtn" data-do="refresh">Refresh</a>' +
      '<label>' + toggleHtml('data-f="keep"', keep) + ' Keep the list for a day</label></div>' +
      '<div class="fsbRlPanel"><div class="fsbRlRow"><label>Level <input type="number" min="0" data-f="min" placeholder="min" value="' + attr(filter.min) + '"></label>' +
      '<label>to <input type="number" min="0" data-f="max" placeholder="max" value="' + attr(filter.max) + '"></label>' +
      '<span class="fsbRlSeg">' + held('all', 'All') + held('yes', 'Controlled') + held('no', 'Not controlled') + '</span></div>' +
      '<div class="fsbRlRow"><span>Guild</span><span><select data-f="guild">' + opt('', 'Any guild', filter.guild) + guilds.map((g) => opt(g, g, filter.guild)).join('') + '</select></span>' +
      '<a href="#" class="fsbRlBtn" data-do="bonuses">Bonuses' + (filter.bonuses.size ? ' (' + filter.bonuses.size + ')' : '') + (filter.showBonuses ? ' \u25B2' : ' \u25BC') + '</a>' +
      (filter.bonuses.size ? '<a href="#" data-do="nobonus">Clear bonuses</a>' : '') + '</div>' +
      (filter.showBonuses ? '<div style="margin-bottom:6px"><div style="margin-bottom:4px">A relic must give all the ones you pick.</div>' +
        bonuses.map((b) => '<span class="fsbRlChip' + (filter.bonuses.has(b) ? ' fsbRlOn' : '') + '" data-bonus="' + attr(b) + '" role="button" tabindex="0">' + esc(b) + '</span>').join('') + '</div>' : '') +
      '</div><div><b data-count></b></div><div data-list></div>';
    searchSelect(box.querySelector('select[data-f="guild"]'), 'Search guild', 'No such guild', { look: true, resetOnEmpty: true });
    drawList();
  }

  const ownRows = (on) => { own[1].style.display = own[2].style.display = on ? '' : 'none'; };
  let reading = false;
  // done: the pages read so far; of: 0 while the first one is still on its way
  const loading = (done, of) => {
    if (!box.querySelector('.fsbRlLoad')) box.innerHTML = '<div class="fsbRlLoad" role="status"><div class="fsbRlSpin"></div><span></span><div class="fsbRlBar"><i style="width:0"></i></div></div>';
    box.querySelector('.fsbRlLoad span').textContent = of ? 'Reading the relics, page ' + (done + 1) + ' of ' + of + '...' : 'Reading the relics...';
    box.querySelector('.fsbRlBar i').style.width = (of ? Math.round(done / of * 100) : 0) + '%';
  };
  async function read() {
    if (reading) return;
    reading = true;
    ownRows(false); // the game's own list would push the animation out of sight
    loading(0, 0);
    try {
      const got = await readAll((n, of) => loading(n - 1, of));
      if (keep) saveCache(got);
      data = got;
      data.list.forEach(details);
      draw();
    } catch (err) {
      // the game's own list comes back, so the page still works
      data = null;
      ownRows(true);
      box.innerHTML = '<p>The relics could not all be read (' + esc(err.message) + '). <a href="#" data-do="refresh">Try again</a></p>';
    }
    reading = false;
  }

  box.addEventListener('click', (e) => {
    const el = e.target.closest('[data-do],[data-sort],[data-bonus],[data-page],[data-held]');
    if (!el) return;
    e.preventDefault();
    const what = el.getAttribute('data-do');
    if (what === 'refresh') { read(); return; }
    if (el.hasAttribute('data-page')) {
      page = Number(el.getAttribute('data-page'));
      drawList();
      if (box.getBoundingClientRect().top < 0) box.scrollIntoView(); // turned with the arrows under the list
      return;
    }
    if (what !== 'bonuses') page = 0;
    if (what === 'bonuses') filter.showBonuses = !filter.showBonuses;
    else if (what === 'nobonus') filter.bonuses.clear();
    else if (el.hasAttribute('data-held')) filter.held = el.getAttribute('data-held');
    else if (el.hasAttribute('data-bonus')) {
      const b = el.getAttribute('data-bonus');
      if (!filter.bonuses.delete(b)) filter.bonuses.add(b);
    } else {
      const k = el.getAttribute('data-sort');
      if (sort.by === k) sort.dir = -sort.dir; else { sort.by = k; sort.dir = k === 'held' ? -1 : 1; }
      drawList();
      return;
    }
    draw();
  });
  box.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.hasAttribute('data-bonus')) { e.preventDefault(); e.target.click(); } });
  const changed = (e) => {
    const f = e.target.getAttribute('data-f');
    if (!f) return;
    if (f === 'keep') {
      keep = e.target.checked;
      remember('relicNoCache', keep ? '' : '1');
      if (keep && data) saveCache({ at: data.at, list: data.list.map(({ lv, bon, ...r }) => r) }); else dropCache();
      return;
    }
    if (f === 'page') { page = Number(e.target.value); drawList(); return; }
    if (String(filter[f]) === e.target.value) return; // typing gives both "input" and "change"
    filter[f] = e.target.value;
    page = 0;
    drawList();
  };
  box.addEventListener('input', changed);
  box.addEventListener('change', changed);

  if (data) { data.list.forEach(details); ownRows(false); draw(); } else read();
}
