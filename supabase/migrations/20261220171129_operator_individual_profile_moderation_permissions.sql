-- Independent profile moderation permissions; no additional rights on appointment.
ALTER TABLE public.user_permissions ADD COLUMN IF NOT EXISTS warn_members boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS suspend_accounts boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS restore_accounts boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS edit_member_identity boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS request_verification boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS request_profile_photo boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS lock_forum boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS lock_messages boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS lock_friend_requests boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS view_point_history boolean NOT NULL DEFAULT false;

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
    when 'warn_members' then coalesce(up.warn_members,false)
    when 'suspend_accounts' then coalesce(up.suspend_accounts,false)
    when 'restore_accounts' then coalesce(up.restore_accounts,false)
    when 'edit_member_identity' then coalesce(up.edit_member_identity,false)
    when 'request_verification' then coalesce(up.request_verification,false)
    when 'request_profile_photo' then coalesce(up.request_profile_photo,false)
    when 'lock_forum' then coalesce(up.lock_forum,false)
    when 'lock_messages' then coalesce(up.lock_messages,false)
    when 'lock_friend_requests' then coalesce(up.lock_friend_requests,false)
    when 'view_point_history' then coalesce(up.view_point_history,false)
    when 'award_points' then coalesce(up.award_points,false)
    when 'deduct_points' then coalesce(up.deduct_points,false)
    when 'manage_verifications' then coalesce(up.manage_verifications,false)
    when 'free_marketplace' then coalesce(up.free_marketplace,false)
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

