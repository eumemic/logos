// Turns what the laws of a world work out (graph.ts) into programs for graphics cards, written in WGSL, and into what run.ts has to know to run them.
// `write`, at the end of this file, is what others call. It also says there what a world has to look like. The parts of the programs that are always the same
// are in texts.ts. That all cards compute the same is the business of exact.ts, through which every program goes at the end.
//
// How the rule of a cell becomes a program:
// - Nobody can go on before it is known what all cells on a square have put down together, and what all want to take. So there are two passes over all cells:
//   `ask` and `live`. If what is asked for depends on what others have put down, there is another round of asking: `ask_2`, `ask_3` and so on.
// - One lane does a whole cell (class Alone).
// - The law of the waters is worked out for four substances at once, or for four squares (class Fours). If one thing depends on another, one lane does a
//   square, and that is in a file of its own, law.wgsl.
// - A pass writes down everything that it needs, line by line, and gives each number a name: v1, v2 and so on.
// - How things look has no effect on anything, so it is in a file of its own, view.wgsl.
import {
  bySquare,
  Carried,
  fromBelow,
  Gene,
  isBySquare,
  isStored,
  need,
  Net,
  pay,
  Soup,
  TooMuch,
  XY,
  mul,
  node,
  num,
  Water,
} from "./graph.ts";
import type { Num, NumKind, Rule, Squares } from "./graph.ts";
import { strict } from "./exact.ts";
import { bounds, rebuilt } from "./pairs.ts";
import { ENTRY } from "./births.ts";
import { FRESH, placesInNet, roundUp } from "./places.ts";
import { inDishes } from "./dishes.ts";
import * as texts from "./texts.ts";
import type { About, Places } from "./compile.ts";

/** What a cell does to the world, and what it has from now on: "speed", "energy" or the name of a part. Takes are "caught" with args [which part, x, y] and data [water]. */
export interface Lived {
  rule: Rule;
  sets: Map<string, Num | XY>;
}
/** When a cell divides, how far away the daughter begins, what both get, and what goes back to places. All that comes from what a cell carries once it has lived, and from the place to which it has moved. */
export interface Divided {
  rule: Rule;
  when: Num;
  away: XY;
  mine: Map<string, Num>;
  child: Map<string, Num>;
  /** Another cell from which some of the daughter's genes come, and how many of them. */
  from: { who: Num; share: Num } | null;
}
/** What laws.ts makes of a text. */
export interface WorldRule {
  side: number;
  /** For how many cells there is room. Null: in this world there are none, and nothing is written that would only be about them. */
  cells: number | null;
  /** How often genes change when they are copied, by how much, and how often two places of a row trade places. */
  rate: number;
  size: Num;
  swap: number;
  /** So many bytes it may take at most, if somebody has said that. */
  memory?: number;
  /** Whether genes stay where they are while cells are sorted. If nobody says so, that depends on how many there are. */
  still?: boolean;
  /** After so many squares one is back where one began (dishes.ts). */
  dish?: number;
  waters: (Water | Soup)[];
  /** What cells inherit and carry, in the order of the laws. */
  parts: (Gene | Carried | Net)[];
  /** How it looks: three numbers each. */
  view: { cells: Num[]; places: Num[] | null };
  lives: Lived;
  splits: Divided;
  /** How much there is of each water after a step, if one thing depends on another; what isn't in it stays as it is. Otherwise null, and each water may have a `light`. */
  law: Map<Water, Num> | null;
}
interface Round {
  takes: Num[];
  scoops: Num[];
  /** The words that cells will put into the soup, unless they depend on what a cell gets. */
  words: Num[];
  totals: number[];
  /** What is wanted of single cells (their numbers in the rule), and what others may know of a cell. */
  wants: number[];
  tells: Num[];
}
/** What it takes if cells know single others (`seen` in graph.ts). */
interface Singles {
  /** Do two of each square meet? */
  meets: boolean;
  /** Whom cells remember. */
  ties: Carried[];
  /** How many amounts of a cell are wanted by those who know it. */
  wanted: number;
  /** What others may know of a cell: each has so many numbers for that, and here it stands where among them something begins. */
  each: number;
  told: Map<Num, number>;
  /** The same for what a cell keeps for the time in which it divides: whom it has met, whether it has died in this step, and from whom so many of the daughter's genes come. */
  met: number;
  gone: number;
  other: number;
}
/** What each square works out for others, once in a step: how, where it begins among all that it says, and in which round. In a later one it can use what others have said in those before. */
interface Said {
  v: Num;
  at: number;
  round: number;
}
interface Gift {
  at: XY | null;
  much: Num[];
}
interface Heads {
  start: string;
  whole(float: string, genes: boolean): string;
}

/** Squares: how far from its place a cell may look and act. */
const REACH = 8;
/** So many units a net can have, and so many connections all nets of a cell together: 32 kB for each cell. */
const UNITS = 32,
  CONNECTIONS = 16_000,
  // From so many words of genes on cells stay where they are. That takes a third of the memory, and their states don't have to hold all genes (births.ts). Cells with fewer genes are sorted by place now and then, so that neighbours lie side by side in memory, which is
  // quicker for them
  LONG = 64,
  // So many numbers a cell can put down for those who know it
  TOLD = 256,
  // and a square for those around it
  SAID = 256,
  // in so many rounds at most, one after the other
  ROUNDS = 16,
  // Sums over the squares around with more to do than this become loops: in the law of places, and in all other programs. So many numbers for them the settings can hold
  SHORT = { places: 1500, cells: 300 },
  WAYS = 15_000,
  // So many births the card can note down until somebody has to read them
  LOGS = 65_536;
// The buffer `list` begins with a few counts. From ROW on it says who divides in this step.
const ROW = 16;

// ---------- numbers as text

/** A number with nine digits at most: enough for every number that a card has. */
function nine(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`A number in this world is ${v}, and no program can be written with that.`);
  const [digits, power] = Math.abs(v).toExponential(8).split("e");
  return (v < 0 ? "-" : "") + withPower(digits, Number(power));
}

/** Digits such as "1.25000000" with their power of ten. Very large and very small numbers keep the power (1.25e-07), in others the point goes to its place. */
function withPower(digits: string, power: number): string {
  const short = digits.replace(/\.?0+$/, ""),
    all = short.replace(".", ""),
    before = power + 1;
  if (power < -4 || power > 8) return `${short}e${power < 0 ? "-" : "+"}${String(Math.abs(power)).padStart(2, "0")}`;
  if (power < 0) return `0.${"0".repeat(-before)}${all}`;
  return all.length <= before ? all.padEnd(before, "0") : `${all.slice(0, before)}.${all.slice(before)}`;
}

/** A number in WGSL. Without a point or a power it would be a whole number there. */
function lit(v: number): string {
  const text = nine(Number(v));
  return /[.e]/.test(text) ? text : `${text}.0`;
}

function constant(n: Num): string {
  if (n.kind === "b") return n.data ? "true" : "false";
  return n.kind === "i" || n.kind === "c" ? `${n.data >>> 0}u` : lit(n.data);
}

// ---------- what can be said about a calculation

/** What a cell gets when it takes something. That is only known once all have said what they want. */
const GETS = ["caught", "scoop"],
  dependsOn = (ends: Num[], ops: string[]) => need(ends).some((n) => ops.includes(n.op));
/** What lies on a square, maybe another one than the cell's own: how many arguments come before the two that say where. */
const WHERE: Record<string, number> = { square: 0, here: 0, told: 0, much: 1, strange: 1, caught: 1 },
  whereOf = (n: Num): Num[] => n.args.slice(WHERE[n.op]);

/** Never less than nothing, whatever they depend on. */
const NEVER_LESS = ["abs", "luck", "index", "tick", "real", "rate", "much", "strange", "scoop", "caught", "wanted"];
/** What a number can't be below: 1 if it is surely more than nothing, 0 if it is surely not less than nothing, null if nobody knows. */
const low: (n: Num) => number | null = fromBelow(findLow);
function findLow(n: Num): number | null {
  const of = n.args.map(low),
    known = of.filter((x) => x !== null),
    all = known.length === of.length;
  switch (n.op) {
    case "const":
      return n.data > 0 ? 1 : Number(n.data) === 0 ? 0 : null;
    case "table":
      return n.data.every((x: number) => x > 0) ? 1 : n.data.every((x: number) => x >= 0) ? 0 : null;
    case "exp":
    case "exp2":
    case "sigmoid":
      return 1;
    case "sqrt":
      return of[0] ?? 0;
    case "*":
      return n.args[0] === n.args[1] ? 0 : all ? Math.min(...known) : null;
    case "+":
      return all ? Math.max(...known) : null;
    case "/":
      return all ? of[0] : null;
    case "min":
      return all ? Math.min(...known) : null;
    case "max":
      return known.length ? Math.max(...known) : null;
    case "where":
      return of[1] === null || of[2] === null ? null : Math.min(of[1], of[2]);
    case "sum":
    case "squares":
      return all ? 0 : null;
    case "seen":
      return low(n.data) === null ? null : 0;
    case "told":
      return low(n.data);
    default:
      return NEVER_LESS.includes(n.op) ? 0 : null;
  }
}

const isNothing = (n: Num) => n.constant && n.data === 0;
/** Rows of which one can read any number at any time. */
const inMemory = (row: Num) => ["gene", "held", "seen"].includes(row.op);
/** The two numbers of a direction as a list, or an empty list if there is no direction. */
const pair = (at?: XY | null): Num[] => (at ? [at.x, at.y] : []);

// ---------- where everything lies in memory

class Layout implements Places {
  side: number;
  squares: number;
  parts: Map<string, Gene | Carried | Net>;
  room = 0;
  cells = 0;
  soup: Soup | null = null;
  waters: Places["waters"] = new Map();
  /** How many numbers all waters take. */
  floats = 0;
  genes: Places["genes"] = new Map();
  nets: Places["nets"] = new Map();
  words = 0;
  carried: Places["carried"] = new Map();
  state = 0;
  /** Not null if cells stay where they are. */
  still: texts.Still | null = null;
  rounds: Round[];
  wishes = new Map<Num, { at: number; roll: string; luck: string }>();
  totals: number[] = [];
  given = 0;
  singles: Singles | null = null;
  /** What only depends on which square of a sum it is: where in the settings it stands, and the lists there. */
  ways = new Map<Num, Way>();
  tables = new Map<string, number[]>();
  /** What squares tell each other in the law of places. `saying`: how many numbers each of them has for that. */
  said = new Map<Num, Said>();
  saying = 0;
  /** Whether there are cells at all. If not, nobody gives anything to the waters, or puts anything down. */
  alive: boolean;
  constructor(world: WorldRule, rule: Rule) {
    this.alive = world.cells !== null;
    this.side = world.side;
    this.squares = this.side ** 2;
    this.parts = new Map(world.parts.map((p) => [p.name, p]));
    this.countCells(world);
    this.placeWaters(world.waters);
    this.placeGenes(world.parts);
    this.placeCarried(world.parts);
    if (this.alive && (world.still ?? this.words >= LONG)) this.stay(roundUp(mostOf(this.room), 64) + texts.SPARE);
    const later = lookedAtLater(world);
    this.rounds = this.alive ? askingRounds(rule, later, !!this.still) : [];
    if (this.alive) this.placeAsked(rule);
    this.placeSingles(world, later);
    this.placeSaid([...(world.law?.values() ?? [])]);
    if (world.memory && this.alive) this.fitInto(world.memory);
  }
  /** Leaves out so many places for cells that everything together takes no more than this. What happens in a world doesn't depend on how many there are, as long as they are enough; if they aren't, that is noticed. */
  fitInto(memory: number) {
    const usual = this.cells,
      bytes = memoryOf(this),
      /** What it takes with so many places. */
      hold = (cells: number): number => {
        if (this.still) this.stay(cells);
        else this.cells = cells;
        return memoryOf(this);
      };
    if (bytes <= memory) return;
    const least = hold(64),
      each = (bytes - least) / (usual - 64);
    hold(Math.min(Math.max(64 * Math.floor((memory - least) / each / 64), 128), usual));
  }
  /** So many places for cells that stay where they are. Those of the dead are free at once, so as many are enough as there can be cells, and a few to spare. */
  stay(cells: number) {
    this.cells = cells;
    this.still = { free: ROW + cells, log: ROW + 2 * cells, logs: LOGS };
  }

  /** `room`: so many cells can live, `cells`: so many places there are for them, half as many again, because those of the dead are free only after the cells have been sorted. */
  countCells(world: WorldRule) {
    if (world.cells === null) return;
    this.room = world.cells;
    this.cells = Math.ceil((this.room * 3) / 128) * 64;
    // A pass has 65,535 groups of 64 lanes at most
    if (this.cells > 64 * 65535)
      throw new Error(
        `There would be room for ${this.room.toLocaleString("en")} cells in a world with ${this.side} squares along each side, and 2,796,000 are the most that cards can do.`,
      );
    if (this.room < 1)
      throw new Error(`There is no room for a single cell in a world with ${this.side} squares along each side.`);
  }

  /** In `water` one water lies behind the other, and in each of them the substances of a square side by side. `wide`: how many places a square has there:
   *  one, or a multiple of 4, because a row is worked out in fours. */
  placeWaters(waters: WorldRule["waters"]) {
    const soups = waters.filter((x) => x instanceof Soup),
      others = waters.filter((x) => x instanceof Water);
    if (soups.length > 1 || soups.some((x) => ![7, 15, 31].includes(x.places)))
      throw new Error("One soup in a world, for now, with 7, 15 or 31 places.");
    if (!others.length && soups.length)
      throw new Error("Beside the soup there has to be something else at places, for now: a scent, for example.");
    this.soup = soups[0] ?? null;
    for (const water of others) {
      const wide = water.n > 1 ? roundUp(water.n, 4) : 1;
      this.waters.set(water, { at: this.floats, wide, index: this.waters.size });
      this.floats += this.squares * wide;
    }
  }

