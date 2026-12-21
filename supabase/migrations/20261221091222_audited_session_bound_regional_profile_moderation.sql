
-- Explicit regional profile moderation, scoped to the authenticated session.
-- No previously implicit MEMBERS grant becomes a cross-region grant.
CREATE TABLE private.ec_region_profile_grants (
  user_id uuid NOT NULL, region_id uuid NOT NULL, permissions text[] NOT NULL DEFAULT '{}',
  granted_by uuid NOT NULL REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,region_id),
  FOREIGN KEY(user_id,region_id) REFERENCES public.regional_admin_assignments(user_id,region_id) ON DELETE CASCADE,
  CHECK (permissions <@ ARRAY['warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history','manage_verifications','manage_reports']::text[] AND array_position(permissions,NULL) IS NULL)
);
CREATE TABLE private.ec_region_profile_sessions (
  session_id uuid PRIMARY KEY REFERENCES auth.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  region_id uuid REFERENCES public.regions(id) ON DELETE SET NULL
);
CREATE TABLE private.ec_region_profile_action_guard (
  transaction_id bigint PRIMARY KEY, actor_id uuid NOT NULL, target_id uuid NOT NULL, permission text NOT NULL
);
ALTER TABLE private.ec_region_profile_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.ec_region_profile_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.ec_region_profile_action_guard ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.ec_region_profile_grants,private.ec_region_profile_sessions,private.ec_region_profile_action_guard FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.ec_clear_region_profile_grants() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$ BEGIN
  IF NOT NEW.active THEN DELETE FROM private.ec_region_profile_grants WHERE user_id=NEW.user_id AND region_id=NEW.region_id; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.ec_clear_region_profile_grants() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ec_clear_region_profile_grants AFTER UPDATE OF active ON public.regional_admin_assignments
FOR EACH ROW WHEN (OLD.active IS DISTINCT FROM NEW.active) EXECUTE FUNCTION private.ec_clear_region_profile_grants();

-- Register the community once per server-authenticated session. A different
-- selection invalidates moderation until a new login. No user metadata is trusted.
CREATE FUNCTION public.ec_bind_regional_profile_session(p_region_slug text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_session uuid; v_region uuid; v_bound uuid;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_actor AND account_status='ACTIVE') THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  v_session := nullif(auth.jwt()->>'session_id','')::uuid;
  IF v_session IS NULL OR NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=v_session AND user_id=v_actor) THEN RAISE EXCEPTION 'Keine gültige Anmeldung.'; END IF;
  IF p_region_slug IS NULL OR p_region_slug='global' THEN v_region:=NULL;
  ELSE
    SELECT id INTO v_region FROM public.regions WHERE slug=p_region_slug AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ungültige Community.'; END IF;
  END IF;
  INSERT INTO private.ec_region_profile_sessions(session_id,user_id,region_id) VALUES(v_session,v_actor,v_region)
  ON CONFLICT(session_id) DO UPDATE SET region_id=CASE WHEN ec_region_profile_sessions.region_id IS NOT DISTINCT FROM excluded.region_id THEN ec_region_profile_sessions.region_id ELSE NULL END
    WHERE ec_region_profile_sessions.user_id=v_actor
  RETURNING region_id INTO v_bound;
  RETURN v_bound;
END $$;

