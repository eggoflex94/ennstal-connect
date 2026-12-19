alter table public.profiles add column if not exists market_nickname_color text check (market_nickname_color in ('nick-petrol','nick-fir','nick-plum'));

insert into public.kaufpunkte_catalog(sku,title,description,price,kind,active)
values ('nick-petrol','Nickfarbe · Alpenpetrol','Edles Blaugrün für deinen Nicknamen. Dauerhaft freischalten und jederzeit aktivieren.',150,'DECORATION',true),
('nick-fir','Nickfarbe · Tannengrün','Kräftiges, ruhiges Waldgrün für deinen Nicknamen. Dauerhaft freischalten und jederzeit aktivieren.',150,'DECORATION',true),
('nick-plum','Nickfarbe · Aubergine','Dezentes, tiefes Violett für deinen Nicknamen. Dauerhaft freischalten und jederzeit aktivieren.',150,'DECORATION',true)
on conflict(sku) do nothing;

CREATE OR REPLACE FUNCTION public.ec_guard_profile_sensitive_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is not null and coalesce(new.is_primary_head_admin,false) is distinct from coalesce(old.is_primary_head_admin,false) then raise exception 'Betreiberkennung ist geschützt.'; end if;
 if auth.uid() is not null and auth.uid()=old.id and not public.ec_is_head_admin() then
   if new.role is distinct from old.role or new.community_points is distinct from old.community_points or (new.purchase_points is distinct from old.purchase_points and current_user <> 'postgres') or (new.account_badge is distinct from old.account_badge and current_user <> 'postgres') or new.points is distinct from old.points or new.status is distinct from old.status or new.account_status is distinct from old.account_status or new.is_suspended is distinct from old.is_suspended or new.suspended_at is distinct from old.suspended_at or new.suspension_reason is distinct from old.suspension_reason or new.suspended_by is distinct from old.suspended_by or new.forum_moderator is distinct from old.forum_moderator or new.is_verified is distinct from old.is_verified or new.verified_at is distinct from old.verified_at or new.verified_by is distinct from old.verified_by or new.is_test_account is distinct from old.is_test_account or new.admin_responsibilities is distinct from old.admin_responsibilities or new.head_admin_responsibilities is distinct from old.head_admin_responsibilities then
     raise exception 'Geschützte Kontofelder dürfen nicht selbst geändert werden.';
   end if;
 end if;
 return new;
end;$function$
;

