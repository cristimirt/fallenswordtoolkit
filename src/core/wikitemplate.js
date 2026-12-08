// What the wiki does when a page uses a template, done here so that a template that is not saved yet can be tried on a real page:
// every {{{parameter}}} of the template's text is filled with what the page's call passes, and the call is replaced by the result.
// Parser functions, other templates and the rest of the wikitext are left for the wiki's own parser (see features/wikisim.js).

// ---------------------------------------------------------------- braces and brackets
// Wikitext -> a list of strings and nodes { type: 'tpl' | 'arg' | 'link', parts: [list, ...] } (parts are what '|' separates).
// Runs of braces are matched the way the wiki's preprocessor does it: three make a parameter, two a template, one is text.
export function readWikitext(text) {
  const root = { parts: [[]] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const add = (x) => {
    const part = top().parts[top().parts.length - 1];
    if (typeof x === 'string' && typeof part[part.length - 1] === 'string') part[part.length - 1] += x;
    else if (x !== '') part.push(x);
  };
  const run = (i, ch) => { let n = 1; while (text[i + n] === ch) n++; return n; };
  // a group that is never closed is plain text: its content goes back where it started
  const unwind = () => {
    const f = stack.pop();
    add(f.ch.repeat(f.count));
    f.parts.forEach((part, k) => { if (k) add('|'); part.forEach(add); });
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    // comments are dropped; what is inside nowiki and pre is not read
    if (ch === '<') {
      if (text.startsWith('<!--', i)) { const end = text.indexOf('-->', i + 4); i = end < 0 ? text.length : end + 3; continue; }
      const m = /^<(nowiki|pre)\b[^>]*?(\/?)>/i.exec(text.slice(i, i + 200));
      if (m) {
        let end = i + m[0].length;
        if (!m[2]) { const c = new RegExp('</' + m[1] + '\\s*>', 'ig'); c.lastIndex = end; const found = c.exec(text); if (found) end = c.lastIndex; }
        add(text.slice(i, end)); i = end; continue;
      }
    }
    if (ch === '{' || ch === '[') {
      const n = run(i, ch);
      if (n >= 2) stack.push({ ch, count: n, parts: [[]] }); else add(ch);
      i += n; continue;
    }
    if ((ch === '}' || ch === ']') && stack.length > 1 && top().ch === (ch === '}' ? '{' : '[')) {
      const f = top();
      const n = Math.min(run(i, ch), f.count);
      const used = ch === '}' ? (n >= 3 ? 3 : n) : (n >= 2 ? 2 : n);
      if (used < 2) { add(ch); i += 1; continue; }
      stack.pop();
      let node = { type: ch === ']' ? 'link' : used === 3 ? 'arg' : 'tpl', parts: f.parts };
      const left = f.count - used;
      i += used;
      // braces that are left over open the group around this one ({{{{{x}}}}} is a template named by a parameter)
      if (left >= 2) stack.push({ ch: f.ch, count: left, parts: [[node]] });
      else { if (left) add(f.ch); add(node); }
      continue;
    }
    if (ch === '|' && stack.length > 1) { top().parts.push([]); i++; continue; }
    add(ch); i++;
  }
  while (stack.length > 1) unwind();
  return root.parts[0];
}

const OPEN = { tpl: '{{', arg: '{{{', link: '[[' };
const CLOSE = { tpl: '}}', arg: '}}}', link: ']]' };
export const writeWikitext = (list) => list.map((x) => (typeof x === 'string' ? x : OPEN[x.type] + x.parts.map(writeWikitext).join('|') + CLOSE[x.type])).join('');

// ---------------------------------------------------------------- the template's text
// a line with nothing but comments leaves no empty line behind (the wiki takes the whole line out)
const stripComments = (s) => s.replace(/\n[ \t]*(?:<!--(?:(?!-->)[\s\S])*-->[ \t]*)+(?=\n)/g, '').replace(/<!--[\s\S]*?(-->|$)/g, '');

// What a page that uses the template gets of it: only the <onlyinclude> parts if there are any, else everything but <noinclude>.
export function includedText(source) {
  const text = stripComments(source);
  const only = [...text.matchAll(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/gi)].map((m) => m[1]);
  const body = only.length ? only.join('') : text.replace(/<noinclude>[\s\S]*?(<\/noinclude>|$)/gi, '');
  return body.replace(/<\/?includeonly>/gi, '');
}

function fill(list, params) {
  return list.map((x) => {
    if (typeof x === 'string') return x;
    if (x.type === 'arg') {
      const name = fill(x.parts[0], params).trim();
      if (params.has(name)) return params.get(name);
      return x.parts.length > 1 ? fill(x.parts[1], params) : '{{{' + name + '}}}';
    }
    return OPEN[x.type] + x.parts.map((p) => fill(p, params)).join('|') + CLOSE[x.type];
  }).join('');
}

// ---------------------------------------------------------------- the page's calls
export function templateName(name) {
  const s = String(name).replace(/_/g, ' ').replace(/\s+/g, ' ').trim().replace(/^Template ?: ?/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// the parameters of one call: named ones are trimmed, the others are numbered and kept as they are
function paramsOf(node) {
  const params = new Map();
  let number = 0;
  for (const part of node.parts.slice(1)) {
    let eq = -1;
    let at = 0;
    for (; at < part.length; at++) if (typeof part[at] === 'string' && (eq = part[at].indexOf('=')) >= 0) break;
    if (eq < 0) { params.set(String(++number), writeWikitext(part)); continue; }
    const name = writeWikitext(part.slice(0, at)) + part[at].slice(0, eq);
    const value = part[at].slice(eq + 1) + writeWikitext(part.slice(at + 1));
    params.set(name.trim(), value.trim());
  }
  return params;
}

// Every call of one of `names` in pageText is replaced by the filled template -> { text, calls }.
export function simulateTemplate(pageText, names, source) {
  const wanted = new Set(names.map(templateName));
  const body = readWikitext(includedText(source));
  let calls = 0;
  const walk = (list) => list.map((x) => {
    if (typeof x === 'string') return x;
    if (x.type === 'tpl' && wanted.has(templateName(writeWikitext(x.parts[0])))) {
      calls++;
      const out = fill(body, paramsOf(x));
      return /^(\{\||[:;#*])/.test(out) ? '\n' + out : out; // as the wiki does: tables and lists start on their own line
    }
    return OPEN[x.type] + x.parts.map(walk).join('|') + CLOSE[x.type];
  }).join('');
  return { text: walk(readWikitext(pageText)), calls };
}
