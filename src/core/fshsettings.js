// The Fallen Sword Helper's settings, in the text its "Export or Load Settings" page shows and takes back. The Helper keeps each
// one in localStorage as GM_<name>, with the type in front of the value ("S]text", "N]5", "B]true").
const PREFIX = 'GM_';

const plain = (v) => (v.startsWith('S]') ? v.slice(2) : v.startsWith('N]') ? parseInt(v.slice(2), 10) : v.startsWith('B]') ? v.slice(2) === 'true' : v);

// -> the JSON text, or '' when the Helper has nothing stored in this browser
export function fshSettingsText(store) {
  const out = {};
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key.startsWith(PREFIX)) out[key.slice(PREFIX.length)] = plain(store.getItem(key));
  }
  return Object.keys(out).length ? JSON.stringify(out) : '';
}
