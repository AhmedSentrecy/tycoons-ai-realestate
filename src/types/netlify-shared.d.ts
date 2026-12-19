declare module "*netlify/lib/brain/clarification.mjs" {
  export function normalizeMeasurements(value: string): string;
  export function normalizeSearchText(value: string): string;
  export function normalizeShorthand(value: string): string;
  export function areaOrBudget(normalized: string): {
    amount:string; question:string; areaQuery:string; budgetQuery:string;
  } | undefined;
}

// Type declarations belong outside Netlify's function entrypoint directory.
// .d.cts files there are discovered as functions ending in ".d" and fail deployment.
// Keep these exact module contracts in sync with the shared CommonJS implementations.
declare module "*netlify/functions/_article-render.cjs" {
  export function escapeHtml(value: unknown): string;
  export function renderSafeMarkdown(markdown: unknown, options?: { liveUnitIds?: Iterable<string> | Set<string> | null }): string;
  export function hasPrices(markdown: unknown): boolean;
  export function priceDateNoteHtml(options: { markdown: unknown; reviewedAt?: string | null; ar?: boolean; unitsHref?: string }): string;
}

declare module "*netlify/functions/_project-schema.cjs" {
  export interface ProjectSchemaUnit {
    id?: string; unit_type?: string; bedrooms_text?: string; project_name?: string;
    starting_price?: number | string | null; area_sqm?: number | string | null;
  }
  export interface ProjectSchemaRange {
    unit_type?: string; min_price?: number | string | null; max_price?: number | string | null;
  }
  export interface ProjectSchemaInput {
    url: string; name: string; location: string; description?: string; title?: string;
    language?: "ar" | "en"; images?: string[]; modified?: string | null; published?: string | null;
    units?: ProjectSchemaUnit[]; ranges?: ProjectSchemaRange[]; articleSections?: unknown[];
    /** Project slug, used to build readable unit URLs. */
    projectSlug?: string;
  }
  export function buildProjectSchemas(input: ProjectSchemaInput): Record<string, unknown>[];
  export function hasEditorialContent(sections: unknown): boolean;
}

declare module "*/_project-facts.cjs" {
  export interface ProjectFactInput { developer?: string; developerHref?: string; area?: string; areaHref?: string; units?: Array<{ unit_type?: string; starting_price?: number | string | null; last_updated_at?: string | null }> }
  export function projectFacts(input: ProjectFactInput): Array<{ label: string; value: string; href?: string; datetime?: string }>;
  export function projectFactsHtml(facts: Array<{ label: string; value: string; href?: string; datetime?: string }>, title: string): string;
  export function lastPriceUpdate(units: Array<{ last_updated_at?: string | null }>, fallback?: string | null): string;
  export function arabicType(value: string): string;
}

declare module "*/_project-answer.cjs" {
  export interface ProjectAnswerResult { question: string; lines: string[]; unitHref: string; phase: null | { name: string; href: string } }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  export function projectAnswer(input: { slug: string; nameAr: string; units?: any[]; unitHref?: (unit: any) => string; now?: Date }): ProjectAnswerResult | null;
  export function projectAnswerHtml(answer: ProjectAnswerResult | null): string;
  export const ANSWER_PROJECTS: Record<string, { nameAr?: string; phase?: { name: string; href: string } }>;
}

declare module "*/_unit-labels.cjs" {
  export function unitTypeAr(value: unknown): string;
  export function unitBaseAr(value: unknown): string;
  export function tidyArabicName(value: string): string;
  export function arabicKeywords(list: string[], names?: { areaAr?: string; developer?: string; developerAr?: string; name?: string }): string[];
  export function defaultHeroLine(nameAr: string, areaAr: string): string;
  export function unitsCountAr(n: number): string;
  export function bedroomsAr(value: unknown): string;
  export function arabicHeroLine(value: unknown, names?: { name?: string; nameAr?: string; location?: string; areaAr?: string; developer?: string; developerAr?: string }): string;
  export function hasLatinWords(value: unknown, allowed?: string[]): boolean;
}

declare module "*/_project-showcase.cjs" {
  export interface ShowcaseUnit {
    unit_type?: string | null; bedrooms_text?: string | null;
    area_sqm?: number | string | null; starting_price?: number | string | null;
    down_payment_text?: string | null; installments_text?: string | null;
  }
  /** HTML of the project "showcase" block (photo walk-through); "" for projects without one. */
  export function showcaseHtml(input: { slug: string; images?: string[]; units?: ShowcaseUnit[]; lang?: "ar" | "en"; now?: number }): string;
  export function showcaseConfig(slug: string): Record<string, unknown> | null;
}

declare module "*netlify/functions/_field-text.cjs" {
  /** Arabic of a delivery, finishing, bedrooms or payment text ("" = nothing to show); null when the value is none of these. */
  export function fieldAr(value: unknown, now?: Date): string | null;
  /** A data-entry note about the source file: the plan lengths it names, "" for nothing, null when not such a note. */
  export function sourceNoteAr(value: unknown): string | null;
}

declare module "*netlify/functions/_page-consistency.cjs" {
  /** The delivery year of a delivery text; a year that only starts a duration counts from it ("" when none). */
  export function deliveryYear(value: unknown): string;
}

