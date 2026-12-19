import { inventoryUnitId, type InventoryUnit } from "@/lib/inventory";
import { applyMonthlyChecks, type RankedInventoryUnit, type SearchOutput } from "@/lib/propertySearch";
import { checkUnitPayment, paymentRequest, type PriceWording, type UnitPaymentQuote } from "@/lib/unitPaymentQuote";

type CheckedItem = RankedInventoryUnit & { verifiedPayment?: UnitPaymentQuote; wording?: PriceWording };
export function verifiedWording(item: RankedInventoryUnit) {
  return (item as CheckedItem).wording;
}
export function verifiedPayment(item: RankedInventoryUnit): UnitPaymentQuote | undefined {
  return (item as CheckedItem).verifiedPayment;
}

// Voice can open the results page while it is resolving the same shortlist.
// Share only the in-flight read for this inventory snapshot, never its answer.
type Read = { promise: ReturnType<typeof paymentRequest>; controller: AbortController; readers: number };
const screenReads = new WeakMap<SearchOutput, Read>();
const voiceReads = new WeakMap<SearchOutput, Read>();

async function readShortlist(result: SearchOutput, signal?: AbortSignal, voice = false) {
  const pending = voice ? voiceReads : screenReads;
  let read = pending.get(result);
  if (!read) {
    const controller = new AbortController();
    const promise = Promise.resolve().then(() =>
      paymentRequest("search_properties", { query: result.query.trim(), limit: 8 }, controller.signal, voice));
    read = { promise, controller, readers: 0 };
    pending.set(result, read);
  }
  const task = read;
  task.readers++;
  const release = () => {
    if (--task.readers === 0) {
      pending.delete(result);
      if (signal?.aborted) task.controller.abort();
    }
  };
  signal?.addEventListener("abort", release, { once: true });
  try {
    return await task.promise;
  } finally {
    signal?.removeEventListener("abort", release);
    if (!signal?.aborted) release();
  }
}

export async function verifyMonthlySearch(result: SearchOutput, signal?: AbortSignal, voice = false): Promise<SearchOutput> {
  if (result.criteria.monthlyInstallmentMax === null || result.criteria.clarification) return result;
  const candidates = [...result.exact, ...result.alternatives];
  const query = result.query.trim();
  const amounts = new Map<InventoryUnit, number>();
  const provisional = () => applyMonthlyChecks(result, amounts);
  // Keep contact details out of the lookup. A malformed or failed request
  // must not turn an unverified alternative into a monthly match.
  if (signal?.aborted || !candidates.length || query.length > 300 || query.length < 2
    || /@|(?:[0-9٠-٩۰-۹][\s().-]*){10}/.test(query)) return provisional();
  const data = await readShortlist(result, signal, voice);
  const rows = data?.results;
  if (signal?.aborted || data?.query !== query || !Array.isArray(rows) || rows.length > 8) return provisional();

  const removed = new Set<InventoryUnit>();
  const quotes = new Map<InventoryUnit, UnitPaymentQuote>();
  const wordings = new Map<InventoryUnit, PriceWording>();
  for (const { unit } of candidates) {
    const id = inventoryUnitId(unit);
    const found = rows.filter(row => row?.unit_id === id);
    const unique = candidates.filter(item => inventoryUnitId(item.unit) === id).length === 1;
    const checked = unique && found.length === 1 ? await checkUnitPayment(unit, found[0]) : null;
    if (signal?.aborted) return applyMonthlyChecks(result, new Map());
    if (!checked) removed.add(unit);
    if (checked?.monthly) amounts.set(unit, checked.monthly);
    if (checked?.quote) quotes.set(unit, checked.quote);
    if (checked?.wording) wordings.set(unit, checked.wording);
  }
  const checked = applyMonthlyChecks(result, amounts, removed);
  const attach = (item: RankedInventoryUnit): CheckedItem => ({ ...item, verifiedPayment: quotes.get(item.unit), wording: wordings.get(item.unit) });
  return { ...checked, exact: checked.exact.map(attach), alternatives: checked.alternatives.map(attach) };
}
