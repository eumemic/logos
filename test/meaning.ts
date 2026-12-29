// What laws mean: works out a step of a world without any program for a card, straight from what laws.ts makes of a text, one number after the other, as plainly as possible.
// It knows nothing of how wgsl.ts writes programs, so a mistake there shows: then the two come to different results. A mistake in laws.ts doesn't.
// It calculates with more digits than a card, so results are only nearly the same. How genes are copied with mistakes and how a soup is stirred, it doesn't know.
import { Carried, node, num, Water } from "../src/graph.ts";
import type { Gene, Net, Num, Rule, XY } from "../src/graph.ts";
import { hash } from "../src/math.ts";
import type { Field, State } from "../src/state.ts";
import type { WorldRule } from "../src/wgsl.ts";

interface Weights {
  units: number[];
  senses: number[];
  loops: number[];
  says: number[];
  bias: number[];
}
export interface Cell {
  key: number;
  age: number;
  x: number;
  y: number;
  speed: { x: number; y: number };
  energy: number;
  /** What it carries and what it has inherited, always as a row. */
  has: Map<Carried | Gene, number[]>;
  nets: Map<Net, Weights>;
}
interface Word {
  word: number;
  much: number;
  /** Where it lies. */
  at: number;
}
/** A world at one moment. */
export interface Moment {
  time: number;
  seed: number;
  side: number;
  /** For each water its numbers, those of a square side by side. */
  water: Map<Water, Float64Array>;
  soup: Word[][];
  cells: Cell[];
}
type Value = number | boolean | (number | boolean)[];

/** A state in this form. */
export function moment(form: Field[], state: State): Moment {
  const { side, time, seed } = state,
    out: Moment = { side, time, seed: seed ?? 0, water: new Map(), soup: [], cells: [] };
  out.cells = Array.from({ length: state.cells }, () => ({
    ...{ key: 0, age: 0, x: 0, y: 0, speed: { x: 0, y: 0 }, energy: 0 },
    has: new Map(),
    nets: new Map(),
  }));
  for (const { name, lies } of form) {
    const { data } = state.lists[name],
      n = data.length / (name.startsWith("place.") ? side ** 2 : state.cells || 1),
      of = (i: number) => Array.from(data.subarray(i * n, (i + 1) * n));
    if ("water" in lies) out.water.set(lies.water, Float64Array.from(data));
    else if ("soup" in lies)
      for (let s = 0; s < side ** 2; s++)
        of(s).forEach((v, k) => {
          const w = ((out.soup[s] ??= [])[k] ??= { word: 0, much: 0, at: s * n + k });
          w[lies.of === "words" ? "word" : "much"] = v;
        });
    else
      out.cells.forEach((cell, i) => {
        const v = of(i);
        if ("gene" in lies) cell.has.set(lies.gene, v);
        else if ("net" in lies) {
          if (!cell.nets.has(lies.net)) cell.nets.set(lies.net, { units: [], senses: [], loops: [], says: [], bias: [] });
          cell.nets.get(lies.net)![lies.of] = v;
        } else if ("carried" in lies) {
          const half = (k: number) => v.filter((_, j) => j % 2 === k);
          cell.has.set(lies.carried, lies.second ? half(0) : v);
          if (lies.second) cell.has.set(lies.second, half(1));
        } else if (!("cell" in lies)) return;
        else if (lies.cell === "place") [cell.x, cell.y] = v;
        else if (lies.cell === "speed") [cell.speed.x, cell.speed.y] = v;
        else if (lies.cell === "age" || lies.cell === "key" || lies.cell === "energy") cell[lies.cell] = v[0];
      });
  }
  // A soup ends at the first place that is empty
  out.soup = out.soup.map((all) => {
    const end = all.findIndex((w) => !w.word && !w.much);
    return end < 0 ? all : all.slice(0, end);
  });
  return out;
}

/** What is given, taken and put down is counted in such parts. */
const ONE = 65536;
/** What goes into a net keeps 12 bits, so that no card has to round when it is multiplied by a gene. */
const twelve = (v: number): number => {
  FLOAT[0] = v;
  BITS[0] &= 0xfffff000;
  return Math.abs(v) < 1e-20 ? 0 : FLOAT[0];
};
const FLOAT = new Float32Array(1),
  BITS = new Uint32Array(FLOAT.buffer);
