// ---------------------------------------------------------------- "Simulate template" (the wiki's template pages)
// The wiki cannot preview a template that is not saved. On a template's page (or a sandbox copy of one) this adds a panel that
// shows a page using it as it would look with the template's text: what is now in the edit box on the edit page, the saved text
// when only looking at it. The page is read, its calls are filled into that text (core/wikitemplate.js) and the wiki's own parser
// renders the result. Nothing is saved.
import { simulateTemplate } from '../core/wikitemplate.js';

const CSS = `
#fstSim{margin:0 0 10px;padding:8px 10px;border:1px solid var(--fst-c896626, #896626);border-radius:6px;background:var(--fst-cf6ecd2, #f6ecd2);color:var(--fst-c2f2414, #2f2414)}
#fstSim .fstSimBar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#fstSim input{flex:1 1 220px;min-width:160px;padding:3px 6px;border:1px solid var(--fst-c896626, #896626);border-radius:3px}
#fstSim button{padding:3px 10px;border:1px solid var(--fst-ink-2, #4f3717);border-radius:3px;background:var(--fst-ce9d6a8, #e9d6a8);color:var(--fst-ink-2, #4f3717);font-weight:bold;cursor:pointer}
#fstSim button:hover{background:var(--fst-cfff3d0, #fff3d0)}
#fstSim button:disabled{opacity:.5;cursor:default}
#fstSimNote{margin:6px 0 0;font-size:95%}
#fstSimNote.fstSimBad{color:#a4160f;font-weight:bold}
#fstSimOut{margin:8px 0 0;max-height:70vh;overflow:auto;padding:8px;border:1px solid var(--fst-cb99a5a, #b99a5a);border-radius:4px;background:#fff;color:#000;scrollbar-width:thin;scrollbar-color:var(--fst-ca5823f, #a5823f) var(--fst-cefe2bd, #efe2bd)}
#fstSimCats{margin:6px 0 0;font-size:90%}`;

