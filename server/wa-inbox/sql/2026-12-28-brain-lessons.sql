-- Migration #99 in the CRM list (MIGRATIONS.md): #98 is reserved for the other session (Ahmed, 28 Dec 2026).
-- The lessons of the two Saras (server/wa-direct/learn.ts). NOT APPLIED YET (28 Dec 2026, another session is working).
-- One door to brain.lessons for the Edge Function only: like brain.read_whatsapp_rules, any role but service_role is refused.
create or replace function public.brain_lessons(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $f$
declare v jsonb; one jsonb; v_id bigint; v_out jsonb := '[]';
begin
  if current_setting('role') is distinct from 'service_role' then raise insufficient_privilege; end if;
  if p->>'op' = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'channel', l.channel, 'happened', l.said, 'lesson', l.proposed_text, 'status', l.status) order by l.id desc), '[]') into v
    from brain.lessons l where l.proposed_text is not null and l.status in (select jsonb_array_elements_text(p->'status'))
      and (p->'channels' is null or l.channel in (select jsonb_array_elements_text(p->'channels')));
    return v;
  elsif p->>'op' = 'add' then
    if p->>'status' not in ('proposed', 'approved') then raise exception 'bad status'; end if;
    perform pg_advisory_xact_lock(hashtext('brain.lessons'));
    for one in select x from jsonb_array_elements(p->'lessons') x limit 3 loop
      continue when exists (select 1 from brain.lessons l where l.proposed_text = one->>'lesson');
      insert into brain.lessons (channel, said, proposed_text, status, note, decided_at)
      values (one->>'channel', one->>'happened', one->>'lesson', p->>'status', 'learn/' || (p->>'source'), case when p->>'status' = 'approved' then now() end) returning id into v_id;
      v_out := v_out || jsonb_build_object('id', v_id, 'channel', one->>'channel', 'happened', one->>'happened', 'lesson', one->>'lesson');
    end loop;
    return v_out;
  elsif p->>'op' = 'decide' then
    if p->>'status' not in ('approved', 'rejected') then raise exception 'bad status'; end if;
    update brain.lessons l set status = p->>'status', decided_at = now() where l.id = (p->>'id')::bigint and l.status in ('proposed', 'approved', 'rejected') returning l.id into v_id;
    return case when v_id is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id', v_id)) end;
  end if;
  raise exception 'unknown op';
end $f$;

-- The next WhatsApp release = the text of a release with today's approved lessons (shared + whatsapp) in their place.
-- It is only a draft: a person tests it, approves it and puts it live, as with any release.
create or replace function brain.whatsapp_with_lessons(p_base bigint, p_note text) returns bigint
language plpgsql set search_path to '' as $f$
declare b brain.releases; a constant text := E'\nLESSONS FROM REAL CHATS AND CALLS (approved by Ahmed)\n'; z constant text := E'\n\nHONESTY AND LIMITS\n'; s int; e int; lines text; n int; v bigint;
begin
  perform 1 from brain.channels where code = 'whatsapp' for update;
  select * into strict b from brain.releases where id = p_base and channel = 'whatsapp' and release_kind = 'whatsapp_full_prompt';
  s := position(a in b.body); e := position(z in b.body);
  if s = 0 or e <= s then raise exception 'release % has no place for lessons', p_base; end if;
  select string_agg('- ' || l.proposed_text, E'\n' order by l.id), count(*) into lines, n
  from (select * from brain.lessons where status = 'approved' and channel in ('shared', 'whatsapp') and note like 'learn/%' order by id desc limit 40) l;
  insert into brain.releases (channel, version, body, rules_count, note, release_kind)
  values ('whatsapp', (select max(version) + 1 from brain.releases where channel = 'whatsapp'),
    left(b.body, s + length(a) - 1) || coalesce(lines, '- (لسه مفيش دروس معتمدة.)') || substr(b.body, e), n, p_note, 'whatsapp_full_prompt') returning id into v;
  return v;
end $f$;
