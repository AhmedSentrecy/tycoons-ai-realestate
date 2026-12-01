-- ChatGPT proposer link (1 Dec 2026)
-- A third admin role, 'proposer', for ChatGPT's Admin MCP link. It can read everything the MCP reads,
-- but every change it wants is stored here as a proposal. The owner approves or rejects each one from
-- his own Admin MCP link (tool proposal_decide), which then runs the change with the owner's permissions.
-- RLS on + no policies = service role only (same as the other admin tables).

-- 1) Allow the new role.
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public' and rel.relname = 'admin_users' and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%role%'
  loop
    execute format('alter table public.admin_users drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.admin_users
  add constraint admin_users_role_check check (role in ('owner', 'editor', 'proposer'));

-- 2) Proposals waiting for the owner.
create table if not exists public.admin_mcp_proposals (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  created_by uuid not null references public.admin_users(id),
  tool text not null,
  args jsonb not null default '{}'::jsonb,
  summary text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'failed')),
  decided_by uuid references public.admin_users(id),
  decided_at timestamptz,
  note text,
  result jsonb
);
create index if not exists admin_mcp_proposals_status_idx on public.admin_mcp_proposals (status, id);
alter table public.admin_mcp_proposals enable row level security;
comment on table public.admin_mcp_proposals is
  'Changes ChatGPT (proposer Admin MCP link) wants; applied only when the owner approves them with proposal_decide.';

-- 3) The ChatGPT user. It has no usable password (random hash), so it can only work through an
--    Admin MCP link the owner makes for it in the admin («Admin MCP» → choose «ChatGPT (اقتراحات)»).
insert into public.admin_users (username, display_name, role, password_salt, password_hash, password_iterations)
select 'chatgpt', 'ChatGPT (اقتراحات)', 'proposer',
       md5(random()::text || clock_timestamp()::text), md5(random()::text) || md5(random()::text), 210000
where not exists (select 1 from public.admin_users where username = 'chatgpt');
