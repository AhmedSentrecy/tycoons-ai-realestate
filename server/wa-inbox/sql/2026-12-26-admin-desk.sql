-- 26 Dec 2026: the Admin's desk (server/wa-direct/desk.ts). Two new tables and one index on wa_review_items; no row is changed or removed.
-- wa_admin_threads: what the Admin said in a developer's group and still waits on (a question Ahmed approved, or an
--   invitation she answered with "هبلغ أحمد وأرد عليك").
-- wa_admin_calendar: Ahmed's appointments with developers. Separate from the clients' meetings in the CRM.
create table if not exists public.wa_admin_threads (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('question', 'invite')),
  state text not null default 'sent' check (state in ('sent', 'nudged', 'answered', 'closed', 'test')),
  group_id text not null,
  group_name text,
  topic text,
  body text,
  message_id text,
  nudge_at timestamptz,
  answered_at timestamptz,
  answer text,
  back jsonb not null default '{}'::jsonb
);
create index if not exists wa_admin_threads_open_idx on public.wa_admin_threads (group_id, state);
-- One invitation per group and day: the same message handed over twice cannot be answered twice.
create unique index if not exists wa_admin_threads_invite_key on public.wa_admin_threads (group_id, topic) where kind = 'invite';
alter table public.wa_admin_threads enable row level security;

create table if not exists public.wa_admin_calendar (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  day date not null,
  at_time text not null default '',
  title text not null,
  group_id text,
  group_name text,
  thread_id bigint references public.wa_admin_threads (id) on delete set null,
  state text not null default 'confirmed' check (state in ('confirmed', 'proposed', 'cancelled'))
);
create index if not exists wa_admin_calendar_day_idx on public.wa_admin_calendar (day);
alter table public.wa_admin_calendar enable row level security;

-- A number belongs to one open question at a time (older rows that share one are closed already).
create unique index if not exists wa_review_items_open_number on public.wa_review_items (n) where status = 'open';

-- Setting wa_admin_ask (media_admin_settings): 'test' = everything for developers goes to Ahmed's own group instead,
-- 'on' = the developers' groups, anything else = off. No row = off.
