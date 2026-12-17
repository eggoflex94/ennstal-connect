import test from 'node:test';
import assert from 'node:assert/strict';
import { canEraseProfile, previewProfileErasure, commitProfileErasure, validErasurePlan, ERASURE_CONFIRMATION } from '../src/profile-account-erasure.js';
import { readFileSync } from 'node:fs';
const context={isHead:true,viewer:{id:'operator',role:'HEAD_ADMIN',is_primary_head_admin:true,account_status:'ACTIVE'},target:{id:'member',role:'MEMBER',nickname:'Test'}};
const goodPlan={eligible:true,blockers:[],fileCount:0};
function harness(plan=goodPlan,result={completed:true}){const calls=[];return {calls,invoke:async(name,{body})=>{assert.equal(name,'operator-account-erasure');calls.push(body);return {data:body.action==='preview'?plan:result};}};}
test('only active primary operator can erase other non-head-admin profiles',()=>{
 assert.equal(canEraseProfile(context),true);
 for(const ctx of [{...context,isHead:false},{...context,viewer:{...context.viewer,is_primary_head_admin:false}},{...context,viewer:{...context.viewer,account_status:'SUSPENDED'}},{...context,target:{...context.target,role:'HEAD_ADMIN'}},{...context,target:{...context.target,is_primary_head_admin:true}},{...context,target:{...context.target,id:context.viewer.id}}]) assert.equal(canEraseProfile(ctx),false);
});
test('preview never deletes',async()=>{const h=harness();assert.deepEqual(await previewProfileErasure(context,h.invoke),goodPlan);assert.deepEqual(h.calls,[{action:'preview',targetId:'member'}]);});
test('blocked, invalid, unverified, incorrect confirmation or closed modal cannot erase',async()=>{
 for(const extra of [{plan:{eligible:false,blockers:['hold'],fileCount:1}},{plan:{eligible:true}},{verified:false},{confirmation:'LÖSCHEN'},{isCurrent:()=>false}]){
 const h=harness();await assert.rejects(commitProfileErasure(context,{invoke:h.invoke,plan:goodPlan,verified:true,confirmation:ERASURE_CONFIRMATION,isCurrent:()=>true,...extra}));assert.equal(h.calls.length,0);
 }});
test('valid confirmed erasure uses exact target and confirmation',async()=>{const h=harness();assert.equal(validErasurePlan(goodPlan),true);assert.equal(await commitProfileErasure(context,{invoke:h.invoke,plan:goodPlan,verified:true,confirmation:ERASURE_CONFIRMATION,isCurrent:()=>true}),true);assert.deepEqual(h.calls,[{action:'erase',targetId:'member',confirmation:ERASURE_CONFIRMATION,verifiedRequest:true}]);});
test('server must report completed',async()=>{const h=harness(goodPlan,{completed:false});await assert.rejects(commitProfileErasure(context,{invoke:h.invoke,plan:goodPlan,verified:true,confirmation:ERASURE_CONFIRMATION,isCurrent:()=>true}),/Keine vollständige Löschung/);});
test('profile tools contain protected entry and persistent inline confirmation instead of native dialogs',()=>{const s=readFileSync(new URL('../src/profile-admin-tools-runtime.js',import.meta.url),'utf8');const f=s.slice(s.indexOf('async function showErasureForm'),s.indexOf('async function handleAction'));assert.match(s,/if\(canEraseProfile\(ctx\)\)blocks\.push\(section\('⚠','Kontolöschung'/);assert.match(s,/action==='erase-account'&&canEraseProfile\(ctx\)/);assert.match(f,/form\.onsubmit=async/);assert.doesNotMatch(f,/window\.(confirm|prompt|alert)/);assert.match(f,/status\.textContent=error/);});
