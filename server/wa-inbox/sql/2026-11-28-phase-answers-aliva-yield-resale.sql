-- Ahmed's answers, 28 Nov 2026 (23:30):
--  «ربط المراحل»: 1 Selina → Swan Lake Residence (new), 4 ETAPA Square, 6 The Estates Residence, 7 Lagoona, 10 Campus District 5,
--  11 Grand Valleys (same), 12 N Line - Nest Residence (same), 13 Yellow Y21, 14 Chillout Park (WhatsApp name) = yes;
--  2 Acasa Alma, 3 Acasa Mia, 8 Ever New Cairo (Cred), 9 Mindset = no (projects of their own); 5 Saada stays open.
--  Aliva: say «2% down» only; the other down-payment parts only if the client asks.
--  Delivered projects: a yield under 4% on today's price is not said (it needs the launch price); kept in evidence.
--  Ready resale cheaper than the cheapest new price per m²: said only if the client asks.
begin;

-- 1) Selina: Swan Lake Residence (Hassan Allam, New Cairo) becomes the main project; Selina's card becomes its card.
insert into projects (name, developer, location, area_group, sub_area, status, slug)
select 'Swan Lake Residence', developer, location, area_group, sub_area, 'available', 'swan-lake-residence--hassan-allam'
from projects where name = 'The Selina Swan Lake Residences' and merged_into is null
  and not exists (select 1 from projects where slug = 'swan-lake-residence--hassan-allam');
update project_link_questions set master_id = (select id from projects where slug = 'swan-lake-residence--hassan-allam') where id = 1;
insert into project_experts (slug, project_id, card, card_version, status, sources, updated_at, reviewed_at, note)
select 'swan-lake-residence--hassan-allam', (select id from projects where slug = 'swan-lake-residence--hassan-allam'),
  jsonb_set(jsonb_set(card, '{project,slug}', '"swan-lake-residence--hassan-allam"'), '{project,name_en}', '"Swan Lake Residence"'),
  card_version, 'active', sources, now(), now(), 'from The Selina card: Selina is a phase of Swan Lake Residence'
from project_experts where slug = 'the-selina-swan-lake-residences--hassan-allam'
on conflict (slug) do nothing;

-- 2) merges (yes answers)
select merge_project(q.child_id, q.master_id, case when q.id in (11, 12) then null else q.phase end)
from project_link_questions q where q.id in (1, 4, 6, 7, 10, 11, 12, 13) and q.status = 'pending';
insert into wa_project_aliases (alias_key, alias, project_id)
select lower(regexp_replace(q.child_name, '[^A-Za-z0-9]+', '', 'g')), q.child_name, q.master_id
from project_link_questions q where q.id in (1, 4, 6, 7, 10, 11, 12, 13, 14)
on conflict (alias_key) do update set project_id = excluded.project_id;
update project_link_questions set status = 'yes', decided_at = now() where id in (1, 4, 6, 7, 10, 11, 12, 13, 14);
update project_link_questions set status = 'no', decided_at = now() where id in (2, 3, 8, 9);

-- 3) Aliva: 2% down in every sales line; the rest of the down payment only if asked.
update project_experts set updated_at = now(), card =
  jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(card,
    '{summary,key_facts,0}', '"أحدث نظام سداد: مقدم 2% بس على 14 سنة، أو مقدم 5% على 12 سنة."'),
    '{summary,advantage}', '"أقل مقدم في مشاريع ماونتن فيو شرق القاهرة: 2% بس على 14 سنة."'),
    '{payment_plans,phases,0,down_payment}', '"2%"'),
    '{payment_plans,phases,1,down_payment}', '"5%"'),
    '{ask_only_if_client_asks}', coalesce(card->'ask_only_if_client_asks', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'topic', 'باقي دفعات المقدم',
      'answer', 'المقدم 2% عند التعاقد وبعدها دفعتين كمان 2% و2%، ونظام الـ 5% بعده دفعة 5% تانية، والأنظمة backloaded.')))
where slug = 'mountain-view-aliva--mountain-view' and card->'summary'->'key_facts'->>0 like 'أحدث نظام سداد: 6%%';

-- 4) Delivered projects with a yield under 4% on today's price: not said; kept in evidence for later (launch price).
update project_experts set updated_at = now(), card =
  jsonb_set(
    jsonb_set(
      (card - 'yield_example')
        || jsonb_build_object('ask_only_if_client_asks', coalesce((select jsonb_agg(a) from jsonb_array_elements(card->'ask_only_if_client_asks') a where a->>'topic' <> 'الإيجار قصاد المدفوع لحد الاستلام'), '[]'::jsonb)),
      '{summary,key_facts}', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(card->'summary'->'key_facts') f where f !~ 'العائد'), '[]'::jsonb)),
    '{evidence,yield_on_today_price}', jsonb_build_object('yield_example', card->'yield_example',
      'reason', 'مشروع متسلم والعائد على سعر النهارده تحت 4%؛ متقالش لحد ما ييجي سعر اللونش'))
where slug in ('badya--palm-hills-developments', 'bloomfields--tatweer-misr', 'capital-gardens--palm-hills', 'il-monte-galala-towers--tatweer-misr',
  'keeva--al-ahly-sabbour', 'o-west--orascom', 'palm-hills-new-cairo--palm-hills-developments', 'palm-parks--palm-hills', 'sodic-east--sodic',
  'villette--sodic', 'zed-east--ora', 'mountain-view-icity-october--mountain-view')
  and card ? 'yield_example';

-- 5) Ready resale cheaper than the cheapest new price per m²: only if the client asks.
update project_experts set updated_at = now(), card =
  jsonb_set(jsonb_set(jsonb_set(card,
    '{resale,say_only_if_client_asks}', 'true'),
    '{summary,key_facts}', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(card->'summary'->'key_facts') f where f !~ '^الريسيل'), '[]'::jsonb)),
    '{ask_only_if_client_asks}', coalesce((select jsonb_agg(a) from jsonb_array_elements(card->'ask_only_if_client_asks') a where a->>'topic' <> 'الريسيل'), '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('topic', 'الريسيل',
        'answer', 'الريسيل الجاهز: حوالي ' || round((card->'resale'->'price_per_sqm_egp'->>'average')::numeric / 1000) || ' ألف للمتر.')))
where slug in ('capital-gardens--palm-hills', 'd-bay--tatweer-misr', 'district-5--marakez', 'el-patio-oro--la-vista-developments',
  'hacienda-west--palm-hills-developments', 'il-monte-galala-towers--tatweer-misr', 'keeva--al-ahly-sabbour', 'palm-hills-alexandria--palm-hills',
  'palm-hills-new-cairo--palm-hills-developments', 'palm-parks--palm-hills', 'patio-casa--la-vista-developments', 'zed-east--ora')
  and card ? 'resale';
commit;
