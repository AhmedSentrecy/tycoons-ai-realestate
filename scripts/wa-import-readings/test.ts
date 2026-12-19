// End-to-end test of wa-inbox action "import_readings" (MCP tool whatsapp_units_import_readings), TEST DATA ONLY.
// Runs the real server/wa-inbox/index.ts in Deno with npm:@supabase/supabase-js@2 replaced by an in-memory fake
// (scripts/wa-import-readings/fake-supabase.ts). No network, no Supabase, no AI, no real WhatsApp data.
// Run: deno run --allow-net=127.0.0.1 --allow-env --import-map=scripts/wa-import-readings/import_map.json scripts/wa-import-readings/test.ts
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert/strict";

const PORT = 8765;
Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
const sha = async (v: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const TOKENS = { owner: "o".repeat(40), editor: "e".repeat(40), proposer: "p".repeat(40) };
const future = new Date(Date.now() + 86_400_000).toISOString();
const now = Date.now();
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

// ---------- test data: ONE project (Sarai, two phases) + one other project for the multi-project message ----------
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 1000,
  unique: { wa_unit_inbox: "dedupe_key" },
  defaults: { wa_unit_inbox: { status: "pending" } },
  tables: {
    media_admin_sessions: await Promise.all(Object.entries(TOKENS).map(async ([role, token]) => ({ token_hash: await sha(token), user_id: `user-${role}`, expires_at: future }))),
    admin_users: Object.keys(TOKENS).map((role) => ({ id: `user-${role}`, role, display_name: role, active: true })),
    media_admin_settings: [{ key: "wa_inbox_key", value: "test-intake-key-only-in-this-fixture" }],
    developers: [{ name: "Madinet Masr", aliases: ["MNHD"] }],
    projects: [
      { id: "p-sarai", name: "Sarai", developer: "Madinet Masr", location: "Mostakbal City", area_group: "Mostakbal City", slug: "sarai", merged_into: null },
      { id: "p-taj", name: "Taj City", developer: "Madinet Masr", location: "New Cairo", area_group: "New Cairo", slug: "taj-city", merged_into: null },
    ],
    project_phases: [
      { project_id: "p-sarai", name: "ESSE Residences", aliases: ["ESSE"] },
      { project_id: "p-sarai", name: "Elm Tree Park", aliases: [] },
    ],
    units: [
      // Site unit updated long ago (older than the readings).
      { id: "u-esse-2br", project_id: "p-sarai", phase: "ESSE Residences", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120, starting_price: 9_000_000, availability_status: "available", last_updated_at: daysAgo(40) },
      // Site unit updated AFTER message 11 (a newer source): message 11 must not replace it.
      { id: "u-taj-3br", project_id: "p-taj", phase: "East", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 160, starting_price: 15_000_000, availability_status: "available", last_updated_at: daysAgo(1) },
    ],
    wa_groups: [{ group_id: "g1@g.us", name: "Madinet Masr ?? Tai Tycoons", track: true, developer: "Madinet Masr", messages: 10 }],
    wa_project_aliases: [], wa_ignored_names: [], wa_project_drafts: [], wa_project_updates: [],
    wa_unit_inbox: [],
    wa_message_log: [] as Record<string, unknown>[],
  },
};
const { fakeDb } = await import("./fake-supabase.ts");
const db = fakeDb();
// Matching synthetic transcripts for the transport tests. Independent mismatches are tested separately.
const log = (id: number, extra: Record<string, unknown>) => {
  const raw = extra.ai_units as { units: Record<string, unknown>[]; verification?: unknown };
  if (raw?.units) raw.verification = ["first", "second"].map(reader => ({
    log_id: id, reader, route: "text", parts: [{ name: "body", rows: raw.units.length }],
    offers: raw.units.map((row, n) => ({ ...row, part: "body", row: n + 1, plan_id: "base", mode: "installment", months: 96, later: "" })),
  }));
  db.tables.wa_message_log.push({ id, group_id: "g1@g.us", group_name: "Madinet Masr ?? Tai Tycoons", sender: "Test", kind: "text", ...extra });
};
const unit = (o: Record<string, unknown>) => ({
  project_match: "Existing", developer: "Madinet Masr", location: "", area_group: "Mostakbal City", down_payment_text: "5%", installments_text: "8 years",
  delivery_text: "2029", finishing: "Fully Finished", description: "Test unit description for the fixture only, not real data.", internal_notes: "", availability_status: "available", ...o,
});
// Message 11 (3 days ago): two projects, two phases of Sarai, the cheapest option per key already chosen by the reader
// (internal_notes keeps the other option), one sold unit, one unit without availability.
log(11, { message_id: "fx.wamid.11", status: "chatgpt_read", created_at: daysAgo(3), ai_units: { units: [
  unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120, starting_price: 9_200_000, internal_notes: "other option 130 m2 at 9.9M" }),
  unit({ project_name: "Sarai", phase: "Elm Tree Park", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 150, starting_price: 12_000_000 }),
  unit({ project_name: "Taj City", phase: "East", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 160, starting_price: 14_000_000, area_group: "New Cairo" }),
  unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Townhouse", bedrooms_text: "3", area_sqm: 220, starting_price: 20_000_000, availability_status: "sold" }),
  unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Duplex", bedrooms_text: "4", area_sqm: 250, starting_price: 22_000_000, availability_status: "" }),
] } });
// Message 12: no message_id (dedupe impossible) -> refused.  Message 13: not read yet (paused) -> refused.
log(12, { message_id: null, status: "chatgpt_read", created_at: daysAgo(2), ai_units: { units: [unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Studio", bedrooms_text: "Studio", area_sqm: 60, starting_price: 4_000_000 })] } });
log(13, { message_id: "fx.wamid.13", status: "paused", created_at: daysAgo(2), body: "x" });
// Message 14 (10 days ago, OLDER): the same Sarai ESSE 2BR 120 m2 key -> must not push out message 11's newer reading.
log(14, { message_id: "fx.wamid.14", status: "chatgpt_read", created_at: daysAgo(10), ai_units: { units: [
  unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120, starting_price: 8_800_000 }),
] } });
// Message 15: four Sarai units; the database fails on the 3rd insert (partial import, then a retry).
log(15, { message_id: "fx.wamid.15", status: "chatgpt_read", created_at: daysAgo(1), ai_units: { units: [1, 2, 3, 4].map((n) =>
  unit({ project_name: "Sarai", phase: "Elm Tree Park", unit_type: "Apartment", bedrooms_text: String(n), area_sqm: 80 + n * 20, starting_price: 6_000_000 + n * 1_000_000 })) } });

// ---------- run the real function ----------
const serve = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (handler: (req: Request) => Response | Promise<Response>) => serve({ port: PORT, hostname: "127.0.0.1", onListen() {} }, handler);
await import("../../server/wa-inbox/index.ts");
const call = async (token: string, body: Record<string, unknown>) => {
  const res = await fetch(`http://127.0.0.1:${PORT}/`, { method: "POST", headers: { "content-type": "application/json", "x-admin-token": token }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const inbox = () => db.tables.wa_unit_inbox as Record<string, unknown>[];
const snapshot = (label: string) => {
  const rows = inbox();
  const by = (s: string) => rows.filter((r) => r.status === s).length;
  console.log(`${label}: queue rows=${rows.length} (pending=${by("pending")}, held=${by("held")}, expired=${by("expired")}) � site units=${db.tables.units.length} � messages: ${db.tables.wa_message_log.map((m) => `${m.id}:${m.status}`).join(" ")}`);
};
const siteBefore = JSON.stringify(db.tables.units);
snapshot("BEFORE");

// 1) Permissions: no token / proposer refused; editor allowed.
assertEquals((await call("bad", { action: "import_readings", message_ids: [11] })).status, 401);
const proposer = await call(TOKENS.proposer, { action: "import_readings", message_ids: [11] });
assertEquals(proposer.status, 403);
assertEquals(proposer.body.error, "proposer_read_only");
assertEquals((await call(TOKENS.editor, { action: "import_readings", message_ids: [] })).status, 400);

// 2) Message 11 (multi-project, two phases, sold + missing availability) by the editor.
const first = await call(TOKENS.editor, { action: "import_readings", message_ids: [11, 12, 13] });
assertEquals(first.status, 200);
console.log("CALL 1 (11,12,13):", JSON.stringify(first.body.totals), JSON.stringify(first.body.messages.map((m: Record<string, unknown>) => ({ id: m.id, result: m.result, queued_now: m.queued_now, set_aside: m.set_aside_older_than_site, review_left: m.review_left, marked_stored: m.marked_stored, skipped: (m.skipped as unknown[] | undefined)?.map((s) => (s as Record<string, unknown>).reason) }))));
const m11 = first.body.messages.find((m: Record<string, unknown>) => m.id === 11);
assertEquals(m11.result, "imported");
assertEquals(m11.sent, 3, "only the 3 available units are sent");
assertEquals(m11.skipped.map((s: Record<string, unknown>) => s.reason).sort(), ["availability_missing", "not_available"], "sold and missing availability are never queued");
assertEquals(first.body.messages.find((m: Record<string, unknown>) => m.id === 12).result, "no_message_id");
assertEquals(first.body.messages.find((m: Record<string, unknown>) => m.id === 13).result, "not_a_reading");
const queued11 = inbox().filter((r) => r.message_id === "fx.wamid.11");
assertEquals(queued11.length, 3);
// Source and phase kept, phase spelled the site's way, project linked, price as the reader chose (the cheapest option).
const esse = queued11.find((r) => r.unit_type === "Apartment" && r.bedrooms_text === "2")!;
assertEquals([esse.project_id, esse.phase, esse.starting_price, esse.source_group, esse.sender], ["p-sarai", "ESSE Residences", 9_200_000, "Madinet Masr ?? Tai Tycoons", "Test"]);
assertEquals(queued11.find((r) => r.bedrooms_text === "3" && r.project_id === "p-sarai")!.phase, "Elm Tree Park");
// Taj City: the matched site unit was updated after message 11 -> set aside, never pending.
const taj = queued11.find((r) => r.project_id === "p-taj")!;
assertEquals(taj.status, "expired");
assert(String(taj.note).startsWith("older_than_site_unit:"));
assertEquals(m11.set_aside_older_than_site, 1);
// Message 11 has a unit with NO availability (a person must look): it is NOT marked stored, even though the rest went in.
assertEquals(m11.review_left, 1);
assertEquals(db.tables.wa_message_log.find((m) => m.id === 11)!.status, "chatgpt_read", "not marked stored while a unit is left for review");
snapshot("AFTER CALL 1");

// 3) Same call again: nothing queued twice.
const again = await call(TOKENS.editor, { action: "import_readings", message_ids: [11] });
assertEquals(again.body.totals.queued_now, 0);
assertEquals(again.body.messages[0].waiting_for_review, 2, "counted from the rows as they are now");
assertEquals(again.body.messages[0].set_aside_older_than_site, 1);
assertEquals(inbox().filter((r) => r.message_id === "fx.wamid.11").length, 3, "repeat call: no duplicate rows");

// 4) Older message 14 with the same key as message 11 -> skipped, the newer reading stays.
const older = await call(TOKENS.editor, { action: "import_readings", message_ids: [14] });
assertEquals(older.body.messages[0].result, "nothing_to_import");
assertEquals(older.body.messages[0].skipped[0].reason, "newer_source_in_queue");
assertEquals(inbox().filter((r) => r.message_id === "fx.wamid.14").length, 0);

// 5) Import failure in the middle (3rd insert of message 15), then a retry: 4 rows, no duplicates.
db.failInsert = { table: "wa_unit_inbox", at: 3, count: 0 };
const failed = await call(TOKENS.editor, { action: "import_readings", message_ids: [15], project: "Sarai" });
assertEquals(failed.body.messages[0].result, "error");
assertEquals(inbox().filter((r) => r.message_id === "fx.wamid.15").length, 2, "the units before the failure stay");
assert(inbox().filter((r) => r.message_id === "fx.wamid.15").every((r) => r.status === "expired" && r.note === "import_staging"),
  "INTERRUPTED: the units saved before the failure are staged, NOT pending (no price waits unchecked)");
assertEquals(db.tables.wa_message_log.find((m) => m.id === 15)!.status, "chatgpt_read", "message not marked after a failure");
const retry = await call(TOKENS.editor, { action: "import_readings", message_ids: [15], project: "Sarai" });
assertEquals(retry.body.messages[0].result, "imported");
assertEquals(retry.body.messages[0].queued_now, 2, "only the 2 missing units are added");
assertEquals(retry.body.messages[0].rechecked_rows, 4, "resume: the 2 staged from before + the 2 new are all checked");
assertEquals(retry.body.messages[0].waiting_for_review, 4);
assert(inbox().filter((r) => r.message_id === "fx.wamid.15").every((r) => r.status === "pending"), "after the check, all 4 wait for review");
assertEquals(inbox().filter((r) => r.message_id === "fx.wamid.15").length, 4);
assertEquals(db.tables.wa_message_log.find((m) => m.id === 15)!.status, "chatgpt_read", "project filter used: message stays chatgpt_read");

// 6) 7-day rule through the same intake: a unit of a type approved in the last 7 days that is not cheaper is held.
inbox().push({ id: 1, status: "approved", project_id: "p-sarai", phase: "Elm Tree Park", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 150, starting_price: 11_000_000, decided_at: daysAgo(2), result_unit_id: null });
log(16, { message_id: "fx.wamid.16", status: "chatgpt_read", created_at: new Date(now).toISOString(), ai_units: { units: [unit({ project_name: "Sarai", phase: "Elm Tree Park", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 151, starting_price: 12_500_000 })] } });
const held = await call(TOKENS.owner, { action: "import_readings", message_ids: [16] });
assertEquals(held.body.messages[0].held_7_days, 1);
assertEquals(inbox().find((r) => r.message_id === "fx.wamid.16")!.status, "held");
assertEquals(db.tables.wa_message_log.find((m) => m.id === 16)!.status, "stored", "held is a final, explicit outcome: message complete");

// 7) PHASE in the key: same project, two phases, every other value equal, in ONE message -> two separate rows.
const twin = { project_name: "Sarai", unit_type: "Apartment", bedrooms_text: "1", area_sqm: 70, starting_price: 5_000_000 };
log(17, { message_id: "fx.wamid.17", status: "chatgpt_read", created_at: new Date(now).toISOString(), ai_units: { units: [unit({ ...twin, phase: "ESSE" }), unit({ ...twin, phase: "Elm Tree Park" })] } });
const phases = await call(TOKENS.editor, { action: "import_readings", message_ids: [17] });
const rows17 = inbox().filter((r) => r.message_id === "fx.wamid.17");
assertEquals(rows17.length, 2, "two phases are two rows");
assertEquals(rows17.map((r) => r.phase).sort(), ["ESSE Residences", "Elm Tree Park"]);
assertEquals(new Set(rows17.map((r) => r.dedupe_key)).size, 2);
assertEquals(phases.body.messages[0].marked_stored, true);
const phasesAgain = await call(TOKENS.editor, { action: "import_readings", message_ids: [17] });
assertEquals(phasesAgain.body.messages[0].waiting_for_review, 2);
assertEquals(phasesAgain.body.messages[0].queued_now, 0);
assertEquals(inbox().filter((r) => r.message_id === "fx.wamid.17").length, 2, "repeat: still two rows");

// 8) Compatibility with a row saved earlier under the OLD key (no phase) for message 18.
const oldKey = await sha(["fx.wamid.18", "sarai", "apartment", "1", 75, 5_100_000].join("|"));
inbox().push({ ...unit({}), id: 2, status: "pending", message_id: "fx.wamid.18", project_id: "p-sarai", project_name: "Sarai", phase: "ESSE Residences", unit_type: "Apartment", bedrooms_text: "1", area_sqm: 75, starting_price: 5_100_000, dedupe_key: oldKey, original: { phase: "ESSE" } });
const twin18 = { project_name: "Sarai", unit_type: "Apartment", bedrooms_text: "1", area_sqm: 75, starting_price: 5_100_000 };
log(18, { message_id: "fx.wamid.18", status: "chatgpt_read", created_at: new Date(now).toISOString(), ai_units: { units: [unit({ ...twin18, phase: "ESSE" }), unit({ ...twin18, phase: "Elm Tree Park" })] } });
const compat = await call(TOKENS.editor, { action: "import_readings", message_ids: [18] });
assertEquals(compat.body.messages[0].units.filter((u: Record<string, unknown>) => u.reason === "duplicate").length, 1, "the ESSE unit is the row saved under the old key");
assertEquals(compat.body.messages[0].queued_now, 1, "the Elm Tree Park unit gets its own row");
assertEquals(inbox().filter((r) => r.message_id === "fx.wamid.18").length, 2);
// No phase: keep the legacy key but never infer a replacement from area and type.
log(23, { message_id: "fx.wamid.23", status: "chatgpt_read", created_at: daysAgo(4), ai_units: { units: [
  unit({ project_name: "Taj City", phase: "", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 160, starting_price: 14_000_000, area_group: "New Cairo" }),
] } });
await call(TOKENS.editor, { action: "import_readings", message_ids: [23] });
// A project found by name in another area is not linked (Azha Ras El Hekma's units landed on Azha, Ain Sokhna).
log(24, { message_id: "fx.wamid.24", status: "chatgpt_read", created_at: daysAgo(4), ai_units: { units: [
  unit({ project_name: "Taj City", phase: "East", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120, starting_price: 9_000_000, area_group: "North Coast" }),
] } });
await call(TOKENS.editor, { action: "import_readings", message_ids: [24] });
const otherArea = inbox().find(r => r.message_id === "fx.wamid.24")!;
assert(otherArea && !otherArea.project_id && otherArea.status === "pending", "not linked across areas: it waits for a person");
const tajOldKey = await sha(["fx.wamid.23", "tajcity", "apartment", "3", 160, 14_000_000].join("|"));
assert(inbox().some(r => r.dedupe_key === tajOldKey && !r.match_unit_id && r.status === "pending"));

// 9) A unit not in the queue for a non-final reason (group switched off): message NOT marked stored.
log(19, { message_id: "fx.wamid.19", status: "chatgpt_read", created_at: new Date(now).toISOString(), group_id: "g-off@g.us", ai_units: { units: [unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Penthouse", bedrooms_text: "3", area_sqm: 200, starting_price: 19_000_000 })] } });
db.tables.wa_groups.push({ group_id: "g-off@g.us", name: "Off group", track: false });
const off = await call(TOKENS.editor, { action: "import_readings", message_ids: [19] });
assertEquals(off.body.messages[0].units[0].outcome, "not_in_queue_review");
assertEquals(off.body.messages[0].units[0].reason, "group_off");
assertEquals(db.tables.wa_message_log.find((m) => m.id === 19)!.status, "chatgpt_read", "not complete: stays for a person");

// 10) The source check fails right after the insert: the unit stays staged (not pending); the message is not marked.
log(20, { message_id: "fx.wamid.20", status: "chatgpt_read", created_at: new Date(now).toISOString(), ai_units: { units: [unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120, starting_price: 9_100_000 })] } });
// Fail exactly the post-insert check (the read of the matched site units' last_updated_at).
db.failSelect = { table: "units", columns: "id,project_id,developer,phase,unit_type,unit_type_raw,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,last_updated_at,availability_status,delivery_text,finishing,payment_plans" };
const check = await call(TOKENS.editor, { action: "import_readings", message_ids: [20] });
const row20 = inbox().find((r) => r.message_id === "fx.wamid.20")!;
console.log("CALL check-failure:", JSON.stringify({ result: check.body.messages[0].result, check_failed: check.body.messages[0].check_failed, row_status: row20?.status, note: row20?.note }));
assert(row20.status === "expired" && row20.note === "import_staging", "check could not run: the unit stays staged, not pending");
assertEquals(check.body.messages[0].staged_not_checked, 1);
assertEquals(db.tables.wa_message_log.find((m) => m.id === 20)!.status, "chatgpt_read", "check failed: message not marked stored");
// Resume: the check runs now; the site unit is older than the message -> the staged unit becomes pending; message stored.
const resume20 = await call(TOKENS.editor, { action: "import_readings", message_ids: [20] });
assertEquals(row20.status, "pending");
assertEquals(resume20.body.messages[0].marked_stored, true);

// 10b) DOT'S CASE: an OLD price (message older than the site unit) imported, interrupted before the check, then resumed.
//      Plus a row left PENDING for the same message by an earlier run (e.g. the previous version): only the genuine match may be set aside.
log(21, { message_id: "fx.wamid.21", status: "chatgpt_read", created_at: daysAgo(5), ai_units: { units: [unit({ project_name: "Taj City", phase: "East", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 160, starting_price: 13_000_000, area_group: "New Cairo" })] } });
inbox().push({ id: 3, status: "pending", message_id: "fx.wamid.21", project_id: "p-taj", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120, starting_price: 9_000_000, match_unit_id: "u-taj-3br", dedupe_key: "earlier-run-row", original: { project_name: "Taj City" } });
db.failSelect = { table: "units", columns: "id,project_id,developer,phase,unit_type,unit_type_raw,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,last_updated_at,availability_status,delivery_text,finishing,payment_plans" };
const cut = await call(TOKENS.editor, { action: "import_readings", message_ids: [21] });
const rows21 = () => inbox().filter((r) => r.message_id === "fx.wamid.21");
console.log("DOT CASE after interruption:", JSON.stringify(rows21().map((r) => ({ id: r.id, status: r.status, note: r.note }))), "message:", db.tables.wa_message_log.find((m) => m.id === 21)!.status);
assert(rows21().every((r) => r.status !== "pending"), "interrupted: no row of the message waits unchecked (the earlier pending one goes back to staged)");
assertEquals(db.tables.wa_message_log.find((m) => m.id === 21)!.status, "chatgpt_read");
assertEquals(cut.body.messages[0].marked_stored, false);
const resumed = await call(TOKENS.editor, { action: "import_readings", message_ids: [21] });
console.log("DOT CASE after resume:", JSON.stringify(rows21().map((r) => ({ id: r.id, status: r.status, note: r.note }))), "message:", db.tables.wa_message_log.find((m) => m.id === 21)!.status);
assert(rows21().some(r => r.id === 3 && r.status === "pending"), "stale pointer with different rooms and area cannot expire a row");
assert(rows21().some(r => r.id !== 3 && r.status === "expired" && String(r.note).startsWith("older_than_site_unit:")));
assertEquals(resumed.body.messages[0].set_aside_older_than_site, 1);
assertEquals(resumed.body.messages[0].rechecked_rows, 2, "the earlier row was checked too");
assertEquals(db.tables.wa_message_log.find((m) => m.id === 21)!.status, "stored", "message status matches the real result: nothing left to check");

// 12) ONE-PROJECT RUN: message 22 has Sarai and Taj City. The Taj City row already waits in the admin (pending, and its
//     site unit is newer than the message, so an unfiltered run WOULD set it aside). Importing only "Sarai" must leave it
//     exactly as it was.
log(22, { message_id: "fx.wamid.22", status: "chatgpt_read", created_at: daysAgo(4), ai_units: { units: [
  unit({ project_name: "Sarai", phase: "Elm Tree Park", unit_type: "Duplex", bedrooms_text: "4", area_sqm: 240, starting_price: 21_000_000 }),
  unit({ project_name: "Taj City", phase: "East", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 160, starting_price: 13_500_000, area_group: "New Cairo" }),
] } });
inbox().push({ id: 4, status: "pending", note: null, message_id: "fx.wamid.22", project_id: "p-taj", project_name: "Taj City", phase: "East", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 160,
  starting_price: 13_500_000, match_unit_id: "u-taj-3br", dedupe_key: "taj-row-already-in-admin", original: { project_name: "Taj City" } });
const tajBefore = JSON.stringify(inbox().find((r) => r.id === 4));
const onlySarai = await call(TOKENS.editor, { action: "import_readings", message_ids: [22], project: "Sarai" });
console.log("ONE-PROJECT RUN (Sarai only): Taj City row before == after:", JSON.stringify(inbox().find((r) => r.id === 4)) === tajBefore);
assertEquals(JSON.stringify(inbox().find((r) => r.id === 4)), tajBefore, "the other project's row is exactly the same before and after");
assertEquals(onlySarai.body.messages[0].rechecked_rows, 1, "only the Sarai row was checked");
assertEquals(inbox().find((r) => r.message_id === "fx.wamid.22" && r.project_id === "p-sarai")!.status, "pending");
assertEquals(db.tables.wa_message_log.find((m) => m.id === 22)!.status, "chatgpt_read", "project filter: message not marked");
// Without a filter the normal behavior is unchanged: the Taj City row (older than its site unit) is set aside.
await call(TOKENS.editor, { action: "import_readings", message_ids: [22] });
assert(String(inbox().find((r) => r.id === 4)!.note).startsWith("older_than_site_unit:"), "no filter: whole message checked as before");

// 11) The ORIGINAL path (intake_batch from Make / the API reader) is unchanged: old key even with a phase, same answer.
const legacy = await fetch(`http://127.0.0.1:${PORT}/`, { method: "POST", headers: { "content-type": "application/json", "x-intake-key": "test-intake-key-only-in-this-fixture" },
  body: JSON.stringify({ action: "intake_batch", message_id: "fx.wamid.legacy", source_group_id: "g1@g.us", units_json: JSON.stringify({ units: [unit({ project_name: "Sarai", phase: "ESSE", unit_type: "Studio", bedrooms_text: "Studio", area_sqm: 55, starting_price: 3_900_000 })] }) }) }).then((r) => r.json());
assertEquals(legacy.stored, 1);
assert(!("dedupe_key" in legacy.results[0]), "original answer has no new field");
const legacyKey = await sha(["fx.wamid.legacy", "sarai", "studio", "studio", 55, 3_900_000].join("|"));
assert(inbox().some((r) => r.message_id === "fx.wamid.legacy" && r.dedupe_key === legacyKey), "original path: old dedupe_key (no phase)");

// 13) 110 m² is not an identity. A newer A/3 cannot expire B/2, including on replay.
const flat = { project_name: "Sarai", phase: "B", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 110, starting_price: 7_500_000 };
db.tables.units.push({ ...flat, id: "fixture-a", project_id: "p-sarai", phase: "A", bedrooms_text: "3", last_updated_at: daysAgo(1) });
const submit = (id: number) => call(TOKENS.editor, { action: "import_readings", message_ids: [id] });
const fixture = (id: number, changes = {}) => log(id, { message_id: "fixture-" + id, status: "chatgpt_read", created_at: daysAgo(2),
  ai_units: { units: [unit({ ...flat, ...changes })] } });
fixture(24);
await submit(24);
const row24 = inbox().find(r => r.message_id === "fixture-24")!;
assertEquals([row24.status, row24.match_unit_id], ["pending", null]);
row24.match_unit_id = "fixture-a";
await submit(24);
assertEquals(row24.status, "pending");
assertEquals(inbox().filter(r => r.message_id === "fixture-24").length, 1);
const approve = (id: unknown, replace_unit_id = "") => call(TOKENS.editor, { action: "approve", id, replace_unit_id });
assertEquals((await approve(row24.id, "fixture-a")).body.error, "unit_match_changed");
db.tables.units.pop();
fixture(25, { starting_price: 7_600_000 });
await submit(25);
assertEquals((await approve(row24.id)).body.error, "same_day_conflict");
row24.installments_text = "12 years";
assertEquals((await approve(row24.id)).body.error, "source_readback_mismatch");
assertEquals(row24.status, "pending");
// 13 Dec 2026 (owner's rule): a unit with no phase is no longer refused outright. In a project with phases it waits in
// review (doubt no_phase, never automatic), and the admin may approve it. Here the approval passes every check and
// stops only at the write, which this fixture does not have.
assertEquals((await approve(inbox().find(r => r.message_id === "fx.wamid.23")!.id)).body.error, "apply_failed:rpc not available in the fake");
const noPhase = await call(TOKENS.editor, { action: "list", status: "pending" });
const row23 = inbox().find(r => r.message_id === "fx.wamid.23")!;
assert((noPhase.body.doubts[String(row23.id)] as string[]).includes("no_phase"), "a phased project's unit with no phase waits for a person");
// A row with no type has no identity at all and is still refused.
const typeless = { ...row23, id: 999_001, unit_type: null, original: {}, dedupe_key: "fixture-typeless", message_id: "fixture-typeless" };
db.tables.wa_unit_inbox.push(typeless);
assertEquals((await approve(typeless.id)).body.error, "unit_type_required");
db.tables.wa_unit_inbox.pop();

fixture(26);
const wrong = db.tables.wa_message_log.find(r => r.id === 26)!;
(wrong.ai_units as { verification: { offers: Record<string, unknown>[] }[] }).verification[1].offers[0].starting_price = 1;
assertEquals((await submit(26)).body.messages[0].result, "reading_conflict");
wrong.file_name = "availability.xlsx";
assertEquals((await submit(26)).body.messages[0].result, "attachment_missing");
assert(!inbox().some(r => r.message_id === "fixture-26"));
fixture(27, { availability_status: "uncertain" });
assertEquals((await submit(27)).body.messages[0].skipped[0].reason, "availability_uncertain");

fixture(29, { area_sqm: 112, installments_text: "8 years | 5% after 6 months" });
const sheet = db.tables.wa_message_log.find(r => r.id === 29)!;
Object.assign(sheet, { kind: "sheet", file_name: "fixture.xlsx", media_url: "https://fixture.invalid/sheet" });
for (const read of (sheet.ai_units as { verification: { offers: Record<string, unknown>[] }[] }).verification) {
  Object.assign(read, { route: "sheet", opened: true });
  read.offers[0].later = "5% after 6 months";
}
await submit(29);
assertEquals(inbox().find(r => r.message_id === "fixture-29")!.installments_text, "8 years | 5% after 6 months");
const projectBefore = JSON.stringify(db.tables.projects);
const valid_until = "2099-01-01";
db.tables.wa_project_updates.push({ id: 28, project_id: "p-sarai", status: "pending", update_type: "offer",
  valid_until, down_payment_text: "1%", installments_text: "20 years" });
const promo = await call(TOKENS.editor, { action: "updates_apply", id: 28, offer: { title_ar: "Fixture", valid_until } });
assertEquals(promo.body.changed, []);
assertEquals(promo.body.offer.valid_until, valid_until);
assertEquals(JSON.stringify(db.tables.projects), projectBefore);

// Two verified installment schedules on one physical unit. Neither is the original price by inference.
function multiple(id: number, original:boolean) {
  fixture(id, { area_sqm: 130+id });
  const log = db.tables.wa_message_log.find(r=>r.id===id)!;
  const raw=log.ai_units as { units:Record<string,unknown>[]; verification:{offers:Record<string,unknown>[]}[] };
  const base={...raw.verification[0].offers[0],...(original?{original_price:10_000_000}:{}),starting_price:10_000_000};
  const shorter={...base,plan_id:"second",months:60,installments_text:"5 years | 5% after 3 months",
    later:"5% after 3 months",starting_price:9_000_000,discount_pct:10};
  raw.units=[shorter,base];
  for(const r of raw.verification) r.offers=structuredClone([base,shorter]);
  return raw;
}
multiple(30,true);
const multi=await submit(30);
assertEquals(multi.body.messages[0].marked_stored,true,JSON.stringify(multi.body.messages[0]));
const multiRows=inbox().filter(r=>r.message_id==="fixture-30");
assertEquals(multiRows.length,1);
assertEquals(multiRows[0].starting_price,10_000_000);
assertEquals((multiRows[0].payment_plans as Record<string,unknown>[]).map(p=>[p.years,p.price,p.later]),
  [[8,10_000_000,""],[5,9_000_000,"5% after 3 months"]]);
await submit(30);
assertEquals(inbox().filter(r=>r.message_id==="fixture-30").length,1);
multiple(31,false);
assertEquals((await submit(31)).body.messages[0].result,"original_price_or_scope_unverified");
multiple(32,true).units.pop();
assertEquals((await submit(32)).body.messages[0].result,"plan_mismatch");
multiple(33,true).verification[1].offers[0].original_price=11_000_000;
assertEquals((await submit(33)).body.messages[0].result,"reading_conflict");
assert(!inbox().some(r=>["fixture-31","fixture-32","fixture-33"].includes(String(r.message_id))));

// 7) No unit approved or published, no site unit changed.
assertEquals(JSON.stringify(db.tables.units), siteBefore, "site units untouched");
assertEquals(inbox().filter((r) => r.status === "approved").length, 1, "only the fixture's pre-existing approved row");
snapshot("AFTER ALL");
console.log("import_readings end-to-end (test data only): all checks passed");
Deno.exit(0);