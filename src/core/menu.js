import { $ } from './util.js';

// ---------------------------------------------------------------- right-click menu
// A small menu of the toolkit's own at the pointer, for its windows. entries: { label, run } or { label, sub: [entries] },
// and null for a line. One menu at a time; it closes with a choice, Esc, a click elsewhere or when the page scrolls or changes size.

const CSS =
  '.fsbMenu{position:fixed;z-index:99900;box-sizing:border-box;min-width:150px;max-width:280px;max-height:calc(100vh - 8px);overflow-y:auto;' +
  'margin:0;padding:3px;list-style:none;background:var(--fst-paper-3, #e8c88e);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 3px 10px rgba(0,0,0,.55);' +
  'color:var(--fst-ink, #3b2a14);font:bold 11px Arial,sans-serif;text-align:left;}' +
  '.fsbMenu li{display:flex;justify-content:space-between;gap:10px;margin:0;padding:4px 8px;cursor:pointer;border-radius:2px;overflow-wrap:anywhere;}' +
  '.fsbMenu li:hover,.fsbMenu li:focus,.fsbMenu li.fsbMenuOpen{background:var(--fst-cf6e6bf, #f6e6bf);outline:none;}' +
  '.fsbMenu li.fsbMenuLine{height:0;margin:3px 4px;padding:0;border-top:1px solid var(--fst-edge, #8a6a38);cursor:default;}' +
  'html[data-fsb-menu] .qtip{display:none !important;}' +
  '.fsbMenu::-webkit-scrollbar{width:9px;}' +
  '.fsbMenu::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);border-radius:4px;box-shadow:inset 0 0 2px color-mix(in srgb, var(--fst-dark, #201703) 60%, transparent);}' +
  '.fsbMenu::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;}' +
  '.fsbMenu::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}';

let close = null;

export const closeMenu = () => { if (close) close(); };

// owner: the element the menu belongs to; when it leaves the page the menu goes too
export function openMenu(entries, x, y, owner) {
  closeMenu();
  if (!document.getElementById('fsbMenuStyle')) $('head').append('<style id="fsbMenuStyle">' + CSS + '</style>');
  const menus = [];
  const place = (el, left, top, flipAt) => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = Math.max(4, left + w > window.innerWidth - 4 ? (flipAt === undefined ? window.innerWidth - 4 - w : flipAt - w) : left) + 'px';
    el.style.top = Math.max(4, Math.min(top, window.innerHeight - 4 - h)) + 'px';
  };
  const drop = (depth) => { while (menus.length > depth) menus.pop().remove(); };
  function make(list, depth) {
    const ul = document.createElement('ul');
    ul.className = 'fsbMenu';
    ul.setAttribute('role', 'menu');
    list.forEach((entry) => {
      const li = document.createElement('li');
      if (!entry) {
        li.className = 'fsbMenuLine';
        ul.appendChild(li);
        return;
      }
      li.tabIndex = 0;
      li.setAttribute('role', 'menuitem');
      li.textContent = entry.label;
      if (entry.sub) li.insertAdjacentHTML('beforeend', '<span aria-hidden="true">▸</span>');
      const openSub = () => {
        if (li.classList.contains('fsbMenuOpen')) return;
        drop(depth + 1);
        ul.querySelectorAll('.fsbMenuOpen').forEach((n) => n.classList.remove('fsbMenuOpen'));
        if (!entry.sub) return;
        li.classList.add('fsbMenuOpen');
        const sub = make(entry.sub, depth + 1);
        const r = li.getBoundingClientRect();
        place(sub, r.right, r.top - 3, r.left);
      };
      const choose = () => {
        if (entry.sub) { openSub(); return; }
        done();
        entry.run();
      };
      li.addEventListener('mouseenter', openSub);
      li.addEventListener('click', choose);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
      ul.appendChild(li);
    });
    ul.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(ul);
    menus.push(ul);
    return ul;
  }

  const inside = (node) => menus.some((m) => m.contains(node));
  const outside = (e) => { if (!inside(e.target)) done(); };
  const key = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); // the window behind stays open
    e.stopPropagation();
    done();
  };
  const scrolled = (e) => { if (!inside(e.target)) done(); };
  const watch = setInterval(() => { if (owner && !owner.isConnected) done(); }, 300);
  function done() {
    drop(0);
    clearInterval(watch);
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('scroll', scrolled, true);
    window.removeEventListener('resize', done);
    close = null;
    document.documentElement.removeAttribute('data-fsb-menu');
  }
  close = done;
  document.documentElement.setAttribute('data-fsb-menu', '');
  place(make(entries, 0), x, y);
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', key, true);
  document.addEventListener('scroll', scrolled, true);
  window.addEventListener('resize', done);
}
