
create schema if not exists private;
create table private.ec_member_gifts (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid references public.profiles(id) on delete set null,
 recipient_id uuid references public.profiles(id) on delete set null,
 sku text not null check (sku in ('gift-rose','gift-clover','gift-heart','gift-star','gift-points')),
 amount integer not null check (amount>0),
 dedication text not null default '' check (char_length(dedication)<=160),
 hidden boolean not null default false,
 created_at timestamptz not null default now(),
 request_id uuid not null,
 unique(sender_id,request_id),
 check(sender_id<>recipient_id),
 check(sku='gift-points' or (sku='gift-rose' and amount=20) or (sku='gift-clover' and amount=30) or (sku='gift-heart' and amount=50) or (sku='gift-star' and amount=100))
);
alter table private.ec_member_gifts enable row level security;
revoke all on private.ec_member_gifts from public,anon,authenticated;
create index ec_member_gifts_recipient_idx on private.ec_member_gifts(recipient_id,created_at desc);
create index ec_member_gifts_sender_idx on private.ec_member_gifts(sender_id,created_at desc);
insert into public.kaufpunkte_catalog(sku,title,description,price,kind,active) values
 ('gift-rose','Rose verschenkt','Digitales Geschenk',20,'DECORATION',false),
 ('gift-clover','Kleeblatt verschenkt','Digitales Geschenk',30,'DECORATION',false),
 ('gift-heart','Herz verschenkt','Digitales Geschenk',50,'DECORATION',false),
 ('gift-star','Glücksstern verschenkt','Digitales Geschenk',100,'DECORATION',false)
on conflict(sku) do nothing;
create function private.ec_gift_active(u uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.profiles p join public.account_approvals a on a.user_id=p.id
 where p.id=u and p.account_status='ACTIVE' and not coalesce(p.is_suspended,false) and not coalesce(p.is_test_account,false)
 and a.status in ('APPROVED','LEGACY_ACTIVE'))
$$;
create function private.ec_gift_blocked(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.blocked_users x where (x.blocker_id=a and x.blocked_id=b) or (x.blocker_id=b and x.blocked_id=a))
 or exists(select 1 from public.user_blocks x where (x.blocker_id=a and x.blocked_id=b) or (x.blocker_id=b and x.blocked_id=a))
$$;
create function private.ec_gift_identity(u uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'nickname',p.nickname,'role',p.role,'is_primary_head_admin',p.is_primary_head_admin,'account_badge',p.account_badge,'role_star_url',p.role_star_url,'role_display_label',p.role_display_label,'role_accent_color',p.role_accent_color,'supporter_until',p.supporter_until,'market_nickname_color',p.market_nickname_color)
 from public.profiles p where p.id=u
