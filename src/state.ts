// The state of a world: everything that is there at one moment. As a file it has the format safetensors, which is open and has readers in many languages; guide/states.md says what stands in it.
//
// Here a state is { side, cells: how many, time, seed, knobs, lists: { name: { kind, shape, data } } }. Which lists there are follows from the laws (`form`, from compile). `data` is a typed array, one number after the other, the last place in `shape` first.
// Numbers of 16 bits (F16) are Float32Arrays here, and rounded when they are written.
import { bare, nearest, UNSEEN } from "./parse.ts";
import { GENERATIONS, generationsIn, keysOf, PASTS, plan } from "./births.ts";
import type { Births, Family, Past, Round } from "./births.ts";
import { inOrder, otherKnobs } from "./knobs.ts";
import type { Knobs } from "./knobs.ts";
import { hash } from "./math.ts";
import { genesOf, lookedAt } from "./past.ts";
import type { Before } from "./past.ts";
import { connectionAt, FRESH, geneAt, roundUp } from "./places.ts";
import { EFFORT, TooMuch } from "./graph.ts";
import type { Carried, Gene, Net, Soup, Water } from "./graph.ts";
import type { Compiled, NetPlaces } from "./compile.ts";
import { VERSION as LAWS } from "./version.ts";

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
  /** What all chance is drawn from. Null: nobody has said it, and any will do. */
  seed: number | null;
  /** Where the knobs of its laws stand. */
  knobs: Knobs;
  lists: Record<string, List>;
  /** If the state holds births instead of the genes of all cells (births.ts): under what they have happened, one after the other. Then there are lists `first.…` instead of `cell.…` for all that cells inherit, and `birth.…`. */
  past?: Past[];
}
/** One of the lists that a state has to have, as it follows from the laws. */
export interface Field {
  name: string;
  kind: Kind;
  shape: ("side" | "cells" | "first" | "births" | number)[];
  /** What the places of a row are called, if they have names, and the rows of a table. */
  names?: string[];
  rows?: string[];
  low?: number;
  high?: number;
  /** Has to be smaller than this. */
  below?: "side";
  /** Says which cell of this state somebody remembers: 1 is the first one, 0 nobody. */
  upTo?: "cells";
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
  | { tie: Carried }
  | { net: Net; of: "units" | "senses" | "loops" | "says" | "bias" }
  | { births: keyof Births };
/** A state in the memory of a card. If some places are empty, their cells are 0. */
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
/** What stands in a form ("side", "cells", "first", "births") as numbers. */
export const shaped = (
  shape: Field["shape"],
  { first = 0, births = 0, ...of }: { side: number; cells: number; first?: number; births?: number },
): number[] => shape.map((n) => (typeof n === "number" ? n : { first, births, ...of }[n]));

/** How many bytes the numbers of such a state take in a file. */
export const bytesOf = (form: Field[], of: { side: number; cells: number }): number =>
  form.reduce((sum, f) => sum + BYTES[f.kind] * size(shaped(f.shape, of)), 0);

/** All that is wrong with a state, or with a change of laws. */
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
let table: Float32Array | null = null;
/** What each number of 16 bits is worth. */
export const worths = (): Float32Array => {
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

const VERSION = "2",
  pastInOrder = ({ logos, laws, knobs, side, seed, births }: Past): Past => ({
    ...{ logos, laws, ...(knobs && Object.keys(knobs).length ? { knobs: inOrder(knobs) } : {}), side, seed, births },
  });
const isAtPlaces = (name: string): boolean => name.startsWith("place.");
/** The beginning of a file: how long its head is, and the head; and where each list begins behind it. */
function headOf(state: State): { bytes: Uint8Array<ArrayBuffer>; from: Record<string, number>; long: number } {
  const names = Object.keys(state.lists).sort(
      (a, b) => BYTES[state.lists[b].kind] - BYTES[state.lists[a].kind] || (a < b ? -1 : 1), // large numbers first, so that each begins where it may
    ),
    head: Record<string, unknown> = {
      __metadata__: {
        logos: VERSION,
        time: String(state.time),
        ...(state.seed == null ? {} : { seed: String(state.seed) }),
        ...(Object.keys(state.lists).some(isAtPlaces) ? {} : { side: String(state.side) }), // (otherwise one sees it by what lies at places)
        ...(Object.keys(state.knobs).length ? { knobs: JSON.stringify(inOrder(state.knobs)) } : {}),
        ...(hasBirths(state) ? { past: JSON.stringify((state.past ?? []).map(pastInOrder)) } : {}),
      },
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
/** The same state as Logos writes it: equal states are equal files then. If the file is that already, it comes back as it is. */
export function plain(file: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const state = read(file, { lazy: true });
  return isFileOf(state, file) ? file : write(state);
}
/** Whether a file is byte for byte what Logos writes for this state, so nothing else is hidden in it. */
export const isPlain = (file: Uint8Array): boolean => isFileOf(read(file, { lazy: true }), file);
/** Reads such a file. Whether it fits to any laws, `check` says. `lazy`: lists are looked up in the file each time that somebody asks for them, which takes no memory of its own. Nobody may write into them then: that would change the file. */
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
    isPlainText = (v: unknown) => typeof v === "string" || typeof v === "number",
    lists: Record<string, List> = {},
    wrong: string[] = [],
    whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!about || typeof about !== "object" || !Object.values(about).every(isPlainText))
    no("what stands under __metadata__ in its head should be texts");
  if (about.logos !== undefined && about.logos !== VERSION)
    no(
      `it has version ${about.logos} of this format, and I know version ${VERSION}${String(about.logos) === "1" ? ", in which it says where the knobs of its laws stand" : ""}`,
    );
  if (Object.keys(rest).length > 2000) no("it has more than 2,000 lists");
  if (Object.keys(rest).some((name) => UNSEEN.test(name))) no("in the name of a list there is a sign that nobody sees");
  // First everything is looked at that the head says, and only then numbers are taken out: a small file could say that it holds very large lists
  const found: { name: string; kind: Kind; shape: number[]; from: number; to: number }[] = [],
    room = bytes.length - 8 - long;
  for (const [name, d] of Object.entries(rest)) {
    const { dtype: kind, shape, data_offsets: ends } = d ?? {};
    const isShape = typeof kind === "string" && Array.isArray(shape) && shape.every(whole);
    if (!isShape || !Array.isArray(ends) || ends.length !== 2 || !ends.every(whole)) {
      wrong.push(`${name}: its shape or its place in the file is missing.`);
      continue;
    }
    const [from, to] = ends,
      bytes = kind in BYTES ? BYTES[kind as Kind] * size(shape) : to - from; // of a kind that isn't known nobody can say how long it should be. `misfits` says which one it should be, together with all else that is wrong
    if (to - from !== bytes || bytes < 0 || to > room)
      wrong.push(
        `${name}: ${size(shape)} numbers of the kind ${kind} take ${Math.max(bytes, 0)} bytes, and the file has ${Math.min(to, room) - from} for them.`,
      );
    else found.push({ name, kind: kind as Kind, shape, from, to });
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
    seed = number("seed", 2 ** 32 - 1),
    side = number("side", 2 ** 32 - 1);
  const past = about.past === undefined ? undefined : readPast(about.past),
    knobs = about.knobs === undefined ? {} : readKnobs(about.knobs);
  if (typeof past === "string") wrong.push(past);
  if (!knobs) wrong.push('Where its knobs stand should be said like this, as a text: "knobs": "{ \\"upkeep\\": 0.02 }".');
  if ((past === undefined) === "cell.birth" in rest)
    wrong.push("The list `cell.birth` and `past` in its head belong together: there is one without the other.");
  if (wrong.length) throw new Misfits(wrong);
  for (const { name, kind, shape, from, to } of found) {
    let copy: ArrayBuffer | null = null;
    /** The bytes of this list as numbers. A lazy one looks at those in the file, if they begin where such numbers may; otherwise at a copy, which is made only once. */
    const as = <T>(Numbers: { new (b: ArrayBuffer, at?: number, many?: number): T; BYTES_PER_ELEMENT: number }): T => {
        const at = bytes.byteOffset + 8 + long + from,
          each = Numbers.BYTES_PER_ELEMENT;
        return lazy && at % each === 0
          ? new Numbers(bytes.buffer as ArrayBuffer, at, (to - from) / each)
          : new Numbers((copy ??= bytes.slice(8 + long + from, 8 + long + to).buffer as ArrayBuffer));
      },
      take = (): Data => {
        if (!(kind in BYTES)) return new Uint8Array(0);
        return kind === "F16" ? wides(as(Uint16Array)) : as<Data>(ARRAYS[kind]);
      };
    lists[name] = lazy
      ? {
          kind,
          shape,
          get data() {
            return take();
          },
          get bits() {
            return kind === "F16" ? as(Uint16Array) : kind === "F32" ? as(Uint32Array) : undefined;
          },
        }
      : { kind, shape, data: take() };
  }
  const place = Object.entries(lists).find(([n]) => isAtPlaces(n))?.[1];
  return {
    side: place?.shape[0] ?? side ?? 0,
    cells: lists["cell.place"]?.shape[0] ?? 0,
    time,
    seed,
    knobs: knobs || {},
    lists,
    ...(Array.isArray(past) ? { past } : {}),
  };
}
/** So many knobs a state can speak of. */
const KNOBS = 1000;
const areKnobs = (said: unknown): said is Knobs =>
  !!said &&
  typeof said === "object" &&
  !Array.isArray(said) &&
  Object.keys(said).length <= KNOBS &&
  Object.entries(said).every(([name, v]) => typeof v === "number" && !UNSEEN.test(name));
/** Reads where knobs stand, or gives back null if that isn't possible. */
function readKnobs(text: unknown): Knobs | null {
  try {
    const said: unknown = JSON.parse(String(text));
    return areKnobs(said) ? said : null;
  } catch {
    return null;
  }
}
/** Reads under what births have happened, or says what is wrong with that. */
function readPast(text: unknown): Past[] | string {
  const whole = (n: unknown, low = 0) => Number.isInteger(n) && (n as number) >= low && (n as number) < 2 ** 32;
  try {
    const all = JSON.parse(String(text));
    if (all.length > PASTS)
      return `Its births have happened under ${all.length} different laws and seeds, and ${PASTS} are the most.`;
    return (all as Past[]).map(({ logos, laws, knobs, side, seed, births }) => {
      if (![logos, seed].every((n) => whole(n)) || !whole(births, 1) || !isSide(side) || typeof laws !== "string")
        throw new Error();
      if (knobs !== undefined && !areKnobs(knobs)) throw new Error();
      return { logos, laws, ...(knobs ? { knobs } : {}), side, seed, births };
    });
  } catch {
    return "What it says about its births (`past`) can't be read.";
  }
}

// ---------- does a state fit to the laws?

/** Whether a state holds births instead of the genes of all cells. */
export const hasBirths = ({ lists }: State): boolean => "cell.birth" in lists;
export const isInherited = ({ lies }: Field): boolean => "gene" in lies || ("net" in lies && lies.of !== "units"),
  ofFirst = (name: string) => name.replace(/^cell\./, "first.");
/** Which lists this state has to have: with births it is others. */
function formFor({ form }: Compiled, state: State): Field[] {
  if (!hasBirths(state)) return form;
  const whole = (name: string, shape: Field["shape"], births: keyof Births, low = 0): Field => ({
    ...{ name, kind: "U32", shape, low, lies: { births } },
  });
  return [
    ...form.map(({ usual, ...f }): Field =>
      isInherited({ ...f })
        ? { ...f, name: ofFirst(f.name), shape: ["first", ...f.shape.slice(1)] }
        : f.name === "cell.key"
          ? f
          : { ...f, usual },
    ),
    whole("first.key", ["first"], "first", 1),
    whole("birth.mother", ["births"], "mother"),
    whole("birth.step", ["births"], "step"),
    whole("cell.birth", ["cells"], "who"),
  ];
}
/** The births that a state holds. */
export const birthsOf = ({ lists, past = [] }: State): Births => ({
  first: lists["first.key"].data,
  mother: lists["birth.mother"].data,
  step: lists["birth.step"].data,
  who: lists["cell.birth"].data,
  past,
});
/** What is wrong with births, as far as one can say without working out any genes: do they lead to these cells, and have they happened under laws that fit? */
function wrongBirths(compiled: Compiled, state: State, effort: number): string[] {
  const births = birthsOf(state),
    { first, mother, who, past } = births,
    F = first.length,
    all = F + mother.length;
  if (past.reduce((sum, p) => sum + p.births, 0) !== mother.length)
    return [`There are ${mother.length} births, and \`past\` speaks of ${past.reduce((sum, p) => sum + p.births, 0)}.`];
  for (let b = 0; b < mother.length; b++)
    if (mother[b] >= F + b) return [`\`birth.mother\`: birth ${b} has a mother who wasn't born yet.`];
  const generations = generationsIn(births);
  if (generations > GENERATIONS)
    return [
      `Its births are ${generations.toLocaleString("en")} generations, and ${GENERATIONS.toLocaleString("en")} are the most: they have to be worked out one after the other. Let the state hold all genes instead.`,
    ];
  const seen = new Uint8Array(all);
  for (let i = 0; i < who.length; i++) {
    if (who[i] >= all || seen[who[i]])
      return [
        `\`cell.birth\`: cell ${i} is said to be number ${who[i]}, and ${who[i] >= all ? "there is no such one" : "another cell is that already"}.`,
      ];
    seen[who[i]] = 1;
  }
  // Nothing else stands there but what leads to living cells. So there are never more first cells than living ones, and there is room for all of them
  for (let b = mother.length - 1; b >= 0; b--) if (seen[F + b]) seen[mother[b]] = 1;
  const idle = seen.indexOf(0);
  if (idle >= 0)
    return [
      idle < F
        ? `\`first.key\`: nobody comes from first cell ${idle}.`
        : `\`birth.mother\`: birth ${idle - F} leads to no living cell.`,
    ];
  const wrong: string[] = [],
    now = genesOf(compiled.form);
  let left = effort; // for all of them together
  for (const p of past) {
    const about = "The laws under which births have happened";
    if (p.logos !== LAWS) return [`${about} are for version ${p.logos} of Logos, and this is version ${LAWS}.`];
    let then: Before & { work: number };
    try {
      then = lookedAt(p, compiled, left);
    } catch (e) {
      return [
        e instanceof TooMuch
          ? `Its births have happened under ${past.length === 1 ? "laws that take" : `${past.length} laws, and all together take`} too long to read. Let the state hold all genes instead: \`logos run ... --genes\`, or world.state({ genes: true }).`
          : `${about} are wrong: ${(e as Error).message}`,
      ];
    }
    left -= then.work;
    if (!then.births) return [`${about} set genes from something else than genes and chance, so births don't say enough.`];
    const old = then.genes;
    for (const name of new Set([...now.keys(), ...old.keys()])) {
      const [a, b] = [now.get(name), old.get(name)];
      if (!a || !b || a.kind !== b.kind || String(a.shape) !== String(b.shape))
        wrong.push(`${about} have another \`${name}\` than these. Only with all genes in the state can one go on.`);
      else if ((b.low ?? 0) < (a.low ?? -Infinity) || (b.high ?? 0) > (a.high ?? Infinity))
        wrong.push(
          `\`${name}\` could lie within ${b.low} to ${b.high} when births have happened, and has to lie within ${a.low} to ${a.high} now. Only with all genes in the state can one go on.`,
        );
    }
    if (wrong.length) return wrong;
  }
  const keys = keysOf(births),
    own = state.lists["cell.key"].data,
    odd = Array.from(who).findIndex((n, i) => keys[n] !== own[i]);
  return odd < 0
    ? []
    : [`The births don't lead to these cells: cell ${odd} should have the key ${keys[who[odd]]}, and has ${own[odd]}.`];
}

const said = (shape: number[]) => (shape.length ? shape.join(" x ") : "1"),
  isOptional = (f: Field) => f.usual !== undefined;
/** One number of a list. Those of a list that is read lazily come out of its file all together, so only its bits are looked at. */
const numberAt = ({ data, bits, kind }: List, k: number): number => (kind === "F16" && bits ? worths()[bits[k]] : data[k]);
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
/** How many squares a world can have along each side. */
export const SIDES = "32, 64, 128, 256, 512, 1024, 2048 or 4096";
export const isSide = (side: number): boolean => side >= 32 && side <= 4096 && Number.isInteger(Math.log2(side));
interface Looking {
  /** So much work it may take to read the laws under which births have happened, all of them together, as in `compile`. */
  effort?: number;
}
/** Everything in which a state doesn't fit to laws that have been compiled for its size, 40 things at most; an empty list if it fits. */
export function misfits(compiled: Compiled, state: State, { effort = EFFORT }: Looking = {}): string[] {
  return allMisfits(compiled, state, effort).slice(0, 40);
}
function allMisfits(compiled: Compiled, state: State, effort: number): string[] {
  const { about } = compiled,
    form = formFor(compiled, state),
    counts = { ...state, first: state.lists["first.key"]?.shape[0], births: state.lists["birth.mother"]?.shape[0] },
    wrong: string[] = [],
    { lists } = state,
    known = form.map((f) => f.name);
  if (state.side !== about.side)
    wrong.push(
      `This state has ${state.side || "no"} squares along each side, and ${isSide(state.side) ? `the laws were compiled for ${about.side}` : `a world can have ${SIDES}`}.`,
    );
  wrong.push(...otherKnobs(compiled, state.knobs, "state"));
  if (!known.includes("cell.place")) {
    if (state.cells) wrong.push(`This state has ${state.cells.toLocaleString("en")} cells, and under these laws there are none.`);
  } else if (!lists["cell.place"])
    wrong.push("`cell.place` is missing: it says where each cell is, and how many there are (F32, cells x 2).");
  else if (state.cells > about.most)
    wrong.push(
      `There are ${state.cells.toLocaleString("en")} cells, and in a world of this size the laws have room for ${about.room.toLocaleString("en")}.`,
    );
  else if (state.cells > about.fits)
    wrong.push(
      `There are ${state.cells.toLocaleString("en")} cells, and on this device there is memory for ${about.fits.toLocaleString("en")} of this world.`,
    );
  for (const name of Object.keys(lists))
    if (!known.includes(name)) {
      const near =
        wrong.length < 10 && // (whoever has more of them wrong isn't helped by that, and comparing takes long)
        nearest(
          name,
          known.filter((n) => !(n in lists)),
        );
      wrong.push(`\`${name}\` isn't in the laws.${near ? ` Did you mean \`${near}\`?` : ""}`);
    }
  for (const f of form) {
    const l = lists[f.name],
      shape = shaped(f.shape, counts);
    if (!l) {
      if (!isOptional(f) && f.name !== "cell.place") wrong.push(`\`${f.name}\` is missing: ${f.kind}, ${f.shape.join(" x ")}.`);
      continue;
    }
    if (l.kind !== f.kind || said(l.shape) !== said(shape)) {
      wrong.push(`\`${f.name}\` should be ${f.kind}, ${said(shape)}, and is ${l.kind}, ${said(l.shape)}.`);
      continue;
    }
    if (f.upTo) {
      const row = size(shape.slice(1)),
        whose = (i: number) => Math.floor(i / row),
        odd = l.data.findIndex((v: number, i: number) => v > state.cells || v === whose(i) + 1);
      if (odd >= 0)
        wrong.push(
          `\`${f.name}\`: cell ${whose(odd)} remembers ${l.data[odd] === whose(odd) + 1 ? "itself" : `the cell with the number ${l.data[odd]}, and there are ${state.cells}`}. (They are counted from 1 there, and 0 is nobody.)`,
        );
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
        `\`${f.name}\` ${range}, and ${where} has ${f.kind === "BOOL" ? `the number ${numberAt(l, first)}` : numberAt(l, first)}${many > 1 ? ` (${many.toLocaleString("en")} such numbers)` : ""}.`,
      );
    }
  }
  return wrong.length || !hasBirths(state) ? wrong : wrongBirths(compiled, state, effort);
}
/** Refuses a state that doesn't fit, with all that is wrong. */
export function check(compiled: Compiled, state: State, options: Looking = {}): State {
  const wrong = misfits(compiled, state, options);
  if (wrong.length) throw new Misfits(wrong);
  return state;
}

