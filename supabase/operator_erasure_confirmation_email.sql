create table private.ec_erasure_email_outbox (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 email_address text,
 source text not null check(source in ('automatic','manual')),
 state text not null default 'PENDING' check(state in ('PENDING','SENDING','ACCEPTED','FAILED')),
 attempts integer not null default 0,
 request_id bigint,
 first_attempt_at timestamptz,
 last_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 check((state in ('PENDING','SENDING') and email_address is not null) or (state in ('ACCEPTED','FAILED') and email_address is null))
);
alter table private.ec_erasure_email_outbox enable row level security;
revoke all on private.ec_erasure_email_outbox from public,anon,authenticated;
create index ec_erasure_email_pending_idx on private.ec_erasure_email_outbox(next_attempt_at) where state in ('PENDING','SENDING');

create or replace function private.ec_finish_erasure_email(p_id uuid,p_success boolean,p_reason text)
returns void language plpgsql security definer set search_path='' as $f$
declare item record;
begin
 update private.ec_erasure_email_outbox set state=case when p_success then 'ACCEPTED' else 'FAILED' end,email_address=null,finished_at=now()
 where id=p_id and state in ('PENDING','SENDING') returning * into item;
 if found then
 insert into public.admin_log(actor_id,action,details) values(item.actor_id,case when p_success then 'ACCOUNT_ERASURE_EMAIL_ACCEPTED' else 'ACCOUNT_ERASURE_EMAIL_FAILED' end,jsonb_build_object('result',case when p_success then 'accepted' else 'failed' end,'source',item.source,'mail_reference',item.id,'reason',p_reason));
 end if;
end $f$;
revoke all on function private.ec_finish_erasure_email(uuid,boolean,text) from public,anon,authenticated;

create or replace function private.ec_process_erasure_emails()
returns void language plpgsql security definer set search_path='' as $f$
declare api_key text; sender text; item record; response record; req bigint; response_code text; provider_id text;
begin
 if not pg_try_advisory_xact_lock(hashtext('ec-erasure-email-worker')) then return; end if;
 for item in select * from private.ec_erasure_email_outbox where state='SENDING' for update loop
  select * into response from net._http_response where id=item.request_id;
  if found then
   response_code:=null;provider_id:=null;
   begin
    response_code:=(response.content::jsonb)->>'code';
    if response.status_code between 200 and 299 then provider_id:=(response.content::jsonb)->>'messageId'; end if;
   exception when others then null;end;
   if provider_id is not null or (response_code='duplicate_parameter' and item.first_attempt_at>now()-interval '13 minutes') then
    perform private.ec_finish_erasure_email(item.id,true,'Maildienst hat den Versandauftrag angenommen.');
   elsif item.attempts>=5 or item.first_attempt_at<=now()-interval '13 minutes' or (response.status_code between 400 and 499 and response.status_code not in (408,409,429)) then
    perform private.ec_finish_erasure_email(item.id,false,'Maildienst meldet einen Versandfehler; keine Zustellung bestätigt.');
   else
    update private.ec_erasure_email_outbox set state='PENDING',next_attempt_at=now()+interval '1 minute' where id=item.id;
   end if;
  elsif item.last_attempt_at<now()-interval '2 minutes' then
   if item.attempts>=5 or item.first_attempt_at<=now()-interval '13 minutes' then
    perform private.ec_finish_erasure_email(item.id,false,'Versandantwort fehlt; keine Zustellung bestätigt.');
   else update private.ec_erasure_email_outbox set state='PENDING',next_attempt_at=now()+interval '1 minute' where id=item.id;
   end if;
  end if;
 end loop;
 for item in select * from private.ec_erasure_email_outbox where state='PENDING' and (created_at<now()-interval '24 hours' or first_attempt_at<now()-interval '13 minutes') for update loop
  perform private.ec_finish_erasure_email(item.id,false,'Versandfrist abgelaufen; keine Zustellung bestätigt.');
 end loop;
 delete from private.ec_erasure_email_outbox where state in ('ACCEPTED','FAILED') and finished_at<now()-interval '30 days';
 select decrypted_secret into api_key from vault.decrypted_secrets where name='ec_brevo_api_key' limit 1;
 select decrypted_secret into sender from vault.decrypted_secrets where name='ec_mail_from' limit 1;
 if nullif(btrim(api_key),'') is null or nullif(btrim(sender),'') is null then return;end if;
 for item in select * from private.ec_erasure_email_outbox where state='PENDING' and next_attempt_at<=now() order by created_at limit 5 for update skip locked loop
  req:=net.http_post(url:='https://api.brevo.com/v3/smtp/email',headers:=jsonb_build_object('api-key',api_key,'Content-Type','application/json','Accept','application/json'),body:=jsonb_build_object(
   'sender',jsonb_build_object('name','Ennstal Connect','email',sender),
   'to',jsonb_build_array(jsonb_build_object('email',item.email_address)),
   'subject','Bestätigung deiner Kontolöschung bei Ennstal Connect',
   'textContent',E'Hallo,\n\nwir bestätigen dir, dass dein Mitgliedskonto bei Ennstal Connect dauerhaft gelöscht wurde. Dein bisheriger Login ist nicht mehr verfügbar. Die zugehörigen aktiven Kontodaten wurden entfernt. Gesetzlich aufzubewahrende Unterlagen und technisch bedingte Sicherungskopien können davon ausgenommen sein.\n\nSolltest du Fragen haben, wende dich bitte an den Kontaktbereich unter https://ennstal-connect.com.\n\nDein Ennstal Connect Team',
   'headers',jsonb_build_object('idempotencyKey',item.id::text)),timeout_milliseconds:=15000);
  update private.ec_erasure_email_outbox set state='SENDING',request_id=req,attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),last_attempt_at=now() where id=item.id;
 end loop;
