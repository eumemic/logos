// Pictures as PNG files, for computers without a browser.
import { deflateSync } from "node:zlib";

const TABLE = Int32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc(bytes: Uint8Array): number {
  let c = -1;
  for (const v of bytes) c = TABLE[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
/** One part of a PNG file: how long it is, its name, what is in it, and a check sum. */
function part(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length),
    view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(name), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
/** A picture of so many points, 4 bytes each (red, green, blue, and one that isn't used), as a PNG file. */
export function png(points: Uint8Array, width: number, height: number): Uint8Array {
  const raw = new Uint8Array((3 * width + 1) * height); // each row begins with a 0: nothing is left out
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = 4 * (y * width + x);
      raw.set(points.subarray(from, from + 3), y * (3 * width + 1) + 1 + 3 * x);
    }
  const head = new Uint8Array(13),
    view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, 2], 8); // 8 bits for each of three colours
  return Buffer.concat([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    part("IHDR", head),
    part("IDAT", deflateSync(raw, { level: 6 })),
    part("IEND", new Uint8Array(0)),
  ]);
}
/** Several pictures of size x size points beside each other, as one PNG file. */
export function sheet(pictures: Uint8Array[], size: number, across = 4, gap = 4): Uint8Array {
  const down = Math.ceil(pictures.length / across),
    width = across * (size + gap) - gap,
    height = down * (size + gap) - gap,
    all = new Uint8Array(4 * width * height).fill(60);
  pictures.forEach((p, k) => {
    const left = (k % across) * (size + gap),
      top = Math.floor(k / across) * (size + gap);
    for (let y = 0; y < size; y++) all.set(p.subarray(4 * y * size, 4 * (y + 1) * size), 4 * ((top + y) * width + left));
  });
  return png(all, width, height);
}
