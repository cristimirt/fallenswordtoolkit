import { COLORS, parseRich, urlAt, writeRich } from '../core/richtext.js';

// ---------------------------------------------------------------- the editor of a formatted Notepad tab (core/richtext)
// A box that is edited as it looks. What is shown is built from the marks element by element (nothing of the note is ever read
// as HTML), and what is typed is read back into marks.
const NONE = '#010101'; // the colour that means "no colour"
const toHex = (c) => {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  return m ? '#' + m.slice(1, 4).map((n) => (+n).toString(16).padStart(2, '0')).join('') : c.toLowerCase();
};
// a colour as it is kept: by its name when it is one of the swatches, else as #rrggbb ('' for no colour)
const colorName = (hex) => Object.keys(COLORS).find((k) => COLORS[k] === hex) || (hex !== NONE && /^#[0-9a-f]{6}$/.test(hex) ? hex : '');

// text with its addresses as links
function addText(parent, text) {
  let from = 0;
  for (let i = text.indexOf('http'); i !== -1; i = text.indexOf('http', i + 1)) {
    const url = i >= from ? urlAt(text, i) : '';
    if (!url) continue;
    parent.appendChild(document.createTextNode(text.slice(from, i)));
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = 'Open in a new tab';
    a.textContent = url;
    parent.appendChild(a);
    from = i + url.length;
  }
  if (from < text.length) parent.appendChild(document.createTextNode(text.slice(from)));
}

function fill(el, runs) {
  runs.forEach((r) => {
    let at = el;
    const wrap = (tag) => { const x = document.createElement(tag); at.appendChild(x); at = x; return x; };
    if (r.color) wrap('font').setAttribute('color', COLORS[r.color] || r.color);
    if (r.u) wrap('u');
    if (r.b) wrap('b');
    if (r.i) wrap('i');
    addText(at, r.text);
  });
  if (!el.firstChild) el.appendChild(document.createElement('br'));
}

function show(box, text) {
  box.textContent = '';
  let list = null;
  parseRich(text).forEach((line) => {
    if (!line.list) { list = null; const div = document.createElement('div'); fill(div, line.runs); box.appendChild(div); return; }
    if (!list || list.nodeName.toLowerCase() !== line.list) { list = document.createElement(line.list); box.appendChild(list); }
    const li = document.createElement('li');
    fill(li, line.runs);
    list.appendChild(li);
  });
}

// what is in the box, as lines
function read(box) {
  const lines = [];
  let cur = null;
  const flush = () => { if (cur) lines.push(cur); cur = null; };
  const walk = (node, style, list) => {
    if (node.nodeType === 3) {
      const text = node.nodeValue.replace(/\u00a0/g, ' ').replace(/\r?\n/g, ' ');
      if (!text) return;
      if (!cur) cur = { list, runs: [] };
      cur.runs.push(Object.assign({ text }, style));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.nodeName;
    if (tag === 'BR') {
      const last = !node.nextSibling && /^(DIV|P|LI)$/.test(node.parentNode.nodeName);
      if (!last) { lines.push(cur || { list, runs: [] }); cur = null; } else if (!cur) cur = { list, runs: [] };
      return;
    }
    const s = Object.assign({}, style);
    const css = node.style;
    if (/^(B|STRONG)$/.test(tag) || /^(bold|[6-9]00)$/.test(css.fontWeight)) s.b = true;
    if (css.fontWeight === 'normal' || css.fontWeight === '400') s.b = false;
    if (/^(I|EM)$/.test(tag) || css.fontStyle === 'italic') s.i = true;
    if (tag === 'U' || /underline/.test(css.textDecoration + css.textDecorationLine)) s.u = true;
    const color = css.color || (tag === 'FONT' ? node.getAttribute('color') : '');
    if (color) s.color = colorName(toHex(color));
    const block = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE)$/.test(tag);
    if (block) flush();
    const inner = tag === 'UL' ? 'ul' : tag === 'OL' ? 'ol' : list;
    node.childNodes.forEach((n) => walk(n, s, inner));
    if (block) flush();
  };
  box.childNodes.forEach((n) => walk(n, { b: false, i: false, u: false, color: '' }, ''));
  flush();
  return writeRich(lines);
}

const BUTTONS = [['bold', '<b>B</b>', 'Bold (Ctrl+B)'], ['italic', '<i>I</i>', 'Italic (Ctrl+I)'], ['underline', '<u>U</u>', 'Underline (Ctrl+U)'],
  ['insertUnorderedList', '&bull; List', 'Bulleted list'], ['insertOrderedList', '1. List', 'Numbered list']];

export const RICH_CSS =
  '#fsbRich .fsbRichBar{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:4px}' +
  '#fsbRich .fsbRichBar button{min-width:26px}' +
  '#fsbRich .fsbRichBar button.fsbRichColor{width:18px;min-width:0;height:18px;padding:0;border-radius:50%}' +
  '#fsbRich .fsbRichPick{width:30px;height:21px;padding:0 2px;border:1px solid var(--fst-edge, #8a6a38);border-radius:3px;background:var(--fst-gold, #d9b774);cursor:pointer}' +
  '#fsbRich .fsbRichBox{box-sizing:border-box;height:340px;overflow:auto;resize:vertical;padding:6px;font:12px Verdana,Arial,sans-serif;line-height:1.45;color:var(--fst-ink, #3b2a14);background:var(--fst-paper, #f7e8c4);' +
  'border:1px solid var(--fst-edge, #8a6a38);overflow-wrap:anywhere;white-space:pre-wrap;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) transparent}' +
  '#fsbRich .fsbRichBox ul,#fsbRich .fsbRichBox ol{margin:0;padding-left:24px}' +
  '#fsbRich .fsbRichBox ul{list-style:disc}#fsbRich .fsbRichBox ol{list-style:decimal}#fsbRich .fsbRichBox li{list-style:inherit;margin:0}' +
  '#fsbRich .fsbRichBox a{color:#1246b0;text-decoration:underline;cursor:pointer}';

// -> { el, set(text), changed by onChange(marks) }
export function makeRichEditor(onChange) {
  const el = document.createElement('div');
  el.id = 'fsbRich';
  el.innerHTML = '<div class="fsbRichBar">' + BUTTONS.map(([cmd, label, tip]) => '<button type="button" data-cmd="' + cmd + '" title="' + tip + '">' + label + '</button>').join('') +
    Object.keys(COLORS).map((k) => '<button type="button" class="fsbRichColor" data-color="' + COLORS[k] + '" title="' + k + '" aria-label="' + k + ' text" style="background:' + COLORS[k] + '"></button>').join('') +
    '<input type="color" class="fsbRichPick" value="#c00000" title="Any other colour" aria-label="Pick a text colour">' +
    '<button type="button" data-color="' + NONE + '" title="Remove the colour">No colour</button></div>' +
    '<div class="fsbRichBox" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Notes of this tab" spellcheck="false"></div>';
  const box = el.querySelector('.fsbRichBox');
  const changed = () => onChange(read(box));
  const bar = el.querySelector('.fsbRichBar');
  // The selection stays in the box. The colour picker takes the focus to open, so where the selection was is remembered for it
  let kept = null;
  const keep = () => { const s = window.getSelection(); if (s.rangeCount && box.contains(s.anchorNode)) kept = s.getRangeAt(0).cloneRange(); };
  bar.addEventListener('mousedown', (e) => { if (e.target.nodeName === 'INPUT') keep(); else e.preventDefault(); });
  const pick = el.querySelector('.fsbRichPick');
  pick.addEventListener('focus', keep);
  const paint = (color) => { document.execCommand('styleWithCSS', false, false); document.execCommand('foreColor', false, color); changed(); };
  pick.addEventListener('change', () => {
    box.focus();
    if (kept && box.contains(kept.startContainer)) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(kept); }
    paint(pick.value);
  });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    box.focus();
    if (!b.dataset.cmd) { paint(b.dataset.color); return; }
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(b.dataset.cmd);
    changed();
  });
  // the game listens for keys on the whole page
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.addEventListener('input', changed);
  // text only: what is pasted brings no formatting of its own
  const insert = (e, data) => { e.preventDefault(); document.execCommand('insertText', false, data.getData('text/plain').replace(/\r\n?/g, '\n')); };
  box.addEventListener('paste', (e) => insert(e, e.clipboardData));
  box.addEventListener('drop', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); }
  });
  // Addresses typed since it was shown become links once another part of the page is clicked. Not when the whole window loses
  // the focus: the box is then still the active element, and drawing it again would move the cursor to the start
  box.addEventListener('blur', () => setTimeout(() => {
    // nor while the toolbar's colour picker is open, which has to find the selection where it was
    if (el.contains(document.activeElement) || !box.querySelector('div, li')) return;
    show(box, read(box));
  }));
  return { el, set: (text) => { document.execCommand('defaultParagraphSeparator', false, 'div'); show(box, text); }, focus: () => box.focus() };
}
