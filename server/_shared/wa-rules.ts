// Fixed WhatsApp inventory rules agreed on 13 Dec 2026. Pure functions: no database, no network, no model.
// 1. Every payment plan of the message is kept (no "longest" or "cheapest" pick). The unit price is the
//    original price before any discount.
// 2. A unit never takes payment terms from its project.
// 3. Unit types come from one fixed list; the developer's own wording is kept beside it.
// 4. Two units are the same unit when project, phase, type and bedrooms match and the areas differ by 6 m2 or less.
// 5. A price per m2 far from the rest of the project goes to review instead of the site.
// 6. An old unit is hidden when a newer price for the same type is 20% or more above it per m2.
type Row = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const digits = (v: string) => v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const key = (v: unknown) => digits(str(v)).toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();

// Reject the whole field if contact information cannot be separated safely.
// Never try to turn a phone number into a price or a shortened delivery date.
export function hasSalesContact(value: unknown): boolean {
  const text = digits(str(value).normalize("NFKC")).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, "")
    .replace(/[۰-۹]/g, ch => String(ch.charCodeAt(0) - 0x6f0));
  return /[^\s@]+@[^\s@]+\.[^\s@]+|(?:wa\.me|api\.whatsapp\.com|t\.me)\/|(?:tel|mailto):/iu.test(text)
    || /(?:^|\D)(?:\+?\d[\s()./-]*){10,15}(?!\d)/u.test(text)
    || /(?:^|\D)(?:15|16|19)\d{3}(?!\d)/u.test(text) && /hotline|call|contact|للتواصل|الساخن|اتصل/iu.test(text)
    || /\b(?:contact (?:us|me|our|sales)|for (?:details|inquiries) contact|sales (?:rep(?:resentative)?|agent|manager|advisor)|whats\s?app|call (?:us|me|now))\b|\b(?:sales|contact|phone|mobile|broker|agent)\s*[:=]|للتواصل|واتس\s*اب|مسؤول المبيعات|مسئول المبيعات|مندوب المبيعات|اتصل (?:بنا|بي)/iu.test(text);
}

// ---------- unit types ----------

export const UNIT_TYPES = [
  "Apartment", "Garden Apartment", "Studio", "Duplex", "Garden Duplex", "Penthouse", "Loft",
  "Townhouse", "Twin House", "Standalone Villa", "Chalet", "Cabin",
  "Serviced Apartment", "Office", "Retail", "Clinic", "F&B", "Pharmacy",
] as const;
export type UnitType = typeof UNIT_TYPES[number];

const G_VILLA = /\bg ?villa\b|جي ?فيلا/;
/**
 * "Villa" or "House" with no word that says which product. A standalone villa at one developer; at another a
 * 175 m2 S-Villa read as "Villa", a 205 m2 "Garden Villa" stacked duplex, a 166 m2 "Den House", even a 90 m2
 * "Terrace Villa" (WhatsApp readings of Nov-Dec 2026).
 */
const GENERIC_VILLA = /\b(villas?|house)\b|فيلا/;
/** Below this size a bare "villa" is not taken for a standalone villa: it waits once for the admin (per project). */
export const SMALL_VILLA_SQM = 250;

