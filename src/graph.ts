// What a rule works out, as a graph. The rule of a world is gone through once, with stand-ins instead of numbers. What comes out is the calculation itself, and wgsl.ts turns that into programs for graphics cards.
//
// A Num is a number that is only known while the world runs, or a row of them (`shape`: how many). `kind`: "f" a number, "i" a whole number of which one can use single bits, "b" true or false, "c" a cell. `op` and `args` say how it comes about,
// `data` what else belongs to it. The same calculation is always the same Num, so nothing is worked out twice, and two Nums can be compared with ===.

import * as math from "./math.ts";

/** "f": a number, "i": a whole number of which one can use single bits, "b": true or false, "c": a cell. While the world runs that is its place in memory plus one, and 0 is nobody. */
export type NumKind = "f" | "i" | "b" | "c";
/** Whatever can stand for a number. */
export type Value = Num | number | boolean | number[];
type Two = Value | XY;

let made = new Map<string, Num>(),
  own: Num[] = [], // all of them, by their numbers
  things = new WeakMap<object, number>(),
  count = 0;
export class TooMuch extends Error {}
/** So much work it may take to compile the laws of a world, in steps of which a processor does a hundred millions in a second or so. (Those that there are need 5 millions at most.) One can't just stop after a second: on some servers clocks stand still while a program works. */
export const EFFORT = 100_000_000;
let spent = 0,
  enough = Infinity;
/** Counts work. Whatever could take long calls this, for all that is done for one world counts together. */
export function pay(work: number): void {
  if ((spent += work) > enough) throw new TooMuch(`${enough} steps of work are the most for one world.`);
}
/** How much work there was since the last world was begun. */
export const paid = (): number => spent;
/** Forgets everything. To be called before each world. `effort`: so much work it may take. */
export function afresh(effort: number) {
  made = new Map();
  own = [];
  spent = 0;
  enough = effort;
}
/** The world is done: nobody counts any more what is done with it. */
export function finished(): void {
  enough = Infinity;
}
/** Under which number a Num goes into others. Some constants are older than all worlds, and there can be something else with their number in this one. So whether 0 is always the same Num depends on what is worked out first in a world, and with that depends which calculations are found to be the same, and how some of them are rounded. That isn't beautiful, but there are worlds that are what they are because of it: whoever changes this, or makes other constants that are older than all worlds, changes them. (pairs.ts makes two, 1 and 0, in this order.) */
const numberOf = (n: Num): number | string => {
  const now = own[n.id];
  return now === n || (now?.constant && n.constant && now.data === n.data && now.kind === n.kind) ? n.id : `old ${n.id}`;
};

export class Num {
  op: string;
  args: Num[];
  shape: number;
  kind: NumKind;
  // What it is depends on op: the value of a constant, a row of numbers, the water that is looked at ...
  data: any;
  id: number;
  /** So many calculations build on one another in it. */
  depth: number;
  constructor(op: string, args: Num[], shape: number, kind: NumKind, data: any, id: number) {
    this.op = op;
    this.args = args;
    this.shape = shape;
    this.kind = kind;
    this.data = data;
    this.id = id;
    this.depth = data instanceof Num ? data.depth + 1 : 1;
    for (const a of args) this.depth = Math.max(this.depth, a.depth + 1);
  }
  get constant(): boolean {
    return this.op === "const";
  }
}
/** So many calculations may build on one another. Everything that goes through a graph follows each of them down to the first one, and calls itself for that; no device may run out of room there, or laws would hold on one and not on another. */
export const DEEPEST = 1000;
export class TooDeep extends Error {}
/** So many calculations can go into one world. Those that there are have some 1,500. Without an end to that a few hundred bytes could fill the memory of whoever compiles them, and keep a computer busy for hours. */
const MOST = 50_000;
const keyOf = (d: any): string =>
  d === null || typeof d !== "object"
    ? typeof d + String(d)
    : Array.isArray(d)
      ? `[${d.map(keyOf)}]`
      : `#${things.get(d) ?? (things.set(d, ++count), count)}`;
