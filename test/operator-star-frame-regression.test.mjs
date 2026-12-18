import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {roleIdentity} from '../src/roleIdentity.js';
import {isOperatorProfile, operatorStarSrc, OPERATOR_PROFILE_ID} from '../src/operator-identity.js';
const css=readFileSync(new URL('../src/member-card-exact-authority.css',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
test('operator uses normal admin border',()=>{ assert.doesNotMatch(css,/\.ec-operator-card\[/); });
test('event gallery retains operator role asset',()=>{
 const declaration=app.match(/const roleStarFor = \(member\) =>[^\n]+;/)?.[0];
 assert.ok(declaration,'event gallery role-star selector exists');
 const roleStarFor=vm.runInNewContext(`${declaration}\nroleStarFor`,{isOperatorProfile,operatorStarSrc,roleIdentity});
 assert.equal(roleStarFor({id:OPERATOR_PROFILE_ID,role:'HEAD_ADMIN'}),'/role-star-red.svg');
 assert.equal(roleStarFor({id:'other-head-admin',role:'HEAD_ADMIN'}),'/role-star-admin.svg');
 assert.equal(roleStarFor({role:'MUNICIPALITY',role_star_url:'/custom-town.svg'}),'/custom-town.svg');
});
