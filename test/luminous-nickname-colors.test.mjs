import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NICK_COLORS,nickColorAttr,nickColorProps} from '../src/market-nickname-color.js';
const source=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('three existing purchase SKUs keep a luminous, contrast-adapted palette',()=>{
 assert.deepEqual(Object.keys(NICK_COLORS),['nick-petrol','nick-fir','nick-plum']);
 for(const [sku,palette] of Object.entries(NICK_COLORS)){
  assert.notEqual(palette.hex,palette.ink);
  assert.equal(nickColorAttr({market_nickname_color:sku}), ' data-ec-nick-color="'+sku+'"');
  assert.equal(nickColorProps({market_nickname_color:sku})['data-ec-nick-color'],sku);
 }
 assert.equal(nickColorAttr({market_nickname_color:'"><img src=x>'}),'');
});
test('online friends and all visitor renderers read and render the same purchased nickname color',()=>{
 for(const path of ['dashboard-top-polish.js','dashboard-community-realtime.js','regional-shell.js','personal-dashboard-final-fix.js']){
  const code=source(path);assert.match(code,/\.select\([^\n]*market_nickname_color/);assert.match(code,/\$\{nickColorAttr\(/);
 }
});
test('nickname styling does not introduce a tinted or white background on cards',()=>{
 const css=source('nickname-color-final.css').split('/* Accent only the nickname')[1];
 assert.match(css,/background:transparent!important/);
 assert.match(css,/--ec-nickname-neon/);
 assert.doesNotMatch(css,/background:#f5f6f7/);
});