// First match wins, so the narrow names come before the wide ones.
const TYPE_RULES: [RegExp, UnitType][] = [
  [/\bpharmacy\b|صيدلي/, "Pharmacy"],
  [/\b(f b|f and b|food court|restaurant|cafe)\b|مطعم|كافيه/, "F&B"],
  [/\b(clinic|clinics|medical|lab|laboratory|ob gyn|pediatricians?|dental|derma)\b|عياد|طبي/, "Clinic"],
  [/\b(retail|shop|shops|commercial|store|bank|banking|gym|showroom|kiosk|hypermarket|supermarket|health beauty)\b|محل|تجاري/, "Retail"],
  [/\b(office|offices|admin|adminstrative|administrative|administration)\b|اداري|إداري|مكتب/, "Office"],
  [/\b(serviced?|hotel|branded)\b.*\b(apartments?|apt|unit|residences?|chalet|studio)\b|\bsuites?\b|فندقي/, "Serviced Apartment"],
  // Product names agreed with Ahmed on 13 Dec 2026.
  // G-Villa (two floors, between an apartment and a townhouse): the site's own product page, its name is kept.
  [G_VILLA, "Duplex"],
  [/\b(i ?villa|ivilla|sky villa)\b/, "Duplex"],
  [/\bsky garden\b/, "Garden Duplex"],
  [/\bsky panorama\b/, "Penthouse"],
  [/\bmillennial (v|villa)\b/, "Standalone Villa"],
  [/\b(garden|ground)\b.*\bmillennial\b|\bmillennial\b.*\bgarden\b/, "Garden Apartment"],
  [/\bmillennial\b/, "Apartment"],
  [/\btwin apartments?\b/, "Apartment"],
  [/\btwin\b|\btwin ?(houses?|homes?)\b|^tw$|توين/, "Twin House"],
  [/\b(town ?houses?|town ?homes?|th|ths|town)\b|تاون/, "Townhouse"],
  [/^quad( villa)?$|\b(quadro|quatro|quattro)\b|\bu villa\b/, "Townhouse"],
  [/\bfamily house\b|\btriplex\b/, "Duplex"],
  // Yard Villa (Nations of Sky) is a standalone villa whatever its size (Ahmed, 13 Dec 2026).
  [/\bstand ?alone\b|\b(palace|mansion|yard villa|one stor(e)?y|single stor(e)?y)\b|\b(grand|niche|social|club) v\b|ستاند/, "Standalone Villa"],
  // The word alone ("Villa", "Garden Villa", "Den House"): see SMALL_VILLA_SQM in unitType.
  [GENERIC_VILLA, "Standalone Villa"],
  [/\b(cabins?|cabana)\b/, "Cabin"],
  [/\b(chalets?|condos?)\b|شاليه/, "Chalet"],
  [/\bpenthouse\b|بنتهاوس/, "Penthouse"],
  [/\bloft\b|لوفت/, "Loft"],
  [/\b(garden|ground)\b.*\b(duplex|dp)\b|\b(duplex|dp)\b.*\bgarden\b/, "Garden Duplex"],
  [/\b(duplex|dp|maisonette)\b|دوبلكس/, "Duplex"],
  [/\bstudio\b|ستوديو/, "Studio"],
  [/\b(garden|ground)\b.*\b(apartment|apt|unit|[1-9] ?bhk)\b|\b(apartment|apt|unit|[1-9] ?(b|bd|br|bhk|beds?|bedrooms?))\b.*\b(garden|ground)\b|\bi ?apartment\b/, "Garden Apartment"],
  // A name that only counts bedrooms ("3 Bedrooms", "Park View 2B", "Corner C 2B Typical") is an apartment.
  [/\b(apartment|apartments|apt|flat|typical)\b|\b[1-9] ?(b|bd|br|bhk|beds?|bedrooms?)\b|شقة|شقه/, "Apartment"],
];

const PLAIN_TYPE_WORDS: ReadonlySet<string> = new Set([
  ...UNIT_TYPES.map((type) => type.toLowerCase().replace(/[^a-z]+/g, "")),
  "apartments", "apt", "flat", "villa", "villas", "standalone", "townhouses", "twinhouses", "twinhome", "townhome", "chalets", "duplexes", "offices", "shop", "shops", "clinics",
]);
const isMountainView = (developer: unknown) => /mountain ?view|\bmv\b|ماونت/.test(key(developer));
const isMadinetMasr = (developer: unknown) => /madinet (masr|misr|nasr)|\bmnhd\b|مدينة (مصر|نصر)/.test(key(developer));
const isKhaledSabry = (developer: unknown) => /khaled sabry|خالد صبري/.test(key(developer));

/**
 * The fixed type for a developer's wording, or null when the name alone does not say (then it goes to review once,
 * with typeByPrice as the suggestion). The same word can mean different things at different developers.
 * `area`: the unit's size when known. It only matters for a bare "villa"/"house" name (smallGenericVilla).
 */
export function unitType(raw: unknown, developer: unknown = "", area: unknown = null): UnitType | null {
  const value = key(raw);
  if (!value || value === "nan") return null;
  if (/\bs ?villa\b/.test(value) && isMadinetMasr(developer)) return "Townhouse";
  // A whole building for sale is not a unit type; an office building is an office.
  if (/\bbuilding\b/.test(value) && !/\b(office|offices|admin|administrative)\b/.test(value)) return null;
  // Mountain View writes I-Villa as "IV" in some sheets ("IV Beach House", "IV Mountain Edition").
  if (isMountainView(developer) && /\biv\b/.test(value)) return "Duplex";
  // Rosail's "Garden Villa" is its Lake House Garden (the same 200 m2 at the same price in the Dec 2026 sheets).
  if (isKhaledSabry(developer) && /\bgarden villa\b/.test(value) && !/\blake\b/.test(value)) return "Garden Duplex";
  if (/\blake (house|sky)\b/.test(value)) {
    if (isMountainView(developer)) return "Standalone Villa";
    // Rosail (13 Dec 2026): 200-287 m2 at the apartments' price per m2, under its townhouses and twin houses.
    if (isKhaledSabry(developer)) return /\bgarden\b/.test(value) ? "Garden Duplex" : /\bsky\b/.test(value) ? "Duplex" : null;
    return null;
  }
  for (const [pattern, type] of TYPE_RULES) {
    if (!pattern.test(value)) continue;
    if (pattern === GENERIC_VILLA && !isMountainView(developer) && Number(area) > 0 && Number(area) < SMALL_VILLA_SQM) return null;
    return type;
  }
  return null;
}

