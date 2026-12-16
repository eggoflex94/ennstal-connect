begin;
create policy community_requests_operator_delete on public.community_requests for delete to authenticated
using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_primary_head_admin is true and p.role::text='HEAD_ADMIN' and p.account_status='ACTIVE'));
grant delete on public.community_requests to authenticated;
commit;