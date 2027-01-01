/** Sara's price wording: «تبدأ من», to the nearest 50 thousand, and no «ألف» after the millions. */
export function spokenPrice(value: number | string | null | undefined): string | null {
  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) return null;
  const thousands = Math.round(price / 50_000) * 50;
  const millions = Math.floor(thousands / 1000), rest = thousands % 1000;
  if (!millions) return rest ? `تبدأ من ${rest} ألف` : null;
  return `تبدأ من ${millions} مليون${rest ? ` و${rest}` : ""}`;
}
