-- WhatsApp price rules + phases (3 Dec 2026, PR «قواعد السعر»).

-- 1) The phase / zone / release of a WhatsApp unit (spelled the site's way when the project has phases).
alter table public.wa_unit_inbox add column if not exists phase text;

-- 2) admin_apply_ops writes units.phase too (unit_cols gets 'phase'; nothing else changes).
do $$
declare def text;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'admin_apply_ops' and pronamespace = 'public'::regnamespace;
  if position('''brochure_url'',''phase''' in def) = 0 then
    def := regexp_replace(def, '''video_url'',''brochure_url''\]', '''video_url'',''brochure_url'',''phase'']');
    execute def;
  end if;
end $$;

-- 3) One-off: waiting copies of the same unit (same project, phase, type, bedrooms and area, from 2+ messages):
--    the newest stays, older copies become "expired" (the admin list does the same for new copies).
create table if not exists public.admin_backup_wa_dupes_20261203 as
with base as (
  select id, created_at, message_id,
    concat_ws('|', project_id::text, lower(coalesce(phase,'')), lower(coalesce(unit_type,'')), lower(coalesce(bedrooms_text,'')), round(area_sqm)::text) as k
  from public.wa_unit_inbox
  where status = 'pending' and project_id is not null and area_sqm > 0 and coalesce(unit_type,'') <> ''
),
groups as (select k from base group by k having count(distinct coalesce(message_id, id::text)) >= 2),
ranked as (
  select b.id, first_value(b.id) over w as keep_id, row_number() over w as rn
  from base b join groups g using (k)
  window w as (partition by b.k order by b.created_at desc, b.id desc)
)
select i.*, r.keep_id from public.wa_unit_inbox i join ranked r on r.id = i.id where r.rn > 1;
alter table public.admin_backup_wa_dupes_20261203 enable row level security;

update public.wa_unit_inbox i
set status = 'expired', note = 'duplicate_of:' || b.keep_id, updated_at = now()
from public.admin_backup_wa_dupes_20261203 b
where i.id = b.id and i.status = 'pending';
