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

function reset() {
  generation++;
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
    schedule();
    window.addEventListener("pageshow", wake);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener(signalName, reset);
    if (typeof BroadcastChannel !== "undefined") {
      broadcast = new BroadcastChannel(signalName);
      broadcast.onmessage = event => { if (event.data === "changed") reset(); };
    }
  }
  return () => {
    readers.delete(recheck);
    if (readers.size) return;
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", wake);
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener(signalName, reset);
    broadcast?.close();
    broadcast = undefined;
  };
}

export function notifyEvidenceChange() {
  if (!brainLinked || typeof window === "undefined") return;
  window.dispatchEvent(new Event(signalName));
  if (typeof BroadcastChannel === "undefined") return;
  if (broadcast) {
    broadcast.postMessage("changed");
    return;
  }
  const message = new BroadcastChannel(signalName);
  message.postMessage("changed");
  message.close();
}

