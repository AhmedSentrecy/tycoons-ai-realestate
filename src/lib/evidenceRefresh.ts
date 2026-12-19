import { cairoDay } from "../../netlify/functions/_numbers-faq.cjs";
import { brainLinked } from "./brainLinked";

// This clock only invalidates. The server decides whether a price, offer or
// project statement can be shown. All mounted views share one calendar timer.
const readers = new Set<() => void>();
let timer: number | undefined;
let day = "";
let generation = 0;
const signalName = "tycoons-evidence-v1";
let broadcast: BroadcastChannel | undefined;
export const evidenceGeneration = () => generation;

// Enabled only for a local review build and a loopback browser. The client
// never receives the server key. Disconnects invalidate open results too.
declare const __TYCOONS_LOCAL_CHANGES__: boolean;
const listen = brainLinked && typeof __TYCOONS_LOCAL_CHANGES__ !== "undefined" && __TYCOONS_LOCAL_CHANGES__
  && typeof window !== "undefined" && window.location.hostname === "127.0.0.1";
export const localReviewStream = listen;
let feed: EventSource | null = null;
let ready = !listen;
export const evidenceAvailable = () => ready;

function connect() {
  if (!listen || typeof EventSource === "undefined") return;
  const stream = new EventSource("/.netlify/functions/brain-review-events");
  feed = stream;
  stream.onmessage = event => {
    if (feed !== stream) return;
    ready = event.data === "ready" || (ready && event.data === "changed");
    reset();
  };
  stream.onerror = () => {
    if (feed !== stream) return;
    ready = false;
    reset();
  };
}

// Plain scripts (the guide) load separately from React. A late mount
// must see a previous disconnect without reading any server credential.
function signalGuide() {
  if (typeof window === "undefined") return;
  document.documentElement?.toggleAttribute("data-tycoons-evidence-hold", !ready);
  window.dispatchEvent(new Event("tycoons-evidence-refresh"));
}

function reset() {
  generation++;
  signalGuide();
  for (const recheck of [...readers]) recheck();
}

function schedule() {
  window.clearTimeout(timer);
  const now = Date.now();
  day = cairoDay(new Date(now));
  // Find the actual change of Cairo date across DST. Do not assume UTC+2
  // or 24-hour calendar days, or interpret a timestamp in the visitor's zone.
  let lo = now, hi = now + 27 * 3600_000;
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (cairoDay(new Date(mid)) === day) lo = mid;
    else hi = mid;
  }
  timer = window.setTimeout(wake, Math.max(1, hi - Date.now()));
}

function wake() {
  const changed = day !== cairoDay(new Date());
  if (changed) reset();
  if (readers.size) schedule();
}

export function watchEvidence(recheck: () => void): () => void {
  if (!brainLinked || typeof window === "undefined") return () => {};
  readers.add(recheck);
  if (readers.size === 1) {
    connect();
    if (listen) signalGuide();
    schedule();
    window.addEventListener("pageshow", wake);
    document.addEventListener("visibilitychange", wake);
    // Choose a single path. A DB signal already reaches the local operator's
    // other windows, even in a separate browser or review session.
    if (!listen) {
      window.addEventListener(signalName, reset);
      if (typeof BroadcastChannel !== "undefined") {
        try {
          broadcast = new BroadcastChannel(signalName);
          broadcast.onmessage = event => { if (event.data === "changed") reset(); };
        } catch { /* Isolated browsers can disable same-origin broadcasts. */ }
      }
    }
  }
  return () => {
    readers.delete(recheck);
    if (readers.size) return;
    feed?.close();
    feed = null;
    ready = !listen;
    if (listen) signalGuide();
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", wake);
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener(signalName, reset);
    broadcast?.close();
    broadcast = undefined;
  };
}

export function notifyEvidenceChange() {
  if (!brainLinked || listen || typeof window === "undefined") return;
  window.dispatchEvent(new Event(signalName));
  if (typeof BroadcastChannel === "undefined") return;
  try {
    if (broadcast) {
      broadcast.postMessage("changed");
      return;
    }
    const message = new BroadcastChannel(signalName);
    try { message.postMessage("changed"); }
    finally { message.close(); }
  } catch {
    // A blocked browser capability cannot undo a successful owner approval.
  }
}

