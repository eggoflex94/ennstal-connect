-- Account approval is mandatory, separate from account suspension.
CREATE OR REPLACE FUNCTION public.ec_account_released(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT EXISTS (SELECT 1 FROM public.account_approvals a JOIN public.profiles p ON p.id=a.user_id
 WHERE a.user_id=p_user AND a.status IN ('APPROVED','LEGACY_ACTIVE') AND p.account_status='ACTIVE') $$;
REVOKE ALL ON FUNCTION public.ec_account_released(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ec_account_released(uuid) TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.ec_check_approval_request()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_path text:=trim(both '/' from coalesce(current_setting('request.path',true),'')); v_method text:=coalesce(current_setting('request.method',true),'');
BEGIN
  IF auth.uid() IS NULL OR public.ec_account_released(auth.uid()) THEN RETURN; END IF;
  -- Suspended accounts retain their existing reactivation workflow; pending accounts are separate.
  IF EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.account_status='SUSPENDED') THEN RETURN; END IF;
  IF v_path IN ('rpc/ec_my_account_approval','rpc/ec_submit_account_corrections','rpc/ensure_current_profile') THEN RETURN; END IF;
  IF v_path IN ('profiles','regions') AND v_method IN ('GET','HEAD') THEN RETURN; END IF;
  RAISE EXCEPTION 'Dein Account wartet auf die Freigabe.' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION public.ec_check_approval_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ec_check_approval_request() TO anon,authenticated,service_role;
ALTER ROLE authenticator SET pgrst.db_pre_request='public.ec_check_approval_request';
NOTIFY pgrst,'reload config';

CREATE POLICY ec_approval_profile_visibility ON public.profiles AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING (id=(SELECT auth.uid()) OR ((SELECT auth.uid()) IS NULL AND public.ec_account_released(id)) OR
 ((SELECT public.ec_account_released(auth.uid())) AND (public.ec_account_released(id) OR public.ec_can_review_account(id))));
CREATE POLICY ec_approval_profile_updates ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
USING ((SELECT public.ec_account_released(auth.uid()))) WITH CHECK ((SELECT public.ec_account_released(auth.uid())));

CREATE OR REPLACE FUNCTION public.community_member_directory()
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with viewer as (
    select public.ec_has_admin_permission('view_personal_data') as is_admin
  )
  select (
    to_jsonb(p)
    || jsonb_build_object(
      'last_name',
      case
        when viewer.is_admin then p.last_name
        when coalesce(p.privacy_settings ->> 'last_name', 'PUBLIC') = 'ADMIN_ONLY' then null
        else p.last_name
      end,
      'is_online',
      case
        when coalesce(p.hide_online_status, false) then false
        else coalesce(p.is_online, false)
          and p.last_active_at is not null
          and p.last_active_at >= now() - interval '5 minutes'
      end,
      'last_active_at',
      case when coalesce(p.hide_online_status, false) then null else p.last_active_at end,
      'regional_admin_region_ids',
      coalesce((
        select jsonb_agg(raa.region_id order by r.sort_order, r.name)
        from public.regional_admin_assignments raa join public.regions r on r.id=raa.region_id
        where raa.user_id=p.id and raa.active=true
      ),'[]'::jsonb),
      'regional_admin_regions',
      coalesce((
        select jsonb_agg(jsonb_build_object('id',r.id,'slug',r.slug,'name',r.name,'short_name',r.short_name) order by r.sort_order,r.name)
        from public.regional_admin_assignments raa join public.regions r on r.id=raa.region_id
        where raa.user_id=p.id and raa.active=true
      ),'[]'::jsonb),
      'municipality',
      coalesce((
        select jsonb_build_object('id',m.id,'name',m.official_name,'nav_label',m.nav_label,'region_id',m.region_id)
        from public.municipality_staff ms join public.municipality_profiles m on m.id=ms.municipality_id
        where ms.user_id=p.id and ms.active and m.active
        order by ms.is_primary desc,m.sort_order,m.official_name limit 1
      ),'null'::jsonb)
    )
  )
    - 'login_email' - 'suspension_reason' - 'weekly_online_seconds' - 'weekly_reward_awarded_at' - 'warnings_count'
  from public.profiles p cross join viewer
  where public.ec_account_released(auth.uid()) and public.ec_account_released(p.id) and p.account_status='ACTIVE' and not coalesce(p.is_test_account,false)
  order by case
    when p.role='HEAD_ADMIN' then 1
    when p.role='ADMIN' then 2
    when exists(select 1 from public.regional_admin_assignments raa where raa.user_id=p.id and raa.active=true) then 3
    when p.role='MUNICIPALITY' then 4
    when p.account_badge='BUSINESS' then 5
    when p.role='SUPPORTER' then 6
    else 7 end,
    lower(p.nickname);
$function$
;
CREATE OR REPLACE FUNCTION public.guest_region_home(p_region_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_region public.regions%rowtype;
  v_global boolean := lower(coalesce(p_region_slug,''))='global';
  result jsonb;
begin
  if not v_global then
    select * into v_region
    from public.regions
    where slug=lower(trim(p_region_slug)) and is_active=true
    limit 1;
    if v_region.id is null then raise exception 'Region nicht gefunden.'; end if;
  end if;

  select jsonb_build_object(
    'region', case when v_global then jsonb_build_object('slug','global','name','Global','short_name','Global')
                   else jsonb_build_object('id',v_region.id,'slug',v_region.slug,'name',v_region.name,'short_name',v_region.short_name,'accent',v_region.accent) end,
    'member_count', (
      select count(*) from public.profiles p
      where p.account_status='ACTIVE' and public.ec_account_released(p.id)
        and coalesce(p.is_test_account,false)=false
        and (v_global or p.home_region_id=v_region.id)
    ),
    'business_count', (
      select count(*) from public.profiles p
      where p.account_status='ACTIVE' and public.ec_account_released(p.id)
        and coalesce(p.is_test_account,false)=false
        and p.account_badge='BUSINESS'
        and (v_global or p.home_region_id=v_region.id)
    ),
    'sections', coalesce((
      select jsonb_agg(x order by (x->>'sort_order')::int)
      from (
        select jsonb_build_object(
          'id',h.id,'title',h.title,'content',left(coalesce(h.content,''),900),
          'image_url',h.image_url,'sort_order',h.sort_order
        ) x
        from public.homepage_sections h
        where h.is_visible=true
          and (
            v_global
            or h.region_id=v_region.id
            or h.region_id is null
            or upper(coalesce(h.publication_scope,''))='GLOBAL'
          )
        order by h.sort_order,h.created_at desc
        limit 8
      ) q
    ),'[]'::jsonb),
    'news', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('id',n.id,'title',n.title,'content',left(coalesce(n.content,''),360),'image_url',n.image_url,'created_at',n.created_at) x
        from public.news n
        where v_global or n.region_id=v_region.id or n.region_id is null
        order by n.created_at desc
        limit 5
      ) q
    ),'[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('id',e.id,'title',e.title,'description',left(coalesce(e.description,''),280),'event_at',e.event_at,'location',e.location,'image_url',e.image_url) x
        from public.community_events e
        where coalesce(e.status,'ACTIVE') not in ('CANCELLED','DELETED')
          and (v_global or e.region_id=v_region.id or e.region_id is null)
        order by e.event_at asc nulls last
        limit 5
      ) q
    ),'[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object('id',g.id,'name',g.name,'description',left(coalesce(g.description,''),240),'image_url',g.image_url) x
        from public.community_groups g
        where v_global or g.region_id=v_region.id or g.region_id is null
        order by g.is_featured desc,g.created_at desc
        limit 5
      ) q
    ),'[]'::jsonb),
    'properties', coalesce((
      select jsonb_agg(x)
      from (
        select jsonb_build_object(
          'id',l.id,'title',l.title,'offer_type',l.offer_type,'property_type',l.property_type,
          'location',l.location,'price',l.price,'image_url',l.image_url,'is_featured',l.is_featured
        ) x
        from public.property_listings l
        where l.status='ACTIVE'
          and (
            v_global
            or l.is_global=true
            or l.region_id=v_region.id
          )
        order by l.is_featured desc,l.approved_at desc nulls last,l.created_at desc
        limit 5
      ) q
    ),'[]'::jsonb)
  ) into result;

  return result;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.guest_region_members(p_region_slug text)
 RETURNS TABLE(id uuid, nickname text, avatar_url text, display_role text, account_badge text, company_name text, region_name text, is_operator boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with selected as (
    select r.id,r.name
    from public.regions r
    where r.slug=lower(trim(p_region_slug)) and r.is_active=true
  ),
  members as (
    select
      p.id,
      coalesce(nullif(trim(p.nickname),''),'Mitglied') as nickname,
      case when coalesce(p.privacy_settings->>'photos','PUBLIC')='PUBLIC' then p.avatar_url else null end as avatar_url,
      p.role::text as base_role,
      p.account_badge,
      case when p.account_badge='BUSINESS' then nullif(trim(p.company_name),'') else null end as company_name,
      p.home_region_id,
      coalesce(p.is_primary_head_admin,false) as is_operator
    from public.profiles p
    where p.account_status='ACTIVE' and public.ec_account_released(p.id)
      and coalesce(p.is_test_account,false)=false
      and (
        lower(trim(p_region_slug))='global'
        or p.home_region_id=(select id from selected)
        or coalesce(p.is_primary_head_admin,false)=true
      )
  )
  select
    m.id,m.nickname,m.avatar_url,
    case
      when m.is_operator then 'Betreiber'
      when upper(m.base_role) in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN') then 'Admin'
      when lower(trim(p_region_slug))<>'global'
        and exists(
          select 1 from public.regional_admin_assignments a
          where a.user_id=m.id
            and a.region_id=(select id from selected)
            and a.active=true
        ) then 'Regional Admin'
      when exists(
        select 1 from public.regional_admin_assignments a
        where a.user_id=m.id and a.active=true
      ) then 'Community Plus'
      when upper(m.base_role)='SUPPORTER' then 'Community Plus'
      when upper(m.base_role)='MUNICIPALITY' then 'Gemeinde'
      when m.account_badge='BUSINESS' then 'Unternehmen'
      else 'Mitglied'
    end as display_role,
    m.account_badge,m.company_name,
    coalesce((select r.name from public.regions r where r.id=m.home_region_id),'') as region_name,
    m.is_operator
  from members m
  order by
    case when m.is_operator then 0
         when upper(m.base_role) in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN') then 1
         when lower(trim(p_region_slug))<>'global' and exists(
           select 1 from public.regional_admin_assignments a
           where a.user_id=m.id and a.region_id=(select id from selected) and a.active=true
         ) then 1
         when m.account_badge='BUSINESS' then 2
         else 3 end,
    lower(m.nickname);
$function$
;

-- Restrictive policies cover Realtime and Storage as well as PostgREST for these surfaces.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['messages','friendships','forum_posts','forum_replies','community_groups','community_events','news','homepage_sections','profile_visits','profile_activity','notifications','community_requests','user_reports','property_listings']
 LOOP
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity) THEN
   EXECUTE format('CREATE POLICY ec_account_approval_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.ec_account_released(auth.uid()))) WITH CHECK ((SELECT public.ec_account_released(auth.uid())))',t);
  END IF;
 END LOOP;
END $$;
CREATE POLICY ec_account_approval_required ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.ec_account_released(auth.uid()))) WITH CHECK ((SELECT public.ec_account_released(auth.uid())));