  /** Nets come first: their genes are read two at a time, so each of their rows has to begin at an even place. Then come other rows, then single genes. Within these three where something lies only depends on how it is called: so if somebody
   *  changes laws, but not what cells inherit, all genes keep their places. (The map keeps the order of the laws: from that follows which luck is for which gene.) */
  placeGenes(parts: WorldRule["parts"]) {
    const nets = parts.filter((p): p is Net => p instanceof Net),
      genes = parts.filter((p): p is Gene => p instanceof Gene),
      rows = genes.filter((p) => p.n > 1),
      single = genes.filter((p) => p.n === 1),
      places = new Map<Gene | Net, number>(),
      sorted = <T extends { name: string }>(all: T[]) => [...all].sort((a, b) => (a.name < b.name ? -1 : 1));
    let at = 0;
    for (const net of sorted(nets)) {
      if (net.units > UNITS) throw new Error(`${net.name} has ${net.units} units: there can be ${UNITS} at most.`);
      places.set(net, at);
      this.nets.set(net, placesInNet(net, at));
      at = this.nets.get(net)!.end;
    }
    for (const gene of sorted(rows)) {
      if (gene.row > 128) throw new Error(`${gene.name} has ${gene.row} numbers: a row of genes has 128 at most.`);
      places.set(gene, at);
      at += gene.n;
    }
    for (const gene of sorted(single)) places.set(gene, at++);
    for (const part of [...nets, ...rows, ...single]) this.genes.set(part, places.get(part)!);
    this.words = Math.ceil(at / 2); // two genes in a word
  }

  /** What a cell carries lies in `state`: first what the units of its nets have said last, then the rest. */
  placeCarried(parts: WorldRule["parts"]) {
    let at = 0;
    for (const net of parts.filter((p) => p instanceof Net)) {
      this.carried.set(net, at);
      at += net.units;
    }
    for (const part of parts.filter((p) => p instanceof Carried)) {
      this.carried.set(part, at);
      at += part.n;
    }
    this.state = at;
  }

  /** In `given` first comes what cells give to the waters, at the same places as in `water`, then what they want to take, then what they put down for others.
   *  `roll` and `luck`: the numbers by chance with which a wish is rounded, and what comes of it. */
  placeAsked({ takes, totals }: Rule) {
    let at = this.floats;
    takes.forEach((t, k) => {
      const chance = (number: number) => `chance(${number + k}u${t.shape > 1 ? " + 1024u * e" : ""})`;
      if (!this.wishes.has(t)) this.wishes.set(t, { at, roll: chance(500), luck: chance(600) });
      at += this.squares * this.waters.get(t.data[0])!.wide;
    });
    const order = this.rounds.flatMap((round) => round.totals);
    this.totals = totals.map((_, k) => at + order.indexOf(k) * this.squares);
    this.given = at + totals.length * this.squares;
  }

  /** If cells know single others: what each has to put down for them. */
  placeSingles(world: WorldRule, later: Later) {
    const ties = world.parts.filter((p): p is Carried => p instanceof Carried && p.cell),
      { wants, singles } = world.lives.rule,
      { from } = world.splits,
      meets = allOf(world.lives.rule, later).some((n) => n.op === "met");
    if (!meets && !ties.length) return;
    const told = new Map<Num, number>();
    let each = 0;
    for (const { tells } of this.rounds)
      for (const v of tells) {
        told.set(v, each);
        each += v.shape;
      }
    // (one after the other, as far as they are needed)
    const next = (needed: boolean, many = 1) => (needed ? (each += many) - many : -1);
    const met = next(dependsOn(later.born, ["met"])),
      gone = next(!!from),
      other = next(!!from && !!this.still, 2);
    if (each > TOLD)
      throw new Error(
        `Each cell would have to put down ${each} numbers in every step for those who know it, and ${TOLD} are the most.`,
      );
    this.singles = { meets, ties, wanted: wants.length ? singles : 0, each, told, met, gone, other };
  }
  /** Where in `given` it stands what squares tell each other. The same number of all squares lies together: then whoever reads it goes through memory as straight as whoever has written it. */
  placeSaid(ends: Num[]) {
    const known = new Map<Num, Num>(),
      isOwn = ({ args: [x, y] }: Num) => isNothing(x) && isNothing(y),
      // For itself a square needn't write anything down
      own = (v: Num): Num => rebuilt(v, (n) => (n.op === "told" && isOwn(n) ? own(n.data) : null), known),
      say = (data: Num): Said => {
        const old = this.said.get(data);
        if (old) return old;
        const v = own(data),
          round = Math.max(0, ...need([v]).map((n) => (n.op === "told" ? say(n.data).round + 1 : 0))),
          said = { v, at: this.saying, round };
        this.said.set(data, said);
        this.saying += v.shape;
        return said;
      };
    for (const n of need(ends)) if (n.op === "told") say(n.data);
    if (roundsOf(this) > ROUNDS)
      throw new Error(
        `Places look at formulas of others that look at formulas of others in turn, ${roundsOf(this)} times over, and ${ROUNDS} are the most for the squares around.`,
      );
    if (this.saying > SAID)
      throw new Error(
        `Each square would have to write down ${this.saying.toLocaleString("en")} numbers in every step for the squares around it, and ${SAID} are the most: an arrow to all of them takes one for each square and each place of a row, and a formula that others look at one for each place of a row.`,
      );
  }
  /** What is different for each square that a sum goes through, and depends on nothing else, needn't be worked out while the world runs. If the sum is a loop, it stands in the settings, four numbers for each square in one list. */
  placeWays(ends: [cells: Num[], places: Num[]]) {
    const lists = new Map<Squares, { name: string; numbers: number[][] }[]>(),
      placed = new Map<string, Way>(),
      loops = ends.flatMap((all, k) => loopsAmong(needOfAll(all), k ? SHORT.places : SHORT.cells));
    let named = 0;
    for (const sum of loops) {
      const squares: Squares = sum.data,
        many = squares.x.length,
        own = lists.get(squares) ?? [];
      lists.set(squares, own);
      for (const v of need(sum.args, undefined, inSquares)) {
        const numbers = bySquare(v)?.map(Number);
        if (!numbers || this.ways.has(v)) continue;
        const key = `${many} ${numbers}`;
        if (!placed.has(key)) {
          if (!own.length || own.at(-1)!.numbers.length === 4) own.push({ name: `way_${++named}`, numbers: [] });
          const list = own.at(-1)!;
          placed.set(key, { list: list.name, at: "xyzw"[list.numbers.push(numbers.map((x) => Number(nine(x)))) - 1] });
        }
        this.ways.set(v, placed.get(key)!);
      }
      for (const { name, numbers } of own)
        this.tables.set(
          name,
          squares.x.flatMap((_, s) => [0, 1, 2, 3].map((k) => numbers[k]?.[s] ?? 0)),
        );
    }
    const many = [...this.tables.values()].reduce((sum, list) => sum + list.length, 0);
    if (many > WAYS)
      throw new Error(
        `These laws need ${many.toLocaleString("en")} numbers for sums over the squares around, and ${WAYS.toLocaleString("en")} are the most: four for each square and four things that only depend on \`there\`.`,
      );
  }
  /** Where in `given` it stands who meets whom, four numbers for each square; and what is wanted of each cell, behind everything else. */
  get seats(): number {
    return this.given;
  }
  get wanted(): number {
    return this.given + (this.singles?.meets ? 4 * this.squares : 0);
  }
  /** Then comes what squares tell each other. */
  get heard(): number {
    return this.wanted + (this.singles?.wanted ?? 0) * this.cells;
  }
  /** Where it stands what this square has said; of a row the number whose turn it is. */
  saidBy(square: string, { at }: { at: number }, n: number): string {
    return `${this.heard + at * this.squares}u${n > 1 ? ` + e * ${this.squares}u` : ""} + ${square}`;
  }
  /** Where the list ends without what cells put down for others. Then comes, if cells are sorted and remember each other, for each place where its cell has gone. */
  get listed(): number {
    return this.still ? this.still.log + ENTRY * (LOGS + this.cells) : blocksOf(this) + Math.floor(this.squares / 256);
  }
  get known(): number {
    return this.listed + (this.singles?.ties.length && !this.still ? this.cells : 0);
  }

  /** Where in `water` and `given` the amount of a square lies; in a row it is the substance whose turn it is (e). */
  at(water: Water, square: string): string {
    const { at, wide } = this.waters.get(water)!;
    return placeIn(at, square, wide);
  }
  /** Where in `state` it lies what a cell carries. `who`: the cell's number. */
  own(part: Carried | Net, who = "i"): string {
    return `${who} * ${this.state}u + ${this.carried.get(part)}u`;
  }
}

const placeIn = (at: number, square: string, wide: number) => `${at}u + ${square}${wide > 1 ? ` * ${wide}u + e` : ""}`;

/** Where in the settings a number stands that is another one for each square: in which list, and which one of the four there. */
interface Way {
  list: string;
  at: string;
}
/** What one has to work out in a sum over the squares around: what only depends on the way there is known already. */
const inSquares = (n: Num): readonly Num[] => (bySquare(n) ? [] : n.args),
  /** Which of these sums become loops: all that go through the same squares, if together they have more to do than this. That makes programs shorter; but every place goes through all squares in every step, and that is quicker if it needn't wait for one square after the other. So there short sums are written out. */
  loopsAmong = (all: Num[], most: number): Num[] => {
    const sums = Map.groupBy(
      all.filter((n) => n.op === "squares"),
      (n): Squares => n.data,
    );
    return [...sums].flatMap(([{ x }, some]) => {
      const parts = need(
        some.flatMap((n) => n.args),
        undefined,
        (n) => (isBySquare(n) ? inSquares(n) : []),
      ).filter((n) => isBySquare(n) && !bySquare(n));
      return (parts.length + some.length) * x.length > most ? some : [];
    });
  },
  /** And what before it: everything that is the same for all squares. */
  beforeSquares = (n: Num): readonly Num[] =>
    n.op === "squares" ? need(n.args, undefined, (x) => (isBySquare(x) ? x.args : [])).filter((x) => !isBySquare(x)) : n.args;

/** What is needed once all have said what they want: while cells live, and when they divide. */
interface Later {
  living: Num[];
  born: Num[];
}
function lookedAtLater({ lives: { rule, sets }, splits }: WorldRule): Later {
  const all = (map: Map<string, Num | XY>) => [...map.values()].flatMap((v) => (v instanceof XY ? pair(v) : [v])),
    done = (rule: Rule) => [...given(rule), ...rule.pours.flatMap(([, word, much]) => [word, much])];
  return {
    living: [rule.dies, ...rule.takes, ...rule.scoops, ...rule.nets, ...done(rule), ...all(sets), splits.when],
    born: [
      ...[...pair(splits.away), ...all(splits.mine), ...all(splits.child), ...done(splits.rule)],
      ...(splits.from ? [splits.from.who, splits.from.share] : []),
    ],
  };
}
/** Everything that these depend on, and what others say about themselves for that. */
function needOfAll(ends: Num[]): Num[] {
  const found = new Set<Num>();
  for (let next = ends; next.length;) {
    const now = need(next, found);
    for (const n of now) found.add(n);
    next = now.filter((n) => n.op === "seen").map((n) => n.data);
  }
  return [...found];
}
/** Everything that has to be known in a step. */
const allOf = ({ takes, scoops, totals, wants }: Rule, { living, born }: Later): Num[] =>
  needOfAll([
    ...[...takes, ...scoops].flatMap((t) => t.args),
    ...totals.flatMap(([much, at]) => [much, ...pair(at)]),
    ...wants.flatMap(([, who, much]) => [who, much]),
    ...living,
    ...born,
  ]);
/** What cells ask for, in rounds. Something can depend on what others put down in the same step: then it has to wait until all have done that, and comes in the
 *  round after them. `later`: what is needed after all of them, `still`: whether cells stay where they are. Gives back [{ takes, scoops, words, totals, wants, tells }, ...], with the numbers of totals and wants in the rule. */
function askingRounds(rule: Rule, later: Later, still: boolean): Round[] {
  const { takes, scoops, pours, totals, wants } = rule,
    words = pours.map(([, word]) => word).filter((word) => !dependsOn([word], GETS)),
    rounds: Round[] = [],
    found = new Map<Num | string, number>(),
    told = new Set<Num>(),
    /** Finds out something once. */
    once = (key: Num | string, f: () => number): number => {
      if (!found.has(key)) found.set(key, f());
      return found.get(key)!;
    };
  /** From which round on this is known. In the first one lots are drawn, and in the second those who meet say who they are. */
  const from = (n: Num): number => {
    switch (n.op) {
      case "total":
        return 1 + ofTotal(n.data);
      case "met":
        return 2;
      case "wanted":
        return 1 + ofWanted(n.data);
      case "seen": // as long as nobody lives yet, what is stored can be read where it lies
        return isStored(n.data) ? 0 : ofOne(n.data) + (n.data.op === "wanted" ? 0 : 1);
      default:
        return 0;
    }
  };
  /** The same with everything that it depends on. */
  const ofOne = (n: Num): number => {
      for (const x of need([n], found)) found.set(x, Math.max(from(x), ...x.args.map((a) => found.get(a)!)));
      return found.get(n)!;
    },
    roundOf = (ends: Num[]): number => Math.max(0, ...ends.map(ofOne)),
    ofTotal = (k: number): number => once(`total ${k}`, () => roundOf([totals[k][0], ...pair(totals[k][1])])),
    ofWanted = (k: number): number =>
      once(`wanted ${k}`, () => Math.max(...wants.filter(([what]) => what === k).map(([, who, much]) => roundOf([who, much]))));
  const round = (k: number) => {
    while (rounds.length <= k) rounds.push({ takes: [], scoops: [], words: [], totals: [], wants: [], tells: [] });
    return rounds[k];
  };
  round(0);
  for (const t of takes) round(roundOf(t.args)).takes.push(t);
  for (const n of scoops) round(roundOf(n.args)).scoops.push(n);
  for (const word of words) round(roundOf([word])).words.push(word);
  totals.forEach((_, k) => round(ofTotal(k)).totals.push(k));
  wants.forEach(([, who, much], k) => round(roundOf([who, much])).wants.push(k));
  /** What others may know has to be put down, unless it can be read where it lies (`lies`). */
  const tell = (all: Num[], lies: (v: Num) => boolean) => {
    for (const { op, data: v } of all)
      if (op === "seen" && v.op !== "wanted" && !lies(v) && !told.has(v)) {
        told.add(v);
        round(isStored(v) ? 0 : ofOne(v)).tells.push(v);
      }
  };
  const all = allOf(rule, later);
  tell(all, isStored);
  tell(need(later.living), (v) => v.op === "gene"); // while cells live everything changes but genes
  tell(need(later.born), (v) => v.op === "gene" && !still); // and then somebody can be born where one has just died, if cells stay where they are
  if (all.some((n) => n.op === "met")) round(1);
  return rounds;
}
// ---------- what can't be compiled, for now: it is better to say so than to write a program that does something else

