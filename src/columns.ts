// Works out numbers of a graph (graph.ts) for many cells or squares at once, on a processor. No program is written for that, because not everybody lets programs write programs: each calculation is a loop over a few hundred of them.
// It calculates like a card, but isn't exact: exp, sin and others may differ in the last digits. So it is good for looking at a world, not for letting one go on.
import { isBySquare, need, TooMuch } from "./graph.ts";
import type { Gene, Num, Soup, Squares } from "./graph.ts";
import { hash } from "./math.ts";
import { usual, worths } from "./state.ts";
import type { Field, State } from "./state.ts";

/** So many are worked out at once. Each number of a row has a column of so many places, one behind the other. */
export const AT_ONCE = 512;
type Column = Float32Array | Uint32Array;
/** Whose turn it is: `many` cells or squares, their numbers, where they are, from what their chance is drawn, and in which step. */
export interface Turn {
  many: number;
  who: Uint32Array;
  x: Float32Array;
  y: Float32Array;
  luck: Uint32Array;
  time: Uint32Array;
}
export const turn = (): Turn => ({
  many: 0,
  who: new Uint32Array(AT_ONCE),
  x: new Float32Array(AT_ONCE),
  y: new Float32Array(AT_ONCE),
  luck: new Uint32Array(AT_ONCE),
  time: new Uint32Array(AT_ONCE),
});
/** A number from 0 to 1, as the programs for cards draw them (`chance` in texts.ts). */
export const chance = (luck: number, k: number): number => (hash(luck ^ Math.imul(k, 0x9e3779b1)) >>> 8) / 2 ** 24;
/** Numbers that cells or squares have, `row` of them each. `worth`: if they are numbers of 16 bits, what each of these is worth. `at`: which row belongs to whom, if they aren't in the same order. */
export interface Rows {
  all: ArrayLike<number>;
  row: number;
  worth: Float32Array | null;
  at?: ArrayLike<number>;
}
/** So much work a picture may still take, in steps of which a processor does about a hundred millions in a second, and so many bytes. Whatever takes much of either says so here before it begins. */
export class Allowance {
  effort: number;
  memory: number;
  constructor(effort = Infinity, memory = Infinity) {
    this.effort = effort;
    this.memory = memory;
  }
  // (Not `< 0`: whatever is no number is too much, too)
  work(much: number): void {
    if (!((this.effort -= much) >= 0)) throw new TooMuch("Drawing this takes too long here.");
  }
  take(bytes: number): void {
    if (!((this.memory -= bytes) >= 0)) throw new TooMuch("Drawing this takes too much memory here.");
  }
}
/** Where numbers are to be looked up. `rate`: how often genes change, `inherited`: genes that the state doesn't hold itself (heirs.ts). */
export interface Source {
  form: Field[];
  rate: number;
  state: State;
  seed: number;
  inherited: Map<Gene, Rows>;
  allowance: Allowance;
  /** Lists that somebody has left out, once they have been made. */
  usual: Map<string, ArrayLike<number>>;
}
let halves: Float32Array | null = null;
/** What numbers of 16 bits are worth on a card: the smallest ones are nothing there (exact.ts). */
export const worthOf = (): Float32Array => (halves ??= worths().map((v) => (Math.abs(v) < 2 ** -14 ? 0 : v)));
/** A list of a state, or what stands in its place if somebody has left it out. */
export function rowsOf(f: Field, { state, seed, allowance, usual: made }: Source): Rows {
  const list = state.lists[f.name],
    bits = f.kind === "F16" ? list?.bits : undefined,
    left = () => {
      const old = made.get(f.name);
      if (old) return old;
      allowance.take(4 * state.cells * f.shape.reduce<number>((all, n) => (typeof n === "number" ? all * n : all), 1)); // (only cells can be without some lists)
      const its = usual(f, state, seed);
      made.set(f.name, its);
      return its;
    },
    all = bits ?? list?.data ?? left();
  return {
    all,
    row: all.length / (f.name.startsWith("place.") ? state.side ** 2 : state.cells || 1),
    worth: bits ? worthOf() : null,
  };
}

const over = (a: number, b: number) => (b ? a / b : a ? Math.sign(a) * 1e30 : 0),
  /** The place of the lowest bit that is set, or of the highest one; 32 if there is none. */
  lowest = (a: number) => (a ? 31 - Math.clz32(a & -a) : 32),
  highest = (a: number) => (a ? 31 - Math.clz32(a) : 32),
  ones = (a: number) => {
    let n = 0;
    for (; a; a &= a - 1) n++;
    return n;
  };
