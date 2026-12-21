-- Deliberately public, read-only projection of the public-facing team directory.
-- Do not expose private profile grants, audit events, personal data or account information.
create or replace function public.ec_public_community_team()
returns table(user_id uuid,nickname text,avatar_url text,role_label text,region_id uuid,region_name text,responsibilities text[])
language sql stable security definer set search_path=''
as $$
with eligible as (
 select p.id,p.nickname,case when coalesce(p.privacy_settings->>'photos','PUBLIC')='PUBLIC' then p.avatar_url else null end avatar_url,
 p.role::text base_role,coalesce(p.is_primary_head_admin,false) operator,p.home_region_id,
 coalesce(p.admin_responsibilities,'{}'::text[]) responsibilities,p.head_admin_responsibilities,p.forum_moderator
 from public.profiles p where p.account_status='ACTIVE' and not coalesce(p.is_test_account,false)
 and public.ec_account_released(p.id)
 and (auth.uid() is null or public.ec_account_released(auth.uid()))
), regional as (
 select e.id,e.nickname,e.avatar_url,'Regional Admin'::text role_label,r.id region_id,r.name region_name,
 array(select distinct label from (
    select unnest(e.responsibilities) label
    union all
    select case permission when 'MEMBERS' then 'Mitgliederbetreuung' when 'EVENTS' then 'Veranstaltungen'
      when 'NEWS' then 'Neuigkeiten' when 'HOMEPAGE' then 'Regionsstartseite' when 'GROUPS' then 'Gruppen'
      when 'FORUM' then 'Forum-Moderation' when 'PROPERTIES' then 'Immobilien'
      when 'MARKETPLACE' then 'Marktplatz' when 'BUSINESSES' then 'Unternehmen'
      when 'ANNOUNCEMENTS' then 'Community-Ankündigungen' end
    from public.regional_moderation_assignments ma cross join lateral unnest(ma.permissions) permission
    where ma.user_id=e.id and ma.region_id=r.id and ma.active
 ) labels where label is not null and length(trim(label))>0 order by label) responsibilities
 from eligible e join public.regional_admin_assignments a on a.user_id=e.id and a.active
 join public.regions r on r.id=a.region_id and r.is_active where not e.operator
), other_contacts as (
 select e.id,e.nickname,e.avatar_url,case when e.operator then 'Betreiber' when e.base_role in ('ADMIN','HEAD_ADMIN') then 'Admin' else 'Community Plus · Moderation' end,
 case when e.base_role in ('ADMIN','HEAD_ADMIN') then null else r.id end,
 case when e.base_role in ('ADMIN','HEAD_ADMIN') then 'Alle Regionen' else r.name end,
 case when e.operator then array[coalesce(nullif(trim(e.head_admin_responsibilities),''),'Gesamtverantwortung, Sicherheit & Regeln')]
 else e.responsibilities || case when coalesce(e.forum_moderator,false) then array['Forum-Moderation'] else '{}'::text[] end end
 from eligible e left join public.regions r on r.id=e.home_region_id and r.is_active
 where (e.operator or e.base_role in ('ADMIN','HEAD_ADMIN') or (e.base_role='SUPPORTER' and (coalesce(e.forum_moderator,false) or cardinality(e.responsibilities)>0)))
 and not exists(select 1 from regional ra where ra.id=e.id)
)
select * from regional union all select * from other_contacts;
$$;
revoke all on function public.ec_public_community_team() from public,anon,authenticated;
grant execute on function public.ec_public_community_team() to anon,authenticated;
