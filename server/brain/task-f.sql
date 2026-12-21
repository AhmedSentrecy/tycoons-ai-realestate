-- Review only. The existing read-only Edge Function has no pull telemetry.
-- A future trusted channel receipt writer can advance this timestamp.
alter table brain.channels add column if not exists last_pull_at timestamptz;
alter table brain.lessons add column if not exists site_ticket uuid unique;

-- One gate for listing, recording and activation. Keep the view inside the locked schema.
create view brain.site_release_checks with (security_invoker=true) as
select id, expected_hash, expected_source,
  case when test_result is null then null else coalesce(
    test_result @> '{"passed":true}' and test_result->>'hash'=expected_hash and
    test_result->>'source'=expected_source and
    (channel<>'whatsapp' or test_result @> '{"messages":30}') and
    test_result->>'link' ~ '^https://[^[:space:]]+$' and
    nullif(test_result->>'date','') is not null,false) end passed
from (
  select id,channel,test_result,
    encode(sha256(convert_to('['||to_json(channel)::text||','||version::text||','||
      to_json(body)::text||']','UTF8')),'hex') expected_hash,
    case channel when 'whatsapp' then 'ai-sim' when 'call' then 'sim_call' end expected_source
  from brain.releases
) releases;

create function public.site_brain_v1(action text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor text;
  target brain.releases%rowtype;
  current_id bigint;
  prior bigint;
  lesson_id bigint;
  draft_rule bigint;
  gate brain.site_release_checks%rowtype;
  result jsonb;
begin
  -- PostgREST sets role before calling. Fail closed even with default PUBLIC execute.
  if current_setting('role', true) is distinct from 'service_role' then
    raise insufficient_privilege;
  end if;
  if action in ('owner','simulation','publish','rollback','lessons') then
    select u.username into actor from public.media_admin_sessions s
      join public.admin_users u on u.id=s.user_id
      where s.token_hash=payload->>'hash' and s.expires_at>now() and u.active and u.role='owner'
        and not exists (select 1 from public.admin_mcp_links m where m.token_hash=s.token_hash);
    if action='owner' then return to_jsonb(actor is not null); end if;
    if actor is null then raise insufficient_privilege; end if;
  end if;

  if action='rules' then
    return (select jsonb_build_object('rules',coalesce(jsonb_agg(d order by d.channel,d.position),'[]')) from (
      select r.code,r.channel,r.section,r.position,r.text_ar,
        case when r.channel='shared' then 'ش'||ltrim(split_part(r.code,'.',2),'0') else r.code end as alias,
        case r.status when 'active' then 'live' when 'retired' then 'paused' else 'draft' end as status,
        array(select c.code from brain.channels c where c.code<>'shared' and
          (c.code=r.channel or (r.channel='shared' and c.uses_shared)) order by c.code) readers
      from brain.rules r
    ) d);
  elsif action='releases' then
    return (select jsonb_build_object('releases',coalesce(jsonb_agg(d order by d.created_at desc),'[]')) from (
      select r.id,r.channel,r.version,r.note,r.created_at,r.approved_by,r.approved_at,r.rules_count,
        g.expected_hash as hash,g.expected_source as source,g.passed,
        r.test_result->>'date' as tested_at
      from brain.releases r join brain.site_release_checks g on g.id=r.id
    ) d);
  elsif action='lessons' then
    return (select jsonb_build_object('lessons',coalesce(jsonb_agg(d order by d.id desc),'[]')) from (
      select id,said,channel,proposed_text,status,created_at,rule_id from brain.lessons
    ) d);
  elsif action='live' then
    return (select jsonb_build_object('live',jsonb_agg(d order by d.channel)) from (
      select c.code channel,l.release_id,r.version,c.last_pull_at,p.from_release previous_id
      from brain.channels c left join brain.live l on l.channel=c.code
      left join brain.releases r on r.id=l.release_id
      left join lateral (select from_release from brain.live_log
        where channel=c.code and to_release=l.release_id and from_release is distinct from to_release
        order by id desc limit 1) p on true where c.code<>'shared'
    ) d);
  elsif action='draft' then
    if payload->>'kind'='brain_rule_propose' then
      perform 1 from brain.channels where code=payload->>'channel' for update;
      if not found then raise exception 'invalid channel'; end if;
      insert into brain.rules(code,channel,section,position,text_ar,source,status)
        select 'proposal.'||(payload->>'nonce'),payload->>'channel','اقتراحات',
          coalesce(max(r.position),0)+10,payload->>'proposed','brain_rule_propose','draft'
        from brain.rules r where r.channel=payload->>'channel'
        returning id into draft_rule;
    end if;
    insert into brain.lessons(rule_id,said,channel,proposed_text,conflicts_with,status,note,site_ticket)
      values(draft_rule,payload->>'text',payload->>'channel',payload->>'proposed',
        (select string_agg(value,', ') from jsonb_array_elements_text(payload->'conflicts')),
        'proposed',payload->>'kind',(payload->>'nonce')::uuid)
      returning id into lesson_id;
    return jsonb_build_object('saved',true,'id',lesson_id,'rule_id',draft_rule,'status','proposed');
  elsif action='simulation' then
    select * into strict target from brain.releases where id=(payload->>'release')::bigint for update;
    select * into strict gate from brain.site_release_checks where id=target.id;
    if target.approved_at is not null or gate.expected_source is null or
       payload->>'releaseHash' is distinct from gate.expected_hash or
       payload->>'source' is distinct from gate.expected_source or
       jsonb_typeof(payload->'passed') is distinct from 'boolean' or
       (target.channel='whatsapp' and (payload @> '{"messages":30}') is not true) or
       (payload->>'link' ~ '^https://[^[:space:]]+$') is not true then
      raise exception 'invalid simulator report';
    end if;
    result := jsonb_build_object('passed',payload->'passed','hash',gate.expected_hash,
      'source',gate.expected_source,'date',now(),'link',payload->>'link');
    if target.channel='whatsapp' then result := result || '{"messages":30}'::jsonb; end if;
    update brain.releases set test_result=result where id=target.id;
    return jsonb_build_object('saved',true);
  elsif action in ('publish','rollback') then
    -- Serialize against the existing release producer and reject stale confirmations.
    perform 1 from brain.channels where code=(select channel from brain.releases where id=(payload->>'release')::bigint)
      and code<>'shared' for update;
    if not found then raise exception 'invalid release'; end if;
    select * into strict target from brain.releases where id=(payload->>'release')::bigint for update;
    select release_id into current_id from brain.live where channel=target.channel for update;
    if current_id is distinct from (payload->>'current')::bigint or current_id=target.id then
      raise exception 'refresh dashboard';
    end if;
    if not exists(select 1 from brain.site_release_checks where id=target.id and passed is true) then
      raise exception 'simulator required';
    end if;
    if action='rollback' then
      select from_release into prior from brain.live_log
        where channel=target.channel and to_release=current_id and from_release is distinct from to_release
        order by id desc limit 1;
      if prior is distinct from target.id or target.approved_at is null then raise exception 'invalid rollback'; end if;
    else
      if exists(select 1 from brain.releases where id=current_id and version>=target.version) then
        raise exception 'use rollback';
      end if;
      update brain.releases set approved_by=actor,approved_at=now() where id=target.id and approved_at is null;
    end if;
    perform brain.go_live(target.id,actor);
    return jsonb_build_object('ok',true);
  end if;
  raise exception 'unsupported operation';
end $$;
revoke execute on function public.site_brain_v1(text,jsonb) from public, anon, authenticated;
grant execute on function public.site_brain_v1(text,jsonb) to service_role;
