-- One call for all the units of a search, instead of one call per unit (22 Dec 2026).
-- Same answer as unit_rough_monthly for each unit: {unit id: answer}. At most 50 units.
-- Additive: unit_rough_monthly stays. Server only (service_role), like unit_rough_monthly.
-- Undo: drop function public.units_rough_monthly(uuid[]);  the site then asks one by one again.
create or replace function public.units_rough_monthly(p_units uuid[])
returns jsonb language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.id, public.unit_rough_monthly(x.id)), '{}'::jsonb)
  from (select distinct u.id from unnest(p_units[1:50]) as u(id) where u.id is not null) x
$$;
revoke all on function public.units_rough_monthly(uuid[]) from public, anon, authenticated;
grant execute on function public.units_rough_monthly(uuid[]) to service_role;
notify pgrst, 'reload schema';
