-- Personal tasks and opt-in leaderboard preferences are not directly API-accessible.
create table private.ec_regional_personal_tasks (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 region_id uuid not null references public.regions(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 160),
 completed boolean not null default false,
 created_at timestamptz not null default now()
);
create index ec_regional_personal_tasks_owner_idx on private.ec_regional_personal_tasks(user_id,region_id,completed,created_at);
alter table private.ec_regional_personal_tasks enable row level security;
revoke all on private.ec_regional_personal_tasks from public,anon,authenticated;
create table private.ec_region_leaderboard_optins (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 enabled boolean not null default false
);
alter table private.ec_region_leaderboard_optins enable row level security;
revoke all on private.ec_region_leaderboard_optins from public,anon,authenticated;

create or replace function public.ec_regional_dashboard(p_region uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r uuid:=private.ec_active_regional_admin_region(); result jsonb:='{}'::jsonb;
begin
 if r is null or r is distinct from p_region or not public.ec_account_released(auth.uid()) then
  raise exception 'Keine Verwaltung für diese Region freigegeben.';
 end if;
 if public.ec_has_regional_permission(r,'MEMBERS') then
  result:=result||jsonb_build_object('members',(select count(*) from public.profiles p where p.home_region_id=r and not coalesce(p.is_test_account,false) and public.ec_account_released(p.id)),
   'new_members',(select count(*) from public.profiles p join public.account_approvals a on a.user_id=p.id where p.home_region_id=r and not coalesce(p.is_test_account,false) and public.ec_account_released(p.id) and coalesce(a.approved_at,p.created_at)>=now()-interval '30 days'));
 end if;
 if private.ec_has_active_regional_profile_right('account_review') then
  result:=result||jsonb_build_object('approvals',(select count(*) from public.account_approvals a join public.profiles p on p.id=a.user_id where p.home_region_id=r and not coalesce(p.is_test_account,false) and a.status in ('PENDING','CHANGES_REQUIRED')));
 end if;
 if private.ec_has_active_regional_profile_right('manage_reports') then
  result:=result||jsonb_build_object('reports',(select count(*) from public.reports a join public.profiles p on p.id=a.reported_user_id where p.home_region_id=r and not coalesce(p.is_test_account,false) and a.status::text='PENDING'));
 end if;
 if private.ec_has_active_regional_profile_right('manage_verifications') then
  result:=result||jsonb_build_object('verifications',(select count(*) from public.profiles p where p.home_region_id=r and not coalesce(p.is_test_account,false) and public.ec_account_released(p.id) and p.verification_required_at is not null and not coalesce(p.is_verified,false)));
 end if;
 if public.ec_has_regional_permission(r,'EVENTS') then
  result:=result||jsonb_build_object('events',(select count(*) from public.community_events e where e.region_id=r and e.status='ACTIVE' and e.event_at>=now()));
 end if;
 if public.ec_has_regional_permission(r,'GROUPS') then
  result:=result||jsonb_build_object('groups',(select count(*) from public.community_groups g where g.region_id=r));
 end if;
 if public.ec_has_regional_permission(r,'PROPERTIES') then
  result:=result||jsonb_build_object('properties',(select count(*) from public.property_listings l where l.region_id=r and l.status='PENDING'));
 end if;
 if public.ec_has_regional_permission(r,'BUSINESSES') then
  result:=result||jsonb_build_object('businesses',(select count(*) from public.business_listings l where l.region_id=r and l.is_active));
 end if;
 return jsonb_build_object('region_id',r,'stats',result,'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'completed',t.completed,'created_at',t.created_at) order by t.completed,t.created_at desc) from private.ec_regional_personal_tasks t where t.user_id=auth.uid() and t.region_id=r),'[]'::jsonb));
end $$;
create or replace function public.ec_regional_task_set(p_region uuid,p_task_id uuid default null,p_title text default null,p_completed boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r uuid:=private.ec_active_regional_admin_region(); t private.ec_regional_personal_tasks%rowtype;
begin
 if r is null or r is distinct from p_region or not public.ec_account_released(auth.uid()) then raise exception 'Keine Verwaltung für diese Region freigegeben.'; end if;
 if p_task_id is null then
  if p_title is null or char_length(btrim(p_title)) not between 1 and 160 then raise exception 'Bitte einen Aufgabentitel mit 1–160 Zeichen eingeben.'; end if;
  if (select count(*) from private.ec_regional_personal_tasks where user_id=auth.uid() and region_id=r and not completed)>=100 then raise exception 'Bitte zuerst offene Aufgaben abschließen.'; end if;
  insert into private.ec_regional_personal_tasks(user_id,region_id,title) values(auth.uid(),r,btrim(p_title)) returning * into t;
 else
  update private.ec_regional_personal_tasks set completed=coalesce(p_completed,false) where id=p_task_id and user_id=auth.uid() and region_id=r returning * into t;
  if not found then raise exception 'Aufgabe nicht gefunden.'; end if;
 end if;
 return jsonb_build_object('id',t.id,'title',t.title,'completed',t.completed,'created_at',t.created_at);
end $$;
create or replace function public.ec_region_leaderboard_preference(p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.ec_account_released(auth.uid()) then raise exception 'Freigegebenes Konto erforderlich.'; end if;
 insert into private.ec_region_leaderboard_optins(user_id,enabled) values(auth.uid(),coalesce(p_enabled,false))
 on conflict(user_id) do update set enabled=excluded.enabled;
 return coalesce(p_enabled,false);
end $$;
create or replace function public.ec_region_engagement(p_region uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); home uuid; score integer; recent jsonb; ranking jsonb;
begin
 if not public.ec_account_released(uid) then raise exception 'Freigegebenes Konto erforderlich.'; end if;
 if not exists(select 1 from public.regions r where r.id=p_region and r.is_active) then raise exception 'Region nicht verfügbar.'; end if;
 select p.home_region_id into home from public.profiles p where p.id=uid;
 score:=coalesce((private.ec_activity_score(uid)->>'score')::integer,0);
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname) order by p.joined desc),'[]'::jsonb) into recent from (
  select p.id,p.nickname,coalesce(a.approved_at,p.created_at) joined from public.profiles p join public.account_approvals a on a.user_id=p.id
  where p.home_region_id=p_region and p.id<>uid and not coalesce(p.is_test_account,false) and not coalesce(p.is_primary_head_admin,false) and public.ec_account_released(p.id)
  and coalesce(a.approved_at,p.created_at)>=now()-interval '30 days' order by joined desc limit 8
 ) p;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'score',p.score) order by p.score desc,p.nickname,p.id),'[]'::jsonb) into ranking from (
  select p.id,p.nickname,coalesce((private.ec_activity_score(p.id)->>'score')::integer,0) score
  from public.profiles p join private.ec_region_leaderboard_optins o on o.user_id=p.id and o.enabled
  where p.home_region_id=p_region and not coalesce(p.is_test_account,false) and not coalesce(p.is_primary_head_admin,false) and public.ec_account_released(p.id)
  order by score desc,p.nickname,p.id limit 10
 ) p;
 return jsonb_build_object('region_id',p_region,'home_region_id',home,'score',score,'opted_in',coalesce((select enabled from private.ec_region_leaderboard_optins where user_id=uid),false),'recent',recent,'ranking',ranking);
end $$;
revoke all on function public.ec_regional_dashboard(uuid),public.ec_regional_task_set(uuid,uuid,text,boolean),public.ec_region_leaderboard_preference(boolean),public.ec_region_engagement(uuid) from public,anon,authenticated;
grant execute on function public.ec_regional_dashboard(uuid),public.ec_regional_task_set(uuid,uuid,text,boolean),public.ec_region_leaderboard_preference(boolean),public.ec_region_engagement(uuid) to authenticated;
