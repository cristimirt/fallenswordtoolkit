import { fetchBagData } from '../core/bagapi.js';
import { createBagPanel } from '../core/bagpanel.js';
import { craftColor, filterItems, searchWords } from '../core/bagrules.js';
import { CRAFT_COLORS, RARITIES } from '../core/items.js';
import { PAPER_COLORS } from '../core/itemtips.js';
import { loadSettings, recall } from '../core/settings.js';
import { toggleType, typeButtonsCss, typeButtonsHtml } from '../core/typebuttons.js';
import { $ } from '../core/util.js';

// ---------------------------------------------------------------- Send Items
// Player to Player Trading (cmd=trade): the backpack's filters (core/bagpanel: search, type, sort, level, quality, properties,
// Hell Forge, craft) over the items of "Send Items", and the name of every item under it. What is known about the items comes
// from the game's backpack data. The game draws the items of a folder when it is opened and remembers what is ticked; a ticked
// item is never hidden, so that nothing is sent without being seen.

const CSS =
  '.fsbSendBar{margin:4px 0 12px;text-align:left}' +
  '.fsbSendBar .fsbSendQuery{width:100%;box-sizing:border-box;height:22px;margin:0 0 6px;padding:0 8px}' +
  '.fsbSendBar .gsTypes{justify-content:center;margin:0 0 4px}' + typeButtonsCss('.fsbSendBar') +
  '.fsbSendNone{display:none;text-align:center;padding:10px;font:italic 12px Arial,sans-serif}' +
  '#trade-items .fsbSendOff{display:none !important}' +
  // the backpack's markers over the picture; clicks go through them
  '#trade-items .fsbSendMarks{position:absolute;left:0;top:0;width:60px;height:90px;pointer-events:none;z-index:1}' +
  '#trade-items .fsbSendItem{position:relative;vertical-align:top;margin:2px 8px 47px !important}' +
  '#trade-items .fsbSendName{position:absolute;top:97px;left:-7px;width:74px;max-height:36px;overflow:hidden;text-align:center;font:bold 10px/1.2 Arial,sans-serif;overflow-wrap:anywhere}';

// the rarity pips on top, the craft quality corner and the Hell Forge diamonds, with the game's own markup and CSS (as in the
// backpack window). Not when the pips are switched off in the game's backpack.
function addMarks(card, item) {
  if (recall('rarityPips') === '0' || card.querySelector('.fsbSendMarks')) return;
  const craft = craftColor(item, CRAFT_COLORS);
  const marks = document.createElement('span');
  marks.className = 'item-rarity-wrapper fsbSendMarks';
  marks.dataset.rarity = item.r || 0;
  marks.style.setProperty('--rarity-color', (RARITIES[item.r || 0] || RARITIES[0])[1]);
  if (craft) marks.style.setProperty('--craft-color', craft);
  if (item.eq && item.hf > 0) marks.innerHTML = '<div class="item-level-indicators"><div class="item-level-row">' + '<div class="item-level-circle filled hellforge"></div>'.repeat(Math.min(5, item.hf)) + '</div></div>';
  card.appendChild(marks);
}