const chance = (luck: number, k: number): number => (hash((luck ^ Math.imul(k, 0x9e3779b1)) >>> 0) >>> 8) / 2 ** 24,
  stored = (v: number): number => (Math.abs(v) < 1e-30 ? 0 : Math.fround(v)),
  clamp = (v: number, low: number, high: number): number => Math.min(Math.max(v, low), high),
  near = (v: number): number => clamp(v, -8, 8);

/** What calculations mean, for one number at a time. WHOLE: where whole numbers are different. */
const PLAIN: Record<string, (...x: any[]) => number | boolean> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => (b !== 0 ? a / b : a > 0 ? 1e30 : -1e30),
  min: Math.min,
  max: Math.max,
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
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b,
  "==": (a, b) => a === b,
  "!=": (a, b) => a !== b,
  "&": (a, b) => a && b,
  "|": (a, b) => a || b,
  "!": (a) => !a,
  where: (yes, a, b) => (yes ? a : b),
  whole: (a) => clamp(Math.trunc(a), 0, 4294967040),
  real: (a) => Number(a),
  ones: (a) => a.toString(2).replaceAll("0", "").length,
  lowest: (a) => (a ? 31 - Math.clz32(a & -a) : 32),
  highest: (a) => (a ? 31 - Math.clz32(a) : 32),
  bit: (a) => (1 << (a & 31)) >>> 0,
};
const WHOLE: Record<string, (...x: any[]) => number> = {
  "+": (a, b) => (a + b) >>> 0,
  "-": (a, b) => (a - b) >>> 0,
  "*": (a, b) => Math.imul(a, b) >>> 0,
  "&": (a, b) => (a & b) >>> 0,
  "|": (a, b) => (a | b) >>> 0,
  "^": (a, b) => (a ^ b) >>> 0,
  "<<": (a, b) => (a << (b & 31)) >>> 0,
  ">>": (a, b) => a >>> (b & 31),
  "!": (a) => ~a >>> 0,
};
/** One number of a row, or the number itself. */
const of = (v: Value, e: number): any => (Array.isArray(v) ? v[e] : v);
/** What a Num is worth, if `f` says it for each place of its row. */
const row = (n: Num, f: (e: number) => number | boolean): Value =>
  n.shape > 1 ? Array.from({ length: n.shape }, (_, e) => f(e)) : f(0);
const pair = (off?: XY | null): Num[] => (off ? [off.x, off.y] : []);
/** Which part of what is there a cell wants, as something that can be added up: together they leave exp(-sum) of it. */
const eagerly = (part: number, roll: number): number =>
  Math.floor(Math.min(-Math.log(Math.max(1 - part, 1e-30)), 7) * 4096 + roll);
/** Everything that these Nums depend on. */
function everything(ends: Num[]): Num[] {
  const seen = new Set<Num>(),
    go = (n: Num) => {
      if (seen.has(n)) return;
      seen.add(n);
      n.args.forEach(go);
    };
  ends.forEach(go);
  return [...seen];
}

