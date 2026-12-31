// What the laws of a world mean: names, kinds of values, conditions, arrows. The rule is gone through once with stand-ins for numbers (graph.ts). Out comes what wgsl.ts needs, and which lists a state of this world has (form), or all mistakes
// with the lines in which they are.
import {
  add,
  afresh,
  bySquare,
  calc,
  Carried,
  DEEPEST,
  div,
  does,
  each,
  EFFORT,
  fromBelow,
  Gene,
  isBySquare,
  isThere,
  length,
  listed,
  max,
  mul,
  need,
  Net,
  nobody,
  node,
  pick,
  Num,
  num,
  overSquares,
  pay,
  real,
  remembering,
  Rule,
  seen,
  shifted,
  Soup,
  spotAt,
  squaresWithin,
  sub,
  sum,
  TooDeep,
  told as saidThere,
  TooMuch,
  TURNED,
  unit,
  Water,
  wayThere,
  wayTo,
  where,
  whole,
  XY,
} from "./graph.ts";
import type { Squares } from "./graph.ts";
import { goesThere, myPart, resolved, settle } from "./flows.ts";
import { ALL_AROUND, Mistake, nearest, parse, split as cut, table, told } from "./parse.ts";
import type { At, Declared, Expr, Of, Prop, SideText, Statement } from "./parse.ts";
import type { Arrow, Side } from "./flows.ts";
import type { Divided, WorldRule } from "./wgsl.ts";
import { asNumber, middle, wrongKnobs } from "./knobs.ts";
import type { Knobs, Range } from "./knobs.ts";
import { Misfits } from "./state.ts";
import type { Field, Kind } from "./state.ts";
import type { CompileOptions, Thing } from "./compile.ts";
import { apart, bounds, depends, picked, rebuilt } from "./pairs.ts";
import { meanings } from "./prelude.ts";
import type { Meaning } from "./prelude.ts";
import { ELSEWHERE, functions, LATER, left, power, values } from "./words.ts";
import type { Call } from "./words.ts";
import { cellColour, placeColour } from "./look.ts";
import { facts, fixed } from "./facts.ts";

export const REACH = 8; // squares: how far from its place a cell or a place may look and act
/** All that is wrong with a text. The message shows each mistake with its line. */
export class Mistakes extends Error {
  list: Mistake[];
  constructor(list: Mistake[], text: string, file: string) {
    super(told(list, text, file));
    this.list = list;
  }
}
/** So many expressions are worked out at most: the worlds that there are needed a few hundred, and without a limit twenty short lines could keep the compiler busy for hours. */
const ENOUGH = 200_000;
/** So deep parts of calculations can lie within one another, those of formulas that they use, too. */
const WITHIN = 400;
/** So many mistakes are told at once. */
const MANY = 40;
/** So many numbers can be known of a single other cell, and so many different amounts can be taken from it. All cells have to put them down in every step. */
const KNOWN = 64;
/** Can this cell be the daughter, or the cell itself? (Whatever else stands in a condition for it doesn't matter.) */
const [isDaughter, isItself] = ["born", "me"].map((op) => {
  const can: (who: Num) => boolean = fromBelow((who) => who.op === op || (who.op === "where" && who.args.slice(1).some(can)));
  return can;
});
/** Is there somebody? A daughter and her mother always are. (Nobody has to look for that where she comes to lie: it is only known when everything else has been worked out.) */
const isSomebody: (who: Num) => Num = remembering((who) =>
  !isDaughter(who) && !isItself(who)
    ? isThere(who)
    : who.op === "where"
      ? where(who.args[0], isSomebody(who.args[1]), isSomebody(who.args[2]))
      : num(true),
);
/** Does this depend on what a cell really gets? */
const isGot: (v: Num) => boolean = fromBelow((v) => ["scoop", "caught"].includes(v.op) || v.args.some(isGot));
class TooFar extends Mistake {} // something lies farther away than anybody looks
class Skip extends Error {} // something that depends on a mistake that has been reported already
/** What is said if too many calculations build on one another. */
export const tooDeep = (at?: At): Mistake =>
  new Mistake(
    `Too much builds on one another here: ${DEEPEST.toLocaleString("en")} calculations are the most, each of which needs the one before.`,
    at ?? NAMED.at,
    "Let cells remember something in between, and go on with it in the next step. (Arrows from the same amount, or to it, build on one another, too.)",
  );
/** What is said if there is too much of everything together. */
const TOO_MUCH = [
  "Too much has to be worked out for these laws.",
  "Formulas that use other formulas several times double with each one. Give what lies in between a name below `each step`, or in the law of places: there it is worked out only once. Arrows between parts of rows count once for each place, and near(8) for all 197 squares.",
] as const;
export const tooMuch = (at?: At): Mistake => new Mistake(TOO_MUCH[0], at ?? NAMED.at, TOO_MUCH[1]);
/** What is said about anything else that goes wrong here: that is a fault of the compiler, and no laws should ever come to this. `cause`: what has gone wrong. */
export const fault = (e: unknown, at?: At): Mistake =>
  Object.assign(
    new Mistake(
      `The compiler has a fault here: ${(e as Error).message}`,
      at ?? NAMED.at,
      "That isn't your mistake. Write it in another way, and tell us, please: https://github.com/eumemic/logos/issues",
    ),
    { cause: e },
  );
const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
  amount = (n: number, what: string) => `${COUNT[n] ?? n} ${what}${n === 1 ? "" : "s"}`;

const SETTINGS: Record<string, { from: number; to: number; says: string }> = table({
  room: { from: 0.001, to: 60, says: "for how many cells there is room, on a square on the average" },
  mutation: { from: 0, to: 1, says: "how often a gene changes when it is copied, and by how much: 5% by 0.3" },
  swap: { from: 0, to: 0.5, says: "how often two places of a row are exchanged in all genes that have one number for each" },
  rounds: { from: 1, to: 32, says: "in how many rounds amounts spread in a step (usually worked out)" },
});
/** Those that only say something about cells. */
const CELLS_ONLY = ["room", "mutation", "swap"];
/** Settings of worlds from before, and where that belongs now. */
const ELSEWHERE_NOW: Record<string, string> = table({
  side: "How large a world is stands in its state: the laws are the same for all sizes.",
  first: "How many cells there are at the beginning stands in the state from which a world goes on.",
  rest: "What happens before the first cells come is up to whoever makes the first state.",
  small: "How large a world is stands in its state: the laws are the same for all sizes.",
});
/** What every cell has without being told, and how that is called in a state. */
export const EVERY_CELL: Record<string, string> = table({
  place: "where a cell is",
  speed: "where it goes",
  age: "how many steps it has lived",
  key: "what its luck is drawn from",
  kin: "the mark by which relatives look alike",
  birth: "which of the births in its state led to it, if there are any",
});

type Fail = (text: string, at?: At, hint?: string) => never;
/** What a name stands for. */
interface Base {
  name: string;
  /** Where it is declared. */
  at: At;
  inside: "cell" | "place" | null;
}
type Here = { at: At };
/** Where a name gets a value: with `=`, as a function, as the name of an arrow, or by a net. */
type Valued = { name: string; at: At; by: "=" | "()" | "->" | "net" };
type Worth = Num | ((word: Num) => Num);
interface Plain extends Base {
  what: "knob" | "constant";
  value: number;
}
/** The name of a place in a row. Several rows can have the same one. */
interface Element extends Base {
  what: "element";
  rows: { row: string; k: number }[];
}
interface Formula extends Partial<Base> {
  what: "formula";
  params: { name: string; at: At }[] | null;
  value: Expr;
  /** Where it was written, for a function that is only known in a step. */
  env?: Env;
}
interface AtPlaces extends Base {
  what: "water";
  water: Water;
  n: number;
  /** What the places of a row are called, if they have names. */
  names?: string[];
  kept: boolean;
  worth: Num;
}
interface InSoup extends Base {
  what: "soup";
  soup: Soup;
  n: number;
  worth: Worth;
}
interface Own extends Base {
  what: "own";
  n: number;
  names?: string[];
  /** The first single amount lies in the cell itself, all others in what it carries. */
  slot: boolean;
  carried: Carried | null;
  kept: boolean;
  worth: Num;
}
interface Inherited extends Base {
  what: "gene";
  gene: Gene;
  n: number;
  names?: string[];
  /** If it is a table: how many rows it has, with `n` numbers each, and what they are called. */
  rows?: { n: number; names?: string[] };
  of?: string;
  whole: boolean;
}
/** A side of an arrow, where it can also be about a part of a row: these places. */
type PartSide = Omit<Side, "pick"> & { pick?: (Side["pick"] & { part?: number[] }) | null };
type Table = Inherited & { rows: { n: number; names?: string[] } };
interface Remembered extends Base {
  what: "memory";
  n: number;
  names?: string[];
  type: "number" | "word" | "truth" | "pair" | "cell";
  angle: boolean;
  carried: Carried;
  /** The second number of a direction. */
  second: Carried | null;
}
type Entry =
  | Plain
  | Element
  | Formula
  | AtPlaces
  | InSoup
  | Own
  | Inherited
  | Remembered
  | { what: "broken"; name?: string; at?: At; inside?: null };
/** What has been worked out in a block. */
interface Var {
  value?: Num | XY;
  ast?: Expr | null;
  env?: Env;
  /** A function. */
  fn?: Formula;
  /** It stands for many numbers, one for each of the others. */
  many?: boolean;
  /** It only has a value in one of the cases of an `if`. */
  partly?: boolean;
  always?: boolean;
}
/** What names stand for. Each value keeps what was known when it was worked out, so there are as many copies of this as there are names, and with whole ones a few thousand names would fill all memory. So a copy has the same layers as the original: none of them ever changes, each is larger than the next one, and so there are only few. */
class Names<V> {
  private layers: ReadonlyMap<string, readonly [place: number, v: V]>[] = [];
  private many = 0;
  /** What has got a value since this was copied. */
  readonly news = new Set<string>();
  constructor(all: Iterable<readonly [string, V]> = []) {
    for (const [name, v] of all) this.set(name, v);
  }
  private find(name: string) {
    for (let k = this.layers.length - 1; k >= 0; k--) {
      const found = this.layers[k].get(name);
      if (found) return found;
    }
    return null;
  }
  has(name: string): boolean {
    return !!this.find(name);
  }
  get(name: string): V | undefined {
    return this.find(name)?.[1];
  }
  set(name: string, v: V): void {
    let own = new Map([[name, [this.find(name)?.[0] ?? this.many++, v] as const]]);
    while (this.layers.length && this.layers.at(-1)!.size <= own.size) own = new Map([...this.layers.pop()!, ...own]);
    this.layers.push(own);
    this.news.add(name);
  }
  copy(): Names<V> {
    const out = new Names<V>();
    out.layers = [...this.layers];
    out.many = this.many;
    return out;
  }
  keys(): string[] {
    return [...new Set(this.layers.flatMap((l) => [...l.keys()]))];
  }
  /** What has got a value in one of these copies, in the order in which names have come up. */
  changed(copies: Names<V>[]): string[] {
    const all = [...new Set(copies.flatMap((c) => [...c.news]))],
      place = (name: string) => this.find(name)![0];
    return [...all.filter((n) => this.has(n)).sort((a, b) => place(a) - place(b)), ...all.filter((n) => !this.has(n))];
  }
}
/** What names of amounts, genes and memory stand for. */
interface State {
  own?: Map<Own, Num>;
  mem?: Names<Num | XY>;
  gene?: (e: Inherited, n?: Expr) => Num;
  speed?: XY;
  age?: Num;
  water?: (e: AtPlaces, off: XY | null, smooth?: boolean) => Num;
  soup?: (e: InSoup, word: Num, off: XY | null) => Num;
  /** How much there is of everything in it but these words. */
  strange?: (e: InSoup, words: Num, off: XY | null) => Num;
  spot?: ((name: string, off?: XY | null) => Num) | null;
  sum?: ((pairs: [Num, Num][], off?: XY | null) => Num) | null;
  begin?: State | null;
}
/** What is always known of a cell. */
interface Whole {
  own: Map<Own, Num>;
  mem: Names<Num | XY>;
  speed: XY;
  age: Num;
}
/** A line of `each step`: what it speaks of that has been set above it (for a formula: on what of that it depends), and what of others. */
interface Line {
  at: At;
  isNew: Map<string, string>;
  theirs: Map<string, string>;
}
/** Whether a comparison is always true or never, whatever the two are within these bounds; null if that depends. */
function decided(op: string, [a0, a1]: [number, number], [b0, b1]: [number, number]): boolean | null {
  switch (op) {
    case "<":
      return a1 < b0 ? true : a0 >= b1 ? false : null;
    case "<=":
      return a1 <= b0 ? true : a0 > b1 ? false : null;
    case ">":
      return decided("<", [b0, b1], [a0, a1]);
    case ">=":
      return decided("<=", [b0, b1], [a0, a1]);
  }
  return a1 < b0 || a0 > b1 ? op === "!=" : null; // nobody can tell whether two numbers are the same
}
type Case = readonly [of: object, which: number];
/** Whether two lines stand in different cases of the same `if`, so that a cell never does both in a step. */
const neverBoth = (a: readonly Case[] = [], b: readonly Case[] = []): boolean =>
  a.some(([s, k], i) => b[i]?.[0] === s && b[i][1] !== k);
/** Where something is worked out. */
interface Env {
  inside: "top" | "place" | "cell";
  state: State;
  vars: Names<Var>;
  /** What a function has got. */
  params: Map<string, { value?: Num | XY; ast?: Expr; env?: Env }> | null;
  /** For a single name within the square brackets behind a row: which names its places have, in words. */
  places?: string;
  /** How far away places are looked at (for slope), and whether between squares, too. */
  shift: XY | null;
  smooth?: boolean;
  /** Over so many squares around something is being added up, or an arrow goes to so many. */
  there?: number;
  /** The squares to which an arrow goes. Each of them has luck of its own, as if there were an arrow for each. */
  each?: Squares;
  /** Whether a square works this out for others that look at it: then its luck counts. */
  tells?: boolean;
  /** In the law of places: what formulas give there. That doesn't change while the law is gone through. */
  known?: Map<string, Num | XY>;
  /** Whether other.x may stand here. "around": in a sum over squares, where what is there for each of the others is added up as well. */
  other: false | "sum" | "arrow" | "around";
  /** Whether it is known here whom a cell has met, and what those are like whom it remembers. */
  knows?: boolean;
  path: string;
  under: Formula[];
  show?: boolean;
  // in the law of a place, in a step of a cell and when it divides or dies
  arrows: Arrow[];
  labels: Set<string>;
  guard?: Num | null;
  /** In which cases of which `if` it stands. */
  cases?: readonly Case[];
  dark?: boolean;
  closed?: string;
  losses?: boolean;
  nets?: boolean;
  rule?: Rule;
  /** What nets have said that don't think in every step. */
  extra?: Map<string, Num>;
  child?: Names<Num | XY>;
  away?: XY | null;
  /** From which other cell so many of the daughter's genes come. */
  dealt?: { who: Num; share: Num }[];
}
/** `declare` says what these are. */
const NAMED = { name: "", at: { line: 0, from: 0, to: 1 } };
/** What `read` makes of a text. */
export interface Read {
  world: WorldRule;
  form: Field[];
  notes: string[];
  remarks: string[];
  authors: string[];
  /** Where its knobs stand, and where they can. */
  knobs: Knobs;
  ranges: Record<string, Range>;
  things: Thing[];
  /** Where the lines stand to which what the writer can't do belongs. */
  spots: Record<string, At | undefined>;
  facts: () => string[];
}

