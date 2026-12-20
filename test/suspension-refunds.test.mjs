import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('suspension captures and restores the exact remaining deduction once',async()=>{
 const sql=await read('supabase/migrations/20261220104711_track_suspension_deductions_and_restore_on_reactivation.sql');
 assert.ok(sql.includes('zz_ec_track_suspension_balance before update'));
 assert.ok(sql.includes('where restored_at is null'));
 assert.ok(sql.includes("old.account_status='SUSPENDED' and new.account_status='ACTIVE'"));
 assert.ok(sql.includes('private.ec_suspension_remaining(s.held_points,old.points,new.points)'));
 assert.ok(sql.includes('new.points:=coalesce(new.points,0)+refund'));
 assert.ok(sql.includes('restored_at=now(),restored_points=refund'));
 assert.ok(sql.includes('SUSPENSION_REFUND'));
 assert.ok(sql.includes("new.category in ('SUSPENSION_HOLD','SUSPENSION_REFUND')"));
 assert.ok(sql.includes('revoke all on private.ec_suspension_refunds from public,anon,authenticated'));
});
test('historical recovery is limited to evidenced debits and preserves purchase points',async()=>{
 const sql=await read('supabase/migrations/20261220104830_reconcile_documented_legacy_suspension_deductions.sql');
 assert.ok(sql.includes('INACTIVITY_30D_PENALTY'));
 assert.ok(sql.includes('AUTO_SUSPEND_POINTS'));
 assert.ok(sql.includes('KONTO_FREIGEGEBEN'));
 assert.ok(sql.includes('legacy_transaction_id'));
 assert.ok(sql.includes('purchase_points=v_old_purchase'));
 assert.ok(sql.includes('SUSPENSION_LEGACY'));
 assert.ok(sql.includes('not exists(select 1 from public.point_history'));
 const ui=await read('src/point-score-breakdown.js');
 assert.ok(ui.includes("SUSPENSION_REFUND:'Rückerstattung bei Kontofreischaltung'"));
});
