// Makes a first state for a world, for the usual case: cells at random places, with genes by chance. No law knows about this; whoever wants something else makes a state in another way.
import type { Compiled } from "./compile.ts";
import { check, empty, hash, Misfits, shaped, size } from "./state.ts";
import type { Field, List, State } from "./state.ts";

/** What somebody can say about a list: a number for all; a row, with one number for each of its places; `from` and `to`: by chance, anything in between; or a function (then it is no JSON any more). */
export type Amount = number | boolean | number[] | { from: number; to: number } | ((one: One) => number | boolean | number[]);
/** What such a function gets: whose turn it is. */
export interface One {
  /** A number from 0 to 1, each time another one. */
  random: () => number;
  /** For places: how far right of the middle of the world and below it, in squares. */
  x: number;
  y: number;
  side: number;
  /** For cells: what has been said before about this one, by the names of the laws. */
  cell: Record<string, number | number[]>;
}
export interface Recipe {
  /** How many squares the world has along each side: a power of 2. */
  side?: number;
  /** How many cells there are. */
  cells: number;
  /** What the first state is drawn from. */
  seed?: number;
  /** How much there is of what lies at places. What isn't mentioned is 0. */
  place?: Record<string, Amount>;
  /** What the first cells have, inherit and remember. Amounts and memories that aren't mentioned are 0; genes lie between -1 and 1, or within their bounds. */
  cell?: Record<string, Amount>;
}

/** The same recipe for a world of another size: with as many cells on a square as before. */
export function resized<T extends Recipe>(recipe: T, side: number): T {
  const cells = Math.max(Math.round((recipe.cells * side ** 2) / (recipe.side ?? 512) ** 2), Math.min(recipe.cells, 20));
  return { ...recipe, side, cells };
}

/** Luck that depends on the seed, the name of a list and the place in it, and on nothing else. */
function drawer(seed: number, name: string) {
  let base = hash((seed ^ 0x73746172) >>> 0);
  for (const c of name) base = hash((base ^ c.charCodeAt(0)) >>> 0);
  return (k: number) => {
    const luck = hash((hash(k) ^ base) >>> 0);
    let n = 0;
    return () => (hash((luck ^ Math.imul(++n, 0x9e3779b1)) >>> 0) >>> 8) / 2 ** 24;
  };
}
/** What genes and nets begin with, if nothing is said about them. */
function byChance(f: Field): Amount {
  const { lies } = f;
  if ("net" in lies && lies.of !== "units") {
    const most = lies.of === "senses" || lies.of === "loops" ? 2 / Math.sqrt((lies.net.senses + lies.net.units) / 2) : 0.7;
    return { from: -most, to: most };
  }
  if (!("gene" in lies)) return 0;
  const { low, high, kind } = lies.gene;
  if (kind === "bits") return { from: 0, to: 65535 };
  if (kind === "count" || kind === "angle") return { from: low, to: high };
  return Math.max(low, -1) < Math.min(high, 1) ? { from: Math.max(low, -1), to: Math.min(high, 1) } : { from: low, to: high };
}
const WHOLE = ["U16", "I16", "U32"];

/** A first state. `places`: a state from which comes what lies at places, as far as the recipe says nothing about it; for example that of a world without cells, after a while. */
export function start(
  compiled: Compiled,
  { cells, seed = 1, place = {}, cell = {} }: Recipe,
  places: State | null = null,
): State {
  const { form, about } = compiled,
    state: State = { side: about.side, cells, time: 0, seed, lists: {} },
    wrong: string[] = [];
  const says: Record<string, Amount> = {
    ...Object.fromEntries(Object.entries(place).map(([k, v]) => [`place.${k}`, v])),
    ...Object.fromEntries(Object.entries(cell).map(([k, v]) => [`cell.${k}`, v])),
  };
  for (const name of Object.keys(says)) if (!form.some((f) => f.name === name)) wrong.push(`\`${name}\` isn't in the laws.`);
  const first = form.find((f) => "cell" in f.lies && f.lies.cell === "energy");
  if (cells > 0 && first && says[first.name] === undefined)
    wrong.push(
      `How much \`${first.name.slice(5)}\` do the first cells have? For example "cell": { "${first.name.slice(5)}": 0.6 }`,
    );
  if (wrong.length) throw new Misfits(wrong);
  const known: Record<string, number | number[]>[] = Array.from({ length: cells }, () => ({}));
  for (const f of form) {
    const said = says[f.name],
      old: List | undefined = places?.lists[f.name];
    if (said === undefined && f.name.startsWith("place.") && old) {
      state.lists[f.name] = old;
      continue;
    }
    const shape = shaped(f.shape, state),
      all = size(shape),
      many = f.name.startsWith("place.") ? about.side ** 2 : cells,
      row = many ? all / many : 0,
      data = empty(f.kind, all),
      luck = drawer(seed, f.name);
    state.lists[f.name] = { kind: f.kind, shape, data };
    // Where cells are, what their luck is drawn from and who their relatives are
    const how: Amount =
      said ??
      (f.name === "cell.place"
        ? { from: 0, to: about.side }
        : f.name === "cell.key"
          ? ({ random }) => Math.floor(random() * 65536) * 65536 + Math.floor(random() * 65536) || 1
          : f.name === "cell.kin"
            ? { from: 0, to: 1 }
            : byChance(f));
    const put = (k: number, v: number | boolean) => {
      const x = Number(v);
      data[k] = WHOLE.includes(f.kind) ? Math.floor(x) : x;
    };
    for (let i = 0; i < many; i++) {
      const random = typeof how === "number" ? null : luck(i);
      if (typeof how === "number" || typeof how === "boolean") for (let k = 0; k < row; k++) put(i * row + k, how);
      else if (Array.isArray(how) || typeof how === "function") {
        const v =
          typeof how === "function"
            ? how({
                random: random!,
                x: (i % about.side) + 0.5 - about.side / 2,
                y: Math.floor(i / about.side) + 0.5 - about.side / 2,
                side: about.side,
                cell: known[i] ?? {},
              })
            : how;
        if (Array.isArray(v) && v.length !== row)
          throw new Misfits([
            `\`${f.name}\` has ${row} number${row === 1 ? "" : "s"} for each ${f.name.startsWith("place.") ? "square" : "cell"}, and here are ${v.length}.`,
          ]);
        for (let k = 0; k < row; k++) put(i * row + k, Array.isArray(v) ? v[k] : v);
      } else {
        const wide = how.to - how.from + (WHOLE.includes(f.kind) ? 1 : 0);
        for (let k = 0; k < row; k++) put(i * row + k, how.from + wide * random!());
      }
      if (f.name.startsWith("cell."))
        known[i][f.name.slice(5)] = row === 1 ? data[i * row] : Array.from(data.subarray(i * row, (i + 1) * row));
    }
  }
  return check(compiled, state);
}