create or replace function public.ec_guard_market_nick_color()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.market_nickname_color is not null and
 not (new.account_status='ACTIVE' and (coalesce(new.is_primary_head_admin,false) or new.role::text in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN','SUPPORTER','MUNICIPALITY') or new.account_badge='BUSINESS'))
 and not exists(select 1 from public.kaufpunkte_purchases k where k.user_id=new.id and k.sku=new.market_nickname_color) then
   if tg_op='UPDATE' and new.market_nickname_color is not distinct from old.market_nickname_color then
     new.market_nickname_color:=null;
   else raise exception 'Nickfarbe ist nicht freigeschaltet';
   end if;
 end if;
 return new;
end $$;
revoke all on function public.ec_guard_market_nick_color() from public,anon,authenticated;
create trigger ec_guard_market_nick_color before insert or update of market_nickname_color,role,account_badge,account_status,is_primary_head_admin on public.profiles for each row execute function public.ec_guard_market_nick_color();

create or replace function public.ec_activate_nick_color(p_sku text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid:=auth.uid(); p public.profiles%rowtype; free_role boolean; paid integer:=0;
begin
 if uid is null then raise exception 'Login erforderlich'; end if;
 if p_sku is not null and p_sku not in ('nick-petrol','nick-fir','nick-plum') then raise exception 'Ungültige Nickfarbe'; end if;
 select * into p from public.profiles where id=uid for update;
 if not found or p.account_status<>'ACTIVE' then raise exception 'Aktives Konto erforderlich'; end if;
 free_role:=coalesce(p.is_primary_head_admin,false) or p.role::text in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN','SUPPORTER','MUNICIPALITY') or p.account_badge='BUSINESS';
 if p_sku is not null and not exists (select 1 from public.kaufpunkte_catalog where sku=p_sku and active) then raise exception 'Artikel nicht verfügbar'; end if;
 if p_sku is not null and not free_role and not exists(select 1 from public.kaufpunkte_purchases where user_id=uid and sku=p_sku) then
   perform public.kaufpunkte_my_marketplace();
   select purchase_points into p.purchase_points from public.profiles where id=uid;
   if p.purchase_points<150 then raise exception 'Nicht genug Kaufpunkte'; end if;
   update public.profiles set purchase_points=purchase_points-150 where id=uid;
   insert into public.kaufpunkte_purchases(user_id,sku,price_paid) values(uid,p_sku,150);
   insert into public.kaufpunkte_spend_history(user_id,sku,spent) values(uid,p_sku,150);
   paid:=150;
 end if;
 update public.profiles set market_nickname_color=p_sku where id=uid;
 return jsonb_build_object('sku',p_sku,'price_paid',paid,'balance',(select purchase_points from public.profiles where id=uid));
end $$;
revoke all on function public.ec_activate_nick_color(text) from public,anon;
grant execute on function public.ec_activate_nick_color(text) to authenticated;

CREATE OR REPLACE FUNCTION public.kaufpunkte_buy(p_sku text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid:=auth.uid(); price_value integer; bal integer;
begin
 if uid is null then raise exception 'Login erforderlich'; end if;
 if p_sku in ('nick-petrol','nick-fir','nick-plum') then return public.ec_activate_nick_color(p_sku); end if;
 if p_sku='sideboard-background' and public.ec_sideboard_background_free_admin() then
   select purchase_points into bal from public.profiles where id=uid;
   return jsonb_build_object('balance',bal,'sku',p_sku,'free_admin',true);
 end if;
 perform public.kaufpunkte_my_marketplace();
 select price into price_value from public.kaufpunkte_catalog where sku=p_sku and active for share;
 if not found then raise exception 'Artikel nicht verfügbar'; end if;
 select purchase_points into bal from public.profiles where id=uid for update;
 if p_sku not in ('supporter-3m','highlight-1d','highlight-3d','highlight-7d','highlight-14d','highlight-30d') and exists(select 1 from public.kaufpunkte_purchases where user_id=uid and sku=p_sku) then raise exception 'Bereits gekauft'; end if;
 if bal < price_value then raise exception 'Nicht genug Kaufpunkte'; end if;
 update public.profiles set purchase_points=purchase_points-price_value where id=uid;
 if p_sku in ('highlight-1d','highlight-3d','highlight-7d','highlight-14d','highlight-30d') then
   insert into public.kaufpunkte_highlights(user_id,active_until)
    values(uid,now() + (substring(p_sku from 'highlight-([0-9]+)d')::integer * interval '1 day'))
   on conflict(user_id) do update set active_until =
    greatest(public.kaufpunkte_highlights.active_until,now()) +
    (substring(p_sku from 'highlight-([0-9]+)d')::integer * interval '1 day');
 elsif p_sku='supporter-3m' then
   update public.profiles set supporter_until=greatest(coalesce(supporter_until,now()),now())+interval '3 months' where id=uid;
 else
   insert into public.kaufpunkte_purchases(user_id,sku,price_paid) values(uid,p_sku,price_value);
 end if;
 insert into public.kaufpunkte_spend_history(user_id,sku,spent) values(uid,p_sku,price_value);
 return jsonb_build_object('balance',bal-price_value,'sku',p_sku);
end $function$
;
CREATE OR REPLACE FUNCTION public.kaufpunkte_my_marketplace()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid:=auth.uid(); p public.profiles%rowtype;
begin
 if uid is null then raise exception 'Login erforderlich'; end if;
 select * into p from public.profiles where id=uid for update;
 if not found then raise exception 'Profil nicht gefunden'; end if;
 if not exists(select 1 from public.kaufpunkte_initializations where user_id=uid) then
   update public.profiles set purchase_points=greatest(coalesce(purchase_points,0),greatest(coalesce(points,0),0)*2) where id=uid;
   insert into public.kaufpunkte_initializations(user_id) values(uid);
 end if;
 return jsonb_build_object('balance',(select purchase_points from public.profiles where id=uid),
 'normal_points',p.points,'nick_color',p.market_nickname_color,'nick_free',(p.account_status='ACTIVE' and (coalesce(p.is_primary_head_admin,false) or p.role::text in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN','SUPPORTER','MUNICIPALITY') or p.account_badge='BUSINESS')),'catalog',(select coalesce(jsonb_agg(to_jsonb(c) order by c.price), '[]'::jsonb) from public.kaufpunkte_catalog c where active),
 'owned',(select coalesce(jsonb_agg(k.sku),'[]'::jsonb) from public.kaufpunkte_purchases k where k.user_id=uid),
 'highlight_until',(select active_until from public.kaufpunkte_highlights where user_id=uid),
 'wishlist',(select coalesce(jsonb_agg(w.sku),'[]'::jsonb) from public.kaufpunkte_wishlist w where w.user_id=uid),
 'purchase_history',(select coalesce(jsonb_agg(jsonb_build_object('sku',k.sku,'price',k.spent,'date',k.created_at) order by k.created_at desc),'[]'::jsonb) from public.kaufpunkte_spend_history k where k.user_id=uid));
end $function$
;
CREATE OR REPLACE FUNCTION public.kaufpunkte_set_price(p_sku text, p_price integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not public.ec_has_admin_permission('manage_marketplace') then
  raise exception 'Nur der Betreiber darf Preise ändern';
 end if;
 if p_sku in ('nick-petrol','nick-fir','nick-plum') and p_price is distinct from 150 then raise exception 'Nickfarben kosten jeweils 150 Kaufpunkte'; end if;
 if p_price is null or p_price<0 then raise exception 'Ungültiger Preis'; end if;
 update public.kaufpunkte_catalog set price=p_price where sku=p_sku;
 if not found then raise exception 'Artikel nicht gefunden'; end if;
end $function$
;
