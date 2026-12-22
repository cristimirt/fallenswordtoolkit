import { $ } from './util.js';

// ---------------------------------------------------------------- the game's right-click menus
// An entry of our own in one of them (the game's jQuery contextMenu), before `before` (null = at the end). `close` hides the
// menu after `run`.
export function addMenuEntry(root, cls, label, before, run, close) {
  const li = document.createElement('li');
  li.className = 'context-menu-item ' + cls;
  li.innerHTML = '<span></span>';
  li.firstChild.textContent = label;
  root.insertBefore(li, before || null);
  // the plugin walks every li of the menu when it closes and reads its data (blurItem: "autoHide" of undefined), so the new
  // entry gets the same data as its neighbour
  const mate = before || root.firstElementChild;
  if (mate) $(li).data({ contextMenu: $(mate).data('contextMenu'), contextMenuRoot: $(mate).data('contextMenuRoot'), contextMenuKey: cls });
  li.addEventListener('mouseenter', () => { Array.from(root.children).forEach((c) => c.classList.remove('context-menu-hover')); li.classList.add('context-menu-hover'); });
  li.addEventListener('mouseleave', () => li.classList.remove('context-menu-hover'));
  let last = 0;
  const act = (e) => {
    if (e.button !== 0) return; // the release of the right button that opened the menu is not a pick
    e.preventDefault();
    e.stopPropagation();
    if (Date.now() - last < 500) return; // one pick gives a mouseup and a click
    last = Date.now();
    try { run(); } finally { close(); }
  };
  li.addEventListener('mouseup', act);
  li.addEventListener('click', act);
}
