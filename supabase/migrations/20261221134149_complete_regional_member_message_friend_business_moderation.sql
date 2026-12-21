-- Delegable actions for direct-message moderation (not inspection of private messages).
CREATE OR REPLACE FUNCTION public.head_admin_get_direct_message_policy(p_target_user uuid)
 RETURNS TABLE(disabled boolean, auto_reply text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet.';
  end if;

  select upper(role::text) into v_role
  from public.profiles
  where id = auth.uid();

  if not public.ec_is_head_admin_user(auth.uid()) and not public.ec_can_profile_admin_action(p_target_user,'manage_messages',null,false) then
    raise exception 'Keine Freigabe zur Nachrichtenverwaltung.';
  end if;

  return query
  select coalesce(p.direct_messages_disabled, false), p.direct_message_auto_reply
  from public.profiles p
  where p.id = p_target_user;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.head_admin_set_direct_message_policy(p_target_user uuid, p_disabled boolean, p_auto_reply text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_reply text := nullif(btrim(coalesce(p_auto_reply, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet.';
  end if;

  select upper(role::text) into v_role
  from public.profiles
  where id = auth.uid();

  if not public.ec_is_head_admin_user(auth.uid()) and not public.ec_can_profile_admin_action(p_target_user,'manage_messages',null,false) then
    raise exception 'Keine Freigabe zur Nachrichtenverwaltung.';
  end if;

  if not exists (select 1 from public.profiles where id = p_target_user) then
    raise exception 'Konto nicht gefunden.';
  end if;

  if p_disabled is null or (p_disabled and (coalesce(length(v_reply), 0) < 10 or length(v_reply)>500)) then
    raise exception 'Bitte eine automatische Antwort mit 10 bis 500 Zeichen angeben.';
  end if;

  update public.profiles
  set direct_messages_disabled = p_disabled,
      direct_message_auto_reply = case
        when p_disabled then v_reply
        else direct_message_auto_reply
      end,
      updated_at = now()
  where id = p_target_user;

  perform public.ec_audit_insert(
    case when p_disabled then 'DIREKTNACHRICHTEN_GESPERRT' else 'DIREKTNACHRICHTEN_FREIGEGEBEN' end,
    'profil',
    p_target_user,
    p_target_user,
    case when p_disabled then 'Direktnachrichten deaktiviert; automatische Antwort aktiviert.' else 'Direktnachrichten wieder aktiviert.' end,
    jsonb_build_object('disabled', p_disabled)
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.ec_admin_cancel_pending_friend_requests(p_target uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_count integer; v_reason text:=btrim(coalesce(p_reason,''));
BEGIN
 IF auth.uid() IS NULL OR NOT public.ec_can_profile_admin_action(p_target,'manage_friend_requests',null,false) THEN RAISE EXCEPTION 'Keine Freigabe für diese Freundschaftsanfragen.'; END IF;
 IF length(v_reason) NOT BETWEEN 10 AND 500 THEN RAISE EXCEPTION 'Bitte Begründung mit 10 bis 500 Zeichen angeben.'; END IF;
 DELETE FROM public.friendships WHERE requester_id=p_target AND status='PENDING';
 GET DIAGNOSTICS v_count=ROW_COUNT;
 INSERT INTO public.admin_log(actor_id,action,target_id,details) VALUES(auth.uid(),'ADMIN_PENDING_FRIEND_REQUESTS_CANCELLED',p_target,jsonb_build_object('count',v_count,'reason',v_reason));
 IF v_count>0 THEN INSERT INTO public.notifications(user_id,title,body,type) VALUES(p_target,'Offene Freundschaftsanfragen zurückgezogen',format('%s offene ausgehende Anfragen wurden moderiert. Grund: %s',v_count,v_reason),'ADMIN_MODERATION'); END IF;
 RETURN jsonb_build_object('count',v_count);
END $$;
REVOKE ALL ON FUNCTION public.ec_admin_cancel_pending_friend_requests(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ec_admin_cancel_pending_friend_requests(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.ec_run_regional_profile_action(p_target uuid, p_action text, p_reason text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid(); v_ctx jsonb; v_permission text; v_label text; v_out jsonb:='null'::jsonb;
  v_reason text:=btrim(coalesce(p_reason,'')); v_actor_name text; v_target_name text; v_details jsonb;
  v_session uuid; v_region uuid; v_report uuid;
BEGIN
  IF v_actor IS NULL OR p_target IS NULL OR p_target=v_actor OR length(v_reason)<10 OR length(v_reason)>1000 OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Aktive Anmeldung, Ziel und nachvollziehbare Begründung erforderlich.'; END IF;
  v_session:=nullif(auth.jwt()->>'session_id','')::uuid;
  SELECT region_id INTO v_region FROM private.ec_region_profile_sessions WHERE session_id=v_session AND user_id=v_actor FOR UPDATE;
  IF v_region IS NULL THEN RAISE EXCEPTION 'Bitte in deiner zugewiesenen Adminregion anmelden.'; END IF;
  -- Serialize grants, revocations and target changes with the actual operation.
  PERFORM 1 FROM public.regional_admin_assignments WHERE user_id=v_actor AND region_id=v_region AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Keine aktive Admin-Zuweisung für diese Community.'; END IF;
  PERFORM 1 FROM private.ec_region_profile_grants WHERE user_id=v_actor AND region_id=v_region FOR SHARE;
  PERFORM 1 FROM public.profiles WHERE id IN (v_actor,p_target) ORDER BY id FOR UPDATE;
  v_ctx:=private.ec_region_profile_context(p_target);
  IF v_ctx IS NULL THEN RAISE EXCEPTION 'Dieses Profil darf nicht regional administriert werden.'; END IF;
  CASE p_action
    WHEN 'warn' THEN v_permission:='warn_members'; v_label:='Verwarnung erteilt';
    WHEN 'suspend' THEN v_permission:='suspend_accounts'; v_label:='Konto gesperrt';
    WHEN 'restore' THEN v_permission:='restore_accounts'; v_label:='Konto freigeschaltet';
    WHEN 'identity' THEN v_permission:='edit_member_identity'; v_label:='Mitgliedsdaten geändert';
    WHEN 'request_verification' THEN v_permission:='request_verification'; v_label:='Verifizierung angefordert';
    WHEN 'request_photo' THEN v_permission:='request_profile_photo'; v_label:='Profilfoto angefordert';
    WHEN 'forum_lock' THEN v_permission:='lock_forum'; v_label:='Forum-Funktionsstatus geändert';
    WHEN 'message_lock' THEN v_permission:='lock_messages'; v_label:='Nachrichten-Funktionsstatus geändert';
    WHEN 'friend_lock' THEN v_permission:='lock_friend_requests'; v_label:='Freundschaftsanfragen-Funktionsstatus geändert';
    WHEN 'award_points' THEN v_permission:=CASE WHEN v_ctx->'permissions' ? 'award_points' THEN 'award_points' ELSE 'manage_points' END; v_label:='Community-Punkte vergeben';
    WHEN 'deduct_points' THEN v_permission:=CASE WHEN v_ctx->'permissions' ? 'deduct_points' THEN 'deduct_points' ELSE 'manage_points' END; v_label:='Community-Punkte abgezogen';
    WHEN 'message_policy' THEN v_permission:='manage_messages'; v_label:='Direktnachrichten-Empfang verwaltet';
    WHEN 'cancel_friend_requests' THEN v_permission:='manage_friend_requests'; v_label:='Offene ausgehende Freundschaftsanfragen zurückgezogen';
    WHEN 'remove_media' THEN v_permission:='manage_media'; v_label:='Profilmedium entfernt';
    WHEN 'personal_data' THEN v_permission:='view_personal_data'; v_label:='Persönliche Profildaten eingesehen';
    WHEN 'photographer' THEN v_permission:='manage_community_photographers'; v_label:='Regionale Fotografenfreigabe geändert';
    WHEN 'point_history' THEN v_permission:='view_point_history'; v_label:='Community-Punkteverlauf eingesehen';
    WHEN 'verify' THEN v_permission:='manage_verifications'; v_label:='Profil-Verifizierung geändert';
    WHEN 'reports' THEN v_permission:='manage_reports'; v_label:='Profilmeldungen eingesehen';
    WHEN 'resolve_report' THEN v_permission:='manage_reports'; v_label:='Profilmeldung bearbeitet';
    ELSE RAISE EXCEPTION 'Diese Aktion ist kein freigebbares regionales Profilrecht.';
  END CASE;
  IF NOT (v_ctx->'permissions' ? v_permission) THEN RAISE EXCEPTION 'Dieses Profilrecht wurde für deine Adminregion nicht ausdrücklich freigegeben.'; END IF;
  INSERT INTO private.ec_region_profile_action_guard VALUES(txid_current(),v_actor,p_target,v_permission);
  CASE p_action
    WHEN 'warn' THEN PERFORM public.admin_warn_user(p_target,v_reason);
    WHEN 'suspend' THEN PERFORM public.admin_set_account_status(p_target,'SUSPENDED',v_reason);
    WHEN 'restore' THEN PERFORM public.admin_set_account_status(p_target,'ACTIVE',v_reason);
    WHEN 'identity' THEN v_out:=public.admin_update_member_identity(p_target,p_args->>'nickname',p_args->>'first_name',p_args->>'last_name',(p_args->>'birth_date')::date,p_args->>'gender',v_reason);
    WHEN 'request_verification' THEN PERFORM public.admin_require_profile_verification(p_target,v_reason,(p_args->>'days')::integer);
    WHEN 'request_photo' THEN PERFORM public.admin_request_profile_photo(p_target);
    WHEN 'forum_lock','message_lock','friend_lock' THEN
      IF jsonb_typeof(p_args->'locked') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ungültiger Funktionsstatus.'; END IF;
      v_label:=v_label||CASE WHEN (p_args->>'locked')::boolean THEN ' (gesperrt)' ELSE ' (freigegeben)' END;
      PERFORM public.admin_set_feature_lock(p_target,CASE p_action WHEN 'forum_lock' THEN 'FORUM_POSTING' WHEN 'message_lock' THEN 'MESSAGING' ELSE 'FRIEND_REQUESTS' END,(p_args->>'locked')::boolean,v_reason);
    WHEN 'award_points','deduct_points' THEN
      IF jsonb_typeof(p_args->'amount') IS DISTINCT FROM 'number' OR NOT ((p_args->>'amount')::integer BETWEEN 1 AND 100) OR length(v_reason)>500 THEN RAISE EXCEPTION 'Bitte 1 bis 100 Punkte und eine Begründung bis 500 Zeichen angeben.'; END IF;
      v_out:=public.award_member_points(p_target,CASE WHEN p_action='award_points' THEN (p_args->>'amount')::integer ELSE -(p_args->>'amount')::integer END,v_reason,'ADMIN_ADJUSTMENT',true);
    WHEN 'message_policy' THEN
      IF jsonb_typeof(p_args->'disabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ungültiger Nachrichtenstatus.'; END IF;
      PERFORM public.head_admin_set_direct_message_policy(p_target,(p_args->>'disabled')::boolean,p_args->>'auto_reply');
    WHEN 'cancel_friend_requests' THEN v_out:=public.ec_admin_cancel_pending_friend_requests(p_target,v_reason);
    WHEN 'remove_media' THEN
      CASE p_args->>'field'
        WHEN 'avatar_url' THEN UPDATE public.profiles SET avatar_url=NULL WHERE id=p_target;
        WHEN 'profile_background' THEN UPDATE public.profiles SET profile_background='#1b1f26' WHERE id=p_target;
        WHEN 'bio_image_url' THEN UPDATE public.profiles SET bio_image_url=NULL WHERE id=p_target;
        ELSE RAISE EXCEPTION 'Ungültiges Profilmedium.';
      END CASE;
      v_label:=v_label||' ('||(p_args->>'field')||')';
    WHEN 'personal_data' THEN
      SELECT jsonb_build_object('nickname',nickname,'first_name',first_name,'last_name',last_name,'birth_date',birth_date,'gender',gender) INTO v_out FROM public.profiles WHERE id=p_target;
    WHEN 'photographer' THEN
      IF jsonb_typeof(p_args->'enabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ungültige Fotografenfreigabe.'; END IF;
      PERFORM public.set_community_photographer_assignment(p_target,'REGIONAL',v_region,(p_args->>'enabled')::boolean);
    WHEN 'point_history' THEN v_out:=public.profile_point_feed(p_target);
    WHEN 'verify' THEN
      IF jsonb_typeof(p_args->'verified') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ungültiger Verifizierungsstatus.'; END IF;
      v_label:=CASE WHEN (p_args->>'verified')::boolean THEN 'Profil verifiziert' ELSE 'Verifizierung entfernt' END;
      PERFORM public.admin_set_profile_verification(p_target,(p_args->>'verified')::boolean);
    WHEN 'reports' THEN SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]') INTO v_out FROM public.admin_profile_reports(p_target) r;
    WHEN 'resolve_report' THEN
      v_report:=(p_args->>'report_id')::uuid;
      IF NOT EXISTS(SELECT 1 FROM public.user_reports WHERE id=v_report AND reported_user_id=p_target AND status='PENDING' FOR UPDATE) THEN RAISE EXCEPTION 'Keine offene Meldung zu diesem Profil.'; END IF;
      PERFORM public.admin_resolve_report(v_report,p_args->>'status',v_reason);
  END CASE;
  DELETE FROM private.ec_region_profile_action_guard WHERE transaction_id=txid_current();
  SELECT coalesce(nickname,'Mitglied') INTO v_actor_name FROM public.profiles WHERE id=v_actor;
  SELECT coalesce(nickname,'Mitglied') INTO v_target_name FROM public.profiles WHERE id=p_target;
  v_details:=jsonb_build_object('action_name',v_label,'reason',v_reason,'actor_role','REGIONAL_ADMIN','permission',v_permission,'admin_region_id',v_region,'admin_region',v_ctx->>'region_name','target_region_id',v_ctx->>'target_region_id','target_region',v_ctx->>'target_region_name','cross_region',v_ctx->'cross_region','action_args',CASE WHEN p_action IN ('award_points','deduct_points','remove_media','photographer') THEN p_args ELSE '{}'::jsonb END);
  INSERT INTO public.admin_log(actor_id,action,target_id,details) VALUES(v_actor,CASE WHEN (v_ctx->>'cross_region')::boolean THEN 'REGIONAL_PROFILE_CROSS_REGION' ELSE 'REGIONAL_PROFILE_ACTION' END,p_target,v_details);
  INSERT INTO public.admin_audit_events(actor_id,actor_role,action_key,object_type,object_id,target_user_id,reason,details) VALUES(v_actor,'REGIONAL_ADMIN','REGIONAL_PROFILE_ACTION','profil',p_target,p_target,v_reason,v_details);
  IF (v_ctx->>'cross_region')::boolean THEN
    INSERT INTO public.notifications(user_id,title,body,type)
    SELECT id,'Admin-Kontrolle: Regionsübergreifender Eingriff',
      format('%s (Regional Admin · %s) hat bei %s (%s) folgende Aktion ausgeführt: %s.%sBegründung: %s',v_actor_name,v_ctx->>'region_name',v_target_name,v_ctx->>'target_region_name',v_label,E'\n',v_reason),
      'HEAD_ADMIN_CONTROL'
    FROM public.profiles WHERE is_primary_head_admin IS TRUE AND role::text='HEAD_ADMIN' AND account_status='ACTIVE';
    IF NOT FOUND THEN RAISE EXCEPTION 'Die Aktion konnte nicht vollständig abgeschlossen werden und wurde zurückgenommen.'; END IF;
  END IF;
  RETURN v_out;
END $function$
;
CREATE OR REPLACE FUNCTION public.head_admin_set_regional_admin(p_target uuid, p_region uuid, p_active boolean DEFAULT true, p_permissions text[] DEFAULT '{}'::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_region text;
begin
  if not exists(
    select 1 from public.profiles
    where id=auth.uid()
      and role::text='HEAD_ADMIN'
      and is_primary_head_admin=true
      and account_status='ACTIVE'
  ) then raise exception 'Nur der Betreiber darf Regionaladmins verwalten.'; end if;
  if p_target is null or p_region is null then raise exception 'Mitglied und Region sind erforderlich.'; end if;
  if p_target=auth.uid() then raise exception 'Der Betreiber benötigt keine Regionaladmin-Zuweisung.'; end if;
  if exists(select 1 from public.profiles where id=p_target and coalesce(is_primary_head_admin,false)) then
    raise exception 'Der Betreiber kann keine Regionaladmin-Zuweisung erhalten.';
  end if;
  select name into v_region from public.regions where id=p_region and is_active=true;
  if v_region is null then raise exception 'Aktive Region nicht gefunden.'; end if;

  IF p_active AND NOT public.ec_account_released(p_target) THEN RAISE EXCEPTION 'Nur freigegebene Konten können Regionaladmin werden.'; END IF;
  IF p_active AND NOT coalesce(p_permissions,'{}'::text[]) <@ ARRAY['MEMBERS','NEWS','EVENTS','HOMEPAGE','MARKETPLACE','PROPERTIES','GROUPS','FORUM','BUSINESSES','ANNOUNCEMENTS']::text[] THEN RAISE EXCEPTION 'Ungültige Verwaltungsrechte.'; END IF;
  insert into public.regional_admin_assignments(user_id,region_id,granted_by,active,created_at,updated_at)
  values(p_target,p_region,auth.uid(),p_active,now(),now())
  on conflict(user_id,region_id) do update
    set granted_by=excluded.granted_by,active=excluded.active,updated_at=now();

  insert into public.regional_moderation_assignments(user_id,region_id,permissions,granted_by,active,created_at,updated_at)
  values(p_target,p_region,coalesce(p_permissions,'{}'::text[]),auth.uid(),p_active,now(),now())
  on conflict(user_id,region_id) do update
    set permissions=excluded.permissions,granted_by=excluded.granted_by,active=excluded.active,updated_at=now();
  IF NOT p_active THEN DELETE FROM private.ec_region_profile_grants WHERE user_id=p_target AND region_id=p_region; END IF;

  if p_active then
    update public.profiles
    set role=case when role::text='MEMBER' then 'SUPPORTER'::public.user_role else role end
    where id=p_target;
  end if;

  insert into public.messages(sender_id,receiver_id,content,is_read,created_at,message_type)
  values(
    auth.uid(),p_target,
    case when p_active
      then 'Du bist jetzt Regional Admin für '||v_region||'. Deine regionalen Adminrechte gelten, wenn du in einer dir zugewiesenen Adminregion angemeldet bist. In der Mitgliederliste wirst du dort als Regional Admin angezeigt und außerhalb deiner Adminregionen als Community Plus. Im Profil bleibt deine Regionaladmin-Zuweisung sichtbar.'
      else 'Deine Regional-Admin-Zuweisung für '||v_region||' wurde beendet.'
    end,
    false,now(),'ROLE'
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.ec_regional_admin_member_directory()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE r uuid:=private.ec_active_regional_admin_region();
BEGIN
 IF r IS NULL OR NOT (public.ec_has_regional_permission(r,'MEMBERS') OR private.ec_has_active_regional_profile_right('restore_accounts')) THEN RAISE EXCEPTION 'Keine regionale Mitgliederverwaltung freigegeben.'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'avatar_url',p.avatar_url,'role',p.role,'account_status',p.account_status,'home_region_id',p.home_region_id,'region_short_name',re.short_name,'account_badge',p.account_badge,'is_test_account',false,'is_primary_head_admin',false) ORDER BY lower(p.nickname)) FROM public.profiles p JOIN public.regions re ON re.id=p.home_region_id JOIN public.account_approvals a ON a.user_id=p.id WHERE p.home_region_id=r AND a.status IN ('APPROVED','LEGACY_ACTIVE') AND NOT coalesce(p.is_test_account,false) AND NOT coalesce(p.is_primary_head_admin,false) AND (p.account_status='ACTIVE' OR private.ec_has_active_regional_profile_right('restore_accounts'))),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.ec_regional_admin_member_directory() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ec_regional_admin_member_directory() TO authenticated;

CREATE OR REPLACE FUNCTION public.ec_regional_business_listings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE r uuid:=private.ec_active_regional_admin_region();
BEGIN
 IF r IS NULL OR NOT public.ec_has_regional_permission(r,'BUSINESSES') THEN RAISE EXCEPTION 'Keine regionale Unternehmensverwaltung freigegeben.'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'listing_type',b.listing_type,'is_active',b.is_active,'company',coalesce(p.company_name,p.nickname)) ORDER BY b.created_at DESC) FROM public.business_listings b JOIN public.profiles p ON p.id=b.owner_id WHERE b.region_id=r AND NOT public.ec_is_protected_admin_target(p.id)),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.ec_regional_moderate_business_listing(p_id uuid,p_active boolean,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE r uuid:=private.ec_active_regional_admin_region(); b public.business_listings%rowtype; v_reason text:=btrim(coalesce(p_reason,''));
BEGIN
 IF r IS NULL OR NOT public.ec_has_regional_permission(r,'BUSINESSES') OR p_active IS NULL THEN RAISE EXCEPTION 'Keine regionale Unternehmensverwaltung freigegeben.'; END IF;
 IF length(v_reason) NOT BETWEEN 10 AND 500 THEN RAISE EXCEPTION 'Bitte Begründung mit 10 bis 500 Zeichen angeben.'; END IF;
 SELECT * INTO b FROM public.business_listings WHERE id=p_id AND region_id=r FOR UPDATE;
 IF NOT FOUND OR public.ec_is_protected_admin_target(b.owner_id) THEN RAISE EXCEPTION 'Dieses Inserat kann nicht moderiert werden.'; END IF;
 UPDATE public.business_listings SET is_active=p_active,updated_at=now() WHERE id=b.id;
 INSERT INTO public.admin_audit_events(actor_id,actor_role,action_key,object_type,object_id,target_user_id,reason,details) VALUES(auth.uid(),'REGIONAL_ADMIN','REGIONAL_BUSINESS_LISTING','business_listing',b.id,b.owner_id,v_reason,jsonb_build_object('region_id',r,'before',b.is_active,'after',p_active));
 INSERT INTO public.admin_log(actor_id,action,target_id,details) VALUES(auth.uid(),'REGIONAL_BUSINESS_LISTING',b.owner_id,jsonb_build_object('region_id',r,'listing_id',b.id,'reason',v_reason,'before',b.is_active,'after',p_active));
 INSERT INTO public.notifications(user_id,title,body,type) VALUES(b.owner_id,CASE WHEN p_active THEN 'Unternehmenseintrag freigegeben' ELSE 'Unternehmenseintrag ausgeblendet' END,v_reason,'ADMIN_MODERATION');
END $$;
REVOKE ALL ON FUNCTION public.ec_regional_business_listings(),public.ec_regional_moderate_business_listing(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ec_regional_business_listings(),public.ec_regional_moderate_business_listing(uuid,boolean,text) TO authenticated;
