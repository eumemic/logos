// The functions and values that every world may use. `like`: how one writes it, `says`: what it is; the guide and the messages take their words from here.
import { bounds } from "./pairs.ts";
import { table } from "./parse.ts";
import {
  add,
  best,
  calc,
  clamp,
  div,
  dot,
  fromBelow,
  length,
  min,
  max,
  mix,
  most,
  mul,
  node,
  num,
  Num,
  ones,
  softmax,
  sub,
  sum,
  turned,
  unit,
  where,
  whole,
  XY,
} from "./graph.ts";

/** What a function gets, besides its arguments. */
export interface Call {
  /** Says what is wrong with them. */
  fail(text: string, hint?: string): never;
  /** What something is, in words. */
  kind(v: Num | XY): string;
  /** A new number by chance, or a row of them. */
  luck(shape: number): Num;
  /** What the argument with this number is, if it is known and no knob can change it. */
  known(k: number): number | null;
  /** Says something about the line that isn't wrong, but hardly meant. */
  note(text: string): void;
  /** Counts so much work, and stops if that is too much. */
  charge(many: number): void;
}
/** A function of the language. */
export interface Word {
  /** How many arguments it has, at least and at most. */
  args: [number, number];
  /** How one writes it, and what it is. */
  like: string;
  says: string;
  /** Without it laws.ts knows what to do. */
  f?: (v: any[], c: Call) => Num | XY;
  /** It also takes directions. */
  pairs?: boolean;
  /** It is about things that lie at places, about soups, about what others have taken, or about how many there are around. */
  lies?: boolean;
  soup?: boolean;
  loses?: boolean;
  counts?: boolean;
  /** It is about what lies at places with an angle, or about another cell. */
  turns?: boolean;
  knows?: boolean;
  /** It came later than others, so something in the laws may have the same name, and goes first. */
  later?: boolean;
}

export const TURN = 2 * Math.PI;
/** What functions of other languages are called here, or what to write instead. */
export const ELSEWHERE: Record<string, string> = table({
  normalize: "unit",
  normalized: "unit",
  norm: "length",
  magnitude: "length",
  len: "length",
  hypot: "length",
  rand: "random",
  uniform: "random",
  randn: "bell",
  gauss: "bell",
  gaussian: "bell",
  normal: "bell",
  lerp: "mix",
  clip: "clamp",
  grad: "slope",
  gradient: "slope",
  int: "floor",
  trunc: "floor",
  argmax: "best",
  atan2: "angle",
  rotate: "turned",
  rotated: "turned",
  normalize_row: "share",
  mean: "The mean of a row is its sum divided by how many it has: sum(food) / 4. The mean of all others: sum(other.energy) / max(others, 1).",
  average:
    "The mean of a row is its sum divided by how many it has: sum(food) / 4. The mean of all others: sum(other.energy) / max(others, 1).",
  pow: "Powers are written with ^: x^2",
  square: "Powers are written with ^: x^2",
  any: "count(row > 0) > 0",
  all: "count(row > 0) = 4, if the row has 4 numbers",
  ceil: "-floor(-x)",
  fract: "x - floor(x)",
  relu: "max(x, 0)",
  step: "if x > 0 then 1 else 0",
  heaviside: "if x > 0 then 1 else 0",
  neighbors: "`others` says how many other cells are on the square, and near(2) how many there are within 2 squares.",
  neighbours: "`others` says how many other cells are on the square, and near(2) how many there are within 2 squares.",
});
const hasTime: (n: Num) => boolean = fromBelow((n) => (n.op === "tick" && !n.data) || n.args.some(hasTime));
/** What is left of x when it is divided by n. Time is divided as a whole number: as any other one it has 24 bits, and from step 16,777,216 on nobody could tell one step from the next. `charge` hears of each calculation that is made anew for that. */
export function left(x: Num, n: Num, charge: (many: number) => void): Num {
  const by = n.constant ? Number(n.data) : 0,
    done = new Map<Num, Num>();
  /** The same up to whole times n: with what is left of time in the place of time. */
  const less = (x: Num): Num => {
    if (!hasTime(x)) return x;
    if (!done.has(x)) {
      charge(1);
      const [a, b] = x.args,
        adds = ["+", "-"].includes(x.op) || (x.op === "*" && [a, b].some((v) => v.constant && Number.isInteger(v.data))), // 2 * time + shift
        [p, q] = adds ? [less(a), less(b)] : x.args;
      done.set(x, x.op === "tick" && !x.data ? node("tick", [], 1, "f", by) : p === a && q === b ? x : calc(x.op, p, q));
    }
    return done.get(x)!;
  };
  if (Number.isInteger(by) && by > 0 && by < 2 ** 32) x = less(x);
  return x.op === "tick" && x.data === by ? x : sub(x, mul(n, calc("floor", div(x, n))));
}
/** e to the power of x, but never so large that the graphics card loses it. */
const exp = (x: Num) => calc("exp", bounds(x)[1] <= 60 ? x : min(x, 60)),
  exp2 = (x: Num) => calc("exp2", bounds(x)[1] <= 90 ? x : min(x, 90));
