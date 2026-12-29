// The state of a world: everything that is there at one moment. As a file it has the format safetensors, which is open and has readers in many languages; guide/states.md says what stands in it.
//
// Here a state is { side, cells: how many, time, seed, lists: { name: { kind, shape, data } } }. Which lists there are follows from the laws (`form`, from compile). `data` is a typed array, one number after the other, the last place in `shape` first.
// Numbers of 16 bits (F16) are Float32Arrays here, and rounded when they are written.
import { nearest } from "./parse.ts";
import { connectionAt, geneAt, roundUp } from "./places.ts";
import type { Carried, Gene, Net, Soup, Water } from "./graph.ts";
import type { Compiled, NetPlaces } from "./compile.ts";

/** The kinds of numbers in a state: with a point, 32 or 16 bits; whole ones; true or false. */
export type Kind = "F32" | "F16" | "U32" | "U16" | "I16" | "BOOL";
type Data =
  | Float32Array<ArrayBuffer>
  | Uint32Array<ArrayBuffer>
  | Uint16Array<ArrayBuffer>
  | Int16Array<ArrayBuffer>
  | Uint8Array<ArrayBuffer>;
export interface List {
  kind: Kind;
  shape: number[];
  data: Data;
  /** Numbers with a point as they lie in the file, for lists that are read lazily: looking at bits is quicker than making numbers of them. */
  bits?: Uint16Array | Uint32Array;
}
export interface State {
  side: number;
  cells: number;
  time: number;
  seed: number | null;
  lists: Record<string, List>;
}
/** One of the lists that a state has to have, as it follows from the laws. */
export interface Field {
  name: string;
  kind: Kind;
  shape: ("side" | "cells" | number)[];
  /** What the places of a row are called, if they have names. */
  names?: string[];
  low?: number;
  high?: number;
  /** Has to be smaller than this. */
  below?: "side";
  /** What stands there if somebody leaves the list out. Without this it can't be left out. */
  usual?: "0" | "chance";
  /** Where the numbers are while the world runs. */
  lies: Lies;
}
type Lies =
  | { water: Water }
  | { soup: Soup; of: "words" | "amounts" }
  | { cell: keyof typeof CELL }
  | { gene: Gene }
  | { carried: Carried; second?: Carried }
  | { net: Net; of: "units" | "senses" | "loops" | "says" | "bias" };
/** A state in the memory of a card. */
export interface Memory {
  cells: Uint32Array<ArrayBuffer>;
  state: Float32Array<ArrayBuffer>;
  genes: Uint32Array<ArrayBuffer>;
  water: Float32Array<ArrayBuffer>;
  soup: Uint32Array<ArrayBuffer> | null;
}

const ARRAYS = { F32: Float32Array, F16: Float32Array, U32: Uint32Array, U16: Uint16Array, I16: Int16Array, BOOL: Uint8Array },
  BYTES: Record<Kind, number> = { F32: 4, U32: 4, F16: 2, U16: 2, I16: 2, BOOL: 1 },
  TINY = 1e-30, // smaller amounts are nothing, see exact.ts
  SMALL = 2 ** -14; // the same for numbers of 16 bits
export const empty = (kind: Kind, many: number): Data => new ARRAYS[kind](many);
/** How many numbers a list has. */
export const size = (shape: number[]): number => shape.reduce((a, b) => a * b, 1);
/** What stands in a form ("side", "cells") as numbers. */
export const shaped = (shape: Field["shape"], { side, cells }: { side: number; cells: number }): number[] =>
  shape.map((n) => (n === "side" ? side : n === "cells" ? cells : n));

/** How many bytes the numbers of such a state take in a file. */
export const bytesOf = (form: Field[], of: { side: number; cells: number }): number =>
  form.reduce((sum, f) => sum + BYTES[f.kind] * size(shaped(f.shape, of)), 0);

/** All that is wrong with a state. */
export class Misfits extends Error {
  list: string[];
  constructor(list: string[]) {
    super(list.join("\n"));
    this.list = list;
  }
}

