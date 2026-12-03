-- /new-launches (Dec 2026): when a launch or offer goes live (project_offers insert, or turned
-- back on), tell Bing / Yandex through IndexNow right away, with the launches page and the
-- project page. Bing feeds ChatGPT search and Copilot, so the launch can show there the same day.
-- Google has no such API; it reads the sitemap, where /new-launches carries the newest offer date.
create or replace function public.project_offers_indexnow() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  project_slug text;
  urls jsonb;
begin
  if new.active is not true then return new; end if;
  if tg_op = 'UPDATE' and old.active is true then return new; end if;
  select slug into project_slug from projects where id = new.project_id;
  urls := jsonb_build_array('https://tycoons-inv.com/offers-and-launches');
  if coalesce(project_slug, '') <> '' then
    urls := urls || jsonb_build_array('https://tycoons-inv.com/projects/' || project_slug);
  end if;
  perform net.http_post(
    url := 'https://api.indexnow.org/indexnow',
    body := jsonb_build_object(
      'host', 'tycoons-inv.com',
      'key', 'aed450cd95ed460cea887dfb78d4d1ae',
      'keyLocation', 'https://tycoons-inv.com/aed450cd95ed460cea887dfb78d4d1ae.txt',
      'urlList', urls),
    headers := '{"Content-Type":"application/json"}'::jsonb -- pg_net accepts exactly this header
  );
  return new;
exception when others then
  return new; -- indexing is a bonus; never block saving the offer
end $$;

drop trigger if exists project_offers_indexnow on public.project_offers;
create trigger project_offers_indexnow after insert or update of active on public.project_offers
for each row execute function public.project_offers_indexnow();