function check(world: WorldRule, layout: Layout, rule: Rule) {
  if (layout.rounds.some((round) => dependsOn(asked(rule, round), GETS))) {
    throw new Error(
      "What a cell puts down for others, or wants to take, may not depend on what it gets in the same step: carry it over to the next step.",
    );
  }
  const connections = [...layout.nets.values()].reduce((sum, net) => sum + net.end - net.from, 0);
  if (connections > CONNECTIONS)
    throw new Error(
      `The nets of a cell have ${connections} connections, and ${CONNECTIONS} are the most: units * (senses + units) + outputs * units.`,
    );
}

// ---------- how a pass is written

/** What the passes of a file have in common: what is declared in front of them, each thing once, and rows of constants, which have names. */
class Shared {
  prefix: string;
  declared = new Set<string>();
  rows = new Map<string, string>();
  /** For how many words at a time somebody asks how much there is of all others. */
  strangers: number[] = [];
  /** `prefix`: with what the names of rows begin. */
  constructor(prefix = "ROW") {
    this.prefix = prefix;
  }
  get text() {
    return [...this.declared].join("\n");
  }
  get lines() {
    return [...this.declared].map((line) => `${line}\n`).join("");
  }
  declare(line: string) {
    this.declared.add(line);
  }
  /** The name of a row of constants. */
  row(values: number[]): string {
    const key = String(values);
    if (!this.rows.has(key)) {
      const name = `${this.prefix}_${this.rows.size + 1}`;
      this.rows.set(key, name);
      this.declare(`const ${name} = array<f32, ${values.length}>(${values.map(lit).join(", ")});`);
    }
    return this.rows.get(key)!;
  }
}

type Written = (p: Pass, n: Num) => string;
const infix: Written = (p, n) => `(${p.value(n.args[0])} ${n.op} ${p.value(n.args[1])})`;
const call =
  (name: string): Written =>
  (p, n) =>
    `${name}(${n.args.map((a) => p.value(a)).join(", ")})`;
const first: Written = (p, n) => p.value(n.args[0]);
const inTurn = (n: Num) => (n.shape > 1 ? " + e" : "");
/** How each number is written: p is the pass, n the number. What is added up, moved along or exchanged between lanes is missing: that depends on the pass.
 *  Nothing undefined can come of a calculation: there is an angle also if there is no direction, nothing gets infinitely large, and the lowest and the highest
 *  bit are at place 32 if there is none. */
const WRITTEN: Record<string, Written> = {
  "+": infix,
  "-": infix,
  "*": infix,
  "<": infix,
  "<=": infix,
  ">": infix,
  ">=": infix,
  "==": infix,
  "!=": infix,
  "&": infix,
  "|": infix,
  "^": infix,
  "<<": (p, n) => `(${first(p, n)} << (${p.value(n.args[1])} & 31u))`,
  ">>": (p, n) => `(${first(p, n)} >> (${p.value(n.args[1])} & 31u))`,
  "/": (p, n) => (low(n.args[1]) === 1 || (n.args[1].constant && n.args[1].data) ? infix(p, n) : call("over")(p, n)),
  "!": (p, n) => `${n.kind === "i" ? "~" : "!"}(${first(p, n)})`,
  min: call("min"),
  max: call("max"),
  abs: call("abs"),
  floor: call("floor"),
  exp: (p, n) => `exp(min(${first(p, n)}, 80.0))`,
  exp2: (p, n) => `exp2(min(${first(p, n)}, 115.0))`,
  sin: call("sin"),
  cos: call("cos"),
  atan2: call("angle_of"),
  sqrt: (p, n) => (low(n.args[0]) === null ? `sqrt(max(${first(p, n)}, 0.0))` : `sqrt(${first(p, n)})`),
  log: (p, n) => `log(max(${first(p, n)}, 1e-30))`,
  tanh: (p, n) => `tanh(clamp(${first(p, n)}, -16.0, 16.0))`,
  sigmoid: (p, n) => `(1.0 / (1.0 + exp(-${first(p, n)})))`,
  where: (p, n) => `select(${p.value(n.args[2])}, ${p.value(n.args[1])}, ${first(p, n)})`,
  // whole numbers and their bits
  whole: (p, n) => `u32(${within(n.args[0], first(p, n), "")})`,
  real: call("f32"),
  ones: call("countOneBits"),
  lowest: (p, n) => `min(firstTrailingBit(${first(p, n)}), 32u)`,
  highest: (p, n) => `min(firstLeadingBit(${first(p, n)}), 32u)`,
  bit: (p, n) => `(1u << (${first(p, n)} & 31u))`,
  // what doesn't depend on other numbers
  table: (p, n) => `${p.shared.row(n.data)}[e]`,
  index: () => "f32(e)",
  tick: (p, n) => (n.data ? `f32(${p.clock} % ${n.data}u)` : `f32(${p.clock})`),
  rate: () => "max(p.rate, 0.0)", // it is -1 if there are to be no mistakes at all
  luck: (p, n) => `chance(${n.data}u${n.shape > 1 ? " + 1024u * e" : ""})`,
  every: (p, n) => `((p.tick + (pt.alive >> 4u)) % ${n.data}u == 0u)`,
  // what a cell has
  cell: (p, n) => `pt.${n.data}`,
  gene: (p, n) => p.gene(n.kind, `${p.layout.genes.get(n.data)}u${inTurn(n)}`),
  held: (p, n) => `state[${p.layout.own(n.data[1])}${inTurn(n)}]`,
  said: (p, n) => p.said(n),
  choose: (p, n) => p.choose(n),
  // in the law of places: what lies there now, on the own square or on another one; and how far the square is from the middle of the world
  here: (p, n) =>
    isOwnNow(n) ? `${nowName(p.layout, n.data)}${n.shape > 1 ? "[e]" : ""}` : lyingNow(p, n.data, p.square(n.args)),
  spot: (p, n) => n.data,
  // what is in the water
  look: (p, n) => `look_${p.layout.waters.get(n.data)!.index}(${p.place(n.args)}, ${n.shape > 1 ? "e" : "0u"})`,
  square: (p, n) => `water[${p.layout.at(n.data, p.square(n.args))}]`,
  told: (p, n) => texts.heard(p.layout.saidBy(p.square(n.args), p.layout.said.get(n.data)!, n.shape), n.kind),
  same: (p, n) => {
    const square = p.square(n.args);
    return square === "own" ? "true" : `(${square} == own)`;
  },
  much: (p, n) => `much(${p.square(whereOf(n))}, ${first(p, n)})`,
  caught: (p, n) => p.caught(n),
  // single other cells: a place in memory plus one, or 0
  met: () => "met_",
  me: () => "(i + 1u)",
  born: () => `((child + 1u) | ${FRESH}u)`,
  tied: (p, n) => `u32(state[${p.layout.own(n.data)}${inTurn(n)}])`,
  seen: (p, n) => p.seen(n, inTurn(n.data)), // (if it is a row because there are several of whom it is asked, each says one number)
  wanted: (p, n) => texts.given(`${p.layout.wanted}u + i * ${p.layout.singles!.wanted}u + ${n.data}u`),
  stand: (p, n) => `here.${n.data}`,
  inside: (p, n) => `here.${n.data} - floor(here.${n.data}) - 0.5`, // (nothing is rounded there)
  around: call("around"),
};
/** So large a number can become a whole one: beyond that cards may differ. */
const LARGEST = 4294967040;
/** A number that is to become a whole one. `four`: what stands around a limit, if it is four numbers. */
function within(n: Num, v: string, four: string): string {
  const [low, high] = bounds(n),
    limit = (x: string) => (four ? `${four}(${x})` : x),
    above = low >= 0 ? v : `max(${v}, ${limit("0.0")})`;
  return high <= LARGEST ? above : `min(${above}, ${limit(lit(LARGEST))})`;
}
/** What is written for these is a name already, so they need no other. */
const HAVE_NAMES = ["cell", "said", "caught", "spot", "met", "me", "stand"],
  hasName = (n: Num) => HAVE_NAMES.includes(n.op) || isOwnNow(n);

/** What lies on a square when places follow their law: what hasn't faded, and what cells have given. For its own square each place works that out first. */
function lyingNow(pass: Pass, water: Water, square: string): string {
  const { at, wide } = pass.layout.waters.get(water)!,
    place = placeIn(at, square, wide);
  const left = new Set(water.fade).size > 1 ? `${pass.shared.row(water.fade.map((f) => 1 - f))}[e]` : lit(1 - water.fade[0]);
  return `max(water[${place}] * ${left}${pass.layout.alive ? ` + ${texts.given(place)}` : ""}, 0.0)`;
}
/** Whether it depends on where in memory the daughter comes to lie: that is only known when all else has been worked out. */
const isUnborn: (n: Num) => boolean = fromBelow(
  (n) => n.kind !== "b" && (n.op === "born" || (["where", "real"].includes(n.op) && n.args.some(isUnborn))),
);
const isOwnNow = (n: Num) => n.op === "here" && !n.args.length,
  nowName = (layout: Layout, water: Water) => `now_${layout.waters.get(water)!.index}`;
const TYPES: Record<NumKind, string> = { f: "f32", i: "u32", b: "bool", c: "u32" };
/** What stands in the brackets when a pass puts something into a list of its own, or fetches it. In lists of whole numbers no compiler may know which place that is.
 *  (Apple's, seen on an M4 with macOS 27.0, behaves as if a place that it knows, as in a loop that it has written out, were never the same as one that it doesn't know, once a list has no room in registers. So `a[3] = 77; b = a[k]` gave 0 for k = 3. Where it knows none of the places of a list, all is well; so it has to be all of them, not only those where something is put.
 *  Lists of other numbers can be hit, too, but far more rarely, and there the same cure would take up to a fifth of the speed.) */
const inList = (kind: NumKind, place: string): string => (TYPES[kind] === "u32" ? texts.open(place) : place);

/** Lines that belong somewhere else than where the pass is just now: what it says between begin() and end() is taken out again. */
class Lines {
  pass: Pass;
  from = 0;
  constructor(pass: Pass) {
    this.pass = pass;
  }
  begin() {
    this.from = this.pass.lines.length;
  }
  end() {
    return this.pass.lines.splice(this.from);
  }
}

/** So many characters the programs of a world may have together, and so many they have so far. (Those that there are have 160,000 at most.) What a card has to do for them grows faster than they do: with a million it would be minutes. */
const LONGEST = 600_000;
let long = 0;
/** A pass while it is written: its lines so far, and the names of the numbers that are known. */
class Pass {
  layout: Layout;
  shared: Shared;
  indent: string;
  from: string;
  /** What says which step it is. */
  clock: string;
  /** asking: nothing has changed yet. living: all change at once, each its own cell. born: when they divide. */
  when: "asking" | "living" | "born";
  lines: string[] = [];
  names = new Map<Num, string>();
  squares = new Map<string, string>();
  counts = { names: 0, squares: 0, rows: 0, takes: 0, gifts: 0 };
  /** `from`: the place from which one looks around. */
  constructor(
    layout: Layout,
    shared: Shared,
    {
      indent = "  ",
      from = "pt.place",
      clock = "p.tick",
      when = "living",
    }: { indent?: string; from?: string; clock?: string; when?: Pass["when"] } = {},
  ) {
    this.layout = layout;
    this.shared = shared;
    this.indent = indent;
    this.from = from;
    this.clock = clock;
    this.when = when;
  }
  get text() {
    return this.lines.join("\n");
  }
  say(line: string) {
    this.lines.push(this.indent + line);
    pay(10 * line.length);
    if ((long += line.length) > LONGEST) throw new TooMuch(`${LONGEST} characters are the most for the programs of a world.`);
  }

  // --- numbers

  /** Gives a number a name. Names are counted within the pass, so that a program stays the same when something changes in another one. */
  name(n: Num): string {
    const name = `v${++this.counts.names}`;
    this.names.set(n, name);
    return name;
  }
  /** What one writes for a number that is known. */
  value(n: Num): string {
    if (n.constant) return constant(n);
    const name = this.names.get(n);
    if (name) return name;
    if (isUnborn(n)) return this.written(n);
    if (n.shape > 1) throw new Error(`A row of ${n.shape} numbers (${n.op}) stands where only a single number can be used.`);
    throw new Error(`This can't be used here: ${n.op}.`);
  }
  /** What a net has said, and the name of a row that has been worked out as a whole: only where whole cells are worked on. */
  said(n: Num): string {
    throw new Error(`This can't be used here: ${n.op}.`);
  }
  whole(row: Num): string {
    throw new Error(`This can't be used here: ${row.op}.`);
  }
  /** Writes down how a number is calculated, unless it is known. */
  define(n: Num): void {
    if (n.constant || this.names.has(n)) return;
    const text = this.written(n);
    if (hasName(n)) this.names.set(n, text);
    else this.say(`let ${this.name(n)} = ${text};`);
  }
  written(n: Num): string {
    const how = WRITTEN[n.op];
    if (!how) throw new Error(`This can't be used here: ${n.op}.`);
    return how(this, n);
  }
  /** The number of a row whose turn it is, for a loop over e. What is worked out for it is forgotten afterwards: these names only hold within the loop. */
  row(n: Num): string {
    const own = need([n], this.names).filter((m) => m.shape > 1 && !m.constant);
    for (const m of own) this.define(m);
    const text = this.value(n);
    for (const m of own) this.names.delete(m);
    return text;
  }

  // --- genes and places