type How = (a: number, b: number, c: number) => number;
/** What a calculation does with its numbers. True is 1, false 0. */
const PLAIN: Record<string, How> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": over,
  min: (a, b) => Math.min(a, b),
  max: (a, b) => Math.max(a, b),
  abs: Math.abs,
  floor: Math.floor,
  exp: (a) => Math.exp(Math.min(a, 80)),
  exp2: (a) => 2 ** Math.min(a, 115),
  sqrt: (a) => Math.sqrt(Math.max(a, 0)),
  log: (a) => Math.log(Math.max(a, 1e-30)),
  sin: Math.sin,
  cos: Math.cos,
  tanh: Math.tanh,
  sigmoid: (a) => 1 / (1 + Math.exp(-a)),
  atan2: (y, x) => (x === 0 && y === 0 ? 0 : Math.atan2(y, x)),
  "<": (a, b) => Number(a < b),
  "<=": (a, b) => Number(a <= b),
  ">": (a, b) => Number(a > b),
  ">=": (a, b) => Number(a >= b),
  "==": (a, b) => Number(a === b),
  "!=": (a, b) => Number(a !== b),
  "&": (a, b) => a & b,
  "|": (a, b) => a | b,
  "!": (a) => 1 - a,
  where: (yes, a, b) => (yes ? a : b),
  whole: (a) => Math.min(Math.max(Math.trunc(a), 0), 4294967040),
  real: (a) => a,
  ones,
  lowest,
  highest,
  bit: (a) => 1 << a,
};
/** The same for whole numbers, where that is something else. (A column of these keeps the last 32 bits) */
const WHOLE: Record<string, How> = {
  "*": Math.imul,
  "^": (a, b) => a ^ b,
  "<<": (a, b) => a << b,
  ">>": (a, b) => a >>> b,
  "!": (a) => ~a,
};

/** How often one goes around to work out one number: over a whole row for what is about all of it, and over everything in a square for what lies in a soup. */
function roundsFor(n: Num): number {
  const long = n.args[0]?.shape ?? 1;
  if (n.op === "much") return (n.data as Soup).places;
  if (n.op === "strange") return (n.data as Soup).places * long;
  return ["sum", "most", "which"].includes(n.op) ? long : 1;
}
type Step = (t: Turn) => void;
/** Some numbers of a graph, for cells or for squares. */
export class Columns {
  private source: Source;
  private columns = new Map<Num, Column>();
  private steps: Step[];
  /** In a sum over the squares around: the how manyth it is. */
  private at = 0;
  /** So many numbers have to be worked out for each cell or square, those in sums over squares once for each of these. */
  many = 0;
  private times = 1;
  constructor(ends: Num[], source: Source) {
    this.source = source;
    this.steps = this.stepsFor(need(ends).filter((n) => !isBySquare(n)));
  }
  /** What has to be done to know these. */
  private stepsFor(all: Num[]): Step[] {
    return all.flatMap((n) => {
      this.source.allowance.take(4 * AT_ONCE * n.shape);
      this.many += this.times * n.shape * roundsFor(n);
      const its = n.kind === "f" ? new Float32Array(AT_ONCE * n.shape) : new Uint32Array(AT_ONCE * n.shape),
        how = (n.kind === "i" && WHOLE[n.op]) || PLAIN[n.op],
        step = this.known(n, its) ? [] : [how ? this.plain(n, its, how) : this.special(n, its)];
      this.columns.set(n, its);
      return step;
    });
  }
  /** Works everything out for these. */
  work(t: Turn): void {
    for (const step of this.steps) step(t);
  }
  /** What has come out for the first of them, the second and so on; of a row its first numbers, and behind them its second ones. */
  of(n: Num): Column {
    return this.columns.get(n)!;
  }

