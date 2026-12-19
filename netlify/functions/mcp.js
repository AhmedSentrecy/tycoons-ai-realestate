import { randomBytes } from "node:crypto";
import { commercialRead, companyFaq, namedProject, projectContext, projectPage, reviewedTool, reviewedWindow, withPriceWordings } from "../lib/brain/channel.mjs";
import { propertyRequest, scopedProperty, selectedTerms } from "../lib/brain/names.mjs";
import buildRevision from "../site-revision.cjs";
import { TOOL_DEFINITIONS, MAX_TOOL_RESULTS } from "../../src/lib/mcpToolDefinitions.ts";
import windowFetch from "./_payment-window-fetch.cjs";
import paymentPlan from "./_payment-plan-match.cjs";

import {
  inventoryUnitId,
  inventoryStats,
  currentInventory,
  loadMcpInventory,
} from "../../src/lib/inventory.ts";
import { applyMonthlyChecks, parseSearchQuery, searchInventory, unresolvedLegacySpelling } from "../../src/lib/propertySearch.ts";
import { agentResultCount, recordAgentToolCall } from "../../src/lib/agentUsage.ts";
import { paymentDetailsFor, projectExpertFor, withConfirmedPayment, withPaymentDetails } from "./_payment-details.js";

const SITE_URL = "https://tycoons-inv.com";
const WHATSAPP_NUMBER = "201110100025";
const SERVER_NAME = "tycoons-property-search";
const SERVER_VERSION = "1.1.0";
const LATEST_PROTOCOL_VERSION = "2025-11-25";
const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2025-03-26",
  "2025-06-18",
  LATEST_PROTOCOL_VERSION,
]);
const MAX_BODY_BYTES = 64 * 1024;



function cleanText(value, maxLength = 300) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function boundedInteger(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isInteger(number)) return fallback;
  return Math.min(maximum, Math.max(minimum, number));
}

function unitId(unit) {
  return inventoryUnitId(unit);
}

function publicUnit(unit, includeMedia = false) {
  // Updating a record does not establish when its developer quoted the price.
  const output = {
    unit_id: unitId(unit),
    project: unit.project_name,
    developer: unit.developer,
    location: unit.location,
    unit_type: unit.unit_type,
    bedrooms: unit.bedrooms_text,
    area_sqm: unit.area_sqm,
    starting_price_egp: unit.starting_price,
    down_payment: unit.down_payment_text,
    installments: unit.installments_text,
    delivery: unit.delivery_text,
    finishing: unit.finishing,
    availability: unit.availability_status,
    last_updated_at: unit.last_updated_at || null,
  };

  if (includeMedia) {
    output.description = unit.description || null;
    output.images = unit.images.slice(0, 8);
    output.brochure_url = unit.brochure_url || null;
    output.video_url = unit.video_url || null;
  }

  return output;
}

function requireObject(value, label = "arguments") {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ToolInputError(`${label} must be an object`);
  }
  return value;
}

function requireUnitIds(value, minimum, maximum) {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) {
    throw new ToolInputError(`unit_ids must contain between ${minimum} and ${maximum} unique IDs`);
  }

  const ids = value.map((item) => cleanText(item, 64));
  if (
    ids.some((id) => !/^unit_[a-f0-9]{16}$/.test(id)) ||
    new Set(ids).size !== ids.length
  ) {
    throw new ToolInputError("unit_ids contains an invalid or duplicate ID");
  }
  return ids;
}

async function readToolInventory(read) {
  try { return await read(); }
  catch { throw new ToolReadError("Inventory could not be read. Try again."); }
}

async function resolveUnits(ids) {
  const { byId, ambiguous } = await readToolInventory(loadMcpInventory);
  for (const id of ids) {
    if (ambiguous.has(id)) throw new ToolInputError(ambiguous.get(id), "ambiguous_unit_id");
  }
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) {
    throw new ToolInputError(
      `Unknown or outdated unit_id: ${missing.join(", ")}. Run search_properties again.`,
      "unknown_or_outdated_unit_id",
    );
  }
  return ids.map((id) => byId.get(id));
}

function stalePaymentSnapshot(entry) {
  const reason = entry.payment_details?.rough_monthly?.reason;
  return reason === "inventory_changed" || reason === "unit_unavailable";
}

