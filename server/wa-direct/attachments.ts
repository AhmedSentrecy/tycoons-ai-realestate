// Keep this helper independent of Deno, the database and the model client.
// Bump the version when the interpretation of an otherwise identical input changes.
const READER_VERSION = "wa-direct/2";
export const REPEAT_WINDOW_MS = 7 * 86_400_000;

const sha256 = async (value: Uint8Array | string) => {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const hash = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
};

interface Input {
  groupId: string;
  groupName: string;
  kind: "text" | "image" | "pdf" | "sheet" | "other";
  body: string;
  fileName: string;
}

/** A filename is never evidence of equality. Only its choice of worksheet decoder matters. */
export async function readingKey(m: Input, projects: string, mode: string, bytes?: Uint8Array): Promise<string> {
  if (!m.groupId.trim() || m.kind === "other") return "";
  if (m.kind === "text" ? !m.body || bytes !== undefined : !bytes?.byteLength) return "";
  const format = m.kind === "sheet" ? (/\.csv$/i.test(m.fileName) ? "csv" : "workbook") : m.kind;
  // Preserve the full caption, including short corrections, decimal places and expiry dates.
  return sha256(JSON.stringify([
    READER_VERSION, mode, m.groupId, m.groupName, projects, m.kind, format, m.body, bytes ? await sha256(bytes) : null,
  ]));
}

interface Previous {
  id: number;
  created_at: string;
  updates_checked_at: string | null;
  status: string;
  units_found: number | null;
  units_stored: number | null;
  ai_updates: { updates?: { valid_until?: string }[] } | null;
}

/** A partial intake, outstanding second read or expired offer cannot suppress another attempt. */
export function reusableReading(row: Previous, logId: number, now: number): boolean {
  if (!Number.isSafeInteger(logId) || !Number.isSafeInteger(row.id) || row.id <= 0 || row.id >= logId) return false;
  const sent = Date.parse(row.created_at);
  const checked = Date.parse(row.updates_checked_at ?? "");
  if (!(sent > now - REPEAT_WINDOW_MS && sent <= checked && checked <= now)) return false;

  const updates = row.ai_updates?.updates;
  if (row.ai_updates != null && !Array.isArray(updates)) return false;
  if (updates?.length) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(now);
    for (const item of updates) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const end = item.valid_until;
      if (end != null && end !== "" && (typeof end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < today
          || !Number.isFinite(Date.parse(end)) || new Date(end).toISOString().slice(0, 10) !== end)) return false;
    }
  }
  if (row.status === "stored") {
    return Number.isSafeInteger(row.units_found) && Number(row.units_found) > 0 && row.units_stored === row.units_found;
  }
  if (row.units_found !== 0 || (row.units_stored ?? 0) !== 0) return false;
  return row.status === "project_update" ? !!updates?.length : row.status === "not_inventory" && !updates?.length;
}
