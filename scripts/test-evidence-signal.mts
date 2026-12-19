import assert from "node:assert/strict";

process.env.TYCOONS_BRAIN_URL = "http://127.0.0.1:9/fixture";
const listeners = new Map<string, Set<() => void>>();
let timer = 0;
globalThis.window = {
  setTimeout: () => ++timer,
  clearTimeout: () => {},
  addEventListener: (name: string, fn: () => void) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name)!.add(fn);
  },
  removeEventListener: (name: string, fn: () => void) => listeners.get(name)?.delete(fn),
  dispatchEvent: (event: Event) => {
    for (const fn of listeners.get(event.type) ?? []) fn();
    return true;
  },
} as unknown as Window & typeof globalThis;
globalThis.document = {
  addEventListener: () => {},
  removeEventListener: () => {},
} as unknown as Document;
class Channel {
  static all = new Set<Channel>();
  readonly name: string;
  onmessage?: (event: {data: unknown}) => void;
  constructor(name: string) { this.name = name; Channel.all.add(this); }
  postMessage(data: unknown) {
    for (const other of Channel.all) if (other !== this && other.name === this.name) other.onmessage?.({data});
  }
  close() { Channel.all.delete(this); }
}
globalThis.BroadcastChannel = Channel as unknown as typeof BroadcastChannel;

const { notifyEvidenceChange, watchEvidence } = await import("../src/lib/evidenceRefresh.ts");
let refreshes = 0;
const stop = watchEvidence(() => { refreshes++; });
const otherTab = new Channel("tycoons-evidence-v1");
let received = 0;
otherTab.onmessage = event => { if (event.data === "changed") received++; };

notifyEvidenceChange();
assert.equal(refreshes, 1);
assert.equal(received, 1);
otherTab.postMessage("changed");
assert.equal(refreshes, 2);
otherTab.postMessage("ignored");
assert.equal(refreshes, 2);
stop();
notifyEvidenceChange();
assert.equal(refreshes, 2);
assert.equal(received, 2);
otherTab.close();
console.log("an approved local source change refreshes the current page and another open tab");

