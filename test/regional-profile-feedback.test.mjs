import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ui=readFileSync(new URL('../src/regional-profile-admin.js',import.meta.url),'utf8');
const runtime=readFileSync(new URL('../src/profile-admin-tools-runtime.js',import.meta.url),'utf8');
const sql=readFileSync(new URL('../supabase/migrations/20261221092025_neutral_regional_profile_action_feedback.sql',import.meta.url),'utf8');
test('regional moderation feedback does not disclose private operator notifications',()=>{
  assert.doesNotMatch(ui,/privat gemeldet|Betreiber wurde benachrichtigt|Aktion wurde protokolliert/);
  assert.doesNotMatch(runtime,/Hauptadmin automatisch informiert/);
  assert.match(ui,/alert\('Adminaktion erfolgreich\.'\)/);
  assert.doesNotMatch(sql,/RAISE EXCEPTION 'Betreiber-Benachrichtigung/);
});
test('private operator notification and atomic audit remain intact',()=>{
  assert.match(sql,/INSERT INTO public\.admin_log/);
  assert.match(sql,/INSERT INTO public\.admin_audit_events/);
  assert.match(sql,/IF \(v_ctx->>'cross_region'\)::boolean THEN\s+INSERT INTO public\.notifications/);
  assert.match(sql,/is_primary_head_admin IS TRUE AND role::text='HEAD_ADMIN' AND account_status='ACTIVE'/);
  assert.match(sql,/IF NOT FOUND THEN RAISE EXCEPTION 'Die Aktion konnte nicht vollständig abgeschlossen werden und wurde zurückgenommen\.'/);
});
