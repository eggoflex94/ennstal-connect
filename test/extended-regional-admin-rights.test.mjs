import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('supabase/migrations/20261221132723_complete_scoped_regional_admin_rights_and_points.sql');
const ui=read('src/regional-profile-admin.js');
const app=read('src/App.jsx');
const modal=read('src/RegionalPointsAction.jsx');
const shell=read('src/regional-shell.js');
test('regional rights catalogue covers all existing delegable global permission keys and never delegates administration',()=>{
  const keys=['warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history','manage_verifications','manage_reports','manage_points','award_points','deduct_points','manage_media','view_personal_data','manage_community_photographers','view_profile_visits','free_marketplace','account_review','manage_messages','manage_friend_requests','MEMBERS','NEWS','EVENTS','HOMEPAGE','MARKETPLACE','GROUPS','FORUM','PROPERTIES','ANNOUNCEMENTS','BUSINESSES'];
  for(const key of keys){assert.ok(ui.includes("'"+key+"'"),key);assert.ok(sql.includes("'"+key+"'"),key);}
  const allow=sql.match(/ADD CONSTRAINT ec_region_profile_grants_permissions_check CHECK \(permissions <@ ARRAY\[([^\]]+)\]/)[1];
  assert.doesNotMatch(allow,/manage_admins|manage_roles/);
  assert.match(sql,/IF NOT public\.ec_is_head_admin_user\(auth\.uid\(\)\)/);
  assert.match(sql,/p_region=private\.ec_active_regional_admin_region\(\)/);
});
test('points booked from the profile use scoped RPC, correct sign, reason and audit',()=>{
  assert.match(app,/RegionalPointsAction/);
  assert.match(modal,/ec_run_regional_profile_action/);
  assert.doesNotMatch(modal,/award_member_points/);
  assert.match(modal,/reason\.trim\(\)\.length>=10/);
  assert.match(sql,/WHEN 'award_points','deduct_points' THEN/);
  assert.match(sql,/public\.award_member_points\(p_target,CASE WHEN p_action='award_points'/);
  assert.match(sql,/INSERT INTO private\.ec_region_profile_action_guard/);
  assert.match(sql,/INSERT INTO public\.admin_audit_events/);
  assert.match(sql,/IF \(v_ctx->>'cross_region'\)::boolean THEN/);
  assert.match(sql,/is_primary_head_admin IS TRUE AND role::text='HEAD_ADMIN'/);
  assert.doesNotMatch(ui,/Betreiber wurde benachrichtigt/);
});
test('active community has a persistent accessible masthead status',()=>{
  assert.match(shell,/ec-active-community-pill/);
  assert.match(shell,/AKTIVE COMMUNITY/);
  assert.match(shell,/ec-active-region-name/);
  assert.match(shell,/activeRegion\?\.name/);
});