  /** How many units a cell's net has. */
  unitsOf(net: Net): string {
    return net.size
      ? `u32(clamp(${this.gene("f", `${this.layout.genes.get(net.size)}u`)}, 1.0, ${net.units}.0))`
      : `${net.units}u`;
  }
  gene(kind: NumKind, place: string): string {
    return `${kind === "i" ? "any_bits" : "any_gene"}(genome, ${place})`;
  }
  /** What another cell says about itself. `place`: which number of a row, if it isn't the first. */
  seen(n: Num, place = ""): string {
    const v: Num = n.data,
      who = this.value(n.args[0]),
      { genes, carried, singles } = this.layout,
      { told } = singles!;
    if (v.op === "wanted") return `their_want(${who}, ${v.data}u)`;
    if (v.op === "gene" && !(this.when === "born" && told.has(v)))
      return `${v.kind === "i" ? "their_bits" : "their_gene"}(${who}, ${genes.get(v.data)}u${place})`;
    if (this.when === "asking" && v.op === "held") return `their_state(${who}, ${carried.get(v.data[1])}u${place})`;
    if (this.when === "asking" && v.op === "cell") {
      const none = v.kind === "i" ? "0u" : "0.0";
      return `select(${none}, cells[max(${who}, 1u) - 1u].${v.data}, ${who} != 0u)`;
    }
    const word = `told(${who}, ${told.get(v)}u${place})`;
    return v.kind === "f" ? `bitcast<f32>(${word})` : v.kind === "b" ? `(${word} != 0u)` : word;
  }
  /** So many squares away, REACH at most. For fixed numbers the front end makes sure of that. They stay as they are, because they may be sums: if a place looks
   *  around before it gives something away, then the place that gets it works out the same from its own square, and looks as far as both distances together. */
  away(x: Num, y: Num): string {
    const away = `vec2f(${this.value(x)}, ${this.value(y)})`;
    return [x, y].every((v) => v.constant || bySquare(v)) ? away : `near(${away})`;
  }
  /** The place so many squares from the cell, for looking between squares. */
  place([x, y]: Num[]): string {
    return isNothing(x) && isNothing(y) ? "here" : `(here + ${this.away(x, y)})`;
  }
  /** The square so many squares from the cell, or its own. Each of them is worked out once. */
  square([x, y]: Num[] = []): string {
    if (!x || (isNothing(x) && isNothing(y))) return "own";
    const key = `${x.id} ${y.id}`;
    if (bySquare(x) && bySquare(y) && [x, y].every((v) => Number(this.value(v)) === 0)) return "own"; // in a sum that is written out
    if (!this.squares.has(key)) {
      const name = `square_${++this.counts.squares}`;
      this.squares.set(key, name);
      this.say(`let ${name} = square_of(${this.from} + ${this.away(x, y)});`);
    }
    return this.squares.get(key)!;
  }
  /** One number of a row, if only the running world knows which one. */
  choose(n: Num): string {
    const [row, k] = n.args,
      at = chosen(k, this.value(k), row);
    if (row.op === "gene") return this.gene(row.kind, `${this.layout.genes.get(row.data)}u + ${at}`);
    if (row.op === "held") return `state[${this.layout.own(row.data[1])} + ${at}]`;
    if (row.op === "seen") return this.seen(row, ` + ${at}`);
    return `${this.whole(row)}[${inList(row.kind, at)}]`;
  }

  // --- taking and giving

  /** Says which part of what is there a cell wants. `limit`: a further condition. */
  askFor(t: Num, part: string, limit = "") {
    const { at, roll } = this.layout.wishes.get(t)!,
      { wide } = this.layout.waters.get(t.data[0])!;
    this.say(texts.ask({ part, roll, to: placeIn(at, this.square(whereOf(t)), wide), limit }));
  }
  /** What it gets of that. */
  caught(n: Num): string {
    const { waters, wishes } = this.layout,
      { at, wide } = waters.get(n.data[0])!,
      wish = wishes.get(n)!,
      square = this.square(whereOf(n)),
      name = `got_${++this.counts.takes}`;
    const [from, to] = [at, wish.at].map((at) => placeIn(at, square, wide));
    this.say(texts.taken({ name, part: first(this, n), roll: wish.roll, luck: wish.luck, from, to }));
    return name;
  }
  /** Gives the sum of these to a square. If a substance must not get lost, it is rounded by chance, so that nothing is lost on the average;
   *  of others to the nearest, so that traces vanish. `limit`: a further condition. */
  handOver(water: Water, square: string, amounts: string[], limit = "") {
    const byChance = `floor(x + chance(${9000 + ++this.counts.gifts}u${water.n > 1 ? " + 1024u * e" : ""}))`;
    const kept = water.kept.map((k) => `e == ${k}u`).join(" || ");
    let rounded = `select(round(x), ${byChance}, ${kept})`;
    if (!water.kept.length) rounded = "round(x)";
    if (water.kept.length === water.n) rounded = byChance;
    this.say(texts.give({ much: amounts.join(" + "), rounded, to: this.layout.at(water, square), limit }));
  }

  /** The end of a cell's step: it dies, or it moves and gets older. `gone` and `stays`: what else has to be done then. */
  end({ rule, sets }: Lived, gone: string, stays: string) {
    const speed = sets.get("speed") as XY | undefined,
      energy = sets.get("energy") as Num | undefined;
    this.say(`if (${this.value(rule.dies)}) { cells[i].alive = 0u; cells[i].energy = 0.0; ${gone}return; }`);
    if (speed) this.say(`pt.speed = vec2f(${this.value(speed.x)}, ${this.value(speed.y)});`);
    this.say(`pt.place = inside(pt.place + near(pt.speed)); pt.age += 1u;${energy ? ` pt.energy = ${this.value(energy)};` : ""}`);
    this.say(`cells[i] = pt;${stays}`);
  }
}

/** Whether something in a row depends on what several other cells say: tied.energy. */
const ofSeveral: (n: Num) => boolean = fromBelow((n) => (n.op === "seen" && n.args[0].shape > 1) || n.args.some(ofSeveral));
/** Rows of what lies between squares, or of what several other cells say, that more than one loop needs. For each of their numbers four squares have to be fetched, or much about another cell, so they are worked out once and kept. */
function oftenLooked(ends: Num[]): Set<Num> {
  const all = need(ends),
    times = new Map<Num, number>(),
    loops: Num[] = [],
    /** One loop goes through a row, with all that only it needs. */
    count = (row: Num) => {
      const seen = new Set<Num>(),
        visit = (n: Num) => {
          if (n.shape === 1 || seen.has(n)) return;
          seen.add(n);
          if (n.op === "look" || ofSeveral(n)) times.set(n, (times.get(n) ?? 0) + 1);
          if (n.op !== "look") n.args.forEach(visit);
        };
      loops.push(row);
      visit(row);
    };
  for (const n of all) if (n.shape === 1) n.args.filter((a) => a.shape > 1).forEach(count);
  ends.filter((n) => n.shape > 1).forEach(count);
  const kept = new Set([...times].filter(([n, many]) => many > 1 && n.op === "look" && n.shape >= KEPT).map(([n]) => n)),
    gone = new Set<Num>(),
    /** Of what several say, only the last that is the same for them: it is made of the rest. */
    last = (n: Num) => {
      if (gone.has(n) || !ofSeveral(n) || n.shape === 1) return;
      gone.add(n);
      if (times.get(n)! > 1) kept.add(n);
      else n.args.forEach(last);
    };
  loops.forEach(last);
  return kept;
}
/** Shorter rows are worked out anew: a list in memory isn't worth it. */
const KEPT = 8;
/** What is needed for something that can't be worked out before the daughter has her place. */
function early(ends: Num[]): Num[] {
  const out = new Set<Num>(),
    late = new Set<Num>(),
    visit = (n: Num) => {
      if (!isUnborn(n)) out.add(n);
      else if (!late.has(n)) {
        late.add(n);
        n.args.forEach(visit);
      }
    };
  ends.forEach(visit);
  return [...out];
}

/** The place k in a row, as far as there is one. `v`: what is written for k. */
const chosen = (k: Num, v: string, row: Num) => `min(${k.kind === "i" ? v : `u32(${v})`}, ${row.shape - 1}u)`;

// ---------- one lane for a cell

/** A pass in which one lane does a whole cell. Single numbers get their names in `run`. Rows are worked out where they are used, one number after the other. */
class Alone extends Pass {
  remembers: boolean;
  /** How much a sum over the squares around may have to do before it becomes a loop. */
  short: number;
  arrays = new Map<Num, string>();
  /** Rows that are worth keeping. */
  wanted = new Set<Num>();
  /** Sums over the squares around, those together that can be worked out together; and which of them are loops. */
  sums = new Map<string, Num[]>();
  loops = new Set<Num>();
  /** What needs a loop, or is only known here. */
  methods: Record<string, (n: Num) => void> = {
    sum: (n) => this.sum(n),
    most: (n) => this.most(n),
    which: (n) => this.which(n),
    pick: (n) => this.pick(n),
    total: (n) => this.total(n),
    scoop: (n) => this.scoop(n),
    strange: (n) => this.strange(n),
    net: (n) => this.net(n),
  };
  /** `remembers`: whether the units of nets keep what they say. That is so once a step, in `live`; if a wish depends on a net, it thinks in `ask`, too. */
  constructor(
    layout: Layout,
    shared: Shared,
    {
      remembers = false,
      short = SHORT.cells,
      ...more
    }: { remembers?: boolean; short?: number; indent?: string; from?: string; clock?: string; when?: Pass["when"] } = {},
  ) {
    super(layout, shared, more);
    this.remembers = remembers;
    this.short = short;
  }

  /** Works out all single numbers that these need. */
  run(ends: Num[]) {
    this.wanted = oftenLooked(ends);
    const all = need(early(ends), this.names, beforeSquares),
      sums = all.filter((n) => n.op === "squares"),
      depth = new Map<Num, number>(); // so many sums have to be there before
    if (sums.length)
      for (const n of all) {
        const below = beforeSquares(n).map((x) => (depth.get(x) ?? 0) + Number(x.op === "squares"));
        depth.set(n, Math.max(0, ...below));
      }
    this.sums = Map.groupBy(sums, (n) => `${n.data.x.length} ${depth.get(n)}`);
    this.loops = new Set(loopsAmong(sums, this.short));
    for (const n of all) this.workOut(n);
  }
  workOut(n: Num) {
    if (n.op === "squares") return this.names.has(n) ? undefined : this.goAround(n);
    this.prepare(n);
    if (n.shape === 1) this.define(n);
  }
  /** A sum over the squares around: a loop, or written out. All that go through the same squares do so together, because mostly they look for the same things there; only those have to wait that need what comes out of another one. */
  goAround(first: Num) {
    const squares: Squares = first.data,
      loop = this.loops.has(first),
      together = [...this.sums.values()].find((all) => all.includes(first))!;
    for (const n of together) for (const x of need([...beforeSquares(n)], this.names, beforeSquares)) this.workOut(x);
    const sums = together.map((n) => {
        const name = n.shape > 1 ? `row_${++this.counts.rows}` : this.name(n);
        this.say(`var ${name}${n.shape > 1 ? `: array<f32, ${n.shape}>` : " = 0.0"};`);
        if (n.shape > 1) {
          this.arrays.set(n, name);
          this.names.set(n, `${name}[e]`);
        }
        return { v: n.args[0], name };
      }),
      { names, squares: known, arrays } = this,
      parts = need(
        sums.map(({ v }) => v),
        names,
        inSquares,
      );
    /** What there is to do on one square. `s`: which one, if that is known. What gets a name there is only known there. */
    const visit = (s?: number) => {
      [this.names, this.squares, this.arrays] = [new Map(names), new Map(known), new Map(arrays)];
      for (const x of parts) {
        const numbers = s === undefined ? null : bySquare(x);
        if (numbers) this.names.set(x, x.kind === "b" ? String(numbers[s!]) : lit(Number(numbers[s!])));
        else this.workOut(x);
      }
      for (const { v, name } of sums)
        if (v.shape > 1) this.loop("", v, (x) => `${name}[e] += ${x};`);
        else this.say(`${name} += ${this.value(v)};`);
    };
    if (loop) {
      this.say(`for (var s = 0u; s < ${squares.x.length}u; s++) {`);
      visit();
      this.say("}");
    } else squares.x.forEach((_, s) => visit(s));
    [this.names, this.squares, this.arrays] = [names, known, arrays];
  }
  /** What a number needs that has to be written in front of all loops, because more than one of them may use it. */
  prepare(n: Num) {
    if (n.op === "shift" || (n.op === "choose" && !inMemory(n.args[0]))) this.keep(n.args[0]);
    if (n.op in WHERE) this.square(whereOf(n));
    if (n.shape > 1 && (GETS.includes(n.op) || this.wanted.has(n))) this.keep(n); // it takes long to find out what one gets, or what lies between squares, and that is used several times
  }
  override define(n: Num) {
    const how = this.names.has(n) ? undefined : this.methods[n.op],
      way = this.names.has(n) ? undefined : this.layout.ways.get(n);
    if (way) {
      const { list, at } = way,
        number = `${list}.${at}`;
      if (!this.squares.has(list)) this.say(`let ${list} = p.${list}[s];`);
      this.squares.set(list, list);
      this.names.set(n, n.kind === "b" ? `(${number} != 0.0)` : number);
    } else if (how) how(n);
    else super.define(n);
  }

  // --- rows

  /** Goes through a row. `before`: what is declared in front of the loop, `use`: what becomes of each number, `after`: what follows behind the loop. */
  loop(before: string, row: Num, use: (v: string) => string, after = "") {
    this.say(`${before}for (var e = 0u; e < ${row.shape}u; e++) {`);
    const v = this.row(row);
    this.say(`  ${use(v)} }${after}`);
  }
  /** Goes through several rows at once, all of them with so many numbers. */
  through(many: number, rows: [row: Num, use: (v: string) => string][]) {
    this.say(`for (var e = 0u; e < ${many}u; e++) {`);
    const own = need(
      rows.map(([row]) => row),
      this.names,
    ).filter((m) => m.shape > 1 && !m.constant);
    for (const m of own) this.define(m);
    for (const [row, use] of rows) this.say(`  ${use(this.value(row))}`);
    for (const m of own) this.names.delete(m);
    this.say("}");
  }
  sum(n: Num) {
    const sum = this.name(n);
    this.loop(`var ${sum} = 0.0; `, n.args[0], (v) => `${sum} += ${v};`);
  }
  most(n: Num) {
    const most = this.name(n);
    this.loop(`var ${most} = -1e30; `, n.args[0], (v) => `${most} = max(${most}, ${v});`);
  }
  which(n: Num) {
    const which = this.name(n),
      [row, otherwise] = n.args;
    const before = `var ${which} = ${this.value(otherwise)}; var best_${which} = 0.0; `;
    this.loop(before, row, (v) => `if (${v} > best_${which}) { best_${which} = ${v}; ${which} = e; }`);
  }
  pick(n: Num) {
    const picked = this.name(n);
    this.say(`var ${picked}: ${TYPES[n.kind]}; { let e = ${n.data}u;`);
    const v = this.row(n.args[0]);
    this.say(`  ${picked} = ${v}; }`);
  }
  shift(n: Num): string {
    const [row, edge] = n.args;
    const place = inList(row.kind, `(e + ${n.shape + n.data}u) % ${n.shape}u`);
    return `select(${this.value(edge)}, ${this.whole(row)}[${place}], ${isThere("e", n)})`;
  }
  override written(n: Num): string {
    return n.op === "shift" ? this.shift(n) : super.written(n);
  }

