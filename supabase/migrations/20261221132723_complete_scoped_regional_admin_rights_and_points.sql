-- Scope delegable rights to the authenticated community, preserve explicitly granted rights.
ALTER TABLE private.ec_region_profile_grants DROP CONSTRAINT ec_region_profile_grants_permissions_check;
ALTER TABLE private.ec_region_profile_grants ADD CONSTRAINT ec_region_profile_grants_permissions_check CHECK (permissions <@ ARRAY['warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history','manage_verifications','manage_reports','manage_points','award_points','deduct_points','manage_media','view_personal_data','manage_community_photographers','view_profile_visits','free_marketplace','account_review','manage_messages','manage_friend_requests']::text[] AND array_position(permissions,NULL) IS NULL);
CREATE OR REPLACE FUNCTION public.ec_manage_regional_profile_rights(p_target uuid, p_region uuid, p_permissions text[] DEFAULT NULL::text[])
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_rights text[]; v_old text[];
BEGIN
  IF NOT public.ec_is_head_admin_user(auth.uid()) THEN RAISE EXCEPTION 'Nur der Betreiber darf Profilrechte vergeben.'; END IF;
  IF NOT public.ec_is_regional_admin(p_region,p_target) THEN RAISE EXCEPTION 'Keine aktive Regionaladmin-Zuweisung.'; END IF;
  SELECT permissions INTO v_old FROM private.ec_region_profile_grants WHERE user_id=p_target AND region_id=p_region;
  IF p_permissions IS NULL THEN RETURN coalesce(v_old,'{}'); END IF;
  IF NOT (p_permissions <@ ARRAY['warn_members','suspend_accounts','restore_accounts','edit_member_identity','request_verification','request_profile_photo','lock_forum','lock_messages','lock_friend_requests','view_point_history','manage_verifications','manage_reports','manage_points','award_points','deduct_points','manage_media','view_personal_data','manage_community_photographers','view_profile_visits','free_marketplace','account_review','manage_messages','manage_friend_requests']::text[]) OR array_position(p_permissions,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Ungültige Profilrechte.'; END IF;
  SELECT coalesce(array_agg(DISTINCT p ORDER BY p),'{}') INTO v_rights FROM unnest(p_permissions) p;
  INSERT INTO private.ec_region_profile_grants(user_id,region_id,permissions,granted_by) VALUES(p_target,p_region,v_rights,auth.uid())
  ON CONFLICT(user_id,region_id) DO UPDATE SET permissions=excluded.permissions,granted_by=excluded.granted_by,updated_at=now();
  INSERT INTO public.admin_log(actor_id,action,target_id,details) VALUES(auth.uid(),'REGIONAL_PROFILE_RIGHTS',p_target,
    jsonb_build_object('action_name','Regionale Profilrechte geändert','region_id',p_region,'previous',coalesce(v_old,'{}'),'permissions',v_rights,'actor_role','HEAD_ADMIN'));
  RETURN v_rights;
END $function$
;

CREATE OR REPLACE FUNCTION private.ec_active_regional_admin_region()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT s.region_id FROM private.ec_region_profile_sessions s JOIN auth.sessions a ON a.id=s.session_id AND a.user_id=s.user_id WHERE s.user_id=auth.uid() AND s.session_id=nullif(auth.jwt()->>'session_id','')::uuid AND public.ec_is_regional_admin(s.region_id,s.user_id) $$;
REVOKE ALL ON FUNCTION private.ec_active_regional_admin_region() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.ec_has_active_regional_profile_right(p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT EXISTS(SELECT 1 FROM private.ec_region_profile_grants g WHERE g.user_id=auth.uid() AND g.region_id=private.ec_active_regional_admin_region() AND p_permission=ANY(g.permissions)) $$;
REVOKE ALL ON FUNCTION private.ec_has_active_regional_profile_right(text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ec_manage_regional_admin_rights(p_target uuid,p_region uuid,p_profile_rights text[] DEFAULT NULL,p_content_rights text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_profile text[]; v_content text[]; v_previous text[];
BEGIN
 IF NOT public.ec_is_head_admin_user(auth.uid()) THEN RAISE EXCEPTION 'Nur der Betreiber darf Rechte vergeben.'; END IF;
 IF NOT public.ec_is_regional_admin(p_region,p_target) THEN RAISE EXCEPTION 'Keine aktive Regionaladmin-Zuweisung.'; END IF;
 IF (p_profile_rights IS NULL) <> (p_content_rights IS NULL) THEN RAISE EXCEPTION 'Beide Berechtigungslisten sind erforderlich.'; END IF;
 SELECT permissions INTO v_previous FROM public.regional_moderation_assignments WHERE user_id=p_target AND region_id=p_region AND active;
 IF p_content_rights IS NOT NULL THEN
  IF NOT (p_content_rights <@ ARRAY['MEMBERS','NEWS','EVENTS','HOMEPAGE','MARKETPLACE','PROPERTIES','GROUPS','FORUM','BUSINESSES','ANNOUNCEMENTS']::text[]) OR array_position(p_content_rights,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Ungültige Verwaltungsrechte.'; END IF;
  SELECT coalesce(array_agg(DISTINCT x ORDER BY x),'{}') INTO v_content FROM unnest(p_content_rights) x;
  v_profile:=public.ec_manage_regional_profile_rights(p_target,p_region,p_profile_rights);
  INSERT INTO public.regional_moderation_assignments(user_id,region_id,permissions,active,granted_by) VALUES(p_target,p_region,v_content,true,auth.uid())
  ON CONFLICT(user_id,region_id) DO UPDATE SET permissions=excluded.permissions,active=true,granted_by=excluded.granted_by,updated_at=now();
  INSERT INTO public.admin_log(actor_id,action,target_id,details) VALUES(auth.uid(),'REGIONAL_ADMIN_RIGHTS',p_target,jsonb_build_object('action_name','Regionale Verwaltungsrechte geändert','region_id',p_region,'previous',coalesce(v_previous,'{}'),'permissions',v_content,'actor_role','HEAD_ADMIN'));
 ELSE
  v_profile:=public.ec_manage_regional_profile_rights(p_target,p_region,NULL);
  v_content:=coalesce(v_previous,'{}');
 END IF;
 RETURN jsonb_build_object('profile',v_profile,'content',v_content);
END $$;
REVOKE ALL ON FUNCTION public.ec_manage_regional_admin_rights(uuid,uuid,text[],text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ec_manage_regional_admin_rights(uuid,uuid,text[],text[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.ec_current_regional_admin_rights()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT jsonb_build_object('region_id',private.ec_active_regional_admin_region(),'profile',coalesce((SELECT permissions FROM private.ec_region_profile_grants WHERE user_id=auth.uid() AND region_id=private.ec_active_regional_admin_region()),'{}'::text[]),'content',coalesce((SELECT permissions FROM public.regional_moderation_assignments WHERE user_id=auth.uid() AND region_id=private.ec_active_regional_admin_region() AND active),'{}'::text[])) $$;
REVOKE ALL ON FUNCTION public.ec_current_regional_admin_rights() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ec_current_regional_admin_rights() TO authenticated;
CREATE OR REPLACE FUNCTION public.ec_has_regional_permission(p_region uuid,p_permission text,p_user uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT coalesce(p_user=auth.uid() AND p_region=private.ec_active_regional_admin_region() AND EXISTS(SELECT 1 FROM public.regional_moderation_assignments m WHERE m.user_id=p_user AND m.region_id=p_region AND m.active AND upper(p_permission)=ANY(m.permissions)),false) $$;
CREATE OR REPLACE FUNCTION public.ec_can_manage_community_announcement(p_region uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT public.ec_is_head_admin() OR public.ec_has_admin_permission('manage_news') OR public.ec_has_regional_permission(p_region,'ANNOUNCEMENTS') $$;
CREATE OR REPLACE FUNCTION public.ec_can_upload_popup_images()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT public.ec_is_head_admin() OR public.ec_has_admin_permission('manage_news') OR public.ec_has_regional_permission(private.ec_active_regional_admin_region(),'ANNOUNCEMENTS') $$;
CREATE POLICY ec_news_regional_grant_insert ON public.news FOR INSERT TO authenticated WITH CHECK (author_id=auth.uid() AND public.ec_has_regional_permission(region_id,'NEWS'));
CREATE POLICY ec_events_regional_grant_insert ON public.community_events FOR INSERT TO authenticated WITH CHECK (created_by=auth.uid() AND public.ec_has_regional_permission(region_id,'EVENTS'));
CREATE POLICY ec_events_regional_grant_update ON public.community_events FOR UPDATE TO authenticated USING (public.ec_has_regional_permission(region_id,'EVENTS')) WITH CHECK (public.ec_has_regional_permission(region_id,'EVENTS'));
CREATE POLICY ec_events_regional_grant_delete ON public.community_events FOR DELETE TO authenticated USING (public.ec_has_regional_permission(region_id,'EVENTS'));
CREATE OR REPLACE FUNCTION public.update_community_group(p_group_id uuid, p_name text, p_description text, p_image_url text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'Bitte zuerst anmelden.'; end if;
  if not exists(
    select 1 from public.community_groups
    where id=p_group_id
      and (created_by=auth.uid() or owner_id=auth.uid() or public.ec_can_manage_community_groups() or public.ec_has_regional_permission(region_id,'GROUPS'))
  ) then
    raise exception 'Nur der Gruppeninhaber, Gruppenersteller oder die Gruppenmoderation darf diese Gruppe bearbeiten.';
  end if;
  if char_length(trim(coalesce(p_name,''))) < 3 then raise exception 'Der Gruppenname ist zu kurz.'; end if;
  if char_length(trim(coalesce(p_description,''))) < 10 then raise exception 'Die Gruppenbeschreibung ist zu kurz.'; end if;
  update public.community_groups
    set name=trim(p_name), description=trim(p_description), image_url=nullif(trim(coalesce(p_image_url,'')),''), updated_at=now()
  where id=p_group_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.delete_community_group(p_group_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'Bitte zuerst anmelden.'; end if;
  if not exists(
    select 1 from public.community_groups
    where id=p_group_id
      and (created_by=auth.uid() or owner_id=auth.uid() or public.ec_can_manage_community_groups() or public.ec_has_regional_permission(region_id,'GROUPS'))
  ) then
    raise exception 'Nur der Gruppeninhaber, Gruppenersteller oder die Gruppenmoderation darf diese Gruppe löschen.';
  end if;
  delete from public.community_groups where id=p_group_id;
  if not found then raise exception 'Gruppe wurde nicht gefunden.'; end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.forum_delete_post(p_post_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  post_author uuid;
  post_scope text;
  v_title text;
begin
  select author_id,scope,title into post_author,post_scope,v_title from public.forum_posts where id=p_post_id;
  if post_author is null then raise exception 'Beitrag nicht gefunden.'; end if;
  if post_author<>auth.uid() and not public.ec_is_admin() and not (post_scope='COMMUNITY' and (public.ec_is_forum_moderator() OR EXISTS(SELECT 1 FROM public.forum_posts rp WHERE rp.id=p_post_id AND rp.scope='COMMUNITY' AND public.ec_has_regional_permission(rp.region_id,'FORUM')))) then raise exception 'Keine Berechtigung zum Löschen dieses Beitrags.'; end if;
  perform public.ec_write_forum_audit_log(
    case when post_author=auth.uid() then 'FORUM_POST_OWN_DELETE' else 'FORUM_POST_MODERATED_DELETE' end,
    'forum_post',p_post_id,
    case when post_author=auth.uid() then 'Eigenen Forumsbeitrag gelöscht' else 'Fremden Forumsbeitrag moderiert/gelöscht' end,
    jsonb_build_object('scope',post_scope,'title',v_title,'author_id',post_author)
  );
  delete from public.forum_posts where id=p_post_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.forum_delete_reply(p_reply_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  reply_author uuid;
  post_scope text;
  v_post_id uuid;
begin
  select reply.author_id, post.scope, reply.post_id into reply_author, post_scope, v_post_id
  from public.forum_replies reply join public.forum_posts post on post.id=reply.post_id where reply.id=p_reply_id;
  if reply_author is null then raise exception 'Antwort nicht gefunden.'; end if;
  if reply_author<>auth.uid() and not public.ec_is_admin() and not (post_scope='COMMUNITY' and (public.ec_is_forum_moderator() OR EXISTS(SELECT 1 FROM public.forum_posts rp WHERE rp.id=v_post_id AND rp.scope='COMMUNITY' AND public.ec_has_regional_permission(rp.region_id,'FORUM')))) then raise exception 'Keine Moderationsberechtigung.'; end if;
  perform public.ec_write_forum_audit_log(
    case when reply_author=auth.uid() then 'FORUM_REPLY_OWN_DELETE' else 'FORUM_REPLY_MODERATED_DELETE' end,
    'forum_reply',p_reply_id,
    case when reply_author=auth.uid() then 'Eigene Forum-Antwort gelöscht' else 'Fremde Forum-Antwort moderiert/gelöscht' end,
    jsonb_build_object('post_id',v_post_id,'author_id',reply_author)
  );
  delete from public.forum_replies where id=p_reply_id;
end;
$function$
;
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
  if not v_is_owner and not public.ec_is_head_admin() and not (v_scope = 'COMMUNITY' and (public.ec_is_forum_moderator() OR EXISTS(SELECT 1 FROM public.forum_posts rp WHERE rp.id=p_post_id AND rp.scope='COMMUNITY' AND public.ec_has_regional_permission(rp.region_id,'FORUM')))) then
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
$function$
;
CREATE OR REPLACE FUNCTION public.forum_update_reply(p_reply_id uuid, p_content text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  reply_author uuid;
  post_scope text;
  v_post_id uuid;
begin
  select reply.author_id, post.scope, reply.post_id into reply_author, post_scope, v_post_id
  from public.forum_replies reply join public.forum_posts post on post.id=reply.post_id where reply.id=p_reply_id;
  if reply_author is null or char_length(trim(coalesce(p_content,'')))<2 or char_length(trim(coalesce(p_reason,'')))<3 then raise exception 'Ungültige Antwort oder Bearbeitungsgrund.'; end if;
  if reply_author<>auth.uid() and not public.ec_is_admin() and not (post_scope='COMMUNITY' and (public.ec_is_forum_moderator() OR EXISTS(SELECT 1 FROM public.forum_posts rp WHERE rp.id=v_post_id AND rp.scope='COMMUNITY' AND public.ec_has_regional_permission(rp.region_id,'FORUM')))) then raise exception 'Keine Moderationsberechtigung.'; end if;
  update public.forum_replies set content=trim(p_content), edited_at=now(), edited_by=auth.uid(), edit_reason=trim(p_reason) where id=p_reply_id;
  perform public.ec_write_forum_audit_log(
    case when reply_author=auth.uid() then 'FORUM_REPLY_OWN_EDIT' else 'FORUM_REPLY_MODERATED_EDIT' end,
    'forum_reply',p_reply_id,
    case when reply_author=auth.uid() then 'Eigene Forum-Antwort bearbeitet' else 'Fremde Forum-Antwort moderiert/bearbeitet' end,
    jsonb_build_object('post_id',v_post_id,'reason',trim(p_reason),'author_id',reply_author)
  );
end;
$function$
;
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
    elsif not (v_owner or (public.ec_is_forum_moderator() OR EXISTS(SELECT 1 FROM public.forum_posts rp WHERE rp.id=p_post_id AND rp.scope='COMMUNITY' AND public.ec_has_regional_permission(rp.region_id,'FORUM')))) then
      raise exception 'Keine Berechtigung.';
    end if;
  end if;

  if p_pinned is not null then
    if v_scope = 'ADMIN' then
      if not v_admin_access then raise exception 'Keine Berechtigung.'; end if;
    elsif not ((public.ec_is_forum_moderator() OR EXISTS(SELECT 1 FROM public.forum_posts rp WHERE rp.id=p_post_id AND rp.scope='COMMUNITY' AND public.ec_has_regional_permission(rp.region_id,'FORUM')))) then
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
$function$
;
CREATE OR REPLACE FUNCTION public.ec_can_review_accounts()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_status='ACTIVE' and
    case when p.role::text='HEAD_ADMIN' then true
      when p.role::text='ADMIN' then exists(select 1 from private.ec_global_account_review_grants g where g.user_id=p.id)
      else private.ec_has_active_regional_profile_right('account_review') end)
$function$
;
CREATE OR REPLACE FUNCTION public.ec_can_review_account(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists(select 1 from public.profiles actor join public.profiles target on target.id=p_user_id
    where actor.id=auth.uid() and actor.account_status='ACTIVE' and target.account_status='ACTIVE' and target.role::text<>'HEAD_ADMIN' and
    case when actor.role::text='HEAD_ADMIN' then true
      when actor.role::text='ADMIN' then exists(select 1 from private.ec_global_account_review_grants g where g.user_id=actor.id)
      else (target.home_region_id=private.ec_active_regional_admin_region() AND private.ec_has_active_regional_profile_right('account_review') AND NOT public.ec_is_protected_admin_target(target.id)) end)
$function$
;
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
 if exists(select 1 from public.profiles where id=uid and role::text='ADMIN' and account_status='ACTIVE') and public.ec_has_admin_permission('free_marketplace') OR private.ec_has_active_regional_profile_right('free_marketplace') then price_value:=0; end if;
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
end $function$
;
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
 'market_free',(p.role::text='ADMIN' and p.account_status='ACTIVE' and public.ec_has_admin_permission('free_marketplace') OR private.ec_has_active_regional_profile_right('free_marketplace')),'normal_points',p.points,'nick_color',p.market_nickname_color,'nick_free',(p.account_status='ACTIVE' and (coalesce(p.is_primary_head_admin,false) or p.role::text in ('HEAD_ADMIN','ADMIN','GLOBAL_ADMIN','SUPPORTER','MUNICIPALITY') or p.account_badge='BUSINESS')),'catalog',(select coalesce(jsonb_agg(to_jsonb(c) order by c.price), '[]'::jsonb) from public.kaufpunkte_catalog c where active),
 'owned',(select coalesce(jsonb_agg(k.sku),'[]'::jsonb) from public.kaufpunkte_purchases k where k.user_id=uid),
 'highlight_until',(select active_until from public.kaufpunkte_highlights where user_id=uid),
 'wishlist',(select coalesce(jsonb_agg(w.sku),'[]'::jsonb) from public.kaufpunkte_wishlist w where w.user_id=uid),
 'purchase_history',(select coalesce(jsonb_agg(jsonb_build_object('sku',k.sku,'price',k.spent,'date',k.created_at) order by k.created_at desc),'[]'::jsonb) from public.kaufpunkte_spend_history k where k.user_id=uid));
end $function$
;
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
    'profile_visitors',case when public.ec_has_admin_permission('view_profile_visits') OR private.ec_has_active_regional_profile_right('view_profile_visits') then coalesce((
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
end;$function$
;
CREATE OR REPLACE FUNCTION public.set_community_photographer_assignment(p_target_user uuid, p_scope text, p_region_id uuid DEFAULT NULL::uuid, p_enabled boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_scope text:=upper(btrim(coalesce(p_scope,'')));
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet.'; end if;
  if not public.can_manage_community_photographers() AND NOT coalesce(v_scope='REGIONAL' AND p_region_id=private.ec_active_regional_admin_region() AND public.ec_can_profile_admin_action(p_target_user,'manage_community_photographers',NULL,false),false) then
    raise exception 'Keine Berechtigung, Community-Fotografen zu verwalten.';
  end if;
  if not exists(select 1 from public.profiles where id=p_target_user and account_status='ACTIVE') then
    raise exception 'Aktives Mitglied nicht gefunden.';
  end if;
  if v_scope not in ('GLOBAL','REGIONAL') then raise exception 'Ungültiger Geltungsbereich.'; end if;
  if v_scope='REGIONAL' and (
    p_region_id is null or not exists(select 1 from public.regions where id=p_region_id and is_active=true)
  ) then raise exception 'Bitte eine gültige Region auswählen.'; end if;

  if p_enabled then
    if v_scope='GLOBAL' then
      insert into public.community_photographer_assignments(user_id,scope,region_id,assigned_by,active)
      values(p_target_user,'GLOBAL',null,auth.uid(),true)
      on conflict (user_id) where scope='GLOBAL'
      do update set active=true,assigned_by=excluded.assigned_by,created_at=now();
    else
      insert into public.community_photographer_assignments(user_id,scope,region_id,assigned_by,active)
      values(p_target_user,'REGIONAL',p_region_id,auth.uid(),true)
      on conflict (user_id,region_id) where scope='REGIONAL'
      do update set active=true,assigned_by=excluded.assigned_by,created_at=now();
    end if;
  else
    if v_scope='GLOBAL' then
      delete from public.community_photographer_assignments
      where user_id=p_target_user and scope='GLOBAL';
    else
      delete from public.community_photographer_assignments
      where user_id=p_target_user and scope='REGIONAL' and region_id=p_region_id;
    end if;
  end if;

  perform public.ec_sync_community_photographer_profile(p_target_user);
  insert into public.admin_logs(actor_id,action,target_type,target_id,details)
  values(
    auth.uid(),
    case when p_enabled then 'COMMUNITY_PHOTOGRAPHER_ASSIGNED' else 'COMMUNITY_PHOTOGRAPHER_REMOVED' end,
    'PROFILE',p_target_user,
    jsonb_build_object('scope',v_scope,'region_id',p_region_id,'enabled',p_enabled)
  );
end;
$function$
;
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
CREATE OR REPLACE FUNCTION public.admin_remove_profile_media(p_user_id uuid, p_field text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
declare v_url text; v_path text;
begin
  if exists(select 1 from public.profiles where id=p_user_id and upper(role::text)='HEAD_ADMIN') then
    raise exception 'Profilmedien des Head Admins können nicht über Admin-Werkzeuge entfernt werden.';
  end if;
  if not public.ec_is_head_admin() and not public.ec_can_profile_admin_action(p_user_id,'manage_media',NULL,false) then raise exception 'Keine Freigabe zur Profilmedienverwaltung.'; end if;
  if p_user_id=auth.uid() then raise exception 'Eigene Bilder bitte in der Profilbearbeitung löschen.'; end if;
  if p_field not in ('avatar_url','profile_background','bio_image_url') then raise exception 'Ungültiger Bildbereich.'; end if;
  if not exists(select 1 from public.pending_privileged_actions where actor_id=auth.uid() and prepared_at>now()-interval '3 minutes') then raise exception 'Eine Begründung ist verpflichtend.'; end if;
  execute format('select %I from public.profiles where id=$1',p_field) into v_url using p_user_id;
  if p_field='profile_background' then update public.profiles set profile_background='#1b1f26' where id=p_user_id;
  elsif p_field='avatar_url' then update public.profiles set avatar_url=null where id=p_user_id;
  else update public.profiles set bio_image_url=null where id=p_user_id; end if;
  if position('/storage/v1/object/public/profile-avatars/' in coalesce(v_url,''))>0 then
    v_path:=split_part(split_part(v_url,'/storage/v1/object/public/profile-avatars/',2),'?',1);
    if v_path like p_user_id::text||'/%' then delete from storage.objects where bucket_id='profile-avatars' and name=v_path; end if;
  end if;
end;
$function$
;
NOTIFY pgrst,'reload schema';
