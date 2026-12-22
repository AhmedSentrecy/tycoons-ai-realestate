// A long digit sequence alone may be a price. Only strip recognizable mobile
// numbers or explicitly labelled phone fields, never arbitrary runs of digits.
function digits(body: string) {
  return body.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
}
const mobile = /(?<![\d+])(?:(?:\+|00)?20|0)[ -]?1[0125](?:[ -]?\d){8}(?!\d)/g;
const contact =
  /^(?:contact(?: me| us)?|for (?:more )?(?:info(?:rmation)?|details)|call(?: me)?|mobile|whatsapp|للتواصل|للاستفسار|لمزيد من المعلومات)(?=$|[\s:-])[:\s-]*/iu;
// Only infer an unlabelled signature with a familiar given name next to
// a phone at the end. An arbitrary two-word line may be the project.
const givenName =
  /^(?:ahmed|moham[ea]d|mahmoud|omar|ali|youssef|kareem|dina|sara|radwa|alyaa|alaa|hossam|bass[ae]m|bassm|yasmin|gawhara|shady|mina|fouad|thana|nahla|hajer|salma|zaki|أحمد|احمد|محمد|محمود|عمر|علي|يوسف|كريم|سارة)$/u;

function signature(value: string, allowSingle = false) {
  if (
    /\b(?:city|residence|tower|towers|mall|park|gardens|heights|bay|hills|project|villa|price|delivery)\b|مشروع|سعر|تسليم/u
      .test(value)
  ) return false;
  const [first, ...last] = value.split(" ");
  return givenName.test(first) && (allowSingle || last.length > 0) &&
    last.length <= 2 && last.every((part) => /^\p{L}+$/u.test(part));
}

export function textKey(body: string): string {
  const lines = digits(body).toLowerCase()
    .replace(/(?:https?:\/\/|www\.)\S+/giu, " ")
    .replace(
      /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200b-\u200f\ufe0f\u20e3]/gu,
      " ",
    )
    .replace(/٪/g, "%").replace(/٫/g, ".").replace(/٬/g, ",")
    .split(/\r?\n/).map((s) => s.replace(/[*_~|]/g, " ").trim()).filter(
      Boolean,
    );
  const result: string[] = [];
  for (const [i, line] of lines.entries()) {
    if (
      /^(?:forwarded(?: many times)?|تمت إعادة التوجيه|رسالة معاد توجيهها)\s*:?$/u
        .test(line)
    ) continue;
    const labelled = contact.test(line);
    const clean = line.replace(contact, "");
    const rest = clean.replace(mobile, (n: string, offset: number) => {
      const prefix = clean.slice(0, offset),
        suffix = clean.slice(offset + n.length);
      if (
        /(?:price|egp|area|سعر|جنيه|مساحة)\s*[:=]?\s*$/u.test(prefix) ||
        /^\s*(?:%|egp|usd|جنيه|متر|sqm|m²)/u.test(suffix)
      ) return n;
      return " ";
    }).replace(/\s+/g, " ").trim();
    if (i === lines.length - 1 && rest !== clean.trim() && result.length) {
      if (!rest && result.length > 1 && signature(result.at(-1)!)) result.pop();
      if (signature(rest)) continue;
    }
    if (
      labelled && /^(?:\+?\d[ -]?){7,15}$/.test(rest) &&
      /^(?:mobile|call|whatsapp)/.test(line)
    ) continue;
    if (rest) result.push(rest);
  }
  return (result.join(" ").match(
    /[\p{L}\p{M}]+|[+-]?\d+(?:[.,:/-]\d+)*|[%²³$€£+<>]/gu,
  ) ?? []).join(" ");
}

// A catalog miss (including an unavailable catalog) must stay in the group.
// Common words that double as brand names need more context than one token.
const ambiguous = new Set([
  "ever",
  "june",
  "red",
  "signature",
  "belong",
  "blanks",
  "mindset",
  "notion",
  "scenario",
  "scenes",
  "salt",
  "nest",
  "rivers",
  "terraces",
  "triangle",
  "stride",
]);

export function crossGroupText(
  key: string,
  projects: { name?: unknown; location?: unknown }[],
) {
  if (key.length < 40) return false;
  const padded = " " + key + " ";
  return projects.some(({ name, location }) => {
    if (typeof name !== "string") return false;
    const project = textKey(name);
    if (!/\p{L}/u.test(project) || !padded.includes(" " + project + " ")) {
      return false;
    }
    if (!ambiguous.has(project)) return true;
    // "June" can be a date, while "June North Coast" names the project.
    return typeof location === "string" && location.split(",").some((part) => {
      const area = textKey(part);
      return area.length >= 3 &&
        padded.includes(" " + project + " " + area + " ");
    });
  });
}

// Only relax contact matching for the same SHA. Keep non-contact URLs and
// their numbers, and never treat arbitrary trailing words as a signature.
function fileCaption(body: string) {
  const lines = digits(body).toLowerCase()
    .replace(/(?:https?:\/\/)?wa\.me\/\+?\d+\S*/g, " whatsapp ")
    .replace(
      /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200b-\u200f\ufe0f\u20e3*_~|]/gu,
      " ",
    )
    .split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let footer = false;
  while (lines.length) {
    const last = lines.at(-1)!;
    const stripped = last.replace(/what['’]?s\s*app/gi, "whatsapp")
      .replace(contact, "").replace(contact, "").trim();
    const rest = stripped.replace(mobile, " ").replace(/\s+/g, " ").trim();
    if (!rest) {
      footer = true;
      lines.pop();
      continue;
    }
    const labelled = contact.test(last);
    if ((footer || rest !== stripped || labelled) && signature(rest, true)) {
      lines.pop();
    }
    break;
  }
  const content = lines.join("\n");
  return JSON.stringify([
    textKey(content),
    content.match(/(?:https?:\/\/|www\.)\S+/g),
  ]);
}

export function sameCaption(a: string, b: string, exact: boolean) {
  return exact
    ? fileCaption(a) === fileCaption(b)
    : captionKey(a) === captionKey(b);
}

// Recompressed images still require every caption number to agree.
export function captionKey(body: string) {
  return JSON.stringify([textKey(body), digits(body).match(/\d+/g)]);
}

export function dhash(
  { width, height, data }: { width: number; height: number; data: Uint8Array },
): string {
  const sums = new Float64Array(72), counts = new Uint32Array(72);
  for (let y = 0, i = 0; y < height; y++) {
    const row = Math.floor(y * 8 / height) * 9;
    for (let x = 0; x < width; x++, i += 4) {
      const cell = row + Math.floor(x * 9 / width);
      sums[cell] += 299 * data[i] + 587 * data[i + 1] + 114 * data[i + 2];
      counts[cell]++;
    }
  }
  let hex = "";
  for (let y = 0; y < 8; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) {
      const i = y * 9 + x;
      byte = byte * 2 +
        Number(sums[i] * counts[i + 1] > sums[i + 1] * counts[i]);
    }
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

export function similar(a: string, b: string): boolean {
  if (a.length !== 16 || b.length !== 16) return false;
  let bits = 0;
  for (let i = 0; i < 16; i++) {
    let n = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (n) {
      n &= n - 1;
      if (++bits > 4) return false;
    }
  }
  return true;
}