async function api(params) {
  const r = await fetch('/api.php', { method: 'POST', body: new URLSearchParams({ format: 'json', formatversion: '2', ...params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.info || j.error.code);
  return j;
}

// The template page being edited or looked at -> { title, source(), before, editing }, or null on any other page.
async function templatePage() {
  const isTemplate = document.body.classList.contains('ns-10');
  const box = document.getElementById('wpTextbox1');
  const form = document.getElementById('editform');
  if (box && form) {
    const title = (new URL(form.action, location.href).searchParams.get('title') || '').replace(/_/g, ' ');
    return title && (isTemplate || box.value.includes('{{{')) ? { title, source: () => box.value, before: form, editing: true } : null;
  }
  // looking at it: a template, or a user's subpage that is a sandbox copy of one
  const content = document.getElementById('mw-content-text');
  const heading = document.getElementById('firstHeading');
  if (!content || !heading || !document.body.classList.contains('action-view')) return null;
  const title = heading.textContent.trim();
  if (!(isTemplate || (document.body.classList.contains('ns-2') && title.includes('/')))) return null;
  const query = new URLSearchParams(location.search);
  const old = !query.has('diff') && query.get('oldid'); // an older version is simulated with its own text
  let found;
  try {
    found = (await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', ...(old ? { revids: old } : { titles: title }) })).query.pages?.[0];
  } catch (e) { return null; }
  const text = found?.revisions?.[0].slots.main.content;
  if (text === undefined || !(isTemplate || text.includes('{{{'))) return null;
  return { title: found.title, source: () => text, before: content, editing: false };
}

export async function initWikiSim() {
  const here = await templatePage();
  if (!here) return;
  const { title, source, before, editing } = here;
  const isTemplate = document.body.classList.contains('ns-10');
  // a sandbox copy (User:Name/Component) stands for the template named like its last part
  const name = isTemplate ? title.slice(title.indexOf(':') + 1) : title.slice(Math.max(title.lastIndexOf('/'), title.indexOf(':')) + 1);

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const panel = document.createElement('div');
  panel.id = 'fstSim';
  panel.innerHTML = '<div class="fstSimBar"><b>Simulate on:</b><input type="text" id="fstSimPage" placeholder="A page that uses this template">' +
    '<button type="button" id="fstSimPrev">&lsaquo; Previous</button><button type="button" id="fstSimNext">Next &rsaquo;</button>' +
    '<button type="button" id="fstSimRun">Simulate template</button><button type="button" id="fstSimHide" hidden>Hide</button></div>' +
    '<div id="fstSimNote"></div><div id="fstSimOut" hidden></div><div id="fstSimCats"></div>';
  before.parentNode.insertBefore(panel, before);
  const el = (id) => panel.querySelector('#' + id);
  const input = el('fstSimPage');
  const note = (text, bad) => { el('fstSimNote').textContent = text; el('fstSimNote').classList.toggle('fstSimBad', !!bad); };

  // the pages that use the template, and the other names it is called by (its redirects)
  let pages = [];
  const names = [name, title];
  const ready = (async () => {
    const template = 'Template:' + name;
    const [used, redirects] = await Promise.all([
      api({ action: 'query', list: 'embeddedin', eititle: template, einamespace: '0', eilimit: 'max' }),
      api({ action: 'query', list: 'backlinks', bltitle: template, blfilterredir: 'redirects', bllimit: 'max' }),
    ]);
    pages = used.query.embeddedin.map((p) => p.title);
    redirects.query.backlinks.forEach((p) => names.push(p.title));
    if (!input.value && pages.length) input.value = pages[0];
    note(pages.length ? pages.length + (used.continue ? '+' : '') + ' pages use ' + template + '. Nothing is saved by simulating.' : 'No page uses ' + template + ' yet: type one.');
  })().catch((e) => note('Could not list the pages that use the template: ' + e.message, true));

  let turn = 0; // only the answer to the last click is shown
  async function run() {
    const mine = ++turn;
    await ready;
    const page = input.value.trim();
    if (!page) { note('Type the name of a page that uses the template.', true); return; }
    note('Simulating on ' + page + '…');
    try {
      const read = await api({ action: 'query', titles: page, redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main' });
      const found = read.query.pages[0];
      if (mine !== turn) return;
      if (!found.revisions) { note('There is no page named ' + page + '.', true); return; }
      const sim = simulateTemplate(found.revisions[0].slots.main.content, names, source());
      if (!sim.calls) { note(found.title + ' does not use {{' + name + '}}.', true); return; }
      const parsed = (await api({ action: 'parse', title: found.title, text: sim.text, contentmodel: 'wikitext', prop: 'text|categories', disableeditsection: '1', disablelimitreport: '1' })).parse;
      if (mine !== turn) return;
      const out = el('fstSimOut');
      out.innerHTML = parsed.text;
      if (editing) out.querySelectorAll('a[href]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; }); // keep the edit box open
      out.hidden = false;
      el('fstSimHide').hidden = false;
      el('fstSimCats').textContent = 'Categories: ' + (parsed.categories.map((c) => c.category.replace(/_/g, ' ')).join(', ') || 'none');
      note('Simulated ' + found.title + (editing ? ' with the text now in the edit box (not saved).' : ' with the text of this page.'));
    } catch (e) {
      if (mine === turn) note('Could not simulate: ' + e.message, true);
    }
  }
  async function step(by) {
    await ready;
    if (!pages.length) return;
    const at = pages.indexOf(input.value.trim());
    input.value = pages[at < 0 ? 0 : (at + by + pages.length) % pages.length];
    run();
  }
  el('fstSimRun').addEventListener('click', run);
  el('fstSimPrev').addEventListener('click', () => step(-1));
  el('fstSimNext').addEventListener('click', () => step(1));
  el('fstSimHide').addEventListener('click', () => {
    turn++;
    el('fstSimOut').hidden = true;
    el('fstSimHide').hidden = true;
    el('fstSimCats').textContent = '';
    note('');
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
}
