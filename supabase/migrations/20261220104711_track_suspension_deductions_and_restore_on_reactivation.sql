
create table private.ec_suspension_refunds(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.profiles(id) on delete cascade,
 opened_at timestamptz not null default now(),
 points_before integer not null,
 community_before integer not null,
 held_points integer not null check(held_points>=0),
 held_community integer not null check(held_community>=0),
 normalization_delta integer not null default 0,
 restored_at timestamptz,
 restored_points integer not null default 0 check(restored_points>=0),
 restored_community integer not null default 0 check(restored_community>=0),
 deduction_logged boolean not null default false,
 refund_logged boolean not null default false
);
alter table private.ec_suspension_refunds enable row level security;
revoke all on private.ec_suspension_refunds from public,anon,authenticated;
create unique index ec_suspension_refunds_one_open on private.ec_suspension_refunds(member_id) where restored_at is null;
create function private.ec_suspension_remaining(p_held integer,p_old integer,p_new integer) returns integer language sql immutable set search_path='' as $$
 select greatest(0,p_held-greatest(0,coalesce(p_new,0)-coalesce(p_old,0)))
$$;
revoke all on function private.ec_suspension_remaining(integer,integer,integer) from public,anon,authenticated;
create function private.ec_track_suspension_balance() returns trigger language plpgsql security definer set search_path='' as $$
declare s private.ec_suspension_refunds%rowtype; prior_score integer; normalized_delta integer; refund integer; community_refund integer;
begin
 if new.id is null or coalesce(old.is_primary_head_admin,false) or old.role::text='HEAD_ADMIN' then return new; end if;
 if old.account_status is distinct from 'SUSPENDED' and new.account_status='SUSPENDED' then
   -- Snapshot the score before the first suspension update, including a manual deduction that triggered it.
   prior_score:=coalesce((private.ec_activity_score(old.id)->>'score')::int,0);
   normalized_delta:=-10-(prior_score+coalesce(new.points,0)-coalesce(old.points,0));
   new.points:=coalesce(new.points,0)+normalized_delta;
   new.is_suspended:=true; new.status:='SUSPENDED'::public.account_status; new.is_online:=false;
   new.suspended_at:=coalesce(new.suspended_at,now()); new.suspended_by:=coalesce(new.suspended_by,auth.uid());
   insert into private.ec_suspension_refunds(member_id,points_before,community_before,held_points,held_community,normalization_delta)
   values(old.id,coalesce(old.points,0),coalesce(old.community_points,0),greatest(0,coalesce(old.points,0)-new.points),greatest(0,coalesce(old.community_points,0)-coalesce(new.community_points,0)),normalized_delta)
   on conflict(member_id) where restored_at is null do nothing;
 elsif old.account_status='SUSPENDED' and new.account_status='ACTIVE' then
   select * into s from private.ec_suspension_refunds where member_id=old.id and restored_at is null for update;
   if found then
     -- If points were already given back in the release request, only restore the outstanding amount.
     refund:=private.ec_suspension_remaining(s.held_points,old.points,new.points);
     community_refund:=private.ec_suspension_remaining(s.held_community,old.community_points,new.community_points);
     new.points:=coalesce(new.points,0)+refund;
     new.community_points:=coalesce(new.community_points,0)+community_refund;
     -- Refunds are not new earning events. Preserve the existing purchase-point wallet.
     if refund>0 then
       prior_score:=coalesce((private.ec_activity_score(old.id)->>'score')::int,0);
       update public.kaufpunkte_score_sync set last_score=greatest(last_score,greatest(0,prior_score+coalesce(new.points,0)-coalesce(old.points,0))),updated_at=now() where user_id=old.id;
     end if;
     update private.ec_suspension_refunds set restored_at=now(),restored_points=refund,restored_community=community_refund where id=s.id;
   end if;
   new.is_suspended:=false; new.status:='ACTIVE'::public.account_status;
   new.suspended_at:=null; new.suspended_by:=null; new.suspension_reason:=null;
 elsif old.account_status='SUSPENDED' and new.account_status='SUSPENDED' then
   -- A separately granted positive amount already offsets the hold; unrelated deductions stay untouched.
   update private.ec_suspension_refunds set held_points=private.ec_suspension_remaining(held_points,old.points,new.points),
     held_community=private.ec_suspension_remaining(held_community,old.community_points,new.community_points)
   where member_id=old.id and restored_at is null and (coalesce(new.points,0)>coalesce(old.points,0) or coalesce(new.community_points,0)>coalesce(old.community_points,0));
 end if;
 return new;
