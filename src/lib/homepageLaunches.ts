// Homepage «طروحات عقارية جديدة» carousel: the projects the admin picked (projects.targeting.homepage_launch),
// with live prices from available units. Falls back to the built-in list when nothing is picked.
import { brainLinked } from "./brainLinked";
import { checkedListings } from "./checkedListings";
import type { Project } from "@/data/projects";
import { arabicField } from "@/lib/arabicFields";
import { deliveryYear } from "../../netlify/functions/_page-consistency.cjs";

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};
const SUPABASE_URL = viteEnv.VITE_SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_KEY = viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

type Row = Record<string, unknown>;
const text = (value: unknown) => String(value ?? "").trim();
const num = (value: unknown) => {
  const parsed = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const AREAS: [RegExp, string, string][] = [
  [/mostakbal|مستقبل/i, "mostakbal-city", "مستقبل سيتي"],
  [/new alamein|العلمين الجديد/i, "new-alamein", "العلمين الجديدة"],
  [/new cairo|fifth settlement|tagamo|التجمع|القاهرة الجديدة/i, "new-cairo", "التجمع / القاهرة الجديدة"],
  [/north coast|sahel|ras el|الساحل|alamein|العلمين/i, "north-coast", "الساحل الشمالي"],
  [/sokhna|galala|السخنة|الجلالة/i, "ain-sokhna", "العين السخنة"],
  [/zayed|زايد/i, "sheikh-zayed", "الشيخ زايد"],
  [/capital|العاصمة/i, "new-capital", "العاصمة الإدارية"],
  [/october|أكتوبر|اكتوبر/i, "october", "6 أكتوبر"],
];

async function rest(path: string, params: URLSearchParams) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}?${params}`, {
    headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? (rows as Row[]) : [];
}

function range(values: number[], suffix = "") {
  const clean = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (!clean.length) return "—";
  const low = clean[0];
  const high = clean[clean.length - 1];
  return low === high ? `${low}${suffix}` : `${low}–${high}${suffix}`;
}

function delivery(texts: string[]) {
  if (texts.some((value) => /ready|immediate|فوري|جاهز/i.test(value))) return "فوري";
  // A year that only starts a duration ("within 4 years of November 2026 launch") is not the delivery year.
  const years = texts.map(deliveryYear).filter(Boolean).sort();
  if (years.length) return years[0] as string;
  const inYears = texts.map((value) => Number((value.match(/(\d+(?:\.\d+)?)\s*years?/i) || [])[1])).filter(Boolean).sort((a, b) => a - b)[0];
  return inYears ? `${inYears} سنين` : "—";
}

/** Lowest price in a launch's developer details (project_offers.details.units[].prices). */
function launchStartPrice(details: unknown) {
  const units = ((details as Row | null)?.units ?? []) as Row[];
  const prices = Array.isArray(units) ? units.flatMap((unit) => Object.values((unit.prices ?? {}) as Row).map(num)).filter((value) => value > 0) : [];
  return prices.length ? Math.min(...prices) : 0;
}

/** Bedrooms and areas written in a launch's details («شقة غرفتين» / «102–124 م²»), for cards with no units yet. */
function launchSpecs(details: unknown) {
  const units = ((details as Row | null)?.units ?? []) as Row[];
  const list = Array.isArray(units) ? units : [];
  const beds = list.map((unit) => { const type = text(unit.type_ar); return /غرفتين/.test(type) ? 2 : num(type.match(/(\d+)\s*غرف/)?.[1]); }).filter((value) => value > 0);
  const areas = list.flatMap((unit) => (text(unit.area_ar).match(/\d+/g) ?? []).map(Number)).filter((value) => value > 20);
  return { beds, areas };
}

export async function loadHomepageLaunches(): Promise<Project[]> {
  // Live launches from the WhatsApp groups (project_offers, kind launch) come first, then the admin's picks.
  const today = new Date().toISOString().slice(0, 10);
  // A marketing row is neither current inventory nor proof of a launch.
  // Linked cards use the admin pick for order and artwork only.
  const launchRows = brainLinked ? [] : await rest("project_offers", new URLSearchParams({
    select: "project_id,details,valid_until,created_at",
    kind: "eq.launch",
    active: "eq.true",
    or: `(valid_until.is.null,valid_until.gte.${today})`,
    order: "created_at.desc",
    limit: "12",
  })).catch(() => [] as Row[]);
  const launchById = new Map(launchRows.map((row) => [text(row.project_id), row]));
  const [picked, launched] = await Promise.all([
    rest("projects", new URLSearchParams({
      select: "id,name,slug,developer,location,image_url,gallery_urls,targeting",
      "targeting->homepage_launch": "not.is.null",
      limit: "12",
    })),
    launchById.size ? rest("projects", new URLSearchParams({
      select: "id,name,slug,developer,location,image_url,gallery_urls,targeting",
      id: `in.(${[...launchById.keys()].join(",")})`,
    })).catch(() => [] as Row[]) : Promise.resolve([] as Row[]),
  ]);
  const seen = new Set<string>();
  const projects = [...launched, ...picked].filter((row) => !seen.has(text(row.id)) && Boolean(seen.add(text(row.id))));
  if (!projects.length) return [];
  const ids = projects.map((row) => text(row.id)).filter(Boolean);
  const units = await rest("units", new URLSearchParams({
    select: "id,project_id,phase,unit_type,bedrooms_text,area_sqm,starting_price,delivery_text",
    availability_status: "eq.available",
    project_id: `in.(${ids.join(",")})`,
    limit: "1000",
  })).catch(() => [] as Row[]);
  // Verify only the candidate minimum of each card. Drop an invalid minimum
  // instead of promoting an unchecked launch estimate or a more expensive row.
  const candidates = projects.flatMap(p => units.filter(u => u.project_id === p.id && num(u.starting_price) > 0)
    .sort((a,b)=>num(a.starting_price)-num(b.starting_price)).slice(0,1)
    .map(u => ({ id:text(u.id), starting_price:num(u.starting_price), project_id:text(p.id),
      project_name:text(p.name), project_slug:text(p.slug), developer:text(p.developer),
      unit_type:text(u.unit_type), phase:text(u.phase), bedrooms_text:text(u.bedrooms_text),
      area_sqm:num(u.area_sqm), delivery_text:text(u.delivery_text) })));
  const verified = new Map((brainLinked ? await checkedListings(candidates) : [])
    .map(u => [u.project_id, u]));
  return projects
    .filter(row => !brainLinked || verified.has(text(row.id)))
    .map((row) => {
      const launch = ((row.targeting as Row | null)?.homepage_launch ?? {}) as Row;
      const own: Row[] = brainLinked ? [verified.get(text(row.id))!] : units.filter((unit) => text(unit.project_id) === text(row.id));
      const launchRow = launchById.get(text(row.id));
      const prices = own.map((unit) => num(unit.starting_price)).filter((value) => value > 0);
      const launchMin = launchRow ? launchStartPrice(launchRow.details) : 0;
      const min = brainLinked ? verified.get(text(row.id))?.starting_price || 0 : launchMin || (prices.length ? Math.min(...prices) : 0);
      const location = text(row.location);
      const [, regionSlug, areaAr] = AREAS.find(([pattern]) => pattern.test(location)) ?? [null, "new-cairo", location];
      const types = own.map((unit) => text(unit.unit_type)).filter(Boolean);
      const commonType = types.sort((a, b) => types.filter((t) => t === b).length - types.filter((t) => t === a).length)[0] ?? "";
      const gallery = text(row.gallery_urls).split(",").map((value) => value.trim()).find(Boolean) ?? "";
      const project: Project & { rank: number } = {
        id: text(row.id),
        projectSlug: text(row.slug) || undefined,
        image: text(launch.image_url) || text(row.image_url) || gallery || "/images/project-apartment.webp",
        badge: brainLinked ? "مشروع" : launchRow ? "طرح جديد" : text(launch.badge) || "جديد",
        type: arabicField(commonType, commonType) || "وحدات",
        typeEn: commonType || "Units",
        developer: text(row.developer),
        title: text(row.name),
        location: areaAr,
        regionSlug,
        price: min ? `${brainLinked ? min / 1e6 : Math.round((min / 1e6) * 10) / 10} مليون جنيه` : "السعر عند الطلب",
        priceM: min / 1e6,
        beds: own.length || !launchRow ? range(own.map((unit) => num(String(unit.bedrooms_text ?? "").match(/\d+/)?.[0]))) : range(launchSpecs(launchRow.details).beds),
        area: own.length || !launchRow ? range(own.map((unit) => Math.round(num(unit.area_sqm))), " م²") : range(launchSpecs(launchRow.details).areas, " م²"),
        delivery: delivery(own.map((unit) => text(unit.delivery_text))),
        rank: launchRow ? 0 : num(launch.rank) || 99,
      };
      return project;
    })
    .sort((a, b) => a.rank - b.rank);
}
