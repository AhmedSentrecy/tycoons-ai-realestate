-- Offers and choices beside a project's payment plan (26 Dec 2026, Ahmed: "ليه لو عرض مؤقت ميتكتبش؟" ... "اه عدل طبعا").
-- Adds three columns and two functions; replaces payment_auto_apply, payment_auto_undo and payment_plans_now. No row is deleted or changed here.
alter table public.wa_payment_reads
  add column if not exists waiting jsonb not null default '[]',
  add column if not exists waits text check (waits in ('base', 'end')),
  add column if not exists told int not null default 0;
create index if not exists wa_payment_reads_waits on public.wa_payment_reads (id) where waits is not null;

-- One offer (kind 'offer', with its last day) or one standing choice with a discount (kind 'option', kept as a base plan with
-- discount_pct) beside a confirmed plan of the same place. Without that plan it does nothing.
create or replace function public.payment_auto_extra(p_project uuid, p_kind text, p_phase text, p_types text[], p_plan jsonb, p_replaces bigint, p_log bigint, p_by text, p_note text)
returns jsonb language plpgsql set search_path to '' as $$
declare b public.project_payment_plans; v_id bigint; n int; step jsonb; pos int := 0; v_phase text := coalesce(p_phase, ''); v_types text[] := coalesce(p_types, '{}');
  v_until date := (p_plan->>'until')::date; v_more numeric := coalesce((p_plan->>'more')::numeric, 0); v_discount numeric := coalesce((p_plan->>'discount')::numeric, 0);
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  if p_kind not in ('offer', 'option') then raise exception 'offer or option?'; end if;
  if p_kind = 'offer' and (v_until is null or v_until < (now() at time zone 'Africa/Cairo')::date) then raise exception 'an offer needs a last day that has not passed'; end if;
  if p_kind = 'option' and (v_discount <= 0 or v_until is not null) then raise exception 'a choice has a discount and no last day'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payauto' || p_project::text, 0));
  -- the plan it stands beside: the same place for a choice, a place that covers it for an offer; the closest one
  with c as (
    select p.*, (btrim(p.phase) <> '')::int * 2 + (p.unit_types <> '{}')::int as score,
      (btrim(p.phase) = '') = (btrim(v_phase) = '') and (btrim(p.phase) = '' or public.phase_key(p_project, p.phase) = public.phase_key(p_project, v_phase)) same_phase,
      array(select distinct public.unit_type_key(t) from unnest(p.unit_types) t order by 1) mine, array(select distinct public.unit_type_key(t) from unnest(v_types) t order by 1) its
    from public.project_payment_plans p where p.project_id = p_project and p.status = 'confirmed' and p.kind = 'base' and p.method = 'installments' and p.discount_pct = 0),
  f as (select c.id, c.score, c.years from c where case when p_kind = 'option' then c.same_phase and c.mine = c.its
      else (btrim(c.phase) = '' or c.same_phase) and (c.mine = '{}' or (c.its <> '{}' and c.its <@ c.mine)) end)
  select f.id, count(*) over () into v_id, n from f where f.score = (select max(score) from f) order by f.years desc, f.id limit 1;
  if v_id is null then raise exception 'no confirmed plan for this place'; end if;
  select * into b from public.project_payment_plans where id = v_id;
  if v_more > 0 and n > 1 then raise exception 'years added to which of % plans?', n; end if;
  if v_more > 0 and (select count(*) from public.project_payment_steps where plan_id = b.id and timing = 'installments' and span_months is null) <> 1 then
    raise exception 'the plan is in stages: the offer needs its own schedule'; end if;

  insert into public.project_payment_plans (project_id, phase, unit_types, kind, base_plan_id, method, years, discount_pct, valid_until, status, source, source_note, replaces_id)
    values (p_project, v_phase, v_types, case when p_kind = 'offer' then 'offer' else 'base' end, case when p_kind = 'offer' then b.id end, 'installments',
      case when v_more > 0 then b.years + v_more else (p_plan->>'years')::numeric end, v_discount, v_until, 'proposed', 'whatsapp', p_note, p_replaces) returning id into v_id;
  if v_more > 0 then
    insert into public.project_payment_steps (plan_id, position, pct, timing, after_months, every_months, equal_installments, starts_after_months, starts_on_delivery)
      select v_id, position, pct, timing, after_months, every_months, equal_installments, starts_after_months, starts_on_delivery from public.project_payment_steps where plan_id = b.id;
  else
    for step in select * from jsonb_array_elements(p_plan->'steps') loop
      pos := pos + 1;
      insert into public.project_payment_steps (plan_id, position, pct, timing, after_months, every_months, equal_installments)
        values (v_id, pos, (step->>'pct')::numeric, step->>'timing', (step->>'after_months')::int, (step->>'every_months')::int, (step->>'equal_installments')::boolean);
    end loop;
  end if;
  perform public.confirm_payment_plan(v_id, p_by);
  insert into public.payment_auto_confirm_log (project_id, plan_id, source_log, note) values (p_project, v_id, p_log, p_kind);
  return jsonb_build_object('plan', v_id, 'beside', b.id);
