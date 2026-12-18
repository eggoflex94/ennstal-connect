-- Preserve legacy nickname calls and use UUID-based author assignment for the new picker.
create schema if not exists shop_author_private;
revoke all on schema shop_author_private from public, anon, authenticated;
grant usage on schema shop_author_private to authenticated;

create or replace function shop_author_private.set_author(p_sku text, p_author_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_author record;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and is_primary_head_admin = true and account_status = 'ACTIVE'
  ) then
    raise exception 'Nur der Gründer/Hauptadmin darf den Autor ändern.' using errcode = '42501';
  end if;
  select p.id, p.nickname, p.role::text as role, coalesce(p.is_primary_head_admin, false) as is_primary_head_admin
    into v_author
    from public.profiles p
    where p.id = p_author_id and p.account_status = 'ACTIVE' and nullif(btrim(p.nickname), '') is not null;
  if not found then
    raise exception 'Aktives Mitglied nicht gefunden. Bitte erneut auswählen.';
  end if;
  update public.kaufpunkte_catalog set author_id = v_author.id where sku = p_sku and active = true;
  if not found then raise exception 'Aktiver Artikel nicht gefunden.'; end if;
  return jsonb_build_object('sku', p_sku, 'nickname', v_author.nickname, 'role', v_author.role,
                            'is_primary_head_admin', v_author.is_primary_head_admin);
end;
$$;
revoke all on function shop_author_private.set_author(text, uuid) from public, anon, authenticated;
grant execute on function shop_author_private.set_author(text, uuid) to authenticated;

create or replace function public.kaufpunkte_set_author_by_id(p_sku text, p_author_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select shop_author_private.set_author(p_sku, p_author_id);
$$;
revoke all on function public.kaufpunkte_set_author_by_id(text, uuid) from public, anon, authenticated;
grant execute on function public.kaufpunkte_set_author_by_id(text, uuid) to authenticated;

create or replace function public.kaufpunkte_set_author(p_sku text, p_nickname text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare v_author uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and is_primary_head_admin = true and account_status = 'ACTIVE'
  ) then
    raise exception 'Nur der Gründer/Hauptadmin darf den Autor ändern.' using errcode = '42501';
  end if;
  begin
    select p.id into strict v_author from public.profiles p
      where lower(btrim(p.nickname)) = lower(btrim(p_nickname))
        and p.account_status = 'ACTIVE' and nullif(btrim(p.nickname), '') is not null;
  exception when no_data_found or too_many_rows then
    raise exception 'Nickname nicht eindeutig gefunden. Bitte exakten Nickname verwenden.';
  end;
  perform public.kaufpunkte_set_author_by_id(p_sku, v_author);
end;
$$;
revoke all on function public.kaufpunkte_set_author(text, text) from public, anon, authenticated;
grant execute on function public.kaufpunkte_set_author(text, text) to authenticated;
notify pgrst, 'reload schema';