-- Where each guide's focus keyword came from, and how it does on Google afterwards (Nov 2026).
-- article_seo_briefs: written by netlify/functions/article-generate.cjs for every guide it writes.
-- article_search_stats: written weekly by netlify/functions/gsc-sync.cjs from Search Console.
-- article_keyword_source_report: free sources vs DataForSEO, side by side.
-- Service role only (RLS on, no policies): the public site never reads these.

create table if not exists public.article_seo_briefs (
  id bigint generated always as identity primary key,
  project_id uuid references public.projects(id) on delete set null,
  language text not null check (language in ('ar', 'en')),
  keyword text not null,
  source text not null, -- dataforseo | search_console | google_autocomplete | google_trends | ai
  question_source text,  -- dataforseo | google_autocomplete | null
  brief jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists article_seo_briefs_project_idx on public.article_seo_briefs (project_id, language, created_at desc);
alter table public.article_seo_briefs enable row level security;

create table if not exists public.article_search_stats (
  id bigint generated always as identity primary key,
  keyword text not null,
  language text not null check (language in ('ar', 'en')),
  period_start date not null,
  period_end date not null,
  clicks integer not null default 0,
  impressions integer not null default 0,
  ctr numeric(7,4) not null default 0,
  position numeric(6,2),
  top_page text,
  fetched_at timestamptz not null default now(),
  unique (keyword, language, period_end)
);
alter table public.article_search_stats enable row level security;

create or replace view public.article_keyword_source_report with (security_invoker = true) as
with latest_brief as (
  select distinct on (project_id, language) project_id, language, keyword, source, created_at
  from public.article_seo_briefs
  where project_id is not null and coalesce(brief->>'translation_of', '') = ''
  order by project_id, language, created_at desc
), latest_stats as (
  select distinct on (keyword, language) keyword, language, clicks, impressions, ctr, position, period_end
  from public.article_search_stats
  order by keyword, language, period_end desc
)
select
  b.source,
  b.language,
  count(*) as guides,
  count(*) filter (where b.created_at < now() - interval '28 days') as guides_older_than_4_weeks,
  count(s.keyword) as guides_with_google_data,
  round(avg(s.position), 1) as avg_position,
  count(*) filter (where s.position <= 10) as in_top_10,
  coalesce(sum(s.clicks), 0) as clicks_last_28_days,
  coalesce(sum(s.impressions), 0) as impressions_last_28_days,
  case when sum(s.impressions) > 0 then round(100.0 * sum(s.clicks) / sum(s.impressions), 2) end as ctr_percent
from latest_brief b
left join latest_stats s on s.keyword = b.keyword and s.language = b.language
group by b.source, b.language
order by b.language, b.source;

revoke all on public.article_seo_briefs, public.article_search_stats, public.article_keyword_source_report from anon, authenticated;
