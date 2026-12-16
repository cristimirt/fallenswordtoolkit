import { recall, remember } from './settings.js';
import { $, esc } from './util.js';

// ---------------------------------------------------------------- windows inside the page
// A window of the toolkit's own on top of the page: a title bar to drag it by, tools next to the close button and a body for
// its content. They do not block the page or each other: any number can be open, a click brings one to the front, Esc closes
// the front one, and each remembers where it was left (FST_win_<id>). The game's dialogs and tooltips show above them.

const Z = 99000; // above the page, below the game's dialogs (raised in CSS) and tooltips
const wins = []; // the open ones, back to front

const CSS =
  '.fsbWin{position:fixed;display:flex;flex-direction:column;box-sizing:border-box;max-width:calc(100vw - 8px);max-height:calc(100vh - 8px);' +
  'background:var(--fst-cd6b277, #d6b277);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 0 12px #000;overflow:hidden;text-align:left;}' +
  '.fsbWinBar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 10px;background:var(--fst-ink, #3b2a14);' +
  'color:var(--fst-cf2ecdf, #f2ecdf);font:bold 13px Arial,sans-serif;cursor:move;touch-action:none;user-select:none;-webkit-user-select:none;}' +
  '.fsbWinTitle{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}' +
  '.fsbWinTools{display:flex;align-items:center;gap:10px;cursor:default;}' +
  '.fsbWinTools a{cursor:pointer;font-weight:normal;color:var(--fst-cf2ecdf, #f2ecdf);text-decoration:underline;}' +
  '.fsbWinTools a:hover,.fsbWinTools button:hover{color:#fff;}' +
  '.fsbWinTools button{padding:0 3px;border:0;background:none;color:var(--fst-cf2ecdf, #f2ecdf);font:bold 16px/1 Arial,sans-serif;cursor:pointer;box-shadow:none;}' +
  '.fsbWinTools button.fsbWinX{font-size:20px;}' +
  '.fsbWinBody{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;color:var(--fst-dark, #201703);font:12px Helvetica,Arial,sans-serif;}' +
  // the game's confirm boxes, messages and tooltips show above the windows
  'html[data-fsb-win] .ui-dialog{z-index:100000 !important;}html[data-fsb-win] .ui-widget-overlay{z-index:99995 !important;}' +
  'html[data-fsb-win] .qtip{z-index:100001 !important;}';

function ensureStyle() {
  if (document.getElementById('fsbWinStyle')) return;
  $('head').append('<style id="fsbWinStyle">' + CSS + '</style>');
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !wins.length) return;
    // a dialog of the game that is showing closes first
    if ($('.ui-dialog:visible').length) return;
    e.preventDefault();
    wins[wins.length - 1].close();
  });
  window.addEventListener('resize', () => wins.forEach((w) => w.place()));
}

function restack() {
  wins.forEach((w, i) => { w.el.style.zIndex = String(Z + i); });
  if (wins.length) document.documentElement.setAttribute('data-fsb-win', '');
  else document.documentElement.removeAttribute('data-fsb-win');
}

// opts: id, title, width, height (px: as high as its content, up to this and the screen), tools (html next to ×), className, onClose
// -> { el, body, isNew, setTitle(text), focus(), close() }. A window with this id that is open already is brought to the front.
export function openWindow(opts) {
  ensureStyle();
  const open = wins.filter((w) => w.id === opts.id)[0];
  if (open) {
    open.focus();
    open.isNew = false;
    return open;
  }
  const el = document.createElement('div');
  el.className = 'fsbWin' + (opts.className ? ' ' + opts.className : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', opts.title);
  el.innerHTML = '<div class="fsbWinBar"><span class="fsbWinTitle">' + esc(opts.title) + '</span><span class="fsbWinTools">' + (opts.tools || '') +
    '<button type="button" class="fsbWinX" title="Close (Esc)" aria-label="Close">&times;</button></span></div><div class="fsbWinBody"></div>';
  el.style.width = (opts.width || 520) + 'px';
  const height = Math.min(opts.height || 600, window.innerHeight - 8);
  el.style.maxHeight = height + 'px';
  document.body.appendChild(el);

  // where it was left, or the middle of the screen, a step further for each window that is open already
  let at = null;
  try { at = JSON.parse(recall('win_' + opts.id)); } catch (e) { /* centred */ }
  // (centred as if it had its full height, which it may only reach once its content has come)
  if (!Array.isArray(at)) at = [(window.innerWidth - el.offsetWidth) / 2 + wins.length * 28, (window.innerHeight - height) / 2 + wins.length * 28];
  let x = at[0];
  let y = at[1];
  // always enough of the title bar on screen to get hold of it again
  const place = () => {
    el.style.maxHeight = Math.min(opts.height || 600, window.innerHeight - 8) + 'px';
    x = Math.round(Math.min(Math.max(x, 80 - el.offsetWidth), window.innerWidth - 80));
    y = Math.round(Math.min(Math.max(y, 0), window.innerHeight - 30));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
  };

  const win = {
    id: opts.id,
    el,
    body: el.querySelector('.fsbWinBody'),
    isNew: true,
    place,
    setTitle: (text) => { el.querySelector('.fsbWinTitle').textContent = text; },
    focus: () => {
      const i = wins.indexOf(win);
      if (i === -1 || i === wins.length - 1) return;
      wins.splice(i, 1);
      wins.push(win);
      restack(); // only the numbers change: the element is not moved, so nothing in it loses its place
    },
    close: () => {
      const i = wins.indexOf(win);
      if (i === -1) return;
      wins.splice(i, 1);
      if (opts.onClose) opts.onClose();
      el.remove();
      restack();
    },
  };
  wins.push(win);
  place();
  restack();

  el.addEventListener('pointerdown', () => win.focus(), true);
  el.querySelector('.fsbWinX').addEventListener('click', () => win.close());
  const bar = el.querySelector('.fsbWinBar');
  let grab = null;
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.fsbWinTools')) return;
    grab = [e.clientX - x, e.clientY - y];
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!grab) return;
    x = e.clientX - grab[0];
    y = e.clientY - grab[1];
    place();
  });
  const drop = () => {
    if (!grab) return;
    grab = null;
    remember('win_' + opts.id, JSON.stringify([x, y]));
  };
  bar.addEventListener('pointerup', drop);
  bar.addEventListener('pointercancel', drop);
  return win;
}
