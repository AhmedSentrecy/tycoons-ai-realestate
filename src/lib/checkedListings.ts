import { useEffect, useMemo, useState } from "react";
import type { PaymentWindow } from "../../netlify/functions/_payment-window.cjs";
import { listingScope, sameListing } from "../../netlify/functions/_inventory-facts.cjs";
import { brainLinked } from "./brainLinked";
import { evidenceGeneration, watchEvidence, evidenceAvailable } from "./evidenceRefresh";
import type { GroupedResult } from "./searchDisplay";

export type UnitClaim = {
  scope:"project"|"phase"; statement:string; phase?:string;
  evidence:{confirmedAt:string; sourceType:"whatsapp"|"owner"};
};

type Candidate = { id: string; starting_price: number };

// Never combine a price read and a payment read for different versions.
async function readListing(unitId: string, price: number, expected: object, detail = false) {
  const generation = evidenceGeneration();
  if (!evidenceAvailable()) throw Error("Unit verification unavailable");
  const response = await fetch(`/.netlify/functions/unit-payment?id=${encodeURIComponent(unitId)}${detail && brainLinked ? "&view=detail" : ""}`, {
    headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error("Unit verification unavailable");
  const body = await response.json();
  if (!evidenceAvailable() || generation !== evidenceGeneration() || body?.listing_verified !== true || body.price !== price ||
      ((brainLinked || body.listing != null) && !sameListing(expected, body.listing))) throw Error("Unit changed");
  const amount = body.listing?.price_per_sqm_egp;
  const priceDate = body.data_provenance?.source_date;
  const claims: UnitClaim[] = detail && brainLinked && Array.isArray(body.reviewed_facts)
    ? body.reviewed_facts.filter((row:UnitClaim) => row?.statement && row.evidence?.confirmedAt &&
        (row.scope === "project" || row.scope === "phase" && row.phase && row.phase === body.listing.phase)) : [];
  return { claims, projectSlug:String(body.listing?.project_slug ?? ""), payment: body.payment && Array.isArray(body.payment.base) ? body.payment as PaymentWindow : null,
    perMetre: Number.isSafeInteger(amount) && amount > 0 ? Number(amount) : null,
    priceDate: typeof priceDate === "string" ? priceDate : "" };
}

export function loadUnitEvidence(unitId: string, price: number, expected: object) {
  return readListing(unitId, price, expected, true);
}

export async function loadUnitPayment(unitId: string, price: number, expected: object): Promise<PaymentWindow | null> {
  return (await readListing(unitId, price, expected)).payment;
}

// Only check the rows used by this view. Never verify an entire inventory
// in order to display a single price. Share only requests still in flight.
type Checked = Awaited<ReturnType<typeof readListing>>;
const pending = new Map<string, Promise<Checked | null>>();
const waiting: (() => void)[] = [];
let active = 0;
async function confirm(row: Candidate, signal?: AbortSignal): Promise<Checked | null> {
  if (signal?.aborted || !row.id || !Number.isFinite(row.starting_price) || row.starting_price <= 0) return null;
  const key = JSON.stringify([evidenceGeneration(), listingScope(row), row.starting_price]);
  const existing = pending.get(key);
  if (existing) return existing;
  if (active >= 4) await new Promise<void>(resolve => { waiting.push(resolve); });
  else active++;
  try {
    if (signal?.aborted) return null;
    const shared = pending.get(key);
    if (shared) return await shared;
    const promise = readListing(row.id, row.starting_price, row).catch(() => null);
    pending.set(key, promise);
    try { return await promise; }
    finally { if (pending.get(key) === promise) pending.delete(key); }
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

async function checkedRows<T extends Candidate>(rows: T[], signal?: AbortSignal) {
  const generation = evidenceGeneration();
  const checks = await Promise.all(rows.map(row => confirm(row, signal)));
  const facts = new Map<T,Pick<Checked,"perMetre" | "priceDate">>();
  if (!signal?.aborted && generation === evidenceGeneration()) {
    checks.forEach((hit,i) => { if (hit) facts.set(rows[i],{perMetre:hit.perMetre, priceDate:hit.priceDate}); });
  }
  return {ready:rows.filter(row => facts.has(row)), facts};
}

export async function checkedListings<T extends Candidate>(rows: T[], signal?: AbortSignal): Promise<T[]> {
  return (await checkedRows(rows,signal)).ready;
}

// The caller owns the selection. A different render, failed check, loss of
// connectivity or leaving the page must not carry the preceding price over.
export function useCheckedListings<T extends Candidate>(rows: T[]) {
  const [state, setState] = useState<({source:T[]} & Awaited<ReturnType<typeof checkedRows<T>>>) | null>(null);
  useEffect(() => {
    if (!rows.length) return;
    let request: AbortController | undefined;
    const dismiss = () => {
      request?.abort();
      setState({ source:rows, ready:[], facts:new Map() });
    };
    const refresh = () => {
      request?.abort();
      if (navigator.onLine === false || document.hidden) { dismiss(); return; }
      const controller = new AbortController();
      request = controller;
      setState(null);
      void checkedRows(rows, controller.signal).then(verified => {
        if (!controller.signal.aborted) setState({ source:rows, ...verified });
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
  return { ready, facts:state?.source === rows ? state.facts : undefined, checking: rows.length > 0 && state?.source !== rows };
}

export function useGroupPrices(group: GroupedResult) {
  const rows = useMemo(() => [...new Set([group.minUnit,group.maxUnit,group.best.unit])], [group]);
  const { ready, checking } = useCheckedListings(rows);
  return { range: ready.includes(group.minUnit) && ready.includes(group.maxUnit),
    best: ready.includes(group.best.unit), minimum: ready.includes(group.minUnit),
    message: checking ? "بنتأكد من السعر…" : "السعر يحتاج تأكيد" };
}
