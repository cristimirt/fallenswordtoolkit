import assert from 'node:assert/strict';
import { freeName, joinTabs, parseTabs } from '../src/core/notetabs.js';

const round = (tabs) => assert.deepEqual(parseTabs(joinTabs(tabs)), tabs);
// a notepad without tabs stays as it was
['', 'one', 'one\ntwo\n', '\n\nlead', 'a\n=== not a tab ===\nb'].forEach((t) => { assert.equal(joinTabs(parseTabs(t)), t); assert.equal(parseTabs(t).length, 1); });
round([{ name: 'Main', text: 'x\ny\n' }, { name: 'Hunt gear', text: '' }, { name: 'FST settings', text: '{"a":1}' }]);
round([{ name: 'Main', text: '' }, { name: 'B', text: 'b' }]);
round([{ name: 'Renamed', text: '' }]);
round([{ name: 'A', text: '\n' }, { name: 'B', text: '\nb\n' }]);
round([{ name: 'B', text: 'b' }, { name: 'Main', text: 'moved' }]);
const tabs = [{ name: 'Main', text: '' }];
assert.equal(freeName(tabs, '  main ', null), 'main 2');
assert.equal(freeName(tabs, ' \n ', null), '');
assert.equal(freeName(tabs, 'Main', tabs[0]), 'Main');
console.log('notepad tabs ok');
