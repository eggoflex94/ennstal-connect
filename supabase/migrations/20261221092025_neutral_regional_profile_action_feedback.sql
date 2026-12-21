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
  v_details:=jsonb_build_object('action_name',v_label,'reason',v_reason,'actor_role','REGIONAL_ADMIN','permission',v_permission,'admin_region_id',v_region,'admin_region',v_ctx->>'region_name','target_region_id',v_ctx->>'target_region_id','target_region',v_ctx->>'target_region_name','cross_region',v_ctx->'cross_region');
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
NOTIFY pgrst, 'reload schema';
