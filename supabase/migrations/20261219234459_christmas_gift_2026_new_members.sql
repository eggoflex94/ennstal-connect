create or replace function private.ec_send_christmas_2026_new_members()
returns integer language plpgsql security definer set search_path = '' as $$
declare
 v_start timestamptz;
 v_cutoff timestamptz := timestamp '2026-12-27 00:00:00' at time zone 'Europe/Vienna';
 v_actor uuid;
 v_actor_name text;
 v_member record;
 v_reward uuid;
 v_message uuid;
 v_count integer := 0;
 v_reason text := 'Weihnachtsgeschenk 2026 – 20 Community-Punkte vom Betreiber';
begin
 select started_at into v_start from private.ec_christmas_gift_campaigns where campaign_year=2026 for update;
 if not found then return 0; end if;
 select id,coalesce(nullif(btrim(nickname),''),'egga') into strict v_actor,v_actor_name
 from public.profiles where role::text='HEAD_ADMIN' and is_primary_head_admin and account_status='ACTIVE' and not coalesce(is_suspended,false);
 for v_member in select p.id,p.nickname from public.profiles p
 join public.account_approvals a on a.user_id=p.id
 where p.id<>v_actor and p.account_status='ACTIVE' and not coalesce(p.is_suspended,false)
 and not coalesce(p.is_test_account,false) and a.status='APPROVED'
 and a.approved_at>=v_start and a.approved_at<v_cutoff
 and not exists(select 1 from private.ec_christmas_gifts g where g.campaign_year=2026 and g.member_id=p.id)
 order by p.id for update of p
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
 if v_count>0 then
   update private.ec_christmas_gift_campaigns set recipient_count=recipient_count+v_count where campaign_year=2026;
   insert into public.admin_logs(actor_id,action,target_type,target_id,details)
   values(v_actor,'CHRISTMAS_GIFT_2026','PROFILE',v_actor,jsonb_build_object('delta_per_member',20,'recipient_count',v_count,'reason',v_reason,'automatic',true,'newly_approved',true));
 end if;
 -- A final scan after midnight catches approvals just before the cutoff.
 if now()>=v_cutoff then
   perform cron.unschedule('ec-christmas-2026-new-members');
 end if;
 return v_count;
end;
$$;
revoke all on function private.ec_send_christmas_2026_new_members() from public,anon,authenticated;
select cron.schedule('ec-christmas-2026-new-members','*/5 * * * *','select private.ec_send_christmas_2026_new_members();');
select private.ec_send_christmas_2026_new_members();
