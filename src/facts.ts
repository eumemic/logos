// What one can say about a world before it lives: how far a scent reaches, and how much there would be of everything if there were no cells. For whoever writes worlds; nothing else depends on it.
import type { Num, Water } from "./graph.ts";
import * as math from "./math.ts";

/** What a number is worth when it is worked out: rows are arrays. */
type Worth = any;

const CALC: Record<string, (...x: any[]) => number | boolean> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => (b ? a / b : a > 0 ? 1e30 : -1e30),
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
/** Works a graph out, for one square. Rows are arrays. known(node): the value of what isn't a calculation, or undefined. */
function worked(n: Num, known: (n: Num) => Worth | undefined, done: Map<Num, Worth>): Worth {
  if (done.has(n)) return done.get(n);
  const v = (() => {
    const own = known(n);
    if (own !== undefined) return own;
    if (n.op === "const") return n.data;
    if (n.op === "table") return n.data;
    if (n.op === "index") return Array.from({ length: n.shape }, (_, k) => k);
    const a = n.args.map((x) => worked(x, known, done)),
      row = (f: (k: number) => Worth) => Array.from({ length: n.shape }, (_, k) => f(k)),
      at = (x: Worth, k: number) => (Array.isArray(x) ? x[k] : x);
    switch (n.op) {
      case "sum":
        return a[0].reduce((s: number, x: any) => s + Number(x), 0);
      case "most":
        return Math.max(...a[0]);
      case "which":
        return a[0].reduce((b: number, x: number, k: number) => (x > (b < 0 ? 0 : a[0][b]) ? k : b), -1);
      case "pick":
        return a[0][n.data];
      case "choose":
        return a[0][Math.min(Math.max(Math.trunc(at(a[1], 0)), 0), a[0].length - 1)];
      case "shift":
        return row((k) => a[0][k + n.data] ?? at(a[1], k));
    }
    const f = CALC[n.op];
    if (!f) throw new Error(n.op);
    return n.shape > 1 ? row((k) => f(...a.map((x) => at(x, k)))) : f(...a);
  })();
  done.set(n, v);
  return v;
}
/** A row or a number that depends on nothing: worked out, or null. */
export function fixed(n: Num): any {
  try {
    return worked(
      n,
      (x) =>
        ["luck", "tick", "rate"].includes(x.op)
          ? (() => {
              throw new Error();
            })()
          : undefined,
      new Map(),
    );
  } catch {
    return null;
  }
}
/** How much of something there would be on a square after a while: the mean, the least and the most over the places that were tried, and the mean halfway. */
interface Later {
  mean: number;
  least: number;
  most: number;
  half: number;
}
/** What the law of places leads to if there are no cells, for a few squares, each by itself. from: how much there is of everything at the beginning. Null if that can't be said. */
function later(waters: Water[], law: [{ water: Water }, Num][], side: number, from: number): Map<Water, Later> | null {
  let luck = 1;
  const roll = () => (luck = (luck * 48271) % 2147483647) / 2147483647, // the same every time
    by = (n: Num) => (n.shape > 1 ? Array.from({ length: n.shape }, roll) : roll()),
    first = () => new Map(waters.map((w) => [w, Array<number>(w.n).fill(from)])),
    some = Array.from({ length: 24 }, (_, k) => ({
      x: (((k * 0.618034) % 1) - 0.5) * side,
      y: (((k * 0.754878) % 1) - 0.5) * side,
      now: first(),
      half: first(),
    }));
  let calm = false; // nothing changes any more
  for (let step = 0; step < 4000 && !calm; step++) {
    calm = step > 0;
    for (const s of some) {
      const v = new Map(waters.map((w) => [w, s.now.get(w)!.map((x, k) => x * (1 - w.fade[k]))])),
        done = new Map<Num, Worth>(),
        known = (n: Num): Worth | undefined => {
          switch (n.op) {
            case "here":
            case "look":
            case "square":
              return n.data.n === 1 ? v.get(n.data)![0] : v.get(n.data);
            case "spot":
              return s[n.data as "x" | "y"];
            case "tick":
              return step;
            case "luck":
              return by(n);
            case "rate":
              return 0;
          }
        };
      try {
        for (const [{ water }, value] of law) {
          const x = worked(value, known, done);
          v.set(
            water,
            (Array.isArray(x) ? x : [x]).map((y) => Math.max(y, 0)),
          );
        }
      } catch {
        return null; // it depends on words, for example
      }
      calm &&= waters.every((w) => v.get(w)!.every((x, k) => Math.abs(x - s.now.get(w)![k]) <= 1e-7 * (1 + x)));
      s.now = v;
      if (step < 2000) s.half = v;
    }
  }
  const sum = (row: number[]) => row.reduce((a, b) => a + b, 0);
  return new Map(
    waters.map((w) => {
      const all = some.map((s) => sum(s.now.get(w)!)),
        half = some.map((s) => sum(s.half.get(w)!));
      return [w, { mean: sum(all) / all.length, least: Math.min(...all), most: Math.max(...all), half: sum(half) / half.length }];
    }),
  );
}
/** Lines about the places of a world. law: what there is of each thing after a step, side: of the world, outside: how much of worth comes from outside at most, in a step on each square. */
export function facts({
  waters,
  law,
  side,
  outside = 0,
}: {
  waters: Water[];
  law: [{ water: Water }, Num][];
  side: number;
  outside?: number;
}): string[] {
  const out: string[] = [],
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
      if (grows(a) || grows(b)) parts.push("without cells there would be more and more of it: nothing limits it");
      else if (Math.abs(a.mean - b.mean) > 0.1 * Math.max(a.mean, b.mean, 0.01))
        parts.push(
          `without cells there would be ${few(a.mean)} on a square if there is nothing at the beginning, and ${few(b.mean)} if there is 1 of everything`,
        );
      else if (a.mean > 1e-3) parts.push(`without cells there would be ${few(a.mean)} on a square${spread}`);
    }
    if (parts.length) out.push(`${w.name}: ${parts.join(", ")}`);
  }
  if (outside > 0)
    out.push(
      `from outside come at most ${few(outside)} in a step on each square, ${few(outside * side ** 2)} in all: whatever cells do, they can't live on more than that`,
    );
  return out;
}
