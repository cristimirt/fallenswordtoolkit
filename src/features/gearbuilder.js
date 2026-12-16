import workerSource from 'fst:gearworker';
import { ENHANCEMENTS } from '../core/enhancements.js';
import { FORGE_ENH, QUALITIES, SLOTS, STAT_NAMES, capOf, evaluate, forgeEach, prepareData, upgrade } from '../core/gearsearch.js';
import { withFst } from '../core/game.js';
import { readCombatSets } from './combatsets.js';
import { CDN, GRID, SMALL, TALL, emptyTileCss } from '../core/gearlayout.js';
import { info } from '../core/info.js';
import { guideSetUrl, guideUrl, wikiSearchUrl, wikiUrl } from '../core/links.js';
import { RARITIES } from '../core/items.js';
import { FILE_MAX, NAME_MAX, freeName, readLoadouts, writeLoadouts } from '../core/loadoutfile.js';
import { PAPER_COLORS } from '../core/itemtips.js';
import { loadSettings, recall, remember } from '../core/settings.js';
import { toggleHtml, useToggleStyle } from '../core/toggle.js';
import { typeIconStyle } from '../core/typebuttons.js';
import { $, esc } from '../core/util.js';
import { BONUS_CSS, createBonuses } from './gearbonus.js';
import { CUSTOM_CSS, createCustomizer } from './gearcustom.js';

