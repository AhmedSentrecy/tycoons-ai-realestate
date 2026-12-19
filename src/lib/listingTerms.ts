// Snapshot comparison only — not authentication, confirmation or approval.
export async function listingTermsDigest(deposit: unknown, term: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([typeof deposit, deposit, typeof term, term]));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}
