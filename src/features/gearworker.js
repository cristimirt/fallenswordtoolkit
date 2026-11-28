// The gear builder's search, run in a worker so that a long search does not freeze the page. The build makes this file into a
// string of its own (see the 'fst:gearworker' plugin in tools/build.mjs), which gearbuilder.js starts the worker from.
import { findBuilds, prepareData, upgrade } from '../core/gearsearch.js';

let raw = null;
let ready = {}; // the items as the search uses them: [false] as in the data, [true] fully upgraded, each made when first needed
self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'data') { raw = m; ready = {}; return; }
    if (m.type !== 'find') return;
    const up = !!m.opts.upgraded;
    if (!ready[up]) ready[up] = prepareData(up ? raw.items.map(upgrade) : raw.items, raw.sets);
    self.postMessage({ id: m.id, result: findBuilds(ready[up], m.opts) });
  } catch (err) {
    self.postMessage({ id: m.id, error: String((err && err.message) || err) });
  }
};
