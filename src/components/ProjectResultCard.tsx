import { useGroupPrices } from "@/lib/checkedListings";
import PaymentCheck from "@/components/PaymentCheck";
import { sizedImageProps } from "@/lib/images";
import { Link } from "react-router";
import { MessageCircle } from "lucide-react";
import { fallbackImageFor, inventoryUnitId } from "@/lib/inventory";
import { mentionsPayment } from "@/lib/unitPaymentQuote";
import type { GroupedResult } from "@/lib/searchDisplay";
import {
  arabicBeds,
  arabicDelivery,
  arabicType,
  formatMillions,
  formatMillionsRange,
  typesSummary,
  unitsCountLabel,
} from "@/lib/searchDisplay";
import { openUnitWhatsApp } from "@/lib/whatsapp";
import { parseSearchQuery } from "@/lib/propertySearch";
import { unitPath } from "@/lib/unitUrl";
import DeveloperLogo from "@/components/DeveloperLogo";
import { ProjectOfferBadge } from "@/components/ProjectOffersSection";
import { useProjectOffers } from "@/lib/projectOffers";

interface Props {
  group: GroupedResult;
  query: string;
}



export default function ProjectResultCard({ group, query }: Props) {
  const unit = group.best.unit;
  const prices = useGroupPrices(group);
  const offers = useProjectOffers(unit.project_id);
  const criteria = parseSearchQuery(query);
  const paymentQuery = mentionsPayment(query) || [criteria.monthlyInstallmentMax, criteria.downPaymentCashMax,
    criteria.downPaymentMax, criteria.installmentsYearsMin].some(value => value !== null);
  const image = group.image || fallbackImageFor(unit);
  const facts: string[] = [];
  const types = typesSummary(group);
  if (types) facts.push(types);
  if (group.bedsRange) facts.push(group.bedsRange);

  const delivery = arabicDelivery(unit.delivery_text);
  if (delivery && facts.length < 4) facts.push(delivery);

  const diff = prices.best && !paymentQuery && !group.best.exact && group.best.differences.find(text => !mentionsPayment(text));
  const bestLabel = [arabicType(unit.unit_type), unit.area_sqm ? `${unit.area_sqm} م²` : "", arabicBeds(unit.bedrooms_text)]
    .filter(Boolean)
    .join(" · ");
  const projectPath = group.projectSlug ? `/projects/${group.projectSlug}` : unit.id ? unitPath(unit) : "";

  return (
    <article className="overflow-hidden rounded-2xl border border-[#dde4ee] bg-white">
      <div className="relative h-[125px] bg-gradient-to-br from-[#2a4a3a] to-[#0a1628]">
        <img {...sizedImageProps(image, 400)} alt={group.projectName} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        <span
          className={`absolute right-2.5 top-2.5 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold ${
            group.exact ? "bg-[#d3f5e2] text-[#0b6b3a]" : "bg-[#fdeeca] text-[#8a6a1f]"
          }`}
        >
          {group.exact ? "مطابقة" : "بديل قريب"}
        </span>
        <span className="absolute bottom-2.5 left-2.5 rounded-full bg-[#0a1628]/85 px-2.5 py-1 text-[11px] font-bold text-[#f8dfa6]">
          {unitsCountLabel(group.unitsCount)}
        </span>
        <DeveloperLogo developer={group.developer} className="absolute bottom-2.5 right-2.5" />
      </div>
      <div className="p-3.5">
        <div className="text-lg font-black text-[#9b793f]">
          {prices.range ? <>
          {formatMillionsRange(group.minPrice, group.maxPrice)}
          <span className="mr-1 text-[11px] font-semibold text-[#6b7585]"> جنيه{group.maxPrice <= group.minPrice ? " · يبدأ من" : ""}</span>
          </> : prices.message}
        </div>
        <h3 className="mt-0.5 text-[15px] font-extrabold text-[#0a1628]">{group.projectName}</h3>
        {!paymentQuery && <ProjectOfferBadge offers={offers} />}
        <p className="text-xs text-[#6b7585]">
          {group.developer} · {group.location}
        </p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {facts.map((fact) => (
            <span key={fact} className="rounded-[10px] bg-[#f6f2e9] px-2 py-1 text-[11px] font-semibold text-[#536058]">
              {fact}
            </span>
          ))}
        </div>

        {diff ? (
          <div className="mt-2.5 rounded-xl border border-[#f3dfae] bg-[#fff7e6] px-2.5 py-1.5 text-[11.5px] font-bold text-[#7c5f1c]">
            الفرق عن طلبك: {diff}
          </div>
        ) : (
          bestLabel && (
            <div className="mt-2.5 flex items-center justify-between border-t border-dashed border-[#e8dfcd] pt-2 text-xs text-[#536058]">
              <span>أقرب وحدة لطلبك:</span>
              <b className="text-[#0a1628]">
                {bestLabel}{prices.best && <> · {formatMillions(unit.starting_price)}</>}
              </b>
            </div>
          )
        )}

        {paymentQuery && <PaymentCheck
            key={JSON.stringify([query, unit.id, inventoryUnitId(unit), unit.location, unit.down_payment_text,
              unit.installments_text, unit.delivery_text, unit.availability_status, unit.last_updated_at])}
            unit={unit}
          />}

        <div className="mt-3 flex gap-2">
          {projectPath && (
            <Link
              to={projectPath}
              className="flex-1 rounded-full bg-[#0b1b30] py-2.5 text-center text-[12.5px] font-extrabold text-[#fbeccb] transition-transform hover:scale-[1.02]"
            >
              صفحة المشروع والوحدات
            </Link>
          )}
          <button
            type="button"
            onClick={() => openUnitWhatsApp(unit, query)}
            aria-label="واتساب"
            className="grid w-11 shrink-0 place-items-center rounded-full bg-[#1faa59] text-white"
          >
            <MessageCircle className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
