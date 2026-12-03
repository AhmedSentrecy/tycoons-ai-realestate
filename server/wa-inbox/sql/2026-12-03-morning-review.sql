-- 3 Dec 2026: «مراجعة الصبح». wa-inbox action morning_review fills wa_review_items and sends the numbered list
-- to the site group; wa-direct runs "claude نفذ 1 3" answers with the Admin MCP tools (no AI).
create table if not exists wa_review_items (
  id bigserial primary key, created_at timestamptz not null default now(), batch text not null, n integer not null,
  kind text not null, label text not null, tool text not null, args jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','done','failed','expired')), result text, decided_at timestamptz
);
create index if not exists wa_review_items_open_idx on wa_review_items (status, batch);
alter table wa_review_items enable row level security;
-- cron 'wa-morning-review' at 10:13 Cairo (08:13 UTC): the same call as 'wa-hourly-summary' with action morning_review.
