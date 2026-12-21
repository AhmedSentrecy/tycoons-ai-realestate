// Offline synthetic data. Run with node --import tsx scripts/test-wa-attachments.ts.
import assert from "node:assert/strict";
import { readingKey, reusableReading, REPEAT_WINDOW_MS } from "../server/wa-direct/attachments.ts";

const sheet = { groupId: "a", groupName: "Demo", kind: "sheet", body: "1.5%", fileName: "Price 1.xlsx" } as const;
const bytes = Uint8Array.of(1, 2, 3);
const key = await readingKey(sheet, "Demo projects", "light", bytes);
assert.match(key, /^[a-f0-9]{64}$/);
assert.equal(await readingKey({ ...sheet, fileName: "renamed.xlsx" }, "Demo projects", "light", bytes), key);
assert.notEqual(await readingKey({ ...sheet, fileName: "renamed.csv" }, "Demo projects", "light", bytes), key);
assert.notEqual(await readingKey(sheet, "Demo projects", "light", Uint8Array.of(1, 2, 4)), key);
assert.notEqual(await readingKey(sheet, "Different projects", "light", bytes), key);
assert.notEqual(await readingKey(sheet, "Demo projects", "strong", bytes), key);
assert.equal(await readingKey(sheet, "Demo projects", "light"), "");
assert.equal(await readingKey(sheet, "Demo projects", "light", new Uint8Array()), "");
assert.equal(await readingKey({ ...sheet, groupId: "" }, "Demo projects", "light", bytes), "");
for (const change of [{ kind: "pdf" }, { kind: "image" }, { groupId: "b" }, { groupName: "Changed" },
  { body: "15%" }, { body: "١٫٥٪" }, { body: "" }, { body: "1.5% until 31/12" }] as const) {
  assert.notEqual(await readingKey({ ...sheet, ...change }, "Demo projects", "light", bytes), key);
}
const long = "x".repeat(4100);
assert.notEqual(await readingKey({ ...sheet, body: long + "5%" }, "P", "light", bytes),
  await readingKey({ ...sheet, body: long + "6%" }, "P", "light", bytes));
const text = { ...sheet, kind: "text" as const, body: long + "1.5%" };
assert.notEqual(await readingKey(text, "P", "light"), await readingKey({ ...text, groupId: "b" }, "P", "light"));
assert.notEqual(await readingKey(text, "P", "light"), await readingKey({ ...text, body: long + "15%" }, "P", "light"));

const now = Date.parse("2026-12-31T22:01:00Z"); // Already Jan 1 in Cairo.
const previous = {
  id: 7, status: "stored", created_at: new Date(now - 60000).toISOString(),
  updates_checked_at: new Date(now - 30000).toISOString(), units_found: 2, units_stored: 2, ai_updates: null,
};
assert.ok(reusableReading(previous, 8, now));
assert.equal(reusableReading(previous, Number.NaN, now), false);
assert.equal(reusableReading(previous, 7, now), false, "a retry cannot match itself");
assert.equal(reusableReading(previous, 6, now), false, "a later arrival cannot suppress the original");
for (const status of ["received", "waiting_budget", "reading", "paused", "error", "duplicate_content", "chatgpt_read", "budget_expired"]) {
  assert.equal(reusableReading({ ...previous, status }, 8, now), false, status);
}
for (const change of [{ units_stored: 1 }, { units_found: 0, units_stored: 0 }, { updates_checked_at: null },
  { created_at: "unknown" }, { created_at: new Date(now - REPEAT_WINDOW_MS).toISOString() },
  { updates_checked_at: new Date(now + 5000).toISOString() }]) {
  assert.equal(reusableReading({ ...previous, ...change }, 8, now), false);
}
const news = { ...previous, status: "project_update", units_found: 0, units_stored: null };
assert.equal(reusableReading(news, 8, now), false);
assert.ok(reusableReading({ ...news, status: "not_inventory" }, 8, now));
assert.equal(reusableReading({ ...news, ai_updates: { updates: [{ valid_until: "unknown" }] } }, 8, now), false);
assert.equal(reusableReading({ ...news, ai_updates: { updates: [{ valid_until: "2027-02-30" }] } }, 8, now), false);
const expired = { updates: [{ valid_until: "2026-12-31" }] };
assert.equal(reusableReading({ ...news, ai_updates: expired }, 8, now), false);
assert.equal(reusableReading({ ...previous, ai_updates: expired }, 8, now), false);
assert.ok(reusableReading({ ...news, ai_updates: { updates: [{ valid_until: "2027-01-01" }] } }, 8, now));

console.log("WhatsApp content identity, completed readings and Cairo expiry checks passed");