$$;
revoke all on function private.ec_gift_active(uuid),private.ec_gift_blocked(uuid,uuid),private.ec_gift_identity(uuid) from public,anon,authenticated;
create function public.ec_gift_recipients(p_search text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.ec_gift_active(auth.uid()) then raise exception 'Aktives Konto erforderlich'; end if;
 return (select coalesce(jsonb_agg(private.ec_gift_identity(x.id)),'[]'::jsonb) from (
 select p.id from public.profiles p where p.id<>auth.uid() and private.ec_gift_active(p.id)
 and not private.ec_gift_blocked(auth.uid(),p.id) and nullif(btrim(p.nickname),'') is not null
 and strpos(lower(p.nickname),lower(left(btrim(coalesce(p_search,'')),80)))>0 order by p.nickname,p.id limit 40) x);
end $$;
create function public.ec_send_member_gift(p_recipient_id uuid,p_sku text,p_amount integer,p_dedication text,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a uuid:=auth.uid(); n integer; bal integer; rbal integer; d text:=btrim(coalesce(p_dedication,'')); existing private.ec_member_gifts%rowtype; gid uuid;
begin
 if a is null or p_recipient_id is null or a=p_recipient_id or p_request_id is null then raise exception 'Bitte ein anderes Mitglied auswählen'; end if;
 n:=case p_sku when 'gift-rose' then 20 when 'gift-clover' then 30 when 'gift-heart' then 50 when 'gift-star' then 100 when 'gift-points' then p_amount else null end;
 if n is null or n<=0 or p_amount is distinct from n or char_length(d)>160 then raise exception 'Ungültiges Geschenk oder ungültiger Betrag'; end if;
 perform 1 from public.profiles where id in (a,p_recipient_id) order by id for update;
 if not private.ec_gift_active(a) or not private.ec_gift_active(p_recipient_id) or private.ec_gift_blocked(a,p_recipient_id) then raise exception 'Geschenk an dieses Mitglied nicht möglich'; end if;
 select * into existing from private.ec_member_gifts where sender_id=a and request_id=p_request_id;
 if found then
   if existing.recipient_id is distinct from p_recipient_id or existing.sku<>p_sku or existing.amount<>n or existing.dedication<>d then raise exception 'Geschenk-Anfrage bereits verwendet'; end if;
   return jsonb_build_object('id',existing.id,'balance',(select p.purchase_points from public.profiles p where p.id=a));
 end if;
 perform public.kaufpunkte_my_marketplace();
 select purchase_points into bal from public.profiles where id=a;
 if coalesce(bal,0)<n then raise exception 'Nicht genug Kaufpunkte'; end if;
 if p_sku='gift-points' then
   if not exists(select 1 from public.kaufpunkte_initializations where user_id=p_recipient_id) then
     update public.profiles set purchase_points=greatest(coalesce(purchase_points,0),greatest(coalesce(points,0),0)*2) where id=p_recipient_id;
     insert into public.kaufpunkte_initializations(user_id) values(p_recipient_id);
   end if;
   select coalesce(purchase_points,0) into rbal from public.profiles where id=p_recipient_id;
   if rbal::bigint+n>2147483647 then raise exception 'Betrag zu hoch'; end if;
   update public.profiles set purchase_points=rbal+n where id=p_recipient_id;
 else
   insert into public.kaufpunkte_spend_history(user_id,sku,spent) values(a,p_sku,n);
 end if;
 update public.profiles set purchase_points=bal-n where id=a;
 insert into private.ec_member_gifts(sender_id,recipient_id,sku,amount,dedication,request_id,hidden)
 values(a,p_recipient_id,p_sku,n,d,p_request_id,p_sku='gift-points') returning id into gid;
 insert into public.notifications(user_id,title,body,type) values(p_recipient_id,
 case when p_sku='gift-points' then 'Kaufpunkte-Geschenk erhalten' else 'Du hast ein Geschenk erhalten' end,
 case when p_sku='gift-points' then n::text||' Kaufpunkte wurden dir geschenkt. Details findest du im Kaufpunkte-Verlauf.' else 'Ein Mitglied hat dir ein digitales Geschenk geschickt. Schau in deine Geschenk-Vitrine.' end,'SYSTEM');
 return jsonb_build_object('id',gid,'balance',bal-n);
end $$;
create function public.ec_gift_showcase(p_member uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.ec_gift_active(auth.uid()) then raise exception 'Aktives Konto erforderlich'; end if;
 if not private.ec_gift_active(p_member) or private.ec_gift_blocked(auth.uid(),p_member) then return '[]'::jsonb; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'sku',g.sku,'dedication',g.dedication,'hidden',g.hidden,'created_at',g.created_at,'sender',private.ec_gift_identity(g.sender_id)) order by g.created_at desc),'[]'::jsonb)
 from (select * from private.ec_member_gifts where recipient_id=p_member and sku<>'gift-points'
 and (auth.uid()=p_member or (not hidden and not private.ec_gift_blocked(auth.uid(),sender_id))) order by created_at desc limit 200) g);
end $$;
create function public.ec_gift_visibility(p_gift_id uuid,p_hidden boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not private.ec_gift_active(auth.uid()) or p_hidden is null then raise exception 'Aktives Konto erforderlich'; end if;
 update private.ec_member_gifts set hidden=p_hidden where id=p_gift_id and recipient_id=auth.uid() and sku<>'gift-points';
 if not found then raise exception 'Geschenk nicht gefunden'; end if;
 return true;
end $$;
create function public.ec_gift_point_history(p_member uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.ec_gift_active(auth.uid()) or (auth.uid() is distinct from p_member and not exists(select 1 from public.profiles where id=auth.uid() and is_primary_head_admin and role::text='HEAD_ADMIN')) then raise exception 'Kaufpunkte-Verlauf ist privat'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'amount',case when g.sender_id=p_member then -g.amount else g.amount end,'date',g.created_at,'dedication',g.dedication,'member',private.ec_gift_identity(case when g.sender_id=p_member then g.recipient_id else g.sender_id end)) order by g.created_at desc),'[]'::jsonb)
 from (select * from private.ec_member_gifts where sku='gift-points' and (sender_id=p_member or recipient_id=p_member) order by created_at desc limit 200) g);
end $$;
revoke all on function public.ec_gift_recipients(text),public.ec_send_member_gift(uuid,text,integer,text,uuid),public.ec_gift_showcase(uuid),public.ec_gift_visibility(uuid,boolean),public.ec_gift_point_history(uuid) from public,anon,authenticated;
grant execute on function public.ec_gift_recipients(text),public.ec_send_member_gift(uuid,text,integer,text,uuid),public.ec_gift_showcase(uuid),public.ec_gift_visibility(uuid,boolean),public.ec_gift_point_history(uuid) to authenticated;
