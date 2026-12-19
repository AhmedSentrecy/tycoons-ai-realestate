-- Local review candidate. No backfill. last_updated_at is not evidence.
-- The only price remains public.units.starting_price. Facts are attested
-- on the same row, without copying the amount, a private note or a URL.
alter table public.units
  add column if not exists price_source_type text,
  add column if not exists price_source_date date,
  add column if not exists price_confirmed_at timestamptz,
  add column if not exists price_valid_until date,
  add column if not exists price_held_at timestamptz;

create or replace function public.guard_unit_price_evidence() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  -- A hold preserves the original evidence. Generic edits, an old claim
  -- or a reader import cannot implicitly clear it.
  if new.price_held_at is not null and
     (not isfinite(new.price_held_at) or new.price_held_at>clock_timestamp()) then
    raise exception 'invalid price hold';
  end if;
  if tg_op='UPDATE' and old.price_held_at is not null and
     new.price_held_at is distinct from old.price_held_at then
    if new.price_held_at is not null or new.price_confirmed_at is null or
       new.price_confirmed_at<=old.price_held_at or
       new.price_confirmed_at is not distinct from old.price_confirmed_at or
       new.price_source_date is null or new.price_source_date<(old.price_held_at at time zone 'Africa/Cairo')::date then
      raise exception 'fresh price evidence required after a hold';
    end if;
  end if;
  if tg_op = 'UPDATE' and
     (old.starting_price is distinct from new.starting_price
      or to_jsonb(old)->>'project_id' is distinct from to_jsonb(new)->>'project_id'
      or to_jsonb(old)->>'phase' is distinct from to_jsonb(new)->>'phase'
      or old.price_source_type is distinct from new.price_source_type
      or old.price_source_date is distinct from new.price_source_date
      or exists(select 1 from unnest(array['project_name','developer','unit_type','area_sqm','bedrooms_text']) as f
          where to_jsonb(old)->f is distinct from to_jsonb(new)->f)
      or (old.price_valid_until is not null and (new.price_valid_until is null or new.price_valid_until>old.price_valid_until))
      or old.availability_status is distinct from new.availability_status)
     and (new.price_confirmed_at is null or new.price_confirmed_at is not distinct from old.price_confirmed_at) then
    -- Writers that change the amount or re-list without a new attestation
    -- cannot carry the previous source forward.
    new.price_source_type := null;
    new.price_source_date := null;
    new.price_confirmed_at := null;
    new.price_valid_until := null;
  end if;
  if num_nonnulls(new.price_source_type,new.price_source_date,new.price_confirmed_at,new.price_valid_until)>0 and
    (num_nonnulls(new.price_source_type,new.price_source_date,new.price_confirmed_at)<>3
     or new.price_source_type not in ('owner','developer')
     or not isfinite(new.price_source_date) or not isfinite(new.price_confirmed_at)
     or new.price_source_date > (new.price_confirmed_at at time zone 'Africa/Cairo')::date
     or (new.price_valid_until is not null and (not isfinite(new.price_valid_until) or new.price_valid_until < new.price_source_date))
     or new.price_confirmed_at > clock_timestamp()) then
    raise exception 'invalid price evidence';
  end if;
  return new;
end
$$;
revoke all on function public.guard_unit_price_evidence() from public;
create or replace trigger guard_unit_price_evidence before insert or update on public.units
for each row execute function public.guard_unit_price_evidence();