export async function searchProperties(args, options = {}) {
  const input = requireObject(args);
  const query = cleanText(input.query);
  if (query.length < 2) throw new ToolInputError("query must contain at least 2 characters");

  const limit = boundedInteger(input.limit, 5, 1, options.maxResults ?? MAX_TOOL_RESULTS);
  const shared = await commercialRead("filter");
  const names = new Set();
  const resolve = (snapshot, id) => propertyRequest(query, snapshot.knowledge, alias => names.add(alias), snapshot.bindings, id);
  const initial = shared ? resolve(shared) : { query, projectIds: [] };
  const clarify = () => ({
    query, clarification:initial.scopes?.some(s => s.kind === "area" || s.kind === "unit_type")
      ? "ممكن تحدد المنطقة ونوع الوحدة والمشروع؟" : "ممكن تحدد اسم المشروع والمطور؟", exact_count:0, alternative_count:0,
    returned_count:0, results:[], notice:"Confirm the exact project before presenting a property.",
  });
  const requested = input.project_name;
  if (requested !== undefined && (!shared || typeof requested !== "string" || requested.trim() !== requested ||
      requested.length < 2 || requested.length > 160 || /[@:/]|(?:[0-9٠-٩۰-۹][\s().-]*){10}/.test(requested))) {
    throw new ToolInputError("A confirmed project name is required");
  }
  if (requested !== undefined) names.add(requested);
  // Resolve the named scope before ranking. Search suggestions in a different
  // project cannot substitute for a missing, withdrawn or ambiguous one.
  if (names.size > 2 || ((names.size || initial.scopes?.length) && /(?:^|\s)(?:غير|باستثناء|مش في|except|exclude|not in)\s/iu.test(query))) return clarify();
  const targets = await Promise.all([...names].map(namedProject));
  const target = targets[0];
  if (targets.some(other => !other || other.projectId !== target?.projectId)) return clarify();
  const criteria = target ? resolve(shared, target.projectId) : initial;
  const scopes = criteria.scopes ?? [];
  if (shared && unresolvedLegacySpelling(criteria.query)) return clarify();
  if (scopes.some(s => s.kind === "hold" || (s.kind === "phase" && target && s.projectId !== target.projectId)) ||
      new Set(scopes.map(s => s.kind)).size !== scopes.length) return clarify();
  if (criteria.projectIds.some(id => id !== target?.projectId)) return clarify();
  const { units, byId } = await readToolInventory(loadMcpInventory);
  // Apply approved record scope before deduplication and ranking. The
  // Brain has already verified developer ownership and the phase's parent.
  const scopedUnits = units.filter(unit =>
    (!criteria.projectIds.length || criteria.projectIds.includes(unit.project_id)) &&
    scopedProperty(unit, scopes));
  if (scopes.length && !scopedUnits.length) return clarify();
  const finalize = async (rows, limits) => {
    const ready = await withPriceWordings(rows, byId, options.voice, limits);
    // A reviewed alias can be withdrawn or become ambiguous during a payment
    // lookup. The unit price check alone cannot authorize that project match.
    if (scopes.length && JSON.stringify(resolve(await commercialRead("filter"), target?.projectId)) !== JSON.stringify(criteria))
      throw Error("Name scope changed");
    if (target) {
      const now = await Promise.all(targets.map(item => namedProject(item.requested)));
      if (now.some(item => item?.projectId !== target.projectId ||
        item.name !== target.name || item.developer !== target.developer)) throw Error("Project scope changed");
    }
    return ready;
  };
  const inventory = target ? scopedUnits.filter(unit => unit.project_id === target.projectId &&
    unit.project_name === target.name && unit.developer === target.developer) : scopedUnits;
  const named = target ? {project_match:{requested:requested ?? target.requested,
    name:target.name,developer:target.developer}} : {};
  const result = searchInventory(inventory, requested !== undefined && query === requested ? target.name : criteria.query,
    "ar-EG", shared ? { ...selectedTerms(scopes), checkPlans:true } : undefined);
  if (result.criteria.clarification) {
    return {
      query, interpreted: result.interpreted, clarification: result.criteria.clarification.question,
      exact_count: 0, alternative_count: 0, returned_count: 0, results: [],
      notice: "Ask the clarification question before quoting any option.",
    };
  }
  if (result.criteria.reviewPlans) {
    const {installmentsYearsMin:years, downPaymentMax:percent, downPaymentCashMax:cash} = result.criteria;
    // Reuse the same unit, bounded worker pool, payment window and final
    // price check as details. Never rank on a cached down payment or term.
    const candidates = [...result.exact,...result.alternatives]
      .filter(({unit}) => byId.get(unitId(unit)) === unit).slice(0, Math.max(limit,8));
    const rows = await withPaymentDetails(candidates.map(({unit}) => publicUnit(unit)), byId,
      options.onCheck, options.maxParallel);
    const ready = await finalize(rows.filter(row => !stalePaymentSnapshot(row)), {years,percent,cash});
    const exact = [], alternatives = [];
    for (const row of ready) {
      const original = candidates.find(({unit}) => unit === byId.get(row.unit_id));
      const matches = row.listing_verified === true && Boolean(row.payment_matches?.length);
      const combined = years !== null && (percent !== null || cash !== null);
      const display = paymentPlan.describeDecision({...row,
        reasons:original?.matchReasons ?? [], differences:original?.differences ?? []}, {matches,combined});
      const match = original?.exact && matches;
      (match ? exact : alternatives).push({...display,match:match ? "exact" : "alternative"});
    }
    const results = [...exact,...alternatives].slice(0,limit);
    return {...named,query,interpreted:result.interpreted,exact_count:exact.length,alternative_count:alternatives.length,
      returned_count:results.length,results,
      notice:"Only checked schedules count. payment_matches positions start at 1 within the stated base or offers. Never mix schedules or claim a monthly estimate applies to a confirmed plan."};
  }
  if (result.criteria.monthlyInstallmentMax !== null) {
    // Validate the shortlist once, before applying the response limit. No price
    // arithmetic here and no second fetch for an amount already on the result.
    const candidates = result.alternatives.filter(({ unit }) => byId.get(unitId(unit)) === unit);
    const rows = await withPaymentDetails(candidates.map(({ unit }) => publicUnit(unit)), byId, options.onCheck, options.maxParallel);
    const checked = new Map();
    const amounts = new Map();
    for (const row of rows) {
      const unit = byId.get(row.unit_id);
      if (!unit) continue;
      const rough = row.payment_details?.rough_monthly;
      if (["inventory_changed", "unit_unavailable", "ambiguous_unit_id"].includes(rough?.reason)) continue;
      checked.set(unit, row);
      if (row.availability === "available" && row.starting_price_egp === unit.starting_price
          && !row.payment_details?.confirmed_payment && rough?.status === "ok" && rough.reason === null
          && typeof rough.spoken === "string" && rough.spoken.trim()) amounts.set(unit, rough.monthly_egp);
    }
    const verified = applyMonthlyChecks({ ...result, alternatives: candidates }, amounts,
      new Set(candidates.map(item => item.unit).filter(unit => !checked.has(unit))),Boolean(shared));
    // This path checks the SQL monthly estimate. Linked combinations with
    // an explicit deposit or term already went through the schedule check.
    // An estimate by itself is never evidence of an approved plan.
    const results = [...verified.exact, ...verified.alternatives].slice(0, limit).map(item => ({
      ...checked.get(item.unit),
      match: item.exact ? "exact" : "alternative",
      reasons: item.paymentEstimate ? item.matchReasons.filter(line => !/القسط الشهري/.test(line)) : [],
      differences: item.paymentEstimate ? item.differences.filter(line => !/القسط الشهري/.test(line)) : [],
    }));
    return {
      ...named, query, interpreted: result.interpreted,
      exact_count: results.filter(entry => entry.match === "exact").length,
      alternative_count: results.filter(entry => entry.match === "alternative").length,
      returned_count: results.length, results: await finalize(results),
      notice: "Only this shortlist was checked. A monthly match is approximate. Quote only this unit's approved spoken text. Do not derive a monthly amount from other fields.",
    };
  }
  const matches = [
    ...result.exact.map((item) => ({
      match: "exact",
      ...publicUnit(item.unit),
      reasons: item.matchReasons,
      differences: item.differences,
    })),
    ...result.alternatives.map((item) => ({
      match: "alternative",
      ...publicUnit(item.unit),
      reasons: item.matchReasons,
      differences: item.differences,
    })),
  ].slice(0, limit);
  const enriched = await withPaymentDetails(matches, byId, options.onCheck, options.maxParallel);
  // Ranking precedes the payment RPC. A cached comparison can repeat terms
  // or a computed monthly gap even when the fresh check disallows estimates.
  const { installmentsYearsMin, downPaymentMax, downPaymentCashMax, monthlyInstallmentMax } = result.criteria;
  const comparesPayment = [installmentsYearsMin, downPaymentMax, downPaymentCashMax, monthlyInstallmentMax]
    .some(value => value !== null);
  const withPayments = enriched.filter(entry => !stalePaymentSnapshot(entry)).map(entry => {
    if (!comparesPayment) return entry;
    const estimate = entry.payment_details?.rough_monthly;
    if (estimate?.status !== "ok") return { ...entry, reasons: [], differences: [] };
    // A successful lookup authorizes the server figure only. The ranking
    // heuristic can use a different deposit and must not quote a second amount.
    if (monthlyInstallmentMax !== null) {
      const notMonthly = line => !/القسط الشهري|خطة السداد/.test(line);
      return { ...entry, reasons: entry.reasons.filter(notMonthly), differences: entry.differences.filter(notMonthly) };
    }
    return entry;
  });
  const checkedPayments = !comparesPayment ? withPayments : withPayments.map(entry =>
    entry.listing_verified && entry.payment_details?.verified_plans?.length
      ? paymentPlan.applyVerifiedPlanMatch(entry, result.criteria)
      : { ...entry, match:"alternative", reasons:[], differences:[] });
  const stale = enriched.filter(stalePaymentSnapshot);

  return {
    ...named, query,
    interpreted: result.interpreted,
    exact_count: comparesPayment ? checkedPayments.filter(entry => entry.match === "exact").length
      : result.totalExact - stale.filter(entry => entry.match === "exact").length,
    alternative_count: comparesPayment ? checkedPayments.filter(entry => entry.match === "alternative").length
      : result.totalAlternatives - stale.filter(entry => entry.match === "alternative").length,
    returned_count: checkedPayments.length,
    results: await finalize(checkedPayments),
    notice:
      "Availability, prices, payment plans, delivery, and finishing are time-sensitive and must be reconfirmed with Tycoons Investments.",
  };
}

