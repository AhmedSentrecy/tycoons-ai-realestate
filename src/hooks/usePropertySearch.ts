import { useCallback, useMemo, useState } from "react";
import { inventoryFreshness, useInventory } from "@/lib/inventory";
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
    project: item.unit.project_name,
    developer: item.unit.developer,
    location: item.unit.location,
    unit_type: item.unit.unit_type,
    bedrooms: item.unit.bedrooms_text,
    area_sqm: item.unit.area_sqm,
    starting_price_egp: item.unit.starting_price,
    down_payment: item.unit.down_payment_text,
    installments: item.unit.installments_text,
    delivery: item.unit.delivery_text,
    finishing: item.unit.finishing,
    availability: item.unit.availability_status,
    project_slug: item.unit.project_slug || null,
    project_url: item.unit.project_slug ? `/projects/${item.unit.project_slug}` : null,
    reasons: item.matchReasons,
    differences: item.differences,
    estimated_monthly_installment_egp: item.paymentEstimate?.monthlyInstallment ?? null,
    estimated_down_payment_egp: item.paymentEstimate?.downPaymentValue ?? null,
  };
}

export function voicePayload(result: SearchOutput): Record<string, unknown> {
  const options = [...result.exact, ...result.alternatives].slice(0, 3).map(optionPayload);
  return {
    search_request: result.query,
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
  return promoteStructuredMatches(searchInventory(units, query));
}

export function searchInventoryForVoice(units: ReturnType<typeof useInventory>["units"], query: string): Record<string, unknown> {
  const result = runSearch(units, query);
  lastVoicePayload = { ...voicePayload(result), inventory: inventoryFreshness(units) };
  return lastVoicePayload;
}

export function getLastSearchVoicePayload(): Record<string, unknown> {
  return lastVoicePayload;
}

export function usePropertySearch() {
  const inventory = useInventory();
  const ensureFresh = inventory.ensureFresh;
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");

  const results = useMemo(
    () => (submitted.trim() && inventory.units.length ? runSearch(inventory.units, submitted) : EMPTY_RESULTS),
    [inventory.units, submitted],
  );

  const search = useCallback(
    (value?: string): SearchOutput | null => {
      const finalQuery = (value ?? query).trim();
      if (!finalQuery) return null;
      setQuery(finalQuery);
      setSubmitted(finalQuery);
      if (!inventory.units.length) return null;
      const result = runSearch(inventory.units, finalQuery);
      lastVoicePayload = voicePayload(result);
      return result;
    },
    [inventory.units, query],
  );

  const clear = useCallback(() => {
    setQuery("");
    setSubmitted("");
    lastVoicePayload = { exact_count: 0, alternative_count: 0, options: [] };
  }, []);

  const searchFresh = useCallback(async (value: string): Promise<SearchOutput | null> => {
    const finalQuery = value.trim();
    if (!finalQuery) return null;
    const units = await ensureFresh();
    setQuery(finalQuery); setSubmitted(finalQuery);
    const result = runSearch(units, finalQuery);
    lastVoicePayload = { ...voicePayload(result), inventory: inventoryFreshness(units) };
    return result;
  }, [ensureFresh]);

  return {
    query,
    setQuery,
    results,
    hasSearched: submitted.trim().length > 0,
    search,
    searchFresh,
    clear,
    inventory,
  };
}
