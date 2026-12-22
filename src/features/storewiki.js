import { addMenuEntry } from '../core/gamemenu.js';
import { wikiSearchUrl } from '../core/links.js';
import { $ } from '../core/util.js';

// ---------------------------------------------------------------- Show on Wiki in the Guild Store
// The game's Guild Store window has its own right-click menu (Take / Equip / Tag). The menu is made once and shown again for
// every item, so the entry is added when a menu has just opened, and it asks for the item picked last.

export function initStoreWiki() {
  if (window.top !== window.self) return;
  let name = '';
  document.addEventListener('contextmenu', (e) => {
    const item = e.target.closest && e.target.closest('.guildStoreItem');
    if (!item) return;
    const store = $('#guildStore').data('hcs-guildStore');
    const data = store && (store.srcData || []).filter((x) => String(x.a) === item.getAttribute('data-inv'))[0];
    name = data ? data.n : '';
    setTimeout(() => {
      const root = Array.from(document.querySelectorAll('ul.context-menu-root')).filter((ul) => ul.getClientRects().length)[0];
      if (!name || !root || root.querySelector('.bpWikiItem')) return;
      // above the line before "Cancel"
      const line = root.querySelector('.context-menu-separator') || root.lastElementChild;
      addMenuEntry(root, 'bpWikiItem', 'Show on Wiki', line, () => window.open(wikiSearchUrl(name), '_blank'),
        () => $(root).trigger('contextmenu:hide'));
    }, 50);
  }, true);
}
