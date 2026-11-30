/* global fsAlert -- the game's own alert function (a global of its page) */
import { recall, remember } from './settings.js';

// ---------------------------------------------------------------- locked items
// A locked item cannot be destroyed or broken down. The locks are inventory ids kept in localStorage, so they stay for good.
// They are read from there each time: both backpacks (the profile page's and the window's), the automatic break down and other
// tabs see the same ones. 'fsb:locks' is sent on the document when they change here.
export function lockedSet() {
  try { return new Set(JSON.parse(recall('locked') || '[]').map(String)); } catch (e) { return new Set(); }
}

function save(set) {
  remember('locked', JSON.stringify(Array.from(set)));
  document.dispatchEvent(new CustomEvent('fsb:locks'));
}

export function setLocks(ids, on) {
  const set = lockedSet();
  ids.forEach((id) => { if (on) set.add(String(id)); else set.delete(String(id)); });
  save(set);
}

export const lockedCount = (ids) => { const set = lockedSet(); return ids.filter((id) => set.has(String(id))).length; };

// An item can leave the bag without us seeing it (crafting, trading, auction), which would leave its lock behind for good.
// The bag data holds the whole bag, so a lock whose id is not in it any more is dropped. It runs when the bag has loaded, at most
// once an hour; empty data (not loaded yet) never removes anything.
const PRUNE_EVERY = 60 * 60 * 1000;
export function pruneLocks(items) {
  const set = lockedSet();
  if (!set.size || !items || !items.length) return;
  const last = parseInt(recall('lockPruned') || '0', 10);
  if (Date.now() - last < PRUNE_EVERY) return;
  remember('lockPruned', String(Date.now()));
  const owned = new Set(items.map((x) => String(x.a)));
  const gone = Array.from(set).filter((id) => !owned.has(id));
  if (!gone.length) return;
  gone.forEach((id) => set.delete(id));
  save(set);
}

let lastWarn = 0;
export function warnLocked(n, verb) {
  if (Date.now() - lastWarn < 600) return; // one message even when the click is seen twice
  lastWarn = Date.now();
  fsAlert((n === 1 ? 'This item is locked' : n + ' of these items are locked') + ', so it cannot be ' + (verb || 'destroyed or broken down') + '.' + '\nUnlock it first (right-click it and choose Unlock).', null, 'Locked');
}
