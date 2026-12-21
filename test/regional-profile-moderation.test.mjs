import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { presentEntry } from '../src/admin-log-presentation.js';
const source=readFileSync(new URL('../supabase/migrations/20261221091222_audited_session_bound_regional_profile_moderation.sql',import.meta.url),'utf8');
const ui=readFileSync(new URL('../src/regional-profile-admin.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
const runtime=readFileSync(new URL('../src/profile-admin-tools-runtime.js',import.meta.url),'utf8');
test('regional profile moderation is session-bound and refuses direct legacy RPC use',()=>{
 assert.match(source,/auth\.jwt\(\)->>'session_id'/);
 assert.match(source,/JOIN auth\.sessions/);
 assert.match(source,/ec_is_regional_admin\(v_region,v_actor\)/);
 assert.match(source,/g\.transaction_id=txid_current\(\).*g\.actor_id=auth\.uid\(\).*g\.target_id=p_target_user.*g\.permission=/);
 assert.match(source,/region_id IS NOT DISTINCT FROM excluded\.region_id/);
 assert.match(app,/ec_bind_regional_profile_session/);
});
test('each selectable right is explicitly checked; no role or point-write privilege',()=>{
 const keys=['warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history','manage_verifications','manage_reports'];
 const permissionArray=source.match(/CHECK \(permissions <@ ARRAY\[([^\]]+)\]/)[1];
 for(const key of new Set(keys))assert.ok(permissionArray.includes("'"+key+"'"),key);
 assert.match(source,/IF NOT \(v_ctx->'permissions' \? v_permission\)/);
 assert.doesNotMatch(permissionArray,/manage_roles|manage_admins|award_points|deduct_points|manage_points/);
 assert.match(runtime,/regional-profile-rights:/);
 assert.match(ui,/ec_manage_regional_admin_rights/);
});
test('regional actions go to the server with a reason; only the primary operator is notified',()=>{
 assert.match(ui,/ec_run_regional_profile_action/);
 assert.match(source,/length\(v_reason\)<10/);
 assert.match(source,/INSERT INTO public\.admin_log/);
 assert.match(source,/INSERT INTO public\.admin_audit_events/);
 assert.match(source,/INSERT INTO public\.notifications/);
 assert.match(source,/is_primary_head_admin IS TRUE AND role::text='HEAD_ADMIN'/);
 assert.match(source,/IF NOT FOUND THEN RAISE EXCEPTION 'Betreiber-Benachrichtigung/);
 assert.match(source,/REVOKE ALL ON private\.ec_region_profile_grants,private\.ec_region_profile_sessions,private\.ec_region_profile_action_guard FROM PUBLIC,anon,authenticated/);
});
test('cross-region log events are important and show the actual action',()=>{
 const view=presentEntry({action:'REGIONAL_PROFILE_CROSS_REGION',details:{action_name:'Verwarnung erteilt',reason:'Konkrete Begründung',cross_region:true}});
 assert.equal(view.important,true);assert.equal(view.category,'SECURITY');assert.equal(view.title,'Regionsübergreifende Profilaktion');assert.equal(view.description,'Verwarnung erteilt');
});
