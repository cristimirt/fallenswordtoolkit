// ---------------------------------------------------------------- the light formatting of a Notepad tab
// Kept as marks in the note's plain text, so it stays readable without the script: **bold**, *italic*, __underline__,
// {red}colour{/} or {#3a7bd5}colour{/}, lines starting "- " or "1. " for lists. A backslash keeps a mark as ordinary text. Addresses are left as
// they are: they become links when shown.
// A line is { list: '' | 'ul' | 'ol', runs: [{ text, b, i, u, color }] }.

export const COLORS = { red: '#c00000', orange: '#c06000', green: '#2c7a12', blue: '#1246b0', purple: '#7a1f9c', gray: '#6b6b6b' };
export const FORMATTED = '[formatted]'; // the first line of a tab that is shown formatted

// an address, without the punctuation or marks that may follow it
const URL_AT = /^https?:\/\/[^\s<>"{}*\\]+/;
export function urlAt(text, i) {
  const m = URL_AT.exec(text.slice(i));
  if (!m) return '';
  const url = m[0].replace(/(__|[.,;:!?)\]'])+$/, '');
  return /^https?:\/\/./.test(url) ? url : '';
}

function parseRuns(line, state) {
  const runs = [];
  let text = '';
  const flush = () => { if (text) runs.push({ text, b: state.b, i: state.i, u: state.u, color: state.color }); text = ''; };
  const flip = (key) => { flush(); state[key] = !state[key]; };
  for (let i = 0; i < line.length;) {
    const url = urlAt(line, i);
    if (url) { text += url; i += url.length; continue; }
    const rest = line.slice(i);
    const color = /^\{([a-z]+|#[0-9a-f]{6})\}/i.exec(rest);
    if (rest[0] === '\\' && /^[\\*_{.\-]/.test(rest.slice(1))) { text += rest[1]; i += 2; }
    else if (rest.startsWith('**')) { flip('b'); i += 2; }
    else if (rest[0] === '*') { flip('i'); i += 1; }
    else if (rest.startsWith('__')) { flip('u'); i += 2; }
    else if (rest.startsWith('{/}')) { flush(); state.color = ''; i += 3; }
    else if (color && (color[1][0] === '#' || COLORS[color[1]])) { flush(); state.color = color[1].toLowerCase(); i += color[0].length; }
    else { text += rest[0]; i += 1; }
  }
  flush();
  return runs;
}

export function parseRich(text) {
  return String(text).split('\n').map((line) => {
    const m = /^(- |\d{1,3}\. )/.exec(line);
    const list = m ? (m[1] === '- ' ? 'ul' : 'ol') : '';
    // every line closes its own marks, so that one stray mark does not colour the rest of the note
    return { list, runs: parseRuns(m ? line.slice(m[1].length) : line, { b: false, i: false, u: false, color: '' }) };
  });
}

function escapeText(text) {
  let out = '';
  for (let i = 0; i < text.length;) {
    const url = urlAt(text, i);
    if (url) { out += url; i += url.length; continue; }
    const c = text[i];
    const mark = c === '\\' || c === '*' || (c === '_' && (text[i + 1] === '_' || text[i - 1] === '_')) || (c === '{' && /^\{([a-z]+|#[0-9a-f]{6}|\/)\}/i.test(text.slice(i)));
    out += mark ? '\\' + c : c;
    i += 1;
  }
  return out;
}

function writeRuns(runs) {
  // neighbours that look alike are one run
  const joined = [];
  runs.forEach((r) => {
    const last = joined[joined.length - 1];
    if (!r.text) return;
    if (last && !last.b === !r.b && !last.i === !r.i && !last.u === !r.u && (last.color || '') === (r.color || '')) last.text += r.text;
    else joined.push(Object.assign({}, r));
  });
  // each run opens and closes its own marks: nothing can end up nested the wrong way
  return joined.map((r) => {
    let s = escapeText(r.text);
    if (r.i) s = '*' + s + '*';
    if (r.b) s = '**' + s + '**';
    if (r.u) s = '__' + s + '__';
    if (r.color) s = '{' + r.color + '}' + s + '{/}';
    return s;
  }).join('');
}

export function writeRich(lines) {
  let n = 0;
  return lines.map((l) => {
    n = l.list === 'ol' ? n + 1 : 0;
    const body = writeRuns(l.runs);
    if (l.list) return (l.list === 'ul' ? '- ' : n + '. ') + body;
    // an ordinary line that only looks like a list item stays ordinary
    return /^- /.test(body) ? '\\' + body : body.replace(/^(\d{1,3})\. /, '$1\\. ');
  }).join('\n');
}

export const isFormatted = (text) => text === FORMATTED || text.startsWith(FORMATTED + '\n');
export const richBody = (text) => text.slice(FORMATTED.length + 1);
// switching a tab on keeps what is typed as it is (lines that look like lists become lists); switching it off drops the formatting
export const toRich = (plain) => FORMATTED + '\n' + writeRich(String(plain).split('\n').map((line) => {
  const m = /^(- |\d{1,3}\. )/.exec(line);
  return { list: m ? (m[1] === '- ' ? 'ul' : 'ol') : '', runs: [{ text: m ? line.slice(m[1].length) : line }] };
}));
export const toPlain = (text) => {
  let n = 0;
  return parseRich(richBody(text)).map((l) => {
    n = l.list === 'ol' ? n + 1 : 0;
    return (l.list === 'ul' ? '- ' : l.list === 'ol' ? n + '. ' : '') + l.runs.map((r) => r.text).join('');
  }).join('\n');
};
export const hasMarks = (text) => parseRich(richBody(text)).some((l) => l.runs.some((r) => r.b || r.i || r.u || r.color));