async function getPropertyDetails(args, options = {}) {
  const input = requireObject(args);
  if (Object.hasOwn(input, "company_faq")) {
    if (!process.env.TYCOONS_BRAIN_URL || input.company_faq !== true || Object.keys(input).length !== 1)
      throw new ToolInputError("Request the public company FAQ separately");
    return companyFaq();
  }
  if (Object.hasOwn(input, "project_slug")) {
    if (!process.env.TYCOONS_BRAIN_URL || Object.keys(input).length !== 1 ||
        typeof input.project_slug !== "string" || input.project_slug.length > 160)
      throw new ToolInputError("Provide one exact project path or one unit");
    const project = await projectPage(input.project_slug);
    if (!project) throw new ToolInputError("Project could not be verified");
    return { project };
  }
  const id = cleanText(input.unit_id, 64);
  if (!/^unit_[a-f0-9]{16}$/.test(id)) {
    throw new ToolInputError("unit_id is invalid");
  }

  const { byId, ambiguous } = await readToolInventory(loadMcpInventory);
  if (ambiguous.has(id)) {
    // The CRM maps a generic tool error to a network failure. Keep the reason
    // and the clarification, without exposing either candidate or any offer.
    return {
      property: {
        unit_id: id,
        payment_details: {
          rough_monthly: { status: "no_estimate", reason: "ambiguous_unit_id", monthly_egp: null, spoken: null },
        },
      },
      notice: ambiguous.get(id),
    };
  }
  const unit = byId.get(id);
  if (!unit) {
    throw new ToolInputError("Unknown or outdated unit_id. Run search_properties again.", "unknown_or_outdated_unit_id");
  }

  const context = await projectContext(unit);
  const property = await withConfirmedPayment({
    ...publicUnit(unit, true),
    ...context,
    project_expert: context.project_expert ?? projectExpertFor(unit, true),
  }, unit, paymentDetailsFor(unit));
  if (stalePaymentSnapshot(property)) {
    // Suppress the cached listing, including older offers, descriptions and media.
    return {
      property: { unit_id: id, payment_details: { rough_monthly: property.payment_details.rough_monthly } },
      notice: "This unit changed or is unavailable. Do not quote it. Run search_properties again after the inventory refresh.",
    };
  }
  if (property.payment_details?.rough_monthly?.reason === "payment_unavailable") {
    return { property, notice: property.payment_details.notice };
  }
  return {
    property: (await withPriceWordings([property], byId, options.voice))[0],
    notice:
      "This is the latest public inventory record. Reconfirm availability and all commercial terms before making a decision.",
  };
}

