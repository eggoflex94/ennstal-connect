-- Active staff have this cosmetic entitlement without spending purchase points.
create function public.ec_sideboard_background_free_admin()
returns boolean language sql stable security invoker set search_path='' as $$
 select exists (
  select 1 from public.profiles p where p.id=(select auth.uid()) and p.account_status='ACTIVE'
   and (p.role::text in ('HEAD_ADMIN','ADMIN','REGIONAL_ADMIN')
    or exists(select 1 from public.regional_admin_assignments a where a.user_id=p.id and a.active))
 );
$$;
revoke all on function public.ec_sideboard_background_free_admin() from public,anon;
grant execute on function public.ec_sideboard_background_free_admin() to authenticated;

create function public.ec_sideboard_background_allowed()
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.account_status='ACTIVE')
 and ((select public.ec_sideboard_background_free_admin()) or exists(
  select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'
 ));
$$;
revoke all on function public.ec_sideboard_background_allowed() from public,anon;
grant execute on function public.ec_sideboard_background_allowed() to authenticated;

alter policy "sideboard own purchased settings read" on public.personal_sideboard_backgrounds using (user_id=(select auth.uid()) and (select public.ec_sideboard_background_allowed()));
alter policy "sideboard own purchased settings insert" on public.personal_sideboard_backgrounds with check (user_id=(select auth.uid()) and (select public.ec_sideboard_background_allowed()));
alter policy "sideboard own purchased settings update" on public.personal_sideboard_backgrounds using (user_id=(select auth.uid()) and (select public.ec_sideboard_background_allowed())) with check (user_id=(select auth.uid()) and (select public.ec_sideboard_background_allowed()));
alter policy "sideboard own purchased image read" on storage.objects using (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and (select public.ec_sideboard_background_allowed()));
alter policy "sideboard own purchased image insert" on storage.objects with check (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and (select public.ec_sideboard_background_allowed()));
alter policy "sideboard own purchased image update" on storage.objects using (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and (select public.ec_sideboard_background_allowed())) with check (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and (select public.ec_sideboard_background_allowed()));
alter policy "sideboard own purchased image delete" on storage.objects using (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and (select public.ec_sideboard_background_allowed()));

-- Preserve the existing buy procedure verbatim except for the free-admin guard on this SKU.
CREATE OR REPLACE FUNCTION public.kaufpunkte_buy(p_sku text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid:=auth.uid(); price_value integer; bal integer;
begin
 if uid is null then raise exception 'Login erforderlich'; end if;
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
end $function$;
