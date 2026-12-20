
alter table private.ec_member_gifts
 add column notification_id uuid references public.notifications(id) on delete set null,
 add column message_id uuid references public.messages(id) on delete set null,
 add column thank_text text,
 add column thanked_at timestamptz;
create unique index ec_gift_notice_id_idx on private.ec_member_gifts(notification_id) where notification_id is not null;
create unique index ec_gift_message_id_idx on private.ec_member_gifts(message_id) where message_id is not null;
create function private.ec_gift_can_message(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select a is not null and b is not null and a<>b and private.ec_gift_active(a) and private.ec_gift_active(b)
 and not private.ec_gift_blocked(a,b)
 and not exists(select 1 from public.user_feature_locks where user_id=a and feature_key='MESSAGING' and is_locked=true)
 and exists(select 1 from public.profiles where id=b and not coalesce(direct_messages_disabled,false))
$$;
revoke all on function private.ec_gift_can_message(uuid,uuid) from public,anon,authenticated;
create function private.ec_gift_deliver() returns trigger language plpgsql security definer set search_path='' as $$
declare
 nickname text; gift_name text; body_text text; nid uuid; mid uuid;
begin
 select coalesce(nullif(btrim(p.nickname),''),'Ein Mitglied') into nickname from public.profiles p where p.id=new.sender_id;
 gift_name:=case new.sku when 'gift-rose' then 'eine Rose 🌹' when 'gift-clover' then 'ein Kleeblatt 🍀' when 'gift-heart' then 'ein Herz ❤️' when 'gift-star' then 'einen Glücksstern 🌟' else new.amount::text||' Kaufpunkte [k] 🎁' end;
 body_text:='🎁 Überraschung! '||nickname||' hat dir '||gift_name||' geschenkt. Viel Freude damit!';
 if private.ec_gift_can_message(new.sender_id,new.recipient_id) then
   begin
     insert into public.messages(sender_id,receiver_id,content,is_read,message_type)
     values(new.sender_id,new.recipient_id,body_text||case when new.dedication<>'' then E'\n\nPersönliche Widmung: '||new.dedication else '' end,false,'GIFT_RECEIVED') returning id into mid;
   exception when others then
     -- A messaging restriction or rate limit must not interrupt a settled gift.
     mid:=null;
   end;
 end if;
 insert into public.notifications(user_id,title,body,type) values(new.recipient_id,'🎁 Du hast ein Geschenk erhalten!',body_text,'GIFT_RECEIVED') returning id into nid;
 update private.ec_member_gifts set notification_id=nid,message_id=mid where id=new.id;
 return new;
end $$;
revoke all on function private.ec_gift_deliver() from public,anon,authenticated;
create trigger ec_gift_deliver_trigger after insert on private.ec_member_gifts for each row execute function private.ec_gift_deliver();
CREATE OR REPLACE FUNCTION public.ec_send_member_gift(p_recipient_id uuid, p_sku text, p_amount integer, p_dedication text, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 a uuid:=auth.uid(); n integer; bal integer; rbal integer; d text:=btrim(coalesce(p_dedication,'')); existing private.ec_member_gifts%rowtype; gid uuid;
begin
 if a is null or p_recipient_id is null or a=p_recipient_id or p_request_id is null then raise exception 'Bitte ein anderes Mitglied auswählen'; end if;
 n:=case p_sku when 'gift-rose' then 20 when 'gift-clover' then 30 when 'gift-heart' then 50 when 'gift-star' then 100 when 'gift-points' then p_amount else null end;
 if n is null or n<=0 or p_amount is distinct from n or char_length(d)>160 then raise exception 'Ungültiges Geschenk oder ungültiger Betrag'; end if;
 perform 1 from public.profiles where id in (a,p_recipient_id) order by id for update;
 if not private.ec_gift_active(a) or not private.ec_gift_active(p_recipient_id) or private.ec_gift_blocked(a,p_recipient_id) then raise exception 'Geschenk an dieses Mitglied nicht möglich'; end if;
 select * into existing from private.ec_member_gifts where sender_id=a and request_id=p_request_id;
 if found then
   if existing.recipient_id is distinct from p_recipient_id or existing.sku<>p_sku or existing.amount<>n or existing.dedication<>d then raise exception 'Geschenk-Anfrage bereits verwendet'; end if;
   return jsonb_build_object('id',existing.id,'balance',(select p.purchase_points from public.profiles p where p.id=a));
 end if;
 perform public.kaufpunkte_my_marketplace();
 select purchase_points into bal from public.profiles where id=a;
 if coalesce(bal,0)<n then raise exception 'Nicht genug Kaufpunkte'; end if;
 if p_sku='gift-points' then
   select coalesce(purchase_points,0) into rbal from public.profiles where id=p_recipient_id;
   if not exists(select 1 from public.kaufpunkte_initializations where user_id=p_recipient_id) then
     select greatest(coalesce(purchase_points,0),greatest(coalesce(points,0),0)*2) into rbal from public.profiles where id=p_recipient_id;
     insert into public.kaufpunkte_initializations(user_id) values(p_recipient_id);
   end if;
   if rbal::bigint+n>2147483647 then raise exception 'Betrag zu hoch'; end if;
   insert into private.ec_gift_credit_context(tx,actor_id,recipient_id,new_balance) values(txid_current(),a,p_recipient_id,rbal+n);
   update public.profiles set purchase_points=rbal+n where id=p_recipient_id;
   delete from private.ec_gift_credit_context where tx=txid_current();
 else
   insert into public.kaufpunkte_spend_history(user_id,sku,spent) values(a,p_sku,n);
 end if;
 update public.profiles set purchase_points=bal-n where id=a;
 insert into private.ec_member_gifts(sender_id,recipient_id,sku,amount,dedication,request_id,hidden)
 values(a,p_recipient_id,p_sku,n,d,p_request_id,p_sku='gift-points') returning id into gid;
 return jsonb_build_object('id',gid,'balance',bal-n);
end $function$;

create function public.ec_gift_notice(p_ref uuid,p_kind text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g private.ec_member_gifts%rowtype;
begin
 if not private.ec_gift_active(auth.uid()) then raise exception 'Aktives Konto erforderlich'; end if;
 if p_kind not in ('notification','message') or p_ref is null then raise exception 'Ungültige Anfrage'; end if;
 select * into g from private.ec_member_gifts where recipient_id=auth.uid() and ((p_kind='notification' and notification_id=p_ref) or (p_kind='message' and message_id=p_ref));
 if not found then return null; end if;
 return jsonb_build_object('id',g.id,'sku',g.sku,'amount',g.amount,'sender',private.ec_gift_identity(g.sender_id),'thank_text',g.thank_text,'thanked_at',g.thanked_at,'can_reply',private.ec_gift_can_message(auth.uid(),g.sender_id));
end $$;
create function public.ec_gift_thank(p_gift_id uuid,p_choice text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g private.ec_member_gifts%rowtype; reply text;
begin
 if not private.ec_gift_active(auth.uid()) then raise exception 'Aktives Konto erforderlich'; end if;
 reply:=case p_choice when 'thanks' then 'Vielen Dank für dein Geschenk! 😊' when 'happy' then 'Du hast mir eine riesige Freude gemacht! ❤️' when 'sweet' then 'Wie lieb von dir! Danke, dass du an mich gedacht hast. 🥰' when 'surprise' then 'Was für eine schöne Überraschung – herzlichen Dank! 🌟' else null end;
 if reply is null then raise exception 'Bitte eine Dankesantwort auswählen'; end if;
 select * into g from private.ec_member_gifts where id=p_gift_id and recipient_id=auth.uid() for update;
 if not found then raise exception 'Geschenk nicht gefunden'; end if;
 if g.thanked_at is not null then return jsonb_build_object('thank_text',g.thank_text,'thanked_at',g.thanked_at); end if;
 if not private.ec_gift_can_message(auth.uid(),g.sender_id) then raise exception 'Eine private Dankesnachricht ist derzeit nicht möglich.'; end if;
 insert into public.messages(sender_id,receiver_id,content,is_read,message_type) values(auth.uid(),g.sender_id,reply,false,'PRIVATE');
 update private.ec_member_gifts set thank_text=reply,thanked_at=now() where id=g.id returning * into g;
 return jsonb_build_object('thank_text',g.thank_text,'thanked_at',g.thanked_at);
end $$;
revoke all on function public.ec_gift_notice(uuid,text),public.ec_gift_thank(uuid,text) from public,anon,authenticated;
grant execute on function public.ec_gift_notice(uuid,text),public.ec_gift_thank(uuid,text) to authenticated;
