import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { verifiedPayment, verifiedWording, verifyMonthlySearch } from "@/lib/monthlySearch";
import { brainLinked } from "@/lib/brainLinked";
import { checkUnitPayment, currentUnitDetails, mentionsPayment, paymentRequest } from "@/lib/unitPaymentQuote";
import { containsContact } from "@/lib/voiceSearch";
import { inventoryFreshness, inventoryUnitId, useInventory } from "@/lib/inventory";
import { searchInventory, type RankedInventoryUnit, type SearchOutput } from "@/lib/propertySearch";

const EMPTY_RESULTS: SearchOutput = {
  query: "",
  interpreted: "",
  exact: [],
  alternatives: [],
  totalExact: 0,
  totalAlternatives: 0,
  criteria: {
    regionLabel: "",
    regionTerms: [],
    unitType: "",
    typeAliases: [],
    budgetMax: null,
    budgetMode: "max",
    bedrooms: null,
    areaMin: null,
    areaMax: null,
    immediateDelivery: false,
    deliveryYearsMax: null,
    installmentsYearsMin: null,
    downPaymentMax: null,
    downPaymentCashMax: null,
    monthlyInstallmentMax: null,
    finishing: "",
    freeTokens: [],
  },
};

let lastVoicePayload: Record<string, unknown> = {
  exact_count: 0,
  alternative_count: 0,
  options: [],
};

function promoteStructuredMatches(result: SearchOutput): SearchOutput {
  const promoted = result.alternatives.filter((item) => item.differences.length === 0);
  if (!promoted.length) return result;
  const promotedKeys = new Set(promoted.map((item) => item.unit.project_name + item.unit.unit_type + item.unit.starting_price));
  return {
    ...result,
    exact: [...result.exact, ...promoted.map((item) => ({ ...item, exact: true }))].slice(0, 16),
    alternatives: result.alternatives.filter(
      (item) => !promotedKeys.has(item.unit.project_name + item.unit.unit_type + item.unit.starting_price),
    ),
    totalExact: result.totalExact + promoted.length,
    totalAlternatives: Math.max(0, result.totalAlternatives - promoted.length),
  };
}

export function optionPayload(item: RankedInventoryUnit) {
  return {
    match: item.exact ? "exact" : "alternative",
    unit_id: inventoryUnitId(item.unit),
    project: item.unit.project_name,
    developer: item.unit.developer,
    location: item.unit.location,
    unit_type: item.unit.unit_type,
    bedrooms: item.unit.bedrooms_text,
    area_sqm: item.unit.area_sqm,
    starting_price_egp: item.unit.starting_price,
    delivery: item.unit.delivery_text,
    finishing: item.unit.finishing,
    availability: item.unit.availability_status,
    project_slug: item.unit.project_slug || null,
    project_url: item.unit.project_slug ? `/projects/${item.unit.project_slug}` : null,
    reasons: item.matchReasons.filter(text => !mentionsPayment(text)),
    differences: item.differences.filter(text => !mentionsPayment(text)),
    payment: verifiedPayment(item),
    ...(brainLinked ? verifiedWording(item) : {}),
  };
}

export function voicePayload(result: SearchOutput): Record<string, unknown> {
  const options = [...result.exact, ...result.alternatives]
    .filter(item => !brainLinked || verifiedWording(item)).slice(0, 3).map(optionPayload);
  return {
    ...(result.criteria.monthlyInstallmentMax === null ? { search_request: result.query } : {}),
    exact_count: result.totalExact,
    alternative_count: result.totalAlternatives,
    options,
    instruction: result.criteria.clarification
      ? `Ask only this clarification, with no quote: ${result.criteria.clarification.question}`
      : brainLinked ? (options.length ? "Only the listed results were checked." : "No verified selection.")
      : options.length
      ? "Mention only these options and clearly distinguish exact matches from alternatives."
      : "No close result was found. Ask the client to continue on WhatsApp.",
  };
}

export function runSearch(units: ReturnType<typeof useInventory>["units"], query: string): SearchOutput {
  const result = searchInventory(units, query);
  return result.criteria.monthlyInstallmentMax === null ? promoteStructuredMatches(result) : result;
}