end $$;
revoke all on function private.ec_track_suspension_balance() from public,anon,authenticated;
create trigger zz_ec_track_suspension_balance before update on public.profiles for each row execute function private.ec_track_suspension_balance();
-- Replace the former unlogged post-update normalization with a once-only ledger entry.
create or replace function public.ec_sync_suspension_points() returns trigger language plpgsql security definer set search_path='' as $$
declare s private.ec_suspension_refunds%rowtype; amount integer; reason_text text; category_text text;
begin
 if old.account_status is not distinct from new.account_status then return new; end if;
 if new.account_status='SUSPENDED' then
   select * into s from private.ec_suspension_refunds where member_id=new.id and restored_at is null and not deduction_logged for update;
   if not found then return new; end if;
   update private.ec_suspension_refunds set deduction_logged=true where id=s.id;
   amount:=s.normalization_delta; reason_text:='Punktestand bei Kontosperre angepasst'; category_text:='SUSPENSION_HOLD';
 elsif old.account_status='SUSPENDED' and new.account_status='ACTIVE' then
   select * into s from private.ec_suspension_refunds where member_id=new.id and restored_at is not null and not refund_logged order by restored_at desc limit 1 for update;
   if not found then return new; end if;
   update private.ec_suspension_refunds set refund_logged=true where id=s.id;
   amount:=s.restored_points; reason_text:='Automatische Rückerstattung bei Kontofreischaltung'; category_text:='SUSPENSION_REFUND';
 else return new; end if;
 if amount<>0 then
   insert into public.point_transactions(member_id,actor_id,kind,amount,reason,category,source_type,source_id,automated)
   values(new.id,auth.uid(),case when amount>0 then 'PLUS'::public.point_kind else 'MINUS'::public.point_kind end,amount,reason_text,category_text,'SUSPENSION',s.id,true);
   insert into public.point_history(user_id,amount,delta,reason,changed_by) values(new.id,amount,amount,reason_text,auth.uid());
 end if;
 if category_text='SUSPENSION_REFUND' and amount>0 then
   insert into public.notifications(user_id,title,body,type) values(new.id,'Deine Punkte sind zurück!',amount::text||' Community-Punkte wurden dir bei der Freischaltung deines Kontos automatisch zurückerstattet. Schön, dass du wieder da bist!','SYSTEM');
 end if;
 return new;
end $$;
drop trigger ec_sync_suspension_points_trigger on public.profiles;
create trigger ec_sync_suspension_points_trigger after update on public.profiles for each row when (old.account_status is distinct from new.account_status) execute function public.ec_sync_suspension_points();
CREATE OR REPLACE FUNCTION public.update_user_suspension()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_points integer := 0;
  v_community_points integer := 0;
  v_protected boolean := false;
begin
  if new.category in ('SUSPENSION_HOLD','SUSPENSION_REFUND') then return new; end if;
  select coalesce(points,0), coalesce(community_points,0)
    into v_points, v_community_points
  from public.profiles
  where id = new.member_id;

  if not found then
    return new;
  end if;

  v_protected := public.ec_is_protected_admin_target(new.member_id);

  if (v_points <= -10 or v_community_points <= -10) and not v_protected then
    update public.profiles
    set account_status = 'SUSPENDED',
        status = 'SUSPENDED'::public.account_status,
        is_suspended = true,
        is_online = false,
        suspended_at = coalesce(suspended_at, now()),
        suspension_reason = coalesce(nullif(btrim(suspension_reason),''),
          'Automatische Sperre ab -10 Punkten.')
    where id = new.member_id;
  end if;

  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.ec_enforce_point_auto_suspension()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'auth', 'pg_catalog'
AS $function$
declare below_limit boolean; effective_score integer;
begin
 if new.id is null then return new; end if;
 if tg_op='UPDATE' then
   effective_score:=coalesce((private.ec_activity_score(old.id)->>'score')::integer,0)+coalesce(new.points,0)-coalesce(old.points,0);
 else
   effective_score:=coalesce(new.points,0);
 end if;
 below_limit := effective_score<=-10 or coalesce(new.community_points,0)<=-10;
 if below_limit then
  new.account_status := 'SUSPENDED';
  new.status := 'SUSPENDED'::public.account_status;
  new.is_suspended := true;
  new.is_online := false;
  new.suspended_at := coalesce(new.suspended_at,now());
  new.suspended_by := coalesce(new.suspended_by,auth.uid());
  new.suspension_reason := coalesce(nullif(btrim(new.suspension_reason),''),'Automatische Sperre ab -10 Punkten.');
 elsif tg_op='UPDATE' and old.account_status='SUSPENDED'
   and (coalesce(new.points,0)>coalesce(old.points,0) or coalesce(new.community_points,0)>coalesce(old.community_points,0)) then
  new.account_status := 'ACTIVE';
  new.status := 'ACTIVE'::public.account_status;
  new.is_suspended := false;
  new.suspended_at := null;
  new.suspended_by := null;
  new.suspension_reason := null;
 end if;
 return new;
end $function$;
