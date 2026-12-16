import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {roleIdentity} from '../src/roleIdentity.js';
const component=readFileSync(new URL('../src/MemberCardView.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/member-card-mockup-final.css',import.meta.url),'utf8')+readFileSync(new URL('../src/member-card-exact-authority.css',import.meta.url),'utf8');
test('operator has the same badge and card style as admins, with a different label',()=>{
 const operator=roleIdentity({role:'HEAD_ADMIN',is_primary_head_admin:true});const admin=roleIdentity({role:'ADMIN'});
 assert.equal(operator.key,admin.key);assert.equal(operator.icon,admin.icon);assert.equal(operator.color,admin.color);assert.equal(operator.label,'Betreiber');
 assert.match(component,/BETREIBER/);assert.doesNotMatch(css,/\.ec-operator-card\[/);
});
