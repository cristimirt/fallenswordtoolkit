import { withFst } from './game.js';
import { $, esc } from './util.js';

// ---------------------------------------------------------------- backpack requests
// What the game's backpack asks the server, for the backpack window: the same addresses and values as the game's own code.

// -> { items, folders }, or null when it could not be read
export const fetchBagData = () => new Promise((resolve) => {
  $.ajax({ url: withFst('/index.php'), data: { cmd: 'profile', subcmd: 'fetchinv' }, dataType: 'json', cache: false, success: (r) => resolve(r && r.items ? r : null), error: () => resolve(null) });
});

// one change (equip, destroy, break down, move...): resolves with the game's answer ({ r: 1, m } when it refused)
export const bagRequest = (data, method) => new Promise((resolve) => {
  $.ajax({
    url: withFst('/index.php'),
    method: method || 'GET',
    data: Object.assign({ cmd: 'profile', ajax: 1 }, data),
    dataType: 'json',
    success: (r) => resolve(r || { r: 1, m: 'The game gave no answer. Please try again.' }),
    error: (xhr, status, err) => resolve({ r: 1, failed: true, m: 'Request failed (' + esc(err || status) + '). Please try again.' }),
  });
});

// what can be taken from a container -> { r: 0, d: [{ n name, b item id, v }] }, or { r: 1, m }
export const fetchGiftItems = (inv) => new Promise((resolve) => {
  $.ajax({
    url: withFst('/index.php'),
    data: { cmd: 'profile', subcmd: 'fetchgiftitems', inv_id: inv },
    dataType: 'json',
    cache: false,
    success: (r) => resolve(r || { r: 1, m: 'The game gave no answer. Please try again.' }),
    error: (xhr, status, err) => resolve({ r: 1, m: 'Request failed (' + esc(err || status) + '). Please try again.' }),
  });
});

// The bag was changed from outside the profile page's backpack: that one reloads (and, when it has its data, tells the
// window), and without one the window is told directly.
export function bagChanged() {
  const page = window.__fsBackpack;
  if (page && typeof page._loadData === 'function') page._loadData();
  else document.dispatchEvent(new CustomEvent('fsb:bagchanged', { detail: { from: 'toolkit' } }));
}
