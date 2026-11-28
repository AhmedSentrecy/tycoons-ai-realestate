-- Project details («تفاصيل المشروع») for the big developers, built from Tycoons inventory on 2026-11-28
-- by data/2026-11-28-build-project-details.py: payment plans, price per meter now, delivery, finishing,
-- delivery status. Rent/resale/yield only where enough market figures exist (O West).
-- Loaded from the committed JSON (public repo) with pg_net:
--   select net.http_get('https://raw.githubusercontent.com/AhmedSentrecy/tycoons-ai-realestate/<commit>/server/wa-inbox/sql/data/2026-11-28-big-developers-project-details.json');
--   then, with the request id:
insert into project_experts (project_id, slug, card, sources, card_version, status, note, reviewed_at, updated_at)
select p.id, p.slug, c.card,
  '["مخزون Tycoons، نوفمبر 2026", "حالة التسليم: مراجعة السوق، 28 نوفمبر 2026"]'::jsonb,
  '2026-11-28', 'active', 'من مخزون Tycoons؛ الإيجار والريسيل بيتضافوا لما يبقى فيه أرقام كفاية', now(), now()
from net._http_response r
cross join lateral jsonb_array_elements(r.content::jsonb) as c(card)
join projects p on p.slug = c.card->'project'->>'slug'
where r.id = :request_id and r.status_code = 200
on conflict (slug) do nothing;
