import { inventoryFreshness, type InventoryUnit } from "@/lib/inventory";

export interface SearchCriteria {
  // A linked search only ranks non-payment criteria locally. It cannot
  // approve a schedule from the short description of a unit.
  reviewPlans?: boolean;
  regionLabel: string;
  regionTerms: string[];
  unitType: string;
  typeAliases: string[];
  budgetMax: number | null;
  budgetMode: "max" | "target";
  bedrooms: number | null;
  areaMin: number | null;
  areaMax: number | null;
  areaTarget?: number;
  clarification?: { question: string; areaQuery: string; budgetQuery: string; amount: string };
  immediateDelivery: boolean;
  deliveryYearsMax: number | null;
  installmentsYearsMin: number | null;
  downPaymentMax: number | null;
  downPaymentCashMax: number | null;
  monthlyInstallmentMax: number | null;
  finishing: "finished" | "core-shell" | "";
  freeTokens: string[];
}

export interface RankedInventoryUnit {
  unit: InventoryUnit;
  score: number;
  exact: boolean;
  matchReasons: string[];
  differences: string[];
  paymentEstimate: PaymentEstimate | null;
}

export interface PaymentEstimate {
  monthlyInstallment: number;
}

export interface SearchOutput {
  query: string;
  interpreted: string;
  exact: RankedInventoryUnit[];
  alternatives: RankedInventoryUnit[];
  totalExact: number;
  totalAlternatives: number;
  projectScoped?: boolean;
  criteria: SearchCriteria;
}

const REGION_GROUPS = [
  {
    label: "الساحل الشمالي",
    aliases: ["الساحل", "الساحل الشمالي", "north coast", "sahel", "راس الحكمه", "رأس الحكمة", "ras el hekma", "sidi abdel rahman", "العلمين"],
  },
  {
    label: "القاهرة الجديدة ومستقبل سيتي",
    aliases: ["التجمع", "القاهره الجديده", "القاهرة الجديدة", "new cairo", "fifth settlement", "mostakbal", "مستقبل سيتي", "المستقبل"],
  },
  {
    label: "الشيخ زايد وأكتوبر",
    aliases: ["زايد", "الشيخ زايد", "sheikh zayed", "october", "اكتوبر", "أكتوبر", "6 october", "6th of october"],
  },
  {
    label: "العين السخنة",
    aliases: ["السخنه", "السخنة", "العين السخنه", "العين السخنة", "ain sokhna", "sokhna", "الجلاله", "الجلالة", "galala"],
  },
  {
    label: "العاصمة الإدارية",
    aliases: ["العاصمه", "العاصمة", "العاصمه الاداريه", "العاصمة الإدارية", "new capital", "administrative capital"],
  },
  {
    label: "الشروق وهليوبوليس",
    aliases: ["الشروق", "shorouk", "heliopolis", "هليوبوليس", "مصر الجديده", "مصر الجديدة"],
  },
];

const TYPE_GROUPS = [
  { label: "iVilla", aliases: ["ivilla", "i villa", "i-villa", "اي فيلا", "آي فيلا", "اى فيلا"] },
  { label: "Standalone Villa", aliases: ["standalone", "stand alone", "ستاندالون", "فيلا مستقله", "فيلا مستقلة"] },
  { label: "Twin House", aliases: ["twin house", "توين هاوس", "توين"] },
  { label: "Townhouse", aliases: ["townhouse", "town house", "تاون هاوس", "تاون"] },
  { label: "Duplex", aliases: ["duplex", "دوبلكس", "دوبليكس"] },
  { label: "Penthouse", aliases: ["penthouse", "بنتهاوس", "بنت هاوس"] },
  { label: "Chalet", aliases: ["chalet", "شاليه", "شاليهات", "cabin", "كابن", "كابينه", "كابينة"] },
  { label: "Apartment", aliases: ["apartment", "شقه", "شقة", "شقق", "flat"] },
  { label: "Villa", aliases: ["villa", "فيلا", "فلل"] },
  { label: "Studio", aliases: ["studio", "ستوديو"] },
  { label: "Office", aliases: ["office", "مكتب", "اداري", "إداري", "administrative"] },
  { label: "Clinic", aliases: ["clinic", "عياده", "عيادة", "medical"] },
  { label: "Retail", aliases: ["retail", "shop", "محل", "تجاري", "commercial"] },
];

// Supabase inventory names are supplied by developers in English. Keep a
// small, explicit bilingual alias layer for brand/project names so Arabic
// searches resolve to the same canonical text without duplicating unit rows.
// Longer aliases are applied first to avoid replacing "ديستريكت 5" inside
// "كامبس ديستريكت 5" before the full project name is recognized.
const QUERY_ALIAS_GROUPS: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: "campus district 5", aliases: ["كامبس ديستريكت 5", "كامبس ديستركت 5"] },
  { canonical: "crescent walk", aliases: ["كريسنت ووك", "كريسينت ووك"] },
  { canonical: "district 5", aliases: ["ديستريكت 5", "ديستركت 5"] },
  { canonical: "seazen", aliases: ["سيزن", "سيزين", "سي زين"] },
  { canonical: "ramla", aliases: ["رملا", "رمله", "رملة"] },
  { canonical: "marakez", aliases: ["مراكز", "ماركيز"] },
  { canonical: "al qamzi developments", aliases: ["القمزي للتطوير", "القمزي", "قمزي"] },
  { canonical: "plato residence", aliases: ["بلاتو ريزيدنس"] },
  { canonical: "capital hills", aliases: ["كابيتال هيلز"] },
  { canonical: "mountain view", aliases: ["ماونتن فيو", "ماونتين فيو", "ماونت فيو", "مونتن فيو", "ماونتن ڤيو"] },
  { canonical: "aliva", aliases: ["اليفا", "أليفا", "إليفا", "آليفا", "عليفا", "اليڤا", "الايفا"] },
  { canonical: "icity", aliases: ["اي سيتي", "آي سيتي", "اى سيتى", "اي ستي", "ايسيتي"] },
];

