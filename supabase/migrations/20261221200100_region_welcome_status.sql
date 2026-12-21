create or replace function public.ec_region_engagement(p_region uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); home uuid; score integer; recent jsonb; ranking jsonb;
begin
 if not public.ec_account_released(uid) then raise exception 'Freigegebenes Konto erforderlich.'; end if;
 if not exists(select 1 from public.regions r where r.id=p_region and r.is_active) then raise exception 'Region nicht verfügbar.'; end if;
 select p.home_region_id into home from public.profiles p where p.id=uid;
 score:=coalesce((private.ec_activity_score(uid)->>'score')::integer,0);
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'can_greet',p.can_greet,'greeted',p.greeted) order by p.joined desc),'[]'::jsonb) into recent from (
  select p.id,p.nickname,coalesce(a.approved_at,p.created_at) joined,
  p.created_at>=now()-interval '30 days' as can_greet,
  exists(select 1 from public.community_welcome_greetings w where w.sender_id=uid and w.recipient_id=p.id) as greeted
  from public.profiles p join public.account_approvals a on a.user_id=p.id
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