// ---------- from a state to the memory of a card, and back

/** What stands in lists that somebody has left out: cells that stand still, are new, and get the rest by chance. */
export function usual(f: Field, state: State, seed: number): Data {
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
  if ("tie" in lies) return { carried: row(carried.get(lies.tie)!, n) };
  if (!("carried" in lies)) throw new Error("These don't belong to cells.");
  const { second } = lies,
    at = carried.get(lies.carried)!;
  return second ? { carried: row(at, n / 2).flatMap((x, k) => [x, carried.get(second)! + k]) } : { carried: row(at, n) };
}
/** What becomes of numbers when they are put into the memory of a card: tiny ones are nothing, and genes are rounded. */
const kept = (v: number) => (Math.abs(v) < TINY ? 0 : v),
  gene = (v: number) => (Math.abs(v) < SMALL ? 0 : half(v)),
  /** A gene of this kind, in 16 bits. (An angle of 1 is a full turn, and that is 0.) */
  packed = ({ kind, lies }: Field, v: number) =>
    kind === "U16" ? v : "gene" in lies && lies.gene.kind === "angle" && v >= 1 - 2 ** -12 ? 0 : gene(v);
/** A state as it goes to a card. `at`: at which place each cell lies, `top`: from which one on there are none any more. If the state holds births, only the genes of the first cells are there, at the first places, and `rounds` says how the others are worked out. */
export interface Arrival extends Memory {
  at: Uint32Array;
  top: number;
  births: Births;
  rounds: Round[];
}
export function toCard(compiled: Compiled, state: State, seed: number): Arrival {
  const { about, places } = compiled,
    form = formFor(compiled, state),
    n = state.cells,
    known = hasBirths(state) ? birthsOf(state) : null,
    its = known && plan(known, about.cells),
    at = its?.places ?? Uint32Array.from({ length: n }, (_, i) => i),
    top = at.reduce((most, p) => Math.max(most, p + 1), 0),
    genomes = known ? known.first.length : n,
    cells = new Uint32Array(8 * top),
    cellsF = new Float32Array(cells.buffer),
    carried = new Float32Array(Math.max(about.state, 1) * top),
    genes = new Uint32Array(about.words * (about.still ? roundUp(genomes, 64) : genomes)),
    halves = new Uint16Array(genes.buffer),
    water = new Float32Array(about.floats),
    squares = state.side ** 2,
    soup = about.soup ? new Uint32Array(squares * about.soup.each) : null;
  for (const f of form) {
    if ("births" in f.lies) continue;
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
    const where = placesOf(f, places);
    if ("genes" in where) {
      const row = where.genes.length;
      for (let i = 0; i < genomes; i++)
        for (let k = 0; k < row; k++) halves[geneAt(about, i, where.genes[k])] = packed(f, data[i * row + k]);
      continue;
    }
    const [own, many] = "carried" in where ? [where.carried, about.state] : [where.cell, 8],
      row = own.length;
    if ("tie" in lies) {
      for (let i = 0; i < n; i++)
        for (let k = 0; k < row; k++) {
          const v = data[i * row + k];
          carried[at[i] * many + own[k]] = v ? (at[v - 1] + 1) | FRESH : 0;
        }
      continue;
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < row; k++) {
        const v = data[i * row + k],
          to = at[i] * many + own[k];
        if ("carried" in where) carried[to] = f.kind === "F32" ? kept(v) : v;
        else if (f.kind === "U32") cells[to] = v;
        else cellsF[to] = kept(v);
      }
  }
  const births = known ?? {
    ...{ first: Uint32Array.from(at, (p) => cells[8 * p + CELL.key[0]]), mother: [], step: [] },
    ...{ who: at, past: [] },
  };
  return { cells, state: carried, genes, water, soup, at, top, births, rounds: its?.rounds ?? [] };
}