async function getInventorySummary() {
  await commercialRead("filter");
  const units = await readToolInventory(currentInventory);
  const latestUpdate =
    units.map((unit) => unit.last_updated_at).filter(Boolean).sort().at(-1) ?? null;
  return {
    ...inventoryStats(units),
    latest_update: latestUpdate,
    currency: "EGP",
    market: "Egypt",
    availability_policy: "Only units marked available are included.",
    contract_version: SERVER_VERSION,
  };
}

// Every selected unit is checked once via the same payment reader as details.
export async function checkedSelection(ids) {
  const units = await resolveUnits(ids);
  const selected = await Promise.all(units.map(async (unit) => {
    const context = await projectContext(unit);
    const pending = windowFetch.fetchMcpPayment(unit);
    const check = await pending;
    if (unit.availability_status !== "available" || !check?.listingVerified) {
      throw new ToolInputError("Unit price or terms could not be verified. Refresh selection.", "listing_unverified");
    }
    const { down_payment, installments, ...identity } = publicUnit(unit);
    const property = await withConfirmedPayment(identity, unit, {}, pending);
    const { confirmed_payment, rough_monthly } = property.payment_details || {};
    if (check.win && !confirmed_payment) {
      throw new ToolInputError("Confirmed payment could not be read. Refresh selection.", "payment_unavailable");
    }
    return { unit, property: { ...identity, ...context, ...(property[reviewedWindow] ? { [reviewedWindow]:property[reviewedWindow] } : {}),
      ...(property.listing_verified ? { listing_verified: true } : {}), data_provenance: check.provenance, payment_details: {
      ...(confirmed_payment ? { confirmed_payment } : {}), rough_monthly,
    } } };
  }));
  const spoken = await withPriceWordings(selected.map(row => row.property), new Map(units.map(unit => [unitId(unit), unit])));
  return selected.map((row, i) => ({ ...row, property: spoken[i] }));
}

