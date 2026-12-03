import { useEffect, useMemo, useState } from "react";
import {
  adminApi,
  formatPrice,
  hideLegacyDuplicates,
  AREA_GROUPS,
  WA_SUGGEST_LABELS,
  type AdminProject,
  type WaNameCard,
  type WaNamesList,
} from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { SearchSelect } from "./SearchSelect";
import { Badge, EmptyState, inputClass } from "./ui";

const UPDATE_LABELS: Record<string, string> = {
  launch: "لانش",
  offer: "عرض",
  payment_plan: "نظام سداد",
  delivery: "استلام",
  finishing: "تشطيب",
  price_change: "تغيير أسعار",
  other: "تحديث",
};
const URGENT_LABELS: Record<string, string> = { launch: "فيه لانش", offer: "فيه عرض", many_units: "وحدات كتير" };

function day(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ar-EG", { day: "numeric", month: "short" });
}

/**
 * «بوابة المشاريع»: every WhatsApp name the site does not know is decided once, as a name.
 * One click covers all its waiting units and project updates, and the units that come later.
 */
export default function ProjectGatePanel({ projects, onChanged }: { projects: AdminProject[]; onChanged: () => void }) {
  const { token, notify, handleError } = useAdmin();
  const [data, setData] = useState<WaNamesList | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  const [onlyUrgent, setOnlyUrgent] = useState(false);

  useEffect(() => {
    let active = true;
    adminApi
      .waNames(token)
      .then((result) => active && setData(result))
      .catch(handleError)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token, reloadKey, handleError]);

  const liveProjects = useMemo(() => hideLegacyDuplicates(projects), [projects]);
  const projectOptions = useMemo(
    () => liveProjects.map((row) => ({ value: row.id, label: `${row.name} — ${row.developer ?? ""}`, hint: row.area_group || row.location || "" })),
    [liveProjects],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.names ?? []).filter(
      (card) =>
        (!onlyUrgent || card.urgent) &&
        (!q || [card.name, card.developer, ...card.spellings].some((value) => value.toLowerCase().includes(q))),
    );
  }, [data, query, onlyUrgent]);

  const decided = (card: WaNameCard, message: string) => {
    notify(message);
    setData((current) =>
      current
        ? {
            ...current,
            names: current.names.filter((row) => row.key !== card.key),
            totals: {
              names: current.totals.names - 1,
              units: current.totals.units - card.units,
              updates: current.totals.updates - card.updates,
              urgent: current.totals.urgent - Number(card.urgent),
            },
          }
        : current,
    );
    onChanged();
  };

  if (loading) return <p className="p-4 text-sm text-[#556070]">بيحمّل الأسامي…</p>;
  if (!data) return null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "اسم مستني قرارك", value: data.totals.names },
          { label: "🔴 عاجل", value: data.totals.urgent },
          { label: "وحدة تحتهم", value: data.totals.units },
          { label: "تحديث مشروع تحتهم", value: data.totals.updates },
        ].map((box) => (
          <div key={box.label} className="rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-3 text-center">
            <p className="text-2xl font-black">{box.value}</p>
            <p className="text-xs font-bold text-[#556070]">{box.label}</p>
          </div>
        ))}
      </div>
      <p className="text-xs leading-6 text-[#556070]">
        قرار واحد لكل اسم بيمشي على كل وحداته وتحديثاته، وعلى أي وحدة تيجي بنفس الاسم بعد كده.
        {data.no_name > 0 && ` · فيه ${data.no_name} وحدة من غير اسم مشروع خالص، دول بيتراجعوا وحدة وحدة في «محتاج مراجعة».`}
        {data.auto_linked > 0 && ` · ${data.auto_linked} وحدة اتربطت دلوقتي لوحدها بأسامي متسجلة قبل كده.`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${inputClass} max-w-xs`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="دوّر باسم المشروع أو المطور" />
        <button
          onClick={() => setOnlyUrgent((value) => !value)}
          className={`rounded-full px-3 py-1.5 text-xs font-black ${onlyUrgent ? "bg-red-600 text-white" : "bg-red-50 text-red-700"}`}
        >
          🔴 العاجل بس ({data.totals.urgent})
        </button>
        <button onClick={() => { setLoading(true); setReloadKey((key) => key + 1); }} className="rounded-full bg-[#eef2f7] px-3 py-1.5 text-xs font-black">
          تحديث
        </button>
      </div>
      {!shown.length ? (
        <EmptyState title={data.names.length ? "مفيش أسامي بالبحث ده" : "مفيش أسامي مستنية"} text={data.names.length ? undefined : "كل الوحدات مربوطة بمشاريع."} />
      ) : (
        <div className="space-y-3">
          {shown.map((card) => (
            <NameCard key={card.key} card={card} projectOptions={projectOptions} onDecided={decided} />
          ))}
        </div>
      )}
    </div>
  );
}

function NameCard({
  card,
  projectOptions,
  onDecided,
}: {
  card: WaNameCard;
  projectOptions: { value: string; label: string; hint: string }[];
  onDecided: (card: WaNameCard, message: string) => void;
}) {
  const { token, handleError } = useAdmin();
  const [projectId, setProjectId] = useState(card.suggestion?.project_id ?? "");
  const [mode, setMode] = useState<"" | "new" | "ignore">("");
  const [name, setName] = useState(card.draft?.name || card.name);
  const [developer, setDeveloper] = useState(card.developer);
  const [areaGroup, setAreaGroup] = useState(card.area_group);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    try {
      onDecided(card, await action());
    } catch (error) {
      handleError(error);
      setBusy(false);
    }
  };
  const link = () =>
    run(async () => {
      const result = await adminApi.waNameDecide(token, { key: card.key, decision: "link", project_id: projectId });
      return `اتربط: ${result.units} وحدة و${result.updates} تحديث`;
    });
  const createNew = () =>
    run(async () => {
      const result = await adminApi.waNameDecide(token, { key: card.key, decision: "new", name: name.trim(), developer: developer.trim(), area_group: areaGroup });
      return `«${name.trim()}» بقى مشروع جديد (${result.units} وحدة) · كمّله وانشره من «مشاريع جديدة»`;
    });
  const ignore = () =>
    run(async () => {
      const result = await adminApi.waNameDecide(token, { key: card.key, decision: "ignore" });
      return `الاسم اتجاهل: اتقفل ${result.units} وحدة و${result.updates} تحديث`;
    });

  const price =
    card.price_min && card.price_max
      ? card.price_min === card.price_max
        ? formatPrice(card.price_min)
        : `${formatPrice(card.price_min)} – ${formatPrice(card.price_max)}`
      : "";

  return (
    <div className={`rounded-2xl border p-3 ${card.urgent ? "border-red-300 bg-red-50/40" : "border-[#e3e9f2] bg-white"}`}>
      {card.urgent && (
        <p className="mb-1.5 text-sm font-black text-red-700">
          🔴 عاجل <span className="text-xs font-bold">· {card.urgent_reasons.map((reason) => URGENT_LABELS[reason] ?? reason).join(" · ")}</span>
        </p>
      )}
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-base font-black" dir="auto">{card.name}</h3>
        <span className="text-sm font-bold text-[#556070]">{card.developer || "مطور مش معروف"}</span>
        {card.area_group && <Badge tone="muted">{card.area_group}</Badge>}
        {card.draft && <Badge tone="gold">مشروع جديد مفتوح: {card.draft.name}</Badge>}
      </div>
      {card.urgent && card.headlines.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pe-1 ps-5 text-sm font-bold text-red-800">
          {card.headlines.map((headline) => (
            <li key={headline}>{headline}</li>
          ))}
        </ul>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
        <Badge tone="pending">{card.units} وحدة</Badge>
        {card.updates > 0 && <Badge tone="pending">{card.updates} تحديث: {card.update_types.map((type) => UPDATE_LABELS[type] ?? type).join("، ")}</Badge>}
        {price && <Badge tone="muted">{price}</Badge>}
        {card.types.map((type) => (
          <Badge key={type.label} tone="muted">
            {type.label} ×{type.count}
          </Badge>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-[#556070]">
        {card.groups.length > 0 && `من: ${card.groups.join("، ")}`}
        {card.last_at && ` · آخر رسالة ${day(card.last_at)}`}
        {card.spellings.length > 1 && ` · اتكتب كده كمان: ${card.spellings.filter((spelling) => spelling !== card.name).join("، ")}`}
      </p>

      <div className="mt-2.5 space-y-2 border-t border-[#ecf0f6] pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[240px] flex-1">
            <SearchSelect options={projectOptions} value={projectId} onChange={(value) => setProjectId(value)} placeholder="اربطه بمشروع على الموقع" dir="ltr" />
          </div>
          <button onClick={() => void link()} disabled={busy || !projectId} className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-black text-white disabled:opacity-40">
            اربط
          </button>
          <button onClick={() => setMode(mode === "new" ? "" : "new")} disabled={busy} className="rounded-full border border-[#060f1c] px-4 py-2 text-sm font-black">
            مشروع جديد
          </button>
          <button onClick={() => setMode(mode === "ignore" ? "" : "ignore")} disabled={busy} className="rounded-full border border-red-300 px-4 py-2 text-sm font-black text-red-700">
            تجاهل الاسم
          </button>
        </div>
        {card.suggestion && (
          <p className="text-xs text-[#556070]">
            الاقتراح: <b dir="auto">{card.suggestion.name}</b> ({WA_SUGGEST_LABELS[card.suggestion.kind]}) · اتحط في الخانة، راجعه قبل «اربط».
          </p>
        )}
        {mode === "new" && (
          <div className="grid gap-2 rounded-xl bg-[#f7f9fc] p-2.5 sm:grid-cols-3">
            <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم المشروع" dir="auto" />
            <input className={inputClass} value={developer} onChange={(event) => setDeveloper(event.target.value)} placeholder="المطور" dir="auto" />
            <select className={inputClass} value={areaGroup} onChange={(event) => setAreaGroup(event.target.value)}>
              <option value="">المنطقة</option>
              {AREA_GROUPS.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
            <button onClick={() => void createNew()} disabled={busy || !name.trim()} className="rounded-full bg-[#060f1c] px-4 py-2 text-sm font-black text-white disabled:opacity-40 sm:col-span-3">
              اعمله مشروع جديد ({card.units} وحدة)
            </button>
          </div>
        )}
        {mode === "ignore" && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-2.5 text-sm">
            <span className="me-auto font-bold text-red-800">
              هيتقفل {card.units} وحدة و{card.updates} تحديث، وأي وحدة تيجي بالاسم ده بعد كده هتتقفل لوحدها.
            </span>
            <button onClick={() => void ignore()} disabled={busy} className="rounded-full bg-red-600 px-4 py-2 text-sm font-black text-white disabled:opacity-40">
              أيوه، تجاهله
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