/** The Num with these properties. If no shape is given, it is that of the arguments. */
export function node(op: string, args: Num[] = [], shape: number | null = null, kind: NumKind = "f", data: any = null): Num {
  pay(30);
  let key = `${op} ${kind} ${shape} ${keyOf(data)}`;
  for (const a of args) key += ` ${own[a.id] === a ? a.id : numberOf(a)}`;
  const old = made.get(key);
  if (old) return old;
  if (shape === null) {
    const wide = new Set(args.map((a) => a.shape).filter((s) => s !== 1));
    if (wide.size > 1) throw new Error(`These rows have different lengths: ${[...wide].sort((a, b) => a - b).join(" and ")}`);
    shape = wide.size ? [...wide][0] : 1;
  }
  pay(500);
  const n = new Num(op, args, shape, kind, data, own.length);
  own.push(n);
  if (own.length > MOST) throw new TooMuch(`${MOST} calculations can go into one world.`);
  if (n.depth > DEEPEST) throw new TooDeep(`${DEEPEST} calculations can build on one another.`);
  made.set(key, n);
  return n;
}

/** Everything that these numbers depend on, and they themselves: each once, and only after what it needs. What is `known` already is left out, with all that only it needs. `needs`: what one of them needs, if not all that goes into it. */
export function need(
  ends: Num[],
  known: { has(n: Num): boolean } = new Set<Num>(),
  needs = (n: Num): readonly Num[] => n.args,
): Num[] {
  const seen = new Set<Num>(),
    out: Num[] = [];
  const visit = (n: Num) => {
    if (seen.has(n) || known.has(n)) return;
    seen.add(n);
    for (const a of needs(n)) visit(a);
    out.push(n);
  };
  for (const n of ends) visit(n);
  pay(10 * seen.size);
  return out;
}

/** A function of a Num that remembers what it has said. */
export function remembering<T>(f: (n: Num) => T): (n: Num) => T {
  const known = new WeakMap<Num, { v: T }>();
  return (n) => {
    const old = known.get(n);
    if (old) return old.v;
    const v = f(n);
    known.set(n, { v });
    return v;
  };
}
/** The same for something that depends on the same thing about everything that a number is made of. That is found out from below, so it needs little room, however deep a graph is. */
export function fromBelow<T>(f: (n: Num) => T): (n: Num) => T {
  const known = new WeakMap<Num, { v: T }>();
  return (n) => {
    const old = known.get(n);
    if (old) return old.v;
    for (const x of n.args.every((a) => known.has(a)) ? [n] : need([n], known)) known.set(x, { v: f(x) });
    return known.get(n)!.v;
  };
}
/** Whatever it is as a Num: numbers, true and false, arrays of numbers. */
export function num(v: Value): Num {
  if (v instanceof Num) return v;
  if (typeof v === "boolean") return node("const", [], null, "b", v);
  if (typeof v === "number") return node("const", [], null, "f", v);
  if (Array.isArray(v)) return node("table", [], v.length, "f", v.map(Number));
  throw new Error(`${v} is not a number.`);
}
/** A whole number: what is behind the point is cut off. */
export function whole(v: Value): Num {
  v = num(v);
  return v.kind === "i"
    ? v
    : v.constant
      ? node("const", [], null, "i", Math.trunc(Number(v.data)))
      : node("whole", [v], null, "i");
}
export function real(v: Value): Num {
  v = num(v);
  return v.kind !== "i" ? v : v.constant ? num(Number(v.data)) : node("real", [v]);
}

/** How many bits of a whole number are set. */
export const ones = (v: Value): Num => node("ones", [whole(v)], null, "i");

const FOLD: Record<string, (...x: any[]) => number | boolean> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => (b ? a / b : a ? Math.sign(a) * 1e30 : 0),
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  exp: math.exp,
  exp2: math.exp2,
  sqrt: (a) => Math.sqrt(Math.max(a, 0)),
  log: (a) => math.log(Math.max(a, 1e-30)),
  cos: math.cos,
  sin: math.sin,
  tanh: math.tanh,
  sigmoid: math.sigmoid,
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b,
  "==": (a, b) => a === b,
  "!=": (a, b) => a !== b,
  "&": (a, b) => a && b,
  "|": (a, b) => a || b,
  "!": (a) => !a,
};
const COMPARE = ["<", "<=", ">", ">=", "==", "!="],
  WHOLE = ["+", "-", "*", "&", "|", "^", "<<", ">>", "!", "min", "max", ...COMPARE];
