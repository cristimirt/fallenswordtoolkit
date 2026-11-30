// Checks src/core/bonuses.js: what is read from the guild's tooltips (in the game's words) and how it is added to the gear.
//     node tools/test-bonuses.mjs
import assert from 'node:assert/strict';
import { buffKind, boostItem, boostStats, buffedBase, gearWeights, makeBoost, readAchievement, readRelic, readStructure } from '../src/core/bonuses.js';
import { ENHANCEMENTS } from '../src/core/enhancements.js';

const NAMES = Object.keys(ENHANCEMENTS);
const s = (text, level) => readStructure(text, level, NAMES);
let checks = 0;
const same = (got, want, what) => { checks += 1; assert.deepEqual(got, want, what || JSON.stringify(got) + " should be " + JSON.stringify(want)); };

same(s('Increases the attack of all guild members by +2 per level', 30).flat, [60, 0, 0, 0, 0]);
same(s('Increases the defense and armor of all guild members by +2 per level', 10).flat, [0, 20, 20, 0, 0]);
same(s('Increases the damage of all guild members by +3 per level', 4).flat, [0, 0, 0, 12, 0]);
same(s('Increases the Attack of all guild members by +0.1% per level', 3).pct, [3, 0, 0, 0, 0]);
same(s('Increases the Damage of all guild members by +0.1% per level', 5).pct, [0, 0, 0, 5, 0]);
const thieves = 'Level 1 & 2: Increases the Thievery enhancement of all guild members by +20% per level. Level 3+: Increases the maximum percentage (above 100%) of the Thievery enhancement by +2% per structure level above 2';
same([s(thieves, 1).enh, s(thieves, 1).caps], [{ Thievery: 20 }, {}]);
same([s(thieves, 5).enh, s(thieves, 5).caps], [{ Thievery: 40 }, { Thievery: 106 }]);
const armorer = s('Increases the maximum percentage (above 100%) of the Reinforced Armor enhancement by +5% per structure level', 3);
same([armorer.enh, armorer.caps], [{}, { 'Reinforced Armor': 115 }]);
same(s('Increases the Critical Hit enhancement of all guild members by 5% per level', 4).enh, { 'Critical Hit': 20 });
same(s('Improves the Master Crafter enhancement of all guild members by 20% for each level', 2).enh, { 'Master Crafter': 40 });
same(s('Increases level of skills cast by guild members by 5 for each level (Fury Caster Enhancement) Note: The upkeep of this structure varies', 5).enh, { 'Fury Caster': 25 });
['Increases the stamina gain of all guild members by +5', 'Increases the max stamina of all guild members by +20 per level',
  'Increases the duration of all skills cast (excludes potions) by +2% per structure level.', 'Reduces the cooldown of teleport by 2 second per level',
  'Allows the guild to view the combined stats of group attacks'].forEach((text) => same(s(text, 5), null, text));

same(readRelic(['Relic Bonuses', '', '+5% Attack', '+10% HP', '+2 Stamina Gain', '+2,500 Stamina', '+10 XP Gain', '+75 Thievery', '+100 Dodge'], NAMES),
  { pct: [50, 0, 0, 0, 100], enh: { Thievery: 75, Dodge: 100 } });
same(readAchievement('Reign of Fire Defeat 1,000,000 Dragon class creatures Reward: +2% Damage for current Guild Members 1,703,444 / 1,000,000 (100%)'), { stat: 3, tenths: 20, done: true });
same(readAchievement('Open Season Reward: +2% Attack for current Guild Members 418,905 / 1,000,000 (41.9%)'), { stat: 0, tenths: 20, done: false });
same(readAchievement('Eagle Eyes Reward: +10 Maximum Stamina for current Guild Members 255,953 / 250,000 (100%)'), null);

// base-stat skills: percent of the base value only, added up, rounded up once
same(buffedBase([50, 100, 40, 500, 60], {}), [50, 100, 40, 500, 60]);
same(buffedBase([50, 100, 40, 500, 60], { Rage: 500, Fury: 100, 'Rock Skin': 15 }), [105, 102, 41, 550, 60]);

same(['Rage', 'rock skin', 'Epic Forge', 'Nightmare Visage', 'Keen Edge', 'Enchant Weapon', 'Barricade', 'Wither'].map(buffKind), ['base', 'base', 'upgrade', 'fight', 'gear', 'gear', 'fight', 'none']);