async function compareProperties(args) {
  const input = requireObject(args);
  const ids = requireUnitIds(input.unit_ids, 2, 5);
  const selected = await checkedSelection(ids);
  const rows = selected.map(({ unit, property }) => ({
    ...property,
    price_per_sqm_egp:
      unit.area_sqm && unit.area_sqm > 0
        ? Math.round(unit.starting_price / unit.area_sqm)
        : null,
  }));

  const withArea = rows.filter((row) => row.area_sqm);
  const withPricePerSqm = rows.filter((row) => row.price_per_sqm_egp);
  const cheapest = [...rows].sort(
    (a, b) => a.starting_price_egp - b.starting_price_egp,
  )[0];
  const largest = [...withArea].sort((a, b) => b.area_sqm - a.area_sqm)[0] ?? null;
  const lowestPricePerSqm =
    [...withPricePerSqm].sort(
      (a, b) => a.price_per_sqm_egp - b.price_per_sqm_egp,
    )[0] ?? null;

  return {
    comparison: rows,
    factual_highlights: {
      lowest_starting_price_unit_id: cheapest.unit_id,
      largest_area_unit_id: largest?.unit_id ?? null,
      lowest_price_per_sqm_unit_id: lowestPricePerSqm?.unit_id ?? null,
    },
    notice:
      "These are factual inventory comparisons, not an investment recommendation. Reconfirm current prices and availability.",
  };
}

async function calculatePaymentPlan(args) {
  const input = requireObject(args);
  const suppliedId = typeof input.unit_id === "string" ? input.unit_id : "";
  const suppliedPrice = finiteNumber(input.price_egp);
  const byId = Object.hasOwn(input, "unit_id");
  const byPrice = Object.hasOwn(input, "price_egp");
  if (byId === byPrice) {
    throw new ToolInputError("Provide exactly one of unit_id or price_egp");
  }

  const price = suppliedPrice;
  if (byId) {
    if (!/^unit_[a-f0-9]{16}$/.test(suppliedId)) {
      throw new ToolInputError("unit_id is invalid");
    }
    const [{ property }] = await checkedSelection([suppliedId]);
    return {
      source_property: { unit_id: property.unit_id, project: property.project, unit_type: property.unit_type },
      currency: "EGP", price_egp: property.starting_price_egp,
      payment_details: property.payment_details,
      notice: "Use confirmed_payment.spoken whole or rough_monthly.spoken only if status is ok and an estimate was requested. No additional calculation was performed.",
    };
  }

  if (typeof input.price_egp !== "number" || price === null || price < 100000 || price > 10000000000) {
    throw new ToolInputError("price_egp must be a valid hypothetical price");
  }

  const years = finiteNumber(input.installment_years);
  const paymentsPerYear =
    input.payments_per_year === undefined ? 4 : finiteNumber(input.payments_per_year);
  if (!years || years <= 0 || years > 20) {
    throw new ToolInputError("installment_years must be greater than 0 and no more than 20");
  }
  if (!Number.isInteger(paymentsPerYear) || ![1, 2, 4, 12].includes(paymentsPerYear)) {
    throw new ToolInputError("payments_per_year must be 1, 2, 4, or 12");
  }

  const hasPercent = input.down_payment_percent !== undefined;
  const hasAmount = input.down_payment_egp !== undefined;
  if (hasPercent && hasAmount) {
    throw new ToolInputError(
      "Provide down_payment_percent or down_payment_egp, not both",
    );
  }

  const percent = hasPercent ? finiteNumber(input.down_payment_percent) : 0;
  if (percent === null || percent < 0 || percent > 100) {
    throw new ToolInputError("down_payment_percent must be between 0 and 100");
  }

  const downPayment = hasAmount
    ? finiteNumber(input.down_payment_egp)
    : (price * percent) / 100;
  const balloon = finiteNumber(input.balloon_payment_egp ?? 0);
  const fees = finiteNumber(input.fees_egp ?? 0);
  const annualDiscountRate = finiteNumber(input.annual_discount_rate_percent ?? 0);
  if (
    downPayment === null ||
    downPayment < 0 ||
    balloon === null ||
    balloon < 0 ||
    fees === null ||
    fees < 0 ||
    annualDiscountRate === null ||
    annualDiscountRate < 0 ||
    annualDiscountRate > 100
  ) {
    throw new ToolInputError("Payment amounts must be valid non-negative numbers");
  }

  const totalCost = price + fees;
  const financedAcrossInstallments = totalCost - downPayment - balloon;
  if (financedAcrossInstallments < 0) {
    throw new ToolInputError(
      "Down payment plus balloon payment cannot exceed price plus fees",
    );
  }

  const installmentCount = years * paymentsPerYear;
  if (!Number.isInteger(installmentCount) || installmentCount < 1) {
    throw new ToolInputError(
      "installment_years × payments_per_year must produce a whole number of payments",
    );
  }

  const equalInstallment = financedAcrossInstallments / installmentCount;
  const periodicRate =
    annualDiscountRate === 0
      ? 0
      : Math.pow(1 + annualDiscountRate / 100, 1 / paymentsPerYear) - 1;
  const installmentsPresentValue =
    periodicRate === 0
      ? financedAcrossInstallments
      : equalInstallment *
        ((1 - Math.pow(1 + periodicRate, -installmentCount)) / periodicRate);
  const balloonPresentValue =
    balloon / Math.pow(1 + annualDiscountRate / 100, years);
  const cashEquivalent = downPayment + fees + installmentsPresentValue + balloonPresentValue;

  return {
    source_property: null,
    currency: "EGP",
    price_egp: Math.round(price),
    fees_egp: Math.round(fees),
    total_cost_egp: Math.round(totalCost),
    down_payment_egp: Math.round(downPayment),
    down_payment_percent: Number(((downPayment / price) * 100).toFixed(4)),
    balloon_payment_egp: Math.round(balloon),
    amount_split_across_installments_egp: Math.round(financedAcrossInstallments),
    installment_years: years,
    payments_per_year: paymentsPerYear,
    installment_count: installmentCount,
    equal_installment_egp: Math.round(equalInstallment),
    average_monthly_commitment_egp: Math.round(financedAcrossInstallments / (years * 12)),
    annual_discount_rate_percent: annualDiscountRate,
    illustrative_cash_equivalent_egp: Math.round(cashEquivalent),
    cashflow_assumptions: {
      down_payment_timing: "contract_date",
      installments: "equal_end_of_period",
      balloon_timing: "end_of_term",
      fees_timing: "contract_date",
    },
    notice:
      "Illustrative arithmetic only. It excludes any unprovided maintenance, club, delivery, or financing charges and is not a confirmed developer payment plan.",
  };
}