// ---------- numbers of 16 bits

const f = new Float32Array(1),
  u = new Uint32Array(f.buffer);
/** The nearest number of 16 bits, the even one of two, as it lies in memory. */
export function half(x: number): number {
  f[0] = x;
  const bits = u[0],
    sign = (bits >>> 16) & 0x8000,
    a = bits & 0x7fffffff;
  if (a >= 0x47800000) return sign | (a > 0x7f800000 ? 0x7e00 : 0x7c00);
  if (a >= 0x38800000) {
    const n = a - 0x38000000,
      rest = n & 0x1fff,
      h = n >>> 13;
    return sign | (h + (rest > 0x1000 || (rest === 0x1000 && h & 1) ? 1 : 0));
  }
  const m = Math.abs(f[0]) * 2 ** 24,
    low = Math.floor(m),
    rest = m - low;
  return sign | (low + (rest > 0.5 || (rest === 0.5 && low & 1) ? 1 : 0));
}
/** What a number of 16 bits is worth. */
export function wide(h: number): number {
  const e = (h >> 10) & 31,
    m = h & 1023,
    x = e === 31 ? (m ? NaN : Infinity) : e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -24 * m;
  return h & 0x8000 ? -x : x;
}

/** Many of them at once. */
function halves(all: ArrayLike<number>): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(all.length);
  for (let i = 0; i < out.length; i++) out[i] = half(all[i]);
  return out;
}
let table: Float32Array | null = null; // what each number of 16 bits is worth
const worths = (): Float32Array => {
  if (table) return table;
  table = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) table[h] = wide(h);
  return table;
};
const wrongs = new Map<string, Uint8Array>();
/** For each number of 16 bits: 1 if it doesn't lie between these two. */
function wrongHalves(low: number, high: number): Uint8Array {
  const key = `${low} ${high}`,
    old = wrongs.get(key);
  if (old) return old;
  if (wrongs.size > 50) wrongs.clear();
  const out = new Uint8Array(65536),
    all = worths();
  for (let h = 0; h < 65536; h++) out[h] = all[h] >= low && all[h] <= high ? 0 : 1;
  wrongs.set(key, out);
  return out;
}
function wides(all: Uint16Array): Float32Array<ArrayBuffer> {
  const table = worths();
  const out = new Float32Array(all.length);
  for (let i = 0; i < out.length; i++) out[i] = table[all[i]];
  return out;
}

// ---------- files

