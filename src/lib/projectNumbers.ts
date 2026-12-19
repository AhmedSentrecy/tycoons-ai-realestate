import { useEffect, useMemo, useState } from "react";
import { numbersFaqReport, SALES_FACTS_PUBLIC_COLUMNS, cairoDay, type NumbersFaqItem } from "../../netlify/functions/_numbers-faq.cjs";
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

export function useProjectNumbers(input: { projectId?: string | null; slug?: string | null; projectName: string; developer?: string | null }): { items: NumbersFaqItem[]; updated: string } {
  const [day, setDay] = useState(() => cairoDay());
  const [snapshot, setSnapshot] = useState<{ day: string; map: FactsMap } | null>(null);
  useEffect(() => {
    const checkDay = () => setDay(cairoDay());
    const timer = window.setInterval(checkDay, 60_000);
    window.addEventListener("focus", checkDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", checkDay);
    };
  }, []);
  useEffect(() => {
    let active = true;
    void loadSalesFacts(day).then((map) => { if (active) setSnapshot({ day, map }); });
    return () => { active = false; };
  }, [day]);
  const { projectId, slug, projectName, developer } = input;
  return useMemo(() => {
    const card = projectExpertCard(slug);
    const facts = (projectId && snapshot?.day === day && snapshot.map.get(projectId)) || [];
    return numbersFaqReport({ projectId: projectId || null, projectName, developer, card, facts });
  }, [snapshot, day, projectId, slug, projectName, developer]);
}
