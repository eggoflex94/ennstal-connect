import test from 'node:test';import assert from 'node:assert/strict';
import {COMMUNITY_REGIONS,DEFAULT_REGION_SLUG} from '../src/regions.js';
import {roleIdentity} from '../src/roleIdentity.js';
import {readFileSync} from 'node:fs';
test('exactly one region is offered and registration sends the canonical slug',()=>{
 assert.deepEqual(COMMUNITY_REGIONS.map(r=>r.slug),[DEFAULT_REGION_SLUG]);
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/<input type="hidden" name="home_region_slug" value="ennstal"\/>/);
 assert.doesNotMatch(app,/<option value="leoben-bruck-muerzzuschlag">/);
});
test('operator keeps red and ordinary admins are orange',()=>{
 const a=roleIdentity({role:'ADMIN'}), o=roleIdentity({role:'HEAD_ADMIN',is_primary_head_admin:true});
 assert.equal(o.icon,'/role-star-red.svg');assert.equal(a.icon,'/role-star-admin.svg');assert.notEqual(o.color,a.color);assert.equal(o.key,a.key);assert.equal(o.label,'Betreiber');
});
