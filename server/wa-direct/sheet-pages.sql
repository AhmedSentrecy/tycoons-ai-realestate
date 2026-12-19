-- Isolated candidate. Checkpoints are private working data on the same
-- message. The original group/message identity and RLS remain authoritative.
-- No inventory table, sheet registry, retention job or new grant.
alter table public.wa_message_log add column if not exists sheet_progress jsonb;

create or replace function public.wa_clear_sheet_progress()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.status in ('stored','not_inventory','project_update','budget_expired','group_off')
    or old.message_id is distinct from new.message_id or old.group_id is distinct from new.group_id then
    new.sheet_progress := null;
  end if;
  return new;
end
$$;
revoke all on function public.wa_clear_sheet_progress() from public;
create or replace trigger wa_clear_sheet_progress before update on public.wa_message_log
for each row execute function public.wa_clear_sheet_progress();
