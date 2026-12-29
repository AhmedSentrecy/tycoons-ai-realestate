import { publicText } from "../../netlify/functions/_cash-discount.cjs";
import { articleParagraphAr } from "../../netlify/functions/_article-text.cjs";
const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};

const SUPABASE_URL =
  viteEnv.VITE_SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

export interface ProjectArticleSection {
  heading: string;
  paragraphs: string[];
}

export interface ProjectContentSegment { text: string; href?: string }
export type ProjectContentBlock =
  | { type: "paragraph"; content: ProjectContentSegment[] }
  | { type: "subheading"; text: string }
  | { type: "ordered_list"; items: ProjectContentSegment[][] };
export interface LocalizedProjectSection { key: string; heading: string; blocks: ProjectContentBlock[] }
export interface LocalizedProjectContent {
  h1: string; seo_title: string; seo_description: string;
  article_sections: LocalizedProjectSection[]; faq: ProjectFaq[];
}

export interface ProjectFaq {
  question: string;
  answer: string;
}

export interface ProjectPriceRange {
  unit_type: string;
  area_sqm: number;
  min_price: number;
  max_price: number;
}

export interface ProjectPageContent {
  name: string;
  slug: string;
  developer: string;
  location: string;
  description: string;
  hero_text: string;
  seo_title: string;
  seo_description: string;
  article_sections: ProjectArticleSection[];
  faq: ProjectFaq[];
  highlights: string[];
  seo_keywords: string[];
  targeting: Record<string, unknown>;
  localized_content: Partial<Record<"ar" | "en", LocalizedProjectContent>>;
  price_ranges: ProjectPriceRange[];
  image_url: string;
  gallery_urls: string;
  video_url: string;
  last_updated_at: string;
  /** The developer's logo, from the Supabase brand-logos bucket. */
  logo_url: string;
  logo_on_dark: boolean;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

function articleSections(value: unknown): ProjectArticleSection[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const heading = text(record.heading);
    // Stored paragraphs read like the rest of the page (_article-text.cjs, 14 Dec 2026).
    const paragraphs = stringArray(record.paragraphs).map((paragraph) => articleParagraphAr(paragraph)).filter(Boolean);
    return heading && paragraphs.length ? [{ heading, paragraphs }] : [];
  });
}

function faqs(value: unknown): ProjectFaq[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const question = text(record.question);
    const answer = text(record.answer);
    return question && answer ? [{ question, answer }] : [];
  });
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeHref(value: unknown) {
  const href = text(value).slice(0, 1000);
  if (!href || /[\\\u0000-\u001f\u007f]/.test(href)) return "";
  let decoded: string;
  try { decoded = decodeURIComponent(href); } catch { return ""; }
  if (/[\\\u0000-\u001f\u007f]/.test(decoded) || /^\/\//.test(decoded)) return "";
  try {
    const url = new URL(href, "https://tycoons-inv.com");
    if (/^\/(?!\/)/.test(href) && url.origin === "https://tycoons-inv.com") return href;
    if (/^https:\/\//i.test(href) && url.protocol === "https:") return href;
  } catch { return ""; }
  return "";
}

function segments(value: unknown): ProjectContentSegment[] {
  if (typeof value === "string") return value.trim() ? [{ text: value.slice(0, 5000) }] : [];
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).flatMap((item) => {
    const row = objectValue(item); const label = typeof row.text === "string" ? row.text.slice(0, 5000) : "";
    if (!label.trim()) return [];
    const href = safeHref(row.href); return [{ text: label, ...(href ? { href } : {}) }];
  });
}

function localizedSections(value: unknown): LocalizedProjectSection[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 50).flatMap((item) => {
    const row = objectValue(item); const blocks: ProjectContentBlock[] = [];
    for (const candidate of Array.isArray(row.blocks) ? row.blocks.slice(0, 100) : []) {
      const block = objectValue(candidate);
      if (block.type === "paragraph") { const content = segments(block.content); if (content.length) blocks.push({ type: "paragraph", content }); }
      if (block.type === "subheading") { const value = text(block.text).slice(0, 300); if (value) blocks.push({ type: "subheading", text: value }); }
      if (block.type === "ordered_list") { const items = Array.isArray(block.items) ? block.items.slice(0, 30).map(segments).filter((entry) => entry.length) : []; if (items.length) blocks.push({ type: "ordered_list", items }); }
    }
    return blocks.length ? [{ key: text(row.key).slice(0, 100), heading: text(row.heading).slice(0, 300), blocks }] : [];
  });
}

