-- The developer's newest message is right, and it is written at once (26 Dec 2026, Ahmed: "كدة انت مضيق الدنيا اوي" ... "اه اعمل كدة").
-- Adds two columns and three functions; replaces payment_plan_problem, payment_auto_undo, and two lines each in payment_plan_card
-- and sync_payment_plans. No row is deleted or changed here.
alter table public.project_payment_plans add column if not exists open_end boolean not null default false;
comment on column public.project_payment_plans.open_end is 'An offer without a stated last day: valid_until is only the day it leaves by itself, and is never said.';
alter table public.payment_auto_confirm_log add column if not exists replaced bigint[];

-- An offer read from a developer's message stands by itself; one entered by hand still names its plan.
create or replace function public.payment_plan_problem(p_plan bigint)
returns text language sql stable set search_path to '' as $$
  select case
    when p.id is null then 'no such plan'
    when s.no_pct then 'a payment has an amount but no percentage'
    when coalesce(s.total, 0) <> 100 then 'the payments add up to ' || coalesce(s.total, 0)::text || '%, not 100%'
    when p.method = 'installments' and s.inst = 0 then 'needs an installments line'
    when s.inst > 1 and s.no_span then 'installments in stages need the length of each stage'
    when p.method = 'cash' and s.inst <> 0 then 'a cash plan has no installments'
    when s.booking > 1 then 'two payments at booking'
    when s.late then 'a payment falls after the end of the plan'
    when p.kind = 'offer' and p.valid_until is null then 'an offer needs its end date'
    when p.kind = 'offer' and p.base_plan_id is null and p.discount_pct = 0 and p.source <> 'whatsapp' then 'an offer needs its base plan'
  end
  from (select p_plan as id) x
  left join public.project_payment_plans p on p.id = x.id
  left join lateral (
    select sum(t.pct) total, count(*) filter (where t.timing = 'installments') inst, count(*) filter (where t.timing = 'booking') booking,
           coalesce(bool_or(t.pct is null), false) no_pct,
           coalesce(bool_or(t.timing = 'installments' and t.span_months is null), false) no_span,
           coalesce(bool_or(t.after_months > p.years * 12 or coalesce(t.starts_after_months, 0) + coalesce(t.span_months, 0) > p.years * 12), false)
             or coalesce(sum(t.span_months), 0) > p.years * 12 late
    from public.project_payment_steps t where t.plan_id = p.id) s on true
$$;

-- An offer without a last day is said as one, and a plan with a condition is never written on units as if it were theirs.
do $patch$
declare d text; a text;
begin
  d := pg_get_functiondef('public.payment_plan_card(bigint,numeric)'::regprocedure);
  a := $s$said := 'عرض لحد ' || public.payment_day_ar(p.valid_until)$s$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'card: offer line'; end if;
  d := replace(d, a, $s$said := case when p.open_end then 'عرض لفترة محدودة' else 'عرض لحد ' || public.payment_day_ar(p.valid_until) end$s$);
  a := $s$'valid_until', p.valid_until,$s$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'card: json'; end if;
  execute replace(d, a, $s$'valid_until', p.valid_until, 'open_end', p.open_end,$s$);

  d := pg_get_functiondef('public.sync_payment_plans(uuid,text)'::regprocedure);
  a := $s$where e->>'method' = 'installments'), '[]') base from combo cb$s$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'sync: base'; end if;
  d := replace(d, a, $s$where e->>'method' = 'installments' and coalesce(e->>'extras_ar', '') = ''), '[]') base from combo cb$s$);
  a := $s$and phase = '' and unit_types = '{}' order by discount_pct$s$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'sync: whole'; end if;
  execute replace(d, a, $s$and phase = '' and unit_types = '{}' and extras_ar = '' and discount_pct = 0 order by discount_pct$s$);
end $patch$;

