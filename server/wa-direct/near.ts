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
const name =
  /^(?:ahmed|moham[ea]d|mahmoud|omar|ali|youssef|kareem|dina|sara|radwa|alyaa|أحمد|احمد|محمد|محمود|عمر|علي|يوسف|كريم|سارة)(?: +\p{L}+){1,2}$/u;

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
      if (!rest && result.length > 1 && name.test(result.at(-1)!)) result.pop();
      if (name.test(rest)) continue;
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

// Even telephone-like numbers in captions must agree. Also preserve changed
// project names and other caption facts on identical files.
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