  /** Works a row out as a whole, for those who want to see other numbers of it than the one whose turn it is. */
  keep(row: Num) {
    if (this.arrays.has(row)) return;
    this.counts.rows++;
    if (isOwnNow(row)) return void this.arrays.set(row, nowName(this.layout, row.data)); // that is one already
    const name = `row_${this.counts.rows}`,
      one = `${name}[${inList(row.kind, "e")}]`;
    this.loop(`var ${name}: array<${TYPES[row.kind]}, ${row.shape}>; `, row, (v) => `${one} = ${v};`);
    this.arrays.set(row, name);
    this.names.set(row, one);
  }
  /** The name of a row that has been worked out as a whole. */
  override whole(row: Num): string {
    return this.arrays.get(row)!;
  }

  // --- what others have put down, and the soup

  total(n: Num) {
    const name = this.name(n),
      square = this.square(n.args);
    this.say(`let ${name} = ${texts.given(`${this.layout.totals[n.data]}u + ${square}`)};`);
  }
  scoop(n: Num) {
    const [word, chance] = n.args.map((a) => this.value(a));
    this.say(`let ${this.name(n)} = scoop(own, ${word}, eager(${chance}));`);
  }
  strange(n: Num) {
    const name = this.name(n),
      [words] = n.args,
      { strangers } = this.shared;
    if (!strangers.includes(words.shape)) strangers.push(words.shape);
    const after = ` let ${name} = ${strangeName(strangers.indexOf(words.shape), words.shape)}(${this.square(whereOf(n))}, &words_${name});`;
    this.loop(
      `var words_${name}: array<u32, ${words.shape}>; `,
      words,
      (v) => `words_${name}[${inList("i", "e")}] = ${v};`,
      after,
    );
  }

  // --- nets

  net(n: Num) {
    const [net, about] = n.data as [Net, [number, boolean][]],
      [when, ...senses] = n.args,
      { genes, nets } = this.layout,
      places = nets.get(net)!,
      fed = new Lines(this);
    fed.begin();
    for (const [at, paired] of about) {
      const sense = senses.shift()!;
      this.feed(net, at, paired ? 2 : 1, sense);
      if (paired) this.feed(net, at + 1, 2, senses.shift()!);
    }
    this.names.set(n, net.name);
    this.lines.push(
      texts.net({
        said: `said_${net.name}`,
        many: places.many,
        when: this.value(when),
        feed: fed
          .end()
          .map((line) => `  ${line}`)
          .join("\n"),
        senses: net.senses,
        most: net.units,
        units: this.unitsOf(net),
        own: this.layout.own(net),
        remember: this.remembers,
        at: genes.get(net)! / 2,
        wide: places.wide / 2,
        out: places.out / 2,
        each: places.each / 2,
        bias: places.bias / 2,
      }),
    );
  }
  /** Puts a sense where the net finds it, from the place `at` on; the numbers of a row `step` places apart. */
  feed(net: Net, at: number, step: number, v: Num) {
    const place = (e: string) => `${at}u + ${step > 1 ? `${step}u * ` : ""}${e}`,
      held = net.held && this.layout.genes.get(net.held);
    const sense = (x: string, k: string) =>
      net.held && !v.constant ? `select(0.0, ${x}, any_gene(genome, ${held}u + ${k}) >= 0.0)` : x;
    if (v.shape > 1) this.loop("", v, (x) => `{ let at = ${place("e")}; in_[at >> 1u][at & 1u] = ${sense(x, "at")}; }`);
    else this.say(`in_[${at >> 1}u][${at & 1}u] = ${sense(this.value(v), `${at}u`)};`);
  }
  /** What an output of a net is called, once the net has thought. */
  override said(n: Num): string {
    const [net, name] = n.data as [Net, string],
      { first } = this.layout.nets.get(net)!.outputs.find((o) => o.name === name)!;
    return n.shape > 1
      ? `said_${net.name}[(${first}u + e) >> 2u][(${first}u + e) & 3u]`
      : `said_${net.name}[${first >> 2}u][${first & 3}u]`;
  }

  // --- what the rule does

  /** A single number, or the one of a row whose turn it is. */
  one(v: Num): string {
    return v.shape > 1 ? this.row(v) : this.value(v);
  }
  /** Writes something once, or in a loop for each substance of a water. */
  forEach(water: Water, what: () => void) {
    if (water.n > 1) this.say(`for (var e = 0u; e < ${water.n}u; e++) {`);
    what();
    if (water.n > 1) this.say("}");
  }
  wish(t: Num) {
    this.square(whereOf(t)); // named in front of the loop
    this.forEach(t.data[0], () => this.askFor(t, this.one(t.args[0])));
  }
  give(water: Water, { at, much }: Gift) {
    const square = this.square(pair(at));
    this.forEach(water, () =>
      this.handOver(
        water,
        square,
        much.map((v) => `(${this.one(v)})`),
      ),
    );
  }
  /** Puts down what others may know of this cell. */
  tell(v: Num) {
    const { known, singles } = this.layout,
      { each, told } = singles!,
      to = `atomicStore(&list[${known}u + i * ${each}u + ${told.get(v)}u${inTurn(v)}]`,
      as = (x: string) => (v.kind === "f" ? `noted(${x})` : v.kind === "b" ? `select(0u, 1u, ${x})` : x);
    if (v.shape > 1) this.loop("", v, (x) => `${to}, ${as(x)});`);
    else this.say(`${to}, ${as(this.value(v))});`);
  }
  /** What a cell carries from now on. */
  carry(part: Carried, v: Num) {
    const at = this.layout.own(part);
    if (part.n === 1) this.say(`state[${at}] = ${this.value(v)};`);
    else this.say(`for (var e = 0u; e < ${part.n}u; e++) { state[${at} + e] = ${this.value(v)}; }`);
  }
}
/** There is a function for each number of words that somebody asks about. */
const strangeName = (k: number, known: number) => (k ? `strange_${known}` : "strange");

/** Whether a row has a number so many places further on. */
const isThere = (e: string, n: Num) => (n.data < 0 ? `${e} > ${-n.data - 1}u` : `${e} + ${n.data}u < ${n.shape}u`);

// ---------- water.wgsl: what floats fades, takes in what cells have given, gets its light, and spreads

const FOUR: Record<NumKind, string> = { f: "vec4f", i: "vec4u", b: "vec4<bool>", c: "vec4u" };
type Four = (...all: string[]) => string;
const infixFour =
    (op: string): Four =>
    (a, b) =>
      `(${a} ${op} ${b})`,
  callFour =
    (name: string): Four =>
    (...all) =>
      `${name}(${all.join(", ")})`;
/** Some calculations take four numbers only together with four others. How they are written then: a, b and c are the arguments, each of them four numbers. */
const WRITTEN_FOUR: Record<string, Four> = {
  where: (a, b, c) => `select(${c}, ${b}, ${a})`,
  min: callFour("min"),
  max: callFour("max"),
  "<": infixFour("<"),
  "<=": infixFour("<="),
  ">": infixFour(">"),
  ">=": infixFour(">="),
  "==": infixFour("=="),
  "!=": infixFour("!="),
  "&": infixFour("&"),
  "|": infixFour("|"),
  "^": infixFour("^"),
  "<<": (a, b) => `(${a} << (${b} & vec4u(31u)))`,
  ">>": (a, b) => `(${a} >> (${b} & vec4u(31u)))`,
  real: callFour("vec4f"),
  atan2: (a, b) => `select(atan2(${a}, ${b}), vec4f(0.0), (${a} == vec4f(0.0)) & (${b} == vec4f(0.0)))`,
  exp: (a) => `exp(min(${a}, vec4f(80.0)))`,
  exp2: (a) => `exp2(min(${a}, vec4f(115.0)))`,
  sqrt: (a) => `sqrt(max(${a}, vec4f(0.0)))`,
  log: (a) => `log(max(${a}, vec4f(1e-30)))`,
  tanh: (a) => `tanh(clamp(${a}, vec4f(-16.0), vec4f(16.0)))`,
  bit: (a) => `(vec4u(1u) << (${a} & vec4u(31u)))`,
  lowest: (a) => `min(firstTrailingBit(${a}), vec4u(32u))`,
  highest: (a) => `min(firstLeadingBit(${a}), vec4u(32u))`,
};
/** What can be written for four numbers at once. */
const IN_FOURS = [
  ...Object.keys(WRITTEN_FOUR),
  "whole",
  "+",
  "-",
  "*",
  "/",
  "!",
  "abs",
  "floor",
  "sin",
  "cos",
  "sigmoid",
  "ones",
  "const",
  "index",
  "tick",
  "rate",
  "here",
  "spot",
];
/** The law of a water, for four substances at once, or for four squares if it has only one: everything that isn't the same for all of them is four numbers. */
class Fours extends Pass {
  constructor(layout: Layout) {
    super(layout, new Shared(), { indent: "    " });
  }
  run(ends: Num[]) {
    for (const n of need(ends)) this.define(n);
  }
  override define(n: Num) {
    if (n.op === "index") this.names.set(n, "e");
    else super.define(n);
  }
  override written(n: Num): string {
    const all = () => n.args.map((a) => (a.shape > 1 ? this.value(a) : `${FOUR[a.kind]}(${this.value(a)})`));
    if (n.shape === 1 && n.op !== "where") return super.written(n);
    if (n.op === "whole") return `vec4u(${within(n.args[0], all()[0], "vec4f")})`;
    if (n.op === "/" && low(n.args[1]) !== 1 && !n.args[1].constant) {
      this.shared.declare(texts.overFour);
      return `over_4(${all().join(", ")})`;
    }
    return WRITTEN_FOUR[n.op]?.(...all()) ?? super.written(n);
  }
}

/** `law`: whether what changes is in law.wgsl. */
function waterFile(layout: Layout, law: boolean, heads: Heads): string {
  const { soup, squares } = layout,
    waters = [...layout.waters.keys()],
    fours = waters.every((water) => water.n === 1),
    shared = new Shared();
  const change = law
    ? ""
    : texts.change({ fours, squares, lines: waters.map((water) => changeOf(water, layout, fours, shared)).join("\n") });
  const spread = texts.spread({ fours, squares, lines: waters.map((water) => spreadOf(water, layout, fours)).join("\n") });
  const stir = soup
    ? texts.soup(soupNumbers(soup)) + texts.stir({ places: soup.places, fade: lit(soup.fade), stir: lit(soup.stir) })
    : "";
  return heads.whole("vec4f", false) + shared.lines + texts.inFours + change + spread + stir;
}
/** The law of places as a Map(water -> how much there is of it after a step), if they can't be worked out each by itself, in fours. Otherwise null.
 *  That is so if the front end says it, or if there is something in the light of a water that isn't written for four numbers. */
function lawOf(world: WorldRule, layout: Layout): Map<Water, Num> | null {
  if (world.law) return world.law;
  const spot = (name: string) => node("spot", [], 1, "f", name),
    changed = [...layout.waters.keys()].filter((water) => water.light);
  const all = changed.map((water): [Water, Num] => [
    water,
    water.light!(node("here", [], water.n, "f", water), spot("x"), spot("y")),
  ]);
  return need(all.map(([, v]) => v)).every((n) => IN_FOURS.includes(n.op)) ? null : new Map(all);
}
/** In so many rounds squares tell each other something before places change. */
const roundsOf = ({ said }: Layout): number => 1 + Math.max(-1, ...[...said.values()].map(({ round }) => round));
const shareName = (k: number): string => (k ? `share_${k + 1}` : "share");
/** What each square works out for the others in this round. */
function shareOf(layout: Layout, shared: Shared, round: number): string {
  const pass = new Alone(layout, shared, { from: "here", short: SHORT.places }),
    all = [...layout.said.values()]
      .filter((said) => said.round === round)
      .map((said) => ({ v: said.v, to: layout.saidBy("own", said, said.v.shape) })),
    ends = all.map(({ v }) => v);
  hereNow(
    pass,
    need(ends).flatMap((n) => (isOwnNow(n) ? [n.data] : [])),
  );
  pass.run([...ends.filter((v) => v.shape === 1), ...ends.filter((v) => v.shape > 1)]);
  for (const [many, rows] of Map.groupBy(all, ({ v }) => v.shape))
    if (many === 1) for (const { v, to } of rows) pass.say(texts.say(to, pass.value(v), v.kind));
    else
      pass.through(
        many,
        rows.map(({ v, to }) => [v, (x) => texts.say(to, x, v.kind)]),
      );
  return texts.law({ squares: layout.squares, lines: pass.text, name: shareName(round) });
}
/** What lies on its own square now, a place works out first. */
function hereNow(pass: Alone, waters: Iterable<Water>) {
  const needed = new Set(waters);
  for (const water of pass.layout.waters.keys()) {
    if (!needed.has(water)) continue;
    const now = lyingNow(pass, water, "own"),
      name = nowName(pass.layout, water);
    if (water.n > 1)
      pass.say(`var ${name}: array<f32, ${water.n}>; for (var e = 0u; e < ${water.n}u; e++) { ${name}[e] = ${now}; }`);
    else pass.say(`let ${name} = ${now};`);
  }
}
/** law.wgsl: one lane does a square, with all that lies there. */
function lawFile(layout: Layout, law: Map<Water, Num>, heads: Heads): string {
  const shared = new Shared(),
    pass = new Alone(layout, shared, { from: "here", short: SHORT.places }),
    { soup, squares } = layout,
    waters = [...layout.waters.keys()];
  hereNow(pass, waters);
  putPlaces(
    pass,
    waters.map((water): [Water, Num] => [water, law.get(water) ?? node("here", [], water.n, "f", water)]),
  ); // what the law says nothing about stays as it is
  const share = Array.from({ length: roundsOf(layout) }, (_, k) => shareOf(layout, shared, k)).join(""),
    soups = soup ? texts.soup(soupNumbers(soup)) + strangersOf(shared, soup) : "",
    program = `${heads.whole("f32", false)}${shared.lines}${soups}${texts.chance}\n${looksOf(layout)}\n${share}${texts.law({ squares, lines: pass.text })}`;
  return share ? texts.calm(program) : program;
}
/** Works out how much there is of each water on a square from now on, and stores it. It is never less than nothing. */
function putPlaces(pass: Alone, all: [Water, Num][]) {
  const values = all.map(([, v]) => v);
  pass.run([...values.filter((v) => v.shape === 1), ...values.filter((v) => v.shape > 1)]);
  for (const [water, v] of all) {
    const { at, wide } = pass.layout.waters.get(water)!;
    pass.forEach(water, () => pass.say(`next[${placeIn(at, "own", wide)}] = max(${pass.one(v)}, 0.0);`));
  }
}
function changeOf(water: Water, layout: Layout, fours: boolean, shared: Shared): string {
  const { at, wide, index } = layout.waters.get(water)!,
    law = lightOf(water, layout, shared),
    [fade] = water.fade;
  if (water.n > 1) return texts.changeRow({ index, at, n: water.n, wide, law, given: layout.alive });
  return texts.changeOne({
    fours,
    at,
    law,
    left: fade === 1 ? null : `(1.0 - ${lit(fade)}) * water[(${at}u + i) / 4u]`,
    given: layout.alive,
  });
}
function spreadOf(water: Water, layout: Layout, fours: boolean): string {
  const { at, wide, index } = layout.waters.get(water)!;
  return water.n > 1 ? texts.spreadRow({ index, at, wide }) : texts.spreadOne({ fours, at, spread: lit(water.spread[0]) });
}

