// Local review only. A browser never receives the Brain service location,
// its key, an inventory id or a customer event. No production route is enabled.
const deny = status => new Response(null,{status,headers:{"Cache-Control":"no-store"}});
export default async function changes(request) {
  const endpoint = process.env.TYCOONS_BRAIN_URL;
  const secret = process.env.BRAIN_LOCAL_EVENTS_KEY;
  const url = new URL(request.url);
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/functions\/v1\/brain$/.test(endpoint || "") ||
      !/^[a-f0-9]{64}$/.test(secret || "") || request.method !== "GET" ||
      url.hostname !== "127.0.0.1" || url.protocol !== "http:" || url.search) return deny(404);
  if (request.headers.get("sec-fetch-site") !== "same-origin" ||
      (request.headers.has("origin") && request.headers.get("origin") !== url.origin)) return deny(403);
  try {
    const upstream = await fetch(new URL("/local/changes",endpoint), {
      headers:{"X-Brain-Private":secret}, signal:request.signal,cache:"no-store",redirect:"error",
    });
    if (!upstream.ok || upstream.headers.get("content-type") !== "text/event-stream" || !upstream.body) {
      await upstream.body?.cancel();
      return deny(503);
    }
    return new Response(upstream.body,{headers:{"Content-Type":"text/event-stream",
      "Cache-Control":"private, no-store","X-Accel-Buffering":"no","X-Content-Type-Options":"nosniff"}});
  } catch { return deny(503); }
}
