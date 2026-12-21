import { captionKey, dhash, similar, textKey } from "./near.ts";
import { fingerprint, sameDetails } from "./photo.ts";
import jpeg from "npm:jpeg-js@0.4.4";

function assert(ok: boolean) {
  if (!ok) throw new Error("unexpected match decision");
}

const offer = "Noll New Cairo 125 sqm 10% 2028 EGP 12345678901";
Deno.test("price, area, percent, date, year and project changes survive", () => {
  for (
    const [a, b] of [
      ["12345678901", "12345678902"],
      ["125", "126"],
      ["10%", "11%"],
      ["10%", "10"],
      ["2028", "2029"],
      ["Noll", "Nile"],
    ]
  ) {
    assert(textKey(offer) !== textKey(offer.replace(a, b)));
  }
  assert(textKey("12.5 M") !== textKey("125 M"));
  assert(textKey("1/12/2027") !== textKey("11/2/2027"));
  assert(textKey("10 20") !== textKey("1020"));
});
Deno.test("mobile, contact lines and forwarding noise do not change the key", () => {
  for (
    const line of [
      "Contact me: 01012345678",
      "For more info +20 112 345 6789",
      "Ahmed Ali 01234567890",
      "Omar Adel\n01512345678",
      "https://example.org/12",
    ]
  ) {
    assert(textKey(offer) === textKey("Forwarded\n" + offer + "\n" + line));
  }
});
Deno.test("emoji, case, spacing and Arabic or Persian digits", () => {
  assert(textKey("🏠 NOLL,  ١٢۵ متر 🔥 ۱۰٪!") === textKey("noll 125 متر 10%"));
  assert(!textKey("🔥 https://example.org"));
});
Deno.test("image captions protect numbers and project names", () => {
  assert(captionKey("A ١٢") === captionKey("a 12"));
  assert(captionKey("A 12") !== captionKey("A 13"));
  assert(captionKey("A 12") !== captionKey("B 12"));
  assert(captionKey("") !== captionKey("0"));
});
Deno.test("64 bit dHash and inclusive threshold", () => {
  const a = "ffffffffffffffff";
  assert(similar(a, "0fffffffffffffff"));
  assert(!similar(a, "07ffffffffffffff"));
  assert(!similar("", ""));
  const data = new Uint8Array(90 * 80 * 4);
  for (let i = 0; i < data.length; i += 4) {
    const v = 240 - 2 * ((i / 4) % 90);
    data.set([v, v, v, 255], i);
  }
  const image = { width: 90, height: 80, data };
  assert(dhash(image) === a);
  for (const quality of [35, 95]) {
    assert(fingerprint(jpeg.encode(image, quality).data)?.hash === a);
  }
  assert(!fingerprint(new Uint8Array([255, 216, 0])));
});
Deno.test("a moved marker survives an identical coarse hash", () => {
  const data = new Uint8Array(180 * 160 * 4).fill(255);
  const image = { width: 180, height: 160, data };
  const pin = (x: number) => {
    data.fill(255);
    for (let j = 40; j < 48; j++) {
      data.fill(0, (j * 180 + x) * 4, (j * 180 + x + 8) * 4);
    }
    return fingerprint(jpeg.encode(image, 95).data);
  };
  const a = pin(60), b = pin(68);
  assert(!!a && !!b && similar(a.hash, b.hash));
  assert(!sameDetails(a, b));
  assert(!sameDetails(a, null));
});
