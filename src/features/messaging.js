import { withFst } from '../core/game.js';
import { sleep } from '../core/itemtips.js';
import { charName, keyFor, loadSettings, recall, remember } from '../core/settings.js';
import { toggleHtml, useToggleStyle } from '../core/toggle.js';
import { $, esc } from '../core/util.js';

// ---------------------------------------------------------------- Messages: a second, modern view
// The game's message page is a list in the order the messages come, with no search. A switch over it (Classic / Modern) turns on a
// view of conversations: one entry per player, received and sent messages together, with search through all the text, search
// by player, a date range, unread, sorting and a quick reply. The classic page itself is left exactly as it is.
// The game only keeps a few pages of messages, so what is read from it is kept in the browser (FST_msgHistory) and added to
// every time the page is opened. A button reads every page of both lists once (cmd=privatemessage&type=1 received, type=2 sent,
// 25 messages a page, &page=N). Nothing marks a message by itself, so a message is told apart by a hash of the player, the
// direction, the date (minute) and the text; a message that is seen again is ignored.
// The game has three lists: cmd=privatemessage (no type) is every message, received and sent, in the exact order, with the sender of
// a received message but your own name on a sent one; type=0 is the sent list, with the player each message went to; type=1 is
// the received list. This reads the first (the order) and the second (the recipients); the two agree on date and text.
// A message that is in neither (a message that could not be matched) is put with the player whose message came last before it.
// Opening the page marks the messages as read in the game, so what is new is taken from the page as it comes (the envelope that
// is not an open one); a message stays "unread" here until its conversation is opened in the modern view.
const HISTORY_KEY = 'msgHistory3';
const GUESS_DAYS = 3;
const VIEW_KEY = 'msgView';
const REL_KEY = 'msgRel';
const INFO_KEY = 'msgInfo2'; // msgInfo kept levels read wrongly (1,234 as 1): not used any more
const REL_AGE = 6 * 3600 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DATE_RE = /^\s*(\d\d):(\d\d) (\d\d)\/([A-Za-z]{3})\/(\d{4})\s*$/;
const PAGE_SIZE = 25; // what the game shows on a page
const SHOW_FIRST = 150; // messages drawn in a conversation, more on request
const MAX_CATCH_UP = 8; // pages read at most when everything on a page is new
const DELAY = 350; // ms between two requests
const LIVE_EVERY = 1000; // ms from one live check to the next, counted from its answer
const LIVE_AFTER_ERROR = 10000;

