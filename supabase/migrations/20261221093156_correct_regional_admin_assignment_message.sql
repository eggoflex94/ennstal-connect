CREATE OR REPLACE FUNCTION public.head_admin_set_regional_admin(p_target uuid, p_region uuid, p_active boolean DEFAULT true, p_permissions text[] DEFAULT ARRAY['MEMBERS'::text, 'NEWS'::text, 'EVENTS'::text, 'HOMEPAGE'::text, 'MARKETPLACE'::text, 'PROPERTIES'::text])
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

  insert into public.regional_admin_assignments(user_id,region_id,granted_by,active,created_at,updated_at)
  values(p_target,p_region,auth.uid(),p_active,now(),now())
  on conflict(user_id,region_id) do update
    set granted_by=excluded.granted_by,active=excluded.active,updated_at=now();

  insert into public.regional_moderation_assignments(user_id,region_id,permissions,granted_by,active,created_at,updated_at)
  values(p_target,p_region,coalesce(p_permissions,'{}'::text[]),auth.uid(),p_active,now(),now())
  on conflict(user_id,region_id) do update
    set permissions=excluded.permissions,granted_by=excluded.granted_by,active=excluded.active,updated_at=now();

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
