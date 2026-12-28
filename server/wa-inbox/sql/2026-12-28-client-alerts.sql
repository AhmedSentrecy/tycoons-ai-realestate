-- What Ahmed was already told about a client who waits (server/wa-direct/waits.ts), so nothing is told twice.
-- Row level security with no policy: only the service role (the Edge Function) reads or writes it.
create table if not exists public.wa_client_alerts (
  ref text not null,
  item text not null,
  created_at timestamptz not null default now(),
  primary key (ref, item)
);
alter table public.wa_client_alerts enable row level security;
