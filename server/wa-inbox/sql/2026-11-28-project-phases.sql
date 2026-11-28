-- Project phases (Ahmed, 28 Nov 2026): Developer → Project (compound) → Phase.
-- A phase is not a project of its own: its units belong to the main project and carry the phase name.
-- A phase row that had its own page stays in projects with merged_into = the main project, so its old URL
-- redirects (301) to the main project's page; rows without a page are removed after their links move.

alter table public.projects add column if not exists merged_into uuid references public.projects(id) on delete set null;
alter table public.units add column if not exists phase text;
create index if not exists projects_merged_into_idx on public.projects (merged_into) where merged_into is not null;

create table if not exists public.project_phases (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  aliases text[] not null default '{}',
  from_project_id uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists project_phases_name_idx on public.project_phases (project_id, lower(name));
alter table public.project_phases enable row level security;
drop policy if exists project_phases_read on public.project_phases;
create policy project_phases_read on public.project_phases for select to anon, authenticated using (true);
comment on table public.project_phases is 'Phases of a main project (e.g. Sarai → S1). Units carry the phase in units.phase.';

-- «ربط المراحل»: the admin answers yes / no; yes runs merge_project.
create table if not exists public.project_link_questions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('phase', 'same', 'new_master', 'alias')),
  child_id uuid references public.projects(id) on delete cascade,
  child_name text not null,
  master_id uuid references public.projects(id) on delete cascade,
  master_name text not null,
  phase text,
  question text not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'yes', 'no')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (child_name, master_name)
);
alter table public.project_link_questions enable row level security;

/** Moves everything of p_child to p_master. p_phase: the child's phase name inside the master (null = same project). */
create or replace function public.merge_project(p_child uuid, p_master uuid, p_phase text default null)
returns void language plpgsql security definer set search_path = public as $$
declare child_slug text;
begin
  if p_child = p_master then raise exception 'same_project'; end if;
  if p_phase is not null and btrim(p_phase) <> '' then
    insert into project_phases (project_id, name, from_project_id) values (p_master, btrim(p_phase), p_child)
    on conflict (project_id, lower(name)) do nothing;
    update units set phase = coalesce(phase, btrim(p_phase)) where project_id = p_child;
  end if;
  update units set project_id = p_master where project_id = p_child;
  update project_phases set project_id = p_master where project_id = p_child
    and not exists (select 1 from project_phases x where x.project_id = p_master and lower(x.name) = lower(project_phases.name));
  update wa_unit_inbox set project_id = p_master where project_id = p_child;
  update wa_unit_inbox set suggested_project_id = p_master where suggested_project_id = p_child;
  update wa_project_aliases set project_id = p_master where project_id = p_child;
  update wa_project_drafts set project_id = p_master where project_id = p_child;
  update wa_project_updates set project_id = p_master where project_id = p_child;
  update wa_photo_check_usage set project_id = p_master where project_id = p_child;
  update wa_photo_suggestions set project_id = p_master where project_id = p_child;
  delete from wa_photo_checks where project_id = p_child and exists (select 1 from wa_photo_checks m where m.project_id = p_master);
  update wa_photo_checks set project_id = p_master where project_id = p_child;
  update project_offers set project_id = p_master where project_id = p_child;
  update sales_facts set project_id = p_master where project_id = p_child;
  -- The main project's details card is the one that stays; a phase's own card is archived.
  update project_experts set status = 'archived', updated_at = now() where project_id = p_child;
  select slug into child_slug from projects where id = p_child;
  if coalesce(btrim(child_slug), '') = '' then
    update editorial_articles set project_id = p_master where project_id = p_child;
    delete from projects where id = p_child;
  else
    update projects set merged_into = p_master, status = 'merged', last_updated_at = now() where id = p_child;
  end if;
end $$;
revoke all on function public.merge_project(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.merge_project(uuid, uuid, text) to service_role;