/**
 * True for a bare "villa"/"house" name under 250 m2 (outside Mountain View, whose names are shown as written): the
 * word does not say whether it is a townhouse-like product or a small standalone villa. The admin's answer is
 * remembered per project, not per developer: Sarai's 175 m2 "Villa" says nothing about Taj City's.
 */
export function smallGenericVilla(raw: unknown, developer: unknown, area: unknown): boolean {
  return unitType(raw, developer, area) === null && unitType(raw, developer) === "Standalone Villa";
}

const VILLA_FAMILY: ReadonlySet<string> = new Set(["Townhouse", "Twin House", "Standalone Villa", "Duplex", "Garden Duplex"]);
const OPEN_VILLA = "villa?";
/** The type two rows are matched by: the fixed type, "villa?" for a small bare villa, else the wording itself. */
function matchType(row: Row, developer: unknown = row.developer): string {
  if (smallGenericVilla(row.unit_type, developer, row.area_sqm)) return OPEN_VILLA;
  return unitType(row.unit_type, developer, row.area_sqm) ?? key(row.unit_type);
}
/** A small bare "villa" on the site is the same listing as the townhouse, twin, duplex or villa that updates it. */
const typesMatch = (a: string, b: string) => !!a && !!b && (a === b || (a === OPEN_VILLA && VILLA_FAMILY.has(b)) || (b === OPEN_VILLA && VILLA_FAMILY.has(a)));

/**
 * What the site shows and what it classifies by. `type` is always the fixed type (matching, search, price checks).
 * Names kept as the developer writes them: every Mountain View product except Millennial (shown as Apartment), and
 * Madinet Masr's S-Villa. Every other unit shows the fixed type.
 */
export function unitLabel(raw: unknown, developer: unknown, area: unknown = null): { type: UnitType | null; name: string } {
  const type = unitType(raw, developer, area);
  const value = key(raw);
  const written = str(raw).replace(/\s+/g, " ");
  // G-Villa in one spelling everywhere ("G.Villa", "G Villa"): the site's G-Villa pages go by this name.
  if (G_VILLA.test(value) && !isMountainView(developer)) return { type, name: "G-Villa" };
  // A plain type word ("townhouse", "Twin house", "VILLA") is not a product name: it shows as the fixed type everywhere.
  const plain = type !== null && PLAIN_TYPE_WORDS.has(value.replace(/ /g, ""));
  const keep = !plain && ((isMountainView(developer) && !/millennial/.test(value)) || (isMadinetMasr(developer) && /\bs ?villa\b/.test(value)));
  if (keep && written && value !== "nan") return { type, name: written };
  return { type, name: type ?? (value === "nan" ? "" : written) };
}

/**
 * Ahmed's way to place a name nobody knows: compare it with the known types of the same project. A unit priced and
 * sized like the project's apartments is an apartment; like its townhouses, a townhouse. Only a suggestion for the
 * review card: needs two known units of a type, an area within 30% of that type's range, and a price per m2 within 25%.
 */
export function typeByPrice(unit: Row, projectUnits: Row[]): UnitType | null {
  const area = Number(unit.area_sqm), ppm = Number(unit.starting_price) / area;
  if (!(area > 0) || !(ppm > 0)) return null;
  const groups = new Map<UnitType, { areas: number[]; ppms: number[] }>();
  for (const row of projectUnits) {
    const type = unitType(row.unit_type, row.developer, row.area_sqm), rowArea = Number(row.area_sqm), rowPpm = Number(row.starting_price) / rowArea;
    if (!type || !(rowArea > 0) || !(rowPpm > 0)) continue;
    const group = groups.get(type) ?? { areas: [], ppms: [] };
    group.areas.push(rowArea);
    group.ppms.push(rowPpm);
    groups.set(type, group);
  }
  let best: { type: UnitType; gap: number } | null = null;
  for (const [type, group] of groups) {
    if (group.areas.length < 2) continue;
    if (area < Math.min(...group.areas) * 0.7 || area > Math.max(...group.areas) * 1.3) continue;
    const sorted = [...group.ppms].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    const gap = Math.abs(ppm - median) / median;
    if (gap <= 0.25 && (!best || gap < best.gap)) best = { type, gap };
  }
  return best?.type ?? null;
}

/** "2.0", "2 Bedrooms", "٢" -> "2"; "Studio" stays; a commercial area range stays as written. */
export function bedrooms(raw: unknown): string {
  const value = digits(str(raw));
  if (!value) return "";
  if (/studio|ستوديو/i.test(value)) return "Studio";
  const count = value.match(/^(\d{1,2})(?:\.0+)?\s*(?:bed(?:room)?s?|br|bd|غرف[ةه]?)?\s*(\+.*)?$/i);
  return count ? count[1] + (count[2] ? ` ${count[2].replace(/\+\s*/g, "+ ").replace(/\s+/g, " ").trim()}` : "") : value;
}

