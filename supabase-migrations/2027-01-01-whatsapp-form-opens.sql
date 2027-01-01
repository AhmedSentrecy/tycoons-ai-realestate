-- How many visitors open the WhatsApp form, beside how many fill it in (public.whatsapp_clicks).
-- Insert-only with the public key, like whatsapp_clicks: nobody can read rows with it.
-- No name, number or message is kept. Undo: drop table public.whatsapp_form_opens;
create table if not exists public.whatsapp_form_opens (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  placement text check (length(placement) <= 60),
  button_label text check (length(button_label) <= 120),
  page_path text check (length(page_path) <= 300),
  project_slug text check (length(project_slug) <= 160),
  traffic_source text check (length(traffic_source) <= 40),
  device text check (length(device) <= 20)
);
alter table public.whatsapp_form_opens enable row level security;
revoke all on public.whatsapp_form_opens from anon, authenticated;
grant insert (placement, button_label, page_path, project_slug, traffic_source, device) on public.whatsapp_form_opens to anon, authenticated;
drop policy if exists whatsapp_form_opens_add on public.whatsapp_form_opens;
create policy whatsapp_form_opens_add on public.whatsapp_form_opens for insert to anon, authenticated with check (true);
