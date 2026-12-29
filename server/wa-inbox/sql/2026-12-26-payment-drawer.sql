-- The payment drawer fills itself (26 Dec 2026). Adds one table and two functions; nothing existing is changed.
-- wa_payment_reads: one row per developer message read for its payment, what was filed from it and what was held, why.
create table if not exists public.wa_payment_reads (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  message_log_id bigint not null unique references public.wa_message_log(id) on delete cascade,
  state text not null check (state in ('reading', 'filed', 'held', 'nothing', 'error')),
  plans jsonb,
  filed jsonb not null default '[]',
  held jsonb not null default '[]',
  error text,
  told_at timestamptz
);
create index if not exists wa_payment_reads_untold on public.wa_payment_reads (id) where state = 'filed' and told_at is null;
alter table public.wa_payment_reads enable row level security;

-- Adds the plans of one place, confirms them and writes them everywhere, or does nothing at all.
create or replace function public.payment_auto_apply(p_project uuid, p_phase text, p_types text[], p_plans jsonb, p_log bigint, p_by text, p_note text)
returns jsonb language plpgsql set search_path to '' as $$
declare plan jsonb; step jsonb; v_id bigint; v_ids bigint[] := '{}'; done jsonb; synced jsonb; pos int;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_plans) <> 'array' or jsonb_array_length(p_plans) = 0 then raise exception 'no plans'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payauto' || p_project::text, 0));
  if exists (select 1 from public.project_payment_plans p where p.project_id = p_project and p.status = 'confirmed' and p.kind = 'base' and p.method = 'installments'
      and (p.phase = '' or coalesce(p_phase, '') = '' or public.phase_key(p_project, p.phase) = public.phase_key(p_project, p_phase))
      and (p.unit_types = '{}' or coalesce(p_types, '{}') = '{}' or exists (select 1 from unnest(p.unit_types) a, unnest(p_types) b where public.unit_type_key(a) = public.unit_type_key(b)))) then
    raise exception 'a plan is already confirmed for this place';
  end if;
  for plan in select * from jsonb_array_elements(p_plans) loop
    insert into public.project_payment_plans (project_id, phase, unit_types, kind, method, years, status, source, source_note)
      values (p_project, coalesce(p_phase, ''), coalesce(p_types, '{}'), 'base', 'installments', (plan->>'years')::numeric, 'proposed', 'whatsapp', p_note) returning id into v_id;
    pos := 0;
    for step in select * from jsonb_array_elements(plan->'steps') loop
      pos := pos + 1;
      insert into public.project_payment_steps (plan_id, position, pct, timing, after_months, every_months, equal_installments)
        values (v_id, pos, (step->>'pct')::numeric, step->>'timing', (step->>'after_months')::int, (step->>'every_months')::int, (step->>'equal_installments')::boolean);
    end loop;
    v_ids := v_ids || v_id;
  end loop;
  done := public.confirm_payment_plans(v_ids, p_by);
  if jsonb_array_length(done->'confirmed') <> cardinality(v_ids) then raise exception 'not confirmed: %', left((done->'failed')::text || (done->'needs_review')::text, 300); end if;
  synced := done->'synced'->0;
  -- a plan for the whole project that some available unit does not follow is not the project's plan
  if coalesce(p_phase, '') = '' and coalesce(p_types, '{}') = '{}' and coalesce((synced->>'units_different_plan')::int, 0) > 0 then
    raise exception '% units have another plan', synced->>'units_different_plan'; end if;
  insert into public.payment_auto_confirm_log (project_id, plan_id, run, source_log, note)
    select p_project, x, (synced->>'run')::uuid, p_log, synced::text from unnest(v_ids) x;
  return jsonb_build_object('plans', to_jsonb(v_ids), 'synced', synced);
end $$;

-- Takes back plans that payment_auto_apply confirmed: every place it wrote gets its old text, and the plans are closed.
create or replace function public.payment_auto_undo(p_plans bigint[])
returns int language plpgsql set search_path to '' as $$
declare r record; n int := 0;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  for r in select distinct run from public.payment_auto_confirm_log where plan_id = any (p_plans) and undone_at is null and run is not null loop
    n := n + public.undo_payment_sync(r.run);
  end loop;
  update public.project_payment_plans set status = 'retired' where id = any (p_plans) and status = 'confirmed'
    and exists (select 1 from public.payment_auto_confirm_log l where l.plan_id = project_payment_plans.id);
  update public.payment_auto_confirm_log set undone_at = now() where plan_id = any (p_plans) and undone_at is null;
  return n;
end $$;
