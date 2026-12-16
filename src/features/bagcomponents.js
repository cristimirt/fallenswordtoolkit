/* global fsConfirm -- the game's own dialog (a global of its pages) */
import { withFst } from '../core/game.js';
import { $, esc, showInfo } from '../core/util.js';

// ---------------------------------------------------------------- the Components section of the backpack window
// The components only exist as part of the profile page, so that page is read (the game does the same after an equip) and its
// Components section is taken apart: the slots, the page numbers and, for each component, the game's own link that destroys it.

export const COMPONENTS_CSS =
  '.fsbComp{margin-top:12px;}.fsbComp:empty{display:none;}' +
  '.fsbCompHead{margin:0 0 6px;padding:3px 8px;background:var(--fst-ccd9e4b, #cd9e4b);font-weight:bold;text-align:left;}' +
  '.fsbCompGrid{display:grid;grid-template-columns:repeat(10,28px);justify-content:center;gap:3px;}' +
  '.fsbCompSlot{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:2px;background:var(--item-slot-empty-bg);box-shadow:inset 0 0 0 1px var(--item-slot-empty-edge);}' +
  '.fsbCompSlot.inventory-item-slot{cursor:pointer;}.fsbCompSlot img{display:block;width:20px;height:20px;border:0;}' +
  '.fsbCompPages{display:flex;flex-wrap:wrap;justify-content:center;gap:3px;padding-top:6px;}.fsbCompPages:empty{display:none;}';

// the profile page's HTML -> { slots: [null or { id, img, tip, href }], pages: [{ page, text, current }] }, or null
export function parseComponents(html) {
  const box = new DOMParser().parseFromString(html, 'text/html').querySelector('#profile-components');
  if (!box) return null;
  const slots = Array.from(box.querySelectorAll('table.inventory-table td')).map((td) => {
    const link = td.querySelector('a[href*="destroycomponent"]');
    const img = td.querySelector('img');
    const id = link && /component_id=(\d+)/.exec(link.getAttribute('href'));
    return id && img ? { id: id[1], img: img.getAttribute('src'), tip: img.getAttribute('data-tipped') || '', href: link.getAttribute('href') } : null;
  });
  const pages = Array.from(box.querySelectorAll('a[href*="component_page="]'))
    .filter((a) => !/destroycomponent/.test(a.getAttribute('href')))
    .map((a) => ({ page: +/component_page=(\d+)/.exec(a.getAttribute('href'))[1], text: a.textContent.trim(), current: !!a.querySelector('b') }));
  return { slots, pages };
}

const getPage = (url) => new Promise((resolve) => {
  $.ajax({ url: withFst(url), dataType: 'text', cache: false, success: resolve, error: () => resolve(null) });
});

// el: where the section is drawn; changed(): a component was destroyed
export function createComponents($el, changed) {
  let page = 0;
  let seq = 0;
  let shown = null;
  let busy = false;

  function paint() {
    const slots = shown.slots.map((c) => (c
      ? '<a href="#" class="fsbCompSlot inventory-item-slot" data-id="' + c.id + '"><img class="tip-dynamic" src="' + esc(c.img).replace(/"/g, '&quot;') + '" data-tipped="' + esc(c.tip).replace(/"/g, '&quot;') + '" alt="Component"></a>'
      : '<span class="fsbCompSlot"></span>')).join('');
    const pages = shown.pages.length < 2 ? '' : shown.pages.map((p) => '<a data-page="' + p.page + '"' + (p.current ? ' class="bbCur"' : '') + '>' + esc(p.text) + '</a>').join('');
    $el.html('<div class="fsbCompHead">Components</div><div class="fsbCompGrid">' + slots + '</div><div class="fsbCompPages fsbBagPager">' + pages + '</div>');
  }

  function load() {
    seq += 1;
    const mine = seq;
    return getPage('/index.php?cmd=profile&component_page=' + page).then((html) => {
      if (mine !== seq || !$el[0].isConnected) return;
      const read = html === null ? null : parseComponents(html);
      if (!read) {
        if (!shown) $el.html('<div class="fsbCompHead">Components</div><div>The components could not be read.</div>');
        return;
      }
      shown = read;
      // the last component of the last page was destroyed: one page back
      if (page > 0 && !read.slots.some(Boolean) && !read.pages.some((p) => p.page === page)) { page -= 1; load(); return; }
      if (window.removeTooltips) window.removeTooltips();
      paint();
    });
  }

  function destroy(component) {
    fsConfirm('Are you sure you want to destroy this component?', () => {
      if (busy) return;
      busy = true;
      getPage('/' + component.href.replace(/^\//, '')).then((html) => {
        busy = false;
        const info = html === null ? null : new DOMParser().parseFromString(html, 'text/html').querySelector('#pCC #info-msg, #info-msg');
        const message = info ? info.textContent.trim() : '';
        if (html === null) showInfo('The request failed. Please try again.');
        else if (message && message !== 'Component destroyed.') showInfo(esc(message));
        changed();
        load();
      });
    });
  }

  $el.on('click', '.fsbCompSlot[data-id]', function (e) {
    e.preventDefault();
    if (window.removeTooltips) window.removeTooltips();
    const component = shown.slots.filter((c) => c && c.id === this.getAttribute('data-id'))[0];
    if (component) destroy(component);
  });
  $el.on('click', '.fsbCompPages a', function () {
    page = +this.getAttribute('data-page');
    load();
  });

  return { load, stop: () => { seq += 1; } };
}