const have = {
  base: [50, 100, 40, 500, 60],
  buffs: { Rage: 100 },
  guild: {
    relics: [readRelic(['+10% Attack', '+10% Damage', '+100 Dodge'], NAMES), readRelic(['+50 Dodge'], NAMES)],
    structures: [s('Increases the attack of all guild members by +2 per level', 30), s('Increases the Attack of all guild members by +0.1% per level', 1), s(thieves, 5)],
    achievements: [{ stat: 0, tenths: 20, done: true }, { stat: 1, tenths: 20, done: false }],
  },
};
const none = { base: false, structures: false, relics: false, achievements: false };
same(makeBoost(none, have), null);
same(makeBoost(Object.assign({}, none, { relics: true }), { base: null, guild: null }), null);
const all = makeBoost({ base: true, structures: true, relics: true, achievements: true }, have);
same(all.enh, { Dodge: 150, Thievery: 40 });
same(all.caps, { Thievery: 106 });
// Attack: 3000 on gear + 60 base (50 + 20% of 50) + 60 from the structure = 3120; +10% = 3432; +0.1% -> 3436; +2% -> 3505
same(boostStats([3000, 1000, 0, 0, 0, 7, 1, 2, 3], all), [3505, 1100, 40, 550, 60, 7, 1, 2, 3]);
same(boostStats([10, 20, 30, 40, 50, 60, 0, 0, 0], null), [10, 20, 30, 40, 50, 60, 0, 0, 0]);
same(gearWeights(all, [1, 1, 1, 1]), [1123, 1000, 1000, 1100]);
same(gearWeights(makeBoost(Object.assign({}, none, { base: true }), have), [4, 3, 2, 1]), [4, 3, 2, 1]);
// the fight skills: a percent of the whole stat, after all else, with no switch on
same(['Constitution', 'sanctuary'].map(buffKind), ['fight', 'fight']);
const fight = makeBoost(none, { base: null, guild: null, buffs: { Constitution: 100, Sanctuary: 55 } });
same(boostStats([100, 1001, 200, 300, 40], fight), [100, 1102, 211, 300, 40]);
same(gearWeights(fight, [1, 1, 1, 1]), [1000, 1100, 1055, 1000]);
same(boostStats([3000, 1000, 100, 0, 0], makeBoost({ base: true, structures: true, relics: true, achievements: true }, Object.assign({}, have, { buffs: { Rage: 100, Constitution: 100 } }))), [3505, 1210, 140, 550, 60]);
// the item buffs: each craft and each hell forge value by itself, rounded up (90, 30 and 5 at 87.5% add 79, 27 and 5)
const epic = makeBoost(none, { base: null, guild: null, buffs: { 'Epic Craft': 175, 'Epic Forge': 175 } });
same(epic.item, [875, 875]);
const worn = { s: [250, 10, 0, 0, 0, 0, 3, 0, 0], up: [[90, 0, 0, 0, 0, 0], [30, 5, 0, 0, 0, 0]] };
same(boostItem(worn, epic).s, [356, 15, 0, 0, 0, 0, 3, 0, 0]);
same(boostItem(worn, makeBoost(none, { base: null, guild: null, buffs: { 'Epic Craft': 100 } })).s, [295, 10, 0, 0, 0, 0, 3, 0, 0]);
same([boostItem(worn, null), boostItem(worn, fight)].map((x) => x === worn), [true, true]);
same(boostItem({ s: [10, 0, 0, 0, 0, 0] }, epic).s, [10, 0, 0, 0, 0, 0]);
// the skills that look at the whole loadout: each kind its own rounded step; the set ones count every complete set together
const only = (buffs) => makeBoost(none, { base: null, guild: null, buffs });
const gearOnes = only({ 'Keen Edge': 175, 'Shield Wall': 175, 'Coordinated Attack': 175, 'Coordinated Defense': 175 });
same([gearOnes.sets, gearOnes.allSet, gearOnes.close], [[1750, 875, 0, 0, 0], [875, 875, 875, 875, 0], [0, 0, 0, 0, 0]]);
same(boostStats([1000, 1000, 1000, 1000, 50], gearOnes), [1000, 1000, 1000, 1000, 50]);
same(boostStats([1000, 1000, 1000, 1000, 50], gearOnes, { sets: 4 }), [1700, 1350, 1000, 1000, 50]);
same(boostStats([1000, 1000, 1000, 1000, 50], gearOnes, { sets: 1, allSet: true }), [1278, 1184, 1088, 1088, 50]);
same(boostStats([1000, 0, 0, 1000, 0], only({ 'Balanced Attack': 100 }), { close: true }), [1050, 0, 0, 1050, 0]);
// Enchant Weapon: base + craft + hell forge + what Epic Craft adds, not what Epic Forge adds; weapons only; no Gain stats
const enchant = only({ 'Enchant Weapon': 1000, 'Epic Craft': 175, 'Epic Forge': 175 });
const hammer = { t: 'Weapon', s: [200, 0, 0, 1000, 0, 100, 2, 2, 0], up: [[80, 0, 0, 140, 0, 0], [30, 0, 0, 30, 0, 30]] };
same(boostItem(hammer, enchant).s, [567, 0, 0, 2273, 0, 227, 2, 2, 0]);
same(boostItem({ t: 'Weapon', s: [100, 0, 0, 0, 0, 0] }, only({ 'Enchant Weapon': 175 })).s, [118, 0, 0, 0, 0, 0]);
same(boostItem({ t: 'Ring', s: [100, 0, 0, 0, 0, 0] }, only({ 'Enchant Weapon': 175 })).s, [100, 0, 0, 0, 0, 0]);
// the same for the other pieces; the two skills for a ring add up
const pieces = only({ 'Iron Fist': 100, 'Enchant Ring': 100, 'Cursed Ring': 100, 'Enchanted Armor': 50 });
same(pieces.piece, { Armor: 50, Gloves: 100, Ring: 300 });
same(['Gloves', 'Ring', 'Armor', 'Rune'].map((t) => boostItem({ t, s: [100, 0, 0, 0, 0, 0, 5, 0, 0] }, pieces).s), [[110, 0, 0, 0, 0, 0, 5, 0, 0], [130, 0, 0, 0, 0, 0, 5, 0, 0], [105, 0, 0, 0, 0, 0, 5, 0, 0], [100, 0, 0, 0, 0, 0, 5, 0, 0]]);
// more skills per complete set, and the second one for close levels
same(boostStats([0, 0, 1000, 1000, 1000], only({ 'Smashing Hammer': 100, 'Armor Boost': 100, Vitality: 100 }), { sets: 2 }), [0, 0, 1100, 1100, 1200]);
same(boostStats([0, 1000, 1000, 0, 0], only({ 'Balanced Defense': 100 }), { close: true }), [0, 1050, 1050, 0, 0]);
// Counter Attack is a percent of the whole stat like Constitution
same(boostStats([1000, 0, 0, 800, 0], only({ 'Counter Attack': 100 })), [1250, 0, 0, 1000, 0]);
// Nightmare Visage: after the percents, off Attack and onto Defense, which Constitution has raised without those points
same(boostStats([8000, 400, 0, 0, 0], only({ 'Nightmare Visage': 175, Constitution: 175 })), [4500, 3970, 0, 0, 0]);
same(boostStats([1000, 0, 0, 0, 0], only({ 'Nightmare Visage': 900 })), [0, 1000, 0, 0, 0]);
same(gearWeights(only({ 'Nightmare Visage': 100 }), [4, 8, 2, 1]), [5000, 8000, 2000, 1000]);
// the other transfers, and never more than a stat has
same(boostStats([100, 0, 0, 1000, 0], only({ Relentless: 100 })), [250, 0, 0, 850, 0]);
same(boostStats([0, 0, 0, 1000, 0], only({ Relentless: 400, Barricade: 400, Entrench: 100 })), [600, 400, 0, 0, 0]);
same(boostStats([1000, 400, 200, 800, 100], only({ 'Severe Condition': 100 })), [750, 300, 150, 600, 700]);
// Fortitude and Anchored add to HP, Chi Strike adds from that HP to Damage
same(boostStats([0, 1000, 0, 800, 500], only({ Fortitude: 100, Anchored: 100, 'Chi Strike': 100 })), [0, 1000, 0, 864, 640]);
// Fortitude takes Defense as Constitution leaves it, before any of it moves
same(boostStats([0, 1000, 0, 0, 0], only({ Constitution: 100, Fortitude: 100, 'Aegis Shield': 100 })), [0, 935, 165, 0, 110]);
// HP on the gear is worth something once Chi Strike turns it into Damage, and Defense more with Fortitude before it
same(gearWeights(only({ 'Chi Strike': 100 }), [4, 3, 2, 1, 0]), [4000, 3000, 2000, 1000, 100]);
same(gearWeights(only({ 'Chi Strike': 100, Fortitude: 100 }), [4, 3, 2, 1, 0]), [4000, 3010, 2000, 1000, 100]);
same(['Chi Strike', 'Fortitude', 'Anchored', 'Counter Attack', 'Severe Condition', 'Entrench', 'Cursed Rune', 'Iron Fist', 'Armor Boost', 'Balanced Defense', 'Evade', 'Defensive Aura', 'Layered Armor'].map(buffKind),
  ['fight', 'fight', 'fight', 'fight', 'fight', 'fight', 'gear', 'gear', 'gear', 'gear', 'base', 'waiting', 'waiting']);
console.log('bonuses: ' + checks + ' checks passed');