-- A closed plan is not opened again: the same plan is added and confirmed. p_base = the plan it stands beside from now on.
create or replace function public.payment_plan_copy(p_plan bigint, p_base bigint)
returns bigint language plpgsql set search_path to '' as $$
declare o public.project_payment_plans; v_id bigint;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  select * into o from public.project_payment_plans where id = p_plan;
  if o.id is null or o.valid_until < (now() at time zone 'Africa/Cairo')::date then return null; end if;
  insert into public.project_payment_plans (project_id, phase, unit_types, kind, base_plan_id, method, years, discount_pct, valid_from, valid_until, open_end, status, source, extras_ar, source_note, source_update_id)
    values (o.project_id, o.phase, o.unit_types, o.kind, coalesce(p_base, (select b.id from public.project_payment_plans b where b.id = o.base_plan_id and b.status = 'confirmed')), o.method, o.years, o.discount_pct, o.valid_from, o.valid_until, o.open_end, 'proposed', o.source, o.extras_ar, o.source_note, o.source_update_id)
    returning id into v_id;
  insert into public.project_payment_steps (plan_id, position, pct, amount_egp, timing, after_months, every_months, equal_installments, starts_after_months, starts_on_delivery, span_months)
    select v_id, position, pct, amount_egp, timing, after_months, every_months, equal_installments, starts_after_months, starts_on_delivery, span_months from public.project_payment_steps where plan_id = o.id;
  perform public.confirm_payment_plan(v_id, o.confirmed_by, true);
  return v_id;
end $$;

