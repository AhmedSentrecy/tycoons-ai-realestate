import { parseUnitParam } from "@/lib/unitUrl";

import { publicUnit, canonicalProjectSlug } from "../../netlify/functions/_inventory-facts.cjs";
import type { PaymentWindow } from "../../netlify/functions/_payment-window.cjs";

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};

const SUPABASE_URL =
  viteEnv.VITE_SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

export interface UnitPageData {
  id: string;
  project_id: string;
  project_slug: string;
  project_name: string;
  developer: string;
  location: string;
  unit_type: string;
  bedrooms_text: string;
  area_sqm: number;
  starting_price: number;
  down_payment_text: string;
  installments_text: string;
  delivery_text: string;
  finishing: string;
  description: string;
  image_url: string;
  gallery_urls: string;
  brochure_url: string;
  video_url: string;
  last_updated_at: string;
  /** Every payment plan the developer announced for the unit (Dec 2026); [] for a unit saved with the two old fields only. */
  payment_plans: unknown;
  /** The confirmed plan and running offer from the one window; null when nothing is confirmed for the unit. */
  payment: PaymentWindow | null;
  /** The project's own plan, shown (labelled «خطة المشروع») only when the unit has none of its own. */
  project_down_payment_text: string;
  project_installments_text: string;
  project_image_url: string;
  project_gallery_urls: string;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function numberValue(value: unknown) {
  const parsed = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function slugify(value: unknown) {
  return text(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function getRows(table: string, params: URLSearchParams) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
    cache: "no-store",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${table} ${response.status}`);
  return (await response.json()) as Record<string, unknown>[];
}

export interface SiblingUnitRow {
  id: string;
  unit_type: string;
  bedrooms_text: string;
  area_sqm: number;
  starting_price: number;
}

export async function loadUnitSiblings(projectId: string, excludeId: string): Promise<SiblingUnitRow[]> {
  if (!projectId) return [];
  const params = new URLSearchParams({
    select: "id,unit_type,bedrooms_text,area_sqm,starting_price",
    project_id: `eq.${projectId}`,
    id: `neq.${excludeId}`,
    availability_status: "eq.available",
    limit: "20",
  });
  try {
    const rows = await getRows("units", params);
    return rows.map((row) => ({
      id: text(row.id),
      unit_type: text(row.unit_type),
      bedrooms_text: text(row.bedrooms_text),
      area_sqm: numberValue(row.area_sqm),
      starting_price: numberValue(row.starting_price),
    }));
  } catch {
    return [];
  }
}

// Never combine a price read and a payment read for different versions.
async function loadUnitPayment(unitId: string, price: number): Promise<PaymentWindow | null> {
  const response = await fetch(`/.netlify/functions/unit-payment?id=${encodeURIComponent(unitId)}`, {
    headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error("Unit verification unavailable");
  const body = await response.json();
  if (body?.listing_verified !== true || body.price !== price) throw Error("Unit changed");
  return body.payment && Array.isArray(body.payment.base) ? body.payment : null;
}

export async function loadUnitPage(id: string): Promise<UnitPageData | null> {
  // The URL holds a readable slug ("<8 hex>-words") or a legacy UUID.
  const parsed = parseUnitParam(id);
  if (!parsed) return null;
  const unitParams = new URLSearchParams({
    select:
      "id,project_id,project_name,developer,location,unit_type,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,delivery_text,finishing,description,image_url,gallery_urls,brochure_url,video_url,last_updated_at",
    availability_status: "eq.available",
    limit: "2",
  });
  if (parsed.uuid) unitParams.append("id", `eq.${parsed.uuid}`);
  else {
    unitParams.append("id", `gte.${parsed.prefix}-0000-0000-0000-000000000000`);
    unitParams.append("id", `lte.${parsed.prefix}-ffff-ffff-ffff-ffffffffffff`);
  }
  const rows = await getRows("units", unitParams);
  if (rows.length !== 1) return null;
  const unit = publicUnit(rows[0]);

  const projectId = text(unit.project_id);
  const projectParams = new URLSearchParams({
    select: "name,slug,image_url,gallery_urls",
    id: `eq.${projectId}`,
    limit: "1",
  });
  const [[project], payment] = await Promise.all([
    projectId ? getRows("projects", projectParams) : Promise.resolve([] as Record<string, unknown>[]),
    loadUnitPayment(text(unit.id), numberValue(unit.starting_price)),
  ]);

  return {
    id: text(unit.id),
    project_id: projectId,
    project_slug:
      canonicalProjectSlug(text(project?.slug)) ||
      `${slugify(project?.name || unit.project_name)}--${slugify(unit.developer)}`,
    project_name: text(unit.project_name),
    developer: text(unit.developer),
    location: text(unit.location),
    unit_type: text(unit.unit_type),
    bedrooms_text: text(unit.bedrooms_text),
    area_sqm: numberValue(unit.area_sqm),
    starting_price: numberValue(unit.starting_price),
    down_payment_text: "",
    installments_text: "",
    delivery_text: text(unit.delivery_text),
    finishing: text(unit.finishing),
    description: "",
    image_url: text(unit.image_url),
    gallery_urls: text(unit.gallery_urls),
    brochure_url: text(unit.brochure_url),
    video_url: text(unit.video_url),
    last_updated_at: text(unit.last_updated_at),
    payment_plans: [],
    payment,
    project_down_payment_text: "",
    project_installments_text: "",
    project_image_url: text(project?.image_url),
    project_gallery_urls: text(project?.gallery_urls),
  };
}