async function createWhatsAppInquiry(args) {
  const input = requireObject(args);
  const request = cleanText(input.request, 500);
  const language = input.language === "ar" ? "ar" : "en";
  const ids =
    input.unit_ids === undefined ? [] : requireUnitIds(input.unit_ids, 1, 3);
  if (!ids.length && request.length < 2) {
    throw new ToolInputError("Provide at least one unit_id or a request");
  }

  const selected = ids.length ? (await checkedSelection(ids)).map(({ unit }) => unit) : [];

  const trackingId = `wa_mcp_${randomBytes(5).toString("hex")}`;
  const lines =
    language === "ar"
      ? [
          "مرحبًا Tycoons Investments،",
          "أريد تأكيد أحدث توافر وخطة سداد للطلب التالي:",
        ]
      : [
          "Hello Tycoons Investments,",
          "Please confirm the latest availability and payment plan for:",
        ];

  if (request) lines.push("", `Request: ${request}`);
  selected.forEach((unit, index) => {
    lines.push(
      "",
      `Option ${index + 1}: ${unit.project_name}`,
      `Developer: ${unit.developer}`,
      `Unit: ${unit.unit_type} · ${unit.bedrooms_text || "Not specified"} · ${unit.area_sqm ?? "—"} sqm`,
      `Starting price: ${new Intl.NumberFormat("en-EG").format(unit.starting_price)} EGP`,
      `Unit ID: ${unitId(unit)}`,
    );
  });
  lines.push(
    "",
    "Source: mcp",
    `Page: ${SITE_URL}/`,
    `Tracking ID: ${trackingId}`,
  );

  const message = lines.join("\n").slice(0, 1800);
  return {
    url: `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`,
    tracking_id: trackingId,
    selected_unit_ids: ids,
    sent: false,
    notice: "The link was created only. No message was opened or sent.",
  };
}

const TOOL_HANDLERS = {
  search_properties: searchProperties,
  get_inventory_summary: getInventorySummary,
  get_property_details: getPropertyDetails,
  compare_properties: compareProperties,
  calculate_payment_plan: calculatePaymentPlan,
  create_whatsapp_inquiry: createWhatsAppInquiry,
};

const INPUT_REASONS = new Set(["invalid_arguments", "ambiguous_unit_id",
  "unknown_or_outdated_unit_id", "listing_unverified", "payment_unavailable"]);
class ToolInputError extends Error {
  constructor(message, reason = "invalid_arguments") {
    super(message);
    this.reason = INPUT_REASONS.has(reason) ? reason : "invalid_arguments";
  }
}
class ToolReadError extends Error {}
// Fixed codes only; never log error.message/name/stack, request, IDs, user-agent,
// result content or other fields. This is a diagnostic event, not a database row.
const DEGRADED_REASONS = new Set(["ambiguous_unit_id", "inventory_changed", "unit_unavailable",
  "payment_unavailable", "invalid_result"]);
function reportToolOutcome(request, name, outcome, reason) {
  try {
    console.warn("[Tycoons MCP outcome]", JSON.stringify({
      event: "mcp_tool_outcome_v1",
      channel: request.headers.get("X-Tycoons-Channel") === "webmcp" ? "webmcp" : "mcp",
      tool: Object.hasOwn(TOOL_HANDLERS, name) ? name : "unknown",
      outcome, reason,
    }));
  } catch { /* Diagnostics must not change the response. */ }
}
function detailDegradation(name, result) {
  if (name !== "get_property_details") return null;
  const property = result?.property;
  const reason = property?.payment_details?.rough_monthly?.reason;
  if (DEGRADED_REASONS.has(reason)) return reason;
  return property?.listing_verified === false ? "listing_unverified" : null;
}
export { ToolInputError as InventoryInputError };

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message, data) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: {
      code,
      message,
      ...(data === undefined ? {} : { data }),
    },
  };
}