/** What isn't a calculation. s: the step, with the cell or the square whose turn it is. */
const SPECIAL: Record<string, (s: Step, n: Num) => Value> = {
  table: (_, n) => n.data,
  index: (_, n) => row(n, (e) => e),
  tick: (s) => s.time,
  rate: (s) => s.world.rate,
  luck: (s, n) => row(n, (e) => chance(s.luck, n.data + 1024 * e)),
  every: (s, n) => (s.time + (s.cell.key >>> 4)) % n.data === 0,
  // rows
  sum: (s, n) => s.row(n.args[0]).reduce((a, b) => a + b, 0),
  most: (s, n) => Math.max(...s.row(n.args[0])),
  which(s, n) {
    let best = 0,
      which = s.number(n.args[1]);
    s.row(n.args[0]).forEach((v, e) => {
      if (stored(v) > best) [best, which] = [stored(v), e];
    });
    return which;
  },
  pick: (s, n) => s.row(n.args[0])[n.data],
  choose(s, n) {
    const all = s.row(n.args[0]),
      k = s.value(n.args[1]);
    return row(n, (e) => all[clamp(Math.trunc(of(k, e)), 0, all.length - 1)]);
  },
  shift(s, n) {
    const [all, edge] = [s.row(n.args[0]), s.value(n.args[1])];
    return row(n, (e) => all[e + n.data] ?? of(edge, e));
  },
  // a cell
  cell: ({ cell }, n) =>
    n.data === "speed.x" ? cell.speed.x : n.data === "speed.y" ? cell.speed.y : cell[n.data as "energy" | "age"],
  gene: (s, n) => row(n, (e) => s.cell.has.get(n.data)![e]),
  held: (s, n) => row(n, (e) => s.cell.has.get(n.data[1])![e]),
  net: (s, n) => s.think(n),
  said(s, n) {
    s.value(n.args[0]);
    return s.told.get(n.data[0])?.[n.data[1]] ?? row(n, () => 0);
  },
  // places. here: what lies there when places follow their law
  spot: (s, n) => s.place[n.data as "x" | "y"] - s.side / 2,
  same: (s, n) => s.there(n.args) === s.own,
  here(s, n) {
    const q = s.there(n.args);
    return row(n, (e) => s.lying.get(n.data)![q * n.data.n + e]);
  },
  square(s, n) {
    const q = s.there(n.args);
    return row(n, (e) => s.water.get(n.data)![q * n.data.n + e]);
  },
  look: (s, n) => row(n, (e) => s.between(n.data, e, s.limit(s.number(n.args[0])), s.limit(s.number(n.args[1])))),
  total: (s, n) => s.totals[n.data][s.there(n.args)] / ONE,
  caught: (s, n) => s.caught(n),
  // the soup
  much(s, n) {
    const word = s.value(n.args[0]),
      all = s.soup[s.there(n.args.slice(1))];
    return row(n, (e) => all.reduce((sum, w) => sum + (w.word === of(word, e) ? w.much : 0), 0) / ONE);
  },
  strange(s, n) {
    const known = [s.value(n.args[0])].flat();
    return s.soup[s.own].reduce((sum, w) => sum + (known.includes(w.word) ? 0 : w.much), 0) / ONE;
  },
  scoop: (s, n) => s.scooped(n),
};

/** Something that a cell gives to a place: much of it, or for each number of a row another one. */
type Gift = [to: Water, much: Num | ((e: number) => number), at: XY | null];

/** One step of a world. */
export class Step {
  world: WorldRule;
  side: number;
  time: number;
  seed: number;
  water: Map<Water, Float64Array>;
  soup: Word[][];
  given: Map<Water, Float64Array>;
  before: Moment;
  born = 0;
  // whose turn it is
  cell!: Cell;
  own = 0;
  place = { x: 0, y: 0 };
  luck = 0;
  known = new Map<Num, Value>();
  told = new Map<Net, Record<string, Value>>();
  thought: [Net, number[]][] = [];
  // what all have asked for
  totals: Float64Array[] = [];
  rounds = new Map<number, number>();
  wishes = new Map<Num, Float64Array>();
  eager = new Map<number, number>();
  lying = new Map<Water, Float64Array>();
  /** How far one may look. */
  limit: (v: number) => number = near;
  constructor(world: WorldRule, before: Moment) {
    this.world = world;
    this.before = before;
    this.side = before.side;
    this.time = before.time;
    this.seed = before.seed;
    this.water = before.water;
    this.soup = before.soup;
    this.given = new Map([...before.water].map(([w, all]) => [w, new Float64Array(all.length)]));
  }
  /** What the world is like after it, except for the soup. */
  go(): Moment {
    const { side, seed, soup } = this,
      cells = this.before.cells.map(copy);
    this.ask(cells);
    const all = this.divide(this.live(cells));
    this.time++;
    this.flow();
    return { side, seed, soup, time: this.time, water: this.water, cells: all };
  }

  // --- what a Num is worth for the cell or the square whose turn it is