/** The kind of what comes out of an operation on numbers. */
const kindOf = (op: string): NumKind =>
  COMPARE.includes(op) || op === "&" || op === "|" || op === "!" ? "b" : ["^", "<<", ">>"].includes(op) ? "i" : "f";
/** One calculation: + - * / min max abs exp exp2 sqrt log cos sin tanh sigmoid floor atan2, comparisons, and & | ! for true and false or for bits. What is known already is worked out at once. */
export function calc(op: string, ...args: Value[]): Num {
  let a = args.map(num);
  if (a.some((x) => x.kind === "i")) {
    // whole numbers stay whole among themselves and with constants
    if (
      WHOLE.includes(op) &&
      a.every((x) => x.kind === "i" || (x.constant && x.kind === "f" && x.data === Math.trunc(x.data) && x.data >= 0))
    )
      return node(op, a.map(whole), null, COMPARE.includes(op) ? "b" : "i");
    a = a.map(real);
  }
  if (FOLD[op] && a.every((x) => x.constant)) return num(FOLD[op](...a.map((x) => x.data)));
  const is = (x: Num, v: number) => x.constant && Number(x.data) === v;
  if (op === "*" && (is(a[0], 0) || is(a[1], 0))) {
    const many = Math.max(...a.map((x) => x.shape));
    return num(many > 1 ? Array(many).fill(0) : 0);
  }
  if ((op === "*" && is(a[0], 1)) || (op === "+" && is(a[0], 0))) return a[1];
  if (((op === "*" || op === "/") && is(a[1], 1)) || ((op === "+" || op === "-") && is(a[1], 0))) return a[0];
  return node(op, a, null, kindOf(op));
}

/** Two numbers that belong together, or two rows of them: a direction, a speed, a distance. */
export class XY {
  x: Num;
  y: Num;
  constructor(x: Value, y: Value) {
    this.x = num(x);
    this.y = num(y);
  }
}
/** The same operation for x and y. */
const both = (op: string, a: Two, b?: Two): XY => {
  const p = a instanceof XY ? a : new XY(a, a),
    q = b === undefined ? undefined : b instanceof XY ? b : new XY(b, b);
  return q ? new XY(calc(op, p.x, q.x), calc(op, p.y, q.y)) : new XY(calc(op, p.x), calc(op, p.y));
};
/** An operation on numbers or on pairs of them. */
export function does(op: string, a: Value, b?: Value): Num;
export function does(op: string, a: XY, b?: Two): XY;
export function does(op: string, a: Two, b: XY): XY;
export function does(op: string, a: Two, b?: Two): Num | XY;
export function does(op: string, a: Two, b?: Two): Num | XY {
  return a instanceof XY || b instanceof XY ? both(op, a, b) : b === undefined ? calc(op, a) : calc(op, a, b);
}
interface Does {
  (a: Value, b: Value): Num;
  (a: XY, b: Two): XY;
  (a: Two, b: XY): XY;
  (a: Two, b: Two): Num | XY;
}
const doing = (op: string): Does => ((a: Two, b: Two) => does(op, a, b)) as Does;
export const add = doing("+"),
  sub = doing("-"),
  mul = doing("*"),
  div = doing("/"),
  min = doing("min"),
  max = doing("max");
export const clamp = (v: Value, low: Value, high: Value): Num => min(max(v, low), high);
export function mix(a: Value, b: Value, t: Value): Num;
export function mix(a: Two, b: Two, t: Value): Num | XY;
export function mix(a: Two, b: Two, t: Value): Num | XY {
  return add(a, mul(sub(b, a), t));
}
/** a wherever `yes` holds, b elsewhere. */
export function where(yes: Value, a: Value, b: Value): Num;
export function where(yes: Value, a: Two, b: Two): Num | XY;
export function where(yes: Value, a: Two, b: Two): Num | XY {
  if (a instanceof XY || b instanceof XY) {
    const [p, q] = [a, b].map((v) => (v instanceof XY ? v : new XY(v, v)));
    return new XY(where(yes, p.x, q.x), where(yes, p.y, q.y));
  }
  const c = num(yes);
  let [x, y] = [num(a), num(b)];
  if (x.kind === "i" || y.kind === "i")
    [x, y] = [x, y].every((v) => v.kind === "i" || v.constant) ? [whole(x), whole(y)] : [real(x), real(y)];
  if (c.constant) return c.data ? x : y;
  return x === y ? x : node("where", [c, x, y], null, x.kind);
}
export const dot = (a: XY, b: XY): Num => add(mul(a.x, b.x), mul(a.y, b.y)),
  length = (v: XY): Num => calc("sqrt", dot(v, v));