function toolResult(data) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data),
      },
    ],
    structuredContent: data,
    isError: false,
  };
}

function toolError(error) {
  return {
    content: [
      {
        type: "text",
        text: error instanceof Error ? error.message : "Tool execution failed",
      },
    ],
    isError: true,
  };
}

function allowedOrigins(request) {
  const requestUrl = new URL(request.url);
  const configured = String(process.env.MCP_ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return new Set([
    requestUrl.origin,
    SITE_URL,
    "https://www.tycoons-inv.com",
    ...configured,
  ]);
}

function validateOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return { ok: true, origin: null };
  if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)) {
    return { ok: true, origin };
  }
  return { ok: allowedOrigins(request).has(origin), origin };
}

function responseHeaders(request, protocolVersion = LATEST_PROTOCOL_VERSION) {
  const origin = request.headers.get("origin");
  const allowed = validateOrigin(request);
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "MCP-Protocol-Version": protocolVersion,
    Vary: "Origin, Accept, MCP-Protocol-Version",
    ...(origin && allowed.ok
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers":
            "Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id",
        }
      : {}),
  };
}

function protocolVersionFor(request, body) {
  if (body?.method === "initialize") {
    const requested = cleanText(body.params?.protocolVersion, 32);
    return SUPPORTED_PROTOCOL_VERSIONS.has(requested)
      ? requested
      : LATEST_PROTOCOL_VERSION;
  }

  const header = request.headers.get("mcp-protocol-version");
  if (!header) return "2025-03-26";
  if (!SUPPORTED_PROTOCOL_VERSIONS.has(header)) return null;
  return header;
}

// Netlify keeps background work alive after returning the tool result.
// In runtimes without that guarantee, finish the same write before returning.
async function logToolCall(context, usage) {
  const pending = recordAgentToolCall(usage);
  if (typeof context?.waitUntil === "function") {
    try {
      context.waitUntil(pending);
      return;
    } catch {
      // The runtime declined the background task. Do not log twice.
    }
  }
  await pending;
}

