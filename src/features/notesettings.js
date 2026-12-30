import { withFst } from '../core/game.js';
import { joinTabs, parseTabs } from '../core/notetabs.js';
import { $ } from '../core/util.js';
import { buildSettingsFile, readSettingsFile } from './settingsfile.js';

// ---------------------------------------------------------------- the settings kept in the game's Notepad, to take to another browser
// They have a tab of their own (core/notetabs); the rest of the notepad is sent back as it was read.
export const SETTINGS_TAB = 'FST settings';
const MAX = 50000; // the game refuses a longer note

// read from the game each time: without its box nothing is written, so a page that did not load can never empty the notepad
async function readNotepad() {
  const res = await fetch(withFst('index.php?cmd=notepad'), { credentials: 'same-origin' });
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const box = doc.getElementById('notepad_notes');
  const fst = doc.querySelector('#notepad_form [name=fst]');
  if (!res.ok || !box || !fst) throw new Error('the Notepad could not be read');
  return { tabs: parseTabs(box.value), fst: fst.value };
}

// -> { failed }: failed when the combat sets could not be read and are not in what was saved
export async function saveToNotepad() {
  const out = await buildSettingsFile();
  const pad = await readNotepad();
  const tab = { name: SETTINGS_TAB, text: JSON.stringify(out.file) };
  const i = pad.tabs.findIndex((t) => t.name === SETTINGS_TAB);
  if (i === -1) pad.tabs.push(tab); else pad.tabs[i] = tab;
  const notes = joinTabs(pad.tabs);
  if (notes.length > MAX) throw new Error('with the settings the notepad would be ' + notes.length.toLocaleString('en-US') + ' characters, over the game\'s ' + MAX.toLocaleString('en-US'));
  const got = await $.ajax({ url: 'index.php', type: 'post', dataType: 'json', data: { cmd: 'notepad', subcmd: 'update', ajax: 1, fst: pad.fst, notes } });
  if (!got || !got.response || got.response.response !== 0) throw new Error((got && got.response && got.response.msg) || 'the game did not save the Notepad');
  return { failed: out.failed };
}

// -> the settings file kept in the Notepad
export async function readFromNotepad() {
  const tab = (await readNotepad()).tabs.find((t) => t.name === SETTINGS_TAB);
  if (!tab) throw new Error('there are no settings saved in your Notepad yet');
  const read = readSettingsFile(tab.text);
  if (read.error) throw new Error(read.error);
  return read.file;
}