/** The direction of v, or nothing if it is shorter than `least`. */
export const unit = (v: XY, least = 1e-6): XY => {
  const n = length(v);
  return where(calc(">", n, least), div(v, max(n, least)), 0) as XY;
};

// --- single other cells

/** No cell. */
export const nobody = (): Num => node("const", [], null, "c", 0);
/** Is there somebody? */
export const isThere = (who: Num): Num => (who.constant ? num(who.data !== 0) : calc("!=", who, nobody()));
/** What lies in memory as it is, and doesn't change before all have said what they want. */
export const isStored = (v: Num): boolean => ["cell", "held", "gene"].includes(v.op);
/** What another cell says about itself: v, worked out by that one from what there is at the beginning of a step. 0 if there is nobody. Of a row of cells it is what each of them says. */
export function seen(who: Num, v: Num): Num {
  if (v.constant || v.op === "table")
    return where(isThere(who), v, v.kind === "b" ? false : v.kind === "i" ? whole(0) : v.kind === "c" ? nobody() : 0);
  const shape = Math.max(who.shape, v.shape);
  // What only makes another kind of number out of something that is stored, everybody can do by himself
  const [a, b] = v.args;
  if (["real", "whole", "floor"].includes(v.op) && isStored(a)) return node(v.op, [seen(who, a)], shape, v.kind, v.data);
  if (v.op === ">" && isStored(a) && b.constant) return calc(">", seen(who, a), b);
  return node("seen", [who], shape, v.kind, v);
}
/** The way to another cell, in squares: from where one is now to where the other one was at the beginning of the step. */
export function wayTo(who: Num): XY {
  const along = (axis: "x" | "y") =>
    where(
      isThere(who),
      node("around", [sub(seen(who, node("cell", [], 1, "f", `place.${axis}`)), node("stand", [], 1, "f", axis))]),
      0,
    );
  return new XY(along("x"), along("y"));
}

/** The x or y of a square that lies so far from the own one, in a world with so many squares along each side. Beyond the edge the world goes on at its other side, and so do they. */
export function spotAt(own: Num, off: Num, side: number): Num {
  if (off.constant && off.data === 0) return own;
  const there = add(own, off),
    left = where(calc("<", there, -side / 2), add(there, side), there);
  if (!off.constant) return where(calc(">", there, side / 2), sub(there, side), left);
  return Number(off.data) < 0 ? left : where(calc(">", there, side / 2), sub(there, side), there);
}

// --- sums over the squares around

/** The squares that a sum goes through: how far each is to the right, and how far down. */
export interface Squares {
  x: number[];
  y: number[];
}
const known_ = new Map<number, Squares>();
/** Those whose middles are no farther away than this. They come in lines, each from left to right, from the top to the bottom: in this order everything is added up, because sums of rounded numbers depend on that. */
export function squaresWithin(far: number): Squares {
  const some = Array.from({ length: 2 * Math.floor(far) + 1 }, (_, k) => k - Math.floor(far)),
    all = some.flatMap((y) => some.filter((x) => x * x + y * y <= far * far).map((x) => [x, y])),
    squares = known_.get(all.length) ?? { x: all.map(([x]) => x), y: all.map(([, y]) => y) };
  known_.set(all.length, squares);
  return squares;
}
/** The way to the square whose turn it is. */
export const wayThere = (squares: Squares): XY => {
  const [x, y] = ["x", "y"].map((axis) => node("way", [], 1, "f", [squares, axis]));
  return new XY(x, y);
};
/** v, added up over all these squares. */
export const overSquares = (squares: Squares, v: Num): Num => node("squares", [v], v.shape, "f", squares);
/** What a number is for each square of a sum, if it depends on nothing but the way there; otherwise null. */
export const bySquare: (n: Num) => (number | boolean)[] | null = fromBelow((n) => {
  if (n.op === "way") return n.data[0][n.data[1]];
  if (n.shape > 1 || n.kind === "i" || n.kind === "c") return null;
  const f = n.op === "where" ? (yes: boolean, a: number, b: number) => (yes ? a : b) : FOLD[n.op],
    of = n.args.map((a) => (a.constant ? a.data : bySquare(a))),
    many = of.find(Array.isArray)?.length;
  if (!f || !many || of.includes(null)) return null;
  return Array.from({ length: many }, (_, s) => f(...(of.map((v) => (Array.isArray(v) ? v[s] : v)) as [any, any, any])));
});
/** v, as the square works it out that lies so far away. Whatever others need each square works out only once, before anything changes, and writes it down for them. */
export const told = (off: XY, v: Num): Num =>
  v.constant || v.op === "table" ? v : node("told", [off.x, off.y], v.shape, v.kind, v);
