import { inventoryUnitId, type InventoryUnit } from "@/lib/inventory";
import { evidenceAvailable, evidenceGeneration } from "./evidenceRefresh";
import { brainLinked } from './brainLinked';
import { listingTermsDigest, observationDigest } from "@/lib/listingTerms";

export type UnitPaymentQuote = { kind: "confirmed" | "estimate"; spoken: string };
export type PriceWording = {price_spoken: string; price_date_spoken: string; first_presentation?: string; first_presentation_en?: string; project_spoken?: string; developer_spoken?: string; phase_spoken?: string};
type Check = { quote: UnitPaymentQuote | null; monthly: number | null; wording?: PriceWording };
type Payload = { answers?: unknown; property?: unknown; project?: unknown; query?: string; results?: { unit_id?: string }[];
  exact_count?: number; alternative_count?: number; returned_count?: number;
  project_match?: { name?: string; developer?: string }; interpreted?: string; clarification?: string };

export function mentionsPayment(text: string): boolean {
  return /تقسيط|قسط|قساط|مقدم|سداد|دفع|شهري|instal{1,2}ment|monthly|payment|deposit/i.test(text.replace(/[\u064B-\u065F]/g, ""));
}

function eligible(unit: InventoryUnit) {
  return unit.id && unit.project_name && unit.unit_type && unit.availability_status === "available"
    && unit.area_sqm && Number.isFinite(unit.area_sqm) && unit.area_sqm > 0
    && Number.isFinite(unit.starting_price) && unit.starting_price > 0;
}

