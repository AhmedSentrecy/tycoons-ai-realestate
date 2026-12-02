-- Article research proposals (2 Dec 2026)
-- When an article's web research finds that the developer's site (or two independent non-broker
-- sources) contradicts a project's location / sub_area, article-generate files a pending row in
-- admin_change_requests created by this user. The owner approves or rejects it in «الموافقات»;
-- nothing changes on its own. The user has no usable password (random hash) and can't log in.
insert into public.admin_users (username, display_name, role, password_salt, password_hash, password_iterations)
select 'article-research', 'بحث المقالات (اقتراحات)', 'proposer',
       md5(random()::text || clock_timestamp()::text), md5(random()::text) || md5(random()::text), 210000
where not exists (select 1 from public.admin_users where username = 'article-research');
