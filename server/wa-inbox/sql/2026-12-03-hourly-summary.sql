-- Hourly WhatsApp summary to «Website offers and updates» (3 Dec 2026): fixed template, no AI.
-- Sent only when something changed; urgent items once each (media_admin_settings wa_summary_seen / wa_summary_last).
select cron.schedule('wa-hourly-summary', '7 * * * *', $$
  select net.http_post(
    url := 'https://coqnjymekrkoausiiytm.supabase.co/functions/v1/wa-inbox',
    body := jsonb_build_object('action', 'hourly_summary'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-intake-key', (select value from public.media_admin_settings where key = 'wa_inbox_key')),
    timeout_milliseconds := 5000
  );
$$);
