import assert from 'node:assert/strict';
import { hasMarks, isFormatted, parseRich, toPlain, toRich, writeRich } from '../src/core/richtext.js';

const same = (marks) => assert.equal(writeRich(parseRich(marks)), marks);
['plain', '{#3a7bd5}custom{/} and {red}red{/}', '**b** *i* __u__ {red}r{/}', '__**bold under**__', '- a\n- **b**', '1. x\n2. y', '', 'a\n\nb', 'see https://a.com/x_y__z?q=1 now', '**https://a.com**', '__https://a.com__'].forEach(same);
// typed text stays as typed when a tab is switched on and off again
['2 * 3 = 6', 'snake__case__', 'a {red} b {/}', 'back\\slash \\* x', '- item\n1. one', 'https://a.com/a*b', 'x_y {not a colour}', 'a {#ABCDEF} b'].forEach((p) => {
  const on = toRich(p);
  assert.ok(isFormatted(on));
  assert.equal(toPlain(on), p);
  assert.ok(!hasMarks(on), p);
});
assert.equal(writeRich([{ list: '', runs: [{ text: '- not a list' }] }, { list: '', runs: [{ text: '2. neither' }] }]), '\\- not a list\n2\\. neither');
assert.equal(parseRich('\\- x')[0].list, '');
assert.equal(parseRich('see https://a.com.')[0].runs[0].text, 'see https://a.com.');
console.log('formatting ok');
