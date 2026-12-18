-- Founder's audit access is read-only. Existing owner policies remain unchanged.
create policy "primary head admin reads purchases"
on public.kaufpunkte_purchases for select to authenticated
using ((select exists (
  select 1 from public.profiles p where p.id = (select auth.uid())
    and p.is_primary_head_admin = true and p.role::text = 'HEAD_ADMIN' and p.account_status = 'ACTIVE'
)));

create policy "primary head admin reads spend history"
on public.kaufpunkte_spend_history for select to authenticated
using ((select exists (
  select 1 from public.profiles p where p.id = (select auth.uid())
    and p.is_primary_head_admin = true and p.role::text = 'HEAD_ADMIN' and p.account_status = 'ACTIVE'
)));

create or replace function public.kaufpunkte_point_overview(p_user_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_founder boolean;
  v_balance integer;
begin
  if v_uid is null or p_user_id is null then
    raise exception 'Anmeldung erforderlich.' using errcode = '42501';
  end if;
  select (p.is_primary_head_admin = true and p.role::text = 'HEAD_ADMIN') into v_is_founder
    from public.profiles p where p.id = v_uid and p.account_status = 'ACTIVE';
  if not found or (v_uid <> p_user_id and not coalesce(v_is_founder, false)) then
    raise exception 'Kaufpunktelisten sind privat.' using errcode = '42501';
  end if;
  select p.purchase_points into v_balance from public.profiles p where p.id = p_user_id;
  if not found then raise exception 'Mitglied nicht gefunden.'; end if;
  return jsonb_build_object(
    'member_id', p_user_id,
    'balance', coalesce(v_balance, 0),
    'owned', (select coalesce(jsonb_agg(jsonb_build_object(
      'sku', k.sku, 'title', coalesce(c.title, k.sku), 'price', k.price_paid, 'date', k.purchased_at
    ) order by k.purchased_at desc, k.id desc), '[]'::jsonb)
    from public.kaufpunkte_purchases k left join public.kaufpunkte_catalog c on c.sku = k.sku
    where k.user_id = p_user_id),
    'purchase_history', (select coalesce(jsonb_agg(jsonb_build_object(
      'sku', k.sku, 'title', coalesce(c.title, k.sku), 'price', k.spent, 'date', k.created_at
    ) order by k.created_at desc, k.id desc), '[]'::jsonb)
    from (select * from public.kaufpunkte_spend_history where user_id = p_user_id order by created_at desc, id desc limit 100) k
    left join public.kaufpunkte_catalog c on c.sku = k.sku),
    'history_count', (select count(*) from public.kaufpunkte_spend_history where user_id = p_user_id)
  );
end;
$$;
revoke all on function public.kaufpunkte_point_overview(uuid) from public, anon, authenticated;
grant execute on function public.kaufpunkte_point_overview(uuid) to authenticated;
notify pgrst, 'reload schema';