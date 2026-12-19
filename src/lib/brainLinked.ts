// Boolean compiled by Vite. No channel URL or credential enters browser code.
declare const __TYCOONS_BRAIN_LINKED__: boolean;
export const brainLinked = typeof __TYCOONS_BRAIN_LINKED__ === "boolean" ? __TYCOONS_BRAIN_LINKED__
  : Boolean((globalThis as {process?:{env?:Record<string,string>}}).process?.env?.TYCOONS_BRAIN_URL);
