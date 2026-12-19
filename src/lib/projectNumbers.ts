import { useEffect, useMemo, useState } from "react";
import { numbersFaqReport, SALES_FACTS_PUBLIC_COLUMNS, cairoDay, type NumbersFaqItem } from "../../netlify/functions/_numbers-faq.cjs";
import { brainLinked } from "./brainLinked";
import { watchEvidence } from "./evidenceRefresh";
import type { InventoryUnit } from "./inventory";
import { currentProjectDetails, currentUnitDetails } from "./unitPaymentQuote";
import { projectExpertCard } from "./projectExperts";
import { createSalesFactsLoader, type FactsMap } from "./salesFactsSnapshot";

// «أسئلة بالأرقام» on the React project page — the same questions and answers as the pre-rendered page
// (scripts/lib/data-pages.cjs), from the same data: the expert card (Supabase project_experts, pulled at
// build) and the active sales facts (Supabase sales_facts_public, read live here).

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};
const SUPABASE_URL = viteEnv.VITE_SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

/** Public facts only. Do not request notes, raw URLs or internal reviewer information. */
const loadSalesFacts = createSalesFactsLoader(async () => {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/sales_facts_public?${new URLSearchParams({ select: SALES_FACTS_PUBLIC_COLUMNS, project_id: "not.is.null", limit: "3000" })}`,
    { cache: "no-store", headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" } },
  );
  if (!response.ok) throw new Error("Sales facts unavailable");
  return response.json();
});

type Read = NonNullable<Awaited<ReturnType<typeof currentUnitDetails>>>["project"];
const empty = { items: [] as NumbersFaqItem[], updated: "" };

type Scope = Pick<InventoryUnit, "project_name" | "project_id" | "developer" | "phase">;
type Snapshot = { key: InventoryUnit | string; project: Read; scope?: Scope };

// A page address is its own lookup. Never borrow the first available unit
// (or another project's card) to fill in a missing identity.
function useReviewedProject(key?: InventoryUnit | string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    if (!key || !brainLinked) return;
    const source = key;
    let pending: AbortController | undefined;
    const clear = () => { pending?.abort(); setSnapshot({key,project:null}); };
    const refresh = () => {
      clear();
      if (document.hidden || navigator.onLine === false) return;
      const request = new AbortController();
      pending = request;
      const read = async (): Promise<Snapshot> => {
        if (typeof source === "string") {
          const page = await currentProjectDetails(source, request.signal);
          return {key:source, project: page?.data ?? null, scope: page?.scope};
        }
        const details = await currentUnitDetails(source, request.signal);
        return {key:source, project:details?.project ?? null, scope:source};
      };
      void read().then(result => {
        if (!request.signal.aborted) setSnapshot(result);
      }).catch(() => { if (!request.signal.aborted) clear(); });
    };
    refresh();
    const unwatch = watchEvidence(refresh);
    window.addEventListener("offline", clear);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      pending?.abort();
      unwatch();
      window.removeEventListener("offline", clear);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key]);
  return snapshot && snapshot.key === key ? snapshot : null;
}

export function useProjectBrief(slug: string) {
  return useReviewedProject(slug);
}

function reviewedReport(unit: Scope, current: NonNullable<Read>) {
  const {rent, resale, developer_summary} = current.expert;
  // Render the same pre-approved ranges. No projection of card plans, offers
  // or yield examples. A card version is not the update date of the market.
  const {items} = numbersFaqReport({projectName: unit.project_name, developer: unit.developer,
    projectId: unit.project_id, card:{rent, resale, developer_summary}});
  const labels: Record<string, string> = {
    ...(unit.phase ? {phase: "معلومات تخص مرحلة " + unit.phase} : {}),
    project: "معلومات عن " + unit.project_name,
    developer: "معلومات عن " + unit.developer,
    company: "معلومات عن تايكونز",
  };
  for (const [scope, question] of Object.entries(labels)) {
    const lines = current.facts.filter(x => x?.scope === scope && (scope !== "phase" || x.phase === unit.phase) &&
      x.evidence?.confirmedAt &&
      typeof x.statement === "string").map(x => x.statement);
    if (lines.length) items.push({ question, answer: lines.join(". ") });
  }
  return {items, updated:""};
}

export function useReviewedReport(unit?: InventoryUnit) {
  const current = useReviewedProject(unit);
  return useMemo(() => unit && current?.project ? reviewedReport(unit, current.project) : empty, [unit, current]);
}

export function useProjectNumbers(input: { brief?: Snapshot | null; unit?: InventoryUnit; projectId?: string | null; slug?: string | null; projectName: string; developer?: string | null }): { items: NumbersFaqItem[]; updated: string } {
  const current = useReviewedReport(input.brief === undefined ? input.unit : undefined);
  const page = input.brief;
  const [day, setDay] = useState(() => cairoDay());
  const [snapshot, setSnapshot] = useState<{ day: string; map: FactsMap } | null>(null);
  useEffect(() => {
    if (brainLinked) return;
    const checkDay = () => setDay(cairoDay());
    const timer = window.setInterval(checkDay, 60_000);
    window.addEventListener("focus", checkDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", checkDay);
    };
  }, []);
  useEffect(() => {
    if (brainLinked) return;
    let active = true;
    void loadSalesFacts(day).then((map) => { if (active) setSnapshot({ day, map }); });
    return () => { active = false; };
  }, [day]);
  const { projectId, slug, projectName, developer } = input;
  return useMemo(() => {
    if (brainLinked) return page?.scope && page.project ? reviewedReport(page.scope, page.project) : current;
    const card = projectExpertCard(slug);
    const facts = (projectId && snapshot?.day === day && snapshot.map.get(projectId)) || [];
    return numbersFaqReport({ projectId: projectId || null, projectName, developer, card, facts });
  }, [snapshot, day, projectId, slug, projectName, developer, current, page]);
}