-- The project's own plan(s) of one place from a developer's message: confirmed, in place of p_replaces, and written on the units
-- of that place whose payment is older than the message. A unit that a newer message wrote keeps what it says.
create or replace function public.payment_auto_newest(p_project uuid, p_phase text, p_types text[], p_plans jsonb, p_replaces bigint[], p_log bigint, p_at timestamptz, p_by text, p_note text)
returns jsonb language plpgsql set search_path to '' as $$
#variable_conflict use_column
declare plan jsonb; step jsonb; v_id bigint; v_ids bigint[] := '{}'; pos int; synced jsonb; v_run uuid; o record; v_new bigint; was text[] := '{}'; n int := 0;
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_plans) <> 'array' or jsonb_array_length(p_plans) = 0 then raise exception 'no plans'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payauto' || p_project::text, 0));
  if exists (select 1 from unnest(coalesce(p_replaces, '{}')) x left join public.project_payment_plans p on p.id = x and p.project_id = p_project and p.status = 'confirmed' and p.kind = 'base' where p.id is null) then
    raise exception 'a plan to replace is not there any more'; end if;
  for plan in select * from jsonb_array_elements(p_plans) loop
    insert into public.project_payment_plans (project_id, phase, unit_types, kind, method, years, status, source, source_note)
      values (p_project, coalesce(p_phase, ''), coalesce(p_types, '{}'), 'base', 'installments', (plan->>'years')::numeric, 'proposed', 'whatsapp', p_note) returning id into v_id;
    pos := 0;
    for step in select * from jsonb_array_elements(plan->'steps') loop
      pos := pos + 1;
      insert into public.project_payment_steps (plan_id, position, pct, timing, after_months, every_months, equal_installments)
        values (v_id, pos, (step->>'pct')::numeric, step->>'timing', (step->>'after_months')::int, (step->>'every_months')::int, (step->>'equal_installments')::boolean);
    end loop;
    perform public.confirm_payment_plan(v_id, p_by, true);
    v_ids := v_ids || v_id;
  end loop;
  -- offers that run beside a plan that goes stay, beside the new one
  for o in select id from public.project_payment_plans where base_plan_id = any (p_replaces) and kind = 'offer' and status = 'confirmed' and valid_until >= (now() at time zone 'Africa/Cairo')::date loop
    v_new := public.payment_plan_copy(o.id, v_ids[1]);
    update public.project_payment_plans set status = 'retired' where id = o.id;
    insert into public.payment_auto_confirm_log (project_id, plan_id, source_log, note, replaced)
      values (p_project, v_new, (select max(source_log) from public.payment_auto_confirm_log where plan_id = o.id), 'moved', array[o.id]);
  end loop;
  select coalesce(array_agg(public.payment_plan_card(x, null)->>'spoken'), '{}') into was from unnest(p_replaces) x;
  update public.project_payment_plans set status = 'retired' where id = any (p_replaces);

  synced := public.sync_payment_plans(p_project, p_by);
  v_run := (synced->>'run')::uuid;
  perform set_config('payment.keep_date', '1', true);
  with u as (
    select t.*, case when jsonb_typeof(t.payment_plans) = 'array' then t.payment_plans else '[]' end own, public.payment_plans_now(p_project, t.phase, t.unit_type) r
    from public.units t where t.project_id = p_project and (p_at is null or t.last_updated_at <= p_at + interval '1 hour')
      and (t.down_payment_text <> '' or t.installments_text <> '' or jsonb_typeof(t.payment_plans) = 'array')),
  b as (
    select u.*, (select jsonb_agg(e) from jsonb_array_elements(u.r->'base') e where e->>'method' = 'installments' and (e->>'discount_pct')::numeric = 0 and coalesce(e->>'extras_ar', '') = '') base from u where (u.r->>'price_settled')::boolean),
  -- what the unit says itself: its own list, else its two short texts
  mine as (
    select b.id, (o->>'years')::numeric y, (o->>'down_payment_pct')::numeric d from b, jsonb_array_elements(b.own) o where o->>'kind' = 'installment' and coalesce((o->>'discount_pct')::numeric, 0) = 0
    union all
    select b.id, coalesce((regexp_match(lower(b.installments_text), '^\s*(\d+(?:\.\d+)?)\s*year'))[1]::numeric, (regexp_match(lower(b.installments_text), '^\s*(\d+)\s*month'))[1]::numeric / 12), (regexp_match(b.down_payment_text, '^\s*(\d+(?:\.\d+)?)\s*%'))[1]::numeric from b
      where not exists (select 1 from jsonb_array_elements(b.own) o where o->>'kind' = 'installment' and coalesce((o->>'discount_pct')::numeric, 0) = 0) and (b.down_payment_text <> '' or b.installments_text <> '')),
  old as (
    select b.*, (select e from jsonb_array_elements(b.base) e where (e->>'plan_id')::bigint = any (v_ids) order by (e->>'years')::numeric desc, (e->>'plan_id')::bigint limit 1) pick from b
    where exists (select 1 from jsonb_array_elements(b.base) e where (e->>'plan_id')::bigint = any (v_ids))
      and exists (select 1 from mine m where m.id = b.id and not exists (select 1 from jsonb_array_elements(b.base) e where (e->>'years')::numeric = m.y and (m.d is null or m.d = (e->>'down_payment_pct')::numeric
        or m.d = (select sum(s.pct) from public.project_payment_steps s where s.plan_id = (e->>'plan_id')::bigint and (s.timing = 'booking' or s.timing = 'after_months' and s.after_months <= 6)))))),
  nw as (
    select old.*, public.payment_plan_short((pick->>'plan_id')::bigint) sh,
      case when own = '[]' then payment_plans else coalesce((select jsonb_agg(o) from jsonb_array_elements(own) o where not (o->>'kind' = 'installment' and coalesce((o->>'discount_pct')::numeric, 0) = 0)), '[]')
        || jsonb_build_object('kind', 'installment', 'years', (pick->>'years')::numeric, 'down_payment_pct', (pick->>'down_payment_pct')::numeric, 'discount_pct', 0, 'price', starting_price,
             'later', coalesce(substring(public.payment_plan_short((pick->>'plan_id')::bigint)->>'down' from ' \+ (.*)$'), '')) end pp from old),
  ch as (update public.units t set down_payment_text = nw.sh->>'down', installments_text = nw.sh->>'years', payment_plans = nw.pp from nw where t.id = nw.id returning t.id),
  lg as (insert into public.payment_sync_log (run, project_id, source, row_id, old, new, by_whom)
    select v_run, p_project, 'units', nw.id::text, jsonb_build_object('down_payment_text', nw.down_payment_text, 'installments_text', nw.installments_text, 'payment_plans', nw.payment_plans),
      jsonb_build_object('down_payment_text', nw.sh->>'down', 'installments_text', nw.sh->>'years', 'payment_plans', nw.pp), p_by from nw join ch on ch.id = nw.id returning 1)
  select (select count(*) from lg), was || coalesce((select array_agg(distinct trim(both ' ' from coalesce(nw.down_payment_text, '') || ' على ' || coalesce(nw.installments_text, ''))) from nw), '{}') into n, was;
  perform set_config('payment.keep_date', '', true);

  insert into public.payment_auto_confirm_log (project_id, plan_id, run, source_log, note, replaced)
    select p_project, x, v_run, p_log, synced::text, case when x = v_ids[1] then p_replaces end from unnest(v_ids) x;
  return jsonb_build_object('plans', to_jsonb(v_ids), 'was', to_jsonb(was), 'units', n, 'synced', synced);