end $$;

-- Moves the last day of a confirmed offer ("العرض اتمد"), and moves it back.
create or replace function public.payment_auto_until(p_plan bigint, p_until date, p_log bigint)
returns date language plpgsql set search_path to '' as $$
declare p public.project_payment_plans;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  select * into p from public.project_payment_plans where id = p_plan for update;
  if p.id is null or p.kind <> 'offer' or p.status <> 'confirmed' or p_until is null then raise exception 'plan % is not a running offer', p_plan; end if;
  update public.project_payment_plans set valid_until = p_until where id = p_plan;
  insert into public.payment_auto_confirm_log (project_id, plan_id, source_log, note) values (p.project_id, p_plan, p_log, 'last day ' || p.valid_until || ' -> ' || p_until);
  return p.valid_until;
end $$;

-- As before, except that a choice with a discount is not "another plan" for the place.
create or replace function public.payment_auto_apply(p_project uuid, p_phase text, p_types text[], p_plans jsonb, p_log bigint, p_by text, p_note text)
returns jsonb language plpgsql set search_path to '' as $$
declare plan jsonb; step jsonb; v_id bigint; v_ids bigint[] := '{}'; done jsonb; synced jsonb; pos int;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_plans) <> 'array' or jsonb_array_length(p_plans) = 0 then raise exception 'no plans'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payauto' || p_project::text, 0));
  if exists (select 1 from public.project_payment_plans p where p.project_id = p_project and p.status = 'confirmed' and p.kind = 'base' and p.method = 'installments' and p.discount_pct = 0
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

-- As before, and: what stands beside a plan goes with it, and a plan that was replaced stands again.
create or replace function public.payment_auto_undo(p_plans bigint[])
returns int language plpgsql set search_path to '' as $$
declare r record; n int := 0; v_id bigint; own boolean;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  for r in select distinct run from public.payment_auto_confirm_log where plan_id = any (p_plans) and undone_at is null and run is not null loop
    n := n + public.undo_payment_sync(r.run);
  end loop;
  -- offers beside a plan that goes, then the plans themselves
  update public.project_payment_plans set status = 'retired' where kind = 'offer' and status = 'confirmed' and base_plan_id = any (p_plans)
    and exists (select 1 from public.payment_auto_confirm_log l where l.plan_id = project_payment_plans.base_plan_id and l.undone_at is null);
  for r in select * from public.project_payment_plans p where p.id = any (p_plans) and p.status = 'confirmed' and exists (select 1 from public.payment_auto_confirm_log l where l.plan_id = p.id and l.undone_at is null) loop
    update public.project_payment_plans set status = 'retired' where id = r.id;
    -- choices of a project that has no plan of its own any more
    if r.kind = 'base' and r.discount_pct = 0 and not exists (select 1 from public.project_payment_plans o where o.project_id = r.project_id and o.kind = 'base' and o.method = 'installments' and o.discount_pct = 0 and o.status = 'confirmed') then
      update public.project_payment_plans c set status = 'retired' where c.project_id = r.project_id and c.kind = 'base' and c.discount_pct > 0 and c.status = 'confirmed'
        and exists (select 1 from public.payment_auto_confirm_log l where l.plan_id = c.id and l.note = 'option');
    end if;
    -- the one it took the place of: a closed plan is not opened again, so the same plan is added
    if r.replaces_id is not null and exists (select 1 from public.project_payment_plans o where o.id = r.replaces_id and o.status = 'retired' and (o.valid_until is null or o.valid_until >= (now() at time zone 'Africa/Cairo')::date)) then
      insert into public.project_payment_plans (project_id, phase, unit_types, kind, base_plan_id, method, years, discount_pct, valid_from, valid_until, status, source, extras_ar, source_note)
        select project_id, phase, unit_types, kind, base_plan_id, method, years, discount_pct, valid_from, valid_until, 'proposed', source, extras_ar, source_note from public.project_payment_plans where id = r.replaces_id returning id into v_id;
      insert into public.project_payment_steps (plan_id, position, pct, amount_egp, timing, after_months, every_months, equal_installments, starts_after_months, starts_on_delivery, span_months)
        select v_id, position, pct, amount_egp, timing, after_months, every_months, equal_installments, starts_after_months, starts_on_delivery, span_months from public.project_payment_steps where plan_id = r.replaces_id;
      perform public.confirm_payment_plan(v_id, r.confirmed_by);
      insert into public.payment_auto_confirm_log (project_id, plan_id, source_log, note) select project_id, v_id, source_log, note from public.payment_auto_confirm_log where plan_id = r.replaces_id and undone_at is null order by id desc limit 1;
    end if;
  end loop;
  update public.payment_auto_confirm_log set undone_at = now() where plan_id = any (p_plans) and undone_at is null;
  return n;
end $$;

-- The one window: as before, except that the project's own plan is said before its choices with a discount.
create or replace function public.payment_plans_now(p_project uuid, p_phase text default ''::text, p_unit_type text default ''::text, p_price numeric default null::numeric, p_on date default ((now() at time zone 'Africa/Cairo'::text))::date)
returns jsonb language sql stable set search_path to '' as $$
  with k as (select public.phase_key(p_project, p_phase) as phase, public.unit_type_key(p_unit_type) as type),
  l as (
    select x.*, public.phase_key(p_project, x.phase) as key from public.project_launches x where x.project_id = p_project and x.status = 'confirmed'),
  st as (   -- still launching until it is ended, even after its last day
    select exists (select 1 from l, k where l.key = '' or l.key = k.phase) as launching,
           exists (select 1 from l, k where l.key <> '' and l.key = k.phase) as own_only,
           exists (select 1 from l, k where (l.key = '' or l.key = k.phase) and l.show_until < p_on) as overdue),
  m as (
    select p.*, (p.phase <> '')::int * 2 + (p.unit_types <> '{}')::int as score
    from public.project_payment_plans p, k, st
    where p.project_id = p_project and p.status = 'confirmed'
      and case when btrim(p.phase) = '' then not st.own_only else public.phase_key(p_project, p.phase) = k.phase end
      and (p.unit_types = '{}' or exists (select 1 from unnest(p.unit_types) t where public.unit_type_key(t) = k.type))
  ),
  base as (select * from m where kind = 'base' and score = (select max(b.score) from m b where b.kind = 'base' and b.method = m.method)),
  offers as (
    select * from m where kind = 'offer' and p_on <= valid_until and (valid_from is null or p_on >= valid_from)
      and (base_plan_id is null or base_plan_id in (select id from base))),
  pr as (select case when not st.launching then p_price end as price from st)
  select jsonb_build_object(
    'on', p_on, 'price_settled', not st.launching, 'launch_overdue', st.overdue,
    'launches', coalesce((select jsonb_agg(public.launch_card(l.id, p_on) order by l.launch_on nulls last, l.id) from l, k
                          where p_on <= l.show_until and (k.phase = '' or l.key = '' or l.key = k.phase)), '[]'),
    'base', coalesce((select jsonb_agg(public.payment_plan_card(base.id, pr.price) order by method desc, (discount_pct > 0), years desc nulls last, base.id) from base, pr), '[]'),
    'offers', coalesce((select jsonb_agg(public.payment_plan_card(offers.id, pr.price) order by valid_until, offers.id) from offers, pr), '[]'))
  from st
$$;