  value(n: Num): Value {
    if (n.op === "const") return n.data;
    if (!this.known.has(n)) this.known.set(n, this.work(n));
    return this.known.get(n)!;
  }
  number(n: Num): number {
    return Number(this.value(n));
  }
  row(n: Num): number[] {
    return [this.value(n)].flat().map(Number);
  }
  work(n: Num): Value {
    const how = (n.kind === "i" && WHOLE[n.op]) || PLAIN[n.op];
    if (how) {
      const args = n.args.map((a) => this.value(a));
      return row(n, (e) => how(...args.map((a) => of(a, e))));
    }
    if (!SPECIAL[n.op]) throw new Error(`Nobody has said what "${n.op}" means.`);
    return SPECIAL[n.op](this, n);
  }

  // --- places

  squareAt(x: number, y: number): number {
    const wrap = (v: number) => ((Math.floor(v) % this.side) + this.side) % this.side;
    return wrap(y) * this.side + wrap(x);
  }
  /** The square so far from where one is, or without a distance the own one. */
  there(args: Num[]): number {
    if (args.every((a) => a.constant && a.data === 0)) return this.own;
    const [x, y] = args.map((a) => this.limit(this.number(a)));
    return this.squareAt(this.place.x + x, this.place.y + y);
  }
  /** How much there is at a place between squares, from the four around it. */
  between(water: Water, e: number, dx: number, dy: number): number {
    const x = this.place.x + dx - 0.5,
      y = this.place.y + dy - 0.5,
      [a, b] = [x - Math.floor(x), y - Math.floor(y)],
      on = (i: number, j: number) => this.water.get(water)![this.squareAt(x + i, y + j) * water.n + e];
    return (on(0, 0) * (1 - a) + on(1, 0) * a) * (1 - b) + (on(0, 1) * (1 - a) + on(1, 1) * a) * b;
  }
  /** From now on it is this square's turn. */
  on(own: number): void {
    this.own = own;
    this.luck = hash((own ^ hash((this.time ^ hash(this.seed)) >>> 0)) >>> 0);
    this.place = { x: (own % this.side) + 0.5, y: Math.floor(own / this.side) + 0.5 };
    this.known = new Map();
  }
  /** What lies at places fades, gets what cells have given, changes by its own law, and spreads. */
  flow(): void {
    const { law } = this.world,
      spot = (name: string) => node("spot", [], 1, "f", name),
      laws = [...this.water.keys()].map((water): [Water, Num] => {
        const here = node("here", [], water.n, "f", water),
          light = water.light && num(water.light(here, spot("x"), spot("y")));
        return [water, (law ? law.get(water) : light) ?? here];
      }),
      after = new Map<Water, Float64Array>();
    for (const [water] of laws) {
      const given = this.given.get(water)!,
        now = this.water.get(water)!.map((v, k) => v * (1 - water.fade[k % water.n]) + given[k] / ONE);
      this.lying.set(water, law ? now.map((v) => Math.max(v, 0)) : now);
      after.set(water, new Float64Array(now.length));
    }
    this.limit = (v) => v; // places may look as far as they like: what one gives, another one has to work out, too
    for (let q = 0; q < this.side ** 2; q++) {
      this.on(q);
      for (const [water, v] of laws)
        for (let e = 0; e < water.n; e++) after.get(water)![q * water.n + e] = stored(Math.max(of(this.value(v), e), 0));
    }
    this.limit = near;
    for (const water of this.water.keys())
      for (let round = 0; round < water.rounds; round++) after.set(water, this.spread(water, after.get(water)!));
    this.water = after;
  }
  spread(water: Water, from: Float64Array): Float64Array {
    return from.map((here, k) => {
      const e = k % water.n,
        q = Math.floor(k / water.n),
        x = q % this.side,
        y = Math.floor(q / this.side),
        v = (i: number, j: number) => from[this.squareAt(x + i, y + j) * water.n + e],
        sides = v(-1, 0) + v(1, 0) + v(0, -1) + v(0, 1),
        corners = v(-1, -1) + v(1, -1) + v(-1, 1) + v(1, 1);
      return stored(Math.max(here + water.spread[e] * (4 * sides + corners - 20 * here) * 0.2, 0));
    });
  }

  // --- cells

