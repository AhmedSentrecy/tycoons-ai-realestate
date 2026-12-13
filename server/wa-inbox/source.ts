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

// The current site projection has no shared developer unit code. Do not use the log
// id, site id, or a number extracted from the description as a developer code.
export function identity(row: Row, project = row.project_id) {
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
export const planKey = (row: Row) => signature(row, planFields);
export function snapshot(row: Row) {
  return Object.fromEntries(savedFields.map(f => [f, row[f] ?? null]));
}
export function matchesSaved(expected: Row, saved: Row) {
  return !!str(expected.message_id) && signature(expected, savedFields) === signature(saved, savedFields);
}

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
    evidence.push(JSON.stringify([plan, unitKey(offer), offer.mode, offer.months, offer.later, offer.valid_until]));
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
    const group = signature(offer, ["developer", "project_name", "phase", "unit_type", "bedrooms_text", "finishing", "delivery_text"]);
    const old = winners.get(group);
    if (old && (!present(offer.phase) || !present(offer.bedrooms_text))) return "uncertain_category";
    if (!old || Number(offer.starting_price) < Number(old.starting_price) ||
        (offer.starting_price === old.starting_price && months > Number(old.months))) winners.set(group, offer);
    else if (offer.starting_price === old.starting_price && months === old.months && unitKey(offer) !== unitKey(old)) return "ambiguous_plan";
  }
  if (!Array.isArray(raw.units) || !raw.units.every(record) ||
      sorted(raw.units) !== sorted([...winners.values(), ...excluded])) return "plan_mismatch";
  // A single transport key must never silently collapse two distinct source plans.
  const transport = [...winners.values()].map(row => signature(row,
    ["project_name", "phase", "unit_type", "bedrooms_text", "area_sqm", "starting_price"]));
  if (new Set(transport).size !== transport.length) return "ambiguous_plan";
  return null;
}
