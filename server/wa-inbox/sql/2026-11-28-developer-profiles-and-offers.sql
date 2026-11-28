-- «معلومات المطور»: one row per developer (projects.developer). Every project's details
-- (project_experts) take developer_summary from here, so a company figure is edited once.
create table if not exists developer_profiles (
  developer text primary key,          -- exactly projects.developer
  name_ar text not null,
  profile jsonb not null default '{}'::jsonb,   -- same shape as card.developer_summary
  sources jsonb not null default '[]'::jsonb,   -- internal only, never in the views
  status text not null default 'active',
  note text,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table developer_profiles enable row level security;

create or replace view developer_profiles_public as
  select developer, name_ar, profile, updated_at from developer_profiles where status = 'active';

-- Project details: the developer's profile (when there is one) replaces the card's developer_summary.
create or replace view project_experts_public as
  select e.project_id, e.slug, e.card_version,
    ((e.card - 'sources' - 'evidence') || case when d.profile is null then '{}'::jsonb else jsonb_build_object('developer_summary', d.profile) end) as card,
    e.updated_at
  from project_experts e
  left join projects p on p.id = e.project_id
  left join developer_profiles d on d.developer = p.developer and d.status = 'active'
  where e.status = 'active';

create or replace view project_experts_web as
  select e.project_id, e.slug, e.card_version,
    ((e.card - 'sources') || case when d.profile is null then '{}'::jsonb else jsonb_build_object('developer_summary', d.profile) end) as card,
    e.updated_at
  from project_experts e
  left join projects p on p.id = e.project_id
  left join developer_profiles d on d.developer = p.developer and d.status = 'active'
  where e.status = 'active';

insert into developer_profiles (developer, name_ar, profile, sources, reviewed_at) values
('Mountain View', 'ماونتن فيو',
 '{"founded":2005,"chairman":"م. عمرو سليمان","sales_2025":{"value":"104 مليار جنيه","basis":"حسب الشركة"},"deliveries_2025":{"value":"أكتر من 2,200 وحدة حسب ترتيب The Board Consulting (المعلن بيتراوح بين 2,100 و2,500)"},"delivered_units_total":{"value":"أكتر من 19,300 وحدة لحد نص 2026","basis":"حسب الشركة"}}',
 '["https://www.mountainviewegypt.com/story","https://www.mountainviewegypt.com/media-room/news/amr-soliman-forbes-mena-real-estate-2026"]', now()),
('Madinet Masr', 'مدينة مصر',
 '{"founded":1959,"ceo":"م. عبدالله سلام","sales_2025":{"value":"52.1 مليار جنيه (أعلى مبيعات في تاريخها)","basis":"حسب الشركة"},"units_sold_2025":{"value":"4,462 وحدة","basis":"حسب الشركة"},"deliveries_2025":{"value":"1,941 وحدة","basis":"حسب الشركة"}}',
 '["https://madinetmasr.com/en/about-us","https://ent.news/2026/3/775.pdf"]', now()),
('Palm Hills Developments', 'بالم هيلز',
 '{"founded":1997,"chairman":"ياسين منصور (رئيس مجلس الإدارة والرئيس التنفيذي)","sales_2025":{"value":"215 مليار جنيه","basis":"حسب الشركة"},"deliveries_2025":{"value":"2,710 وحدة","basis":"حسب الشركة"},"delivered_units_total":{"value":"حوالي 20,000 وحدة","basis":"حسب الشركة"}}',
 '["https://ir.directfn.com/filecontent/A4A675C6-4B6C-4A4F-895A-68B6584EA184.pdf"]', now()),
('SODIC', 'سوديك',
 '{"founded":1996,"chairman":"طلال الذيابي","sales_2025":{"value":"48.4 مليار جنيه","basis":"حسب الشركة"},"deliveries_2025":{"value":"2,083 وحدة","basis":"حسب الشركة"}}',
 '["https://irfiles.technologyverse.com/sodicv2/FY-2025-Earnings-Release-Eng-VF.pdf"]', now()),
('Orascom', 'أوراسكوم للتنمية',
 '{"founded":1989,"ceo":"أشرف نسيم","sales_2025":{"value":"22.76 مليار جنيه مبيعات عقارية","basis":"حسب الشركة"},"deliveries_2025":{"value":"1,964 وحدة في كل وجهات الشركة","basis":"حسب الشركة"}}',
 '["https://assets.orascomdh.com/ODE_IR_November_2026_438b2b12b9.pdf"]', now()),
('La Vista Developments', 'لافيستا', '{"founded":1991}', '[]', now()),
('Hyde Park Developments', 'هايد بارك', '{"founded":2007,"ceo":"أمين سراج"}', '["https://www.hydeparkdevelopments.com/who-we-are"]', now()),
('Tatweer Misr', 'تطوير مصر', '{"founded":2014,"ceo":"أحمد شلبي"}', '["https://tatweermisr.com/about-us"]', now()),
('Al Ahly Sabbour', 'الأهلي صبور', '{"founded":1994,"chairman":"أحمد صبور"}', '["https://www.alahlysabbour.com/en/about-us"]', now()),
('Hassan Allam', 'حسن علام', '{"founded":2000,"ceo":"محمد علام"}', '["https://www.hap.com.eg/the-story/"]', now()),
('Marakez', 'مراكز', '{"ceo":"أحمد الدمرداش بدراوي"}', '["https://marakez.net/management-team"]', now()),
('Ora Developers', 'أورا', '{"chairman":"نجيب ساويرس"}', '["https://www.oradevelopers.com/about"]', now())
on conflict (developer) do nothing;

-- Offers and news: the 14/12-year Mountain View plan belongs to Aliva and iCity October (one row each).
update sales_facts set project_id = '0fd1ecba-4263-4f56-a570-d6c0a5968ae3', project_name = 'Mountain View Aliva', developer = 'Mountain View', updated_at = now()
  where id = 14 and project_id is null;
insert into sales_facts (category, kind, project_id, project_name, developer, statement_ar, source_type, source_label, source_urls, source_date, valid_until, status, note)
select category, kind, 'f01d0f14-3106-4cd1-994f-f1d68c936f5f', 'Mountain View iCity October', 'Mountain View', statement_ar, source_type, source_label, source_urls, source_date, valid_until, status, 'نسخة من العرض رقم 14 لآي سيتي أكتوبر'
from sales_facts where id = 14
  and not exists (select 1 from sales_facts where project_id = 'f01d0f14-3106-4cd1-994f-f1d68c936f5f' and statement_ar = (select statement_ar from sales_facts where id = 14));

-- SODIC East: current offer on the developer's site, no end date published.
insert into sales_facts (category, kind, project_id, project_name, developer, statement_ar, source_type, source_label, source_urls, source_date, valid_until, status, note)
select 'offer', 'payment_plan', 'a5b12a04-99c5-4a63-bbcf-cd6412d7e890', 'SODIC East', 'SODIC',
  'SODIC East: 0% مقدم على 10 سنين في المراحل المعروضة (Hazel وMeadows وOak وAmberwood)',
  'web', 'موقع سوديك، 28 نوفمبر 2026', array['https://www.sodic.com/our-developments/sodic-east'], '2026-11-28', null, 'active',
  'عرض حالي من غير تاريخ نهاية منشور'
where not exists (select 1 from sales_facts where project_id = 'a5b12a04-99c5-4a63-bbcf-cd6412d7e890' and statement_ar like 'SODIC East: 0%%');