const STOP_WORDS = new Set(
  [
    "عايز",
    "عاوزه",
    "عايزة",
    "محتاج",
    "محتاجه",
    "بدور",
    "على",
    "في",
    "من",
    "الي",
    "إلى",
    "او",
    "أو",
    "و",
    "لي",
    "ليا",
    "عقار",
    "وحده",
    "وحدة",
    "property",
    "unit",
    "want",
    "need",
    "looking",
    "for",
    "in",
    "with",
    "under",
    "below",
    "million",
    "مليون",
    "جنيه",
    "egp",
    "تحت",
    "اقل",
    "أقل",
    "حتى",
    "فوق",
    "اكتر",
    "أكتر",
    "اكثر",
    "أكثر",
    "حد",
    "اقصى",
    "أقصى",
    "ميزانيه",
    "ميزانية",
    "budget",
    "maximum",
    "minimum",
    "over",
    "above",
    "قسط",
    "اقساط",
    "أقساط",
    "شهري",
    "شهريا",
    "بالشهر",
    "مقدم",
    "ومقدم",
    "الف",
    "ألف",
    "monthly",
    "installment",
    "payment",
    "cash",
    "thousand",
    "غرف",
    "غرفه",
    "غرفة",
    "bedroom",
    "bedrooms",
    "متر",
    "sqm",
    "m2",
    "سنه",
    "سنة",
    "سنين",
    "years",
    "year",
    // Conversational filler from voice requests ("أنا بدور على عروض أليفا").
    "انا",
    "أنا",
    "ادور",
    "أدور",
    "بدورلي",
    "عن",
    "مشروع",
    "كمبوند",
    "عرض",
    "عروض",
    "العرض",
    "العروض",
    "اوفر",
    "أوفر",
    "الاوفر",
    "offer",
    "offers",
    "سداد",
    "نظام",
    "انظمه",
    "أنظمة",
    "انظمة",
    "الجديد",
    "الجديده",
    "الجديدة",
    // Question words about rent, yield and price ("الإيجار في آي سيتي التجمع كام؟").
    "كام",
    "بكام",
    "قد",
    "ايه",
    "إيه",
    "ايجار",
    "إيجار",
    "الايجار",
    "الإيجار",
    "للايجار",
    "بالايجار",
    "rent",
    "rental",
    "عائد",
    "العائد",
    "yield",
    "roi",
    "سعر",
    "السعر",
    "اسعار",
    "أسعار",
    "الاسعار",
    "الأسعار",
    "price",
    "prices",
  ].map((word) => normalizeText(word)),
);

function arabicDigitToLatin(character: string): string {
  const index = "٠١٢٣٤٥٦٧٨٩".indexOf(character);
  return index >= 0 ? String(index) : character;
}

export function normalizeText(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[٠-٩]/g, arabicDigitToLatin)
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

