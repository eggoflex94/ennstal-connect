import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('account access fails closed before content bootstrap',async()=>{const app=await read('src/App.jsx');assert.ok(app.indexOf('const approvalResult=await supabase.rpc("ec_my_account_approval")')<app.indexOf('const readMemberDirectory'));assert.match(app,/if\(!\["APPROVED","LEGACY_ACTIVE"\]\.includes\(approvalStatus\)\)/);assert.match(app,/approvalGate\?\.userId!==user\.id/);});
test('database enforces approval, including public directories and storage',async()=>{const sql=await read('supabase/migrations/20261221133546_enforce_account_approval_before_community_access.sql');assert.match(sql,/a.status IN \('APPROVED','LEGACY_ACTIVE'\)/);assert.match(sql,/pgrst.db_pre_request/);assert.match(sql,/public.ec_account_released\(auth.uid\(\)\) and public.ec_account_released\(p.id\)/);assert.match(sql,/storage.objects AS RESTRICTIVE/);});
