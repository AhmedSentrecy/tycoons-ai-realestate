// Internal read-only adapters. Both staff channels use the existing website
// ranking, ID matching and payment RPC. Only approved public fields leave here.
import { reviewedTool } from "../lib/brain/channel.mjs";
import { searchProperties, checkedSelection, InventoryInputError } from "./mcp.js";
export { InventoryInputError };

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const ID = /^unit_[a-f0-9]{16}$/;
export const STAFF_INVENTORY_TOOLS = [
  {
    name: "search_units",
    title: "Search website units",
    description: "Search the published website inventory. Checks the returned selection; a partial result is not proof that no other units match. Use only approved payment_details. Do not quote an unverified price or terms.",
    inputSchema: { type: "object", additionalProperties: false, required: ["query"], properties: {
      query: { type: "string", minLength: 2, maxLength: 300 },
      limit: { type: "integer", minimum: 1, maximum: 20, default: 8 },
    } },
    annotations: READ,
  },
  {
    name: "get_property_details",
    title: "Read one website unit",
    description: "Read a published unit by its exact current unit_id. Confirmed payment is spoken whole. Only quote rough_monthly.spoken if status is ok and an estimate was requested. No notes, customer data or changes.",
    inputSchema: { type: "object", additionalProperties: false, required: ["unit_id"], properties: {
      unit_id: { type: "string", pattern: "^unit_[a-f0-9]{16}$" },
    } },
    annotations: READ,
  },
];

function requireKeys(args, allowed) {
  if (!args || typeof args !== "object" || Array.isArray(args) ||
      Object.keys(args).some(key => !allowed.includes(key))) {
    throw new InventoryInputError("Use only the requested inventory fields.");
  }
}

function view(row, checked) {
  const property = {};
  for (const key of ["unit_id", "project", "developer", "location", "unit_type", "bedrooms"]) {
    if (typeof row[key] === "string") property[key] = row[key];
  }
  if (Number.isFinite(row.area_sqm) && row.area_sqm > 0) property.area_sqm = row.area_sqm;
  if (!checked || row.availability !== "available" || !Number.isFinite(row.starting_price_egp) ||
      row.starting_price_egp <= 0) {
    return { ...property, verification: "refresh_required",
      payment_details: { rough_monthly: { status: "no_estimate", reason: "refresh_required", monthly_egp: null, spoken: null } } };
  }
  for (const key of ["delivery", "finishing", "availability"]) {
    if (typeof row[key] === "string") property[key] = row[key];
  }
  const { confirmed_payment, rough_monthly } = row.payment_details || {};
  return { ...property, starting_price_egp: row.starting_price_egp, verification: "checked",
    ...(Array.isArray(row.payment_matches) ? {payment_matches:row.payment_matches} : {}),
    ...(row.reviewed_facts?.length ? { reviewed_facts: row.reviewed_facts } : {}),
    data_provenance: row.data_provenance,
    payment_details: { ...(confirmed_payment ? { confirmed_payment } : {}), rough_monthly } };
}

export async function staffInventorySearch(args) {
  requireKeys(args, ["query", "limit"]);
  if (typeof args.query !== "string" || args.query.trim().length < 2 || args.query.length > 300 ||
      /@|(?:[0-9٠-٩۰-۹][\s().-]*){10}/.test(args.query)) {
    throw new InventoryInputError("Use property criteria only; remove contact details.");
  }
  const limit = args.limit ?? 8;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new InventoryInputError("limit must be between 1 and 20");
  const verified = new Set();
  const result = await reviewedTool(() => searchProperties({ query: args.query, limit }, {
    maxResults: 20,
    maxParallel: 4,
    onCheck: (id, current) => { if (current?.listingVerified === true) verified.add(id); },
  }));
  const results = result.results.map(row => {
    const property = view(row, verified.has(row.unit_id));
    const match = property.verification === "checked" ? row.match : "unverified";
    return { ...property, match };
  });
  const { exact_count, alternative_count, returned_count: _returned, results: _rows, ...summary } = result;
  return { ...summary, candidate_exact_count: exact_count, candidate_alternative_count: alternative_count,
    exact_count: results.filter(row => row.match === "exact").length,
    alternative_count: results.filter(row => row.match === "alternative").length,
    unverified_count: results.filter(row => row.match === "unverified").length,
    returned_count: results.length, results,
    notice: result.notice + " Counts of checked matches cover only the returned selection. Do not quote refresh_required entries." };
}

export async function staffInventoryDetails(args) {
  requireKeys(args, ["unit_id"]);
  if (typeof args.unit_id !== "string" || !ID.test(args.unit_id)) throw new InventoryInputError("Use the exact current unit_id.");
  const [{ property }] = await reviewedTool(() => checkedSelection([args.unit_id]));
  const result = view(property, true);
  if (result.verification !== "checked") throw new InventoryInputError("Unit price or terms could not be verified. Refresh selection.");
  return { property: result, notice: "Use only the checked public price and payment_details. Reconfirm availability before booking." };
}
