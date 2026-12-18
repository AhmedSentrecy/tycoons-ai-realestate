// Voice: Arabic project names find the project, and confirmed offers reach the assistant.
import assert from "node:assert/strict";
import { searchInventory } from "../src/lib/propertySearch";
import { withVoiceOffers, voiceOfferFor } from "../src/lib/voiceOffers";
import { voicePaidExample } from "../src/lib/projectExperts";
import showcase from "../content/project-showcase.json";

const base = { developer: "Mountain View", location: "Mostakbal City", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 150, starting_price: 10_510_474, down_payment_text: "3%", installments_text: "12 years", delivery_text: "", finishing: "", availability_status: "available", description: "", image_url: "", gallery_urls: "", brochure_url: "", video_url: "", last_updated_at: "", images: [], project_id: "1" } as any;
const units = [
  { ...base, project_name: "Mountain View Aliva", project_slug: "mountain-view-aliva--mountain-view" },
  { ...base, project_name: "Mountain View iCity October", project_slug: "mountain-view-icity-october--mountain-view", location: "October" },
  { ...base, project_name: "Creek Town", developer: "Il Cazar", project_slug: "creek-town--il-cazar-developments" },
];
for (const query of ["انا بدور على اليفا ماونتن فيو", "أليفا", "عروض اليفا", "اوفر اليفا الجديد", "انظمة سداد أليفا"]) {
  const result = searchInventory(units, query);
  assert.equal(result.exact[0]?.unit.project_name, "Mountain View Aliva", `${query} should find Aliva first`);
}
assert.equal(searchInventory(units, "آي سيتي أكتوبر").exact[0]?.unit.project_name, "Mountain View iCity October");

const beforeEnd = Date.parse("2026-11-24T12:00:00+02:00");
const offer = voiceOfferFor("mountain-view-aliva--mountain-view", beforeEnd);
assert.equal(offer?.kind, "confirmed_offer");
assert.equal(offer?.project, "Mountain View Aliva");
assert.equal(offer?.down_payment_breakdown, "2% أول دفعة، 2% بعد 3 شهور، 2% بعد 6 شهور");
assert.match(offer!.spoken, /اتنين في المية/);
assert.doesNotMatch(offer!.spoken, /ستة في المية|بخصم|شهري/, "one plan without a total or a monthly amount missing annual payments");
assert.doesNotMatch(JSON.stringify(offer), /2026-12-31|ديسمبر/, "hide_after is only a display cutoff");
assert.equal(voiceOfferFor("mountain-view-aliva--mountain-view", Date.parse("2027-01-01T00:00:00+02:00")), null);
// In-memory fixture with an explicit developer expiry independent of the display cutoff.
const projects = showcase.projects as Record<string, unknown>;
const trial = { valid_until: "2026-11-24", hide_after: "2026-12-31", plans: [{ title: "تجربة" }] };
projects["voice-test"] = { name_en: "Voice Test", offer: trial };
try {
  assert.equal(voiceOfferFor("voice-test", beforeEnd)?.valid_until, "2026-11-24");
  assert.equal(voiceOfferFor("voice-test", Date.parse("2026-11-25T00:00:00+02:00")), null);
  trial.valid_until = "2026-11-31";
  assert.equal(voiceOfferFor("voice-test", beforeEnd), null, "a malformed deadline cannot extend an offer");
} finally {
  delete projects["voice-test"];
}
assert.equal(voiceOfferFor("mountain-view-aliva--mountain-view", Date.parse("2027-01-02T00:00:00+02:00")), null, "an expired offer is dropped");
assert.equal(voiceOfferFor("mountain-view-crysta--mountain-view", beforeEnd)?.kind, "fixed_plan");
assert.equal(voiceOfferFor("creek-town--il-cazar-developments", beforeEnd), null);

const payload = withVoiceOffers({ options: [{ project_slug: "mountain-view-aliva--mountain-view" }, { project_slug: "creek-town--il-cazar-developments" }] }, beforeEnd) as any;
assert.equal(payload.options[0].current_offer, "confirmed_offer");
assert.equal(payload.options[1].current_offer, undefined);
assert.equal(payload.project_offers.length, 1);
assert.match(payload.offer_instruction, /نظام واحد/);
assert.doesNotMatch(JSON.stringify(payload), /6% مقدم|قسط شهري من|بيكسب على نص/);
const local = { project_slug: "sample", estimated_monthly_installment_egp: 104401, estimated_down_payment_egp: 527500,
  differences: ["القسط الشهري التقريبي أعلى بـ 10 آلاف", "الاستلام بعد سنة"], reasons: ["المقدم النقدي مناسب", "غرفتين"] };
