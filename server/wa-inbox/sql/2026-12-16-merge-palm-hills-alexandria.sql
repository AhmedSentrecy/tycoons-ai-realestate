-- Palm Hills Alexandria has two project rows (same project, two spellings). One page stays:
--   child  8237b13a… palm-hills-alexandria--palm-hills                (8 units, details card, no page text)
--   master 8697ffe1… palmhills-alexandria--palm-hills-developments    (7 units, page text, photos, Arabic title)
-- 7 of the child's 8 units are the same unit codes as the master's, so they are hidden (not deleted);
-- ALX-2911-D exists only on the child and moves over. The old URL then 301s through projects.merged_into.
begin;

create table if not exists public.admin_backup_palm_alex_units_20261216 as
  select * from public.units where project_id in ('8237b13a-0325-4929-accb-c86ead135d76', '8697ffe1-187c-41ed-8289-4f0aa72e00f1');
create table if not exists public.admin_backup_palm_alex_projects_20261216 as
  select * from public.projects where id in ('8237b13a-0325-4929-accb-c86ead135d76', '8697ffe1-187c-41ed-8289-4f0aa72e00f1');
create table if not exists public.admin_backup_palm_alex_experts_20261216 as
  select * from public.project_experts where project_id = '8237b13a-0325-4929-accb-c86ead135d76';
alter table public.admin_backup_palm_alex_units_20261216 enable row level security;
alter table public.admin_backup_palm_alex_projects_20261216 enable row level security;
alter table public.admin_backup_palm_alex_experts_20261216 enable row level security;

update public.units c set availability_status = 'review_only'
where c.project_id = '8237b13a-0325-4929-accb-c86ead135d76'
  and exists (
    select 1 from public.units m
    where m.project_id = '8697ffe1-187c-41ed-8289-4f0aa72e00f1'
      and substring(m.description from 'Unit Code: ([^ |]+)') = substring(c.description from 'Unit Code: ([^ |]+)'));

select public.merge_project('8237b13a-0325-4929-accb-c86ead135d76', '8697ffe1-187c-41ed-8289-4f0aa72e00f1', null);

-- The master had no details card: the child's card moves to it instead of being archived.
update public.project_experts
set project_id = '8697ffe1-187c-41ed-8289-4f0aa72e00f1', slug = 'palmhills-alexandria--palm-hills-developments', status = 'active', updated_at = now()
where project_id = '8237b13a-0325-4929-accb-c86ead135d76';
update public.editorial_articles set project_id = '8697ffe1-187c-41ed-8289-4f0aa72e00f1'
where project_id = '8237b13a-0325-4929-accb-c86ead135d76';
update public.projects set name = 'Palm Hills Alexandria' where id = '8697ffe1-187c-41ed-8289-4f0aa72e00f1';

commit;