  /** What is the same for all is written down once. */
  private known(n: Num, its: Column): boolean {
    const each = (f: (e: number) => number) => {
      for (let e = 0; e < n.shape; e++) its.fill(f(e), e * AT_ONCE, (e + 1) * AT_ONCE);
      return true;
    };
    switch (n.op) {
      case "const":
        return each(() => Number(n.data));
      case "table":
        return each((e) => n.data[e]);
      case "index":
        return each((e) => e);
      case "rate":
        return each(() => this.source.rate);
    }
    return false;
  }
  /** A calculation with one, two or three numbers. */
  private plain(n: Num, its: Column, how: How): Step {
    const [a, b, c] = [0, 1, 2].map((k) => (n.args[k] ? this.of(n.args[k]) : its)),
      [da, db, dc] = [0, 1, 2].map((k) => (n.args[k]?.shape > 1 ? AT_ONCE : 0));
    return ({ many }) => {
      for (let e = 0; e < n.shape; e++) {
        const [at, i, j, k] = [e * AT_ONCE, e * da, e * db, e * dc];
        for (let q = 0; q < many; q++) its[at + q] = how(a[i + q], b[j + q], c[k + q]);
      }
    };
  }
  /** Whatever isn't a calculation. */
  private special(n: Num, its: Column): Step {
    if (n.op === "squares") return this.around(n, its);
    const { state } = this.source,
      [first, second] = n.args.map((a) => this.of(a)),
      long = n.args[0]?.shape ?? 1;
    switch (n.op) {
      // a number of a row, or something about all of them
      case "sum":
      case "most": {
        const sum = n.op === "sum";
        return ({ many }) => {
          its.fill(sum ? 0 : -1e30, 0, many);
          for (let e = 0; e < long; e++)
            for (let q = 0, at = e * AT_ONCE; q < many; q++)
              its[q] = sum ? its[q] + first[at + q] : Math.max(its[q], first[at + q]);
        };
      }
      case "which":
        return ({ many }) => {
          for (let q = 0; q < many; q++) {
            let best = 0;
            its[q] = second[q];
            for (let e = 0; e < long; e++) if (first[e * AT_ONCE + q] > best) [best, its[q]] = [first[e * AT_ONCE + q], e];
          }
        };
      case "pick":
        return ({ many }) => its.set(first.subarray(n.data * AT_ONCE, n.data * AT_ONCE + many));
      case "choose":
        return ({ many }) => {
          for (let e = 0; e < n.shape; e++)
            for (let q = 0, at = n.args[1].shape > 1 ? e * AT_ONCE : 0; q < many; q++)
              its[e * AT_ONCE + q] = first[Math.min(Math.max(Math.trunc(second[at + q]), 0), long - 1) * AT_ONCE + q];
        };
      case "shift":
        return ({ many }) => {
          for (let e = 0; e < n.shape; e++) {
            const from = e + n.data,
              [row, at] = from >= 0 && from < long ? [first, from] : [second, n.args[1].shape > 1 ? e : 0];
            its.set(row.subarray(at * AT_ONCE, at * AT_ONCE + many), e * AT_ONCE);
          }
        };
      case "way":
        return () => its.fill(n.data[0][n.data[1]][this.at]);
      case "tick":
        return ({ many, time }) => {
          for (let q = 0; q < many; q++) its[q] = n.data ? time[q] % n.data : time[q];
        };
      case "luck":
        return ({ many, luck }) => {
          for (let e = 0; e < n.shape; e++)
            for (let q = 0; q < many; q++) its[e * AT_ONCE + q] = chance(luck[q], n.data + 1024 * e);
        };
      // where on its square a cell stands, seen from the middle
      case "inside":
        return ({ many, x, y }) => {
          const at = n.data === "x" ? x : y;
          for (let q = 0; q < many; q++) its[q] = at[q] - Math.floor(at[q]) - 0.5;
        };
      // what a cell has
      case "cell": {
        const [part, axis] = (n.data as string).split(".");
        return this.numbers(
          n,
          its,
          this.rows((f) => "cell" in f.lies && f.lies.cell === part),
          axis === "y" ? 1 : 0,
        );
      }
      case "gene":
        return this.numbers(
          n,
          its,
          this.source.inherited.get(n.data) ?? this.rows((f) => "gene" in f.lies && f.lies.gene === n.data),
        );
      case "tied":
        return this.numbers(
          n,
          its,
          this.rows((f) => "tie" in f.lies && f.lies.tie === n.data),
        );
      case "held": {
        const part = n.data[1],
          whose = (f: Field) => "carried" in f.lies && (f.lies.carried === part || f.lies.second === part),
          { second } = this.field(whose).lies as { second?: unknown }; // of a direction both numbers lie side by side
        return this.numbers(n, its, this.rows(whose), second === part ? 1 : 0, second ? 2 : 1);
      }
      // what lies at places
      case "square": {
        const { all, row } = this.rows((f) => "water" in f.lies && f.lies.water === n.data),
          square = this.square(n.args);
        return (t) => {
          for (let q = 0; q < t.many; q++)
            for (let e = 0, at = square(t, q) * row; e < n.shape; e++) its[e * AT_ONCE + q] = all[at + e];
        };
      }
      case "look": {
        const { all, row } = this.rows((f) => "water" in f.lies && f.lies.water === n.data),
          { side } = state,
          m = side - 1;
        return ({ many, x, y }) => {
          for (let q = 0; q < many; q++) {
            const v = x[q] + near(first[q]) - 0.5,
              w = y[q] + near(second[q]) - 0.5,
              [i, j] = [Math.floor(v), Math.floor(w)],
              [a, b] = [v - i, w - j],
              [up, down] = [(j & m) * side, ((j + 1) & m) * side],
              [left, right] = [i & m, (i + 1) & m];
            for (let e = 0; e < n.shape; e++) {
              const above = all[(up + left) * row + e] * (1 - a) + all[(up + right) * row + e] * a,
                below = all[(down + left) * row + e] * (1 - a) + all[(down + right) * row + e] * a;
              its[e * AT_ONCE + q] = above * (1 - b) + below * b;
            }
          }
        };
      }
      // how much there is of a word in the soup, or of everything besides some words
      case "much":
      case "strange": {
        const [words, amounts] = (["words", "amounts"] as const).map((what) =>
            this.rows((f) => "soup" in f.lies && f.lies.soup === n.data && f.lies.of === what),
          ),
          { row } = words,
          square = this.square(n.args.slice(1)),
          much = n.op === "much";
        return (t) => {
          for (let q = 0; q < t.many; q++) {
            const from = square(t, q) * row;
            for (let e = 0; e < n.shape; e++) {
              let sum = 0;
              for (let k = from; k < from + row && (words.all[k] || amounts.all[k]); k++) {
                let is = false;
                for (let w = much ? e : 0; w < (much ? e + 1 : long); w++) is ||= first[w * AT_ONCE + q] === words.all[k];
                if (is === much) sum += amounts.all[k];
              }
              its[e * AT_ONCE + q] = sum / 65536;
            }
          }
        };
      }
    }
    throw new Error(`Without a graphics card nobody can say what \`${n.op}\` is here.`);
  }
  /** A sum over the squares around. What is another number for each of them is worked out for one after the other. */
  private around(n: Num, its: Column): Step {
    const many = (n.data as Squares).x.length,
      [what] = n.args;
    this.times *= many;
    const inner = this.stepsFor(need([what]).filter(isBySquare)),
      each = this.of(what);
    this.times /= many;
    return (t) => {
      its.fill(0);
      for (this.at = 0; this.at < many; this.at++) {
        for (const step of inner) step(t);
        for (let e = 0; e < n.shape; e++) for (let q = 0, at = e * AT_ONCE; q < t.many; q++) its[at + q] += each[at + q];
      }
    };
  }
  private field(is: (f: Field) => boolean): Field {
    return this.source.form.find(is)!;
  }
  private rows(is: (f: Field) => boolean): Rows {
    return rowsOf(this.field(is), this.source);
  }
  /** Numbers that cells have: from the one with the number `from` in their row on, `step` places apart. */
  private numbers(n: Num, its: Column, { all, row, worth, at }: Rows, from = 0, step = 1): Step {
    return ({ many, who }) => {
      for (let e = 0; e < n.shape; e++)
        for (let q = 0, to = e * AT_ONCE; q < many; q++) {
          const v = all[(at ? at[who[q]] : who[q]) * row + from + e * step];
          its[to + q] = worth ? worth[v] : v;
        }
    };
  }
  /** The square so far from where somebody is. */
  private square(away: Num[]): (t: Turn, q: number) => number {
    const { side } = this.source.state,
      m = side - 1,
      [dx, dy] = away.map((a) => this.of(a));
    return ({ x, y }, q) =>
      (Math.floor(y[q] + (dy ? near(dy[q]) : 0)) & m) * side + (Math.floor(x[q] + (dx ? near(dx[q]) : 0)) & m);
  }
}
/** Nobody looks farther than that. */
const near = (v: number) => Math.min(Math.max(v, -8), 8);
