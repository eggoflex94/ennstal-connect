import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('gift receipts link notification and private chat without duplicate gift delivery',async()=>{
 const sql=await read('supabase/migrations/20261220002553_gift_messages_and_quick_thanks.sql');
 assert.ok(sql.includes('after insert on private.ec_member_gifts'));
 assert.ok(sql.includes("'GIFT_RECEIVED'"));
 assert.ok(sql.includes('notification_id=nid,message_id=mid'));
 assert.ok(sql.includes('private.ec_gift_can_message(new.sender_id,new.recipient_id)'));
 assert.ok(sql.includes("feature_key='MESSAGING'"));
 assert.ok(sql.includes('not coalesce(direct_messages_disabled,false)'));
 assert.ok(sql.includes("not private.ec_gift_blocked(a,b)"));
 assert.ok(sql.includes('where recipient_id=auth.uid()'));
});
test('quick thanks are selected, recipient-only, one per gift and sent as private messages',async()=>{
 const sql=await read('supabase/migrations/20261220002553_gift_messages_and_quick_thanks.sql');
 const ui=await read('src/CommunityGifts.jsx');
 const app=await read('src/App.jsx');
 for(const id of ['thanks','happy','sweet','surprise']){
  assert.ok(sql.includes("when '"+id+"' then"));
  assert.ok(ui.includes('["'+id+'",'));
 }
 assert.ok(sql.includes('where id=p_gift_id and recipient_id=auth.uid() for update'));
 assert.ok(sql.includes('if g.thanked_at is not null then return'));
 assert.ok(sql.includes("values(auth.uid(),g.sender_id,reply,false,'PRIVATE')"));
 assert.ok(sql.includes('from public,anon,authenticated'));
 assert.ok(app.includes('m.message_type==="GIFT_RECEIVED"&&m.receiver_id===user.id'));
 assert.ok(app.includes('kind="notification"'));
 assert.ok(app.includes('kind="message"'));
 assert.ok(ui.includes('window.dispatchEvent(new CustomEvent("ec:gift-thanked"))'));
});
