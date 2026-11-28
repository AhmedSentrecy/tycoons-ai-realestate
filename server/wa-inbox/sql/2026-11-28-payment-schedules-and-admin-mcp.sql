-- «خطة السداد» per project phase, and «Admin MCP» links (owner makes them for any admin user).
-- Read only by the expert-cards Edge Function and Netlify functions (service role); RLS on with no policies.

create table if not exists public.payment_schedules (
  id bigint generated always as identity primary key,
  slug text not null references public.project_experts(slug) on delete cascade,
  phase text not null default 'كل المراحل',
  status text not null default 'needs_review' check (status in ('ready', 'not_ready', 'needs_review')),
  plan jsonb not null default '{}'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  source_files jsonb not null default '[]'::jsonb,
  extracted_by text check (extracted_by in ('api', 'mcp', 'manual')),
  note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (slug, phase)
);
alter table public.payment_schedules enable row level security;
comment on table public.payment_schedules is 'Payment plan of one project phase (% of unit price per year). Not a condition for units to publish.';

create table if not exists public.admin_mcp_links (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.admin_users(id) on delete cascade,
  label text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);
alter table public.admin_mcp_links enable row level security;
comment on table public.admin_mcp_links is 'Admin MCP links; the key is an admin session token (media_admin_sessions) of user_id.';

insert into storage.buckets (id, name, public)
values ('payment-plans', 'payment-plans', false)
on conflict (id) do nothing;
