-- 3 Dec 2026: command mode in «website offers and updates» (server/wa-direct/commands.ts).
create table if not exists wa_commands (
  id bigserial primary key,
  log_id bigint,
  created_at timestamptz not null default now(),
  sender text,
  command text not null,
  reply text,
  status text not null default 'running' check (status in ('running','done','awaiting','error','ignored')),
  tools_used jsonb,
  error text
);
alter table wa_commands enable row level security;
-- Settings (media_admin_settings): wa_command_owner = Ahmed's number; wa_command_mcp_key = the key part of an
-- owner Admin MCP link made in the admin («Admin MCP» → «اعمل لينك جديد», label «أوامر الواتساب»).
