create table private.ec_gift_credit_context(tx bigint primary key, actor_id uuid not null, recipient_id uuid not null, new_balance integer not null);
alter table private.ec_gift_credit_context enable row level security;
revoke all on private.ec_gift_credit_context from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ec_guard_head_admin_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor_role text;
  v_actor_primary boolean := false;
  v_target_primary boolean := coalesce(old.is_primary_head_admin,false);
  v_only_allowed_point_increase boolean := false;
begin
  if upper(old.role::text) <> 'HEAD_ADMIN' then
    return new;
  end if;

  if auth.uid() is null or auth.uid() = old.id then
    return new;
  end if;

  select role::text, coalesce(is_primary_head_admin,false)
    into v_actor_role, v_actor_primary
  from public.profiles
  where id = auth.uid()
    and account_status = 'ACTIVE';

  -- A verified gift may credit only purchase points; every other field stays protected.
  if new.purchase_points > coalesce(old.purchase_points,0)
     and (to_jsonb(new)-array['purchase_points','updated_at']) is not distinct from (to_jsonb(old)-array['purchase_points','updated_at'])
     and exists(select 1 from private.ec_gift_credit_context c where c.tx=txid_current()
       and c.actor_id=auth.uid() and c.recipient_id=old.id and c.new_balance=new.purchase_points) then
    return new;
  end if;

  -- Der primäre Head Admin bleibt als Ziel vollständig geschützt.
  if v_target_primary then
    if new.role is distinct from old.role
       or new.community_points is distinct from old.community_points
       or new.purchase_points is distinct from old.purchase_points
       or new.points is distinct from old.points
       or new.status is distinct from old.status
       or new.account_status is distinct from old.account_status
       or new.is_suspended is distinct from old.is_suspended
       or new.suspended_at is distinct from old.suspended_at
       or new.suspension_reason is distinct from old.suspension_reason
       or new.suspended_by is distinct from old.suspended_by
       or new.forum_moderator is distinct from old.forum_moderator
       or new.avatar_url is distinct from old.avatar_url
       or new.profile_background is distinct from old.profile_background
       or new.bio_image_url is distinct from old.bio_image_url then
      raise exception 'Das primäre Head-Admin-Profil ist gegen administrative Änderungen geschützt.';
    end if;
    return new;
  end if;

  -- Nur der primäre Head Admin darf einen delegierten Head Admin entfernen/herabstufen.
  if new.role is distinct from old.role and not v_actor_primary then
    raise exception 'Nur der primäre Head Admin darf die Rolle eines anderen Head Admins ändern oder entfernen.';
  end if;

  -- Only the operator may make isolated manual point changes to another head.
  if v_actor_primary and upper(coalesce(v_actor_role,''))='HEAD_ADMIN'
     and new.points is distinct from old.points
     and new.purchase_points is not distinct from (case when exists(select 1 from public.kaufpunkte_initializations where user_id=old.id)
       then greatest(0,coalesce(old.purchase_points,0)+greatest(0,coalesce(new.points,0)-coalesce(old.points,0))*2) else old.purchase_points end)
     and (to_jsonb(new)-array['points','purchase_points','updated_at']) is not distinct from (to_jsonb(old)-array['points','purchase_points','updated_at']) then
    return new;
  end if;

  -- Ein anderer Head Admin darf ausschließlich Pluspunkte vergeben.
  v_only_allowed_point_increase :=
    upper(coalesce(v_actor_role,'')) = 'HEAD_ADMIN'
    and new.points is distinct from old.points
    and coalesce(new.points,0) > coalesce(old.points,0)
    and new.role is not distinct from old.role
    and new.community_points is not distinct from old.community_points
    and new.purchase_points is not distinct from old.purchase_points
    and new.status is not distinct from old.status
    and new.account_status is not distinct from old.account_status
    and new.is_suspended is not distinct from old.is_suspended
    and new.suspended_at is not distinct from old.suspended_at
    and new.suspension_reason is not distinct from old.suspension_reason
    and new.suspended_by is not distinct from old.suspended_by
    and new.forum_moderator is not distinct from old.forum_moderator
    and new.avatar_url is not distinct from old.avatar_url
    and new.profile_background is not distinct from old.profile_background
    and new.bio_image_url is not distinct from old.bio_image_url;

  if v_only_allowed_point_increase then
    return new;
  end if;

  -- Der primäre Betreiber darf die Rolle delegierter Head Admins ändern.
  -- Andere geschützte Felder bleiben auch für ihn hier unverändert geschützt,
  -- außer wenn nur die Rolle geändert wird.
  if v_actor_primary
     and new.role is distinct from old.role
     and new.community_points is not distinct from old.community_points
     and new.purchase_points is not distinct from old.purchase_points
     and new.points is not distinct from old.points
     and new.status is not distinct from old.status
     and new.account_status is not distinct from old.account_status
     and new.is_suspended is not distinct from old.is_suspended
     and new.suspended_at is not distinct from old.suspended_at
     and new.suspension_reason is not distinct from old.suspension_reason
     and new.suspended_by is not distinct from old.suspended_by
     and new.forum_moderator is not distinct from old.forum_moderator
     and new.avatar_url is not distinct from old.avatar_url
     and new.profile_background is not distinct from old.profile_background
     and new.bio_image_url is not distinct from old.bio_image_url then
    return new;
  end if;

  if new.community_points is distinct from old.community_points
     or new.purchase_points is distinct from old.purchase_points
     or new.points is distinct from old.points
     or new.status is distinct from old.status
     or new.account_status is distinct from old.account_status
     or new.is_suspended is distinct from old.is_suspended
     or new.suspended_at is distinct from old.suspended_at
     or new.suspension_reason is distinct from old.suspension_reason
     or new.suspended_by is distinct from old.suspended_by
     or new.forum_moderator is distinct from old.forum_moderator
     or new.avatar_url is distinct from old.avatar_url
     or new.profile_background is distinct from old.profile_background
     or new.bio_image_url is distinct from old.bio_image_url then
    raise exception 'Das Head-Admin-Profil ist gegen administrative Änderungen durch andere geschützt.';
  end if;

  return new;
end;
$function$;

create or replace function public.ec_send_member_gift(p_recipient_id uuid,p_sku text,p_amount integer,p_dedication text,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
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
 insert into public.notifications(user_id,title,body,type) values(p_recipient_id,
 case when p_sku='gift-points' then 'Kaufpunkte-Geschenk erhalten' else 'Du hast ein Geschenk erhalten' end,
 case when p_sku='gift-points' then n::text||' Kaufpunkte wurden dir geschenkt. Details findest du im Kaufpunkte-Verlauf.' else 'Ein Mitglied hat dir ein digitales Geschenk geschickt. Schau in deine Geschenk-Vitrine.' end,'SYSTEM');
 return jsonb_build_object('id',gid,'balance',bal-n);
end $$;
