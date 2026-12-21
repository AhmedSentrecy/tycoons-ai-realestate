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
        return reply(Object.assign({}, ...await Promise.all(["rules","releases","live"].map(a => rpc(a)))));
      case "lesson": {
        const draft = await proposal(args);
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
