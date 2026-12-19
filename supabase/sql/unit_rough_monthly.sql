-- Apply after unit_price_evidence.sql, with the owner's approval. Server RPC, never a browser calculation.
-- The MCP obtains the existing payment window and estimate in one snapshot.
-- One interpretation of the existing unit_payment_now result for this
-- calculator, the Brain review transaction and the read-only MCP proof.
-- A launch/EOI row is never a deposit or a basis for a monthly estimate.
-- Some earlier windows omit launches entirely. Those still require an
-- explicit final price and a known phase. Reject malformed fields.
create or replace function public.unit_payment_state(win jsonb)
returns text language sql immutable security invoker set search_path = '' as $scope$
  select case
    when jsonb_typeof(win->'base') is distinct from 'array'
      or (win ? 'offers' and jsonb_typeof(win->'offers') is distinct from 'array')
      or (win ? 'launches' and jsonb_typeof(win->'launches') is distinct from 'array')
      then 'window_unavailable'
    when win->'phase_unknown' is distinct from 'false'::jsonb then 'unknown_phase'
    when win->'price_settled' is distinct from 'true'::jsonb
      or jsonb_array_length(win->'launches')>0 then 'unsettled_price'
    else 'settled'
  end
$scope$;
revoke execute on function public.unit_payment_state(jsonb) from public, anon, authenticated;
grant execute on function public.unit_payment_state(jsonb) to service_role;

-- One dated price-source decision for the unit RPC and owner coverage.
-- Stable, read-only and independent of installment arithmetic.
create or replace function public.reviewed_price_source(kind text, source_day date, confirmed timestamptz, until_day date, held_at timestamptz)
returns jsonb language sql stable security invoker set search_path = '' as $source$
  select case when held_at is null and kind in ('owner','developer')
    and source_day <= (confirmed at time zone 'Africa/Cairo')::date
    and confirmed <= now()
    and (until_day is null or until_day >= (now() at time zone 'Africa/Cairo')::date)
    then jsonb_build_object('source_type',kind,'source_date',source_day,'valid_until',until_day,
      'confirmed_at',(confirmed at time zone 'Africa/Cairo')::date) end
$source$;
revoke execute on function public.reviewed_price_source(text,date,timestamptz,date,timestamptz) from public, anon, authenticated;
grant execute on function public.reviewed_price_source(text,date,timestamptz,date,timestamptz) to service_role;

