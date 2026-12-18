CREATE OR REPLACE FUNCTION public.reset_role_scoped_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if new.role is distinct from old.role and not coalesce(old.is_primary_head_admin,false) then
   new.forum_moderator:=false;
   new.admin_responsibilities:='{}'::text[];
   delete from public.user_permissions where user_id=new.id;
   insert into public.user_permissions(user_id) values(new.id) on conflict(user_id) do nothing;
   delete from public.admin_permissions where admin_id=new.id;
   delete from private.ec_global_account_review_grants where user_id=new.id;
 end if;
 return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin();
$function$;

CREATE OR REPLACE FUNCTION public.is_admin_or_head()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin();
$function$;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin();
$function$;

create or replace function public.ec_is_head_admin_user(p_user uuid default auth.uid()) returns boolean language sql stable security definer set search_path='public' as $$ select exists(select 1 from public.profiles where id=p_user and account_status='ACTIVE' and role::text='HEAD_ADMIN' and is_primary_head_admin is true); $$;

CREATE OR REPLACE FUNCTION public.ec_is_global_admin_user(p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin_user(p_user);
$function$;

CREATE OR REPLACE FUNCTION public.ec_is_regional_admin(p_region uuid, p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select false;
$function$;

CREATE OR REPLACE FUNCTION public.ec_can_admin_region(p_region uuid, p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin_user(p_user);
$function$;

CREATE OR REPLACE FUNCTION public.ec_has_admin_permission(p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_allowed boolean := false;
begin
  if auth.uid() is null then return false; end if;

  if public.ec_is_head_admin() then
    return true;
  end if;

  if not exists(
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.account_status = 'ACTIVE'
      and upper(p.role::text) = 'ADMIN'
  ) then
    return false;
  end if;

  select case lower(coalesce(p_permission,''))
    when 'manage_members' then coalesce(up.manage_members,false)
    when 'manage_points' then coalesce(up.manage_points,false)
    when 'manage_messages' then coalesce(up.manage_messages,false)
    when 'manage_media' then coalesce(up.manage_media,false)
    when 'manage_roles' then false
    when 'manage_admins' then false
    when 'view_profile_visits' then coalesce(up.view_profile_visits,false)
    when 'manage_news' then coalesce(up.manage_news,false)
    when 'manage_groups' then coalesce(up.manage_groups,false)
    when 'manage_events' then coalesce(up.manage_events,false)
    when 'manage_marketplace' then coalesce(up.manage_marketplace,false)
    when 'manage_friend_requests' then coalesce(up.manage_friend_requests,false)
    when 'manage_homepage' then coalesce(up.manage_homepage,false)
    when 'manage_reports' then coalesce(up.manage_reports,false)
    when 'manage_community_photographers' then coalesce(up.manage_community_photographers,false)
    when 'view_personal_data' then coalesce(up.view_personal_data,false)
    else false
  end
  into v_allowed
  from public.user_permissions up
  where up.user_id = auth.uid();

  return coalesce(v_allowed,false);
end;
$function$;

create or replace function public.has_permission(permission_name text) returns boolean language plpgsql security definer set search_path='public' as $$ begin return public.ec_has_admin_permission(permission_name); end; $$;

create or replace function public.has_admin_permission(permission_name text) returns boolean language sql stable security definer set search_path='public' as $$ select public.ec_has_admin_permission(permission_name); $$;

CREATE OR REPLACE FUNCTION public.ec_has_admin_central_access(p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin_user(p_user) or exists(select 1 from public.profiles p where p.id=p_user and p.account_status='ACTIVE' and p.role::text='ADMIN' and (coalesce(p.forum_moderator,false) or exists(select 1 from public.user_permissions up where up.user_id=p.id and (coalesce(up.manage_members,false) or coalesce(up.manage_points,false) or coalesce(up.manage_messages,false) or coalesce(up.manage_media,false) or coalesce(up.view_profile_visits,false) or coalesce(up.manage_news,false) or coalesce(up.manage_groups,false) or coalesce(up.manage_events,false) or coalesce(up.manage_marketplace,false) or coalesce(up.manage_friend_requests,false) or coalesce(up.manage_homepage,false) or coalesce(up.manage_reports,false) or coalesce(up.manage_community_photographers,false) or coalesce(up.view_personal_data,false)))));
$function$;

CREATE OR REPLACE FUNCTION public.ec_is_forum_moderator()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin() or exists(select 1 from public.profiles where id=auth.uid() and account_status='ACTIVE' and role::text='ADMIN' and forum_moderator);
$function$;

CREATE OR REPLACE FUNCTION public.ec_has_regional_permission(p_region uuid, p_permission text, p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin_user(p_user) or (p_user=auth.uid() and case upper(p_permission) when 'FORUM' then public.ec_is_forum_moderator() else public.ec_has_admin_permission(case upper(p_permission) when 'NEWS' then 'manage_news' when 'EVENTS' then 'manage_events' when 'HOMEPAGE' then 'manage_homepage' when 'GROUPS' then 'manage_groups' when 'MEMBERS' then 'manage_members' when 'BUSINESSES' then 'manage_marketplace' when 'ANNOUNCEMENTS' then 'manage_news' else '' end) end);
$function$;

CREATE OR REPLACE FUNCTION public.ec_has_regional_admin_permission(p_region uuid, p_permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_has_regional_permission(p_region,p_permission,auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.ec_can_manage_community_groups(p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin_user(p_user) or exists(select 1 from public.profiles p join public.user_permissions up on up.user_id=p.id where p.id=p_user and p.account_status='ACTIVE' and p.role::text='ADMIN' and up.manage_groups);
$function$;

CREATE OR REPLACE FUNCTION public.ec_set_regional_admin(p_target uuid, p_region_slug text, p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin raise exception 'Regionale Adminrollen wurden abgeschafft. Der Betreiber vergibt individuelle Rechte.'; end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_set_regional_moderator(p_target uuid, p_region_slug text, p_permissions text[], p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin raise exception 'Regionale Adminrollen wurden abgeschafft. Der Betreiber vergibt individuelle Rechte.'; end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_demote_global_to_regional_admin(p_target uuid, p_region_slug text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin raise exception 'Regionale Adminrollen wurden abgeschafft. Der Betreiber vergibt individuelle Rechte.'; end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_role(target_user uuid, new_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old_role text;
  v_action text;
  v_role_label text;
  v_primary boolean := public.ec_is_head_admin();
  v_can_manage_roles boolean := public.ec_has_admin_permission('manage_roles');
begin
  if not v_primary then
    raise exception 'Keine Freigabe für Rollenverwaltung.';
  end if;

  if target_user is null or target_user=auth.uid() then
    raise exception 'Die eigene Rolle kann nicht verändert werden.';
  end if;

  new_role := upper(btrim(coalesce(new_role,'')));
  if new_role not in ('MEMBER','SUPPORTER','ADMIN','MUNICIPALITY') then
    raise exception 'Ungültige Rolle.';
  end if;

  if new_role='HEAD_ADMIN' and not (v_primary or (public.ec_role_text(auth.uid())='HEAD_ADMIN' and public.ec_has_admin_permission('manage_roles') and public.ec_has_admin_permission('manage_admins'))) then
    raise exception 'Nur der primäre Head Admin darf weitere Head Admins ernennen.';
  end if;

  select role::text into v_old_role
  from public.profiles
  where id=target_user
  for update;

  if not found then raise exception 'Mitglied nicht gefunden.'; end if;

  if exists(
    select 1 from public.profiles
    where id=target_user and coalesce(is_primary_head_admin,false)=true
  ) then
    raise exception 'Der primäre Head Admin ist geschützt.';
  end if;

  if v_old_role='HEAD_ADMIN' and not (v_primary or (public.ec_role_text(auth.uid())='HEAD_ADMIN' and public.ec_has_admin_permission('manage_roles') and public.ec_has_admin_permission('manage_admins'))) then
    raise exception 'Delegierte Head Admins können nur vom primären Head Admin verändert werden.';
  end if;

  if v_old_role=new_role then return; end if;

  delete from public.admin_permissions where admin_id=target_user;
  delete from public.user_permissions where user_id=target_user;

  insert into public.user_permissions(user_id)
  values(target_user)
  on conflict(user_id) do nothing;

  update public.profiles
  set role=new_role::public.user_role,
      is_primary_head_admin=false,
      forum_moderator=false,
      admin_responsibilities='{}'::text[]
  where id=target_user;

  if new_role<>'MEMBER' then
    v_role_label:=case new_role
      when 'SUPPORTER' then 'die Rolle Community Plus'
      when 'ADMIN' then 'die Rolle Admin'
      when 'HEAD_ADMIN' then 'die Rolle Head Admin'
      when 'MUNICIPALITY' then 'die Rolle Gemeinde'
      else 'die Rolle '||new_role
    end;

    perform public.ec_send_assignment_message(
      target_user,
      v_role_label,
      case new_role
        when 'HEAD_ADMIN' then 'Du wurdest zum Head Admin ernannt. Alle Verwaltungsrechte sind zunächst deaktiviert und müssen vom primären Head Admin einzeln in der Admin-Zentrale freigegeben werden.'
        when 'ADMIN' then 'Deine einzelnen Admin-Berechtigungen werden separat durch den primären Head Admin festgelegt.'
        when 'SUPPORTER' then 'Dein Community-Plus-Rollenstern ist jetzt in deinem Profil sichtbar.'
        when 'MUNICIPALITY' then 'Dein Gemeindekonto ist mit einem grünen Stern und Rahmen gekennzeichnet.'
        else null
      end
    );
  end if;

  v_action:=case
    when new_role='MEMBER' and v_old_role<>'MEMBER' then 'ROLLE_ENTFERNT'
    when v_old_role='MEMBER' and new_role<>'MEMBER' then 'ROLLE_ERTEILT'
    else 'ROLLE_GEAENDERT'
  end;

  perform public.ec_audit_insert(
    v_action,'profil',target_user,target_user,null,
    jsonb_build_object(
      'alte_rolle',v_old_role,
      'neue_rolle',new_role,
      'delegierter_head_admin',new_role='HEAD_ADMIN'
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_set_global_admin(p_target uuid, p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if not public.ec_is_head_admin() then raise exception 'Nur der Betreiber darf Admins ernennen.'; end if;
 perform public.admin_set_role(p_target,case when p_enabled then 'ADMIN' else 'MEMBER' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_permissions(target_user uuid, p_manage_members boolean DEFAULT false, p_manage_points boolean DEFAULT false, p_manage_messages boolean DEFAULT false, p_manage_media boolean DEFAULT false, p_manage_roles boolean DEFAULT false, p_manage_admins boolean DEFAULT false, p_view_profile_visits boolean DEFAULT false, p_manage_news boolean DEFAULT false, p_manage_groups boolean DEFAULT false, p_manage_events boolean DEFAULT false, p_manage_marketplace boolean DEFAULT false, p_manage_friend_requests boolean DEFAULT false, p_manage_homepage boolean DEFAULT false, p_manage_reports boolean DEFAULT false, p_manage_community_photographers boolean DEFAULT false, p_view_personal_data boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old public.user_permissions%rowtype;
  v_granted text[] := '{}'::text[];
begin
  if not public.ec_is_head_admin() then
    raise exception 'Nur der primäre Head Admin darf Berechtigungen ändern.';
  end if;

  if exists(
    select 1 from public.profiles
    where id=target_user and coalesce(is_primary_head_admin,false)=true
  ) then
    raise exception 'Die Rechte des primären Head Admins sind immer vollständig aktiv.';
  end if;

  if not exists(select 1 from public.profiles where id=target_user and role::text='ADMIN' and account_status='ACTIVE') then
    raise exception 'Ein aktiver Admin ist erforderlich.';
  end if;

  p_manage_roles:=false; p_manage_admins:=false;
  select * into v_old
  from public.user_permissions
  where user_id=target_user;

  if coalesce(p_manage_members,false) and not coalesce(v_old.manage_members,false) then v_granted := array_append(v_granted,'Mitgliederrechte'); end if;
  if coalesce(p_manage_points,false) and not coalesce(v_old.manage_points,false) then v_granted := array_append(v_granted,'Punkterechte'); end if;
  if coalesce(p_manage_messages,false) and not coalesce(v_old.manage_messages,false) then v_granted := array_append(v_granted,'Nachrichtenrechte'); end if;
  if coalesce(p_manage_media,false) and not coalesce(v_old.manage_media,false) then v_granted := array_append(v_granted,'Medienrechte'); end if;
  if coalesce(p_manage_roles,false) and not coalesce(v_old.manage_roles,false) then v_granted := array_append(v_granted,'Rollenrechte'); end if;
  if coalesce(p_manage_admins,false) and not coalesce(v_old.manage_admins,false) then v_granted := array_append(v_granted,'Admin-Verwaltungsrechte'); end if;
  if coalesce(p_view_profile_visits,false) and not coalesce(v_old.view_profile_visits,false) then v_granted := array_append(v_granted,'Rechte für Profilbesuche'); end if;
  if coalesce(p_manage_news,false) and not coalesce(v_old.manage_news,false) then v_granted := array_append(v_granted,'Neuigkeiten-Rechte'); end if;
  if coalesce(p_manage_groups,false) and not coalesce(v_old.manage_groups,false) then v_granted := array_append(v_granted,'Gruppenrechte'); end if;
  if coalesce(p_manage_events,false) and not coalesce(v_old.manage_events,false) then v_granted := array_append(v_granted,'Event-Rechte'); end if;
  if coalesce(p_manage_marketplace,false) and not coalesce(v_old.manage_marketplace,false) then v_granted := array_append(v_granted,'Marktplatz-Rechte'); end if;
  if coalesce(p_manage_friend_requests,false) and not coalesce(v_old.manage_friend_requests,false) then v_granted := array_append(v_granted,'Freundschaftsanfragen-Rechte'); end if;
  if coalesce(p_manage_homepage,false) and not coalesce(v_old.manage_homepage,false) then v_granted := array_append(v_granted,'Startseiten-Rechte'); end if;
  if coalesce(p_manage_reports,false) and not coalesce(v_old.manage_reports,false) then v_granted := array_append(v_granted,'Moderations- und Melderechte'); end if;
  if coalesce(p_manage_community_photographers,false) and not coalesce(v_old.manage_community_photographers,false) then v_granted := array_append(v_granted,'Community-Fotografen verwalten'); end if;
  if coalesce(p_view_personal_data,false) and not coalesce(v_old.view_personal_data,false) then v_granted := array_append(v_granted,'Persönliche Daten einsehen'); end if;

  insert into public.user_permissions(
    user_id,manage_members,manage_points,manage_messages,manage_media,manage_roles,
    manage_admins,view_profile_visits,manage_news,manage_groups,manage_events,
    manage_marketplace,manage_friend_requests,manage_homepage,manage_reports,
    manage_community_photographers,view_personal_data,updated_at
  )
  values(
    target_user,p_manage_members,p_manage_points,p_manage_messages,p_manage_media,p_manage_roles,
    p_manage_admins,p_view_profile_visits,p_manage_news,p_manage_groups,p_manage_events,
    p_manage_marketplace,p_manage_friend_requests,p_manage_homepage,p_manage_reports,
    p_manage_community_photographers,p_view_personal_data,now()
  )
  on conflict(user_id) do update set
    manage_members=excluded.manage_members,
    manage_points=excluded.manage_points,
    manage_messages=excluded.manage_messages,
    manage_media=excluded.manage_media,
    manage_roles=excluded.manage_roles,
    manage_admins=excluded.manage_admins,
    view_profile_visits=excluded.view_profile_visits,
    manage_news=excluded.manage_news,
    manage_groups=excluded.manage_groups,
    manage_events=excluded.manage_events,
    manage_marketplace=excluded.manage_marketplace,
    manage_friend_requests=excluded.manage_friend_requests,
    manage_homepage=excluded.manage_homepage,
    manage_reports=excluded.manage_reports,
    manage_community_photographers=excluded.manage_community_photographers,
    view_personal_data=excluded.view_personal_data,
    updated_at=now();

  if coalesce(array_length(v_granted,1),0) > 0 then
    perform public.ec_send_assignment_message(
      target_user,
      case when array_length(v_granted,1)=1
        then 'das Recht ' || v_granted[1]
        else 'die Rechte ' || array_to_string(v_granted, ', ')
      end,
      'Die neuen Berechtigungen sind ab sofort für dein Konto aktiv.'
    );
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_forum_moderator(p_target_user uuid, p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_was_enabled boolean;
begin
  if not public.ec_is_head_admin() then raise exception 'Nur der Head Admin darf Forum-Moderatoren verwalten.'; end if;
  select coalesce(forum_moderator,false) into v_was_enabled from public.profiles where id=p_target_user for update;
  if not found then raise exception 'Mitglied nicht gefunden.'; end if;
  if p_enabled and not exists(select 1 from public.profiles where id=p_target_user and role='ADMIN' and account_status='ACTIVE') then raise exception 'Nur aktive Admins können Forum-Moderatoren werden.'; end if;
  update public.profiles set forum_moderator=p_enabled where id=p_target_user;
  if p_enabled and not coalesce(v_was_enabled,false) then
    perform public.ec_send_assignment_message(p_target_user,'die Rolle Forum-Moderator','Du hast damit die freigegebenen Moderationsrechte im Forum erhalten.');
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_guard_profile_sensitive_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is not null and coalesce(new.is_primary_head_admin,false) is distinct from coalesce(old.is_primary_head_admin,false) then raise exception 'Betreiberkennung ist geschützt.'; end if;
 if auth.uid() is not null and auth.uid()=old.id and not public.ec_is_head_admin() then
   if new.role is distinct from old.role or new.community_points is distinct from old.community_points or new.purchase_points is distinct from old.purchase_points or new.points is distinct from old.points or new.status is distinct from old.status or new.account_status is distinct from old.account_status or new.is_suspended is distinct from old.is_suspended or new.suspended_at is distinct from old.suspended_at or new.suspension_reason is distinct from old.suspension_reason or new.suspended_by is distinct from old.suspended_by or new.forum_moderator is distinct from old.forum_moderator or new.is_verified is distinct from old.is_verified or new.verified_at is distinct from old.verified_at or new.verified_by is distinct from old.verified_by or new.is_test_account is distinct from old.is_test_account or new.admin_responsibilities is distinct from old.admin_responsibilities or new.head_admin_responsibilities is distinct from old.head_admin_responsibilities then
     raise exception 'Geschützte Kontofelder dürfen nicht selbst geändert werden.';
   end if;
 end if;
 return new;
end;$function$;

CREATE OR REPLACE FUNCTION public.ec_notify_admin_forum_on_role_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin return new; end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_notify_admin_forum_post()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor_name text;
begin
  if upper(coalesce(new.scope,'')) <> 'ADMIN' then
    return new;
  end if;

  select coalesce(nullif(trim(p.nickname),''),'Ein Admin')
    into v_actor_name
  from public.profiles p
  where p.id = new.author_id;

  insert into public.notifications(user_id,title,body,type)
  select
    p.id,
    'Neuer Beitrag im Admin-Forum',
    coalesce(v_actor_name,'Ein Admin') || ' hat „' || left(coalesce(new.title,'Neuer Beitrag'),100) || '“ veröffentlicht.',
    'ADMIN_FORUM_POST'
  from public.profiles p
  where p.account_status='ACTIVE'
    and public.ec_has_admin_central_access(p.id)
    and p.id <> new.author_id;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_notify_admin_forum_reply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_scope text;
  v_title text;
  v_actor_name text;
begin
  select upper(coalesce(fp.scope,'')), fp.title
    into v_scope, v_title
  from public.forum_posts fp
  where fp.id = new.post_id;

  if v_scope <> 'ADMIN' then
    return new;
  end if;

  select coalesce(nullif(trim(p.nickname),''),'Ein Admin')
    into v_actor_name
  from public.profiles p
  where p.id = new.author_id;

  insert into public.notifications(user_id,title,body,type)
  select
    p.id,
    'Neue Antwort im Admin-Forum',
    coalesce(v_actor_name,'Ein Admin') || ' hat auf „' || left(coalesce(v_title,'Admin-Forum'),100) || '“ geantwortet.',
    'ADMIN_FORUM_POST'
  from public.profiles p
  where p.account_status='ACTIVE'
    and public.ec_has_admin_central_access(p.id)
    and p.id <> new.author_id;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_member_points(p_target_user uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin return p_target_user is not null and public.ec_has_admin_permission('manage_points') and exists(select 1 from public.profiles where id=p_target_user and (not coalesce(is_primary_head_admin,false) or id=auth.uid())); end;
$function$;

CREATE OR REPLACE FUNCTION public.my_point_admin_scope()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin return jsonb_build_object('is_admin',public.ec_has_admin_permission('manage_points'),'role',public.ec_role_text(auth.uid()),'regional_admin_regions','[]'::jsonb); end;
$function$;

CREATE OR REPLACE FUNCTION public.profile_point_feed(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_user uuid := auth.uid();
  v_user_role text;
  v_user_is_primary boolean := false;
  v_target_role text;
  v_target_is_primary boolean := false;
  v_target_region uuid;
  v_allowed boolean := false;
  v_progress jsonb;
  v_manual integer := 0;
  v_history jsonb := '[]'::jsonb;
  v_status text;
  v_reason text;
begin
  if v_user is null then raise exception 'Nicht angemeldet'; end if;

  select role::text, coalesce(is_primary_head_admin,false)
    into v_user_role, v_user_is_primary
  from public.profiles
  where id=v_user and account_status='ACTIVE';
  if not found then raise exception 'Aktives Profil nicht gefunden'; end if;

  select role::text, coalesce(is_primary_head_admin,false), home_region_id, account_status, suspension_reason
    into v_target_role, v_target_is_primary, v_target_region, v_status, v_reason
  from public.profiles
  where id=p_user_id;
  if not found then raise exception 'Mitglied nicht gefunden'; end if;

  -- The primary Head Admin point ledger is private to that account.
  -- This explicitly includes any future second Head Admin.
  if v_target_is_primary and v_user <> p_user_id then
    raise exception 'Die Punkteliste des Hauptadmins ist privat.';
  end if;

  if v_user = p_user_id then
    v_allowed := true;
  elsif v_user_is_primary then
    v_allowed := true;
  elsif upper(coalesce(v_target_role,'')) = 'HEAD_ADMIN' then
    v_allowed := false;
  elsif upper(coalesce(v_user_role,'')) = 'ADMIN' then
    v_allowed := public.ec_has_admin_permission('manage_points');
  elsif upper(coalesce(v_user_role,''))='SUPPORTER' then
    select exists(
      select 1 from public.regional_admin_assignments
      where user_id=v_user and region_id=v_target_region and active=true
    ) into v_allowed;
  end if;

  if not v_allowed then
    raise exception 'Punktelisten sind nur für berechtigte Admins sichtbar';
  end if;

  v_progress := private.ec_activity_score(p_user_id);
  select coalesce(points,0) into v_manual from public.profiles where id=p_user_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,
    'amount',x.amount,
    'kind',x.kind::text,
    'reason',x.reason,
    'category',x.category,
    'automated',x.automated,
    'created_at',x.created_at,
    'actor_id',x.actor_id,
    'actor_nickname',x.actor_nickname,
    'actor_role',x.actor_role,
    'actor_is_regional_admin',x.actor_is_regional_admin,
    'actor_account_badge',x.actor_account_badge,
    'actor_star',x.actor_star,
    'source_type',x.source_type
  ) order by x.created_at desc),'[]'::jsonb)
  into v_history
  from (
    select pt.*,
      p.nickname as actor_nickname,
      p.role::text as actor_role,
      p.account_badge as actor_account_badge,
      exists(select 1 from public.regional_admin_assignments raa where raa.user_id=pt.actor_id and raa.active=true) as actor_is_regional_admin,
      case
        when pt.actor_id is null then null
        when p.is_primary_head_admin is true then '/role-star-red.svg'
        when p.role::text in ('HEAD_ADMIN','ADMIN') then '/role-star-admin.svg'
        when exists(select 1 from public.regional_admin_assignments raa where raa.user_id=pt.actor_id and raa.active=true) then '/role-star-red.svg'
        when p.role::text='SUPPORTER' then '/supporter-star.svg'
        when p.account_badge='BUSINESS' then '/role-star-business.svg'
        when p.role::text='MUNICIPALITY' then coalesce(p.role_star_url,'/role-star-green.svg')
        else null
      end as actor_star
    from public.point_transactions pt
    left join public.profiles p on p.id=pt.actor_id
    where pt.member_id=p_user_id
    order by pt.created_at desc
    limit 100
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',w.id,'amount',0,'kind','WARNING','reason',w.reason,
    'category','ADMIN_WARNING','automated',false,'created_at',w.created_at,
    'actor_id',w.sender_id,'actor_nickname','Ennstal Connect',
    'actor_star','/role-star-red.svg') order by w.created_at desc),'[]'::jsonb)
  into v_progress from public.admin_warning_entries w where w.user_id=p_user_id;
  v_history := v_progress || v_history;
  v_progress := private.ec_activity_score(p_user_id);
  return jsonb_build_object(
    'member_id',p_user_id,
    'score',coalesce((v_progress->>'score')::integer,0),
    'manual_adjustment',v_manual,
    'components',coalesce(v_progress->'components','{}'::jsonb),
    'history',v_history,
    'account_status',v_status,
    'suspension_reason',v_reason
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.apply_points(p_user_id uuid, p_community_change integer, p_purchase_change integer, p_reason text, p_action_type text)
 RETURNS profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_actor uuid:=auth.uid(); v_target public.profiles; v_allowed boolean;
begin
  select public.ec_has_admin_permission('manage_points') into v_allowed;
  if not coalesce(v_allowed,false) then raise exception 'Keine Berechtigung'; end if;
  if length(trim(coalesce(p_reason,''))) < 10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben'; end if;
  if exists(select 1 from public.profiles where id=p_user_id and upper(role::text)='HEAD_ADMIN') then
    raise exception 'Punkte des Head Admins können nicht durch andere Admins verändert werden.';
  end if;
  update public.profiles
  set community_points=coalesce(community_points,0)+coalesce(p_community_change,0),
      purchase_points=coalesce(purchase_points,0)+coalesce(p_purchase_change,0)
  where id=p_user_id returning * into v_target;
  if not found then raise exception 'Mitglied nicht gefunden'; end if;
  insert into public.point_history(user_id,community_points_change,purchase_points_change,reason,action_type,created_by)
  values(p_user_id,coalesce(p_community_change,0),coalesce(p_purchase_change,0),trim(p_reason),coalesce(p_action_type,'ADMIN_CHANGE'),v_actor);
  if coalesce(v_target.community_points,0) <= -10 and not public.ec_is_protected_admin_target(p_user_id) then
    update public.profiles
    set account_status='SUSPENDED',suspended_at=now(),suspension_reason=trim(p_reason)
    where id=p_user_id returning * into v_target;
  end if;
  return v_target;
end;
$function$;

CREATE OR REPLACE FUNCTION public.change_member_points(target_user uuid, point_amount integer, point_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare current_user_role text; new_points integer;
begin
  select role::text into current_user_role from public.profiles where id=auth.uid();
  if not public.ec_has_admin_permission('manage_points') then raise exception 'Keine Berechtigung'; end if;
  if target_user is null or point_amount is null or point_amount=0 then raise exception 'Ungültige Punkteänderung'; end if;
  if length(trim(coalesce(point_reason,''))) < 10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben'; end if;
  if exists(select 1 from public.profiles where id=target_user and upper(role::text)='HEAD_ADMIN') then
    raise exception 'Punkte des Head Admins können nicht durch andere Admins verändert werden.';
  end if;
  update public.profiles
  set community_points=greatest(0,coalesce(community_points,0)+point_amount)
  where id=target_user returning community_points into new_points;
  if not found then raise exception 'Mitglied nicht gefunden'; end if;
  insert into public.point_history(user_id,amount,reason,created_by)
  values(target_user,point_amount,trim(point_reason),auth.uid());
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_change_points(target_user uuid, delta integer, change_kind text, reason_text text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare new_points integer;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if exists(select 1 from public.profiles where id=auth.uid() and role::text='HEAD_ADMIN' and is_primary_head_admin=true and account_status='ACTIVE') then
    perform public.award_member_points(target_user,delta,coalesce(reason_text,''),'ADMIN_ADJUSTMENT',true,null,null);
    return;
  end if;
  if not public.ec_has_admin_permission('manage_points') then raise exception 'Keine Berechtigung'; end if;
  if target_user is null then raise exception 'Kein Mitglied ausgewählt'; end if;
  if delta is null or delta=0 then raise exception 'Punkteänderung darf nicht 0 sein'; end if;
  if reason_text is null or length(trim(reason_text)) < 10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben'; end if;
  if exists(select 1 from public.profiles where id=target_user and upper(role::text)='HEAD_ADMIN') then
    raise exception 'Punkte des Head Admins können nicht durch andere Admins verändert werden.';
  end if;
  update public.profiles set community_points=coalesce(community_points,0)+delta where id=target_user returning community_points into new_points;
  if not found then raise exception 'Mitglied nicht gefunden'; end if;
  insert into public.point_history(user_id,delta,reason) values(target_user,delta,trim(reason_text));
  if new_points <= -10 and not public.ec_is_protected_admin_target(target_user) then
    update public.profiles set account_status='SUSPENDED' where id=target_user;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_delete_news(p_news_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_has_admin_permission('manage_news') then raise exception 'Nur die Administration darf Neuigkeiten löschen.'; end if;
  delete from public.news where id=p_news_id;
  if not found then raise exception 'Neuigkeit nicht gefunden.'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_news(p_news_id uuid, p_title text, p_content text, p_image_url text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_has_admin_permission('manage_news') then raise exception 'Nur die Administration darf Neuigkeiten bearbeiten.'; end if;
  if char_length(trim(coalesce(p_title,''))) < 3 or char_length(trim(coalesce(p_content,''))) < 3 then
    raise exception 'Überschrift und Text müssen ausgefüllt sein.';
  end if;
  update public.news set title=trim(p_title), content=trim(p_content) where id=p_news_id;
  if not found then raise exception 'Neuigkeit nicht gefunden.'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_admin_update_event_style(p_event_id uuid, p_font_family text, p_font_size text, p_font_color text, p_emphasis text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_has_admin_permission('manage_events') then raise exception 'Keine Admin-Berechtigung.'; end if;
  if p_font_family not in ('modern','serif','handwritten') then raise exception 'Ungültige Schriftart.'; end if;
  if p_font_size not in ('small','normal','large') then raise exception 'Ungültige Schriftgröße.'; end if;
  if p_emphasis not in ('normal','bold','italic') then raise exception 'Ungültige Betonung.'; end if;
  if p_font_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Ungültige Schriftfarbe.'; end if;
  update public.community_events
  set font_family=p_font_family,font_size=p_font_size,font_color=p_font_color,emphasis=p_emphasis
  where id=p_event_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_account_status(target_user uuid, new_status account_status, note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_has_admin_permission('manage_members') then raise exception 'Nicht berechtigt'; end if;
  if new_status not in ('APPROVED','REJECTED','SUSPENDED','PENDING_ADMIN') then raise exception 'Ungültiger Status'; end if;
  if exists(select 1 from public.profiles where id=target_user and upper(role::text)='HEAD_ADMIN') then
    raise exception 'Der Head Admin kann über diese Funktion nicht verändert oder gesperrt werden.';
  end if;
  if public.ec_is_protected_admin_target(target_user) and not public.ec_is_head_admin() then
    raise exception 'Admin-Konten können nur vom Head Admin verwaltet werden.';
  end if;
  if new_status='SUSPENDED' and not public.ec_is_head_admin() then
    raise exception 'Admin-Konten können nur vom Head Admin gesperrt werden.';
  end if;
  update public.profiles set status=new_status where id=target_user;
  if not found then raise exception 'Mitglied nicht gefunden'; end if;
  insert into public.admin_logs(actor_id,action,target_type,target_id,details)
  values(auth.uid(),'ACCOUNT_STATUS_CHANGED','PROFILE',target_user,jsonb_build_object('status',new_status,'note',note));
  insert into public.notifications(user_id,title,body,type)
  values(target_user,
    case when new_status='APPROVED' then 'Konto freigegeben' when new_status='REJECTED' then 'Registrierung abgelehnt' when new_status='SUSPENDED' then 'Konto gesperrt' else 'Kontostatus geändert' end,
    coalesce(nullif(note,''),'Dein Kontostatus wurde durch die Community-Verwaltung aktualisiert.'),'ACCOUNT_STATUS');
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_verification_review_queue()
 RETURNS TABLE(user_id uuid, nickname text, due_at timestamp with time zone, reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_has_admin_permission('manage_members') then raise exception 'Keine Admin-Berechtigung.'; end if;
  return query
  select p.id, coalesce(nullif(p.nickname, ''), 'Mitglied'), p.verification_due_at,
         coalesce(r.note, 'Mitglied hat eine Verifizierung angefordert.')
  from public.verification_requests r
  join public.profiles p on p.id = r.user_id
  where r.status = 'PENDING'
  order by r.created_at asc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.forum_set_post_state(p_post_id uuid, p_solved boolean DEFAULT NULL::boolean, p_pinned boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_author uuid;
  v_scope text;
  v_role text;
  v_forum_mod boolean;
  v_owner boolean;
  v_admin_access boolean;
begin
  if auth.uid() is null then raise exception 'Nicht eingeloggt.'; end if;

  select author_id, scope into v_author, v_scope
  from public.forum_posts
  where id = p_post_id;

  if v_author is null then raise exception 'Beitrag nicht gefunden.'; end if;

  select coalesce(role::text,'MEMBER'), coalesce(forum_moderator,false)
  into v_role, v_forum_mod
  from public.profiles
  where id = auth.uid();

  v_owner := v_author = auth.uid();
  v_admin_access := public.ec_has_admin_central_access(auth.uid());

  if p_solved is not null then
    if v_scope = 'ADMIN' then
      if not v_admin_access then raise exception 'Keine Berechtigung.'; end if;
    elsif not (v_owner or public.ec_is_forum_moderator()) then
      raise exception 'Keine Berechtigung.';
    end if;
  end if;

  if p_pinned is not null then
    if v_scope = 'ADMIN' then
      if not v_admin_access then raise exception 'Keine Berechtigung.'; end if;
    elsif not (public.ec_is_forum_moderator()) then
      raise exception 'Keine Berechtigung.';
    end if;
  end if;

  update public.forum_posts
  set is_solved = coalesce(p_solved,is_solved),
      is_pinned = coalesce(p_pinned,is_pinned)
  where id = p_post_id;

  perform public.ec_write_forum_audit_log(
    'FORUM_POST_STATE_CHANGED','forum_post',p_post_id,'Forumsbeitrag-Status geändert',
    jsonb_build_object('solved',p_solved,'pinned',p_pinned,'scope',v_scope)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.forum_update_post(p_post_id uuid, p_title text, p_content text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_author_id uuid;
  v_scope text;
  v_role text;
  v_forum_moderator boolean;
  v_is_owner boolean;
begin
  if auth.uid() is null then raise exception 'Nicht eingeloggt.'; end if;
  select author_id, scope into v_author_id, v_scope from public.forum_posts where id = p_post_id;
  if v_author_id is null then raise exception 'Beitrag nicht gefunden.'; end if;
  select role::text, coalesce(forum_moderator, false) into v_role, v_forum_moderator from public.profiles where id = auth.uid();
  v_is_owner := v_author_id = auth.uid();
  if not v_is_owner and not public.ec_is_head_admin() and not (v_scope = 'COMMUNITY' and public.ec_is_forum_moderator()) then
    raise exception 'Keine Berechtigung zum Bearbeiten dieses Beitrags.';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 or char_length(btrim(coalesce(p_content, ''))) < 3 then raise exception 'Überschrift und Beitrag müssen mindestens drei Zeichen enthalten.'; end if;
  if not v_is_owner and char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Bitte einen Bearbeitungsgrund angeben.'; end if;
  update public.forum_posts
  set title=btrim(p_title), content=btrim(p_content), edited_at=now(), edited_by=auth.uid(), edit_reason=case when v_is_owner then 'Vom Autor bearbeitet' else btrim(p_reason) end
  where id=p_post_id;
  perform public.ec_write_forum_audit_log(
    case when v_is_owner then 'FORUM_POST_OWN_EDIT' else 'FORUM_POST_MODERATED_EDIT' end,
    'forum_post', p_post_id,
    case when v_is_owner then 'Eigenen Forumsbeitrag bearbeitet' else 'Fremden Forumsbeitrag moderiert/bearbeitet' end,
    jsonb_build_object('scope',v_scope,'title',btrim(p_title),'reason',case when v_is_owner then 'Vom Autor bearbeitet' else btrim(p_reason) end,'author_id',v_author_id)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.forum_create_post(p_scope text, p_title text, p_content text, p_font_family text DEFAULT 'modern'::text, p_font_size text DEFAULT 'normal'::text, p_emphasis text DEFAULT 'normal'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_post_id uuid;
begin
 if p_scope not in ('COMMUNITY','ADMIN') or char_length(trim(p_title)) < 3 or char_length(trim(p_content)) < 3 then raise exception 'Ungültiger Forumsbeitrag.'; end if;
 if p_scope='ADMIN' and not public.ec_has_admin_central_access(auth.uid()) then raise exception 'Keine Admin-Berechtigung.'; end if;
 if p_scope='COMMUNITY' and exists(select 1 from public.user_feature_locks where user_id=auth.uid() and feature_key='FORUM_POSTING' and is_locked) then raise exception 'Deine Forumsfunktion ist gesperrt.'; end if;
 insert into public.forum_posts(scope,author_id,title,content,font_family,font_size,emphasis)
 values(p_scope,auth.uid(),trim(p_title),trim(p_content),p_font_family,p_font_size,p_emphasis)
 returning id into v_post_id;
 perform public.ec_write_forum_audit_log('FORUM_POST_CREATED','forum_post',v_post_id,'Forumsbeitrag erstellt',jsonb_build_object('scope',p_scope,'title',trim(p_title)));
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_request_profile_photo(p_target_user uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_system_sender uuid;
  v_message_id uuid;
  v_target public.profiles%rowtype;
begin
  if v_actor is null then
    raise exception 'Anmeldung erforderlich.';
  end if;

  if not exists (
    select 1
    from public.profiles me
    where me.id = v_actor
      and me.account_status = 'ACTIVE'
      and public.ec_has_admin_permission('manage_members')
  ) then
    raise exception 'Keine Berechtigung.';
  end if;

  select * into v_target
  from public.profiles
  where id = p_target_user;

  if not found then
    raise exception 'Mitglied nicht gefunden.';
  end if;

  if v_target.avatar_url is not null and btrim(v_target.avatar_url) <> '' then
    raise exception 'Dieses Mitglied hat bereits ein Profilbild.';
  end if;

  select id into v_system_sender
  from public.profiles
  where nickname = 'Ennstal Connect'
    and account_status = 'ACTIVE'
  order by case when role in ('ADMIN','HEAD_ADMIN') then 0 else 1 end, created_at
  limit 1;

  if v_system_sender is null then
    v_system_sender := v_actor;
  end if;

  insert into public.messages(sender_id, receiver_id, content, message_type)
  values (
    v_system_sender,
    p_target_user,
    'Ein persönliches Profilbild wird empfohlen, damit die Community vertrauenswürdiger und persönlicher wirkt. Bitte lade bei Gelegenheit ein eigenes Profilbild in deinem Profil hoch. Diese Empfehlung ist keine Kontosperre.',
    'SYSTEM'
  )
  returning id into v_message_id;

  return v_message_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_community_event_featured(p_event_id uuid, p_featured boolean, p_color text DEFAULT 'gold'::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_event public.community_events%rowtype;
  v_role text;
  v_badge text;
  v_color text := lower(coalesce(nullif(trim(p_color),''),'gold'));
begin
  if v_user is null then raise exception 'Nicht eingeloggt.'; end if;
  if v_color not in ('gold','blue','green','red','purple','orange') then
    raise exception 'Ungültige Hervorhebungsfarbe.';
  end if;

  select * into v_event
  from public.community_events
  where id=p_event_id;

  if not found then raise exception 'Veranstaltung nicht gefunden.'; end if;

  select role,account_badge into v_role,v_badge
  from public.profiles
  where id=v_user;

  if not (
    public.ec_has_admin_permission('manage_events')
    or (v_badge='BUSINESS' and v_event.created_by=v_user)
  ) then
    raise exception 'Du darfst diese Veranstaltung nicht hervorheben.';
  end if;

  update public.community_events
  set is_featured=p_featured,
      featured_at=case when p_featured then now() else null end,
      featured_by=case when p_featured then v_user else null end,
      featured_color=case when p_featured then v_color else featured_color end
  where id=p_event_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_guard_business_event_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_badge text;
begin
  if auth.uid() is null then return new; end if;

  select role,account_badge into v_role,v_badge
  from public.profiles
  where id=auth.uid();

  if v_badge='BUSINESS' and not public.ec_has_admin_permission('manage_events') then
    if old.created_by<>auth.uid() then
      raise exception 'Du darfst nur eigene Veranstaltungen bearbeiten.';
    end if;

    if new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.event_at is distinct from old.event_at
       or new.location is distinct from old.location
       or new.image_url is distinct from old.image_url
       or new.created_by is distinct from old.created_by
       or new.status is distinct from old.status
       or new.cancellation_reason is distinct from old.cancellation_reason
       or new.cancelled_at is distinct from old.cancelled_at
       or new.region_id is distinct from old.region_id
       or new.font_family is distinct from old.font_family
       or new.font_size is distinct from old.font_size
       or new.font_color is distinct from old.font_color
       or new.emphasis is distinct from old.emphasis then
      raise exception 'Unternehmenskonten dürfen hier nur die Hervorhebung ändern.';
    end if;

    if new.featured_by is distinct from old.featured_by
       and new.featured_by is distinct from auth.uid()
       and new.featured_by is not null then
      raise exception 'Ungültige Hervorhebung.';
    end if;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_can_award_event_points(p_actor uuid, p_target uuid, p_amount integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    p_actor is not null
    and p_target is not null
    and p_actor <> p_target
    and p_amount between 1 and 100
    and exists (
      select 1
      from public.profiles actor
      join public.profiles target on target.id = p_target
      where actor.id = p_actor
        and actor.account_status = 'ACTIVE'
        and target.account_status = 'ACTIVE'
        and (public.ec_is_head_admin_user(p_actor) or (p_actor=auth.uid() and public.ec_has_admin_permission('manage_points')))
        and coalesce(target.is_primary_head_admin,false) = false
        and (
          upper(target.role::text) <> 'HEAD_ADMIN'
          or upper(actor.role::text) = 'HEAD_ADMIN'
        )
    );
$function$;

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
  where auth.uid() is not null and p.account_status='ACTIVE' and not coalesce(p.is_test_account,false)
  order by case
    when p.role='HEAD_ADMIN' then 1
    when p.role='ADMIN' then 2
    when exists(select 1 from public.regional_admin_assignments raa where raa.user_id=p.id and raa.active=true) then 3
    when p.role='MUNICIPALITY' then 4
    when p.account_badge='BUSINESS' then 5
    when p.role='SUPPORTER' then 6
    else 7 end,
    lower(p.nickname);
$function$;

CREATE OR REPLACE FUNCTION public.member_sidebar_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid:=auth.uid();
  v_role text;
  v_result jsonb;
begin
  if v_uid is null then raise exception 'Anmeldung erforderlich.'; end if;
  select role::text into v_role from public.profiles where id=v_uid;
  select jsonb_build_object(
    'role',v_role,
    'online_friends',coalesce((
      select jsonb_agg(x order by x.nickname) from (
        select p.id,p.nickname,p.role::text as role,p.gender,p.account_badge,p.nickname_color
        from public.friendships f
        join public.profiles p on p.id=case when f.requester_id=v_uid then f.receiver_id else f.requester_id end
        where lower(f.status::text)='accepted'
          and (f.requester_id=v_uid or f.receiver_id=v_uid)
          and p.account_status='ACTIVE'
          and p.is_online=true
          and p.last_active_at is not null
          and p.last_active_at > now() - interval '5 minutes'
          and coalesce(p.hide_online_status,false)=false
        order by p.nickname
        limit 8
      ) x
    ),'[]'::jsonb),
    'profile_visitors',case when public.ec_has_admin_permission('view_profile_visits') then coalesce((
      select jsonb_agg(x order by x.visited_at desc) from (
        select distinct on (v.visitor_id) p.id,p.nickname,p.role::text as role,p.gender,p.account_badge,p.nickname_color,coalesce(v.visited_at,v.created_at) visited_at
        from public.profile_visits v join public.profiles p on p.id=v.visitor_id
        where v.profile_id=v_uid and v.visitor_id<>v_uid and p.account_status='ACTIVE'
        order by v.visitor_id,coalesce(v.visited_at,v.created_at) desc limit 10
      ) x
    ),'[]'::jsonb) else '[]'::jsonb end,
    'profile_updates',coalesce((
      select jsonb_agg(x order by x.created_at desc) from (
        select a.id,a.actor_id,p.nickname,p.role::text as role,p.gender,p.account_badge,p.nickname_color,a.activity_type,a.text,a.created_at
        from public.profile_activity a join public.profiles p on p.id=a.actor_id
        where p.account_status='ACTIVE' and a.actor_id<>v_uid
        order by a.created_at desc limit 10
      ) x
    ),'[]'::jsonb),
    'ads',coalesce((select jsonb_agg(x order by x.created_at desc) from (select id,title,body,image_url,link_url,created_at from public.community_ads where is_active=true order by created_at desc limit 4) x),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;$function$;

CREATE OR REPLACE FUNCTION public.prepare_privileged_action(p_action_name text, p_reason text, p_target_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_key uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'Nicht eingeloggt.';
  end if;
  if char_length(btrim(coalesce(p_reason,''))) < 10 then
    raise exception 'Eine nachvollziehbare Begründung mit mindestens 10 Zeichen ist verpflichtend.';
  end if;
  select role::text into v_role
  from public.profiles
  where id = auth.uid() and account_status::text = 'ACTIVE';
  if not public.ec_has_admin_central_access(auth.uid()) then
    raise exception 'Diese Funktion ist nur für berechtigte Teammitglieder verfügbar.';
  end if;
  insert into public.pending_privileged_actions(actor_id,action_key,action_name,reason,target_id,actor_role,prepared_at)
  values(auth.uid(),v_key,left(btrim(p_action_name),120),btrim(p_reason),p_target_id,v_role,now())
  on conflict(actor_id) do update set
    action_key=excluded.action_key,
    action_name=excluded.action_name,
    reason=excluded.reason,
    target_id=excluded.target_id,
    actor_role=excluded.actor_role,
    prepared_at=excluded.prepared_at;
  return v_key;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_online_status_watch(p_stale_minutes integer DEFAULT 10)
 RETURNS TABLE(user_id uuid, nickname text, role text, is_online boolean, last_active_at timestamp with time zone, stale_minutes integer, hide_online_status boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select p.id,
         coalesce(nullif(trim(p.nickname),''),'Mitglied'),
         upper(p.role::text),
         coalesce(p.is_online,false),
         p.last_active_at,
         greatest(0,floor(extract(epoch from (now()-p.last_active_at))/60))::integer,
         coalesce(p.hide_online_status,false)
  from public.profiles p
  where exists (
    select 1 from public.profiles me
    where me.id=auth.uid()
      and me.account_status='ACTIVE'
      and public.ec_is_head_admin()
  )
    and p.account_status='ACTIVE'
    and coalesce(p.is_online,false)=true
    and p.last_active_at is not null
    and p.last_active_at < now() - make_interval(mins => greatest(5,least(coalesce(p_stale_minutes,10),1440)))
  order by p.last_active_at asc;
$function$;

CREATE OR REPLACE FUNCTION public.admin_reload_watch(p_hours integer DEFAULT 24)
 RETURNS TABLE(user_id uuid, nickname text, role text, session_key text, loads_10m bigint, loads_1h bigint, loads_window bigint, explicit_reloads bigint, avg_interval_seconds numeric, interval_stddev_seconds numeric, automation_score integer, last_load_at timestamp with time zone, last_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
with allowed as (
  select exists(select 1 from public.profiles p where p.id=auth.uid() and public.ec_is_head_admin()) ok
), base as (
  select e.*,extract(epoch from(e.occurred_at-lag(e.occurred_at) over(partition by e.user_id,e.session_key order by e.occurred_at))) delta_s
  from public.page_reload_events e,allowed a
  where a.ok and e.occurred_at>=now()-make_interval(hours=>greatest(1,least(coalesce(p_hours,24),168)))
), agg as (
  select b.user_id,b.session_key,
    count(*) filter(where b.occurred_at>=now()-interval '10 minutes') loads_10m,
    count(*) filter(where b.occurred_at>=now()-interval '1 hour') loads_1h,
    count(*) loads_window,
    count(*) filter(where b.nav_type='RELOAD') explicit_reloads,
    round(avg(b.delta_s) filter(where b.delta_s is not null)::numeric,1) avg_interval_seconds,
    round(stddev_pop(b.delta_s) filter(where b.delta_s is not null)::numeric,1) interval_stddev_seconds,
    max(b.occurred_at) last_load_at,
    (array_agg(b.path order by b.occurred_at desc))[1] last_path
  from base b group by b.user_id,b.session_key
)
select a.user_id,coalesce(nullif(trim(p.nickname),''),'Mitglied'),upper(p.role::text),a.session_key,a.loads_10m,a.loads_1h,a.loads_window,a.explicit_reloads,a.avg_interval_seconds,a.interval_stddev_seconds,
least(100,
 (case when a.loads_10m>=10 then 45 when a.loads_10m>=6 then 30 else 0 end)+
 (case when a.loads_1h>=30 then 30 when a.loads_1h>=18 then 20 when a.loads_1h>=12 then 10 else 0 end)+
 (case when a.explicit_reloads>=8 then 15 when a.explicit_reloads>=4 then 8 else 0 end)+
 (case when a.avg_interval_seconds between 3 and 180 and coalesce(a.interval_stddev_seconds,9999)<=greatest(2,a.avg_interval_seconds*0.20) then 20 else 0 end)
)::integer,a.last_load_at,a.last_path
from agg a join public.profiles p on p.id=a.user_id
where a.loads_10m>=4 or a.loads_1h>=10 or a.explicit_reloads>=4
order by 11 desc,12 desc;
$function$;

CREATE OR REPLACE FUNCTION public.admin_system_watch_summary(p_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_reload integer := 0;
  v_online integer := 0;
  v_hours integer := greatest(1,least(coalesce(p_hours,24),168));
begin
  if not exists (
    select 1 from public.profiles p
    where p.id=auth.uid()
      and p.account_status='ACTIVE'
      and public.ec_is_head_admin()
  ) then
    return jsonb_build_object('allowed',false);
  end if;

  select count(*)::integer into v_reload
  from public.admin_reload_watch(v_hours)
  where automation_score >= 40;

  select count(*)::integer into v_online
  from public.admin_online_status_watch(10);

  return jsonb_build_object(
    'allowed',true,
    'hours',v_hours,
    'reload_alerts',v_reload,
    'stale_online',v_online,
    'total_alerts',v_reload+v_online,
    'checked_at',now()
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_repair_stale_online_statuses(p_stale_minutes integer DEFAULT 10)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_count integer := 0;
begin
  if not exists(
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.account_status = 'ACTIVE'
      and public.ec_is_head_admin()
  ) then
    raise exception 'not authorized';
  end if;

  update public.profiles p
  set is_online = false
  where p.account_status = 'ACTIVE'
    and coalesce(p.is_online,false) = true
    and p.last_active_at is not null
    and p.last_active_at < now() - make_interval(mins => greatest(5,least(coalesce(p_stale_minutes,10),1440)));

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_attention_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_allowed boolean := false;
  v_reports bigint := 0;
  v_verifications bigint := 0;
  v_deletions bigint := 0;
  v_group_changes bigint := 0;
begin
  if auth.uid() is null then
    return jsonb_build_object(
      'reports', 0,
      'verifications', 0,
      'deletions', 0,
      'group_changes', 0,
      'total', 0
    );
  end if;

  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.account_status = 'ACTIVE'
      and public.ec_is_head_admin()
  ) into v_allowed;

  if not v_allowed then
    return jsonb_build_object(
      'reports', 0,
      'verifications', 0,
      'deletions', 0,
      'group_changes', 0,
      'total', 0
    );
  end if;

  select count(*) into v_reports
  from public.user_reports
  where coalesce(status,'OPEN') not in ('RESOLVED','CLOSED','REJECTED','UNFOUNDED');

  select count(*) into v_verifications
  from public.verification_requests
  where coalesce(status,'PENDING') not in ('APPROVED','REJECTED');

  select count(*) into v_deletions
  from public.account_deletion_requests
  where status in ('PENDING','ON_HOLD','READY_FOR_REVIEW');

  select count(*) into v_group_changes
  from public.community_group_owner_change_requests
  where status = 'PENDING';

  return jsonb_build_object(
    'reports', v_reports,
    'verifications', v_verifications,
    'deletions', v_deletions,
    'group_changes', v_group_changes,
    'total', v_reports + v_verifications + v_deletions + v_group_changes
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_admin_suspended_members_directory()
 RETURNS SETOF profiles
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
begin
 if auth.uid() is null or not exists (
   select 1 from public.profiles p
   where p.id=auth.uid()
     and public.ec_is_head_admin()
     and p.account_status='ACTIVE'
 ) then
   raise exception 'Keine Berechtigung zur Ansicht gesperrter Mitglieder';
 end if;
 return query select p.* from public.profiles p
 where p.account_status='SUSPENDED' and not coalesce(p.is_test_account,false)
 order by p.nickname nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.ec_municipality_save_profile(p_region_slug text, p_official_name text, p_short_description text, p_website text DEFAULT NULL::text, p_contact_email text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_logo_url text DEFAULT NULL::text, p_active boolean DEFAULT true, p_verified boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_catalog'
AS $function$
declare
  v_region_id uuid;
  v_is_admin boolean := false;
  v_verified boolean;
begin
  select id into v_region_id from public.regions where slug=trim(p_region_slug) and is_active limit 1;
  if v_region_id is null then raise exception 'Region nicht gefunden'; end if;
  if not public.ec_municipality_can_own(v_region_id) then raise exception 'Keine Berechtigung'; end if;

  select exists(
    select 1 from public.profiles
    where id=auth.uid() and coalesce(account_status,'ACTIVE')='ACTIVE' and public.ec_is_head_admin()
  ) into v_is_admin;

  select verified into v_verified from public.municipality_profiles where region_id=v_region_id;
  if v_verified is null then v_verified:=false; end if;
  if v_is_admin then v_verified:=coalesce(p_verified,false); end if;

  insert into public.municipality_profiles(
    region_id,official_name,short_description,website,contact_email,phone,address,logo_url,verified,active,updated_by
  ) values(
    v_region_id,left(btrim(p_official_name),180),left(coalesce(p_short_description,''),1000),
    left(nullif(btrim(p_website),''),500),left(nullif(btrim(p_contact_email),''),320),
    left(nullif(btrim(p_phone),''),100),left(nullif(btrim(p_address),''),500),
    left(nullif(btrim(p_logo_url),''),1000),v_verified,coalesce(p_active,true),auth.uid()
  )
  on conflict(region_id) do update set
    official_name=excluded.official_name,
    short_description=excluded.short_description,
    website=excluded.website,
    contact_email=excluded.contact_email,
    phone=excluded.phone,
    address=excluded.address,
    logo_url=excluded.logo_url,
    verified=v_verified,
    active=excluded.active,
    updated_by=auth.uid(),
    updated_at=now();

  return v_region_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_can_manage_homepage_region(p_region uuid, p_scope text DEFAULT 'REGION'::text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin() or (p_scope='REGION' and p_region is not null and public.ec_has_admin_permission('manage_homepage'));
$function$;

alter policy admins_can_create_news on public.news with check (public.ec_has_admin_permission('manage_news') and author_id=auth.uid());

alter policy news_admin_write on public.news using (public.ec_has_admin_permission('manage_news')) with check (public.ec_has_admin_permission('manage_news'));

alter policy community_events_admin_write on public.community_events using (public.ec_has_admin_permission('manage_events')) with check (public.ec_has_admin_permission('manage_events'));

alter policy page_reload_events_admin_read on public.page_reload_events using (public.ec_is_head_admin());

alter policy admins_can_view_pending_points on public.point_transactions using ((public.ec_has_admin_permission('manage_points') AND (NOT (EXISTS ( SELECT 1
   FROM profiles target
  WHERE ((target.id = point_transactions.member_id) AND (COALESCE(target.is_primary_head_admin, false) = true) AND (target.id <> auth.uid())))))));

update public.regional_admin_assignments set active=false where active;

update public.regional_moderation_assignments set active=false where active;

alter table public.regional_admin_assignments add constraint regional_admin_abolished check (active is false);

alter table public.regional_moderation_assignments add constraint regional_moderation_abolished check (active is false);

update public.user_permissions up set manage_members=false,manage_points=false,manage_messages=false,manage_media=false,manage_roles=false,manage_admins=false,view_profile_visits=false,manage_news=false,manage_groups=false,manage_events=false,manage_marketplace=false,manage_friend_requests=false,manage_homepage=false,manage_reports=false,manage_community_photographers=false,view_personal_data=false,updated_at=now() from public.profiles p where p.id=up.user_id and not coalesce(p.is_primary_head_admin,false);

update public.profiles set forum_moderator=false, admin_responsibilities='{}'::text[] where not coalesce(is_primary_head_admin,false) and (forum_moderator or cardinality(admin_responsibilities)>0);

delete from public.admin_permissions a using public.profiles p where a.admin_id=p.id and not coalesce(p.is_primary_head_admin,false);

delete from private.ec_global_account_review_grants a using public.profiles p where a.user_id=p.id and not coalesce(p.is_primary_head_admin,false);