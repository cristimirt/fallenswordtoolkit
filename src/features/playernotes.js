import { keyFor, loadSettings } from '../core/settings.js';
import { $, esc } from '../core/util.js';

// ---------------------------------------------------------------- private notes on players
// A note about a player that only you see: written on the player's profile page, shown there and in the tooltip of the player's
// name wherever the game links to a profile (guild members, allies, rankings, ...). Kept in this browser only
// (localStorage FST_<character>|playerNotes, separate for each of your characters): { <name in lower case>: { n: name, t: text, id } }.
const load = () => {
  try { const o = JSON.parse(localStorage.getItem(keyFor('playerNotes'))); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
};
const keyOf = (name) => String(name || '').trim().toLowerCase();
const idOf = (href) => (/[?&]player_id=(\d+)/.exec(href || '') || [])[1] || '';

// by name; by the player's number when the name is new (a renamed player)
function find(notes, name, id) {
  const k = keyOf(name);
  if (Object.prototype.hasOwnProperty.call(notes, k)) return k;
  return (id && Object.keys(notes).find((x) => notes[x].id === id)) || null;
}

const asHtml = (text) => esc(text).replace(/\r?\n/g, '<br>');
const MARK = '<div class="fsbNoteTip">';
const tipPart = (text) => MARK + '<b>Your note:</b><br>' + asHtml(text) + '</div>';

// puts the note into the tooltip of a name (or takes an old one out) before the game draws it
function decorate(a) {
  const id = idOf(a.getAttribute('href'));
  const name = a.getAttribute('data-name') || a.textContent.trim();
  if (!id || !name) return;
  const notes = load();
  const k = find(notes, name, id);
  const now = a.getAttribute('data-tipped') || '';
  const at = now.indexOf(MARK);
  if (!k && at < 0) return;
  const base = at < 0 ? now : now.slice(0, at);
  const tip = base + (k ? tipPart(notes[k].t) : '');
  if (tip === now) return;
  if (tip) { a.setAttribute('data-tipped', tip); a.classList.add('tip-static'); } else { a.removeAttribute('data-tipped'); a.classList.remove('tip-static'); }
  // a tooltip the game has already drawn keeps its own copy of the text
  const api = a.getAttribute('data-hasqtip') !== null && $.fn.qtip && $(a).qtip('api');
  if (api) api.set('content.text', tip);
}

// ---- the box on a profile page
function profileBox() {
  const centre = document.getElementById('pCC');
  const profile = document.getElementById('profileContainer');
  const head = centre && centre.querySelector('h1');
  if (!profile || !head) return;
  const name = head.textContent.trim();
  const id = idOf(location.href);
  if (!name) return;

  const box = document.createElement('div');
  box.id = 'fsbNote';
  profile.parentNode.insertBefore(box, profile);
  const current = () => { const notes = load(); const k = find(notes, name, id); return k ? notes[k].t : ''; };
  const show = () => {
    const t = current();
    box.innerHTML = t
      ? '<div class="fsbNoteText"><b>Your note:</b> ' + asHtml(t) + '</div><a href="#" data-note="edit">Edit</a>'
      : '<a href="#" data-note="edit">Add a private note</a>';
  };
  const edit = () => {
    box.innerHTML = '<textarea maxlength="500" rows="3" placeholder="Only you see this note"></textarea>' +
      '<div><a href="#" data-note="save">Save</a> <a href="#" data-note="cancel">Cancel</a>' +
      (current() ? ' <a href="#" data-note="delete">Delete</a>' : '') + '</div>';
    const area = box.querySelector('textarea');
    area.value = current();
    area.focus();
  };
  const save = (text) => {
    const notes = load();
    const k = find(notes, name, id);
    const oldId = k ? notes[k].id : '';
    if (k) delete notes[k];
    if (text) notes[keyOf(name)] = { n: name, t: text, id: id || oldId || '' };
    try { localStorage.setItem(keyFor('playerNotes'), JSON.stringify(notes)); } catch (e) { box.textContent = 'The note could not be saved: the browser storage is full or blocked.'; return; }
    show();
  };
  box.addEventListener('click', (e) => {
    const what = e.target.getAttribute && e.target.getAttribute('data-note');
    if (!what) return;
    e.preventDefault();
    if (what === 'edit') edit();
    else if (what === 'save') save(box.querySelector('textarea').value.trim());
    else if (what === 'delete') save('');
    else show();
  });
  show();
}

export function initPlayerNotes() {
  if (!loadSettings().playerNotes) return;
  const css = document.createElement('style');
  css.textContent =
    '#fsbNote{margin:6px auto;max-width:96%;text-align:center}' +
    '#fsbNote a{text-decoration:underline;margin:0 4px}' +
    '#fsbNote .fsbNoteText{display:inline-block;max-width:80%;vertical-align:top;text-align:left;overflow-wrap:anywhere;margin-right:6px}' +
    '#fsbNote textarea{box-sizing:border-box;width:100%;resize:vertical;font:12px Verdana,Arial,sans-serif;scrollbar-width:thin;' +
    'scrollbar-color:var(--fst-ink-2, #4f3717) transparent}' +
    '.fsbNoteTip{margin-top:6px;max-width:260px;text-align:left;overflow-wrap:anywhere}';
  document.head.appendChild(css);
  // caught on the way down, so that the note is there before the tooltip is drawn
  document.addEventListener('mouseover', (e) => {
    const a = e.target.closest && e.target.closest('a[href*="player_id="]');
    if (a) decorate(a);
  }, true);
  profileBox();
}