function localizedContent(value: unknown): Partial<Record<"ar" | "en", LocalizedProjectContent>> {
  const root = objectValue(value); const result: Partial<Record<"ar" | "en", LocalizedProjectContent>> = {};
  for (const lang of ["ar", "en"] as const) {
    const row = objectValue(root[lang]); if (!Object.keys(row).length) continue;
    result[lang] = { h1: text(row.h1).slice(0, 240), seo_title: text(row.seo_title).slice(0, 180), seo_description: text(row.seo_description).slice(0, 500), article_sections: localizedSections(row.article_sections), faq: faqs(row.faq) };
  }
  return result;
}

function priceRanges(value: unknown): ProjectPriceRange[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const unitType = text(record.unit_type);
    const areaSqm = Number(record.area_sqm);
    const minPrice = Number(record.min_price);
    const maxPrice = Number(record.max_price);
    return unitType && areaSqm > 0 && minPrice > 0 && maxPrice >= minPrice
      ? [{ unit_type: unitType, area_sqm: areaSqm, min_price: minPrice, max_price: maxPrice }]
      : [];
  });
}

async function loadRepoGuide(slug: string): Promise<Record<string, unknown> | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  try {
    const response = await fetch(`/project-content/${slug}.json`, { headers: { Accept: "application/json" } });
    if (!response.ok || !(response.headers.get("content-type") || "").includes("json")) return null;
    const body = objectValue(await response.json());
    return Object.keys(objectValue(body.ar)).length ? body : null;
  } catch {
    return null;
  }
}

export async function loadProjectPage(slug: string): Promise<ProjectPageContent | null> {
  const columns = [
    "name",
    "slug",
    "developer",
    "location",
    "description",
    "hero_text",
    "seo_title",
    "seo_description",
    "article_sections",
    "faq",
    "highlights",
    "seo_keywords",
    "targeting",
    "image_url",
    "gallery_urls",
    "video_url",
    "last_updated_at",
    "logo_path",
    "logo_on_dark",
  ].join(",");
  const params = new URLSearchParams({
    select: columns,
    slug: `eq.${slug}`,
    // Same rule as the page builder: every project with a page opens, except one merged into another.
    merged_into: "is.null",
    limit: "1",
  });
  // The repo guide for this project (written at build time), when one exists; it wins over the DB copy.
  const repoGuide = loadRepoGuide(slug);
  const response = await fetch(`${SUPABASE_URL}/rest/v1/projects?${params}`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`project page ${response.status}`);
  const [row] = (await response.json()) as Record<string, unknown>[];
  if (!row) return null;
  const targeting = objectValue(row.targeting);
  const logo = await resolveLogo(text(row.logo_path), row.logo_on_dark === true, text(row.developer));
  return {
    name: text(row.name),
    slug: text(row.slug),
    developer: text(row.developer),
    location: text(row.location),
    description: publicText(row.description),
    hero_text: text(row.hero_text),
    seo_title: text(row.seo_title),
    seo_description: text(row.seo_description),
    article_sections: articleSections(row.article_sections),
    faq: faqs(row.faq),
    highlights: stringArray(row.highlights),
    seo_keywords: stringArray(row.seo_keywords),
    targeting,
    localized_content: localizedContent((await repoGuide) ?? targeting.localized_content),
    price_ranges: priceRanges(targeting.price_ranges),
    image_url: text(row.image_url),
    gallery_urls: text(row.gallery_urls),
    video_url: text(row.video_url),
    last_updated_at: text(row.last_updated_at),
    logo_url: logo.url,
    logo_on_dark: logo.onDark,
  };
}

function brandLogoUrl(path: string) {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/brand-logos/${path.split("/").map(encodeURIComponent).join("/")}` : "";
}

/** The developer's logo (matched by any alias) is shown on every one of its projects. Never throws. */
async function resolveLogo(_projectPath: string, _projectOnDark: boolean, developer: string) {
  if (!developer) return { url: "", onDark: false };
  try {
    const params = new URLSearchParams({ select: "logo_path,logo_on_dark", aliases: `cs.{"${developer.replace(/["\\{},]/g, "")}"}`, limit: "1" });
    const response = await fetch(`${SUPABASE_URL}/rest/v1/developers?${params}`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
    });
    if (!response.ok) return { url: "", onDark: false };
    const [row] = (await response.json()) as { logo_path?: string; logo_on_dark?: boolean }[];
    return { url: brandLogoUrl(text(row?.logo_path)), onDark: row?.logo_on_dark === true };
  } catch {
    return { url: "", onDark: false };
  }
}