async function handleRpc(request, body, context) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      status: 400,
      body: jsonRpcError(null, -32600, "Invalid Request"),
      protocolVersion: LATEST_PROTOCOL_VERSION,
    };
  }

  const isNotification = body.id === undefined;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return {
      status: 400,
      body: jsonRpcError(body.id, -32600, "Invalid Request"),
      protocolVersion: LATEST_PROTOCOL_VERSION,
    };
  }

  const protocolVersion = protocolVersionFor(request, body);
  if (!protocolVersion) {
    return {
      status: 400,
      body: jsonRpcError(body.id, -32600, "Unsupported MCP-Protocol-Version"),
      protocolVersion: LATEST_PROTOCOL_VERSION,
    };
  }

  if (body.method === "notifications/initialized" && isNotification) {
    return { status: 202, body: null, protocolVersion };
  }

  if (body.method === "initialize") {
    const capabilities = body.params?.capabilities;
    const clientInfo = body.params?.clientInfo;
    if (
      !body.params ||
      typeof body.params !== "object" ||
      !capabilities ||
      typeof capabilities !== "object" ||
      !clientInfo ||
      typeof clientInfo.name !== "string" ||
      typeof clientInfo.version !== "string"
    ) {
      return {
        status: 400,
        body: jsonRpcError(body.id, -32602, "Invalid initialize parameters"),
        protocolVersion,
      };
    }
    return {
      status: 200,
      body: jsonRpcResult(body.id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: SERVER_NAME,
          title: "Tycoons Property Search",
          version: SERVER_VERSION,
          websiteUrl: SITE_URL,
        },
        instructions:
          "Search exact matches first, label alternatives and their differences, and reconfirm time-sensitive property terms with Tycoons Investments.",
      }),
      protocolVersion,
    };
  }

  if (body.method === "ping") {
    return {
      status: 200,
      body: jsonRpcResult(body.id, {}),
      protocolVersion,
    };
  }

  if (body.method === "tools/list") {
    return {
      status: 200,
      body: jsonRpcResult(body.id, { tools: TOOL_DEFINITIONS }),
      protocolVersion,
    };
  }

  if (body.method === "tools/call") {
    const name = cleanText(body.params?.name, 100);
    const handler = Object.hasOwn(TOOL_HANDLERS, name) ? TOOL_HANDLERS[name] : null;
    if (!handler) {
      reportToolOutcome(request, name, "error", "unknown_tool");
      return {
        status: 200,
        body: jsonRpcResult(body.id, toolError(new ToolInputError("Unknown tool"))),
        protocolVersion,
      };
    }
    const toolArgs = body.params?.arguments ?? {};
    const started = performance.now();
    const linked = Boolean(process.env.TYCOONS_BRAIN_URL || process.env.BRAIN_KEY_FILTER || process.env.BRAIN_KEY_WEBSITE);
    const usage = {
      // A channel label for usage reporting only; never an authorization decision.
      channel: request.headers.get("X-Tycoons-Channel") === "webmcp" ? "webmcp" : "mcp",
      tool: name,
      // Preserve #314's monthly-budget privacy behavior across both transports.
      query: linked ? undefined : name === "search_properties" && typeof toolArgs?.query === "string"
        && parseSearchQuery(cleanText(toolArgs.query)).monthlyInstallmentMax !== null
        ? undefined : toolArgs?.query ?? toolArgs?.request,
      client: linked ? undefined : request.headers.get("user-agent"),
      pagePath: linked ? undefined : "/mcp",
    };
    // Monotonic tool execution time excludes the logging request. This
    // presentation flag does not identify a customer or a particular app.
    const activations = {};
    const measurement = reason => linked ? {
      activations,
      elapsedMs: Math.max(0, Math.round(performance.now() - started)),
      reason, voice: request.headers.get("X-Tycoons-Channel") === "voice",
    } : undefined;
    try {
      // A presentation hint only. It never affects access or eligibility.
      const voice = request.headers.get("X-Tycoons-Channel") === "voice" &&
        (name === "get_property_details" || name === "search_properties");
      const result = await reviewedTool(() => voice ? handler(toolArgs, { voice }) : handler(toolArgs), activations);
      const degraded = detailDegradation(name, result);
      if (degraded) reportToolOutcome(request, name, "degraded", degraded);
      await logToolCall(context, { ...usage, ok: true, resultCount: agentResultCount(result), measurement: measurement(degraded ?? "ok") });
      return {
        status: 200,
        body: jsonRpcResult(body.id, toolResult(result)),
        tool: name,
        protocolVersion,
      };
    } catch (error) {
      const reason = error instanceof ToolReadError ? "inventory_read_failed" :
        error instanceof ToolInputError && INPUT_REASONS.has(error.reason) ? error.reason : "internal_error";
      reportToolOutcome(request, name, "error", reason);
      await logToolCall(context, { ...usage, ok: false, measurement: measurement(reason) });
      return {
        status: 200,
        body: jsonRpcResult(body.id, toolError(error instanceof ToolInputError || error instanceof ToolReadError ? error : new Error("Tool execution failed. Try again."))),
        tool: name,
        protocolVersion,
      };
    }
  }

  if (isNotification) {
    return { status: 202, body: null, protocolVersion };
  }

  return {
    status: 200,
    body: jsonRpcError(body.id, -32601, "Method not found"),
    protocolVersion,
  };
}

export default async function mcp(request, context) {
  const origin = validateOrigin(request);
  if (!origin.ok) {
    return new Response(
      JSON.stringify(jsonRpcError(null, -32600, "Origin not allowed")),
      {
        status: 403,
        headers: responseHeaders(request),
      },
    );
  }

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: responseHeaders(request),
    });
  }

  if (request.method !== "POST") {
    return new Response(
      JSON.stringify(jsonRpcError(null, -32600, "Only POST is supported")),
      {
        status: 405,
        headers: {
          ...responseHeaders(request),
          Allow: "POST, OPTIONS",
        },
      },
    );
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return new Response(
      JSON.stringify(jsonRpcError(null, -32600, "Content-Type must be application/json")),
      {
        status: 415,
        headers: responseHeaders(request),
      },
    );
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return new Response(
      JSON.stringify(jsonRpcError(null, -32600, "Request body is too large")),
      {
        status: 413,
        headers: responseHeaders(request),
      },
    );
  }

  let text;
  try {
    text = await request.text();
  } catch {
    text = "";
  }
  if (!text || Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
    return new Response(
      JSON.stringify(jsonRpcError(null, -32700, text ? "Request body is too large" : "Empty request body")),
      {
        status: text ? 413 : 400,
        headers: responseHeaders(request),
      },
    );
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(
      JSON.stringify(jsonRpcError(null, -32700, "Parse error")),
      {
        status: 400,
        headers: responseHeaders(request),
      },
    );
  }

  const result = await handleRpc(request, body, context);
  const headers = responseHeaders(request, result.protocolVersion);
  const revision = buildRevision || process.env.COMMIT_REF;
  if ((result.tool === "search_properties" || result.tool === "get_property_details") &&
      /^(?!0{40}$)[0-9a-f]{40}$/.test(revision)) {
    headers["X-Tycoons-Site-Revision"] = revision;
  }
  return new Response(result.body === null ? null : JSON.stringify(result.body), {
    status: result.status,
    headers,
  });
}

export const config = {
  path: "/mcp",
  rateLimit: {
    windowLimit: 60,
    windowSize: 60,
    aggregateBy: ["ip", "domain"],
  },
};
