// node tools/test-skilleffect.mjs
import assert from 'node:assert';
import { effect } from '../src/core/skilleffect.js';

let n = 0;
const is = (name, level, expected, desc = '') => { assert.strictEqual(effect(name, desc, level), expected, name + ' ' + level); n++; };
is('Doubler', 49, 'no effect below level 50');
is('Doubler', 50, 'x2 Gold, XP and Stamina use');
is('Doubler', 149, 'x3 Gold, XP and Stamina use');
is('Doubler', 150, 'x4 Gold, XP and Stamina use');
is('Quest Hunter', 250, 'x6 Quest kills');
is('Buff Enhancer', 199, '+9 levels to the buffs cast');
is('Summon Shield Imp', 500, 'Imp with 13 HP');
is('Teleport', 300, '0 s cooldown');
is('Sacrifice', 100, '+4% XP, -25% Gold');
is('Death Dealer', 100, '+1% Damage per 5 kills in a row, 20% at most (after 100 kills)');
is('Fury', 200, '+20%', '+0.1% per point increase');
is('Balanced Attack', 100, '+5%', '+0.05% per point to Attack and Damage if every piece of equipped gear is close');
is('Quest Finder', 100, '', 'Increased chance that Quest Items will drop');
console.log('skill effects: ' + n + ' checks passed');