// ---------- same unit ----------

export const AREA_TOLERANCE_SQM = 6;

/** Same project, phase, type and bedrooms, and areas at most 6 m2 apart. Both rows need an area. */
export function sameUnit(a: Row, b: Row, tolerance = AREA_TOLERANCE_SQM): boolean {
  const areaA = Number(a.area_sqm), areaB = Number(b.area_sqm);
  if (!(areaA > 0) || !(areaB > 0) || Math.abs(areaA - areaB) > tolerance) return false;
  if (!str(a.project_id) || str(a.project_id) !== str(b.project_id)) return false;
  if (key(a.phase) !== key(b.phase)) return false;
  return typesMatch(matchType(a), matchType(b, b.developer ?? a.developer)) && bedrooms(a.bedrooms_text) === bedrooms(b.bedrooms_text);
}

/**
 * Project + phase + fixed type + bedrooms + exact area: the key of one listing (duplicates in the queue).
 * Needs a project, a type and an area; phase and bedrooms may be empty (a one-phase project, a villa).
 */
export function unitKey(row: Row, project: unknown = row.project_id): string {
  const area = Number(row.area_sqm);
  const type = matchType(row);
  if (!str(project) || !type || !(area > 0)) return "";
  return JSON.stringify([str(project), key(row.phase), type, bedrooms(row.bedrooms_text), area]);
}

/** Bedrooms as a comparable value; "32 m2", "Not specified" or a repeated type name say nothing. */
const knownBedrooms = (raw: unknown) => {
  const value = bedrooms(raw).toLowerCase();
  if (!/^\d|studio/.test(value) || /m2|m²|sqm|\d{3}/.test(value)) return "";
  if (value === "studio") return value;
  return value.match(/^\d{1,2}/)![0] + (/nann|maid/.test(value) ? " + nanny" : "");
};
/** Words that make two units of one type different listings: a corner townhouse is not a middle one. */
const VARIANT = /corner|middle|garden|roof|ground|typical|upper|lower|penthouse|lagoon|lake|sea ?view/g;
export const variant = (row: Row) => [...new Set(key(`${str(row.unit_type_raw)} ${str(row.unit_type)}`).match(VARIANT) ?? [])].sort().join("+");
const readyNow = (raw: unknown) => /\brtm\b|ready|immediate|فوري|جاهز/i.test(str(raw)) && !/\b20\d\d\b/.test(str(raw));
const oneBlankOrSame = (a: string, b: string) => !a || !b || a === b;
const priceGap = (a: Row, b: Row) => {
  const x = Number(a.starting_price), y = Number(b.starting_price);
  return x > 0 && y > 0 ? Math.abs(x - y) / Math.max(x, y) : Infinity;
};
export const SAME_PRICE = 0.005;

/**
 * One listing told with more or less detail (16 Dec 2026): same project, type and exact area, and everything both rows
 * state agrees; one of them may leave out the bedrooms or the phase. "Kazumi studio 32 m2, Phase 1" and the same studio
 * with no phase were two cards on the site. The price must be close: 10%, or 2% when a phase is missing on one side.
 */
export function sameListing(a: Row, b: Row, gap = 0.1): boolean {
  const area = Number(a.area_sqm);
  if (!(area > 0) || area !== Number(b.area_sqm) || !str(a.project_id) || str(a.project_id) !== str(b.project_id)) return false;
  if (!typesMatch(matchType(a, a.developer ?? b.developer), matchType(b, b.developer ?? a.developer))) return false;
  if (!oneBlankOrSame(knownBedrooms(a.bedrooms_text), knownBedrooms(b.bedrooms_text))) return false;
  if (!oneBlankOrSame(key(a.phase), key(b.phase)) || !oneBlankOrSame(variant(a), variant(b))) return false;
  if (!oneBlankOrSame(finishing(a.finishing), finishing(b.finishing))) return false;
  if (str(a.delivery_text) && str(b.delivery_text) && readyNow(a.delivery_text) !== readyNow(b.delivery_text)) return false;
  const yearsOf = (value: unknown) => [...new Set(digits(str(value)).match(/(?<!\d)20\d{2}(?!\d)/g))].sort().join(",");
  if (!oneBlankOrSame(yearsOf(a.delivery_text), yearsOf(b.delivery_text))) return false;
  return priceGap(a, b) <= Math.min(gap, key(a.phase) === key(b.phase) ? 0.1 : 0.02) + 1e-9;
}

/** Of several cards that fit equally, the one at the same price, newest first; "" when none has it. */
const samePriceNewest = (units: Row[], row: Row) => str([...units].filter((unit) => priceGap(unit, row) <= SAME_PRICE)
  .sort((a, b) => str(b.last_updated_at).localeCompare(str(a.last_updated_at)))[0]?.id);