end $$;

-- What stands beside the project's plan: an offer (with its last day, or open_end), a choice with a discount, or a plan with a condition.
create or replace function public.payment_auto_beside(p_project uuid, p_kind text, p_phase text, p_types text[], p_plan jsonb, p_replaces bigint[], p_log bigint, p_by text, p_note text)
returns jsonb language plpgsql set search_path to '' as $$
declare b public.project_payment_plans; v_id bigint; n int; step jsonb; pos int := 0; v_phase text := coalesce(p_phase, ''); v_types text[] := coalesce(p_types, '{}');
  v_until date := (p_plan->>'until')::date; v_more numeric := coalesce((p_plan->>'more')::numeric, 0); v_discount numeric := coalesce((p_plan->>'discount')::numeric, 0); v_says text := btrim(coalesce(p_plan->>'note', ''));
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  if p_kind not in ('offer', 'option', 'condition') then raise exception 'what is it?'; end if;
  if p_kind = 'offer' and (v_until is null or v_until < (now() at time zone 'Africa/Cairo')::date) then raise exception 'an offer needs a last day that has not passed'; end if;
  if p_kind <> 'offer' and v_until is not null then raise exception 'only an offer has a last day'; end if;
  if p_kind = 'option' and v_discount <= 0 or p_kind = 'condition' and v_says = '' then raise exception 'it would be another plan of the project'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payauto' || p_project::text, 0));
  if exists (select 1 from unnest(coalesce(p_replaces, '{}')) x left join public.project_payment_plans p on p.id = x and p.project_id = p_project and p.status = 'confirmed' where p.id is null) then
    raise exception 'a plan to replace is not there any more'; end if;
  if v_more > 0 then
    with c as (
      select p.*, (btrim(p.phase) <> '')::int * 2 + (p.unit_types <> '{}')::int as score,
        array(select distinct public.unit_type_key(t) from unnest(p.unit_types) t order by 1) mine, array(select distinct public.unit_type_key(t) from unnest(v_types) t order by 1) its
      from public.project_payment_plans p where p.project_id = p_project and p.status = 'confirmed' and p.kind = 'base' and p.method = 'installments' and p.discount_pct = 0 and p.extras_ar = ''
        and (btrim(p.phase) = '' or public.phase_key(p_project, p.phase) = public.phase_key(p_project, v_phase))),
    f as (select c.id, c.score from c where c.mine = '{}' or (c.its <> '{}' and c.its <@ c.mine))
    select max(f.id), count(*) into v_id, n from f where f.score = (select max(score) from f);
    if n <> 1 then raise exception 'years added to which of % plans?', n; end if;
    select * into b from public.project_payment_plans where id = v_id;
    if (select count(*) from public.project_payment_steps where plan_id = b.id and timing = 'installments' and span_months is null) <> 1 then
      raise exception 'the plan is in stages: the offer needs its own schedule'; end if;
  end if;

  insert into public.project_payment_plans (project_id, phase, unit_types, kind, base_plan_id, method, years, discount_pct, valid_until, open_end, status, source, extras_ar, source_note)
    values (p_project, v_phase, v_types, case when p_kind = 'offer' then 'offer' else 'base' end, b.id, 'installments',
      case when v_more > 0 then b.years + v_more else (p_plan->>'years')::numeric end, v_discount, v_until, p_kind = 'offer' and coalesce((p_plan->>'open')::boolean, false), 'proposed', 'whatsapp', v_says, p_note) returning id into v_id;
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
  perform public.confirm_payment_plan(v_id, p_by, true);
  update public.project_payment_plans set status = 'retired' where id = any (p_replaces);
  insert into public.payment_auto_confirm_log (project_id, plan_id, source_log, note, replaced) values (p_project, v_id, p_log, p_kind, p_replaces);
  return jsonb_build_object('plan', v_id);