end $f$;
revoke all on function private.ec_process_erasure_emails() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.ec_operator_erase_account(p_actor uuid, p_target uuid, p_confirmation text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare plan jsonb; removed integer; recipient text; mail_id uuid;
begin
 if p_confirmation is distinct from 'KONTO ENDGÜLTIG LÖSCHEN' then raise exception 'Sicherheitsbestätigung fehlt.';end if;
 -- Lock target so concurrent account changes cannot silently change the target.
 perform 1 from public.profiles where id=p_target for update;
 plan:=public.ec_operator_erasure_plan(p_actor,p_target);
 if not (plan->>'eligible')::boolean then raise exception 'Löschung gesperrt: %',plan->'blockers';end if;
 if jsonb_array_length(plan->'files')>0 then raise exception 'Es sind noch zugeordnete Dateien vorhanden.';end if;
 delete from public.account_deletion_requests where user_id=p_target;
 delete from public.community_group_owner_change_requests where proposed_owner_id=p_target;
 delete from public.ec_daily_reward_score_credits where member_id=p_target;
 delete from public.ec_rate_limit_events where user_id=p_target;
 delete from public.kaufpunkte_reconciliation_backup_20261008 where user_id=p_target;
 delete from public.pending_privileged_actions where target_id=p_target;
 delete from private.ec_region_merge_20261216 where source_table in ('profiles','profiles_photographer') and row_key=p_target;
 delete from public.alpenraum_merge_backup where (source_table='profiles' and row_data->>'id'=p_target::text)
 or row_data->>'user_id'=p_target::text or row_data->>'author_id'=p_target::text
 or row_data->>'created_by'=p_target::text or row_data->>'owner_id'=p_target::text;
 update public.alpenraum_merge_backup set row_data=row_data-'edited_by' where row_data->>'edited_by'=p_target::text;
 update public.alpenraum_merge_backup set row_data=row_data-'assigned_by' where row_data->>'assigned_by'=p_target::text;
 update public.alpenraum_merge_backup set row_data=row_data-'featured_by' where row_data->>'featured_by'=p_target::text;
 -- Public discussion replies and private user links are removed by the existing foreign-key cascades.
 -- Shared operational records with nullable attribution remain unattributed; protected records block erasure.
 update public.admin_logs set target_id=null where target_id=p_target;
 update public.head_admin_forum_audit_log set target_id=null where target_id=p_target;
 select nullif(btrim(email),'') into recipient from auth.users where id=p_target;
 delete from auth.users where id=p_target;
 get diagnostics removed=row_count;
 if removed<>1 or exists(select 1 from public.profiles where id=p_target) then raise exception 'Das Login und Profil konnten nicht vollständig entfernt werden.';end if;
 if recipient is not null then
   insert into private.ec_erasure_email_outbox(actor_id,email_address,source) values(p_actor,recipient,'automatic') returning id into mail_id;
 end if;
 insert into public.admin_log(actor_id,action,details) values(p_actor,'OPERATOR_ACCOUNT_ERASURE',jsonb_strip_nulls(jsonb_build_object('result','completed','method','verified_external_request','email_status',case when mail_id is null then 'not_available' else 'queued' end,'mail_reference',mail_id)));
 return jsonb_build_object('completed',true,'email_status',case when mail_id is null then 'not_available' else 'queued' end);
end $function$;
revoke all on function public.ec_operator_erase_account(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ec_operator_erase_account(uuid,uuid,text) to service_role;
select cron.schedule('ec-account-erasure-emails','* * * * *','select private.ec_process_erasure_emails();');