-- Only the operator can grant/revoke an allowlisted permission for an active assignment.
-- NULL permissions means read only; an empty array is an explicit revocation.
CREATE FUNCTION public.ec_manage_regional_profile_rights(p_target uuid,p_region uuid,p_permissions text[] DEFAULT NULL) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_rights text[]; v_old text[];
BEGIN
  IF NOT public.ec_is_head_admin_user(auth.uid()) THEN RAISE EXCEPTION 'Nur der Betreiber darf Profilrechte vergeben.'; END IF;
  IF NOT public.ec_is_regional_admin(p_region,p_target) THEN RAISE EXCEPTION 'Keine aktive Regionaladmin-Zuweisung.'; END IF;
  SELECT permissions INTO v_old FROM private.ec_region_profile_grants WHERE user_id=p_target AND region_id=p_region;
  IF p_permissions IS NULL THEN RETURN coalesce(v_old,'{}'); END IF;
  IF NOT (p_permissions <@ ARRAY['warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history','manage_verifications','manage_reports']::text[]) OR array_position(p_permissions,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Ungültige Profilrechte.'; END IF;
  SELECT coalesce(array_agg(DISTINCT p ORDER BY p),'{}') INTO v_rights FROM unnest(p_permissions) p;
  INSERT INTO private.ec_region_profile_grants(user_id,region_id,permissions,granted_by) VALUES(p_target,p_region,v_rights,auth.uid())
  ON CONFLICT(user_id,region_id) DO UPDATE SET permissions=excluded.permissions,granted_by=excluded.granted_by,updated_at=now();
  INSERT INTO public.admin_log(actor_id,action,target_id,details) VALUES(auth.uid(),'REGIONAL_PROFILE_RIGHTS',p_target,
    jsonb_build_object('action_name','Regionale Profilrechte geändert','region_id',p_region,'previous',coalesce(v_old,'{}'),'permissions',v_rights,'actor_role','HEAD_ADMIN'));
  RETURN v_rights;
END $$;

CREATE FUNCTION private.ec_region_profile_context(p_target uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_session uuid; v_region uuid; v_target_region uuid; v_source_name text; v_target_name text; v_rights text[];
BEGIN
  IF v_actor IS NULL OR p_target IS NULL OR v_actor=p_target THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_actor AND account_status='ACTIVE' AND upper(role::text) NOT IN ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN') AND NOT coalesce(is_primary_head_admin,false)) THEN RETURN NULL; END IF;
  v_session:=nullif(auth.jwt()->>'session_id','')::uuid;
  SELECT s.region_id INTO v_region FROM private.ec_region_profile_sessions s JOIN auth.sessions a ON a.id=s.session_id AND a.user_id=v_actor WHERE s.session_id=v_session AND s.user_id=v_actor;
  IF NOT public.ec_is_regional_admin(v_region,v_actor) THEN RETURN NULL; END IF;
  SELECT home_region_id INTO v_target_region FROM public.profiles WHERE id=p_target AND upper(role::text) NOT IN ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN') AND NOT coalesce(is_primary_head_admin,false);
  IF v_target_region IS NULL OR EXISTS(SELECT 1 FROM public.regional_admin_assignments WHERE user_id=p_target AND active) THEN RETURN NULL; END IF;
  SELECT name INTO v_source_name FROM public.regions WHERE id=v_region AND is_active;
  SELECT name INTO v_target_name FROM public.regions WHERE id=v_target_region;
  SELECT permissions INTO v_rights FROM private.ec_region_profile_grants WHERE user_id=v_actor AND region_id=v_region;
  IF v_source_name IS NULL OR v_target_name IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('region_id',v_region,'region_name',v_source_name,'target_region_id',v_target_region,'target_region_name',v_target_name,'cross_region',v_region<>v_target_region,'permissions',coalesce(v_rights,'{}'));
END $$;
REVOKE ALL ON FUNCTION private.ec_region_profile_context(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.ec_regional_profile_context(p_target uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT private.ec_region_profile_context(p_target) $$;

-- Existing global permissions are preserved. Regional moderation is callable
-- only within the audited transaction, never by directly calling a legacy RPC.
CREATE OR REPLACE FUNCTION public.ec_can_profile_admin_action(p_target_user uuid,p_permission text DEFAULT NULL,p_regional_permission text DEFAULT NULL,p_allow_forum_moderator boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor public.profiles%rowtype; v_target public.profiles%rowtype;
BEGIN
  IF auth.uid() IS NULL OR p_target_user IS NULL OR p_target_user=auth.uid() THEN RETURN false; END IF;
  SELECT * INTO v_actor FROM public.profiles WHERE id=auth.uid() AND account_status='ACTIVE';
  SELECT * INTO v_target FROM public.profiles WHERE id=p_target_user;
  IF v_actor.id IS NULL OR v_target.id IS NULL OR coalesce(v_target.is_primary_head_admin,false) THEN RETURN false; END IF;
  IF public.ec_is_head_admin() THEN RETURN true; END IF;
  IF upper(v_target.role::text) IN ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN') OR EXISTS(SELECT 1 FROM public.regional_admin_assignments WHERE user_id=p_target_user AND active) THEN RETURN false; END IF;
  IF p_permission IS NOT NULL AND public.ec_has_admin_permission(p_permission) THEN RETURN true; END IF;
  IF EXISTS(SELECT 1 FROM public.regional_admin_assignments WHERE user_id=auth.uid() AND active) THEN
    RETURN EXISTS(SELECT 1 FROM private.ec_region_profile_action_guard g WHERE g.transaction_id=txid_current() AND g.actor_id=auth.uid() AND g.target_id=p_target_user AND g.permission=lower(coalesce(p_permission,'')));
  END IF;
  RETURN p_allow_forum_moderator AND coalesce(v_actor.forum_moderator,false);
END $$;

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
  else
    v_allowed := public.ec_can_profile_admin_action(p_user_id,'view_point_history',null,false);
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
$function$
;

-- Every explicitly granted action is dispatched with a fixed server-side
-- permission and fixed target. Audit and notification commit atomically.
CREATE FUNCTION public.ec_run_regional_profile_action(p_target uuid,p_action text,p_reason text,p_args jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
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
    IF NOT FOUND THEN RAISE EXCEPTION 'Betreiber-Benachrichtigung nicht möglich; Aktion wurde zurückgenommen.'; END IF;
  END IF;
  RETURN v_out;
END $$;

REVOKE ALL ON FUNCTION public.ec_bind_regional_profile_session(text),public.ec_manage_regional_profile_rights(uuid,uuid,text[]),public.ec_regional_profile_context(uuid),public.ec_run_regional_profile_action(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ec_bind_regional_profile_session(text),public.ec_manage_regional_profile_rights(uuid,uuid,text[]),public.ec_regional_profile_context(uuid),public.ec_run_regional_profile_action(uuid,text,text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
