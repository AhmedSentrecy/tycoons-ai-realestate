import { brainLinked } from "./brainLinked";

// Reject contact details before navigation, analytics and query understanding.
// This check is limited to recognizable written contact details, not audio.
export function containsContact(text: string): boolean {
  const plain = text.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/gu, "")
    .replace(/[٠-٩۰-۹]/gu, digit => String(digit.charCodeAt(0) & 15));
  return /@|%40|(?:wa\.me|api\.whatsapp\.com)\/|(?:\d[\s().-]*){10}/iu.test(plain)
    || /(?:رقمي|تليفوني|موبايلي|واتس\s*اب|phone|whats?app|call me)\s*[:+-]?\s*\d/i.test(plain);
}

// Keep a clarification intact. Never ask the model to invent terms when
// nothing was found or to override the payment check attached to a unit.
export function voiceSearchOutput(payload: Record<string, unknown>): Record<string, unknown> {
  const options = Array.isArray(payload.options) ? payload.options.map(item => {
    const next = { ...item };
    for (const key of ["down_payment", "installments", "estimated_monthly_installment_egp", "estimated_down_payment_egp"]) {
      delete next[key];
    }
    return next;
  }) : [];
  const output = { ...payload, ok: true, options } as Record<string, unknown>;
  delete output.note;
  // The current release determines how to present the shortlist. Keep
  // verified results, clarification and failure information only.
  if (brainLinked) return output;
  if (options.length) {
    output.note = "رشّحي اختيار واحد مناسب ووضّحي لو بديل. ما تذكريش قسط من عندك. لو العميل سأل، استخدمي نص السداد المراجَع لنفس الوحدة بس.";
  } else if (!payload.instruction) {
    output.instruction = "اسألي سؤال توضيح واحد من غير ترشيح أو سعر.";
  }
  return output;
}
