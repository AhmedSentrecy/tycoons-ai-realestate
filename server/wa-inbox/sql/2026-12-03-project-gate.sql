-- «بوابة المشاريع» + cleanup of expired 7-day holds (3 Dec 2026).

-- 1) Already applied on 3 Dec 2026 (migration wa_inbox_expired_holds_cleanup_20261203):
--    held units whose 7 days were over became "expired" (375), or went back to review when their price
--    was cheaper than the site unit (30). Backup: public.admin_backup_wa_held_expired_20261203 (405 rows).
alter table public.wa_unit_inbox drop constraint if exists wa_unit_inbox_status_check;
alter table public.wa_unit_inbox add constraint wa_unit_inbox_status_check
  check (status = any (array['pending','approved','rejected','held','expired']));

-- 2) Names the admin chose to ignore: their waiting units / updates close, and later ones close by themselves.
create table if not exists public.wa_ignored_names (
  alias_key text primary key,
  alias text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.wa_ignored_names enable row level security;
comment on table public.wa_ignored_names is 'WhatsApp project names ignored in «بوابة المشاريع» (alias key as in wa_project_aliases).';
