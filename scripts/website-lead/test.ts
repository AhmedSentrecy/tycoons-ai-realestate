// Website leads reach 8X CRM with the phone's real country. TEST DATA ONLY (made-up numbers): 8X and Supabase are fakes
// on this machine, no real lead and no network. 8X's rule is copied from its live answer (a phone needs a country_code).
// Run: deno run --no-lock --no-config --allow-net=127.0.0.1 --allow-env --allow-read --import-map=scripts/website-lead/import_map.json scripts/website-lead/test.ts
import { deepStrictEqual, strictEqual as assertEquals } from "node:assert/strict";
import { crmPhone } from "../../server/website-lead/phone.ts";

// ---------- 1) the country of a number ----------
const cases: [string, string, { phone: string; country_code: string } | null][] = [
  ["Egypt", "01001234567", { phone: "01001234567", country_code: "EG" }],
  ["Egypt, Etisalat", "01112345678", { phone: "01112345678", country_code: "EG" }],
  ["UAE", "+971501234567", { phone: "501234567", country_code: "AE" }],
  ["Saudi Arabia", "+966512345678", { phone: "512345678", country_code: "SA" }],
  ["Qatar", "+97433123456", { phone: "33123456", country_code: "QA" }],
  ["Kuwait", "+96550012345", { phone: "50012345", country_code: "KW" }],
  ["Bahrain", "+97336001234", { phone: "36001234", country_code: "BH" }],
  ["Oman", "+96892123456", { phone: "92123456", country_code: "OM" }],
  ["Turkey", "+905012345678", { phone: "5012345678", country_code: "TR" }],
  ["UK", "+447400123456", { phone: "7400123456", country_code: "GB" }],
  ["Germany", "+4915123456789", { phone: "15123456789", country_code: "DE" }],
  ["US, shared +1", "+12015550123", { phone: "2015550123", country_code: "US" }],
  ["Canada, shared +1", "+15062345678", { phone: "5062345678", country_code: "CA" }],
  ["Egyptian landline", "+20234567890", { phone: "234567890", country_code: "EG" }],
  ["prefix of no country", "+999123456789", null],
  ["satellite, no country", "+881612345678", null],
  ["UAE, too short", "+97150123", null],
  ["no prefix", "501234567", null],
];
for (const [name, stored, expected] of cases) deepStrictEqual(crmPhone(stored), expected, `${name}: ${stored}`);
console.log(`ok: ${cases.length} numbers (Egypt, Gulf, Turkey, others, unknown)`);

