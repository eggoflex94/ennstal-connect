import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../src/community-growth-hub.js',import.meta.url),'utf8');
test('home avoids showing the featured next event twice',()=>{
 assert.match(js,/const otherEvents=nextEvent\?activeEvents\.slice\(1\):activeEvents/);
 assert.match(js,/otherEvents\.map\(event=>eventCard/);
});
test('business content remains accessible but secondary',()=>{
 assert.match(js,/<details class="ec-growth-more">/);
 assert.match(js,/<summary>Unternehmen, Jobs & Angebote<\/summary>/);
 assert.match(js,/section\('Regionale Unternehmen'/);
 assert.match(js,/section\('Gesucht & angeboten','community'/);
});

test('current home only mounts supplementary business content in its details panel',()=>{ const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8'); assert.match(app, /<summary>Mehr aus der Community<\/summary><HomeBusinessOverview/); assert.match(app,/id="ec-home-growth-extra"/); assert.match(js,/if\(home\.dataset\.ecMagazine===\x27true\x27\)return/); assert.doesNotMatch(app,/<CommunityFutureHighlight\b/); assert.match(js,/Aktuelles aus dem Ennstal/); });
