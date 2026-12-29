// The phone as 8X CRM wants it: the number without its country prefix, plus the two-letter country ("EG", "AE").
// A phone without a country is refused by 8X (HTTP 422 "Phone associative array must contain country_code key"),
// which lost every lead from outside Egypt until Dec 2026.
import { parsePhoneNumberFromString } from "npm:libphonenumber-js@1.13.18/max";

export type CrmPhone = { phone: string; country_code: string };

/**
 * `stored` is website_leads.phone: an Egyptian mobile as 01xxxxxxxxx, any other number as +<prefix><number>.
 * Null when the number does not say which country it is from: it is not sent with a guessed country.
 */
export function crmPhone(stored: string): CrmPhone | null {
  if (/^01[0125]\d{8}$/.test(stored)) return { phone: stored, country_code: "EG" };
  if (!stored.startsWith("+")) return null;
  const parsed = parsePhoneNumberFromString(stored);
  // isValid also settles shared prefixes: +1 (US, Canada…), +7 (Russia, Kazakhstan), +44 (UK and its islands).
  if (!parsed?.country || !parsed.isValid()) return null;
  return { phone: String(parsed.nationalNumber), country_code: parsed.country };
}