/**
 * The single site unit a new row replaces. An exact area wins; then the same listing with a missing phase or bedrooms
 * (sameListing). A card that is off the site is only used when none on the site fits. Otherwise the closest area within 6 m2, when it is
 * the only one that close. `isSibling` marks site units that came from the same day's messages: a developer who
 * lists 68 m2 and 74 m2 side by side means two units, so a sibling is never replaced by a near area.
 */
export function unitToReplace(units: Row[], row: Row, isSibling: (unit: Row) => boolean = () => false): string | null {
  const gap = (unit: Row) => Math.abs(Number(unit.area_sqm) - Number(row.area_sqm));
  const live = units.filter((unit) => !str(unit.availability_status) || str(unit.availability_status) === "available");
  const pools = live.length === units.length ? [units] : [live, units];
  for (const pool of pools) {
    // The very area: the same listing at the same price (the newest of them), then the one card that says the same.
    const told = pool.filter((unit) => sameListing(unit, row));
    const samePrice = samePriceNewest(told, row);
    if (samePrice) return samePrice;
    const exact = pool.filter((unit) => gap(unit) === 0 && sameUnit(unit, row));
    if (exact.length) return exact.length === 1 ? str(exact[0].id) || null : samePriceNewest(exact, row) || null;
    // Listed side by side the same day with another price: two units, not one.
    const close = told.filter((unit) => !isSibling(unit));
    if (close.length) return close.length === 1 ? str(close[0].id) || null : null;
  }
  for (const pool of pools) {
    const near = pool.filter((unit) => gap(unit) > 0 && sameUnit(unit, row) && !isSibling(unit));
    if (!near.length) continue;
    const best = Math.min(...near.map(gap));
    const closest = near.filter((unit) => gap(unit) === best);
    return closest.length === 1 ? str(closest[0].id) || null : null;
  }
  return null;
}

// ---------- payment plans ----------

export type Plan = {
  kind: "installment" | "cash";
  down_payment_pct: number | null;
  years: number | null;
  discount_pct: number;
  price: number;
  later: string;
};

// Validate explicit full annual schedules only. Do not infer an unstated
// deposit or turn a later one-off instalment into a recurring percentage.
function annualMismatch(later: string, down: number | null, years: number | null): boolean {
  const text = digits(later.normalize("NFKC")).replace(/٪/g, "%").replace(/٫/g, ".")
    .replace(/[\u064b-\u065f\u200e\u200f]/g, "").replace(/\s+/gu, " ").replace(/\.$/, "").trim();
  const fixed = text.match(/^(\d+(?:\.\d+)?)\s*%\s*(?:annually|yearly|per year|each year|سنويا|كل سنة)\s+(?:for\s+|لمدة\s*)?(\d+)\s*(?:years?|yrs?|سنين|سنوات|سنة)$/iu);
  if (fixed) {
    const count = Number(fixed[2]);
    return down === null || count !== years || Math.abs(down + count * Number(fixed[1]) - 100) > 1e-9;
  }
  const list = text.split(/\s*[,،;؛]\s*/u);
  const rows = list.map(x => x.match(/^(\d+(?:\.\d+)?)\s*%\s*(?:year|السنة|سنة)\s*(\d+)$/iu));
  if (rows.length > 1 && rows.every(row => row !== null)) {
    const indices = new Set(rows.map(row => Number(row[2])));
    return down === null || rows.length !== years || indices.size !== rows.length
      || rows.some((_, j) => !indices.has(j + 1))
      || Math.abs(down + rows.reduce((total, row) => total + Number(row[1]), 0) - 100) > 1e-9;
  }
  // Mixed or ambiguous annual language must be reviewed, never certified here.
  return /\b(?:annually|yearly|per year|each year|year \d+)\b|سنويا|كل سنة|السنة \d+/iu.test(text);
}

const PLAN_PRICE_SLACK = 0.005; // rounding in the developer's own sheet

/**
 * Every plan of one unit, checked against the unit's original price.
 * A plan with a discount must satisfy price = original x (1 - discount). A missing side is worked out from the other.
 */
