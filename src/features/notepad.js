import { loadSettings, recall, remember } from '../core/settings.js';
import { $, esc } from '../core/util.js';
import { NAME_MAX, freeName, joinTabs, parseTabs } from '../core/notetabs.js';
import { SETTINGS_TAB } from './notesettings.js';
import { withFst } from '../core/game.js';
import { fshSettingsText } from '../core/fshsettings.js';
import { FORMATTED, hasMarks, isFormatted, richBody, toPlain, toRich } from '../core/richtext.js';
import { toggleHtml, useToggleStyle } from '../core/toggle.js';
import { RICH_CSS, makeRichEditor } from './richeditor.js';
import { applySettingsFile, buildSettingsFile, readSettingsFile } from './settingsfile.js';

// ---------------------------------------------------------------- tabs in the game's Notepad
// The game's own text box is hidden and always holds all the tabs joined (core/notetabs), so its Save Changes button saves them.
const MAX = 50000; // the game refuses a longer note
const FSH_TAB = 'FSH settings'; // a backup of the Fallen Sword Helper's settings (core/fshsettings)

export function initNotepad() {
  if (!loadSettings().notepadTabs) return;
  if (!/[?&]cmd=notepad\b/.test(location.search) || /[?&]subcmd=/.test(location.search)) return;
  const box = document.getElementById('notepad_notes');
  const form = document.getElementById('notepad_form');
  if (!box || !form) return;

  const tabs = parseTabs(box.value);
  let at = Math.max(0, tabs.findIndex((t) => t.name === recall('notepadTab')));
  let saved = joinTabs(tabs);
  let ask = ''; // the button that waits for a second click
  let naming = ''; // 'new' or 'rename' while the name box is shown
  let busy = false; // the settings are being read
  let pending = null; // what to say when the save that carries them is answered: [done, not done]

  const css = document.createElement('style');
  css.textContent =
    '#fsbPad{max-width:96%;margin:8px auto;text-align:left}' +
    '#notepad_form #notepad_notes{display:none}' +
    '#fsbPad .fsbPadTabs{display:flex;flex-wrap:wrap;gap:3px;border-bottom:2px solid var(--fst-edge, #8a6a38)}' +
    '#fsbPad button,#fsbPadFsh button{font:bold 11px Verdana,Arial,sans-serif;cursor:pointer;color:var(--fst-ink, #3b2a14);background:var(--fst-gold, #d9b774);border:1px solid var(--fst-edge, #8a6a38);border-radius:3px;padding:3px 8px}' +
    '#fsbPad button:disabled{opacity:.5;cursor:default}' +
    '#fsbPad .fsbPadTabs button{border-bottom:0;border-radius:5px 5px 0 0;opacity:.7;overflow-wrap:anywhere}' +
    '#fsbPad .fsbPadTabs button.on{opacity:1;background:var(--fst-ink-2, #4f3717);color:var(--fst-paper, #f7e8c4)}' +
    '#fsbPad .fsbPadTabs button[draggable]{cursor:grab}' +
    '#fsbPad .fsbPadTabs button.over{outline:2px dashed var(--fst-ink, #3b2a14);outline-offset:-3px;opacity:1}' +
    '#fsbPad .fsbPadBar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0;font:11px Verdana,Arial,sans-serif;min-height:24px}' +
    '#fsbPad .fsbPadCount{margin-left:auto}' +
    '#fsbPad .bad,#fsbPadFsh .bad{color:#a00000;font-weight:bold}' +
    '#fsbPad input{font:12px Verdana,Arial,sans-serif;width:180px}' +
    '#fsbPad textarea{display:block;box-sizing:border-box;width:100%;height:340px;resize:vertical;padding:6px;font:12px Verdana,Arial,sans-serif;color:var(--fst-ink, #3b2a14);background:var(--fst-paper, #f7e8c4);border:1px solid var(--fst-edge, #8a6a38);' +
    'scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) transparent}' +
    '#fsbPadFsh{max-width:96%;margin:14px auto 0;padding-top:10px;border-top:1px solid var(--fst-edge, #8a6a38);text-align:center;font:11px Verdana,Arial,sans-serif}' +
    '#fsbPadFsh .fsbPadRow{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:center;margin-bottom:6px}' +
    '#fsbPadFsh .fsbPadRow span{font-weight:bold}' +
    '#fsbPadFsh button:disabled{opacity:.5;cursor:default}' +
    '#fsbPad .fsbPadFmt{display:inline-flex;gap:4px;align-items:center;cursor:pointer}' + RICH_CSS +
    '#fsbPad .fsbPadMsg,#fsbPadFsh .fsbPadMsg{min-height:16px;margin-top:4px;font:bold 11px Verdana,Arial,sans-serif}';
  document.head.appendChild(css);
  useToggleStyle();

  const pad = document.createElement('div');
  pad.id = 'fsbPad';
  pad.innerHTML = '<div class="fsbPadTabs" role="tablist"></div><div class="fsbPadBar"></div>' +
    '<textarea aria-label="Notes of this tab" spellcheck="false"></textarea><div class="fsbPadMsg" aria-live="polite"></div>';
  form.parentNode.insertBefore(pad, form);
  const area = pad.querySelector('textarea');
  const rich = makeRichEditor((marks) => { tabs[at].text = FORMATTED + '\n' + marks; sync(); });
  area.after(rich.el);
  // the settings tabs are machine text: they are never formatted
  const fixedTab = () => tabs[at].name === SETTINGS_TAB || tabs[at].name === FSH_TAB;
  // the settings of the toolkit and of the Helper have nothing to do with the open tab: they are below the game's Save Changes button
  const hasFsh = !!fshSettingsText(localStorage);
  const extra = document.createElement('div');
  extra.id = 'fsbPadFsh';
  extra.innerHTML = '<div class="fsbPadRow"><span>Fallen Sword Toolkit</span><button type="button" data-act="store">Save settings to Notepad</button><button type="button" data-act="load">Load settings from Notepad</button></div>' +
    (hasFsh ? '<div class="fsbPadRow"><span>Fallen Sword Helper</span><button type="button" data-act="fsh">Back up FSH settings</button></div>' : '') +
    '<div class="fsbPadMsg" aria-live="polite"></div>';
  form.parentNode.insertBefore(extra, form.nextSibling);
  const extraSay = (text, bad) => { const el = extra.querySelector('.fsbPadMsg'); el.textContent = text; el.classList.toggle('bad', !!bad); };
  function drawExtra() {
    const b = (a) => extra.querySelector('[data-act=' + a + ']');
    b('store').disabled = busy;
    b('load').disabled = busy || !tabs.some((t) => t.name === SETTINGS_TAB);
    b('load').textContent = ask === 'load' ? 'Click again to load' : 'Load settings from Notepad';
    if (hasFsh) b('fsh').textContent = ask === 'fsh' ? 'Click again to replace the backup' : 'Back up FSH settings';
  }

  const say = (text, bad) => { const el = pad.querySelector('.fsbPadMsg'); el.textContent = text; el.classList.toggle('bad', !!bad); };
  const dirty = () => joinTabs(tabs) !== saved;
  const button = (act, label, off) => '<button type="button" data-act="' + act + '"' + (off ? ' disabled' : '') + '>' + label + '</button>';

  // the game's box follows every change; returns the length of everything
  function sync() {
    box.value = joinTabs(tabs);
    const n = box.value.length;
    const count = pad.querySelector('.fsbPadCount');
    if (count) {
      count.textContent = (dirty() ? 'Not saved · ' : '') + n.toLocaleString('en-US') + ' / ' + MAX.toLocaleString('en-US');
      count.classList.toggle('bad', n > MAX);
    }
    return n;
  }
  function drawBar() {
    drawExtra();
    const bar = pad.querySelector('.fsbPadBar');
    const settings = tabs[at].name === SETTINGS_TAB;
    const fsh = tabs[at].name === FSH_TAB;
    bar.innerHTML = naming
      ? '<input type="text" maxlength="' + NAME_MAX + '" placeholder="Name of the tab">' + button('nameOk', naming === 'new' ? 'Add tab' : 'Rename') + button('nameNo', 'Cancel')
      : button('rename', 'Rename', settings || fsh) + button('delete', ask === 'delete' ? 'Click again to delete' : 'Delete tab', at === 0) +
        (fsh ? '<span>To restore, copy this text into the Helper\'s <a href="' + esc(withFst('index.php?cmd=notepad&blank=1&subcmd=savesettings')) + '">Export or Load Settings</a> page.</span>' : '') +
        (settings || fsh ? '' : '<label class="fsbPadFmt" title="Bold, italic, underline, colours, lists and clickable links">' + toggleHtml('data-fmt', isFormatted(tabs[at].text)) + 'Formatted</label>') +
        '<span class="fsbPadCount"></span>';
    const name = bar.querySelector('input[type=text]');
    if (name) {
      name.value = naming === 'rename' ? tabs[at].name : '';
      name.focus();
      // the game listens for keys on the whole page
      name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); act('nameOk'); } else if (e.key === 'Escape') act('nameNo'); });
    }
    sync();
  }
  function draw() {
    pad.querySelector('.fsbPadTabs').innerHTML = tabs.map((t, i) =>
      '<button type="button" role="tab"' + (i ? ' draggable="true" title="Drag to move"' : '') + ' aria-selected="' + (i === at) + '" class="' + (i === at ? 'on' : '') + '" data-tab="' + i + '">' + esc(t.name) + '</button>').join('') +
      '<button type="button" data-act="add" title="New tab">+</button>';
    const formatted = !fixedTab() && isFormatted(tabs[at].text);
    area.value = formatted ? '' : tabs[at].text;
    area.readOnly = fixedTab();
    area.style.display = formatted ? 'none' : '';
    rich.el.style.display = formatted ? '' : 'none';
    if (formatted) rich.set(richBody(tabs[at].text));
    remember('notepadTab', tabs[at].name);
    drawBar();
  }
  // puts a text in its tab and saves it with everything else
  function keepTab(name, text, done, notDone) {
    const i = tabs.findIndex((t) => t.name === name);
    const next = tabs.slice();
    if (i === -1) next.push({ name, text }); else next[i] = { name, text };
    const n = joinTabs(next).length;
    if (n > MAX) { drawBar(); extraSay('Not saved: the notepad would be ' + n.toLocaleString('en-US') + ' characters, over the game\'s ' + MAX.toLocaleString('en-US') + '.', true); return; }
    tabs.splice(0, tabs.length, ...next);
    at = tabs.findIndex((t) => t.name === name);
    draw();
    extraSay('Saving...');
    pending = [done, notDone];
    document.getElementById('notepad_saveChanges').click();
  }
  async function storeSettings() {
    busy = true; drawExtra(); extraSay('Reading your settings...');
    const out = await buildSettingsFile().catch(() => null);
    busy = false;
    if (!out) { drawExtra(); extraSay('Your settings could not be read.', true); return; }
    keepTab(SETTINGS_TAB, JSON.stringify(out.file),
      out.failed ? 'Saved without your combat sets, which could not be read.' : 'Your settings are saved to the Notepad.', 'The game did not save your settings.');
  }
  function loadStored() {
    const tab = tabs.find((t) => t.name === SETTINGS_TAB);
    const read = readSettingsFile(tab ? tab.text : '');
    if (read.error) { extraSay(read.error, true); return; }
    const came = applySettingsFile(read.file);
    extraSay('Settings loaded' + (came ? ', with ' + came : '') + '. Reload the page to see all of it.');
  }

  function act(name) {
    const second = ask === name;
    ask = '';
    say('');
    extraSay('');
    if (name === 'add' || name === 'rename') naming = name === 'add' ? 'new' : 'rename';
    else if (name === 'nameNo') naming = '';
    else if (name === 'nameOk') {
      const self = naming === 'rename' ? tabs[at] : null;
      const got = freeName(tabs, pad.querySelector('.fsbPadBar input').value || '', self);
      if (!got) { say('Type a name for the tab.', true); return; }
      if (self) self.name = got; else { tabs.push({ name: got, text: '' }); at = tabs.length - 1; }
      naming = '';
      draw();
      if (!self) area.focus();
      return;
    } else if (name === 'format') {
      const text = tabs[at].text;
      if (!isFormatted(text)) tabs[at].text = toRich(text);
      // switching off drops the formatting: asked twice when there is any
      else if (hasMarks(text) && !second) { ask = 'format'; drawBar(); say('Switching it off removes the formatting of this tab. Click the switch again to do it.'); return; }
      else tabs[at].text = toPlain(text);
      draw();
      return;
    } else if (name === 'store') { storeSettings(); return; } else if (name === 'load') {
      if (!second) ask = 'load'; else { drawBar(); loadStored(); return; }
    } else if (name === 'fsh') {
      // an older backup is not replaced by one click: a new browser would have the Helper's defaults
      if (!second && tabs.some((t) => t.name === FSH_TAB)) ask = 'fsh'; else { keepTab(FSH_TAB, fshSettingsText(localStorage), 'The Helper\'s settings are backed up and the notepad saved.', 'The game did not save the backup.'); return; }
    } else if (name === 'delete' && at > 0) {
      if (!second) ask = 'delete';
      else {
        const gone = tabs.splice(at, 1)[0].name;
        at -= 1;
        draw();
        say('"' + gone + '" is deleted when you press Save Changes. Reload the page to get it back.');
        return;
      }
    }
    drawBar();
  }

  pad.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab !== undefined) { at = +b.dataset.tab; ask = ''; naming = ''; say(''); draw(); } else if (b.dataset.act) act(b.dataset.act); // the editor's own buttons are its business
  });
  // dragging a tab onto another one gives it that place; the first one stays where it is, it is the main one
  let drag = 0;
  const strip = pad.querySelector('.fsbPadTabs');
  const target = (e) => { const b = e.target.closest && e.target.closest('[data-tab]'); return b && drag && +b.dataset.tab > 0 && +b.dataset.tab !== drag ? b : null; };
  const unmark = () => strip.querySelectorAll('.over').forEach((b) => b.classList.remove('over'));
  strip.addEventListener('dragstart', (e) => {
    const b = e.target.closest('[data-tab]');
    drag = b ? +b.dataset.tab : 0;
    if (drag) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', tabs[drag].name); }
  });
  strip.addEventListener('dragover', (e) => { const b = target(e); if (!b) return; e.preventDefault(); if (!b.classList.contains('over')) { unmark(); b.classList.add('over'); } });
  strip.addEventListener('dragleave', (e) => { const b = e.target.closest && e.target.closest('.over'); if (b && !b.contains(e.relatedTarget)) b.classList.remove('over'); });
  strip.addEventListener('drop', (e) => {
    const b = target(e);
    if (!b) return;
    e.preventDefault();
    const open = tabs[at];
    tabs.splice(+b.dataset.tab, 0, tabs.splice(drag, 1)[0]);
    at = tabs.indexOf(open);
    drag = 0;
    ask = '';
    naming = '';
    draw();
    say('Press Save Changes to keep the new order.');
  });
  strip.addEventListener('dragend', () => { drag = 0; unmark(); });
  pad.addEventListener('change', (e) => { if (e.target.dataset.fmt !== undefined) act('format'); });
  extra.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) act(b.dataset.act); });
  area.addEventListener('keydown', (e) => e.stopPropagation());
  area.addEventListener('input', () => { tabs[at].text = area.value; sync(); });

  // the game's own save: what it sent is now what is kept
  let sent = null;
  $(document).on('ajaxSend', (e, xhr, o) => { if (/(^|&)subcmd=update(&|$)/.test(String(o.data)) && /(^|&)cmd=notepad(&|$)/.test(String(o.data))) sent = { xhr, text: joinTabs(tabs) }; });
  $(document).on('ajaxSuccess', (e, xhr, o, data) => {
    if (!sent || xhr !== sent.xhr) return;
    if (data && data.response && data.response.response === 0) saved = sent.text;
    sent = null;
    sync();
    if (pending) extraSay(dirty() ? pending[1] : pending[0], dirty());
    pending = null;
  });
  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  draw();
}