  /** From now on it is this one's turn. `births`: whether it is about dividing; that has other luck. */
  be(cell: Cell, births = false): void {
    this.cell = cell;
    this.luck = hash((cell.key ^ hash((this.time ^ hash((births ? this.seed ^ 77 : this.seed) >>> 0)) >>> 0)) >>> 0);
    this.place = cell;
    this.own = this.squareAt(cell.x, cell.y);
    this.known = new Map();
    this.told = new Map();
    this.thought = [];
  }
  /** A net thinks: its units hear the senses and what all units have said last, and what it says comes from its units. */
  think(n: Num): number {
    const [net, inputs] = n.data as [Net, [number, boolean][]],
      [when, ...args] = n.args,
      w = this.cell.nets.get(net)!;
    if (!this.value(when)) return 0;
    const many = net.size ? Math.trunc(clamp(this.cell.has.get(net.size)![0], 1, net.units)) : net.units,
      senses = this.senses(net, inputs, args),
      heard = (weights: number[], from: number, all: number[]) =>
        all.reduce((sum, v, k) => sum + weights[from + k] * twelve(v), 0),
      last = w.units.map((v, u) => (u < many ? v : 0)),
      now = last.map((_, u) =>
        u < many ? Math.tanh(heard(w.senses, u * net.senses, senses) + heard(w.loops, u * net.units, last)) : 0,
      );
    this.thought.push([net, now]);
    let first = 0;
    const told: Record<string, Value> = {};
    for (const [name, size] of Object.entries(net.says)) {
      const all = Array.from({ length: size }, (_, r) => w.bias[first + r] + heard(w.says, (first + r) * net.units, now));
      told[name] = size > 1 ? all : all[0];
      first += size;
    }
    this.told.set(net, told);
    return 1;
  }
  /** What reaches a net. Senses can be closed by genes, but not those that are always the same. */
  senses(net: Net, inputs: [number, boolean][], args: Num[]): number[] {
    const all: number[] = Array(net.senses).fill(0);
    let k = 0;
    for (const [at, paired] of inputs)
      for (let p = 0; p < (paired ? 2 : 1); p++) {
        const arg = args[k++];
        for (let e = 0; e < arg.shape; e++) {
          const to = at + (paired ? 2 * e + p : e),
            closed = net.held && !arg.constant && this.cell.has.get(net.held)![to] < 0;
          all[to] = closed ? 0 : Number(of(this.value(arg), e));
        }
      }
    return all;
  }

  // --- asking: in the first round what depends on nobody else, then what depends on what others have put down in the round before

  roundOf(ends: Num[]): number {
    return Math.max(0, ...everything(ends).map((n) => (n.op === "total" ? 1 + this.roundOfTotal(n.data) : 0)));
  }
  roundOfTotal(k: number): number {
    const [much, off] = this.world.lives.rule.totals[k];
    if (!this.rounds.has(k)) this.rounds.set(k, this.roundOf([much, ...pair(off)]));
    return this.rounds.get(k)!;
  }
  ask(cells: Cell[]): void {
    const { totals, takes, scoops } = this.world.lives.rule,
      wanted = [...takes, ...scoops].map((t): [Num, number] => [t, this.roundOf(t.args)]),
      last = Math.max(0, ...totals.map((_, k) => this.roundOfTotal(k)), ...wanted.map(([, round]) => round));
    this.totals = totals.map(() => new Float64Array(this.side ** 2));
    this.wishes = new Map(takes.map((t) => [t, new Float64Array(this.side ** 2 * t.shape)]));
    for (let round = 0; round <= last; round++)
      for (const cell of cells) {
        this.be(cell);
        totals.forEach(([much, off], k) => {
          if (this.roundOfTotal(k) === round) this.totals[k][this.there(pair(off))] += Math.round(this.number(much) * ONE);
        });
        for (const [t, when] of wanted) if (when === round) this.wish(t);
      }
  }
  /** How eagerly the cell wants something from a square. */
  eagerness(t: Num, e: number): number {
    const k = this.world.lives.rule.takes.indexOf(t);
    return Math.max(eagerly(of(this.value(t.args[0]), e), chance(this.luck, 500 + k + 1024 * e)), 0);
  }
  wish(t: Num): void {
    if (t.op === "scoop") {
      const [word, part] = t.args.map((a) => this.number(a));
      for (const w of this.soup[this.own])
        if (w.word === word) this.eager.set(w.at, (this.eager.get(w.at) ?? 0) + eagerly(part, 0.5));
      return;
    }
    const q = this.there(t.args.slice(1));
    for (let e = 0; e < t.shape; e++) this.wishes.get(t)![q * t.shape + e] += this.eagerness(t, e);
  }
  /** What a cell gets: all together leave exp(-sum) of what is there, and each has the share of the rest that it has in the sum. */
  caught(t: Num): Value {
    const q = this.there(t.args.slice(1)),
      k = 600 + this.world.lives.rule.takes.indexOf(t);
    return row(t, (e) => {
      const mine = this.eagerness(t, e),
        all = this.wishes.get(t)![q * t.shape + e],
        have = this.water.get(t.data[0])![q * t.data[0].n + e] * ONE;
      if (!mine) return 0;
      const share = (have * (1 - Math.exp(-all / 4096)) * mine) / all;
      return Math.min(Math.floor(share + chance(this.luck, k + 1024 * e)), Math.floor(have)) / ONE;
    });
  }
  scooped(t: Num): number {
    const [word, part] = t.args.map((a) => this.number(a)),
      mine = eagerly(part, 0.5);
    if (!mine) return 0;
    return this.soup[this.own].reduce((sum, w) => {
      const all = this.eager.get(w.at)!;
      return w.word === word ? sum + (w.much * (1 - Math.exp(-all / 4096)) * mine) / all / ONE : sum;
    }, 0);
  }