export function plans(raw: unknown, originalPrice: unknown): { plans: Plan[]; errors: string[] } {
  const original = Number(originalPrice);
  const errors: string[] = [];
  const out: Plan[] = [];
  if (raw == null || (Array.isArray(raw) && !raw.length)) return { plans: out, errors };
  if (!Array.isArray(raw)) return { plans: out, errors: ["plans_not_a_list"] };
  if (!(original > 0)) return { plans: out, errors: ["no_original_price"] };
  const seen = new Set<string>();
  for (const item of raw) {
    const plan = (item ?? {}) as Row;
    const kind = str(plan.kind) === "cash" ? "cash" : "installment";
    // The reader writes -1 for a down payment the message does not state, and 0 years for cash.
    const blank = (v: unknown) => v === null || v === "" || v === undefined || Number(v) < 0;
    const down = blank(plan.down_payment_pct) ? null : Number(plan.down_payment_pct);
    const years = blank(plan.years) || (kind === "cash" && !Number(plan.years)) ? null : Number(plan.years);
    let discount = Number(plan.discount_pct) || 0;
    let price = Number(plan.price) || 0;
    if (down !== null && !(down >= 0 && down <= 100)) { errors.push("plan_down_payment"); continue; }
    if (kind === "installment" && !(years !== null && years > 0 && years <= 25)) { errors.push("plan_years"); continue; }
    if (!(discount >= 0 && discount < 100)) { errors.push("plan_discount"); continue; }
    if (discount && !price) price = Math.round(original * (1 - discount / 100));
    if (!discount && price && price < original) discount = Math.round((1 - price / original) * 10000) / 100;
    if (!price) price = original;
    if (price > original * (1 + PLAN_PRICE_SLACK)) { errors.push("plan_above_original"); continue; }
    const expected = original * (1 - discount / 100);
    if (Math.abs(price - expected) > Math.max(1000, expected * PLAN_PRICE_SLACK)) { errors.push("plan_math"); continue; }
    const later = str(plan.later);
    if (hasSalesContact(later) || later.length > 300) { errors.push("plan_later_review"); continue; }
    if (annualMismatch(later, down, years)) { errors.push("plan_annual_review"); continue; }
    const id = JSON.stringify([kind, down, years, discount, price, later]);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ kind, down_payment_pct: down, years, discount_pct: discount, price, later });
  }
  // Longest first, cash last: the order the customer reads them in.
  out.sort((a, b) => (a.kind === "cash" ? 1 : 0) - (b.kind === "cash" ? 1 : 0) || (b.years ?? 0) - (a.years ?? 0) || (a.down_payment_pct ?? 0) - (b.down_payment_pct ?? 0));
  return { plans: out, errors };
}

const percent = (value: number) => `${Math.round(value * 100) / 100}%`;
const duration = (years: number) => {
  const months = Math.round(years * 12);
  return months % 12 ? `${months} months` : `${months / 12} years`;
};

/**
 * The two old single-plan fields (down payment, duration), still read by search, articles and the voice agent.
 * They take the longest installment plan of the list, never a mix of two plans.
 */
export function mainPlan(list: Plan[]): { down_payment_text: string; installments_text: string } | null {
  const plan = list.find((item) => item.kind === "installment" && item.years);
  if (!plan) return null;
  return { down_payment_text: plan.down_payment_pct === null ? "" : percent(plan.down_payment_pct), installments_text: duration(plan.years!) };
}

/**
 * A unit saved with only the two old fields ("5%", "8 years") becomes a one-plan list. The ChatGPT readings write
 * later payments after a bar ("3 years | 5% after 6 months"): they stay with the plan.
 */
export function planFromFields(downPayment: unknown, installments: unknown): Row[] {
  const [termText, ...rest] = digits(str(installments)).split("|");
  const down = digits(str(downPayment)).match(/(\d+(?:\.\d+)?)\s*%/);
  const term = termText.toLowerCase().match(/(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|سنين|سنوات|سنة|سنه|شهور|شهر)/);
  if (!term) return [];
  const years = /month|شه/.test(term[2]) ? Number(term[1]) / 12 : Number(term[1]);
  return [{ kind: "installment", down_payment_pct: down ? Number(down[1]) : -1, years, discount_pct: 0, price: 0, later: rest.join("|").trim() }];
}

// ---------- price sanity ----------

export const PPM_LOW = 0.5;
export const PPM_HIGH = 2.5;
export const PPM_MIN_UNITS = 5;

/** A price per m2 under half or over 2.5 times the project's median (needs 5 priced units to judge). */
export function pricePerMeterOutlier(price: unknown, area: unknown, projectPpm: number[]): boolean {
  const ppm = Number(price) / Number(area);
  const known = projectPpm.filter((value) => value > 0).sort((a, b) => a - b);
  if (!(ppm > 0) || known.length < PPM_MIN_UNITS) return false;
  const middle = known.length >> 1;
  const median = known.length % 2 ? known[middle] : (known[middle - 1] + known[middle]) / 2;
  return ppm < median * PPM_LOW || ppm > median * PPM_HIGH;
}

/**
 * The unit price shown on the site is the price AFTER finishing (Ahmed, 13 Dec 2026). Developer sheets such as
 * Palm Hills' list a price before finishing, a finishing cost and the total with finishing; a reading that kept the
 * first price and noted the total ("Total with finishing EGP 9932900") is corrected to the total. A unit with no
 * finishing has the same total, or an empty finishing column, so its price stays as it is.
 */