/** x to the power of y. Small whole powers are multiplied out. */
export function power(x: Num, y: Num): Num {
  const n = y.constant ? Number(y.data) : null;
  if (n === 0) return num(1);
  if (n !== null && Number.isInteger(n) && Math.abs(n) <= 8) {
    let out = x;
    for (let k = 1; k < Math.abs(n); k++) out = calc("*", out, x);
    return n < 0 ? calc("/", 1, out) : out;
  }
  if (n === 0.5) return calc("sqrt", x);
  return x.constant && Number(x.data) === 2 ? exp2(y) : exp(calc("*", y, calc("log", x)));
}
const one = (op: string): Pick<Word, "args" | "f"> => ({ args: [1, 1], f: ([x]) => calc(op, x) }),
  angleOf = (v: XY) => {
    const a = div(calc("atan2", v.y, v.x), TURN);
    return where(calc("<", a, 0), add(a, 1), a);
  };
const many = (op: typeof min, name: string): Pick<Word, "args" | "f" | "pairs"> => ({
  args: [1, 9],
  pairs: true,
  f: (v, c) => {
    if (v.length > 1) return v.reduce((a, b) => op(a, b));
    if (!(v[0] instanceof Num) || v[0].shape === 1) c.fail(`${name}() compares two numbers or more, or the numbers of a row.`);
    return name === "max" ? most(v[0]) : mul(-1, most(mul(-1, v[0])));
  },
});
/** Angles are counted in turns: whoever writes 90 means something else. */
const inTurns = (c: Call, k: number): void => {
  const angle = c.known(k);
  if (angle !== null && Math.abs(angle) > 1)
    c.note(`angles go from 0 to 1 for a full turn, so ${+angle.toPrecision(4)} is more than one. A quarter is 0.25.`);
};
const isRow = (v: Num | XY, c: Call, f: string): Num =>
  v instanceof Num && v.shape > 1 ? v : c.fail(`${f}() is for rows, and this is ${c.kind(v)}.`);

