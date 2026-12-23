import { loadSettings } from '../core/settings.js';

// ---------------------------------------------------------------- mobile layout (prototype)
// The game is a fixed 996px page of three columns and tells a phone nothing about its width, so a phone shows it shrunk. With
// this on, on a narrow screen: the page takes the width of the screen, the menu and the right sidebar slide in from the edges
// (buttons in a bar at the bottom), and the world page puts the map, the action list and the chat under each other. Other
// pages only get the column: what is too wide in them scrolls sideways. Off by default (setting mobileLayout).
const NARROW = 820;

const M = 'html.fsbMob ';
const CSS =
  M + 'body,' + M + '.mainbody{width:100% !important;min-width:0 !important;margin-left:0 !important;margin-right:0 !important;overflow-x:hidden}' +
  M + 'body{padding-bottom:52px !important}' +
  M + '#pH,' + M + '#pF,' + M + '#pFF,' + M + '#foot-wrap{width:100% !important;min-width:0 !important;height:auto !important}' +
  M + '#topbanner,' + M + '#pF,' + M + '#pFF{display:none !important}' +
  // the figures of the top bar, wrapping instead of placed on the picture
  M + '#statbar-container{position:static !important;width:100% !important;height:auto !important;margin:0 !important;padding-top:14px !important;background:var(--fst-dark, #201703) !important}' +
  M + '#statbar-container #topbanner-stats,' + M + '#statbar-container #statbar{position:static !important;display:flex !important;flex-wrap:wrap;justify-content:center;gap:2px 8px;' +
  'width:auto !important;height:auto !important;margin:0 !important;padding:3px 4px}' +
  M + '#statbar-container #topbanner-stats>div,' + M + '#statbar-container #statbar>div{position:relative !important;left:auto !important;top:auto !important;margin:0 !important;float:none !important}' +
  // the pictures around them (the dragons) go, and each figure takes the room it needs
  M + '#statbar-container,' + M + '#statbar-container #topbanner-stats,' + M + '#statbar-container #statbar{background-image:none !important}' +
  M + '#statbar-container::before,' + M + '#statbar-container::after,' + M + '#statbar::before,' + M + '#statbar::after{display:none !important}' +
  M + '#statbar .statbar-wrapper{width:auto !important;min-width:68px;flex:0 0 auto}' +
  M + '#xpbar{display:none !important}' +
  M + '#statbar .statbar-header{width:auto !important;white-space:nowrap}' +
  // one column
  M + '#pC{width:100% !important;height:auto !important;float:none !important;background:none !important}' +
  M + '#pCC{float:none !important;width:100% !important;box-sizing:border-box;margin:0 !important;padding:8px 6px !important;overflow-x:auto;background:var(--fst-paper-3, #e8c88e)}' +
  M + '#pCC img{max-width:100%}' +
  M + '#pCC>table{max-width:100%}' +
  M + '.ui-dialog{max-width:100vw !important;box-sizing:border-box;left:0 !important}' +
  // the side columns as drawers
  M + '#pCL,' + M + '#pCR{display:block !important;position:fixed !important;top:0;bottom:52px;z-index:100000;float:none !important;width:170px !important;height:auto !important;margin:0 !important;' +
  'padding:10px 15px 20px !important;box-sizing:border-box;overflow-x:hidden;overflow-y:auto;background:var(--fst-dark, #201703);box-shadow:0 0 14px #000;visibility:hidden;transition:transform .2s,visibility .2s;' +
  'scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) transparent}' +
  M + '#pCL{left:0;transform:translateX(-105%)}' +
  M + '#pCR{right:0;transform:translateX(105%)}' +
  M + '#pCL.fsbOpen,' + M + '#pCR.fsbOpen{transform:none;visibility:visible}' +
  '#fsbMobShade{position:fixed;inset:0 0 52px 0;z-index:99999;background:rgba(0,0,0,.5);display:none}' +
  '#fsbMobBar{position:fixed;left:0;right:0;bottom:0;height:52px;z-index:100001;display:flex;gap:6px;padding:6px;box-sizing:border-box;background:var(--fst-dark, #201703)}' +
  '#fsbMobBar button,#fsbMobBar a{flex:1;display:flex;align-items:center;justify-content:center;border:1px solid var(--fst-edge, #8a6a38);border-radius:6px;background:var(--fst-paper-3, #e8c88e);' +
  'color:var(--fst-ink, #3b2a14);font:bold 14px Arial,sans-serif;text-decoration:none;cursor:pointer}' +
  // the world page: everything under each other; the map is scaled, so that the game's taps on it stay right
  M + '#worldPage,' + M + '#realmContainer,' + M + '#worldContainer,' + M + '#worldContainerBelow,' + M + '#buffContainer,' + M + '#tempWorldButtons{width:100% !important;height:auto !important;margin-left:0 !important;left:0 !important;box-sizing:border-box}' +
  M + '#mapContainer{zoom:var(--fsb-map, 1);margin-left:0 !important;margin-right:0 !important}' +
  M + '#actionContainer{position:static !important;width:100% !important;height:auto !important;margin:8px 0 !important}' +
  M + '#actionContainerHeader,' + M + '#actionList{width:100% !important;box-sizing:border-box}' +
  M + '#world-chat *{box-sizing:border-box;max-width:100%;left:auto !important}' +
  M + '#world-chat,' + M + '#world-chat [id^="chat-"],' + M + '#world-chat .chat-container,' + M + '#world-chat .chat-div{width:100% !important;max-width:100% !important;margin-left:0 !important;margin-right:0 !important;padding-left:0 !important;padding-right:0 !important;box-sizing:border-box}';

export function initMobile() {
  if (!loadSettings().mobileLayout) return;
  if (Math.min(window.screen.width, window.innerWidth) >= NARROW) return;
  const left = document.getElementById('pCL');
  const centre = document.getElementById('pCC');
  if (!centre) return; // not a game page

  let meta = document.querySelector('meta[name="viewport"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'viewport'; document.head.appendChild(meta); }
  meta.content = 'width=device-width, initial-scale=1';
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.appendChild(css);
  document.documentElement.classList.add('fsbMob');

  const right = document.getElementById('pCR');
  const shade = document.createElement('div');
  shade.id = 'fsbMobShade';
  const bar = document.createElement('div');
  bar.id = 'fsbMobBar';
  const world = Array.from(document.querySelectorAll('#pCL a[href]')).find((a) => /[?&]cmd=world(&|$)/.test(a.getAttribute('href')));
  bar.innerHTML = '<button type="button" data-side="pCL">Menu</button>' + (world ? '<a data-world>World</a>' : '') + (right ? '<button type="button" data-side="pCR">Sidebar</button>' : '');
  if (world) bar.querySelector('[data-world]').href = world.getAttribute('href');
  document.body.append(shade, bar);

  const open = (id) => {
    [left, right].forEach((col) => { if (col) col.classList.toggle('fsbOpen', col.id === id && !col.classList.contains('fsbOpen')); });
    shade.style.display = document.querySelector('#pCL.fsbOpen,#pCR.fsbOpen') ? 'block' : 'none';
  };
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-side]'); if (b) open(b.getAttribute('data-side')); });
  shade.addEventListener('click', () => open(''));

  // the map keeps the game's size inside and is zoomed to the width there is
  const fit = () => {
    const map = document.getElementById('mapContainer');
    if (map) document.documentElement.style.setProperty('--fsb-map', String(Math.min(1, (document.documentElement.clientWidth - 12) / 630)));
  };
  fit();
  window.addEventListener('resize', fit);
  setTimeout(fit, 1500); // the world page is drawn after the rest
}
