alter table public.user_permissions add column if not exists award_points boolean not null default false,add column if not exists deduct_points boolean not null default false,add column if not exists manage_verifications boolean not null default false,add column if not exists free_marketplace boolean not null default false;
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
select public.ec_is_head_admin_user(p_user) or exists(select 1 from public.profiles p where p.id=p_user and p.account_status='ACTIVE' and p.role::text='ADMIN' and (coalesce(p.forum_moderator,false) or exists(select 1 from public.user_permissions up where up.user_id=p.id and (coalesce(up.award_points,false) or coalesce(up.deduct_points,false) or coalesce(up.manage_verifications,false) or coalesce(up.manage_members,false) or coalesce(up.manage_points,false) or coalesce(up.manage_messages,false) or coalesce(up.manage_media,false) or coalesce(up.view_profile_visits,false) or coalesce(up.manage_news,false) or coalesce(up.manage_groups,false) or coalesce(up.manage_events,false) or coalesce(up.manage_marketplace,false) or coalesce(up.manage_friend_requests,false) or coalesce(up.manage_homepage,false) or coalesce(up.manage_reports,false) or coalesce(up.manage_community_photographers,false) or coalesce(up.view_personal_data,false)))));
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
CREATE OR REPLACE FUNCTION public.award_member_points(target_user uuid, point_delta integer, reason_text text, category_text text DEFAULT 'ADMIN_ADJUSTMENT'::text, notify_member boolean DEFAULT true, source_type_text text DEFAULT NULL::text, source_id_value uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_actor_nickname text;
  v_actor_label text;
  v_target_region uuid;
  v_balance integer;
  v_total_score integer;
  v_kind public.point_kind;
  v_message_id uuid;
  v_reason text := btrim(coalesce(reason_text,''));
  v_category text := upper(btrim(coalesce(category_text,'ADMIN_ADJUSTMENT')));
  v_is_head_admin boolean := false; v_is_operator boolean := false;
begin
  if v_actor is null then raise exception 'Nicht angemeldet'; end if;
  if target_user is null then raise exception 'Kein Mitglied ausgewählt'; end if;
  if point_delta is null or point_delta = 0 then raise exception 'Punkteänderung darf nicht 0 sein'; end if;

  select role::text,coalesce(nullif(nickname,''),'Admin')
    into v_actor_role,v_actor_nickname
  from public.profiles
  where id=v_actor and account_status='ACTIVE';
  if not found then raise exception 'Aktives Adminprofil nicht gefunden'; end if;

  v_is_head_admin := upper(coalesce(v_actor_role,''))='HEAD_ADMIN';
  select exists(select 1 from public.profiles where id=v_actor and role::text='HEAD_ADMIN' and is_primary_head_admin=true and account_status='ACTIVE') into v_is_operator;

  if not v_is_head_admin and abs(point_delta) > 100 then
    raise exception 'Pro Vorgang sind maximal 100 Punkte erlaubt';
  end if;
  if not v_is_head_admin and length(v_reason) < 10 then
    raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben';
  end if;
  if length(v_reason) > 500 then raise exception 'Begründung ist zu lang'; end if;

  select home_region_id into v_target_region from public.profiles where id=target_user;
  if not found then raise exception 'Mitglied nicht gefunden'; end if;

  if exists(
    select 1
    from public.profiles
    where id=target_user
      and coalesce(is_primary_head_admin,false)=true and id<>v_actor
  ) then
    raise exception 'Der primäre Head Admin kann über Admin-Werkzeuge keine Punkteänderung erhalten.';
  end if;

  if not v_is_operator and not (public.ec_can_profile_admin_action(target_user,'manage_points',null,false) or public.ec_can_profile_admin_action(target_user,case when point_delta>0 then 'award_points' else 'deduct_points' end,null,false)) then
    raise exception 'Punkteänderungen sind nur dem Hauptadmin oder ausdrücklich mit Punkterecht freigegebenen Admins erlaubt.';
  end if;

  v_actor_label := case
    when v_is_head_admin then 'Hauptadmin'
    when upper(v_actor_role)='ADMIN' then 'Community Admin'
    else 'Admin'
  end;

  update public.profiles
  set points=coalesce(points,0)+point_delta,updated_at=now()
  where id=target_user
  returning points into v_balance;

  v_kind := case when point_delta>0 then 'PLUS'::public.point_kind else 'MINUS'::public.point_kind end;

  insert into public.point_transactions(member_id,actor_id,kind,amount,reason,category,source_type,source_id,automated)
  values(target_user,v_actor,v_kind,point_delta,v_reason,v_category,source_type_text,source_id_value,false);

  insert into public.point_history(user_id,amount,delta,reason,changed_by)
  values(target_user,point_delta,point_delta,v_reason,v_actor);

  if notify_member then
    insert into public.messages(sender_id,receiver_id,content,is_read,message_type,points_delta)
    values(
      v_actor,target_user,
      'Du hast soeben von '||v_actor_nickname||' '||
      case when point_delta>0 then '+'||point_delta else point_delta::text end||
      ' Punkte erhalten.'||
      case when v_reason<>'' then E'\nGrund: '||v_reason else '' end||
      E'\n\nDies ist eine automatisch generierte Nachricht.',
      false,'POINTS',point_delta
    )
    returning id into v_message_id;
  end if;

  select coalesce((private.ec_activity_score(target_user)->>'score')::integer,0) into v_total_score;

  if v_total_score <= -10 and not public.ec_is_protected_admin_target(target_user) then
    update public.profiles
    set account_status='SUSPENDED',is_online=false,suspended_at=coalesce(suspended_at,now()),
        suspended_by=coalesce(suspended_by,v_actor),
        suspension_reason='Automatische Sperre wegen Punktestand '||v_total_score||'.'||
          case when v_reason<>'' then ' Letzte Begründung: '||v_reason else '' end
    where id=target_user;

    insert into public.admin_logs(actor_id,action,target_type,target_id,details)
    values(v_actor,'AUTO_SUSPEND_POINTS','PROFILE',target_user,
      jsonb_build_object('score',v_total_score,'threshold',-10,'reason','Automatische Sperre ab -10 Punkten','last_point_reason',v_reason,'awarded_by_nickname',v_actor_nickname,'awarded_by_role',v_actor_label));

    if not v_is_head_admin then
      perform public.ec_private_head_admin_alert(
        'Admin-Kontrolle: Profil automatisch gesperrt',
        v_actor_nickname||' hat eine Punkteänderung ausgelöst, durch die das Profil automatisch gesperrt wurde.'||
          case when v_reason<>'' then E'\nGrund: '||v_reason else '' end,
        'HEAD_ADMIN_CONTROL'
      );
      insert into public.messages(sender_id,receiver_id,content,is_read,created_at,message_type)
      select v_actor,p.id,
        'Automatische Admin-Kontrolle:'||E'\n'||v_actor_nickname||
        ' hat eine Punkteänderung ausgelöst, durch die ein Profil automatisch gesperrt wurde.'||
        case when v_reason<>'' then E'\nGrund: '||v_reason else '' end,
        false,now(),'HEAD_ADMIN_CONTROL'
      from public.profiles p
      where upper(p.role::text)='HEAD_ADMIN' and p.account_status='ACTIVE' and p.id<>v_actor;
    end if;
  end if;

  insert into public.admin_logs(actor_id,action,target_type,target_id,details)
  values(v_actor,
    case when point_delta>0 then 'POINTS_AWARDED' else 'POINTS_DEDUCTED' end,
    'PROFILE',target_user,
    jsonb_build_object('delta',point_delta,'category',v_category,'reason',v_reason,'manual_balance',v_balance,'total_score',v_total_score,'target_region_id',v_target_region,'source_type',source_type_text,'source_id',source_id_value,'notification_sent',notify_member,'awarded_by_nickname',v_actor_nickname,'awarded_by_role',v_actor_label)
  );

  return jsonb_build_object(
    'member_id',target_user,'delta',point_delta,'manual_balance',v_balance,'score',v_total_score,
    'category',v_category,'message_id',v_message_id,
    'suspended',v_total_score<=-10 and not public.ec_is_protected_admin_target(target_user),
    'awarded_by_nickname',v_actor_nickname,'awarded_by_role',v_actor_label
  );
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_set_profile_verification(p_user_id uuid, p_verified boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_was_verified boolean;
  v_actor_name text;
begin
  if not (public.ec_is_head_admin() or public.ec_can_profile_admin_action(p_user_id,'manage_verifications',null,false)) then
    raise exception 'Nur der Hauptadmin darf Verifizierungen verwalten.';
  end if;

  -- Lock the acting Head Admin first. record_online_time() also locks this
  -- profile row first, so keeping the same lock order prevents deadlocks.
  select coalesce(nullif(trim(nickname),''),'Administration')
    into v_actor_name
  from public.profiles
  where id = auth.uid()
  for update;

  select is_verified
    into v_was_verified
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Mitglied nicht gefunden.';
  end if;

  update public.profiles
  set is_verified = p_verified,
      verified_at = case when p_verified then now() else null end,
      verified_by = case when p_verified then auth.uid() else null end,
      verification_required_at = null,
      verification_due_at = null
  where id = p_user_id;

  update public.verification_requests
  set status = case when p_verified then 'APPROVED' else 'DECLINED' end,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      proof_retained = false,
      privacy_note = coalesce(
        privacy_note,
        'Keine Nachweisdokumente dauerhaft speichern; nur Prüfergebnis, Zeitpunkt und Prüfer dokumentieren.'
      )
  where user_id = p_user_id
    and status = 'PENDING';

  if p_verified and not coalesce(v_was_verified,false) and p_user_id <> auth.uid() then
    insert into public.messages(sender_id,receiver_id,content,is_read,created_at,message_type)
    values(
      auth.uid(),
      p_user_id,
      'Du hast soeben von '||v_actor_name||E' eine Bestätigung deiner Profil-Verifizierung erhalten.\n\nDein Profil wurde erfolgreich geprüft. Die Verifizierung ist jetzt in deinem Profil sichtbar.\n\nDies ist eine automatisierte Nachricht.',
      false,
      now(),
      'VERIFICATION'
    );
  end if;

  perform public.ec_audit_insert(
    case when p_verified then 'VERIFIZIERUNG_FREIGEGEBEN' else 'VERIFIZIERUNG_ENTFERNT' end,
    'profil',
    p_user_id,
    p_user_id,
    null,
    jsonb_build_object('vorher',v_was_verified,'nachher',p_verified)
  );
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_review_profile_verification(p_user_id uuid, p_approved boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_was_verified boolean;
  v_actor_name text;
  v_actor_role text;
begin
  if not (public.ec_is_head_admin() or public.ec_can_profile_admin_action(p_user_id,'manage_verifications',null,false)) then
    raise exception 'Nur der Head Admin darf Profile verifizieren.';
  end if;

  select is_verified
  into v_was_verified
  from public.profiles
  where id = p_user_id for update;

  if not found then
    raise exception 'Mitglied nicht gefunden.';
  end if;

  select coalesce(nullif(trim(nickname),''),'Head Admin'), role::text
  into v_actor_name, v_actor_role
  from public.profiles
  where id = auth.uid();

  update public.verification_requests
  set status = case when p_approved then 'APPROVED' else 'DECLINED' end,
      reviewed_at = now(),
      reviewed_by = auth.uid()
  where user_id = p_user_id
    and status = 'PENDING';

  update public.profiles
  set is_verified = p_approved,
      verified_at = case when p_approved then now() else null end,
      verified_by = case when p_approved then auth.uid() else null end,
      verification_required_at = null,
      verification_due_at = null
  where id = p_user_id;

  if p_approved and not coalesce(v_was_verified, false) and p_user_id <> auth.uid() then
    insert into public.messages(sender_id,receiver_id,content,is_read,created_at,message_type)
    values(auth.uid(),p_user_id,
      'Du hast soeben von ' || v_actor_name || E' eine Bestätigung deiner Profil-Verifizierung erhalten.\n\nDein Profil wurde erfolgreich geprüft. Die Verifizierung ist jetzt in deinem Profil sichtbar.\n\nDies ist eine automatisierte Nachricht.',
      false,now(),'VERIFICATION');
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_verification_review_queue()
 RETURNS TABLE(user_id uuid, nickname text, due_at timestamp with time zone, reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.ec_has_admin_permission('manage_verifications') then raise exception 'Keine Admin-Berechtigung.'; end if;
  return query
  select p.id, coalesce(nullif(p.nickname, ''), 'Mitglied'), p.verification_due_at,
         coalesce(r.note, 'Mitglied hat eine Verifizierung angefordert.')
  from public.verification_requests r
  join public.profiles p on p.id = r.user_id
  where r.status = 'PENDING' and (public.ec_is_head_admin() or public.ec_can_profile_admin_action(p.id,'manage_verifications',null,false))
  order by r.created_at asc;
end;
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

  delete from private.ec_global_account_review_grants where user_id=target_user;
  insert into public.user_permissions(user_id,award_points,deduct_points,manage_reports,manage_verifications,free_marketplace)
  values(target_user,new_role='ADMIN',new_role='ADMIN',new_role='ADMIN',new_role='ADMIN',new_role='ADMIN')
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
        when 'ADMIN' then 'Du kannst Community-Punkte vergeben und abziehen, Meldungen bearbeiten, Profile verifizieren und Marktplatzartikel kostenlos erwerben. Zusätzliche Rechte vergibt nur der Betreiber.'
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
CREATE OR REPLACE FUNCTION public.kaufpunkte_buy(p_sku text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid:=auth.uid(); price_value integer; bal integer;
begin
 if uid is null then raise exception 'Login erforderlich'; end if;
 if p_sku in ('nick-petrol','nick-fir','nick-plum') then return public.ec_activate_nick_color(p_sku); end if;
 if p_sku='sideboard-background' and public.ec_sideboard_background_free_admin() then
   select purchase_points into bal from public.profiles where id=uid;
   return jsonb_build_object('balance',bal,'sku',p_sku,'free_admin',true);
 end if;
 perform public.kaufpunkte_my_marketplace();
 select price into price_value from public.kaufpunkte_catalog where sku=p_sku and active for share;
 if not found then raise exception 'Artikel nicht verfügbar'; end if;
 if exists(select 1 from public.profiles where id=uid and role::text='ADMIN' and account_status='ACTIVE') and public.ec_has_admin_permission('free_marketplace') then price_value:=0; end if;
 select purchase_points into bal from public.profiles where id=uid for update;
 if p_sku not in ('supporter-3m','highlight-1d','highlight-3d','highlight-7d','highlight-14d','highlight-30d') and exists(select 1 from public.kaufpunkte_purchases where user_id=uid and sku=p_sku) then raise exception 'Bereits gekauft'; end if;
 if bal < price_value then raise exception 'Nicht genug Kaufpunkte'; end if;
 update public.profiles set purchase_points=purchase_points-price_value where id=uid;
 if p_sku in ('highlight-1d','highlight-3d','highlight-7d','highlight-14d','highlight-30d') then
   insert into public.kaufpunkte_highlights(user_id,active_until)
    values(uid,now() + (substring(p_sku from 'highlight-([0-9]+)d')::integer * interval '1 day'))
   on conflict(user_id) do update set active_until =
    greatest(public.kaufpunkte_highlights.active_until,now()) +
    (substring(p_sku from 'highlight-([0-9]+)d')::integer * interval '1 day');
 elsif p_sku='supporter-3m' then
   update public.profiles set supporter_until=greatest(coalesce(supporter_until,now()),now())+interval '3 months' where id=uid;
 else
   insert into public.kaufpunkte_purchases(user_id,sku,price_paid) values(uid,p_sku,price_value);
 end if;
 insert into public.kaufpunkte_spend_history(user_id,sku,spent) values(uid,p_sku,price_value);
 return jsonb_build_object('balance',bal-price_value,'sku',p_sku);
end $function$;
CREATE OR REPLACE FUNCTION public.kaufpunkte_my_marketplace()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid:=auth.uid(); p public.profiles%rowtype;
begin
 if uid is null then raise exception 'Login erforderlich'; end if;
 select * into p from public.profiles where id=uid for update;
 if not found then raise exception 'Profil nicht gefunden'; end if;
 if not exists(select 1 from public.kaufpunkte_initializations where user_id=uid) then
   update public.profiles set purchase_points=greatest(coalesce(purchase_points,0),greatest(coalesce(points,0),0)*2) where id=uid;
   insert into public.kaufpunkte_initializations(user_id) values(uid);
 end if;
 return jsonb_build_object('balance',(select purchase_points from public.profiles where id=uid),
 'market_free',(p.role::text='ADMIN' and p.account_status='ACTIVE' and public.ec_has_admin_permission('free_marketplace')),'normal_points',p.points,'nick_color',p.market_nickname_color,'nick_free',(p.account_status='ACTIVE' and (coalesce(p.is_primary_head_admin,false) or p.role::text in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN','SUPPORTER','MUNICIPALITY') or p.account_badge='BUSINESS')),'catalog',(select coalesce(jsonb_agg(to_jsonb(c) order by c.price), '[]'::jsonb) from public.kaufpunkte_catalog c where active),
 'owned',(select coalesce(jsonb_agg(k.sku),'[]'::jsonb) from public.kaufpunkte_purchases k where k.user_id=uid),
 'highlight_until',(select active_until from public.kaufpunkte_highlights where user_id=uid),
 'wishlist',(select coalesce(jsonb_agg(w.sku),'[]'::jsonb) from public.kaufpunkte_wishlist w where w.user_id=uid),
 'purchase_history',(select coalesce(jsonb_agg(jsonb_build_object('sku',k.sku,'price',k.spent,'date',k.created_at) order by k.created_at desc),'[]'::jsonb) from public.kaufpunkte_spend_history k where k.user_id=uid));
end $function$;
CREATE OR REPLACE FUNCTION public.ec_save_complete_admin_permissions(p_user_id uuid, p_rights jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_old jsonb;
begin
 if not public.ec_is_head_admin_user(auth.uid()) then raise exception 'Nur der Betreiber darf Rechte vergeben.'; end if;
 if jsonb_typeof(p_rights) is distinct from 'object' or exists(select 1 from jsonb_each(p_rights) e where not (e.key=any(array['manage_members','manage_points','manage_messages','manage_media','view_profile_visits','manage_news','manage_groups','manage_events','manage_marketplace','manage_friend_requests','manage_homepage','manage_reports','manage_community_photographers','view_personal_data','forum_moderator','account_review','award_points','deduct_points','manage_verifications','free_marketplace'])) or jsonb_typeof(e.value)<>'boolean') or not (p_rights ?& array['manage_members','manage_points','manage_messages','manage_media','view_profile_visits','manage_news','manage_groups','manage_events','manage_marketplace','manage_friend_requests','manage_homepage','manage_reports','manage_community_photographers','view_personal_data','forum_moderator','account_review','award_points','deduct_points','manage_verifications','free_marketplace']) then raise exception 'Ungültige Berechtigungsliste.'; end if;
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
 if (p_rights->>'forum_moderator')::boolean is distinct from (v_old->>'forum_moderator')::boolean then perform public.admin_set_forum_moderator(p_user_id,(p_rights->>'forum_moderator')::boolean); end if;
 if (p_rights->>'account_review')::boolean is distinct from (v_old->>'account_review')::boolean then perform public.ec_set_account_review_permission(p_user_id,(p_rights->>'account_review')::boolean); end if;
end $function$;
insert into public.user_permissions(user_id,award_points,deduct_points,manage_reports,manage_verifications,free_marketplace) select id,true,true,true,true,true from public.profiles where role::text='ADMIN' and not coalesce(is_primary_head_admin,false) on conflict(user_id) do update set award_points=true,deduct_points=true,manage_reports=true,manage_verifications=true,free_marketplace=true,updated_at=now();
revoke all on function public.ec_save_complete_admin_permissions(uuid,jsonb) from public,anon;
grant execute on function public.ec_save_complete_admin_permissions(uuid,jsonb) to authenticated;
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
   insert into public.user_permissions(user_id,award_points,deduct_points,manage_reports,manage_verifications,free_marketplace) values(new.id,new.role::text='ADMIN',new.role::text='ADMIN',new.role::text='ADMIN',new.role::text='ADMIN',new.role::text='ADMIN') on conflict(user_id) do nothing;
   delete from public.admin_permissions where admin_id=new.id;
   delete from private.ec_global_account_review_grants where user_id=new.id;
 end if;
 return new;
end;
$function$;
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
    public.ec_can_profile_admin_action(target_user,'manage_members','MEMBERS',false)
  ) then raise exception 'Keine ausdrücklich freigegebene Berechtigung für Verwarnungen.'; end if;
  if length(v_warning)<10 then raise exception 'Bitte eine Begründung mit mindestens 10 Zeichen angeben.'; end if;

  insert into public.messages(sender_id,receiver_id,content,is_read,created_at)
  values(auth.uid(),target_user,'⚠️ Offizielle Verwarnung durch die Community-Moderation:'||E'\n\n'||v_warning,false,now());
  perform public.ec_audit_insert('VERWARNUNG_ERTEILT','profil',target_user,target_user,v_warning,jsonb_build_object('art','offizielle Verwarnung'));
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_resolve_user_report(report_id uuid, resolution text, admin_note text, penalty_points integer DEFAULT 0)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.user_reports%rowtype;
  new_points integer;
begin

  if not public.has_permission('manage_reports') then
    raise exception
      'Keine Berechtigung zur Meldungsverwaltung.';
  end if;


  if resolution not in (
    'CONFIRMED',
    'UNFOUNDED'
  ) then
    raise exception
      'Ungültige Entscheidung.';
  end if;


  if length(trim(coalesce(admin_note, ''))) < 3 then
    raise exception
      'Bitte eine begründete Entscheidung eingeben.';
  end if;


  select *
  into r
  from public.user_reports
  where id = report_id
  for update;


  if not found then
    raise exception
      'Meldung wurde nicht gefunden.';
  end if;


  if not public.ec_is_head_admin() and not public.ec_can_profile_admin_action(r.reported_user_id,'manage_reports',null,false) then raise exception 'Keine Berechtigung für dieses gemeldete Profil.'; end if;
  if resolution = 'UNFOUNDED' and penalty_points > 0 and not public.ec_is_head_admin() and not (public.ec_can_profile_admin_action(r.reporter_id,'deduct_points',null,false) or public.ec_can_profile_admin_action(r.reporter_id,'manage_points',null,false)) then raise exception 'Punktabzug nicht ausdrücklich freigegeben.'; end if;
  if r.status <> 'PENDING' then
    raise exception
      'Diese Meldung wurde bereits bearbeitet.';
  end if;


  -- -------------------------------------------------------
  -- Entscheidung speichern
  -- -------------------------------------------------------

  update public.user_reports
  set
    status = resolution,
    admin_id = auth.uid(),
    admin_note = trim(admin_note),
    penalty_points =
      case
        when resolution = 'UNFOUNDED'
        then greatest(0, penalty_points)
        else 0
      end,
    resolved_at = now()
  where id = report_id;


  -- -------------------------------------------------------
  -- UNBEGRÜNDETE MELDUNG
  -- Punkte für den MELDENDEN abziehen
  -- -------------------------------------------------------

  if resolution = 'UNFOUNDED'
     and penalty_points > 0 then

    update public.profiles
    set community_points =
      coalesce(community_points, 0)
      - penalty_points,
      updated_at = now()
    where id = r.reporter_id
    returning community_points
    into new_points;


    insert into public.point_history (
      user_id,
      changed_by,
      delta,
      reason,
      created_at
    )
    values (
      r.reporter_id,
      auth.uid(),
      -penalty_points,
      'Unbegründete Nutzer-Meldung: '
      || trim(admin_note),
      now()
    );


    insert into public.messages (
      sender_id,
      receiver_id,
      message_type,
      title,
      content,
      points_delta,
      is_read,
      created_at
    )
    values (
      auth.uid(),
      r.reporter_id,
      'REPORT',
      'Unbegründete Meldung',
      'Deine Meldung wurde als unbegründet eingestuft.'
      || E'\n\n'
      || penalty_points
      || ' Punkte wurden abgezogen.'
      || E'\n\nBegründung der Administration: '
      || trim(admin_note),
      -penalty_points,
      false,
      now()
    );


    -- Bei -10 automatisch sperren
    if new_points <= -10 then

      update public.profiles
      set
        is_suspended = true,
        account_status = 'SUSPENDED',
        suspension_reason =
          'Automatische Sperre wegen '
          || 'unbegründeter Nutzer-Meldung.',
        updated_at = now()
      where id = r.reporter_id;

    end if;

  else

    -- -----------------------------------------------------
    -- normale Bearbeitungsnachricht
    -- -----------------------------------------------------

    insert into public.messages (
      sender_id,
      receiver_id,
      message_type,
      title,
      content,
      is_read,
      created_at
    )
    values (
      auth.uid(),
      r.reporter_id,
      'REPORT',
      'Meldung bearbeitet',
      'Deine Nutzer-Meldung wurde bearbeitet.'
      || E'\n\nEntscheidung: '
      || resolution
      || E'\n\n'
      || trim(admin_note),
      false,
      now()
    );

  end if;

end;
$function$;