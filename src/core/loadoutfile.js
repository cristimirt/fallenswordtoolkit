// ---------------------------------------------------------------- saved loadouts as a file
// The text the Loadout Builder exports and imports: { type: 'fst-loadouts', v: 1, loadouts: [{ name, items: [item id or 0, one for
// each slot], free: [slots left free on purpose], date }] }. An imported text comes from anyone: only what is checked here is kept.
export const FILE_TYPE = 'fst-loadouts';
export const NAME_MAX = 40;
export const FILE_MAX = 500000; // characters
const COUNT_MAX = 500;
const SLOT_COUNT = 9;

export const writeLoadouts = (list) => JSON.stringify({ type: FILE_TYPE, v: 1, loadouts: list.map(({ name, items, free, date }) => ({ name, items, free: free || [], date: date || '' })) });

// slotOf(id): the slot the item goes in, or undefined for an item that is not in the item data (kept: newer data may have it)
export function readLoadouts(text, slotOf) {
  if (text.length > FILE_MAX) throw new Error('it is too big to be a loadout export');
  let file = null;
  try { file = JSON.parse(text); } catch (e) { throw new Error('it is not a loadout export'); }
  if (!file || file.type !== FILE_TYPE || !Array.isArray(file.loadouts)) throw new Error('it is not a loadout export');
  if (file.v !== 1) throw new Error('it was made by a newer version of the toolkit');
  const isId = (id) => Number.isSafeInteger(id) && id >= 0;
  const good = file.loadouts.slice(0, COUNT_MAX).map((x) => {
    if (!x || typeof x.name !== 'string' || !Array.isArray(x.items) || x.items.length !== SLOT_COUNT || !x.items.every(isId)) return null;
    const items = x.items.map((id, slot) => (id && slotOf(id) !== undefined && slotOf(id) !== slot ? 0 : id));
    const name = x.name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
    if (!name || !items.some(Boolean)) return null;
    const free = Array.isArray(x.free) ? Array.from(new Set(x.free.filter((i) => Number.isInteger(i) && i >= 0 && i < SLOT_COUNT && !items[i]))) : [];
    return { name, items, free, date: typeof x.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : '' };
  });
  const loadouts = good.filter(Boolean);
  if (!loadouts.length) throw new Error('there are no loadouts in it');
  return { loadouts, skipped: file.loadouts.length - loadouts.length };
}

// a name not among `names`, whatever the capitals: "Boss", "Boss (2)", "Boss (3)"...
export function freeName(name, names) {
  const taken = new Set(names.map((x) => String(x).toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n += 1) {
    const tail = ' (' + n + ')';
    const next = name.slice(0, NAME_MAX - tail.length) + tail;
    if (!taken.has(next.toLowerCase())) return next;
  }
}
