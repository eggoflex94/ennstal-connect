begin;
create or replace function public.ec_operator_erasure_plan(p_actor uuid,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare blockers text[] := array[]::text[]; files jsonb; target_role text; rec record; n bigint;
begin
 if not exists(select 1 from public.profiles where id=p_actor and role::text='HEAD_ADMIN' and is_primary_head_admin is true and account_status='ACTIVE') then raise exception 'Nur der aktive Betreiber darf diesen Vorgang ausführen.';end if;
 select role::text into target_role from public.profiles where id=p_target;
 if target_role is null or not exists(select 1 from auth.users where id=p_target) then raise exception 'Konto nicht gefunden.';end if;
 if p_actor=p_target or target_role='HEAD_ADMIN' then blockers:=array_append(blockers,'Betreiber- und Hauptadmin-Konten sind geschützt.');end if;
 if exists(select 1 from public.legal_evidence_cases where target_user_id=p_target or created_by=p_target) or exists(select 1 from public.legal_evidence_messages where sender_id=p_target or receiver_id=p_target) then blockers:=array_append(blockers,'Beweissicherung vorhanden: Aufbewahrung und Freigabe zuerst prüfen.');end if;
 if exists(select 1 from public.user_reports where (reporter_id=p_target or reported_user_id=p_target) and coalesce(status,'OPEN') not in ('RESOLVED','CLOSED','REJECTED')) then blockers:=array_append(blockers,'Offene Meldungen müssen zuerst abgeschlossen werden.');end if;
 if exists(select 1 from public.forum_posts p join public.forum_replies r on r.post_id=p.id where p.author_id=p_target and r.author_id<>p_target) then blockers:=array_append(blockers,'Ein eigener Forum-Thread hat Antworten anderer Mitglieder. Bitte zuerst die gemeinsame Diskussion prüfen.');end if;
 if exists(select 1 from public.group_forum_posts p join public.group_forum_replies r on r.post_id=p.id where p.author_id=p_target and r.author_id<>p_target) then blockers:=array_append(blockers,'Ein Gruppenbeitrag hat Antworten anderer Mitglieder. Bitte zuerst die gemeinsame Diskussion prüfen.');end if;
 if exists(select 1 from public.community_groups where owner_id=p_target or created_by=p_target) then blockers:=array_append(blockers,'Das Mitglied hat eine Gruppe gegründet oder besitzt sie. Bitte zuerst die Gruppenverantwortung klären.');end if;
 -- Fail closed on all other restrictive foreign keys rather than silently deleting shared data.
 for rec in select ns.nspname as schema_name, cl.relname as table_name, at.attname as col
 from pg_catalog.pg_constraint co join pg_catalog.pg_class cl on cl.oid=co.conrelid join pg_catalog.pg_namespace ns on ns.oid=cl.relnamespace
 join pg_catalog.pg_attribute at on at.attrelid=co.conrelid and at.attnum=co.conkey[1]
 where co.contype='f' and co.confrelid in ('public.profiles'::regclass,'auth.users'::regclass)
 and co.confdeltype in ('a','r') and cardinality(co.conkey)=1 and ns.nspname in ('public','private')
 and not ((cl.relname='account_deletion_requests' and at.attname='user_id') or (cl.relname='community_group_owner_change_requests' and at.attname='proposed_owner_id') or (cl.relname='ec_daily_reward_score_credits' and at.attname='member_id'))
 loop
   execute format('select count(*) from %I.%I where %I=$1',rec.schema_name,rec.table_name,rec.col) into n using p_target;
   if n>0 then blockers:=array_append(blockers,format('Verknüpfte Verantwortung oder Unterlagen: %s (%s). Zuerst prüfen oder übertragen.',rec.table_name,n));end if;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'path',name)),'[]'::jsonb) into files from storage.objects where owner_id=p_target::text or (owner_id is null and split_part(name,'/',1)=p_target::text);
 return jsonb_build_object('eligible',cardinality(blockers)=0,'blockers',to_jsonb(blockers),'files',files);
end $$;
revoke all on function public.ec_operator_erasure_plan(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ec_operator_erasure_plan(uuid,uuid) to service_role;
create or replace function public.ec_operator_erase_account(p_actor uuid,p_target uuid,p_confirmation text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare plan jsonb; removed integer;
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
 delete from auth.users where id=p_target;
 get diagnostics removed=row_count;
 if removed<>1 or exists(select 1 from public.profiles where id=p_target) then raise exception 'Das Login und Profil konnten nicht vollständig entfernt werden.';end if;
 insert into public.admin_log(actor_id,action,details) values(p_actor,'OPERATOR_ACCOUNT_ERASURE',jsonb_build_object('result','completed','method','verified_external_request'));
 return jsonb_build_object('completed',true);
end $$;
revoke all on function public.ec_operator_erase_account(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ec_operator_erase_account(uuid,uuid,text) to service_role;
commit;