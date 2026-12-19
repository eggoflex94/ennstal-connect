-- Today's opt-in birthday list and annual server-side gift.
create or replace function private.ec_birthday_matches(p_birth date, p_today date)
returns boolean language sql immutable strict set search_path = '' as $$
 select p_birth < p_today and (
   (extract(month from p_birth)=extract(month from p_today) and extract(day from p_birth)=extract(day from p_today))
   or (extract(month from p_birth)=2 and extract(day from p_birth)=29
       and extract(month from p_today)=2 and extract(day from p_today)=28
       and extract(month from (p_today+1))=3)
 );
$$;

create table if not exists private.ec_birthday_rewards (
 member_id uuid not null references public.profiles(id) on delete cascade,
 reward_year integer not null,
 id uuid not null unique default gen_random_uuid(),
 awarded_at timestamptz not null default now(),
 primary key (member_id,reward_year)
);
alter table private.ec_birthday_rewards enable row level security;
revoke all on private.ec_birthday_rewards from public, anon, authenticated;

-- Only the explicitly shared birthday list is returned, never full dates or age.
create or replace function public.ec_todays_birthdays()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
 v_viewer uuid := auth.uid();
 v_today date := (now() at time zone 'Europe/Vienna')::date;
 v_visible boolean;
 v_members jsonb;
begin
 select birthday_visible into v_visible from public.profiles where id=v_viewer and account_status='ACTIVE' and not coalesce(is_suspended,false);
 if not found then raise exception 'Aktives Profil erforderlich'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',p.id,'nickname',p.nickname,'avatar_url',p.avatar_url,
   'role',p.role,'account_badge',p.account_badge,'is_primary_head_admin',p.is_primary_head_admin,
   'supporter_until',p.supporter_until,'role_display_label',p.role_display_label,
   'role_star_url',p.role_star_url,'role_accent_color',p.role_accent_color,
   'market_nickname_color',p.market_nickname_color
 ) order by lower(p.nickname),p.id),'[]'::jsonb) into v_members
 from public.profiles p
 where p.birthday_visible and p.account_status='ACTIVE' and not coalesce(p.is_suspended,false)
 and not coalesce(p.is_test_account,false) and private.ec_birthday_matches(p.birth_date,v_today)
 and not exists(select 1 from public.blocked_users b where (b.blocker_id=v_viewer and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=v_viewer))
 and not exists(select 1 from public.user_blocks b where (b.blocker_id=v_viewer and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=v_viewer));
 return jsonb_build_object('visible',v_visible,'members',v_members);
end;
$$;

create or replace function public.ec_set_birthday_visibility(p_visible boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if p_visible is null or auth.uid() is null then raise exception 'Ungültige Einstellung'; end if;
 update public.profiles set birthday_visible=p_visible, updated_at=now()
 where id=auth.uid() and account_status='ACTIVE' and not coalesce(is_suspended,false);
 if not found then raise exception 'Aktives Profil erforderlich'; end if;
 return p_visible;
end;
$$;
revoke all on function public.ec_todays_birthdays() from public, anon;
revoke all on function public.ec_set_birthday_visibility(boolean) from public, anon;
grant execute on function public.ec_todays_birthdays() to authenticated;
grant execute on function public.ec_set_birthday_visibility(boolean) to authenticated;

create or replace function private.ec_award_birthday_rewards()
returns integer language plpgsql security definer set search_path = '' as $$
declare
 v_today date := (now() at time zone 'Europe/Vienna')::date;
 v_year integer := extract(year from v_today)::integer;
 v_actor uuid;
 v_actor_name text;
 v_member record;
 v_reward uuid;
 v_message uuid;
 v_count integer := 0;
 v_reason text := 'Geburtstagsgeschenk – 15 Community-Punkte';
begin
 select id,coalesce(nullif(btrim(nickname),''),'egga') into v_actor,v_actor_name
 from public.profiles where role::text='HEAD_ADMIN' and is_primary_head_admin and account_status='ACTIVE' and not coalesce(is_suspended,false);
 if not found then raise exception 'Aktiver Betreiber für Geburtstagsgeschenke fehlt'; end if;
 for v_member in select id,nickname from public.profiles
  where id<>v_actor and account_status='ACTIVE' and not coalesce(is_suspended,false)
  and not coalesce(is_test_account,false) and private.ec_birthday_matches(birth_date,v_today)
  order by id for update
 loop
  insert into private.ec_birthday_rewards(member_id,reward_year)
  values(v_member.id,v_year) on conflict(member_id,reward_year) do nothing returning id into v_reward;
  if not found then continue; end if;
  update public.profiles set points=coalesce(points,0)+15,updated_at=now() where id=v_member.id;
  insert into public.messages(sender_id,receiver_id,content,is_read,message_type,points_delta)
  values(v_actor,v_member.id,
    '🎂 Alles Gute zum Geburtstag, '||coalesce(nullif(btrim(v_member.nickname),''),'liebes Community-Mitglied')||'! 🎉'||E'\n\n'||
    'Ich wünsche dir persönlich und im Namen der gesamten Ennstal-Connect-Community einen wunderschönen Geburtstag, viel Glück, Gesundheit und viele schöne Momente im neuen Lebensjahr.'||E'\n\n'||
    'Als kleines Geburtstagsgeschenk bekommst du heute 15 Community-Punkte von mir. Schön, dass du Teil unserer Community bist!'||E'\n\n'||
    'Liebe Grüße, '||v_actor_name||' – dein Betreiber ❤️'||E'\n\n'||
    'Diese Geburtstagsnachricht wurde automatisch für dich verschickt.',
    false,'POINTS',15) returning id into v_message;
  insert into public.point_transactions(member_id,actor_id,kind,amount,reason,category,source_type,source_id,automated,message_id)
  values(v_member.id,v_actor,'PLUS',15,v_reason,'BIRTHDAY','BIRTHDAY',v_reward,true,v_message);
  insert into public.point_history(user_id,amount,delta,reason,changed_by) values(v_member.id,15,15,v_reason,v_actor);
  v_count := v_count+1;
 end loop;
 return v_count;
end;
$$;
revoke all on function private.ec_award_birthday_rewards() from public, anon, authenticated;
revoke all on function private.ec_birthday_matches(date,date) from public, anon, authenticated;

select cron.schedule('ec-birthday-rewards','*/15 * * * *','select private.ec_award_birthday_rewards();');
