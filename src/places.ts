// Where genes lie in memory. Of the connections of a net four rows lie side by side (see `net` in texts.ts), two genes at a time from each: so whoever works four of them out together reads one gene after the other.
import type { Net } from "./graph.ts";
import type { About, NetPlaces } from "./compile.ts";

/** So many rows lie side by side. */
export const TILE = 4;
/** The next multiple of `size` from n on. */
export const roundUp = (n: number, size: number) => size * Math.ceil(n / size);
/** Where the gene h of cell i lies, counted in genes. If cells stay where they are, the genes of 64 cells lie interleaved, two at a time from each (see `readAlone` in texts.ts). */
export const geneAt = ({ still, words }: About, i: number, h: number): number =>
  still ? 2 * ((i - (i % 64)) * words + (h >> 1) * 64 + (i % 64)) + (h & 1) : 2 * words * i + h;
/** Where the connection k of a row lies. `from`: where the rows begin, `wide`: how many places each of them takes. */
export const connectionAt = (from: number, wide: number, row: number, k: number): number =>
  from + (row - (row % TILE)) * wide + (k >> 1) * 2 * TILE + (row % TILE) * 2 + (k & 1);
/** Where the genes of a net lie, its connections. First come those of its units: each has one for each sense and one for each unit (`wide` in all). Then those
 *  of what it says: each number has one for each unit, one for its bias, and one that isn't used (`each` in all, the bias at `bias`). */
export function placesInNet(net: Net, from: number): NetPlaces {
  const wide = roundUp(net.senses + net.units, 2),
    bias = roundUp(net.units, 2),
    each = bias + 2,
    out = from + roundUp(net.units, TILE) * wide,
    outputs: NetPlaces["outputs"] = [];
  let first = 0;
  for (const [name, many] of Object.entries(net.says)) {
    outputs.push({ name, first, many });
    first += many;
  }
  return { from, wide, bias, each, out, many: first, outputs, end: out + roundUp(first, TILE) * each };
}
/** A cell remembers another one by its place in memory plus one; 0: nobody. FRESH is added if that one has just been born, or comes from a state: then nobody has to look whether somebody else has taken its place in the meantime.
 *  (So a place lies below that. There are 4,194,240 at most. And both together are a number that an f32 can hold.) */
export const FRESH = 0x800000;
