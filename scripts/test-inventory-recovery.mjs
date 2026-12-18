// Offline. Run with node --import tsx scripts/test-inventory-recovery.mjs.
import assert from "node:assert/strict";
import { inventoryFreshness, loadInventory, loadMcpInventory } from "../src/lib/inventory.ts";

const unit = {
  id: "fixture", project_id: "sample", project_name: "Demo", unit_type: "Apartment",
  starting_price: 1000000, availability_status: "available",
};
const rows = Array.from({ length: 3364 }, (_, index) => ({
  ...unit, id: String(index), starting_price: unit.starting_price + index,
}));
const page = offset => Response.json(rows.slice(offset, offset + 1000));
const failure = (status, headers) => new Response(null, { status, headers });
const originalFetch = globalThis.fetch;
const now = Date.now;
const timeout = AbortSignal.timeout;
let units;
let projects;
let offsets;
let signals;
let projectSignals;
const unexpected = [];
function fixture(read, metadata = () => Response.json([])) {
  units = read;
  projects = metadata;
  offsets = [];
  signals = [];
  projectSignals = [];
}
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  if (url.pathname === "/rest/v1/projects") {
    projectSignals.push(init.signal);
    return projects(init.signal);
  }
  if (url.pathname !== "/rest/v1/units") {
    unexpected.push(url.pathname);
    throw new Error("Unexpected offline request");
  }
  const offset = Number(url.searchParams.get("offset"));
  offsets.push(offset);
  signals.push(init.signal);
  return units(offset, init.signal);
};
const hang = signal => new Promise((_, reject) => {
  signal.throwIfAborted();
  signal.addEventListener("abort", () => reject(signal.reason), { once: true });
});

try {
  // A transient error on a middle page must not restart page zero, lose the
  // final page, or spawn a second set of requests for concurrent callers.
  fixture(offset => offsets.length === 2 ? failure(500) : page(offset));
  const [first, ...others] = await Promise.all(Array.from({ length: 12 }, () => loadMcpInventory()));
  assert.equal(first.units.length, rows.length);
  assert.ok(others.every(index => index === first));
  assert.deepEqual(offsets, [0, 1000, 1000, 2000, 3000]);
  assert.equal(new Set(signals).size, 1);
  assert.ok(signals[0] instanceof AbortSignal);
  assert.equal(projectSignals.length, 1);
  assert.equal(await loadMcpInventory(), first);
  console.log("One shared four-page snapshot, one failed-page retry and one metadata read");

  // An expired successful snapshot must never become the fallback for a
  // partial read. A second fault on a different page gets no second retry.
  const expired = now() + 301000;
  Date.now = () => expired;
  fixture(offset => offsets.length === 1 ? failure(502) : offset === 0 ? page(0) : failure(503), hang);
  await assert.rejects(loadMcpInventory(), /inventory 503/);
  assert.deepEqual(offsets, [0, 0, 1000]);
  assert.ok(projectSignals[0].aborted);
  assert.equal(inventoryFreshness(first.units).freshness, "unknown");
  fixture(() => {
    if (offsets.length === 1) throw new TypeError("fetch failed");
    return Response.json([unit]);
  });
  assert.equal((await loadMcpInventory()).units[0].id, unit.id);
  assert.deepEqual(offsets, [0, 0]);
  Date.now = now;

  for (const [result, message] of [
    [failure(403), /inventory 403/], [failure(429), /inventory 429/],
    [failure(503, { "Retry-After": "20" }), /inventory 503/], [new Response("{"), SyntaxError],
  ]) {
    fixture(() => result);
    await assert.rejects(loadInventory(true), message);
    assert.deepEqual(offsets, [0]);
  }
  // Two cold preview GETs failed after about 6.75s. Keep the last
  // attempt inside the original deadline and stop when less than 1s remains.
  fixture(() => {
    if (offsets.length === 1) {
      Date.now = () => now() + 6750;
      return failure(500);
    }
    return Response.json([unit]);
  });
  assert.equal((await loadInventory(true)).length, 1);
  assert.deepEqual(offsets, [0, 0]);
  Date.now = now;
  fixture(() => {
    Date.now = () => now() + 7400;
    return failure(500);
  });
  await assert.rejects(loadInventory(true), /inventory 500/);
  assert.deepEqual(offsets, [0]);
  Date.now = now;
  console.log("Expired data, retry exhaustion, late faults, throttling and malformed JSON checked");

  // Inject the deadline without sleeping for eight seconds.
  const controller = new AbortController();
  AbortSignal.timeout = ms => {
    assert.equal(ms, 8000);
    return controller.signal;
  };
  fixture((_, signal) => hang(signal));
  const timed = loadInventory(true);
  controller.abort(new DOMException("Inventory timeout", "TimeoutError"));
  await assert.rejects(timed, { name: "TimeoutError" });
  assert.deepEqual(offsets, [0]);
  AbortSignal.timeout = timeout;

  fixture(() => Response.json([unit]), hang);
  const recovered = await loadInventory(true);
  assert.ok(projectSignals[0].aborted);
  assert.equal(recovered[0].project_slug, "");
  assert.equal(recovered[0].id, unit.id);
  assert.equal(await loadInventory(), recovered);

  // A late older force-refresh cannot overwrite a newer snapshot.
  let release;
  fixture(() => new Promise(resolve => { release = resolve; }));
  const slow = loadInventory(true);
  fixture(() => Response.json([{ ...unit, id: "newer" }]));
  const newer = await loadInventory(true);
  release(Response.json([unit]));
  await slow;
  assert.equal(await loadInventory(), newer);
  globalThis.window = {};
  fixture(() => failure(500));
  await assert.rejects(loadInventory(true), /inventory 500/);
  assert.deepEqual(signals, [undefined]);
  assert.deepEqual(projectSignals, [undefined]);
  assert.deepEqual(unexpected, []);
  console.log("Shared deadline, optional metadata timeout, cache generation and browser behavior checked");
} finally {
  delete globalThis.window;
  Date.now = now;
  AbortSignal.timeout = timeout;
  globalThis.fetch = originalFetch;
}
