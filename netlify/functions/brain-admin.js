import { createHash, randomUUID } from "node:crypto";
import { proposal, rpc } from "../../server/brain/service.js";

export default async function brainAdmin(request) {
  const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  const denied = () => reply({ error: "forbidden" }, 403);
  const token = request.headers.get("x-admin-token") || "";
  if (!/^[a-f0-9]{64}$/.test(token)) return denied();
  const hash = createHash("sha256").update(token).digest("hex");
  try {
    if (await rpc("owner", { hash }) !== true) return denied();
  } catch { return denied(); }
  if (request.method !== "POST") return reply({}, 405);
  try {
    const args = await request.json();
    switch (args.action) {
      case "dashboard":
        return reply(Object.assign({}, await rpc("lessons", { hash }), ...await Promise.all(["rules","releases","live"].map(a => rpc(a)))));
      case "simulation": {
        if (!Number.isSafeInteger(args.release) || typeof args.passed !== "boolean" ||
            !/^[a-f0-9]{64}$/.test(args.releaseHash) ||
            !["ai-sim","sim_call"].includes(args.source) ||
            (args.source === "ai-sim" && args.messages !== 30) ||
            typeof args.link !== "string" || !URL.canParse(args.link) ||
            !args.link.startsWith("https://") || args.link.length > 2000) return reply({}, 400);
        const { release, releaseHash, source, passed, link, messages } = args;
        return reply(await rpc("simulation", { hash, release, releaseHash, source, passed, link, messages }));
      }
      case "preview":
      case "lesson": {
        const draft = await proposal(args);
        if (args.action === "preview") return reply(draft);
        if (args.confirm !== true || args.proposed !== draft.proposed ||
            JSON.stringify(args.conflicts) !== JSON.stringify(draft.conflicts)) return reply({}, 409);
        return reply({ ...draft, ...await rpc("draft", { ...draft, nonce: randomUUID(), kind: "dashboard" }) });
      }
      case "publish":
      case "rollback":
        if (args.confirm !== true || !Number.isSafeInteger(args.release) ||
            !(args.current === null || Number.isSafeInteger(args.current))) return reply({}, 400);
        return reply(await rpc(args.action, { hash, release: args.release, current: args.current }));
      default: return reply({}, 400);
    }
  } catch { return reply({ error: "unavailable" }, 409); }
}
