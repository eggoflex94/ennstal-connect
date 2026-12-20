create or replace function public.ec_get_complete_admin_permissions(p_user_id uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_rights jsonb; v_review jsonb; v_forum boolean; 
begin
 if not public.ec_is_head_admin_user(auth.uid()) then raise exception 'Nur der Betreiber darf Rechte einsehen.'; end if;
 select forum_moderator into v_forum from public.profiles where id=p_user_id and role::text='ADMIN' and account_status='ACTIVE';
 if not found then raise exception 'Ein aktiver Admin ist erforderlich.'; end if;
 v_rights:=public.admin_get_permissions(p_user_id);
 select item into v_review from jsonb_array_elements(public.ec_account_review_permissions()) item where item->>'user_id'=p_user_id::text;
 return v_rights || jsonb_build_object('forum_moderator',coalesce(v_forum,false),'account_review',coalesce((v_review->>'allowed')::boolean,false));
end $$;
create or replace function public.ec_save_complete_admin_permissions(p_user_id uuid,p_rights jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare v_old jsonb;
begin
 if not public.ec_is_head_admin_user(auth.uid()) then raise exception 'Nur der Betreiber darf Rechte vergeben.'; end if;
 if jsonb_typeof(p_rights) is distinct from 'object' or exists(select 1 from jsonb_each(p_rights) e where not (e.key=any(array['manage_members','manage_points','manage_messages','manage_media','view_profile_visits','manage_news','manage_groups','manage_events','manage_marketplace','manage_friend_requests','manage_homepage','manage_reports','manage_community_photographers','view_personal_data','forum_moderator','account_review'])) or jsonb_typeof(e.value)<>'boolean') or not (p_rights ?& array['manage_members','manage_points','manage_messages','manage_media','view_profile_visits','manage_news','manage_groups','manage_events','manage_marketplace','manage_friend_requests','manage_homepage','manage_reports','manage_community_photographers','view_personal_data','forum_moderator','account_review']) then raise exception 'Ungültige Berechtigungsliste.'; end if;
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
 if (p_rights->>'forum_moderator')::boolean is distinct from (v_old->>'forum_moderator')::boolean then perform public.admin_set_forum_moderator(p_user_id,(p_rights->>'forum_moderator')::boolean); end if;
 if (p_rights->>'account_review')::boolean is distinct from (v_old->>'account_review')::boolean then perform public.ec_set_account_review_permission(p_user_id,(p_rights->>'account_review')::boolean); end if;
end $$;
revoke all on function public.ec_get_complete_admin_permissions(uuid),public.ec_save_complete_admin_permissions(uuid,jsonb) from public,anon;
grant execute on function public.ec_get_complete_admin_permissions(uuid),public.ec_save_complete_admin_permissions(uuid,jsonb) to authenticated;