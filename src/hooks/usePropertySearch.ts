import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { verifiedPayment, verifyMonthlySearch } from "@/lib/monthlySearch";
import { mentionsPayment, resolveUnitPayment } from "@/lib/unitPaymentQuote";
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
  };
}

export function voicePayload(result: SearchOutput): Record<string, unknown> {
  const options = [...result.exact, ...result.alternatives].slice(0, 3).map(optionPayload);
  return {
    ...(result.criteria.monthlyInstallmentMax === null ? { search_request: result.query } : {}),
    exact_count: result.totalExact,
    alternative_count: result.totalAlternatives,
    options,
    instruction: result.criteria.clarification
      ? `Ask only this clarification, with no quote: ${result.criteria.clarification.question}`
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
  const result = await verifyMonthlySearch(runSearch(units, query), signal);
  signal?.throwIfAborted();
  // A direct question without a monthly limit can use a single unambiguous
  // result. Never quote a project-wide plan or guess which layout was meant.
  if (!result.criteria.clarification && result.criteria.monthlyInstallmentMax === null && mentionsPayment(query)) {
    lastVoicePayload = { exact_count: 0, alternative_count: 0, options: [] };
    const selected = result.totalExact === 1 ? result.exact[0] : null;
    if (!selected) return { ...lastVoicePayload, instruction: "Ask which unit and phase the client means before quoting terms." };
    const payment = await resolveUnitPayment(selected.unit, signal);
    signal?.throwIfAborted();
    if (!payment) return { ...lastVoicePayload, instruction: "The unit schedule could not be verified. Do not quote an amount." };
    return {
      exact_count: 1, alternative_count: 0, options: [{ ...optionPayload(selected), payment }],
      instruction: "Use only this unit's verified payment text. Give an estimate only if expressly requested.",
    };
  }
  const payload = { ...voicePayload(result), inventory: inventoryFreshness(units) };
  lastVoicePayload = result.criteria.monthlyInstallmentMax === null ? payload : { exact_count: 0, alternative_count: 0, options: [] };
  // Never replace a unit's verified payment with a project-wide plan.
  if (result.criteria.clarification || result.criteria.monthlyInstallmentMax !== null) return payload;
  const { withVoiceOffers } = await import("@/lib/voiceOffers");
  return withVoiceOffers(payload);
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
