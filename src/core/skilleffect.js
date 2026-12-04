// What a skill does at a level, worked out from the Skills Guide's words. No page code in here (tools/test-skilleffect.mjs runs it).

const fmt = (n) => String(Math.round(n * 1000) / 1000);
// wording that makes the first figure of a description no plain "per point" value
export const STEPPED = /\bevery \d+|\bper \d+ points|\bper 50\b/i;

// "+0.1% chance per point to ..." -> { v: 0.1, unit: '%' }; null when the skill has no plain per point value
export function perPoint(descHtml) {
  const t = descHtml.replace(/<[^>]+>/g, '');
  if (STEPPED.test(t)) return null;
  let m = t.match(/([+-]?\d+(?:\.\d+)?)(%| ?seconds?|s)?\s*(?:[a-z' ]{0,30}?)[, ]*per point/i);
  if (!m) m = t.match(/^([+-]?\d+(?:\.\d+)?)(%)/);
  return m ? { v: parseFloat(m[1]), unit: (m[2] || '').trim() === 's' ? ' s' : (m[2] || '').replace(/^ ?seconds?$/i, ' s') } : null;
}
export const bonus = (pp, level) => (pp ? (pp.v * level >= 0 && pp.v > 0 ? '+' : '') + fmt(pp.v * level) + pp.unit : '');

// x2 from level 50, x3 from 100 and so on
const times = (what) => (l) => (l < 50 ? 'no effect below level 50' : 'x' + (1 + Math.floor(l / 50)) + ' ' + what);
const per = (l, step) => Math.floor(l / step);
const levels = (n) => n + (n === 1 ? ' level' : ' levels');
const pct = (v) => fmt(v) + '%';
const hidden = (l) => 'hidden for ' + 3 * l + ' min';
// the skills that work in steps, give two figures, or otherwise take more than "so much per point"
const SPECIAL = {
  'Doubler': times('Gold, XP and Stamina use'),
  'Quest Hunter': times('Quest kills'),
  'Titan Doubler': times('Titan kills and Stamina use'),
  'Global Booster': times('Global Event contributions and Stamina use'),
  'Buff Enhancer': (l) => '+' + levels(per(l, 20)) + ' to the buffs cast',
  'Brute Strength': (l) => '+' + levels(per(l, 20)) + ' to Enchant Weapon, Fury and Berserk cast',
  'Mighty Vigor': (l) => 'equip items ' + levels(per(l, 50)) + ' higher',
  'Summon Shield Imp': (l) => 'Imp with ' + (3 + per(l, 50)) + ' HP',
  'Teleport': (l) => Math.max(0, 225 - l) + ' s cooldown',
  'Cloak': hidden,
  'Poker Face': hidden,
  'Hidden Coffer': hidden,
  'Distraction': (l) => pct(0.05 * l) + ' chance of double Damage, ' + pct(0.2 * l) + ' chance of no Gold',
  'Overkill': (l) => pct(0.25 * l) + ' chance of +' + pct(0.025 * l) + ' extra XP',
  'Sacrifice': (l) => '+' + pct(0.04 * l) + ' XP, -' + pct(0.25 * l) + ' Gold',
  'Counter Attack': (l) => '+' + pct(0.25 * l) + ' Attack and Damage, +' + pct(0.25 * l) + ' Stamina cost',
  'Death Dealer': (l) => (l > 0 ? '+' + pct(Math.min(20, 0.01 * l)) + ' Damage per 5 kills in a row, 20% at most (after ' + 5 * Math.ceil(2000 / l - 1e-9) + ' kills)' : 'no effect'),
  'Assist': (l) => pct(0.05 * l) + ' chance, ally up to ' + levels(25 + l) + ' above you',
  'Farsight': (l) => (l >= 125 ? 'reveals a Super Elite and may reveal where it is' : 'reveals a Super Elite, not where it is'),
  'Reveal': (l) => 'reveals invisible creatures up to level ' + l,
};
const key = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
const BY_KEY = new Map(Object.keys(SPECIAL).map((n) => [key(n), SPECIAL[n]]));

export const isSpecial = (name) => BY_KEY.has(key(name));
// -> what the skill gives at this level, in a few words or as one figure; '' when that cannot be worked out
export function effect(name, desc, level) {
  const special = BY_KEY.get(key(name));
  return special ? special(level) : bonus(perPoint(desc), level);
}
