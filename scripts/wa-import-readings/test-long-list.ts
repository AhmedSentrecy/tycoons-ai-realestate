// The WhatsApp units list must open with many waiting messages (15 Dec 2026: 592 messages made one request URL too
// long, so the admin showed server_error and an empty list). TEST DATA ONLY, no network, no Supabase, no AI.
// Run: deno run --allow-net=127.0.0.1 --allow-env --import-map=scripts/wa-import-readings/import_map.json scripts/wa-import-readings/test-long-list.ts
import { strictEqual as assertEquals } from "node:assert/strict";

const PORT = 8767;
Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
const TOKEN = "o".repeat(40);
const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(TOKEN)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const UNITS = 1110, MESSAGES = 592, SITE_UNITS = 1500;
const at = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
// Same shape and length as a real id: false_<group>@g.us_<32 hex>_<sender>@lid
const messageId = (n: number) => `false_120363315911032033@g.us_${n.toString(16).toUpperCase().padStart(32, "A")}_229107010000000@lid`;

(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 5000,
  unique: { wa_unit_inbox: "dedupe_key" },
  tables: {
    media_admin_sessions: [{ token_hash: hash, user_id: "user-owner", expires_at: new Date(Date.now() + 86_400_000).toISOString() }],
    admin_users: [{ id: "user-owner", role: "owner", display_name: "owner", active: true }],
    media_admin_settings: [], developers: [{ name: "Madinet Masr", aliases: [] }],
    projects: [{ id: "p-sarai", name: "Sarai", developer: "Madinet Masr", location: "Mostakbal City", area_group: "Mostakbal City", slug: "sarai", merged_into: null }],
    project_phases: [],
    // 1,500 site units of the project: more than one API answer (1000 rows), every one must be seen when matching.
    units: Array.from({ length: SITE_UNITS }, (_, n) => ({ id: `u-${String(n).padStart(5, "0")}`, project_id: "p-sarai", developer: "Madinet Masr", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 60 + n, starting_price: 5_000_000 + n, availability_status: "available", last_updated_at: at(60 * 24 * 30) })),
    wa_groups: [], wa_project_aliases: [], wa_ignored_names: [], wa_project_drafts: [], wa_project_updates: [],
    wa_message_log: Array.from({ length: MESSAGES }, (_, n) => ({ id: n + 1, message_id: messageId(n), created_at: at(n), body: "" })),
    wa_unit_inbox: Array.from({ length: UNITS }, (_, n) => ({
      id: n + 1, status: "pending", message_id: messageId(n % MESSAGES), created_at: at(n), project_id: n % 2 ? "p-sarai" : null, project_name: n % 2 ? "Sarai" : "Unknown name",
      developer: "Madinet Masr", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 60 + n, starting_price: 5_000_000 + n, original: {}, dedupe_key: `k${n}`,
    })),
  },
};
// deno-lint-ignore no-explicit-any
const realServe = Deno.serve as any;
// deno-lint-ignore no-explicit-any
let handler: any;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (fn: any) => { handler = fn; };
await import("../../server/wa-inbox/index.ts");
const server = realServe({ hostname: "127.0.0.1", port: PORT, onListen() {} }, handler);
const call = async (body: unknown) => {
  const res = await fetch(`http://127.0.0.1:${PORT}`, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-token": TOKEN }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
const { status, data } = await call({ action: "list", status: "pending" });
assertEquals(status, 200, JSON.stringify(data).slice(0, 200));
assertEquals(data.items.length, UNITS);
const linked = data.items.filter((row: { project_id: string | null }) => row.project_id);
for (const row of linked) assertEquals(row.match_unit_id, `u-${String(row.area_sqm - 60).padStart(5, "0")}`, `unit ${row.id} must match its own site unit`);
console.log(`ok: ${data.items.length} waiting units from ${MESSAGES} messages are listed`);
await server.shutdown();
Deno.exit(0);
