-- One-time 2026 Christmas gift, requested by the operator.
-- Campaign and every member's payment are committed atomically.
create table if not exists private.ec_christmas_gift_campaigns (
 campaign_year integer primary key,
 started_at timestamptz not null default now(),
 recipient_count integer not null default 0
);
create table if not exists private.ec_christmas_gifts (
 campaign_year integer not null references private.ec_christmas_gift_campaigns(campaign_year),
 member_id uuid not null references public.profiles(id) on delete cascade,
 id uuid not null unique default gen_random_uuid(),
 awarded_at timestamptz not null default now(),
 primary key (campaign_year,member_id)
);
alter table private.ec_christmas_gift_campaigns enable row level security;
alter table private.ec_christmas_gifts enable row level security;
revoke all on private.ec_christmas_gift_campaigns,private.ec_christmas_gifts from public,anon,authenticated;

create or replace function private.ec_send_christmas_2026_gifts()
returns integer language plpgsql security definer set search_path = '' as $$
declare
 v_actor uuid;
 v_actor_name text;
 v_member record;
 v_reward uuid;
 v_message uuid;
 v_count integer := 0;
 v_reason text := 'Weihnachtsgeschenk 2026 – 20 Community-Punkte vom Betreiber';
begin
 select id,coalesce(nullif(btrim(nickname),''),'egga') into strict v_actor,v_actor_name
 from public.profiles where role::text='HEAD_ADMIN' and is_primary_head_admin and account_status='ACTIVE' and not coalesce(is_suspended,false);
 insert into private.ec_christmas_gift_campaigns(campaign_year) values(2026) on conflict do nothing;
 if not found then return 0; end if;
 for v_member in select id,nickname from public.profiles
 where id<>v_actor and account_status='ACTIVE' and not coalesce(is_suspended,false)
 and not coalesce(is_test_account,false) order by id for update
 loop
   insert into private.ec_christmas_gifts(campaign_year,member_id) values(2026,v_member.id)
   on conflict do nothing returning id into v_reward;
   if not found then continue; end if;
   update public.profiles set points=coalesce(points,0)+20,updated_at=now() where id=v_member.id;
   insert into public.messages(sender_id,receiver_id,content,is_read,message_type,points_delta)
   values(v_actor,v_member.id,
     '🎄 Merry Christmas, '||coalesce(nullif(btrim(v_member.nickname),''),'liebes Community-Mitglied')||'! 🎁'||E'\n\n'||
     'Ich wünsche dir und deinen Liebsten von Herzen ein wunderschönes Weihnachtsfest, entspannte Feiertage, Gesundheit und viele unvergessliche Momente.'||E'\n\n'||
     'Danke, dass du Teil unserer Ennstal-Connect-Community bist und sie mit Leben füllst. Als kleines persönliches Weihnachtsgeschenk bekommst du heute 20 Community-Punkte von mir!'||E'\n\n'||
     'Frohe Weihnachten und alles Liebe,'||E'\n'||v_actor_name||' – dein Betreiber ❤️'||E'\n\n'||
     'Diese Weihnachtsnachricht wurde automatisch für dich verschickt.',
     false,'POINTS',20) returning id into v_message;
   insert into public.point_transactions(member_id,actor_id,kind,amount,reason,category,source_type,source_id,automated,message_id)
   values(v_member.id,v_actor,'PLUS',20,v_reason,'CHRISTMAS_2026','CHRISTMAS_GIFT',v_reward,true,v_message);
   insert into public.point_history(user_id,amount,delta,reason,changed_by) values(v_member.id,20,20,v_reason,v_actor);
   v_count:=v_count+1;
 end loop;
 update private.ec_christmas_gift_campaigns set recipient_count=v_count where campaign_year=2026;
 insert into public.admin_logs(actor_id,action,target_type,target_id,details)
 values(v_actor,'CHRISTMAS_GIFT_2026','PROFILE',v_actor,jsonb_build_object('delta_per_member',20,'recipient_count',v_count,'reason',v_reason,'automatic',true));
 return v_count;
end;
$$;
revoke all on function private.ec_send_christmas_2026_gifts() from public,anon,authenticated;
select private.ec_send_christmas_2026_gifts();
