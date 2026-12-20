
alter table private.ec_suspension_refunds add column legacy_transaction_id uuid references public.point_transactions(id) on delete set null;
create unique index ec_suspension_refunds_legacy_once on private.ec_suspension_refunds(legacy_transaction_id) where legacy_transaction_id is not null;
do $$
declare r record; v_amount integer; v_old_purchase integer; v_balance integer; v_score integer;
begin
 for r in
   select t.id as transaction_id,t.member_id,t.amount,t.created_at,p.account_status
   from public.point_transactions t join public.profiles p on p.id=t.member_id
   where t.amount<0 and (t.category='INACTIVITY_30D_PENALTY' or (t.category='ADMIN_ADJUSTMENT' and exists(select 1 from public.admin_logs a where a.target_id=t.member_id and a.action='AUTO_SUSPEND_POINTS' and a.actor_id=t.actor_id and a.created_at=t.created_at))) and not exists(select 1 from public.point_transactions x where x.member_id=t.member_id and x.created_at>t.created_at and x.amount>0 and (x.category in ('ADMIN_ADJUSTMENT','OTHER','SUSPENSION_REFUND') or x.reason ilike '%freischalt%' or x.reason ilike '%rückerstatt%' or x.reason ilike '%entsperr%')) and not exists(select 1 from public.point_history h where h.user_id=t.member_id and h.created_at>t.created_at and coalesce(h.delta,h.amount,0)>0 and (h.reason ilike '%freischalt%' or h.reason ilike '%rückerstatt%' or h.reason ilike '%entsperr%' or not exists(select 1 from public.point_transactions x where x.member_id=h.user_id and x.created_at=h.created_at and x.amount=coalesce(h.delta,h.amount,0))))
   and not coalesce(p.is_primary_head_admin,false) and p.role::text<>'HEAD_ADMIN'
   and not exists(select 1 from private.ec_suspension_refunds s where s.member_id=p.id and (s.restored_at is null or s.legacy_transaction_id=t.id))
   and not exists(select 1 from public.point_transactions x where x.source_type='SUSPENSION_LEGACY' and x.source_id=t.id and x.category='SUSPENSION_REFUND')
   and ((p.account_status='ACTIVE'
      and exists(select 1 from public.admin_audit_events a where a.target_user_id=t.member_id and a.action_key='KONTO_FREIGEGEBEN' and a.created_at>t.created_at and a.created_at>=timestamptz '2026-12-17 00:00:00+00')
      and coalesce((private.ec_activity_score(p.id)->>'score')::int,0)-t.amount>-10 and coalesce(p.community_points,0)>-10)
    or (p.account_status='SUSPENDED'
      and not exists(select 1 from public.admin_audit_events a where a.target_user_id=t.member_id and a.action_key='KONTO_FREIGEGEBEN' and a.created_at>t.created_at)))
   order by p.id,t.created_at for update of p
 loop
   -- Another matched transaction for the same account is deliberately not stacked.
   if exists(select 1 from private.ec_suspension_refunds where member_id=r.member_id and (restored_at is null or (legacy_transaction_id is not null and restored_at>=now()))) then continue; end if;
   v_amount:=-r.amount;
   select coalesce(points,0),purchase_points into v_balance,v_old_purchase from public.profiles where id=r.member_id and account_status=r.account_status;
   if not found then continue; end if;
   if r.account_status='SUSPENDED' then
     insert into private.ec_suspension_refunds(member_id,opened_at,points_before,community_before,held_points,held_community,normalization_delta,deduction_logged,legacy_transaction_id)
     select p.id,r.created_at,v_balance+v_amount,coalesce(p.community_points,0),v_amount,0,0,true,r.transaction_id
     from public.profiles p where p.id=r.member_id;
   else
     -- Repay the documented debit only. Do not invent historical balance differences.
     update public.profiles set points=coalesce(points,0)+v_amount where id=r.member_id and account_status='ACTIVE';
     if not found then continue; end if;
     update public.profiles set purchase_points=v_old_purchase where id=r.member_id and purchase_points is distinct from v_old_purchase;
     select coalesce((private.ec_activity_score(r.member_id)->>'score')::int,0) into v_score;
     update public.kaufpunkte_score_sync set last_score=greatest(last_score,greatest(0,v_score)),updated_at=now() where user_id=r.member_id;
     insert into private.ec_suspension_refunds(member_id,opened_at,points_before,community_before,held_points,held_community,normalization_delta,restored_at,restored_points,deduction_logged,refund_logged,legacy_transaction_id)
     select p.id,r.created_at,v_balance+v_amount,coalesce(p.community_points,0),v_amount,0,0,now(),v_amount,true,true,r.transaction_id from public.profiles p where p.id=r.member_id;
     insert into public.point_transactions(member_id,actor_id,kind,amount,reason,category,source_type,source_id,automated)
      values(r.member_id,null,'PLUS'::public.point_kind,v_amount,'Nachträgliche Rückerstattung eines belegten Sperrabzugs','SUSPENSION_REFUND','SUSPENSION_LEGACY',r.transaction_id,true);
     insert into public.point_history(user_id,amount,delta,reason,changed_by)
      values(r.member_id,v_amount,v_amount,'Nachträgliche Rückerstattung eines belegten Sperrabzugs',null);
     insert into public.notifications(user_id,title,body,type) values(r.member_id,'Deine Punkte sind zurück!',v_amount::text||' Community-Punkte wurden dir nach deiner Kontofreischaltung zurückerstattet. Schön, dass du wieder da bist!','SYSTEM');
   end if;
 end loop;
end $$;