// ---------------------------------------------------------------- loadout builder (the 'gear builder' in the code)
// A window, opened from the Inventory header of your profile, that suggests complete gear: pick the levels, qualities, where the
// items may come from and what matters, and it lists the five best builds (core/gearsearch.js, run in a worker). Items and sets can
// be excluded from the builds; nothing changes until Regenerate. A loadout can be saved under a name: that is the toolkit's own list
// (item ids, kept in this browser), not the game's Combat Sets, and nothing in the game changes. Saved ones can be exported and
// imported (core/loadoutfile.js). Two loadouts, found or saved, or one and what you wear now, can be compared side by side. "Fully upgraded" counts every item as five times hell forged and perfectly crafted (core/gearsearch.js, upgrade);
// what you wear is then shown with the craft and hell forge it really has. Totals can also include your base stats (with the skills that raise only those) and what your
// guild gives through structures, relics and achievements (gearbonus.js, core/bonuses.js); the search then knows how much room each
// enhancement still has. The Customizer tab (gearcustom.js) builds or changes a
// loadout by hand. Saved names are one of a kind, whatever their capitals. The "i" button next to an item opens a pop-up about it: stats (base, craft, hell forge), set, where it
// is got, and links to the guide and the wiki.
// The items come from data/gear.json (collected from the official
// guide: base stats, no craft or hell forge), loaded when the window is first opened. For guild gear, the game's guild export only
// says which items the guild has tagged, who holds them and whether they wear them.
const STAT_LABELS = ['Attack', 'Defense', 'Armor', 'Damage', 'HP', 'Stamina', 'Stamina Gain', 'XP Gain', 'Gold Gain'];
const MODES = [['stats', 'Stats'], ['enhStats', 'Enhancements, then stats'], ['enhOnly', 'Enhancements only']];
const OPT_KEY = 'gearOpts';
const EXCL_KEY = 'gearExcl';
const SAVED_KEY = 'gearSaved';
const FILE_NAME = 'fs-loadouts.json';
const TIME_LIMIT = 20000;
const num = (n) => Number(n).toLocaleString('en-US');
const attr = (text) => esc(text).replace(/"/g, '&quot;');
const readJson = (key, fallback) => { try { return Object.assign(fallback, JSON.parse(recall(key) || '{}')); } catch (e) { return fallback; } };
// what an enhancement does, as a tooltip: for a whole element, or around the name alone
const enhTip = (name) => (ENHANCEMENTS[name] ? ' title="' + attr(ENHANCEMENTS[name]) + '"' : '');
const enhName = (name) => '<span class="gbEnh"' + enhTip(name) + '>' + esc(name) + '</span>';
const enhChip = (name, rest, cls) => '<span class="' + cls + ' gbEnh"' + enhTip(name) + '>' + esc(name) + ' ' + rest + '</span>';
// the diamond in the colour of an item's rarity, as under Qualities
const diamond = (it) => '<i class="gbDia" style="background:' + (RARITIES[it.quality] || ['', '#888'])[1] + '" title="' + attr(it.q) + '"></i>';
const levelTag = (it) => '<small class="gbLvl" title="Item level">Lvl ' + num(it.l) + '</small>';
const emptyCss = emptyTileCss('#fsbGb', 'gbTile');
// the game's icon of an item's slot (SLOTS is in the order of the game's first nine item types)
const slotIcon = (it) => '<i class="gbSlot" style="' + typeIconStyle(it.slot) + '" title="' + SLOTS[it.slot] + '"></i>';
const cardTip = (it) => 'class="tip-dynamic" data-tipped="fetchitem.php?item_id=' + it.id + '&amp;inv_id=-1&amp;t=2&amp;p=-1"';
const getJson = (data) => new Promise((resolve) => { $.ajax({ url: withFst('/index.php'), data, dataType: 'json', success: resolve, error: () => resolve(null) }); });

// data/gear.json -> the items and sets the search uses
function expand(json) {
  const enh = (list) => list.map(([i, p]) => [json.enh[i], p]);
  const items = json.items.map(([id, n, q, t, l, s, e, set, c]) => ({ id, n, q: QUALITIES[q], t: SLOTS[t], l, s, e: enh(e), set, c: c || 0 }));
  const sets = {};
  Object.keys(json.sets).forEach((k) => { const [n, s, e] = json.sets[k]; sets[k] = { n, s, e: enh(e) }; });
  // where each item is got, and the names that goes by (the form is described in tools/make-gear-data.mjs); the search needs none of it
  const where = { items: new Map(json.items.map((x) => [x[0], x[9] || null])), creatures: json.creatures || {}, shops: json.shops || {}, quests: json.quests || {}, recipes: json.recipes || {} };
  return { items, sets, enh: json.enh.slice().sort((a, b) => a.localeCompare(b)), collected: json.collected, craft: !!json.craft, where };
}

export function initGearBuilder() {
  if (window.top !== window.self || !loadSettings().gearBuilder) return;
  // the profile with "Combat Sets" in its Inventory header is your own
  const header = Array.from(document.querySelectorAll('#profileContainer .innerColumnHeader'))
    .find((h) => /Inventory/.test((h.querySelector('strong') || h).textContent) && /Combat\s*Sets/.test(h.textContent));
  if (!header) return;
  const combatLink = Array.from(header.querySelectorAll('a')).find((a) => /Combat\s*Sets/.test(a.textContent));
  if (!combatLink || document.getElementById('fsbGbOpen')) return;
  const link = document.createElement('a');
  link.id = 'fsbGbOpen';
  link.href = '#';
  link.textContent = 'Loadout Builder';
  combatLink.after(document.createTextNode(' | '), link);

  const css = document.createElement('style');
  css.textContent =
    '#fsbGbOv{position:fixed;left:0;top:0;right:0;bottom:0;z-index:99989;background:color-mix(in srgb, var(--fst-c0a0602, #0a0602) 60%, transparent);}' +
    '#fsbGb{position:fixed;z-index:99990;width:1040px;max-width:calc(100vw - 8px);height:calc(100vh - 40px);display:flex;flex-direction:column;box-sizing:border-box;background:var(--fst-cd6b277, #d6b277);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 0 8px 0 #000;font:12px Arial,sans-serif;text-align:left;}' +
    '#fsbGb *{box-sizing:border-box;}' +
    '#fsbGb .gbHead{cursor:move;user-select:none;touch-action:none;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;background:var(--fst-gold-2, #b79862);font-weight:bold;font-size:13px;border-radius:3px 3px 0 0;}' +
    '#fsbGb .gbHead small{font-weight:normal;font-size:11px;opacity:.85;}' +
    '#fsbGb .gbX{cursor:pointer;background:none;border:0;color:var(--fst-ink, #3b2a14);font-size:18px;line-height:14px;padding:0 2px;}#fsbGb .gbX:hover{color:#8a1f0f;}' +
    '#fsbGb .gbMain{flex:1;min-height:0;display:flex;border-top:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);background:var(--fst-paper-2, #e9d3a0);border-radius:0 0 3px 3px;}' +
    '#fsbGb .gbSide{width:262px;flex:none;display:flex;flex-direction:column;min-height:0;border-right:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}' +
    '#fsbGb .gbOpts{flex:1;overflow-y:auto;padding:4px 8px 8px;}' +
    '#fsbGb .gbGo{padding:8px;border-top:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);display:flex;gap:6px;}' +
    '#fsbGb .gbRes{flex:1;min-width:0;overflow-y:auto;padding:8px;}' +
    '#fsbGb .gbOpts,#fsbGb .gbRes{scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
    '#fsbGb ::-webkit-scrollbar{width:9px;height:9px;}#fsbGb ::-webkit-scrollbar-track{background:var(--fst-gold, #d9b774);border-radius:4px;box-shadow:inset 0 0 2px color-mix(in srgb, var(--fst-dark, #201703) 60%, transparent);}' +
    '#fsbGb ::-webkit-scrollbar-thumb{background:var(--fst-edge, #8a6a38);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;}#fsbGb ::-webkit-scrollbar-thumb:hover{background:var(--fst-ink-3, #6b5230);}' +
    '@media (max-width:720px){#fsbGb .gbMain{flex-direction:column;}#fsbGb .gbSide{width:auto;max-height:55%;border-right:0;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}}' +
    '#fsbGb .gbH{margin:9px 0 3px;font-weight:bold;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);padding-bottom:2px;}' +
    '#fsbGb input[type=number],#fsbGb select{background:var(--fst-paper, #f6e8c4);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:2px 4px;font:12px Arial,sans-serif;}' +
    '#fsbGb input[type=number]{width:70px;}#fsbGb select{width:100%;}' +
    '#fsbGb .gbBtn{cursor:pointer;background:var(--fst-paper-2, #e9d3a0);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:2px 9px;font:12px Arial,sans-serif;box-shadow:0 0 2px #00000066;}' +
    '#fsbGb .gbBtn:hover{background:var(--fst-cf6e6bd, #f6e6bd);}#fsbGb .gbBtn:disabled{opacity:.5;cursor:default;}' +
    '#fsbGb .gbBtn.go{flex:1;padding:5px 9px;font-weight:bold;background:#c9dc9a;}#fsbGb .gbBtn.go:hover:not(:disabled){background:#d6e8a8;}' +
    '#fsbGb .gbSeg{display:flex;}#fsbGb .gbSeg button{flex:1;border-radius:0;box-shadow:none;}#fsbGb .gbSeg button:first-child{border-radius:3px 0 0 3px;}#fsbGb .gbSeg button:last-child{border-radius:0 3px 3px 0;border-left:0;}' +
    '#fsbGb .gbSeg button.on{background:var(--fst-gold-2, #b79862);font-weight:bold;}' +
    '#fsbGb .gbSw{display:flex;align-items:center;gap:6px;margin-top:7px;cursor:pointer;}' +
    '#fsbGb .gbRars{display:flex;gap:4px;}' +
    '#fsbGb .gbRar{display:inline-flex;align-items:center;justify-content:center;width:24px;height:22px;padding:0;cursor:pointer;background:none;border:1px solid transparent;border-radius:3px;}' +
    '#fsbGb .gbDia{display:block;flex:none;width:9px;height:9px;transform:rotate(45deg);box-shadow:0 0 0 1px #000;}#fsbGb .gbRar .gbDia{width:11px;height:11px;}' +
    '#fsbGb .gbEnh{cursor:help;}' +
    '#fsbGb .gbRar:hover{background:var(--fst-paper-1, #f3e2b8);}#fsbGb .gbRar.on{background:var(--fst-gold-2, #b79862);border-color:color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);}' +
    '#fsbGb ol,#fsbGb ul{list-style:none;margin:0;padding:0;}' +
    '#fsbGb .gbOrder li,#fsbGb .gbExcl li{display:flex;align-items:center;gap:5px;margin-bottom:3px;padding:2px 4px 2px 6px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:3px;}' +
    '#fsbGb .gbOrder li{cursor:grab;}#fsbGb .gbOrder li.drag{opacity:.45;}#fsbGb .gbOrder li.over{border-color:#3f7a12;box-shadow:0 0 0 1px #3f7a12;}' +
    '#fsbGb .gbGrip{opacity:.5;letter-spacing:-1px;}#fsbGb .gbOrder b,#fsbGb .gbExcl b{flex:1;min-width:0;font-weight:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '#fsbGb .gbW{font-size:10px;opacity:.75;}' +
    '#fsbGb .gbMini{cursor:pointer;background:none;border:0;color:var(--fst-ink-4, #5a3a10);font:11px Arial,sans-serif;padding:0 2px;}#fsbGb .gbMini:hover{color:#8a1f0f;}#fsbGb .gbMini:disabled{opacity:.25;cursor:default;color:var(--fst-ink-4, #5a3a10);}' +
    '#fsbGb .gbNote{opacity:.8;line-height:1.35;margin-top:4px;}' +
    '#fsbGb .gbMsg{padding:24px 12px;text-align:center;line-height:1.5;}#fsbGb .gbMsg.bad{color:#a00000;}' +
    '#fsbGb .gbWarn{margin-bottom:7px;padding:4px 7px;background:var(--fst-cf6dc9a, #f6dc9a);border:1px solid var(--fst-ca8741a, #a8741a);border-radius:3px;}' +
    '#fsbGb .gbStatus{margin-bottom:6px;opacity:.85;}' +
    '#fsbGb .gbCard{margin-bottom:10px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;}' +
    '#fsbGb .gbTop{display:flex;flex-wrap:wrap;align-items:center;gap:3px 12px;padding:4px 8px;background:var(--fst-gold-3, #c9a869);border-radius:3px 3px 0 0;}' +
    '#fsbGb .gbTop>b{font-size:13px;}' +
    '#fsbGb tr:hover td{background:var(--fst-cf9efd2, #f9efd2);}' +
    '#fsbGb .gbBody{display:flex;align-items:flex-start;gap:14px;padding:8px 10px;}' +
    '#fsbGb .gbSum{flex:1;min-width:0;line-height:1.6;}#fsbGb .gbSum details{padding:2px 0 0;}' +
    '#fsbGb .gbGear{display:grid;flex:none;grid-template-columns:repeat(3,60px);gap:10px;align-items:center;justify-items:center;padding:2px;}' +
    '#fsbGb .gbTile{position:relative;display:flex;align-items:center;justify-content:center;width:60px;height:60px;border-radius:2px;background:rgba(70,76,84,.25);box-shadow:inset 0 0 0 1px rgba(70,76,84,.45),0 1px 2px rgba(0,0,0,.3);}' +
    '#fsbGb .gbTile.tall{height:90px;}#fsbGb .gbTile.small{width:45px;height:45px;}#fsbGb .gbTile img{display:block;max-width:100%;max-height:100%;cursor:help;}' +
    '#fsbGb .gbTile .gbDia{position:absolute;left:50%;top:-2px;margin-left:-4.5px;z-index:1;cursor:help;}' +
    '#fsbGb .gbTile.empty{background:rgba(0,0,0,.08);box-shadow:inset 0 0 0 1px rgba(0,0,0,.2);cursor:help;}' + emptyCss +
    '#fsbGb button.gbTile.add{padding:0;margin:0;border:0;cursor:pointer;}#fsbGb button.gbTile.add:hover,#fsbGb button.gbTile.add:focus-visible{background:rgba(63,122,18,.18);box-shadow:inset 0 0 0 1px #3f7a12;outline:0;}' +
    '#fsbGb .gbTile.out{background:rgba(160,0,0,.18);box-shadow:inset 0 0 0 1px #a00000;}#fsbGb .gbTile.out img{opacity:.35;}' +
    '#fsbGb .gbTile.same img,#fsbGb .gbTile.same .gbDia{opacity:.4;}#fsbGb .gbTile.hl{box-shadow:0 0 0 2px #3f7a12,0 0 6px #3f7a12;}' +
    '#fsbGb .gbTile button{position:absolute;top:-5px;z-index:1;margin:0;}#fsbGb .gbTile .gbInfo{right:-4px;}' +
    '#fsbGb .gbTile .gbDrop{left:-4px;width:15px;height:15px;padding:0;cursor:pointer;background:var(--fst-paper-2, #e9d3a0);color:#7a1f0f;border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:50%;font:bold 12px/12px Arial,sans-serif;box-shadow:0 0 2px #00000066;}#fsbGb .gbTile .gbDrop:hover{background:var(--fst-cfff1c9, #fff1c9);}#fsbGb .gbTile .gbDrop:disabled{display:none;}' +
    '#fsbGb [data-hl]{cursor:default;}' +
    '#fsbGb .gbSets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:6px;margin-top:3px;}#fsbGb .gbCmp .gbSets{grid-template-columns:minmax(0,1fr);}' +
    '#fsbGb .gbSet{background:var(--fst-cefdcae, #efdcae);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:4px;line-height:1.35;}#fsbGb .gbSet.out{opacity:.6;}#fsbGb .gbSet.out li span{text-decoration:line-through;}' +
    '#fsbGb .gbSetHead{display:flex;align-items:baseline;gap:5px;padding:2px 6px;background:var(--fst-ce3cb94, #e3cb94);border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);border-radius:3px 3px 0 0;}#fsbGb .gbSetHead>b{flex:1;min-width:0;overflow-wrap:anywhere;}#fsbGb .gbSetHead>.gbSetName{cursor:help;}' +
    '#fsbGb .gbSet ul{padding:2px 6px 3px;}#fsbGb .gbSet li{display:flex;align-items:center;gap:7px;padding:1px 0 1px 2px;}#fsbGb .gbSet li span{min-width:0;overflow-wrap:anywhere;cursor:help;}#fsbGb .gbSet li .gbInfo{flex:none;margin-left:-1px;}#fsbGb .gbSet li .gbLvl{flex:none;margin-left:auto;font-size:10px;opacity:.75;white-space:nowrap;cursor:default;}#fsbGb .gbSet li .gbLvl~*{margin-left:0;}' +
    '#fsbGb .gbSlot{display:block;flex:none;width:18px;height:18px;margin-right:-2px;cursor:help;}' +
    '#fsbGb .gbPair{display:flex;flex-wrap:wrap;justify-content:space-around;gap:12px;padding:8px;}#fsbGb .gbPair>div{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;}#fsbGb .gbPair>div>b{max-width:220px;overflow-wrap:anywhere;text-align:center;}' +
    '@media (max-width:720px){#fsbGb .gbBody{flex-direction:column;}#fsbGb .gbBody .gbGear{align-self:center;}#fsbGb .gbBody .gbSum{flex:none;width:100%;}#fsbGb .gbSets{grid-template-columns:minmax(0,1fr);}}' +
    '#fsbGb .gbChip{display:inline-block;margin:0 4px 2px 0;padding:0 6px;background:var(--fst-paper-2, #e9d3a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:9px;line-height:17px;white-space:nowrap;}' +
    '#fsbGb .gbChip .waste{color:var(--fst-ca0480a, #a0480a);}' +
    '#fsbGb table{width:100%;border-collapse:collapse;}#fsbGb td{padding:2px 6px;border-bottom:1px solid color-mix(in srgb, var(--fst-dark, #201703) 13.3%, transparent);vertical-align:middle;}' +
    '#fsbGb .gbInfo{display:inline-block;width:15px;height:15px;padding:0;vertical-align:middle;cursor:pointer;background:var(--fst-paper-2, #e9d3a0);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:50%;font:italic bold 11px/13px Georgia,serif;text-align:center;box-shadow:0 0 2px #00000066;}' +
    '#fsbGb .gbInfo:hover{background:var(--fst-cfff1c9, #fff1c9);}#fsbGb .gbInfo:focus-visible{outline:1px dotted var(--fst-ink, #3b2a14);outline-offset:2px;}' +
    '#fsbGb .gbPopOv{position:absolute;left:0;top:0;right:0;bottom:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:12px;background:color-mix(in srgb, var(--fst-c0a0602, #0a0602) 45%, transparent);border-radius:3px;}' +
    '#fsbGb .gbPop{display:flex;flex-direction:column;width:540px;max-width:100%;max-height:100%;background:var(--fst-paper-2, #e9d3a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 0 10px 0 #000;}' +
    '#fsbGb .gbPopHead{display:flex;align-items:center;gap:8px;padding:6px 8px;background:var(--fst-gold-3, #c9a869);border-radius:3px 3px 0 0;}#fsbGb .gbPopHead img{flex:none;width:32px;height:32px;object-fit:contain;}' +
    '#fsbGb .gbPopHead div{flex:1;min-width:0;}#fsbGb .gbPopHead b{font-size:13px;overflow-wrap:anywhere;}#fsbGb .gbPopHead small{display:block;opacity:.8;}' +
    '#fsbGb .gbPopBody{overflow-y:auto;padding:0 10px 10px;line-height:1.4;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
    '#fsbGb .gbPopBody li{margin-bottom:4px;padding:3px 7px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);border-radius:3px;overflow-wrap:anywhere;}#fsbGb .gbPopBody li small{display:block;opacity:.75;}' +
    '#fsbGb .gbPopBody li ul{margin-top:3px;}#fsbGb .gbPopBody li li{background:var(--fst-cefdcae, #efdcae);}#fsbGb .gbPopBody .gbH2{margin:5px 0 2px;font-weight:bold;opacity:.85;}' +
    '#fsbGb .gbLk{display:inline-block;margin-left:5px;padding:0 5px;vertical-align:baseline;background:var(--fst-paper-2, #e9d3a0);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;color:var(--fst-ink, #3b2a14);font:bold 10px/14px Arial,sans-serif;text-decoration:none;white-space:nowrap;}#fsbGb .gbLk:hover{background:var(--fst-cfff1c9, #fff1c9);color:var(--fst-ink, #3b2a14);text-decoration:none;}' +
    '#fsbGb .gbPopBody table{background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 20%, transparent);}#fsbGb .gbPopBody th{padding:2px 6px;background:var(--fst-cd9bd82, #d9bd82);text-align:right;font-size:11px;}#fsbGb .gbPopBody th:first-child{text-align:left;}#fsbGb .gbPopBody td.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;}#fsbGb .gbPopBody td.full{font-weight:bold;}' +
    '#fsbGb .gbPopBody .gbPiece{display:inline-block;margin:0 4px 3px 0;padding:0 6px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:9px;line-height:17px;}#fsbGb .gbPopBody .gbPiece.me{background:var(--fst-cd9bd82, #d9bd82);font-weight:bold;}' +
    '#fsbGb details{padding:3px 8px 5px;}#fsbGb summary{cursor:pointer;color:var(--fst-ink-4, #5a3a10);}' +
    '#fsbGb .gbTools{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;}#fsbGb .gbPick{display:inline-flex;align-items:center;gap:5px;cursor:pointer;}' +
    '#fsbGb .gbCard.picked{border-color:#3f7a12;box-shadow:0 0 0 1px #3f7a12;}' +
    '#fsbGb .gbPicked{position:sticky;top:-8px;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;margin:0 0 7px;padding:6px 8px;background:var(--fst-cdfc488, #dfc488);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;box-shadow:0 2px 5px #00000044;}' +
    '#fsbGb .gbPicked .gbBtn.go{flex:none;padding:2px 12px;}' +
    '#fsbGb .gbViews{display:flex;max-width:420px;margin-bottom:8px;}' +
    '#fsbGb .gbName{width:200px;max-width:100%;background:var(--fst-paper, #f6e8c4);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:2px 5px;font:12px Arial,sans-serif;}' +
    '#fsbGb .gbEdit{display:inline-flex;flex-wrap:wrap;align-items:center;gap:5px;}#fsbGb .gbDone{color:#2f6a0a;font-weight:bold;}' +
    '#fsbGb .gbBar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:8px;}#fsbGb .gbBar b{margin-right:6px;font-size:13px;}#fsbGb .gbBar .gbBtn.go{flex:none;padding:3px 16px;}' +
    '#fsbGb .gbList li{display:flex;align-items:center;gap:8px;margin-bottom:4px;padding:4px 8px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 33.3%, transparent);border-radius:3px;cursor:pointer;}' +
    '#fsbGb .gbList li label{display:flex;flex:1;min-width:0;align-items:center;gap:8px;cursor:pointer;}#fsbGb .gbList li b{overflow-wrap:anywhere;}#fsbGb .gbList li small{opacity:.75;}' +
    '#fsbGb textarea{display:block;width:100%;height:90px;margin-bottom:8px;resize:vertical;background:var(--fst-paper, #f6e8c4);color:var(--fst-ink, #3b2a14);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:3px;padding:4px 6px;font:11px Consolas,monospace;scrollbar-width:thin;scrollbar-color:var(--fst-edge, #8a6a38) var(--fst-gold, #d9b774);}' +
    '#fsbGb .gbCmpTop{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;}' +
    '#fsbGb .gbCmp{margin-bottom:10px;background:var(--fst-paper, #f6e8c4);border:1px solid color-mix(in srgb, var(--fst-dark, #201703) 58.8%, transparent);border-radius:4px;table-layout:fixed;}' +
    '#fsbGb .gbCmp th{padding:3px 6px;background:var(--fst-gold-3, #c9a869);text-align:left;font-size:12px;border:0;}#fsbGb .gbCmp td{overflow-wrap:anywhere;}' +
    '#fsbGb .gbCmp .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;}#fsbGb .gbCmp th.num{text-align:right;}' +
    '#fsbGb .gbCmp .up{color:#2f6a0a;font-weight:bold;}#fsbGb .gbCmp .down{color:#a00000;font-weight:bold;}#fsbGb .gbCmp .none{opacity:.45;}' +
    '#fsbGb .gbCmp tr.key td:first-child{font-weight:bold;}#fsbGb .gbCmp tr.same td{opacity:.6;}' + BONUS_CSS + CUSTOM_CSS;
  document.head.appendChild(css);
  useToggleStyle();

  const opts = readJson(OPT_KEY, { min: '', max: '', qualities: [], source: 'all', worn: true, preferSets: false, upgraded: false, mode: 'stats', statOrder: STAT_NAMES.slice(), enhOrder: [] });
  const excl = readJson(EXCL_KEY, { items: [], sets: [] }); // [[id, name], ...]
  const saveOpts = () => remember(OPT_KEY, JSON.stringify(opts));
  const bonus = createBonuses({
    attr, num, opts, toggleHtml, enhChip, box: () => box,
    // a switch or a level changed (`save`), or something was read: the panel and every total follow
    changed: (save) => { if (save) saveOpts(); redrawAll(); },
  });
  const saveExcl = () => remember(EXCL_KEY, JSON.stringify(excl));

  let box = null;
  let overlay = null;
  let pageLock = null;
  let data = null; // data/gear.json
  let guild = null; // { items, names, me }
  let worker = null;
  let running = 0; // the id of the search that is running
  let runs = 0;
  let timer = 0;
  let shown = null; // { result, ran: what it was made with }
  let picks = []; // the loadouts picked for comparing ('f' + index of a found one, 's' + id of a saved one), at most two
  let view = 'found'; // or 'saved'
  let editing = null; // { key, what: 'name' (saving a found one, or renaming a saved one) | 'delete', text } on one card
  // in place of the saved loadouts while exporting { mode: 'export', chosen: Set of ids, note } or importing
  // { mode: 'import', text, found (what the text holds) | null, skipped, chosen: Set of places in found, error }
  let transfer = null;
  let notice = ''; // said once above the saved loadouts, after an import
  let popFrom = null; // while the pop-up about an item is open: what was clicked to open it
  let compare = null; // { sides: [side, side] } while two are shown side by side; a side is { title, loadout, unknown, equipped }
  let listTop = 0; // where the list was scrolled to before comparing
  let problem = '';
  let combat = null; // the game's Combat Sets as loadout entries (see convertCombat): null before they are read, 'loading', 'failed'

  const q = (sel) => box && box.querySelector(sel);
  const hasId = (list, id) => list.some((x) => x[0] === id);

  // ---------- the saved loadouts: [{ id, name, items: [item id or 0, one for each slot], free: [slots], date }] ----------
  // read each time, as another tab may have changed them
  const savedList = () => { try { const list = JSON.parse(recall(SAVED_KEY) || '[]'); return Array.isArray(list) ? list : []; } catch (e) { return []; } };
  const keepSaved = (list) => remember(SAVED_KEY, JSON.stringify(list));
  const idsOf = (loadout) => SLOTS.map((x, i) => (loadout.items[i] ? loadout.items[i].id : 0));
  const savedAs = (loadout, list) => { const ids = idsOf(loadout).join(); return list.find((x) => x.items.join() === ids); };

  // what the next search would use, to tell whether anything changed since the one on screen
  const wanted = () => ({ opts: Object.assign(JSON.parse(JSON.stringify(opts)), { upgraded: !!(data && data.craft && opts.upgraded), boost: bonus.boost() }), items: excl.items.map((x) => x[0]), sets: excl.sets.map((x) => x[0]) });
  function changes() {
    if (!shown) return 0;
    const now = wanted();
    const diff = (a, b) => a.filter((x) => !b.includes(x)).length + b.filter((x) => !a.includes(x)).length;
    const other = Object.keys(now.opts).filter((k) => k !== 'bonus' && !(k === 'worn' && now.opts.source !== 'guild') && !(k === 'enhOrder' && now.opts.mode === 'stats')
      && !(k === 'statOrder' && now.opts.mode === 'enhOnly') &&JSON.stringify(now.opts[k]) !== JSON.stringify(shown.ran.opts[k])).length;
    return diff(now.items, shown.ran.items) + diff(now.sets, shown.ran.sets) + other;
  }

  function drawGo() {
    const el = q('.gbGo');
    if (!el) return;
    if (running) { el.innerHTML = '<button type="button" class="gbBtn go" disabled>Searching...</button><button type="button" class="gbBtn" data-act="stop">Stop</button>'; return; }
    const n = changes();
    const label = !shown ? 'Find loadouts' : n ? 'Regenerate (' + n + (n === 1 ? ' change)' : ' changes)') : 'Regenerate';
    el.innerHTML = '<button type="button" class="gbBtn go" data-act="find"' + (!data || (shown && !n) ? ' disabled' : '') + '>' + label + '</button>';
  }

  // ---------- the options ----------
  const seg = (key, list) => '<div class="gbSeg">' + list.map(([v, label]) => '<button type="button" class="gbBtn' + (opts[key] === v ? ' on' : '') + '" data-seg="' + key + '" data-v="' + v + '">' + label + '</button>').join('') + '</div>';
  const toggle = (key, label, tip) => '<label class="gbSw"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + toggleHtml('data-sw="' + key + '"', opts[key]) + '<span>' + label + '</span></label>';
  const fromGuild = (name) => {
    const b = bonus.boost();
    const v = (b && b.enh[name]) || 0;
    return v ? ' <small class="gbW" title="' + (v >= capOf(b, name) ? 'Your guild gives all of it: gear adds nothing' : 'Given by your guild') + '">guild ' + (v >= capOf(b, name) ? 'full' : v + '%') + '</small>' : '';
  };
  const orderList = (key, names, removable) => '<ol class="gbOrder" data-list="' + key + '">' + names.map((n, i) => '<li draggable="true" data-name="' + esc(n) + '"><span class="gbGrip">&#8942;&#8942;</span><b' + (key === 'enhOrder' ? ' class="gbEnh"' + enhTip(n) : '') + '>' + esc(key === 'statOrder' ? n[0].toUpperCase() + n.slice(1) : n) + (key === 'enhOrder' ? fromGuild(n) : '') + '</b><span class="gbW" title="Weight">&times;' + (names.length - i) + '</span>' +
    '<button type="button" class="gbMini" data-move="-1" title="Move up"' + (i ? '' : ' disabled') + '>&#9650;</button><button type="button" class="gbMini" data-move="1" title="Move down"' + (i < names.length - 1 ? '' : ' disabled') + '>&#9660;</button>' +
    (removable ? '<button type="button" class="gbMini" data-act="dropEnh" title="Remove">&times;</button>' : '') + '</li>').join('') + '</ol>';
  const exclList = (kind, label) => (excl[kind].length ? '<div class="gbNote">' + label + '</div><ul class="gbExcl">' + excl[kind].map((x) => '<li><b>' + esc(x[1]) + '</b><button type="button" class="gbMini" data-restore="' + kind + '" data-id="' + x[0] + '">restore</button></li>').join('') + '</ul>' : '');

  function drawSide() {
    const el = q('.gbOpts');
    if (!el) return;
    const top = el.scrollTop;
    const enhMode = opts.mode !== 'stats';
    el.innerHTML = '<div class="gbH">Item level</div><input type="number" min="1" data-num="min" placeholder="min" value="' + esc(opts.min) + '"> &ndash; <input type="number" min="1" data-num="max" placeholder="max" value="' + esc(opts.max) + '">' +
      '<div class="gbH">Qualities <span class="gbW">(none picked = all)</span></div><div class="gbRars">' + RARITIES.map((r, i) => '<button type="button" class="gbRar' + (opts.qualities.includes(i) ? ' on' : '') + '" data-rar="' + i + '" title="' + r[0] + '"><i class="gbDia" style="background:' + r[1] + '"></i></button>').join('') + '</div>' +
      '<div class="gbH">Items from</div>' + seg('source', [['all', 'All items'], ['guild', 'Guild tagged']]) +
      (opts.source === 'guild' ? toggle('worn', 'Include gear others are wearing') : '') +
      (!data || data.craft ? toggle('upgraded', 'Fully upgraded', 'Counts every item as five times hell forged and perfectly crafted. The loadouts shown are re-totalled at once; Regenerate also ranks them again.') : '') +
      toggle('preferSets', 'Prefer complete sets', 'First as many slots as possible filled by complete sets, then as many sets as possible, then the best score. Without it, set bonuses still count.') +
      '<div class="gbH">Rank by</div><select data-mode>' + MODES.map(([v, l]) => '<option value="' + v + '"' + (opts.mode === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' +
      (enhMode ? '<div class="gbH">Enhancements <span class="gbW">(counted up to their limit)</span></div>' + orderList('enhOrder', opts.enhOrder, true) +
        '<select data-add><option value="">Add an enhancement...</option>' + (data ? data.enh.filter((n) => !opts.enhOrder.includes(n)).map((n) => '<option>' + esc(n) + '</option>').join('') : '') + '</select>' : '') +
      (opts.mode !== 'enhOnly' ? '<div class="gbH">Stat importance <span class="gbW">(drag to reorder)</span></div>' + orderList('statOrder', opts.statOrder, false) : '') +
      '<div class="gbH">Added to the totals</div>' + bonus.html() +
      (excl.items.length || excl.sets.length ? '<div class="gbH">Excluded <button type="button" class="gbMini" data-act="clearExcl">clear all</button></div>' + exclList('sets', 'Sets') + exclList('items', 'Items') : '');
    el.scrollTop = top;
    drawGo();
  }

  // ---------- the builds ----------
  const setName = (id) => (data.sets[id] ? data.sets[id].n : 'Set ' + id);
  const infoButton = (it) => '<button type="button" class="gbInfo" data-about="' + it.id + '" title="About this item" aria-label="' + attr('About ' + it.n) + '">i</button>';

  // the buttons of a card, or the box that has taken their place (a name to type, or "really delete?")
  function tools(b, key, saved) {
    if (editing && editing.key === key) {
      if (editing.what === 'delete') return '<span class="gbEdit">Delete this saved loadout? <button type="button" class="gbBtn" data-act="deleteYes">Delete</button><button type="button" class="gbBtn" data-act="cancelEdit">Keep</button></span>';
      if (editing.what === 'replace') return '<span class="gbEdit">You already have a loadout called <b>' + esc(editing.other) + '</b>. Replace it?<button type="button" class="gbBtn" data-act="replaceYes">Replace</button><button type="button" class="gbBtn" data-act="otherName">Change name</button></span>';
      return (editing.error ? '<span class="gbWarn" role="alert">' + esc(editing.error) + '</span>' : '') + '<span class="gbEdit"><input type="text" class="gbName" maxlength="' + NAME_MAX + '" value="' + attr(editing.text) + '" aria-label="Name of the loadout"><button type="button" class="gbBtn" data-act="nameOk">' + (saved && !saved.combat ? 'Rename' : 'Save') + '</button><button type="button" class="gbBtn" data-act="cancelEdit">Cancel</button></span>';
    }
    const picked = picks.includes(key);
    let own = '';
    if (saved && !saved.combat) own = '<button type="button" class="gbBtn" data-act="rename" data-key="' + key + '">Rename</button><button type="button" class="gbBtn" data-act="delete" data-key="' + key + '">Delete</button>';
    else {
      const was = savedAs(b, savedList());
      own = was ? '<span class="gbDone" title="' + attr('Saved as ' + was.name) + '">&#10003; Saved</span>' : '<button type="button" class="gbBtn" data-act="save" data-key="' + key + '" title="Keeps this loadout in the Loadout Builder. The game&#39;s Combat Sets are not changed.">Save Loadout</button>';
    }
    own = '<button type="button" class="gbBtn" data-act="customize" data-key="' + key + '" title="Opens a copy in the Customizer, to change it">Customize</button>' + own;
    return '<label class="gbPick" title="Pick two loadouts to see them side by side">' + toggleHtml('data-pickb="' + key + '"', picked) + 'Compare</label><button type="button" class="gbBtn" data-act="vsWorn" data-key="' + key + '">Compare with equipped</button>' + own;
  }

  // what a set adds with all of its items equipped: its stats, as text
  const setStats = (set) => STAT_LABELS.map((label, i) => (set.s[i] ? label + ' ' + (set.s[i] > 0 ? '+' : '') + num(set.s[i]) : '')).filter(Boolean);
  // those and its enhancements, as the game's tooltip (data-tipped takes HTML)
  function setTip(id) {
    const set = data.sets[id];
    if (!set) return '';
    const lines = setStats(set).map(esc).concat(set.e.map(([n, p]) => esc(n) + ' ' + p + '%'));
    return ' class="gbSetName tip-static" data-tipped="' + attr('<b>Set bonus, with all of its items:</b><br>' + (lines.join('<br>') || 'None listed.')) + '"';
  }

  // the items of a loadout in boxes: one for each complete set, and one for those that are in none ('' without items).
  // `cls(set)` and `tools(set)`: more classes for a set's box, and what comes after its name. data-hl: the items a box lights up.
  function itemBoxes(b, cls, tools) {
    const box1 = (name, items, more, after, tip) => '<div class="gbSet' + more + '" data-hl="' + items.map((it) => it.id).join(' ') + '"><div class="gbSetHead"><b' + tip + '>' + name + '</b><span class="gbW">' + items.length + (items.length === 1 ? ' item' : ' items') + '</span>' + after + '</div><ul>' +
      items.map((it) => '<li>' + slotIcon(it) + diamond(it) + '<span ' + cardTip(it) + '>' + esc(it.n) + '</span>' + infoButton(it) + levelTag(it) + '</li>').join('') + '</ul></div>';
    const loose = GRID.map((i) => b.items[i]).filter((it) => it && !b.sets.some((x) => x.id === it.set));
    const all = b.sets.map((x) => box1(esc(x.n), b.items.filter((it) => it && it.set === x.id), cls(x), tools(x), setTip(x.id))).join('') +
      (loose.length ? box1('Not in a complete set', loose, '', '', '') : '');
    return all ? '<div class="gbSets">' + all + '</div>' : '';
  }

  // a loadout laid out like the gear you wear. `extra(item, slot)` gives a tile's classes and buttons, `none(slot)` says why one is empty.
  // With `adds(slot)` (its attributes), an empty slot is a button.
  function gearGrid(items, none, extra, adds) {
    return '<div class="gbGear">' + GRID.map((i) => {
      const it = items[i];
      const size = TALL.includes(SLOTS[i]) ? ' tall' : SMALL.includes(SLOTS[i]) ? ' small' : '';
      const empty = ' class="gbTile empty at' + SLOTS[i] + size + (adds ? ' add' : '') + '" title="' + attr(SLOTS[i] + ': ' + none(i)) + '"';
      if (!it) return adds ? '<button type="button"' + empty + adds(i) + '></button>' : '<div' + empty + '></div>';
      const x = extra(it, i);
      return '<div class="gbTile' + size + x.cls + '"' + ' data-item="' + it.id + '"><img src="' + CDN + 'items/' + it.id + '.gif" alt="' + attr(SLOTS[i] + ': ' + it.n) + '" ' + cardTip(it) + '>' +
        diamond(it) + infoButton(it) + x.buttons + '</div>';
    }).join('') + '</div>';
  }

  // a found loadout, or with `saved` (its entry in the list) a saved one: that has no buttons that change the search
  function card(b, key, title, saved) {
    const grid = gearGrid(b.items,
      (i) => (b.free.includes(i) ? 'free, nothing here helps' : saved && saved.items[i] ? 'an item that is no longer in the item data' : saved ? 'no item' : 'no item fits your filters'),
      (it) => {
        if (saved) return { cls: '', buttons: '' };
        const gone = hasId(excl.items, it.id);
        const bySet = !!(it.set && hasId(excl.sets, it.set));
        const label = gone ? 'Allow this item again' : 'Exclude this item';
        return { cls: gone || bySet ? ' out' : '', buttons: '<button type="button" class="gbDrop" data-xitem="' + it.id + '" data-name="' + attr(it.n) + '" title="' + label + '" aria-label="' + attr(label + ': ' + it.n) + '"' + (bySet ? ' disabled' : '') + '>' + (gone ? '&#8634;' : '&times;') + '</button>' };
      });
    const stats = STAT_LABELS.map((label, i) => (b.stats[i] || i < 4 ? '<span class="gbChip">' + label + ' <b>' + num(b.stats[i]) + '</b></span>' : '')).join('');
    const chosen = b.chosen.length ? '<div>' + b.chosen.map((c) => enhChip(c.name, '<b>' + c.counted + '%</b>' + (c.wasted ? ' <span class="waste">(' + c.wasted + '% wasted)</span>' : ''), 'gbChip')).join('') + '</div>' : '';
    const isOut = (x) => !saved && hasId(excl.sets, x.id);
    const boxes = itemBoxes(b, (x) => (isOut(x) ? ' out' : ''),
      (x) => (saved ? '' : '<button type="button" class="gbMini" data-xset="' + x.id + '">' + (isOut(x) ? 'undo' : 'exclude') + '</button>'));
    const all = Object.keys(b.enh).sort((x, y) => b.enh[y] - b.enh[x] || x.localeCompare(y)).map((n) => enhChip(n, b.enh[n] + '%', 'gbChip')).join('');
    return '<div class="gbCard' + (picks.includes(key) ? ' picked' : '') + '"><div class="gbTop"><b>' + esc(title) + '</b>' + (saved && saved.date ? '<span class="gbW">saved ' + esc(saved.date) + '</span>' : '') +
      (saved && saved.combat && (saved.count < SLOTS.length || saved.unknown.length) ? '<span class="gbWarn" style="margin:0">' + (saved.count < SLOTS.length ? 'Incomplete: ' + saved.count + ' of ' + SLOTS.length + ' items. ' : '') + (saved.lost.length ? 'Lost: ' + saved.lost.map((id) => { const it = preparedFor(false).byId.get(id); return esc(it ? it.n : 'item ' + id); }).join(', ') + '. ' : '') + (saved.unknown.length ? saved.unknown.length + (saved.unknown.length === 1 ? ' item is' : ' items are') + ' not in the item data and left out of the totals.' : '') + '</span>' : '') +
      (b.sets.length ? '<span>' + b.sets.length + (b.sets.length === 1 ? ' complete set, ' : ' complete sets, ') + b.setSlots + ' of 9 slots</span>' : '') +
      '<span class="gbTools">' + tools(b, key, saved) + '</span></div>' +
      '<div class="gbBody">' + grid + '<div class="gbSum">' + chosen + '<div>' + stats + '</div>' + boxes +
      (all ? '<details data-build="' + key + '"><summary>All enhancements</summary><div>' + all + '</div></details>' : '') + '</div></div></div>';
  }

  // ---------- totals ----------
  // the items as they are in the data, or fully upgraded
  function preparedFor(up) {
    if (!data.prepared) data.prepared = {};
    if (!data.prepared[up]) data.prepared[up] = prepareData(up ? data.items.map(upgrade) : data.items, data.sets);
    return data.prepared[up];
  }
  const isUpgraded = () => !!(data && data.craft && opts.upgraded);
  // what loadouts are totalled with: what the last search ranked by (before any search, what the panel says), and what the switches
  // add now
  const viewOpts = () => (shown ? Object.assign({}, shown.ran.opts, { boost: bonus.boost() }) : wanted().opts);
  // a found loadout, totalled as the switches say now (the search may have ranked it with others)
  function totalled(b) {
    const up = isUpgraded();
    if (up === !!shown.ran.opts.upgraded && JSON.stringify(bonus.boost()) === JSON.stringify(shown.ran.opts.boost)) return b;
    const p = preparedFor(up);
    return evaluate(p, b.items.map((it) => (it ? p.byId.get(it.id) : null)), viewOpts(), b.free);
  }
  // a saved one has only its item ids: it is totalled from the item data as it is now
  function savedTotal(entry) {
    const p = preparedFor(isUpgraded());
    return evaluate(p, SLOTS.map((x, i) => p.byId.get(entry.items[i]) || null), viewOpts(), entry.free || []);
  }
  // the loadout a key stands for, or null when it is gone
  function byKey(key) {
    if (key === 'c') return data ? custom.side() : null;
    if (key[0] === 'f') {
      const b = shown && shown.result.builds[+key.slice(1)];
      return b ? { title: 'Loadout ' + (+key.slice(1) + 1), loadout: () => totalled(b), unknown: [] } : null;
    }
    if (key[0] === 'g') {
      const set = Array.isArray(combat) && combat.find((x) => 'g' + x.id === key);
      return set ? { title: set.name, combat: set, loadout: () => savedTotal(set), unknown: set.unknown } : null;
    }
    const entry = savedList().find((x) => 's' + x.id === key);
    if (!entry) return null;
    return { title: entry.name, entry, loadout: () => savedTotal(entry), unknown: entry.items.filter((id) => id && !preparedFor(false).byId.has(id)) };
  }

  // ---------- comparing ----------
  function pickedBar() {
    const names = picks.slice().sort().map(byKey).filter(Boolean).map((x) => x.title);
    if (!names.length) return '';
    return '<div class="gbPicked"><span>' + esc(names.join(' and ')) + (names.length === 2 ? ' picked.' : ' picked: pick one more.') + '</span>' +
      '<button type="button" class="gbBtn go" data-act="vsPicked"' + (names.length === 2 ? '' : ' disabled') + '>Compare them</button><button type="button" class="gbBtn" data-act="unpick">Clear</button></div>';
  }

  const buildSide = (key) => ({ key });

  // what you wear now, as the game reports it: [{ b: item id, ca: craft bonus, ha: hell forge bonus, hf: times forged }, ...]
  async function wornSide() {
    const res = await new Promise((resolve) => { $.ajax({ url: withFst('/app.php?cmd=profile&subcmd=loadinventory&browser=1&v=9'), dataType: 'json', success: resolve, error: () => resolve(null) }); });
    const worn = res && res.r && res.r.equipment;
    if (!worn) throw new Error('your equipped items could not be loaded');
    return { worn: Array.isArray(worn) ? worn : Object.values(worn) };
  }
  // the game's numbers for the stats in a craft or hell forge bonus -> their place in an item's stats
  const BONUS_STAT = { 0: 0, 1: 1, 2: 2, 3: 4, 4: 3, 5: 5 };
  // an equipped item with the craft and hell forge it really has
  function asWorn(item, o) {
    const stats = item.s.slice();
    const up = [o.ca, o.ha].map((list) => { // craft, hell forge
      const part = item.s.map(() => 0);
      (list || []).forEach((x) => { const i = BONUS_STAT[x.id]; if (i !== undefined) part[i] += Number(x.value) || 0; });
      part.forEach((v, i) => { stats[i] += v; });
      return part;
    });
    return Object.assign({}, item, { s: stats, up, e: item.e.map(([n, p]) => [n, p + (FORGE_ENH * (Number(o.hf) || 0)) / 5]) });
  }
  // a side of the comparison, totalled the same way for both. With "Fully upgraded" off, what you wear counts at base values too.
  function sideOf(side) {
    if (side.key !== undefined) {
      const x = byKey(side.key);
      return { title: x.title, loadout: x.loadout(), unknown: x.unknown, equipped: false };
    }
    const real = isUpgraded();
    const p = preparedFor(false);
    const items = new Array(SLOTS.length).fill(null);
    const unknown = [];
    side.worn.forEach((o) => {
      const it = p.byId.get(Number(o.b));
      if (it) items[it.slot] = real ? asWorn(it, o) : it; else unknown.push(Number(o.b));
    });
    return { title: 'Equipped now', loadout: evaluate(p, items, viewOpts(), []), unknown, equipped: true };
  }

  function openCompare(sides) {
    const res = q('.gbRes');
    if (!compare) listTop = res.scrollTop;
    compare = { sides };
    drawResults();
    res.scrollTop = 0;
  }
  function closeCompare() {
    compare = null;
    drawResults();
    q('.gbRes').scrollTop = listTop;
  }
  async function compareWorn(key, button) {
    const ran = shown;
    button.disabled = true;
    button.textContent = 'Loading...';
    try {
      const mine = await wornSide(); // read every time: you may have changed your gear
      if (box && shown === ran && !running && byKey(key)) openCompare([mine, buildSide(key)]);
    } catch (e) {
      button.textContent = 'Could not load. Try again';
      button.disabled = false;
    }
  }

  // how much the right side has more (or less) than the left one
  const delta = (d, unit) => (d ? '<td class="num ' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '&minus;') + num(Math.abs(d)) + unit + '</td>' : '<td class="num none">=</td>');
  const head = (first, sides, last) => '<tr><th>' + first + '</th><th class="num">' + esc(sides[0].title) + '</th><th class="num">' + esc(sides[1].title) + '</th><th class="num">' + last + '</th></tr>';
  const NUM_COLS = '<colgroup><col><col style="width:24%"><col style="width:24%"><col style="width:18%"></colgroup>';

  function comparison() {
    const sides = compare.sides.map(sideOf);
    const [a, b] = sides.map((x) => x.loadout);
    const wanted = viewOpts().mode === 'stats' ? [] : viewOpts().enhOrder;
    const stats = STAT_LABELS.map((label, i) => (i < 4 || a.stats[i] || b.stats[i] ? '<tr><td>' + label + '</td><td class="num">' + num(a.stats[i]) + '</td><td class="num">' + num(b.stats[i]) + '</td>' + delta(b.stats[i] - a.stats[i], '') + '</tr>' : '')).join('');
    // the chosen enhancements first, in their order; nothing above the cap counts, so neither does it in the difference
    const names = wanted.concat(Object.keys(Object.assign({}, a.enh, b.enh)).filter((n) => !wanted.includes(n)).sort((x, y) => x.localeCompare(y)));
    const limit = (n) => capOf(viewOpts().boost, n);
    const pct = (v, n) => (v ? v + '%' + (v > limit(n) ? ' <span class="gbW" title="Only ' + limit(n) + '% counts">(' + limit(n) + ')</span>' : '') : '<span class="none">&ndash;</span>');
    const enh = names.map((n) => '<tr class="' + (wanted.includes(n) ? 'key' : '') + '"><td>' + enhName(n) + '</td><td class="num">' + pct(a.enh[n] || 0, n) + '</td><td class="num">' + pct(b.enh[n] || 0, n) + '</td>' + delta(Math.min(limit(n), b.enh[n] || 0) - Math.min(limit(n), a.enh[n] || 0), '%') + '</tr>').join('');
    // no data-hl here: there is no card whose tiles it could light up
    const setList = (l) => (itemBoxes(l, () => '', () => '').replace(/ data-hl="[\d ]*"/g, '') || '<span class="gbW">No items</span>') +
      (l.sets.length ? '<div class="gbW">' + l.setSlots + ' of 9 slots in complete sets</div>' : '');
    const worn = (side, other) => '<div><b>' + esc(side.title) + '</b>' + gearGrid(side.loadout.items,
      (i) => (side.loadout.free.includes(i) ? 'free, any item' : side.equipped ? 'nothing equipped' : 'no item'),
      (it, i) => ({ cls: other.loadout.items[i] && other.loadout.items[i].id === it.id ? ' same' : '', buttons: '' })) + '</div>';
    const unknown = sides.reduce((t, x) => t + x.unknown.length, 0);
    const shared = a.items.some((it, i) => it && b.items[i] && it.id === b.items[i].id);
    const notes = [];
    if (sides.some((x) => x.equipped)) {
      notes.push(isUpgraded() ? 'The loadout is fully upgraded; your equipped items have the craft and hell forge they have now.'
        : 'Your equipped items are counted at their base values too, without craft or hell forge, so that the two compare fairly.');
    }
    if (bonus.note()) notes.push(esc(bonus.note()));
    if (unknown) notes.push(unknown + (unknown === 1 ? ' equipped item is' : ' equipped items are') + ' not in the item data, so the equipped totals leave ' + (unknown === 1 ? 'it' : 'them') + ' out.');
    if (sides.some((x) => x.loadout.free.length)) notes.push('Free slots count as empty: whatever you put there adds to the totals.');
    return '<div class="gbCmpTop"><button type="button" class="gbBtn" data-act="back">&#9664; ' + (view === 'custom' ? 'Back to the Customizer' : 'Back to the loadouts') + '</button><button type="button" class="gbBtn" data-act="swap">&#8646; Swap sides</button></div>' +
      (notes.length ? '<div class="gbWarn">' + notes.join('<br>') + '</div>' : '') +
      '<table class="gbCmp">' + NUM_COLS + head('Stats', sides, 'Difference') + stats + '</table>' +
      (enh ? '<table class="gbCmp">' + NUM_COLS + head('Enhancements', sides, 'Difference') + enh + '</table>' : '') +
      '<table class="gbCmp"><colgroup><col style="width:64px"><col><col></colgroup><tr><th>Sets</th><th>' + esc(sides[0].title) + '</th><th>' + esc(sides[1].title) + '</th></tr><tr><td class="s">Items</td><td>' + setList(a) + '</td><td>' + setList(b) + '</td></tr></table>' +
      '<div class="gbCmp"><div class="gbPair">' + worn(sides[0], sides[1]) + worn(sides[1], sides[0]) + '</div>' +
      (shared ? '<div class="gbNote" style="padding:0 8px 6px;text-align:center">Faded: the same item on both sides.</div>' : '') + '</div>';
  }

  const viewBar = (count) => '<div class="gbSeg gbViews">' + [['found', 'Search results'], ['saved', 'Saved loadouts (' + count + ')'], ['sets', 'Combat Sets' + (Array.isArray(combat) ? ' (' + combat.length + ')' : '')], ['custom', 'Customizer']]
    .map(([v, label]) => '<button type="button" class="gbBtn' + (view === v ? ' on' : '') + '" data-view="' + v + '">' + label + '</button>').join('') + '</div>';
  const upgradedNote = () => (isUpgraded() ? '<div class="gbStatus">Totals are for fully upgraded items. The item cards on hover show base values.</div>' : '') +
    (bonus.note() ? '<div class="gbStatus">' + esc(bonus.note()) + '</div>' : '');
  // the chosen enhancements the guild leaves no room for
  function fullNote() {
    const o = viewOpts();
    const full = o.mode === 'stats' || !o.boost ? [] : o.enhOrder.filter((n) => (o.boost.enh[n] || 0) >= capOf(o.boost, n));
    return full.length ? '<div class="gbWarn">Your guild already gives all of ' + esc(full.join(', ')) + ', so gear adds nothing to ' + (full.length === 1 ? 'it' : 'them') + '.</div>' : '';
  }

  function foundHtml() {
    if (!shown) return '<div class="gbMsg">Pick what you need on the left, then <b>Find loadouts</b>.<br>Stats and enhancements are the items\' base values unless <b>Fully upgraded</b> is on.</div>';
    const r = shown.result;
    return (r.exact ? '' : '<div class="gbWarn">' + (r.timedOut ? 'The search reached its time limit. ' : '') + 'These may not be the best loadouts there are.</div>') +
      fullNote() + (r.builds.length ? '<div class="gbStatus">' + r.builds.length + (r.builds.length === 1 ? ' loadout' : ' loadouts') + ', found in ' + (r.ms / 1000).toFixed(1) + ' s. Exclude what you do not want, then Regenerate.</div>' + upgradedNote() + pickedBar() + r.builds.map((b, i) => card(totalled(b), 'f' + i, 'Loadout ' + (i + 1))).join('')
        : pickedBar() + '<div class="gbMsg">No loadout fits these choices. Try a wider level range, more qualities, or restore something you excluded.</div>');
  }
  function savedHtml(list) {
    if (transfer) return transfer.mode === 'export' ? exportHtml(list) : importHtml(list);
    const bar = '<div class="gbBar">' + (list.length ? '<button type="button" class="gbBtn" data-act="export">Export...</button>' : '') + '<button type="button" class="gbBtn" data-act="import">Import...</button></div>' +
      (notice ? '<div class="gbStatus gbDone">' + esc(notice) + '</div>' : '');
    if (!list.length) return bar + '<div class="gbMsg">Nothing saved yet. <b>Save Loadout</b> on a search result keeps it here.<br>This list is the Loadout Builder\'s own, kept in this browser: your Combat Sets in the game stay as they are.</div>';
    return bar + upgradedNote() + pickedBar() + list.map((x) => card(savedTotal(x), 's' + x.id, x.name, x)).join('');
  }

  // ---------- the game's Combat Sets ----------
  // a combat set as a loadout entry: one item id for each slot, from the item data; what the data does not know is `unknown`, and
  // `count` is how many items the game keeps in it (fewer than 9: incomplete)
  function convertCombat(sets) {
    const p = preparedFor(false);
    return sets.map((s) => {
      const items = SLOTS.map(() => 0);
      const unknown = [];
      s.items.forEach((x) => { const it = p.byId.get(x.b); if (it) items[it.slot] = it.id; else unknown.push(x.b); });
      return { id: s.id, name: s.name, items, free: [], combat: true, unknown, count: s.items.length, lost: s.lost.map((x) => x.b) };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  async function ensureCombat(force) {
    if (!data || combat === 'loading' || (Array.isArray(combat) && !force)) return;
    combat = 'loading';
    if (!running && box) drawResults();
    let sets = null;
    try { sets = await readCombatSets(); } catch (e) { sets = null; }
    if (!box) return;
    combat = sets ? convertCombat(sets) : 'failed';
    picks = picks.filter(byKey);
    if (!running) drawResults();
  }
  function combatHtml() {
    if (combat === 'loading' || combat === null) return '<div class="gbMsg">Loading your Combat Sets...</div>';
    if (combat === 'failed') return '<div class="gbMsg bad">Your Combat Sets could not be read.<br><button type="button" class="gbBtn" data-act="readCombat">Try again</button></div>';
    const bar = '<div class="gbBar"><button type="button" class="gbBtn" data-act="readCombat">Read them again</button></div><div class="gbStatus">These are the game&#39;s own Combat Sets, as they are now. Compare them, open one in the Customizer, or keep a copy in your saved loadouts (nothing changes in the game).</div>';
    if (!combat.length) return bar + '<div class="gbMsg">You have no Combat Sets yet.</div>';
    return bar + upgradedNote() + pickedBar() + combat.map((x) => card(savedTotal(x), 'g' + x.id, x.name, x)).join('');
  }

  // ---------- export and import ----------
  // the names of a loadout's items, in slot order
  const itemNames = (entry) => entry.items.filter(Boolean).map((id) => { const it = preparedFor(false).byId.get(id); return it ? it.n : 'unknown item ' + id; });
  const pickRow = (value, entry, on, extra) => '<li><label title="' + attr(itemNames(entry).join(', ')) + '">' + toggleHtml('data-send="' + value + '"', on) + '<span><b>' + esc(entry.name) + '</b> <small>' + entry.items.filter(Boolean).length + (entry.items.filter(Boolean).length === 1 ? ' item' : ' items') + (entry.date ? ', saved ' + esc(entry.date) : '') + (extra ? ' &middot; ' + esc(extra) : '') + '</small></span></label></li>';
  const allNone = '<button type="button" class="gbBtn" data-act="all">Select all</button><button type="button" class="gbBtn" data-act="none">Select none</button>';

  function exportHtml(list) {
    const n = list.filter((x) => transfer.chosen.has(x.id)).length;
    const off = n ? '' : ' disabled';
    return '<div class="gbBar"><button type="button" class="gbBtn" data-act="transferBack">&#9664; Back</button><b>Export loadouts</b>' + allNone + '</div>' +
      '<ul class="gbList">' + list.map((x) => pickRow(x.id, x, transfer.chosen.has(x.id), '')).join('') + '</ul>' +
      '<div class="gbBar"><button type="button" class="gbBtn go" data-act="download"' + off + '>Download file (' + n + ')</button><button type="button" class="gbBtn" data-act="copy"' + off + '>Copy as text</button><span class="gbDone">' + esc(transfer.note) + '</span></div>' +
      (transfer.text ? '<div class="gbNote">The text could not be copied for you: it is selected below, copy it yourself.</div><textarea readonly data-out>' + esc(transfer.text) + '</textarea>' : '');
  }
  const chosenText = () => writeLoadouts(savedList().filter((x) => transfer.chosen.has(x.id)));
  function download() {
    const url = URL.createObjectURL(new Blob([chosenText()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE_NAME;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function copy() {
    const mine = transfer;
    const text = chosenText();
    try {
      await navigator.clipboard.writeText(text);
      mine.note = 'Copied.';
      mine.text = '';
    } catch (e) { mine.text = text; mine.note = ''; }
    if (transfer !== mine) return;
    drawResults();
    const out = q('[data-out]');
    if (out) { out.focus(); out.select(); }
  }

  // what an imported loadout already is in the list: the same items (whatever the name)
  const sameAs = (entry, list) => list.find((x) => x.items.join() === entry.items.join());
  function importHtml(list) {
    let html = '<div class="gbBar"><button type="button" class="gbBtn" data-act="transferBack">&#9664; Back</button><b>Import loadouts</b></div>';
    if (!transfer.found) {
      return html + '<div class="gbBar"><button type="button" class="gbBtn" data-act="chooseFile">Choose a file...</button><span>or paste the exported text here:</span><input type="file" accept=".json,application/json" data-file hidden></div>' +
        (transfer.error ? '<div class="gbWarn">' + esc(transfer.error) + '</div>' : '') +
        '<textarea data-in aria-label="Exported loadouts">' + esc(transfer.text) + '</textarea><div class="gbBar"><button type="button" class="gbBtn go" data-act="read"' + (transfer.text.trim() ? '' : ' disabled') + '>Show the loadouts in it</button></div>';
    }
    const n = transfer.chosen.size;
    return html + (transfer.skipped ? '<div class="gbWarn">' + transfer.skipped + (transfer.skipped === 1 ? ' entry is' : ' entries are') + ' damaged or empty and left out.</div>' : '') +
      '<div class="gbBar">' + allNone + '</div><ul class="gbList">' + transfer.found.map((x, i) => {
        const was = sameAs(x, list);
        return pickRow(i, x, transfer.chosen.has(i), was ? 'you already have these items as ' + was.name : '');
      }).join('') + '</ul><div class="gbBar"><button type="button" class="gbBtn go" data-act="importOk"' + (n ? '' : ' disabled') + '>Import (' + n + ')</button></div>';
  }
  function readText(text) {
    transfer.text = text;
    try {
      const byId = preparedFor(false).byId;
      const { loadouts, skipped } = readLoadouts(text, (id) => (byId.has(id) ? byId.get(id).slot : undefined));
      const list = savedList();
      const chosen = new Set(loadouts.map((x, i) => i).filter((i) => !sameAs(loadouts[i], list)));
      Object.assign(transfer, { found: loadouts, skipped, chosen, error: '' });
    } catch (e) { transfer.error = 'Cannot import this: ' + e.message + '.'; }
    drawResults();
  }
  async function readFile(file) {
    const mine = transfer;
    let text = null;
    try { if (file.size <= FILE_MAX * 4) text = await file.text(); } catch (e) { text = null; }
    if (transfer !== mine) return;
    if (text === null) { transfer.error = 'Cannot import this: the file is too big or cannot be read.'; drawResults(); return; }
    readText(text);
  }
  function importChosen() {
    const list = savedList();
    let id = list.reduce((m, y) => Math.max(m, y.id), 0);
    const names = list.map((y) => y.name);
    const added = transfer.found.filter((x, i) => transfer.chosen.has(i)).map((x) => {
      const name = freeName(x.name, names);
      names.push(name);
      id += 1;
      return { id, name, items: x.items, free: x.free, date: x.date };
    });
    keepSaved(added.concat(list));
    transfer = null;
    notice = 'Imported ' + added.length + (added.length === 1 ? ' loadout.' : ' loadouts.');
    drawResults();
  }
  function chooseAll(on) {
    const all = transfer.mode === 'export' ? savedList().map((x) => x.id) : transfer.found.map((x, i) => i);
    transfer.chosen = new Set(on ? all : []);
    transfer.note = '';
    transfer.text = transfer.mode === 'export' ? '' : transfer.text;
    drawResults();
  }

  function drawResults(message, cls) {
    const el = q('.gbRes');
    if (!el) return;
    const top = el.scrollTop;
    const open = Array.from(el.querySelectorAll('details[open]')).map((d) => d.dataset.build);
    if (message) el.innerHTML = '<div class="gbMsg' + (cls ? ' ' + cls : '') + '">' + message + '</div>';
    else if (problem) el.innerHTML = '<div class="gbMsg bad">' + esc(problem) + '</div>';
    else if (compare) el.innerHTML = comparison();
    else {
      const list = savedList();
      el.innerHTML = viewBar(list.length) + (view === 'saved' ? (data ? savedHtml(list) : '') : view === 'custom' ? (data ? upgradedNote() + custom.html() : '') : view === 'sets' ? (data ? combatHtml() : '') : foundHtml());
      open.forEach((n) => { const d = el.querySelector('details[data-build="' + n + '"]'); if (d) d.open = true; });
    }
    el.scrollTop = top;
    q('.gbMain').classList.toggle('gbFull', view === 'custom'); // the Customizer has no use for the search options
  }

  // the panel and the results again, with the cursor back in the box that was being typed in
  function redrawAll() {
    if (!box) return;
    const at = document.activeElement;
    const typing = at && box.contains(at) && at.dataset.bbuff ? { name: at.dataset.bbuff, side: !!at.closest('.gbSide'), from: at.selectionStart, to: at.selectionEnd } : null;
    drawSide();
    if (!running) drawResults();
    const again = typing && q((typing.side ? '.gbSide' : '.gbRes') + ' [data-bbuff="' + typing.name + '"]');
    if (again) { again.focus({ preventScroll: true }); again.setSelectionRange(typing.from, typing.to); }
  }

  // ---------- saving ----------
  function startEdit(key, what) {
    const x = byKey(key);
    if (!x) { drawResults(); return; }
    const text = x.entry || x.combat ? x.title : nextName(); // not "Loadout 1", which a search result is called
    editing = { key, what, text };
    drawResults();
    const input = q('.gbName');
    if (input) { input.focus(); input.select(); }
  }
  function endEdit() {
    editing = null;
    drawResults();
  }
  const findByName = (name) => savedList().find((x) => x.name.toLowerCase() === name.toLowerCase());
  function nextName() {
    let n = 1;
    while (findByName('My loadout ' + n)) n += 1;
    return 'My loadout ' + n;
  }
  const today = () => {
    const now = new Date();
    const two = (n) => String(n).padStart(2, '0');
    return now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  };
  // saves under a name: in the place of the loadout with that id, or at the top of the list
  function putSaved(name, items, free, replaceId) {
    const list = savedList();
    const old = list.find((x) => x.id === replaceId);
    if (old) Object.assign(old, { name, items, free, date: today() });
    else list.unshift({ id: list.reduce((m, y) => Math.max(m, y.id), 0) + 1, name, items, free, date: today() });
    keepSaved(list);
  }
  function saveName(replace) {
    const { key, text } = editing;
    const x = byKey(key);
    const name = text.trim().slice(0, NAME_MAX);
    if (!x || !name) { if (!x) endEdit(); return; }
    const same = findByName(name);
    if (x.entry) { // renaming: the name of another one is not taken over
      if (same && same.id !== x.entry.id) { editing = { key, what: 'name', text, error: 'Another loadout already has this name.' }; drawResults(); return; }
      const list = savedList();
      list.find((y) => y.id === x.entry.id).name = name;
      keepSaved(list);
    } else {
      if (same && !replace) { editing = { key, what: 'replace', text, other: same.name }; drawResults(); return; }
      if (x.combat) putSaved(name, x.combat.items.slice(), [], same ? same.id : 0);
      else {
        const b = shown.result.builds[+key.slice(1)];
        putSaved(name, idsOf(b), b.free.slice(), same ? same.id : 0);
      }
    }
    endEdit();
  }
  function removeSaved() {
    const key = editing.key;
    keepSaved(savedList().filter((x) => 's' + x.id !== key));
    picks = picks.filter((x) => x !== key);
    endEdit();
  }

  // ---------- loading and searching ----------
  async function loadData() {
    if (data) return;
    const res = await fetch(info.base + 'data/gear.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    data = expand(await res.json());
  }
  async function loadGuild() {
    const exp = await getJson({ cmd: 'export', subcmd: 'guild_store', inc_tagged: '1' });
    if (!exp || !exp.items) throw new Error('the guild\'s items could not be loaded');
    const members = await getJson({ cmd: 'export', subcmd: 'guild_members', guild_id: exp.guild_id });
    const names = {};
    (Array.isArray(members) ? members : []).forEach((p) => { names[p.id] = p.username; });
    const items = new Map();
    exp.items.forEach((o) => {
      if (o.type < 0 || o.type > 8) return;
      if (!items.has(o.item_id)) items.set(o.item_id, []);
      items.get(o.item_id).push({ player: o.player_id, worn: !!o.equipped });
    });
    guild = { items, names, me: exp.current_player_id };
  }

  function stop() {
    if (worker) { worker.terminate(); worker = null; }
    running = 0;
    clearInterval(timer);
  }
  function startWorker() {
    if (worker) return;
    const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.postMessage({ type: 'data', items: data.items, sets: data.sets });
  }

  async function find() {
    if (!data || running) return;
    if (opts.mode !== 'stats' && !opts.enhOrder.length) { problem = ''; drawResults('Add at least one enhancement, or rank by stats.', 'bad'); return; }
    const id = ++runs;
    compare = null;
    editing = null;
    transfer = null;
    view = 'found';
    running = id;
    problem = '';
    drawGo();
    const started = Date.now();
    const tick = () => drawResults('Searching... ' + Math.round((Date.now() - started) / 1000) + ' s');
    tick();
    clearInterval(timer);
    timer = setInterval(tick, 1000);
    const fail = (text) => { stop(); problem = text; drawResults(); drawGo(); };
    try {
      if (!(await bonus.load())) throw new Error('could not read ' + bonus.problem() + '. Try again, or switch it off under Added to the totals');
      if (running !== id) return;
      if (opts.source === 'guild') await loadGuild(); // read again every time: gear moves around
      else guild = null;
      if (running !== id) return;
      startWorker();
    } catch (e) { if (running === id) fail('Could not search: ' + e.message + '.'); return; }
    const ran = wanted();
    let available = null;
    if (guild) {
      available = new Set();
      guild.items.forEach((holders, item) => { if (opts.worn || holders.some((h) => !h.worn || h.player === guild.me)) available.add(item); });
    }
    worker.onmessage = (e) => {
      if (e.data.id !== running) return;
      running = 0;
      clearInterval(timer);
      if (e.data.error) problem = 'The search failed: ' + e.data.error;
      else { shown = { result: e.data.result, ran }; picks = picks.filter((x) => x[0] === 's'); }
      drawResults();
      drawGo();
      const res = q('.gbRes');
      if (res) res.scrollTop = 0;
    };
    worker.onerror = (e) => fail('The search could not run: ' + (e.message || 'the worker did not start'));
    worker.postMessage({
      type: 'find',
      id,
      opts: {
        minLevel: parseInt(opts.min, 10) || 0, maxLevel: parseInt(opts.max, 10) || 0, qualities: opts.qualities, available,
        excludedItems: new Set(excl.items.map((x) => x[0])), excludedSets: new Set(excl.sets.map((x) => x[0])),
        upgraded: isUpgraded(), boost: ran.opts.boost, preferSets: opts.preferSets, mode: opts.mode, statOrder: opts.statOrder, enhOrder: opts.enhOrder, count: 5, timeLimit: TIME_LIMIT,
      },
    });
  }

  // ---------- about an item ----------
  const extLink = (url, label, what) => '<a class="gbLk" href="' + attr(url) + '" target="_blank" rel="noopener" aria-label="' + attr(what) + '">' + label + '</a>';
  // the two links of something with a name; kind and id are the guide's (kind null: the guide has no page for it)
  const links = (name, kind, id) => (kind ? extLink(guideUrl(kind, id), 'Guide', 'Guide page of ' + name) : '') + extLink(wikiUrl(name), 'Wiki', 'Wiki page of ' + name);

  // the sources of an item or of a recipe, grouped; '' when there are none. `title` makes a group's heading.
  function sourceGroups(src, title) {
    if (!src) return '';
    const w = data.where;
    const group = (list, heading, line) => (list && list.length ? title(heading) + '<ul>' + list.map(line).join('') + '</ul>' : '');
    const named = (kind, names) => (id) => { const name = names[id] || kind + ' ' + id; return '<li>' + esc(name) + links(name, kind, id) + '</li>'; };
    // the likeliest first
    const drops = (src.d || []).slice().sort((a, b) => b[1] - a[1]);
    return group(drops, 'Dropped by', ([id, chance]) => {
      const [name, area] = w.creatures[id] || ['creature ' + id, ''];
      return '<li><b>' + esc(name) + '</b> &middot; ' + chance + '%' + links(name, 'creature', id) + (area ? '<small>' + esc(area) + '</small>' : '') + '</li>';
    }) + group(src.s, 'Sold at', named('shop', w.shops)) +
      group(src.q, (src.q || []).length === 1 ? 'Quest reward' : 'Quest rewards', named('quest', w.quests)) +
      group(src.c, (src.c || []).length === 1 ? 'Found in the crate' : 'Found in the crates', (name) => '<li>' + esc(name) + links(name, null) + '</li>') +
      group(src.r, 'Invented with', (id) => {
        const [name, from] = w.recipes[id] || ['recipe ' + id, 0];
        const got = sourceGroups(from, (t) => '<div class="gbH2">' + t + '</div>');
        return '<li><b>' + esc(name) + '</b>' + links(name, 'item', id) + (got || '<small>The guide does not say where to get this recipe.</small>') + '</li>';
      });
  }

  // the stats: what the item has, what a perfect craft and five times hell forging add, and all of it together
  function statTables(it) {
    const full = upgrade(it);
    const { has, each } = forgeEach(it);
    const craft = it.c || [];
    const upgrades = !!data.craft;
    const plus = (v) => (v ? '+' + num(v) : '<span class="gbW">&ndash;</span>');
    const rows = STAT_LABELS.map((label, i) => (it.s[i] || (upgrades && full.s[i]) ? '<tr><td>' + label + '</td><td class="num">' + num(it.s[i]) + '</td>' +
      (upgrades ? '<td class="num">' + plus(craft[i] || 0) + '</td><td class="num">' + plus(has.includes(i) ? each : 0) + '</td><td class="num full">' + num(full.s[i]) + '</td>' : '') + '</tr>' : '')).join('');
    const columns = (list) => '<tr>' + list.map((x) => '<th>' + x + '</th>').join('') + '</tr>';
    const stats = rows ? '<table>' + columns(upgrades ? ['Stat', 'Base', 'Perfect craft', 'Hell forge 5', 'Fully upgraded'] : ['Stat', 'Base']) + rows + '</table>' : '<div class="gbW">No stats.</div>';
    const enh = it.e.length ? '<table>' + columns(['Enhancement', 'Base', 'Fully upgraded']) + it.e.map(([n, p], i) => '<tr><td>' + enhName(n) + '</td><td class="num">' + p + '%</td><td class="num full">' + full.e[i][1] + '%</td></tr>').join('') + '</table>' : '';
    return '<div class="gbH">Stats</div>' + stats + (upgrades && !it.c ? '<div class="gbNote">The guide lists no craft values for this item.</div>' : '') + (enh ? '<div class="gbH">Enhancements</div>' + enh : '');
  }

  function setInfo(it, searched) {
    const set = it.set && preparedFor(false).sets.get(it.set);
    if (!set) return '';
    const pieces = set.members.slice().sort((a, b) => a.slot - b.slot);
    const chips = setStats(set).map((text) => '<span class="gbPiece">' + text + '</span>')
      .concat(set.e.map(([n, p]) => enhChip(n, p + '%', 'gbPiece'))).join('');
    const shut = hasId(excl.sets, set.id);
    return '<div class="gbH">Set: ' + esc(set.n) + (searched ? ' <button type="button" class="gbBtn" data-popset="' + set.id + '">' + (shut ? 'Allow the set again' : 'Exclude the whole set') + '</button>' : '') + extLink(guideSetUrl(set.id), 'Guide', 'Guide page of the set ' + set.n) + extLink(wikiSearchUrl(set.n), 'Wiki', 'Find the set ' + set.n + ' on the wiki') + '</div>' +
      '<div class="gbH2">' + pieces.length + ' pieces</div><div>' + pieces.map((x) => '<span class="gbPiece' + (x.id === it.id ? ' me' : '') + '">' + SLOTS[x.slot] + ': ' + esc(x.n) + '</span>').join('') + '</div>' +
      '<div class="gbH2">Bonus with all of them equipped</div><div>' + (chips || '<span class="gbW">None listed.</span>') + '</div>';
  }

  // after a search in the guild's gear: everyone who has one
  function guildInfo(id) {
    const list = guild && guild.items.get(id);
    if (!list || !list.length) return '';
    const who = list.map((h) => (h.player === -1 ? 'Guild Store' : h.player === guild.me ? 'You' : guild.names[h.player] || 'Player ' + h.player) + (h.worn ? ' (wearing)' : ''));
    return '<div class="gbH">In your guild</div><div>' + esc(who.join(', ')) + '</div>';
  }

  function openAbout(id, from) {
    closeAbout();
    const it = preparedFor(false).byId.get(id);
    if (!it) return;
    popFrom = from;
    const sources = sourceGroups(data.where.items.get(id), (t) => '<div class="gbH2">' + t + '</div>');
    const el = document.createElement('div');
    el.className = 'gbPopOv';
    el.innerHTML = '<div class="gbPop" role="dialog" aria-modal="true" aria-label="' + attr(it.n) + '"><div class="gbPopHead"><img src="' + CDN + 'items/' + id + '.gif" alt=""><div><b style="color:' + (PAPER_COLORS[it.quality] || 'var(--fst-ink, #3b2a14)') + '">' + esc(it.n) + '</b>' + links(it.n, 'item', id) +
      '<small>' + esc(it.q) + ' ' + esc(it.t.toLowerCase()) + ' &middot; level ' + num(it.l) + '</small></div><button type="button" class="gbX" data-act="closeAbout" title="Close">&times;</button></div>' +
      '<div class="gbPopBody">' + statTables(it) + setInfo(it, !!(from && from.closest('.gbCard') && view === 'found' && !compare)) + '<div class="gbH">Where to get it</div>' + (sources || '<div>The guide lists no way to get this item.</div>') + guildInfo(id) +
      '<div class="gbNote">From the official guide, collected ' + esc(data.collected) + '. The hell forge values are worked out the way forged items in the game show them.</div></div></div>';
    el.addEventListener('click', (e) => { if (e.target === el) closeAbout(); });
    box.appendChild(el);
    el.querySelector('.gbX').focus({ preventScroll: true });
  }
  function closeAbout() {
    const el = q('.gbPopOv');
    if (!el) return;
    el.remove();
    if (popFrom && popFrom.isConnected) popFrom.focus({ preventScroll: true });
    popFrom = null;
  }

  const custom = createCustomizer({
    bonusHtml: bonus.foldedHtml,
    attr, num, STAT_LABELS, GRID, q, opts, excl, hasId, diamond, slotIcon, cardTip, enhChip, toggleHtml, infoButton, setTip, gearGrid, itemBoxes,
    combatSets: () => (Array.isArray(combat) ? combat : []), ensureCombat: () => ensureCombat(),
    savedList, idsOf, putSaved, findByName, nextName, preparedFor, isUpgraded, viewOpts, wornSide, openCompare, loadGuild,
    box: () => box, data: () => data, guild: () => guild, redraw: () => { if (!running) drawResults(); },
    itemImage: (id) => CDN + 'items/' + id + '.gif',
    upgradedSwitch: () => (data.craft ? toggle('upgraded', 'Fully upgraded', 'Counts every item as five times hell forged and perfectly crafted.') : ''),
    show: () => { view = 'custom'; compare = null; editing = null; transfer = null; ensureCombat(); drawResults(); q('.gbRes').scrollTop = 0; },
  });

  // ---------- what is clicked ----------
  const changed = () => { saveOpts(); drawSide(); };
  function flip(list, id, name) {
    const at = list.findIndex((x) => x[0] === id);
    if (at === -1) list.push([id, name]); else list.splice(at, 1);
    saveExcl();
    drawSide();
    if (!running) drawResults();
  }
  function move(key, name, to) {
    const list = opts[key];
    const from = list.indexOf(name);
    if (from === -1 || to < 0 || to >= list.length || to === from) return;
    list.splice(from, 1);
    list.splice(to, 0, name);
    changed();
  }

  function onClick(e) {
    const summary = e.target.closest('summary[data-bsum]');
    if (summary) { bonus.fold(summary); return; }
    const item = e.target.closest('[data-about]');
    if (item) { e.preventDefault(); openAbout(+item.dataset.about, item); return; }
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.act === 'closeAbout') closeAbout();
    else if (bonus.click(t) || custom.click(t)) return;
    else if (d.act === 'customize') { const x = byKey(d.key); if (x) custom.customize(x.loadout(), x.entry, x.combat ? x.title : ''); }
    else if (d.act === 'readCombat') ensureCombat(true);
    else if (d.popset) { closeAbout(); flip(excl.sets, +d.popset, setName(+d.popset)); }
    else if (t.classList.contains('gbX')) close();
    else if (d.act === 'find') find();
    else if (d.act === 'stop') { stop(); drawResults(); drawGo(); }
    else if (d.act === 'vsWorn') compareWorn(d.key, t);
    else if (d.view) { view = d.view; editing = null; transfer = null; notice = ''; if (view === 'sets' || view === 'custom') ensureCombat(); drawResults(); q('.gbRes').scrollTop = 0; }
    else if (d.act === 'export') { editing = null; notice = ''; transfer = { mode: 'export', chosen: new Set(savedList().map((x) => x.id)), note: '', text: '' }; drawResults(); }
    else if (d.act === 'import') { editing = null; notice = ''; transfer = { mode: 'import', text: '', found: null, skipped: 0, chosen: new Set(), error: '' }; drawResults(); }
    else if (d.act === 'transferBack') { transfer = null; drawResults(); }
    else if (d.act === 'all' || d.act === 'none') chooseAll(d.act === 'all');
    else if (d.act === 'download') download();
    else if (d.act === 'copy') copy();
    else if (d.act === 'chooseFile') q('[data-file]').click();
    else if (d.act === 'read') readText(transfer.text);
    else if (d.act === 'importOk') importChosen();
    else if (d.act === 'save' || d.act === 'rename') startEdit(d.key, 'name');
    else if (d.act === 'delete') startEdit(d.key, 'delete');
    else if (d.act === 'nameOk') saveName(false);
    else if (d.act === 'replaceYes') saveName(true);
    else if (d.act === 'otherName') { editing = { key: editing.key, what: 'name', text: editing.text }; drawResults(); const input = q('.gbName'); if (input) input.focus(); }
    else if (d.act === 'deleteYes') removeSaved();
    else if (d.act === 'cancelEdit') endEdit();
    else if (d.act === 'vsPicked' && picks.filter(byKey).length === 2) openCompare(picks.slice().sort().map(buildSide));
    else if (d.act === 'unpick') { picks = []; drawResults(); }
    else if (d.act === 'back') closeCompare();
    else if (d.act === 'swap') { compare.sides.reverse(); drawResults(); }
    else if (d.seg) { opts[d.seg] = d.v; changed(); }
    else if (d.rar !== undefined) { const r = +d.rar; opts.qualities = opts.qualities.includes(r) ? opts.qualities.filter((x) => x !== r) : opts.qualities.concat(r).sort(); changed(); }
    else if (d.move) { const li = t.closest('li'); const key = li.parentNode.dataset.list; move(key, li.dataset.name, opts[key].indexOf(li.dataset.name) + +d.move); }
    else if (d.act === 'dropEnh') { const name = t.closest('li').dataset.name; opts.enhOrder = opts.enhOrder.filter((n) => n !== name); changed(); }
    else if (d.xitem) flip(excl.items, +d.xitem, d.name);
    else if (d.xset) flip(excl.sets, +d.xset, setName(+d.xset));
    else if (d.restore) flip(excl[d.restore], +d.id, '');
    else if (d.act === 'clearExcl') { excl.items = []; excl.sets = []; saveExcl(); drawSide(); if (!running) drawResults(); }
  }
  function onChange(e) {
    const t = e.target;
    if (bonus.change(t) || custom.change(t)) return;
    if (t.dataset.send !== undefined && transfer) {
      const v = +t.dataset.send;
      if (t.checked) transfer.chosen.add(v); else transfer.chosen.delete(v);
      if (transfer.mode === 'export') { transfer.note = ''; transfer.text = ''; }
      drawResults();
      const same = q('[data-send="' + v + '"]');
      if (same) same.focus({ preventScroll: true });
    } else if (t.hasAttribute('data-file')) { if (t.files[0]) readFile(t.files[0]); }
    else if (t.dataset.pickb !== undefined) {
      const i = t.dataset.pickb;
      picks = picks.filter((x) => x !== i && byKey(x));
      if (t.checked) picks = picks.concat(i).slice(-2); // a third one takes the place of the first picked
      // the bar with the picks may appear or go above the list: keep the switch that was clicked where it is
      const y = t.getBoundingClientRect().top;
      if (!running) drawResults();
      const same = q('[data-pickb="' + i + '"]');
      if (same && !running) q('.gbRes').scrollTop += same.getBoundingClientRect().top - y;
    } else if (t.dataset.sw) {
      opts[t.dataset.sw] = t.checked;
      changed();
      if (t.dataset.sw === 'upgraded' && !running) drawResults(); // the totals follow at once
    }
    else if (t.hasAttribute('data-mode')) { opts.mode = t.value; changed(); }
    else if (t.hasAttribute('data-add') && t.value) { opts.enhOrder.push(t.value); changed(); }
  }
  function onInput(e) {
    const t = e.target;
    if (bonus.input(t) || custom.input(t)) return;
    if (t.classList.contains('gbName') && editing) { editing.text = t.value; return; }
    if (t.hasAttribute('data-in') && transfer) { transfer.text = t.value; q('[data-act="read"]').disabled = !t.value.trim(); return; }
    if (!t.dataset.num) return;
    opts[t.dataset.num] = t.value;
    saveOpts();
    if (!running) drawGo();
  }

  // pointing at one of the boxes beside a loadout shows which tiles are its items
  function onPoint(e) {
    const chip = e.target.closest && e.target.closest('[data-hl]');
    box.querySelectorAll('.gbTile.hl').forEach((x) => x.classList.remove('hl'));
    if (!chip) return;
    const ids = chip.dataset.hl.split(' ');
    chip.closest('.gbCard').querySelectorAll('.gbTile[data-item]').forEach((x) => { if (ids.includes(x.dataset.item)) x.classList.add('hl'); });
  }

  // drag to reorder
  let dragged = null;
  function onDrag(e) {
    const li = e.target.closest && e.target.closest('.gbOrder li');
    if (e.type === 'dragstart' && li) { dragged = li; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', li.dataset.name); return; }
    if (!dragged) return;
    if (e.type === 'dragend') { dragged.classList.remove('drag'); dragged = null; box.querySelectorAll('.gbOrder .over').forEach((x) => x.classList.remove('over')); return; }
    if (!li || li.parentNode !== dragged.parentNode) return;
    e.preventDefault();
    box.querySelectorAll('.gbOrder .over').forEach((x) => x.classList.remove('over'));
    if (e.type === 'dragover') { li.classList.add('over'); return; }
    if (e.type === 'drop') { const key = li.parentNode.dataset.list; const name = dragged.dataset.name; dragged = null; move(key, name, opts[key].indexOf(li.dataset.name)); }
  }

  // ---------- the window ----------
  const onKey = (e) => { if (e.key !== 'Escape') return; if (q('.gbPopOv')) closeAbout(); else if (!bonus.closePanel() && !custom.closeFinder()) close(); };
  function close() {
    if (!box) return;
    if (running) stop();
    box.remove(); box = null;
    combat = null;
    compare = null;
    editing = null;
    transfer = null;
    notice = '';
    popFrom = null;
    custom.closed();
    bonus.closed();
    overlay.remove(); overlay = null;
    document.documentElement.style.overflow = pageLock[0];
    document.body.style.overflow = pageLock[1];
    document.removeEventListener('keydown', onKey);
  }
  const place = (x, y) => {
    const r = box.getBoundingClientRect();
    box.style.left = Math.min(Math.max(0, x), Math.max(0, innerWidth - r.width)) + 'px';
    box.style.top = Math.min(Math.max(0, y), Math.max(0, innerHeight - r.height)) + 'px';
  };

  async function open() {
    if (box) return;
    overlay = document.createElement('div');
    overlay.id = 'fsbGbOv';
    overlay.addEventListener('click', close);
    document.body.appendChild(overlay);
    pageLock = [document.documentElement.style.overflow, document.body.style.overflow];
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    box = document.createElement('div');
    box.id = 'fsbGb';
    box.innerHTML = '<div class="gbHead"><span>Loadout Builder <small class="gbWhen"></small></span><button type="button" class="gbX" title="Close">&times;</button></div>' +
      '<div class="gbMain"><div class="gbSide"><div class="gbOpts"></div><div class="gbGo"></div></div><div class="gbRes"></div></div>';
    document.body.appendChild(box);
    place((innerWidth - box.offsetWidth) / 2, 20);
    box.addEventListener('click', onClick);
    box.addEventListener('change', onChange);
    box.addEventListener('input', onInput);
    box.addEventListener('mouseover', onPoint);
    ['dragstart', 'dragover', 'drop', 'dragend'].forEach((t) => box.addEventListener(t, onDrag));
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.dataset.num && !q('[data-act="find"]:disabled')) find();
      if (e.key === 'Enter' && (bonus.enter(e.target) || custom.enter(e.target))) { e.preventDefault(); return; }
      if (!e.target.classList.contains('gbName') || !editing) return;
      if (e.key === 'Enter') { e.preventDefault(); saveName(false); }
      if (e.key === 'Escape') { e.stopPropagation(); endEdit(); } // not the window
    });
    const head = q('.gbHead');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = box.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      const mv = (m) => place(m.clientX - dx, m.clientY - dy);
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
    document.addEventListener('keydown', onKey);
    drawSide();
    drawResults(data ? '' : 'Loading the items...');
    try {
      await loadData();
    } catch (e) {
      problem = 'The item data could not be loaded (' + e.message + '). Close the window and try again.';
    }
    if (!box) return;
    if (data && (view === 'sets' || view === 'custom')) ensureCombat();
    if (data) { problem = ''; q('.gbWhen').textContent = num(data.items.length) + ' items from the guide, collected ' + data.collected; }
    bonus.load(); // what the switches left on ask for
    drawSide();
    drawResults();
  }

  link.addEventListener('click', (e) => { e.preventDefault(); open(); });
}
