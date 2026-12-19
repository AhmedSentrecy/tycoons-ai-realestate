// Only called behind the authenticated owner gate in index.ts.
// Injected parameterized query keeps the exact same operations testable offline.
import { readBrainPerformance } from "./brain-performance.ts";
type Query = (statement: string, args: string[]) => Promise<Record<string, unknown>[]>;
const channels = new Set(["shared","call","whatsapp","website","orb","filter"]);
const clean = (x: unknown) => typeof x === "string" ? x.trim() : "";
export async function brainAction(role: string, action: string, input: Record<string, unknown>, query: Query) {
  if (role !== "owner") return { status: 403, data: { error: "owner_only" } };
  if (action === "brain_performance") return readBrainPerformance(role, query);
  if (action === "brain_read") {
    const [data] = await query(`select
      (select coalesce(json_agg(r order by channel,position,code),'[]') from
        (select code,channel,section,position,text_ar,status,updated_at::text as stamp
        from brain.rules where status in ('draft','active')) r) as rules,
      (select coalesce(json_agg(l),'[]') from
        (select id::text,channel,proposed_text,status,conflicts_with,
          coalesce(starts_with(note,'training/amend-'),false) as needs_target,
          coalesce(starts_with(note,'training/quality-'),false) as needs_example,
          exists(select 1 from brain.releases v where v.approved_at is not null and v.test_result->'change'->>'lessonId'=brain.lessons.id::text) as reviewed,
          encode(sha256(convert_to(proposed_text,'UTF8')),'hex') as digest from brain.lessons order by created_at desc,id desc limit 50) l) as lessons,
      (select coalesce(json_agg(v),'[]') from
        (select r.channel,r.version,r.rules_count,r.approved_at is not null as approved,
          case when r.test_result->>'prior' is not null and r.test_result->'change'->>'lessonId' is not null
            then r.test_result->>'batch' end as batch,
          exists(select 1 from brain.live l where l.channel=r.channel and l.release_id=r.id) as live,
          case when jsonb_typeof(r.test_result->'passed')='boolean' then r.test_result->'passed' end as passed
         from brain.releases r order by live desc,r.created_at desc limit 50) v) as versions`, []);
    return { status: 200, data };
  }
  const invalid = { status: 400, data: { error: "invalid_brain_input" } };
  const proposal = clean(input.proposal);
  if (!proposal || proposal.length > 3000) return invalid;
  if (action === "brain_edit_draft") {
    const code = clean(input.code), stamp = clean(input.stamp);
    if (!code || !stamp || code.length > 80 || stamp.length > 80) return invalid;
    const [saved] = await query(`update brain.rules set text_ar=$1
      where code=$2 and status='draft' and updated_at::text=$3 and text_ar<>$1 returning code`, [proposal, code, stamp]);
    if (!saved) return { status: 409, data: { error: "brain_rule_changed" } };
    return { status: 200, data: saved };
  }
  if (action === "brain_propose") {
    const channel = clean(input.channel), said = clean(input.said), id = clean(input.requestId);
    if (!channels.has(channel) || !said || said.length>3000 || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) return invalid;
    const [saved] = await query("select lesson_id::text,added from brain.submit_training_lesson($1,$2,$3,$4)",
      ["training/admin-"+id+"/v1",channel,said,proposal]);
    return { status: 200, data: saved };
  }
  return invalid;
}

// The caller authenticates the existing Admin session. Only this private
// server can authenticate to the loopback review runtime. No URLs, keys,
// actor or role supplied by the browser are forwarded.
export async function adminReview(user:{id:string;role:string},action:string,input:Record<string,unknown>,
  query:Query,settings:{url:string;key:string},transport:typeof fetch=fetch) {
  if (user.role!=="owner" || !user.id) return {status:403,data:{error:"owner_only"}};
  if (action!=="brain_review") return brainAction(user.role,action,input,query);
  const {url,key}=settings;
  const unavailable={status:503,data:{error:"review_unavailable"}};
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/local\/owner$/.test(url) || !/^[a-f0-9]{64}$/.test(key)) return unavailable;
  try {
    const response=await transport(url,{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),
      headers:{"content-type":"application/json","X-Owner-Review":key},
      body:JSON.stringify({actor:{role:user.role,id:user.id},command:input.command})});
    if(response.status===409) return {status:409,data:{error:"review_changed_or_invalid"}};
    if(!response.ok) return unavailable;
    return {status:200,data:await response.json()};
  } catch {return unavailable;}
}
