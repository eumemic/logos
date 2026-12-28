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
    named = waters,
    few = (v: number) => +v.toPrecision(2);
  let luck = 1;
  const roll = () => (luck = (luck * 48271) % 2147483647) / 2147483647, // the same every time
    by = (n: Num) => (n.shape > 1 ? Array.from({ length: n.shape }, roll) : roll()),
    nothing = () => new Map(named.map((w) => [w, Array<number>(w.n).fill(0)])),
    some = Array.from({ length: 24 }, (_, k) => ({
      x: (((k * 0.618034) % 1) - 0.5) * side,
      y: (((k * 0.754878) % 1) - 0.5) * side,
      now: nothing(),
      half: nothing(),
    }));
  try {
    let calm = false; // nothing changes any more
    for (let step = 0; step < 4000 && !calm; step++) {
      calm = step > 0;
      for (const s of some) {
        const v = new Map(named.map((w) => [w, s.now.get(w)!.map((x, k) => x * (1 - w.fade[k]))])),
          done = new Map<Num, Worth>(),
          known = (n: Num): Worth | undefined =>
            n.op === "here" || n.op === "look" || n.op === "square"
              ? n.data.n === 1
                ? v.get(n.data)![0]
                : v.get(n.data)
              : n.op === "spot"
                ? s[n.data as "x" | "y"]
                : n.op === "tick"
                  ? step
                  : n.op === "luck"
                    ? by(n)
                    : n.op === "rate"
                      ? 0
                      : undefined;
        for (const [entry, value] of law) {
          const x = worked(value, known, done);
          v.set(
            entry.water,
            (Array.isArray(x) ? x : [x]).map((y) => Math.max(y, 0)),
          );
        }
        calm &&= named.every((w) => v.get(w)!.every((x, k) => Math.abs(x - s.now.get(w)![k]) <= 1e-7 * (1 + x)));
        s.now = v;
        if (step < 2000) s.half = v;
      }
    }
  } catch {
    some.length = 0;
  }
  for (const w of named) {
    const parts: string[] = [],
      fade = Math.max(...w.fade),
      low = Math.min(...w.fade),
      P = Math.max(...w.spread) * 4 * w.rounds;
    if (low > 0 && P > 0)
      parts.push(
        `reaches about ${few(Math.sqrt((0.3 * P) / fade))}${low !== fade ? ` to ${few(Math.sqrt((0.3 * P) / low))}` : ""} squares`,
      );
    if (low > 0) parts.push(`half of it is gone after ${few(Math.log(0.5) / Math.log(1 - Math.min(low, 0.999999)))} steps`);
    if (some.length) {
      const all = some.map((s) => s.now.get(w)!.reduce((a, b) => a + b, 0)),
        mean = all.reduce((a, b) => a + b, 0) / all.length,
        [a, b] = [Math.min(...all), Math.max(...all)];
      const half = some.reduce((sum, s) => sum + s.half.get(w)!.reduce((a, b) => a + b, 0), 0) / some.length;
      if (mean > 1 && mean > 1.8 * half) parts.push("without cells there would be more and more of it: nothing limits it");
      else if (mean > 1e-3)
        parts.push(
          `without cells there would be ${few(mean)} on a square${b - a > 0.1 * mean ? ` (${few(a)} to ${few(b)}, depending on the place)` : ""}`,
        );
    }
    if (parts.length) out.push(`${w.name}: ${parts.join(", ")}`);
  }
  if (outside > 0)
    out.push(
      `from outside come at most ${few(outside)} in a step on each square, ${few(outside * side ** 2).toLocaleString("en")} in all: whatever cells do, they can't live on more than that`,
    );
  return out;
}