declare module "*netlify/functions/_payment-plans.cjs" {
  export interface ShownPlan { cash: boolean; down: number | null; years: number; discount: number; price: number; later: string }
  export interface PlanRow { name: string; discount: string; price: string; later: string; hasDiscount: boolean }
  type PricedUnit = { starting_price?: number | string | null; payment_plans?: unknown };
  /** Every payment plan the developer announced for the unit (units.payment_plans), cleaned for display. */
  export function unitPlans(unit: PricedUnit): ShownPlan[];
  export function planName(plan: ShownPlan, lang?: "ar" | "en"): string;
  export function planRows(unit: PricedUnit, lang?: "ar" | "en", display?: ((value: string) => string) | null): PlanRow[];
  export function plansSentence(unit: PricedUnit, lang?: "ar" | "en"): string;
  export function plansHtml(unit: PricedUnit, lang?: "ar" | "en", display?: ((value: string) => string) | null): string;
  export function hasDiscountedPlan(unit: PricedUnit): boolean;
  export function priceBoxPlan(units: unknown[], project: { down_payment_text?: string | null; installments_text?: string | null } | null, display?: ((value: string) => string) | null): { lines: string[]; label: "unit" | "project" | "" };
  export function projectPlanText(project: { down_payment_text?: string | null; installments_text?: string | null }, lang?: "ar" | "en", display?: ((value: string) => string) | null): string;
}

declare module "*netlify/functions/_payment-window.cjs" {
  export interface PaymentLine { method: "installments" | "cash"; years: number; discount_pct: number; down_payment_pct: number; text: string; first_payment?: string; valid_until?: string }
  export interface PaymentWindow { place?: string; base: PaymentLine[]; offers: PaymentLine[] }
  export function publicWindow(raw: unknown): PaymentWindow | null;
  /** Base plans, and the offers still running today (Cairo). */
  export function windowLines(win: PaymentWindow | null | undefined, now?: Date): PaymentWindow;
  export function withoutConfirmed(plans: unknown, win: PaymentWindow | null | undefined): unknown;
  export function windowSentence(win: PaymentWindow | null | undefined, now?: Date): string;
  export function windowSpoken(win: PaymentWindow | null | undefined, now?: Date): string;
  export function offersSpoken(win: PaymentWindow | null | undefined, now?: Date): string;
  export function offerParts(offer: PaymentLine): { title: string; detail: string };
  export function windowHtml(win: PaymentWindow | null | undefined, now?: Date): string;
}

declare module "*netlify/functions/_inventory-facts.cjs" {
  export function publicUnit(row: Record<string, unknown>): Record<string, unknown>;
  export function listingScope(row: object): Record<string, string>;
  export function sameListing(row: object, verified: unknown): boolean;
  export function canonicalProjectSlug(slug: string): string;
  export function unitInquiry(unit: { id: string; starting_price: number; area_sqm?: number | null }, slug?: string, lang?: string, linked?: boolean): string;
}

declare module "*netlify/functions/_project-offers.cjs" {
  export interface ProjectOfferRow {
    project_id?: string;
    kind: string;
    title_ar: string;
    body_ar?: string | null;
    valid_until?: string | null;
    created_at?: string;
    active?: boolean;
  }
  export const OFFER_LABELS_AR: Record<string, string>;
  export function liveOffers<T extends ProjectOfferRow>(rows: T[] | null | undefined, today?: string): T[];
  export function untilAr(value: string | null | undefined): string;
  export function offerKeywords(rows: ProjectOfferRow[] | null | undefined, projectName: string): string[];
  export function offersSectionHtml(rows: ProjectOfferRow[] | null | undefined, options: { projectName: string; escapeHtml: (value: unknown) => string }): string;
}

declare module "*netlify/functions/_numbers-faq.cjs" {
  export interface NumbersFaqFact {
    category: string;
    kind?: string | null;
    statement_ar: string;
    source_label?: string | null;
    source_date?: string | null;
    valid_until?: string | null;
    project_id?: string | null;
    developer?: string | null;
    source_type?: string | null;
  }
  export interface NumbersFaqItem { question: string; answer: string }
  export interface NumbersFaqInput { projectId?: string | null; projectName?: string; developer?: string | null; card: unknown; facts?: NumbersFaqFact[]; now?: Date }
  export function numbersFaqReport(input: NumbersFaqInput): { items: NumbersFaqItem[]; updated: string };
  export function numbersFaq(input: NumbersFaqInput): NumbersFaqItem[];
  export function numbersFaqUpdated(input: NumbersFaqInput): string;
  export function numbersFaqHtml(items: NumbersFaqItem[], options: { projectName: string; updated: string; escapeHtml: (value: unknown) => string }): string;
  export const LISTING_SITES: RegExp;
  export const SALES_FACTS_PUBLIC_COLUMNS: string;
  export function cairoDay(now?: Date): string;
}

declare module "*/_unit-financing.cjs" {
  interface UnitFinancingPlan {
    parts: Array<{ percent: number; months: number }>;
    months: number;
    years: number;
    downPercent: number;
  }
  export function exactUnitPlan(downValue: unknown, termValue: unknown): UnitFinancingPlan | null;
  export function monthlyUnitEstimate(
    priceValue: unknown, plan: UnitFinancingPlan | null,
  ): { down: number; monthly: number; months: number } | null;
}

declare module "*netlify/functions/_display-text.cjs" {
  /** The Arabic of a stored payment, delivery, finishing or bedrooms value, as the server pages show it. */
  export function arabicDisplay(value: unknown): string;
}

declare module "*netlify/functions/_article-text.cjs" {
  /** A stored project-article paragraph in the page's Arabic, without internal lines. */
  export function articleParagraphAr(paragraph: unknown): string;
}
