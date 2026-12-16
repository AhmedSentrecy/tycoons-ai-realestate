// Project updates must keep arriving after the 1,000th message (5 to 16 Dec 2026: 473 read messages waited unseen,
// because one request never answers with more than 1,000 rows). TEST DATA ONLY, no network, no Supabase, no AI.
// Run: deno run --no-lock --no-config --allow-net=127.0.0.1 --allow-env --import-map=scripts/wa-import-readings/import_map.json scripts/wa-import-readings/test-updates-paging.ts
import { strictEqual as assertEquals } from "node:assert/strict";

const PORT = 8768;
Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
const TOKEN = "o".repeat(40);
const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(TOKEN)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const DAY = 86_400_000, START = Date.parse("2026-11-01T10:00:00Z");
// 2,300 read messages. The first 1,100 were copied before (2 updates each = 2,200 rows), 1,200 still wait.
const MESSAGES = 2300, COPIED = 1100;
// Ids cross 9,999 -> 10,000, where sorting ids as text would go wrong.
const logId = (n: number) => 8500 + n;
const at = (n: number) => new Date(START + n * 60_000).toISOString();
// Every name is its own project, so each update is the newest of its name, except the last message (see below).
const update = (name: string, type: string) => ({ project_name: name, developer: "Test Dev", update_type: type, details: "d", headline_ar: "h" });
const logs = Array.from({ length: MESSAGES }, (_, n) => ({
  id: logId(n), created_at: at(n), group_name: "Test group", status: "stored",
  ai_updates: { updates: [update(`Project ${n}`, "offer"), update(`Project ${n}`, "payment_plan")] },
}));
// The last message, days later, repeats the first copied name and the first waiting name: both older offers are replaced.
logs.push({
  id: logId(MESSAGES), created_at: new Date(START + 10 * DAY).toISOString(), group_name: "Test group", status: "project_update",
  ai_updates: { updates: [update("Project 0", "offer"), update(`Project ${COPIED}`, "offer")] },
});
let nextId = 1;
const copied = logs.slice(0, COPIED).flatMap((log) => log.ai_updates.updates.map((item) => ({
  id: nextId++, message_log_id: log.id, message_date: log.created_at, project_id: null, status: "pending", ...item,
})));

const fake = {
  nextId: 100_000, unique: {}, defaults: { wa_project_updates: { status: "pending" } },
  tables: {
    media_admin_sessions: [{ token_hash: hash, user_id: "user-owner", expires_at: new Date(Date.now() + DAY).toISOString() }],
    admin_users: [{ id: "user-owner", role: "owner", display_name: "owner", active: true }],
    media_admin_settings: [], developers: [], projects: [], wa_project_aliases: [], wa_ignored_names: [],
    wa_message_log: logs as Record<string, unknown>[], wa_project_updates: copied as Record<string, unknown>[],
  },
};
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = fake;
// deno-lint-ignore no-explicit-any
const realServe = Deno.serve as any;
// deno-lint-ignore no-explicit-any
let handler: any;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (fn: any) => { handler = fn; };
await import("../../server/wa-inbox/index.ts");
const server = realServe({ hostname: "127.0.0.1", port: PORT, onListen() {} }, handler);
const open = async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}`, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-token": TOKEN }, body: JSON.stringify({ action: "updates_list" }) });
  const data = await res.json();
  assertEquals(res.status, 200, JSON.stringify(data).slice(0, 200));
  return data.imported as { added: number; superseded: number };
};
const rows = () => fake.tables.wa_project_updates;

// A long queue goes in over several runs of at most 300 messages, newest first.
const WAITING = MESSAGES - COPIED + 1;
const copiedMessages = () => new Set(rows().map((row) => row.message_log_id));
let runs = 0, added = 0, superseded = 0;
while (copiedMessages().size < MESSAGES + 1) {
  const had = copiedMessages().size;
  const result = await open();
  runs++;
  added += result.added;
  superseded += result.superseded;
  assertEquals(copiedMessages().size - had <= 300, true, "one run stays small");
  assertEquals(result.added > 0, true, "every run copies waiting messages, also after the 1,000th");
  if (runs === 1) assertEquals(copiedMessages().has(logId(MESSAGES)), true, "the newest message goes in first");
}
assertEquals(runs, Math.ceil(WAITING / 300));
assertEquals(added, (MESSAGES - COPIED) * 2 + 2);
assertEquals(superseded, 2, "only the two repeated offers are replaced");
const statusOf = (message: number, type: string) => rows().find((row) => row.message_log_id === logId(message) && row.update_type === type)?.status;
assertEquals(statusOf(0, "offer"), "superseded");
assertEquals(statusOf(COPIED, "offer"), "superseded", "an older message copied in a later run does not replace the newer one");
assertEquals(statusOf(0, "payment_plan"), "pending");
assertEquals(statusOf(MESSAGES, "offer"), "pending");
assertEquals(rows().filter((row) => row.status === "applied").length, 0, "nothing reaches the site by itself");
console.log(`ok: ${added} updates of ${WAITING} waiting messages copied in ${runs} runs, ${superseded} older ones replaced, 0 applied`);

const again = await open();
assertEquals(again.added, 0, "one more run adds nothing");
assertEquals(again.superseded, 0);
assertEquals(rows().length, MESSAGES * 2 + 2, "no update is stored twice");
console.log("ok: one more run adds nothing");
await server.shutdown();
Deno.exit(0);
