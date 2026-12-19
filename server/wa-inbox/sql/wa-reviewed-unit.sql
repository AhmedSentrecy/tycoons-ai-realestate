-- Local review only. Apply after unit_price_evidence and existing admin_apply_ops.
-- Receipt time and an approver's click cannot establish a developer's source day.
alter table public.wa_message_log add column if not exists source_sent_at timestamptz;

create or replace function public.wa_apply_reviewed_unit(
  p_item bigint, p_stamp timestamptz, p_actor uuid, p_sent timestamptz,
  p_expected timestamptz, p_ops jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  item public.wa_unit_inbox%rowtype;
  prior public.units%rowtype;
  op jsonb := p_ops->0;
  vals jsonb := op->'values';
  target uuid;
  outcome jsonb;
  evidence date := (p_sent at time zone 'Africa/Cairo')::date;
begin
  if not exists(select 1 from public.admin_users where id=p_actor and active and role='owner') then
    raise exception 'owner required';
  end if;
  select * into strict item from public.wa_unit_inbox
    where id=p_item and status='pending' and updated_at=p_stamp for update;
  if item.original->'verified'->>'message_id' is distinct from item.message_id
     or (item.original->'verified'->>'starting_price')::numeric is distinct from item.starting_price
     or (item.original->'verified'->>'project_id')::uuid is distinct from item.project_id
     or exists (
       select 1 from unnest(array['project_name','developer','phase','unit_type','bedrooms_text','area_sqm',
         'down_payment_text','installments_text','delivery_text','finishing','payment_plans']) as f
       where (item.original->'verified'->f) is distinct from (to_jsonb(item)->f)
     ) then
    raise exception 'reading changed';
  end if;
  perform 1 from public.wa_message_log m join public.wa_groups g on g.group_id=m.group_id
    where m.message_id=item.message_id and m.group_id=item.source_group_id
      and m.status='stored' and g.track and nullif(btrim(g.developer),'')=item.developer
      and m.source_sent_at=p_sent and isfinite(p_sent)
      and p_sent<=m.created_at and p_sent<=now() for share of m,g;
  if not found then raise exception 'developer evidence absent'; end if;
  perform 1 from public.projects where id=item.project_id and developer=item.developer for update;
  if not found or jsonb_array_length(p_ops) is distinct from 1 or
     (op->>'op' in ('create','update')) is not true or vals is null or
     vals ?| array['id','price_source_type','price_source_date','price_confirmed_at','price_valid_until','price_held_at'] or
     (vals->>'starting_price')::numeric is distinct from item.starting_price or
     (item.starting_price>0 and item.area_sqm>0) is not true or
     (vals->>'area_sqm')::numeric is distinct from item.area_sqm or
     vals->>'availability_status' is distinct from 'available' or
     jsonb_typeof(vals->'payment_plans') is distinct from 'array' then
    raise exception 'operation does not match reviewed input';
  end if;
  -- Do not silently bundle another actor's edit. Matching and comparison
  -- use the same application rules as the inbox before reaching this RPC.
  if op->>'op'='update' then
    target := (op->>'id')::uuid;
    select * into strict prior from public.units where id=target and project_id=item.project_id
      and last_updated_at=p_expected for update;
    -- Locking the timestamp alone misses a concurrent relabel by a legacy
    -- writer. Recheck physical identity inside the same transaction.
    if prior.availability_status is distinct from 'available' or prior.area_sqm is distinct from item.area_sqm or
       exists (select 1 from unnest(array['phase','unit_type','bedrooms_text','delivery_text','developer']) as f
          where lower(trim(to_jsonb(prior)->>f)) is distinct from lower(trim(to_jsonb(item)->>f))) then
      raise exception 'unit scope changed';
    end if;
    if vals ?| array['project_id','project_name','developer'] or
       prior.price_source_date>evidence or prior.price_confirmed_at>p_sent or
       prior.price_valid_until is not null or prior.price_held_at is not null or
       (prior.price_source_date=evidence and prior.starting_price is distinct from item.starting_price) then
      raise exception 'newer or conflicting price';
    end if;
  elsif p_expected is not null or (vals->>'project_id')::uuid is distinct from item.project_id or
        vals->>'developer' is distinct from item.developer then
    raise exception 'project changed';
  end if;
  outcome := public.admin_apply_ops(p_ops);
  if target is null then target := (outcome->'created_ids'->>0)::uuid; end if;
  -- Explicitly persist verified fields omitted by the older admin whitelist.
  update public.units set price_source_type='developer',price_source_date=evidence,
    price_confirmed_at=now(),last_updated_at=now(),
    payment_plans=vals->'payment_plans',phase=item.phase,unit_type_raw=vals->>'unit_type_raw'
    where id=target and project_id=item.project_id and starting_price=item.starting_price
      and availability_status='available' and area_sqm=item.area_sqm;
  if not found then raise exception 'unit readback failed'; end if;
  if (public.unit_rough_monthly(target)->'price_evidence'->>'source_date') is distinct from evidence::text then
    raise exception 'price readback failed';
  end if;
  insert into public.admin_change_requests(entity,action,target_id,project_id,summary,ops,before,
    created_by,status,reviewed_by,reviewed_at,result)
    values('unit',op->>'op',target,item.project_id,'Reviewed inbox unit',p_ops,
      case when prior.id is not null then to_jsonb(prior) end,
      p_actor,'approved',p_actor,now(),coalesce(outcome,'{}'::jsonb)||jsonb_build_object('price_review',
        jsonb_build_object('origin','inbox','source','developer','source_date',evidence,
          'amount',item.starting_price::text,'item',p_item::text)));
  update public.wa_unit_inbox set status='approved',decided_by=p_actor,decided_at=now(),
    result_unit_id=target,updated_at=now() where id=p_item;
  return jsonb_build_object('unit_id',target);
end
$$;
revoke all on function public.wa_apply_reviewed_unit(bigint,timestamptz,uuid,timestamptz,timestamptz,jsonb)
  from public,anon,authenticated;
grant execute on function public.wa_apply_reviewed_unit(bigint,timestamptz,uuid,timestamptz,timestamptz,jsonb) to service_role;