// ---------- 2) the whole function, from the form to 8X ----------
const PORT = 8770, CRM_PORT = 8771;
Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
const ON = Deno.args[0] !== "off"; // "off" = the live state since 22 Dec 2026: nothing goes to 8X
if (ON) Deno.env.set("EIGHTX_SYNC", "on");
Deno.env.set("EIGHTX_CRM_TOKEN", "test-token");
Deno.env.set("EIGHTX_CRM_URL", `http://127.0.0.1:${CRM_PORT}/storeLead`);
// deno-lint-ignore no-explicit-any
const realServe = Deno.serve as any;
// deno-lint-ignore no-explicit-any
const sentTo8x: any[] = [];
const crm = realServe({ hostname: "127.0.0.1", port: CRM_PORT, onListen() {} }, async (req: Request) => {
  const body = await req.json();
  if (!body.phones?.[0]?.country_code) {
    return Response.json({ errors: [{ field: "phones.0", message: "Phone associative array must contain country_code key" }] }, { status: 422 });
  }
  sentTo8x.push(body);
  return Response.json({ ok: true });
});
const fake = {
  nextId: 1, unique: {},
  defaults: { website_leads: { crm_attempts: 0, crm_last_error: null, crm_sent_at: null } },
  tables: {
    website_leads: [] as Record<string, unknown>[],
    media_admin_settings: [{ key: "website_lead_retry_secret", value: "test-secret" }],
  },
};
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = fake;
// deno-lint-ignore no-explicit-any
let handler: any;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (fn: any) => { handler = fn; };
await import("../../server/website-lead/index.ts");
const server = realServe({ hostname: "127.0.0.1", port: PORT, onListen() {} }, handler);
const post = async (body: unknown) => {
  const res = await fetch(`http://127.0.0.1:${PORT}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
const lead = (phone: string) => fake.tables.website_leads.find((row) => row.phone === phone)!;

if (!ON) {
  assertEquals((await post({ name: "Test Person", phone: "01001234567", project_name: "Test Project" })).status, 200);
  assertEquals(lead("01001234567").crm_status, "sent");
  assertEquals(lead("01001234567").crm_last_error, "8x_stopped: Tycoons CRM only");
  fake.tables.website_leads.push({ id: "old", full_name: "Old Person", phone: "01001234568", crm_status: "failed", crm_attempts: 0, created_at: "2026-12-08T10:00:00Z" });
  await post({ action: "retry", secret: "test-secret" });
  assertEquals(sentTo8x.length, 0);
  console.log("ok: 8X stopped, the lead is stored and no request goes to 8X (form and retry)");
  Deno.exit(0);
}

for (const [typed, stored, country] of [
  ["0100 123 4567", "01001234567", "EG"], ["+20 111 234 5678", "01112345678", "EG"],
  ["+971 50 123 4567", "+971501234567", "AE"], ["00966512345678", "+966512345678", "SA"],
  ["+٩٧٤٣٣١٢٣٤٥٦", "+97433123456", "QA"], ["+90 501 234 56 78", "+905012345678", "TR"],
]) {
  const { status } = await post({ name: "Test Person", phone: typed, project_name: "Test Project" });
  assertEquals(status, 200, typed);
  assertEquals(lead(stored).crm_status, "sent", `${typed}: ${lead(stored).crm_last_error}`);
  assertEquals(sentTo8x.at(-1).phones[0].country_code, country, typed);
  assertEquals(sentTo8x.at(-1).phones.length, 1);
}
console.log("ok: forms from Egypt, UAE, Saudi Arabia, Qatar and Turkey reach 8X");

// A number of no known country: the visitor still goes on to WhatsApp, the lead is kept, 8X gets no guess.
const before = sentTo8x.length;
assertEquals((await post({ name: "Test Person", phone: "+999123456789" })).status, 200);
assertEquals(lead("+999123456789").crm_status, "failed");
assertEquals(lead("+999123456789").crm_last_error, "phone_country_unknown");
assertEquals(sentTo8x.length, before);
console.log("ok: a number of unknown country is kept with a clear reason and never guessed");

// The browser sends again when it heard nothing: one row for each request, and another page is another request.
const again = (page_path: string) => post({ name: "Again Person", phone: "01009998887", tracking_id: "T-AGAIN", page_path });
const kept = () => fake.tables.website_leads.filter((row) => row.phone === "01009998887").length;
assertEquals((await again("/projects/a")).status, 200);
assertEquals((await again("/projects/a")).status, 200);
assertEquals(kept(), 1);
await again("/projects/b");
assertEquals(kept(), 2);
console.log("ok: a resend is kept once, and the same code on another project is kept too");

// The stuck leads: at 8 attempts the retry skips them; set back to 0, it sends them once and only once.
fake.tables.website_leads.push({ id: "stuck", full_name: "Stuck Person", phone: "+971509876543", crm_status: "failed", crm_attempts: 8, created_at: "2026-12-08T10:00:00Z" });
await post({ action: "retry", secret: "test-secret" });
assertEquals(lead("+971509876543").crm_status, "failed", "8 attempts: not tried");
lead("+971509876543").crm_attempts = 0;
await post({ action: "retry", secret: "test-secret" });
assertEquals(lead("+971509876543").crm_status, "sent");
await post({ action: "retry", secret: "test-secret" });
assertEquals(sentTo8x.filter((body) => body.full_name === "Stuck Person").length, 1);
assertEquals((await post({ action: "retry", secret: "wrong" })).status, 403);
console.log("ok: a stuck lead is sent once after its attempts are set back");
await server.shutdown();
await crm.shutdown();
Deno.exit(0);
