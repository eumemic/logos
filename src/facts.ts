// What one can say about a world before it lives: how far a scent reaches, and how much there would be of everything if there were no cells. For whoever writes worlds; nothing else depends on it.
import { pay, TooMuch } from "./graph.ts";
import type { Num, Water } from "./graph.ts";
import * as math from "./math.ts";

/** What a number is worth when it is worked out: rows are arrays. */
type Worth = any;

const CALC: Record<string, (...x: any[]) => number | boolean> = {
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
  sin: math.sin,
  cos: math.cos,
  tanh: math.tanh,
  sigmoid: math.sigmoid,
  floor: Math.floor,
  atan2: Math.atan2,
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b,
  "==": (a, b) => a === b,
  "!=": (a, b) => a !== b,
  "&": (a, b) => a && b,
  "|": (a, b) => a || b,
  "!": (a) => !a,
  where: (c, a, b) => (c ? a : b),
  real: (a) => a,
  whole: Math.trunc,
};
/** How a graph is worked out for one square: steps, one after the other, each of which puts what it finds at its place in `values`. Rows are arrays. That is many times faster than going through the graph anew each time, and what becomes of a place is
 * tried out for thousands of steps. leaf(node): how to get at what isn't a calculation, or undefined. */
class Plan {
  values: Worth[] = [];
  steps: (() => void)[] = [];
  where = new Map<Num, number>();
  leaf: (n: Num) => (() => Worth) | undefined;
  constructor(leaf: Plan["leaf"]) {
    this.leaf = leaf;
  }
  /** Adds all that this number needs. Gives back its place. */
  add(n: Num): number {
    const old = this.where.get(n);
    if (old !== undefined) return old;
    const own = this.leaf(n),
      still = !own && ["const", "table", "index"].includes(n.op), // it is always the same
      a = own || still ? [] : n.args.map((x) => this.add(x)),
      i = this.values.length;
    this.where.set(n, i);
    this.values.push(n.op === "index" ? Array.from({ length: n.shape }, (_, k) => k) : n.data);
    if (own) this.steps.push(() => (this.values[i] = own()));
    else if (!still) this.steps.push(this.step(n, a, i));
    return i;
  }
  step(n: Num, from: number[], i: number): () => void {
    const v = this.values,
      [p, q, r] = from,
      at = (x: Worth, k: number) => (Array.isArray(x) ? x[k] : x);
    switch (n.op) {
      case "sum":
        return () => (v[i] = v[p].reduce((s: number, x: any) => s + Number(x), 0));
      case "most":
        return () => (v[i] = Math.max(...v[p]));
      case "which":
        return () => (v[i] = v[p].reduce((b: number, x: number, k: number) => (x > (b < 0 ? 0 : v[p][b]) ? k : b), -1));
      case "pick":
        return () => (v[i] = v[p][n.data]);
      case "choose":
        return () => (v[i] = v[p][Math.min(Math.max(Math.trunc(at(v[q], 0)), 0), v[p].length - 1)]);
    }
    const f = CALC[n.op],
      row = Array<Worth>(n.shape),
      each = (f: (k: number) => Worth) => () => {
        for (let k = 0; k < row.length; k++) row[k] = f(k);
        v[i] = row;
      };
    if (n.op === "shift") return each((k) => v[p][k + n.data] ?? at(v[q], k));
    if (!f) throw new Error(n.op);
    // (`min` and `max` take as many as there are, so nobody gets more than belong to it)
    if (n.shape > 1)
      return each(
        from.length === 1
          ? (k) => f(at(v[p], k))
          : from.length === 2
            ? (k) => f(at(v[p], k), at(v[q], k))
            : (k) => f(...from.map((x) => at(v[x], k))),
      );
    if (from.length === 1) return () => (v[i] = f(v[p]));
    if (from.length === 2) return () => (v[i] = f(v[p], v[q]));
    if (from.length === 3) return () => (v[i] = f(v[p], v[q], v[r]));
    return () => (v[i] = f(...from.map((x) => v[x])));
  }
  /** How many numbers there are in it, those of rows each by itself. */
  get many(): number {
    return [...this.where.keys()].reduce((all, n) => all + n.shape, 0);
  }
  run(): void {
    for (const step of this.steps) step();
  }
}
/** A row or a number that depends on nothing: worked out, or null. */
export function fixed(n: Num): any {
  try {
    const plan = new Plan(() => undefined), // (whatever depends on something isn't in CALC, so it stops here)
      at = plan.add(n);
    pay(3 * plan.many + 30 * plan.where.size);
    plan.run();
    return plan.values[at];
  } catch (e) {
    if (e instanceof TooMuch) throw e;
    return null;
  }
}
/** So many numbers are worked out for that at most. */
const ENOUGH = 10_000_000;
/** How much of something there would be on a square after a while: the mean, the least and the most over the places that were tried, and the mean halfway. */
interface Later {
  mean: number;
  least: number;
  most: number;
  half: number;
}
/** What the law of places leads to if there are no cells, for a few squares, each by itself. from: how much there is of everything at the beginning. Null if that can't be said. */
function later(waters: Water[], law: [{ water: Water }, Num][], side: number, from: number): Map<Water, Later> | null {
  const some = Array.from({ length: 24 }, (_, k) => {
    const now = waters.map((w) => Array<number>(w.n).fill(from)); // how much there is of each thing
    return { x: (((k * 0.618034) % 1) - 0.5) * side, y: (((k * 0.754878) % 1) - 0.5) * side, now, half: now };
  });
  let luck = 1,
    step = 0,
    square = some[0], // the one that is being worked out
    lies = square.now; // and what lies there
  const roll = () => (luck = (luck * 48271) % 2147483647) / 2147483647, // the same every time
    plan = new Plan((n) => {
      const w = waters.indexOf(n.data);
      switch (n.op) {
        case "here":
        case "look":
        case "square":
          return n.data.n === 1 ? () => lies[w][0] : () => lies[w];
        case "spot":
          return () => square[n.data as "x" | "y"];
        case "tick":
          return () => (n.data ? step % n.data : step);
        case "luck":
          return n.shape > 1 ? () => Array.from({ length: n.shape }, roll) : roll;
        case "rate":
          return () => 0;
      }
    });
  try {
    for (const [{ water }, value] of law) {
      const at = plan.add(value),
        w = waters.indexOf(water);
      plan.steps.push(() => {
        const x = plan.values[at];
        lies[w] = (Array.isArray(x) ? x : [x]).map((y) => Math.max(y, 0));
      });
    }
    // As long as it takes until something has gathered; but not longer than one can wait, however much there is to work out
    const long = Math.min(4000, Math.ceil(ENOUGH / (some.length * (plan.many + waters.length))));
    for (let calm = false; step < long && !calm; step++) {
      calm = step > 0; // nothing changes any more
      for (square of some) {
        lies = square.now.map((row, w) => row.map((x, k) => x * (1 - waters[w].fade[k])));
        plan.run();
        calm &&= lies.every((row, w) => row.every((x, k) => Math.abs(x - square.now[w][k]) <= 1e-7 * (1 + x)));
        square.now = lies;
        if (step < long / 2) square.half = lies;
      }
    }
  } catch {
    return null; // it depends on words, for example
  }
  const sum = (row: number[]) => row.reduce((a, b) => a + b, 0);
  return new Map(
    waters.map((w, i) => {
      const all = some.map((s) => sum(s.now[i])),
        half = some.map((s) => sum(s.half[i]));
      return [w, { mean: sum(all) / all.length, least: Math.min(...all), most: Math.max(...all), half: sum(half) / half.length }];
    }),
  );
}
/** Lines about the places of a world. law: what there is of each thing after a step, side: of the world, outside: how much of worth comes from outside at most, in a step on each square, cells: whether there are any. */
export function facts({
  waters,
  law,
  side,
  outside = 0,
  cells = true,
}: {
  waters: Water[];
  law: [{ water: Water }, Num][];
  side: number;
  outside?: number;
  cells?: boolean;
}): string[] {
  const out: string[] = [],
    would = `${cells ? "without cells" : "if it lay there evenly"} there would be`,
    few = (v: number) => (Math.abs(v) >= 100 ? Math.round(+v.toPrecision(2)).toLocaleString("en") : String(+v.toPrecision(2))),
    empty = later(waters, law, side, 0),
    full = empty && later(waters, law, side, 1);
  for (const w of waters) {
    const parts: string[] = [],
      fade = Math.max(...w.fade),
      low = Math.min(...w.fade),
      P = Math.max(...w.spread) * 4 * w.rounds,
      [a, b] = [empty?.get(w), full?.get(w)];
    if (low > 0 && low < 1 && P > 0)
      parts.push(
        `reaches about ${few(Math.sqrt((0.3 * P) / fade))}${low !== fade ? ` to ${few(Math.sqrt((0.3 * P) / low))}` : ""} squares`,
      );
    if (low === 1) parts.push("nothing of it is left after a step");
    else if (low > 0) parts.push(`half of it is gone after ${few(Math.log(0.5) / Math.log(1 - low))} steps`);
    if (a && b && law.some(([{ water }]) => water === w)) {
      const spread = a.most - a.least > 0.1 * a.mean ? ` (${few(a.least)} to ${few(a.most)}, depending on the place)` : "",
        grows = (l: Later) => l.mean > 1 && l.mean > 1.8 * l.half;
      if (grows(a) || grows(b)) parts.push(`${would} more and more of it: nothing limits it`);
      else if (Math.abs(a.mean - b.mean) > 0.1 * Math.max(a.mean, b.mean, 0.01))
        parts.push(
          `${would} ${few(a.mean)} on a square if there is nothing at the beginning, and ${few(b.mean)} if there is 1 of everything`,
        );
      else if (a.mean > 1e-3) parts.push(`${would} ${few(a.mean)} on a square${spread}`);
    }
    if (parts.length) out.push(`${w.name}: ${parts.join(", ")}`);
  }
  if (outside > 0)
    out.push(
      `from outside come at most ${few(outside)} in a step on each square, ${few(outside * side ** 2)} in all${cells ? ": whatever cells do, they can't live on more than that" : ""}`,
    );
  return out;
}
