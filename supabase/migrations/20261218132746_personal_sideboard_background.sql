-- Private, paid cosmetic extension. Existing buy RPC handles permanent DECORATION purchases.
create table public.personal_sideboard_backgrounds (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 enabled boolean not null default false,
 position_x smallint not null default 50 check (position_x between 0 and 100),
 position_y smallint not null default 50 check (position_y between 0 and 100),
 image_strength smallint not null default 18 check (image_strength between 8 and 24),
 updated_at timestamptz not null default now()
);
alter table public.personal_sideboard_backgrounds enable row level security;
revoke all on public.personal_sideboard_backgrounds from public, anon, authenticated;
grant select,insert,update on public.personal_sideboard_backgrounds to authenticated;

create policy "sideboard own purchased settings read" on public.personal_sideboard_backgrounds for select to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));
create policy "sideboard own purchased settings insert" on public.personal_sideboard_backgrounds for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));
create policy "sideboard own purchased settings update" on public.personal_sideboard_backgrounds for update to authenticated
using (user_id=(select auth.uid()) and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'))
with check (user_id=(select auth.uid()) and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('personal-sideboard-backgrounds','personal-sideboard-backgrounds',false,5242880,array['image/jpeg']);

create policy "sideboard own purchased image read" on storage.objects for select to authenticated
using (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));
create policy "sideboard own purchased image insert" on storage.objects for insert to authenticated
with check (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));
create policy "sideboard own purchased image update" on storage.objects for update to authenticated
using (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'))
with check (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));
create policy "sideboard own purchased image delete" on storage.objects for delete to authenticated
using (bucket_id='personal-sideboard-backgrounds' and name=(select auth.uid())::text || '/background.jpg' and exists(select 1 from public.kaufpunkte_purchases k where k.user_id=(select auth.uid()) and k.sku='sideboard-background'));

-- Keep invisible until the matching frontend is deployed and verified.
insert into public.kaufpunkte_catalog(sku,title,description,price,kind,active)
values ('sideboard-background','Eigener Sideboard-Hintergrund','Einmal freischalten, eigenes Bild privat hochladen, Ausschnitt und Bildstärke ändern oder zur Bergskizze zurückkehren.',500,'DECORATION',false);