  // --- living

  live(cells: Cell[]): Cell[] {
    const { rule, sets } = this.world.lives,
      after: Cell[] = [];
    for (const cell of cells) {
      this.be(cell);
      this.give([...rule.gives, ...this.taken(rule)]);
      const dead = this.value(rule.dies),
        next = copy(cell);
      next.age++;
      for (const net of rule.nets) this.value(net);
      for (const [net, units] of this.thought) next.nets.get(net)!.units = units;
      this.put(next, sets);
      if (!dead) after.push(this.moved(next, next.speed));
    }
    return after;
  }
  moved(cell: Cell, { x, y }: { x: number; y: number }): Cell {
    const inside = (v: number) => v - Math.floor(v / this.side) * this.side;
    return { ...cell, x: inside(cell.x + near(x)), y: inside(cell.y + near(y)) };
  }
  /** What has been taken from places is no longer there. It is less by as much as is left of it after fading, because fading comes later. */
  taken({ takes }: Rule): Gift[] {
    return takes.map((t) => [
      t.data[0],
      (e) => -of(this.value(t), e) * (1 - t.data[0].fade[e]),
      t.args.length > 1 ? ({ x: t.args[1], y: t.args[2] } as XY) : null,
    ]);
  }
  /** Hands gifts over to places. What goes to the same square is added up before it is rounded, by chance if it is something that mustn't get lost. */
  give(gifts: Gift[]): void {
    let number = 9000;
    for (const water of this.water.keys()) {
      const its = gifts.filter(([to, much]) => to === water && (typeof much !== "function" || water.fade.some((f) => f !== 1))),
        same = Map.groupBy(its, ([, , off]) => String(pair(off).map((n) => n.id)));
      for (const all of same.values()) {
        const q = this.there(pair(all[0][2]));
        number++;
        for (let e = 0; e < water.n; e++) {
          const much = ([, v]: Gift): number => Number(typeof v === "function" ? v(e) : of(this.value(v), e)),
            sum = all.reduce((t, gift) => t + much(gift), 0) * ONE,
            roll = chance(this.luck, number + 1024 * e);
          this.given.get(water)![q * water.n + e] += water.kept.includes(e) ? Math.floor(sum + roll) : Math.round(sum);
        }
      }
    }
  }
  /** Gives a cell what it is to have. All of it is worked out before anything is stored. */
  put(cell: Cell, sets: Map<string, Num | XY>): void {
    const all = [...sets].map(([name, v]) => ({
      name,
      now: v && "x" in v ? { x: this.number(v.x), y: this.number(v.y) } : this.row(v as Num),
    }));
    for (const { name, now } of all) {
      if (!Array.isArray(now)) cell.speed = now;
      else if (name === "energy") cell.energy = now[0];
      else {
        const part = [...cell.has.keys()].find((p) => p.name === name)!;
        cell.has.set(part, now.length < part.n ? Array(part.n).fill(now[0]) : now);
      }
    }
  }

