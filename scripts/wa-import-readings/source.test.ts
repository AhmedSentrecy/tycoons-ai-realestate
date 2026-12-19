// Synthetic reader output only. Run: node --import tsx scripts/wa-import-readings/source.test.ts
import { strict as assert } from "node:assert";
import { bestUnit, checkReading, matchesSaved, snapshot, sourceRoute } from "../../server/wa-inbox/source.ts";

const first = {
  project_name: "Synthetic", developer: "Fixture", phase: "B", unit_type: "Apartment",
  area_sqm: 110, bedrooms_text: "2", availability_status: "available",
  starting_price: 5_434_000, down_payment_text: "10%", installments_text: "3 years | 5% after 6 months",
  later: "5% after 6 months", months: 36, mode: "installment", plan_id: "short", part: "A", row: 1,
};
const second = { ...first, starting_price: 8_404_000, months: 144, installments_text: "12 years", later: "", plan_id: "long" };
const cash = { ...first, mode: "cash", starting_price: 4_000_000, plan_id: "cash", months: 0, later: "", installments_text: "" };
const text = { id: 10047, kind: "text" };
const attachment = { ...text, media_url: "https://fixture.invalid/source" };
const reading = (route: string, offers = [first, second, cash], selected = [first, second]) => ({
  units: structuredClone(selected),
  verification: ["one", "two"].map(reader => ({
    reader, log_id: text.id, opened: true, zoomed: true, route, parts: [{ name: "A", rows: 1 }],
    offers: structuredClone(offers),
  })),
});
assert.equal(sourceRoute(text), "text");
assert.equal(sourceRoute({ ...text, file_name: "availability.xlsx" }), "attachment_missing");
assert.equal(sourceRoute({ ...text, media_temp_url: "missing:404" }), "attachment_missing");
assert.equal(sourceRoute({ ...attachment, file_name: "availability.xlsx" }), "sheet");
assert.equal(sourceRoute({ ...attachment, kind: "image", file_name: "list.pdf" }), "unknown_media");
assert.equal(checkReading({ ...text, kind: "pdf", body: "caption" }, reading("text")), "attachment_missing");
assert.equal(checkReading(text, {}), "two_readings_required");
for (const route of ["text", "pdf_scan", "pdf_text", "image", "sheet"]) {
  const log = route === "text" ? text : { ...attachment, kind: route.startsWith("pdf") ? "pdf" : route };
  const raw = reading(route);
  if (route === "sheet" || route === "image") {
    for (const transcript of raw.verification) {
      transcript.parts.push({ name: "B", rows: 1 });
      transcript.offers.push({ ...second, part: "B" });
    }
  }
  assert.equal(checkReading(log, raw), null, route);
  const short = structuredClone(raw);
  short.verification[1].parts[0].rows++;
  assert.equal(checkReading(log, short), "incomplete_evidence");
  if (route !== "text") {
    const closed = structuredClone(raw);
    closed.verification[0].opened = false;
    assert.equal(checkReading(log, closed), "incomplete_evidence");
  }
  if (route === "image" || route === "pdf_scan") {
    raw.verification[1].zoomed = false;
    assert.equal(checkReading(log, raw), "incomplete_evidence");
  }
}
for (const edit of [{ starting_price: 5_434_001 }, { months: 144 }, { phase: "A" },
  { later: "" }, { down_payment_text: "25%" }, { availability_status: "sold" }]) {
  const conflict = reading("text");
  Object.assign(conflict.verification[1].offers[0], edit);
  assert.equal(checkReading(text, conflict), "reading_conflict");
}
const hybrid = reading("text");
hybrid.units[0].installments_text = second.installments_text;
assert.equal(checkReading(text, hybrid), "plan_mismatch", "#10047 cheap price with long term");
assert.equal(checkReading(text, reading("text", [first, second], [second])), "plan_mismatch");
const tied = { ...second, starting_price: first.starting_price };
assert.equal(checkReading(text, reading("text", [first, tied], [tied])), "plan_mismatch");
assert.equal(checkReading(text, reading("text", [first, tied])), "plan_mismatch");
assert.equal(checkReading(text, reading("text", [{ ...first, down_payment_text: "" }])), "incomplete_plan");

const saved = { ...first, project_id: "site", message_id: "fixture" };
const site = { ...saved, id: "target" };
assert.equal(bestUnit([site], saved), "target");
assert.equal(bestUnit([site, { ...site, id: "other" }], saved), null);
for (const change of [{ phase: "A", bedrooms_text: "3" }, { phase: "A" }, { bedrooms_text: "3" },
  { project_id: "other" }, { phase: "" }, { bedrooms_text: "" }, { area_sqm: 110.4 }, { unit_type: "Garden Apartment" }]) {
  assert.equal(bestUnit([site], { ...saved, ...change }), null);
  assert.equal(matchesSaved(snapshot(saved), { ...saved, ...change }), false);
}
assert(matchesSaved(snapshot(saved), { ...saved, area_sqm: "110.0" }));
assert(!matchesSaved(snapshot(saved), { ...saved, installments_text: "3 years" }));
console.log("WhatsApp route, independent evidence, plan selection, identity and readback checks passed");

// Two floors, same area and delivery; the title above both is not a phase.
for (const phase of ["Delivery 30/12/2027", "30/12/2027", "استلام ٣٠/١٢/٢٠٢٧", "handover: 2027", "2027-12-30"]) {
  const lower = { ...first, phase, area_sqm: 261, bedrooms_text: "4", starting_price: 12_949_657 };
  const eighth = { ...lower, row: 2, starting_price: 12_308_146 };
  const sample = reading("text", [lower, eighth], [eighth]);
  for (const proof of sample.verification) proof.parts[0].rows = 2;
  assert.equal(checkReading(text, sample), "delivery_as_phase");
  assert.equal(bestUnit([{ ...site, phase }], { ...saved, phase }), null);
}
