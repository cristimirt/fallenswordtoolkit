// Checks core/wikitemplate.js (the filling of a template for the wiki's "Simulate template" panel): node tools/test-wikisim.mjs
import assert from 'node:assert/strict';
import { readWikitext, writeWikitext, includedText, simulateTemplate } from '../src/core/wikitemplate.js';

const run = (page, source, names = ['Box']) => simulateTemplate(page, names, source).text;

// writing back what was read gives the same text, unclosed braces and tables included
for (const s of ['a {{b|c=[[d|e]]}} f', '{|class="x"\n|-\n| {{{1|}}}\n|}', '{{{{{x}}}}} {{ unclosed | [[ x', '}} ]] { | }', '{{#if:{{{a|}}}|{{!}}|}}']) {
  assert.equal(writeWikitext(readWikitext(s)), s, s);
}
assert.equal(includedText('<noinclude>doc</noinclude><includeonly>x<!-- c --></includeonly>y<noinclude>end'), 'xy');
assert.equal(includedText('a\n <!-- one --> \nb <!-- two -->\nc'), 'a\nb \nc');
assert.equal(includedText('a<onlyinclude>b</onlyinclude>c<onlyinclude>d</onlyinclude>'), 'bd');

assert.equal(run('{{Box|name= Moo |rarity=Rare}}', "'''{{{name}}}''' ({{{rarity|?}}})"), "'''Moo''' (Rare)");
// defaults: used when the parameter is not passed, not when it is empty; they can nest
assert.equal(run('{{Box|a=}}', '[{{{a|d}}}][{{{b|d}}}][{{{c}}}]'), '[][d][{{{c}}}]');
assert.equal(run('{{Box|recipe-1=R}}', '{{{recipe|{{{recipe-1|}}}}}}'), 'R');
// pipes and = inside links and templates stay in the value; positional parameters are numbered
assert.equal(run('{{box|x=[[A|B]] {{C|d=e}}|f}}', '{{{x}}};{{{1}}}'), '[[A|B]] {{C|d=e}};f');
assert.equal(run('{{Box|n=Dark Shade (Component){{!}}Dark Shade}}', '[[{{{n}}}]]'), '[[Dark Shade (Component){{!}}Dark Shade]]');
// parser functions are left for the wiki, with their parameters filled
assert.equal(run('{{Box|a=1}}', '{{#if:{{{a|}}}|{{ItemPicture|{{{a}}}}}|}}'), '{{#if:1|{{ItemPicture|1}}|}}');
// the call is found by any of the names, with the text around it kept; other templates are not touched
assert.equal(run('{{otheruses|a}}\n{{Template:recipe2|n=x}}\nend', '<{{{n}}}>', ['Recipe', 'Recipe2']), '{{otheruses|a}}\n<x>\nend');
assert.equal(run('{{Box}}', '{|\n|a\n|}'), '\n{|\n|a\n|}');
assert.equal(simulateTemplate('{{Other}}', ['Box'], 'x').calls, 0);
assert.equal(simulateTemplate('<nowiki>{{Box}}</nowiki> <!-- {{Box}} -->', ['Box'], 'x').calls, 0);

console.log('wiki template simulation: all checks passed');
