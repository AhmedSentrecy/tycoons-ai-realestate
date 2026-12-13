-- WhatsApp inventory rules agreed on 13 Dec 2026. NOT applied yet: run only after Ahmed's go-ahead, and in the same
-- sitting as the deploy of the two Edge Functions (wa-inbox, wa-direct): the new code reads the new columns.
-- Safe to run twice. Nothing here deletes or rewrites existing rows.
--
-- 1. Every payment plan of the message is kept with the unit (no single "chosen" plan).
-- 2. The developer's own type wording is kept beside the fixed type; a name the admin classified once is remembered.
-- 3. Repeated announcements are recognised before any model call, and reading stops at a daily cap; what did not fit
--    waits and is read by a job every 5 minutes (launches and offers first).

-- ---------- 1. columns ----------
alter table public.wa_unit_inbox add column if not exists payment_plans jsonb not null default '[]'::jsonb;
alter table public.wa_unit_inbox add column if not exists unit_type_raw text;
alter table public.units add column if not exists payment_plans jsonb not null default '[]'::jsonb;
alter table public.units add column if not exists unit_type_raw text;
comment on column public.units.payment_plans is 'Every payment plan the WhatsApp message gave for this unit: [{kind,down_payment_pct,years,discount_pct,price,later}]. starting_price is the original price before any discount.';
comment on column public.units.unit_type_raw is 'The unit type as the developer wrote it (e.g. "Quad A", "Lake House Garden"); unit_type holds the fixed type shown and searched.';

alter table public.wa_message_log add column if not exists content_key text;
create index if not exists wa_message_log_content_key_idx on public.wa_message_log (content_key, created_at desc) where content_key is not null;
create index if not exists wa_message_log_waiting_idx on public.wa_message_log (id desc) where status = 'waiting_budget';