const VERSION = "1";
/** The beginning of a file: how long its head is, and the head; and where each list begins behind it. */
function headOf(state: State): { bytes: Uint8Array<ArrayBuffer>; from: Record<string, number>; long: number } {
  const names = Object.keys(state.lists).sort(
      (a, b) => BYTES[state.lists[b].kind] - BYTES[state.lists[a].kind] || (a < b ? -1 : 1), // large numbers first, so that each begins where it may
    ),
    head: Record<string, unknown> = {
      __metadata__: { logos: VERSION, time: String(state.time), ...(state.seed == null ? {} : { seed: String(state.seed) }) },
    };
  const from: Record<string, number> = {};
  let at = 0;
  for (const name of names) {
    const { kind, shape } = state.lists[name];
    if (!(kind in BYTES))
      throw new Misfits([`\`${name}\` has the kind ${kind}, and a state knows only ${Object.keys(BYTES).join(", ")}.`]);
    const end = at + BYTES[kind] * size(shape);
    head[name] = { dtype: kind, shape, data_offsets: [(from[name] = at), end] };
    at = end;
  }
  const text = new TextEncoder().encode(JSON.stringify(head)),
    bytes = new Uint8Array(8 + 8 * Math.ceil(text.length / 8)).fill(32, 8); // spaces behind it, so that the numbers begin at a multiple of 8
  bytes.set(text, 8);
  new DataView(bytes.buffer).setUint32(0, bytes.length - 8, true);
  return { bytes, from, long: at };
}
/** A state as a file. */
export function write(state: State): Uint8Array<ArrayBuffer> {
  const { bytes, from, long } = headOf(state),
    out = new Uint8Array(bytes.length + long);
  out.set(bytes);
  for (const name of Object.keys(from)) {
    const { kind, data } = state.lists[name],
      raw = kind === "F16" ? halves(data) : data;
    out.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength), bytes.length + from[name]);
  }
  return out;
}
const isFileOf = (state: State, file: Uint8Array): boolean => {
  const { bytes, long } = headOf(state);
  return file.length === bytes.length + long && bytes.every((v, k) => v === file[k]);
};
/** The same state as Logos writes it, without a seed: equal states are equal files then. If the file is that already, it comes back as it is. */
export function plain(file: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const state = { ...read(file, { lazy: true }), seed: null };
  return isFileOf(state, file) ? file : write(state);
}
/** Whether a file is byte for byte what Logos writes for this state, with its seed if it has one: so nothing else is hidden in it. */
export const isPlain = (file: Uint8Array): boolean => isFileOf(read(file, { lazy: true }), file);
/** Reads such a file. Whether it fits to any laws, `check` says. `lazy`: takes the numbers of a list out of the file each time that somebody asks for them, which saves memory. */
export function read(file: Uint8Array | ArrayBuffer, { lazy = false } = {}): State {
  const no = (why: string): never => {
    throw new Misfits([`This is no state: ${why}.`]);
  };
  // A plain Uint8Array in any case: slice() of a Buffer, which Node gives for files, makes no copy
  const bytes =
    file instanceof ArrayBuffer ? new Uint8Array(file) : new Uint8Array(file.buffer, file.byteOffset, file.byteLength);
  if (bytes.length < 10) no("it is too short");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    long = view.getUint32(0, true);
  if (view.getUint32(4, true) || 8 + long > bytes.length)
    no("a file in the format safetensors begins with the length of its head");
  if (long > 1e6) no("its head has more than a million bytes");
  let head: Record<string, any> = {};
  try {
    head = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(8, 8 + long)));
  } catch {
    no("its head isn't JSON");
  }
  if (!head || typeof head !== "object" || Array.isArray(head)) no("its head has no lists");
  const { __metadata__: about = {}, ...rest } = head as Record<string, any>,
    lists: Record<string, List> = {},
    wrong: string[] = [],
    whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
  if (about.logos !== undefined && about.logos !== VERSION)
    no(`it has version ${about.logos} of this format, and I know version ${VERSION}`);
  if (Object.keys(rest).length > 2000) no("it has more than 2,000 lists");
  // First everything is looked at that the head says, and only then numbers are taken out: a small file could say that it holds very large lists
  const found: { name: string; kind: Kind; shape: number[]; from: number; to: number }[] = [],
    room = bytes.length - 8 - long;
  for (const [name, d] of Object.entries(rest)) {
    const { dtype: kind, shape, data_offsets: ends } = d ?? {};
    if (!Array.isArray(shape) || !shape.every(whole) || !Array.isArray(ends) || ends.length !== 2 || !ends.every(whole)) {
      wrong.push(`${name}: its shape or its place in the file is missing.`);
      continue;
    }
    const [from, to] = ends,
      bytes = kind in BYTES ? BYTES[kind as Kind] * size(shape) : to - from; // of a kind that isn't known nobody can say how long it should be. `misfits` says which one it should be, together with all else that is wrong
    if (to - from !== bytes || bytes < 0 || to > room)
      wrong.push(
        `${name}: ${size(shape)} numbers of the kind ${kind} take ${Math.max(bytes, 0)} bytes, and the file has ${Math.min(to, room) - from} for them.`,
      );
    else found.push({ name, kind, shape, from, to });
  }
  // Each number of the file belongs to one list, as the format says
  let at = 0;
  const follow = [...found]
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .every(({ from, to }) => {
      const next = from === at;
      at = to;
      return next;
    });
  if (!wrong.length && !(follow && at === room))
    wrong.push("The lists have to lie in the file one behind the other, with nothing between them and nothing behind them.");
  const number = (name: string, most: number): number | null => {
    if (about[name] === undefined) return null;
    const v = Number(about[name]);
    if (!Number.isSafeInteger(v) || v < 0 || v > most)
      wrong.push(`${name} is ${about[name]}, and should be a whole number from 0 to ${most}.`);
    return v;
  };
  const time = number("time", 2 ** 32 - 1) ?? 0,
    seed = number("seed", 2 ** 32 - 1);
  if (wrong.length) throw new Misfits(wrong);
  for (const { name, kind, shape, from, to } of found) {
    // A lazy list only takes its numbers out when somebody asks for them: whoever goes through one after the other never needs all at once
    const take = (): Data => {
      if (!(kind in BYTES)) return new Uint8Array(0);
      const raw = bytes.slice(8 + long + from, 8 + long + to).buffer;
      return kind === "F16" ? wides(new Uint16Array(raw)) : new ARRAYS[kind](raw);
    };
    lists[name] = lazy
      ? {
          kind,
          shape,
          get data() {
            return take();
          },
          get bits() {
            const raw = () => bytes.slice(8 + long + from, 8 + long + to).buffer;
            return kind === "F16" ? new Uint16Array(raw()) : kind === "F32" ? new Uint32Array(raw()) : undefined;
          },
        }
      : { kind, shape, data: take() };
  }
  const place = Object.entries(lists).find(([n]) => n.startsWith("place."))?.[1];
  return { side: place?.shape[0] ?? 0, cells: lists["cell.place"]?.shape[0] ?? 0, time, seed, lists };
}