export function priceAfterFinishing(price: unknown, ...notes: unknown[]): number | null {
  const base = Number(price) > 0 ? Number(price) : null;
  const text = notes.map((note) => String(note ?? "")).join(" ");
  const match = text.match(/total\s+(?:price\s+)?(?:with|incl(?:uding|\.)?)\s+finishing(?:\s+price)?\s*(?:[:=]\s*)?(?:egp\s*)?([\d,.]+)/i)
    || text.match(/(?:شامل|بعد)\s+التشطيب\s*[:=]?\s*([\d,.]+)/);
  const total = match ? Number(match[1].replace(/,/g, "")) : NaN;
  if (!(total > 0)) return base;
  // A total below the stated price, or more than double it, is not this unit's finishing total: keep the price.
  if (base && (total < base || total > base * 2)) return base;
  return Math.round(total);
}

/**
 * A project found by name is only the unit's project when the areas agree (13 Dec 2026): Azha Ras El Hekma's units
 * were linked to Azha (Ain Sokhna) because only the name was compared. Unknown or "Other" on either side agrees.
 */
export function sameArea(projectArea: unknown, unitArea: unknown): boolean {
  const a = String(projectArea ?? "").trim(), b = String(unitArea ?? "").trim();
  if (!a || !b || a === "Other" || b === "Other") return true;
  // Compared by region, not by area: a reading often says New Cairo for a New Capital or Mostakbal project, which
  // is the same side of Cairo. Different regions (Sokhna vs the North Coast, October vs Mostakbal) never match.
  const REGION: Record<string, string> = {
    "New Cairo": "east", "Mostakbal City": "east", "New Capital": "east",
    "October": "west", "Sheikh Zayed": "west",
    "North Coast": "coast", "New Alamein": "coast",
    "Ain Sokhna": "sokhna",
  };
  return !REGION[a] || !REGION[b] || REGION[a] === REGION[b];
}

/** Finished, semi-finished and core & shell prices are not comparable: an unfinished unit is cheaper by nature. */
export function finishing(raw: unknown): "finished" | "semi" | "core" | "" {
  const value = key(raw);
  if (!value) return "";
  if (/semi|half|نص|نصف/.test(value)) return "semi";
  if (/core|shell|unfinished|not finished|red brick|طوب|بدون تشطيب|غير متشطب/.test(value)) return "core";
  if (/finish|متشطب|تشطيب كامل|كامل التشطيب|furnished/.test(value)) return "finished";
  return "";
}

export const STALE_RAISE = 1.2;
export const STALE_AGE_DAYS = 30;

/**
 * Site units to hide when a newer price arrives: same project, phase, type and bedrooms, last updated 30 days or more
 * before the new message, and the new price per m2 is 20% or more above theirs. Compared per m2 so a small
 * unit is never hidden just because a bigger one costs more. Only units with the same finishing are compared
 * (both stated and equal, or both unstated): a core & shell price never hides a finished one or the reverse.
 */
export function staleUnits(siteUnits: Row[], incoming: Row, messageDate: Date): string[] {
  const newPpm = Number(incoming.starting_price) / Number(incoming.area_sqm);
  if (!(newPpm > 0)) return [];
  // The very same type only: a small bare "villa" is never hidden by a townhouse's price (or the reverse).
  const type = matchType(incoming);
  return siteUnits.filter((unit) => {
    const ppm = Number(unit.starting_price) / Number(unit.area_sqm);
    const updated = Date.parse(str(unit.last_updated_at));
    return ppm > 0 && Number.isFinite(updated) &&
      str(unit.project_id) === str(incoming.project_id) && key(unit.phase) === key(incoming.phase) &&
      matchType(unit, unit.developer ?? incoming.developer) === type &&
      bedrooms(unit.bedrooms_text) === bedrooms(incoming.bedrooms_text) &&
      finishing(unit.finishing) === finishing(incoming.finishing) &&
      messageDate.getTime() - updated >= STALE_AGE_DAYS * 86_400_000 && newPpm >= ppm * STALE_RAISE;
  }).map((unit) => str(unit.id)).filter(Boolean);
}

// ---------- cost of reading ----------

/**
 * The same text announcement posted in several groups reads once: the text without spacing, emoji, links or phone
 * numbers (each sender signs with their own). Short texts have no key. Photos, PDFs and sheets are never matched by
 * their caption or file name (ten different units can share one caption): the reader matches them by the file itself.
 */
export function contentKey(body: unknown): string {
  const text = digits(str(body)).toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\+?\d[\d\s-]{8,}\d/g, " ")
    .replace(/[^a-z0-9؀-ۿ]+/g, "");
  return text.length >= 40 ? `text:${text}` : "";
}

export const DAILY_CAP_USD = 3.5;
/** Share of the day's cap kept for launches, offers and price changes, which are read first. */
export const HOT_RESERVE = 0.15;

