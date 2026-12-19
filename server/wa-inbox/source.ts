import { plans, planFromFields } from "./rules.ts";
// Pure checks on evidence supplied by readers. No downloads or model calls.
type Row = Record<string, unknown>;
const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
const key = (v: unknown) => str(v).toLowerCase().replace(/\s+/g, " ");
const record = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const present = (v: unknown) => !!key(v) && !/^(unknown|n\/a|none|null|missing|غير معروف|[-?]+)$/.test(key(v));

export function sourceRoute(log: Row) {
  const kind = key(log.kind);
  const file = key(log.file_name);
  const urls = [log.media_url, log.media_temp_url].map(str).filter(Boolean);
  if (kind === "text" && !file && !urls.length) return "text";
  if (!urls.some(url => /^https?:\/\/[^\s/]+\//i.test(url))) return "attachment_missing";
  if (urls.some(url => /^missing:/i.test(url))) return "attachment_missing";
  const ext = file.split(".").pop() ?? "";
  const inferred = /^(xlsx?|xlsm|csv)$/.test(ext) ? "sheet" : ext === "pdf" ? "pdf"
    : /^(png|jpe?g|webp)$/.test(ext) ? "image" : "";
  if (["image", "sheet", "pdf"].includes(kind)) return inferred && inferred !== kind ? "unknown_media" : kind;
  return inferred || "unknown_media";
}

// A delivery heading cannot identify a phase. Keep the source intact for review.
function deliveryHeading(row: Row) {
  const phase = key(row.phase);
  return !!phase && (phase === key(row.delivery_text) ||
    /^(?:delivery|handover|استلام|التسليم|الاستلام)(?:\s|:|$)/u.test(phase) ||
    /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(phase));
}

// The current site projection has no shared developer unit code. Do not use the log
// id, site id, or a number extracted from the description as a developer code.
export function identity(row: Row, project = row.project_id) {
  if (deliveryHeading(row)) return "";
  const parts = [project, row.phase, row.unit_type, row.bedrooms_text];
  const area = Number(row.area_sqm);
  return parts.every(present) && Number.isFinite(area) && area > 0 ? JSON.stringify([...parts.map(key), area]) : "";
}
export function bestUnit(units: Row[], row: Row) {
  const id = identity(row);
  if (!id) return null;
  const matches = units.filter(u => identity(u) === id);
  return matches.length === 1 ? str(matches[0].id) || null : null;
}

const planFields = ["starting_price", "down_payment_text", "installments_text"] as const;
const savedFields = ["project_id", "project_name", "developer", "phase", "unit_type", "bedrooms_text",
  "area_sqm", ...planFields, "delivery_text", "finishing", "message_id"] as const;
const signature = (row: Row, fields: readonly string[]) => JSON.stringify(fields.map(f =>
  ["starting_price", "area_sqm"].includes(f) ? Number(row[f]) : str(row[f])));
// Canonicalize nested fields, independent of plan order and JSONB key order.
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  return record(v) ? Object.keys(v).sort().map(k => [k, stable(v[k])]) : v;
}
function schedules(r: Row) {
  if (r.payment_plans != null && !Array.isArray(r.payment_plans)) return ["invalid"];
  // Old records without a list represent one plan only if their own fields reproduce it.
  const list = Array.isArray(r.payment_plans) && r.payment_plans.length ? r.payment_plans :
    plans(planFromFields(r.down_payment_text, r.installments_text),r.starting_price).plans;
  return list.map(p => JSON.stringify(stable(p))).sort();
}
export const planKey = (row: Row) => JSON.stringify([signature(row, planFields), schedules(row)]);
export function snapshot(row: Row) {
  return { ...Object.fromEntries(savedFields.map(f => [f, row[f] ?? null])), payment_plans: structuredClone(row.payment_plans ?? []) };
}
export function matchesSaved(expected: Row, saved: Row) {
  return !!str(expected.message_id) && signature(expected, savedFields) === signature(saved, savedFields) && planKey(expected) === planKey(saved);
}

const physical = savedFields.filter(f => !["starting_price","down_payment_text","installments_text","message_id","project_id"].includes(f));
const sourceFields = [...savedFields.filter(f => f !== "project_id" && f !== "message_id"), "availability_status"];
const unitKey = (u: Row) => signature(u, sourceFields);
const sorted = (rows: Row[]) => rows.map(unitKey).sort().join("\n");

// Each reader supplies the full list BEFORE filtering. One row may contain several plans.
function read(log: Row, input: unknown, route: string) {
  if (!record(input) || input.log_id !== log.id || !present(input.reader) ||
      !Array.isArray(input.parts) || !input.parts.length || !Array.isArray(input.offers)) return null;
  if (route === "pdf" ? !["pdf_text", "pdf_scan"].includes(str(input.route)) : input.route !== route) return null;
  if (route !== "text" && input.opened !== true) return null;
  if ((route === "image" || input.route === "pdf_scan") && input.zoomed !== true) return null;
  const counts = new Map<string, number>();
  for (const part of input.parts) {
    if (!record(part) || !present(part.name) || counts.has(str(part.name)) ||
        !Number.isSafeInteger(part.rows) || Number(part.rows) < 0) return null;
    counts.set(str(part.name), Number(part.rows));
  }
  const seen = new Set<string>();
  const plans = new Set<string>();
  const evidence: string[] = [];
  const units: Row[] = [];
  for (const offer of input.offers) {
    if (!record(offer) || !present(offer.plan_id) || !Number.isSafeInteger(offer.row) ||
        Number(offer.row) < 1 || Number(offer.row) > (counts.get(str(offer.part)) ?? 0)) return null;
    const ref = JSON.stringify([offer.part, offer.row]);
    seen.add(ref);
    const plan = JSON.stringify([ref, offer.plan_id]);
    if (plans.has(plan)) return null;
    plans.add(plan);
    evidence.push(JSON.stringify([plan, unitKey(offer), offer.mode, offer.months, offer.later, offer.valid_until, offer.original_price, offer.discount_pct]));
    units.push(offer);
  }
  if (seen.size !== [...counts.values()].reduce((a, b) => a + b, 0)) return null;
  return { reader: key(input.reader), proof: JSON.stringify([input.route, [...counts].sort(), evidence.sort()]), units };
}

export function checkReading(log: Row, raw: Row): string | null {
  const route = sourceRoute(log);
  if (route === "attachment_missing" || route === "unknown_media") return route;
  if (!Array.isArray(raw.verification) || raw.verification.length !== 2) return "two_readings_required";
  const [a, b] = raw.verification.map(v => read(log, v, route));
  if (!a || !b || a.reader === b.reader) return "incomplete_evidence";
  if (a.proof !== b.proof) return "reading_conflict";
  const winners = new Map<string, Row>();
  const byRow = new Map<string, Row[]>();
  const ref = (o: Row) => JSON.stringify([o.part,o.row]);
  const excluded: Row[] = [];
  for (const offer of a.units) {
    if (key(offer.availability_status) !== "available") {
      excluded.push(offer);
      continue;
    }
    if (offer.mode === "cash") continue;
    if (offer.availability_status !== "available") return "incomplete_plan";
    const months = Number(offer.months);
    if (offer.mode !== "installment" || offer.valid_until || !present(offer.project_name) ||
        !present(offer.unit_type) || !(Number(offer.area_sqm) > 0) ||
        !Number.isSafeInteger(offer.starting_price) || Number(offer.starting_price) <= 0 ||
        !present(offer.down_payment_text) || !Number.isSafeInteger(offer.months) || months <= 0 ||
        typeof offer.later !== "string") return "incomplete_plan";
    const term = months % 12 ? months + " months" : months / 12 + " years";
    if (offer.installments_text !== term + (str(offer.later) ? " | " + str(offer.later) : "")) return "plan_mismatch";
    if (offer.installments_text.length > 2000 || str(offer.down_payment_text).length > 2000) return "incomplete_plan";
    if (deliveryHeading(offer)) return "delivery_as_phase";
    const group = signature(offer, ["developer", "project_name", "phase", "unit_type", "bedrooms_text", "finishing", "delivery_text"]);
    const siblings = byRow.get(ref(offer)) ?? [];
    if (siblings.length && signature(siblings[0], physical) !== signature(offer, physical)) return "uncertain_category";
    siblings.push(offer);
    byRow.set(ref(offer),siblings);
    const old = winners.get(group);
    if (old && ref(old) === ref(offer)) {
      if (Number(offer.starting_price) < Number(old.starting_price)) winners.set(group,offer);
      continue;
    }
    if (old && (!present(offer.phase) || !present(offer.bedrooms_text))) return "uncertain_category";
    if (!old || Number(offer.starting_price) < Number(old.starting_price) ||
        (offer.starting_price === old.starting_price && months > Number(old.months))) winners.set(group, offer);
    else if (offer.starting_price === old.starting_price && months === old.months && unitKey(offer) !== unitKey(old)) return "ambiguous_plan";
  }
  const required = [...winners.values()].flatMap(o => byRow.get(ref(o)) ?? []);
  if (!Array.isArray(raw.units) || !raw.units.every(record) ||
      sorted(raw.units) !== sorted([...required, ...excluded])) return "plan_mismatch";
  for (const row of required) {
    if ((byRow.get(ref(row))?.length ?? 0) < 2) continue;
    const selected = raw.units.filter(u => ref(u) === ref(row) && u.plan_id === row.plan_id);
    if (selected.length !== 1 || unitKey(selected[0]) !== unitKey(row)) return "plan_mismatch";
  }
  // A single transport key must never silently collapse two distinct source plans.
  const transport = [...winners.values()].map(row => signature(row,
    ["project_name", "phase", "unit_type", "bedrooms_text", "area_sqm", "starting_price"]));
  if (new Set(transport).size !== transport.length) return "ambiguous_plan";
  return null;
}

// The transport expects one unit, not a new unit for every payment option.
// Consume verified offer data only. Never infer the base price from the highest price.
export function packReading(log: Row, raw: Row): { error: string | null; units: Row[] } {
  const error = checkReading(log, raw);
  const reject = (reason: string) => ({error: reason, units: []});
  if (error) return reject(error);
  const proof = ((raw.verification as Row[])[0].offers as Row[]);
  const units: Row[] = [];
  const used = new Set<string>();
  for (const row of raw.units as Row[]) {
    if (row.availability_status !== "available") { units.push(row); continue; }
    const matches = proof.filter(o => o.mode === "installment" && unitKey(o) === unitKey(row)
      && (row.plan_id == null || (row.plan_id === o.plan_id && row.part === o.part && row.row === o.row)));
    if (matches.length !== 1) return reject("ambiguous_plan");
    const first = matches[0];
    const k = JSON.stringify([first.part,first.row]);
    if (used.has(k)) continue;
    used.add(k);
    const siblings = proof.filter(o => o.part === first.part && o.row === first.row && o.availability_status === "available");
    if (siblings.length === 1 && first.original_price == null && !first.discount_pct) {
      if (row.payment_plans != null && (!Array.isArray(row.payment_plans) || row.payment_plans.length)) return reject("unverified_plan_list");
      units.push({...row, payment_plans: undefined});
      continue;
    }
    const original = first.original_price;
    if (!Number.isSafeInteger(original) || Number(original) <= 0 ||
      siblings.some(o => o.original_price !== original || o.valid_until || signature(o, physical) !== signature(first, physical)))
      return reject("original_price_or_scope_unverified");
    const items: Row[] = [];
    for (const o of siblings) {
      if (!Number.isSafeInteger(o.starting_price) || Number(o.starting_price)<=0 || Number(o.starting_price)>Number(original) ||
        (o.starting_price !== original && o.discount_pct == null) ||
        (o.discount_pct != null && (typeof o.discount_pct !== "number" || o.discount_pct<0 || o.discount_pct>=100)) ||
        Math.abs(Number(original)*(1-Number(o.discount_pct??0)/100)-Number(o.starting_price))>1)
        return reject("unverified_plan_price");
      if (o.mode === "cash") {
        if (o.later || Number(o.months)!==0) return reject("unsupported_cash_terms");
        items.push({kind:"cash",price:o.starting_price,discount_pct:o.discount_pct??0});
      } else {
        if (!/^\d+(?:\.\d+)?%$/.test(str(o.down_payment_text))) return reject("unverified_down_payment");
        const [terms] = planFromFields(o.down_payment_text,o.installments_text);
        if (!terms || Math.round(Number(terms.years)*12)!==Number(o.months)) return reject("plan_mismatch");
        items.push({...terms,price:o.starting_price,discount_pct:o.discount_pct??0,later:o.later});
      }
    }
    const checked=plans(items,original);
    if (checked.errors.length || checked.plans.length !== siblings.length) return reject("ambiguous_plan");
    units.push({...row,starting_price:original,payment_plans:checked.plans});
  }
  return {error:null,units};
}
