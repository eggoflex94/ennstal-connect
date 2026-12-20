import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('gift prices match the server and transfer is user-selected',async()=>{
 const source=await read('src/CommunityGifts.jsx');
 const sql=await read('supabase/migrations/20261220002016_community_gifts_and_purchase_point_transfers.sql');
 for(const [sku,price] of [['rose',20],['clover',30],['heart',50],['star',100]]){
  assert.match(source,new RegExp('"gift-'+sku+'":\\{[^}]+price:'+price));
  assert.ok(sql.includes("when 'gift-"+sku+"' then "+price));
 }
 assert.ok(sql.includes("when 'gift-points' then p_amount"));
 assert.ok(sql.includes("purchase_points=rbal+n"));
 assert.ok(sql.includes("purchase_points=bal-n"));
 assert.ok(sql.includes("unique(sender_id,request_id)"));
 assert.ok(sql.includes("where sender_id=a and request_id=p_request_id"));
 assert.ok(sql.includes("order by id for update"));
});
test('showcase hides private transfers and allows only the recipient to hide gifts',async()=>{
 const sql=await read('supabase/migrations/20261220002016_community_gifts_and_purchase_point_transfers.sql');
 assert.ok(sql.includes("sku<>'gift-points'"));
 assert.ok(sql.includes("recipient_id=auth.uid()"));
 assert.ok(sql.includes("not hidden and not private.ec_gift_blocked"));
 assert.ok(sql.includes("enable row level security"));
 assert.ok(sql.includes("from public,anon,authenticated"));
 assert.ok(sql.includes("private.ec_gift_blocked(a,p_recipient_id)"));
});

test('operator credit exception is private and limited to the exact gift balance',async()=>{const sql=await read('supabase/migrations/20261220002328_allow_verified_gift_credit_to_operator.sql');assert.ok(sql.includes("c.actor_id=auth.uid() and c.recipient_id=old.id and c.new_balance=new.purchase_points"));assert.ok(sql.includes("to_jsonb(new)-array['purchase_points','updated_at']"));assert.ok(sql.includes("revoke all on private.ec_gift_credit_context from public,anon,authenticated"));assert.ok(sql.includes("delete from private.ec_gift_credit_context where tx=txid_current()"));});
