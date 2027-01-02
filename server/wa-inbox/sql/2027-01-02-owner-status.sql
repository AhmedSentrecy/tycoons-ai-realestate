-- Applied 2 January 2027. «إيه الوضع؟» (server/wa-direct/status.ts): one read-only look at the CRM for Ahmed's private chat with the Admin.
-- It changes nothing (stable), returns no phone number and no money, and only the Edge Function's role may call it.
create or replace function public.owner_status() returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare me record; v jsonb;
begin
  if current_setting('role') is distinct from 'service_role' then raise insufficient_privilege; end if;
  select p.id, p.account_id into me from tycoons_crm.profiles p join tycoons_crm.sara_link l on l.account_id = p.account_id where p.account_role = 'owner' order by p.created_at limit 1;
  if me.id is null then raise exception 'no owner'; end if;
  select jsonb_build_object(
    'now', now(),
    'sara', (select jsonb_build_object('seen_at', l.seen_at, 'stopped_at', l.stopped_at, 'phone_since', l.bad->>'phone', 'inbound_since', l.bad->>'inbound',
        'phone', l.state->'phone'->'connected', 'inbound', l.state->'inbound_running', 'campaign', l.state->'campaign_running', 'paused', l.state->'paused',
        'calls', l.state->'stats'->'calls_today', 'answered', l.state->'stats'->'answered_today')
      from tycoons_crm.sara_link l where l.account_id = me.account_id),
    -- The last word is the client's (a message of ours that failed is no answer). conversations.last_reply_at is never written, so it is read from the messages.
    'waits', (select coalesce(jsonb_agg(to_jsonb(w) order by w.at desc), '[]') from (
      select c.id as chat, coalesce(ld.name, ct.name) as name, ld.number, ld.lead_type, m.created_at as at, left(m.content_text, 300) as last,
        (select left(string_agg(x.content_text, ' ' order by x.created_at desc), 1500) from (select y.content_text, y.created_at from tycoons_crm.messages y
          where y.conversation_id = c.id and y.sender_type = 'customer' order by y.created_at desc limit 5) x) as said
      from tycoons_crm.conversations c
      join lateral (select y.sender_type, y.content_text, y.created_at from tycoons_crm.messages y where y.conversation_id = c.id
        and (y.sender_type = 'customer' or y.status is distinct from 'failed') order by y.created_at desc limit 1) m on m.sender_type = 'customer'
      left join tycoons_crm.contacts ct on ct.id = c.contact_id
      left join lateral (select l.name, l.number, l.lead_type from tycoons_crm.leads l where l.contact_id = c.contact_id and l.account_id = c.account_id and l.deleted_at is null order by l.created_at desc limit 1) ld on true
      where c.account_id = me.account_id and m.created_at between now() - interval '14 days' and now() - interval '10 minutes'
      order by m.created_at desc limit 200) w),
    'promises', (select coalesce(jsonb_agg(jsonb_build_object('chat', substr(k.ai_ref, 9), 'created_at', k.created_at, 'item', k.ai_data->'items'->>0, 'name', l.name, 'number', l.number)), '[]')
      from tycoons_crm.lead_tasks k join tycoons_crm.leads l on l.id = k.lead_id and l.deleted_at is null
      where k.account_id = me.account_id and k.done_at is null and k.ai_ref like 'promise:%'),
    'late_mine', (select to_jsonb(t) from (select count(*) over () as count, k.due_at, l.name, l.number from tycoons_crm.lead_tasks k join tycoons_crm.leads l on l.id = k.lead_id and l.deleted_at is null
      where k.account_id = me.account_id and k.done_at is null and not k.is_private and k.due_at < now() and coalesce(k.ai_ref, '') not like 'promise:%' and k.assigned_to = me.id
      order by k.due_at limit 1) t),
    'late_team', (select to_jsonb(t) from (select count(*) over () as count, k.due_at, l.name, l.number from tycoons_crm.lead_tasks k join tycoons_crm.leads l on l.id = k.lead_id and l.deleted_at is null
      where k.account_id = me.account_id and k.done_at is null and not k.is_private and k.due_at < now() and coalesce(k.ai_ref, '') not like 'promise:%' and k.assigned_to is distinct from me.id
      order by k.due_at limit 1) t)
  ) into v;
  return v;
end $f$;
revoke all on function public.owner_status() from public, anon, authenticated;
grant execute on function public.owner_status() to service_role;
