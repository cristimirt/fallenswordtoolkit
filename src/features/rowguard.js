import { loadSettings } from '../core/settings.js';

// ---------------------------------------------------------------- world map: what a click on a creature's row does
// The game attacks when a creature's row of the action list is clicked anywhere (it clicks the row's default button, the attack),
// so a click meant to look at the creature, or one that just misses, starts a fight. This catches the click before the game's own
// handlers. Two switches (settings.rowGuard, settings.rowView), read again at every click so that they work at once:
//   rowView on:  a click on the row, anywhere but on its icons, looks at the creature (the "View info" icon is clicked)
//   rowGuard on: such a click does nothing: only the attack icon attacks
//   both off:    the game's own behaviour, the row attacks
// The game lights up the row's attack icon while the pointer is on the row (it puts hcs-state-hover on the row's header and on the
// icon, hcs-state-active while the button is down); here the icon that a click would use is lit instead, or none. While the pointer
// is on one of the row's icons, only that icon is lit.
const KEEPS = '.verb, .icon, .drop, .discard, .action-button, .bpFrag, .bpUse'; // the row's own icons and our buttons: they do their own thing
const HEAD = '#actionList li.creature > div.header';
const STATES = ['hcs-state-hover', 'hcs-state-active'];

let cached = null;
let cachedAt = 0;
function mode() { // 'view', 'none' or 'attack' (the last: leave the row to the game)
  if (!cached || Date.now() - cachedAt > 500) { cached = loadSettings(); cachedAt = Date.now(); }
  return cached.rowView ? 'view' : cached.rowGuard ? 'none' : 'attack';
}

export function initRowGuard() {
  if (!/[?&]cmd=world(&|$)/.test(location.search)) return;
  const viewIcon = (li) => li.querySelector('.verbs a.view');

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t.closest || !t.closest(HEAD) || t.closest(KEEPS)) return;
    const m = mode();
    if (m === 'attack') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (m === 'view') { const v = viewIcon(t.closest('li.creature')); if (v) v.click(); }
  }, true);

  // the lit icon: after the game has lit its own (it does that in its own handlers), the lit state moves to the icon a click would use
  const light = (e) => {
    const t = e.target;
    if (!t.closest || !t.closest(HEAD)) return;
    // the pointer is on one of the row's icons: only that icon is lit, not the row's default one (nor the one a row click would use)
    const verb = t.closest('.verbs a');
    if (verb) {
      if (e.type === 'mouseover') setTimeout(() => verb.closest(HEAD).querySelectorAll('.verbs a').forEach((a) => a.classList.toggle('hcs-state-hover', a === verb)), 0);
      return;
    }
    const m = mode();
    if (m === 'attack') return;
    const head = t.closest(HEAD);
    setTimeout(() => {
      const def = head.querySelector('.verbs .default');
      const view = m === 'view' ? head.querySelector('.verbs a.view') : null;
      STATES.forEach((c) => {
        if (def && def !== view) def.classList.remove(c);
        if (view) view.classList.toggle(c, head.classList.contains(c));
      });
    }, 0);
  };
  document.addEventListener('mouseover', light, true);
  document.addEventListener('mousedown', light, true);
}