// ---------- does a state fit to the laws?

const said = (shape: number[]) => (shape.length ? shape.join(" x ") : "1"),
  isOptional = (f: Field) => f.usual !== undefined;
/** Which number of a list is the first that lies outside of what the laws allow, and how many there are. States are large, so this goes through the numbers as quickly as it can. */
function outside(l: List, f: Field, side: number): [first: number, many: number] {
  const low = f.low ?? -Infinity,
    high = f.kind === "BOOL" ? 1 : (f.high ?? Infinity),
    below = f.below === "side" ? side : Infinity,
    fits = (v: number) => v >= low && v <= high && v < below, // (nothing is true of what is no number)
    { bits } = l;
  let first = -1,
    many = 0;
  if (f.kind !== "F32" && f.kind !== "F16" && low === -Infinity && high === Infinity && below === Infinity) return [first, many]; // whole numbers without bounds can't be wrong
  if (bits instanceof Uint16Array) {
    const wrong = wrongHalves(low, high);
    for (let k = 0; k < bits.length; k++) many += wrong[bits[k]];
    if (many) first = bits.findIndex((h) => wrong[h] === 1);
    return [first, many];
  }
  if (bits && low === 0 && high === Infinity && below === Infinity) {
    // As bits, all numbers from 0 to the largest one lie one behind the other; behind them are those that are none, and those below 0
    for (let k = 0; k < bits.length; k++) if (bits[k] > 0x7f7fffff && bits[k] !== 0x80000000) many++;
    if (many) first = bits.findIndex((b) => b > 0x7f7fffff && b !== 0x80000000);
    return [first, many];
  }
  const { data } = l; // once: a state that is read lazily takes it out of its file each time
  for (let k = 0; k < data.length; k++) {
    if (fits(data[k])) continue;
    if (first < 0) first = k;
    many++;
  }
  return [first, many];
}
/** Whether a world can have so many squares along each side. */
export const isSide = (side: number): boolean => side >= 32 && side <= 4096 && Number.isInteger(Math.log2(side));
/** Everything in which a state doesn't fit to laws that have been compiled for its size, 40 things at most; an empty list if it fits. */
export function misfits(compiled: Compiled, state: State): string[] {
  return allMisfits(compiled, state).slice(0, 40);
}
function allMisfits({ form, about }: Compiled, state: State): string[] {
  const wrong: string[] = [],
    { lists } = state,
    known = form.map((f) => f.name);
  if (state.side !== about.side)
    wrong.push(
      `This state has ${state.side || "no"} squares along each side, and ${isSide(state.side) ? `the laws were compiled for ${about.side}` : "a world can have 32, 64, 128, 256, 512, 1024, 2048 or 4096"}.`,
    );
  if (!lists["cell.place"])
    wrong.push("`cell.place` is missing: it says where each cell is, and how many there are (F32, cells x 2).");
  else if (state.cells > about.most)
    wrong.push(
      `There are ${state.cells.toLocaleString("en")} cells, and in a world of this size the laws have room for ${about.room.toLocaleString("en")}.`,
    );
  else if (state.cells > about.cells)
    wrong.push(
      `There are ${state.cells.toLocaleString("en")} cells, and on this device there is memory for ${about.cells.toLocaleString("en")} of this world.`,
    );
  for (const name of Object.keys(lists))
    if (!known.includes(name)) {
      const near = nearest(
        name,
        known.filter((n) => !(n in lists)),
      );
      wrong.push(`\`${name}\` isn't in the laws.${near ? ` Did you mean \`${near}\`?` : ""}`);
    }
  for (const f of form) {
    const l = lists[f.name],
      shape = shaped(f.shape, state);
    if (!l) {
      if (!isOptional(f) && f.name !== "cell.place") wrong.push(`\`${f.name}\` is missing: ${f.kind}, ${f.shape.join(" x ")}.`);
      continue;
    }
    if (l.kind !== f.kind || said(l.shape) !== said(shape)) {
      wrong.push(`\`${f.name}\` should be ${f.kind}, ${said(shape)}, and is ${l.kind}, ${said(l.shape)}.`);
      continue;
    }
    const [first, many] = outside(l, f, state.side),
      row = size(shape.slice(f.name.startsWith("place.") ? 2 : 1)) || 1;
    if (many) {
      const one = Math.floor(first / row),
        where = f.name.startsWith("place.") ? `the square ${one % state.side}, ${Math.floor(one / state.side)}` : `cell ${one}`,
        range =
          f.below === "side"
            ? `has to lie from 0 to below ${state.side}`
            : f.low !== undefined && f.high !== undefined
              ? `has to lie within ${f.low} to ${f.high}`
              : f.low !== undefined
                ? `can't be below ${f.low}`
                : f.kind === "BOOL"
                  ? "has to be true or false, 1 or 0"
                  : "has to be a number";
      wrong.push(
        `\`${f.name}\` ${range}, and ${where} has ${f.kind === "BOOL" ? `the number ${l.data[first]}` : l.data[first]}${many > 1 ? ` (${many.toLocaleString("en")} such numbers)` : ""}.`,
      );
    }
  }
  return wrong;
}
/** Refuses a state that doesn't fit, with all that is wrong. */
export function check(compiled: Compiled, state: State): State {
  const wrong = misfits(compiled, state);
  if (wrong.length) throw new Misfits(wrong);
  return state;
}

