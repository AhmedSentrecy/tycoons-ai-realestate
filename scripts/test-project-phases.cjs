// A phase merged into its main project (projects.merged_into) keeps a 301 from its old page and leaves the sitemap.
const assert = require("node:assert/strict");
const { projectAliases, publishedProjectSlugs } = require("../netlify/functions/_project-indexing.cjs");

const projects = [
  { id: "m", name: "Sarai", developer: "Madinet Masr", slug: "sarai--madinet-masr" },
  { id: "p", name: "Sarai - S1", developer: "Madinet Masr", slug: "sarai-s1--madinet-masr", merged_into: "m" },
  { id: "x", name: "Other", developer: "Dev", slug: "other--dev" },
];
const units = [{ id: "u1", project_id: "m" }, { id: "u2", project_id: "x" }];
const byProject = new Map([["m", [units[0]]], ["x", [units[1]]]]);
const aliases = projectAliases(projects, byProject);
assert.equal(aliases.get("sarai-s1--madinet-masr"), "sarai--madinet-masr", "old phase page goes to the main project");
assert.equal([...aliases.values()].includes("sarai-s1--madinet-masr"), false, "nothing points to the merged page");
const published = publishedProjectSlugs(projects, units);
assert.ok(published.has("sarai--madinet-masr"));
assert.equal(published.has("sarai-s1--madinet-masr"), false, "merged phase is not in the sitemap");
console.log("Project phases checks passed");
