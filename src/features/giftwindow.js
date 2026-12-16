import { bagRequest, fetchGiftItems } from '../core/bagapi.js';
import { openWindow } from '../core/modal.js';
import { $, esc, showInfo } from '../core/util.js';

// ---------------------------------------------------------------- opening a container
// The game's "Choose Item" window as one of the toolkit's windows, for the backpack window. The game's own reloads the whole
// page when it is closed, which would take every open window with it. The requests are the game's.

const CSS =
  '.fsbGift{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-wrap:wrap;justify-content:center;align-content:flex-start;gap:4px;padding:10px;}' +
  '.fsbGift.fsbGiftBusy{pointer-events:none;opacity:.6;cursor:progress;}' +
  '.fsbGift a{display:block;width:60px;height:90px;cursor:pointer;}' +
  '.fsbGift a span{display:block;width:60px;height:90px;background-position:center;background-repeat:no-repeat;}' +
  '.fsbGift p{margin:14px 6px;text-align:center;}' +
  '.fsbGift::-webkit-scrollbar{width:12px;}' +
  '.fsbGift::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);box-shadow:inset 1px 0 3px color-mix(in srgb, var(--fst-dark, #201703) 40%, transparent);}' +
  '.fsbGift::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:2px solid var(--fst-gold, #d9b774);border-radius:6px;}' +
  '.fsbGift::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}';

let current = null; // one container at a time

const plainText = (html) => new DOMParser().parseFromString(String(html), 'text/html').body.textContent.trim();

// item: the container (from the bag data); taken(): an item was taken from it
export function openGiftWindow(item, taken) {
  if (current) current.close();
  if (!document.getElementById('fsbGiftStyle')) $('head').append('<style id="fsbGiftStyle">' + CSS + '</style>');
  let closed = false;
  const win = openWindow({ id: 'gift', title: 'Choose Item: ' + item.n, width: 340, height: 460, onClose: () => { closed = true; current = null; if (window.removeTooltips) window.removeTooltips(); } });
  current = win;
  const $box = $('<div class="fsbGift"><p>Loading...</p></div>').appendTo(win.body);
  const cdn = (window.HCS && window.HCS.defines && window.HCS.defines.cdn) || 'https://cdn2.fallensword.com/';
  let choices = [];

  fetchGiftItems(item.a).then((res) => {
    if (closed) return;
    if (res.r != 0) { $box.html('<p>' + esc(plainText(res.m)) + '</p>'); return; }
    choices = res.d || [];
    $box.html(choices.length ? choices.map((c, i) => {
      const tip = 'fetchitem.php?item_id=' + encodeURIComponent(c.b) + '&inv_id=-1&t=2&p=-1&vcode=' + encodeURIComponent(c.v);
      return '<a href="#" class="inventory-item-slot inventory-item-size-2x3 tip-dynamic" data-i="' + i + '" data-tipped="' + esc(tip) + '"><span class="inventory-item inventory-item-size-2x3" style="background-image:url(\'' + encodeURI(cdn + 'items/' + c.b + '.gif') + '\')"></span></a>';
    }).join('') : '<p>There is nothing to take from it.</p>');
  });

  // as in the game, a click takes the item
  $box.on('click', 'a[data-i]', function (e) {
    e.preventDefault();
    const choice = choices[+this.getAttribute('data-i')];
    if (!choice || $box.hasClass('fsbGiftBusy')) return;
    if (window.removeTooltips) window.removeTooltips();
    $box.addClass('fsbGiftBusy');
    bagRequest({ subcmd: 'useitem', inventory_id: item.a, picked_gift_id: choice.b }).then((res) => {
      win.close();
      showInfo(res.r == 1 ? res.m : "1 x '" + esc(choice.n) + "' has been added to your item mailbox.");
      taken();
    });
  });
}
