// What cells on the same square do to each other. A cell never sees another one, only sums over all of them. So an amount that depends on both ("a quarter of their energy, if my teeth fit their skin") has to be taken apart into products of
// something that only I know and something that only they know: these can be added up over all cells of a square, and nobody has to look at anybody.
import { calc, need, node, num, sub, TURNED, where } from "./graph.ts";
import type { Num } from "./graph.ts";
import * as math from "./math.ts";

/** The lowest and the highest that something can be. */
export type Bounds = [number, number];
/** Something of mine times something of theirs. */
export type Pair = [mine: Num, theirs: Num];

/** What is known about numbers already. In a graph many numbers are used more than once, and whoever forgets what has been worked out takes twice as long with each of them: forty lines would be enough to never come to an end. */
const plainly = new WeakMap<Num, Bounds>();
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
/** Between which numbers this surely lies: [lowest, highest]. `seen`: what is known about some of them; if nobody says, only what holds always. */
export function bounds(n: Num, seen: { get(n: Num): Bounds | undefined; set(n: Num, b: Bounds): unknown } = plainly): Bounds {
  const old = seen.get(n);
  if (old) return old;
  for (const x of n.args.every((a) => seen.get(a)) ? [n] : need([n], { has: (x) => !!seen.get(x) }))
    seen.set(x, boundsOf(x, seen));
  return seen.get(n)!;
}
function boundsOf(n: Num, seen: NonNullable<Parameters<typeof bounds>[1]>): Bounds {
  const all: Bounds = [-Infinity, Infinity],
    some: Bounds = [0, Infinity],
    g = (k: number) => bounds(n.args[k], seen),
    each = (k: number, f: (v: number) => number): Bounds => {
      const [a, b] = g(k);
      return [f(a), f(b)];
    },
    mult = (a: number, b: number) => (a === 0 || b === 0 ? 0 : a * b);
  const of = (): Bounds => {
    switch (n.op) {
      case "const":
        return [Number(n.data), Number(n.data)];
      case "table":
        return [Math.min(...n.data), Math.max(...n.data)];
      case "index":
        return [0, n.shape - 1];
      case "+": {
        const [a, b] = [g(0), g(1)];
        return [a[0] + b[0], a[1] + b[1]];
      }
      case "-": {
        const [a, b] = [g(0), g(1)];
        return [a[0] - b[1], a[1] - b[0]];
      }
      case "*": {
        if (n.args[0] === n.args[1]) {
          const [a, b] = g(0),
            m = Math.max(a * a, b * b);
          return [0, m];
        }
        const [a, b] = [g(0), g(1)],
          all4 = [mult(a[0], b[0]), mult(a[0], b[1]), mult(a[1], b[0]), mult(a[1], b[1])];
        return [Math.min(...all4), Math.max(...all4)];
      }
      case "/": {
        const [a, b] = [g(0), g(1)];
        if (b[0] > 0) {
          const q = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]].map((v) => (Number.isNaN(v) ? 0 : v));
          return [Math.min(...q), Math.max(...q)];
        }
        return a[0] >= 0 && b[0] >= 0 ? some : all;
      }
      case "min": {
        const [a, b] = [g(0), g(1)];
        return [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
      }
      case "max": {
        const [a, b] = [g(0), g(1)];
        return [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      }
      case "where": {
        const [a, b] = [g(1), g(2)];
        return [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
      }
      case "abs": {
        const [a, b] = g(0);
        return a >= 0 ? [a, b] : b <= 0 ? [-b, -a] : [0, Math.max(-a, b)];
      }
      case "exp":
        return each(0, math.exp);
      case "exp2":
        return each(0, math.exp2);
      case "sigmoid":
        return each(0, math.sigmoid);
      case "tanh":
        return each(0, math.tanh);
      case "sqrt":
        return each(0, (v) => Math.sqrt(Math.max(v, 0)));
      case "log":
        return each(0, (v) => math.log(Math.max(v, 1e-30)));
      case "cos":
      case "sin":
        return [-1, 1];
      case "floor":
        return each(0, Math.floor);
      case "real":
      case "whole":
      case "theirs":
      case "pick":
      case "choose":
      case "most":
        return g(0);
      case "sum": {
        const [a, b] = g(0),
          k = n.args[0].shape;
        return [mult(a, k), mult(b, k)];
      }
      case "shift": {
        const [a, b] = [g(0), g(1)];
        return [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
      }
      case "which": {
        const [a, b] = g(1); // that is what comes out if none is above 0
        return [Math.min(a, 0), Math.max(b, n.args[0].shape - 1)];
      }
      case "ones":
      case "lowest":
        return [0, 32];
      case "spot":
        return [-2048, 2048]; // how far a place can be from the middle
      case "luck":
        return [0, 1 - 2 ** -24]; // so floor(4 * random()) is 3 at most
      case "rate":
        return [0, 1];
      case "gene":
        return n.data.kind === "bits" ? [0, 65535] : n.data.kind === "angle" ? [0, TURNED] : [n.data.low, n.data.high];
      case "cell":
        return n.data === "energy" || n.data === "age" ? some : all;
      case "held":
        return n.data[1].amount ? some : n.data[1].truth ? [0, 1] : all;
      case "square":
      case "look":
      case "much":
      case "strange":
      case "caught":
      case "scoop":
      case "here":
      case "tick":
        return some;
      case "wanted":
        return some;
      case "total":
        return all;
      case "seen": {
        const [a, b] = bounds(n.data);
        return [Math.min(a, 0), Math.max(b, 0)]; // (0, if there is nobody)
      }
      case "around":
        return [-2048, 2048];
      default:
        return n.kind === "b" ? [0, 1] : n.kind === "i" ? some : all;
    }
  };
  return of();
}
/** So many things that lie at places can be tried out together: more would take too long. */
export const TRIED = 6;
/** The most that this can be, however much lies at places: Infinity if nothing limits it, null if it depends on too many things to find out. It is tried out with everything between nothing and very much, in pieces, and in each piece the bounds are certain. */
export function highest(n: Num): number | null {
  const plain = bounds(n)[1];
  if (plain < 1e29) return plain;
  const free = new Set<Num>();
  rebuilt(n, (x) => {
    if (["here", "square", "look", "much", "strange", "tick"].includes(x.op)) free.add(x);
    return null;
  });
  if (free.size > TRIED) return null;
  const vars = [...free],
    many = Math.max(Math.floor(4000 ** (1 / Math.max(vars.length, 1))), 6),
    LOW = 1e-5,
    FAR = 1e5,
    END = 1e7, // more than that never lies on a square
    cuts = [0, ...Array.from({ length: many }, (_, k) => math.exp(math.log(LOW) + (math.log(END / LOW) * k) / (many - 1)))];
  let most = -Infinity,
    near = -Infinity; // the most of all, and the most as long as there is less than FAR of everything
  const go = (k: number, seen: [Num, Bounds][], far: boolean) => {
    if (k === vars.length) {
      const v = bounds(n, new Map(seen))[1];
      most = Math.max(most, v);
      if (!far) near = Math.max(near, v);
      return;
    }
    for (let i = 0; i + 1 < cuts.length; i++) go(k + 1, [...seen, [vars[k], [cuts[i], cuts[i + 1]]]], far || cuts[i + 1] > FAR);
  };
  go(0, [], false);
  return most < 1e29 && most <= 1.5 * near + 1e-9 ? most : Infinity; // if it goes on growing with what lies there, nothing limits it
}
/** Is this surely a whole number? */
const isWhole: (n: Num) => boolean = fromBelow((n) => {
  if (
    n.kind === "i" ||
    n.op === "floor" ||
    n.op === "index" ||
    n.op === "which" ||
    (n.op === "const" && Number.isInteger(Number(n.data)))
  )
    return true;
  return ["+", "-", "*", "min", "max"].includes(n.op)
    ? n.args.every(isWhole)
    : n.op === "where"
      ? isWhole(n.args[1]) && isWhole(n.args[2])
      : n.op === "seen"
        ? isWhole(n.data)
        : ["real", "theirs", "whole"].includes(n.op) && isWhole(n.args[0]);
});

/** What this depends on: 1 on me, 2 on the others, 3 on both, 0 on neither. */
export const depends: (n: Num) => number = fromBelow((n) => {
  if (n.op === "theirs") return 2;
  if (n.constant || n.op === "table") return 0;
  if (!n.args.length) return 1;
  return n.args.reduce((s, a) => s | depends(a), ["caught", "scoop", "total", "look", "square", "said"].includes(n.op) ? 1 : 0);
});
/** The same calculation as the others see it: for themselves it is about them. */
const open = (n: Num) => rebuilt(n, (x) => (x.op === "theirs" ? x.args[0] : null));
/** The same graph with some nodes replaced. `swap(node)`: what to put there, or null. */
export function rebuilt(n: Num, swap: (n: Num) => Num | null, done = new Map<Num, Num>()): Num {
  // One after the other instead of calling itself, because graphs can be deep
  const left = [n],
    open = new Set<Num>(); // their arguments come first
  for (let x = left.at(-1); x; x = left.at(-1)) {
    if (done.has(x)) {
      left.pop();
      continue;
    }
    if (open.has(x)) {
      const { args } = x,
        now = args.map((a) => done.get(a)!);
      done.set(x, now.every((a, k) => a === args[k]) ? x : again(x, now));
      continue;
    }
    const out = swap(x);
    if (out) done.set(x, out);
    else {
      open.add(x);
      for (let k = x.args.length - 1; k >= 0; k--) left.push(x.args[k]);
    }
  }
  return done.get(n)!;
}
/** The same operation on other arguments. */
function again(n: Num, args: Num[]): Num {
  if (n.op === "where") return where(args[0], args[1], args[2]);
  const same = args.every((a, k) => a.shape === n.args[k].shape),
    folds =
      [
        "+",
        "-",
        "*",
        "/",
        "min",
        "max",
        "abs",
        "exp",
        "exp2",
        "sqrt",
        "log",
        "cos",
        "sin",
        "tanh",
        "sigmoid",
        "floor",
        "<",
        "<=",
        ">",
        ">=",
        "==",
        "!=",
        "&",
        "|",
        "!",
      ].includes(n.op) && n.kind !== "i";
  if (folds) return calc(n.op, ...args);
  return node(n.op, args, same ? n.shape : ["sum", "most", "which"].includes(n.op) ? 1 : null, n.kind, n.data);
}
/** What is worked out for each place of a row alike. */
export const ALIKE = [
  ...["+", "-", "*", "/", "min", "max", "abs", "exp", "exp2", "sqrt", "log", "cos", "sin", "atan2", "tanh", "sigmoid", "floor"],
  ...["<", "<=", ">", ">=", "==", "!=", "&", "|", "!", "^", "<<", ">>", "ones", "lowest", "highest", "bit"],
  ...["where", "real", "whole", "theirs"],
];
/** One number of a row, worked out by itself as far as that goes. */
export function picked(row: Num, k: number, done = new Map<Num, Num>()): Num {
  const of = (x: Num) => (x.shape === 1 ? x : done.get(x)!),
    one = (row: Num): Num => {
      if (row.op === "table") return num(row.data[k]);
      if (row.op === "index") return num(k);
      if (ALIKE.includes(row.op)) return again(row, row.args.map(of));
      if (row.op !== "choose") return node("pick", [row], 1, row.kind, k);
      const [from, at] = [row.args[0], of(row.args[1])];
      return at.constant ? picked(from, Number(at.data)) : node("choose", [from, at], 1, row.kind);
    };
  const rows = need([row], { has: (x) => x.shape === 1 || done.has(x) }, (x) =>
    ALIKE.includes(x.op) ? x.args : x.op === "choose" ? [x.args[1]] : [],
  );
  for (const x of rows) done.set(x, one(x));
  return of(row);
}
const ONE = num(1),
  ZERO = num(0);
/** Splits a sum into a part of mine and a part of theirs, or says null. */
const linear: (n: Num) => Pair | null = remembering((n) => {
  const d = depends(n);
  if (!(d & 2)) return [n, ZERO];
  if (!(d & 1)) return [ZERO, open(n)];
  const [a, b] = n.args;
  if (n.op === "+" || n.op === "-") {
    const p = linear(a),
      q = linear(b);
    return p && q && [calc(n.op, p[0], q[0]), calc(n.op, p[1], q[1])];
  }
  if (n.op === "*" && (a.constant || b.constant)) {
    const [k, v] = a.constant ? [a, b] : [b, a],
      p = linear(v);
    return p && [calc("*", k, p[0]), calc("*", k, p[1])];
  }
  if (n.op === "real" || n.op === "whole") return linear(n.args[0]);
  return null;
});
/** Why something can't be taken apart. */
class Tangled extends Error {
  constructor(why = TANGLED) {
    super(why);
  }
}
const MOST = 4096; // products: an amount that needs more of them is refused
const few = (p: Pair[]): Pair[] => {
    if (p.length > MOST) throw new Tangled();
    return p;
  },
  times = (a: Num, b: Num) => (a.id <= b.id || a.constant ? calc("*", a, b) : calc("*", b, a)),
  cross = (p: Pair[], q: Pair[]): Pair[] => {
    if (p.length * q.length > MOST) throw new Tangled();
    return p.flatMap(([x, y]) => q.map(([u, v]): Pair => [times(x, u), times(y, v)]));
  },
  minus = (p: Pair[]) => p.map(([x, y]): Pair => [calc("*", -1, x), y]);
/** A number that depends on both sides, as a sum of products: [[mine, theirs], ...]. */
const parts: (n: Num) => Pair[] = remembering((n) => few(partsOf(n)));
function partsOf(n: Num): Pair[] {
  const d = depends(n);
  if (!(d & 2)) return [[n, ONE]];
  if (!(d & 1)) return [[ONE, open(n)]];
  const [a, b] = n.args,
    both = (f: (p: Num, q: Num) => Pair[]) => {
      const h = linear(a);
      if (!h) throw new Tangled();
      return f(...h);
    };
  switch (n.op) {
    case "+":
      return [...parts(a), ...parts(b)];
    case "-":
      return [...parts(a), ...minus(parts(b))];
    case "*":
      return cross(parts(a), parts(b));
    case "real":
      return parts(a);
    case "/": {
      const e = depends(b);
      if (!(e & 2)) return parts(a).map(([p, q]): Pair => [calc("/", p, b), q]);
      if (!(e & 1)) return parts(a).map(([p, q]): Pair => [p, calc("/", q, open(b))]);
      throw new Tangled();
    }
    case "cos":
      return both((p, q) => [
        [calc("cos", p), calc("cos", q)],
        [calc("*", -1, calc("sin", p)), calc("sin", q)],
      ]);
    case "sin":
      return both((p, q) => [
        [calc("sin", p), calc("cos", q)],
        [calc("cos", p), calc("sin", q)],
      ]);
    case "exp":
    case "exp2":
      return both((p, q) => [[calc(n.op, p), calc(n.op, q)]]);
    case "where": {
      const c = truth(n.args[0]),
        no: Pair[] = [[ONE, ONE], ...c.map(([p, q]): Pair => [calc("*", -1, p), q])],
        [, yes_, no_] = n.args;
      return [...cross(c, parts(yes_)), ...(no_.constant && Number(no_.data) === 0 ? [] : cross(no, parts(no_)))];
    }
    case "sum":
      return parts(a).flatMap(([x, y]): Pair[] =>
        x.shape === 1
          ? [[x, y.shape === 1 ? calc("*", y, a.shape) : node("sum", [y], 1)]]
          : y.shape === 1
            ? [[node("sum", [x], 1), y]]
            : Array.from({ length: a.shape }, (_, k): Pair => [node("pick", [x], 1, "f", k), node("pick", [y], 1, "f", k)]),
      ); // my row times theirs: one product for each place in it
    case "max":
    case "min": {
      const [lo, hi] = bounds(a),
        [lo2, hi2] = bounds(b);
      if (n.op === "max" ? lo >= hi2 : hi <= lo2) return parts(a);
      if (n.op === "max" ? lo2 >= hi : hi2 <= lo) return parts(b);
      throw new Tangled();
    }
    default:
      throw new Tangled();
  }
}
const yes = (c: Num) => where(c, 1, 0);
/** The same for something that is true or false: 1 or 0. */
const truth: (n: Num) => Pair[] = remembering((n) => few(truthOf(n)));
function truthOf(n: Num): Pair[] {
  const d = depends(n);
  if (!(d & 2)) return [[yes(n), ONE]];
  if (!(d & 1)) return [[ONE, yes(open(n))]];
  const [a, b] = n.args;
  if (n.op === "&") return cross(truth(a), truth(b));
  if (n.op === "|") {
    const p = truth(a),
      q = truth(b);
    return [...p, ...q, ...minus(cross(p, q))];
  }
  if (n.op === "!") return [[ONE, ONE], ...minus(truth(a))];
  if (["<", "<=", ">", ">=", "==", "!="].includes(n.op)) {
    // only for whole numbers of which there are few: one product for each that is possible
    const p = linear(a),
      q = linear(b);
    if (!p || !q) throw new Tangled();
    const mine = sub(p[0], q[0]),
      theirs = sub(q[1], p[1]),
      all = (v: Num) => {
        const [lo, hi] = bounds(v);
        return isWhole(v) && hi - lo <= 16 ? Array.from({ length: hi - lo + 1 }, (_, k) => lo + k) : null;
      }; // mine ? theirs
    const t = all(theirs);
    if (t) return t.map((v): Pair => [yes(calc(n.op, mine, v)), yes(calc("==", theirs, v))]);
    const m = all(mine);
    if (m) return m.map((v): Pair => [yes(calc("==", mine, v)), yes(calc(n.op, v, theirs))]);
    if (isWhole(mine) && isWhole(theirs)) throw new Tangled(MARKS);
  }
  throw new Tangled();
}
/** Takes an amount apart that depends on me and on the others: [[mine, theirs], ...], as few as possible. `fail` hears why, if that can't be done. */
export function apart(n: Num, fail: (why: string) => never): Pair[] {
  try {
    let p = parts(n);
    for (const k of [1, 0] as const) {
      const by = new Map<Num, Num>();
      for (const x of p) {
        const key = x[k],
          other = x[k ? 0 : 1],
          old = by.get(key);
        by.set(key, old ? calc("+", old, other) : other);
      }
      p = [...by].map(([key, v]): Pair => (k ? [v, key] : [key, v]));
    }
    return p.filter(([a, b]) => !((a.constant && Number(a.data) === 0) || (b.constant && Number(b.data) === 0)));
  } catch (e) {
    if (e instanceof Tangled) return fail(e.message);
    throw e;
  }
}
const TANGLED =
  "Of all others a cell only knows sums. So an amount that depends on them can only be made of what can be added up: sums and products of mine and theirs, angles (fit(teeth, other.skin), cos of a difference), and comparisons of whole numbers of which there are few (other.class < class, with class = floor(clamp(..., 0, 7))). Only of a single one it knows everything: `met`, whom it meets in this step.";
/** How those who belong together find each other. */
export const WORDS =
  "Those with the same mark find each other by a word: with `has purse[word]` in `place`, energy -> purse[mark] puts something down that only purse[mark] -> energy finds again.";
const MARKS = `Whole numbers can only be compared with those of others if there are 17 of them at most, for example floor(clamp(mark, 0, 15)). ${WORDS} And two who meet can compare anything: if met.mark = mark.`;