export async function paymentRequest(name: "search_properties" | "get_property_details",
  args: { company_faq: true } | { unit_id: string } | { project_slug: string } | { query: string; limit: 8 | 10 }, signal?: AbortSignal, voice = false): Promise<Payload | null> {
  if (signal?.aborted || !evidenceAvailable()) return null;
  const generation = evidenceGeneration();
  try {
    const timeout = AbortSignal.timeout(12_000);
    const guard = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await fetch("/mcp", {
      method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
      signal: guard,
      headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-11-25",
        ...(voice ? {"X-Tycoons-Channel":"voice"} : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    if (!response.ok) return null;
    const rpc = await response.json();
    if (!evidenceAvailable() || generation !== evidenceGeneration() || guard.aborted || rpc?.jsonrpc !== "2.0" || rpc.id !== 1 || rpc.error || rpc.result?.isError !== false) return null;
    return rpc.result.structuredContent ?? null;
  } catch {
    return null;
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

// Both the shortlist and the single-unit card require the same live identity
// and terms. An unavailable, withdrawn, ambiguous or changed unit cannot match.
export async function checkUnitPayment(unit: InventoryUnit, row: unknown): Promise<Check | null> {
  const property = record(row);
  if (!eligible(unit) || property.listing_verified !== true || property.unit_id !== inventoryUnitId(unit) || property.availability !== "available"
    || property.project !== unit.project_name || property.developer !== unit.developer || property.location !== unit.location
    || property.unit_type !== unit.unit_type || property.bedrooms !== unit.bedrooms_text || property.area_sqm !== unit.area_sqm
    || property.starting_price_egp !== unit.starting_price || property.delivery !== unit.delivery_text) return null;

  // The public link alone does not identify a phase, or two otherwise
  // identical units. Compare the existing Brain observation, including the
  // original database ID. This value is never used to find or create a unit.
  if (brainLinked || Object.hasOwn(property, "listing_observation_sha256")) {
    if (property.finishing !== unit.finishing) return null;
    const proof = record(property.data_provenance);
    try {
      const stamp = await observationDigest([unit.id, property.unit_id, unit.starting_price, proof.source_type,
        proof.source_date, proof.confirmed_at, proof.valid_until ?? null, unit.project_id, unit.unit_type,
        unit.phase ?? "", unit.project_name, unit.developer]);
      if (stamp !== property.listing_observation_sha256) return null;
    } catch { return null; }
  }
  const said = record(property.price_wording);
  const wording = typeof said.price === "string" && said.price.trim() && typeof said.dated === "string" &&
    said.dated.trim() && !said.requires_review ? {price_spoken:said.price, price_date_spoken:said.dated,
      ...(typeof said.first_presentation === "string" && said.first_presentation.trim() ?
        {first_presentation:said.first_presentation}:{}),
      ...(typeof said.first_presentation_en === "string" && said.first_presentation_en.trim() ?
        {first_presentation_en:said.first_presentation_en}:{}),
      ...(typeof property.project_spoken==="string"&&property.project_spoken.trim()?
        {project_spoken:property.project_spoken}:{}),
      ...(typeof property.developer_spoken==="string"&&property.developer_spoken.trim()?
        {developer_spoken:property.developer_spoken}:{}),
      ...(typeof property.phase_spoken==="string"&&property.phase_spoken.trim()?
        {phase_spoken:property.phase_spoken}:{})} : undefined;
  const details = record(property.payment_details);
  const confirmed = record(details.confirmed_payment);
  const rough = record(details.rough_monthly);
  if (Object.hasOwn(property, "listing_terms_sha256")) {
    if ((!brainLinked && (rough.reason !== "confirmed_payment" || !details.confirmed_payment)) ||
      (rough.reason === "confirmed_payment") !== !!details.confirmed_payment ||
      Object.hasOwn(property, "down_payment") || Object.hasOwn(property, "installments")) return null;
    try {
      if (property.listing_terms_sha256 !== await listingTermsDigest(unit.down_payment_text, unit.installments_text)) return null;
    } catch { return null; }
  } else if (brainLinked || property.down_payment !== unit.down_payment_text || property.installments !== unit.installments_text) return null;
  if (rough.status === "no_estimate" && rough.monthly_egp === null && rough.spoken === null) {
    if (rough.reason === "confirmed_payment" && typeof confirmed.spoken === "string" && confirmed.spoken.trim()) {
      return { ...(wording ? {wording} : {}), quote: { kind: "confirmed", spoken: confirmed.spoken }, monthly: null };
    }
    if (!details.confirmed_payment && typeof rough.reason === "string"
      && ["developer_installment", "missing_years", "unsupported_down_payment"].includes(rough.reason)) {
      return { ...(wording ? {wording} : {}), quote: null, monthly: null };
    }
  }
  if (!details.confirmed_payment && rough.status === "ok" && rough.reason === null
    && typeof rough.monthly_egp === "number" && Number.isSafeInteger(rough.monthly_egp) && rough.monthly_egp > 0
    && typeof rough.spoken === "string" && rough.spoken.trim()) {
    return { ...(wording ? {wording} : {}), quote: { kind: "estimate", spoken: rough.spoken }, monthly: rough.monthly_egp };
  }
  return null;
}

export async function currentProjectDetails(slug: string, signal?: AbortSignal) {
  if (!brainLinked || !slug) return null;
  const data = await paymentRequest("get_property_details", {project_slug: slug}, signal);
  const p = record(data?.project);
  if (signal?.aborted || data?.property || p.slug !== slug || typeof p.project_id !== "string" || !p.project_id ||
      typeof p.name !== "string" || !p.name || typeof p.developer !== "string" || !p.developer ||
      !Number.isSafeInteger(p.version) || Number(p.version) <= 0 ||
      !Number.isSafeInteger(p.sequence) || Number(p.sequence) <= 0 || !Array.isArray(p.reviewed_facts)) return null;
  return {
    scope: {project_id:p.project_id, project_name:p.name, developer:p.developer, phase:""},
    data: {facts:p.reviewed_facts, expert:record(p.project_expert)},
  };
}

export async function currentUnitDetails(unit: InventoryUnit, signal?: AbortSignal, voice = false) {
  if (!eligible(unit)) return null;
  const data = await paymentRequest("get_property_details", { unit_id: inventoryUnitId(unit) }, signal, voice);
  const checked = await checkUnitPayment(unit, data?.property);
  if (signal?.aborted || !checked) return null;
  const property = record(data?.property);
  const receipt = record(property.reviewed_project);
  const same = Boolean(unit.project_id && unit.project_slug && unit.developer && receipt.project_id === unit.project_id &&
    receipt.slug === unit.project_slug && receipt.developer === unit.developer &&
    Number.isSafeInteger(receipt.version) && Number(receipt.version) > 0 &&
    Number.isSafeInteger(receipt.sequence) && Number(receipt.sequence) > 0);
  return { checked, property, project: same ? {
    facts: Array.isArray(property.reviewed_facts) ? property.reviewed_facts : [],
    expert: record(property.project_expert),
  } : null };
}

export async function resolveUnitPayment(unit: InventoryUnit, signal?: AbortSignal): Promise<UnitPaymentQuote | null> {
  return (await currentUnitDetails(unit, signal))?.checked.quote ?? null;
}
