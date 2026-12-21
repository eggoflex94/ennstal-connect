import test from 'node:test';import assert from 'node:assert/strict';
import {COMMUNITY_REGIONS,DEFAULT_REGION_SLUG} from '../src/regions.js';
import {roleIdentity} from '../src/roleIdentity.js';
import {readFileSync} from 'node:fs';
test('one community offers three home regions and registration sends the selected slug',()=>{
 assert.equal(DEFAULT_REGION_SLUG,'ennstal');
 assert.deepEqual(COMMUNITY_REGIONS.map(r=>r.slug),['ennstal','leoben-bruck-muerzzuschlag','salzkammergut']);
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const guest=readFileSync(new URL("../src/GuestRegionPreview.jsx",import.meta.url),"utf8");
 assert.match(guest,/name="home_region_slug" value=\{homeRegion\}/);
 assert.match(guest,/useState\(regionSlug\)/);
 assert.match(guest,/onChange=\{e=>setHomeRegion\(e.target.value\)\}/);
 assert.match(app,/home_region_slug: homeRegionSlug/);
 assert.match(app,/Leoben \/ Eisenerz \/ Bruck/);
 assert.match(app,/Salzkammergut/);
 assert.match(app,/slug: "global"/);
});
test('operator keeps red and ordinary admins are orange',()=>{
 const a=roleIdentity({role:'ADMIN'}), o=roleIdentity({role:'HEAD_ADMIN',is_primary_head_admin:true});
 assert.equal(o.icon,'/role-star-red.svg');assert.equal(a.icon,'/role-star-admin.svg');assert.notEqual(o.color,a.color);assert.equal(o.key,a.key);assert.equal(o.label,'Betreiber');
});

