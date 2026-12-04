// «يعني إيه جي فيلا؟»: definition + comparison for G-Villa unit pages (same text as the server
// renderer in netlify/functions/_seo-utils.cjs). Qualitative only: no sizes or prices.
export const G_VILLA_ROWS: Array<[string, string, string, string]> = [
  ["الأدوار", "دور واحد", "دورين", "دورين أو أكتر"],
  ["المساحة", "الأصغر", "في النص", "الأكبر"],
  ["الخصوصية", "جوه عمارة", "أقرب للبيت المستقل", "أقرب للبيت المستقل"],
  ["السعر", "الأقل عادة", "في النص", "الأعلى عادة"],
];

export function isGVilla(unitType?: string | null, name?: string | null): boolean {
  return /\bg[\s-]?villa\b|جي\s?فيلا|g-فيلا/i.test(`${unitType || ""} ${name || ""}`);
}

export function gVillaDefinition(projectSlug?: string | null, projectName?: string | null): string {
  const here = /gardens-r8/.test(String(projectSlug || ""))
    ? " في جاردنز R8 من مدن للتطوير العقاري هي واحدة من أربع أنواع وحدات، ومكانها في المنطقة الوسطانية من الكمبوند."
    : ` وفي ${projectName || "المشروع ده"} اسأل عن النموذج بالتحديد قبل ما تقارن.`;
  return `جي فيلا (G-Villa) وحدة سكنية على دورين جوه الكمبوند، بتديك إحساس الفيلا بمساحة أصغر من التاون هاوس وأكبر من الشقة، وبسعر أقرب للشقة الكبيرة منه للتاون هاوس.${here}`;
}
