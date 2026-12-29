// End-to-end test of the WhatsApp rules agreed on 13 Dec 2026, on the direct reader path (intake_batch -> list ->
// approve). TEST DATA ONLY: the real server/wa-inbox/index.ts runs in Deno against the in-memory fake database.
// The numbers are the real cases that started the change (Marakez District 5, Jiwar Residence).
// Run: deno run --no-lock --no-config --allow-net=127.0.0.1 --allow-env=SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY \
//        --import-map=scripts/wa-import-readings/import_map.json scripts/wa-import-readings/test-rules-path.ts
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert/strict";

const PORT = 8766;
Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
const sha = async (v: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const TOKEN = "e".repeat(40);
const INTAKE_KEY = "test-intake-key-only-in-this-fixture";
const now = Date.now();
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
type Row = Record<string, unknown>;

const d5 = (id: string, o: Row): Row => ({
  id, project_id: "p-d5", project_name: "DISTRICT 5", developer: "Marakez", phase: null, unit_type: "Apartment", availability_status: "available",
  down_payment_text: "5%", installments_text: "8 years", delivery_text: "2028", finishing: "Fully Finished", payment_plans: [], last_updated_at: daysAgo(100), ...o,
});
// The write function of the real database, limited to the unit columns it allows after the 13 Dec migration.
const UNIT_COLS = ["project_id", "project_name", "developer", "location", "unit_type", "bedrooms_text", "area_sqm", "starting_price", "down_payment_text",
  "installments_text", "delivery_text", "finishing", "availability_status", "description", "image_url", "gallery_urls", "video_url", "brochure_url", "phase",
  "payment_plans", "unit_type_raw"];
const pick = (values: Row) => Object.fromEntries(Object.entries(values).filter(([key]) => UNIT_COLS.includes(key)));
let created = 0;

(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 1000,
  unique: { wa_unit_inbox: "dedupe_key", wa_unit_type_aliases: "alias_key" },
  defaults: { wa_unit_inbox: { status: "pending" } },
  rpc: (name: string, args: Row) => {
    if (name !== "admin_apply_ops") return { data: null, error: { message: `no rpc ${name}` } };
    const units = (globalThis as unknown as { __fakeDb: { tables: Record<string, Row[]> } }).__fakeDb.tables.units;
    const created_ids: string[] = [];
    for (const op of args.ops as Row[]) {
      if (op.op === "update") {
        const unit = units.find((row) => row.id === op.id);
        if (!unit) return { data: null, error: { message: `not_found:${op.id}` } };
        Object.assign(unit, pick(op.values as Row), { last_updated_at: new Date().toISOString() });
      } else if (op.op === "create") {
        const id = `new-${++created}`;
        units.push({ id, ...pick(op.values as Row), last_updated_at: new Date().toISOString() });
        created_ids.push(id);
      } else return { data: null, error: { message: `unknown_op:${op.op}` } };
    }
    return { data: { created_ids }, error: null };
  },
  tables: {
    media_admin_sessions: [{ token_hash: await sha(TOKEN), user_id: "user-editor", expires_at: new Date(now + 86_400_000).toISOString() }],
    admin_users: [{ id: "user-editor", role: "editor", display_name: "editor", active: true }],
    media_admin_settings: [{ key: "wa_inbox_key", value: INTAKE_KEY }],
    developers: [{ name: "Marakez", aliases: [] }, { name: "Concrete Development", aliases: ["Concrete"] }, { name: "Mountain View", aliases: ["MV"] }, { name: "Madinet Masr", aliases: ["MNHD"] }, { name: "Modon Developments", aliases: [] }],
    projects: [
      // The project's own plan (5% over 8 years) must never be copied onto a unit whose message gave no plan.
      { id: "p-d5", name: "DISTRICT 5", developer: "Marakez", location: "South New Cairo", area_group: "New Cairo", slug: "district-5", merged_into: null, down_payment_text: "5%", installments_text: "8 years", delivery_text: "2028", finishing: null },
      { id: "p-jiwar", name: "Jiwar Residence", developer: "Concrete Development", location: "6th Settlement, New Cairo", area_group: "New Cairo", slug: "jiwar", merged_into: null, down_payment_text: "10%", installments_text: "10 years", delivery_text: "3 years", finishing: null },
      { id: "p-sarai", name: "Sarai", developer: "Madinet Masr", location: "New Cairo", area_group: "New Cairo", slug: "sarai", merged_into: null, delivery_text: "2029", finishing: null },
      { id: "p-taj", name: "Taj City", developer: "Madinet Masr", location: "New Cairo", area_group: "New Cairo", slug: "taj-city", merged_into: null, delivery_text: "2029", finishing: null },
      { id: "p-r8", name: "Gardens R8", developer: "Modon Developments", location: "R8, New Capital", area_group: "New Capital", slug: "gardens-r8", merged_into: null, delivery_text: "2029", finishing: null },
      { id: "p-mv", name: "Mountain View iCity New Cairo", developer: "Mountain View", location: "Fifth Settlement, New Cairo", area_group: "New Cairo", slug: "mv-icity", merged_into: null, delivery_text: "2029", finishing: null },
    ],
    project_phases: [],
    units: [
      // The real case: uploaded by hand in July, 125 m2 at 8,209,000. The November sheet says 126 m2 at 14,216,000.
      d5("u-d5-old", { bedrooms_text: "2 Bedrooms", area_sqm: 125, starting_price: 8_209_000, last_updated_at: daysAgo(115) }),
      // Another old 2-bedroom, too far in area to be the same unit: its old price must leave the site.
      d5("u-d5-stale", { bedrooms_text: "2", area_sqm: 118, starting_price: 8_000_000 }),
      // Core & shell is cheaper by nature: never hidden by a finished price.
      d5("u-d5-core", { bedrooms_text: "2", area_sqm: 110, starting_price: 7_000_000, finishing: "Core & Shell" }),
      d5("u-d5-3a", { bedrooms_text: "3", area_sqm: 164, starting_price: 21_158_000, last_updated_at: daysAgo(40) }),
      d5("u-d5-3b", { bedrooms_text: "3", area_sqm: 150, starting_price: 19_000_000, last_updated_at: daysAgo(40) }),
      d5("u-d5-1a", { bedrooms_text: "1", area_sqm: 82, starting_price: 11_285_000, last_updated_at: daysAgo(40) }),
      d5("u-d5-dup", { unit_type: "Duplex", bedrooms_text: "3", area_sqm: 218, starting_price: 24_051_000, last_updated_at: daysAgo(40) }),
      // Sarai: two S-Villas (shown by name, classified as townhouses) and a 175 m2 unit saved long ago as a bare "Villa".
      d5("u-sarai-sa", { project_id: "p-sarai", project_name: "Sarai", developer: "Madinet Masr", unit_type: "S-Villa", bedrooms_text: "3", area_sqm: 212, starting_price: 30_000_000, last_updated_at: daysAgo(10) }),
      d5("u-sarai-sb", { project_id: "p-sarai", project_name: "Sarai", developer: "Madinet Masr", unit_type: "S-Villa", bedrooms_text: "4", area_sqm: 239, starting_price: 34_500_000, last_updated_at: daysAgo(10) }),
      d5("u-sarai-old", { project_id: "p-sarai", project_name: "Sarai", developer: "Madinet Masr", unit_type: "Villa", bedrooms_text: "3", area_sqm: 175, starting_price: 24_000_000, last_updated_at: daysAgo(50) }),
    ],
    wa_groups: [
      { group_id: "g-mar@g.us", name: "Marakez / Tai Tycoons", track: true, developer: "Marakez", messages: 10 },
      { group_id: "g-con@g.us", name: "Concrete / Tai Tycoons", track: true, developer: "Concrete Development", messages: 10 },
      { group_id: "g-mv@g.us", name: "Mountain View / Tai Tycoons", track: true, developer: "Mountain View", messages: 10 },
      { group_id: "g-mm@g.us", name: "Madinet Masr / Tai Tycoons", track: true, developer: "Madinet Masr", messages: 10 },
      { group_id: "g-r8@g.us", name: "Modon / Tai Tycoons", track: true, developer: "Modon Developments", messages: 10 },
    ],
    wa_project_aliases: [], wa_ignored_names: [], wa_project_drafts: [], wa_project_updates: [], wa_unit_type_aliases: [],
    wa_unit_inbox: [], admin_change_requests: [], wa_photo_suggestions: [], ai_usage: [],
    wa_message_log: [] as Row[],
  },
};
const { fakeDb } = await import("./fake-supabase.ts");
const db = fakeDb();
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (handler: (req: Request) => Response | Promise<Response>) => serve({ port: PORT, hostname: "127.0.0.1", onListen() {} }, handler);
await import("../../server/wa-inbox/index.ts");

const admin = async (body: Row) => {
  const res = await fetch(`http://127.0.0.1:${PORT}/`, { method: "POST", headers: { "content-type": "application/json", "x-admin-token": TOKEN }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
let messageNo = 0;
/** One WhatsApp message read by the API reader: logged, then sent to intake_batch exactly as wa-direct does. */
const message = async (group: string, units: Row[], hoursAgo = 1) => {
  const message_id = `fixture.msg.${++messageNo}`;
  db.tables.wa_message_log.push({ id: messageNo, message_id, group_id: group, kind: "text", status: "stored", created_at: new Date(now - hoursAgo * 3_600_000).toISOString() });
  const res = await fetch(`http://127.0.0.1:${PORT}/`, { method: "POST", headers: { "content-type": "application/json", "x-intake-key": INTAKE_KEY },
    body: JSON.stringify({ action: "intake_batch", message_id, source_group_id: group, units_json: JSON.stringify({ units }) }) });
  return { message_id, ...(await res.json()) as { stored: number; results: Row[] } };
};
const unit = (o: Row): Row => ({
  project_match: "Existing", location: "", area_group: "New Cairo", bedrooms_text: "", down_payment_text: "", installments_text: "", delivery_text: "", finishing: "",
  availability_status: "available", description: "Fixture unit description, forty characters at least.", internal_notes: "", phase: "", payment_plans: [], ...o,
});
const plan = (down: number, years: number, discount = 0, price = 0, later = ""): Row => ({ kind: "installment", down_payment_pct: down, years, discount_pct: discount, price, later });
const inbox = () => db.tables.wa_unit_inbox as Row[];
const rowOf = (message_id: string, n = 0) => inbox().filter((row) => row.message_id === message_id)[n];
const site = (id: string) => db.tables.units.find((row) => row.id === id)!;

// ---------- 1) Marakez District 5: 126 m2 is the 125 m2 unit (6 m2 rule), with its own plan ----------
const marakez = await message("g-mar@g.us", [
  unit({ project_name: "DISTRICT 5", developer: "Marakez", unit_type: "Typical APT", bedrooms_text: "2 Bedrooms", area_sqm: 126, starting_price: 14_216_000,
    finishing: "Fully Finished", down_payment_text: "5%", installments_text: "8 years", payment_plans: [plan(5, 8)] }),
  // No area: never enters the queue.
  unit({ project_name: "DISTRICT 5", developer: "Marakez", unit_type: "Apartment", bedrooms_text: "1", area_sqm: 0, starting_price: 9_000_000 }),
  // 32,000 per m2 in a project around 110,000: enters, but waits for a person.
  unit({ project_name: "DISTRICT 5", developer: "Marakez", unit_type: "Loft", bedrooms_text: "2", area_sqm: 125, starting_price: 4_000_000, payment_plans: [plan(5, 8)] }),
  // No plan in the message: enters with its price alone. The site unit it updates has "5% / 8 years" from before.
  unit({ project_name: "DISTRICT 5", developer: "Marakez", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 164, starting_price: 21_400_000, finishing: "Fully Finished" }),
]);
assertEquals(marakez.stored, 3);
assertEquals(marakez.results[1], { stored: false, reason: "missing_area_or_price" });
const d5row = rowOf(marakez.message_id, 0);
assertEquals([d5row.unit_type, d5row.unit_type_raw, d5row.bedrooms_text, d5row.match_unit_id], ["Apartment", "Typical APT", "2", "u-d5-old"]);
assertEquals(d5row.payment_plans, [{ kind: "installment", down_payment_pct: 5, years: 8, discount_pct: 0, price: 14_216_000, later: "" }]);
const noPlan = rowOf(marakez.message_id, 2);
assertEquals([noPlan.down_payment_text, noPlan.installments_text, noPlan.payment_plans, noPlan.match_unit_id], [null, null, [], "u-d5-3a"]);

// ---------- 2) Jiwar: every plan kept, the price is the original one; a plan that does not add up is caught ----------
const jiwar = await message("g-con@g.us", [
  unit({ project_name: "Jiwar Residence", developer: "Concrete", unit_type: "I-Villa", bedrooms_text: "3", area_sqm: 202, starting_price: 12_487_200,
    payment_plans: [plan(15, 8, 30), plan(10, 10, 10)] }),
  // Message 10371 for real: the 8-year price (4,781,700) written on the 10-year plan of a 6,831,000 flat.
  unit({ project_name: "Jiwar Residence", developer: "Concrete", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 138, starting_price: 6_831_000,
    payment_plans: [plan(10, 10, 10, 4_781_700)] }),
  // A developer product name nobody knows.
  unit({ project_name: "Jiwar Residence", developer: "Concrete", unit_type: "Zeta Home", bedrooms_text: "3", area_sqm: 170, starting_price: 9_490_500, payment_plans: [plan(10, 10, 10)] }),
]);
assertEquals(jiwar.stored, 3);
const ivilla = rowOf(jiwar.message_id, 0);
assertEquals([ivilla.unit_type, ivilla.unit_type_raw, ivilla.starting_price], ["Duplex", "I-Villa", 12_487_200]);
assertEquals((ivilla.payment_plans as Row[]).map((p) => [p.down_payment_pct, p.years, p.discount_pct, p.price]), [[10, 10, 10, 11_238_480], [15, 8, 30, 8_741_040]]);
assertEquals([ivilla.down_payment_text, ivilla.installments_text], ["10%", "10 years"], "the two old fields follow the longest plan, never a mix");
const wrongPlan = rowOf(jiwar.message_id, 1);
assertEquals(((wrongPlan.original as Row).plan_errors), ["plan_math"]);
assertEquals(wrongPlan.payment_plans, [], "the plan that does not add up is not saved");
const zeta = rowOf(jiwar.message_id, 2);
assertEquals([zeta.unit_type, zeta.unit_type_raw], ["Zeta Home", "Zeta Home"]);

// ---------- 3) Mountain View keeps its product names; Millennial is an apartment ----------
const mv = await message("g-mv@g.us", [
  unit({ project_name: "Mountain View iCity New Cairo", developer: "Mountain View", unit_type: "I-Villa Garden", bedrooms_text: "3", area_sqm: 240, starting_price: 30_000_000 }),
  unit({ project_name: "Mountain View iCity New Cairo", developer: "Mountain View", unit_type: "Millennial", bedrooms_text: "2", area_sqm: 120, starting_price: 12_000_000 }),
]);
assertEquals([rowOf(mv.message_id, 0).unit_type, rowOf(mv.message_id, 1).unit_type], ["I-Villa Garden", "Apartment"]);

// ---------- 4) The review list: who waits and why ----------
const listed = await admin({ action: "list", status: "pending" });
assertEquals(listed.status, 200);
const doubts = (row: Row) => (listed.body.doubts[String(row.id)] ?? []) as string[];
assert(doubts(d5row).includes("price_suspect"), "73% above the old price: a person looks (rule of 3 Dec)");
assert(!doubts(d5row).includes("price_per_meter") && !doubts(d5row).includes("plan_error") && !doubts(d5row).includes("unknown_type"));
assertEquals(doubts(rowOf(marakez.message_id, 1)).filter((d) => d === "price_per_meter"), ["price_per_meter"]);
assertEquals(doubts(noPlan), [], "no plan in the message is not a reason to wait: ready by itself");
assertEquals(doubts(ivilla), [], "two plans that add up: ready by itself");
assertEquals(doubts(wrongPlan), ["plan_error"]);
assertEquals(doubts(zeta), ["unknown_type"]);
assert(Object.values(listed.body.doubts as Record<string, string[]>).every((list) => !list.includes("missing_payment")));

// ---------- 5) The admin names the unknown type once; the next unit with that name follows ----------
assertEquals((await admin({ action: "save", id: zeta.id, values: { unit_type: "Duplex" } })).status, 200);
assertEquals(db.tables.wa_unit_type_aliases.length, 1);
const again = await message("g-con@g.us", [unit({ project_name: "Jiwar Residence", developer: "Concrete", unit_type: "Zeta Home", bedrooms_text: "4", area_sqm: 190, starting_price: 11_000_000 })]);
assertEquals([rowOf(again.message_id).unit_type, rowOf(again.message_id).unit_type_raw], ["Duplex", "Zeta Home"]);
const relisted = await admin({ action: "list", status: "pending" });
assert(!((relisted.body.doubts[String(zeta.id)] ?? []) as string[]).includes("unknown_type"));

// ---------- 6) Approving the Marakez unit: the old unit is updated, the other old price leaves the site ----------
const approved = await admin({ action: "approve", id: d5row.id, values: {}, replace_unit_id: "u-d5-old" });
assertEquals([approved.status, approved.body.action, approved.body.unit_id], [200, "update", "u-d5-old"]);
assertEquals([site("u-d5-old").area_sqm, site("u-d5-old").starting_price, site("u-d5-old").unit_type, site("u-d5-old").bedrooms_text, site("u-d5-old").unit_type_raw],
  [126, 14_216_000, "Apartment", "2", "Typical APT"]);
assertEquals((site("u-d5-old").payment_plans as Row[]).length, 1);
assertEquals(approved.body.hidden_units, ["u-d5-stale"]);
assertEquals(site("u-d5-stale").availability_status, "not_confirmed", "old price: off the site, not deleted, not sold");
assertEquals(site("u-d5-core").availability_status, "available", "core & shell is never hidden by a finished price");
assertEquals(site("u-d5-3a").availability_status, "available");
assertEquals(db.tables.admin_change_requests.length, 2, "the update and the hidden unit are both logged");

// ---------- 7) A unit with no plan goes up by itself, and takes no plan from its project or its old self ----------
const ready = await admin({ action: "approve_ready", ids: [noPlan.id] });
assertEquals([ready.body.approved, ready.body.skipped], [1, []]);
assertEquals([site("u-d5-3a").starting_price, site("u-d5-3a").down_payment_text, site("u-d5-3a").installments_text, site("u-d5-3a").payment_plans], [21_400_000, null, null, []]);

// ---------- 8) A unit whose plan failed never goes up by itself ----------
const blocked = await admin({ action: "approve_ready", ids: [wrongPlan.id, rowOf(marakez.message_id, 1).id] });
assertEquals(blocked.body.approved, 0);
assertEquals((blocked.body.skipped as Row[]).map((row) => row.reason).sort(), ["plan_error", "price_per_meter"]);

// ---------- 9) A new project unit: created with all its plans ----------
const create = await admin({ action: "approve_ready", ids: [ivilla.id] });
assertEquals(create.body.approved, 1);
const newUnit = db.tables.units.find((row) => row.project_id === "p-jiwar")!;
assertEquals([newUnit.unit_type, newUnit.unit_type_raw, newUnit.starting_price, (newUnit.payment_plans as Row[]).length, newUnit.down_payment_text, newUnit.installments_text],
  ["Duplex", "I-Villa", 12_487_200, 2, "10%", "10 years"]);

// ---------- 10) A bare "Villa": a standalone villa from 250 m2; smaller, one decision per project ----------
const mm = (o: Row) => unit({ developer: "Madinet Masr", bedrooms_text: "3", delivery_text: "2029", finishing: "Fully Finished", payment_plans: [plan(5, 8)], ...o });
const villas = await message("g-mm@g.us", [
  mm({ project_name: "Sarai", unit_type: "Villa", area_sqm: 176, starting_price: 25_000_000 }),      // an S-Villa read as "Villa"
  mm({ project_name: "Taj City", unit_type: "Villa", area_sqm: 392, starting_price: 53_000_000 }),   // Kinda: a real standalone
  mm({ project_name: "Sarai", unit_type: "S Villa B", area_sqm: 175, starting_price: 25_100_000, bedrooms_text: "4" }),
]);
assertEquals(villas.stored, 3);
const [smallVilla, bigVilla, sVilla] = [0, 1, 2].map((n) => rowOf(villas.message_id, n));
assertEquals([smallVilla.unit_type, smallVilla.unit_type_raw], ["Villa", "Villa"], "175 m2: the word alone does not say which product");
assertEquals([bigVilla.unit_type, bigVilla.unit_type_raw], ["Standalone Villa", "Villa"]);
assertEquals([sVilla.unit_type, sVilla.unit_type_raw], ["S Villa B", "S Villa B"], "Madinet Masr's S-Villa keeps its name");
const villaList = await admin({ action: "list", status: "pending" });
const villaDoubts = (row: Row) => (villaList.body.doubts[String(row.id)] ?? []) as string[];
assert(villaDoubts(smallVilla).includes("unknown_type") && !villaDoubts(bigVilla).includes("unknown_type") && !villaDoubts(sVilla).includes("unknown_type"));
assertEquals(villaList.body.price_checks[String(smallVilla.id)].type_suggestion, "Townhouse", "priced and sized like Sarai's S-Villas: Ahmed's price method");
// The admin answers once. It is remembered for Sarai only.
assertEquals((await admin({ action: "save", id: smallVilla.id, values: { unit_type: "Townhouse" } })).status, 200);
const remembered = (db.tables.wa_unit_type_aliases as Row[]).find((row) => row.alias === "Villa")!;
assertEquals([remembered.unit_type, String(remembered.alias_key).includes("p-sarai")], ["Townhouse", true]);
const villasAgain = await message("g-mm@g.us", [
  mm({ project_name: "Sarai", unit_type: "Villa", area_sqm: 190, starting_price: 27_000_000 }),
  mm({ project_name: "Taj City", unit_type: "Villa", area_sqm: 190, starting_price: 27_000_000 }),
]);
assertEquals([rowOf(villasAgain.message_id, 0).unit_type, rowOf(villasAgain.message_id, 1).unit_type], ["Townhouse", "Villa"], "Sarai's answer says nothing about Taj City");
// The townhouse it became updates the old bare "Villa" of the same size on the site instead of standing beside it.
const afterChoice = await admin({ action: "list", status: "pending" });
const chosen = (afterChoice.body.items as Row[]).find((row) => row.id === smallVilla.id)!;
assertEquals([chosen.unit_type, chosen.match_unit_id], ["Townhouse", "u-sarai-old"]);
assert(!((afterChoice.body.doubts[String(smallVilla.id)] ?? []) as string[]).includes("unknown_type"));

// ---------- 11) G-Villa keeps its name in one spelling (the site's own G-Villa pages go by it) ----------
const gvilla = await message("g-r8@g.us", [unit({ project_name: "Gardens R8", developer: "Modon Developments", unit_type: "G.Villa", bedrooms_text: "3", area_sqm: 190, starting_price: 12_000_000, delivery_text: "2029", payment_plans: [plan(10, 8)] })]);
assertEquals([rowOf(gvilla.message_id).unit_type, rowOf(gvilla.message_id).unit_type_raw], ["G-Villa", "G.Villa"]);
const gList = await admin({ action: "list", status: "pending" });
assert(!((gList.body.doubts[String(rowOf(gvilla.message_id).id)] ?? []) as string[]).includes("unknown_type"));
const gApproved = await admin({ action: "approve", id: rowOf(gvilla.message_id).id, values: {}, replace_unit_id: "" });
assertEquals(gApproved.status, 200);
const gUnit = db.tables.units.find((row) => row.project_id === "p-r8")!;
assertEquals([gUnit.unit_type, gUnit.unit_type_raw], ["G-Villa", "G.Villa"]);

// ---------- 12) «الـ API والأتمتة»: the state for the status bar; cap and reading mode saved, wrong values refused ----------
const state = await admin({ action: "automation_state" });
assertEquals([state.status, state.body.read_images, state.body.read_sheets, state.body.daily_cap, state.body.reader_mode], [200, true, true, 3.5, "two_step"]);
const capped = await admin({ action: "auto_approve_save", daily_cap: 2.25, reader_mode: "strong" });
assertEquals([capped.body.daily_cap, capped.body.reader_mode], [2.25, "strong"]);
assertEquals((await admin({ action: "auto_approve_save", daily_cap: 500 })).status, 400);
assertEquals((await admin({ action: "auto_approve_save", reader_mode: "fast" })).status, 400);
const imagesOff = await admin({ action: "auto_approve_save", read_images: false });
assertEquals([imagesOff.body.read_images, imagesOff.body.read_sheets], [false, true]);

// ---------- A model's "launch" is not enough to skip the price checks (16 Dec 2026) ----------
const wrongPrice = () => [unit({ project_name: "DISTRICT 5", developer: "Marakez", unit_type: "Loft", bedrooms_text: "2", area_sqm: 131, starting_price: 4_200_000, finishing: "Fully Finished", payment_plans: [plan(5, 8)] })];
const launchCase = async (log: Row) => {
  const sent = await message("g-mar@g.us", wrongPrice());
  Object.assign((db.tables.wa_message_log as Row[]).find((row) => row.message_id === sent.message_id)!, log);
  const list = await admin({ action: "list", status: "pending" });
  const found = ((list.body.doubts[String(rowOf(sent.message_id).id)] ?? []) as string[]).includes("price_per_meter");
  db.tables.wa_unit_inbox = inbox().filter((row) => row.message_id !== sent.message_id);
  return found;
};
const launchUpdate = { updates: [{ project_name: "DISTRICT 5", update_type: "launch" }] };
assertEquals(await launchCase({ body: "Available units" }), true);
assertEquals(await launchCase({ body: "Available units", ai_updates: { ...launchUpdate, by: "claude-haiku-4-5" } }), true, "the model alone said launch: still checked");
assertEquals(await launchCase({ body: "Available units", ai_updates: launchUpdate }), false, "ChatGPT's launches, checked by hand, as before");
assertEquals(await launchCase({ body: "New launch today" }), false, "the message itself says launch, as before");

// ---------- The same listing sent twice settles by itself when nothing contradicts (16 Dec 2026) ----------
const twice = async (first: Row, second: Row, hours: [number, number] = [5, 2], o: Row = {}) => {
  const base = { project_name: "Taj City", developer: "Madinet Masr", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 171, ...o };
  const a = await message("g-mm@g.us", [unit({ ...base, ...first })], hours[0]);
  const b = await message("g-mm@g.us", [unit({ ...base, ...second })], hours[1]);
  const list = await admin({ action: "list", status: "pending" });
  const old = rowOf(a.message_id), kept = rowOf(b.message_id);
  const answer = { id: String(kept.id), old: old.status, note: old.note === `duplicate_of:${kept.id}`, kept: { ...kept }, doubt: ((list.body.doubts[String(kept.id)] ?? []) as string[]).includes("duplicate") };
  db.tables.wa_unit_inbox = inbox().filter((row) => ![a.message_id, b.message_id].includes(String(row.message_id)));
  return answer;
};
const full = { starting_price: 9_000_000, delivery_text: "3 years", finishing: "Core & Shell", payment_plans: [plan(5, 10), plan(10, 8, 10)] };
const hour = new Date(now).getUTCHours() + 2; // both messages on one Cairo day, whatever the hour the test runs at
const sameDay: [number, number] = hour >= 2 && hour < 24 ? [0.5, 0.1] : [30, 29.5];
// The newest says only the price: it takes the rest from the older one, and the older one leaves.
const merged = await twice(full, { starting_price: 9_000_000 }, sameDay);
assertEquals([merged.old, merged.note, merged.doubt, merged.kept.delivery_text, merged.kept.finishing, (merged.kept.payment_plans as Row[]).length, merged.kept.installments_text],
  ["expired", true, false, "3 years", "Core & Shell", 2, "10 years"]);
assertEquals(Object.keys((merged.kept.original as Row).merged_from as Row).sort(), ["delivery_text", "finishing", "payment_plans"], "what came from the older message is recorded");
// A newer price up to 10% away on another day replaces the old one; nothing of the old plan is taken with another price.
const raised = await twice(full, { ...full, starting_price: 9_500_000, payment_plans: [plan(5, 9), plan(10, 7)] }, [24 * 9, 2]);
assertEquals([raised.old, raised.doubt, raised.kept.starting_price, raised.kept.installments_text], ["expired", false, 9_500_000, "9 years"]);
// Every contradiction stays with the admin, both rows waiting.
const soon = await twice({ ...full, delivery_text: "Ready in 2029" }, { ...full, delivery_text: "2029" }, [60, 2]);
assertEquals(soon.old, "expired", "a date is not a ready unit");
for (const [why, first, second, hours] of [
  ["price 11% away", full, { ...full, starting_price: 10_000_000 }, [60, 2]],
  ["another price the same day", full, { ...full, starting_price: 9_200_000 }, sameDay],
  ["finishing differs", full, { ...full, starting_price: 9_100_000, finishing: "Fully Finished" }, [60, 2]],
  ["ready now or in 3 years", full, { ...full, starting_price: 9_100_000, delivery_text: "Ready to move" }, [60, 2]],
  ["2 or 4 years", { ...full, delivery_text: "2 years" }, { ...full, starting_price: 9_100_000, delivery_text: "4 years" }, [60, 2]],
  ["the newest drops a fuller plan list", full, { ...full, payment_plans: [plan(0, 12)] }, [60, 2]],
  ["two different plan lists within a week", full, { ...full, payment_plans: [plan(0, 12), plan(20, 6), plan(5, 9)] }, [60, 2]],
  ["finishing is not taken from another price", full, { ...full, starting_price: 9_500_000, finishing: "" }, [24 * 3, 2]],
  ["a plan over 7 days old is not brought back", full, { starting_price: 9_000_000, delivery_text: "3 years", finishing: "Core & Shell" }, [24 * 9, 2]],
] as [string, Row, Row, [number, number]][]) {
  const left = await twice(first, second, hours);
  assertEquals([left.old, left.doubt], ["pending", true], why);
}

// The rule alone: rows checked against their reading, and the dates it needs.
const { settleDuplicates } = await import("../../server/wa-inbox/duplicates.ts");
const pair = (a: Row, b: Row) => [{ id: 1, message_id: "a", sent: now - 60 * 3_600_000, starting_price: 9_000_000, delivery_text: "3 years", payment_plans: [plan(5, 10)], ...a },
  { id: 2, message_id: "b", sent: now, starting_price: 9_000_000, delivery_text: "3 years", payment_plans: [plan(5, 10)], ...b }] as Row[];
const settle = (list: Row[]) => settleDuplicates(list, (row) => row.sent as number, (at) => new Date(at).toISOString().slice(0, 10));
assertEquals(settle(pair({}, {})), { keep: 2, close: [1], fill: {}, from: {} });
assertEquals(settle(pair({ original: { verified: {} } }, {}))?.keep, 2, "a checked row and its exact copy");
assertEquals(settle(pair({ original: { verified: {} } }, { starting_price: 9_100_000 })), null, "a checked row is not closed by a different message");
assertEquals(settle(pair({ original: { plan_errors: ["plan_math"] } }, {})), null);
assertEquals(settle(pair({ sent: undefined }, {})), null, "no date, no decision");
assertEquals(settle(pair({}, { message_id: "a", sent: now - 60 * 3_600_000, starting_price: 9_040_000 })), null, "one message, two prices: two units");
// An unstated down payment is completed by the older message, never the reverse.
assertEquals(settle(pair({}, { payment_plans: [{ ...plan(5, 10), down_payment_pct: null }] }))?.from, { payment_plans: 1 });
// Edited between the reading of the list and the write: nothing is closed.
const raceA = await message("g-mm@g.us", [unit({ project_name: "Taj City", developer: "Madinet Masr", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 173, ...full })], 60);
const raceB = await message("g-mm@g.us", [unit({ project_name: "Taj City", developer: "Madinet Masr", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 173, ...full, finishing: "" })], 2);
rowOf(raceA.message_id).updated_at = "2026-12-01T00:00:00Z";
const keptRow = rowOf(raceB.message_id);
let reads = 0;
Object.defineProperty(keptRow, "updated_at", { configurable: true, enumerable: true, get: () => `2026-12-02T00:00:00.${String(++reads).padStart(6, "0")}Z`, set: () => {} });
await admin({ action: "list", status: "pending" });
assertEquals([rowOf(raceA.message_id).status, keptRow.finishing ?? ""], ["pending", ""], "the kept row changed meanwhile: both wait");
db.tables.wa_unit_inbox = inbox().filter((row) => ![raceA.message_id, raceB.message_id].includes(String(row.message_id)));

// ---------- A message with no phase updates the card that has one; refusals are said, older messages leave (16 Dec 2026) ----------
const card = (o: Row) => ({ ...d5("u-x", {}), project_id: "p-taj", project_name: "Taj City", developer: "Madinet Masr", finishing: "Core & Shell", delivery_text: "3 years", last_updated_at: daysAgo(20), ...o });
const taj = (o: Row) => unit({ project_name: "Taj City", developer: "Madinet Masr", unit_type: "Duplex", bedrooms_text: "4", finishing: "Core & Shell", delivery_text: "3 years", payment_plans: [plan(5, 10)], ...o });
db.tables.units.push(card({ id: "u-phase", phase: "Lake Park", unit_type: "Duplex", bedrooms_text: null, area_sqm: 301, starting_price: 20_000_000 }));
const noPhase = await message("g-mm@g.us", [taj({ area_sqm: 301, starting_price: 20_000_000 })], 2);
let queue = await admin({ action: "list", status: "pending" });
assertEquals(rowOf(noPhase.message_id).match_unit_id, "u-phase");
const cards = db.tables.units.length;
const updated = await admin({ action: "approve", id: rowOf(noPhase.message_id).id, values: {}, replace_unit_id: "u-phase" });
assertEquals([updated.status, updated.body.action, db.tables.units.length], [200, "update", cards], "no second card");
assertEquals([site("u-phase").phase, site("u-phase").bedrooms_text], ["Lake Park", "4"], "the card keeps its phase and gains the bedrooms");
const why = (row: Row) => (queue.body.doubts[String(row.id)] ?? []) as string[];
// Approved today from a message of 2 hours ago: an older message leaves the queue, a newer one is not "older" than the approval.
// (The 7-day rule holds both on arrival; they are put back to waiting, as they would be after it or before the approval.)
const waits = (sent: { message_id: string }) => Object.assign(rowOf(sent.message_id), { status: "pending", note: null });
const older = await message("g-mm@g.us", [taj({ area_sqm: 301, starting_price: 20_100_000 })], 24 * 5);
waits(older);
await admin({ action: "list", status: "pending" });
assertEquals(rowOf(older.message_id).status, "expired");
assert(String(rowOf(older.message_id).note).startsWith("older_than_site_unit:"));
const newer = await message("g-mm@g.us", [taj({ area_sqm: 301, starting_price: 20_000_000 })], 1);
waits(newer);
queue = await admin({ action: "list", status: "pending" });
assertEquals([rowOf(newer.message_id).status, why(rowOf(newer.message_id)).includes("older_source")], ["pending", false]);
// A card edited by hand after the message: the admin decides, with the reason shown.
db.tables.units.push(card({ id: "u-hand", unit_type: "Duplex", bedrooms_text: "4", area_sqm: 331, starting_price: 22_000_000, last_updated_at: daysAgo(1) }));
const beforeHand = await message("g-mm@g.us", [taj({ area_sqm: 331, starting_price: 22_000_000 })], 24 * 4);
waits(beforeHand);
const otherDev = await message("g-mm@g.us", [taj({ area_sqm: 351, starting_price: 23_000_000 })], 2);
waits(otherDev);
rowOf(otherDev.message_id).developer = "Somebody Else";
queue = await admin({ action: "list", status: "pending" });
assert(why(rowOf(beforeHand.message_id)).includes("older_source"));
assert(why(rowOf(otherDev.message_id)).includes("dev_mismatch"));

// ---------- The newest message wins, whatever was approved last; an old one alone still goes (Ahmed, 17 Dec 2026) ----------
const story = async (area: number, approvedDays: number[], waitingDays: number) => {
  const id = `u-story-${area}`;
  const decided = (n: number) => new Date(now - (approvedDays.length - n) * 3_600_000).toISOString();
  db.tables.units.push(card({ id, unit_type: "Duplex", bedrooms_text: "4", area_sqm: area, starting_price: 20_000_000, last_updated_at: approvedDays.length ? decided(approvedDays.length - 1) : daysAgo(40) }));
  approvedDays.forEach((days, n) => {
    const messageId = `${id}-m${n}`;
    (db.tables.wa_message_log as Row[]).push({ id: 900_000 + area * 10 + n, message_id: messageId, status: "stored", created_at: daysAgo(days) });
    inbox().push({ ...rowOf(noPhase.message_id), id: 900_000 + area * 10 + n, message_id: messageId, dedupe_key: messageId, area_sqm: area, status: "approved", result_unit_id: id, decided_at: decided(n) });
  });
  const sent = await message("g-mm@g.us", [taj({ area_sqm: area, starting_price: 20_000_000 })], 24 * waitingDays);
  waits(sent);
  queue = await admin({ action: "list", status: "pending" });
  return sent;
};
// Approved: a message 23 days old, then (later) one 37 days old. A 29-day-old message is older than the newest: it leaves.
const between = await story(401, [23, 37], 29);
assertEquals([rowOf(between.message_id).status, String(rowOf(between.message_id).note).startsWith("older_than_site_unit:")], ["expired", true]);
// Nothing newer about the unit: the old message is the newest there is, and it is approved normally.
const alone = await story(411, [37], 29);
assertEquals([rowOf(alone.message_id).status, why(rowOf(alone.message_id)).filter((reason) => ["older_source", "source_conflict"].includes(reason))], ["pending", []]);
const went = await admin({ action: "approve", id: rowOf(alone.message_id).id, values: {}, replace_unit_id: "u-story-411" });
assertEquals([went.status, went.body.action], [200, "update"]);
// A newer message about a near area that once replaced the card is about another unit: it hides nothing.
const near = await story(421, [37], 29);
inbox().push({ ...rowOf(near.message_id), id: 999_001, message_id: "u-story-421-m0", dedupe_key: "near", area_sqm: 425, status: "approved", result_unit_id: "u-story-421", decided_at: daysAgo(30) });
(db.tables.wa_message_log as Row[]).find((row) => row.message_id === "u-story-421-m0")!.created_at = daysAgo(37);
await admin({ action: "list", status: "pending" });
assertEquals(rowOf(near.message_id).status, "pending");

console.log("WhatsApp rules of 13 Dec 2026, reader path end to end (test data only): all checks passed");
Deno.exit(0);
