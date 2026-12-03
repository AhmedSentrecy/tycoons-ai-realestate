-- 3 Dec 2026: one log for Claude calls not logged elsewhere (WhatsApp reader, site group, WhatsApp commands),
-- and claude_spend(since) summing it with article_ai_usage, orb_ai_usage and wa_photo_check_usage.
-- The hourly WhatsApp summary shows today / this month and the balance left (claude_balance_usd read from the
-- Claude Console at claude_balance_as_of, minus what was logged since). Update both settings after a top-up.
create table if not exists ai_usage (
  id bigserial primary key, created_at timestamptz not null default now(), source text not null,
  provider text not null default 'anthropic', model text, input_tokens integer default 0, output_tokens integer default 0,
  cache_read_tokens integer default 0, cache_write_tokens integer default 0, web_searches integer default 0,
  cost_usd numeric(10,5) not null default 0, ref text
);
create index if not exists ai_usage_created_idx on ai_usage (created_at);
alter table ai_usage enable row level security;
create or replace function claude_spend(since timestamptz)
returns table(source text, cost_usd numeric) language sql stable security definer set search_path = public as $$
  select source, sum(cost_usd) from ai_usage where provider = 'anthropic' and created_at >= since group by source
  union all select 'articles', sum(cost_usd) from article_ai_usage where provider = 'anthropic' and created_at >= since
  union all select 'orb', sum(cost_usd) from orb_ai_usage where provider = 'anthropic' and created_at >= since
  union all select 'photo_check', sum((input_tokens * 2 + output_tokens * 10) / 1000000.0) from wa_photo_check_usage where created_at >= since
$$;
revoke all on function claude_spend(timestamptz) from public, anon, authenticated;
insert into media_admin_settings(key, value) values ('claude_balance_usd', '83.46'), ('claude_balance_as_of', '2026-12-03T14:02:00Z')
on conflict (key) do nothing;