  // --- births, from what cells carry once they have lived, and where they have gone

  divide(cells: Cell[]): Cell[] {
    const { rule, when, away, mine, child } = this.world.splits,
      ready = cells.filter((cell) => (this.be(cell, true), this.value(when))),
      free = this.world.cells - Math.min(cells.length, this.world.cells),
      born: Cell[] = [];
    const mothers = new Map<Cell, Cell>();
    for (const mother of ready) {
      this.be(mother, true);
      if (chance(this.luck, 9000) * ready.length >= free) continue; // no room
      this.give(rule.gives);
      const daughter = this.moved(copy(mother), { x: this.number(away.x), y: this.number(away.y) }),
        after = copy(mother);
      daughter.age = 0;
      daughter.key = Math.max(hash((this.luck ^ 0x6b6579) >>> 0), 1);
      this.put(after, mine);
      this.put(daughter, child);
      mothers.set(mother, after);
      born.push(daughter);
    }
    this.born = born.length;
    return [...cells.map((cell) => mothers.get(cell) ?? cell), ...born];
  }
}
const copy = (cell: Cell): Cell => ({
  ...cell,
  has: new Map([...cell.has].map(([k, v]) => [k, [...v]])),
  nets: new Map([...cell.nets].map(([k, v]) => [k, { ...v, units: [...v.units] }])),
});

/** What is different, and how often: ["energy of 12 of 600 cells"]. A few always are, and aren't told: where a number lies close to a limit, rounding decides on which side. */
export function differences(a: Moment, b: Moment): string[] {
  const close = (x: number, y: number, least: number, part: number) => Math.abs(x - y) < part * (least + Math.abs(x)),
    round = (d: number) => Math.min(Math.abs(d), a.side - Math.abs(d)),
    out: string[] = [],
    theirs = Map.groupBy(b.cells, (c) => c.key),
    pairs: [Cell, Cell][] = [];
  let missing = Math.abs(a.cells.length - b.cells.length);
  for (const [key, [x, twin]] of Map.groupBy(a.cells, (c) => c.key)) {
    const [y] = theirs.get(key) ?? [];
    if (twin) continue; // keys are drawn by chance
    if (y) pairs.push([x, y]);
    else missing++;
  }
  const tell = (what: string, odd: number, of: number, most: number) => {
      if (odd > most) out.push(`${what}: ${odd} of ${of}`);
    },
    cells = (what: string, same: (x: Cell, y: Cell) => boolean) =>
      tell(what, pairs.filter(([x, y]) => !same(x, y)).length, pairs.length, Math.max(2, 0.004 * pairs.length));
  tell("cells that are missing", missing, a.cells.length, Math.max(2, 0.004 * a.cells.length));
  cells("age", (x, y) => x.age === y.age);
  cells("energy", (x, y) => close(x.energy, y.energy, 0.01, 0.01));
  cells("place", (x, y) => Math.max(round(x.x - y.x), round(x.y - y.y)) < 2e-3);
  cells("speed", (x, y) => Math.max(Math.abs(x.speed.x - y.speed.x), Math.abs(x.speed.y - y.speed.y)) < 2e-3);
  for (const part of a.cells[0]?.has.keys() ?? []) {
    const [least, much] = part instanceof Carried ? [0.1, 0.01] : [1, 0.002];
    cells(part.name, (x, y) => x.has.get(part)!.every((v, k) => close(v, y.has.get(part)![k], least, much)));
  }
  for (const net of a.cells[0]?.nets.keys() ?? [])
    cells(net.name, (x, y) => x.nets.get(net)!.units.every((v, k) => close(v, y.nets.get(net)!.units[k], 1, 1e-3)));
  for (const [water, all] of a.water) {
    const other = b.water.get(water)!;
    tell(`place ${water.name}`, all.filter((v, k) => !close(v, other[k], 0.01, 2e-3)).length, all.length, 0.001 * all.length);
  }
  return out;
}
