// A project page opens for every project the builder made a page for: an empty status, or one like
// "under construction", must not show the "could not open" message. Only merged projects stay out.
import assert from "node:assert/strict";
import { loadProjectPage } from "../src/lib/projectPages";

const rows = [
  { slug: "a--dev", name: "A", developer: "Dev", status: null, merged_into: null },
  { slug: "b--dev", name: "B", developer: "Dev", status: "under construction", merged_into: null },
  { slug: "c--dev", name: "C", developer: "Dev", status: "available", merged_into: null },
  { slug: "d--dev", name: "D", developer: "Dev", status: "merged", merged_into: "1" },
] as Record<string, string | null>[];

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(String(input), "https://example.test");
  if (!url.pathname.endsWith("/projects")) return new Response("[]", { status: 404 });
  const found = rows.filter((row) => [...url.searchParams].every(([key, value]) =>
    key === "select" || key === "limit" ? true : value === "is.null" ? row[key] === null : `eq.${row[key]}` === value));
  return new Response(JSON.stringify(found), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

for (const slug of ["a--dev", "b--dev", "c--dev"]) assert.equal((await loadProjectPage(slug))?.slug, slug, `${slug} opens`);
assert.equal(await loadProjectPage("d--dev"), null, "a merged project has no page of its own");
console.log("Project page loading: ok (4 checks).");
