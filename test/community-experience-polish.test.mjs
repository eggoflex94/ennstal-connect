import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const source=p=>read(new URL('../'+p,import.meta.url),'utf8');
test('regional shortcuts reflect only current regional permissions, with operator-only tools protected',()=>{
 const js=source('src/admin-central-hub.js');
 const rights=vm.runInNewContext(js.slice(js.indexOf('function rightsFor('),js.indexOf('async function loadAccess('))+'\nrightsFor');
 const base={profile:{role:'SUPPORTER'},regionalAdmin:true,regionalPermissions:['NEWS','EVENTS'],regionalProfileRights:['award_points']};
 const r=rights(base);
 assert.equal(r.news,true);assert.equal(r.community,true);assert.equal(r.members,true);
 assert.equal(r.groups,false);assert.equal(r.head,false);assert.equal(r.fullAdmin,false);
 assert.equal(rights({...base,regionalAdmin:false}).members,false);
 assert.match(js,/rightsResult\.data\?\.region_id === activeRegionId/);
});
test('public team orders current region first and filters unapproved accounts in SQL',()=>{
 const js=source('src/CommunityTeam.jsx');
 const order=vm.runInNewContext(js.slice(js.indexOf('export function orderTeam'),js.indexOf('export default')).replace('export function','function')+'\norderTeam');
 const rows=[{role_label:'Regional Admin',region_id:'b'},{role_label:'Betreiber'},{role_label:'Regional Admin',region_id:'a'}];
 assert.equal(order(rows,{id:'a'})[1].region_id,'a');
 assert.equal(order(rows,{id:'b'})[1].region_id,'b');
 const sql=source('supabase/migrations/20261221193200_public_community_team.sql');
 assert.match(sql,/ec_account_released\(p.id\)/);assert.match(sql,/ma.region_id=r.id/);
 assert.doesNotMatch(sql,/regional_profile_admin_permissions|user_permissions/);
});
test('graphite is a paid layout with a matching theme and asset',()=>{
 const sql=source('supabase/migrations/20261221193600_graphite_market_layout.sql');
 assert.match(sql,/sku='theme-graphite'/);assert.match(sql,/100,'LAYOUT',false/);
 assert.match(source('src/App.jsx'),/disabled=\{!ownsGraphite/);
 assert.match(source('src/standard-theme-runtime.js'),/layout-theme-graphite/);
 assert.match(source('src/theme-layout-parity.css'),/data-ec-theme="graphite"/);
 assert.match(source('public/ennstal-connect-wordmark-graphite.svg'),/<svg/);
});