-- ---------- 2. type names the admin classified once ----------
create table if not exists public.wa_unit_type_aliases (
  alias_key text primary key,
  alias text not null,
  developer text,
  unit_type text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.wa_unit_type_aliases enable row level security;
comment on table public.wa_unit_type_aliases is 'A developer''s own unit-type name -> the fixed type the admin chose for it (server/wa-inbox). Read and written by the Edge Function only.';

-- ---------- 3. admin_apply_ops: the two new unit columns may be written ----------
-- Copied from the live function on 13 Dec 2026; the ONLY change is 'payment_plans','unit_type_raw' at the end of unit_cols.
create or replace function public.admin_apply_ops(ops jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  unit_cols constant text[] := array['project_id','project_name','developer','location','unit_type','bedrooms_text',
    'area_sqm','starting_price','down_payment_text','installments_text','delivery_text','finishing',
    'availability_status','description','image_url','gallery_urls','video_url','brochure_url','phase',
    'payment_plans','unit_type_raw'];
  media_cols constant text[] := array['image_url','gallery_urls','video_url','brochure_url'];
  project_cols constant text[] := array['name','developer','location','slug','status','description','hero_text','seo_title','seo_description','min_price','area_group','sub_area','finishing'];
  project_edit_cols constant text[] := array['name','developer','location','description','hero_text','seo_title','seo_description',
    'down_payment_text','installments_text','delivery_text','area_group','sub_area','finishing'];
  item jsonb; vals jsonb; cols text[]; sets text; new_id uuid; affected integer;
  created integer := 0; updated integer := 0; deleted integer := 0; created_ids jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(ops) <> 'array' then raise exception 'ops must be an array'; end if;
  for item in select value from jsonb_array_elements(ops) loop
    vals := coalesce(item->'values', '{}'::jsonb);
    if item->>'op' = 'media' then
      select array_agg(k) into cols from jsonb_object_keys(vals) k where k = any(media_cols);
      if cols is null then continue; end if;
      select string_agg(format('%I = (jsonb_populate_record(null::public.%I, $1)).%I', c,
        case when item->>'entity' = 'project' then 'projects' else 'units' end, c), ', ') into sets from unnest(cols) c;
      execute format('update public.%I set %s where id = $2', case when item->>'entity' = 'project' then 'projects' else 'units' end, sets)
        using vals, (item->>'id')::uuid;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'not_found:%', item->>'id'; end if;
      updated := updated + 1;
    elsif item->>'op' = 'create' then
      select array_agg(k) into cols from jsonb_object_keys(vals) k where k = any(unit_cols);
      if cols is null or not ('project_id' = any(cols)) then raise exception 'create_requires_project_id'; end if;
      execute format('insert into public.units (%s) select %s from jsonb_populate_record(null::public.units, $1) returning id',
        (select string_agg(format('%I', c), ', ') from unnest(cols) c), (select string_agg(format('%I', c), ', ') from unnest(cols) c))
        using vals into new_id;
      created := created + 1; created_ids := created_ids || to_jsonb(new_id);
    elsif item->>'op' = 'project_create' then
      select array_agg(k) into cols from jsonb_object_keys(vals) k where k = any(project_cols);
      if cols is null or not ('name' = any(cols)) then raise exception 'project_requires_name'; end if;
      execute format('insert into public.projects (%s) select %s from jsonb_populate_record(null::public.projects, $1) returning id',
        (select string_agg(format('%I', c), ', ') from unnest(cols) c), (select string_agg(format('%I', c), ', ') from unnest(cols) c))
        using vals into new_id;
      created := created + 1; created_ids := created_ids || to_jsonb(new_id);
    elsif item->>'op' = 'project_update' then
      select array_agg(k) into cols from jsonb_object_keys(vals) k where k = any(project_edit_cols);
      if cols is null then continue; end if;
      select string_agg(format('%I = (jsonb_populate_record(null::public.projects, $1)).%I', c, c), ', ') into sets from unnest(cols) c;
      execute format('update public.projects set %s where id = $2', sets) using vals, (item->>'id')::uuid;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'not_found:%', item->>'id'; end if;
      update public.units u set
        project_name = case when vals ? 'name' then p.name else u.project_name end,
        developer = case when vals ? 'developer' then p.developer else u.developer end,
        location = case when vals ? 'location' then p.location else u.location end
      from public.projects p
      where p.id = (item->>'id')::uuid and u.project_id = p.id and (vals ? 'name' or vals ? 'developer' or vals ? 'location');
      updated := updated + 1;
    elsif item->>'op' = 'project_delete' then
      delete from public.projects where id = (item->>'id')::uuid;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'not_found:%', item->>'id'; end if;
      deleted := deleted + 1;
    elsif item->>'op' = 'update' then
      select array_agg(k) into cols from jsonb_object_keys(vals) k where k = any(unit_cols);
      if cols is null then continue; end if;
      select string_agg(format('%I = (jsonb_populate_record(null::public.units, $1)).%I', c, c), ', ') into sets from unnest(cols) c;
      execute format('update public.units set %s where id = $2', sets) using vals, (item->>'id')::uuid;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'not_found:%', item->>'id'; end if;
      updated := updated + 1;
    elsif item->>'op' = 'delete' then
      delete from public.units where id = (item->>'id')::uuid;
      get diagnostics affected = row_count;
      if affected = 0 then raise exception 'not_found:%', item->>'id'; end if;
      deleted := deleted + 1;
    else raise exception 'unknown_op:%', item->>'op';
    end if;
  end loop;
  return jsonb_build_object('created', created, 'updated', updated, 'deleted', deleted, 'created_ids', created_ids);
end; $function$;
-- As on the live function: only the service role (the Edge Functions) may call it.
revoke all on function public.admin_apply_ops(jsonb) from public, anon, authenticated;
grant execute on function public.admin_apply_ops(jsonb) to service_role;

-- ---------- 4. settings (the admin can change them; an existing value is kept) ----------
insert into public.media_admin_settings (key, value) values
  ('wa_reader_daily_cap', '3.5'),     -- US dollars a day for everything WhatsApp asks of Claude; 15% of it is kept for launches and offers
  ('wa_reader_mode', 'two_step'),     -- two_step: small model reads, strong model re-reads what fails the checks | strong | light
  ('wa_research_scope', 'new_names')  -- new_names: web research only for a new project name | all: also unit doubts and unsure drafts
on conflict (key) do nothing;

-- ---------- 5. every 5 minutes: read what waited for room in the day's cap ----------
-- Same pattern and the same key as the wa-projects-research job. The function answers at once and reads in the background.
select cron.unschedule(jobid) from cron.job where jobname = 'wa-direct-drain';
select cron.schedule(
  'wa-direct-drain',
  '*/5 * * * *',
  $$select net.http_post(
      url := 'https://coqnjymekrkoausiiytm.supabase.co/functions/v1/wa-direct',
      body := jsonb_build_object('action', 'drain'),
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-intake-key', (select value from public.media_admin_settings where key = 'wa_inbox_key')),
      timeout_milliseconds := 5000
  );$$
);

-- ---------- 6. switches per kind of reading, and what each costs ----------
-- «قراية الصور» / «قراية الشيتات» in the admin (on by default). «البحث على النت» is wa_research_mode (off / normal).
insert into public.media_admin_settings (key, value) values ('wa_read_images', 'on'), ('wa_read_sheets', 'on')
on conflict (key) do nothing;

-- What WhatsApp asked of Claude, per Cairo day and per kind: image / sheet / pdf / text (first reading and the strong
-- model's re-check), research, and the rest. Read it with: select * from public.wa_usage_daily order by day desc;
create or replace view public.wa_usage_daily
with (security_invoker = true) as
select
  (created_at at time zone 'Africa/Cairo')::date as day,
  case
    when source like 'wa_reader_%' then regexp_replace(substr(source, 11), '_check$', '')
    when source = 'wa_research' then 'research'
    else source
  end as kind,
  count(*) filter (where source not like '%_check') as first_reads,
  count(*) filter (where source like 'wa_reader_%_check') as second_reads,
  coalesce(sum(input_tokens), 0) as input_tokens,
  coalesce(sum(output_tokens), 0) as output_tokens,
  coalesce(sum(web_searches), 0) as web_searches,
  round(sum(cost_usd)::numeric, 2) as usd
from public.ai_usage
where source like 'wa\_%'
group by 1, 2;
revoke all on public.wa_usage_daily from anon, authenticated;
comment on view public.wa_usage_daily is 'Claude spend of the WhatsApp automation per Cairo day and kind of reading (13 Dec 2026).';
