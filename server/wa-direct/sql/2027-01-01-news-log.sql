-- What the sorter of the developers' news did by itself (server/wa-direct/news.ts). One row for each offer or launch it
-- published, each fact it kept and each question it drafted. Nothing is deleted here: an undo is a date.
create table if not exists public.wa_news_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  update_id bigint references public.wa_project_updates(id) on delete set null,
  project_id uuid references public.projects(id) on delete cascade,
  action text not null check (action in ('published', 'fact', 'asked', 'looked', 'linked')),
  offer_id bigint references public.project_offers(id) on delete set null,
  replaced bigint[] not null default '{}',
  line text,
  reason text,
  before jsonb,
  shelf_until date,
  asked_on date,
  told_at timestamptz,
  undone_at timestamptz,
  retired_at timestamptz
);
create index if not exists wa_news_log_untold on public.wa_news_log (id) where told_at is null and undone_at is null;
create index if not exists wa_news_log_shelf on public.wa_news_log (shelf_until) where retired_at is null and undone_at is null;
-- Two runs at once never ask a developer's group about prices twice.
create unique index if not exists wa_news_log_asked_once on public.wa_news_log (line, asked_on) where action = 'asked';
-- And one piece of news is read by Claude once.
create unique index if not exists wa_news_log_looked_once on public.wa_news_log (update_id) where action = 'looked';
-- Server functions only, with the service key.
alter table public.wa_news_log enable row level security;
revoke all on public.wa_news_log from anon, authenticated;
