// «قايمة الأسعار» (brain map, step 4): for each area and unit type, the lowest and highest price on the site today,
// the finishing and the delivery behind them, and which project the lowest price is in. Worked out from the available
// units every time it is asked, so nobody types a number: a price that changes on the site changes here.
//
// It answers what a search cannot. A search returns a few options, so "the cheapest in the area" was never allowed from
// it; here every available unit is counted. The sentences are built from the numbers, never written by a model.
import { finishing, pricePerMeterOutlier, unitType, type UnitType } from "../../server/wa-inbox/rules";

export interface PricedUnit {
  project_name: string;
  developer?: string | null;
  location?: string | null;
  unit_type: string;
  area_sqm: number | string | null;
  starting_price: number | string | null;
  delivery_text?: string | null;
  finishing?: string | null;
  last_updated_at?: string | null;
  project_slug?: string | null;
}

export interface AreaKey { slug: string; ar: string; match: RegExp; asked: RegExp; near: string[] }

/** El Shorouk stands before New Cairo: the site files it under New Cairo, and its lower prices are not the Tagamo's. */
export const PRICE_AREAS: AreaKey[] = [
  { slug: "shorouk", ar: "الشروق", match: /shorouk|new heliopolis|sodic east/, asked: /shorouk|sherouk|heliopolis|شروق|هليوبوليس/, near: ["new-cairo", "mostakbal"] },
  { slug: "mostakbal", ar: "مستقبل سيتي", match: /mostakbal|mostaqbal|mustakbal/, asked: /mostakbal|mostaqbal|mustakbal|مستقبل/, near: ["new-cairo", "new-capital"] },
  { slug: "new-capital", ar: "العاصمة الإدارية", match: /new capital|administrative capital|\bnac\b/, asked: /capital|\bnac\b|عاصم/, near: ["mostakbal", "new-cairo"] },
  { slug: "new-cairo", ar: "التجمع", match: /new cairo|settlement|tagamo|katameya|90th|narges|lotus|yasmeen/, asked: /new cairo|settlement|tagamo|تجمع|القاهره الجديده/, near: ["mostakbal", "shorouk"] },
  { slug: "sheikh-zayed", ar: "الشيخ زايد", match: /zayed/, asked: /zayed|زايد/, near: ["october"] },
  { slug: "october", ar: "أكتوبر", match: /october/, asked: /october|اكتوبر/, near: ["sheikh-zayed"] },
  { slug: "sokhna", ar: "العين السخنة", match: /sokhna|galala|zaafarana|zafarana/, asked: /sokhna|galala|سخنه|جلاله/, near: [] },
  { slug: "north-coast", ar: "الساحل الشمالي", match: /north coast|alamein|ras el ?hekma|sidi abdel|dabaa|ghazala bay|matrouh/, asked: /coast|sahel|alamein|hekma|ساحل|علمين|راس الحكمه/, near: [] },
];

const TYPE_NAMES: Record<UnitType, { one: string; many: string }> = {
  Apartment: { one: "شقة", many: "الشقق" },
  "Garden Apartment": { one: "شقة بجاردن", many: "الشقق بجاردن" },
  Studio: { one: "استوديو", many: "الاستوديوهات" },
  Duplex: { one: "دوبلكس", many: "الدوبلكسات" },
  "Garden Duplex": { one: "دوبلكس بجاردن", many: "الدوبلكسات بجاردن" },
  Penthouse: { one: "بنتهاوس", many: "البنتهاوسات" },
  Loft: { one: "لوفت", many: "اللوفتات" },
  Townhouse: { one: "تاون هاوس", many: "التاون هاوس" },
  "Twin House": { one: "توين هاوس", many: "التوين هاوس" },
  "Standalone Villa": { one: "فيلا مستقلة", many: "الفيلات المستقلة" },
  Chalet: { one: "شاليه", many: "الشاليهات" },
  Cabin: { one: "كابينة", many: "الكباين" },
  "Serviced Apartment": { one: "شقة فندقية", many: "الشقق الفندقية" },
  Office: { one: "مكتب", many: "المكاتب" },
  Retail: { one: "محل", many: "المحلات" },
  Clinic: { one: "عيادة", many: "العيادات" },
  "F&B": { one: "مطعم أو كافيه", many: "محلات المطاعم والكافيهات" },
  Pharmacy: { one: "صيدلية", many: "الصيدليات" },
};

