-- Graphit: existing layouts remain unchanged; ownership is mandatory.
ALTER TABLE public.profiles DROP CONSTRAINT profiles_layout_allowed, ADD CONSTRAINT profiles_layout_allowed CHECK ((profile_layout = ANY (ARRAY['standard'::text, 'theme-red'::text, 'theme-alpine'::text, 'theme-blue'::text, 'theme-teal'::text, 'theme-violet'::text, 'theme-copper'::text, 'theme-aurora'::text, 'theme-neon-pink'::text, 'theme-neon'::text, 'theme-graphite'::text])));
CREATE OR REPLACE FUNCTION public.enforce_profile_layout_unlock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_required_hours integer;
begin
 if new.profile_layout is not distinct from old.profile_layout then return new; end if;
 if new.profile_layout='standard' then return new; end if;
 if new.profile_layout='theme-graphite' then
  if exists(select 1 from public.kaufpunkte_purchases where user_id=new.id and sku='theme-graphite') then return new; end if;
  raise exception 'Graphit muss zuerst im Marktplatz freigeschaltet werden.';
 end if;
 if new.profile_layout in ('theme-red','theme-blue','theme-neon','theme-alpine','theme-teal','theme-violet','theme-copper','theme-aurora') then return new; end if;
 if new.profile_layout='theme-neon-pink' and coalesce(new.points,0)>=1000 then return new; end if;
 if new.role::text in ('HEAD_ADMIN','ADMIN','SUPPORTER') or new.account_badge='BUSINESS' then return new; end if;
 if exists(select 1 from public.kaufpunkte_purchases where user_id=new.id and sku=new.profile_layout) then return new; end if;
 v_required_hours := case new.profile_layout
 when 'alpine' then 5 when 'aurora' then 20 when 'ocean' then 35 when 'slate' then 50
 when 'ember' then 70 when 'redwood' then 90 when 'lavender' then 110
 when 'midnight' then 130 when 'sunrise' then 150 when 'neon' then 180
 else 2147483647 end;
 if coalesce(new.total_online_seconds,0)::bigint >= v_required_hours::bigint * 3600 then return new; end if;
 raise exception 'Layout erst durch Onlinezeit oder Kaufpunkte-Kauf freischalten.';
end $function$
;
INSERT INTO public.kaufpunkte_catalog(sku,title,description,price,kind,active) VALUES ('theme-graphite','Graphit – Hellgrau & Anthrazit','Helle Flächen, anthrazitfarbene Navigation, dezente Kontraste und passendes Ennstal-Connect-Logo.',100,'LAYOUT',false) ON CONFLICT (sku) DO NOTHING;
