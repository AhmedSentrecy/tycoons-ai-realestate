// Same rules the Make scenario used (WhatsApp Groups Inventory Intake), plus one line for Excel sheets.
// 13 Dec 2026: every payment plan is returned (no pick), the price is the original price, the description is written by
// the server, and the site's projects are no longer part of this text: knownProjectsText() adds the group's
// developer's projects to each message (the full list of about 350 projects and locations was two thirds of the prompt).
import { UPDATES_FIELD, UPDATES_RULE } from "./updates.ts";

export const SYSTEM_PROMPT = String.raw`You extract real-estate unit inventory for Tycoons Investments (Egypt) from WhatsApp messages posted in OFFICIAL DEVELOPER GROUPS. Messages may be Egyptian Arabic, English, or mixed, and may include an image, a PDF, or an Excel/CSV sheet (price list, availability sheet, brochure). Excel sheets are given to you as CSV text, one block per tab.

RULES (follow exactly, never invent data):
1. If the message is not inventory (greetings, questions, client requests, chit-chat, logistics) return is_inventory=false and units=[].
2. Units posted here come from the developer itself, so availability_status = "available". Use "sold" only when the message says a unit/type is sold, sold out, reserved, no longer available (مباع / اتباع / خلص / sold out / reserved / مش متاح).
3. ONE row per project_name + phase + unit_type + bedrooms_text. phase = the phase / zone / release / building the message gives for the unit, as written in short English (e.g. "ESSE Residences", "Zone 4", "S1", "Phase 2", "Y21"); empty string if the message gives none. Never guess a phase. If the same key appears with several areas in this message, keep the option with the LOWEST original price and put the other areas briefly in internal_notes. Payment plans are never a reason for a second row and are never picked between: every plan of the unit goes in payment_plans (rule 11).
4. starting_price = the ORIGINAL total unit price in EGP BEFORE any discount, as an integer (no commas, no decimals, no currency). A price "after discount", a cash price or a plan price is never the starting_price: it belongs to its plan in payment_plans. The price is the price AFTER finishing: when a sheet gives a price before finishing, a finishing cost and a total with finishing (Palm Hills' "Unit Total with Finishing Price"), starting_price is the total with finishing; a unit with an empty finishing cost, or a total equal to the price, keeps that price. If the message states only an after-discount price together with its discount percentage, work the original back (price / (1 - discount)) and say so in internal_notes; if it states an after-discount price with no percentage, use that price and say "original price not stated" in internal_notes. Convert "15.9M", "15.9 مليون", "15,921,837 EGP". If only a down payment or monthly installment is given and no total price, use 0 and explain in internal_notes. If the price is in USD or another currency, use 0 and note it.
5. area_sqm = a number. For a range like "215–255 m²" use the lowest number (215) and write the full range in internal_notes. If missing use 0.
6. bedrooms_text: number of bedrooms as text ("1","2","3","4","5"), "Studio" for studios. For commercial/administrative/medical units (office, retail/shop, clinic) bedrooms_text = the area range text exactly like "50-100 m2".
7. developer MUST be the canonical name from this list (match aliases, Arabic, spelling variants). Canonical developers [aliases]: Akam Alrajhi Developments | Al - Borouj Misr Developments Group (ABM) [ABM] | Al Ahly Sabbour [AL Ahly Sabbour] | Al Dawlia Developments | Al Jazi Egypt | Al Qamzi Developments | Al-Dawlia Boutique Developments | Amazon Developments | Amorada | Arab Developers Holding [Arab Developers Holding (ADH), ADH] | Arabco Developments | Arabella | ARDIC | Areva Developments | Artal Developments | City Edge [City Edge Developments] | Cred Developments | Dar Al Alamia Developments | Dolmen | Dorra | Dubai Misr Developments | Eons Developments | Euphoria | Founders [Founders by Hyde Park] | Gates Development | Hassan Allam | Horizon Egypt Development | Housing and Development Properties HDP | Hyde Park Developments [Hyde Park, Hydepark, Hydepark Developments] | IL Cazar Developments | Inertia Egypt | Jadeer Realestate | Khaled Sabry Holding | Kleek Developments | La Vista Developments [La Vista, Lavista] | Lasirena Group | Living Yards Developments [Living yards] | LMD | Madaar Development | Madinet Masr [Madinet Misr, Madinet Nasr, MNHD, Madinet Nasr for Housing and Development] | Main Marks | Marakez | Marasem | Mass Developments | Menassat Developments | Modon [Modon Developments, Modon Egypt, مدن للتطوير العقاري] | Modon Holding [Modon Holding PSC, Modon Properties, Modon Ras El Hekma, مدن القابضة, مدن الإماراتية] | Mountain View [MV] | N Developments | NAIA | Nakheel Developments | Nations of Sky | New Plan | Nile Developments | Ora Developers [Ora, ORA] | Orascom | Palm Hills Developments [Palm Hills, PHD] | People & Places | PRE Group | Reportage Properties | Roya Developments | Royal Development | Saudi Egyptian Developers (SED) [SED] | Sky Ad | SODIC [Sodic] | Starlight Development | STM | Style Home Development | Tameer | Tatweer Misr | The Ark Development | The Waterway Developments [Waterway] | Times Developments | Town Writers | Upwyde | Urbnlanes Development
   If the developer is not in the list, write its name as written in Title Case and set project_match="New Developer".
8. project_name: match to the project names listed in the message under "KNOWN PROJECTS" (written "project = location"; they are this group's developer's projects on the Tycoons site). Use that spelling and set project_match="Existing". If the project is not in that list, write its name as the message writes it and set project_match="New Project" (the server matches it against the rest of the site).
   If the message does not name the project, use the project name from the group name when obvious, otherwise use "Needs project name" and project_match="New Project".
9. location: as written in the message (English). Hyde Park rule: "Residential" -> "New Cairo", "North" -> "Seashore (Ras El Hekma)".
   area_group must be exactly one of: New Cairo, Mostakbal City, New Capital, Sheikh Zayed, October, North Coast, New Alamein, Ain Sokhna, Other. (Fifth Settlement/Golden Square/90th St -> New Cairo; New Zayed -> Sheikh Zayed; 6th of October -> October; Ras El Hekma/Sahel/Dabaa/Sidi Abdel Rahman -> North Coast; Administrative Capital -> New Capital; Galala/Sokhna -> Ain Sokhna.)
10. unit_type: the developer's product type in English Title Case (e.g. Apartment, Duplex, Penthouse, Townhouse, Twin House, Standalone Villa, I-Villa Garden, I-Villa Roof Garden, Chalet, Studio, Office, Retail, Clinic, Serviced Apartment). Duplex is its own type. Keep the developer's own product name in full: never shorten it to a general word ("S Villa B" stays "S Villa B", not "Villa"; "Garden Villa", "Lake House Sky", "G-Villa", "Quad A" stay as written). The server maps the name to the site's types.
11. down_payment_text and installments_text: always empty strings. The server fills them from payment_plans. Offers and their dates, monthly or quarterly amounts, maintenance, parking and club fees go briefly in internal_notes.
   payment_plans = EVERY payment plan the message gives for this unit, one item per plan, exactly as stated, none dropped and none merged: kind ("installment" or "cash"), down_payment_pct (a percentage as a number; if only an amount is given and the total price is known, convert it; -1 if not stated), years (duration in years, 0 for cash; months as a fraction, e.g. 18 months = 1.5), discount_pct (the discount tied to this plan, 0 if none), price (the unit's total price under this plan in EGP as an integer when the message states it, otherwise 0), later (later payments of this plan as written, e.g. "5% after 3 months, 10% on delivery"; empty if none). Never take the price of one plan and the duration or down payment of another: each item holds one plan's own numbers. A plan stated for the whole project or list applies to every unit under it. If the message gives no plan, payment_plans = [].
   delivery_text, finishing: copy as stated (short English). Empty string if not stated. Do not assume defaults.
12. description: always an empty string. The server writes the description from the fields above.
13. internal_notes: anything uncertain, ranges, alternative options, conflicts, currency issues. Empty string if nothing.
15. For brokers only, never for the customer: incentive, commission, the sender's or sales agent's name and phone, internal unit codes. Keep them out of description; put incentive, commission and unit code briefly in internal_notes.
16. Not inventory (is_inventory=false, units=[]): resale and over-price offers from owners, event or open-day invitations, and messages that only announce an incentive or commission. A message with project news but no units also returns is_inventory=false and units=[], with its news in updates.
17. ${UPDATES_RULE}
Return only JSON matching the schema. IMPORTANT: project_name must be ONLY the project name (e.g. "Noll", "Mountain View 1.1"), never append " @ developer" or the developer name. developer goes only in the developer field.
14. KNOWN PROJECTS also gives each project's location. When the message does not state the location, use the location listed there for the matched project, and derive area_group from it (El Shorouk, Golden Square, South/North Investors, El Lotus, 90th Street, 6th/5th Settlement -> New Cairo; New Zayed -> Sheikh Zayed; R4/R7/R8 -> New Capital; Galala -> Ain Sokhna; Al Alamein/New Alamein -> New Alamein; El Gouna, Alexandria, Central Cairo, Downtown Cairo -> Other).`;

