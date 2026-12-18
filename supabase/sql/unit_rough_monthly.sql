-- Apply only with the owner's approval. Server RPC, never a browser calculation.
-- The MCP obtains the existing payment window and estimate in one snapshot.
create function public.unit_rough_monthly(p_unit uuid)
returns jsonb
language sql stable security invoker
set search_path = ''
as $function$
with src as materialized (
  select u.id, u.starting_price as price, u.down_payment_text as dp,
         u.installments_text as term, u.payment_plans as plans,
         public.unit_payment_now(u.id) as win
  from public.units u where u.id = p_unit and u.availability_status = 'available'
), parsed as (
  select s.*,
    -- An exact allowlist. Never sum arbitrary percentages, fees or alternatives.
    case dp
      when '5% + 5% after 3 months' then 5 + 5
      when '1.5% + 1.5% after 1 month' then 1.5 + 1.5
      when '2.5% + 5% after 6 months + 5% on delivery' then 2.5 + 5 + 5
      when '10% + 10% on delivery' then 10 + 10
      when '10% + 10% after 3 months' then 10 + 10
    end as upfront,
    (regexp_match(term, '^([1-9][0-9]?) years?$'))[1]::numeric as years
  from (values (1)) as one(n) left join src s on true
), checked as (
  select p.*, case
    when id is null then 'unit_unavailable'
    when jsonb_typeof(win->'base') is distinct from 'array' then 'window_unavailable'
    when exists (
      select 1 from jsonb_array_elements(win->'base') as b
      where nullif(btrim(b->>'spoken'), '') is not null
    ) then 'confirmed_payment'
    when jsonb_array_length(win->'base') > 0 then 'window_unavailable'
    when win->>'phase_unknown' is distinct from 'false' then 'unknown_phase'
    when win->>'price_settled' is distinct from 'true' then 'unsettled_price'
    when price is null or price <= 0 or price in ('NaN'::numeric, 'Infinity'::numeric) then 'missing_price'
    when years is null or years > 25 then 'missing_years'
    when plans is not null and jsonb_typeof(plans) <> 'array' then 'invalid_plans'
    -- The developer's explicit monthly/quarterly figures live in payment_plans[].later.
    -- Incomplete or conflicting schedules must not turn into a guess either.
    when exists (
      select 1 from jsonb_array_elements(plans) as x
      where x->>'monthly_egp' is not null or x->>'installment_egp' is not null
         or x->>'monthly_installment' is not null or x->>'quarterly_egp' is not null
         or (x->>'later' ~* '(monthly|quarter|قسط|شهري|ربع سنوي)' and x->>'later' ~ '[0-9٠-٩]')
    ) then 'developer_installment'
    when upfront is null then 'unsupported_down_payment'
    when upfront >= 100 then 'invalid_total'
    -- A cash price or a different detailed plan cannot back the short terms.
    when jsonb_array_length(plans) > 0 and not exists (
      select 1 from jsonb_array_elements(plans) as x where coalesce(x->>'kind','installment') = 'installment'
    ) then 'cash_only'
    when exists (
      select 1 from jsonb_array_elements(plans) as x
      where jsonb_typeof(x) <> 'object' or (
        coalesce(x->>'kind', 'installment') <> 'cash' and (
          coalesce(x->>'kind','installment') <> 'installment'
          or coalesce(x->>'years', years::text) <> years::text
          or coalesce(x->>'discount_pct','0') <> '0'
          or coalesce(x->>'price','0') not in ('0', trim_scale(price)::text)
          or coalesce(x->>'down_payment_pct',split_part(dp,'%',1)) <> split_part(dp,'%',1)
          or coalesce(nullif(btrim(x->>'later'),''), substr(dp, strpos(dp, ' + ') + 3))
             <> substr(dp, strpos(dp, ' + ') + 3)
        )
      )
    ) then 'unclear_schedule'
  end as blocked
  from parsed p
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
  'payment_window', win,
  'inputs', jsonb_build_object('price',price,'down_payment',dp,'installments',term)
) from result
$function$;

revoke execute on function public.unit_rough_monthly(uuid) from public, anon, authenticated;
grant execute on function public.unit_rough_monthly(uuid) to service_role;
