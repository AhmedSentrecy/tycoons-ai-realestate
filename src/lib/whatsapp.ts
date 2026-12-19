import type { InventoryUnit } from "@/lib/inventory";
import { unitPath } from "./unitUrl";
import { brainLinked } from "./brainLinked";
import type { Project } from "@/data/projects";

const WHATSAPP_NUMBER = "201110100025";

function clean(value: string, fallback = "Not specified"): string {
  return value?.trim() || fallback;
}

function trackingId(): string {
  return `wa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function pageUrl(): string {
  return typeof window === "undefined" ? "https://tycoons-inv.com/" : window.location.href;
}

function openMessage(message: string): void {
  const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

export function buildUnitWhatsAppMessage(
  unit: InventoryUnit,
  searchRequest: string,
  currentPageUrl: string,
): string {
  const preferredUrl = unit.id ? "https://tycoons-inv.com" + unitPath(unit) : currentPageUrl;
  const lines = [
    "Hello Tycoons Investments,",
    brainLinked ? "Please confirm this unit's current details." : "I am interested in this available unit:",
    "",
    `Project: ${clean(unit.project_name)}`,
    `Developer: ${clean(unit.developer)}`,
    `Location: ${clean(unit.location)}`,
    `Unit type: ${clean(unit.unit_type)}`,
    `Unit ID: ${unit.id}`,
    ...(/office|clinic|retail|admin|commercial|shop|مكتب|عيادة|محل/i.test(unit.unit_type) ? [] : [`Bedrooms: ${clean(unit.bedrooms_text)}`]),
    `Area: ${unit.area_sqm ? `${unit.area_sqm} sqm` : "Not specified"}`,
    ...(brainLinked ? [] : [`Delivery: ${clean(unit.delivery_text)}`, `Finishing: ${clean(unit.finishing)}`]),
    "",
    `Search request: ${clean(searchRequest)}`,
    `URL: ${preferredUrl}`,
    ...(!brainLinked && unit.brochure_url ? [`Brochure: ${unit.brochure_url}`] : []),
    "",
    "Please send me the latest availability and payment plan.",
    "",
    "Source: unit_card",
    `Page: ${currentPageUrl}`,
    `Tracking ID: ${trackingId()}`,
  ];
  return lines.join("\n");
}

export function openUnitWhatsApp(unit: InventoryUnit, searchRequest: string): void {
  openMessage(buildUnitWhatsAppMessage(unit, searchRequest, pageUrl()));
}

export function openSearchWhatsApp(searchRequest: string): void {
  const currentPageUrl = pageUrl();
  openMessage(
    [
      "Hello Tycoons Investments,",
      "I could not find a complete match on the website and need help with this request:",
      "",
      `Search request: ${clean(searchRequest)}`,
      "",
      "Please send me the closest available options and payment plans.",
      "",
      "Source: ai_search_no_match",
      `Page: ${currentPageUrl}`,
      `Tracking ID: ${trackingId()}`,
    ].join("\n"),
  );
}

export function buildProjectWhatsAppMessage(
  project: Project,
  currentPageUrl: string,
): string {
  return [
    "Hello Tycoons Investments,",
    "I am interested in this project:",
    "",
    `Project: ${clean(project.title)}`,
    `Developer: ${clean(project.developer)}`,
    `Location: ${clean(project.location)}`,
    // A saved inquiry can outlive the observation used to render the card.
    ...(brainLinked ? ["Please confirm the current price and availability."] :
      [`Starting price: ${clean(project.price)}`, "Status: Available"]),
    "",
    `URL: ${currentPageUrl}`,
    "",
    "Please send me available options and details.",
    "",
    "Source: project_card",
    `Page: ${currentPageUrl}`,
    `Tracking ID: ${trackingId()}`,
  ].join("\n");
}

export function openProjectWhatsApp(project: Project): void {
  openMessage(buildProjectWhatsAppMessage(project, pageUrl()));
}

/** A WhatsApp link for a question the homepage guide offers (opened from a real link, not a script). */
export function guideWhatsAppUrl(topic: string): string {
  const message = [
    "Hello Tycoons Investments,",
    clean(topic),
    "",
    "Source: homepage_guide",
    `Page: ${pageUrl()}`,
    `Tracking ID: ${trackingId()}`,
  ].join("\n");
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