/** What the light does. The front end says how much there is afterwards, given what is there, and in a water with one substance also how far away the square is
 *  from the middle of the world. */
function lightOf(water: Water, layout: Layout, shared: Shared): string {
  if (!water.light) return "";
  const pass = new Fours(layout),
    one = water.n === 1,
    there = node("there", [], one ? 4 : water.n, "f", layout.waters.get(water)!.index);
  const [x, y] = ["x", "y"].map((name) => node("spot", [], 4, "f", name));
  pass.names.set(there, "v").set(x, "x").set(y, "y");
  const after = one ? water.light(there, x, y) : water.light(there);
  pass.run([after]);
  for (const line of pass.shared.declared) shared.declare(line);
  return [...(one ? [texts.fromMiddle] : []), ...pass.lines, `    v = ${pass.value(after)};`].join("\n");
}

/** How much of each substance fades and spreads, for waters with several. A pass goes through these in a loop, so they are in the settings. */
function tablesOf(layout: Layout): Map<string, number[]> {
  const tables = new Map<string, number[]>();
  for (const [water, { index, wide }] of layout.waters) {
    if (water.n > 1) tables.set(`fade_${index}`, filled(water.fade, wide)).set(`spread_${index}`, filled(water.spread, wide));
  }
  for (const [name, numbers] of layout.tables) tables.set(name, numbers);
  return tables;
}
/** A row with as many numbers as it has places in memory. */
const filled = (row: number[], wide: number): number[] => [...row, ...Array<number>(wide - row.length).fill(0)];
/** How many numbers a square has in the soup, and at which of them its parts begin. */
const soupNumbers = ({ places }: Soup) => ({
  places,
  each: 2 * (places + 1) + 32,
  wanted: places + 1,
  table: 2 * places + 2,
  more: 2 * places + 18,
});

// ---------- cells.wgsl: a step in the life of all cells

/** What has to be worked out in a round of asking: what cells want to take, and what they put down for others. */
function asked(rule: Rule, { takes, scoops, totals, wants, tells }: Round): Num[] {
  const down = totals.map((k) => rule.totals[k]),
    wishes = [...takes.map((t) => t.args[0]), ...takes.flatMap(whereOf)];
  return [
    ...[...wishes, ...down.map(([much]) => much), ...down.flatMap(([, at]) => pair(at)), ...scoops.flatMap((n) => n.args)],
    ...[...tells, ...wants.flatMap((k) => rule.wants[k].slice(1) as Num[])],
  ];
}
const askName = (k: number) => (k ? `ask_${k + 1}` : "ask");

/** What cells take goes away from where it was, as if they gave less than nothing. What they give comes after the rest has faded, but taken it was before that:
 *  so of what would have faded anyway nothing is missing. */
function withTaken(rule: Rule): Rule {
  const gone = rule.takes.map((t): Rule["gives"][number] => {
    const { fade } = t.data[0] as Water,
      left = new Set(fade).size > 1 ? num(fade.map((f) => f - 1)) : num(fade[0] - 1),
      [x, y] = whereOf(t);
    return [t.data[0], mul(t, left), x ? new XY(x, y) : null];
  });
  return { ...rule, gives: [...rule.gives, ...gone.filter(([, much]) => !isNothing(much))] };
}
/** What cells give to a water, sorted by square. */
function giftsOf(rule: Rule, water: Water): Gift[] {
  const squares = new Map<string, Gift>();
  for (const [to, much, at] of rule.gives) {
    if (to !== water) continue;
    const key = pair(at)
      .map((v) => v.id)
      .join();
    if (!squares.has(key)) squares.set(key, { at, much: [] });
    squares.get(key)!.much.push(much);
  }
  return [...squares.values()];
}
function giveAll(pass: Alone, layout: Layout, rule: Rule) {
  for (const water of layout.waters.keys()) for (const gift of giftsOf(rule, water)) pass.give(water, gift);
}
/** What a cell carries from now on. Rows are worked out before anything is stored: they may depend on what it has carried so far. */
function carryAll(pass: Alone, layout: Layout, sets: Lived["sets"]) {
  const all = [...sets].filter((x): x is [string, Num] => layout.parts.has(x[0]));
  for (const [, v] of all) if (v.shape > 1) pass.keep(v);
  for (const [name, v] of all) pass.carry(layout.parts.get(name) as Carried, v);
}
const looksOf = (layout: Layout) => [...layout.waters.values()].map(texts.look).join("\n");

const given = ({ gives }: Rule): Num[] => [...gives.map(([, much]) => much), ...gives.flatMap(([, , at]) => pair(at))];

/** All that cells do, and births. */
function cellsFile(world: WorldRule, layout: Layout, lived: Lived, heads: Heads): string {
  const shared = new Shared(),
    { soup, words, nets } = layout,
    { rule } = lived;
  const asks = layout.rounds.map((round, k) => askAlone(layout, rule, round, k, shared)),
    live = liveAlone(world, layout, lived, shared),
    split = splitAlone(world, layout, shared);
  const soups = soup
    ? texts.soup(soupNumbers(soup)) + texts.soupCells({ places: soup.places }) + strangersOf(shared, soup, 1)
    : "";
  const read = texts.readAlone({ words, still: !!layout.still, looks: looksOf(layout) }),
    eager = texts.eager + texts.eagerly,
    pairs = nets.size ? texts.genePair : "";
  return (
    heads.whole("f32", true) + shared.text + soups + eager + read + pairs + singlesOf(layout) + [...asks, live, split].join("\n")
  );
}
/** The functions that say how much there is in the soup of everything but so many words. `least`: what there is if nobody asks. */
const strangersOf = ({ strangers }: Shared, { places }: Soup, ...least: number[]) =>
  (strangers.length ? strangers : least)
    .map((known, k) => texts.strange({ name: strangeName(k, known), places, known }))
    .join("");
/** The functions with which cells know single others. */
const singlesOf = ({ singles, known, seats, wanted, state }: Layout): string =>
  singles ? texts.singles({ ...singles, known, seats, wants: wanted, wanted: singles.wanted, state }) : "";
/** Where in the list a number of the cell i lies that others may know, or that it keeps for a while. */
const ofMine = ({ known, singles }: Layout, at: number): string => `list[${known}u + i * ${singles!.each}u + ${at}u]`;
const MEETS = "let met_ = met_by(own, i);";
function askAlone(layout: Layout, rule: Rule, round: Round, k: number, shared: Shared): string {
  const ask = new Alone(layout, shared, { when: "asking" }),
    { takes, totals, scoops, words, tells, wants } = round,
    { singles } = layout,
    ends = asked(rule, round);
  if (singles && !k) {
    for (const tie of singles.ties) {
      const at = `state[${layout.own(tie)}${tie.n > 1 ? " + e" : ""}]`,
        line = `${at} = tended(u32(${at}), here);`;
      ask.say(tie.n > 1 ? `for (var e = 0u; e < ${tie.n}u; e++) { ${line} }` : line);
    }
    if (singles.gone >= 0) ask.say(`atomicStore(&${ofMine(layout, singles.gone)}, 0u);`);
    if (singles.meets) ask.say("draw(own, pt.alive);");
  }
  if (singles?.meets && k === 1) ask.say("claim(own, pt.alive, i);");
  if (dependsOn([...ends, ...words], ["met"])) ask.say(MEETS);
  ask.run(ends);
  for (const t of takes) ask.wish(t);
  for (const {
    args: [word, chance],
  } of scoops)
    ask.say(`want(own, ${ask.value(word)}, eager(${ask.value(chance)}));`);
  for (const word of words) {
    ask.run([word]);
    ask.say(`announce(own, ${ask.value(word)});`);
  }
  if (scoops.length || words.length) ask.say("if (news != 0u) { atomicOr(&soup[own * EACH], news); }");
  for (const k of totals) {
    const [much, at] = rule.totals[k];
    ask.say(texts.putDown({ to: `${layout.totals[k]}u + ${ask.square(pair(at))}`, much: ask.value(much) }));
  }
  for (const v of tells) ask.tell(v);
  for (const k of wants) {
    const [what, who, much] = rule.wants[k],
      to = `${layout.wanted}u + (${ask.value(who)} - 1u) * ${singles!.wanted}u + ${what}u`;
    ask.say(`if (${ask.value(who)} != 0u) { ${texts.putDown({ to, much: ask.value(much) })} }`);
  }
  return texts.passAlone({ name: askName(k), lines: ask.text });
}
function liveAlone(world: WorldRule, layout: Layout, lived: Lived, shared: Shared): string {
  const live = new Alone(layout, shared, { remembers: true }),
    { rule, sets } = lived,
    { singles } = layout,
    values = [...sets.values()],
    later = lookedAtLater(world);
  if (dependsOn(later.living, ["met"]) || (singles?.met ?? -1) >= 0) live.say(MEETS);
  if (singles && singles.met >= 0) live.say(`atomicStore(&${ofMine(layout, singles.met)}, met_);`);
  live.run([
    rule.dies,
    ...rule.takes,
    ...rule.scoops,
    ...given(rule),
    ...rule.pours.flatMap(([, word, much]) => [word, much]),
    ...values.filter((v) => v instanceof XY).flatMap(pair),
    ...values.filter((v): v is Num => !(v instanceof XY)),
  ]);
  giveAll(live, layout, rule);
  const divides = whoDivides(layout, shared, world.splits.when);
  rule.pours.forEach(([, word, much], k) =>
    live.say(`pour(own, ${live.value(word)}, ${live.value(much)}, chance(${8000 + k}u));`),
  );
  carryAll(live, layout, sets);
  const gone = singles && singles.gone >= 0 ? `atomicStore(&${ofMine(layout, singles.gone)}, 1u); ` : "";
  live.end(lived, `atomicSub(&list[2], 1u); ${gone}${layout.still ? texts.leave(layout.still) : ""}`, divides);
  return texts.passAlone({ name: "live", lines: live.text });
}
/** Who divides comes on the list as soon as it has lived. It is looked at as `split` sees it: with what it carries now, and where it has gone. */
function whoDivides(layout: Layout, shared: Shared, when: Num): string {
  const pass = new Alone(layout, shared, { indent: "    " });
  pass.run([when]);
  return texts.whoDivides({ lines: pass.text, when: pass.value(when), row: ROW });
}

// ---------- births

function splitAlone(world: WorldRule, layout: Layout, shared: Shared): string {
  const pass = new Alone(layout, shared, { when: "born" }),
    born = divided(world),
    { words, state, still, singles } = layout,
    later = still ? setByGenes(layout, born) : []; // (see birthsFile)
  if (singles && singles.met >= 0) pass.say(`let met_ = told(i + 1u, ${singles.met}u);`);
  const gets = birth(pass, layout, {
      ...born,
      child: new Map([...born.child].filter(([name]) => !later.some(([gene]) => gene.name === name))),
    }),
    rest = unsaid(layout, born);
  if (born.from) {
    // From whom else her genes come. If they are copied in a pass of their own, that has to find it
    pass.run([born.from.who, born.from.share]);
    const [who, share] = [`lives_on(${pass.value(born.from.who)})`, pass.value(born.from.share)],
      keep = (k: number, x: string) => `atomicStore(&${ofMine(layout, singles!.other + k)}, ${x});`;
    pass.say(still ? `${keep(0, who)} ${keep(1, `noted(${share})`)}` : `let other_ = ${who}; let share_ = ${share};`);
  }
  if (rest.length && !still) gets.push(copies(world, layout, pass, shared, rest)); // (nets are among them)
  const away = pair(born.away)
    .map((v) => pass.value(v))
    .join(", ");
  return texts.splitAlone({ row: ROW, words, state, still, lines: pass.text, away, gets: gets.join("\n") });
}
/** Genes about which the laws say nothing when a cell divides: they are copied. */
const unsaid = (layout: Layout, { child }: Divided): [Gene | Net, number][] =>
  [...layout.genes].filter(([gene]) => !child.has(gene.name));