CREATE OR REPLACE FUNCTION public.ec_has_admin_central_access(p_user uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
select public.ec_is_head_admin_user(p_user) or exists(select 1 from public.profiles p where p.id=p_user and p.account_status='ACTIVE' and p.role::text='ADMIN' and (coalesce(p.forum_moderator,false) or exists(select 1 from public.user_permissions up where up.user_id=p.id and (coalesce(up.warn_members,false) or coalesce(up.suspend_accounts,false) or coalesce(up.restore_accounts,false) or coalesce(up.edit_member_identity,false) or coalesce(up.request_verification,false) or coalesce(up.request_profile_photo,false) or coalesce(up.lock_forum,false) or coalesce(up.lock_messages,false) or coalesce(up.lock_friend_requests,false) or coalesce(up.view_point_history,false) or coalesce(up.award_points,false) or coalesce(up.deduct_points,false) or coalesce(up.manage_verifications,false) or coalesce(up.manage_members,false) or coalesce(up.manage_points,false) or coalesce(up.manage_messages,false) or coalesce(up.manage_media,false) or coalesce(up.view_profile_visits,false) or coalesce(up.manage_news,false) or coalesce(up.manage_groups,false) or coalesce(up.manage_events,false) or coalesce(up.manage_marketplace,false) or coalesce(up.manage_friend_requests,false) or coalesce(up.manage_homepage,false) or coalesce(up.manage_reports,false) or coalesce(up.manage_community_photographers,false) or coalesce(up.view_personal_data,false)))));
$function$;

CREATE OR REPLACE FUNCTION public.my_admin_permissions()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    return '{}'::jsonb;
  end if;

  if public.ec_is_head_admin() then
    return jsonb_build_object(
      'primary_head_admin',true,
      'warn_members',true,
      'suspend_accounts',true,
      'restore_accounts',true,
      'edit_member_identity',true,
      'request_verification',true,
      'request_profile_photo',true,
      'lock_forum',true,
      'lock_messages',true,
      'lock_friend_requests',true,
      'view_point_history',true,
      'award_points',true,
      'deduct_points',true,
      'manage_verifications',true,
      'free_marketplace',true,
      'manage_members',true,
      'manage_points',true,
      'manage_messages',true,
      'manage_media',true,
      'manage_roles',true,
      'manage_admins',true,
      'view_profile_visits',true,
      'manage_news',true,
      'manage_groups',true,
      'manage_events',true,
      'manage_marketplace',true,
      'manage_friend_requests',true,
      'manage_homepage',true,
      'manage_reports',true,
      'manage_community_photographers',true,
      'view_personal_data',true
    );
  end if;

  select to_jsonb(up) - 'user_id' - 'updated_at'
  into v_result
  from public.user_permissions up
  where up.user_id=auth.uid();

  return coalesce(v_result,'{}'::jsonb) || jsonb_build_object('primary_head_admin',false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.ec_save_complete_admin_permissions(p_user_id uuid, p_rights jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_old jsonb;
begin
 if not public.ec_is_head_admin_user(auth.uid()) then raise exception 'Nur der Betreiber darf Rechte vergeben.'; end if;
 if jsonb_typeof(p_rights) is distinct from 'object' or exists(select 1 from jsonb_each(p_rights) e where not (e.key=any(array['manage_members','manage_points','manage_messages','manage_media','view_profile_visits','manage_news','manage_groups','manage_events','manage_marketplace','manage_friend_requests','manage_homepage','manage_reports','manage_community_photographers','view_personal_data','forum_moderator','account_review','award_points','deduct_points','manage_verifications','free_marketplace','warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history'])) or jsonb_typeof(e.value)<>'boolean') or not (p_rights ?& array['manage_members','manage_points','manage_messages','manage_media','view_profile_visits','manage_news','manage_groups','manage_events','manage_marketplace','manage_friend_requests','manage_homepage','manage_reports','manage_community_photographers','view_personal_data','forum_moderator','account_review','award_points','deduct_points','manage_verifications','free_marketplace']) then raise exception 'Ungültige Berechtigungsliste.'; end if;
 v_old:=public.ec_get_complete_admin_permissions(p_user_id);
 perform public.admin_set_permissions(target_user => p_user_id,p_manage_members => (p_rights->>'manage_members')::boolean,
p_manage_points => (p_rights->>'manage_points')::boolean,
p_manage_messages => (p_rights->>'manage_messages')::boolean,
p_manage_media => (p_rights->>'manage_media')::boolean,
p_manage_roles => false,
p_manage_admins => false,
p_view_profile_visits => (p_rights->>'view_profile_visits')::boolean,
p_manage_news => (p_rights->>'manage_news')::boolean,
p_manage_groups => (p_rights->>'manage_groups')::boolean,
p_manage_events => (p_rights->>'manage_events')::boolean,
p_manage_marketplace => (p_rights->>'manage_marketplace')::boolean,
p_manage_friend_requests => (p_rights->>'manage_friend_requests')::boolean,
p_manage_homepage => (p_rights->>'manage_homepage')::boolean,
p_manage_reports => (p_rights->>'manage_reports')::boolean,
p_manage_community_photographers => (p_rights->>'manage_community_photographers')::boolean,
p_view_personal_data => (p_rights->>'view_personal_data')::boolean);
 update public.user_permissions set award_points=(p_rights->>'award_points')::boolean,deduct_points=(p_rights->>'deduct_points')::boolean,manage_verifications=(p_rights->>'manage_verifications')::boolean,free_marketplace=(p_rights->>'free_marketplace')::boolean where user_id=p_user_id;
 update public.user_permissions set warn_members=coalesce((p_rights->>'warn_members')::boolean,warn_members),
suspend_accounts=coalesce((p_rights->>'suspend_accounts')::boolean,suspend_accounts),
restore_accounts=coalesce((p_rights->>'restore_accounts')::boolean,restore_accounts),
edit_member_identity=coalesce((p_rights->>'edit_member_identity')::boolean,edit_member_identity),
request_verification=coalesce((p_rights->>'request_verification')::boolean,request_verification),
request_profile_photo=coalesce((p_rights->>'request_profile_photo')::boolean,request_profile_photo),
lock_forum=coalesce((p_rights->>'lock_forum')::boolean,lock_forum),
lock_messages=coalesce((p_rights->>'lock_messages')::boolean,lock_messages),
lock_friend_requests=coalesce((p_rights->>'lock_friend_requests')::boolean,lock_friend_requests),
view_point_history=coalesce((p_rights->>'view_point_history')::boolean,view_point_history) where user_id=p_user_id;
 if (p_rights->>'forum_moderator')::boolean is distinct from (v_old->>'forum_moderator')::boolean then perform public.admin_set_forum_moderator(p_user_id,(p_rights->>'forum_moderator')::boolean); end if;
 if (p_rights->>'account_review')::boolean is distinct from (v_old->>'account_review')::boolean then perform public.ec_set_account_review_permission(p_user_id,(p_rights->>'account_review')::boolean); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_warn_user(target_user uuid, warning_text text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_warning text := btrim(coalesce(warning_text,''));
begin
  if not (
    public.ec_can_profile_admin_action(target_user,'warn_members',null,false)
  ) then raise exception 'Keine ausdrücklich freigegebene Berechtigung für Verwarnungen.'; end if;
  if length(v_warning)<10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben.'; end if;

  insert into public.messages(sender_id,receiver_id,content,is_read,created_at)
  values(auth.uid(),target_user,'⚠️ Offizielle Verwarnung durch die Community-Moderation:'||E'\n\n'||v_warning,false,now());
  perform public.ec_audit_insert('VERWARNUNG_ERTEILT','profil',target_user,target_user,v_warning,jsonb_build_object('art','offizielle Verwarnung'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_require_profile_verification(p_target_user uuid, p_reason text, p_due_days integer DEFAULT 7)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor text;
  v_due_date date;
begin
  if auth.uid() is null then raise exception 'Nicht eingeloggt.'; end if;
  if not public.ec_can_profile_admin_action(p_target_user,'request_verification',null,false) then
    raise exception 'Verifizierungsanforderungen sind nur dem Hauptadmin oder ausdrücklich berechtigten Mitgliedsmoderatoren erlaubt.';
  end if;
  if p_due_days not between 1 and 30 or char_length(trim(coalesce(p_reason,'')))<3 then raise exception 'Ungültige Verifizierungsanfrage.'; end if;
  if exists(select 1 from public.profiles where id=p_target_user and is_verified) then raise exception 'Dieses Profil ist bereits verifiziert.'; end if;

  update public.verification_requests
  set note=left(trim(p_reason),1000),created_at=now(),reviewed_at=null,reviewed_by=null,proof_retained=false,
      privacy_note='Keine Nachweisdokumente dauerhaft speichern; nur Prüfergebnis, Zeitpunkt und Prüfer dokumentieren.'
  where user_id=p_target_user and status='PENDING';
  if not found then
    insert into public.verification_requests(user_id,note,status,proof_retained,privacy_note)
    values(p_target_user,left(trim(p_reason),1000),'PENDING',false,'Keine Nachweisdokumente dauerhaft speichern; nur Prüfergebnis, Zeitpunkt und Prüfer dokumentieren.');
  end if;

  v_due_date := (now()+make_interval(days=>p_due_days))::date;
  update public.profiles set verification_required_at=now(),verification_due_at=v_due_date where id=p_target_user;
  select coalesce(nullif(nickname,''),'Die Administration') into v_actor from public.profiles where id=auth.uid();

  insert into public.messages(sender_id,receiver_id,content,is_read,created_at)
  values(auth.uid(),p_target_user,
    v_actor || ' hat eine Profil-Verifizierung bis ' || to_char(v_due_date,'DD.MM.YYYY') || E' angefordert.\nGrund: ' || trim(p_reason) ||
    E'\n\nSo geht es: Öffne oben „Support“ und wähle „Profil verifizieren“. Vereinbare dort mit dem Support bzw. Hauptadmin eine datensparsame persönliche oder Video-Bestätigung. Bitte sende keine vollständigen Ausweiskopien oder andere sensible Dokumente im Chat. Dauerhaft gespeichert wird nur das Prüfergebnis mit Zeitpunkt und Prüfer.',
    false,now());
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_account_status(target_user uuid, new_status text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor_name text;
  actor_role text;
  target_name text;
  v_reason text := btrim(coalesce(p_reason,''));
begin
  if not public.ec_can_profile_admin_action(target_user,case when new_status='SUSPENDED' then 'suspend_accounts' else 'restore_accounts' end,null,false) then
    raise exception 'Dieses Kontostatus-Recht wurde nicht freigegeben.';
  end if;
  if new_status not in ('ACTIVE','SUSPENDED') then raise exception 'Ungültiger Kontostatus.'; end if;
  if not public.ec_is_head_admin() and not exists(select 1 from public.profiles where id=target_user and account_status=case when new_status='ACTIVE' then 'SUSPENDED' else 'ACTIVE' end) then raise exception 'Nur aktive oder gesperrte Mitgliedskonten dürfen hier geändert werden.'; end if;
  if length(v_reason) < 10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben.'; end if;

  select upper(role::text),coalesce(nullif(nickname,''),'Community-Moderation')
    into actor_role,actor_name from public.profiles where id=auth.uid();
  select coalesce(nullif(nickname,''),'Mitglied') into target_name from public.profiles where id=target_user;

  update public.profiles set
    account_status=new_status,
    is_online=case when new_status='SUSPENDED' then false else is_online end,
    suspension_reason=case when new_status='SUSPENDED' then v_reason else null end,
    suspended_at=case when new_status='SUSPENDED' then now() else null end,
    suspended_by=case when new_status='SUSPENDED' then auth.uid() else null end
  where id=target_user;
  if not found then raise exception 'Mitglied nicht gefunden.'; end if;

  insert into public.messages(sender_id,receiver_id,content,is_read,created_at)
  values(auth.uid(),target_user,
    case actor_role when 'HEAD_ADMIN' then '♛ ' when 'ADMIN' then '★ ' else '★ ' end || actor_name ||
    case when new_status='SUSPENDED' then ' hat dein Konto gesperrt.' else ' hat dein Konto wieder freigegeben.' end ||
    E'\n\nGrund: ' || v_reason,
    false,now());

  perform public.ec_audit_insert(
    case when new_status='SUSPENDED' then 'KONTO_GESPERRT' else 'KONTO_FREIGEGEBEN' end,
    'profil',target_user,target_user,v_reason,jsonb_build_object('status',new_status,'actor_role',actor_role)
  );

  if new_status='SUSPENDED' and actor_role <> 'HEAD_ADMIN' then
    perform public.ec_private_head_admin_alert(
      'Admin-Kontrolle: Profil gesperrt',
      actor_name || ' hat das Profil von ' || target_name || ' gesperrt.' || E'\nGrund: ' || v_reason,
      'HEAD_ADMIN_CONTROL'
    );
    insert into public.messages(sender_id,receiver_id,content,is_read,created_at,message_type)
    select auth.uid(),p.id,
      'Automatische Admin-Kontrolle:'||E'\n'||actor_name||' hat das Profil von '||target_name||' gesperrt.'||E'\nGrund: '||v_reason,
      false,now(),'HEAD_ADMIN_CONTROL'
    from public.profiles p
    where upper(p.role::text)='HEAD_ADMIN' and p.account_status='ACTIVE' and p.id<>auth.uid();
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_feature_lock(p_target_user uuid, p_feature_key text, p_is_locked boolean, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_reason text := btrim(coalesce(p_reason,''));
  actor_name text;
  actor_role text;
  target_name text;
  feature_label text;
  v_allowed boolean := false;
begin
  if p_feature_key not in ('FORUM_POSTING','MESSAGING','FRIEND_REQUESTS') then raise exception 'Ungültige Funktion.'; end if;

  v_allowed := public.ec_can_profile_admin_action(p_target_user,case p_feature_key when 'FORUM_POSTING' then 'lock_forum' when 'MESSAGING' then 'lock_messages' else 'lock_friend_requests' end,null,false);

  if not v_allowed then raise exception 'Diese Funktionssperre wurde deinem Konto nicht ausdrücklich freigegeben.'; end if;
  if length(v_reason) < 10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben.'; end if;

  select upper(role::text),coalesce(nullif(nickname,''),'Community-Moderation')
    into actor_role,actor_name from public.profiles where id=auth.uid();
  select coalesce(nullif(nickname,''),'Mitglied') into target_name from public.profiles where id=p_target_user;
  feature_label := case p_feature_key when 'FORUM_POSTING' then 'Im Forum schreiben' when 'MESSAGING' then 'Nachrichten senden' when 'FRIEND_REQUESTS' then 'Freundschaftsanfragen' else p_feature_key end;

  insert into public.user_feature_locks(user_id,feature_key,is_locked,reason,locked_by,updated_at)
  values(p_target_user,p_feature_key,p_is_locked,v_reason,auth.uid(),now())
  on conflict(user_id,feature_key) do update
    set is_locked=excluded.is_locked,reason=excluded.reason,locked_by=excluded.locked_by,updated_at=now();

  insert into public.messages(sender_id,receiver_id,content,is_read,created_at)
  values(auth.uid(),p_target_user,
    case actor_role when 'HEAD_ADMIN' then '♛ ' when 'ADMIN' then '★ ' else '★ ' end || actor_name ||
    case when p_is_locked then ' hat dir folgende Funktion vorübergehend gesperrt: ' else ' hat dir folgende Funktion wieder freigegeben: ' end ||
    feature_label || E'\n\nGrund: ' || v_reason,
    false,now());

  perform public.ec_audit_insert(
    case when p_is_locked then 'FUNKTION_GESPERRT' else 'FUNKTION_FREIGEGEBEN' end,
    'profil',p_target_user,p_target_user,v_reason,
    jsonb_build_object('funktion',p_feature_key,'funktion_name',feature_label,'gesperrt',p_is_locked,'actor_role',actor_role)
  );

  if p_is_locked and actor_role <> 'HEAD_ADMIN' then
    perform public.ec_private_head_admin_alert(
      'Admin-Kontrolle: Funktion gesperrt',
      actor_name || ' hat bei ' || target_name || ' die Funktion „' || feature_label || '“ gesperrt.' || E'\nGrund: ' || v_reason,
      'HEAD_ADMIN_CONTROL'
    );
    insert into public.messages(sender_id,receiver_id,content,is_read,created_at,message_type)
    select auth.uid(),p.id,
      'Automatische Admin-Kontrolle:'||E'\n'||actor_name||' hat bei '||target_name||' die Funktion „'||feature_label||'“ gesperrt.'||E'\nGrund: '||v_reason,
      false,now(),'HEAD_ADMIN_CONTROL'
    from public.profiles p
    where upper(p.role::text)='HEAD_ADMIN' and p.account_status='ACTIVE' and p.id<>auth.uid();
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_member_identity(p_user_id uuid, p_nickname text, p_first_name text, p_last_name text, p_birth_date date, p_gender text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_old public.profiles%rowtype;
  v_nickname text := nullif(btrim(coalesce(p_nickname,'')),'');
  v_first_name text := nullif(btrim(coalesce(p_first_name,'')),'');
  v_last_name text := nullif(btrim(coalesce(p_last_name,'')),'');
  v_gender text := nullif(btrim(coalesce(p_gender,'')),'');
  v_reason text := btrim(coalesce(p_reason,''));
  v_lines text[] := array[]::text[];
  v_change_text text;
begin
  if v_actor is null then
    raise exception 'Nicht eingeloggt.';
  end if;

  if not (public.ec_is_head_admin() or public.ec_can_profile_admin_action(p_user_id,'edit_member_identity',null,false)) then
    raise exception 'Keine Freigabe für Mitgliederverwaltung.';
  end if;

  if p_user_id is null then
    raise exception 'Mitglied nicht gefunden.';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'Bitte einen nachvollziehbaren Änderungsgrund mit mindestens 10 Zeichen eingeben.';
  end if;

  if v_nickname is null or v_first_name is null or v_last_name is null or p_birth_date is null then
    raise exception 'Nickname, Vorname, Nachname und Geburtsdatum müssen ausgefüllt sein.';
  end if;

  if p_birth_date > current_date then
    raise exception 'Das Geburtsdatum darf nicht in der Zukunft liegen.';
  end if;

  select *
    into v_old
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Mitglied nicht gefunden.';
  end if;

  if coalesce(v_old.is_primary_head_admin,false) and not public.ec_is_head_admin() then
    raise exception 'Der primäre Head Admin ist geschützt.';
  end if;

  if v_old.nickname is distinct from v_nickname then
    v_lines := array_append(v_lines, format('• Nickname: „%s“ → „%s“', coalesce(v_old.nickname,'—'), v_nickname));
  end if;
  if v_old.first_name is distinct from v_first_name then
    v_lines := array_append(v_lines, format('• Vorname: „%s“ → „%s“', coalesce(v_old.first_name,'—'), v_first_name));
  end if;
  if v_old.last_name is distinct from v_last_name then
    v_lines := array_append(v_lines, format('• Nachname: „%s“ → „%s“', coalesce(v_old.last_name,'—'), v_last_name));
  end if;
  if v_old.birth_date is distinct from p_birth_date then
    v_lines := array_append(v_lines, format(
      '• Geburtsdatum: %s → %s',
      coalesce(to_char(v_old.birth_date,'DD.MM.YYYY'),'—'),
      to_char(p_birth_date,'DD.MM.YYYY')
    ));
  end if;
  if v_old.gender is distinct from v_gender then
    v_lines := array_append(v_lines, format('• Geschlecht: „%s“ → „%s“', coalesce(v_old.gender,'—'), coalesce(v_gender,'Nicht angegeben')));
  end if;

  if coalesce(array_length(v_lines,1),0) = 0 then
    raise exception 'Es wurden keine Änderungen vorgenommen.';
  end if;

  update public.profiles
  set nickname = v_nickname,
      first_name = v_first_name,
      last_name = v_last_name,
      birth_date = p_birth_date,
      gender = v_gender
  where id = p_user_id;

  v_change_text := array_to_string(v_lines, E'\n');

  insert into public.messages(
    sender_id,
    receiver_id,
    content,
    is_read,
    message_type
  )
  values (
    v_actor,
    p_user_id,
    'ℹ️ INFORMATION ZU DEINEN MITGLIEDSDATEN' || E'\n\n' ||
    'Die Administration hat Angaben in deinem Mitgliedsprofil geändert.' || E'\n\n' ||
    'Geändert wurde:' || E'\n' || v_change_text || E'\n\n' ||
    'Begründung:' || E'\n' || v_reason || E'\n\n' ||
    'Wenn dir eine Änderung unklar oder falsch erscheint, wende dich bitte an die Administration.',
    false,
    'ADMIN_PROFILE_CHANGE'
  );

  return jsonb_build_object(
    'changed', true,
    'changes', v_lines,
    'reason', v_reason
  );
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
      and (public.ec_is_head_admin() or public.ec_can_profile_admin_action(p_target_user,'request_profile_photo',null,false))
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
    v_allowed := public.ec_has_admin_permission('view_point_history');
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

CREATE OR REPLACE FUNCTION public.admin_update_member(p_user_id uuid, p_nickname text, p_first_name text, p_last_name text, p_birth_date date, p_gender text, p_role text, p_account_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (
    public.ec_is_head_admin()
  ) then
    raise exception 'Keine Freigabe für Mitgliederverwaltung.';
  end if;

  if p_user_id is null then
    raise exception 'Mitglied nicht gefunden.';
  end if;

  if exists(
    select 1 from public.profiles
    where id=p_user_id and coalesce(is_primary_head_admin,false)=true
  ) and not public.ec_is_head_admin() then
    raise exception 'Der primäre Head Admin ist geschützt.';
  end if;

  update public.profiles
  set nickname=nullif(trim(p_nickname),''),
      first_name=nullif(trim(p_first_name),''),
      last_name=nullif(trim(p_last_name),''),
      birth_date=p_birth_date,
      gender=nullif(trim(p_gender),'')
  where id=p_user_id;

  if not found then raise exception 'Mitglied nicht gefunden.'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_account_status(target_user uuid, new_status account_status, note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_is_head_admin() then raise exception 'Nicht berechtigt'; end if;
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
