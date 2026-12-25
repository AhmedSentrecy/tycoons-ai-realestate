// Long price lists (17 Dec 2026): one text with 60+ prices is more than one Claude answer can hold (max_tokens, or the
// function's 150 seconds), and the whole message was lost: every "all projects starting prices" list since 13 Dec.
// Such a text is read in parts at the same time. Each part sees the WHOLE text (project names, phases, plans and
// delivery are often written once, far above) and answers only for its own lines.

/** A line with a unit's price: "• 2BR from 9,540,000", "* Standalone 175m: 25.5M", "💰 6.3 مليون". */
const PRICED = /\d{1,3}(?:[,،.]\d{3}){2}|\b\d{7,9}\b|\d+(?:[.,]\d+)?\s*(?:m|mn|million)\b(?!\s*(?:²|2|sq|متر))|مليون/i;
// "120m" is an area, not 120 million; "7.5M" / "8M" is a price.
const AREA = /\d{2,4}(?:\.\d+)?\s*(?:m²|m2|[sS][qQ]\.?\s?[mM]|متر|م)(?![\p{L}\d])|\b\d{2,4}\s*m(?![\p{L}\d²])/gu;
export const pricedLine = (line: string) => PRICED.test(line.replace(AREA, " "));

/** More priced lines than this is read in parts; a part holds about PART_LINES of them (5 more at the end). */
export const LONG_LIST = 35;
const PART_LINES = 15;
const MAX_PARTS = 8;

/** [from, to) line ranges covering the whole text, cut at a blank or separator line where one is near; [] = not long. */
export function listParts(body: string): [number, number][] {
  const lines = body.split("\n");
  const priced = lines.map(pricedLine);
  const total = priced.filter(Boolean).length;
  if (total <= LONG_LIST) return [];
  // Even parts, so the last one is not a line or two.
  const size = Math.ceil(total / Math.min(MAX_PARTS, Math.ceil(total / PART_LINES)));
  const parts: [number, number][] = [];
  let from = 0, count = 0, soft = -1;
  for (let i = 0; i < lines.length; i++) {
    // A blank line after two thirds of a part is a better place to cut than the middle of a block.
    if (!lines[i].trim() && count >= size * 2 / 3) soft = i;
    if (priced[i]) {
      if (count === size) {
        let cut = soft;
        if (cut <= from) {
          // No blank line near: the name and the area written just above this price belong to it.
          cut = i;
          while (cut - 1 > from && lines[cut - 1].trim() && !priced[cut - 1]) cut--;
        }
        parts.push([from, cut]);
        count = priced.slice(cut, i).filter(Boolean).length;
        from = cut;
        soft = -1;
      }
      count++;
    }
  }
  // A line or two left over go with the part before them.
  if (count <= 5 && parts.length) parts[parts.length - 1][1] = lines.length;
  else parts.push([from, lines.length]);
  return parts;
}

/** The message text with one part marked. */
export function partText(body: string, [from, to]: [number, number], index: number, count: number): string {
  const lines = body.split("\n");
  return [
    `(A long list, read in ${count} parts; this is part ${index + 1}. Read ALL of it for context: a project, phase, payment plan, delivery or finishing written above the marked lines, or in a general note anywhere, still applies to them. Return ONLY the units and the project news written between <<<PART>>> and <<<END PART>>>; the other lines are read by another call. The rule of one row per project, phase, type and bedrooms counts inside the marked lines only.)`,
    ...lines.slice(0, from), "<<<PART>>>", ...lines.slice(from, to), "<<<END PART>>>", ...lines.slice(to),
  ].join("\n");
}