const pad = (n) => (n < 10 ? '0' : '') + n;
const attr = (s) => esc(s).replace(/"/g, '&quot;');
const dateOf = (ts) => { const d = new Date(ts); return pad(d.getUTCDate()) + '/' + MONTHS[d.getUTCMonth()] + '/' + d.getUTCFullYear(); };
const timeOf = (ts) => { const d = new Date(ts); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
const isoOf = (ts) => { const d = new Date(ts); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };

// the game shows a date as 18:38 15/Dec/2026 (server time); read as UTC so that it is the same on every computer
function parseDate(text) {
  const m = DATE_RE.exec(text);
  const mon = m && MONTHS.indexOf(m[4][0].toUpperCase() + m[4].slice(1).toLowerCase());
  return m && mon >= 0 ? Date.UTC(+m[5], mon, +m[3], +m[1], +m[2]) : NaN;
}
// 53 bits of a string (cyrb53)
function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const keyOf = (dir, who, ts, text) => hash(dir + '\n' + who.toLowerCase() + '\n' + ts + '\n' + text);

// ---- the history: { v, at, full, me, pending, msgs: [{ k, d: 'i' | 'o', w, t, x, u, r }] }, newest first, in the order of the game's list
function loadHistory() {
  try {
    const o = JSON.parse(recall(HISTORY_KEY));
    if (o && o.v === 3 && Array.isArray(o.msgs)) return Object.assign({ pending: [], ids: {} }, o);
  } catch (e) { /* none or broken */ }
  try { ['msgHistory', 'msgHistory2'].forEach((k) => localStorage.removeItem(keyFor(k))); } catch (e) { /* earlier versions kept the wrong data: read again */ }
  return { v: 3, at: 0, full: false, me: '', pending: [], ids: {}, msgs: [] };
}
// d: 'i' received (w: the sender) or 'o' sent (w is empty; r: the player it was sent to); u: not opened here yet;
// pending: received messages seen as unread on the page, before they could be added
const saveHistory = (h) => remember(HISTORY_KEY, JSON.stringify({ v: 3, at: h.at, full: h.full, me: h.me, pending: h.pending.slice(-200), ids: h.ids, msgs: h.msgs.map((m) => ({ k: m.k, d: m.d, w: m.w, t: m.t, x: m.x, u: m.u, r: m.r, e: m.e })) }));

// what a page of the game holds: [{ d, w, t, x, u }] and the number of pages. dir: 'i' for received, 'o' for sent
// src: 'auto' for the list of every message (a row with your own name is a sent one) or 'o' for the sent list (the name is the recipient)
function readRows(doc, src) {
  const rows = [];
  doc.querySelectorAll('tr').forEach((tr) => {
    const c = tr.cells;
    if (c.length < 4 || tr.querySelector('tr') || !DATE_RE.test(c[1].textContent)) return;
    const t = parseDate(c[1].textContent);
    const who = c[2].textContent.trim();
    const msg = c[3].cloneNode(true);
    msg.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
    const x = msg.textContent.replace(/\r/g, '').trim();
    if (isNaN(t) || !who) return;
    const icon = c[0].querySelector('i');
    const link = c[2].querySelector('a');
    const id = link && /player_id=(\d+)/.exec(link.getAttribute('href') || '');
    const rep = /reportMsg\(\s*\d+\s*,\s*(\d+)\s*\)/.exec(tr.innerHTML); // only the received list has it: the number of the message, for the report
    rows.push({ src, w: who, id: id ? id[1] : '', mid: rep ? rep[1] : '', t, x, new: !!icon && /fa-envelope(?!-open)/.test(icon.className) });
  });
  const m = /Page:[\s ]*of[\s ]*(\d+)/.exec(doc.body ? doc.body.textContent : '');
  return { rows, pages: m ? +m[1] : 1 };
}

// the message a row stands for: its direction, the name kept with it and its key
function messageOf(hist, r) {
  if (r.id) hist.ids[r.w.toLowerCase()] = r.id; // the player's number, for the link and the picture
  const d = r.src === 'o' ? 'o' : (hist.me && r.w.toLowerCase() === hist.me.toLowerCase() ? 'o' : 'i');
  const w = d === 'o' ? '' : r.w;
  const k = keyOf(d, w, r.t, r.x);
  const pend = d === 'i' && hist.pending.indexOf(k) >= 0;
  if (pend) hist.pending.splice(hist.pending.indexOf(k), 1);
  return { k, d, w, t: r.t, x: r.x, u: d === 'i' && (r.new || pend) ? 1 : 0, r: r.src === 'o' ? r.w : undefined };
}
// adds what is not there yet (in the order of the page, in front of what is kept or after it) and takes the recipients of the
// sent list; returns the new ones, with .updated: how many rows told something new
function addRows(hist, rows, prepend) {
  const have = new Map(hist.msgs.map((m) => [m.k, m]));
  const fresh = [];
  let updated = 0;
  rows.forEach((row) => {
    const m = messageOf(hist, row);
    const old = have.get(m.k);
    if (old) {
      if (m.r && !old.r) { old.r = m.r; updated += 1; }
      return;
    }
    have.set(m.k, m);
    fresh.push(m);
  });
  if (fresh.length) hist.msgs = prepend ? fresh.concat(hist.msgs) : hist.msgs.concat(fresh);
  fresh.updated = fresh.length + updated;
  return fresh;
}
// the whole history again from pages read in full: the order of the game's list, with what is kept for each message
function rebuild(hist, listRows, sentRows) {
  const old = new Map(hist.msgs.map((m) => [m.k, m]));
  const seen = new Set();
  const msgs = [];
  listRows.forEach((row) => {
    const m = messageOf(hist, row);
    if (seen.has(m.k)) return;
    seen.add(m.k);
    const was = old.get(m.k);
    if (was) { m.u = was.u || m.u; m.r = was.r; m.e = was.e; }
    msgs.push(m);
  });
  const byKey = new Map(msgs.map((m) => [m.k, m]));
  sentRows.forEach((row) => {
    const m = messageOf(hist, row);
    const at = byKey.get(m.k);
    if (at) { if (!at.r) at.r = m.r; return; }
    if (!seen.has(m.k)) { seen.add(m.k); msgs.push(m); byKey.set(m.k, m); }
  });
  hist.msgs = msgs.concat(hist.msgs.filter((m) => !seen.has(m.k))); // what the game no longer lists stays, after the rest
}

// ---- requests: one at a time; the game answers 503 when asked too fast, then wait longer and try again
async function request(options) {
  for (let fails = 1; ; fails += 1) {
    const res = await new Promise((resolve) => {
      $.ajax(Object.assign({ timeout: 30000, success: (t) => resolve({ ok: true, t }), error: (x) => resolve({ ok: false, status: x.status }) }, options));
    });
    if (res.ok) return res.t;
    if (fails >= 4 || !(res.status === 503 || res.status === 429 || !res.status)) throw new Error(res.status ? 'error ' + res.status : 'no answer');
    await sleep(2500 * fails);
  }
}
const getPage = async (type, page) => new DOMParser().parseFromString(await request({ url: withFst('/index.php?cmd=privatemessage' + (type === '' ? '' : '&type=' + type) + '&page=' + page), dataType: 'text' }), 'text/html');

// index.php?cmd=privatemessage&subcmd=dosend&target_player=<name>&msg=<text>&ajax=1&xc=<page token>  (a GET, as the game's own send)
async function sendMessage(to, text) {
  const res = await request({
    url: withFst('/index.php?cmd=privatemessage&subcmd=dosend&target_player=' + encodeURIComponent(to) + '&msg=' + encodeURIComponent(text) + '&ajax=1&xc=' + encodeURIComponent(window.ajaxXC || '')),
    dataType: 'text',
  });
  // the answer is <code>|<text>: 0 when it was sent, else the reason (as the game's own message window reads it)
  const parts = String(res).split('|');
  if (parts[0].trim() !== '' && Number(parts[0]) !== 0) throw new Error(parts.slice(1).join('|').replace(/<[^>]*>/g, '').trim() || 'The game refused the message.');
}

// ---------------------------------------------------------------- the page
const CSS =
  '#fsbMsg{margin:6px 0;font:12px/1.35 Arial,sans-serif;color:var(--fst-ink, #3b2a14);text-align:left;}' +
  '#fsbMsg *{box-sizing:border-box;}' +
  '.fsbMsgBar{display:flex;align-items:center;justify-content:center;gap:8px;margin:6px 0;font-weight:bold;color:var(--fst-ink, #3b2a14);}' +
  '.fsbMsgBar label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;}' +
  '.fsbMsgBar .dim{opacity:.55;font-weight:normal;}' +
  '.fsbMsgBadge{display:inline-block;min-width:16px;height:15px;line-height:15px;padding:0 5px;border-radius:8px;background:#b00000;color:#fff;font:bold 10px/15px Arial,sans-serif;text-align:center;}' +
  '#fsbMsg input[type=text],#fsbMsg input[type=date],#fsbMsg select,#fsbMsg textarea{font:12px Arial,sans-serif;background:var(--fst-paper-1, #f3e2b8);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;color:var(--fst-dark, #201703);padding:1px 4px;}' +
  '#fsbMsg input[type=text],#fsbMsg input[type=date],#fsbMsg select{height:21px;}' +
  '#fsbMsg textarea{padding:4px 6px;resize:none;}' +
  '#fsbMsg ::placeholder{color:var(--fst-c8d7a55, #8d7a55);}' +
  '#fsbMsg .mb{font:12px Arial,sans-serif;color:var(--fst-dark, #201703);background:var(--fst-ccd9e4b, #cd9e4b);border:1px solid #fff9;border-radius:2px;box-shadow:0 0 3px #000;padding:0 9px;height:21px;cursor:pointer;white-space:nowrap;}' +
  '#fsbMsg .mb:hover{filter:brightness(1.08);}#fsbMsg .mb:disabled{opacity:.5;cursor:default;filter:none;}#fsbMsg .mb.s{height:19px;padding:0 6px;font-size:11px;}' +
  '.fsbMsgFilters{display:flex;flex-wrap:wrap;gap:5px 10px;align-items:center;padding:5px 7px;margin-bottom:6px;background:color-mix(in srgb, var(--fst-ccd9e4b, #cd9e4b) 34.9%, transparent);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 34.9%, transparent);border-radius:4px;}' +
  '.fsbMsgFilters .q{flex:1 1 100%;width:100%;}' +
  '.fsbMsgFilters label.f{display:inline-flex;align-items:center;gap:4px;color:var(--fst-c381f00, #381f00);}' +
  '.fsbMsgFilters label.f input[type=date]{width:118px;}' +
  '.fsbMsgFilters label.sw{display:inline-flex;align-items:center;gap:5px;cursor:pointer;color:var(--fst-c381f00, #381f00);white-space:nowrap;}' +
  '.fsbMsgSync{margin-bottom:6px;font-size:11px;color:var(--fst-c5a3d00, #5a3d00);}' +
  '.fsbMsgSync .row{display:flex;align-items:center;justify-content:space-between;gap:8px;}' +
  '.fsbMsgSync .row .live{display:inline-flex;gap:4px;align-items:center;cursor:pointer;margin-left:auto;}' +
  '.fsbMsgSync .prog{display:none;margin-top:4px;}.fsbMsgSync.run .prog{display:block;}' +
  '.fsbMsgSync .prog .trk{height:12px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:6px;background:var(--fst-gold-2, #b79862);overflow:hidden;}' +
  '.fsbMsgSync .prog .fill{height:100%;width:0;background:#5f8f2a;transition:width .2s;}' +
  '.fsbMsgSync .lbl{display:flex;justify-content:space-between;margin-top:2px;}' +
  '.fsbMsgSync.first{padding:8px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;background:var(--fst-paper, #f6e8c4);font-size:12px;}' +
  '.fsbMsgPane{display:flex;height:440px;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;overflow:hidden;background:var(--fst-paper, #f6e8c4);}' +
  '.fsbMsgLeft{flex:none;width:150px;display:flex;flex-direction:column;border-right:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);background:var(--fst-cecd49a, #ecd49a);}' +
  '.fsbMsgLeft .s{padding:5px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 30.2%, transparent);}.fsbMsgLeft .s input{width:100%;}' +
  '.fsbMsgLeft .sorts{padding:4px 5px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 30.2%, transparent);}.fsbMsgLeft .sorts select{width:100%;height:19px;font-size:11px;}' +
  '.fsbMsgConvs{flex:1;min-height:0;}' +
  '.fsbMsgConv{display:flex;gap:6px;padding:5px 6px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);cursor:pointer;}' +
  '.fsbMsgConv:hover{background:color-mix(in srgb, var(--fst-ccd9e4b, #cd9e4b) 34.9%, transparent);}.fsbMsgConv.sel{background:var(--fst-cd6a84a, #d6a84a);}' +
  '.fsbMsgConv .mid{flex:1;min-width:0;}' +
  '.fsbMsgConv .nm{display:flex;justify-content:space-between;align-items:center;gap:3px;font-weight:bold;color:var(--fst-dark, #201703);}' +
  '.fsbMsgConv .nm span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
  '.fsbMsgConv .sn{display:block;font-size:10px;color:var(--fst-c4a3a1a, #4a3a1a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
  '.fsbMsgConv .tm{font-size:10px;color:var(--fst-c5a3d00, #5a3d00);}' +
  '.fsbMsgAv{position:relative;overflow:hidden;flex:none;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:bold 11px Arial,sans-serif;color:var(--fst-cfff6d8, #fff6d8);border:1px solid var(--fst-dark, #201703);}' +
  '.fsbMsgRight{flex:1;min-width:0;display:flex;flex-direction:column;}' +
  '.fsbMsgHead{display:flex;align-items:center;gap:6px;padding:5px 8px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 34.9%, transparent);background:var(--fst-cecd49a, #ecd49a);}' +
  '.fsbMsgAv img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;}' +
  '.fsbMsgAv.big{width:36px;height:36px;font-size:15px;}' +
  '.fsbMsgHead .nm{font-weight:bold;font-size:13px;color:var(--fst-dark, #201703);}.fsbMsgHead a.nm{text-decoration:underline;cursor:pointer;}.fsbMsgHead .sp{flex:1;}' +
  '.fsbMsgTag{display:inline-block;padding:0 7px;height:15px;line-height:14px;border-radius:8px;border:1px solid var(--fst-dark, #201703);font-size:10px;font-weight:bold;color:#fff;}' +
  '.fsbMsgTag.ally{background:#2a5f9e;}.fsbMsgTag.enemy{background:#a31515;}.fsbMsgTag.guildie{background:#3d7a1f;}' +
  '.fsbMsgThread{flex:1;min-height:0;padding:8px 10px;}' +
  '.fsbMsgDay{text-align:center;margin:7px 0;color:var(--fst-c5a3d00, #5a3d00);font-size:10px;}.fsbMsgDay span{background:var(--fst-ce8c56e, #e8c56e);border-radius:8px;padding:1px 10px;}' +
  '.fsbMsgBub{max-width:80%;margin:4px 0;padding:5px 8px;border-radius:8px;line-height:1.35;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 34.9%, transparent);white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere;}' +
  '.fsbMsgBub.i{background:var(--fst-cfff4d2, #fff4d2);border-top-left-radius:2px;}.fsbMsgBub.o{background:var(--fst-ce9b955, #e9b955);margin-left:auto;border-top-right-radius:2px;}' +
  '.fsbMsgBub.u{border-left:4px solid #b00000;}' +
  '.fsbMsgLink{color:#1a4f9c;text-decoration:underline;word-break:break-all;}' +
  '.fsbMsgRep{cursor:pointer;color:var(--fst-c7a5f2e, #7a5f2e);text-decoration:none;}.fsbMsgRep:hover{color:#b00000;text-decoration:underline;}' +
  '.fsbMsgBub .tm{display:block;margin-top:2px;font-size:10px;color:var(--fst-c6b5320, #6b5320);text-align:right;white-space:normal;}' +
  '.fsbMsgThread mark{background:var(--fst-cffe066, #ffe066);color:var(--fst-dark, #201703);border-radius:2px;padding:0 1px;}' +
  '.fsbMsgReply{display:flex;gap:6px;padding:6px;border-top:1px solid color-mix(in srgb, var(--fst-dark, #201703) 34.9%, transparent);background:var(--fst-cecd49a, #ecd49a);align-items:flex-end;}' +
  '.fsbMsgReply textarea{flex:1;height:42px;}' +
  '.fsbMsgNote{padding:3px 8px;font-size:11px;color:var(--fst-c5a3d00, #5a3d00);font-style:italic;background:var(--fst-ce8c56e, #e8c56e);border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);}' +
  '.fsbMsgEmpty{padding:18px;text-align:center;color:var(--fst-c5a3d00, #5a3d00);font-style:italic;}' +
  '.fsbMsgErr{color:#8c1010;font-weight:bold;}' +
  '.fsbMsgScroll{overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
  '.fsbMsgScroll::-webkit-scrollbar{width:9px;height:9px;}.fsbMsgScroll::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);border-radius:4px;box-shadow:inset 0 0 2px color-mix(in srgb, var(--fst-dark, #201703) 60%, transparent);}' +
  '.fsbMsgScroll::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;}.fsbMsgScroll::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}' +
  '.fsbMsgNew{flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;padding:10px;}' +
  '.fsbMsgNew .t{font-weight:bold;font-size:13px;color:var(--fst-dark, #201703);}.fsbMsgNew label{display:flex;align-items:center;gap:6px;}.fsbMsgNew label input{flex:1;max-width:260px;}' +
  '.fsbMsgNew textarea{flex:1;min-height:80px;}.fsbMsgNew .row{display:flex;gap:6px;align-items:center;}' +
  '.fsbMsgNewNote{font-size:11px;color:var(--fst-c5a3d00, #5a3d00);font-style:italic;}' +
  '#fsbMsg:not(.fsbMsgComposing) .fsbMsgNew{display:none;}' +
  '#fsbMsg.fsbMsgComposing .fsbMsgHead,#fsbMsg.fsbMsgComposing .fsbMsgNote,#fsbMsg.fsbMsgComposing .fsbMsgThread,#fsbMsg.fsbMsgComposing .fsbMsgReply{display:none;}' +
  '.fsbMsgHide{display:none !important;}';

const AVATAR_URL = 'https://cdn2.fallensword.com/avatars/';
const avatarColor = (name) => 'hsl(' + (parseInt(hash(name.toLowerCase()).slice(0, 4), 36) % 360) + ',38%,32%)';
// the round picture of a player: his avatar (the game's picture, by the number of the player), and under it his first letter, which
// stays when there is no picture
const avatar = (hist, name, big) => '<div class="fsbMsgAv' + (big ? ' big' : '') + '" style="background:' + avatarColor(name || '?') + '">' + esc((name || '?').charAt(0).toUpperCase()) +
  (hist.ids[(name || '').toLowerCase()] ? '<img src="' + AVATAR_URL + hist.ids[name.toLowerCase()] + '.png" alt="" onerror="this.remove()">' : '') + '</div>';
// text with the matches of a search marked; everything is escaped
// the text of a message as html: the addresses of web pages are links (new tab); the words searched for are marked
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
function mark(text, q) {
  let out = '', at = 0, m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, ''); // the punctuation after an address is not part of it
    out += markText(text.slice(at, m.index), q);
    out += '<a class="fsbMsgLink" href="' + attr(/^www\./i.test(url) ? 'https://' + url : url) + '" target="_blank" rel="noopener noreferrer">' + markText(url, q) + '</a>';
    at = m.index + url.length;
    URL_RE.lastIndex = at;
  }
  return out + markText(text.slice(at), q);
}
function markText(text, q) {
  if (!q) return esc(text);
  const lower = text.toLowerCase(), needle = q.toLowerCase();
  let out = '', at = 0;
  for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, at)) {
    out += esc(text.slice(at, i)) + '<mark>' + esc(text.slice(i, i + needle.length)) + '</mark>';
    at = i + needle.length;
  }
  return out + esc(text.slice(at));
}

