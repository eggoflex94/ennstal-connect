create or replace function public.kaufpunkte_catalog_authors_v2()
returns table(sku text,nickname text,role text,is_primary_head_admin boolean,account_badge text,role_star_url text,role_display_label text,role_accent_color text,supporter_until timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.sku,p.nickname,p.role::text,coalesce(p.is_primary_head_admin,false),
         p.account_badge,p.role_star_url,p.role_display_label,p.role_accent_color,p.supporter_until
  from public.kaufpunkte_catalog c
  left join public.profiles p on p.id=c.author_id where c.active=true;
$$;
revoke all on function public.kaufpunkte_catalog_authors_v2() from public, anon;
grant execute on function public.kaufpunkte_catalog_authors_v2() to authenticated, service_role;
update public.kaufpunkte_catalog set title=replace(title,'Supporter','Community Plus'), description=replace(description,'Supporter','Community Plus') where title like '%Supporter%' or description like '%Supporter%';