const filtered = withVoiceOffers({ options: [local] }, beforeEnd).options[0];
assert.deepEqual(filtered, { project_slug: "sample", differences: ["الاستلام بعد سنة"], reasons: ["غرفتين"] });
assert.equal(local.estimated_monthly_installment_egp, 104401, "ranking data is not mutated");
// Expert card: iCity New Cairo reaches the voice assistant once, short enough to speak from.
const ICITY = "mountain-view-icity-new-cairo--mountain-view";
const withExpert = withVoiceOffers({ options: [{ project_slug: ICITY }, { project_slug: ICITY }, { project_slug: "creek-town--il-cazar-developments" }] }, beforeEnd) as any;
assert.equal(withExpert.options[0].has_project_expert, true);
assert.equal(withExpert.options[2].has_project_expert, undefined);
assert.equal(withExpert.project_experts.length, 1, "one card per project");
const card = withExpert.project_experts[0];
assert.equal(card.project, "Mountain View iCity New Cairo");
assert.equal(card.disadvantage.say_only_if_client_asks, true);
assert.ok(card.rent.segments.some((s: any) => s.bedrooms === 3 && s.furnished === false));
assert.match(card.yield_spoken, /المدفوع لحد الاستلام/);
assert.doesNotMatch(JSON.stringify(card), /18,619,063|سعر المتر دلوقتي/);
const exact = { project_slug: ICITY, bedrooms: "3 bedrooms", area_sqm: 160, unit_type: "Apartment", starting_price_egp: 18619063 };
const projectedYield = (options: Record<string, unknown>[], search_request = "العائد في آي سيتي التجمع") =>
  (withVoiceOffers({ options, search_request }, beforeEnd) as { project_experts?: { yield_spoken?: string }[] }).project_experts?.[0]?.yield_spoken;
assert.match(projectedYield([exact])!, /المدفوع لحد الاستلام/);
for (const difference of [{ bedrooms: "2" }, { unit_type: "Studio" }, { area_sqm: 120 }, { furnished: false }, { starting_price_egp: 12345678 }]) {
  const different = { ...exact, ...difference };
  for (const options of [[different], [different, exact], [exact, different]]) assert.equal(projectedYield(options), undefined);
}
assert.equal(projectedYield([exact], "العائد على شقة مفروشة في آي سيتي التجمع"), undefined);
const stale = withVoiceOffers({ options: [{ project_slug: "mountain-view-aliva--mountain-view" }] }, Date.parse("2027-01-01"));
assert.doesNotMatch(JSON.stringify(stale), /سعر المتر دلوقتي|87,600|10\.95 مليون|confirmed_offer/);
assert.doesNotMatch(JSON.stringify(card), /العائد على سعر الوحدة|إيجار السنة ÷ سعر الوحدة|نسبة الإيجار للمدفوع/);
const paid = { unit: "test unit", annual_rent_egp: { low: 100, average: 150, high: 200 } };
const share = { low: "10%", average: "15%", high: "20%" };
const synced = { ...paid, spoken: "wrong denominator", rent_vs_paid_until_handover: { paid_until_handover_egp: 1000, share } };
const legacy = { ...paid, paid_until_handover_egp: 1000, gross_yield_on_paid: share };
assert.match(voicePaidExample(synced)!, /test unit.*1000.*10%.*20%.*15%/);
assert.equal(voicePaidExample(legacy), voicePaidExample(synced));
assert.equal(voicePaidExample({ ...legacy, paid_until_handover_egp: 0 }), undefined);
assert.equal(voicePaidExample({ ...legacy, paid_until_handover_egp: 5000 }), undefined);
const fullPriceOnly = { ...paid, price_egp: 1000, gross_yield: share, spoken: "full price" };
assert.equal(voicePaidExample(fullPriceOnly), undefined);
assert.match(withExpert.expert_instruction, /إلا لو العميل سأل/);
assert.equal("available_units" in card, false, "the voice card leaves out unit lists");
assert.equal(withVoiceOffers({ options: [{ project_slug: "creek-town--il-cazar-developments" }] }, beforeEnd).hasOwnProperty("project_experts"), false);

const icityUnits = [...units, { ...base, project_name: "Mountain View iCity New Cairo", project_slug: ICITY, location: "Fifth Settlement, New Cairo" }];
assert.equal(searchInventory(icityUnits, "آي سيتي التجمع").exact[0]?.unit.project_name, "Mountain View iCity New Cairo");
// Rent, yield and price questions still find the project (the question words are not search terms).
for (const query of ["الايجار فى اى سيتى التجمع كام", "العائد في آي سيتي التجمع كام", "اسعار اي سيتي التجمع بكام"]) {
  assert.equal(searchInventory(icityUnits, query).exact[0]?.unit.project_name, "Mountain View iCity New Cairo", `${query} should find iCity New Cairo`);
}
console.log("Voice offers and Arabic project names checks passed");
