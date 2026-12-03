-- 3 Dec 2026: written guides keep no fixed prices. Backup first, then:
--   "الأرقام دي من الوحدات المتاحة …" paragraphs -> {{live_prices}}
--   "في نص الوحدات المتاحة عندنا سعر المتر حوالي X …." sentence -> {{live_price_m2}}
--   " وقت كتابة الصفحة (أكتوبر/نوفمبر 2026)" removed (the page now adds the developer-price date itself)
create table if not exists admin_backup_live_prices_20261203 as select id, slug, article_sections, last_updated_at from projects
  where article_sections::text ~ '(الأرقام دي من الوحدات المتاحة|في نص الوحدات المتاحة عندنا سعر المتر|وقت كتابة الصفحة \()';
update projects p set article_sections = regexp_replace(regexp_replace(regexp_replace(p.article_sections::text,
  '"الأرقام دي من الوحدات المتاحة[^"]*"', '"{{live_prices}}"', 'g'),
  'في نص الوحدات المتاحة عندنا سعر المتر[^".]*\.', '{{live_price_m2}}', 'g'),
  ' ?وقت كتابة الصفحة \((أكتوبر|نوفمبر) 2026\)', '', 'g')::jsonb
where p.id in (select id from admin_backup_live_prices_20261203);
-- restore: update projects p set article_sections = b.article_sections from admin_backup_live_prices_20261203 b where b.id = p.id;
