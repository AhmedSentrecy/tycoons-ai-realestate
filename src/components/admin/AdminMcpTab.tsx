import { useCallback, useEffect, useState } from "react";
import { Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { adminApi, type AdminMcpLink, type AdminUser } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { Badge, EmptyState, inputClass } from "./ui";

export const ADMIN_MCP_HELP =
  "للمالك بس: تعمل لينك لأي مستخدم، يوصل ChatGPT أو Claude أو Codex بالأدمن بنفس صلاحيات المستخدم ده، من غير كريديت الـ API.";

const day = (value: string | null) => (value ? new Date(value).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "لسه");

export function AdminMcpTab() {
  const { token, notify, handleError } = useAdmin();
  const [links, setLinks] = useState<AdminMcpLink[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userId, setUserId] = useState("");
  const [label, setLabel] = useState("ChatGPT");
  const [fresh, setFresh] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    adminApi.mcpLinks(token).then((data) => { setLinks(data.links); setUsers(data.users); }).catch(handleError);
  }, [token, handleError]);
  useEffect(() => { load(); }, [load]);

  async function create() {
    setBusy(true);
    try {
      const target = userId || users[0]?.id || "";
      const result = await adminApi.mcpLinkCreate(token, target, label.trim() || "MCP");
      setFresh(result.url);
      const name = users.find((item) => item.id === target);
      setLinks((value) => [{ ...result.link, user_name: name?.display_name || name?.username }, ...value]);
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: number) {
    setBusy(true);
    try {
      await adminApi.mcpLinkRevoke(token, id);
      setLinks((value) => value.map((item) => (item.id === id ? { ...item, revoked_at: new Date().toISOString() } : item)));
      notify("اللينك اتقفل، والشات اللي متوصل بيه مش هيقدر يعمل حاجة.");
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5" dir="rtl">
      <div className="rounded-2xl border border-[#e3e9f2] bg-white p-5">
        <h2 className="text-xl font-black text-[#0a1628]">Admin MCP</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#556070]">{ADMIN_MCP_HELP}</p>
        <ol className="mt-3 list-decimal space-y-1 pe-5 text-sm leading-relaxed text-[#556070]">
          <li>اختار المستخدم، واكتب اسم للينك (مثلاً ChatGPT)، ودوس «اعمل لينك جديد». اللينك بيظهر مرة واحدة بس، انسخه وابعته له.</li>
          <li>اللينك بيشتغل بصلاحيات المستخدم ده بس: اللي مش مسموحله في الأدمن مش هيقدر يعمله من الشات.</li>
          <li>Claude: Settings ← Connectors ← Add custom connector، وحط اللينك.</li>
          <li>ChatGPT: Settings ← Apps ← Create، وحط اللينك واختار No authentication.</li>
          <li>الشات بيقرالك ويعرض قبل أي تعديل، ومش بيعمل حاجة غير لما تقوله «اه».</li>
          <li>للجدول اليومي: اعمل Scheduled task في الشات يقول «اسحب تحديثات الواتساب ولخصلي».</li>
        </ol>
        <p className="mt-2 text-xs text-[#b54708]">اللينك زي الباسورد. لو اتسرب أو المستخدم مشي، اقفله من هنا.</p>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-[#e3e9f2] bg-white p-4">
        <label className="text-sm font-bold">المستخدم
          <select className={inputClass} value={userId || users[0]?.id || ""} onChange={(event) => setUserId(event.target.value)}>
            {users.map((item) => <option key={item.id} value={item.id}>{item.display_name || item.username}{item.role === "owner" ? " (أنا)" : ""}</option>)}
          </select>
        </label>
        <label className="text-sm font-bold">اسم اللينك
          <input className={inputClass} value={label} onChange={(event) => setLabel(event.target.value)} />
        </label>
        <button type="button" disabled={busy} onClick={() => void create()} className="inline-flex items-center gap-1 rounded-full bg-[#0a1628] px-4 py-2 text-sm font-black text-white disabled:opacity-60">
          <Plus className="h-4 w-4" /> اعمل لينك جديد
        </button>
        <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-full border border-[#d8e0ea] px-3 py-2 text-sm">
          <RefreshCw className="h-4 w-4" /> تحديث
        </button>
      </div>

      {fresh && (
        <div className="space-y-2 rounded-2xl border border-[#126a3b] bg-[#ecfdf3] p-4">
          <p className="text-sm font-bold">اللينك الجديد (مش هيظهر تاني):</p>
          <code className="block break-all rounded-lg bg-white p-2 text-xs" dir="ltr">{fresh}</code>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(fresh); notify("اتنسخ."); }} className="inline-flex items-center gap-1 rounded-full border border-[#126a3b] px-3 py-1 text-sm">
            <Copy className="h-4 w-4" /> انسخ
          </button>
        </div>
      )}

      {!links.length && <EmptyState title="مفيش لينكات لسه" text="اعمل لينك وحطه في ChatGPT أو Claude." />}
      {links.map((link) => (
        <div key={link.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e3e9f2] bg-white p-4">
          <b>{link.user_name ?? ""} · {link.label}</b>
          <Badge tone={link.revoked_at ? "muted" : "ok"}>{link.revoked_at ? "متقفل" : "شغال"}</Badge>
          <span className="text-xs text-[#6b7585]">اتعمل {day(link.created_at)} · آخر استخدام {day(link.last_used_at)}</span>
          {!link.revoked_at && (
            <button type="button" disabled={busy} onClick={() => void revoke(link.id)} className="ms-auto inline-flex items-center gap-1 rounded-full border border-[#b42318] px-3 py-1 text-sm text-[#b42318]">
              <Trash2 className="h-4 w-4" /> اقفل
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
