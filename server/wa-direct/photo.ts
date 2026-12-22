import { Buffer } from "node:buffer";
import jpeg from "npm:jpeg-js@0.4.4";
import { PNG } from "npm:pngjs@7.0.0";
import { dhash } from "./near.ts";

// Bound decoder memory on the edge. Unknown formats or broken files fall
// back to the existing SHA path and never become matches by caption alone.
export function fingerprint(bytes: Uint8Array) {
  try {
    if (bytes.length > 5_000_000) return null;
    if (bytes[0] === 255 && bytes[1] === 216) {
      return describe(
        jpeg.decode(bytes, {
          useTArray: true,
          maxResolutionInMP: 12,
          maxMemoryUsageInMB: 160,
        }),
      );
    }
    if (bytes[0] === 137 && bytes.length >= 24) {
      const view = new DataView(bytes.buffer, bytes.byteOffset);
      if (view.getUint32(16) * view.getUint32(20) <= 8_000_000) {
        return describe(PNG.sync.read(Buffer.from(bytes)));
      }
    }
  } catch { /* Best effort only. */ }
  return null;
}

// Different unit markers, prices or tables can have identical 64-bit hashes.
// Keep small block averages only in memory to detect local edits through JPEG noise.
function describe(image: { width: number; height: number; data: Uint8Array }) {
  const { width, height, data } = image;
  if (width < 9 || height < 8) return null;
  const blocks = new Uint8Array(Math.floor(width / 4) * Math.floor(height / 4));
  let k = 0;
  for (let y = 0; y + 3 < height; y += 4) {
    for (let x = 0; x + 3 < width; x += 4) {
      let sum = 0;
      for (let j = 0; j < 4; j++) {
        let p = ((y + j) * width + x) * 4;
        for (let i = 0; i < 4; i++, p += 4) {
          sum += data[p] + 2 * data[p + 1] + data[p + 2];
        }
      }
      blocks[k++] = sum >> 6;
    }
  }
  return { width, height, blocks, hash: dhash(image) };
}

export type Photo = ReturnType<typeof fingerprint>;

export function sameDetails(a: Photo, b: Photo) {
  return !!(a && b && a.width === b.width && a.height === b.height &&
    a.blocks.every((v, i) => Math.abs(v - b.blocks[i]) <= 24));
}