function normalizeSearchQuery(value: string): string {
  // Capture square metres before generic normalization drops the superscript.
  // Leave project names, IDs and every other normalizeText consumer untouched.
  const measured = value.replace(/[٠-٩]/g, arabicDigitToLatin)
    .replace(/٪/g, "%")
    .replace(/(\d)٫(?=\d)/g, "$1.")
    .replace(/(\d),(?=\d{1,2}\s*(?:m\b|million|مليون))/gi, "$1.")
    .replace(/(\d)[,٬](?=\d{3}(?:[,٬]\d{3})*(?!\d))/g, "$1")
    .replace(/(\d)\s*(?:[mم][²2]|sq\.?\s*m|square\s+met(?:er|re)s?|متر(?:\s+مربع)?|م)(?![\p{L}\p{N}])/giu, "$1 sqm");
  let normalized = ` ${normalizeText(measured)} `;
  const replacements = QUERY_ALIAS_GROUPS.flatMap((group) =>
    group.aliases.map((alias) => ({
      alias: normalizeText(alias),
      canonical: normalizeText(group.canonical),
    })),
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const replacement of replacements) {
    const needle = ` ${replacement.alias} `;
    if (replacement.alias && normalized.includes(needle)) {
      normalized = normalized.split(needle).join(` ${replacement.canonical} `);
    }
  }

  // Monetary shorthand stays monetary with an explicit money cue. A bare
  // 2–4 digit "m" can also be a floor area, so ask before showing prices.
  return normalized.replace(/(\d+(?:\.\d+)?)\s*m\b/g, (match: string, amount: string, at: number, text: string) => {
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

// Compare the consonant shape of Arabic and English names. Developers often
// publish an English-only name (City Edge) while visitors type its Arabic
// pronunciation (سيتي إيدج). This works for newly added names without a
// per-project dictionary; aliases above remain for exceptional spellings.
function phoneticToken(value: string): string {
  let token = normalizeText(value);
  if (/^[a-z]+$/.test(token)) {
    token = token
      .replace(/dge/g, "dj")
      .replace(/ch/g, "sh")
      .replace(/sh/g, "s")
      .replace(/th/g, "t")
      .replace(/ph/g, "f")
      .replace(/qu/g, "k")
      .replace(/c(?=[eiy])/g, "s")
      .replace(/[cq]/g, "k")
      .replace(/g(?=[eiy])/g, "j")
      .replace(/p/g, "b")
      .replace(/x/g, "ks")
      .replace(/[aeiouy]/g, "");
  } else if (/^[\u0600-\u06ff]+$/.test(token)) {
    token = token
      .replace(/ج/g, "j")
      .replace(/ش/g, "s")
      .replace(/خ/g, "kh")
      .replace(/غ/g, "gh")
      .replace(/ث/g, "t")
      .replace(/ذ/g, "d")
      .replace(/ظ/g, "z")
      .replace(/ض/g, "d")
      .replace(/ص/g, "s")
      .replace(/ط/g, "t")
      .replace(/ق/g, "k")
      .replace(/ك/g, "k")
      .replace(/ب/g, "b")
      .replace(/ف/g, "f")
      .replace(/د/g, "d")
      .replace(/ر/g, "r")
      .replace(/ز/g, "z")
      .replace(/س/g, "s")
      .replace(/ت/g, "t")
      .replace(/ن/g, "n")
      .replace(/م/g, "m")
      .replace(/ل/g, "l")
      .replace(/ه/g, "h")
      .replace(/ح/g, "h")
      .replace(/ع/g, "a")
      .replace(/[اوي]/g, "");
  }
  return token.replace(/(.)\1+/g, "$1");
}

function phoneticDistance(left: string, right: string, maxDistance: number): number {
  if (left === right) return 0;
  if (Math.abs(left.length - right.length) > maxDistance) return maxDistance + 1;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function phoneticNameMatch(queryTokens: string[], name: string): boolean {
  const nameTokens = normalizeText(name).split(" ").filter(Boolean);
  if (!queryTokens.length || !nameTokens.length) return false;
  const querySounds = queryTokens.map(phoneticToken);
  const nameSounds = nameTokens.map(phoneticToken);
  const maxDistance = querySounds.length > 1 ? 2 : 1;
  const used = new Set<number>();
  return querySounds.every((sound) => {
    if (sound.length < 2) return false;
    const index = nameSounds.findIndex((candidate, at) =>
      !used.has(at) && candidate.length >= 2 &&
      (candidate === sound ||
        (sound.length >= 3 && candidate.length >= 3 &&
          phoneticDistance(sound, candidate, maxDistance) <= (Math.max(sound.length, candidate.length) >= 5 ? maxDistance : 1))),
    );
    if (index < 0) return false;
    used.add(index);
    return true;
  });
}

function includesAny(text: string, aliases: string[]): boolean {
  return aliases.some((alias) => text.includes(normalizeText(alias)));
}

function parseNumber(value: string): number {
  return Number(value.replace(/,/g, "."));
}

function parseBudget(normalized: string): number | null {
  const millions = [...normalized.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:مليون|million|mn|m\b)/g)];
  for (const million of millions) {
    const prefix = normalized.slice(Math.max(0, (million.index ?? 0) - 24), million.index ?? 0);
    if (!/(?:مقدم|down payment|قسط|monthly)/.test(prefix)) return parseNumber(million[1]) * 1_000_000;
  }

  const explicit = normalized.match(/(?:budget|price|egp|ميزانيه|سعر)\s*(\d{6,})\b|(\d{6,})\s*(?:egp\b|جنيه)/);
  if (explicit && !/(?:مقدم|down payment|قسط|monthly)/.test(normalized.slice(0, explicit.index))) {
    return Number(explicit[1] || explicit[2]);
  }
  const raw = normalized.match(/(?:تحت|اقل من|اقل|حتى|max|maximum|under|below)\s*(\d[\d,]{5,})/);
  if (raw) return Number(raw[1].replace(/,/g, ""));

  return null;
}

function parseMoneyValue(value: string): number | null {
  const match = value.match(/(\d+(?:[.,]\d+)?)\s*(مليون|million|mn|m\b|الف|ألف|thousand|k\b)?/);
  if (!match) return null;
  const amount = parseNumber(match[1]);
  const scale = /مليون|million|mn|m\b/.test(match[2] || "")
    ? 1_000_000
    : /الف|ألف|thousand|k\b/.test(match[2] || "")
      ? 1_000
      : 1;
  return amount * scale;
}

function parseCashAfter(normalized: string, patterns: string[]): number | null {
  for (const pattern of patterns) {
    const match = normalized.match(new RegExp(`${pattern}[^0-9]{0,12}(\\d+(?:[.,]\\d+)?\\s*(?:مليون|million|mn|m\\b|الف|ألف|thousand|k\\b)?)`));
    if (match) return parseMoneyValue(match[1]);
  }
  return null;
}

function parseBudgetMode(normalized: string): "max" | "target" {
  return /(?:تحت|اقل من|اقل|حتى|حد اقصى|max|maximum|under|below)/.test(normalized)
    ? "max"
    : "target";
}

function parseBedrooms(normalized: string): number | null {
  const numeric = normalized.match(/(\d+)\s*(?:غرفه|غرف|bedroom|bedrooms|br\b)/);
  if (numeric) return Number(numeric[1]);

  const words: Array<[number, string[]]> = [
    [1, ["غرفه واحده", "غرفة واحدة", "one bedroom", "1br"]],
    [2, ["غرفتين", "غرفتان", "two bedrooms", "2br"]],
    [3, ["3 غرف", "ثلاث غرف", "three bedrooms", "3br"]],
    [4, ["4 غرف", "اربع غرف", "أربع غرف", "four bedrooms", "4br"]],
    [5, ["5 غرف", "خمس غرف", "five bedrooms", "5br"]],
  ];
  return words.find(([, aliases]) => includesAny(normalized, aliases))?.[0] ?? null;
}

function parseArea(normalized: string): { min: number | null; max: number | null; target?: number } {
  const range = normalized.match(/(\d{2,4})\s*(?:-|ل|الى|إلى|to)\s*(\d{2,4})\s*(?:متر|sqm|m2|م²)?/);
  if (range) {
    const first = Number(range[1]);
    const second = Number(range[2]);
    return { min: Math.min(first, second), max: Math.max(first, second) };
  }

  const max = normalized.match(/(?:تحت|اقل من|اقل|حتى|under|below|max)\s*(\d{2,4})\s*(?:متر|sqm|m2|م²)/);
  if (max) return { min: null, max: Number(max[1]) };

  const min = normalized.match(/(?:فوق|اكتر من|اكثر من|over|above|min)\s*(\d{2,4})\s*(?:متر|sqm|m2|م²)/);
  if (min) return { min: Number(min[1]), max: null };

  const exact = normalized.match(/(\d{2,4})\s*(?:متر|sqm|m2|م²)/);
  if (exact) {
    const area = Number(exact[1]);
    return { min: Math.max(0, area - 10), max: area + 10, target: area };
  }

  return { min: null, max: null };
}

function parseYears(normalized: string, keywords: string[]): number | null {
  for (const keyword of keywords) {
    const after = normalized.match(new RegExp(`${keyword}[^0-9]{0,12}(\\d{1,2})\\s*(?:سنه|سنة|سنين|year|years)`));
    if (after) return Number(after[1]);
  }
  return null;
}

function parseDownPayment(normalized: string): number | null {
  const match = normalized.match(/(?:مقدم|down payment|dp)\s*(\d+(?:[.,]\d+)?)\s*%/);
  return match ? parseNumber(match[1]) : null;
}

function parseDownPaymentCash(normalized: string): number | null {
  if (/(?:مقدم|down payment|cash down)[^%]{0,24}%/.test(normalized)) return null;
  return parseCashAfter(normalized, ["مقدم", "down payment", "cash down"]);
}

// Consume the monthly clause once. Its "under" or "EGP" must not become
// a second, much smaller, constraint on the total price of the property.
function monthlyClause(text: string) {
  const amount = "(\\d+(?:\\.\\d+)?\\s*(?:مليون|million|mn|الف|thousand|k\\b)?)(?:\\s*(?:جنيه|egp\\b))?";
  const cap = "(?:(?:في حدود|اقل من|حد اقصي|تحت|حتي|under|below|max|up to)\\s+)?";
  const period = "(?:شهريا?|بالشهر|في الشهر|monthly(?: instal{1,2}ment| payment)?|per month)";
  const start = "(?:^|\\s)(?:و?قسط\\s+)?";
  const before = new RegExp(start + period + "\\s+" + cap + amount + "(?![\\d%]|\\s*(?:%|years?|سنين|سنه|sqm|غرف|bedrooms?))");
  const after = new RegExp(start + cap + amount + "\\s+" + period + "(?=$|\\s)");
  const found = text.match(before) || text.match(after);
  if (!found) return { monthly: null, remaining: text };
  return { monthly: parseMoneyValue(found[1]), remaining: text.replace(found[0], " ").trim() };
}

function meaningfulTokens(normalized: string): string[] {
  return [...new Set(
    normalized
      .split(" ")
      .map((token) => token.trim())
      .filter((token) => token.length > 1 && !STOP_WORDS.has(token) && !/^\d+(?:\.\d+)?%?$/.test(token)),
  )];
}

type ReviewedTerms = Partial<Record<"area" | "unit_type", { label:string; aliases:string[] }>> & { checkPlans?: boolean };

export function parseSearchQuery(query: string, reviewed?: ReviewedTerms): SearchCriteria {
  const { monthly, remaining: normalized } = monthlyClause(normalizeSearchQuery(query));
  const region = reviewed?.area ?? REGION_GROUPS.find((group) => includesAny(normalized, group.aliases));
  const unitType = reviewed?.unit_type ?? TYPE_GROUPS.find((group) => includesAny(normalized, group.aliases));
  const area = parseArea(normalized);
  const bare = normalized.match(/(?:^|\s)([1-9]\d{1,3})m\b/);
  const amount = bare?.[1];
  const clarification = amount ? {
    amount,
    question: `تقصد مساحة ${amount} متر ولا ميزانية ${amount} مليون؟`,
    areaQuery: normalized.replace(bare[0], ` ${amount} متر`).trim(),
    budgetQuery: normalized.replace(bare[0], ` ${amount} مليون`).trim(),
  } : undefined;
  const finishing = includesAny(normalized, ["fully finished", "finished", "متشطب", "تشطيب كامل", "كامل التشطيب"])
    ? "finished"
    : includesAny(normalized, ["core shell", "core & shell", "نصف تشطيب", "بدون تشطيب"])
      ? "core-shell"
      : "";
  const structuredAliases = [
    ...(region?.aliases ?? []),
    ...(unitType?.aliases ?? []),
    "استلام فوري",
    "فوري",
    "ready to move",
    "متشطب",
    "تشطيب كامل",
    "fully finished",
    "core shell",
    "نصف تشطيب",
  ].map(normalizeText);
  const freeTokens = meaningfulTokens(normalized).filter((token) => {
    if (monthly !== null && (/^و\d+$/.test(token) || ["تقسيط", "وتقسيط", "and", "و", "down"].includes(token))) return false;
    if ((area.min !== null || area.max !== null) && ["area", "مساحه", "مساحتها", "مساحته", "بمساحه", "bua", "hotel", "فندقي", "فندقيه"].includes(token)) return false;
    return !structuredAliases.some((alias) => alias.split(" ").includes(token));
  });

  return {
    regionLabel: region?.label ?? "",
    regionTerms: region?.aliases.map(normalizeText) ?? [],
    unitType: unitType?.label ?? "",
    typeAliases: unitType?.aliases.map(normalizeText) ?? [],
    ...(clarification ? { clarification } : {}),
    budgetMax: clarification ? null : parseBudget(normalized),
    budgetMode: parseBudgetMode(normalized),
    bedrooms: parseBedrooms(normalized),
    areaMin: area.min,
    areaMax: area.max,
    ...(area.target ? { areaTarget: area.target } : {}),
    immediateDelivery: includesAny(normalized, ["استلام فوري", "فوري", "ready to move", "ready now", "immediate delivery"]),
    deliveryYearsMax: parseYears(normalized, ["استلام", "delivery", "تسليم"]),
    installmentsYearsMin: parseYears(normalized, ["تقسيط", "installments", "payment plan", "قسط"]),
    downPaymentMax: parseDownPayment(normalized),
    downPaymentCashMax: parseDownPaymentCash(normalized),
    monthlyInstallmentMax: monthly,
    finishing,
    freeTokens,
  };
}

const preparedText = new WeakMap<InventoryUnit, string>();

function searchableText(unit: InventoryUnit): string {
  const cached = preparedText.get(unit);
  if (cached) return cached;
  const value = normalizeText(
    [
      unit.project_name,
      unit.developer,
      unit.location,
      unit.unit_type,
      unit.bedrooms_text,
      unit.finishing,
      unit.delivery_text,
      unit.description,
    ].join(" "),
  );
  preparedText.set(unit, value);
  return value;
}

function unitBedrooms(unit: InventoryUnit): number | null {
  const match = normalizeText(unit.bedrooms_text).match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function firstNumber(value: string): number | null {
  const match = normalizeText(value).match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function paymentPercent(value: string): number | null {
  const match = normalizeText(value).match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) : null;
}

function formatMoney(value: number): string {
  return `${new Intl.NumberFormat("en-EG", { maximumFractionDigits: 0 }).format(value)} EGP`;
}

function dedupeUnits(units: InventoryUnit[], byArea: boolean, monthly: boolean): InventoryUnit[] {
  const grouped = new Map<string, InventoryUnit>();
  for (const unit of units) {
    const group = normalizeText([unit.project_name, unit.unit_type, unit.bedrooms_text].join("|"));
    // Keep distinct layouts for area filters and budgets within a named project.
    // A cheaper unit can have a higher monthly payment. Do not discard a
    // different payment schedule before the shortlist reaches the server.
    const layout = byArea ? `${group}|${unit.area_sqm}` : group;
    const key = monthly ? JSON.stringify([layout, "phase" in unit ? unit.phase : null, unit.down_payment_text, unit.installments_text]) : layout;
    const current = grouped.get(key);
    if (!current || unit.starting_price < current.starting_price) grouped.set(key, unit);
  }
  return [...grouped.values()];
}

function rankUnit(unit: InventoryUnit, criteria: SearchCriteria, normalizedQuery: string, monthly?: number): RankedInventoryUnit {
  const haystack = searchableText(unit);
  const matchReasons: string[] = [];
  const differences: string[] = [];
  let score = 0;
  // A maximum deposit is a constraint, never an instruction to refinance the unit.
  const paymentEstimate = monthly !== undefined && Number.isSafeInteger(monthly) && monthly > 0
    ? { monthlyInstallment: monthly } : null;

  const normalizedProject = normalizeText(unit.project_name);
  const normalizedDeveloper = normalizeText(unit.developer);
  const normalizedLocation = normalizeText(unit.location);
  const normalizedType = normalizeText(unit.unit_type);

  const projectNameMatch = Boolean(
    normalizedProject &&
      (normalizedQuery === normalizedProject ||
        (criteria.freeTokens.length > 0 &&
          criteria.freeTokens.every((token) => normalizedProject.includes(token)) &&
          (criteria.freeTokens.length >= 2 || normalizedProject === criteria.freeTokens[0]))),
  );
  const projectPhoneticMatch = phoneticNameMatch(criteria.freeTokens, unit.project_name);
  const developerNameMatch = Boolean(
    normalizedDeveloper &&
      (normalizedQuery === normalizedDeveloper ||
        (criteria.freeTokens.length > 0 &&
          criteria.freeTokens.every((token) => normalizedDeveloper.includes(token)) &&
          (criteria.freeTokens.length >= 2 || normalizedDeveloper === criteria.freeTokens[0]))),
  );
  const developerPhoneticMatch = phoneticNameMatch(criteria.freeTokens, unit.developer);
  const locationNameMatch = Boolean(normalizedLocation && normalizedQuery.includes(normalizedLocation));

  if (projectNameMatch || projectPhoneticMatch) {
    score += 120;
    matchReasons.push("اسم المشروع مطابق");
  }
  if (developerNameMatch || developerPhoneticMatch) {
    score += 85;
    matchReasons.push("المطوّر مطابق");
  }
  if (locationNameMatch) {
    score += 70;
    matchReasons.push("الموقع مطابق");
  }

  const tokenMatches = criteria.freeTokens.filter((token) => haystack.includes(token));
  const tokenCoverage = criteria.freeTokens.length ? tokenMatches.length / criteria.freeTokens.length : 1;
  score += tokenMatches.length * 12;

  if (criteria.regionTerms.length) {
    if (criteria.regionTerms.some((term) => normalizedLocation.includes(term) || haystack.includes(term))) {
      score += 42;
      matchReasons.push(`في ${criteria.regionLabel}`);
    } else {
      differences.push(`الموقع مختلف عن ${criteria.regionLabel}`);
    }
  }

  if (criteria.typeAliases.length) {
    if (criteria.typeAliases.some((alias) => normalizedType.includes(alias) || haystack.includes(alias))) {
      score += 45;
      matchReasons.push(`نوع الوحدة ${criteria.unitType}`);
    } else {
      differences.push(`نوع الوحدة ${unit.unit_type || "مختلف"}`);
    }
  }

  if (criteria.budgetMax !== null) {
    const gap = unit.starting_price - criteria.budgetMax;
    const gapRatio = Math.abs(gap) / criteria.budgetMax;
    if (criteria.budgetMode === "target") {
      score += Math.max(0, 50 - gapRatio * 100);
      if (gapRatio <= 0.25) {
        matchReasons.push("قريب من الميزانية");
      } else {
        differences.push(
          gap > 0
            ? `أعلى من الميزانية بـ ${formatMoney(gap)}`
            : `أقل من الميزانية بـ ${formatMoney(Math.abs(gap))}`,
        );
      }
    } else if (unit.starting_price <= criteria.budgetMax) {
      score += 38 + Math.max(0, 12 - gapRatio * 12);
      matchReasons.push("داخل الميزانية");
    } else {
      differences.push(`أعلى من الميزانية بـ ${formatMoney(gap)}`);
      score -= Math.min(35, (gap / criteria.budgetMax) * 50);
    }
  }

  if (criteria.bedrooms !== null) {
    const bedrooms = unitBedrooms(unit);
    if (bedrooms === criteria.bedrooms) {
      score += 28;
      matchReasons.push(`${criteria.bedrooms} غرف`);
    } else {
      differences.push(bedrooms ? `${bedrooms} غرف بدل ${criteria.bedrooms}` : "عدد الغرف غير محدد");
    }
  }

  if (criteria.areaMin !== null || criteria.areaMax !== null) {
    const area = unit.area_sqm;
    const inRange =
      area !== null &&
      (criteria.areaMin === null || area >= criteria.areaMin) &&
      (criteria.areaMax === null || area <= criteria.areaMax);
    if (inRange) {
      score += 25;
      if (criteria.areaTarget && area !== criteria.areaTarget) {
        differences.push(`المساحة ${area} م² بدل ${criteria.areaTarget} م²`);
      } else {
        matchReasons.push("المساحة مناسبة");
      }
    } else {
      differences.push(area ? `المساحة ${area} م²` : "المساحة غير محددة");
    }
  }

  if (criteria.immediateDelivery) {
    if (includesAny(normalizeText(unit.delivery_text), ["فوري", "ready", "immediate", "6 months", "6 شهور"])) {
      score += 30;
      matchReasons.push("استلام قريب أو فوري");
    } else {
      differences.push(`الاستلام: ${unit.delivery_text || "غير محدد"}`);
    }
  }

  if (criteria.deliveryYearsMax !== null) {
    const years = firstNumber(unit.delivery_text);
    if (years !== null && years <= criteria.deliveryYearsMax) {
      score += 20;
      matchReasons.push("موعد الاستلام مناسب");
    } else {
      differences.push(`الاستلام: ${unit.delivery_text || "غير محدد"}`);
    }
  }

  if (criteria.reviewPlans) score += 1;
  if (!criteria.reviewPlans && criteria.installmentsYearsMin !== null) {
    const years = firstNumber(unit.installments_text);
    if (years !== null && years >= criteria.installmentsYearsMin) {
      score += 18;
      matchReasons.push("مدة التقسيط مناسبة");
    } else {
      differences.push(`التقسيط: ${unit.installments_text || "غير محدد"}`);
    }
  }

  if (!criteria.reviewPlans && criteria.downPaymentMax !== null) {
    const downPayment = paymentPercent(unit.down_payment_text);
    if (downPayment !== null && downPayment <= criteria.downPaymentMax) {
      score += 18;
      matchReasons.push("المقدم مناسب");
    } else {
      differences.push(`المقدم: ${unit.down_payment_text || "غير محدد"}`);
    }
  }

  if (!criteria.reviewPlans && criteria.downPaymentCashMax !== null) {
    const requiredPercent = paymentPercent(unit.down_payment_text);
    const requiredCash = requiredPercent === null ? null : unit.starting_price * (requiredPercent / 100);
    if (requiredCash !== null && requiredCash <= criteria.downPaymentCashMax) {
      score += 22;
      matchReasons.push("المقدم النقدي مناسب");
    } else {
      differences.push(
        requiredCash === null
          ? "قيمة المقدم غير محددة"
          : `المقدم المطلوب أعلى بـ ${formatMoney(requiredCash - criteria.downPaymentCashMax)}`,
      );
    }
  }

  if (criteria.monthlyInstallmentMax !== null) {
    if (!paymentEstimate) {
      differences.push("القسط الشهري محتاج تأكيد");
      // Keep candidates for a monthly-only search without claiming a match.
      if (criteria.freeTokens.length === 0) score += 1;
    } else if (paymentEstimate.monthlyInstallment <= criteria.monthlyInstallmentMax) {
      score += 28;
      matchReasons.push("القسط الشهري التقريبي في حدود المطلوب");
    } else {
      differences.push("القسط الشهري التقريبي أعلى من المطلوب");
    }
  }

  if (criteria.finishing) {
    const finishing = normalizeText(unit.finishing);
    const matches =
      criteria.finishing === "finished"
        ? includesAny(finishing, ["finished", "متشطب", "تشطيب كامل", "fully"])
        : includesAny(finishing, ["core shell", "core & shell", "بدون تشطيب", "نصف تشطيب"]);
    if (matches) {
      score += 20;
      matchReasons.push(criteria.finishing === "finished" ? "متشطب" : "Core & Shell");
    } else {
      differences.push(`التشطيب: ${unit.finishing || "غير محدد"}`);
    }
  }

  const hasStructuredCriteria = Boolean(
    criteria.regionTerms.length ||
      criteria.typeAliases.length ||
      criteria.budgetMax !== null ||
      criteria.bedrooms !== null ||
      criteria.areaMin !== null ||
      criteria.areaMax !== null ||
      criteria.immediateDelivery ||
      criteria.deliveryYearsMax !== null ||
      criteria.installmentsYearsMin !== null ||
      criteria.downPaymentMax !== null ||
      criteria.downPaymentCashMax !== null ||
      criteria.monthlyInstallmentMax !== null ||
      criteria.finishing,
  );

  const freeTextExact =
    criteria.freeTokens.length === 0 ||
    projectNameMatch ||
    projectPhoneticMatch ||
    developerNameMatch ||
    developerPhoneticMatch ||
    (criteria.freeTokens.length >= 2 && tokenCoverage === 1);
  const areaWithoutNameMatch = (criteria.areaMin !== null || criteria.areaMax !== null) && tokenCoverage === 0;
  if (criteria.freeTokens.length && (!hasStructuredCriteria || areaWithoutNameMatch) && !freeTextExact) {
    differences.push("الاسم أو الوصف مش مطابق بشكل كافي");
  }
  const exact =
    differences.length === 0 &&
    (hasStructuredCriteria
      ? criteria.freeTokens.length === 0 || tokenCoverage >= 0.5
      : freeTextExact);
  return { unit, score, exact, matchReasons: [...new Set(matchReasons)], differences: [...new Set(differences)], paymentEstimate };
}

function criteriaSummary(criteria: SearchCriteria): string {
  const parts: string[] = [];
  if (criteria.unitType) parts.push(criteria.unitType);
  if (criteria.regionLabel) parts.push(criteria.regionLabel);
  if (criteria.budgetMax !== null) {
    parts.push(
      criteria.budgetMode === "target"
        ? `ميزانية حوالي ${formatMoney(criteria.budgetMax)}`
        : `حد أقصى ${formatMoney(criteria.budgetMax)}`,
    );
  }
  if (criteria.bedrooms !== null) parts.push(`${criteria.bedrooms} غرف`);
  if (criteria.areaMin !== null || criteria.areaMax !== null) {
    parts.push(
      criteria.areaMin !== null && criteria.areaMax !== null
        ? `${criteria.areaMin}–${criteria.areaMax} م²`
        : criteria.areaMin !== null
          ? `من ${criteria.areaMin} م²`
          : `حتى ${criteria.areaMax} م²`,
    );
  }
  if (criteria.immediateDelivery) parts.push("استلام فوري");
  if (criteria.deliveryYearsMax !== null) parts.push(`استلام خلال ${criteria.deliveryYearsMax} سنة`);
  if (criteria.installmentsYearsMin !== null) parts.push(`تقسيط ${criteria.installmentsYearsMin} سنة أو أكتر`);
  if (criteria.downPaymentMax !== null) parts.push(`مقدم حتى ${criteria.downPaymentMax}%`);
  if (criteria.downPaymentCashMax !== null) parts.push(`مقدم نقدي حتى ${formatMoney(criteria.downPaymentCashMax)}`);
  if (criteria.monthlyInstallmentMax !== null) parts.push(`قسط شهري تقريبي حتى ${formatMoney(criteria.monthlyInstallmentMax)}`);
  if (criteria.finishing) parts.push(criteria.finishing === "finished" ? "متشطب" : "Core & Shell");
  return parts.length ? `فهمنا طلبك: ${parts.join(" · ")}` : "رتبنا النتائج حسب أقرب تطابق لكلامك";
}

function searchInventoryUncached(units: InventoryUnit[], query: string, reviewed?: ReviewedTerms): SearchOutput {
  const normalizedQuery = normalizeSearchQuery(query);
  const criteria = parseSearchQuery(query, reviewed);
  if (reviewed?.checkPlans && [criteria.installmentsYearsMin,criteria.downPaymentMax,criteria.downPaymentCashMax]
    .some(value => value !== null)) {
    criteria.reviewPlans = true;
    // Only remove tokens which the parser actually consumed as conditions.
    criteria.freeTokens = criteria.freeTokens.filter(token =>
      !(criteria.installmentsYearsMin !== null && ["installments","payment","plan","تقسيط","سنين","سنوات"].includes(token)) &&
      !((criteria.downPaymentMax !== null || criteria.downPaymentCashMax !== null) &&
        ["مقدم","المقدم","down","payment","cash"].includes(token)));
  }
  if (!normalizedQuery || criteria.clarification) {
    return {
      query,
      interpreted: criteria.clarification?.question || "",
      exact: [],
      alternatives: [],
      totalExact: 0,
      totalAlternatives: 0,
      criteria,
    };
  }

  const budgetDistance = (result: RankedInventoryUnit) => {
    if (criteria.budgetMax !== null) {
      return Math.abs(result.unit.starting_price - criteria.budgetMax) / criteria.budgetMax;
    }
    if (!criteria.reviewPlans && criteria.downPaymentCashMax !== null) {
      const requiredPercent = paymentPercent(result.unit.down_payment_text);
      const requiredCash = requiredPercent === null ? null : result.unit.starting_price * (requiredPercent / 100);
      return requiredCash === null ? Number.POSITIVE_INFINITY : Math.abs(requiredCash - criteria.downPaymentCashMax) / criteria.downPaymentCashMax;
    }
    return 0;
  };
  const mismatchWeight = (result: RankedInventoryUnit) => {
    const typeMismatch = criteria.typeAliases.length && !result.matchReasons.some((reason) => reason.startsWith("نوع الوحدة"));
    const regionMismatch = criteria.regionTerms.length && !result.matchReasons.some((reason) => reason.startsWith("في "));
    return (typeMismatch ? 100 : 0) + (regionMismatch ? 30 : 0) + result.differences.length;
  };

  const byArea = criteria.areaMin !== null || criteria.areaMax !== null;
  let candidates = units;
  let projectScoped = false;
  if ((byArea || criteria.budgetMax !== null || criteria.monthlyInstallmentMax !== null) && criteria.freeTokens.length) {
    // An explicit full project name takes precedence over a shared type,
    // neighbouring project in a description, or a closer budget elsewhere.
    const words = ` ${normalizedQuery} `;
    const named = candidates.filter(unit => {
      const name = normalizeText(unit.project_name);
      return name.length >= 3 && words.includes(` ${name} `) &&
        name.split(" ").some(token => criteria.freeTokens.includes(token));
    });
    if (named.length) {
      candidates = named;
      projectScoped = true;
    }
  }

  // Two identical layouts may have different authoritative schedules.
  const shortlist = criteria.reviewPlans ? candidates :
    dedupeUnits(candidates, byArea || projectScoped, criteria.monthlyInstallmentMax !== null);
  const ranked = shortlist
    .map((unit) => rankUnit(unit, criteria, normalizedQuery))
    .filter((result) => result.score > 0 || result.exact)
    .sort((a, b) => b.score - a.score || budgetDistance(a) - budgetDistance(b));

  const exactAll = ranked
    .filter((result) => result.exact)
    .sort((a, b) => budgetDistance(a) - budgetDistance(b) || b.score - a.score);
  const alternativesAll = ranked
    .filter((result) => !result.exact)
    .sort(
      (a, b) =>
        mismatchWeight(a) - mismatchWeight(b) ||
        budgetDistance(a) - budgetDistance(b) ||
        b.score - a.score ||
        a.unit.starting_price - b.unit.starting_price,
    );

  return {
    query,
    interpreted: criteriaSummary(criteria),
    exact: exactAll.slice(0, 16),
    alternatives: alternativesAll.slice(0, 8),
    totalExact: exactAll.length,
    totalAlternatives: alternativesAll.length,
    ...(projectScoped ? { projectScoped } : {}),
    criteria,
  };
}

// Only the bounded shortlist has been checked. Never count the entire inventory
// as affordable or reuse a checked amount for another object, query or revision.
export function applyMonthlyChecks(
  result: SearchOutput, amounts: ReadonlyMap<InventoryUnit, number>, removed?: ReadonlySet<InventoryUnit>,
): SearchOutput {
  const limit = result.criteria.monthlyInstallmentMax;
  if (limit === null || result.criteria.clarification) return result;
  const normalized = normalizeSearchQuery(result.query);
  const checked = [...result.exact, ...result.alternatives]
    .filter(({ unit }) => !removed?.has(unit))
    .map(({ unit }) => rankUnit(unit, result.criteria, normalized, amounts.get(unit)));
  const exact = checked.filter(item => item.exact)
    .sort((a, b) => b.score - a.score ||
      (a.paymentEstimate?.monthlyInstallment ?? Infinity) - (b.paymentEstimate?.monthlyInstallment ?? Infinity));
  const alternatives = checked.filter(item => !item.exact);
  return { ...result, exact, alternatives, totalExact: exact.length, totalAlternatives: alternatives.length };
}

const SEARCH_ALGORITHM_VERSION = "2026-12-18.3";
const SEARCH_CACHE_MAX = 100;
const resultCache = new WeakMap<InventoryUnit[], Map<string, { expiresAt: number; output: SearchOutput }>>();

export function searchInventory(units: InventoryUnit[], query: string, locale = "ar-EG", reviewed?: ReviewedTerms): SearchOutput {
  // The same words may have a different approved meaning on the next call.
  if (reviewed) return searchInventoryUncached(units,query,reviewed);
  const freshness = inventoryFreshness(units);
  const normalizedQuery = normalizeSearchQuery(query);
  const key = [freshness.snapshot_revision, SEARCH_ALGORITHM_VERSION, locale, normalizedQuery].join("|");
  let cache = resultCache.get(units);
  if (!cache) {
    cache = new Map();
    resultCache.set(units, cache);
  }
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now < hit.expiresAt) return hit.output;
  if (hit) cache.delete(key);

  const output = searchInventoryUncached(units, query);
  const snapshotExpiry = freshness.expires_at ? Date.parse(freshness.expires_at) : now;
  if (snapshotExpiry > now) {
    cache.set(key, { expiresAt: snapshotExpiry, output });
    while (cache.size > SEARCH_CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return output;
}
