export function read() {
  return {
    SheetNames: ["1", "2"],
    Sheets: { 1: globalThis.tabs[0], 2: globalThis.tabs[1] },
  };
}
export const utils = {
  sheet_to_csv: JSON.stringify,
  decode_range: () => ({ s: { r: 0, c: 0 }, e: { r: 102, c: 1 } }),
  sheet_to_json: (sheet) => sheet,
};
