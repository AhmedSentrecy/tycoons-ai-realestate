import { useEffect, useMemo, useState } from "react";
import type { PaymentWindow } from "../../netlify/functions/_payment-window.cjs";
import { listingScope, sameListing } from "../../netlify/functions/_inventory-facts.cjs";
import { brainLinked } from "./brainLinked";
import { evidenceGeneration, watchEvidence, evidenceAvailable } from "./evidenceRefresh";
import type { GroupedResult } from "./searchDisplay";

type Candidate = { id: string; starting_price: number };

// Never combine a price read and a payment read for different versions.
export async function loadUnitPayment(unitId: string, price: number, expected: object): Promise<PaymentWindow | null> {
  const generation = evidenceGeneration();
  if (!evidenceAvailable()) throw Error("Unit verification unavailable");
  const response = await fetch(`/.netlify/functions/unit-payment?id=${encodeURIComponent(unitId)}`, {
    headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error("Unit verification unavailable");
  const body = await response.json();
  if (!evidenceAvailable() || generation !== evidenceGeneration() || body?.listing_verified !== true || body.price !== price ||
      ((brainLinked || body.listing != null) && !sameListing(expected, body.listing))) throw Error("Unit changed");
  return body.payment && Array.isArray(body.payment.base) ? body.payment : null;
}

// Only check the rows used by this view. Never verify an entire inventory
// in order to display a single price. Share only requests still in flight.
const pending = new Map<string, Promise<boolean>>();
const waiting: (() => void)[] = [];
let active = 0;
async function confirm(row: Candidate, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted || !row.id || !Number.isFinite(row.starting_price) || row.starting_price <= 0) return false;
  const key = JSON.stringify([evidenceGeneration(), listingScope(row), row.starting_price]);
  const existing = pending.get(key);
  if (existing) return existing;
  if (active >= 4) await new Promise<void>(resolve => { waiting.push(resolve); });
  else active++;
  try {
    if (signal?.aborted) return false;
    const shared = pending.get(key);
    if (shared) return await shared;
    const promise = loadUnitPayment(row.id, row.starting_price, row).then(() => true, () => false);
    pending.set(key, promise);
    try { return await promise; }
    finally { if (pending.get(key) === promise) pending.delete(key); }
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

export async function checkedListings<T extends Candidate>(rows: T[], signal?: AbortSignal): Promise<T[]> {
  const generation = evidenceGeneration();
  const checks = await Promise.all(rows.map(row => confirm(row, signal)));
  return signal?.aborted || generation !== evidenceGeneration() ? [] : rows.filter((_, index) => checks[index]);
}

// The caller owns the selection. A different render, failed check, loss of
// connectivity or leaving the page must not carry the preceding price over.
export function useCheckedListings<T extends Candidate>(rows: T[]) {
  const [state, setState] = useState<{ source:T[]; ready:T[] } | null>(null);
  useEffect(() => {
    if (!rows.length) return;
    let request: AbortController | undefined;
    const dismiss = () => {
      request?.abort();
      setState({ source:rows, ready:[] });
    };
    const refresh = () => {
      request?.abort();
      if (navigator.onLine === false || document.hidden) { dismiss(); return; }
      const controller = new AbortController();
      request = controller;
      setState(null);
      void checkedListings(rows, controller.signal).then(ready => {
        if (!controller.signal.aborted) setState({ source:rows, ready });
      });
    };
    refresh();
    const unwatch = watchEvidence(refresh);
    window.addEventListener("offline", dismiss);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      request?.abort();
      unwatch();
      window.removeEventListener("offline", dismiss);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [rows]);
  const ready = useMemo(() => state?.source === rows ? state.ready : [], [rows, state]);
  return { ready, checking: rows.length > 0 && state?.source !== rows };
}

export function useGroupPrices(group: GroupedResult) {
  const rows = useMemo(() => [...new Set([group.minUnit,group.maxUnit,group.best.unit])], [group]);
  const { ready, checking } = useCheckedListings(rows);
  return { range: ready.includes(group.minUnit) && ready.includes(group.maxUnit),
    best: ready.includes(group.best.unit), minimum: ready.includes(group.minUnit),
    message: checking ? "بنتأكد من السعر…" : "السعر يحتاج تأكيد" };
}
