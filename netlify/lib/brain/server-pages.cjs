"use strict";
const { publicUnit } = require("../../functions/_inventory-facts.cjs");
const { fetchMcpPayment } = require("../../functions/_payment-window-fetch.cjs");
const { unitPath } = require("../../functions/_unit-url.cjs");
const { windowLines } = require("../../functions/_payment-window.cjs");
const source = Symbol("verified directory row");
const reviewed = new WeakSet();
const checkedUnit = unit => Boolean(unit?.[source] && unit[source].row.id === unit.id &&
  unit[source].row.starting_price === unit.starting_price);
const checkedProject = project => reviewed.has(project) && project.units.every(checkedUnit);
const checkedOffer = offer => reviewed.has(offer) && offer.kind === "offer";


const { linked } = require("./enabled.cjs");

async function reviewedRows(rows) {
  const { directoryRows } = await import("./channel.mjs");
  const items = await directoryRows(rows);
  return items.map(({ row, offer, belongs, developer, conflicts }) => ({
    ...publicUnit(row),
    // Only the existing MCP lookup may use the raw terms. Short columns
    // and old product descriptions are not payment or campaign evidence.
    down_payment_text: "", installments_text: "", payment_plans: [], description: "",
    last_updated_at: row.price_source_date, [source]: { row: publicUnit(row), offer, belongs, developer, conflicts },
  }));
}

// Retain only the attested project association on the private unit proof.
// A slug from another request or an inventory alias cannot supply a brand.
function matchesProject(unit, project) {
  return checkedUnit(unit) && unit[source].belongs(project);
}

function projectBrand(project) {
  const unit = project?.units?.[0];
  return matchesProject(unit, project) ? unit[source].developer : null;
}

function brandConflict(project, slug) {
  const unit = project?.units?.[0];
  return !matchesProject(unit, project) || unit[source].conflicts(slug);
}

function originalUnit(unit) {
  return unit[source]?.row || unit;
}

// Read through the same scoped adapter as MCP. Statements are attached to
// this response's objects, never to a cached developer name or a client URL.
const scopedFacts = new WeakMap();
async function attachUnitFacts(unit, project) {
  if (!matchesProject(unit, project) || unit.project_id !== project.id) throw Error("Unverified project");
  scopedFacts.set(unit, await unitFacts({ ...unit, project_slug: project.slug }));
}

async function unitFacts(unit) {
  const { projectContext } = await import("./channel.mjs");
  const context = await projectContext(unit);
  if (!unit?.project_id || context.reviewed_project?.project_id !== unit.project_id) throw Error("Project changed");
  return (context.reviewed_facts || []).filter(row =>
    row.scope === "project" || row.scope === "phase" && row.phase && row.phase === unit.phase);
}

async function attachDeveloperFacts(projects) {
  const first = projects[0];
  const brand = projectBrand(first);
  if (!brand) return;
  const { projectPage } = await import("./channel.mjs");
  const current = await projectPage(first.slug);
  if (current?.project_id !== first.id || current.developer !== brand.name) throw Error("Developer changed");
  const facts = current.reviewed_facts.filter(row => row.scope === "developer");
  for (const project of projects) {
    if (projectBrand(project)?.slug !== brand.slug) throw Error("Developer scope changed");
    scopedFacts.set(project, facts);
  }
}

function checkedFacts(subject) {
  return scopedFacts.get(subject) || [];
}

async function reviewedFacts(project) {
  const { projectPage } = await import("./channel.mjs");
  const current = await projectPage(project.slug);
  if (!current || current.project_id !== project.id || current.name !== project.name ||
      current.developer !== project.developer) throw Error("Project changed");
  if (!project.units.every(checkedUnit)) throw Error("Unverified directory row");
  reviewed.add(project);
  return current.reviewed_facts.filter(row => row.scope === "project" && row.statement);
}

// Only unit-specific, explicitly labelled examples. Never equate a
// marketing headline or EOI to a plan, or apply one unit's terms to a
// whole project. Re-use the MCP window, its proof and its date checks.
async function reviewedOffers(projects) {
  const selected = projects.flatMap(project => project.units
    .filter(unit => unit[source]?.offer && unit.project_id === project.id)
    .map(unit => ({ unit, project })));
  const rows = [];
  for (let start = 0; start < selected.length; start += 6) {
    const batch = await Promise.all(selected.slice(start, start + 6).map(async ({ unit, project }) => {
      const current = await fetchMcpPayment(originalUnit(unit));
      if (!current?.listingVerified) return [];
      const { base, offers } = windowLines(current.win);
      if (!base.length) return [];
      return offers.flatMap(plan => {
        if (!plan.evidence?.confirmed_at || !plan.valid_until) return [];
        const scope = [unit.unit_type, unit.phase, unit.area_sqm ? unit.area_sqm + " م²" : null].filter(Boolean).join(" · ");
        const row = {
          project_id: project.id, kind: "offer", active: true, title_ar: scope + " — " + plan.text,
          body_ar: "النظام الأساسي للوحدة دي · " + base.map(item => item.text).join(" / "),
          valid_until: plan.valid_until, updated_at: plan.evidence.confirmed_at,
          unit_path: unitPath({ ...unit, project_slug: project.slug }),
        };
        reviewed.add(row);
        return [row];
      });
    }));
    rows.push(...batch.flat());
  }
  return rows;
}
async function publicAnswers() {
  const { companyFaq } = await import("./channel.mjs");
  const { answers } = await companyFaq();
  const pairs = Object.freeze(answers.map(row => Object.freeze([row.question, row.answer])));
  reviewed.add(pairs);
  return pairs;
}

function checkedAnswers(pairs) {
  return Array.isArray(pairs) && reviewed.has(pairs) ? pairs : [];
}

module.exports = { linked, unitFacts, checkedFacts, attachUnitFacts, attachDeveloperFacts, matchesProject, projectBrand, brandConflict, publicAnswers, checkedAnswers, reviewedRows, originalUnit, reviewedFacts, reviewedOffers, checkedUnit, checkedProject, checkedOffer };
