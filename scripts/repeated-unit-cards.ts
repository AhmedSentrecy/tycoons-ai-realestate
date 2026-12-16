// Repeated cards of one listing on the site (16 Dec 2026): reads a JSON list of live units and writes what would change.
// It changes nothing by itself. Same price (0.5%) = one card, told twice; the same listing at an older price (7+ days,
// up to 10%) = the old price. Every other group (another price the same week, corner/middle, another phase…) is left.
// Run: deno run -A --no-lock --no-config scripts/repeated-unit-cards.ts units.json out.json [waiting.json]
import { sameListing, SAME_PRICE, variant } from "../server/wa-inbox/rules.ts";

type Row = Record<string, unknown>;
const text = (value: unknown) => (value == null ? "" : String(value).trim());
const plans = (row: Row) => (Array.isArray(row.payment_plans) ? row.payment_plans as unknown[] : []);
/** A field says something: bedrooms must be a number ("Chalet", "Not specified" and "32 m2" say nothing). */
const says = (row: Row, field: string) => Boolean(text(row[field])) && (field !== "bedrooms_text" || (/^\d|studio/i.test(text(row[field])) && !/m2|m²|sqm/i.test(text(row[field]))));
/** The year a delivery date names, when it names one. */
const year = (row: Row) => { const years = new Set(text(row.delivery_text).match(/\b20\d\d\b/g) ?? []); return years.size === 1 ? [...years][0] : ""; };
const otherYear = (a: Row, b: Row) => Boolean(year(a) && year(b) && year(a) !== year(b));
const hasPlan = (row: Row) => Boolean(plans(row).length || text(row.down_payment_text) || text(row.installments_text));
const wording = (value: unknown) => text(value).toLowerCase().replace(/\band\b|[^a-z0-9؀-ۿ]+/g, "");
const planWords = (row: Row) => `${wording(row.down_payment_text)}|${wording(row.installments_text)}`;
const at = (row: Row) => Date.parse(text(row.last_updated_at));

/** waiting = units still in the review queue: a price one of them repeats is not an old price. */
export function repeatedCards(units: Row[], waiting: Row[] = []) {
  const groups = new Map<string, Row[]>();
  for (const unit of units) {
    const id = `${unit.project_id}|${Number(unit.area_sqm)}`;
    groups.set(id, [...(groups.get(id) ?? []), unit]);
  }
  const same: { keep: Row; hide: Row[]; fill: Row }[] = [], older: { keep: Row; hide: Row[]; fill: Row }[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const left = [...group].sort((a, b) => at(b) - at(a) || text(a.id).localeCompare(text(b.id)));
    const kept: Row[] = [];
    while (left.length) {
      const keep = left.shift()!;
      const cluster = [keep];
      for (let i = 0; i < left.length;) {
        // Every pair must fit: a card with no phase never joins two different phases.
        if (cluster.every((row) => sameListing(row, left[i], SAME_PRICE) && !otherYear(row, left[i])) && (hasPlan(keep) || !hasPlan(left[i]) || Number(left[i].starting_price) === Number(keep.starting_price))) cluster.push(left.splice(i, 1)[0]); else i++;
      }
      const hide = cluster.slice(1);
      const fill: Row = {};
      for (const field of ["phase", "bedrooms_text", "delivery_text", "finishing", "image_url", "gallery_urls"]) {
        const source = hide.find((row) => says(row, field));
        if (!says(keep, field) && source) fill[field] = source[field];
      }
      const withPlans = hide.find((row) => plans(row).length) ?? hide.find(hasPlan);
      if (!plans(keep).length && !text(keep.down_payment_text) && !text(keep.installments_text) && withPlans && Number(withPlans.starting_price) === Number(keep.starting_price)) {
        Object.assign(fill, { payment_plans: plans(withPlans), down_payment_text: withPlans.down_payment_text, installments_text: withPlans.installments_text });
      }
      if (hide.length) same.push({ keep, hide, fill });
      kept.push({ ...keep, ...fill });
    }
    // An old price needs more: everything written alike, the same plan, and nobody waiting who still says it.
    for (const row of kept) {
      const fits = kept.filter((other) => other !== row && sameListing(other, row));
      const other = fits[0];
      if (!other || variant(other) !== variant(row) || wording(other.finishing) !== wording(row.finishing) || planWords(other) !== planWords(row) || otherYear(other, row)) continue;
      if (text(row.image_url) && !text(other.image_url)) continue;
      if (waiting.some((unit) => unit.project_id === row.project_id && Number(unit.area_sqm) === Number(row.area_sqm) && Math.abs(Number(unit.starting_price) / Number(row.starting_price) - 1) <= SAME_PRICE)) continue;
      if (fits.length === 1 && at(fits[0]) - at(row) >= 7 * 86_400_000) older.push({ keep: fits[0], hide: [row], fill: !says(fits[0], "bedrooms_text") && says(row, "bedrooms_text") ? { bedrooms_text: row.bedrooms_text } : {} });
    }
  }
  return { same, older };
}

if (import.meta.main) {
  const { same, older } = repeatedCards(JSON.parse(Deno.readTextFileSync(Deno.args[0])), Deno.args[2] ? JSON.parse(Deno.readTextFileSync(Deno.args[2])) : []);
  const hidden = [...same, ...older].flatMap((group) => group.hide.map((row) => text(row.id)));
  if (new Set(hidden).size !== hidden.length) throw new Error("a card is listed twice");
  const keeps = new Set([...same, ...older].map((group) => text(group.keep.id)).filter((id) => !hidden.includes(id)));
  Deno.writeTextFileSync(Deno.args[1], JSON.stringify({ same, older }));
  console.log({ same_groups: same.length, same_hidden: same.reduce((n, g) => n + g.hide.length, 0), older_hidden: older.length, cards_kept: keeps.size, filled: same.filter((g) => Object.keys(g.fill).length).length });
}