/** Whether it is another one for each square of the sum around it. */
export const isBySquare: (n: Num) => boolean = fromBelow(
  (n) => n.op === "way" || (n.op !== "squares" && n.args.some(isBySquare)),
);

/** The numbers 0, 1, 2 ... n - 1, as a row. */
export const each = (n: number): Num => node("index", [], n);
/** Several numbers as a row. */
export const listed = (all: Num[]): Num =>
  all.every((x) => x.constant)
    ? num(all.map((x) => Number(x.data)))
    : all.slice(0, -1).reduceRight((rest, x, k) => where(calc("==", each(all.length), k), x, rest), all.at(-1)!);
/** The number k of a row. */
export const pick = (row: Num, k: number): Num =>
  row.op === "table" ? num(row.data[k]) : row.op === "index" ? num(k) : node("pick", [row], 1, row.kind, k);
/** Where the number k of a row stands: a row that has been put together out of single things, [a, b, c], or of which single places have been set, needn't be worked out for that. Only whoever writes programs asks that. In the graph it stays a number of a row: otherwise other calculations would be found to be the same, constants would be worked out before, and what comes out would be rounded differently. */
export function standing(row: Num, k: number): Num {
  while (row.op === "where" && row.shape > 1) {
    const [{ op, args }, yes, no] = row.args;
    if (op !== "==" || args[0].op !== "index" || !args[1].constant) break;
    row = Math.fround(Number(args[1].data)) === k ? yes : no;
  }
  return row;
}
/** All numbers of a row together. (Words count as numbers here, as in all that follow.) */
export function sum(row: Value): Num;
export function sum(row: Two): Num | XY;
export function sum(row: Two): Num | XY {
  return row instanceof XY ? new XY(sum(row.x), sum(row.y)) : node("sum", [real(row)], 1);
}
/** The largest number of a row. */
export const most = (row: Value): Num => node("most", [real(row)], 1);
/** The place of the largest number in a row, or `otherwise` if none of them is more than nothing. */
export const best = (row: Value, otherwise: Value): Num => node("which", [real(row), whole(otherwise)], 1, "i");
/** The same row `by` places further (1: each gets the number of the one before it; -1: of the one after it), with `edge` where there is none. */
export const shifted = (row: Value, by: number, edge: Value = 0): Num => {
  const all = num(row);
  return node("shift", [all, all.kind === "i" ? whole(edge) : num(edge)], all.shape, all.kind === "i" ? "i" : "f", -by);
};
/** Shares that are the larger the larger a number is, and 1 together. */
export function softmax(row: Value): Num {
  const each = real(row),
    e = calc("exp", sub(each, most(each)));
  return div(e, max(sum(e), 1e-30));
}
// --- what a world is made of. wgsl.ts says at its top how these are put together.
const row = (v: number | number[], n: number): number[] => (Array.isArray(v) ? v.map(Number) : Array(n).fill(Number(v)));
/** Amounts that every square has: `n` of them. `fade` of each is gone after a step, `spread` goes over to the squares around, `rounds` times a step. `light(there, x, y)`: how much there is after what comes from outside, given what is there
 *  and how far the square is from the middle of the world. `kept`: which of them are never made nor lost: what is given of these is rounded by chance. */
