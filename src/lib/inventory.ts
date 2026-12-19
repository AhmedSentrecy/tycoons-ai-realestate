import { evidenceGeneration, watchEvidence, evidenceAvailable } from "./evidenceRefresh";
import { useCallback, useEffect, useRef, useState } from "react";

import { publicUnit, canonicalProjectSlug } from "../../netlify/functions/_inventory-facts.cjs";

// Only public Supabase configuration. Never embed a server token in this module.
const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ??
  (typeof window === "undefined" ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env : undefined) ?? {};

const SUPABASE_URL =
  viteEnv.VITE_SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";
const CACHE_TTL_MS = 5 * 60 * 1000;
const PAGE_SIZE = 1000;

export function inventoryPageIsComplete(rawCount: number, pageSize = PAGE_SIZE): boolean {
  return rawCount < pageSize;
}

export function inventoryCacheIsFresh(expiresAt: number, now = Date.now()): boolean {
  return now < expiresAt;
}

export function inventoryRequestIsCurrent(requestGeneration: number, currentGeneration: number): boolean {
  return requestGeneration === currentGeneration;
}

export interface InventoryUnit {
  id: string;
  project_id: string;
  project_slug: string;
  phase?: string;
  project_name: string;
  developer: string;
  location: string;
  unit_type: string;
  bedrooms_text: string;
  area_sqm: number | null;
  starting_price: number;
  down_payment_text: string;
  installments_text: string;
  delivery_text: string;
  finishing: string;
  availability_status: string;
  description: string;
  image_url: string;
  gallery_urls: string;
  brochure_url: string;
  video_url: string;
  last_updated_at: string;
  source_type: string;
  images: string[];
}

export interface InventoryStats {
  units: number;
  projects: number;
  developers: number;
  locations: number;
  /** Latest unit price update (ISO), shown as "last updated" next to the live counts. */
  updatedAt?: string;
}

interface InventoryCache {
  units: InventoryUnit[];
  mcp?: McpInventory;
  fetchedAt: number;
  expiresAt: number;
  revision: string;
  sourceLastUpdatedAt: string;
}