export const functions: Record<string, Word> = table({
  min: { ...many(min, "min"), like: "min(a, b, ...)", says: "the smallest; of a single row its smallest number" },
  max: { ...many(max, "max"), like: "max(a, b, ...)", says: "the largest; of a single row its largest number" },
  clamp: {
    args: [3, 3],
    f: ([x, a, b], c) => {
      const [low, high] = [c.known(1), c.known(2)];
      if (low !== null && high !== null && low > high)
        c.fail(`Nothing lies between ${low} and ${high}: the lower number comes first.`);
      return clamp(x, a, b);
    },
    like: "clamp(x, low, high)",
    says: "x, but not below low and not above high",
  },
  mix: {
    args: [3, 3],
    pairs: true,
    f: ([a, b, t]) => mix(a, b, t),
    like: "mix(a, b, t)",
    says: "a if t is 0, b if t is 1, and in between; numbers or directions",
  },
  abs: { ...one("abs"), like: "abs(x)", says: "x without its sign" },
  sqrt: { ...one("sqrt"), like: "sqrt(x)", says: "the square root, 0 for x below 0" },
  exp: { args: [1, 1], f: ([x]) => exp(x), like: "exp(x)", says: "e to the power of x" },
  log: { ...one("log"), like: "log(x)", says: "the natural logarithm" },
  sin: { ...one("sin"), like: "sin(x)", says: "x in radians" },
  cos: { ...one("cos"), like: "cos(x)", says: "x in radians" },
  tanh: {
    args: [1, 1],
    pairs: true,
    f: ([x]) => {
      if (!(x instanceof XY)) return calc("tanh", x);
      const n = length(x);
      return mul(x, div(calc("tanh", n), max(n, 1e-9)));
    },
    like: "tanh(x)",
    says: "from -1 to 1, for any x; of a direction: the same direction, never longer than 1",
  },
  sigmoid: { ...one("sigmoid"), like: "sigmoid(x)", says: "from 0 to 1, for any x; 0.5 at 0" },
  floor: { ...one("floor"), like: "floor(x)", says: "the next whole number below" },
  round: { args: [1, 1], f: ([x]) => calc("floor", add(x, 0.5)), like: "round(x)", says: "the nearest whole number" },
  mod: {
    args: [2, 2],
    f: ([a, b], c) => left(a, b, c.charge),
    like: "mod(a, b)",
    says: "what is left when a is divided by b",
  },
  sign: {
    args: [1, 1],
    f: ([x]) => where(calc(">", x, 0), 1, where(calc("<", x, 0), -1, 0)),
    like: "sign(x)",
    says: "1, -1 or 0",
  },
  sum: {
    args: [1, 2],
    pairs: true,
    f: ([v], c) => (v instanceof XY ? sum(v) : sum(isRow(v, c, "sum"))),
    like: "sum(row)",
    says: "all numbers of a row together; sum(other.energy): of all other cells on the square; sum(grass(there), there within 5): over the squares around",
  },
  count: {
    args: [1, 1],
    f: ([v], c) => sum(isRow(v, c, "count")),
    like: "count(taste > 0)",
    says: "for how many of a row it is true",
  },
  best: {
    args: [1, 2],
    f: ([v, none = num(0)], c) => {
      const row = isRow(v, c, "best"),
        place = (none: Num) => node("real", [best(row, none)]);
      // A place is a whole number from 0 on. Any other one, -1 for example, comes in afterwards
      if (none.kind === "i" || (none.constant && Number.isInteger(+none.data) && +none.data >= 0)) return place(none);
      const at = place(num(row.shape));
      return where(calc("<", at, row.shape), at, none);
    },
    like: "best(row)",
    says: "the place of the largest number in a row; best(row, 5): 5 if none is above 0 (without that, 0)",
  },
  share: {
    args: [1, 1],
    f: ([v], c) => {
      isRow(v, c, "share");
      return div(v, max(sum(v), 1e-9));
    },
    like: "share(row)",
    says: "each number as a share of all together",
  },
  softmax: {
    args: [1, 1],
    f: ([v], c) => softmax(isRow(v, c, "softmax")),
    like: "softmax(row)",
    says: "shares that are 1 together, the larger the larger a number is",
  },
  length: {
    args: [1, 1],
    pairs: true,
    f: ([v], c) => (v instanceof XY ? length(v) : c.fail(`length() is for directions, and this is ${c.kind(v)}.`)),
    like: "length(v)",
    says: "how long a direction is",
  },
  limit: {
    args: [2, 2],
    pairs: true,
    f: ([v, m], c) =>
      v instanceof XY
        ? mul(v, min(1, div(m, max(length(v), 1e-9))))
        : c.fail(`limit() is for directions, and this is ${c.kind(v)}.`, "For numbers there is clamp(x, low, high)."),
    like: "limit(v, most)",
    says: "the same direction, but not longer than most",
  },
  unit: {
    args: [1, 1],
    pairs: true,
    f: ([v], c) => (v instanceof XY ? unit(v) : c.fail(`unit() is for directions, and this is ${c.kind(v)}.`)),
    like: "unit(v)",
    says: "the same direction with the length 1 (or none, if it has none)",
  },
  dot: {
    args: [2, 2],
    pairs: true,
    f: ([a, b], c) => (a instanceof XY && b instanceof XY ? dot(a, b) : c.fail("dot() is for two directions.")),
    like: "dot(v, w)",
    says: "how far one goes along the other; dot(v, v) is the length squared",
  },
  cross: {
    args: [2, 2],
    pairs: true,
    f: ([a, b], c) =>
      a instanceof XY && b instanceof XY ? sub(mul(a.x, b.y), mul(a.y, b.x)) : c.fail("cross() is for two directions."),
    like: "cross(v, w)",
    says: "above 0 if w lies to the one side of v, below if to the other",
  },
  direction: {
    args: [1, 1],
    f: ([a], c) => {
      inTurns(c, 0);
      return turned(mul(TURN, a));
    },
    like: "direction(angle)",
    says: "of length 1; angles go from 0 to 1 for a full turn",
  },
  angle: {
    args: [1, 1],
    pairs: true,
    f: ([v], c) => (v instanceof XY ? angleOf(v) : c.fail("angle() is for directions.")),
    like: "angle(v)",
    says: "the angle of a direction, from 0 to 1",
  },
  turned: {
    args: [2, 2],
    pairs: true,
    f: ([v, a], c) => {
      if (!(v instanceof XY)) c.fail("turned() is for directions: turned(speed, 0.25)");
      inTurns(c, 1);
      const t = turned(mul(TURN, a));
      return new XY(sub(mul(v.x, t.x), mul(v.y, t.y)), add(mul(v.x, t.y), mul(v.y, t.x)));
    },
    like: "turned(v, angle)",
    says: "a direction, turned by an angle (0.25: a quarter)",
  },
  slope: {
    args: [1, 2],
    lies: true,
    like: "slope(grass)",
    says: "the direction in which there is more of it, the longer the steeper; for anything that depends on places. slope(grass, 3) compares places 3 squares away",
  },
  toward: {
    args: [1, 2],
    lies: true,
    like: "toward(grass)",
    says: "the same with the length 1; toward(front): the direction in which a single other cell is",
  },
  distance: {
    args: [1, 1],
    knows: true,
    later: true,
    like: "distance(front)",
    says: "how far away a single other cell is, in squares; 0 if there is nobody. (Between two directions it is length(v - w).)",
  },
  smooth: {
    args: [1, 1],
    lies: true,
    like: "smooth(grass)",
    says: "what lies at places, worked out from the four nearest squares instead of only one; slope and toward do that by themselves",
  },
  random: {
    args: [0, 1],
    f: ([n], c) => {
      if (!n) return c.luck(1);
      if (!n.constant || !(n.data >= 2 && n.data <= 128 && Number.isInteger(n.data)))
        c.fail("random(4) is a row of 4 numbers: the number has to be known, from 2 to 128.");
      return c.luck(n.data);
    },
    like: "random()",
    says: "a number from 0 to 1, each time another one; random(4): a row of 4",
  },
  chance: {
    args: [1, 1],
    f: ([p], c) => {
      const part = c.known(0);
      if (part !== null && !(part > 0 && part < 1))
        c.fail(
          `This is ${part > 0 ? "always" : "never"} true: a chance lies between 0% and 100%.`,
          part > 1 && part < 100 ? `In ${+part.toPrecision(4)} of 100 cases: chance(${+part.toPrecision(4)}%)` : "chance(10%)",
        );
      return calc("<", c.luck(p.shape), p);
    },
    like: "chance(10%)",
    says: "true in so many cases",
  },
  bell: {
    args: [0, 0],
    f: (_, c) => mul(calc("sqrt", mul(-2, calc("log", sub(1, c.luck(1))))), calc("cos", mul(TURN, c.luck(1)))),
    like: "bell()",
    says: "a random number around 0, mostly between -1 and 1 (normally distributed)",
  },
  jitter: {
    args: [0, 0],
    f: (_, c) => {
      const r = calc("sqrt", mul(-2, calc("log", sub(1, c.luck(1))))),
        a = mul(TURN, c.luck(1));
      return new XY(mul(r, calc("cos", a)), mul(r, calc("sin", a)));
    },
    like: "jitter()",
    says: "a random direction, mostly shorter than 2",
  },
  fit: {
    args: [2, 2],
    f: ([a, b], c) => {
      inTurns(c, 0);
      inTurns(c, 1);
      return add(0.5, mul(0.5, calc("cos", mul(TURN, sub(a, b)))));
    },
    like: "fit(a, b)",
    says: "how well two angles fit: 1 if they are the same, 0 if they are opposite",
  },
  whole: {
    args: [1, 1],
    f: ([x]) => whole(x),
    like: "whole(x)",
    says: "x as a word of bits, what is behind the point is cut off",
  },
  ones: { args: [1, 1], f: ([w]) => node("real", [ones(w)]), like: "ones(word)", says: "how many of its bits are set" },
  lowest: {
    args: [1, 1],
    f: ([w]) => node("real", [node("lowest", [whole(w)], null, "i")]),
    like: "lowest(word)",
    says: "the place of the lowest bit that is set (0 to 15; 32 if there is none)",
  },
  highest: {
    args: [1, 1],
    f: ([w]) => node("real", [node("highest", [whole(w)], null, "i")]),
    like: "highest(word)",
    says: "the place of the highest bit that is set (32 if there is none)",
  },
  bit: {
    args: [1, 1],
    f: ([k], c) => {
      const place = c.known(0);
      if (place !== null && !(place >= 0 && place <= 15 && Number.isInteger(place)))
        c.fail("A word has 16 bits, with the places 0 to 15.");
      return node("bit", [whole(k)], null, "i");
    },
    like: "bit(k)",
    says: "the word in which only the bit at place k is set (0 to 15)",
  },
  xor: {
    args: [2, 2],
    f: ([a, b]) => calc("^", whole(a), whole(b)),
    like: "xor(word, word)",
    says: "the bits in which two words differ; xor(w, bit(k)) turns one over",
  },
  without: {
    args: [2, 2],
    f: ([a, b]) => calc("&", whole(a), calc("!", whole(b))),
    like: "without(word, bits)",
    says: "a word without these bits",
  },
  heading: {
    args: [1, 1],
    turns: true,
    later: true,
    like: "heading(wind)",
    says: "for what lies at places with an angle, wind[angle]: where all of it together points, the longer the more there is of it and the more it agrees",
  },
  lost: {
    args: [1, 1],
    loses: true,
    like: "lost(energy)",
    says: "how much of it others have taken from the cell in this step",
  },
  near: {
    args: [1, 1],
    counts: true,
    later: true,
    like: "near(2)",
    says: "how many other cells there are on one's own square and on those around it that are no farther away than 2 (8 at most)",
  },
  besides: {
    args: [2, 2],
    soup: true,
    like: "besides(soup, words)",
    says: "how much there is of everything in a soup except these words; besides(soup(1, 0), words): one square to the right",
  },
});
/** What is there without being declared. */
export const values: Record<string, string> = table({
  speed: "how a cell moves: a direction, squares a step (at most 8); it is kept until something else is said",
  age: "how many steps a cell has lived",
  others: "how many other cells are on the same square; others(1, 0): on the one to the right; near(2): within 2 squares",
  time: "how many steps the world has made",
  side: "how many squares the world has along each side",
  x: "in `place`: how far right of the middle of the world, in squares",
  y: "in `place`: how far below the middle, in squares",
  pi: "3.14159",
  mutation: "how often a gene changes when it is copied (0 in a run without mutations)",
  met: "the one other cell that a cell meets in this step, if any",
  nobody: "no cell: front = nobody",
  me: "the cell itself, for a daughter who is to remember her mother: child.front = me",
  there: "in a sum over the squares around: the way to the one whose turn it is; sum(grass(there), there within 5)",
});
/** Those that came later than others, so something in the laws may have the same name, and goes first. */
export const LATER = ["met", "nobody", "me", "there"];
