-- Prices for regional offers are based on the buyer's verified home community,
-- rather than a client-supplied region, so browsing another region cannot bypass pricing.
CREATE TABLE private.ec_region_market_prices(
 region_id uuid NOT NULL REFERENCES public.regions(id) ON DELETE CASCADE,
 sku text NOT NULL REFERENCES public.kaufpunkte_catalog(sku) ON DELETE CASCADE,
 price integer NOT NULL CHECK(price>=0 AND price<=1000000),
 updated_by uuid NOT NULL REFERENCES public.profiles(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(region_id,sku));
ALTER TABLE private.ec_region_market_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ec_region_market_prices FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ec_regional_market_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE r uuid:=private.ec_active_regional_admin_region();
BEGIN
 IF r IS NULL OR NOT public.ec_has_regional_permission(r,'MARKETPLACE') THEN RAISE EXCEPTION 'Keine regionale Marktplatzverwaltung freigegeben.'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('sku',c.sku,'title',c.title,'standard_price',c.price,'region_price',o.price,'effective_price',coalesce(o.price,c.price),'fixed_price',c.sku IN ('nick-petrol','nick-fir','nick-plum')) ORDER BY c.title) FROM public.kaufpunkte_catalog c LEFT JOIN private.ec_region_market_prices o ON o.sku=c.sku AND o.region_id=r WHERE c.active),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.ec_regional_set_market_price(p_sku text,p_price integer,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE r uuid:=private.ec_active_regional_admin_region(); v_old integer; v_reason text:=btrim(coalesce(p_reason,''));
BEGIN
 IF r IS NULL OR NOT public.ec_has_regional_permission(r,'MARKETPLACE') THEN RAISE EXCEPTION 'Keine regionale Marktplatzverwaltung freigegeben.'; END IF;
 IF length(v_reason) NOT BETWEEN 10 AND 500 THEN RAISE EXCEPTION 'Bitte Begründung mit 10 bis 500 Zeichen angeben.'; END IF;
 IF p_price IS NOT NULL AND (p_price<0 OR p_price>1000000) THEN RAISE EXCEPTION 'Ungültiger Preis.'; END IF;
 IF p_sku IN ('nick-petrol','nick-fir','nick-plum') THEN RAISE EXCEPTION 'Dieser Artikel hat einen einheitlichen Fixpreis.'; END IF;
 PERFORM 1 FROM public.kaufpunkte_catalog WHERE sku=p_sku AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Artikel nicht gefunden.'; END IF;
 SELECT price INTO v_old FROM private.ec_region_market_prices WHERE region_id=r AND sku=p_sku FOR UPDATE;
 IF p_price IS NULL THEN DELETE FROM private.ec_region_market_prices WHERE region_id=r AND sku=p_sku;
 ELSE INSERT INTO private.ec_region_market_prices(region_id,sku,price,updated_by) VALUES(r,p_sku,p_price,auth.uid())
 ON CONFLICT(region_id,sku) DO UPDATE SET price=excluded.price,updated_by=excluded.updated_by,updated_at=now(); END IF;
 INSERT INTO public.admin_log(actor_id,action,details) VALUES(auth.uid(),'REGIONAL_MARKET_PRICE',jsonb_build_object('region_id',r,'sku',p_sku,'previous',v_old,'price',p_price,'reason',v_reason));
 INSERT INTO public.admin_audit_events(actor_id,actor_role,action_key,object_type,reason,details) VALUES(auth.uid(),'REGIONAL_ADMIN','REGIONAL_MARKET_PRICE','marketplace',v_reason,jsonb_build_object('region_id',r,'sku',p_sku,'previous',v_old,'price',p_price));
END $$;
REVOKE ALL ON FUNCTION public.ec_regional_market_catalog(),public.ec_regional_set_market_price(text,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ec_regional_market_catalog(),public.ec_regional_set_market_price(text,integer,text) TO authenticated;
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
 'market_free',(p.role::text='ADMIN' and p.account_status='ACTIVE' and public.ec_has_admin_permission('free_marketplace') OR private.ec_has_active_regional_profile_right('free_marketplace')),'normal_points',p.points,'nick_color',p.market_nickname_color,'nick_free',(p.account_status='ACTIVE' and (coalesce(p.is_primary_head_admin,false) or p.role::text in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN','SUPPORTER','MUNICIPALITY') or p.account_badge='BUSINESS')),'catalog',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('price',coalesce(rc.price,c.price)) order by coalesce(rc.price,c.price)), '[]'::jsonb) from public.kaufpunkte_catalog c left join private.ec_region_market_prices rc on rc.sku=c.sku and rc.region_id=p.home_region_id where c.active),
 'owned',(select coalesce(jsonb_agg(k.sku),'[]'::jsonb) from public.kaufpunkte_purchases k where k.user_id=uid),
 'highlight_until',(select active_until from public.kaufpunkte_highlights where user_id=uid),
 'wishlist',(select coalesce(jsonb_agg(w.sku),'[]'::jsonb) from public.kaufpunkte_wishlist w where w.user_id=uid),
 'purchase_history',(select coalesce(jsonb_agg(jsonb_build_object('sku',k.sku,'price',k.spent,'date',k.created_at) order by k.created_at desc),'[]'::jsonb) from public.kaufpunkte_spend_history k where k.user_id=uid));
end $function$
;
CREATE OR REPLACE FUNCTION public.kaufpunkte_buy(p_sku text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid:=auth.uid(); price_value integer; regional_price integer; bal integer;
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
 select rc.price into regional_price from private.ec_region_market_prices rc join public.profiles p on p.home_region_id=rc.region_id where p.id=uid AND rc.sku=p_sku for share of rc;
 if found then price_value:=regional_price; end if;
 if exists(select 1 from public.profiles where id=uid and role::text='ADMIN' and account_status='ACTIVE') and public.ec_has_admin_permission('free_marketplace') OR private.ec_has_active_regional_profile_right('free_marketplace') then price_value:=0; end if;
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
