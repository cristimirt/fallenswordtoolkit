// Collects every piece of gear from the official guide, for the Loadout Builder, with all that each item's page says (where it is
// got from among it), and then, from the page of each recipe that makes gear, its name and where the recipe is got. Run it in the console of a tab on
// https://guide.fallensword.com (it asks for the same pages as someone browsing, one at a time with a pause between them).
//
// What it has read is kept in the browser (IndexedDB "fsbGearCollect"), so it can be stopped (gearCollect.stop()), or the page
// closed, and started again: it goes on where it was. gearCollect.status() says how far it is. gearCollect.result() puts the
// data together. It stops by itself when the guide asks for a browser check or keeps failing; it does not try to get past that.
(() => {
  if (window.gearCollect && window.gearCollect.running()) return;
  const PAUSE = 350;
  const SLOTS = ['Helmet', 'Armor', 'Gloves', 'Boots', 'Weapon', 'Shield', 'Ring', 'Amulet', 'Rune'];

  // the pause is timed in a worker: the timers of a tab that is not in front are slowed down to one a minute
  let worker = null;
  const waiting = new Map();
  let nextWait = 0;
  try {
    worker = new Worker(URL.createObjectURL(new Blob(['onmessage = (e) => setTimeout(() => postMessage(e.data[0]), e.data[1]);'], { type: 'text/javascript' })));
    worker.onmessage = (e) => { const r = waiting.get(e.data); waiting.delete(e.data); if (r) r(); };
  } catch (e) { worker = null; }
  const sleep = (ms) => new Promise((r) => {
    if (!worker) { setTimeout(r, ms); return; }
    nextWait += 1;
    waiting.set(nextWait, r);
    worker.postMessage([nextWait, ms]);
  });

  const open = () => new Promise((resolve, reject) => {
    const q = indexedDB.open('fsbGearCollect', 2);
    // 'others': the recipes
    q.onupgradeneeded = () => { ['lists', 'items', 'sets', 'others'].forEach((s) => { if (!q.result.objectStoreNames.contains(s)) q.result.createObjectStore(s); }); };
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
  const done = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  const store = (db, name, mode) => db.transaction(name, mode || 'readonly').objectStore(name);

  const state = { running: false, stopped: false, phase: '', at: 0, of: 0, requests: 0, error: '', problems: [], started: 0 };

  async function page(url) {
    for (let fails = 0; ;) {
      let res = null;
      let html = '';
      try { res = await fetch(url, { credentials: 'same-origin' }); html = await res.text(); } catch (e) { res = null; }
      state.requests += 1;
      if (res && (res.status === 403 || /<title>\s*Just a moment/i.test(html))) throw new Error('the guide asks for a browser check (' + res.status + ')');
      if (res && res.ok) return new DOMParser().parseFromString(html, 'text/html');
      fails += 1;
      if (fails >= 6) throw new Error('the guide keeps failing: ' + (res ? res.status : 'no answer') + ' on ' + url);
      await sleep(5000 * fails);
    }
  }

  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const num = (s) => { const n = Number(String(s).replace(/[,%+]/g, '').trim()); return Number.isFinite(n) ? n : 0; };

  function parseList(doc) {
    return Array.from(doc.querySelectorAll('tr')).filter((r) => r.cells.length === 9 && r.querySelector('a[href*="item_id="]')).map((r) => ({
      id: Number(/item_id=(\d+)/.exec(r.querySelector('a[href*="item_id="]').getAttribute('href'))[1]),
      name: text(r.cells[0]),
    }));
  }
  const lastIndex = (doc) => {
    const a = Array.from(doc.querySelectorAll('a')).find((x) => text(x) === 'Last');
    const m = a && /[?&]index=(\d+)/.exec(a.getAttribute('href'));
    return m ? Number(m[1]) : 0;
  };

  // All an item's page says: [[heading, [row, ...]], ...]; the first heading is the title. A row is its cells' texts, or
  // { c: texts, a: [[kind, id, text], ...] } when it links somewhere (kind: item, creature, quest, shop, set...).
  // Rows that only say there is nothing ("[none]", "[not dropped]", "None") are left out.
  const NOTHING = /^(\[none\]|\[not [^\]]*\]|none)$/i;
  function pageInfo(doc) {
    const info = [];
    let section = null;
    Array.from(doc.querySelectorAll('tr')).forEach((tr) => {
      if (tr.querySelector('table')) return;
      const head = tr.querySelector('td.tHeader');
      if (head) { section = [text(head), []]; info.push(section); return; }
      if (!section) return;
      const cells = Array.from(tr.cells).map(text).filter(Boolean);
      if (!cells.length || (cells.length === 1 && NOTHING.test(cells[0]))) return;
      const links = Array.from(tr.querySelectorAll('a')).map((a) => {
        const m = /[?&](?:search_)?([a-z]+)_id=(\d+)/.exec(a.getAttribute('href') || '');
        return m ? [m[1], Number(m[2]), text(a)] : null;
      }).filter(Boolean);
      section[1].push(links.length ? { c: cells, a: links } : cells);
    });
    return info;
  }
  // the items a page's section links to
  const linked = (info, heading) => info.filter((x) => x[0] === heading)
    .flatMap((x) => x[1].flatMap((r) => (r.a || []).filter((a) => a[0] === 'item').map((a) => a[1])));
  // what is kept of a recipe's page: its name (the first heading) and where it is got
  const SOURCES = ['Dropped By', 'Quest Reward', 'Sold At', 'Found In Crates', 'Extra Info'];
  const sourcesOnly = (info) => info.filter((x, i) => i === 0 || SOURCES.includes(x[0]));

  // an item's page: rows under headings (td.tHeader), the values in the cell after each bold label
  function parseItem(doc) {
    const sections = {};
    let title = '';
    let current = '';
    let setId = 0;
    let setName = '';
    Array.from(doc.querySelectorAll('tr')).forEach((tr) => {
      if (tr.querySelector('table')) return;
      const head = tr.querySelector('td.tHeader');
      if (head) {
        current = text(head);
        if (!title && /\(.+\)/.test(current)) title = current;
        sections[current] = sections[current] || {};
        return;
      }
      if (!current) return;
      // 'Crafting': a row per stat, "label | least | - | most". The most is what a perfect craft adds.
      if (current === 'Crafting') {
        const label = text(tr.cells[0]).replace(/:$/, '');
        if (tr.cells.length >= 4 && label) sections[current][label] = text(tr.cells[3]);
        return;
      }
      if (current === 'Set Bonuses') {
        const a = tr.querySelector('a[href*="set_id="]');
        if (a) { setId = Number(/set_id=(\d+)/.exec(a.getAttribute('href'))[1]); setName = text(a); }
      }
      tr.querySelectorAll('b').forEach((b) => {
        const cell = b.closest('td');
        const value = cell && cell.nextElementSibling;
        const label = text(b).replace(/:$/, '');
        if (value && label && /:$/.test(text(b))) sections[current][label] = text(value);
      });
    });
    // the quality is the last bracket: a name may have its own ("Doth Blade (Left)"), and so may the quality ("(Non-Repairable)")
    const m = /^(.*?)\s*\(((?:Common|Rare|Unique|Legendary|Super Elite|Crystalline|Epic)(?:\s*\([^()]*\))?)\)$/.exec(title.replace(/\s*\[AH\]\s*$/, ''));
    const s = sections.Statistics;
    if (!m || !s || !s.Type) return null;
    const stats = (o) => [num(o.Attack), num(o.Defense), num(o.Armor), num(o.Damage), num(o.HP), num(o.Stamina), num(o['Stamina Gain']), num(o['XP Gain']), num(o['Gold Gain'])];
    const enh = (o) => Object.keys(o || {}).map((k) => [k, num(o[k])]);
    return {
      item: { n: m[1], q: m[2], t: s.Type, l: num(s.Level), s: stats(s), e: enh(sections.Enhancements), set: setId, c: sections.Crafting ? stats(sections.Crafting) : 0, info: pageInfo(doc) }, // c: 0 when it cannot be crafted
      set: setId ? { n: setName, s: stats(sections['Set Bonuses'] || {}), e: enh(sections['Set Enhancements']) } : null,
    };
  }

  async function run() {
    const db = await open();
    const search = await page('index.php?cmd=items');
    const types = Array.from(search.querySelector('select[name="search_type"]').options)
      .map((o) => [Number(o.value), text(o)]).filter((o) => SLOTS.includes(o[1]));
    if (types.length !== SLOTS.length) throw new Error('the guide has other item types than expected');

    state.phase = 'lists';
    const ids = new Map();
    for (const [value, slot] of types) {
      let last = 0;
      for (let i = 0; i <= last; i += 1) {
        if (state.stopped) return;
        const key = slot + ':' + i;
        let kept = await done(store(db, 'lists').get(key));
        if (!kept) {
          const doc = await page('index.php?cmd=items&search_type=' + value + '&sort_by=1&index=' + i);
          kept = { rows: parseList(doc), last: lastIndex(doc) };
          if (!kept.rows.length) throw new Error('no items on list page ' + key);
          await done(store(db, 'lists', 'readwrite').put(kept, key));
          await sleep(PAUSE);
        }
        last = Math.max(last, kept.last);
        kept.rows.forEach((r) => ids.set(r.id, slot));
        state.at = ids.size;
      }
    }

    state.phase = 'items';
    // an item kept without all of its page (read by an earlier version) is read again
    const keys = await done(store(db, 'items').getAllKeys());
    const values = await done(store(db, 'items').getAll());
    const have = new Set(keys.filter((k, i) => values[i].info !== undefined));
    const todo = Array.from(ids.keys()).filter((id) => !have.has(id));
    state.of = ids.size;
    state.at = ids.size - todo.length;
    let bad = 0;
    for (const id of todo) {
      if (state.stopped) return;
      const parsed = parseItem(await page('index.php?cmd=items&subcmd=view&item_id=' + id));
      if (parsed && parsed.item.t === ids.get(id)) {
        if (parsed.set) await done(store(db, 'sets', 'readwrite').put(parsed.set, parsed.item.set));
        await done(store(db, 'items', 'readwrite').put(parsed.item, id));
        bad = 0;
      } else {
        state.problems.push(id);
        bad += 1;
        if (bad >= 10) throw new Error('ten item pages in a row could not be read');
      }
      state.at += 1;
      await sleep(PAUSE);
    }

    // the recipes that make gear
    state.phase = 'recipes';
    const recipes = Array.from(new Set((await done(store(db, 'items').getAll())).flatMap((it) => linked(it.info || [], 'Created by Recipe'))));
    state.of = recipes.length;
    bad = 0;
    for (let i = 0; i < recipes.length; i += 1) {
      if (state.stopped) return;
      state.at = i;
      const id = recipes[i];
      if (await done(store(db, 'others').get(id))) continue;
      const info = pageInfo(await page('index.php?cmd=items&subcmd=view&item_id=' + id));
      if (info.some((x) => x[0] === 'Statistics')) {
        await done(store(db, 'others', 'readwrite').put({ info: sourcesOnly(info) }, id));
        bad = 0;
      } else {
        state.problems.push(id);
        bad += 1;
        if (bad >= 10) throw new Error('ten recipe pages in a row could not be read');
      }
      await sleep(PAUSE);
    }
    state.at = recipes.length;
    state.phase = 'done';
  }

  async function result() {
    const db = await open();
    const read = async (name) => {
      const [keys, values] = await Promise.all([done(store(db, name).getAllKeys()), done(store(db, name).getAll())]);
      return keys.map((k, i) => [k, values[i]]);
    };
    return { items: await read('items'), sets: await read('sets'), others: await read('others') };
  }

  window.gearCollect = {
    parseItem,
    pageInfo,
    page,
    result,
    running: () => state.running,
    status: () => Object.assign({}, state, { problems: state.problems.length, minutes: state.started ? Math.round((Date.now() - state.started) / 60000) : 0 }),
    problems: () => state.problems.slice(),
    stop: () => { state.stopped = true; },
    start: () => {
      if (state.running) return;
      Object.assign(state, { running: true, stopped: false, error: '', started: Date.now(), requests: 0, problems: [] });
      run().catch((e) => { state.error = String((e && e.message) || e); }).then(() => { state.running = false; });
    },
    usesWorker: () => !!worker,
  };
})();