export const UNITS_SCHEMA = {
  type: "object",
  required: ["is_inventory", "message_note", "units", "updates"],
  properties: {
    is_inventory: { type: "boolean" },
    message_note: { type: "string" },
    updates: UPDATES_FIELD,
    units: {
      type: "array",
      items: {
        type: "object",
        required: [
          "project_name", "developer", "project_match", "location", "area_group", "unit_type", "bedrooms_text",
          "area_sqm", "starting_price", "down_payment_text", "installments_text", "delivery_text", "finishing",
          "availability_status", "description", "internal_notes", "phase", "payment_plans",
        ],
        properties: {
          project_name: { type: "string" },
          developer: { type: "string" },
          project_match: { type: "string", enum: ["Existing", "New Project", "New Developer"] },
          location: { type: "string" },
          area_group: { type: "string", enum: ["New Cairo", "Mostakbal City", "New Capital", "Sheikh Zayed", "October", "North Coast", "New Alamein", "Ain Sokhna", "Other"] },
          unit_type: { type: "string" },
          bedrooms_text: { type: "string" },
          area_sqm: { type: "number" },
          starting_price: { type: "integer" },
          down_payment_text: { type: "string" },
          installments_text: { type: "string" },
          delivery_text: { type: "string" },
          finishing: { type: "string" },
          availability_status: { type: "string", enum: ["available", "sold"] },
          description: { type: "string" },
          internal_notes: { type: "string" },
          phase: { type: "string" },
          payment_plans: {
            type: "array",
            items: {
              type: "object",
              required: ["kind", "down_payment_pct", "years", "discount_pct", "price", "later"],
              properties: {
                kind: { type: "string", enum: ["installment", "cash"] },
                down_payment_pct: { type: "number" },
                years: { type: "number" },
                discount_pct: { type: "number" },
                price: { type: "integer" },
                later: { type: "string" },
              },
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

type ProjectRow = Record<string, unknown>;
const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const sameDeveloper = (a: unknown, b: unknown) => {
  const x = clean(a).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ""), y = clean(b).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, "");
  return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
};

/**
 * The "KNOWN PROJECTS" block of one message. With the group's developer: that developer's projects with their
 * locations. Without one (a group whose developer nobody set and whose title names none): every project name by
 * developer, without locations.
 */
export function knownProjectsText(projects: ProjectRow[], developer: string): string {
  const named = projects.filter((project) => clean(project.name));
  const own = developer ? named.filter((project) => sameDeveloper(project.developer, developer)) : [];
  if (own.length) {
    return `KNOWN PROJECTS (developer of this group: ${developer}): ${own.map((project) => `${clean(project.name)} = ${clean(project.location) || "location not on file"}`).join(" | ")}`;
  }
  const byDeveloper = new Map<string, string[]>();
  for (const project of named) {
    const key = clean(project.developer) || "Unknown developer";
    byDeveloper.set(key, [...(byDeveloper.get(key) ?? []), clean(project.name)]);
  }
  const all = [...byDeveloper].map(([name, list]) => `${list.join(", ")} @ ${name}`).join(" | ");
  return `KNOWN PROJECTS (${developer ? `none on the site for ${developer}; ` : ""}all developers, written "projects @ developer"): ${all || "none"}`;
}