create or replace function public.unit_rough_monthly(p_unit uuid)
returns jsonb
language sql stable security invoker
set search_path = ''
as $function$
with src as materialized (
  select u.id, u.starting_price as price, u.price_held_at is not null as held, u.down_payment_text as dp,
         u.installments_text as term, u.payment_plans as plans,
         public.reviewed_price_source(u.price_source_type,u.price_source_date,
             u.price_confirmed_at,u.price_valid_until,u.price_held_at) as evidence,
         public.unit_payment_now(u.id) as win
  from public.units u where u.id = p_unit and u.availability_status = 'available'
), parsed as (
  select s.*,
    -- A single percentage or one of five exact composite descriptions.
    -- No alternative, range or fee is parsed as an up-front percentage.
    case when strpos(dp, ' + ') > 0 then substr(dp, strpos(dp, ' + ') + 3) end as expected_later,
    case dp
      when '5% + 5% after 3 months' then 5 + 5
      when '1.5% + 1.5% after 1 month' then 1.5 + 1.5
      when '2.5% + 5% after 6 months + 5% on delivery' then 2.5 + 5 + 5
      when '10% + 10% on delivery' then 10 + 10
      when '10% + 10% after 3 months' then 10 + 10
      else case when dp ~ '^[0-9]{1,2}(\.[0-9]{1,2})?%$' then rtrim(dp, '%')::numeric end
    end as upfront,
    (regexp_match(term, '^([1-9][0-9]?) years?$'))[1]::numeric as years
  from (values (1)) as one(n) left join src s on true
), selected as (
  select p.*, matched.n, matched.plan, btrim(coalesce(matched.plan->>'later', '')) as later
  from parsed p
  -- mainPlan() projects one installment plan into the unit's summary fields.
  -- Require a unique match before considering its price, discount and schedule.
  left join lateral (
    select count(*) as n, jsonb_agg(x)->0 as plan
    from jsonb_array_elements(case when jsonb_typeof(plans) = 'array' then plans else '[]'::jsonb end) x
    where coalesce(x->>'kind','installment') = 'installment'
      and case when x->>'years' ~ '^[0-9]{1,2}([.][0-9]+)?$'
               then (x->>'years')::numeric = years else false end
      and case when x->>'down_payment_pct' ~ '^[0-9]{1,2}([.][0-9]+)?$'
               then (x->>'down_payment_pct')::numeric = upfront else false end
  ) matched on expected_later is null
), checked as (
  select p.*, case
    when id is null then 'unit_unavailable'
    when evidence is null then 'unverified_price'
    when public.unit_payment_state(win)<>'settled' then public.unit_payment_state(win)
    when exists (
      select 1 from jsonb_array_elements(win->'base') as b
      where nullif(btrim(b->>'spoken'), '') is not null
    ) then 'confirmed_payment'
    when jsonb_array_length(win->'base') > 0 then 'window_unavailable'
    -- A current, final scope was required before examining any plan.
    when price is null or price <= 0 or price in ('NaN'::numeric, 'Infinity'::numeric) then 'missing_price'
    when years is null or years > 25 then 'missing_years'
    when plans is not null and jsonb_typeof(plans) <> 'array' then 'invalid_plans'
    -- The developer's explicit monthly/quarterly figures live in payment_plans[].later.
    -- Incomplete or conflicting schedules must not turn into a guess either.
    when exists (
      select 1 from jsonb_array_elements(plans) as x
      where x->>'monthly_egp' is not null or x->>'installment_egp' is not null
         or x->>'monthly_installment' is not null or x->>'quarterly_egp' is not null
         or (x->>'later' ~* '(monthly|quarter|قسط|شهري|ربع سنوي|\mQ[[:space:]]*[:=]|every 3 months)' and x->>'later' ~ '[0-9٠-٩]')
    ) then 'developer_installment'
    when upfront is null then 'unsupported_down_payment'
    when upfront >= 100 then 'invalid_total'
    -- A cash price or a different detailed plan cannot back the short terms.
    when jsonb_array_length(plans) > 0 and not exists (
      select 1 from jsonb_array_elements(plans) as x where coalesce(x->>'kind','installment') = 'installment'
    ) then 'cash_only'
    when exists (
      select 1 from jsonb_array_elements(plans) x
      where jsonb_typeof(x) <> 'object' or coalesce(x->>'kind','installment') not in ('installment','cash')
    ) then 'invalid_plans'
    when expected_later is null and jsonb_array_length(plans) > 0 then
      case
        when n <> 1 or coalesce(plan->>'discount_pct','0') !~ '^0([.]0+)?$' then 'unclear_schedule'
        when not (case when plan->>'price' ~ '^[0-9]{1,18}([.][0-9]+)?$'
                       then (plan->>'price')::numeric = price else false end) then 'unclear_schedule'
        -- No arithmetic interpretation of extra deposits, annual payments or offers.
        when later in ('', 'Equal installments', 'Equal installments over ' || term,
                       'Remaining balance in equal installments over ' || term) then null
        -- Accept an explicitly stated balance only if both amount and duration agree.
        when later ~ ('^Remaining ([0-9]{1,3}(,[0-9]{3}){1,5}|[0-9]{1,18}) EGP over ' || term || '$')
          then case when replace(split_part(later, ' ', 2), ',', '')::numeric = price * (100 - upfront) / 100
                    then null else 'unclear_schedule' end
        else 'unclear_schedule'
      end
    when expected_later is not null and exists (
      select 1 from jsonb_array_elements(plans) x
      where coalesce(x->>'kind','installment') = 'installment' and (
        coalesce(x->>'years', years::text) <> years::text
        or coalesce(x->>'discount_pct','0') <> '0'
        or coalesce(x->>'price','0') not in ('0', trim_scale(price)::text)
        or coalesce(x->>'down_payment_pct',split_part(dp,'%',1)) <> split_part(dp,'%',1)
        or coalesce(nullif(btrim(x->>'later'),''), expected_later) <> expected_later
      )
    ) then 'unclear_schedule'
  end as blocked
  from selected p
), result as (
  select *, case when blocked is null then round(price * (100 - upfront) / (100 * years * 12 * 1000)) end as k
  from checked
)
select jsonb_build_object(
  'status', case when k > 0 then 'ok' else 'no_estimate' end,
  'reason', case when k > 0 then null else coalesce(blocked, 'below_rounding_limit') end,
  'monthly_egp', case when k > 0 then k * 1000 end,
  'spoken', case when k > 0 then 'حوالي ' || k::text || ' ألف في الشهر تقريباً لو الأقساط متساوية، ودي هنظبطها مع بعض بالظبط في الميتنج' end,
  -- Server-only consistency fields. The MCP never exposes the raw window.
  'price_evidence', evidence,
  'payment_window', case when evidence is not null and public.unit_payment_state(win)='settled' then win end,
  -- The MCP also uses inputs to distinguish changed inventory from a
  -- missing source. Withhold all calculator inputs during an explicit hold.
  'inputs', case when not held then jsonb_build_object('price',price,'down_payment',dp,'installments',term) end
) from result
$function$;

-- Keep the original server-only permissions, including on a fresh install.
revoke execute on function public.unit_rough_monthly(uuid) from public, anon, authenticated;
grant execute on function public.unit_rough_monthly(uuid) to service_role;
