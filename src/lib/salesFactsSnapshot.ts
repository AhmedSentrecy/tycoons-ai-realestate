import type { NumbersFaqFact } from "../../netlify/functions/_numbers-faq.cjs";

type Fact = NumbersFaqFact & { project_id: string };
export type FactsMap = Map<string, Fact[]>;

/** Coalesce reads within one Cairo calendar day. A failed read is not an empty
 * successful snapshot; let a later visit retry. A late previous-day response
 * can only resolve its own callers, never replace the newer cached promise. */
export function createSalesFactsLoader(read: () => Promise<unknown>) {
  let cached: { day: string; promise: Promise<FactsMap> } | undefined;
  return function load(day: string): Promise<FactsMap> {
    if (cached?.day === day) return cached.promise;
    const promise = Promise.resolve().then(read).then(rows => {
      if (!Array.isArray(rows)) throw new Error("Invalid sales facts response");
      const map: FactsMap = new Map();
      for (const row of rows) {
        if (!row || typeof row !== "object" || typeof row.project_id !== "string" || !row.project_id.trim()) continue;
        map.set(row.project_id, [...(map.get(row.project_id) ?? []), row as Fact]);
      }
      return map;
    }).catch(() => {
      if (cached?.promise === promise) cached = undefined;
      return new Map<string, Fact[]>();
    });
    cached = { day, promise };
    return promise;
  };
}