/** A launch, an offer or a price change: read first, and allowed into the reserved part of the day's cap. */
// One set of cues for short texts, the reserved quota and queue order.
// A cue only selects a message for reading. It cannot confirm news or a price.
export const isHotMessage = (body: unknown) => {
  const words = str(body).replace(/[\u064b-\u065f\u0640]/g, "").replace(/\s+/g, " ");
  return /\b(?:launch(?:ing|ed|es)?|new (?:release|phase)|eoi|expression of interest|offers?|discounts?|cash ?back|promo(?:tion)?|prices? (?:increase|change|rise|update)s?)\b/i.test(words)
    || /(?:^|[^\p{L}])(?:و|ال|وال)?(?:لانش|طرح|إطلاق|اطلاق|مرحلة جديدة|حجز (?:ال)?مبدئي|[أا]ولوية (?:ال)?حجز|عرض|عروض|خصم|خصومات|كاش ?باك|(?:زيادة|تغيير|رفع) (?:ال)?(?:أسعار|اسعار|سعر))(?!\p{L})/u.test(words);
};

const capOf = (capUsd: unknown) => (Number(capUsd) > 0 ? Number(capUsd) : DAILY_CAP_USD);

/** Reading and research stop for the day once the cap is spent. */
export function withinDailyCap(spentTodayUsd: unknown, capUsd: unknown = DAILY_CAP_USD): boolean {
  return (Number(spentTodayUsd) || 0) < capOf(capUsd);
}

/** May this message be read now? Ordinary messages stop at 85% of the cap; launches and offers may use all of it. */
export function mayReadNow(spentTodayUsd: unknown, capUsd: unknown, hot: boolean): boolean {
  return (Number(spentTodayUsd) || 0) < capOf(capUsd) * (hot ? 1 : 1 - HOT_RESERVE);
}

export const LIGHT_MODEL = "claude-haiku-5-5";
export const STRONG_MODEL = "claude-sonnet-5-5";
export type ReaderMode = "two_step" | "strong" | "light";

/**
 * Which model reads first. two_step (default): the small model reads everything and the strong one re-reads only
 * what fails the checks below. strong: photos, PDFs and sheets go straight to the strong model. light: small model only.
 */
export function firstModel(kind: string, mode: ReaderMode): string {
  return mode === "strong" && kind !== "text" ? STRONG_MODEL : LIGHT_MODEL;
}

/**
 * Does the small model's reading need the strong model? Yes when a payment plan does not add up, when a unit has a
 * price per m2 no property has (under 5,000 or over 1,500,000 EGP), when the reader says inventory but read neither
 * area nor price, or when a photo or PDF holds a table of 6 units or more (dense tables are where digits get misread).
 */
export function needsSecondRead(units: unknown, kind: string): string {
  const list = Array.isArray(units) ? (units as Row[]) : [];
  if (!list.length) return "";
  for (const unit of list) {
    if (plans(unit.payment_plans ?? [], unit.starting_price).errors.some((error) => error !== "no_original_price")) return "plan_error";
    const area = Number(unit.area_sqm), price = Number(unit.starting_price);
    if (area > 0 && price > 0 && (price / area < 5_000 || price / area > 1_500_000)) return "price_per_meter";
  }
  if (list.every((unit) => !(Number(unit.area_sqm) > 0) && !(Number(unit.starting_price) > 0))) return "nothing_read";
  if ((kind === "image" || kind === "pdf") && list.length >= 6) return "dense_table";
  return "";
}

/**
 * One or two factual English sentences from the unit's own fields, for a reading that came without a description
 * (the reader no longer writes one: it was most of what each reading cost).
 */
export function describe(unit: Row): string {
  const safe = (value: unknown) => hasSalesContact(value) ? "" : str(value);
  const type = safe(unit.unit_type) || "Unit";
  const beds = bedrooms(safe(unit.bedrooms_text));
  const rooms = /^\d+/.test(beds) ? `${beds.replace(/\s*\+\s*/, " bedrooms + ").replace(/^(\d+)$/, "$1 bedrooms").replace(/^1 bedrooms/, "1 bedroom")} ` : beds === "Studio" && !/studio/i.test(type) ? "studio " : "";
  const area = Number(unit.area_sqm) > 0 ? ` of ${Number(unit.area_sqm)} sqm` : "";
  const where = [safe(unit.project_name), safe(unit.location)].filter(Boolean).join(", ");
  const first = `${type}${area}${rooms ? ` with ${rooms.trim()}` : ""}${where ? ` in ${where}` : ""}.`;
  const extra = [safe(unit.finishing) && `Finishing: ${safe(unit.finishing)}.`, safe(unit.delivery_text) && `Delivery: ${safe(unit.delivery_text)}.`].filter(Boolean).join(" ");
  return `${first}${extra ? ` ${extra}` : ""}`.replace(/\s+/g, " ").trim();
}
