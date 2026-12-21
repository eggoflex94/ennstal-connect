-- Public community shell: expose only the magazine hero's public display fields, not internal configuration.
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
  v_magazine jsonb:='{}'::jsonb;
  v_raw text;
begin
  if not v_global then
    select * into v_region
    from public.regions
    where slug=lower(trim(p_region_slug)) and is_active=true
    limit 1;
    if v_region.id is null then raise exception 'Region nicht gefunden.'; end if;
  end if;

  IF NOT v_global THEN
    SELECT h.content INTO v_raw FROM public.homepage_sections h WHERE h.is_visible AND h.region_id=v_region.id AND h.title='__ec_home_magazine_v1__' ORDER BY h.updated_at DESC LIMIT 1;
    BEGIN
      IF v_raw IS NOT NULL THEN v_magazine:=v_raw::jsonb; END IF;
    EXCEPTION WHEN invalid_text_representation THEN v_magazine:='{}'::jsonb;
    END;
  END IF;
  select jsonb_build_object(
    'magazine',jsonb_build_object('title',left(v_magazine->>'title',180),'intro',left(v_magazine->>'intro',500),'heroImage',left(v_magazine->>'heroImage',1500)),
    'marketplace',coalesce((select jsonb_agg(x) from (select jsonb_build_object('sku',c.sku,'title',c.title,'description',left(c.description,300),'image_url',c.image_url) x from public.kaufpunkte_catalog c where c.active order by c.price,c.title limit 30) z),'[]'::jsonb),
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
        where h.is_visible=true AND NOT starts_with(h.title,'__ec_')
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
