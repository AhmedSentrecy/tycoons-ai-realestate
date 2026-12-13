// Stand-in for npm:xlsx, used only by scripts/wa-import-readings/test-reader.ts: a "workbook" is its text as one tab.
export function read(data: unknown) {
  const text = typeof data === "string" ? data : new TextDecoder().decode(data as Uint8Array);
  return { SheetNames: ["Sheet1"], Sheets: { Sheet1: text } };
}
export const utils = { sheet_to_csv: (sheet: unknown) => String(sheet) };