/** A client's limits (Ahmed, 22 Dec 2026): up to 20% over his budget is offered, more than that he is told the truth. */
export const PRICE_STRETCH = 0.2;

export interface PriceRow {
  area: string;
  area_ar: string;
  type: UnitType;
  type_ar: string;
  units: number;
  projects: number;
  low: { price: number; project: string; size_sqm: number; finishing: "finished" | "semi" | "core" | ""; delivery: string; price_date: string };
  high: { price: number; project: string };
  /** How many of the counted units are finished / semi-finished / core & shell / not stated. */
  finishing: { finished: number; semi: number; core: number; unknown: number };
  /** The nearest and the farthest delivery, in years from today (0 = ready); null when none is stated. */
  delivery_years: { from: number; to: number } | null;
}

const normal = (value: unknown) => String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f]/g, "")
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase().replace(/\s+/g, " ").trim();
const amount = (value: unknown) => {
  const parsed = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

export const areaOf = (location: unknown): AreaKey | null => PRICE_AREAS.find((area) => area.match.test(normal(location))) ?? null;
export const askedArea = (text: unknown): AreaKey | null => {
  const value = normal(text);
  return value ? PRICE_AREAS.find((area) => area.slug === value || area.asked.test(value)) ?? null : null;
};

/** The type a client's word means. "فيلا" alone is a standalone villa: that is what the price of "a villa" is asked for. */
export function askedType(text: unknown): UnitType | null {
  const value = normal(text);
  if (!value) return null;
  const words: [RegExp, UnitType][] = [
    [/صيدلي/, "Pharmacy"], [/مطعم|كافيه/, "F&B"], [/عياد/, "Clinic"], [/محل|تجاري/, "Retail"], [/مكتب|مكاتب|اداري/, "Office"],
    [/فندقي/, "Serviced Apartment"], [/بنتهاوس/, "Penthouse"], [/لوفت/, "Loft"], [/دوبلكس.*جاردن/, "Garden Duplex"], [/دوبلكس/, "Duplex"],
    [/توين/, "Twin House"], [/تاون/, "Townhouse"], [/شاليه/, "Chalet"], [/كابين|كباين/, "Cabin"], [/استوديو|ستوديو/, "Studio"],
    [/(شقه|شقق).*(جاردن|ارضي)/, "Garden Apartment"], [/شقه|شقق/, "Apartment"], [/فيلا|فيلات|فيلل|فلل/, "Standalone Villa"],
  ];
  return words.find(([pattern]) => pattern.test(value))?.[1] ?? unitType(value);
}

/** Years from today to the delivery in the text: 0 when ready, null when the text does not say. */
export function deliveryYears(text: unknown, now = new Date()): number | null {
  const value = normal(text).replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
  if (!value) return null;
  if (/ready|immediate|rtm|فوري|جاهز/.test(value) && !/year|سن/.test(value)) return 0;
  const year = value.match(/\b(20[2-4]\d)\b/);
  if (year) {
    const month = value.match(/20\d\d-(\d{2})/) ?? value.match(/\b(\d{1,2})\/20\d\d/);
    const at = Number(year[1]) + (month ? Math.min(12, Number(month[1])) / 12 : 1);
    return Math.max(0, Math.round((at - (now.getUTCFullYear() + (now.getUTCMonth() + 1) / 12)) * 2) / 2);
  }
  const months = value.match(/(\d+(?:\.\d+)?)\s*(?:months?|شهر|شهور)/);
  if (months) return Math.round((Number(months[1]) / 12) * 2) / 2;
  const years = value.match(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?|سن)/) ?? value.match(/off plan - (\d+(?:\.\d+)?)/);
  const count = years ? Number(years[1]) : NaN;
  return count > 0 && count <= 12 ? count : null;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The whole list. A price far from its own kind (per m2, in its project or in its area) waits outside it. */
export function priceList(units: PricedUnit[], now = new Date()): PriceRow[] {
  const known = units.flatMap((unit) => {
    const price = amount(unit.starting_price), size = amount(unit.area_sqm), area = areaOf(unit.location);
    const type = unitType(unit.unit_type, unit.developer ?? "", size);
    return price && size && area && type ? [{ unit, price, size, area, type, ppm: price / size }] : [];
  });
  const perMeter = (key: (row: (typeof known)[number]) => string) => {
    const map = new Map<string, number[]>();
    for (const row of known) map.set(key(row), [...(map.get(key(row)) ?? []), row.ppm]);
    return map;
  };
  const projectKey = (row: (typeof known)[number]) => `${row.unit.project_slug || row.unit.project_name}|${row.type}`;
  const areaKey = (row: (typeof known)[number]) => `${row.area.slug}|${row.type}`;
  const inProject = perMeter(projectKey), inArea = perMeter(areaKey);
  const groups = new Map<string, typeof known>();
  for (const row of known) {
    if (pricePerMeterOutlier(row.price, row.size, inProject.get(projectKey(row)) ?? [])) continue;
    // One area holds cheap and dear projects, so only a price far below the area's middle is doubted, not a dear one.
    const area = inArea.get(areaKey(row)) ?? [];
    if (area.length >= 5 && row.ppm < median(area) * 0.4) continue;
    groups.set(areaKey(row), [...(groups.get(areaKey(row)) ?? []), row]);
  }
  return [...groups.values()].map((rows) => {
    const sorted = [...rows].sort((a, b) => a.price - b.price);
    const low = sorted[0], high = sorted[sorted.length - 1];
    const finish = { finished: 0, semi: 0, core: 0, unknown: 0 };
    for (const row of rows) finish[finishing(row.unit.finishing) || "unknown"] += 1;
    const years = rows.map((row) => deliveryYears(row.unit.delivery_text, now)).filter((value): value is number => value !== null);
    return {
      area: low.area.slug, area_ar: low.area.ar, type: low.type, type_ar: TYPE_NAMES[low.type].many,
      units: rows.length, projects: new Set(rows.map((row) => row.unit.project_slug || row.unit.project_name)).size,
      low: { price: low.price, project: low.unit.project_name, size_sqm: Math.round(low.size), finishing: finishing(low.unit.finishing), delivery: String(low.unit.delivery_text ?? ""), price_date: String(low.unit.last_updated_at ?? "").slice(0, 10) },
      high: { price: high.price, project: high.unit.project_name },
      finishing: finish,
      delivery_years: years.length ? { from: Math.min(...years), to: Math.max(...years) } : null,
    };
  }).sort((a, b) => a.area.localeCompare(b.area) || a.low.price - b.low.price);
}

/** 17,300,000 -> "17.3 مليون"; 17,500,000 -> "17 مليون ونص"; 850,000 -> "850 ألف". */
export function moneySpoken(value: number): string {
  if (value < 999_500) return `${Math.round(value / 1000)} ألف`;
  const tenths = Math.round(value / 100_000);
  const whole = Math.floor(tenths / 10), rest = tenths % 10;
  const base = whole === 1 ? "مليون" : whole === 2 ? "2 مليون" : `${whole} مليون`;
  if (!rest) return base;
  return rest === 5 ? `${base} ونص` : `${tenths / 10} مليون`;
}

export interface PriceAnswer {
  status: "available" | "stretch" | "over" | "price_only" | "no_units";
  area: string;
  type: string;
  /** Ready to say. Every number in it comes from the list. */
  spoken: string;
  low_egp: number | null;
  high_egp: number | null;
  /** Only when the client asks where the lowest price is. */
  low_project: string | null;
  nearby: { area: string; low_egp: number }[];
}

/** "الشقق" -> "شقق": the name after «عندي». */
const some = (many: string) => many.replace(/^ال/, "");

/** The answer to "how much is a <type> in <area>?", and to a budget: within it, a little over, or the truth with the area beside it. */
export function priceAnswer(rows: PriceRow[], area: AreaKey, type: UnitType, budget = 0): PriceAnswer {
  const find = (slug: string) => rows.find((row) => row.area === slug && row.type === type);
  const row = find(area.slug), names = TYPE_NAMES[type];
  const nearby = area.near.flatMap((slug) => { const other = find(slug); return other ? [{ area: other.area_ar, low_egp: other.low.price }] : []; })
    .sort((a, b) => a.low_egp - b.low_egp);
  const shared = { area: area.ar, type: names.one, low_egp: row?.low.price ?? null, high_egp: row?.high.price ?? null, low_project: row?.low.project ?? null };
  const beside = (limit = Infinity) => { const other = nearby.find((item) => item.low_egp <= limit); return other ? `في ${other.area} ${names.many} بتبدأ من حوالي ${moneySpoken(other.low_egp)}` : ""; };
  if (!row) return { ...shared, status: "no_units", nearby, spoken: `${names.many} مش متاحة عندي دلوقتي في ${area.ar}.${beside() ? ` بس ${beside()}.` : ""}` };
  const from = moneySpoken(row.low.price), to = moneySpoken(row.high.price);
  if (!budget) return { ...shared, status: "price_only", nearby, spoken: from === to ? `${names.many} في ${area.ar} في حدود ${from}.` : `${names.many} في ${area.ar} بتبدأ من حوالي ${from}، وبتوصل لـ ${to}.` };
  if (row.low.price <= budget) return { ...shared, status: "available", nearby, spoken: `اه عندي ${some(names.many)} في ${area.ar} في حدود ميزانية حضرتك، وبتبدأ من حوالي ${from}.` };
  if (row.low.price <= budget * (1 + PRICE_STRETCH)) return { ...shared, status: "stretch", nearby, spoken: `اه عندي في ${area.ar}، وبتبدأ من حوالي ${from}.` };
  // Over the limit: the lowest price here, then the area beside it, but only when it really is lower.
  const lower = beside(row.low.price * 0.999);
  return { ...shared, status: "over", nearby, spoken: `أقل سعر لل${some(names.many)} في ${area.ar} دلوقتي حوالي ${from}.${lower ? ` و${lower}.` : ""}` };
}

/** What the client asked for, as the search read it (SearchCriteria), with the monthly instalment worked out for the unit. */
export interface AskedLimits {
  regionTerms?: string[];
  budgetMax?: number | null;
  bedrooms?: number | null;
  areaMin?: number | null;
  areaMax?: number | null;
  deliveryYearsMax?: number | null;
  immediateDelivery?: boolean;
  downPaymentMax?: number | null;
  downPaymentCashMax?: number | null;
  monthlyInstallmentMax?: number | null;
}

/**
 * Ahmed's limits for offering a unit that is not exactly what was asked (22 Dec 2026): price, monthly instalment and down
 * payment up to 20% more, size 10% either way, delivery 6 months later, and the same bedrooms and the same area always.
 * Returns the names of the limits it breaks; [] = it may be offered. A value the unit does not state breaks nothing.
 */
export function brokenLimits(unit: PricedUnit & { bedrooms_text?: string | null; down_payment_text?: string | null }, asked: AskedLimits, monthly: number | null = null, now = new Date()): string[] {
  const price = amount(unit.starting_price), size = amount(unit.area_sqm), broken: string[] = [];
  const over = (value: number | null, limit: number | null | undefined) => value !== null && value > 0 && !!limit && value > limit * (1 + PRICE_STRETCH);
  const place = normal(unit.location);
  if (asked.regionTerms?.length && place && !asked.regionTerms.some((term) => place.includes(normal(term)))) broken.push("area");
  if (over(price, asked.budgetMax)) broken.push("price");
  if (over(monthly, asked.monthlyInstallmentMax)) broken.push("monthly_instalment");
  const down = Number(String(unit.down_payment_text ?? "").match(/(\d+(?:\.\d+)?)\s*%/)?.[1] ?? 0);
  if (over(down, asked.downPaymentMax) || over(price * down / 100, asked.downPaymentCashMax)) broken.push("down_payment");
  if (size && ((asked.areaMin && size < asked.areaMin * 0.9) || (asked.areaMax && size > asked.areaMax * 1.1))) broken.push("size");
  const wait = deliveryYears(unit.delivery_text, now), wanted = asked.immediateDelivery ? 0 : asked.deliveryYearsMax;
  if (wait !== null && wanted !== null && wanted !== undefined && wait > wanted + 0.5) broken.push("delivery");
  const rooms = String(unit.bedrooms_text ?? "").match(/\d+/)?.[0];
  if (asked.bedrooms && rooms && Number(rooms) !== asked.bedrooms) broken.push("bedrooms");
  return broken;
}