let cache: InventoryCache | null = null;
let pending: { evidence: number; generation: number; promise: Promise<InventoryUnit[]> } | null = null;
let loadGeneration = 0;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function numberValue(value: unknown): number {
  const parsed = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseImages(imageUrl: string, galleryUrls: string): string[] {
  const urls = [
    imageUrl,
    ...galleryUrls
      .split(",")
      .map((url) => url.trim())
      .filter(Boolean),
  ].filter(Boolean);
  return [...new Set(urls)];
}

function normalizeUnit(row: Record<string, unknown>): InventoryUnit | null {
  const projectName = text(row.project_name);
  const unitType = text(row.unit_type);
  const startingPrice = numberValue(row.starting_price);
  if (!projectName || !unitType || startingPrice <= 0) return null;

  const imageUrl = text(row.image_url);
  const galleryUrls = text(row.gallery_urls);

  return {
    id: text(row.id),
    project_id: text(row.project_id),
    project_slug: "",
    phase: text(row.phase),
    project_name: projectName,
    developer: text(row.developer),
    location: text(row.location),
    unit_type: unitType,
    bedrooms_text: text(row.bedrooms_text),
    area_sqm: numberValue(row.area_sqm) || null,
    starting_price: startingPrice,
    down_payment_text: text(row.down_payment_text),
    installments_text: text(row.installments_text),
    delivery_text: text(row.delivery_text),
    finishing: text(row.finishing),
    availability_status: text(row.availability_status),
    description: text(row.description),
    image_url: imageUrl,
    gallery_urls: galleryUrls,
    brochure_url: text(row.brochure_url),
    video_url: text(row.video_url),
    last_updated_at: text(row.last_updated_at),
    source_type: "inventory",
    images: parseImages(imageUrl, galleryUrls),
  };
}

export function inventoryUnitKey(unit: InventoryUnit): string {
  return [
    unit.project_name,
    unit.developer,
    unit.unit_type,
    unit.bedrooms_text,
    unit.area_sqm ?? "",
    unit.starting_price,
  ]
    .join("|")
    .toLowerCase();
}

export function inventoryUnitId(unit: InventoryUnit): string {
  const value = inventoryUnitKey(unit);
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `unit_${(first >>> 0).toString(16).padStart(8, "0")}${(second >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

interface McpInventory {
  units: InventoryUnit[];
  byId: ReadonlyMap<string, InventoryUnit>;
  ambiguous: ReadonlyMap<string, string>;
}

// Do not echo row text in tool instructions. Ask only about a field that
// actually distinguishes every candidate, and never resolve by row order.
function ambiguityNotice(rows: InventoryUnit[]): string {
  const distinguishes = (field: "delivery_text" | "phase") => {
    const values = rows.map(row => row[field]?.trim().toLowerCase());
    return rows.length > 1 && values.every(Boolean) && new Set(values).size === rows.length;
  };
  const hint = distinguishes("delivery_text") ? "Ask once for the delivery date if unknown. "
    : distinguishes("phase") ? "Ask once for the project phase if unknown. " : "";
  return "Ambiguous unit_id. Do not quote or calculate. " + hint +
    "Run search_properties again. Require a unique ID before using any terms.";
}

// Build this once per full inventory snapshot, before search groups the
// cheapest units. Never rejoin a search result to a different source row.
// Share in-flight reads only. A completed list may contain an old price, a
// removed listing or a now ambiguous ID. Re-read it for each new MCP request.
export function currentInventory(): Promise<InventoryUnit[]> {
  return pending?.evidence === evidenceGeneration() ? pending.promise : loadInventory(true);
}

export async function loadMcpInventory(): Promise<McpInventory> {
  const all = await currentInventory();
  const current = cache?.units === all ? cache : null;
  if (current?.mcp) return current.mcp;

  const byId = new Map<string, InventoryUnit>();
  const conflicts = new Map<string, InventoryUnit[]>();
  for (const row of all) {
    const key = inventoryUnitId(row);
    const group = conflicts.get(key);
    if (group) {
      if (!row.id || !group.some(other => other.id === row.id)) group.push(row);
      continue;
    }
    const first = byId.get(key);
    if (!row.id || (first && first.id !== row.id)) {
      byId.delete(key);
      conflicts.set(key, first ? [first, row] : [row]);
    } else if (!first) {
      byId.set(key, row);
    }
  }
  const ambiguous = new Map<string, string>();
  for (const [key, rows] of conflicts) ambiguous.set(key, ambiguityNotice(rows));
  const index = { units: byId.size === all.length ? all : [...byId.values()], byId, ambiguous };
  if (current) current.mcp = index;
  return index;
}

export function fallbackImageFor(unit: InventoryUnit): string {
  const type = `${unit.unit_type} ${unit.location}`.toLowerCase();
  if (/chalet|cabin|شاليه|north coast|sahel|sokhna/.test(type)) return "/images/project-chalet.webp";
  if (/villa|ivilla|twin|town|فيلا/.test(type)) return "/images/project-villa.webp";
  if (/office|clinic|retail|shop|commercial|مكتب|عياده|محل/.test(type)) return "/images/region-capital.webp";
  if (/new cairo|mostakbal|القاهره|التجمع/.test(type)) return "/images/region-newcairo.webp";
  return "/images/project-apartment.webp";
}

export function inventoryStats(units: InventoryUnit[]): InventoryStats {
  return {
    units: units.length,
    projects: new Set(units.map((unit) => unit.project_name.toLowerCase())).size,
    developers: new Set(units.map((unit) => unit.developer.toLowerCase()).filter(Boolean)).size,
    locations: new Set(units.map((unit) => unit.location.toLowerCase()).filter(Boolean)).size,
    updatedAt: units.reduce((latest, unit) => (unit.last_updated_at > latest ? unit.last_updated_at : latest), ""),
  };
}

interface InventoryPage {
  units: InventoryUnit[];
  rawCount: number;
  lastId: string;
}

// Keep the server's whole sequential read inside the CRM's 10s request window.
// Browser connections keep their existing behavior. A failed page may use the
// one spare GET for this snapshot, without restarting earlier pages.
const INVENTORY_TIMEOUT_MS = 8_000;
interface ReadBudget {
  deadline: number;
  signal: AbortSignal;
  retried: boolean;
}

async function readUnitRows(url: string, budget?: ReadBudget): Promise<Record<string, unknown>[]> {
  for (;;) {
    let response: Response | undefined;
    try {
      response = await fetch(url, {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
        cache: "no-store", signal: budget?.signal,
      });
      if (!response.ok) throw new Error(`inventory ${response.status}`);
      return await response.json();
    } catch (error) {
      // Fetch rejects with TypeError on transport failures. Never retry invalid
      // JSON, a throttled response, or an abort from the shared deadline.
      const transient = response && !response.ok
        ? [408, 500, 502, 503, 504].includes(response.status) && !response.headers?.has("Retry-After")
        : error instanceof TypeError;
      if (!budget || budget.retried || !transient || budget.signal.aborted || budget.deadline - Date.now() < 1_000) {
        throw error;
      }
      budget.retried = true;
      await response?.body?.cancel().catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

async function fetchPage(offset: number, budget?: ReadBudget): Promise<InventoryPage> {
  const columns = [
    "id",
    "project_id",
    "phase",
    "project_name",
    "developer",
    "location",
    "unit_type",
    "bedrooms_text",
    "area_sqm",
    "starting_price",
    "down_payment_text",
    "installments_text",
    "delivery_text",
    "finishing",
    "availability_status",
    "description",
    "image_url",
    "gallery_urls",
    "brochure_url",
    "video_url",
    "last_updated_at",
  ].join(",");

  const params = new URLSearchParams({
    select: columns,
    availability_status: "eq.available",
    order: "starting_price.asc,id.asc",
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });

  const rows = await readUnitRows(`${SUPABASE_URL}/rest/v1/units?${params.toString()}`, budget);
  return {
    units: rows.map(publicUnit).map(normalizeUnit).filter((unit): unit is InventoryUnit => Boolean(unit)),
    rawCount: rows.length,
    lastId: text(rows.at(-1)?.id),
  };
}

interface ProjectMediaRef {
  slug: string;
  images: string[];
}

async function fetchProjectSlugs(signal?: AbortSignal): Promise<Map<string, ProjectMediaRef>> {
  const map = new Map<string, ProjectMediaRef>();
  try {
    for (let offset = 0; offset < 2000; offset += PAGE_SIZE) {
      const params = new URLSearchParams({
        select: "id,slug,image_url,gallery_urls",
        order: "id.asc",
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      const response = await fetch(`${SUPABASE_URL}/rest/v1/projects?${params.toString()}`, {
        cache: "no-store", signal,
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
      });
      if (!response.ok) return map;
      const rows = (await response.json()) as Record<string, unknown>[];
      for (const row of rows) {
        const id = text(row.id);
        const slug = canonicalProjectSlug(text(row.slug));
        if (id) map.set(id, { slug, images: parseImages(text(row.image_url), text(row.gallery_urls)) });
      }
      if (rows.length < PAGE_SIZE) break;
    }
  } catch {
    // non-fatal: search still works without project links
  }
  return map;
}

export async function loadInventory(force = false): Promise<InventoryUnit[]> {
  // Share an in-flight request only. Freshness metadata is not permission
  // to return stored commercial terms to a later user interaction.
  const evidence = evidenceGeneration();
  if (!evidenceAvailable()) throw Error("Review connection unavailable");
  if (!force && pending?.evidence === evidence) return pending.promise;

  const generation = ++loadGeneration;
  const server = typeof window === "undefined";
  const budget = server ? {
    signal: AbortSignal.timeout(INVENTORY_TIMEOUT_MS),
    deadline: Date.now() + INVENTORY_TIMEOUT_MS,
    retried: false,
  } : undefined;
  // Optional links and photos must not block a complete unit snapshot.
  const projects = server ? new AbortController() : undefined;
  const projectTimer = projects && setTimeout(() => projects.abort(), 3_000);
  const promise = (async () => {
    const slugsPromise = fetchProjectSlugs(projects?.signal);
    const units: InventoryUnit[] = [];
    // A fixed row cutoff can split a set of equal-price units with the same
    // public ID. Never index a partial page sequence as a unique inventory.
    let previousEnd = "";
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await fetchPage(offset, budget);
      units.push(...page.units);
      // Pagination is determined by the raw server page, not by rows rejected
      // during normalization. Otherwise one malformed row can hide later pages.
      if (inventoryPageIsComplete(page.rawCount)) break;
      if (!page.lastId || page.lastId === previousEnd) throw new Error("Inventory pagination stalled");
      previousEnd = page.lastId;
    }
    const slugMap = await slugsPromise;
    for (const unit of units) {
      const project = slugMap.get(unit.project_id);
      unit.project_slug = project?.slug ?? "";
      // Media is uploaded per project; a unit without its own photos shows its project's gallery.
      if (!unit.images.length && project?.images.length) unit.images = [...project.images];
    }
    const fetchedAt = Date.now();
    const sourceLastUpdatedAt = units.reduce((latest, unit) => unit.last_updated_at > latest ? unit.last_updated_at : latest, "");
    const revision = `${fetchedAt}:${units.length}:${sourceLastUpdatedAt}`;
    if (evidence !== evidenceGeneration() || !evidenceAvailable()) throw Error("Inventory changed");
    if (inventoryRequestIsCurrent(generation, loadGeneration)) cache = { units, fetchedAt, expiresAt: fetchedAt + CACHE_TTL_MS, revision, sourceLastUpdatedAt };
    return units;
  })().finally(() => {
    clearTimeout(projectTimer);
    projects?.abort();
    if (pending?.generation === generation) pending = null;
  });
  pending = { evidence, generation, promise };

  return promise;
}

export function inventoryFreshness(units: InventoryUnit[] = cache?.units ?? []) {
  const current = cache?.units === units || cache?.mcp?.units === units ? cache : null;
  const now = Date.now();
  return {
    fetched_at: current ? new Date(current.fetchedAt).toISOString() : null,
    expires_at: current ? new Date(current.expiresAt).toISOString() : null,
    snapshot_revision: current?.revision ?? "uncached",
    source_last_updated_at: current?.sourceLastUpdatedAt || null,
    freshness: current && now < current.expiresAt ? "fresh" as const : "unknown" as const,
  };
}

export function useInventory() {
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const version = useRef(0);
  const refresh = useCallback(async (force = false) => {
    const request = ++version.current;
    setError("");
    try {
      const next = await (force ? loadInventory(true) : currentInventory());
      if (request !== version.current) return [];
      setUnits(next);
      return next;
    } catch {
      if (request === version.current) {
        setUnits([]);
        setError("تعذّر تحميل المخزون العقاري دلوقتي");
      }
      return [];
    } finally {
      if (request === version.current) setLoading(false);
    }
  }, []);
  const ensureFresh = useCallback(() => refresh(), [refresh]);

  useEffect(() => {
    const reload = () => { void refresh(); };
    const unwatch = watchEvidence(() => {
      setUnits([]);
      setLoading(evidenceAvailable());
      reload();
    });
    reload();
    window.addEventListener("focus", reload);
    return () => {
      version.current++;
      unwatch();
      window.removeEventListener("focus", reload);
    };
  }, [refresh]);

  return {
    units,
    stats: inventoryStats(units),
    loading,
    error,
    refresh: async () => { setLoading(true); await refresh(true); },
    ensureFresh,
  };
}
