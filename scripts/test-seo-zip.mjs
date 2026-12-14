// Run in a fresh Node process with synchronous require(ESM) disabled.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const slug = "mountain-view-icity-october-sheikh-zayed-units";
const guide = {
  slug, language: "ar", status: "published", title: "iCity October الشيخ زايد",
  excerpt: "بالشيخ زايد", body_markdown: "[الشيخ زايد](/ar/areas/sheikh-zayed)",
  reviewed_at: "2026-12-01", published_at: "2026-12-01",
};
globalThis.fetch = async url => Response.json(
  new URL(url).pathname.endsWith("/published_editorial_articles") ? [guide] : []
);

const entry = await import(pathToFileURL(process.argv[2]).href);
const handler = entry.handler || entry.default?.handler;
assert.equal(typeof handler, "function");
async function page(path) {
  const response = await handler({ path });
  assert.equal(response.statusCode, 200, path);
  return response.body;
}
for (const tool of ["purchase-costs", "installment", "rental-yield"]) {
  const html = await page(`/ar/tools/${tool}-calculator`);
  assert.ok(html.includes(`data-calc="${tool}-calculator"`));
}
const article = await page(`/guides/${slug}/`);
assert.match(article, /<h1>iCity October السادس من أكتوبر<\/h1>/);
assert.ok(article.includes(`rel="canonical" href="https://tycoons-inv.com/guides/${slug}/"`));
assert.match(article, /href="\/ar\/areas\/october"/);
assert.match(await page("/guides/"), /iCity October السادس من أكتوبر/);