export async function searchInventoryForVoice(
  units: ReturnType<typeof useInventory>["units"], query: string, signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const empty = { exact_count: 0, alternative_count: 0, options: [] };
  lastVoicePayload = empty;
  const clean = query.trim();
  if (clean.length < 2 || clean.length > 300 || containsContact(clean)) {
    return { ...empty, instruction: "Ask again using property criteria only, without contact details." };
  }
  signal?.throwIfAborted();
  const local = runSearch(units, clean);
  if (local.criteria.clarification) return voicePayload(local);
  // A budget by monthly installment is verified by the same server shortlist.
  if (local.criteria.monthlyInstallmentMax !== null) {
    const result = await verifyMonthlySearch(local, signal, brainLinked);
    signal?.throwIfAborted();
    if (!result.exact.length && !result.alternatives.length) {
      return { ...empty, instruction: "No verified selection can be quoted. Ask one property question or offer a recheck; do not claim no units exist." };
    }
    return { ...voicePayload(result), inventory: inventoryFreshness(units) };
  }
  // Payment-only questions need exactly one unit, including a unique public ID
  // across the whole browser snapshot (not just the ranked shortlist).
  if (mentionsPayment(clean)) {
    const selected = local.totalExact === 1 ? local.exact[0] : null;
    if (!selected || units.filter(unit => inventoryUnitId(unit) === inventoryUnitId(selected.unit)).length !== 1) {
      return { ...empty, instruction: "Ask which unit and phase the client means before quoting terms." };
    }
    const details = await currentUnitDetails(selected.unit, signal, brainLinked);
    const payment = details?.checked.quote;
    signal?.throwIfAborted();
    if (!payment || (brainLinked && !details?.checked.wording)) return { ...empty, instruction: "The unit schedule could not be verified. Do not quote an amount." };
    return {
      exact_count: 1, alternative_count: 0, options: [{ ...optionPayload(selected), ...details?.checked.wording, payment }],
      instruction: "Use only this unit's verified payment text. Give an estimate only if expressly requested.",
    };
  }
  // Ordinary voice searches must not quote the browser's cached price. Use
  // the server's order and match labels; reconcile IDs against the complete
  // browser snapshot solely for project links and project expert enrichment.
  const data = await paymentRequest("search_properties", { query: clean, limit: 8 }, signal, brainLinked);
  signal?.throwIfAborted();
  const rows = data?.results;
  const unavailable = { ...empty, instruction: "Could not verify this selection. Do not quote a price or offer; do not claim that no units exist." };
  if (data?.query !== clean || !Array.isArray(rows) || rows.length > 8) return unavailable;
  const options: Array<ReturnType<typeof optionPayload> & {
    reviewed_facts?: unknown[]; project_expert?: object;
  }> = [];

  for (const value of rows) {
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const candidates = units.filter(unit => inventoryUnitId(unit) === row.unit_id);
    if (candidates.length !== 1 || rows.filter(item => item?.unit_id === row.unit_id).length !== 1) continue;
    const unit = candidates[0];
    const shortlist = await checkUnitPayment(unit, row);
    signal?.throwIfAborted();
    if (!shortlist || row.finishing !== unit.finishing || !["exact", "alternative"].includes(String(row.match))) continue;
    // Re-read the selected project before quoting a unit, even if the
    // previous search row still looks valid. Do not reuse its older price.
    const scoped: boolean = brainLinked && !options.length && row.match === "exact";
    const details = scoped ? await currentUnitDetails(unit, signal, brainLinked) : null;
    signal?.throwIfAborted();
    if (scoped && (!details || details.property.finishing !== unit.finishing)) continue;
    const checked = details?.checked ?? shortlist;
    if (brainLinked && !checked.wording) continue;
    const item: RankedInventoryUnit = {
      unit, score: 0, exact: row.match === "exact", matchReasons: [], differences: [], paymentEstimate: null,
    };
    options.push({
      ...optionPayload(item),
      ...checked.wording,
      payment: checked.quote?.kind === "confirmed" ? checked.quote : undefined,
      // Same fresh projection as WhatsApp and staff. Never enrich from local advertising.
      ...(details?.project?.facts.length ? { reviewed_facts: details.project.facts } : {}),
      ...(details?.project && Object.keys(details.project.expert).length ? { project_expert: details.project.expert } : {}),
      ...(!brainLinked && row.project_expert && typeof row.project_expert === "object" ? { project_expert: row.project_expert } : {}),
    });
    if (options.length === 3) break;
  }
  if (!options.length) return unavailable;
  const payload = {
    search_request: clean, exact_count: options.filter(item => item.match === "exact").length,
    alternative_count: options.filter(item => item.match === "alternative").length, options,
    inventory: inventoryFreshness(units),
    instruction: brainLinked ? "Counts cover only the checked selection." :
      "Recommend one checked option. Counts cover only the returned selection; not the whole inventory.",
  };
  lastVoicePayload = payload;
  return payload;
}

export function getLastSearchVoicePayload(): Record<string, unknown> {
  return lastVoicePayload;
}

export function usePropertySearch() {
  const inventory = useInventory();
  const ensureFresh = inventory.ensureFresh;
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState<{ query: string } | null>(null);
  const generation = useRef(0);
  const source = useMemo(() => ({
    result: submitted && inventory.units.length ? runSearch(inventory.units, submitted.query) : EMPTY_RESULTS,
  }), [inventory.units, submitted]);
  const [checked, setChecked] = useState<{ source: typeof source; result: SearchOutput } | null>(null);
  const results = checked?.source === source ? checked.result : source.result;
  useEffect(() => {
    if (source.result.criteria.monthlyInstallmentMax === null || source.result.criteria.clarification) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    void verifyMonthlySearch(source.result, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setChecked({ source, result });
      timer = setTimeout(() => setChecked(null), 60_000);
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [source]);

  const search = useCallback(
    (value?: string): SearchOutput | null => {
      const finalQuery = (value ?? query).trim();
      if (!finalQuery) return null;
      generation.current++;
      setQuery(finalQuery);
      setSubmitted({ query: finalQuery });
      if (!inventory.units.length) return null;
      const result = runSearch(inventory.units, finalQuery);
      if (result.criteria.monthlyInstallmentMax === null) lastVoicePayload = voicePayload(result);
      return result;
    },
    [inventory.units, query],
  );

  const clear = useCallback(() => {
    generation.current++;
    setQuery("");
    setSubmitted(null);
    lastVoicePayload = { exact_count: 0, alternative_count: 0, options: [] };
  }, []);

  const searchFresh = useCallback(async (value: string): Promise<SearchOutput | null> => {
    const finalQuery = value.trim();
    if (!finalQuery) return null;
    const request = ++generation.current;
    const units = await ensureFresh();
    if (request !== generation.current) return null;
    setQuery(finalQuery); setSubmitted({ query: finalQuery });
    const result = runSearch(units, finalQuery);
    if (result.criteria.monthlyInstallmentMax === null) {
      lastVoicePayload = { ...voicePayload(result), inventory: inventoryFreshness(units) };
    }
    return result;
  }, [ensureFresh]);

  return {
    query,
    setQuery,
    results,
    hasSearched: submitted !== null,
    search,
    searchFresh,
    clear,
    inventory,
  };
}