/** What comes from anywhere else than from genes, from chance and from the step. */
const ELSEWHERE = [
  "cell",
  "held",
  "look",
  "square",
  "here",
  "much",
  "caught",
  "total",
  "scoop",
  "strange",
  "every",
  "spot",
  "same",
  "net",
  "said",
  ...["met", "tied", "seen", "wanted", "stand", "inside"],
];
/** Genes that the laws set when a cell divides, from nothing but the mother's genes and chance. */
const setByGenes = (layout: Layout, { child }: Divided): [Gene, Num][] =>
  [...layout.genes.keys()].flatMap((gene): [Gene, Num][] => {
    const v = child.get(gene.name);
    return gene instanceof Gene && v && !dependsOn([v], ELSEWHERE) ? [[gene, v]] : [];
  });
/** Whether all that a new cell inherits follows from its mother's genes, chance and the step. */
const followsFromGenes = (layout: Layout, born: Divided): boolean =>
  [...layout.genes.keys()].filter((gene) => born.child.has(gene.name)).length === setByGenes(layout, born).length;
/** The same for laws of which nobody needs the programs: whether births say enough about the genes in a world like this. */
export function birthsSayAll(world: WorldRule): boolean {
  const layout = new Layout({ ...world, still: true, memory: 1 }, world.lives.rule);
  return !world.splits.from && followsFromGenes(layout, world.splits);
}
/** Works out what a birth changes, and gives back the lines that do it, for when it is certain that there is one. Rows are worked out before anything is
 *  stored, because they may depend on what the mother has carried so far. */
function birth(pass: Alone, layout: Layout, { rule, away, mine, child }: Divided): string[] {
  const all = [...mine.values(), ...child.values()],
    gifts = new Lines(pass);
  pass.run([...pair(away), ...all, ...given(rule), ...rule.pours.flatMap(([, word, much]) => [word, much])]);
  // (In a row with the daughter herself, everything else is worked out now, and she comes in when she has her place)
  for (const v of all) if (v.shape > 1) (isUnborn(v) ? rowsIn(early([v])) : [v]).forEach((row) => pass.keep(row));
  gifts.begin();
  giveAll(pass, layout, rule);
  rule.pours.forEach(([, word, much], k) =>
    pass.say(`pour(own, ${pass.value(word)}, ${pass.value(much)}, chance(${8000 + k}u));`),
  );
  // Now she has her place. (Cases may lead to the same one in many ways, so each gets a name)
  for (const n of need(all, pass.names)) if (n.op === "where" && n.shape === 1 && isUnborn(n)) pass.define(n);
  return [...gifts.end(), ...storeAll(pass, layout, mine, child)];
}
/** What the world says about births. */
function divided(world: WorldRule): Divided {
  const split = world.splits,
    { rule } = split;
  if ([rule.takes, rule.totals, rule.nets, rule.scoops].some((list) => list.length))
    throw new Error("When a cell divides, it can't take anything from places or from others: only while it lives.");
  return split;
}
const rowsIn = (all: Num[]): Num[] => all.filter((n) => n.shape > 1 && !n.constant);
/** The lines that store what a mother and her daughter get. */
function storeAll(pass: Alone, layout: Layout, mine: Map<string, Num>, child: Map<string, Num>): string[] {
  const one = (who: string, name: string, v: Num): string => {
      if (v.shape === 1 || !isUnborn(v)) return store(layout, who, name, pass.value(v));
      const before = new Lines(pass);
      before.begin();
      const value = pass.row(v);
      return store(layout, who, name, value, before.end().join(" ").trim());
    },
    lines = (who: string, sets: Map<string, Num>) => [...sets].map(([name, v]) => one(who, name, v));
  return [...lines("i", mine), ...lines("child", child)];
}
/** `who`: i is the mother. `before`: what has to be worked out for each number of a row. */
function store(layout: Layout, who: string, name: string, value: string, before = ""): string {
  if (name === "energy") return `  ${who === "i" ? "pt" : "c"}.energy = ${value};`;
  const part = layout.parts.get(name) as Gene | Carried,
    row = part.n > 1,
    e = row ? " + e" : "",
    all = (line: string) => (row ? `for (var e = 0u; e < ${part.n}u; e++) { ${before ? `${before} ` : ""}${line} }` : line);
  if (part instanceof Carried) return `  ${all(`state[${layout.own(part, who)}${e}] = ${value};`)}`;
  return `  ${all(`${setGene(part)}(born, ${layout.genes.get(part)}u${e}, ${value});`)}`;
}
const setGene = (gene: Gene) => (gene.kind === "bits" ? "set_bits" : "set_gene");

/** Genes that are copied, now and then with a mistake. At times two substances trade places in everything that has a number for each of them: in rows of genes, and in nets, where their senses and what is said about them go along. */
class Copying {
  /** The lines that have to be there first: who trades places. */
  begin: string;
  private swap: number;
  private among: number;
  private size: string;
  private nets: Map<Net, Num>;
  /** If some genes come from another cell: how the parts are counted that are dealt out, all together. */
  private from_: { units: Map<Gene | Net, number>; places: Places["nets"] } | null = null;
  constructor(world: WorldRule, layout: Layout, pass: Alone, shared: Shared, genes: [Gene | Net, number][]) {
    if (world.splits.from) {
      const units = new Map<Gene | Net, number>();
      let many = 0;
      for (const gene of layout.genes.keys()) {
        units.set(gene, many);
        many += gene instanceof Net ? gene.units + layout.nets.get(gene)!.many : gene.n / gene.row;
      }
      this.from_ = { units, places: layout.nets };
    }
    const among = (this.among = amongOf(layout)),
      thinking = new Map(world.lives.rule.nets.map((n) => [n.data[0] as Net, n]));
    this.swap = world.swap > 0 && genes.some(([gene]) => gene instanceof Net || gene.of || gene.rowsOf) ? world.swap : 0;
    this.nets = thinking;
    if (this.swap) {
      shared.declare(texts.otherPlace);
      for (const [net, { args, data }] of thinking) {
        const { wide, each, outputs } = layout.nets.get(net)!,
          rows = args.slice(1),
          senses = (data[1] as [number, boolean][])
            .map(([at, paired]): [number, number, number] => [at, paired ? 2 : 1, rows.splice(0, paired ? 2 : 1)[0].shape])
            .filter(([, , many]) => many === among)
            .map(([at, step]): [number, number] => [at, step]),
          out = net.units * wide,
          says = outputs.filter(({ many }) => many === among).map(({ first }) => out + first * each);
        shared.declare(texts.movedInNet({ name: net.name, among, out, wide, each, senses, says }));
      }
    }
    for (const [gene] of genes)
      if (gene instanceof Net) {
        const { from, out, wide, each, many } = layout.nets.get(gene)!;
        shared.declare(texts.inTiles);
        shared.declare(texts.inNet({ name: gene.name, units: gene.units, wide, many, each, out: out - from }));
      }
    pass.run([world.size]);
    this.size = pass.value(world.size);
    this.begin = this.swap ? texts.trades(among) : "";
  }
  /** Which gene of its mother becomes the gene e of these. */
  from(gene: Gene | Net): string {
    if (!this.swap) return "e";
    const moved = (what: string) => texts.traded(lit(this.swap), `${what}(e, a_, b_)`);
    if (gene instanceof Net) return moved(`moved_${gene.name}`);
    if (gene.n === gene.row && gene.of && gene.n === this.among) return moved("other_place");
    // In a table its columns trade places, or its rows
    const [rows, columns] = [gene.rowsOf && gene.n / gene.row === this.among, gene.of && gene.row === this.among],
      other = (is: boolean, x: string) => (is ? `other_place(${x}, a_, b_)` : `(${x})`);
    if (rows || columns)
      return texts.traded(
        lit(this.swap),
        `${other(rows, `e / ${gene.row}u`)} * ${gene.row}u + ${other(columns, `e % ${gene.row}u`)}`,
      );
    const net = [...this.nets.keys()].find((net) => net.held === gene);
    return net ? moved(`moved_sense_${net.name}`) : "e";
  }
  /** In whose genes the gene e of these is looked up: in her mother's, or in those of another cell (`parent` in texts.ts). What is dealt out are whole genes; of a table each row by itself, and of a net each unit with all that it hears, and each number that it says. */
  parent(gene: Gene | Net): string {
    if (!this.from_) return "genome";
    const { units, places } = this.from_,
      first = units.get(gene)!;
    let part = `${first}u`;
    if (gene instanceof Net) {
      const { wide, each } = places.get(gene)!,
        own = gene.units * wide;
      part += ` + select(${gene.units}u + (e - ${own}u) / ${each}u, e / ${wide}u, e < ${own}u)`;
    } else if (gene.n > gene.row) part += ` + e / ${gene.row}u`;
    return `parent(genome, other_, share_, ${part})`;
  }
  /** What becomes of a gene v. `k`: which one of all it is, because each has chance of its own. */
  becomes(gene: Gene | Net, k: number): string {
    if (gene instanceof Net) return `select(v, ${this.changed(k)}, ${this.changes(k)})`;
    return mistake(gene, gene.size === null ? this.size : lit(gene.size), this.roll(k));
  }
  roll(k: number) {
    return (j: number) => `chance(${700 + 5 * k + j}u + 1024u * e)`;
  }
  /** Whether a connection of a net changes, and how. */
  changes(k: number): string {
    return `${this.roll(k)(0)} < p.rate`;
  }
  changed(k: number): string {
    return `clamp(v + (${this.roll(k)(1)} + ${this.roll(k)(2)} - 1.0) * ${this.size}, -8.0, 8.0)`;
  }
}
const isBits = (gene: Gene | Net) => gene instanceof Gene && gene.kind === "bits";
/** How many genes these are, and how many places they take. (In a net some places are empty.) */
function longOf(layout: Layout, gene: Gene | Net): { many: number; places: number } {
  if (gene instanceof Gene) return { many: gene.n, places: gene.n };
  const { from, end, wide, each, many } = layout.nets.get(gene)!;
  return { many: gene.units * wide + many * each, places: end - from };
}
/** Where the gene e of these lies, counted from the first one. */
const placed = (gene: Gene | Net, e: string) => (gene instanceof Net ? `placed_${gene.name}(${e})` : e);
/** The genes about which `split` says nothing. All have been copied already as the mother has them. */
function copies(world: WorldRule, layout: Layout, pass: Alone, shared: Shared, genes: [Gene | Net, number][]): string {
  const copying = new Copying(world, layout, pass, shared, genes),
    { from } = world.splits,
    lines = genes.map(([gene, at], k) => {
      const [read, set] = isBits(gene) ? ["any_bits", "set_bits"] : ["any_gene", "set_gene"];
      const { many } = longOf(layout, gene),
        [source, to] = [placed(gene, copying.from(gene)), placed(gene, "e")];
      // Of many connections only few change, and only those have to be written
      if (gene instanceof Net && !copying.begin && !from)
        return `    for (var e = 0u; e < ${many}u; e++) { if (${copying.changes(k)}) { let to = ${at}u + ${to}; let v = any_gene(genome, to); set_gene(born, to, ${copying.changed(k)}); } }`;
      return `    for (var e = 0u; e < ${many}u; e++) { let v = ${read}(${copying.parent(gene)}, ${at}u + ${source}); ${set}(born, ${at}u + ${to}, ${copying.becomes(gene, k)}); }`;
    }),
    // Without mistakes only that is new to her which comes from somebody else
    plain = genes.map(([gene, at]) => {
      const to = `${at}u + ${placed(gene, "e")}`;
      return `    for (var e = 0u; e < ${longOf(layout, gene).many}u; e++) { set_bits(born, ${to}, any_bits(${copying.parent(gene)}, ${to})); }`;
    });
  return [
    ...["  if (p.rate >= 0.0) {", ...(copying.begin ? [copying.begin] : []), ...lines, "  }"],
    ...(from ? ["  else {", ...plain, "  }"] : []),
  ].join("\n");
}
/** births.wgsl, if cells stay where they are: how their genes are copied, whichever gene h it is. It is a file of its own, because whoever wants to work out genes again needs nothing else of a world (births.ts). What `split` has set stays. */
function birthsFile(world: WorldRule, layout: Layout, heads: Heads): string {
  const shared = new Shared(),
    pass = new Alone(layout, shared, { clock: "when" }),
    born = divided(world),
    genes = unsaid(layout, born),
    set = new Map<Gene | Net, Num>(setByGenes(layout, born)),
    { words, still, singles } = layout;
  if (dependsOn([world.size], ELSEWHERE.concat("luck")))
    throw new Error("If a cell inherits so much, `mutation ... by` may only depend on what it inherits.");
  const copying = new Copying(world, layout, pass, shared, genes),
    asBits = (gene: Gene | Net, x: string) => (isBits(gene) ? `${x} & 0xffffu` : `pack2x16float(vec2f(${x}, 0.0)) & 0xffffu`);
  if (born.from) {
    const k = singles!.other;
    pass.say(
      `let mother_ = atomicLoad(&list[entry]) + 1u; let other_ = told(mother_, ${k}u); let share_ = bitcast<f32>(told(mother_, ${k + 1}u));`,
    );
  }
  pass.run([...set.values()]);
  const lines = [...layout.genes]
    .sort((a, b) => a[1] - b[1])
    .map(([gene, at]) => {
      const k = genes.findIndex(([g]) => g === gene),
        read = isBits(gene) ? "any_bits" : "any_gene",
        value = set.get(gene);
      let line = "b = any_bits(born, h);";
      if (value) {
        const inside = new Lines(pass);
        inside.begin();
        const x = pass.one(value);
        line = `let e = h - ${at}u; ${inside.end().join(" ")} b = ${asBits(gene, x)};`;
      } else if (k >= 0) {
        const now = (genome: string) =>
            `let v = ${read}(${genome}, ${at}u + ${placed(gene, copying.from(gene))}); b = ${asBits(gene, copying.becomes(gene, k))};`,
          each = (line: string) =>
            gene instanceof Net
              ? `let e = counted_${gene.name}(h - ${at}u); if (e != 0xffffffffu) { ${line} }`
              : `let e = h - ${at}u; ${line}`;
        line = born.from
          ? each(`let from_ = ${copying.parent(gene)}; b = any_bits(from_, h); if (p.rate >= 0.0) { ${now("from_")} }`)
          : `if (p.rate >= 0.0) { ${each(now("genome"))} }`;
      }
      return `      ${at ? "else " : ""}if (h < ${at + longOf(layout, gene).places}u) { ${line} }`;
    });
  const copy = texts.copy({ words, still: still!, lines: `${pass.text}\n${copying.begin}`, gene: lines.join("\n") });
  const singles_ = born.from ? singlesOf(layout) : "";
  return heads.whole("f32", true) + shared.text + texts.readAlone({ words, still: true, looks: "" }) + singles_ + copy;
}
/** What becomes of a gene v when it is copied. `by`: by how much it changes, `roll`: luck, another one for each j. */
function mistake(gene: Gene, by: string, roll: (j: number) => string): string {
  const { kind, low, high, jump, rate } = gene,
    limits = `${lit(low)}, ${lit(high)}`,
    happens = `${roll(0)} < ${howOften(gene)}`;
  if (kind === "number") return `select(v, clamp(v + (${roll(1)} + ${roll(2)} - 1.0) * ${by}, ${limits}), ${happens})`;
  if (kind === "count") return `select(v, clamp(v + select(-1.0, 1.0, ${roll(1)} < 0.5), ${limits}), ${happens})`;
  if (kind === "bits") return `select(v, v ^ (1u << u32(16.0 * ${roll(1)})), ${happens})`;
  const drifts = `turn(v + (${roll(1)} - 0.5) * 0.02 + select(0.0, ${roll(3)}, ${roll(2)} < ${lit(jump ?? 0.002)}))`;
  return `select(v, ${drifts}, ${rate === null ? "p.rate > 0.0" : happens})`;
}
/** How often a gene changes when it is copied: like the others, or as it says itself. Whole numbers do so more often: they only go one step at a time. */
const howOften = ({ kind, rate }: Gene) => (rate !== null ? lit(rate) : kind === "count" ? "p.rate * 4.0" : "p.rate");
/** How many substances can trade places. */
const amongOf = (layout: Layout) => Math.max(...[...layout.waters.keys()].map((water) => water.n));

