// Shared with Website MCP and the CRM adapter. Preserve the existing
// distinction between an area, money and a genuinely ambiguous shorthand.
// The question is never evidence for a figure or for a unit match.
function arabicDigitToLatin(character) {
  return String(character.charCodeAt(0)&15)
}

export function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, arabicDigitToLatin)
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ؤ]/g, "و")
    .replace(/[ئ]/g, "ي")
    .replace(/[ًٌٍَُّْـ]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff.%+-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeMeasurements(value) {
  return value.replace(/[٠-٩۰-۹]/g, arabicDigitToLatin)
    .replace(/٪/g, "%")
    .replace(/(\d)٫(?=\d)/g, "$1.")
    .replace(/(\d),(?=\d{1,2}\s*(?:m\b|million|مليون))/gi, "$1.")
    .replace(/(\d)[,٬](?=\d{3}(?:[,٬]\d{3})*(?!\d))/g, "$1")
    .replace(/(\d)\s*(?:[mم][²2]|sq\.?\s*m|square\s+met(?:er|re)s?|متر(?:\s+مربع)?|م)(?![\p{L}\p{N}])/giu, "$1 sqm");
}

export function normalizeShorthand(normalized) {
  // Monetary shorthand stays monetary with an explicit money cue. A bare
  // 2–4 digit "m" can also be a floor area, so ask before showing prices.
  return normalized.replace(/(\d+(?:\.\d+)?)\s*m\b/g, (match, amount, at, text) => {
    const before = text.slice(0, at);
    const after = text.slice(at + match.length);
    if (/(?:\barea|\bbua|مساحه)\s*$/.test(before)) return amount + " sqm";
    const cash = /(?:\b(?:budget|price|egp|under|below|max|maximum|over|above|payment|monthly|cash)|ميزانيه|تحت|اقل من|مقدم|قسط|سعر|جنيه)\s*$/.test(before)
      || /^\s*(?:egp\b|جنيه)/.test(after);
    if (cash || !/^[1-9]\d{1,3}$/.test(amount)) return amount + " million";
    if (/^\s+(?:under|below|budget|max|تحت|ميزانيه)\s+\d+(?:\.\d+)?\s*(?:m\b|million|مليون|egp\b|جنيه)/.test(after)) {
      return amount + " sqm";
    }
    return amount + "m";
  }).replace(/\s+/g, " ").trim();
}

const question = amount => `تقصد مساحة ${amount} متر ولا ميزانية ${amount} مليون؟`

// Keep compatibility with earlier MCP readers. Only the current parser
// decides which inbound actually warrants the question.
export function validatedQuestion(value) {
  if(typeof value!=='string'||value.length>90)return null
  const amount=/^تقصد مساحة ([1-9][0-9]{0,3}) متر ولا ميزانية \1 مليون؟$/u.exec(value)?.[1]
  return amount&&value===question(amount) ? value : null
}

export function areaOrBudget(normalized) {
  const bare=normalized.match(/(?:^|\s)([1-9]\d{1,3})m\b/u)
  if(!bare)return undefined
  const amount=bare[1]
  return {
    amount, question:question(amount),
    areaQuery:normalized.replace(bare[0], ` ${amount} متر`).trim(),
    budgetQuery:normalized.replace(bare[0], ` ${amount} مليون`).trim(),
  }
}

export function inboundQuestion(value) {
  if(typeof value!=='string'||!value)return null
  const normalized=normalizeShorthand(normalizeSearchText(normalizeMeasurements(value)))
  return areaOrBudget(normalized)?.question??null
}
