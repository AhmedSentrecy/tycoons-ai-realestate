"use strict";

// Readable unit URLs: /units/<first 8 hex of the UUID>-<type>-<bedrooms>-<project>
// e.g. /units/3f2a9c1d-apartment-3-bedrooms-mountain-view-aliva
// The 8-hex prefix is unique across all units (checked in Supabase) and is what
// resolves the page; the words are for people and search engines. Old /units/<uuid>
// URLs 301 to the readable one. Keep in sync with src/lib/unitUrl.ts.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function latinWords(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function unitSlug(unit) {
  const id = String(unit?.id || "").toLowerCase();
  if (!UUID.test(id)) return id;
  const projectWords = latinWords(String(unit.project_slug || "").split("--")[0] || unit.project_name);
  const words = [latinWords(unit.unit_type).split("-").slice(0, 4).join("-"), latinWords(unit.bedrooms_text), projectWords]
    .filter(Boolean)
    .join("-")
    .split("-")
    .filter((word, index, list) => word && list.indexOf(word) === index)
    .reduce((kept, word) => (kept.length + word.length + 1 <= 70 ? (kept ? `${kept}-${word}` : word) : kept), "");
  return words ? `${id.slice(0, 8)}-${words}` : id.slice(0, 8);
}

function unitPath(unit) {
  return `/units/${unitSlug(unit)}`;
}

// "<uuid>" -> { uuid }, "<8hex>-words" or "<8hex>" -> { prefix }, anything else -> null
function parseUnitParam(param) {
  const value = decodeURIComponent(String(param || "")).trim().toLowerCase().replace(/\/+$/, "");
  if (UUID.test(value)) return { uuid: value, prefix: value.slice(0, 8) };
  const match = value.match(/^([0-9a-f]{8})(?:-[a-z0-9-]*)?$/);
  return match ? { prefix: match[1] } : null;
}

function findUnitByParam(units, param) {
  const parsed = parseUnitParam(param);
  if (!parsed) return null;
  if (parsed.uuid) return units.find((unit) => String(unit.id).toLowerCase() === parsed.uuid) || null;
  const matches = units.filter((unit) => String(unit.id).toLowerCase().startsWith(parsed.prefix));
  return matches.length === 1 ? matches[0] : null;
}

// A unit that is no longer on the site (sold or removed from the inventory): its old readable URL
// still names the project, e.g. /units/5931ef9b-g-villa-gardens-r8. Returns the listed project whose
// name words all appear in the URL (the most specific one wins), or null. Used to 301 removed units
// to their project page instead of a 404, so the page Google knew passes its value on (Dec 2026).
// Old /units/<uuid> URLs carry no project words. Google picked the first one as the canonical of its
// project page (Search Console, 20 Dec 2026). Projects confirmed in admin_change_requests.
const REMOVED_UNIT_PROJECT = { "75f38058-118e-4298-bced-53ad6f76516c": "mountain-view-icity-new-cairo--mountain-view" };

function projectForRemovedUnit(projects, param) {
  const value = decodeURIComponent(String(param || "")).trim().toLowerCase().replace(/\/+$/, "");
  if (REMOVED_UNIT_PROJECT[value]) return (projects || []).find((project) => project?.slug === REMOVED_UNIT_PROJECT[value]) || null;
  const match = value.match(/^[0-9a-f]{8}-([a-z0-9-]+)$/);
  if (!match) return null;
  const words = match[1].split("-").filter(Boolean);
  let best = null;
  let bestScore = 0;
  for (const project of projects || []) {
    const slug = String(project?.slug || "");
    if (!slug) continue;
    const name = latinWords(slug.split("--")[0]).split("-").filter(Boolean);
    if (!name.length) continue;
    // The project words end the URL (unitSlug drops words already used by the type or bedrooms,
    // and may cut the end at 70 characters), so try every place the project part could start.
    for (let start = 1; start < words.length; start += 1) {
      const before = new Set(words.slice(0, start));
      const expected = name.filter((word, index, list) => !before.has(word) && list.indexOf(word) === index);
      const tail = words.slice(start);
      const full = tail.length === expected.length && tail.every((word, index) => word === expected[index]);
      const cut = match[1].length >= 60 && tail.length >= 2 && tail.length < expected.length && tail.every((word, index) => word === expected[index]);
      if (!full && !cut) continue;
      const score = tail.length * 100 + (full ? 50 : 0) + tail.join("").length;
      if (score > bestScore) { best = project; bestScore = score; }
    }
  }
  return best;
}

module.exports = { unitSlug, unitPath, parseUnitParam, findUnitByParam, projectForRemovedUnit, UUID };