/** Reads the laws of a world. side: how many squares it has along each side, knobs: where they stand, dark: without the sources of the places. Gives back { world, form, notes ... }, or throws Mistakes; or Misfits, if a knob can't stand where it is said to. */
export function read(
  text: string,
  { side: SIDE = 512, dark = false, knobs: wished, dish = SIDE, effort = EFFORT }: CompileOptions = {},
): Read {
  afresh(effort);
  const { statements, mistakes, remarks } = parse(text),
    stop = () => {
      const seen = new Set(),
        all = mistakes.splice(0).filter((m) => {
          const key = `${m.at.line} ${m.at.from} ${m.message}`;
          return !seen.has(key) && seen.add(key);
        });
      mistakes.push(...all.slice(0, MANY));
      if (mistakes.length) throw new Mistakes(mistakes, text, "");
    };
  stop();
  const names = new Map<string, Entry>(),
    notes: string[] = [],
    used = new Set<string>(),
    ids = new WeakMap<object, number>(),
    lucky = new Map<string, number>(),
    knobs: Knobs = table(),
    ranges: Record<string, Range> = table();
  const crowds = new Map<string, Num>(); // how many others are near, for each distance and each place from which that has been asked
  let idCount = 0,
    worked = 0, // how many expressions have been worked out
    full = false, // is there no room for anything more?
    looking = ENOUGH, // so much may still be looked at only to find what is hardly meant. Whoever writes more than that isn't told everything, but isn't refused either
    within = 0, // so many are just being worked out, each a part of the one before
    here: At | undefined, // the last one of these
    wordAt: At | null = null, // where the word stands whose meaning is just worked out (prelude.ts): whatever is wrong there is told about the word
    lineNow: Line | null = null, // the line of `each step` that is gone through
    deepest = { depth: 0, at: here }; // where most has been built on one another
  const fail: Fail = (text, at, hint = "") => {
      throw new Mistake(text, wordAt ?? at ?? { line: 0, from: 0, to: 1 }, hint);
    },
    written = text.split("\n"),
    src = (at: At) => {
      const { line, from, to } = wordAt ?? at;
      return written[line].slice(from, to);
    };
  const noted = new Set<string>();
  /** Something that isn't wrong, but hardly meant: once for each line. */
  const note = (at: At, text: string): void => {
    const all = `line ${at.line + 1}: ${text}`;
    if (!noted.has(all)) notes.push(all);
    noted.add(all);
  };
  const attempt = <T>(f: () => T, broken: (string | false | undefined)[] | null = null): T | null => {
    const was = { within, here, lineNow };
    try {
      if (full || mistakes.length >= MANY) throw new Skip(); // nobody reads more than that at once
      return f();
    } catch (e) {
      if (e instanceof Mistake) mistakes.push(e);
      else if (e instanceof TooDeep) mistakes.push(tooDeep(here));
      else if (e instanceof TooMuch) {
        if (!full) mistakes.push(tooMuch(here));
        full = true;
      } else if (!(e instanceof Skip)) mistakes.push(fault(e, here));
      for (const n of broken ?? []) if (n && !names.has(n)) names.set(n, { what: "broken" });
      return null;
    } finally {
      ({ within, here, lineNow } = was);
    }
  };
  const only =
      <T extends Statement["t"]>(t: T) =>
      (s: Statement): s is Of<T> =>
        s.t === t,
    part = <T extends Statement["t"]>(t: T): Of<T>[] => statements.filter(only(t)),
    of = (t: "world" | "place" | "cell" | "show"): Statement[] => part(t).flatMap((s) => s.block),
    /** Whether cells live here at all. If not, places change by themselves. */
    hasCells = part("cell").length > 0;
  for (const t of ["world", "place", "cell", "show"] as const)
    for (const s of part(t).slice(1))
      mistakes.push(new Mistake(`There is a part \`${t}\` already, in line ${part(t)[0].at.line + 1}.`, s.at));

  /** A statement, and all that stand below it. */
  const deep = (s: Statement): Statement[] => [s, ...("block" in s ? s.block.flatMap(deep) : [])],
    /** The names that get a value in these lines, or in those below them. */
    namesIn = (block: Statement[]) =>
      block.flatMap(deep).flatMap((s): Valued[] => {
        if (s.t === "set") return [{ name: s.name, at: s.nameAt, by: s.params ? "()" : "=" }];
        if (s.t === "arrow" && s.label) return [{ ...s.label, by: "->" }];
        return s.t === "think" ? s.says.map(({ name, at }) => ({ name, at, by: "net" })) : [];
      }),
    /** What is worked out below `each step`, to explain why it isn't known elsewhere. */
    locals = new Set(of("cell").flatMap((s) => (s.t === "each step" ? namesIn(s.block).map((x) => x.name) : [])));
  let turn: Statement[] = []; // the lines that are gone through just now, one after the other

  /** All that flows together. (If too much builds on one another there, that is told where the last arrow stands.) */
  const flowing = (arrows: Arrow[], more: Omit<Parameters<typeof settle>[1], "fail" | "charge">) => {
    here = arrows.at(-1)?.at;
    return settle(arrows, { ...more, fail, charge });
  };

  // --- names
  /** Is there a function with this name that can't have another meaning in a world? */
  const taken = (n: string): boolean => !!functions[n] && !functions[n].later,
    /** Is there a value with this name? */
    given_ = (n: string): boolean => !!values[n] && !LATER.includes(n);
  /** Gives a name to something. */
  function declare(n: string, at: At, entry: Entry): void {
    if ((taken(n) && !UNCALLED.includes(entry.what)) || (given_(n) && !(AT_PLACES.includes(n) && entry.inside === "cell")))
      fail(
        `\`${n}\` is ${functions[n] ? "a function" : "a word"} of the language, take another name.`,
        at,
        `${functions[n]?.like ?? n}: ${functions[n]?.says ?? values[n]}`,
      );
    if (entry.inside === "cell" && entry.what !== "formula" && (EVERY_CELL[n] || /^net\d*$/.test(n)))
      fail(`Every cell has a \`${n}\` already: ${EVERY_CELL[n] ?? "what belongs to its net"}.`, at, "Take another name.");
    const old = names.get(n);
    if (old && old.what !== "broken")
      fail(
        `There is already something called \`${n}\`${old.at ? `, in line ${old.at.line + 1}` : ""}.`,
        at,
        "Every name stands for one thing, in places and cells together.",
      );
    entry.name = n;
    entry.at = at;
    names.set(n, entry);
  }
  const UNCALLED = ["gene", "memory", "knob", "constant", "element"],
    AT_PLACES = ["x", "y"]; // these names can't be mixed up with functions, which always have brackets; and x and y only mean something at places
  const ARTICLE: Record<string, string> = {
    knob: "a knob",
    constant: "a number that never changes",
    formula: "a formula",
    element: "a place in a row",
    water: "an amount that lies at places",
    soup: "an amount that lies at places",
    own: "an amount that a cell has",
    gene: "inherited",
    memory: "something that a cell remembers",
  };
  const unknown: (n: string, at: At, env: Env, called?: boolean) => never = (n, at, env, called = false) => {
    const lines = env.under.length ? [] : namesIn(turn).filter((x) => x.name === n && (x.by === "()" || !called)),
      before = lines.findLast((x) => x.at.line <= at.line),
      remember = env.inside === "cell" ? `If a cell is to remember it from step to step, write in \`cell\`: remembers ${n}.` : "";
    if (before?.at.line === at.line) fail(`\`${n}\` has no value yet that could be used here.`, at, remember);
    if (before)
      fail(
        `\`${n}\` only has a value in one of the cases, in line ${before.at.line + 1}.`,
        at,
        `Give it one before the \`if\`, or in the other cases, too.`,
      );
    if (lines.length)
      fail(
        `\`${n}\` is only worked out further down, in line ${lines[0].at.line + 1}.`,
        at,
        `One line is worked out after the other, so move that one up.${["=", "()"].includes(lines[0].by) && env.inside === "cell" && !env.closed ? " Or make it a formula of the cell, outside of `each step`: there the order doesn't matter." : ""}`,
      );
    if (locals.has(n) && env.inside === "cell")
      fail(
        `\`${n}\` is worked out in \`each step\`, and ${env.under.length ? "a formula outside of it doesn't know it" : "isn't known here any more"}.`,
        at,
        `Let the cell remember it: remembers ${n}. Or make it a formula of the cell, outside of \`each step\`.`,
      );
    if (called) return noFunction(n, at, env);
    if (/^[ijkn]$/.test(n))
      fail(
        `There is no \`${n}\`.`,
        at,
        "Rows are calculated as a whole: 0..3 is the row of the numbers 0 to 3. -> scent at 0.1 * fit(skin, (0..3) / 4) puts down something of each kind.",
      );
    const near = nearest(n, [
      ...names.keys(),
      ...env.vars.keys(),
      ...(env.params?.keys() ?? []),
      ...Object.keys(functions),
      ...Object.keys(values),
    ]);
    return fail(
      `There is no \`${n}\`.`,
      at,
      near
        ? `Did you mean \`${near}\`?`
        : (env.places ??
            (env.inside === "place"
              ? ""
              : `If a cell is to remember it, write in \`cell\`: remembers ${n}. If it is inherited: inherits ${n}. If it is an amount: has ${n}.`)),
    );
  };

  /** Somebody uses a function that there isn't, perhaps one from another language. */
  const noFunction: (n: string, at: At, env: Env) => never = (n, at, env) => {
    const other = ELSEWHERE[n.toLowerCase()],
      own_ = [...names.values()].filter((e) => e.what === "formula" && e.params).map((e) => e.name!),
      near = other in functions ? other : nearest(n, [...Object.keys(functions), ...own_]);
    return fail(
      `There is no function \`${n}\`.`,
      at,
      other && !(other in functions)
        ? other
        : near && near in functions
          ? `${other ? "Here it is" : "Did you mean"} ${functions[near].like}: ${functions[near].says}${other ? "" : "?"}`
          : near
            ? `Did you mean \`${near}\`?`
            : `You can make one: ${n}(a, b) = ... All that there are stand in guide/laws.md.`,
    );
  };

  // --- kinds of values
  const kind = (v: Num | XY): string =>
      v instanceof XY
        ? v.x.shape > 1
          ? `a row of ${v.x.shape} directions`
          : "a direction"
        : v.shape > 1
          ? `a row of ${v.shape} ${v.kind === "b" ? "times true or false" : v.kind === "c" ? "cells" : "numbers"}`
          : v.kind === "b"
            ? "true or false"
            : v.kind === "c"
              ? "a cell"
              : "a number",
    /** The same, if it is a cell, or a row of them. */
    asCell = (v: Num | XY): Num | null => (v instanceof Num && v.kind === "c" ? v : null);
  const number = (v: Num | XY, at?: At, what = "a number"): Num =>
    asCell(v)
      ? fail(
          `Here should be ${what}, and this is ${kind(v)}.`,
          at,
          `What is known of it are its numbers, for example ${at && /^\w+$/.test(src(at)) ? src(at) : "front"}.energy, and \`if ${at && /^\w+$/.test(src(at)) ? src(at) : "front"}\` is true if there is one.`,
        )
      : v instanceof Num
        ? v.kind === "b"
          ? where(v, 1, 0)
          : v
        : fail(
            `Here should be ${what}, and this is ${kind(v)}.`,
            at,
            "length(v) says how long a direction is, v.x and v.y are its two numbers.",
          );
  const single = (v: Num | XY, at: At, what?: string): Num =>
    number(v, at, what).shape === 1
      ? number(v, at)
      : fail(
          `Here should be ${what ?? "a single number"}, and this is ${kind(v)}.`,
          at,
          "sum(row) adds a row up, row[2] is one of its numbers.",
        );
  const truth = (v: Num | XY, at: At): Num => {
    const who = asCell(v);
    if (who) return isSomebody(who);
    return v instanceof Num && v.kind === "b"
      ? v
      : fail(
          `Here should be a condition, and this is ${kind(v)}.`,
          at,
          names.get(src(at))?.what === "memory"
            ? `If it is to be true or false, say so where it is declared: remembers ${src(at)} flag. Or compare it: ${src(at)} > 0`
            : "For example: energy > 1",
        );
  };
  /** A number that is known before the world runs. `env`: where it stands; what a function has got, and what has a name there, can be known, too. */
  const constant = (n: Expr, what = "This", env?: Env): number => {
    const v = ev(n, base("top", {}, env && { params: env.params, vars: env.vars }));
    if (!(v instanceof Num) || !v.constant)
      return fail(`${what} has to be known before the world runs.`, n.at, "It can be made of numbers and knobs.");
    if ([v.data].flat().some((x) => typeof x === "number" && !(Math.abs(x) < 1e29)))
      fail(`${what} is no number: something is divided by 0, for example.`, n.at);
    return v.data;
  };
  const alike = (a: Num | XY, b: Num | XY, na: Here, nb: Here) => {
    const s = (v: Num | XY) => (v instanceof XY ? v.x.shape : v.shape);
    if (s(a) > 1 && s(b) > 1 && s(a) !== s(b))
      fail(
        `\`${src(na.at)}\` has ${s(a)} numbers, \`${src(nb.at)}\` has ${s(b)}.`,
        { ...na.at, to: nb.at.line === na.at.line ? nb.at.to : na.at.to },
        "Two rows can only be put together if they have the same length.",
      );
  };

  // --- where something is worked out. inside: "top", "place" or "cell"; state: what the names of amounts, genes and memory stand for; vars: what has been worked out in this block; shift: how far away places are looked at (for slope)
  const base = (inside: Env["inside"], state: State, more: Partial<Env> = {}): Env => ({
    inside,
    state,
    vars: new Names(),
    params: null,
    shift: null,
    other: false,
    path: "",
    under: [],
    arrows: [],
    labels: new Set(),
    ...more,
  });
  const luck = (n: Expr, env: Env, k: number, shape: number): Num => {
    const formula = env.under.at(-1);
    if (formula?.inside === "place" && (env.inside === "cell" || (env.shift && !env.tells)))
      fail(
        env.inside === "cell"
          ? "What a place draws by lot, no cell knows."
          : "What another place draws by lot, nobody knows here.",
        n.at,
        `\`${formula.name}\` depends on luck. ${env.inside === "cell" ? "If cells are to know it, the place has to put it down" : "In the law of places others can look at it: lot(1, 0). To use it elsewhere, put it down"}: -> drawn at random(), with \`has drawn worth 0, fades 100%\``,
      );
    if (!ids.has(n)) ids.set(n, ++idCount);
    const key = `${env.path}#${ids.get(n)}.${k}`;
    if (!lucky.has(key)) lucky.set(key, lucky.size + 1);
    if (lucky.size > 480) fail("Too many random numbers in one world.", n.at);
    return node("luck", env.each ? [wayThere(env.each).x] : [], shape, "f", lucky.get(key));
  };
  const reach = (v: XY, at: At): XY => {
    for (const x of [v.x, v.y]) {
      const far = x.constant ? Math.abs(x.data) : Math.max(0, ...(bySquare(x) ?? []).map((v) => Math.abs(Number(v))));
      if (far > REACH)
        throw new TooFar(
          `Nobody looks or reaches farther than ${REACH} squares, and this is ${far}.`,
          wordAt ?? at,
          "What is farther away has to come here by itself: a scent that spreads, for example. Or a place asks another one what it sees: crowd = sum(grass(there), there within 8), and then crowd(8, 0).",
        );
    }
    return v;
  };
  /** Says so if a direction is surely longer than anybody looks or goes: 20 * unit(speed). */
  function tooFar(n: Expr): void {
    if (n.t !== "calc" || n.op !== "*") return;
    for (const [k, v] of [
      [n.a, n.b],
      [n.b, n.a],
    ])
      if (
        k.t === "number" &&
        k.v > REACH &&
        v.t === "call" &&
        v.f.t === "name" &&
        ["unit", "toward", "direction"].includes(v.f.name)
      )
        note(n.at, `\`${src(n.at)}\` ends after ${REACH} squares: nobody looks, reaches or goes farther.`);
  }
  const together = (a?: XY | null, b?: XY | null): XY | null => (a && b ? add(a, b) : (a ?? b ?? null));

  /** Counts how much has been worked out, and stops if that is too much. */
  function charge(many: number, at: At): void {
    if (worked >= ENOUGH) throw new Skip(); // that has been said
    pay(60 * many);
    if (wordAt) return; // a word counts as one expression, however much its meaning says
    worked += many;
    if (worked >= ENOUGH) fail(TOO_MUCH[0], at, TOO_MUCH[1]);
  }
  /** Counts how much has been worked out, and how deep a part of something else it is. (Whoever calls this takes one off `within` afterwards.) */
  function deeper(at: At): void {
    charge(1, at);
    if (++within > WITHIN)
      fail(
        "Too much lies within one another here.",
        at,
        "Formulas that use other formulas are worked out anew each time. Give what lies in between a name below `each step`, or in the law of places.",
      );
  }
  /** What an expression stands for: a Num (a number, a row, true or false) or an XY (a direction). */
  function ev(n: Expr, env: Env): Num | XY {
    deeper(n.at);
    if (env.there) charge(Math.ceil(env.there / 16), n.at); // (what only depends on the way there is worked out for each square)
    const before = here;
    here = wordAt ?? n.at;
    const v = worth(n, env),
      depth = v instanceof XY ? Math.max(v.x.depth, v.y.depth) : v.depth;
    for (const x of v instanceof XY ? [v.x, v.y] : [v])
      if (
        (x.constant || x.op === "table") &&
        x.kind !== "b" &&
        [x.data].flat().some((v) => !Number.isFinite(Math.fround(Number(v))))
      )
        fail("Numbers go up to 3e38 here, and this is larger.", n.at);
    if (depth > deepest.depth) deepest = { depth, at: here };
    within--;
    here = before;
    return v;
  }
  function worth(n: Expr, env: Env): Num | XY {
    switch (n.t) {
      case "number":
        return n.bits ? whole(n.v) : num(n.v);
      case "truth":
        return num(n.v);
      case "name":
        return named(n, env);
      case "nothing":
        return fail("`nothing` only stands behind an arrow.", n.at);
      case "pair": {
        const [x, y] = [number(ev(n.x, env), n.x.at), number(ev(n.y, env), n.y.at)],
          /** Beside a row a single number stands for as many. */
          wide = (v: Num, { shape }: Num) => (v.shape < shape ? add(v, num(Array<number>(shape).fill(0))) : v);
        alike(x, y, n.x, n.y);
        return new XY(wide(x, y), wide(y, x));
      }
      case "minus": {
        const v = ev(n.a, env);
        return v instanceof XY ? does("*", v, -1) : mul(-1, number(v, n.a.at));
      }
      case "calc":
        return calculated(n, env);
      case "power": {
        const x = ev(n.a, env);
        if (x instanceof XY) fail("A direction has no powers.", n.at, "Its length squared is dot(v, v).");
        const y = ev(n.b, env);
        alike(x, y, n.a, n.b);
        return power(number(x, n.a.at), number(y, n.b.at));
      }
      case "compare":
        return compared(n.op, [ev(n.a, env), n.a], [ev(n.b, env), n.b], env);
      case "between": {
        // 0 < x < 1 is the same as 0 < x and x < 1
        let a = ev(n.parts[0], env),
          all: Num | null = null;
        n.ops.forEach((op, k) => {
          const [x, y] = n.parts.slice(k),
            b = ev(y, env),
            one = compared(op, [a, x], [b, y], env);
          if (all) alike(all, one, { at: { ...n.parts[0].at, to: x.at.to } }, { at: { ...x.at, to: y.at.to } });
          all = all ? calc("&", all, one) : one;
          a = b;
        });
        return all!;
      }
      case "logic": {
        const a = truth(ev(n.a, env), n.a.at),
          b = truth(ev(n.b, env), n.b.at);
        alike(a, b, n.a, n.b);
        return calc(n.op === "and" ? "&" : "|", a, b);
      }
      case "not":
        return calc("!", truth(ev(n.a, env), n.a.at));
      case "if": {
        const c = truth(ev(n.c, env), n.c.at),
          a = ev(n.yes, env),
          b = ev(n.no, env);
        alike(c, a, n.c, n.yes);
        alike(c, b, n.c, n.no);
        return either(c, a, b, n.yes, n.no);
      }
      case "row": {
        const v = n.items.map((x) => single(ev(x, env), x.at));
        if (v.length > 128) fail("A row has 128 numbers at most.", n.at);
        return listed(v);
      }
      case "range": {
        const [a, b] = [constant(n.a, "Where a range begins", env), constant(n.b, "Where a range ends", env)];
        if (!Number.isInteger(a) || !Number.isInteger(b) || b <= a || b - a > 127)
          fail("A range goes from a whole number to a larger one: 0..7", n.at);
        return add(each(b - a + 1), a);
      }
      case "within":
        return fail("`within` belongs into a sum over the squares around.", n.at, "sum(grass(there), there within 5)");
      case "index":
        return indexed(n, env);
      case "placed":
        return placedIn(n, env);
      case "dot":
        return dotted(n, env);
      case "call":
        return called(n, env);
    }
    throw new Error((n as Expr).t);
  }
  let atPlaces: Map<Num, [number, number]> | undefined; // what is known there of numbers: `time` has gone on before the first arrows happen
  function compared(op: string, [a, na]: [Num | XY, Expr], [b, nb]: [Num | XY, Expr], env: Env): Num {
    for (const [v, m] of [
      [a, na],
      [b, nb],
    ] as const)
      if (asCell(v))
        fail(
          "Cells can't be compared, and this is one.",
          m.at,
          "`if front` is true if there is one, and `if not front` if there is none. To recognize each other they need something that can be compared: remembers mark word, and then met.mark = mark",
        );
      else if (v instanceof XY)
        fail(
          `Directions can't be compared, and this is one.`,
          m.at,
          "Compare their lengths, length(v), or how well they agree, dot(v, w).",
        );
    alike(a, b, na, nb);
    if (a instanceof Num && b instanceof Num && a.kind === "b" && b.kind === "b") {
      const x = calc("&", a, b),
        y = calc("&", calc("!", a), calc("!", b)),
        s = calc("|", x, y);
      return op === "=="
        ? s
        : op === "!="
          ? calc("!", s)
          : fail("True and false have no order.", { ...na.at, to: nb.at.line === na.at.line ? nb.at.to : na.at.to });
    }
    const [x, y] = [number(a, na.at), number(b, nb.at)];
    if (!(x.constant && y.constant) && !env.params && !env.there) {
      const known_ = env.inside === "place" ? (atPlaces ??= new Map([[node("tick"), [1, Infinity]]])) : undefined,
        is = decided(op, bounds(x, known_), bounds(y, known_));
      if (is !== null && !byKnob(na, env) && !byKnob(nb, env)) {
        const amount_ = is === false && op === "<" && y.constant && Number(y.data) === 0,
          early = env.inside === "place" && [x, y].some((v) => v.op === "tick");
        note(
          na.at,
          `\`${na.at.line === nb.at.line ? src({ ...na.at, to: nb.at.to }) : `${src(na.at)} ... ${src(nb.at)}`}\` is ${is ? "always" : "never"} true.${
            amount_
              ? ` \`${src(na.at)}\` is never below 0: to ask whether nothing is left, write ${src(na.at)} = 0.`
              : early
                ? " At places `time` is 1 in the first step."
                : ""
          }`,
        );
      }
    }
    return calc(op, x, y);
  }
  /** Whether a knob has a say in this, or something of which nobody can tell. */
  function byKnob(n: any, env: Env, seen = new Set<unknown>()): boolean {
    if (!n || typeof n !== "object" || seen.has(n)) return false;
    if (looking-- <= 0) return true;
    seen.add(n);
    if (Array.isArray(n)) return n.some((x) => byKnob(x, env, seen));
    if (n.t === "name") {
      const p = env.params?.get(n.name),
        v = env.vars.get(n.name),
        e = names.get(n.name);
      if (p) return !!p.ast && byKnob(p.ast, p.env!, seen);
      if (v) return v.fn ? byKnob(v.fn.value, v.fn.env!, seen) : !v.ast || byKnob(v.ast, v.env!, seen);
      return e?.what === "knob" || (e?.what === "formula" && byKnob(e.value, { ...env, vars: new Names(), params: null }, seen));
    }
    return Object.entries(n).some(([k, x]) => k !== "at" && k !== "nameAt" && byKnob(x, env, seen));
  }
  /** Beside a direction 0 is none: if awake then v else 0. */
  const besideWay = (v: Num | XY, other: Num | XY): Num | XY =>
    other instanceof XY && v instanceof Num && v.constant && Number(v.data) === 0 ? new XY(0, 0) : v;
  const either = (c: Num, a: Num | XY, b: Num | XY, na: Here, nb: Here): Num | XY => {
    [a, b] = [besideWay(a, b), besideWay(b, a)];
    if (a instanceof XY !== b instanceof XY) fail(`In one case this is ${kind(a)}, in the other ${kind(b)}.`, nb.at);
    if (!asCell(a) !== !asCell(b)) fail(`In one case this is ${kind(a)}, in the other ${kind(b)}.`, nb.at);
    if (a instanceof Num && b instanceof Num && (a.kind === "b") !== (b.kind === "b")) {
      a = number(a, na.at);
      b = number(b, nb.at);
    }
    alike(a, b, na, nb);
    return where(c, a, b);
  };
  function calculated(n: Extract<Expr, { t: "calc" | "compare" | "logic" }>, env: Env): Num | XY {
    let a = ev(n.a, env),
      b = ev(n.b, env);
    const { op } = n;
    alike(a, b, n.a, n.b);
    if (op === "+" || op === "-") [a, b] = [besideWay(a, b), besideWay(b, a)];
    if (["&", "|", "<<", ">>"].includes(op)) {
      if ([a, b].some((v) => v instanceof Num && v.kind === "b"))
        fail(`${op} is for the bits of words.`, n.at, `For conditions write \`${op === "&" ? "and" : "or"}\`.`);
      const x = whole(number(a, n.a.at)),
        y = whole(number(b, n.b.at));
      return op === "<<" ? calc("&", calc("<<", x, y), whole(0xffff)) : calc(op, x, y); // a word has 16 bits
    }
    if (a instanceof XY && b instanceof XY && (op === "*" || op === "/"))
      fail(
        `Two directions can't be ${op === "*" ? "multiplied" : "divided"}.`,
        n.at,
        "dot(v, w) says how far one goes along the other.",
      );
    if (a instanceof XY !== b instanceof XY && (op === "+" || op === "-" || (op === "/" && b instanceof XY)))
      fail(
        `A direction and a number can't be ${op === "+" ? "added" : op === "-" ? "subtracted" : "divided this way"}.`,
        n.at,
        "A direction can be multiplied by a number, or divided by one.",
      );
    if (op === "/" && n.b.t === "number" && n.b.v === 0) fail("Here something is divided by 0, and that is no number.", n.at);
    const plain = (v: Num | XY) => (v instanceof XY ? v : v.kind === "i" ? node("real", [v]) : v);
    return does(op, plain(a instanceof XY ? a : number(a, n.a.at)), plain(b instanceof XY ? b : number(b, n.b.at)));
  }
  /** What a name stands for here. */
  function named(n: Extract<Expr, { t: "name" }>, env: Env): Num | XY {
    const p = env.params?.get(n.name);
    if (p) return p.value ?? ev(p.ast!, seenThere({ ...p.env!, shift: env.shift, smooth: env.smooth, other: env.other }, env));
    const v = env.vars.get(n.name);
    if (v) {
      heard.add(n.name);
      if (v.many) {
        if (!env.other)
          fail(
            `\`${n.name}\` depends on the others, so it stands for many numbers.`,
            n.at,
            `sum(${n.name}) adds them up. In an arrow that takes something from the others it can be used as it is.`,
          );
        return ev(v.ast!, seenThere({ ...v.env!, shift: env.shift, smooth: env.smooth, other: env.other }, env));
      }
      if (v.partly)
        fail(
          `\`${n.name}\` only has a value in one of the cases.`,
          n.at,
          `Give it one before: ${n.name} = 0, or in the other cases, too.`,
        );
      if (v.fn) fail(`\`${n.name}\` is a function: ${n.name}(...)`, n.at);
      return (env.shift || env.smooth) && v.ast
        ? ev(v.ast, seenThere({ ...v.env!, shift: env.shift, smooth: env.smooth, other: env.other }, env))
        : v.value!;
    }
    let e = names.get(n.name);
    if (e?.inside === "cell" && env.inside === "place" && AT_PLACES.includes(n.name)) e = undefined;
    if (!e && n.name === "away" && "away" in env)
      return (
        env.away ??
        fail("`away` isn't known yet: it says where the daughter begins.", n.at, "Set it first: away = 0.5 * direction(random())")
      );
    if (!e) return given(n, env);
    if (e.what === "broken") throw new Skip();
    used.add(n.name);
    return entry(e, n, env);
  }
  function entry(e: Exclude<Entry, { what: "broken" }>, n: Extract<Expr, { t: "name" }>, env: Env): Num | XY {
    if (env.show && e.inside === "cell")
      fail(
        `\`places\` and \`glow\` show what lies at places, and \`${n.name}\` belongs to cells.`,
        n.at,
        `Cells are shown with \`cells by ${n.name}\`. If something of them is to be seen on the ground, they have to put it down there: -> trace at 1, with \`has trace fades 100%\` in \`place\`.`,
      );
    if (e.inside === "cell" && env.inside === "place")
      fail(
        "A place knows nothing about the cells on it.",
        n.at,
        `\`${n.name}\` belongs to cells. If they change a place, they do it with an arrow: energy -> scent at 0.1`,
      );
    if (e.inside && env.inside === "top")
      fail(
        `\`${n.name}\` isn't known before the world runs.`,
        n.at,
        "What always happens in the same way is said where something is declared; what depends on anything is said by an arrow: mud -> nothing at 1% * grass * mud",
      );
    switch (e.what) {
      case "knob":
      case "constant":
        return num(e.value);
      case "element": {
        const [a, b] = [e.rows[0], e.rows.find((r) => r.k !== e.rows[0].k)];
        if (b)
          fail(
            `\`${n.name}\` is place ${a.k} in \`${a.row}\` and place ${b.k} in \`${b.row}\`.`,
            n.at,
            `Within the brackets of a row its own names count: ${a.row}[${n.name}]. If it is to be used elsewhere, too, it needs the same place in both, or write the number.`,
          );
        return num(a.k);
      }
      case "soup":
        return fail(`${n.name} holds very many different words: which one?`, n.at, `${n.name}[word]`);
      case "water":
        return look(e, null, env, n.at);
      case "formula":
        if (e.params) fail(`\`${n.name}\` is a function: ${n.name}(${e.params.map((p) => p.name).join(", ")})`, n.at);
        return formulaAt(e, n, env, env.shift);
      case "own":
        return env.state.own?.get(e) ?? fail("The amounts of a cell aren't known here.", n.at);
      case "gene":
        if (e.rows) return fail(`\`${n.name}\` is a table with ${e.rows.n} rows: which one?`, n.at, whichRow(n.name));
        return env.state.gene?.(e, n) ?? fail("Genes aren't known here.", n.at);
      case "memory":
        return isRead(e.name, env.state.mem?.get(e.name) ?? fail("What a cell remembers isn't known here.", n.at), env);
    }
  }
  // --- What changes in the middle of a step. Amounts are what they were at its beginning until it ends, and so is all that is known of others. But what is set has its new value at once, and with it each formula that depends on it. Whoever may have overlooked that is told.
  const reads: Map<string, Num | XY>[] = [], // what the formulas read that are just worked out, each within the one before
    first = new Map<Formula, { at: At; line: At; reads: Map<string, Num | XY> } & Pick<Env, "guard" | "cases">>(), // where a formula has been used first
    setIn = new Map<string, At>(), // the line that has set something
    inVain = new Map<string, At>(), // where a dying cell sets something that nobody reads any more
    named_ = new Map<string, At>(), // names that a line has given
    heard = new Set<string>(), // and those that are used
    told = new Set<string>();
  const isNew = (name: string, v: Num | XY) => !same(v, name === "speed" ? atFirst.speed! : atFirst.mem!.get(name)!);
  /** Something that a cell remembers is read, or its speed. */
  function isRead<T extends Num | XY>(name: string, v: T, env: Env): T {
    if (env.closed === "dies when") inVain.delete(name);
    if (!lineNow || env.state === atFirst) return v;
    reads[env.under.length - 1]?.set(name, v);
    if (isNew(name, v)) lineNow.isNew.set(name, name);
    return v;
  }
  /** Works a formula out with what is there now, and says so if it was something else when it was used first. */
  function byNow(e: Formula, n: Extract<Expr, { t: "name" | "call" }>, env: Env, inner: Env): Num | XY {
    const deep = env.under.length,
      name_ = n.t === "name" ? n.name : src(n.f.at),
      f = () => ev(e.value, seenThere(inner, env));
    if (!lineNow || env.state === atFirst) return f();
    const before = reads[deep],
      its = (reads[deep] = new Map<string, Num | XY>()),
      v = f();
    reads[deep] = before;
    if (deep) for (const [name, x] of its) reads[deep - 1].set(name, x);
    const set = [...its].find(([name, x]) => isNew(name, x))?.[0];
    if (set) lineNow.isNew.set(name_, set);
    if (deep || !its.size || told.has(name_)) return v;
    const was = first.get(e),
      now = { at: n.at, line: lineNow.at, reads: its, guard: env.guard, cases: env.cases };
    if (!was) first.set(e, now);
    else if (
      n.at.line > was.at.line &&
      !neverBoth(was.cases, now.cases) &&
      [...its].some(([name, x]) => was.reads.has(name) && !same(was.reads.get(name)!, x))
    ) {
      const both_ = conditions(both(was.guard, now.guard)),
        other = [...its].find(
          ([name, x]) => was.reads.has(name) && !same(provided(was.reads.get(name)!, both_), provided(x, both_)),
        )?.[0],
        by = other && setIn.get(other);
      if (by === was.line)
        first.set(e, now); // heading = heading + turn(ahead): there everybody sees that it changes
      else if (by) {
        told.add(name_);
        notes.push(
          `line ${n.at.line + 1}: \`${name_}\` isn't what it was in line ${was.at.line + 1} any more, because line ${by.line + 1} has set \`${other}\`. If that isn't meant, set \`${other}\` further down.`,
        );
      }
    }
    return v;
  }
  /** Goes through a line, or through the condition of an `if`. If it compares something that has been set above with the same of others, the two aren't from the same time. */
  function through<T>(at: At, f: () => T, compares = true): T {
    const before = lineNow,
      its = (lineNow = { at, isNew: new Map<string, string>(), theirs: new Map<string, string>() }),
      v = f();
    lineNow = before;
    for (const [name, set] of compares ? its.isNew : []) {
      const theirs = its.theirs.get(name),
        by = setIn.get(set);
      if (!theirs || !by || told.has(`${name} of others`)) continue;
      told.add(`${name} of others`);
      notes.push(
        `line ${at.line + 1}: here \`${name}\` is new, because line ${by.line + 1} has set ${set === name ? "it" : `\`${set}\``}, and \`${theirs}\` is what it was at the beginning of the step. If both cells are to find the same, set \`${set}\` further down.`,
      );
    }
    return v;
  }
  /** How often something happens: a share. */
  function often(n: Expr): number {
    const v = constant(n);
    return v >= 0 && v <= 1 ? v : fail("How often a gene changes lies between 0% and 100%.", n.at, "changes 5%");
  }
  const whichRow = (table: string) =>
    `${table}[0], or ${table}[kind] with \`kind\` as a whole number, is one of its rows, and ${table}[0][1] a number in it.`;
  /** What is there without having been declared. */
  function given(n: Extract<Expr, { t: "name" }>, env: Env): Num | XY {
    const { state, inside } = env,
      own = (what: "speed" | "age"): Num | XY =>
        inside === "cell"
          ? (state[what] ?? fail(`\`${n.name}\` isn't known here.`, n.at))
          : fail(`Only cells have \`${n.name}\`.`, n.at);
    switch (n.name) {
      case "speed":
        return isRead("speed", own("speed"), env);
      case "age":
        return own("age");
      case "others":
        return others(env.shift, env, n.at);
      case "time":
        return node("tick");
      case "pi":
        return num(Math.PI);
      case "side":
        return num(dish);
      case "mutation":
        return node("rate");
      case "x":
      case "y":
        return inside === "place" && state.spot
          ? state.spot(n.name, env.shift)
          : inside === "place"
            ? fail(`\`${n.name}\` isn't known here.`, n.at)
            : namesIn(turn).some((x) => x.name === n.name)
              ? unknown(n.name, n.at, env)
              : fail(
                  "A cell doesn't know where in the world it is.",
                  n.at,
                  "It only knows what lies around it, and where on its square it stands: `here`. A formula in `place` may depend on x and y.",
                );
      case "here":
        if (inside === "place")
          fail(
            "Only cells have `here`: it says where on its square one stands.",
            n.at,
            "A place is a whole square. `x` and `y` say where it lies in the world, and `there` is the way to another one.",
          );
        if (inside === "top") fail("`here` isn't known before the world runs.", n.at);
        if (!state.age) fail("`here` isn't known here.", n.at); // (what decides how much genes change is worked out from genes alone)
        return new XY(node("inside", [], 1, "f", "x"), node("inside", [], 1, "f", "y"));
      case "other":
        return fail("`other` stands for the other cells on the square: other.energy", n.at);
      case "child":
        return env.child ? node("born", [], 1, "c") : fail("`child` stands for the daughter: child.energy", n.at);
      case "nobody":
        return nobody();
      case "me":
        return env.child
          ? node("me", [], 1, "c")
          : fail(
              "`me` only has a meaning below `divides when`, for a daughter who is to remember her mother: child.front = me",
              n.at,
            );
      case "there":
        return fail(
          "`there` is only known in a sum over the squares around, and in an arrow to all of them: it is the way to the one whose turn it is.",
          n.at,
          `sum(grass(there), there within 5), or ${ALL_AROUND}`,
        );
      case "met":
        if (inside === "place") fail("A place knows nothing about the cells on it.", n.at);
        if (inside === "top") fail("`met` isn't known before the world runs.", n.at);
        if (!env.knows) unknownHere(n.at);
        return node("met", [], 1, "c");
    }
    if (functions[n.name]) fail(`\`${n.name}\` is a function: ${functions[n.name].like}`, n.at);
    return unknown(n.name, n.at, env);
  }
  const unknownHere = (at: At): never =>
    fail(
      "What a cell knows of a single other one is only known while it lives: below `each step`, and in `dies when` and `divides when`.",
      at,
      "To use it elsewhere, remember it.",
    );
  const foreign = (at: At): never =>
    fail(
      "Whom each of the others remembers is a cell, and cells can't be added up.",
      at,
      "What that one is like can be told by a formula of the cell: far = distance(front), and then sum(other.far)",
    );
  /** Whom another cell remembers: nobody, if that is the cell itself that wants to know it, or somebody too far away. */
  function third(it: Num): Num {
    const { x, y } = wayTo(it),
      near = calc("<=", add(mul(x, x), mul(y, y)), REACH ** 2);
    return where(calc("&", near, calc("!=", it, node("me", [], 1, "c"))), it, nobody());
  }
  /** Does this stand for a cell? That is asked where something else would be done with places or amounts; it isn't worked out. */
  const aCell = (n: Expr, env: Env, under: Entry[] = []): boolean => {
    deeper(n.at);
    const is = standsForCell(n, env, under);
    within--;
    return is;
  };
  const standsForCell = (n: Expr, env: Env, under: Entry[]): boolean => {
    if (n.t === "if") return aCell(n.yes, env, under) || aCell(n.no, env, under);
    if (n.t === "call" && n.f.t === "name") {
      const f = env.vars.get(n.f.name)?.fn ?? names.get(n.f.name);
      if (f?.what !== "formula" || f.params?.length !== n.args.length || under.includes(f)) return false;
      const params = new Map(f.params.map((p, k) => [p.name, { ast: n.args[k], env }]));
      return aCell(f.value, { ...env, vars: new Names(), params }, [...under, f]);
    }
    if (n.t === "index") return aCell(n.of, env, under); // tied[2]
    if (n.t !== "name" && n.t !== "dot") return false;
    const e = names.get(n.name),
      remembers = () =>
        (e?.what === "memory" && e.type === "cell") ||
        (e?.what === "formula" &&
          !e.params &&
          !under.includes(e) &&
          aCell(e.value, { ...env, vars: new Names(), params: null }, [...under, e]));
    if (n.t === "dot") return aCell(n.of, env, under) && remembers(); // friend.friend
    const p = env.params?.get(n.name),
      v = env.vars.get(n.name);
    if (p) return p.value ? !!asCell(p.value) : aCell(p.ast!, p.env!, under);
    if (v) return !!v.value && !!asCell(v.value);
    return remembers() || (!e && ["met", "me", "child", "nobody"].includes(n.name));
  };
  /** What stands behind the point in other.x and front.x: something that another cell has, too, or nothing for its speed, its age, and where on its square it stands. */
  function another(n: Extract<Expr, { t: "dot" }>, env: Env): Entry | undefined {
    if (n.name === "speed" || n.name === "age") return undefined;
    const e = names.get(n.name);
    if (!e && n.name === "here" && !env.vars.has("here")) return undefined;
    if (!e) {
      if (env.vars.has(n.name))
        fail(
          `\`${n.name}\` is worked out in this step, and the others are just doing the same.`,
          n.nameAt,
          "Make it a formula of the cell (outside of `each step`), or let cells remember it.",
        );
      return unknown(n.name, n.nameAt, env);
    }
    if (e.what === "broken") throw new Skip();
    if (e.what === "water" || e.what === "soup") fail(`\`${n.name}\` lies at places, others don't have it.`, n.nameAt);
    used.add(n.name);
    return e;
  }
  let atFirst: State = {}, // what every cell has at the beginning of a step
    atFirstKnown: At | undefined, // where laws speak of what single others are like
    firstAround: At | undefined, // where they add something up over the squares around
    firstTold: At | undefined; // and where a place gives something to all of them, or asks others for a formula
  const numbers = new Set<Num>(); // what is known of single others
  /** Something that a single other cell has, inherits or remembers: what it says about itself. */
  function known(who: Num, n: Extract<Expr, { t: "dot" }>, env: Env, all = false): Num | XY {
    const whose = src(n.of.at);
    if (!env.knows) unknownHere(n.at);
    if (isDaughter(who))
      fail(
        "Nothing is known of the daughter yet: she begins to live in the next step.",
        n.at,
        `What she gets can be said: child.${n.name} = ...`,
      );
    if (isItself(who)) fail(`\`${whose}\` is the cell itself.`, n.at, `Its own is just \`${n.name}\`.`);
    const e = another(n, env);
    atFirstKnown ??= n.at;
    if (env.state !== atFirst) lineNow?.theirs.set(n.name, src(n.at));
    const v =
      all && e?.what === "gene"
        ? atFirst.gene!(e)
        : ev(
            { t: "name", name: n.name, at: n.nameAt },
            {
              ...env,
              vars: new Names(),
              params: null,
              other: false,
              shift: null,
              there: undefined,
              each: undefined,
              smooth: false,
              losses: false,
              child: undefined,
              state: atFirst,
            },
          );
    const note = (x: Num) => {
      if (x.op !== "gene" && x.args[0]?.op !== "gene") numbers.add(x);
      if ([...numbers].reduce((sum, x) => sum + x.shape, 0) > KNOWN)
        fail(
          `Of each cell others can know ${KNOWN} numbers at most, beside what it inherits.`,
          n.at,
          "All cells have to put them down for others in every step. Of a row take what is needed: front.store[red].",
        );
      return seen(who, x);
    };
    if (who.shape > 1 && (v instanceof XY ? v.x : v).shape > 1)
      fail(
        `\`${whose}\` is a row of ${who.shape} cells, and each has ${kind(v)} here: a row in a row.`,
        n.at,
        `One of them: ${whose}[0].${n.name}. Or something that is a single number for each, by a formula of the cell: first = ${n.name}[0], and then ${whose}.first`,
      );
    if (v instanceof XY) return new XY(note(v.x), note(v.y));
    return asCell(v) ? third(note(v)) : note(v);
  }
  /** Something that lies at places, and how far away. */
  type Lying<E> = { e: E; off: () => XY | null };
  /** What lies at places under this name, soup or soup(1, 0), also if a function has got it and calls it something else. */
  const lyingIn = (n: Expr, env: Env): Lying<AtPlaces | InSoup> | null => {
    const name = n.t === "name" ? n : n.t === "call" && n.f.t === "name" ? n.f : null;
    if (!name) return null;
    const got = env.params?.get(name.name),
      e = got || env.vars.has(name.name) ? undefined : names.get(name.name),
      its = got ? got.ast && lyingIn(got.ast, got.env!) : (e?.what === "water" || e?.what === "soup") && { e, off: () => null };
    return its ? { e: its.e, off: () => together(n.t === "call" ? offset(n.args, env, n.at) : null, its.off()) } : null;
  };
  /** How many other cells there are on this square, or on another one. */
  function others(off: XY | null, env: Env, at: At): Num {
    if (env.show)
      fail(
        "`places` and `glow` show what lies at places, and cells don't.",
        at,
        "If they are to be seen on the ground, they have to put something down there: -> trace at 1, with `has trace fades 100%` in `place`.",
      );
    return env.state.sum
      ? env.state.sum([[num(1), num(1)]], off)
      : fail(
          "Others are only counted while a cell lives, below `each step`.",
          at,
          "To use it elsewhere, remember it: remembers crowd, and below `each step`: crowd = others",
        );
  }
  /** How much of something lies here, or somewhere else. */
  function look(e: AtPlaces, off: XY | null, env: Env, at: At): Num {
    const away = together(off, env.shift);
    if (!env.state.water) return fail(`What lies at places isn't known here.`, at);
    return env.state.water(e, away && reach(away, at), env.smooth);
  }
  /** If something else is worked out for a sum over the squares around, elsewhere in the laws: whether it depends on which square it is, because it is looked at from there. */
  const seenThere = (inner: Env, env: Env): Env => {
    const { shift } = inner;
    return shift && (isBySquare(shift.x) || isBySquare(shift.y)) ? { ...inner, there: env.there } : inner;
  };
  /** All names that stand in a part of the text, each part looked at once. */
  const spokenIn = (n: any): Set<string> => {
    if (!n || typeof n !== "object") return new Set();
    const old = spoken.get(n);
    if (old) return old;
    const all = new Set<string>(n.t === "name" ? [n.name] : []);
    for (const [k, x] of Object.entries(n)) if (k !== "at") for (const name of spokenIn(x)) all.add(name);
    spoken.set(n, all);
    return all;
  };
  const spoken = new WeakMap<object, Set<string>>();
  const LUCKY = ["random", "chance", "bell", "jitter"];
  /** About how many numbers have to be read for a formula: Infinity if it depends on luck or goes through many squares. */
  const readFor = (e: Formula): number => {
    if (!costs.has(e)) {
      costs.set(e, 0); // (one that depends on itself is refused elsewhere)
      costs.set(e, readIn(e.value));
    }
    return costs.get(e)!;
  };
  const costs = new Map<Formula, number>();
  function readIn(n: any): number {
    if (!n || typeof n !== "object") return 0;
    pay(60);
    if (n.t === "call" && n.f.t === "name") {
      // What a function gets is read as often as it speaks of it
      const its = names.get(n.f.name);
      if (its?.what === "formula" && its.params) {
        const often = timesIn(its);
        return its.params.reduce((sum, { name }, k) => {
          const times = often.get(name);
          return sum + (times ? times * readIn(n.args[k]) : 0);
        }, readFor(its));
      }
    }
    if (n.t !== "name")
      return Object.entries(n).reduce((sum, [k, x]) => (k === "at" || k === "nameAt" ? sum : sum + readIn(x)), 0);
    const its = names.get(n.name);
    if (!its) return n.name === "there" || LUCKY.includes(n.name) ? Infinity : 0;
    return its.what === "water" ? its.n : its.what === "formula" ? readFor(its) : 0;
  }
  /** How often each name stands in a function. That is counted once for all who use it. */
  function timesIn(e: Formula): Map<string, number> {
    if (times_.has(e)) return times_.get(e)!;
    const all = new Map<string, number>(),
      look = (n: any): void => {
        if (!n || typeof n !== "object") return;
        pay(60);
        if (n.t === "name") all.set(n.name, (all.get(n.name) ?? 0) + 1);
        else for (const [k, x] of Object.entries(n)) if (k !== "at" && k !== "nameAt") look(x);
      };
    look(e.value);
    times_.set(e, all);
    return all;
  }
  const times_ = new Map<Formula, Map<string, number>>();
  /** From so many numbers on that have to be read for a formula, each square works it out only once and tells the others, as long as it hasn't too much to tell. (With less a card is about as fast either way.) */
  const MANY_READ = 32,
    MUCH_TOLD = 64;
  let telling = 0;
  /** Whether in the law of places others have to ask for a formula, instead of working it out for themselves: nobody else knows its luck, and going through many squares takes long. */
  const isAsked = (e: Formula, env: Env): boolean =>
    e.inside === "place" &&
    env.inside === "place" &&
    !env.show &&
    !env.smooth &&
    (asked.has(e) || readFor(e) === Infinity || (readFor(e) >= MANY_READ && telling < MUCH_TOLD));
  /** What a formula gives, on another square if `shift` says so. */
  function formulaAt(e: Formula, n: Extract<Expr, { t: "name" | "call" }>, env: Env, shift: XY | null): Num | XY {
    if (env.under.includes(e)) fail(`\`${n.t === "name" ? n.name : src(n.f.at)}\` depends on itself.`, n.at);
    if (shift && isAsked(e, env)) return askedThere(e, n, env, reach(shift, n.at));
    if (!ids.has(e)) ids.set(e, ++idCount);
    const key = `${ids.get(e)} ${shift?.x.id} ${shift?.y.id} ${env.smooth} ${env.tells}`,
      old = env.known?.get(key);
    if (old) return old;
    const was = { within, here, lineNow };
    let v: Num | XY;
    try {
      v = byNow(e, n, env, {
        ...env,
        there: undefined,
        each: undefined,
        vars: new Names(),
        params: null,
        places: undefined,
        path: "",
        under: [...env.under, e],
        shift,
        other: amongOthers(env, () => isOpen(e)),
      });
    } catch (x) {
      // From here it is too far away, but that square can say it
      if (!(x instanceof TooFar && shift && env.known && !env.smooth)) throw x;
      ({ within, here, lineNow } = was);
      return askedThere(e, n, env, reach(shift, n.at));
    }
    env.known?.set(key, v);
    return v;
  }
  const asked = new Map<Formula, Num | XY>();
  /** What the square so far away says of a formula: the same to all who ask. All look at each other as they were when the step began. */
  function askedThere(e: Formula, n: Extract<Expr, { t: "name" | "call" }>, env: Env, off: XY): Num | XY {
    firstTold ??= n.at;
    if (!asked.has(e)) {
      const v = byNow(e, n, env, {
        ...env,
        there: undefined,
        each: undefined,
        vars: new Names(),
        params: null,
        places: undefined,
        path: "",
        under: [...env.under, e],
        shift: new XY(0, 0),
        tells: true,
      });
      asked.set(e, v);
      telling += v instanceof XY ? 2 * v.x.shape : v.shape;
    }
    const v = asked.get(e)!;
    return v instanceof XY ? new XY(saidThere(off, v.x), saidThere(off, v.y)) : saidThere(off, v);
  }
  /** Whether a function may get to know through these which square it is. */
  const handsOn = (n: Expr[], env: Env): boolean => [...(env.params?.keys() ?? [])].some((name) => spokenIn(n).has(name));
  /** The squares that are no farther away than this. */
  function within_(n: Expr, env: Env): Squares {
    const far = constant(n, "How far", env);
    if (!(far >= 0 && far <= REACH)) fail(`Nobody looks farther than ${REACH} squares.`, n.at);
    return squaresWithin(far);
  }
  const offset = (args: Expr[], env: Env, at: At): XY => {
    if (args.length === 2) return new XY(single(ev(args[0], env), args[0].at), single(ev(args[1], env), args[1].at));
    if (args.length !== 1) fail("Where? For example grass(1, 0): one square to the right.", at);
    tooFar(args[0]);
    const v = ev(args[0], env);
    return v instanceof XY && v.x.shape === 1
      ? v
      : fail(
          `Where? Here should be a direction, or two numbers, and this is ${kind(v)}.`,
          args[0].at,
          "grass(1, 0) is one square to the right, grass(2 * unit(speed)) two squares ahead.",
        );
  };

  function called(n: Extract<Expr, { t: "call" }>, env: Env): Num | XY {
    if (n.f.t !== "name") return fail("This can't be called.", n.at);
    const f = n.f.name;
    let local = env.vars.get(f),
      e: Entry | undefined = local?.fn ?? names.get(f);
    if (local) heard.add(f);
    if (functions[f] && !local?.fn) {
      local = undefined;
      if (e && UNCALLED.includes(e.what)) e = undefined;
    }
    const p = env.params?.get(f);
    if (p) {
      if (!p.ast) return fail(`\`${f}\` doesn't lie at places.`, n.at);
      return ev(
        p.ast,
        seenThere(
          { ...p.env!, shift: together(offset(n.args, env, n.at), env.shift), smooth: env.smooth, other: env.other },
          env,
        ),
      );
    }
    if (e?.what === "broken") throw new Skip();
    if (local && !local.fn) {
      if (!local.ast) return fail(`\`${f}\` doesn't lie at places.`, n.at);
      if (env.inside === "place" && [...spokenIn(local.ast)].some((name) => LUCKY.includes(name) && !names.has(name)))
        fail(
          "What another place draws by lot, nobody knows here.",
          n.at,
          `Others can look at it if it is a formula of the place: ${f} = ..., outside of \`if\`.`,
        );
      return ev(
        local.ast,
        seenThere({ ...local.env!, shift: together(offset(n.args, env, n.at), env.shift), smooth: env.smooth }, env),
      );
    }
    if (e) {
      used.add(f);
      if (e.what === "water") return look(e, offset(n.args, env, n.at), env, n.at);
      if (e.what === "soup") fail(`${f} holds very many different words: which one?`, n.at, `${f}(1, 0)[word]`);
      if (e.what !== "formula")
        return fail(
          `\`${f}\` is ${ARTICLE[e.what]} and doesn't lie at places, so it can't be looked at somewhere else.`,
          n.at,
          "Behind a name, brackets say where to look: grass(1, 0).",
        );
      if (e.inside === "cell" && env.inside === "place") fail("A place knows nothing about the cells on it.", n.at);
      if (!e.params) return formulaAt(e, n, env, together(offset(n.args, env, n.at), env.shift)); // one that depends on places, looked at somewhere else
      if (n.args.length !== e.params.length)
        fail(`${f} takes ${amount(e.params.length, "value")}: ${f}(${e.params.map((p) => p.name).join(", ")})`, n.at);
      if (env.under.filter((x) => x === e).length) fail(`\`${f}\` depends on itself.`, n.at);
      if (!ids.has(n)) ids.set(n, ++idCount);
      const { params } = e,
        back = e.env ?? { ...env, vars: new Names() };
      const inner: Env = {
        ...back,
        state: env.state,
        shift: env.shift,
        smooth: env.smooth,
        other: amongOthers(env, () => isOpen(e) || n.args.some((x) => ofOthers(x, env))),
        there: handsOn(n.args, env) ? env.there : undefined,
        each: env.each,
        params: new Map([...(e.env?.params ?? []), ...params.map((p, k) => [p.name, { ast: n.args[k], env }] as const)]),
        path: `${env.path}/${ids.get(n)}`,
        under: [...env.under, e],
      };
      return byNow(e, n, env, inner);
    }
    if (f === "others") return others(reach(together(offset(n.args, env, n.at), env.shift)!, n.at), env, n.at);
    const w = functions[f];
    if (!w) return unknown(f, n.f.at, env, true);
    const looks = n.args.find((x) => x.t === "dot" && x.of.t === "name" && x.of.name === "other");
    if (looks && !env.other && f !== "sum" && !names.has("other"))
      fail(
        `${f}() can't look at the others one by one.`,
        looks.at,
        `Of all others on its square a cell only knows sums: ${src(looks.at)} added up is sum(${src(looks.at)}), and their mean is sum(${src(looks.at)}) / max(others, 1). Nobody knows which one has most.`,
      );
    if (n.args.length < w.args[0] || n.args.length > w.args[1]) fail(`${f} is used like this: ${w.like}`, n.at, w.says);
    if (n.args.at(-1)?.t === "within") return around(n, f, env);
    if (f === "sum" && n.args.length > 1) fail(`${f} is used like this: ${w.like}`, n.at, w.says);
    if (f === "smooth") {
      const v = ev(n.args[0], { ...env, smooth: true });
      if (v === ev(n.args[0], env))
        fail(`smooth() is for something that lies at places, and \`${src(n.args[0].at)}\` doesn't depend on any.`, n.args[0].at);
      return v;
    }
    if (w.knows || (f === "toward" && n.args.length === 1 && aCell(n.args[0], env))) {
      const v = ev(n.args[0], env),
        who = asCell(v);
      if (!who) return fail(`${f}() is for a single other cell, and this is ${kind(v)}.`, n.args[0].at, w.like);
      if (!env.knows) unknownHere(n.at);
      if (isDaughter(who) || isItself(who))
        fail("The daughter begins where `away` says, seen from her mother.", n.args[0].at, "away = 0.5 * direction(random())");
      return f === "toward" ? unit(wayTo(who), 1e-9) : length(wayTo(who));
    }
    if (w.lies) {
      const far = n.args[1] ? single(ev(n.args[1], env), n.args[1].at) : num(1),
        at = (x: Num, y: Num) => ev(n.args[0], { ...env, smooth: true, shift: together(reach(new XY(x, y), n.at), env.shift) }),
        z = num(0),
        m = mul(-1, far),
        [r, l, d, u] = [at(far, z), at(m, z), at(z, far), at(z, m)];
      if (r === l && d === u)
        fail(
          `${f}() is for something that lies at places, and \`${src(n.args[0].at)}\` is the same everywhere around a cell.`,
          n.args[0].at,
          `For example ${f}(grass), or ${f}(sum(taste * food)).`,
        );
      if (r instanceof XY || l instanceof XY || d instanceof XY || u instanceof XY)
        return fail(`${f}() is for numbers, and this is ${kind(r)}.`, n.args[0].at);
      const v = new XY(sub(r, l), sub(d, u));
      return f === "toward" ? unit(v, 1e-9) : does("/", v, mul(2, far));
    }
    if (w.loses) {
      const e = n.args[0].t === "name" ? names.get(n.args[0].name) : undefined;
      if (e?.what !== "own") return fail("Others can take what a cell has: lost(energy)", n.args[0].at);
      if (!env.losses)
        fail(
          "How much others have taken is only known below `each step` and in `dies when`.",
          n.at,
          "To use it elsewhere, remember it.",
        );
      used.add(e.name);
      return node("flow", [], e.n, "f", `lost ${e.name}`);
    }
    if (w.counts) {
      others(env.shift, env, n.at); // (says so if they can't be counted here)
      const { x, y } = within_(n.args[0], env),
        key = `${x.length} ${env.shift?.x.id} ${env.shift?.y.id}`;
      if (!crowds.has(key)) {
        charge(x.length, n.at);
        const each = x.map((x, s) => others(reach(together(new XY(x, y[s]), env.shift)!, n.at), env, n.at));
        crowds.set(
          key,
          each.reduce((all, x) => add(all, x)),
        );
      }
      return crowds.get(key)!;
    }
    const soup = w.soup || f === "sum" ? lyingIn(n.args[0], env) : null;
    if (soup?.e.what === "soup") {
      used.add(soup.e.name);
      const off = together(soup.off(), env.shift),
        words = f === "sum" ? whole(0) : whole(number(ev(n.args[1], env), n.args[1].at)); // (the word 0 is none, so all are others)
      return env.state.strange
        ? env.state.strange(soup.e, words, off && reach(off, n.at))
        : fail("What lies at places isn't known here.", n.at);
    }
    if (w.soup) return fail(`${f} is used like this: ${w.like}`, n.at, w.says);
    const adds = f === "sum" && (!env.other || env.other === "around"), // over all others, if it is about them
      got: (Num | XY)[] = [],
      v = n.args.map((x): Num | XY => {
        const v = ev(x, adds ? { ...env, other: "sum" } : env);
        got.push(v);
        return v instanceof Num || w.pairs
          ? v instanceof XY
            ? v
            : number(w.truths && asCell(v) ? isSomebody(v) : v, x.at)
          : fail(`${f}() is for numbers, and this is ${kind(v)}.`, x.at, w.like);
      });
    if (adds && isOfOthers(v[0])) return overOthers(v[0], n, env);
    const row = v.findIndex((v) => (v instanceof XY ? v.x : v).shape > 1);
    for (let k = row + 1; k < v.length; k++) if (row >= 0) alike(v[row], v[k], n.args[row], n.args[k]);
    let k = 0;
    const call: Call = {
      fail: (t, hint = w.like) => fail(t, n.at, hint),
      kind,
      luck: (shape) => luck(n, env, k++, shape),
      known: (k) => {
        const x = v[k];
        return x instanceof Num && x.constant && !env.params && !byKnob(n.args[k], env) ? Number(x.data) : null; // (what a function gets may be anything)
      },
      note: (text) => note(n.at, text),
      charge: (many) => charge(many, n.at),
    };
    w.check?.(got, call);
    return w.f ? w.f(v, call) : meant(meanings().get(f)!, got, n, env);
  }
  /** What a word means that is said with others (prelude.ts), for these values. */
  function meant({ params, value }: Meaning, got: (Num | XY)[], n: Expr, env: Env): Num | XY {
    if (!ids.has(n)) ids.set(n, ++idCount);
    const before = wordAt;
    wordAt ??= n.at;
    try {
      // `other`: whatever is added up there are the numbers of a row, also if each of the others has such a one
      return ev(value, {
        ...env,
        vars: new Names(),
        params: new Map(params.map((name, k) => [name, { value: got[k] }])),
        other: "sum",
        path: `${env.path}/${ids.get(n)}`,
      });
    } finally {
      wordAt = before;
    }
  }
  /** Whether this is something for each of the others. */
  const isOfOthers = (v: Num | XY): boolean => (v instanceof XY ? [v.x, v.y] : [v]).some((x) => depends(x) & 2);
  /** The sum of it over all others on a square. */
  function overOthers(v: Num | XY, n: Extract<Expr, { t: "call" }>, env: Env): Num | XY {
    const done = new Map<Num, Num>(),
      all = (x: Num): Num => {
        if (!done.has(x)) done.set(x, added(x));
        return done.get(x)!;
      };
    const added = (x: Num): Num => {
      const squares = squaresIn(x),
        [a, b] = x.args,
        mixed = isMixed(x);
      if (x.shape > 1)
        return listed(
          Array.from({ length: x.shape }, (_, k) => all(depends(x) === 3 || mixed ? picked(x, k) : node("pick", [x], 1, "f", k))),
        );
      if (mixed && (x.op === "+" || x.op === "-") && [a, b].every((v) => squaresIn(v).length)) return calc(x.op, all(a), all(b)); // each by itself
      if (mixed || squares.length > 1)
        fail(
          squares.length > 1
            ? "This speaks of others on several squares at once."
            : "On which square are those that are just called `other` here?",
          n.args[0].at,
          squares.length > 1
            ? "Each square has a sum of its own: sum(other(1, 0).energy) * sum(other(2, 0).energy). All squares around together are sum(other(there).energy, there within 2)."
            : "Say it for all of them: other(0, 0).energy is on the own square, other(1, 0).energy on the one to the right.",
        );
      const p = apart(x, (why) => fail("This can't be added up over all others.", n.args[0].at, why));
      return env.state.sum
        ? env.state.sum(p, squares[0] ?? null)
        : fail(
            "Sums over others are only known while a cell lives, below `each step`.",
            n.at,
            "To use it elsewhere, remember it.",
          );
    };
    return v instanceof XY ? new XY(all(v.x), all(v.y)) : all(v);
  }
  /** A sum over the squares around: sum(grass(there), there within 5). In it `there` is the way to the square whose turn it is. */
  function around(n: Extract<Expr, { t: "call" }>, f: string, env: Env): Num | XY {
    const [what, where_] = n.args,
      like = "sum(grass(there), there within 5)";
    if (f !== "sum") return fail("Only sum() goes through the squares around.", n.at, like);
    if (n.args.length !== 2 || where_.t !== "within" || where_.a.t !== "name" || where_.a.name !== "there")
      return fail("sum() goes through the squares around like this: ... , there within 5)", n.at, like);
    if (env.there)
      fail(
        "This would go through the squares around each of the squares around.",
        n.at,
        env.inside === "place"
          ? "Give the inner sum a name of its own in `place`: crowd = sum(grass(there), there within 5). Then each square works it out once, and others can look at it: sum(crowd(there), there within 5). If it is the same for all squares, its name alone will do."
          : "Let cells remember the inner sum, or put it down at places, and add that up in the next step. If it is the same for all squares, give it a name before.",
      );
    firstAround ??= n.at;
    const squares = within_(where_.b, env),
      there = wayThere(squares),
      inner: Env = {
        ...env,
        there: squares.x.length,
        other: "around",
        params: new Map([...(env.params ?? []), ["there", { value: there }]]),
      },
      each = ev(what, inner);
    for (const x of each instanceof XY ? [each.x, each.y] : [each]) dividesByNothing(x, squares, what.at);
    const v = isOfOthers(each) ? overOthers(each, n, inner) : each instanceof XY ? each : number(each, what.at),
      all = (x: Num): Num => {
        const known = x.constant ? squares.x.map(() => x.data) : bySquare(x);
        if (known) return num(known.reduce((sum: number, v) => sum + Number(v), 0));
        if (!isBySquare(x))
          fail(
            `\`${src(what.at)}\` is the same for each of these squares.`,
            what.at,
            "grass(there) is what lies on the square whose turn it is, others(there) how many cells there are on it, and length(there) says how far away it is.",
          );
        return overSquares(squares, real(x));
      };
    return v instanceof XY ? new XY(all(v.x), all(v.y)) : all(v);
  }
  /** Refuses a sum over squares in which something is divided by 0 on one of them, as on one's own in grass(there) / length(there). What an `if` leaves out doesn't count, nor what goes through something that keeps it small. */
  function dividesByNothing(n: Num, squares: Squares, at: At): void {
    const all = need([n]),
      isZero = (x: Num, k: number) => Number(bySquare(x)?.[k] ?? 1) === 0,
      over = all.filter((x) => x.op === "/" && !x.args[1].constant && bySquare(x.args[1]));
    for (let k = 0; k < squares.x.length; k++) {
      if (!over.some((x) => isZero(x.args[1], k)) || (looking -= all.length) <= 0) continue;
      type Known = number | boolean | undefined;
      const values_ = new Map<Num, Known>(),
        known = (x: Num): Known => {
          if (!values_.has(x)) values_.set(x, valueOf(x));
          return values_.get(x);
        },
        valueOf = (x: Num): Known => {
          if (x.constant) return x.data;
          const all = bySquare(x);
          if (all) return all[k] as Known;
          // One of them is enough to know that a & b is false, a | b true, and a * b nothing
          if (x.op === "*") return x.args.some((v) => Number(known(v) ?? 1) === 0) ? 0 : undefined;
          return ["&", "|"].includes(x.op)
            ? x.args.map(known).find((v) => v !== undefined && Boolean(v) === (x.op === "|"))
            : undefined;
        },
        done = new Map<Num, boolean>(),
        counts = (x: Num): boolean => {
          if (!done.has(x)) done.set(x, find(x));
          return done.get(x)!;
        },
        find = (x: Num): boolean => {
          const [a, b, c] = x.args;
          if (x.op === "/") return (!b.constant && isZero(b, k) && Number(known(a) ?? 1) !== 0) || counts(a);
          if (x.op === "where") {
            const is = known(a);
            return is === undefined ? counts(b) || counts(c) : counts(is ? b : c);
          }
          return ["+", "-", "*", "sum", "pick", "real"].includes(x.op) && known(x) !== 0 && x.args.some(counts);
        };
      if (!counts(n)) continue;
      const own_ = squares.x[k] === 0 && squares.y[k] === 0;
      fail(
        `${own_ ? "On one's own square" : `On the square (${squares.x[k]}, ${squares.y[k]})`} this divides by 0.`,
        at,
        own_
          ? "There the way is (0, 0). Divide by 1 + length(there), or leave that square out: if length(there) > 0 then grass(there) / length(there) else 0"
          : "",
      );
    }
  }
  /** Does this stand for many numbers, one for each of the others, because `other.x` stands in it outside of a sum, or in something that it uses? */
  const ofOthers = (n: any, env: Pick<Env, "vars" | "params">): boolean => {
    if (!n || typeof n !== "object") return false;
    pay(60);
    if (Array.isArray(n)) return n.some((x) => ofOthers(x, env));
    if (n.t === "dot" && who_(n) === "other" && !names.has("other")) return true;
    if (n.t === "name") {
      const p = env.params?.get(n.name),
        v = env.vars.get(n.name),
        e = names.get(n.name);
      if (p?.value) return isOfOthers(p.value);
      if (p) {
        deeper(n.at);
        const is = ofOthers(p.ast, p.env!);
        within--;
        return is;
      }
      return v ? !!v.many : e?.what === "formula" && !e.params && isOpen(e);
    }
    if (n.t === "call" && n.f.t === "name") {
      if (n.f.name === "sum") return false;
      const f = env.vars.get(n.f.name)?.fn ?? names.get(n.f.name);
      if (f?.what === "formula" && f.params && isOpen(f)) return true;
    }
    return Object.entries(n).some(([k, x]) => k !== "at" && ofOthers(x, env));
  };
  /** The same for a formula, or for a function, whatever it gets. */
  function isOpen(e: Formula): boolean {
    if (!open_.has(e)) {
      open_.set(e, false); // (nothing depends on itself)
      deeper(e.at!);
      open_.set(
        e,
        ofOthers(e.value, {
          vars: e.env?.vars ?? new Names(),
          params: new Map([...(e.env?.params ?? []), ...(e.params ?? []).map((p) => [p.name, { value: num(0) }] as const)]),
        }),
      );
      within--;
    }
    return open_.get(e)!;
  }
  const open_ = new Map<Formula, boolean>();
  /** Where a formula or a function is worked out that stands in a sum over the others, or in an arrow that takes from them. If it says nothing about each of them, it means the same as anywhere else: what it adds up over the others by itself is a number like any other. */
  const amongOthers = (env: Env, open: () => boolean): Env["other"] =>
    (env.other === "sum" || env.other === "arrow") && !open() ? false : env.other;
  /** Whose something is, if somebody writes other.x, other(1, 0).x or child.x. */
  const who_ = (n: { of: Expr }): string | null =>
    n.of.t === "name" ? n.of.name : n.of.t === "call" && n.of.f.t === "name" ? n.of.f.name : null;
  const offsets: XY[] = [],
    /** The squares on which the others are of whom this speaks, as far as it says so. Just `other` stands for those of whom it speaks anyway: sum(other(d).teeth * fit(skin, other.skin)). */
    squaresIn = (n: Num): XY[] => {
      const out = new Map<string, XY>();
      rebuilt(n, (x) => {
        if (x.op === "theirs" && x.data !== null) out.set(squareOf(offsets[x.data]), offsets[x.data]);
        return null;
      });
      return [...out.values()];
    },
    /** The same text for the same square. */
    squareOf = (off?: XY | null): string =>
      !off || [off.x, off.y].every((v) => v.constant && Number(v.data) === 0) ? "own" : `${off.x.id} ${off.y.id}`,
    mixed_ = new Map<Num, boolean>(),
    /** Whether something of others on one square is added to something of others on another one, or nobody can tell on which: `other(1, 0).teeth + other.teeth`. */
    isMixed = (n: Num): boolean => {
      if (!mixed_.has(n)) {
        const theirs = n.args.filter((a) => depends(a) & 2),
          of = (v: Num) => squaresIn(v).map(squareOf).sort().join(", "),
          adds = ["+", "-", "where"].includes(n.op) && theirs.length === 2;
        mixed_.set(
          n,
          (adds && of(theirs[0]) !== of(theirs[1])) ||
            (((n.op === "*" && theirs.length === 1) || ["+", "-", "/", "where", "real", "pick", "sum"].includes(n.op)) &&
              theirs.some(isMixed)),
        );
      }
      return mixed_.get(n)!;
    };

  function indexed(n: Extract<Expr, { t: "index" }>, env: Env): Num {
    const soup = lyingIn(n.of, env);
    if (soup?.e.what === "soup") {
      used.add(soup.e.name);
      const w = whole(number(ev(n.k, env), n.k.at)),
        off = together(soup.off(), env.shift);
      return env.state.soup
        ? env.state.soup(soup.e, w, off && reach(off, n.at))
        : fail("What lies at places isn't known here.", n.at);
    }
    const table = tableIn(n.of, env);
    if (table) return rowOf(table, n, env);
    const v = ev(n.of, env);
    if (v instanceof XY || v.shape === 1)
      return fail(
        `\`${src(n.of.at)}\` is no row, so it has no places [ ].`,
        n.at,
        v instanceof XY ? "The two numbers of a direction are v.x and v.y." : "",
      );
    return chosen(v, number(ev(n.k, inside(n, env)), n.k.at), n);
  }
  /** What has been declared under this name: taste, food(1, 0), other.store ... */
  const entryIn = (n: Expr, env?: Env) => {
      const name = n.t === "name" || n.t === "dot" ? n.name : n.t === "call" && n.f.t === "name" ? n.f.name : "",
        e = env?.params?.has(name) ? undefined : names.get(name);
      return e && "n" in e && e.what !== "soup" ? e : undefined;
    },
    tableIn = (n: Expr, env?: Env): Table | undefined => {
      const e = entryIn(n, env);
      return e?.what === "gene" && e.rows ? (e as Table) : undefined;
    },
    /** How many places there are for what stands in square brackets behind this, and what they are called. */
    rowIn = (n: Expr, env?: Env): { n: number; names?: string[] } | undefined =>
      n.t === "index" ? tableIn(n.of, env) : (tableIn(n, env)?.rows ?? entryIn(n, env));
  /** Within the square brackets behind a row the names of its own places count. */
  function inside({ of: row, k }: { of: Expr; k: Expr }, env: Env): Env {
    const own = rowIn(row, env)?.names;
    return own
      ? {
          ...env,
          params: new Map([...own.map((n, k) => [n, { value: num(k) }] as const), ...(env.params ?? [])]),
          places: k.t === "name" ? `\`${src(row.at)}\` has ${own.join(", ")}.` : undefined,
        }
      : env;
  }
  /** One row of a table: jobs[kind]. Its numbers lie one behind the other in a single long row. */
  function rowOf(table: Table, n: Extract<Expr, { t: "index" }>, env: Env): Num {
    const k = single(ev(n.k, inside(n, env)), n.k.at, "the number of a row"),
      all =
        n.of.t !== "dot"
          ? (env.state.gene?.(table) ?? fail("Genes aren't known here.", n.at))
          : who_(n.of) === "other"
            ? (theirs(n.of, env, true) as Num)
            : aCell(n.of.of, env)
              ? (known(ev(n.of.of, env) as Num, n.of, env, true) as Num)
              : (ev(n.of, env) as Num); // (that says why it can't be done)
    used.add(table.name);
    if (k.constant && !(Number.isInteger(k.data) && k.data >= 0 && k.data < table.rows.n))
      fail(`\`${src(n.of.at)}\` has the rows 0 to ${table.rows.n - 1}, not ${k.data}.`, n.k.at);
    // (Which places of the row, that depends on nobody: with `each` it would be something of mine)
    const places = n.of.t === "dot" ? num(Array.from({ length: table.n }, (_, k) => k)) : each(table.n);
    return node("choose", [all, add(mul(inRow(k, n), table.n), places)], table.n, all.kind);
  }
  /** habit[kind] = 1: the row as it is now, in which this place has another value. A daughter's is that of her mother before it is set. */
  function placedIn(n: Extract<Expr, { t: "placed" }>, env: Env): Num | XY {
    const { of } = n,
      her = of.t === "dot" && who_(of) === "child" && !names.has("child") ? names.get(of.name) : undefined;
    if (her?.what === "gene")
      fail(
        `\`${src(of.at)}\` can only be set as a whole.`,
        of.at,
        `What is set is copied without mistakes, so say that of all of it: ${src(of.at)} = if 0..${her.n - 1} = 2 then 1 else ${her.name}`,
      );
    const row = her?.what === "memory" && !env.child?.has(her.name) ? remembered(her) : ev(of, env),
      its = her ?? (of.t === "name" ? names.get(of.name) : undefined),
      // (If all of it has just been set to one thing, that is one, but the row has as many places as ever: tied = nobody, tied[2] = met)
      shape = Math.max((row instanceof XY ? row.x : row).shape, its?.what === "memory" ? its.n : 1),
      v = ev(n.value, env),
      k = single(ev(n.k, inside(n, env)), n.k.at, "the number of a place");
    if (shape === 1) fail(`\`${src(of.at)}\` is no row, so it has no places [ ].`, of.at);
    if (k.constant && !(Number.isInteger(k.data) && k.data >= 0 && k.data < shape))
      fail(`\`${src(of.at)}\` has the places 0 to ${shape - 1}, not ${k.data}.`, n.k.at);
    if ((v instanceof XY ? v.x : v).shape > 1) fail(`One place of a row gets one thing, and this is ${kind(v)}.`, n.value.at);
    if (!asCell(row) !== !asCell(v))
      fail(
        `\`${src(of.at)}\` is ${kind(row)}, and this is ${kind(v)}.`,
        n.value.at,
        asCell(row) ? `${src(of.at)}[0] = met, or ${src(of.at)}[0] = nobody` : "",
      );
    return either(calc("==", each(shape), k.constant ? k : wholeWithin(k, shape)), v, row, n.value, of);
  }
  function chosen(v: Num, k: Num, n: Extract<Expr, { t: "index" }>): Num {
    if (!k.constant) {
      if (!isDaughter(v)) return node("choose", [v, k], k.shape, v.kind);
      // Where she will lie isn't known yet, so such a row can't be put together before
      const at = wholeWithin(k, v.shape),
        all = Array.from({ length: v.shape }, (_, j) => picked(v, j));
      return all.reduceRight((rest, x, j) => where(calc("==", at, j), x, rest));
    }
    const j = Number(k.data);
    if (!Number.isInteger(j) || j < 0 || j >= v.shape)
      fail(`\`${src(n.of.at)}\` has the places 0 to ${v.shape - 1}, not ${j}.`, n.k.at);
    if (v.kind === "c") return picked(v, j);
    return pick(v, j);
  }
  function dotted(n: Extract<Expr, { t: "dot" }>, env: Env): Num | XY {
    const who = who_(n);
    if (who === "other" && !names.has("other")) return theirs(n, env);
    if (who === "child" && !names.has("child")) {
      const e = names.get(n.name);
      if (!env.child) return fail("There is a daughter only below `divides when`.", n.at);
      if (!e) return unknown(n.name, n.nameAt, env);
      used.add(n.name);
      return (
        env.child.get(n.name) ??
        (e.what === "gene"
          ? fail(
              `What the daughter inherits isn't known yet: \`${n.name}\` is copied, with mistakes, when she is born.`,
              n.at,
              `Use her mother's, ${n.name}, or say what she gets: child.${n.name} = ...`,
            )
          : fail(`\`child.${n.name}\` isn't known here.`, n.at))
      );
    }
    const v = ev(n.of, env);
    const one = asCell(v);
    if (one) return known(one, n, env);
    if (v instanceof XY) {
      if (n.name === "x" || n.name === "y") return v[n.name];
      return fail(`A direction has no \`.${n.name}\`, only .x and .y.`, n.nameAt);
    }
    if (n.name === "next" || n.name === "before") {
      if (v.shape === 1) fail(`\`${src(n.of.at)}\` is no row, so it has no next one.`, n.at);
      return shifted(number(v, n.of.at), n.name === "next" ? -1 : 1);
    }
    return fail(
      `I don't understand \`.${n.name}\`.`,
      n.nameAt,
      names.get(n.name)?.what === "element"
        ? `It is written ${src(n.of.at)}[${n.name}].`
        : v.shape > 1
          ? "food.next and food.before are the same row one place further or back; food[2] is one of its numbers."
          : "",
    );
  }
  /** Something that the other cells on a square have, inherit or remember: what each of them would say about itself. `all`: a table, with all of its rows. */
  function theirs(n: Extract<Expr, { t: "dot" }>, env: Env, all = false): Num | XY {
    if (!env.other)
      fail(
        `\`${src(n.at)}\` stands for many cells.`,
        n.at,
        `Say what is to be done with all of them: sum(${src(n.at)}), or take something from them with an arrow: other.energy -> energy at 10% * other.energy`,
      );
    if (env.state !== atFirst) lineNow?.theirs.set(n.name, src(n.at));
    const e = another(n, env),
      way = together(n.of.t === "call" ? offset(n.of.args, env, n.of.at) : null, env.shift), // (a formula can be looked at from another square)
      off = way && reach(way, n.of.at);
    const state = env.state.begin ?? env.state,
      v =
        all && e?.what === "gene"
          ? state.gene!(e)
          : ev(
              { t: "name", name: n.name, at: n.nameAt },
              { ...env, vars: new Names(), params: null, other: false, shift: null, there: undefined, each: undefined, state },
            ),
      key = off ? offsets.push(off) - 1 : null,
      wrap = (x: Num) => node("theirs", [x], x.shape, x.kind, key);
    if (asCell(v)) return foreign(n.at);
    return v instanceof XY ? new XY(wrap(v.x), wrap(v.y)) : v.constant ? v : wrap(v);
  }

  // --- what there is: settings, knobs, amounts, genes, memory, formulas
  for (const k of part("knob"))
    attempt(() => {
      // What is worked out first in a world has a say in how some calculations are rounded (numberOf in graph.ts). In the first worlds that was where the knob stands, and only then its range, so it stays like that
      const said = wished && Object.hasOwn(wished, k.name) ? asNumber(wished[k.name]) : NaN,
        size: Expr = { t: "number", v: Math.abs(said), bits: false, share: false, text: String(said), at: k.nameAt },
        value = Number.isFinite(said) ? constant(said < 0 ? { t: "minus", a: size, at: k.nameAt } : size) : null,
        [low, high] = [constant(k.low), constant(k.high)],
        about = written
          .slice(k.at.line, k.high.at.line + 1)
          .map((l) => cut(l)[1].slice(1).trim())
          .filter(Boolean)
          .join(" ");
      if (!(low < high)) fail("A knob goes from a smaller number to a larger one.", { ...k.low.at, to: k.high.at.to });
      if (!about)
        note(k.at, `what does the knob \`${k.name}\` do? Say it behind it, for whoever turns it: # how fast food comes back`);
      ranges[k.name] = { low, high, about, share: [k.low, k.high].some((x) => src(x.at).includes("%")) };
      knobs[k.name] = value ?? middle(low, high);
      declare(k.name, k.nameAt, { what: "knob", value: knobs[k.name], inside: null, ...NAMED });
    }, [k.name]);
  if (!mistakes.length) {
    const odd = wished ? wrongKnobs(ranges, wished) : [];
    if (odd.length) throw new Misfits(odd);
    // From the beginning, as if somebody had said it
    if (!wished && Object.keys(knobs).length) return read(text, { side: SIDE, dark, dish, effort, knobs });
  }
  for (const [list, inside] of [
    [statements, null],
    [of("place"), "place"],
    [of("cell"), "cell"],
  ] as const)
    for (const s of list)
      if (s.t === "set")
        attempt(() => declare(s.name, s.nameAt, { what: "formula", params: s.params, value: s.value, inside }), [s.name]);
  const settings: { room?: number; rounds?: number; mutation: number; swap: number } = { mutation: 0.05, swap: 0 },
    said = new Set<string>();
  let by = num(0.3),
    byAst: Expr | null = null;
  for (const s of of("world"))
    attempt(() => {
      if (s.t !== "setting") return;
      const like = SETTINGS[s.name];
      if (!like) {
        const near = nearest(s.name, Object.keys(SETTINGS));
        if (ELSEWHERE_NOW[s.name]) fail(`Laws don't say \`${s.name}\`.`, s.at, ELSEWHERE_NOW[s.name]);
        fail(
          `There is no setting \`${s.name}\`.${near ? ` Did you mean \`${near}\`?` : ""}`,
          s.at,
          `There are: ${Object.keys(SETTINGS).join(", ")}.`,
        );
      }
      const v = constant(s.value);
      if (!(v >= like.from && v <= like.to))
        fail(`${s.name} lies between ${like.from} and ${like.to}: ${like.says}.`, s.value.at);
      if (said.has(s.name)) fail(`\`${s.name}\` is said twice.`, s.at);
      settings[s.name as keyof typeof settings] = v;
      said.add(s.name);
      if (s.by) {
        if (s.name !== "mutation") fail("Only mutation has a `by`.", s.by.at);
        byAst = s.by;
      }
    });
  /** How many of something there are: food[4], taste[food] (one for each food), matter[red, green, blue]. */
  function sized(d: Pick<Declared, "name" | "size">): {
    n: number;
    of?: string;
    word?: true;
    angle?: true;
    names?: string[];
  } {
    if (!d.size) return { n: 1 };
    const [a] = d.size;
    if (d.size.length > 1) {
      d.size.forEach((x, k) => {
        if (x.t !== "name") fail("Several things in square brackets are the names of its places: matter[red, green, blue]", x.at);
        const old = names.get(x.name);
        if (old?.what !== "element")
          declare(x.name, x.at, { what: "element", rows: [{ row: d.name, k }], inside: null, ...NAMED });
        else if (old.rows.at(-1)!.row === d.name) fail(`\`${d.name}\` has two places called \`${x.name}\`.`, x.at);
        else old.rows.push({ row: d.name, k });
        used.add(x.name);
      });
      return { n: d.size.length, names: d.size.map((x) => (x.t === "name" ? x.name : "")) };
    }
    if (a.t === "name" && a.name === "word" && !names.has("word")) return { n: 1, word: true };
    if (a.t === "name" && a.name === "angle" && !names.has("angle")) return { n: 3, angle: true };
    const e = a.t === "name" ? names.get(a.name) : undefined;
    if (a.t === "name" && (e?.what === "water" || e?.what === "own" || e?.what === "gene" || e?.what === "memory")) {
      used.add(a.name);
      if (!(e.n > 1)) fail(`\`${a.name}\` is a single thing, so there is nothing to have one for each of.`, a.at);
      if (e.what === "gene" && e.rows) fail(`\`${a.name}\` is no row.`, a.at);
      return { n: e.n, of: (e.what === "gene" && e.of) || a.name, names: e.names };
    }
    if (a.t === "name" && !e)
      fail(
        `There is no row called \`${a.name}\`.`,
        a.at,
        "How many? A number (food[4]), or the name of another row (taste[food]: one for each food).",
      );
    const n = constant(a, "How many there are");
    if (!Number.isInteger(n) || n < 2 || n > 128) fail("A row has 2 to 128 numbers.", a.at);
    return { n };
  }
  const noTable = (d: Declared): never =>
    fail("Only what cells inherit can be a table.", d.at, "Everything else is a single number or a row: food[4].");
  /** What stands behind a property, for example the 5% in `fades 5%`. */
  const value = (p: Prop): Expr => p.v ?? fail("Here something is missing.", p.at);
  const worthOf = (p: Record<string, Prop>, n: number): Num => {
    if (!p.worth) return num(1);
    const w = value(p.worth),
      v = number(ev(w, base("top", {})), w.at);
    if (v.shape > 1 && v.shape !== n) fail(`This is a row of ${v.shape}, and there are ${n}.`, w.at);
    if (!(bounds(v)[0] >= 0)) fail("Nothing is worth less than nothing.", w.at);
    return v;
  };
  const waters: (Water | Soup)[] = [],
    parts: (Gene | Carried | Net)[] = [],
    safe = (n: string) => (["energy", "speed", "kin"].includes(n) ? `${n}__` : n); // names of parts that wgsl.ts uses for something of its own
  let slot = false; // whether there is a single amount already
  for (const s of of("place"))
    if (s.t === "has")
      for (const d of s.names)
        attempt(() => {
          if (d.rows) noTable(d);
          const { props: p } = s,
            { n, word, angle, names } = sized(d),
            /** One share for all numbers of a row, or one for each. */
            shares = (x: Prop, most: number, what: string): number | number[] => {
              const { at } = value(x),
                v = number(ev(value(x), base("top", {})), at),
                f = fixed(v),
                all: number[] = f === null ? fail(`${what} has to be known before the world runs.`, at) : [f].flat().map(Number);
              if (v.shape > 1 && v.shape !== n) fail(`This is a row of ${v.shape}, and there are ${n}.`, at);
              if (all.some((y) => !(y >= 0 && y <= most))) fail(`${what} lies between 0% and ${100 * most}%.`, at);
              return v.shape > 1 ? all : all[0];
            },
            share = (x: Prop, most: number, what: string): number => {
              const v = shares(x, most, what);
              return Array.isArray(v) ? fail(`${what} is one number for all words.`, x.at) : v;
            };
          if (angle)
            fail(
              "An amount has no angle.",
              d.at,
              `Three amounts say as much: has ${d.name}[3] worth 0, and -> ${d.name} at 0.1 * fit(skin, (0..2) / 3). How they are read stands in guide/advice.md, under "A scent with a direction".`,
            );
          if (word) {
            if (p.kept) fail("A soup of words has no `kept`.", p.kept.at);
            const places = p.holds ? constant(value(p.holds)) : 15;
            if (![7, 15, 31].includes(places))
              fail("On a square there is room for 7, 15 or 31 different words.", value(p.holds).at);
            if (waters.some((w) => w instanceof Soup)) fail("There can be one soup of words in a world.", d.at);
            const soup = new Soup({
              name: d.name,
              places,
              fade: p.fades ? share(p.fades, 1, "What fades") : 0,
              stir: p.spreads ? share(p.spreads, 1, "What spreads") : 0,
            });
            waters.push(soup);
            return declare(d.name, d.at, {
              what: "soup",
              inside: "place",
              soup,
              n: 1,
              worth: (w: Num) =>
                p.worth
                  ? number(ev(value(p.worth), base("top", {}, { params: new Map([["word", { value: w }]]) })), value(p.worth).at)
                  : num(1),
              ...NAMED,
            });
          }
          if (p.holds) fail("Only a soup of words `holds` so many: soup[word] holds 15", p.holds.at);
          const worth = worthOf(p, n);
          const water = new Water({
            name: d.name,
            n,
            fade: p.fades ? shares(p.fades, 1, "What fades") : 0,
            spread: p.spreads ? shares(p.spreads, 4, "What spreads") : 0,
            kept: p.kept ? Array.from({ length: n }, (_, k) => k) : [],
          });
          if (p.kept && water.fade.some(Boolean)) fail(`\`${d.name}\` is kept, so it can't fade.`, p.fades.at);
          waters.push(water);
          declare(d.name, d.at, {
            what: "water",
            inside: "place",
            water,
            n,
            names,
            kept: !!p.kept,
            worth,
            ...NAMED,
          });
        }, [d.name]);
  for (const s of of("cell"))
    if (s.t === "has")
      for (const d of s.names)
        attempt(() => {
          if (d.rows) noTable(d);
          const { n, word, angle, names } = sized(d);
          if (word) fail("Cells can't hold a soup, only single amounts and rows of them.", d.at);
          if (angle) fail("An amount has no angle.", d.at, `A cell can remember one: remembers ${d.name} angle`);
          const first = !slot && n === 1,
            carried = first ? null : new Carried({ name: safe(d.name), n });
          if (carried) {
            carried.amount = true;
            parts.push(carried);
          }
          declare(d.name, d.at, {
            what: "own",
            inside: "cell",
            ...{ n, names },
            carried,
            slot: first,
            kept: !!s.props.kept,
            worth: worthOf(s.props, n),
            ...NAMED,
          });
          if (first) slot = true;
        }, [d.name]);
  for (const s of of("cell"))
    if (s.t === "inherits")
      for (const d of s.names)
        attempt(() => {
          const { props: p } = s,
            rows = d.rows && sized({ name: d.name, size: d.rows }),
            { n, word, angle, names, of: each_ } = sized(d);
          if (word || rows?.word) fail("A gene that is a word: inherits door word", d.at);
          if (angle || rows?.angle) fail("A gene that is an angle: inherits skin angle", d.at);
          const kinds = ["angle", "word", "whole"].filter((k) => p[k]);
          if (kinds.length > 1) fail(`A gene is one of these: ${kinds.join(" or ")}.`, p[kinds[1]].at);
          const pair = (x: Prop): [number, number] => {
            const [a, b] = [constant(value(x)), constant(x.to ?? value(x))];
            if (!(a < b)) fail(`From ${a} to ${b}: the first number has to be the smaller one.`, value(x).at);
            return [a, b];
          };
          const kind_ = p.word ? "bits" : p.angle ? "angle" : p.whole ? "count" : "number",
            within = p.within ? pair(p.within) : null;
          if (p.whole && !within) fail("From where to where? inherits legs whole within 0 to 6", p.whole.at);
          if (p.whole && within && !within.every(Number.isInteger))
            fail("A whole number lies within two whole numbers.", value(p.within).at);
          if ((p.word || p.angle) && (within || p.by))
            fail(
              p.word
                ? "A word has 16 bits; now and then one of them changes."
                : "An angle goes from 0 to 1, a full turn, and drifts slowly.",
              (p.within ?? p.by).at,
              `How often it changes can be said: ${d.name} ${p.word ? "word" : "angle"} changes 1%`,
            );
          const [low, high] = within ?? (p.angle ? [0, 1] : [-8, 8]);
          const gene = new Gene({
            name: safe(d.name),
            n: n * (rows?.n ?? 1),
            row: n,
            kind: kind_,
            low,
            high,
            of: !!each_,
            rowsOf: !!rows?.of,
            size: p.by ? constant(value(p.by)) : null,
            rate: p.changes ? often(value(p.changes)) : null,
          });
          parts.push(gene);
          declare(d.name, d.at, { what: "gene", inside: "cell", gene, n, names, rows, of: each_, whole: !!p.whole, ...NAMED });
        }, [d.name]);
  for (const s of of("cell"))
    if (s.t === "remembers")
      for (const d of s.names)
        attempt(() => {
          if (d.rows) noTable(d);
          const { n, word, angle, names } = sized(d),
            { props: p } = s;
          if (word) fail("To remember a word: remembers guest word", d.at);
          if (angle) fail("To remember an angle: remembers coat angle", d.at);
          const kinds = ["word", "angle", "flag", "direction", "cell"].filter((k) => p[k]);
          if (kinds.length > 1) fail(`What a cell remembers is one of these: ${kinds.join(" or ")}.`, p[kinds[1]].at);
          const type = p.word ? "word" : p.direction ? "pair" : p.flag ? "truth" : p.cell ? "cell" : "number",
            make = (name: string) => {
              const c = new Carried({ name, n });
              c.truth = type === "truth";
              c.cell = type === "cell";
              parts.push(c);
              return c;
            };
          declare(d.name, d.at, {
            what: "memory",
            inside: "cell",
            ...{ n, names },
            type,
            angle: !!p.angle,
            carried: make(type === "pair" ? `${d.name}__x` : safe(d.name)),
            second: type === "pair" ? make(`${d.name}__y`) : null,
            ...NAMED,
          });
        }, [d.name]);
  if (!hasCells && !part("place").length)
    mistakes.push(
      new Mistake(
        "There is nothing in this world, neither places nor cells.",
        { line: Math.max(text.trimEnd().split("\n").length - 1, 0), from: 0, to: 1 },
        "What lies on its ground and how that changes stands below `place`: has grass, and -> grass at 0.01. What cells have, inherit and do stands below `cell`. A world can do without one of the two.",
      ),
    );
  if (!hasCells)
    for (const s of of("world"))
      if (s.t === "setting" && CELLS_ONLY.includes(s.name)) note(s.at, `\`${s.name}\` is about cells, and this world has none.`);
  stop();

  // --- the different views of a cell: as it lies in memory, while it lives, after it has lived
  const own = [...names.values()].filter((e) => e.what === "own"),
    memories = [...names.values()].filter((e) => e.what === "memory"),
    zero = [num(0), num(0)],
    at = (off: XY | null) => (off ? [off.x, off.y] : zero);
  const stored = (c: Carried): Num => node("held", [], c.n, "f", ["", c]),
    remembered = (e: Remembered): Num | XY =>
      e.second
        ? new XY(stored(e.carried), stored(e.second))
        : e.type === "truth"
          ? calc(">", stored(e.carried), 0.5)
          : e.type === "word"
            ? whole(stored(e.carried))
            : e.type === "cell"
              ? node("tied", [], e.n, "c", e.carried)
              : stored(e.carried),
    cell = (what: string): Num =>
      what === "age" ? node("real", [node("cell", [], null, "i", "age")]) : node("cell", [], null, "f", what);
  const gene = (e: Inherited): Num => {
    const g = node("gene", [], e.gene.n, e.gene.kind === "bits" ? "i" : "f", e.gene);
    return e.whole ? calc("floor", g) : g; // it is whole already; this way pairs.ts can see it, too
  };
  const asStored = (more: Partial<State>): State & Whole => ({
    own: new Map(own.map((e) => [e, e.carried ? stored(e.carried) : cell("energy")])),
    mem: new Names(memories.map((e) => [e.name, remembered(e)] as const)),
    gene,
    speed: new XY(cell("speed.x"), cell("speed.y")),
    age: cell("age"),
    ...more,
  });
  const near = (e: AtPlaces, off: XY | null, smooth = false): Num => node(smooth ? "look" : "square", at(off), e.n, "f", e.water),
    soup = (s: InSoup, w: Num, off: XY | null): Num => node("much", [w, ...at(off)], w.shape, "f", s.soup),
    strange = (s: InSoup, w: Num, off: XY | null): Num => node("strange", [w, ...at(off)], 1, "f", s.soup);

  // --- arrows
  /** One side of an arrow: which amount it is, and how much of it. */
  function side(s: SideText, env: Env, right: boolean): PartSide {
    const share = s.share ? number(ev(s.share, env), s.share.at) : right ? null : num(1);
    if (!right && !(share?.constant && Number(share.data) > 0))
      fail(
        "On the left side, how much of each has to be a number above 0 that is known before: 2 water + light -> sugar",
        s.share?.at,
      );
    let n = s.what,
      pick: (NonNullable<PartSide["pick"]> & { at: At }) | null = null,
      off: XY | null = null,
      word: Num | null = null;
    if (n.t === "nothing") {
      if (!right) fail("Something that comes from nothing has nothing on its left: -> grass at 0.01", n.at);
      return { kind: "nothing", share, at: n.at };
    }
    if (
      n.t === "dot" &&
      (n.name === "next" || n.name === "before") &&
      !(n.of.t === "name" && ["other", "child"].includes(n.of.name))
    ) {
      if (!right) fail("On the left stands the row itself; `.next` and `.before` say where it goes.", n.at);
      pick = { by: n.name === "next" ? 1 : -1, at: n.at };
      n = n.of;
    }
    if (n.t === "index") {
      const k = number(ev(n.k, inside(n, env)), n.k.at);
      if (names.get(who_(n) ?? "")?.what === "soup") word = whole(k);
      else {
        if (pick) fail("`.next` and `.before` belong to whole rows.", n.at, "Say which place it is: food[1], or food[1..3].");
        pick = k.shape > 1 ? { part: partOf(k, n), at: n.k.at } : { k: inRow(k, n), at: n.k.at };
      }
      n = n.of;
    }
    const who = n.t === "dot" ? who_(n) : null;
    if (n.t === "dot" && !(who === "other" || who === "child") && aCell(n.of, env)) {
      const e = names.get(n.name),
        its = src(n.of.at);
      if (!e) unknown(n.name, n.nameAt, env);
      if (e.what === "broken") throw new Skip();
      if (e.what !== "own")
        fail(
          `Arrows move amounts, and \`${n.name}\` is ${ARTICLE[e.what]}.`,
          n.nameAt,
          "Amounts of a cell are declared with `has`.",
        );
      if (right)
        fail(
          "A cell can't give anything to a single other one.",
          n.at,
          `The other one can take it, as much as this one lets it: ${its}.${n.name} -> ${n.name} at ${its}.gives * ${its}.${n.name}. Or something is put down for all: energy -> food at 0.1`,
        );
      if (pick) placed(pick, e);
      const from = ev(n.of, env) as Num;
      known(from, n, env); // (says so if nothing is known of it here)
      return { kind: "known", entry: e, pick, share, who: from, at: n.at };
    }
    if (n.t === "dot" && (who === "other" || who === "child")) {
      const e = names.get(n.name);
      if (!e) unknown(n.name, n.nameAt, env);
      if (e.what === "broken") throw new Skip();
      if (e.what !== "own")
        fail(
          `Arrows move amounts, and \`${n.name}\` is ${ARTICLE[e.what]}.`,
          n.nameAt,
          `Amounts of a cell are declared with \`has\`.`,
        );
      used.add(n.name);
      if (pick) placed(pick, e);
      if (who === "other") {
        if (right)
          fail(
            "A cell can't give anything to single others.",
            n.at,
            "It can put something down where it is: energy -> food at 0.1. Or the others take it: other.energy -> energy at ...",
          );
        if (!env.state.sum) fail("Others can only be bitten while a cell lives, below `each step`.", n.at);
        if (n.of.t === "call") off = reach(offset(n.of.args, env, n.of.at), n.of.at);
        return { kind: "other", entry: e, pick, share, off, at: n.at };
      }
      if (!env.child) fail("There is a daughter only below `divides when`.", n.at);
      if (!right) fail("The daughter has nothing yet that she could give.", n.at);
      return { kind: "child", entry: e, pick, share, at: n.at };
    }
    if (n.t === "call" && n.f.t === "name") {
      const e = names.get(n.f.name);
      if (e && !["water", "soup", "broken"].includes(e.what))
        fail(`\`${n.f.name}\` doesn't lie at places, so brackets behind it have no meaning.`, n.at);
      off = reach(offset(n.args, env, n.at), n.at);
      n = n.f;
    }
    if (n.t !== "name")
      fail(
        "An arrow leads from one amount to another.",
        n.at,
        n.t === "dot" && names.get(n.name)?.what === "element" ? `It is written ${src(n.of.at)}[${n.name}].` : "",
      );
    const e = names.get(n.name);
    if (!e) {
      if (aCell(n, env))
        fail(
          `Arrows move amounts, and \`${n.name}\` is a cell.`,
          n.at,
          `Something can be taken from it: ${n.name}.energy -> energy at 10% * ${n.name}.energy`,
        );
      if (env.vars.has(n.name) || values[n.name])
        fail(`Arrows move amounts, and \`${n.name}\` is a number.`, n.at, "It is set with `=`.");
      if (functions[n.name]) fail(`\`${n.name}\` is a function.`, n.at);
      const near_ = nearest(
        n.name,
        [...names.values()].filter((x) => x.what === "water" || x.what === "own" || x.what === "soup").map((x) => x.name),
      );
      fail(
        `There is no amount called \`${n.name}\`.`,
        n.at,
        near_
          ? `Did you mean \`${near_}\`?`
          : `Amounts are declared with \`has\`: in \`place\` if they lie at places, in \`cell\` if a cell carries them.`,
      );
    }
    if (e.what === "broken") throw new Skip();
    used.add(n.name);
    if (e.what !== "water" && e.what !== "soup" && e.what !== "own")
      fail(
        `Arrows move amounts, and \`${n.name}\` is ${ARTICLE[e.what]}.`,
        n.at,
        e.what === "memory"
          ? `It is set with \`=\`. If it is something that can't come from nothing, declare it with \`has ${n.name}\` instead of \`remembers\`.`
          : e.what === "gene"
            ? "Genes only change when they are copied."
            : "",
      );
    if (e.inside === "cell" && env.inside === "place")
      fail(
        "A place knows nothing about the cells on it.",
        n.at,
        "What cells take from it and give to it stands below `each step`.",
      );
    if (e.what === "soup" && !word) fail(`${n.name} holds very many different words: which one?`, n.at, `${n.name}[word]`);
    if (pick) placed(pick, e);
    if (word && word.shape > 1)
      fail(
        "One word at a time: this is a row of them.",
        n.at,
        `Take one of them: ${n.name}[row[k]]. A cell can use them in turn, or by chance: k = floor(${word.shape} * random())`,
      );
    if (off && e.what === "soup") fail("Words are taken from the cell's own square and put there.", s.at);
    return {
      kind: e.what === "soup" ? "soup" : e.what === "own" || env.inside === "place" ? "own" : "water",
      entry: e,
      pick,
      off,
      word,
      share,
      at: pick?.part ? s.what.at : n.at,
    };
  }
  /** Are there such places in this row? */
  function placed({ k, part, at }: NonNullable<PartSide["pick"]> & { at: At }, { name, n }: { name: string; n: number }): void {
    if (!(n > 1)) fail(`\`${name}\` is no row.`, at);
    if ((part ?? (k?.constant ? [Number(k.data)] : [])).some((x) => !(x >= 0 && x < n && Number.isInteger(x))))
      fail(`\`${name}\` has the places 0 to ${n - 1}.`, at);
  }
  /** Which places of a row these are, if there are several: food[0..2]. */
  function partOf(k: Num, n: Extract<Expr, { t: "index" }>): number[] {
    const all: number[] | null = fixed(k);
    if (!all)
      return fail(
        "Which part of a row it is has to be known before the world runs: food[0..2].",
        n.k.at,
        "A single place can depend on anything: food[kind].",
      );
    if (new Set(all).size < all.length) fail("Each place can be there only once.", n.k.at);
    return all.map(Number);
  }
  /** A place in a row, as a whole number that surely lies in it. Reading does the same (`choose`): otherwise what goes to a place that there isn't would be lost. */
  function inRow(k: Num, { of: row }: Extract<Expr, { t: "index" }>): Num {
    const e = rowIn(row);
    return k.constant || !e ? k : wholeWithin(k, e.n);
  }
  function wholeWithin(k: Num, n: number): Num {
    let v = k.kind === "i" || ["floor", "real", "index"].includes(k.op) ? k : calc("floor", k);
    if (!(bounds(v)[0] >= 0)) v = max(v, 0);
    if (!(bounds(v)[1] <= n - 1)) v = calc("min", v, n - 1);
    return v;
  }
  /** An arrow as flows.ts wants to have it. */
  function arrow(s: Of<"arrow"> & Here, env: Env): void {
    const from = s.from.map((x) => side(x, env, false)),
      hunts = from.some((f) => f.kind === "other"),
      around = s.within && allAround(s, from, env),
      to = around ? around.to : s.to.map((x) => side(x, env, true)),
      much = around ? around.much : s.much && ev(s.much, { ...env, other: hunts ? "arrow" : false }),
      squares = around?.squares,
      label = s.label?.name ?? null,
      part = [...from, ...to].find((x) => x.pick?.part),
      several = from.find((f) => f.who && f.who.shape > 1); // tied.energy -> energy: so much from each of them
    if (much instanceof XY) fail("How much an arrow moves is a number, and this is a direction.", s.much?.at);
    if (hunts && much && squaresIn(much).some((off) => squareOf(off) !== squareOf(from[0].off)))
      fail(
        "How much is taken from some others can't depend on others on another square.",
        s.much?.at,
        "Add those up before: mass = sum(other(1, 0).energy). Just `other` stands for those from whom something is taken.",
      );
    if (label && (names.has(label) || taken(label) || given_(label)))
      fail(`There is already something called \`${label}\`.`, s.label!.at);
    let flow: Num;
    if (!part && !several) flow = moves(s, { from, to, much, label, squares }, env);
    else {
      // Between parts of rows it is as if it stood there once for each of their places, and from a row of cells once for each of them
      const { at: whole_ } = (part ?? several)!,
        length = part ? part.pick!.part!.length : several!.who!.shape,
        same = (many: number, at: At, what = "") =>
          many === length ||
          fail(
            `\`${src(whole_)}\` has ${length} places, and \`${src(at)}\` has ${many}${what}.`,
            at,
            "An arrow between parts of rows, or from a row of cells, stands for one arrow for each of them, so they have to be of the same length.",
          ),
        one = (x: PartSide, k: number): Side => {
          const row = x.entry && x.entry.n > 1 && !x.pick;
          if (x.pick?.by) fail("`.next` and `.before` belong to whole rows.", x.at, "Say which part it is: food[1..3]");
          if (row || x.pick?.part) same(x.pick?.part?.length ?? x.entry!.n, x.at);
          if (x.who && x.who.shape > 1) same(x.who.shape, x.at);
          return {
            ...x,
            who: x.who && picked(x.who, k),
            share: x.share && picked(x.share, k),
            pick: x.pick?.part ? { k: num(x.pick.part[k]) } : row ? { k: num(k) } : x.pick,
          };
        };
      if (much && much.shape > 1) same(much.shape, s.much!.at, " numbers");
      charge(length * (env.arrows.length + length), s.at); // what is taken from a row by many arrows depends on all of them
      flow = listed(
        Array.from({ length }, (_, k) =>
          moves(
            s,
            {
              from: from.map((x) => one(x, k)),
              to: to.map((x) => one(x, k)),
              much: much && picked(much, k),
              label: label && `${label} ${k}`,
              squares,
            },
            env,
          ),
        ),
      );
    }
    if (label) {
      env.vars.set(label, { value: flow, ast: null });
      env.labels.add(label);
    }
  }
  /** An arrow that goes to all squares around, `there within 1.5`: where it goes, how much of it to each, and to which of these squares. */
  function allAround(
    s: Of<"arrow"> & Here,
    from: PartSide[],
    env: Env,
  ): { to: PartSide[]; much: Num | XY | null; squares: Squares } {
    const all = within_(s.within!, env),
      inner: Env = {
        ...env,
        there: all.x.length,
        each: all,
        params: new Map([...(env.params ?? []), ["there", { value: wayThere(all) }]]),
      },
      // Only what goes there may depend on the way
      to = s.to.map((x) => {
        const t = side(x, inner, true);
        return goesThere(t) ? t : side(x, env, true);
      }),
      odd = s.to.find((x, k) => to[k].share && isBySquare(to[k].share!)),
      much = s.much && ev(s.much, inner);
    if (odd)
      fail(
        "What comes out of an arrow is made in the same way for all squares.",
        odd.share!.at,
        `What depends on \`there\` is how much goes to each, and that stands behind \`at\`: ${ALL_AROUND}`,
      );
    if (!to.some(goesThere)) fail("Nothing here goes to the squares around.", s.at, ALL_AROUND);
    if (from.some((f) => f.kind === "other" || f.kind === "known"))
      fail(
        "What is taken from others can't go to the squares around at once.",
        s.at,
        "Take it first, and give it away with a second arrow.",
      );
    if (much instanceof Num) dividesByNothing(much, all, s.much!.at);
    if (env.inside === "place") firstTold ??= s.at;
    return { to, much, squares: all };
  }
  /** The name of an arrow as the laws have it: if it is about parts of rows, there are several of them, and each has a number behind its name. */
  const nameOf = (label: string): string => label.split(" ")[0];
  /** Whether this may be something else with other knobs: it uses one, or a name that stands for a calculation. */
  const canChange = (n: any): boolean =>
    !!n &&
    typeof n === "object" &&
    (Array.isArray(n)
      ? n.some(canChange)
      : (n.t === "name" &&
          !["water", "soup", "own", "gene", "memory"].includes(names.get(n.name)?.what ?? "") &&
          !functions[n.name]) ||
        Object.entries(n).some(([k, x]) => k !== "at" && k !== "nameAt" && canChange(x)));
  /** One arrow, whose sides and amount are worked out. Gives back how much it really moves. */
  function moves(
    s: Of<"arrow"> & Here,
    { from, to, much, label, squares }: { from: Side[]; to: Side[]; much: Num | null; label: string | null; squares?: Squares },
    env: Env,
  ): Num {
    const muchAt = s.much?.at,
      each_of = !from.length && to.length === 1 && !to[0].pick?.k ? (to[0].entry?.n ?? 1) : 1, // `-> food at 0.01`: so much of each
      row = from.find((f) => f.entry && f.entry.n > 1 && !f.pick)?.entry; // what moves as a whole row
    const v = much && each_of > 1 && much.shape === 1 ? add(number(much, muchAt), num(Array(each_of).fill(0))) : much;
    if (row && v && v.shape > 1 && v.shape !== row.n)
      fail(`\`${row.name}\` has ${row.n} numbers, and this amount has ${v.shape}.`, muchAt);
    for (const t of to)
      if (t.entry && t.entry.n > 1 && !t.pick?.k) {
        const wide = v && v.shape > 1 ? v.shape : (row?.n ?? 1);
        if (wide !== t.entry.n)
          fail(
            wide === 1
              ? `\`${t.entry.name}\` is a row of ${t.entry.n}: which of them gets it?`
              : `\`${t.entry.name}\` has ${t.entry.n} numbers, and what comes has ${wide}.`,
            t.at,
            wide === 1
              ? `For example ${t.entry.name}[0], or an amount that is a row itself: at 0.1 * share(${t.entry.name})`
              : "",
          );
        const [a, b] = [row?.names, t.entry.names],
          odd = b && !t.pick && a?.find((n, k) => b.includes(n) && b[k] !== n);
        if (odd)
          fail(
            `\`${odd}\` has another place in \`${t.entry.name}\` than in \`${row!.name}\`.`,
            t.at,
            "Whole rows go over place by place, whatever their places are called. Declare the names in the same order.",
          );
      }
    for (const f of from)
      if (f.entry?.kept) {
        const shares = to.filter((t) => t.entry?.kept).map((t) => t.share),
          whole_ = shares.length === to.length && shares.includes(null),
          together = shares.reduce<number>((x, share) => x + (share?.constant ? Number(share.data) : NaN), 0);
        if (!whole_ && !(Math.abs(together - Number(f.share?.data)) < 1e-9))
          fail(
            `\`${f.entry.name}\` is kept, so nothing of it may get lost here.`,
            s.at,
            `All of it has to go to something that is kept, too: ${f.entry.name} -> ... (declared with \`kept\`).`,
          );
        // food.next: what the last one gives would go nowhere
        for (const { pick, at, entry } of to) {
          if (!pick?.by) continue;
          const last = pick.by > 0 ? f.entry.n - 1 : 0,
            its = v && picked(v, last);
          if (!(its?.constant && Number(its.data) === 0))
            fail(
              `\`${f.entry.name}\` is kept, and what ${f.entry.name}[${last}] gives would get lost here: there is none ${pick.by > 0 ? "behind" : "before"} it.`,
              at,
              pick.by > 0
                ? `${f.entry.name}[0..${last - 1}] -> ${entry!.name}[1..${last}]`
                : `${f.entry.name}[1..${f.entry.n - 1}] -> ${entry!.name}[0..${f.entry.n - 2}]`,
            );
        }
      }
    if (env.inside === "place") {
      const w = [...from, ...to].find((x) => x.kind === "soup");
      if (w)
        fail(
          "Places can't make or use up words by themselves, only cells can.",
          w.at,
          "Let cells do it, or use an amount of its own for what comes from outside, as light in world 3264.",
        );
      const o = from.find((x) => x.off);
      if (o)
        fail(
          "A place can give something to another square, but not take it from there.",
          o.at,
          "Write it the other way round, as the other square sees it: water -> water(1, 0) at 10% * water",
        );
      const known = (v: Num) => (v.constant ? [v.data] : (bySquare(v) ?? [NaN])),
        far = to.find((x) => x.off && ![x.off.x, x.off.y].every((v) => known(v).every(Number.isInteger)));
      if (far)
        fail(
          "Which square it goes to has to be known before the world runs: (1, 0) is the next one to the right.",
          far.at,
          "How much goes there may depend on everything around. So let it go to all of them: water -> water(there) at 10% * max(height - height(there), 0), there within 1",
        );
    }
    if (env.closed && from.some((f) => ["water", "soup", "other", "known"].includes(f.kind)))
      fail(`Below \`${env.closed}\` a cell can only give away what it has.`, s.at, "What it takes stands below `each step`.");
    const [low, high] = v ? bounds(number(v, muchAt)) : [0, 1];
    if (high <= 0 && low < 0) {
      const text = "This amount is never above 0, so nothing ever flows.";
      if (canChange(s.much)) notes.push(`line ${s.at.line + 1}: ${text[0].toLowerCase()}${text.slice(1, -1)}.`);
      else
        fail(
          text,
          muchAt,
          "What stands behind `at` is how much goes from the left to the right. For the other way turn the arrow round.",
        );
    }
    env.arrows.push({
      at: s.at,
      muchAt,
      label,
      from,
      to,
      much: v ? number(v, muchAt) : null,
      squares,
      guard: env.guard ?? null,
      cases: env.cases,
      inside: env.inside,
    });
    return node("flow", [], v && v.shape > 1 ? v.shape : (row?.n ?? 1), "f", label);
  }

  // --- what a cell does, line by line
  const isValue = (v: Num | XY | Formula): v is Num | XY => v instanceof Num || v instanceof XY;
  const both = (a?: Num | null, b?: Num | null): Num | null => (a && b ? calc("&", a, b) : (a ?? b ?? null)),
    /** What has to be true if this is: of a & b & c each. */
    conditions = (v: Num | null): Set<Num> => {
      const out = new Set<Num>();
      for (const all = v ? [v] : []; all.length;) {
        const x = all.pop()!;
        if (!out.has(x) && x.op === "&") all.push(...x.args);
        out.add(x);
      }
      return out;
    };
  /** What this is if these are true: after an `if` everything has the value of the case that holds. */
  function provided(v: Num | XY, true_: Set<Num>): Num | XY {
    if (v instanceof XY) return new XY(provided(v.x, true_) as Num, provided(v.y, true_) as Num);
    while (v.op === "where") {
      const [c, a, b]: Num[] = v.args;
      if (true_.has(c)) v = a;
      else if (true_.has(calc("!", c))) v = b;
      else break;
    }
    return v;
  }
  function run(block: Statement[], env: Env): void {
    for (let k = 0; k < block.length; k++) {
      const s = block[k];
      if (s.t === "else") {
        attempt(() => fail("There is no `if` before this `else`.", s.at));
        continue;
      }
      if (s.t !== "if") {
        attempt(() => {
          here = s.at;
          if (env.nets) through(s.at, () => line(s, env), s.t !== "think");
          else line(s, env);
        }, [s.t === "arrow" && s.label?.name, s.t === "set" && s.name, ...(s.t === "think" ? s.says.map((o) => o.name) : [])]);
        continue;
      }
      const cases: Of<"if" | "else">[] = [s];
      for (let next = block[k + 1]; next?.t === "else"; next = block[k + 1]) {
        cases.push(next);
        k++;
        if (!next.c) break;
      }
      attempt(() => {
        let before: Num | null = null;
        const done = cases.map((c, k) => {
          here = c.at;
          const here_: Env = { ...env, cases: [...(env.cases ?? []), [s, k]] },
            asked = () => (c.c ? truth(ev(c.c, here_), c.c.at) : null),
            cond = env.nets ? through(c.at, asked) : asked();
          if (cond && cond.shape > 1)
            fail(
              "Here should be one condition, and this is a row of them.",
              c.c?.at,
              "count(row > 0) > 0 is true if it is true for any.",
            );
          const inner = branch(here_, both(env.guard, both(before, cond)));
          run(c.block, inner);
          if (cond) before = both(before, calc("!", cond));
          return { cond, inner };
        });
        joined(env, done, s.at);
      });
    }
  }
  const branch = (env: Env, guard: Num | null): Env => ({
    ...env,
    vars: env.vars.copy(),
    state: { ...env.state, mem: env.state.mem?.copy() },
    child: env.child?.copy(),
    guard,
  });
  /** After an if: everything has the value of the case that holds. */
  function joined(env: Env, cases: { cond: Num | null; inner: Env }[], at: At): void {
    here = at;
    /** Its value in the case that holds. Undefined, if it has none in some of them. */
    const pick = <T extends Num | XY | Formula>(get: (env: Env) => T | undefined | null): T | undefined => {
      const last = cases.at(-1)!.cond ? (get(env) ?? undefined) : undefined;
      return cases.reduceRight<T | undefined>((rest, { cond, inner }) => {
        const v = get(inner) ?? undefined;
        return !cond || v === rest
          ? v
          : v === undefined || rest === undefined
            ? undefined
            : isValue(v) && isValue(rest)
              ? (either(cond, v, rest, { at }, { at }) as T)
              : fail("A function can't be another one from case to case.", at);
      }, last);
    };
    for (const key of env.vars.changed(cases.map((c) => c.inner.vars))) {
      const kept = cases.map((c) => c.inner.vars.get(key)).find((v) => v?.always);
      if (kept) {
        env.vars.set(key, kept);
        continue;
      }
      const v = pick<Num | XY | Formula>((e) => {
          const x = e.vars.get(key);
          return x?.fn ?? (x?.partly ? undefined : x?.value);
        }),
        old = env.vars.get(key);
      if (old && (v === old.value || v === old.fn)) continue;
      env.vars.set(key, v === undefined ? { partly: true } : isValue(v) ? { value: v, ast: null } : { fn: v });
    }
    const { mem } = env.state;
    for (const key of mem?.changed(cases.map((c) => c.inner.state.mem!)) ?? []) {
      const v = pick((e) => e.state.mem?.get(key));
      if (v) mem!.set(key, v);
    }
    const v = pick((e) => e.state.speed);
    if (v) env.state.speed = v;
    if ("away" in env) env.away = pick((e) => e.away) ?? env.away;
    if (env.child)
      for (const key of env.child.changed(cases.map((c) => c.inner.child!))) {
        const e = names.get(key),
          usual = e?.what === "memory" ? remembered(e) : e?.what === "gene" ? gene(e) : undefined,
          v = pick((x) => x.child!.get(key) ?? usual);
        if (v) env.child.set(key, v);
      }
  }
  function line(s: Statement, env: Env): void {
    if (s.t === "arrow") return env.dark && !s.from.length ? undefined : arrow(s, env);
    if (s.t === "think") return think(s, env);
    if (s.t === "set") return set_(s, env);
    if (s.t === "set other") {
      const n = s.target,
        who = n.t === "dot" && n.of.t === "name" ? n.of.name : null;
      if (n.t === "dot" && who !== "other" && who !== "child" && aCell(n.of, env)) {
        const its = src(n.of.at),
          { what } = names.get(n.name) ?? {},
          own_ = what === "own" ? n.name : own[0]?.name,
          take = own_
            ? `Only amounts can be taken from another one, with an arrow: ${its}.${own_} -> ${own_} at 10% * ${its}.${own_}`
            : "",
          same_ = `${n.name} = ${its}.${n.name}`;
        fail(
          "A cell can't set what another one has.",
          n.at,
          what === "gene"
            ? `What is inherited can be set for a daughter, below \`divides when\`: child.${same_}`
            : what === "memory" || n.name === "speed"
              ? `Each cell sets its own, and all go through the same lines: ${same_}. ${take}`
              : take,
        );
      }
      if (n.t !== "dot" || who !== "child")
        fail(
          who === "other" ? "A cell can't change others." : "Only a whole name can be set here.",
          n.at,
          who === "other"
            ? "It can take something from them with an arrow, or put something down for them."
            : who && (names.has(who) || who === "speed")
              ? `Set both numbers at once: ${who} = (x, y)`
              : "",
        );
      if (!env.child) fail("There is a daughter only below `divides when`.", n.at);
      const e = names.get(n.name);
      if (!e && n.name === "here")
        fail(
          "Where the daughter begins is said by `away`: the way there from her mother.",
          n.at,
          "away = 0.5 * direction(random())",
        );
      if (!e && values[n.name])
        fail(`\`${n.name}\` of a daughter can't be set.`, n.at, "What she remembers can be, and her genes.");
      if (!e) unknown(n.name, n.nameAt, env);
      if (e.what === "broken") throw new Skip();
      used.add(n.name);
      const v = ev(s.value, env);
      if (e.what === "own")
        fail(
          `\`${n.name}\` is an amount, and amounts only change by arrows.`,
          n.at,
          `${n.name} -> child.${n.name} at 0.3 * ${n.name}`,
        );
      if (e.what !== "gene" && e.what !== "memory") fail(`\`${n.name}\` is ${ARTICLE[e.what]}, a daughter has no own one.`, n.at);
      if (e.what === "gene" && e.rows) fail("A table is always copied, with mistakes. It can't be set.", n.at);
      const now = fitting(e, v, s.value.at),
        its = asCell(now);
      if (its && isDaughter(its)) fail("A cell can't remember itself.", s.value.at, `Her mother: child.${n.name} = me`);
      env.child.set(n.name, now);
      return;
    }
    if (s.t === "deal") {
      if (!env.child || !env.dealt) return fail("There is a daughter only below `divides when`.", s.at);
      const v = ev(s.who, env),
        who = asCell(v),
        share = single(ev(s.share, env), s.share.at),
        like = "child inherits 50% from met";
      if (!who || who.shape > 1) return fail(`Here should be another cell, and this is ${kind(v)}.`, s.who.at, like);
      if (isDaughter(who) || isItself(who))
        fail("What isn't from somebody else she inherits from her mother anyway.", s.who.at, like);
      if (env.dealt.length) fail("She can inherit from her mother and one other cell.", s.at);
      const [low, high] = bounds(share);
      if (!(low >= 0 && high <= 1))
        fail(
          "How many of her genes? That is a share from 0% to 100%, and this can be something else.",
          s.share.at,
          `${like}. A single gene is set in another way: child.teeth = met.teeth`,
        );
      env.dealt.push({ who, share: env.guard ? where(env.guard, share, 0) : share });
      return;
    }
    if (s.t === "every") {
      const n = constant(s.n);
      if (!Number.isInteger(n) || n < 2 || n > 1e4) fail("every 2 steps, every 100 steps: a whole number from 2 on.", s.n.at);
      const cond =
          env.inside === "place"
            ? calc(
                "==",
                left(node("tick"), num(n), (many) => charge(many, s.at)),
                0,
              )
            : node("every", [], null, "b", n),
        inner = branch(env, both(env.guard, cond));
      run(s.block, inner);
      return joined(env, [{ cond, inner }], s.at);
    }
    throw new Error(s.t);
  }
  /** Is this a direction? `what`: why it has to be one. */
  function direction(v: Num | XY, at: At, what: string, hint = ""): XY {
    if (v instanceof XY && v.x.shape === 1) return v;
    if (!(v instanceof XY) && v.constant && Number(v.data) === 0) return new XY(0, 0);
    return fail(
      `${what}, and this is ${kind(v)}.`,
      at,
      v instanceof XY ? "sum(row) adds up a row of directions, for example sum(likes * (1, 0))." : hint,
    );
  }
  /** Is this what fits into a gene or a memory? */
  function fitting(e: Inherited | Remembered, v: Num | XY, at: At): Num | XY {
    const type = e.what === "gene" ? (e.gene.kind === "bits" ? "word" : "number") : e.type;
    if (type === "pair") return direction(v, at, `\`${e.name}\` is a direction`);
    if (type === "truth") return truth(v, at);
    if (type === "cell") {
      const who = asCell(v);
      return who && (who.shape === 1 || who.shape === e.n)
        ? who
        : fail(
            `\`${e.name}\` is ${e.n > 1 ? `a row of ${e.n} cells` : "a cell"}, and this is ${kind(v)}.`,
            at,
            e.n > 1
              ? `${e.name}[0] = met remembers whom one meets, and ${e.name} = nobody lets all of them go.`
              : `${e.name} = met remembers whom one meets, and ${e.name} = nobody lets go.`,
          );
    }
    const who = asCell(v);
    if (who)
      fail(
        `\`${e.name}\` is ${e.n > 1 ? "a row" : "a number"}, and this is ${kind(who)}.`,
        at,
        e.what === "memory" ? `To remember a cell: remembers ${e.name}${who.shape > 1 ? `[${who.shape}]` : ""} cell` : "",
      );
    if (v instanceof XY)
      fail(
        `\`${e.name}\` is ${e.n > 1 ? "a row" : "a number"}, and this is a direction.`,
        at,
        e.what === "memory" ? `To remember a direction: remembers ${e.name} direction` : "",
      );
    if (v.kind === "b" && e.what === "memory") return number(v, at);
    if (v.shape > 1 && v.shape !== e.n) fail(`\`${e.name}\` has ${amount(e.n, "number")}, and this has ${v.shape}.`, at);
    if (type === "word") return whole(number(v, at));
    if (e.what !== "gene") return number(v, at);
    // A gene that is set by the laws keeps within its bounds, too
    const g = number(v, at),
      x = e.whole ? calc("floor", g) : g,
      [low, high] = bounds(x),
      angle = e.gene.kind === "angle";
    if (low >= e.gene.low && high <= (angle ? TURNED : e.gene.high)) return x;
    if (!angle) return calc("min", max(x, e.gene.low), e.gene.high);
    const turn = sub(x, calc("floor", x));
    return where(calc(">=", turn, 1 - 2 ** -12), 0, turn); // what would be rounded to 1 is a full turn
  }
  function set_(s: Of<"set"> & Here, env: Env): void {
    const e = names.get(s.name),
      its = s.name === "speed" || (s.name === "away" && "away" in env), // where this cell goes, or its daughter
      many = !s.params && !e && !its && env.inside === "cell" && !!env.state.sum && ofOthers(s.value, env),
      v = s.params ? num(0) : ev(s.value, many ? { ...env, other: "sum" } : env);
    if (e?.what === "broken") throw new Skip();
    if (its) tooFar(s.value);
    if (s.name === "speed") {
      const speed = direction(
        v,
        s.value.at,
        "Speed is a direction",
        "For example 0.5 * toward(grass), direction(way) or (0.1, 0).",
      );
      if (env.child) fail("Here nobody moves.", s.at, "A daughter goes on as her mother does.");
      env.state.speed = speed;
      setIn.set("speed", s.at);
      if (env.closed === "dies when") inVain.set("speed", s.at);
      return;
    }
    if (s.name === "away" && "away" in env) {
      env.away = reach(
        direction(
          v,
          s.value.at,
          "Where the daughter begins is a direction, seen from her mother",
          "away = 0.5 * direction(random())",
        ),
        s.value.at,
      );
      return;
    }
    if (e) {
      used.add(s.name);
      if (e.what === "memory") {
        if (s.params) fail(`\`${s.name}\` is a number that cells remember.`, s.at);
        const now = fitting(e, v, s.value.at),
          its = asCell(now);
        if (its && isItself(its)) fail("A cell can't remember itself.", s.value.at, `For the daughter: child.${s.name} = me`);
        env.state.mem?.set(s.name, now);
        setIn.set(s.name, s.at);
        if (env.closed === "dies when") inVain.set(s.name, s.at);
        return;
      }
      fail(
        e.what === "own" || e.what === "water"
          ? `\`${s.name}\` is an amount, and amounts only change by arrows.`
          : e.what === "gene"
            ? `\`${s.name}\` is inherited, and genes only change when they are copied.`
            : `\`${s.name}\` is ${ARTICLE[e.what]}, it can't be set here.`,
        s.nameAt,
        e.what === "own"
          ? `${s.name} -> nothing at 0.01, or grass -> ${s.name} at 0.1 * grass`
          : e.what === "gene"
            ? `If cells are to change it while they live, let them remember it. A daughter's gene can be set below \`divides when\`: child.${s.name} = ...`
            : e.what === "water"
              ? `${s.name} -> energy at 0.1 * ${s.name}, or energy -> ${s.name} at 0.01`
              : "Take another name.",
      );
    }
    if ((s.params && taken(s.name)) || (given_(s.name) && !AT_PLACES.includes(s.name)))
      fail(
        `\`${s.name}\` is a word of the language, take another name.`,
        s.nameAt,
        `${functions[s.name]?.like ?? s.name}: ${functions[s.name]?.says ?? values[s.name]}`,
      );
    if (env.labels.has(s.name)) fail(`There is already something called \`${s.name}\`.`, s.nameAt);
    if (!named_.has(s.name)) named_.set(s.name, s.at);
    const snap: Env = { ...env, vars: env.vars.copy(), state: { ...env.state, mem: env.state.mem?.copy() } };
    env.vars.set(
      s.name,
      s.params
        ? { fn: { what: "formula", params: s.params, value: s.value, env: snap } }
        : many
          ? { many, ast: s.value, env: snap }
          : { value: v, ast: s.value, env: snap },
    );
  }
  const nets: Net[] = [];
  /** think with 8 units about ... says ...: a small net. Its weights are genes, its units remember. */
  function think(s: Of<"think"> & Here, env: Env): void {
    if (!env.nets || !env.rule) fail("A net thinks below `each step`.", s.at);
    const units = constant(s.units, "How many units there are");
    if (!Number.isInteger(units) || units < 1 || units > 32) fail("A net has 1 to 32 units.", s.units.at);
    let size: Gene | null = null,
      held: Gene | null = null,
      n = 0;
    if (s.size) {
      const e = s.size.t === "name" ? names.get(s.size.name) : undefined;
      if (e?.what !== "gene" || e.n > 1) fail("How many units a cell has can be a gene: think with size of 32 units", s.size.at);
      used.add(e.name);
      size = e.gene;
    }
    const places: [number, boolean][] = [],
      args: Num[] = [];
    for (const a of s.about) {
      const v = ev(a, env);
      places.push([n, v instanceof XY]);
      if (v instanceof XY) {
        args.push(v.x, v.y);
        n += 2 * v.x.shape;
      } else {
        args.push(real(number(v, a.at))); // (a word counts as a number here)
        n += v.shape;
      }
    }
    if (n > 256) fail("A net can sense 256 numbers at most.", s.at);
    if (s.gate) {
      const g = s.gate,
        e =
          g.t === "compare" && g.op === ">=" && g.a.t === "name" && g.b.t === "number" && g.b.v === 0
            ? names.get(g.a.name)
            : undefined;
      if (e?.what !== "gene" || e.rows)
        fail("Which senses reach the net can depend on a gene with a number for each: through holds >= 0", g.at);
      if (e.n !== n) fail(`\`${e.name}\` has ${e.n} numbers, and there are ${n} senses.`, g.at);
      used.add(e.name);
      held = e.gene;
    }
    const says: Record<string, number> = table();
    for (const o of s.says) {
      const e = o.many?.t === "name" ? names.get(o.many.name) : undefined,
        row = e && "n" in e && e.n > 1 && !(e.what === "gene" && e.rows) ? e : null,
        many = !o.many ? 1 : (row?.n ?? constant(o.many));
      if (row) used.add(row.name);
      if (!Number.isInteger(many) || many < 1 || many > 32) fail("An output has 1 to 32 numbers.", o.at);
      if (says[o.name]) fail(`\`${o.name}\` is said twice.`, o.at);
      const m = names.get(o.name);
      if (m?.what === "memory") {
        if (m.type !== "number" || m.n !== many)
          fail(
            `\`${o.name}\` can't take what the net says: ${amount(many, "number")}.`,
            o.at,
            `Declare it with: remembers ${o.name}${many > 1 ? `[${many}]` : ""}`,
          );
      } else if (m || (given_(o.name) && !AT_PLACES.includes(o.name)))
        fail(
          `There is already something called \`${o.name}\`.`,
          o.at,
          "What a net says gets a name of its own, or goes into something that the cell remembers.",
        );
      says[o.name] = many;
      if (m?.what !== "memory" && !named_.has(o.name)) named_.set(o.name, o.at);
    }
    const net = new Net({ name: nets.length ? `net${nets.length + 1}` : "net", senses: n, units, says, size, held });
    nets.push(net);
    parts.push(net);
    const run_ = node("net", [env.guard ?? num(true), ...args], 1, "f", [net, places]);
    env.rule.nets.push(run_);
    for (const o of s.says) {
      let v = node("said", [run_], says[o.name], "f", [net, o.name]);
      if (names.get(o.name)?.what === "memory") {
        used.add(o.name);
        env.state.mem?.set(o.name, v);
        setIn.set(o.name, o.at);
        continue;
      }
      if (env.guard) {
        const c = new Carried({ name: o.name, n: says[o.name] });
        parts.push(c);
        v = where(env.guard, v, stored(c));
        env.extra?.set(o.name, v);
      }
      env.vars.set(o.name, { value: v, ast: null, always: !!env.guard });
    }
  }

  // --- the law of places: what grows, and what turns into what by itself
  let outside = 0; // so much of worth can come from outside at most, in a step on each square
  const law =
    attempt(() => {
      const own_ = new Map<AtPlaces, Num>(
          [...names.values()].filter((e) => e.what === "water").map((e) => [e, node("here", [], e.n, "f", e.water)]),
        ),
        env = base(
          "place",
          {
            water: (e, off, smooth) => (off || smooth ? near(e, off, smooth) : own_.get(e)!),
            soup,
            strange,
            spot: (k, off) => {
              const s = node("spot", [], 1, "f", k);
              return off ? spotAt(s, k === "x" ? off.x : off.y, dish) : s;
            },
            mem: new Names(),
          },
          { dark, known: new Map() },
        );
      turn = of("place").filter((s) => ["arrow", "if", "else", "every"].includes(s.t));
      run(turn, env);
      const rule = new Rule(),
        { after, flows } = flowing(env.arrows, { rule, start: own_, side: dish }),
        finish = resolved(flows, (label) =>
          fail(`\`${nameOf(label)}\` depends on itself.`, env.arrows.find((a) => a.label === label)?.at),
        );
      outside = env.arrows.reduce((s, a) => s + (a.outside ?? 0), 0);
      return [...after]
        .filter(([e, v]) => v !== own_.get(e as AtPlaces))
        .map(([e, v]): [AtPlaces, Num] => [e as AtPlaces, each_alone(finish(v))]);
    }) ?? [];
  /** `-> food[0] at 1 - food[0]` only changes food 0: there the row itself can stand for food[0], and each number of the row can be worked out without the others. */
  function each_alone(v: Num, done = new Map<Num, Num>()): Num {
    const swap = (x: Num): Num | null => {
      const c = x.op === "where" ? x.args[0] : null;
      if (!(c?.op === "==" && c.args[0].op === "index" && c.args[1].constant)) return null;
      const k = Number(c.args[1].data);
      return where(
        c,
        rebuilt(x.args[1], (y) =>
          y.shape > 1
            ? y
            : y.op === "pick" && y.args[0].op === "here" && y.data === k && y.args[0].shape === x.shape
              ? y.args[0]
              : null,
        ), // (other rows stay as they are, and so do numbers of rows with another length)
        each_alone(x.args[2], done),
      );
    };
    return rebuilt(v, swap, done);
  }
  // --- a step of a cell
  const eachStep = of("cell").filter(only("each step")),
    dies = of("cell").filter(only("dies")),
    divides = of("cell").filter(only("divides"));
  for (const [list, what] of [
    [eachStep, "each step"],
    [dies, "dies when"],
    [divides, "divides when"],
  ] as const)
    if (list.length > 1)
      mistakes.push(
        new Mistake(
          `\`${what}\` stands here twice.`,
          list[1].at,
          what === "each step" ? "" : "Put the conditions together with `or`.",
        ),
      );
  // (Cells that neither divide nor die are meant to be so)
  if (dies.length && !divides.length) notes.push("Cells never divide here: there is no `divides when`.");
  if (divides.length && !dies.length) notes.push("Cells never die here: there is no `dies when`.");
  const rule = new Rule(),
    begin = asStored({ water: near, soup, strange }),
    sums = new Map<Num, number>();
  /** A sum over all others on a square: of products of something of mine and something of theirs. */
  begin.sum = (pairs, off = null) =>
    pairs.reduce<Num>((s, [x, y]) => {
      if (!sums.has(y)) {
        rule.totals.push([real(y), null]);
        sums.set(y, rule.totals.length - 1);
      }
      const t = node("total", at(off), 1, "f", sums.get(y));
      return add(s, mul(x, sub(t, myPart(y, off))));
    }, num(0));
  begin.begin = atFirst = begin;
  const env = base(
    "cell",
    { ...begin, mem: begin.mem.copy() },
    { nets: true, losses: true, knows: true, rule, extra: new Map() },
  );
  if (eachStep[0]) run((turn = eachStep[0].block), env);
  const sets = new Map<string, Num | XY>();
  attempt(() => {
    const flown = flowing(env.arrows, { rule, start: begin.own }),
      all = new Map<string, Num>([
        ...own.map((e) => [`lost ${e.name}`, num(e.n > 1 ? Array<number>(e.n).fill(0) : 0)] as const),
        ...flown.flows,
      ]),
      finish = resolved(
        all,
        (label) => {
          const lost = /^lost (.*)/.exec(label)?.[1],
            a = env.arrows.find((a) =>
              lost ? a.from.some((f) => f.entry?.name === lost && f.kind !== "own") : a.label === label,
            );
          return fail(
            lost
              ? `How much is taken from others can't depend on \`lost(${lost})\`, if that depends on it as well.`
              : `How much is taken can't depend on \`${nameOf(label)}\`, on what a cell really gets in the same step.`,
            a?.muchAt ?? a?.at,
            "That is only known when all have taken. Let the cell remember it for the next step.",
          );
        },
        rule.wants,
      ),
      state: State & Whole = {
        ...begin,
        ...env.state,
        own: flown.after as Map<Own, Num>,
        water: near,
        soup,
        sum: null,
        begin: null,
      },
      env2 = base("cell", state, { labels: env.labels, losses: true, knows: true });
    const wants = (at?: At) =>
      fail(
        "How much a cell wants to take can't depend on what it gets in the same step.",
        at,
        "What it really gets is only known when all have taken. Let the cell remember it for the next step.",
      );
    for (const t of rule.takes)
      if (isGot(finish(t.args[0]))) wants(env.arrows.find((a) => a.from.some((f) => f.entry?.water === t.data[0]))?.at);
    for (const a of env.arrows) {
      const f = a.from.find((f) => f.kind === "other" || f.kind === "known");
      if (f && [a.amount, f.who].some((v) => v && isGot(finish(v)))) wants(a.muchAt ?? a.at);
    }
    turn = dies[0]?.block ?? [];
    const cond = dies[0] ? truth(ev(dies[0].when, env2), dies[0].when.at) : num(false);
    if (dies[0]?.block.length) {
      const inner: Env = {
        ...env2,
        state: { ...state, mem: state.mem.copy() },
        guard: cond,
        vars: new Names(),
        closed: "dies when",
      }; // (what is set there is about whoever dies)
      run(dies[0].block, inner);
      for (const [label, v] of flowing(env2.arrows, { rule, start: flown.after }).flows) all.set(label, v);
    }
    for (const e of own)
      if (e.kept && !env2.arrows.some((a) => a.from.some((f) => f.entry === e)))
        fail(
          `When a cell dies, its \`${e.name}\` would be lost, and it is kept.`,
          dies[0]?.at ?? part("cell")[0].at,
          `Say below \`dies when\` where it goes: ${e.name} -> ...`,
        );
    rule.dies = finish(cond);
    for (const k of ["takes", "scoops", "nets"] as const) rule[k] = rule[k].map((v) => finish(v));
    rule.gives = rule.gives.map(([w, v, off]) => [w, finish(v), off && finish(off)]);
    rule.pours = rule.pours.map(([s, w, v]) => [s, finish(w), finish(v)]);
    rule.totals = rule.totals.map(([v, off]) => [finish(v), off && finish(off)]);
    rule.wants = rule.wants.map(([k, who, v]) => [k, finish(who), finish(v)]);
    // What is different after the step
    const speed = finish(state.speed);
    if (speed.x !== begin.speed.x || speed.y !== begin.speed.y) sets.set("speed", speed);
    for (const e of own) {
      const v = finish(state.own.get(e)!);
      if (v !== begin.own.get(e)) sets.set(e.carried?.name ?? "energy", v);
    }
    for (const e of memories) {
      const now = state.mem.get(e.name)!,
        v = now instanceof XY ? finish(now) : finish(now);
      if (!same(v, begin.mem.get(e.name)!)) put(sets, e, v);
    }
    for (const [k, v] of env.extra ?? []) sets.set(k, finish(v));
  });
  function same(a: Num | XY, b: Num | XY): boolean {
    return a === b || (a instanceof XY && b instanceof XY && a.x === b.x && a.y === b.y);
  }
  /** Says what a gene or a memory is from now on, under the names that it has in the programs. */
  function put(map: { set(name: string, v: Num): unknown }, e: Inherited | Remembered, v: Num | XY): void {
    if (v instanceof XY) {
      if (e.what !== "memory" || !e.second) throw new Error(`${e.name} is no direction.`);
      map.set(e.carried.name, v.x);
      map.set(e.second.name, v.y);
    } else
      map.set(
        e.what === "gene" ? e.gene.name : e.carried.name,
        v.kind === "b" ? where(v, 1, 0) : (v.kind === "i" && e.what === "memory") || v.kind === "c" ? node("real", [v]) : v,
      );
  }
  /** When a cell divides, and what the daughter gets. */
  function split(when_: Of<"divides" | "dies">): Divided {
    turn = when_.block;
    const state = asStored({ water: near, soup, strange }),
      env = base(
        "cell",
        { ...state, mem: state.mem.copy(), sum: null },
        { child: new Names(), away: null, closed: "divides when", knows: true, dealt: [] },
      ),
      when = truth(ev(when_.when, env), when_.when.at),
      kids = env.child!;
    run(turn, env);
    const rule = new Rule(),
      { after, child, flows } = flowing(env.arrows, { rule, start: state.own }),
      mine = new Map<string, Num>(),
      kid = new Map<string, Num>(),
      finish = resolved(flows, (label) =>
        fail(`\`${nameOf(label)}\` depends on itself.`, env.arrows.find((a) => a.label === label)?.at),
      );
    for (const e of own) {
      const name = e.carried?.name ?? "energy",
        gets = child.get(e),
        rest = gets ? after.get(e)! : div(after.get(e)!, 2);
      kid.set(name, gets ?? rest);
      if (rest !== state.own.get(e)) mine.set(name, rest);
    }
    for (const e of memories) {
      const v = env.state.mem!.get(e.name)!,
        old = state.mem.get(e.name)!,
        hers = kids.get(e.name);
      if (v !== old) put(mine, e, v);
      if (hers) put(kid, e, hers);
      else if (v !== old) put(kid, e, old);
    }
    for (const e of names.values()) if (e.what === "gene" && kids.has(e.name)) put(kid, e, kids.get(e.name)!); // all others are copied, with mistakes
    const away =
      env.away ??
      (() => {
        const a = mul(2 * Math.PI, node("luck", [], 1, "f", 481));
        return new XY(mul(0.5, calc("cos", a)), mul(0.5, calc("sin", a)));
      })();
    for (const map of [mine, kid]) for (const [k, v] of map) map.set(k, finish(v));
    const [other] = env.dealt!;
    rule.gives = rule.gives.map(([w, v, off]) => [w, finish(v), off && finish(off)]);
    return {
      ...{ rule, when: finish(when), away: finish(away), mine, child: kid },
      from: other ? { who: finish(other.who), share: finish(other.share) } : null,
    };
  }
  const nowhere: At = { line: 0, from: 0, to: 1 },
    never: Of<"divides"> = { t: "divides", when: { t: "truth", v: false, at: nowhere }, block: [], at: nowhere },
    parted = attempt(() => split(divides[0] ?? never)),
    byText = byAst as Expr | null;
  turn = [];
  if (byText)
    attempt(() => {
      by = number(ev(byText, base("cell", { gene })), byText.at);
    });
  for (const e of names.values()) {
    const g = e.what === "gene" ? e.gene : null;
    if (g?.kind === "number" && by.constant && (g.size ?? Number(by.data)) > g.high - g.low)
      notes.push(
        `line ${e.at!.line + 1}: \`${e.name}\` lies within ${g.low} to ${g.high} and changes by up to ${g.size ?? Number(by.data)} at once, so it jumps from one end to the other. Say by how much: by ${+((g.high - g.low) / 5).toPrecision(2)}`,
      );
  }
  // --- what is worth looking at
  const kin = new Gene({ name: "kin", kind: "angle", jump: 0.0002 });
  if (hasCells) parts.push(kin);
  const view: WorldRule["view"] = { cells: [], places: null };
  attempt(() => {
    const cells = of("show").find(only("cells")),
      places = of("show").find(only("places")),
      state = asStored({ water: near, soup, strange }),
      env = base("cell", state),
      seen = (n: Expr) => {
        const e = n.t === "name" ? names.get(n.name) : undefined,
          marked = n.t === "name" && n.name === "kin" && !e,
          v = marked ? node("gene", [], 1, "f", kin) : ev(n, env),
          who = asCell(v);
        return {
          value: who ? isThere(who) : v,
          angle: marked || (e?.what === "gene" && e.gene.kind === "angle") || (e?.what === "memory" && e.angle),
          word: (e?.what === "gene" && e.gene.kind === "bits") || (e?.what === "memory" && e.type === "word"),
        };
      };
    if (cells && !hasCells) fail("This world has no cells.", cells.at, "What lies on its ground is shown with `places by`.");
    if (places && !waters.length) fail("This world has no places.", places.at, "Its cells are shown with `cells by`.");
    if (hasCells)
      view.cells = cellColour(
        cells ? cells.by.map(seen) : [{ value: node("gene", [], 1, "f", kin), angle: true, word: false }],
        own[0] && { now: div(own[0].n > 1 ? sum(state.own.get(own[0])!) : state.own.get(own[0])!, own[0].n), usual: 1 },
      );
    const there = base("place", { water: near, soup, strange, spot: null }, { show: true }),
      shown = places
        ? places.by.map((n) => number(ev(n, there), n.at))
        : [...names.values()]
            .filter((e) => e.what === "water")
            .slice(0, 3)
            .map((e) => near(e, null));
    const glow = of("show").find(only("glow"));
    if (glow && glow.by.length > 1) fail("Only one thing can glow.", glow.by[1].at);
    const light = glow ? single(ev(glow.by[0], there), glow.by[0].at) : null;
    if (shown.length || light) view.places = placeColour(shown, light);
  });

  // --- What comes in counts first in a cell, so an arrow without `at` takes that, too, even if it comes further down
  env.arrows.forEach((a, k) => {
    for (const f of a.much ? [] : a.from.filter((f) => f.kind === "own")) {
      const comes = env.arrows
        .slice(k + 1)
        .find(
          (b) =>
            b.from.every((x) => x.kind !== "own") &&
            b.to.some((t) => t.kind === "own" && t.entry === f.entry && (!t.pick?.k || !f.pick?.k || t.pick.k === f.pick.k)) &&
            !neverBoth(a.cases, b.cases),
        );
      if (!comes) continue;
      const { name } = f.entry!;
      notes.push(
        `line ${a.at.line + 1}: this arrow has no \`at\`, so it takes all \`${name}\`, also what comes in line ${comes.at.line + 1}: in a cell, what comes in counts first. If that is to stay, say how much goes: at ${name}`,
      );
    }
  });
  // --- what does nothing
  for (const [name, at] of inVain)
    note(at, `whoever dies ${name === "speed" ? "goes nowhere any more" : `forgets \`${name}\``}, so this changes nothing.`);
  for (const [name, at] of named_)
    if (!heard.has(name)) {
      const meant = notes.length < MANY && nearest(name, ["speed", ...memories.map((e) => e.name)]);
      note(at, `\`${name}\` is never used.${meant ? ` Did you mean \`${meant}\`?` : ""}`);
    }
  // --- what is never used
  for (const e of names.values())
    if (["knob", "gene", "memory", "own", "water", "formula"].includes(e.what) && !used.has(e.name!))
      notes.push(`line ${e.at!.line + 1}: \`${e.name}\` is never used.`);
  if (notes.length > MANY) notes.push(`... and ${notes.splice(MANY).length.toLocaleString("en")} more like these.`);
  stop();
  if (!parted) throw new Error("It isn't known who divides, and no mistake was found."); // can't be: whatever is wrong there has been told above

  // --- put together
  const wide = waters.filter((w) => w instanceof Water),
    rounds = settings.rounds ?? Math.max(1, ...wide.map((w) => Math.ceil(Math.max(...w.spread) / 0.8 - 1e-9)));
  for (const w of wide) {
    w.rounds = rounds;
    w.spread = w.spread.map((s) => s / 4 / rounds);
  } // `spreads 40%`: so much of what lies on a square leaves it in a step. The formula in wgsl.ts moves four times its number, and stays calm up to 80% in a round
  const simple = law.every(([e, v]) => {
    let ok = true;
    rebuilt(v, (x) => {
      if (
        (x.op === "here" && (x.data !== e.water || x.args.length)) ||
        ["look", "luck", "much", "square", "strange", "told"].includes(x.op) ||
        (e.n > 1 && (x.op === "spot" || ["pick", "choose", "sum", "shift", "most", "which", "table"].includes(x.op)))
      )
        ok = false;
      return null;
    });
    return ok;
  });
  if (simple)
    for (const [e, v] of law)
      e.water.light = (there, x, y) =>
        rebuilt(v, (n) => (n.op === "here" ? there : n.op === "spot" ? ((n.data === "x" ? x : y) ?? null) : null));
  const squares = SIDE ** 2,
    room = Math.floor(squares * (settings.room ?? (nets.length ? 0.4 : 1.5)));
  const world: WorldRule = {
    side: SIDE,
    cells: hasCells ? room : null,
    rate: settings.mutation,
    swap: settings.swap,
    size: by,
    waters,
    parts,
    view,
    lives: { rule, sets },
    splits: parted,
    law: simple ? null : new Map(law.map(([e, v]) => [e.water, v])),
  };
  // What there is, for those who want to look at its numbers. `parts`: under which names it lies on the card
  const things = [...names.values()].flatMap((e): Thing[] => {
    const thing = (what: Thing["what"], parts: string[], n: number, word = false) => [{ name: e.name!, what, n, word, parts }];
    switch (e.what) {
      case "water":
        return thing("place", [e.water.name], e.n);
      case "own":
        return thing("amount", [e.carried?.name ?? "energy"], e.n);
      case "gene":
        return thing("gene", [e.gene.name], e.gene.n, e.gene.kind === "bits");
      case "memory":
        return thing("memory", [e.carried.name, ...(e.second ? [e.second.name] : [])], e.n, e.type === "word");
    }
    return [];
  });
  // Where the lines stand to which what the writer can't do belongs
  const all = (s: Statement): Statement[] => [s, ...("block" in s ? s.block.flatMap(all) : [])],
    spots = {
      known: atFirstKnown,
      around: firstAround,
      told: firstTold,
      net: eachStep.flatMap(all).find((s) => s.t === "think")?.at,
      soup: [...names.values()].find((e) => e.what === "soup")?.at,
      room: of("world").find((s) => s.t === "setting" && s.name === "room")?.at ?? part("cell")[0]?.at,
      deepest: deepest.at,
    };
  return {
    world,
    form: formOf(waters, parts, names, hasCells),
    notes,
    remarks,
    authors: part("author").map((s) => s.name),
    knobs: { ...knobs },
    ranges: { ...ranges },
    things,
    spots,
    facts: () => facts({ waters: wide, law, side: SIDE, outside, cells: hasCells }),
  };
}