/** The state in the memory of a card. Cells come in the order of their keys, so that the same state is always written in the same way. `end`: from this place on there are no cells.
 *  `since`: what is known about births, and the state from which the world has gone on: then the genes of all cells aren't needed, only those of the first ones. */
export function fromCard(
  compiled: Compiled,
  { cells, state: carried, genes, water, soup }: Omit<Memory, "genes"> & { genes?: Memory["genes"] },
  {
    end,
    time,
    seed,
    since,
    unsorted = false,
  }: { end: number; time: number; seed: number; since?: { family: Family; first: State; seed: number }; unsorted?: boolean },
): State {
  const { form, about, places } = compiled,
    cellsF = new Float32Array(cells.buffer, cells.byteOffset, cells.length),
    squares = about.side ** 2,
    live: number[] = [];
  for (let i = 0; i < end; i++) if (cells[8 * i + 6]) live.push(i);
  if (!unsorted)
    live.sort((a, b) => {
      for (const k of [6, 0, 1, 4, 5, 2, 3])
        if (cells[8 * a + k] !== cells[8 * b + k]) return cells[8 * a + k] - cells[8 * b + k];
      return 0;
    });
  const out: State = { side: about.side, cells: live.length, time, seed, knobs: { ...compiled.knobs }, lists: {} };
  let numbers: Uint32Array | null = null; // which number the cell at a place has in this state, counted from 1
  if (since) {
    const { from, first, mother, step, who, past } = since.family.of(live),
      list = (data: ArrayLike<number>): List => ({ kind: "U32", shape: [data.length], data: Uint32Array.from(data) });
    Object.assign(out.lists, firstGenes(compiled, since.first, since.seed, from));
    Object.assign(out.lists, {
      ...{ "first.key": list(first), "birth.mother": list(mother), "birth.step": list(step), "cell.birth": list(who) },
    });
    out.past = past;
  }
  for (const f of form) {
    if (since && isInherited(f)) continue;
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
    if ("births" in lies) continue;
    const where = placesOf(f, places);
    let to = 0;
    if ("tie" in lies) {
      if (!numbers) {
        numbers = new Uint32Array(end);
        for (let k = 0; k < live.length; k++) numbers[live[k]] = k + 1;
      }
      // Whoever has died in the last step is remembered by nobody any more, and neither is somebody who has taken its place since
      const { carried: own } = where as { carried: number[] };
      for (const w of live)
        for (const k of own) {
          const v = carried[w * about.state + k],
            p = (v & (FRESH - 1)) - 1;
          data[to++] = v && cells[8 * p + 6] && (v >= FRESH || cells[8 * p + 5]) ? numbers[p] : 0;
        }
      continue;
    }
    if ("genes" in where) {
      const worth = worths(),
        halves = new Uint16Array(genes!.buffer, genes!.byteOffset, 2 * genes!.length);
      for (const w of live)
        for (const h of where.genes) {
          const v = halves[geneAt(about, w, h)];
          data[to++] = f.kind === "U16" ? v : worth[v];
        }
    } else {
      const from = "carried" in where ? carried : f.kind === "U32" ? cells : cellsF,
        [own, many] = "carried" in where ? [where.carried, about.state] : [where.cell, 8];
      for (const w of live) for (const k of own) data[to++] = from[w * many + k];
    }
  }
  return out;
}
/** The genes of some of the first cells, as a card has had them. `state`: the one from which the world has gone on, `from`: which of its first cells. */
function firstGenes({ form }: Compiled, state: State, seed: number, from: number[]): Record<string, List> {
  const out: Record<string, List> = {},
    births = hasBirths(state);
  for (const f of form.filter(isInherited)) {
    const all = state.lists[births ? ofFirst(f.name) : f.name]?.data ?? usual(f, state, seed),
      shape = [from.length, ...(f.shape.slice(1) as number[])],
      row = size(shape.slice(1)),
      data = empty(f.kind, size(shape));
    let to = 0;
    for (const i of from)
      for (let k = i * row; k < (i + 1) * row; k++) {
        const v = packed(f, all[k]);
        data[to++] = f.kind === "U16" ? v : wide(v);
      }
    out[ofFirst(f.name)] = { kind: f.kind, shape, data };
  }
  return out;
}
/** A checksum (SHA-256, 64 digits) that depends on every bit of a state, and on nothing else; also for a file with a state in it. Or one of laws: remarks, authors and needless spaces don't count, so two texts that say the same to a world have the same one. */
export async function checksum(of: State | Uint8Array<ArrayBuffer> | string): Promise<string> {
  const bytes =
      typeof of === "string"
        ? new TextEncoder().encode(JSON.stringify([LAWS, bare(of)]))
        : of instanceof Uint8Array
          ? plain(of)
          : write(of),
    sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...sum].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Its first 16 digits. That is short enough to be written down, and long enough that two states never have the same one by accident. (Whoever wants to make two that have can, with much work.) */
export const mark = async (of: State | Uint8Array<ArrayBuffer> | string): Promise<string> => (await checksum(of)).slice(0, 16);