// ---------- from a state to the memory of a card, and back

/** The same numbers by chance as on the card. */
export const hash = (x: number): number => {
  const s = (Math.imul(x, 747796405) + 2891336453) >>> 0,
    w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
/** What stands in lists that somebody has left out: cells that stand still, are new, and get the rest by chance. */
function usual(f: Field, state: State, seed: number): Data {
  const data = empty(f.kind, size(shaped(f.shape, state)));
  if (f.usual === "chance")
    for (let i = 0; i < data.length; i++) {
      const luck = hash((hash((i ^ 0x66697273) >>> 0) ^ hash(seed >>> 0)) >>> 0);
      data[i] = f.name === "cell.key" ? Math.max(luck, 1) : wide(half((hash((luck ^ 0x6b696e) >>> 0) >>> 8) / 2 ** 24));
    }
  return data;
}
/** Where in the 8 words of a cell something begins, and how many numbers it is. */
const CELL = { place: [0, 2], speed: [2, 2], energy: [4, 1], age: [5, 1], key: [6, 1] } satisfies Record<
  string,
  [number, number]
>;
/** Where the weights of a net lie: the gene for each number of a list, in its order. */
function weights(net: Net, at: NetPlaces, of: string): number[] {
  const out: number[] = [],
    unit = (n: number, k: number) => connectionAt(at.from, at.wide, n, k),
    said = (r: number, k: number) => connectionAt(at.out, at.each, r, k);
  if (of === "senses") for (let n = 0; n < net.units; n++) for (let k = 0; k < net.senses; k++) out.push(unit(n, k));
  if (of === "loops") for (let n = 0; n < net.units; n++) for (let k = 0; k < net.units; k++) out.push(unit(n, net.senses + k));
  if (of === "says") for (let r = 0; r < at.many; r++) for (let k = 0; k < net.units; k++) out.push(said(r, k));
  if (of === "bias") for (let r = 0; r < at.many; r++) out.push(said(r, at.bias));
  return out;
}
/** Where the numbers of a list lie that a cell has: { genes: [place, ...] }, { carried: [place, ...] } or { cell: [place, ...] }. */
function placesOf(
  { lies, shape }: Field,
  { genes, carried, nets }: Compiled["places"],
): { genes: number[] } | { carried: number[] } | { cell: number[] } {
  const row = (from: number, many: number, step = 1) => Array.from({ length: many }, (_, k) => from + step * k),
    n = size(shape.slice(1) as number[]);
  if ("cell" in lies) return { cell: row(...CELL[lies.cell]) };
  if ("gene" in lies) return { genes: row(genes.get(lies.gene)!, n) };
  if ("net" in lies)
    return lies.of === "units"
      ? { carried: row(carried.get(lies.net)!, n) }
      : { genes: weights(lies.net, nets.get(lies.net)!, lies.of) };
  if (!("carried" in lies)) throw new Error("These don't belong to cells.");
  const { second } = lies,
    at = carried.get(lies.carried)!;
  return second ? { carried: row(at, n / 2).flatMap((x, k) => [x, carried.get(second)! + k]) } : { carried: row(at, n) };
}
/** A state as it lies in the memory of a card: { cells, state, genes, water, soup }. */
export function toCard({ form, about, places }: Compiled, state: State, seed: number): Memory {
  const n = state.cells,
    cells = new Uint32Array(8 * n),
    cellsF = new Float32Array(cells.buffer),
    carried = new Float32Array(Math.max(about.state, 1) * n),
    genes = new Uint32Array(about.words * (about.still ? roundUp(n, 64) : n)),
    halves = new Uint16Array(genes.buffer),
    water = new Float32Array(about.floats),
    squares = state.side ** 2,
    soup = about.soup ? new Uint32Array(squares * about.soup.each) : null;
  for (const f of form) {
    const data = state.lists[f.name]?.data ?? usual(f, state, seed),
      { lies } = f;
    if ("water" in lies) {
      const { at, wide } = places.waters.get(lies.water)!,
        many = lies.water.n;
      for (let s = 0; s < squares; s++) for (let e = 0; e < many; e++) water[at + s * wide + e] = kept(data[s * many + e]);
      continue;
    }
    if ("soup" in lies) {
      const many = lies.soup.places,
        shift = lies.of === "words" ? 0 : 16;
      for (let s = 0; s < squares; s++)
        for (let k = 0; k < many; k++) soup![s * about.soup!.each + 1 + k] |= data[s * many + k] << shift;
      continue;
    }
    const where = placesOf(f, places),
      angle = "gene" in lies && lies.gene.kind === "angle",
      [at, many] =
        "genes" in where ? [where.genes, 2 * about.words] : "carried" in where ? [where.carried, about.state] : [where.cell, 8],
      row = at.length;
    for (let i = 0; i < n; i++)
      for (let k = 0; k < row; k++) {
        const v = data[i * row + k],
          to = "genes" in where ? geneAt(about, i, at[k]) : i * many + at[k];
        if ("genes" in where)
          halves[to] = f.kind === "U16" ? v : angle && v >= 1 - 2 ** -12 ? 0 : gene(v); // (an angle of 1 is a full turn)
        else if ("carried" in where) carried[to] = f.kind === "F32" ? kept(v) : v;
        else if (f.kind === "U32") cells[to] = v;
        else cellsF[to] = kept(v);
      }
  }
  return { cells, state: carried, genes, water, soup };
}
const kept = (v: number) => (Math.abs(v) < TINY ? 0 : v),
  gene = (v: number) => (Math.abs(v) < SMALL ? 0 : half(v));

/** The state in the memory of a card. Cells come in the order of their keys, so that the same state is always written in the same way. `end`: from this place on there are no cells. */
export function fromCard(
  { form, about, places }: Compiled,
  { cells, state: carried, genes, water, soup }: Memory,
  { end, time, seed }: { end: number; time: number; seed: number },
): State {
  const cellsF = new Float32Array(cells.buffer, cells.byteOffset, cells.length),
    halves = new Uint16Array(genes.buffer, genes.byteOffset, 2 * genes.length),
    squares = about.side ** 2,
    live: number[] = [];
  for (let i = 0; i < end; i++) if (cells[8 * i + 6]) live.push(i);
  live.sort((a, b) => {
    for (const k of [6, 0, 1, 4, 5, 2, 3]) if (cells[8 * a + k] !== cells[8 * b + k]) return cells[8 * a + k] - cells[8 * b + k];
    return 0;
  });
  const out: State = { side: about.side, cells: live.length, time, seed, lists: {} };
  for (const f of form) {
    const shape = shaped(f.shape, out),
      data = empty(f.kind, size(shape)),
      { lies } = f;
    out.lists[f.name] = { kind: f.kind, shape, data };
    if ("water" in lies) {
      const { at, wide } = places.waters.get(lies.water)!,
        many = lies.water.n;
      for (let s = 0; s < squares; s++) for (let e = 0; e < many; e++) data[s * many + e] = water[at + s * wide + e];
      continue;
    }
    if ("soup" in lies) {
      const many = lies.soup.places;
      for (let s = 0; s < squares; s++)
        for (let k = 0; k < many; k++) {
          const v = soup![s * about.soup!.each + 1 + k];
          data[s * many + k] = lies.of === "words" ? v & 0xffff : v >>> 16;
        }
      continue;
    }
    const where = placesOf(f, places),
      [at, many] =
        "genes" in where ? [where.genes, 2 * about.words] : "carried" in where ? [where.carried, about.state] : [where.cell, 8],
      row = at.length;
    if ("genes" in where) {
      const worth = worths();
      let to = 0;
      for (const w of live)
        for (let k = 0; k < row; k++) {
          const v = halves[geneAt(about, w, at[k])];
          data[to++] = f.kind === "U16" ? v : worth[v];
        }
    } else {
      const from = "carried" in where ? carried : f.kind === "U32" ? cells : cellsF;
      let to = 0;
      for (const w of live) for (let k = 0; k < row; k++) data[to++] = from[w * many + at[k]];
    }
  }
  return out;
}
/** A checksum of a state (SHA-256, 64 digits) that depends on every bit of it, and on nothing else. The seed doesn't belong to it. Also for a file. */
export async function checksum(state: State | Uint8Array<ArrayBuffer>): Promise<string> {
  const file = state instanceof Uint8Array ? plain(state) : write({ ...state, seed: null }),
    sum = new Uint8Array(await crypto.subtle.digest("SHA-256", file));
  return [...sum].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Its first 16 digits. That is short enough to be written down, and long enough that two states never have the same one by accident. (Whoever wants to make two that have can, with much work.) */
export const mark = async (state: State | Uint8Array<ArrayBuffer>): Promise<string> => (await checksum(state)).slice(0, 16);