// ---------- order.wgsl and view.wgsl, and what all files begin with

/** Cells are counted, and sorted unless they stay where they are. */
function orderFile(layout: Layout, heads: Heads): string {
  const { side, cells, room, state, words, still, singles, listed: moved } = layout,
    ties = (singles?.ties ?? []).flatMap((tie) => Array.from({ length: tie.n }, (_, k) => layout.carried.get(tie)! + k)),
    sorting = still ? "" : texts.sorting({ side, blocks: blocksOf(layout), state, words, ties, moved });
  return heads.start + texts.counting({ cells, room, row: ROW, still }) + sorting;
}
/** Where in `list` the sums lie that are needed for sorting: behind the numbers for each cell or square. */
const blocksOf = ({ cells, squares }: Layout) => ROW + Math.max(cells, squares);

/** view.wgsl: the colours of all cells, and those of places, one point for each square. No law depends on them: they are worked out when somebody looks. */
function viewFile(layout: Layout, { cells, places }: WorldRule["view"], heads: Heads): string {
  const shared = new Shared(),
    { words, soup } = layout,
    passes: string[] = [];
  const worked = (from: string, colours: Num[]) => {
    const pass = new Alone(layout, shared, { from });
    pass.run(colours);
    return { lines: pass.text, colours: colours.map((c) => pass.value(c)) };
  };
  if (layout.alive) {
    const { lines, colours } = worked("pt.place", cells);
    passes.push(texts.tint({ lines, colour: texts.colour(colours[0], colours[1], colours[2]) }));
  }
  if (places) {
    const {
      lines,
      colours: [red, green, blue],
    } = worked("here", places);
    passes.push(texts.paint({ lines, red, green, blue }));
  }
  const text = passes.join("\n"),
    looks = looksOf(layout),
    read = texts.readAlone({ words, still: !!layout.still, looks }),
    soups = soup ? texts.soup(soupNumbers(soup)) + strangersOf(shared, soup) : "";
  return heads.whole("f32", true) + shared.lines + soups + read + text;
}

/** `start`: the first lines of all files. `whole`: these and what most passes need. `float`: of what water is an array, `genes`: whether the genes are needed. */
function headsOf(layout: Layout): Heads {
  const { side, cells, soup } = layout,
    fields = [...tablesOf(layout)].map(([name, values]) => `, ${name}: array<vec4f, ${values.length / 4}>`);
  const start = texts.start(fields.join(""));
  const whole = (float: string, genes: boolean) =>
    start + texts.common({ float, genes: genes ? texts.geneBuffer(soup ? 8 : 7) : "", side, cells, reach: REACH });
  return { start, whole };
}

// ---------- what run.ts and state.ts have to know

function aboutOf(world: WorldRule, layout: Layout, law: boolean): Omit<About, "dish" | "work"> {
  const { side, cells, room, words, state, soup, waters } = layout,
    sizes = sizesOf(layout),
    largest = Math.max(...Object.values(sizes));
  return {
    needs: { maxStorageBuffersPerShaderStage: soup ? 8 : 7, maxStorageBufferBindingSize: largest, maxBufferSize: largest },
    memory: memoryOf(layout),
    side,
    cells,
    room,
    most: mostOf(room),
    fits: cells - (layout.still ? texts.SPARE : 0),
    ...(layout.still ? { still: layout.still } : {}),
    births: !!layout.still && !world.splits.from && followsFromGenes(layout, world.splits),
    words,
    state,
    rounds: spreadRounds(layout),
    sizes,
    buffers: [...BUFFERS, ...(soup ? ["soup"] : []), "genes"],
    passes: passesOf(world, layout, law),
    asks: layout.rounds.length,
    row: ROW,
    fours: [...waters.keys()].every((water) => water.n === 1),
    ground: !!world.view.places,
    radius: 0.62,
    settings: settingsOf(world.rate, tablesOf(layout)),
    floats: layout.floats,
    ...(soup ? { soup: { places: soup.places, each: soupNumbers(soup).each } } : {}),
    ...(layout.said.size || !layout.alive ? { empty: 4 * layout.heard } : {}),
  };
}
/** How many cells there can be at most: when many divide at once near the limit, luck decides, and a few more than there is room for can come about. */
const mostOf = (room: number) => room + Math.ceil(6 * Math.sqrt(room));
/** How many bytes all of it takes. If cells are sorted, they go from one room into another, so there are two. */
const memoryOf = (layout: Layout): number =>
  Object.values(sizesOf(layout)).reduce(
    (sum, size) => sum + size,
    layout.still ? 0 : (32 + 4 * Math.max(layout.state, 1) + 4 * layout.words) * layout.cells,
  );
/** How many bytes each buffer has. */
function sizesOf(layout: Layout): Record<string, number> {
  const { cells, state, words, squares, floats, soup, singles, alive } = layout,
    /** No buffer can have nothing in it, also if there is nothing that would belong there. */
    some = (size: number) => size || 64;
  return {
    cells: some(32 * cells),
    state: some(4 * Math.max(state, 1) * cells),
    water: some(4 * floats),
    next: some(4 * floats),
    given: some(4 * (layout.heard + layout.saying * squares)),
    list: some(alive ? 4 * (layout.known + (singles ? singles.each * cells : 0)) : 0),
    ...(soup ? { soup: 4 * squares * soupNumbers(soup).each } : {}),
    genes: some(4 * words * cells),
  };
}
const BUFFERS = ["settings", "cells", "state", "water", "next", "given", "list"];
/** How often the waters spread in a step. */
function spreadRounds({ waters }: Layout): number {
  const rounds = new Set([...waters.keys()].map((water) => water.rounds));
  if (rounds.size > 1) throw new Error("All waters have to spread in the same number of rounds, for now.");
  return [...rounds][0] ?? 0;
}
/** In which file each pass is. */
function passesOf(world: WorldRule, layout: Layout, law: boolean): Record<string, string> {
  const { alive, still, waters } = layout;
  const files: Record<string, string[]> = {
    ...(law ? { law: [...Array.from({ length: roundsOf(layout) }, (_, k) => shareName(k)), "change"] } : {}),
    water: waters.size ? [...(law ? [] : ["change"]), "spread", ...(layout.soup ? ["stir"] : [])] : [],
    cells: alive ? [...layout.rounds.map((_, k) => askName(k)), "live", "split"] : [],
    ...(still ? { births: ["copy"] } : {}),
    order: alive
      ? [
          ...["plan", "close", ...(still ? [] : ["count", "sums", "total", "places", "shift", "sorted"])],
          ...(layout.singles?.ties.length && !still ? ["follow"] : []),
        ]
      : [],
    view: [...(alive ? ["tint"] : []), ...(world.view.places ? ["paint"] : [])],
  };
  return Object.fromEntries(Object.entries(files).flatMap(([file, passes]) => passes.map((pass) => [pass, file])));
}
/** The numbers that all passes can read, as words of 32 bits: the time, the seed, how often genes change, a 0 (see exact.ts), and the tables. */
function settingsOf(rate: number, tables: Map<string, number[]>): number[] {
  const values = [...tables.values()].flat(),
    words = new Uint32Array(4 + values.length),
    floats = new Float32Array(words.buffer);
  floats[2] = rate;
  floats.set(values, 4);
  return [...words];
}

// ---------- all together

/** Writes the programs of a world.
 *  Gives back { files: { water, cells, ... }, about, places }: the text of each program, what run.ts has to know about them, and where everything lies in memory, for state.ts.
 */
export function write(world: WorldRule): { files: Record<string, string>; about: About; places: Places } {
  long = 0;
  const layout = new Layout(world, world.lives.rule),
    lived = { ...world.lives, rule: withTaken(world.lives.rule) };
  check(world, layout, lived.rule);
  const law = lawOf(world, layout);
  layout.placeWays([
    [...allOf(world.lives.rule, lookedAtLater(world)), ...world.view.cells, ...(world.view.places ?? []), world.size],
    [...(law?.values() ?? []), ...[...layout.said.values()].map(({ v }) => v)],
  ]);
  const heads = headsOf(layout),
    files: Record<string, string> = {};
  if (layout.waters.size) files.water = waterFile(layout, !!law, heads);
  if (law) files.law = lawFile(layout, law, heads);
  if (layout.alive) files.cells = cellsFile(world, layout, lived, heads);
  if (layout.still) files.births = birthsFile(world, layout, heads);
  if (layout.alive) files.order = orderFile(layout, heads);
  const { side } = world,
    { dish = side } = world,
    whole = (text: string) => (dish < side ? inDishes(text, dish) : text);
  for (const [name, text] of Object.entries(files)) files[name] = strict(whole(text));
  files.view = whole(viewFile(layout, world.view, heads)); // how it looks may differ a little from card to card
  const { waters, genes, carried, nets } = layout,
    work = workOf(files, layout);
  if (work > WORK) throw new TooMuch(`${WORK} statements are the most for one step, and this could take ${work}.`);
  if (Math.max(...statementsOf(files.view).values()) > LOOKED)
    throw new TooMuch(`${LOOKED} statements are the most for a point of a picture.`);
  return { files, about: { ...aboutOf(world, layout, !!law), dish, work }, places: { waters, genes, carried, nets } };
}
/** So many statements a card may have to go through in one step, if there are as many cells as there can be; and so many for one cell or one point when somebody looks. A card for games does some hundred billions in a second, that of a phone much less. (The worlds that there are need 90 billions at most on 512 x 512 squares, and 1,800 for a point.) With more the card would hear nobody for seconds, neither this page nor any other program. */
const WORK = 500e9,
  LOOKED = 50_000;
/** What laws make a card do in one step: all passes over cells, the copies of their genes if every fifth of them divides (256 lanes for each), and the pass in which laws say what becomes of the places. (What spreads and stirs is the same for all laws, and never much) */
function workOf(files: Record<string, string>, { room, squares }: Layout): number {
  const sum = (file: string | undefined, name: RegExp) =>
    file === undefined ? 0 : [...statementsOf(file)].reduce((all, [pass, many]) => (name.test(pass) ? all + many : all), 0);
  return (
    (sum(files.cells, /./) + (256 / 5) * sum(files.births, /./)) * mostOf(room) +
    (sum(files.water, /^change$/) + sum(files.law, /./)) * squares
  );
}
/** How many statements each pass of a program goes through at most, by its name: every loop as often as it can go around, of what stands behind `if` and `else` only the longest, and whatever is called with all that it does itself. */
function statementsOf(program: string): Map<string, number> {
  const known = new Map<string, number>(),
    bodies = new Map<string, string>(),
    names = [...program.matchAll(/^((?:@\w+(?:\([^)]*\))? )*)fn (\w+)\(/gm)];
  names.forEach(([, , name], k) => bodies.set(name, program.slice(names[k].index + names[k][0].length, names[k + 1]?.index)));
  const of = (name: string): number => {
    const old = known.get(name);
    if (old !== undefined) return old;
    known.set(name, 0); // (nothing calls itself)
    /** Blocks that lie within one another. all: what is in one of them, times: how often it is gone through, last: the block that has ended last in it, otherwise: whether the next one is an alternative to that. */
    const blocks = [{ all: 0, times: 1, last: 0, otherwise: false }];
    let times = 1;
    for (const [part, ends, by, called] of bodies
      .get(name)!
      .matchAll(
        /for \([^;]*;[^;<]*(?:<=? *\(?(\d+)u)?[^;]*;(?:[^;{)]*\+= *(\d+)u)?|\b(?!for\b|if\b)([A-Za-z_]\w*)(?=\()|\b(?:if|else)\b|[{};]/g,
      )) {
      const now = blocks.at(-1)!;
      if (part.startsWith("for ")) times = Math.ceil(Number(ends ?? 32) / Number(by ?? 1));
      else if (part === "{") {
        blocks.push({ all: 0, times, last: 0, otherwise: false });
        times = 1;
      } else if (part === "}" && blocks.length > 1) {
        const its = blocks.pop()!,
          around = blocks.at(-1)!,
          many = its.all * its.times;
        around.all += around.otherwise ? Math.max(many - around.last, 0) : many;
        around.last = around.otherwise ? Math.max(many, around.last) : many;
        around.otherwise = false;
      } else if (part === ";" || part === "if") now.all++;
      else if (part === "else") now.otherwise = true;
      else if (called !== undefined && bodies.has(called)) now.all += of(called);
    }
    const all = blocks[0].all;
    known.set(name, all);
    return all;
  };
  return new Map(names.flatMap(([, marks, name]) => (marks.includes("@") ? [[name, of(name)]] : [])));
}
