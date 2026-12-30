import { info } from '../core/info.js';
import { exportData, importData } from '../core/backupdata.js';
import { DEFAULT_SETTINGS, loadSettings, recall, reloadSettings, remember, saveSettings } from '../core/settings.js';
import { applyTheme } from '../core/theme.js';
import { abLocks } from './autobreak.js';
import { exportCombatSets } from './combatsets.js';

// The settings as a file, for Export/Import in the settings window and for the Notepad: the settings, the item locks, the choices
// made in the windows, the combat sets and what core/backupdata lists (not the log, caches or window positions).
const KEEP = ['sidebar', 'pathfinderWaysOnly', 'pathfinderPortals', 'gsMembers', 'gsView', 'gsSize', 'matchAny', 'advOpen', 'sortKey', 'sortDesc', 'sortOrder', 'footprintsOn', 'qbSort'];

// -> { file, failed }: failed when the combat sets, which are read from the game, could not be read (the file is then without them)
export async function buildSettingsFile() {
  const combatSets = await exportCombatSets().catch(() => null);
  const data = {};
  KEEP.forEach((k) => { const x = recall(k); if (x !== null) data[k] = x; });
  const own = { app: 'fallen-sword-toolkit', version: info.version, exported: new Date().toISOString(), settings: loadSettings(), locked: Array.from(abLocks()), data };
  return { file: Object.assign(own, exportData(), combatSets ? { combatSets } : {}), failed: !combatSets };
}

// the text must be JSON of this script: -> { file } or { error }
export function readSettingsFile(text) {
  let o = null;
  try { o = JSON.parse(String(text)); } catch (err) { return { error: 'That is not valid JSON: ' + err.message }; }
  if (!o || typeof o !== 'object' || o.app !== 'fallen-sword-toolkit') return { error: 'This JSON is not from the Fallen Sword Toolkit.' };
  if (!o.settings || typeof o.settings !== 'object' || Array.isArray(o.settings)) return { error: 'This Fallen Sword Toolkit file has no settings in it.' };
  return { file: o };
}

// -> what came in besides the settings, in words ('' when nothing to tell)
export function applySettingsFile(o) {
  saveSettings(Object.assign({}, DEFAULT_SETTINGS, o.settings));
  reloadSettings();
  applyTheme();
  KEEP.forEach((k) => { if (o.data && typeof o.data[k] === 'string') remember(k, o.data[k]); });
  if (Array.isArray(o.locked)) { const all = abLocks(); o.locked.forEach((id) => all.add(String(id))); remember('locked', JSON.stringify(Array.from(all))); }
  return importData(o);
}