export function initMessaging() {
  if (window.top !== window.self || !loadSettings().messaging) return;
  if (!/[?&]cmd=privatemessage\b/.test(location.search) || /[?&]subcmd=/.test(location.search)) return;
  const run = () => {
    // what the page holds: the table, the line with the links to Received and Sent, the page buttons
    const table = Array.from(document.querySelectorAll('#pCC table')).find((t) => !t.querySelector('table') && /Date/.test(t.rows[0] ? t.rows[0].textContent : '') && /Message/.test(t.rows[0] ? t.rows[0].textContent : ''));
    const dirLine = Array.from(document.querySelectorAll('#pCC *')).filter((e) => /^\s*\[\s*Received\s*\|\s*Sent\s*\]\s*$/.test(e.textContent)).pop();
    const anchor = dirLine || table;
    if (!anchor || !table) return;
    const pager = Array.from(document.querySelectorAll('#pCC form')).find((f) => f.querySelector('input[name=page]'));
    const classic = [dirLine, table, pager].filter(Boolean);

    useToggleStyle();
    const css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);

    const hist = loadHistory();
    hist.me = charName() || hist.me;
    const view = Object.assign({ modern: false, sel: '', q: '', from: '', to: '', unread: false, guild: false, sort: 'recent', player: '', live: true }, (() => { try { return JSON.parse(recall(VIEW_KEY)); } catch (e) { return {}; } })());
    const saveView = () => remember(VIEW_KEY, JSON.stringify({ modern: view.modern, sort: view.sort, guild: view.guild, live: view.live }));
    let limit = SHOW_FIRST;
    let busy = false, sending = false;

    // The page as it came shows which messages are new (their envelope is not an open one), before the game marks them read. Which
    // list it is cannot be told, but a new message is always a received one. They are kept here until the list is read.
    const hadHistory = hist.at > 0;
    const keys = new Set(hist.msgs.map((m) => m.k));
    readRows(document, 'auto').rows.filter((r) => r.new).forEach((r) => {
      const k = keyOf('i', r.w, r.t, r.x);
      if (!keys.has(k) && hist.pending.indexOf(k) < 0) hist.pending.push(k);
    });
    if (hist.pending.length) saveHistory(hist);
    // your own name is on every sent row of the list of everything: it is the name in the top bar of the game
    async function learnMe() {
      hist.me = charName() || hist.me;
      return !!hist.me;
    }

    const bar = document.createElement('div');
    bar.className = 'fsbMsgBar';
    const box = document.createElement('div');
    box.id = 'fsbMsg';
    box.className = 'fsbMsgHide';
    anchor.before(bar);
    anchor.before(box);

    const unreadCount = () => hist.msgs.filter((m) => m.u).length;
    function drawBar() {
      const n = unreadCount();
      bar.innerHTML = '<span class="' + (view.modern ? 'dim' : '') + '">Classic</span><label title="Switch between the game&#39;s list and the conversations view">' + toggleHtml('data-view="1"', view.modern) + '</label><span class="' + (view.modern ? '' : 'dim') + '">Modern</span>' +
        (n ? '<span class="fsbMsgBadge" title="' + n + ' message' + (n === 1 ? '' : 's') + ' not yet opened in the modern view">' + n + ' new</span>' : '');
    }
    // ---- tags: your allies and enemies (the lists of your profile) and the members of your guild; read again after 6 hours
    let rel = (() => { try { return JSON.parse(recall(REL_KEY)) || {}; } catch (e) { return {}; } })();
    let relBusy = false;
    function relationsOf(name) {
      const n = (name || '').toLowerCase(), out = [];
      if (!n) return out;
      if ((rel.ally || []).indexOf(n) >= 0) out.push(['ally', 'Ally']);
      if ((rel.enemy || []).indexOf(n) >= 0) out.push(['enemy', 'Enemy']);
      if ((rel.guild || []).indexOf(n) >= 0) out.push(['guildie', 'Guildie']);
      return out;
    }
    // level and guild of the player: from his profile page, read when his conversation is opened and kept for 6 hours
    let info = (() => { try { return JSON.parse(recall(INFO_KEY)) || {}; } catch (e) { return {}; } })();
    const infoBusy = {};
    async function loadInfo(who) {
      const n = who.toLowerCase(), pid = hist.ids[n];
      if (!pid || infoBusy[n] || (info[n] && Date.now() - info[n].at < REL_AGE)) return;
      infoBusy[n] = true;
      try {
        const doc = new DOMParser().parseFromString(await request({ url: withFst('/index.php?cmd=profile&player_id=' + pid), dataType: 'text' }), 'text/html');
        const root = doc.querySelector('#pCC') || doc;
        const b = Array.from(root.querySelectorAll('b')).find((x) => /^Level:/i.test(x.textContent.trim()));
        const td = b && b.closest('td');
        const lv = td && td.nextElementSibling ? parseInt(td.nextElementSibling.textContent.replace(/[^\d]/g, ''), 10) : 0; // 1,234: the comma separates thousands
        const g = Array.from(root.querySelectorAll('a')).map((a) => ({ a, h: a.getAttribute('href') || '' })).find((x) => /subcmd=view/.test(x.h) && /guild_id=\d+/.test(x.h));
        info[n] = { at: Date.now(), lv: lv || 0, gn: g ? g.a.textContent.trim() : '', gid: g ? /guild_id=(\d+)/.exec(g.h)[1] : '' };
        const keep = Object.keys(info).sort((x, y) => info[y].at - info[x].at).slice(0, 300); // the newest 300 players
        const small = {};
        keep.forEach((k) => { small[k] = info[k]; });
        info = small;
        remember(INFO_KEY, JSON.stringify(info));
      } catch (err) { info[n] = { at: Date.now(), lv: 0, gn: '', gid: '' }; /* nothing is shown (and not kept): the next visit tries again */ }
      infoBusy[n] = false;
      if (view.sel === n) draw(true);
    }
    async function loadRelations() {
      if (relBusy || (rel.at && Date.now() - rel.at < REL_AGE)) return;
      relBusy = true;
      try {
        const toDoc = (t) => new DOMParser().parseFromString(t, 'text/html');
        const players = (root) => Array.from(root.querySelectorAll('a')).filter((a) => /player_id=/.test(a.getAttribute('href') || '')).map((a) => a.textContent.trim().toLowerCase()).filter(Boolean);
        const doc = toDoc(await request({ url: withFst('/index.php?cmd=profile'), dataType: 'text' }));
        const list = (title) => { const h = Array.from(doc.querySelectorAll('strong')).find((x) => x.textContent.trim() === title); const box = h && h.parentElement.nextElementSibling; return box ? players(box) : []; };
        const link = Array.from(doc.querySelectorAll('#pCC a')).map((a) => { const h = a.getAttribute('href') || ''; return /subcmd=view/.test(h) ? /guild_id=(\d+)/.exec(h) : null; }).find(Boolean);
        let guild = [];
        if (link) guild = players(toDoc(await request({ url: withFst('/index.php?cmd=guild&subcmd=view&guild_id=' + link[1]), dataType: 'text' })).querySelector('#pCC') || document.createElement('div'));
        rel = { at: Date.now(), ally: list('Allies'), enemy: list('Enemies'), guild };
        remember(REL_KEY, JSON.stringify(rel));
      } catch (err) { /* the tags stay as they were; the next visit tries again */ }
      relBusy = false;
      draw(true);
    }
    function setView(modern) {
      view.modern = modern;
      saveView();
      classic.forEach((e) => e.classList.toggle('fsbMsgHide', modern));
      box.classList.toggle('fsbMsgHide', !modern);
      drawBar();
      if (modern) { draw(); loadRelations(); }
    }
    bar.addEventListener('change', (e) => { if (e.target.matches('[data-view]')) setView(e.target.checked); });

    // ---- the modern view
    box.innerHTML =
      '<div class="fsbMsgSync" id="fsbMsgSync"></div>' +
      '<div class="fsbMsgFilters">' +
      '<input type="text" class="q" id="fsbMsgQ" placeholder="Search the text of all messages...">' +
      '<label class="f">From <input type="date" id="fsbMsgFrom"></label><label class="f">to <input type="date" id="fsbMsgTo"></label>' +
      '<label class="sw">' + toggleHtml('id="fsbMsgUnread"', false) + 'Unread only</label>' +
      '<label class="sw">' + toggleHtml('id="fsbMsgGuild"', false) + 'Hide guild messages</label>' +
      '</div>' +
      '<div class="fsbMsgPane"><div class="fsbMsgLeft"><div class="s"><input type="text" id="fsbMsgP" placeholder="Find a player..."></div>' +
      '<div class="sorts"><button type="button" class="mb" id="fsbMsgNewBtn" style="width:100%" title="Write to a player who is not in your conversations yet">+ New message</button></div><div class="sorts"><select id="fsbMsgSort"><option value="recent">Latest activity</option><option value="count">Most messages</option><option value="name">Name A-Z</option><option value="unread">Unread first</option></select></div>' +
      '<div class="fsbMsgConvs fsbMsgScroll" id="fsbMsgConvs"></div></div>' +
      '<div class="fsbMsgRight"><div class="fsbMsgHead" id="fsbMsgHead"></div><div class="fsbMsgNote fsbMsgHide" id="fsbMsgNote"></div><div class="fsbMsgThread fsbMsgScroll" id="fsbMsgThread"></div>' +
      '<div class="fsbMsgNew" id="fsbMsgNew"><div class="t">New message</div><label>To <input type="text" id="fsbMsgNewTo" placeholder="Name of the player" maxlength="60" autocomplete="off"></label>' +
      '<textarea id="fsbMsgNewText" placeholder="Message (Ctrl+Enter sends)..." maxlength="2000"></textarea><div class="row"><button type="button" class="mb" id="fsbMsgNewSend">Send</button><button type="button" class="mb" id="fsbMsgNewCancel">Cancel</button><span class="fsbMsgNewNote" id="fsbMsgNewNote"></span></div></div>' +
      '<div class="fsbMsgReply"><textarea id="fsbMsgText" placeholder="Quick reply (Enter sends, Shift+Enter is a new line)..." maxlength="2000"></textarea><button type="button" class="mb" id="fsbMsgSend">Send</button></div></div></div>';
    const $$ = (id) => box.querySelector('#' + id);
    $$('fsbMsgSort').value = view.sort;
    $$('fsbMsgGuild').checked = view.guild;

    // the player of every message: the sender, or for a sent one the player it was sent to, else the one that wrote last
    function assign() {
      let last = null;
      for (let i = hist.msgs.length - 1; i >= 0; i -= 1) {
        const m = hist.msgs[i];
        if (m.d === 'i') { m.p = m.w; m.g = false; last = m; continue; }
        m.g = !m.r;
        m.p = m.r || (last && m.t - last.t <= GUESS_DAYS * 864e5 ? last.p : '');
        if (m.r) last = m;
      }
    }
    function filtered() {
      assign();
      const q = view.q.trim().toLowerCase();
      const from = view.from ? Date.parse(view.from) : -Infinity;
      const to = view.to ? Date.parse(view.to) + 864e5 : Infinity;
      return hist.msgs.filter((m) => (!q || m.x.toLowerCase().indexOf(q) >= 0) && m.t >= from && m.t < to && (!view.unread || m.u || m.p.toLowerCase() === view.sel) && (!view.guild || m.x.indexOf('[Guild Message]') !== 0));
    }
    function groupsOf(list) {
      const g = new Map();
      list.forEach((m) => { const k = m.p.toLowerCase(); if (!g.has(k)) g.set(k, { key: k, who: m.p, msgs: [], unread: 0 }); const c = g.get(k); c.msgs.push(m); if (m.u) c.unread += 1; });
      const p = view.player.trim().toLowerCase();
      let out = Array.from(g.values()).filter((c) => !p || c.who.toLowerCase().indexOf(p) >= 0);
      const bySort = { recent: (a, b) => b.msgs[0].t - a.msgs[0].t, count: (a, b) => b.msgs.length - a.msgs.length || b.msgs[0].t - a.msgs[0].t, name: (a, b) => (a.who.toLowerCase() < b.who.toLowerCase() ? -1 : 1), unread: (a, b) => b.unread - a.unread || b.msgs[0].t - a.msgs[0].t };
      out = out.sort(bySort[view.sort] || bySort.recent);
      return out;
    }
    const totals = () => ({ i: hist.msgs.filter((m) => m.d === 'i').length, o: hist.msgs.filter((m) => m.d === 'o').length });

    function drawSync() {
      const el = $$('fsbMsgSync'), t = totals();
      if (el.classList.contains('run')) return;
      if (!hist.at) {
        el.className = 'fsbMsgSync first';
        el.innerHTML = '<div class="row"><span><b>Nothing is read yet.</b> The game keeps only the last pages of your messages. Read them all once; after that every new message is added when you open this page, and the history is kept in this browser.</span><button type="button" class="mb" data-sync="1">Read all messages</button></div>' +
          '<div class="prog"><div class="trk"><div class="fill"></div></div><div class="lbl"><span class="what"></span><button type="button" class="mb s" data-stop="1">Stop</button></div></div>';
      } else {
        el.className = 'fsbMsgSync';
        el.innerHTML = '<div class="row"><span>History: ' + t.i + ' received, ' + t.o + ' sent' + (hist.full ? '' : ' (not all pages are read)') + ' · updated ' + dateOf(hist.at) + ' ' + timeOf(hist.at) + '</span><label class="live" title="Looks for new messages every second while this view is open and the tab is in front. The game marks what it finds as read.">' + toggleHtml('data-live="1"', view.live) + 'Live</label><button type="button" class="mb s" data-sync="1" title="Read every page of both lists again and add what is missing">' + (hist.full ? 'Read all again' : 'Read all messages') + '</button></div>' +
          '<div class="prog"><div class="trk"><div class="fill"></div></div><div class="lbl"><span class="what"></span><button type="button" class="mb s" data-stop="1">Stop</button></div></div>';
      }
    }
    function drawThread(c, list) {
      const q = view.q.trim();
      const head = $$('fsbMsgHead'), th = $$('fsbMsgThread'), note = $$('fsbMsgNote');
      if (!c) {
        head.innerHTML = '';
        note.classList.add('fsbMsgHide');
        th.innerHTML = '<div class="fsbMsgEmpty">' + (hist.msgs.length ? 'No message matches.' : 'No messages yet.') + '</div>';
        return;
      }
      const all = hist.msgs.filter((m) => m.p.toLowerCase() === c.key).length;
      const pid = hist.ids[c.who.toLowerCase()];
      const nameHtml = c.who ? (pid ? '<a class="nm" href="' + attr(withFst('/index.php?cmd=profile&player_id=' + pid)) + '" title="Open the profile of ' + attr(c.who) + '">' + esc(c.who) + '</a>' : '<span class="nm">' + esc(c.who) + '</span>') : '<span class="nm">Unknown recipient</span>';
      const inf = info[c.who.toLowerCase()];
      const infoHtml = inf ? (inf.lv ? '<span class="fsbMsgNote" style="background:none;border:0;padding:0">Level ' + inf.lv + '</span>' : '') +
        (inf.gn ? '<span class="fsbMsgNote" style="background:none;border:0;padding:0">Guild <a href="' + attr(withFst('/index.php?cmd=guild&subcmd=view&guild_id=' + inf.gid)) + '" title="Open the guild">' + esc(inf.gn) + '</a></span>' : '') : '';
      if (c.who) loadInfo(c.who);
      const tags = relationsOf(c.who).map((t) => '<span class="fsbMsgTag ' + t[0] + '">' + t[1] + '</span>').join('');
      head.innerHTML = avatar(hist, c.who, true) + nameHtml + tags + '<span class="fsbMsgNote" style="background:none;border:0;padding:0">' + all + ' message' + (all === 1 ? '' : 's') + '</span>' + infoHtml + '<span class="sp"></span>' +
        '<button type="button" class="mb s" data-markread="1">Mark all read</button>';
      const filteredOut = all - c.msgs.length;
      note.classList.toggle('fsbMsgHide', !filteredOut);
      note.textContent = filteredOut ? 'Filters are on: ' + c.msgs.length + ' of ' + all + ' messages shown.' : '';
      const shown = c.msgs.slice(0, limit).reverse();
      let h = c.msgs.length > limit ? '<div style="text-align:center;margin:4px 0"><button type="button" class="mb s" data-more="1">Show earlier messages (' + (c.msgs.length - limit) + ')</button></div>' : '', day = '';
      shown.forEach((m) => {
        const d = dateOf(m.t);
        if (d !== day) { day = d; h += '<div class="fsbMsgDay"><span>' + d + '</span></div>'; }
        h += '<div class="fsbMsgBub ' + m.d + (m.u ? ' u' : '') + '">' + mark(m.x, q) + '<span class="tm">' + timeOf(m.t) + (m.d === 'o' ? ' · sent' + (m.g ? ' (recipient guessed)' : '') : ' · <a class="fsbMsgRep" data-rep="' + attr(m.k) + '" title="Report this message"><i class="fas fa-flag"></i></a>') + '</span></div>';
      });
      th.innerHTML = h || '<div class="fsbMsgEmpty">No message matches.</div>';
      th.scrollTop = th.scrollHeight;
    }
    function draw(keepScroll) {
      if (!view.modern) return;
      const list = filtered(), gs = groupsOf(list);
      if (!gs.some((c) => c.key === view.sel)) view.sel = gs.length ? gs[0].key : '';
      const cv = $$('fsbMsgConvs'), top = cv.scrollTop;
      cv.innerHTML = gs.length ? gs.map((c) => '<div class="fsbMsgConv' + (c.key === view.sel ? ' sel' : '') + '" data-k="' + attr(c.key) + '" title="' + attr((c.who || 'Unknown recipient') + ': ' + c.msgs.length + ' message' + (c.msgs.length === 1 ? '' : 's')) + '">' + avatar(hist, c.who) + '<div class="mid"><div class="nm"><span>' + esc(c.who || 'Unknown recipient') + '</span>' + (c.unread ? '<span class="fsbMsgBadge">' + c.unread + '</span>' : '') + '</div><span class="sn">' + (c.msgs[0].d === 'o' ? 'You: ' : '') + esc(c.msgs[0].x) + '</span><span class="tm">' + dateOf(c.msgs[0].t) + '</span></div></div>').join('') : '<div class="fsbMsgEmpty">' + (hist.msgs.length ? 'No conversation matches.' : 'No messages yet.') + '</div>';
      cv.scrollTop = keepScroll ? top : 0;
      // a message that comes in while earlier ones are being read does not pull the view down
      const th = $$('fsbMsgThread');
      const was = th.scrollHeight - th.scrollTop - th.clientHeight > 40 && th.dataset.of === view.sel ? th.scrollTop : null;
      drawThread(gs.find((c) => c.key === view.sel), list);
      th.dataset.of = view.sel;
      if (keepScroll && was !== null) th.scrollTop = was;
      // the conversation on screen is read, however it got there (the page opening on it, a reply, a click); the unread marks
      // stay in this drawing (the red edge), and go once it is left
      readConversation(view.sel);
      const badge = cv.querySelector('.fsbMsgConv.sel .fsbMsgBadge');
      if (badge) badge.remove();
      drawSync();
    }

    // opening a conversation reads it
    function readConversation(key) {
      let changed = false;
      hist.msgs.forEach((m) => { if (m.u && m.p.toLowerCase() === key) { m.u = 0; changed = true; } });
      if (changed) { saveHistory(hist); drawBar(); }
    }
    box.addEventListener('click', (e) => {
      const rep = e.target.closest('[data-rep]');
      if (rep) { reportMessage(rep.getAttribute('data-rep')); return; }
      const conv = e.target.closest('.fsbMsgConv');
      if (conv) {
        compose(false);
        view.sel = conv.getAttribute('data-k');
        limit = SHOW_FIRST;
        draw(true);
        return;
      }
      if (e.target.closest('[data-more]')) { limit += SHOW_FIRST; draw(true); return; }
      if (e.target.closest('[data-markread]')) { readConversation(view.sel); draw(true); return; }
      if (e.target.closest('[data-sync]')) { syncAll(); return; }
      if (e.target.closest('[data-stop]')) { stop = true; return; }
      if (e.target.closest('#fsbMsgSend')) send();
    });
    const filterInputs = [['fsbMsgQ', 'q'], ['fsbMsgFrom', 'from'], ['fsbMsgTo', 'to'], ['fsbMsgP', 'player']];
    filterInputs.forEach(([id, key]) => $$(id).addEventListener('input', (e) => { view[key] = e.target.value; limit = SHOW_FIRST; draw(); }));
    $$('fsbMsgUnread').addEventListener('change', (e) => { view.unread = e.target.checked; draw(); });
    $$('fsbMsgGuild').addEventListener('change', (e) => { view.guild = e.target.checked; saveView(); draw(); });
    $$('fsbMsgSort').addEventListener('change', (e) => { view.sort = e.target.value; saveView(); draw(); });
    $$('fsbMsgText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });

    // ---- quick reply
    // sends, then reads the sent list again, so that the message is kept as the game has it, with the player it went to
    async function deliver(to, text) {
      await sendMessage(to, text);
      const sent = readRows(await getPage(0, 1), 'o');
      const fresh = addRows(hist, sent.rows, true);
      const mine = fresh.find((m) => m.x === text && m.d === 'o');
      if (mine && !mine.r) mine.r = to;
      saveHistory(hist);
      return mine && mine.r ? mine.r : to;
    }
    async function send() {
      assign();
      const to = (hist.msgs.find((m) => m.p.toLowerCase() === view.sel) || {}).p;
      const ta = $$('fsbMsgText'), btn = $$('fsbMsgSend'), text = ta.value.trim();
      if (!to || !text || sending) return;
      sending = true; btn.disabled = true; btn.textContent = 'Sending...';
      try {
        const who = await deliver(to, text);
        ta.value = '';
        view.sel = who.toLowerCase();
        draw(true);
      } catch (err) {
        $$('fsbMsgNote').classList.remove('fsbMsgHide');
        $$('fsbMsgNote').innerHTML = '<span class="fsbMsgErr">Not sent: ' + esc(err.message) + '</span>';
      }
      sending = false; btn.disabled = false; btn.textContent = 'Send';
    }
    // a message to a player who is not in the list yet
    function compose(on) {
      box.classList.toggle('fsbMsgComposing', on);
      $$('fsbMsgNewNote').textContent = '';
      if (on) { $$('fsbMsgNewTo').value = view.player.trim(); setTimeout(() => (view.player.trim() ? $$('fsbMsgNewText') : $$('fsbMsgNewTo')).focus(), 0); }
    }
    async function sendNew() {
      const to = $$('fsbMsgNewTo').value.trim(), ta = $$('fsbMsgNewText'), btn = $$('fsbMsgNewSend'), note = $$('fsbMsgNewNote'), text = ta.value.trim();
      if (sending) return;
      if (!to || !text) { note.innerHTML = '<span class="fsbMsgErr">Write the name of the player and a message.</span>'; return; }
      sending = true; btn.disabled = true; btn.textContent = 'Sending...'; note.textContent = '';
      try {
        const who = await deliver(to, text);
        ta.value = '';
        view.sel = who.toLowerCase(); view.player = ''; $$('fsbMsgP').value = '';
        compose(false);
        draw();
      } catch (err) { note.innerHTML = '<span class="fsbMsgErr">Not sent: ' + esc(err.message) + '</span>'; }
      sending = false; btn.disabled = false; btn.textContent = 'Send';
    }
    $$('fsbMsgNewBtn').addEventListener('click', () => compose(true));
    $$('fsbMsgNewCancel').addEventListener('click', () => compose(false));
    $$('fsbMsgNewSend').addEventListener('click', sendNew);
    $$('fsbMsgNewText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); sendNew(); } });
    $$('fsbMsgNewTo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $$('fsbMsgNewText').focus(); } });

    // the report of the game wants the number of the message; only the received list holds it, so it is read from there (the page where the message should be first) the first time, and kept
    async function messageNumber(m) {
      if (m.e) return m.e;
      const first = hist.msgs.filter((x) => x.d === 'i');
      let pages = Math.max(1, Math.ceil(first.length / PAGE_SIZE));
      const guess = Math.floor(first.indexOf(m) / PAGE_SIZE) + 1;
      const order = [guess, guess - 1, guess + 1];
      for (let p = 1; p <= pages; p += 1) if (order.indexOf(p) < 0) order.push(p);
      for (const p of order.filter((q) => q >= 1 && q <= pages).slice(0, 12)) {
        const got = readRows(await getPage(1, p), 'auto');
        pages = Math.max(pages, got.pages);
        got.rows.forEach((row) => {
          const hit = row.mid && hist.msgs.find((x) => x.d === 'i' && x.k === keyOf('i', row.w, row.t, row.x));
          if (hit) hit.e = row.mid;
        });
        if (m.e) break;
        await sleep(DELAY);
      }
      saveHistory(hist);
      return m.e || '';
    }
    // the same as the report link of the game: its own confirmation, then the page of the report (the game also removes the message from its list)
    let reporting = false;
    async function reportMessage(key) {
      const m = hist.msgs.find((x) => x.k === key), note = $$('fsbMsgNote');
      if (!m || reporting) return;
      reporting = true;
      try {
        const mid = await messageNumber(m);
        if (!mid || typeof window.fsConfirm !== 'function') throw new Error('this message could not be found in the list of the game');
        window.fsConfirm('Are you sure you wish to report this message to The Fallen Sword Team \n\nPlease note false reports will result in your account being suspended or terminated. Once you report this, the log message will be deleted for you, however we will store a copy to review.',
          () => { window.location = withFst('/index.php?cmd=report&type=2&id=' + mid); });
      } catch (err) {
        note.classList.remove('fsbMsgHide');
        note.innerHTML = '<span class="fsbMsgErr">Not reported: ' + esc(err.message) + '</span>';
      }
      reporting = false;
    }

    // ---- reading the pages
    let stop = false;
    function progress(text, part) {
      const el = $$('fsbMsgSync');
      el.classList.add('run');
      el.querySelector('.what').textContent = text;
      el.querySelector('.fill').style.width = Math.round(part * 100) + '%';
    }
    async function syncAll() {
      if (busy) return;
      busy = true; stop = false;
      const el = $$('fsbMsgSync');
      el.classList.add('run');
      el.querySelectorAll('button[data-sync]').forEach((b) => { b.disabled = true; });
      let failed = '';
      let finished = true;
      const list = [], sent = [];
      try {
        if (!await learnMe()) throw new Error('your name could not be read');
        // the list of everything gives the order, the sent list the recipients
        const plan = [['', list, 'auto', 'messages'], [0, sent, 'o', 'recipients of the sent messages']];
        const totalsOf = { '': 1, 0: 1 };
        let done = 0;
        const all = () => totalsOf[''] + totalsOf[0]; // the number of pages is known once the first page of each list is read
        for (const [t, into, src, name] of plan) {
          for (let p = 1; p <= totalsOf[t]; p += 1) {
            if (stop) { finished = false; break; }
            progress('Reading ' + name + ', page ' + p + (p === 1 ? '' : ' of ' + totalsOf[t]), done / all());
            const got = readRows(await getPage(t, p), src);
            if (p === 1) totalsOf[t] = got.pages;
            into.push(...got.rows);
            done += 1;
            await sleep(DELAY);
          }
          if (stop) { finished = false; break; }
        }
      } catch (err) { failed = err.message; finished = false; }
      if (list.length || sent.length) rebuild(hist, list, sent);
      if (finished) { hist.full = true; }
      hist.at = Date.now();
      saveHistory(hist);
      busy = false; stop = false;
      el.classList.remove('run');
      draw(true);
      if (failed) { const n = $$('fsbMsgNote'); n.classList.remove('fsbMsgHide'); n.innerHTML = '<span class="fsbMsgErr">Reading stopped: ' + esc(failed) + '. What was read is kept; try again.</span>'; }
    }

    // ---- on every visit: this page was added above; the first page of the other list, and the pages before the one already known
    async function catchUp() {
      busy = true;
      try {
        if (hadHistory && await learnMe()) {
          // the first page of the list of everything and of the sent list, and the pages after it while all of a page was new
          for (const [t, src] of [['', 'auto'], [0, 'o']]) {
            let page = 1, got = readRows(await getPage(t, 1), src);
            let fresh = addRows(hist, got.rows, true);
            while (fresh.updated >= got.rows.length && got.rows.length && page < got.pages && page <= MAX_CATCH_UP) {
              page += 1;
              await sleep(DELAY);
              got = readRows(await getPage(t, page), src);
              fresh = addRows(hist, got.rows, false);
            }
          }
          // history read before the players' numbers were kept: the pages are read once more, until every player has his number
          const lacking = () => hist.msgs.some((m) => { const n = m.d === 'i' ? m.w : m.r; return n && !hist.ids[n.toLowerCase()]; });
          for (const [t, src] of [['', 'auto'], [0, 'o']]) {
            for (let page = 2; lacking() && page <= 40; page += 1) {
              await sleep(DELAY);
              const got = readRows(await getPage(t, page), src);
              addRows(hist, got.rows, false);
              if (page >= got.pages) break;
            }
          }
          hist.at = Date.now();
        }
        saveHistory(hist);
      } catch (err) { /* offline or refused: what is kept stays; the next visit tries again */ }
      busy = false;
      drawBar();
      if (view.modern) draw(true);
    }

    // ---- live: while the modern view is in front, the first page of the list of everything is looked at again and again, and the
    // sent list too when something was sent from somewhere else (for who it went to)
    async function check() {
      if (!view.live || !view.modern || document.hidden || busy || sending || !hist.at || !await learnMe()) return;
      const fresh = addRows(hist, readRows(await getPage('', 1), 'auto').rows, true);
      if (!fresh.length) return;
      if (fresh.some((m) => m.d === 'o' && !m.r)) addRows(hist, readRows(await getPage(0, 1), 'o').rows, true);
      hist.at = Date.now();
      saveHistory(hist);
      drawBar();
      draw(true);
    }
    async function live() {
      let wait = LIVE_EVERY;
      try { await check(); } catch (err) { wait = LIVE_AFTER_ERROR; }
      setTimeout(live, wait);
    }
    box.addEventListener('change', (e) => { if (e.target.matches('[data-live]')) { view.live = e.target.checked; saveView(); } });

    drawBar();
    setView(view.modern);
    catchUp().then(live);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
}