end $$;

-- Takes back plans this drawer confirmed: the units say what they said, and what was replaced stands again.
create or replace function public.payment_auto_undo(p_plans bigint[])
returns int language plpgsql set search_path to '' as $$
declare r record; x bigint; n int := 0; v_base bigint; moved bigint[];
begin
  if current_user not in ('service_role', 'postgres') then raise exception 'not allowed'; end if;
  for r in select distinct run from public.payment_auto_confirm_log where plan_id = any (p_plans) and undone_at is null and run is not null loop
    n := n + public.undo_payment_sync(r.run);
  end loop;
  for r in select p.*, l.replaced from public.project_payment_plans p join lateral (select g.replaced from public.payment_auto_confirm_log g where g.plan_id = p.id and g.undone_at is null order by g.replaced is null, g.id limit 1) l on true
      where p.id = any (p_plans) and p.status = 'confirmed' order by p.kind = 'offer' desc, p.id loop
    -- offers beside it go with it; those that were moved to it go back to the plan that returns
    moved := array(select o.id from public.project_payment_plans o where o.base_plan_id = r.id and o.kind = 'offer' and o.status = 'confirmed' and exists (select 1 from public.payment_auto_confirm_log g where g.plan_id = o.id and g.note = 'moved'));
    update public.project_payment_plans set status = 'retired' where base_plan_id = r.id and kind = 'offer' and status = 'confirmed';
    update public.project_payment_plans set status = 'retired' where id = r.id;
    v_base := null;
    foreach x in array coalesce(r.replaced, '{}') loop
      v_base := coalesce(public.payment_plan_copy(x, null), v_base);
      insert into public.payment_auto_confirm_log (project_id, plan_id, source_log, note, replaced)
        select r.project_id, v_base, max(source_log), 'returned', null from public.payment_auto_confirm_log where plan_id = x having max(source_log) is not null and v_base is not null;
    end loop;
    if v_base is not null then perform public.payment_plan_copy(o, v_base) from unnest(moved) o; end if;
  end loop;
  update public.payment_auto_confirm_log set undone_at = now() where plan_id = any (p_plans) and undone_at is null;
  return n;
end $$;

-- The one window: the project's own plan first, then its choices with a discount and its plans with a condition.
do $patch$
declare d text; a text := $s$order by method desc, (discount_pct > 0), years desc$s$;
begin
  d := pg_get_functiondef('public.payment_plans_now(uuid,text,text,numeric,date)'::regprocedure);
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'window order'; end if;
  execute replace(d, a, $s$order by method desc, (discount_pct > 0 or extras_ar <> ''), years desc$s$);
end $patch$;

-- Migration payment_card_yearly_words: "5% بعد سنة وسنتين و3 و4" on a 12-year plan is four payments, not one every year; one amount is said once.
do $patch$
declare d text; a text;
begin
  d := pg_get_functiondef('public.payment_plan_card(bigint,numeric)'::regprocedure);
  a := $s$case when yearly then 'دفعة كبيرة كل سنة' else$s$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'yearly'; end if;
  d := replace(d, a, $s$case when yearly and lumps >= floor(p.years) - 2 then 'دفعة كبيرة كل سنة' when yearly then 'دفعة كبيرة كل سنة في أول ' || public.payment_years_ar(lumps) else$s$);
  a := $s$else public.payment_money_ar(total * lump_lo / 100) || ' لـ ' || public.payment_money_ar(total * lump_hi / 100) end;$s$;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'amounts'; end if;
  execute replace(d, a, $s$when lump_lo = lump_hi then public.payment_money_ar(total * lump_lo / 100)
              else public.payment_money_ar(total * lump_lo / 100) || ' لـ ' || public.payment_money_ar(total * lump_hi / 100) end;$s$);
end $patch$;
