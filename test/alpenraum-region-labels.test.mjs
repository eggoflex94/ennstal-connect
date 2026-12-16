import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../src/community-growth-hub.js',import.meta.url),'utf8');
test('discovery uses one community and avoids repeated region labels',()=>{
 assert.match(src,/item\.slug==='ennstal'/);
 assert.match(src,/const additionalRegions=\[\]/);
 assert.doesNotMatch(src,/Neu aus \$\{|Neu in deiner Region|ec-growth-region/);
 assert.match(src,/Mehr aus dem Ennstal/);
});