/** Which lists a state of this world has, in the order in which they are written: { name, kind: "F32", "F16", "U32", "U16", "I16" or "BOOL", shape: how large it is ("side", "cells" or a number), and what belongs into it: low, high, or what: a word about it }.
 *  `lies`: where the numbers are while the world runs, for state.ts: { water }, { soup }, { gene }, { carried }, { net, of } or { cell }. */
function formOf(waters: (Water | Soup)[], parts: (Gene | Carried | Net)[], names: Map<string, Entry>, cells: boolean): Field[] {
  const form: Field[] = [],
    row = (n: number) => (n > 1 ? [n] : []),
    put = (name: string, kind: Kind, shape: Field["shape"], more: Omit<Field, "name" | "kind" | "shape">) =>
      form.push({ name, kind, shape, ...more }),
    called = (name: string) => {
      const e = names.get(name);
      return e && "names" in e && e.names ? { names: e.names } : {};
    };
  for (const w of waters)
    if (w instanceof Soup) {
      put(`place.${w.name}.words`, "U16", ["side", "side", w.places], { lies: { soup: w, of: "words" } });
      put(`place.${w.name}.amounts`, "U16", ["side", "side", w.places], { lies: { soup: w, of: "amounts" } });
    } else put(`place.${w.name}`, "F32", ["side", "side", ...row(w.n)], { ...called(w.name), low: 0, lies: { water: w } });
  if (!cells) return form;
  put("cell.place", "F32", ["cells", 2], { low: 0, below: "side", lies: { cell: "place" } });
  put("cell.speed", "F32", ["cells", 2], { usual: "0", lies: { cell: "speed" } });
  put("cell.age", "U32", ["cells"], { usual: "0", lies: { cell: "age" } });
  put("cell.key", "U32", ["cells"], { low: 1, usual: "chance", lies: { cell: "key" } });
  put("cell.kin", "F16", ["cells"], {
    low: 0,
    high: 1,
    usual: "chance",
    lies: { gene: parts.find((p) => p instanceof Gene && p.name === "kin") as Gene },
  });
  for (const e of names.values()) {
    if (e.what === "own")
      put(`cell.${e.name}`, "F32", ["cells", ...row(e.n)], {
        ...called(e.name),
        low: 0,
        lies: e.carried ? { carried: e.carried } : { cell: "energy" },
      });
    if (e.what === "gene") {
      const { kind, low, high } = e.gene;
      put(
        `cell.${e.name}`,
        kind === "bits" ? "U16" : kind === "count" ? "I16" : "F16",
        ["cells", ...row(e.rows?.n ?? 1), ...row(e.n)],
        {
          ...called(e.name),
          ...(e.rows?.names ? { rows: e.rows.names } : {}),
          ...(kind === "bits" ? {} : { low, high }),
          lies: { gene: e.gene },
        },
      );
    }
    if (e.what === "memory")
      put(
        `cell.${e.name}`,
        e.type === "word" ? "U16" : e.type === "truth" ? "BOOL" : e.type === "cell" ? "U32" : "F32",
        ["cells", ...row(e.n), ...(e.second ? [2] : [])],
        e.type === "cell"
          ? { low: 0, upTo: "cells", usual: "0", lies: { tie: e.carried } }
          : { ...called(e.name), lies: { carried: e.carried, second: e.second ?? undefined } },
      );
  }
  // What a net has said last, if it doesn't think in every step
  const known = new Set(
    [...names.values()].flatMap((e) => (e.what === "memory" ? [e.carried, e.second] : e.what === "own" ? [e.carried] : [])),
  );
  for (const p of parts)
    if (p instanceof Carried && !known.has(p)) put(`cell.${p.name}`, "F32", ["cells", ...row(p.n)], { lies: { carried: p } });
  for (const net of parts.filter((p) => p instanceof Net)) {
    const says = Object.values(net.says).reduce((a, b) => a + b, 0),
      weights = { low: -8, high: 8 };
    put(`cell.${net.name}.units`, "F32", ["cells", net.units], { usual: "0", lies: { net, of: "units" } });
    put(`cell.${net.name}.senses`, "F16", ["cells", net.units, net.senses], { ...weights, lies: { net, of: "senses" } });
    put(`cell.${net.name}.loops`, "F16", ["cells", net.units, net.units], { ...weights, lies: { net, of: "loops" } });
    put(`cell.${net.name}.says`, "F16", ["cells", says, net.units], { ...weights, lies: { net, of: "says" } });
    put(`cell.${net.name}.bias`, "F16", ["cells", says], { ...weights, lies: { net, of: "bias" } });
  }
  return form;
}