export function initSendItems() {
  if (window.top !== window.self || !loadSettings().sendFilters) return;
  if (!/[?&]cmd=trade(&|#|$)/.test(location.search)) return;
  const box = document.getElementById('trade-items');
  if (!box) return;

  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.appendChild(css);

  let list = []; // the items of the open folder: { id, card, label, item (the backpack's data, when known) }
  let data = new Map(); // inventory id -> the backpack's data of that item
  let asked = null; // the request for the data that is under way
  let again = 0; // when the data may be asked for again, for an item it does not know
  const types = new Set();
  const ticked = (it) => !!it.card.querySelector('.trade-create-selected');
  const hidden = (it) => it.card.classList.contains('fsbSendOff');
  // FSH's "OneByOne" puts a spinner in the place of the item it is sending
  const sending = (it) => !it.card.querySelector('.selectable-item');

  const panel = createBagPanel({
    onFilter: () => apply(),
    onSort: () => apply(),
    onClear: () => { types.clear(); query.value = ''; },
    onSingle: () => {
      const first = [...types][0];
      types.clear();
      if (first !== undefined) types.add(first);
    },
  });
  const bar = document.createElement('div');
  bar.className = 'fsbSendBar';
  bar.innerHTML = '<input type="text" class="custominput fsbSendQuery" placeholder="Search items…" aria-label="Search items" autocomplete="off"><div class="fsbSendTypes"></div>';
  $(bar).append(panel.el);
  box.before(bar);
  panel.paintSkin();
  const query = bar.querySelector('.fsbSendQuery');
  const none = document.createElement('div');
  none.className = 'fsbSendNone';
  none.textContent = 'No item matches.';
  box.after(none);

  function apply() {
    panel.updateAdvButton();
    const known = list.filter((it) => it.item).map((it) => it.item);
    const words = searchWords(query.value);
    const result = filterItems(known, Object.assign(panel.criteria(), { words, types, folder: null }));
    const match = new Set(result.items);
    const filtered = panel.active() || types.size > 0 || words.length > 0;
    list.forEach((it) => it.card.classList.toggle('fsbSendOff', !ticked(it) && !sending(it) && filtered && !match.has(it.item)));
    // the order: as picked in the panel, what is not known after it, in the game's order
    const order = panel.sort(known.slice()).map((item) => list.find((it) => it.item === item))
      .concat(list.filter((it) => !it.item));
    // compare the listed cards only: with any other card counted the order never matches, the cards are moved for ever (every
    // move is a change that brings us here again) and the page freezes
    const listed = new Set(list.map((it) => it.card));
    const now = Array.from(box.children).filter((c) => listed.has(c));
    if (order.some((it, i) => now[i] !== it.card)) order.forEach((it) => box.appendChild(it.card));
    bar.querySelector('.fsbSendTypes').innerHTML = '<div class="gsTypes">' + typeButtonsHtml(types, result.counts, known.map((x) => x.t)) + '</div>';
    none.style.display = list.length && list.every(hidden) ? 'block' : 'none';
  }

  // gives every card its item; asks the game for the backpack's data when one is not known
  function join() {
    list.forEach((it) => {
      const item = data.get(it.id);
      if (!item) return;
      it.item = Object.assign({}, item, { o: Number(it.card.dataset.fsbAt) });
      addMarks(it.card, item);
      it.label.textContent = item.n;
      it.label.style.color = PAPER_COLORS[item.r || 0] || PAPER_COLORS[0];
    });
    apply();
    if (asked || Date.now() < again || list.every((it) => it.item)) return;
    asked = fetchBagData().then((bag) => {
      asked = null;
      again = Date.now() + 10000;
      if (!bag) return;
      data = new Map(bag.items.map((x) => [String(x.a), x]));
      join();
    });
  }

  function read() {
    // an item being sent stays in the list; a sent one (OneByOne empties its card) loses the name and the markers
    Array.from(box.querySelectorAll('.fsbSendName')).map((label) => label.parentElement)
      .filter((card) => !card.querySelector('.selectable-item, .fshSpinner'))
      .forEach((card) => {
        card.querySelectorAll('.fsbSendName, .fsbSendMarks').forEach((el) => el.remove());
        card.classList.remove('fsbSendItem', 'fsbSendOff');
      });
    const cards = Array.from(box.querySelectorAll('.selectable-item, .fshSpinner')).map((el) => el.closest('[data-tipped]')).filter(Boolean);
    const had = new Set(list.map((it) => it.card));
    if (cards.length === list.length && cards.every((c) => had.has(c))) { apply(); return; }
    list = cards.map((card, i) => {
      if (card.dataset.fsbAt === undefined) card.dataset.fsbAt = i; // its place in the game's order
      let label = card.querySelector('.fsbSendName');
      if (!label) { label = document.createElement('div'); label.className = 'fsbSendName'; card.appendChild(label); }
      card.classList.add('fsbSendItem');
      return { id: (/inv_id=(\d+)/.exec(card.getAttribute('data-tipped')) || [])[1] || '', card, label, item: null };
    });
    join();
  }

  query.addEventListener('input', apply);
  // Enter must not send the page's form
  bar.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
  bar.querySelector('.fsbSendTypes').addEventListener('click', (e) => {
    const b = e.target.closest('.gsTyp');
    if (!b) return;
    e.preventDefault();
    if (!panel.orMode() && !types.has(+b.dataset.t)) types.clear();
    toggleType(types, b.dataset.t);
    apply();
  });
  // a new folder (new items), or an item ticked or unticked (its class)
  new MutationObserver(read).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  // the game's "invert selection" also ticks what the filter hides: with a filter on, it works on what is shown
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#invert-selection') || !list.some(hidden)) return;
    e.preventDefault();
    e.stopPropagation();
    list.filter((it) => !hidden(it) && !sending(it)).forEach((it) => it.card.querySelector('.selectable-item').click());
  }, true);
  read();
}