export class Water {
  name: string;
  n: number;
  fade: number[];
  spread: number[];
  rounds: number;
  light: ((there: Num, x?: Num, y?: Num) => Num) | null;
  kept: number[];
  constructor(o: { name: string; n?: number; fade?: number | number[]; spread?: number | number[]; kept?: number[] }) {
    this.name = o.name;
    this.n = o.n ?? 1;
    this.fade = row(o.fade ?? 0, this.n);
    this.spread = row(o.spread ?? 0, this.n);
    this.rounds = 1;
    this.light = null;
    this.kept = [...(o.kept ?? [])];
  }
}
/** Very many possible amounts: each is a word of 16 bits, and on a square there is room for `places` different ones. */
export class Soup {
  name: string;
  places: number;
  fade: number;
  stir: number;
  constructor(o: { name: string; places?: number; fade?: number; stir?: number }) {
    this.name = o.name;
    this.places = o.places ?? 15;
    this.fade = o.fade ?? 0;
    this.stir = o.stir ?? 0.5;
  }
}
/** An angle, as it can be stored as a gene, goes from 0 to this: a gene has 11 bits, and whatever lies closer to 1 than that is a full turn, 0. */
export const TURNED = 1 - 2 ** -11;
/** Something inherited: a number, or `n` of them. `kind`: "number" changes by a little now and then when it is copied (by `size`, if not like the others, between `low` and `high`), "angle" (0 to 1, and 1 is 0 again) drifts, "count" goes up or down by one, "bits" only
 *  changes one bit. `of`: there is one for each substance, so substances can trade places in it. `rate`: how often it changes when it is copied, if not like the others. `jump`: how often an angle is drawn anew.
 *  `row`: in a table, how many numbers each of its rows has; they lie one behind the other. `rowsOf`: there is a row for each substance. */
export class Gene {
  name: string;
  n: number;
  row: number;
  kind: "number" | "angle" | "count" | "bits";
  low: number;
  high: number;
  of: boolean;
  rowsOf: boolean;
  size: number | null;
  rate: number | null;
  jump: number | null;
  constructor(o: Partial<Omit<Gene, "name">> & { name: string }) {
    this.name = o.name;
    this.n = o.n ?? 1;
    this.row = o.row ?? this.n;
    this.kind = o.kind ?? "number";
    this.low = o.low ?? -8;
    this.high = o.high ?? 8;
    this.of = o.of ?? false;
    this.rowsOf = o.rowsOf ?? false;
    this.size = o.size ?? null;
    this.rate = o.rate ?? null;
    this.jump = o.jump ?? null;
  }
}
/** What a cell has at a time: a number, or `n` of them. */
export class Carried {
  name: string;
  n: number;
  /** Is it an amount, or true or false, or another cell? Otherwise a number. */
  amount = false;
  truth = false;
  cell = false;
  constructor(o: { name: string; n?: number }) {
    this.name = o.name;
    this.n = o.n ?? 1;
  }
}
/** A small net with memory. `senses`: how many inputs, `units`: how many units at most, `says`: { output: how many numbers it has }. `size`: a gene that says how many units a cell has, `held`: a gene for each sense, only senses with 0 or more there
 *  reach the net. */
export class Net {
  name: string;
  senses: number;
  units: number;
  says: Record<string, number>;
  size: Gene | null;
  held: Gene | null;
  constructor(o: {
    name: string;
    senses: number;
    units: number;
    says: Record<string, number>;
    size?: Gene | null;
    held?: Gene | null;
  }) {
    this.name = o.name;
    this.senses = o.senses;
    this.units = o.units;
    this.says = { ...o.says };
    this.size = o.size ?? null;
    this.held = o.held ?? null;
  }
}
/** What a rule does with the world around: `takes` (Nums "caught"), `gives` [water, how much, XY or null], `totals` [how much, XY or null], `wants` [which amount, of which cell, how much], `nets` (Nums "net"), `dies` (a Num), `scoops` (Nums "scoop"), `pours` [soup, word, how much]. */
export class Rule {
  takes: Num[] = [];
  gives: [to: Water, much: Num, at: XY | null][] = [];
  totals: [much: Num, at: XY | null][] = [];
  wants: [what: number, who: Num, much: Num][] = [];
  /** How many different amounts of a cell others want who know it. */
  singles = 0;
  nets: Num[] = [];
  dies: Num = num(false);
  scoops: Num[] = [];
  pours: [soup: Soup, word: Num, much: Num][] = [];
}
