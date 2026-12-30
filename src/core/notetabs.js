// ---------------------------------------------------------------- the tabs of the Notepad, all kept in the game's one text
// Each tab after its header line, "=== [tab] Name ===". The first one goes without a header while it is named "Main", so a
// notepad without tabs is left exactly as it was, and what was written before the first header is that tab.

// the first tab is the main one: it keeps its place when renamed, and it cannot be deleted
export const FIRST_TAB = 'Main';
export const NAME_MAX = 40;
const HEADER = /^=== \[tab\] (.+) ===$/;

export function parseTabs(text) {
  const tabs = [];
  let tab = { name: FIRST_TAB, lines: [] };
  let headed = false;
  String(text).replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
    const m = HEADER.exec(line);
    if (!m) { tab.lines.push(line); return; }
    if (headed || tab.lines.length) tabs.push(tab);
    tab = { name: m[1], lines: [] };
    headed = true;
  });
  tabs.push(tab);
  return tabs.map((t) => ({ name: t.name, text: t.lines.join('\n') }));
}

export function joinTabs(tabs) {
  return tabs.map((t, i) => {
    const bare = i === 0 && t.name === FIRST_TAB && (t.text !== '' || tabs.length === 1);
    if (bare) return t.text;
    return '=== [tab] ' + t.name + ' ===' + (t.text === '' ? '' : '\n' + t.text);
  }).join('\n');
}

// the name as it can be kept: one line, not too long, not the same as another tab's ('' when nothing is left of it)
export function freeName(tabs, typed, self) {
  const name = String(typed).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
  if (!name) return '';
  const taken = (n) => tabs.some((t) => t !== self && t.name.toLowerCase() === n.toLowerCase());
  let out = name;
  for (let n = 2; taken(out); n++) out = name + ' ' + n;
  return out;
}
