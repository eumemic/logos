// Arrows. All arrows of a step happen together at its end: their amounts are worked out from what there was at its beginning. Nobody gets more than there is. If several cells want something from the
// same square, it is as if they came one after the other: each takes its part of what is left, and in the end all get the same for the same wish. What a cell has itself, and what it gets in this step, is paid out in the order in which the arrows are written.
import {
  add,
  bySquare,
  calc,
  DEEPEST,
  div,
  each,
  isBySquare,
  isThere,
  listed,
  max,
  min,
  mul,
  need,
  node,
  num,
  seen,
  shifted,
  spotAt,
  sub,
  sum,
  told,
  TooDeep,
  where,
  whole,
  XY,
} from "./graph.ts";
import type { Num, Rule, Soup, Squares, Water } from "./graph.ts";
import { fixed } from "./facts.ts";
import type { At } from "./parse.ts";
import { ALIKE, apart, bounds, highest, picked, rebuilt, TRIED, WORDS } from "./pairs.ts";
import type { Pair } from "./pairs.ts";

/** An amount that has been declared: lies at places (water), is a soup, or belongs to a cell. */
export interface Amount {
  name: string;
  /** How many numbers it is, for a row, and what its places are called, if they have names. */
  n: number;
  names?: string[];
  /** How much one of it is worth. In a soup that depends on the word. */
  worth: Num | ((word: Num) => Num);
  kept?: boolean;
  water?: Water;
  soup?: Soup;
}
/** One side of an arrow. */
export interface Side {
  /** own: what the cell has, or in the law of a place what lies there. other: what all others on a square have. known: what a single other cell has (`who`). */
  kind: "own" | "water" | "soup" | "other" | "known" | "child" | "nothing";
  at: At;
  /** How much of it for each unit that the arrow moves; null on the right side: what is left over. */
  share: Num | null;
  entry?: Amount;
  /** One of a row, or (`by`) the next one: 1, the one before: -1. */
  pick?: { k?: Num; by?: number } | null;
  /** How far away. In the law of places only on the right side, and always the same few squares. */
  off?: XY | null;
  /** Which word of a soup. */
  word?: Num | null;
  /** Which other cell. */
  who?: Num;
  /** If it has an angle: how much of it goes to each of the three numbers (Water, `turns`). */
  turn?: Num | null;
}
export interface Arrow {
  at: At;
  muchAt?: At;
  label: string | null;
  from: Side[];
  to: Side[];
  /** How much; null: everything. */
  much: Num | null;
  /** It stands for one arrow to each of these squares: mass -> mass(there) at 10% * mass, there within 1.5. */
  squares?: Squares;
  /** When it happens; null: always. */
  guard: Num | null;
  /** In which cases of which `if` it stands (laws.ts). */
  cases?: readonly (readonly [of: object, which: number])[];
  inside: "cell" | "place" | "top";
  // What settle finds out about it. amount: how much it wants to move, to all squares together; wants: to each of them
  amount?: Num | null;
  wants?: Num[] | null;
  got?: Map<Side, Num>;
  outside?: number;
}
type Fail = (text: string, at?: At, hint?: string) => never;
type Amounts = Map<Amount, Num>;

const MOST = 48, // so many products of something of mine and something of theirs an amount can be made of
  ZERO = num(0),
  ONE = num(1),
  HERE = [ZERO, ZERO],
  OWN = new XY(ZERO, ZERO),
  positive = (w: Num): Num => (bounds(w)[0] >= 0 ? w : max(w, 0)),
  one = (v: Num): Num => (v.shape > 1 ? sum(v) : v),
  only =
    (k: Num, v: Num) =>
    (row: number): Num =>
      where(calc("==", each(row), k), one(v), 0);
const constant = (v: Num) => (v.constant ? Number(v.data) : null);
/** One number of a row, or the row itself. */
const element = (v: Num, pick?: Side["pick"]): Num =>
  !pick?.k
    ? v
    : pick.k.constant
      ? node("pick", [v], 1, v.kind, Number(pick.k.data))
      : sum(where(calc("==", each(v.shape), pick.k), v, 0));
const place = (off?: XY | null): Num[] => (off ? [off.x, off.y] : HERE);
/** Whether this goes to the square whose turn it is: mass(there). */
export const goesThere = ({ off }: Side): boolean => !!off && (isBySquare(off.x) || isBySquare(off.y));
/** v for each of these squares, with the way there in its place. Luck that has a way is another one for each. */
const onEach = ({ x, y }: Squares, v: Num): Num[] =>
  x.map((_, k) =>
    rebuilt(v, (n) => {
      if (n.op === "way") return num(n.data[0][n.data[1]][k]);
      if (n.op === "luck" && n.args.length) return node("luck", [], n.shape, "f", n.data + 131072 * (x[k] + 8 + 17 * (y[k] + 8)));
      return n.op === "squares" ? n : null; // (that is a sum of its own)
    }),
  );
/** All of them added up, two by two, so that little builds on one another. */
const together = (all: Num[]): Num =>
  all.length < 2 ? (all[0] ?? ZERO) : add(together(all.slice(0, all.length >> 1)), together(all.slice(all.length >> 1)));
/** What goes to each of the squares around, if so much (e) flows in all: each gets the same part of what it wants. */
function eachOf({ wants, squares, amount, guard }: Arrow, e: Num): Num[] {
  if (!wants) return squares!.x.map(() => div(e, squares!.x.length)); // all want everything
  const part = e === amount ? ONE : where(calc("==", e, amount!), 1, div(e, max(amount!, 1e-12)));
  return wants.map((w) => (constant(w) === 0 ? ZERO : mul(w, guard ? where(guard, part, 0) : part)));
}
/** Is the square so far away the cell's own? null: surely, false: surely not, otherwise a Num that is true or false. */
export function itself(off?: XY | null): Num | false | null {
  if (!off) return null;
  const [x, y] = [off.x, off.y].map((v) => (v.constant ? Number(v.data) : NaN));
  if (x === 0 && y === 0) return null;
  if (Number.isInteger(x) && Number.isInteger(y)) return false;
  // For whole ways that is known, too, for each square of a sum
  const all = [off.x, off.y].map(bySquare);
  if (all.every((v) => v?.every((x) => Number.isInteger(x)))) return calc("&", calc("==", off.x, 0), calc("==", off.y, 0));
  return node("same", [off.x, off.y], 1, "b");
}
/** A number as it is rounded in sums over a square. Whoever takes and whoever loses have to count with the same one, or energy would come out of nothing. */
const grain = (v: Num): Num => mul(calc("floor", add(mul(v, 65536), 0.5)), 1 / 65536);
const upwards = (v: Num): Num => mul(calc("floor", mul(v, -65536)), -1 / 65536);
/** My own part of a sum over a square, if that is my square. */
export const myPart = (v: Num, off?: XY | null): Num => {
  const s = itself(off);
  return s === false ? ZERO : s ? where(s, grain(v), 0) : grain(v);
};

/** What comes only from the numbers that go into it, whoever works it out. */
const CALCULATED = [
    ...ALIKE.filter((op) => op !== "theirs"),
    "pick",
    "choose",
    "sum",
    "most",
    "which",
    "shift",
    "seen",
    "around",
  ],
  FOR_ALL = ["const", "table", "index", "tick", "rate"];
/** What the cell that I meet works out with the same formula: what is mine in it is its own there, and what it knows of me is mine. Two who meet know the same of each other, so nobody has to ask what the other one wants. Only what depends on who works it out as well (what lies around, a net, chance) each puts down itself. */
function inTurn(v: Num, met: Num): Num {
  const known = new Map<Num, boolean>(),
    isOfBoth = (n: Num): boolean => {
      if (!known.has(n)) known.set(n, n === met || n.args.some(isOfBoth));
      return known.get(n)!;
    };
  return where(
    isThere(met),
    rebuilt(v, (n) => {
      if (n === met) return node("me", [], 1, "c");
      if (n.op === "seen" && n.args[0] === met) return n.data;
      return FOR_ALL.includes(n.op) || (isOfBoth(n) && CALCULATED.includes(n.op)) ? null : seen(met, n);
    }),
    0,
  );
}
/** Something that a place works out, as the place so far away works it out for itself. Its luck nobody else knows, nor what words lie there, so of that it has to tell. */
function seenFrom(v: Num, off: Num[], side: number): Num {
  if (need([v]).some((n) => ["luck", "much", "strange"].includes(n.op))) return told(new XY(off[0], off[1]), v);
  return rebuilt(v, (n) => {
    const there = (args: Num[]) => (args.length ? args : HERE).map((a, k) => add(a, off[k]));
    if (["here", "square", "look", "told"].includes(n.op)) return node(n.op, there(n.args), n.shape, n.kind, n.data);
    return n.op === "spot" ? spotAt(n, off[n.data === "x" ? 0 : 1], side) : null;
  });
}

/** Which part of what is there a wish is. Most wishes are written as such a part (10% * grass), then nothing has to be divided. */
function part(wish: Num, have: Num): Num {
  const done = new Map<Num, Num | null>(),
    of = (v: Num): Num | null => {
      if (!done.has(v)) done.set(v, find(v));
      return done.get(v)!;
    };
  const find = (v: Num): Num | null => {
    if (v === have) return ONE;
    if (v.constant && Number(v.data) === 0) return ZERO;
    const [a, b, c] = v.args;
    if (v.op === "*") {
      const x = of(a);
      if (x) return mul(x, b);
      const y = of(b);
      return y && mul(a, y);
    }
    if (v.op === "/") {
      const x = of(a);
      return x && div(x, b);
    }
    if (v.op === "+" || v.op === "min" || v.op === "max") {
      const x = of(a),
        y = of(b);
      return x && y && calc(v.op, x, y);
    }
    if (v.op === "where") {
      const x = of(b),
        y = of(c);
      return x && y && where(a, x, y);
    }
    return null;
  };
  return of(wish) ?? div(wish, max(have, 1e-9));
}
/** Lets all arrows happen. rule: where takes, gifts, totals ... are written down, start: what there is, charge: hears how much work it is. Gives back what there is afterwards, what a daughter gets, and how much really flowed for each label. */
export function settle(
  arrows: Arrow[],
  {
    rule,
    start,
    side = 0,
    fail,
    charge,
  }: { rule: Rule; start: Amounts; side?: number; fail: Fail; charge: (many: number, at: At) => void }, // `side`: how large the world is, for what places give to others
): { after: Amounts; child: Amounts; flows: Map<string, Num> } {
  const after: Amounts = new Map(start),
    child: Amounts = new Map(),
    flows = new Map<string, Num>(),
    events = new Map<Arrow, Num>(),
    wishes = new Map<string, { entry: Amount; off?: XY | null; all: { a: Arrow; f: Side; v: Num }[] }>(),
    arrivals: { a: Arrow; gifts: [to: Side, much: Num][] }[] = []; // in the law of places: what goes to other squares, and so comes from others
  for (const a of arrows) {
    if (a.squares) a.wants = a.much && onEach(a.squares, positive(a.much));
    const all = a.wants ? together(a.wants) : a.much;
    a.amount = all && a.guard ? where(a.guard, all, 0) : all;
  }

  // --- 1. what cells take from each other, each place of a row by itself: from all others on a square, or from a single one
  /** What the cells of a square put down together. Whoever needs the same sum once more gets that one. */
  const sums = new Map(rule.totals.map(([v, off], k) => [`${v.id} ${off?.x.id} ${off?.y.id}`, k])),
    total = (v: Num, off?: XY | null) => {
      const key = `${v.id} ${off?.x.id} ${off?.y.id}`;
      if (!sums.has(key)) sums.set(key, rule.totals.push([v, off ?? null]) - 1);
      return (at?: XY | null) => node("total", place(at), 1, "f", sums.get(key));
    },
    hunts = arrows.filter((a) => a.from.some((f) => f.kind === "other" || f.kind === "known")),
    /** Who takes something: with `pairs` from all others, and `lost` is what they all take from me; or `wish` from a single cell. */
    prey = new Map<Amount, { a: Arrow; pairs?: Pair[]; lost?: Num; wish?: Num }[][]>(),
    caught = new Map<Arrow, Num[]>(),
    alone: Map<Num, Num>[] = [],
    /** One place of a row by itself. What has been worked out for one arrow is there for the next one, and everything new counts as work. */
    placed = (row: Num, e: number, at: At): Num => {
      const done = (alone[e] ??= new Map()),
        before = done.size,
        out = picked(row, e, done);
      charge(done.size - before, at);
      return out;
    };
  for (const a of hunts) {
    if (a.from.length > 1) fail("Only one thing can be taken from others in one arrow.", a.at, "Write an arrow for each.");
    const f = a.from[0],
      from = f.entry!,
      k = f.pick?.k,
      all_ = f.who && div(seen(f.who, element(start.get(from)!, f.pick)), f.share!), // without `at`: everything that a single one has
      amount = a.amount ?? (all_ && a.guard ? where(a.guard, all_, 0) : all_);
    if (!amount)
      return fail(
        `How much is taken from the others?`,
        a.at,
        `For example: other.${from.name} -> ${from.name} at 10% * bites * other.${from.name}`,
      );
    if (amount.shape > 1 && (from.n === 1 || k))
      fail(
        "What is taken from others has to be a single number.",
        a.muchAt ?? a.at,
        `This is a row of ${amount.shape}, and only one thing is taken. sum(row) adds a row up.`,
      );
    if (bounds(amount)[0] < 0)
      fail(
        "This amount can be below 0, and then it would flow the other way.",
        a.muchAt ?? a.at,
        `Make sure that no factor can: fit(teeth, other.skin) lies between 0 and 1, sigmoid(taste) too, max(taste, 0) is never below 0.${f.who ? "" : " (A maximum of something that depends on both sides can't be added up.)"}`,
      );
    const wish = mul(k && !k.constant ? where(calc("==", each(from.n), k), amount, 0) : amount, f.share!);
    if (!prey.has(from))
      prey.set(
        from,
        Array.from({ length: from.n }, () => []),
      );
    prey.get(from)!.forEach((hunts, e) => {
      if (k?.constant && Number(k.data) !== e) return;
      if (f.who) {
        // Whoever wants everything gets it to the last crumb: otherwise something would be left when the amount is rounded
        if (from.n > 1) charge(8, a.at);
        const all = seen(f.who, placed(start.get(from)!, e, a.at)),
          some = placed(wish, e, a.at);
        return void hunts.push({ a, wish: where(calc(">=", some, all), upwards(all), grain(some)) });
      }
      const pairs = apart(placed(wish, e, a.at), (why) => fail("This amount can't be worked out.", a.muchAt ?? a.at, why));
      if (pairs.length > MOST)
        fail(
          "This amount depends on too many properties of the others at once.",
          a.muchAt ?? a.at,
          `It takes ${pairs.length} sums over the others, and ${MOST} are the most: one for each value of a mark, and if two are compared at once, one for each pair of values. ${WORDS} (Two marks make one word: 16 * clan + tribe.)`,
        );
      if (from.n > 1) charge(8 * pairs.length, a.at);
      // what all others want: everybody else's sum, without my own part
      const all = pairs.map(([x]) => sub(total(x, f.off)(null), myPart(x, f.off)));
      hunts.push({ a, pairs, lost: pairs.reduce<Num>((s, [, y], r) => add(s, mul(y, all[r])), ZERO) });
    });
  }
  for (const [entry, places] of prey) {
    const have = start.get(entry)!,
      gone = places.map((hunts, e) => {
        const bitten = positive(hunts.reduce<Num>((s, h) => (h.lost ? add(s, h.lost) : s), ZERO)),
          its = picked(have, e),
          // Whoever takes something from a single cell: from the one that it meets, or from one that it remembers
          single = hunts.flatMap(({ a, wish }) => (wish ? [{ a, wish, who: a.from[0].who! }] : [])),
          [mutual, others] = [true, false].map((is) => single.filter(({ who }) => (who.op === "met") === is)),
          wish = mutual.reduce<Num>((s, x) => add(s, x.wish), ZERO),
          asMuch = mutual.length ? inTurn(wish, mutual[0].who) : ZERO, // what the one that I meet wants of me
          wanted = others.length ? node("wanted", [], 1, "f", rule.singles++) : ZERO, // and what those want who remember me
          all = add(add(bitten, asMuch), wanted),
          /** Nobody loses more than it has. Whoever takes something from a single cell works that out for it, from the same numbers. */
          partOf = (has: Num, wanted: Num) => min(1, div(has, max(wanted, 1e-9))),
          part = partOf(its, all);
        for (const { a, pairs } of hunts) {
          if (!pairs) continue;
          const { off } = a.from[0],
            got = pairs.reduce<Num>((s, [x, y]) => {
              const v = mul(y, part);
              return add(s, mul(grain(x), sub(total(v, null)(off), myPart(v, off))));
            }, ZERO);
          if (!caught.has(a)) caught.set(a, []);
          caught.get(a)!.push(div(positive(got), a.from[0].share!));
        }
        for (const { a, wish: mine, who } of single) {
          const of = (v: Num) => (constant(v) === 0 ? ZERO : seen(who, v)),
            ofIt = add(add(of(bitten), who.op === "met" ? wish : of(asMuch)), of(wanted));
          if (who.op !== "met") rule.wants.push([wanted.data, who, mine]);
          if (!caught.has(a)) caught.set(a, []);
          caught.get(a)!.push(div(mul(mine, partOf(of(its), ofIt)), a.from[0].share!));
        }
        return single.length ? min(all, its) : mul(bitten, part);
      }),
      lost = entry.n > 1 ? listed(gone) : gone[0];
    after.set(entry, max(sub(have, lost), 0));
    flows.set(`lost ${entry.name}`, lost);
  }
  for (const [a, got] of caught) events.set(a, got.length === 1 ? got[0] : a.from[0].pick ? sum(listed(got)) : listed(got));

  // --- 2. what cells want from places: one wish for each thing, of all arrows together
  for (const a of arrows) {
    if (events.has(a)) continue;
    const outside = a.from.filter((f) => f.kind === "water" || f.kind === "soup");
    const got_ = (a.got = new Map<Side, Num>());
    let w = a.amount ? positive(a.amount) : null;
    if (!outside.length) continue;
    for (const f of a.from)
      if (f.kind === "own") {
        const have = div(element(start.get(f.entry!)!, f.pick), f.share!);
        w = w === null ? have : min(w, have);
      } // nobody takes more than it can use
    for (const f of outside) {
      if (f.kind === "soup") {
        const word = f.word!,
          { soup } = f.entry!,
          have = node("much", [word, ...place(f.off)], word.shape, "f", soup),
          eager = w === null ? ONE : part(mul(w, f.share!), have),
          chance = a.guard ? where(a.guard, eager, 0) : eager;
        const got = node("scoop", [whole(word), min(chance, 1), ...(f.off ? place(f.off) : [])], 1, "f", soup);
        rule.scoops.push(got);
        got_.set(f, got);
        continue;
      }
      const entry = f.entry!,
        key = `${entry.name} ${f.off ? `${f.off.x.id} ${f.off.y.id}` : ""}`,
        there = element(node("square", place(f.off), entry.n, "f", entry.water), f.pick),
        v =
          w === null
            ? a.guard
              ? where(a.guard, 1, 0)
              : ONE
            : part(entry.n === 1 ? one(mul(w, f.share!)) : mul(w, f.share!), there);
      if (!wishes.has(key)) wishes.set(key, { entry, off: f.off, all: [] });
      wishes.get(key)!.all.push({ a, f, v: entry.n > 1 && f.pick?.k ? only(f.pick.k, v)(entry.n) : v });
    }
  }
  for (const { entry, off, all } of wishes.values()) {
    const wish = all.reduce<Num>((s, x) => add(s, x.v), ZERO),
      chance = min(wish, 1),
      got = node("caught", [chance, ...(off ? place(off) : [])], entry.n, "f", [entry.water, 1, 1]);
    rule.takes.push(got);
    for (const { a, f, v } of all)
      a.got!.set(f, element(all.length === 1 ? got : mul(got, div(v, max(wish, 1e-12))), f.pick?.k ? f.pick : null));
  }

  // --- 3. what really happens, one arrow after the other
  const within = (w: Num | null, there: Num): Num =>
    w === null
      ? there
      : w.shape > 1 && there.shape === 1
        ? mul(w, min(1, div(there, max(sum(w), 1e-12))))
        : bounds(w)[1] <= bounds(there)[0]
          ? w
          : min(w, there); // a row of amounts out of a single thing: all get less if it doesn't suffice
  /** At places all arrows happen together, so there an arrow without `at` takes what was there before and isn't gone yet. What comes in stays, from wherever it comes. A cell gives away everything that it has by then. */
  const old: Amounts = new Map(start),
    came = new Set<Amount>(),
    all = (a: Arrow, f: Side): Num => {
      const has = element(after.get(f.entry!)!, f.pick);
      return a.inside === "place" && a.much === null && came.has(f.entry!)
        ? max(min(element(old.get(f.entry!)!, f.pick), has), 0)
        : has;
    };
  const change = (map: Amounts, side: Side, v: Num, sign: number) => {
    const entry = side.entry!,
      { pick } = side,
      was = map.get(entry) ?? ZERO,
      op = sign > 0 ? add : sub;
    let d = v;
    if (entry.n > 1) d = pick?.k ? only(pick.k, v)(entry.n) : pick?.by ? shifted(v, pick.by) : v;
    else d = one(v);
    map.set(entry, op(was, d));
    if (map === after && sign > 0) came.add(entry);
    else if (map === after) old.set(entry, sub(old.get(entry)!, d));
  };
  // What comes in counts first, in whichever order the arrows are written. If a cell paid before it ate, it could never pay more than it had, and a crumb a step would keep it alive for ever
  const comesIn = (a: Arrow) => a.from.every((f) => f.kind !== "own");
  for (const a of [...arrows.filter(comesIn), ...arrows.filter((a) => !comesIn(a))]) {
    let e = events.get(a) ?? null,
      each: Num[] | null = null; // what goes to each of the squares around
    if (e === null) {
      const own = a.from.filter((f) => f.kind === "own"),
        wish = a.amount ? positive(a.amount) : null,
        got = a.got!,
        sources = [...got].map(([f, x]) => div(x, f.share!));
      if (got.size === 1 && !(wish && wish.shape > 1 && sources[0].shape === 1)) e = sources.shift()!;
      else e = wish; // (what is got is never more than the wish)
      for (const there of sources) e = within(e, there);
      for (const f of own) {
        const there = div(all(a, f), f.share!);
        e = e === null && a.guard ? where(a.guard, there, 0) : within(e, there);
      }
      if (e === null)
        return fail(
          "How much? Here the amount is missing.",
          a.at,
          "An arrow with nothing on its left needs one: -> grass at 0.01",
        );
      // How much goes to all squares around, and to each of them, a place works out only once: for itself, and for those who get it
      let wanted = wish && one(wish);
      if (a.squares) {
        each = eachOf(a, e);
        if (a.inside === "place") [e, wanted] = [told(OWN, e), wanted && told(OWN, wanted)];
      }
      for (const f of own) {
        const entry = f.entry!,
          have = after.get(entry)!,
          alone = own.length === 1 && !got.size && wish !== null && wish.shape > 1;
        change(after, f, mul(e, f.share!), -1);
        // A row paid out of a single amount: if it wants all there is, exactly 0 has to be left, or `energy = 0` would never be true
        if (e.shape > 1 && entry.n === 1) after.set(entry, max(alone ? sub(have, mul(wanted!, f.share!)) : after.get(entry)!, 0));
      }
      if (got.size && a.from.length + (got.size === 1 ? sources.length + own.length : 0) > 1)
        for (const [f, x] of got) {
          const used = mul(e, f.share!);
          give(f, sub(x, x.shape === 1 ? one(used) : used), a);
        } // what lacks its other half goes back
    }
    if (a.label) flows.set(a.label, e);
    const moved = e;
    portions(a, fail).forEach((v, k) => {
      const t = a.to[k];
      if (t.kind === "nothing") return;
      if (!each || !goesThere(t)) return give(t, mul(moved, v), a);
      const on = (n?: Num | null) => n && onEach(a.squares!, n),
        [x, y, places, turns] = [on(t.off!.x)!, on(t.off!.y)!, on(t.pick?.k), on(t.turn)];
      const gifts = each.map((much, s): [Side, Num] => [
        { ...t, off: new XY(x[s], y[s]), pick: places ? { k: places[s] } : t.pick, turn: turns ? turns[s] : t.turn },
        mul(much, v),
      ]);
      if (t.kind === "own") arrivals.push({ a, gifts });
      else for (const [to, much] of gifts) give(to, much, a);
    });
  }
  for (const { a, gifts } of arrivals) {
    const [t] = gifts[0],
      k = t.pick?.k,
      // Which number of a row gets it depends on who gives it, unless that is always the same
      theirs = !!k && (!k.constant || gifts.some(([{ pick }]) => pick!.k !== k)),
      come = gifts.map(([{ off, pick, turn }, much]) => {
        const back = place(off).map((x) => num(-Number(x.data))),
          v = turn && a.squares ? mul(one(much), turn) : much,
          its = theirs ? only(pick!.k!, v)(t.entry!.n) : v;
        return a.squares ? told(new XY(back[0], back[1]), its) : seenFrom(its, back, side);
      });
    change(after, theirs ? { ...t, pick: null } : t, together(come), 1);
  }
  function give(t: Side, v: Num, a: Arrow): void {
    if (t.turn) v = mul(one(v), t.turn);
    if (t.kind === "child") return change(child, t, v, 1);
    if (constant(v) === 0) return;
    if (t.kind === "own" && t.off) return void arrivals.push({ a, gifts: [[t, v]] });
    if (t.kind === "own") return change(after, t, v, 1);
    if (t.kind === "soup") {
      if (v.shape > 1) v = sum(v);
      rule.pours.push([t.entry!.soup!, whole(t.word!), v]);
      return;
    }
    const entry = t.entry!,
      { pick } = t;
    if (entry.n > 1 && !pick && v.shape === 1)
      fail(
        `${entry.name} is a row of ${entry.n}. Which of them gets it?`,
        t.at,
        `For example ${entry.name}[0], or an amount that is a row itself: ... at 0.1 * share(row)`,
      );
    rule.gives.push([
      entry.water!,
      entry.n === 1 ? one(v) : pick?.k ? only(pick.k, v)(entry.n) : pick?.by ? shifted(v, pick.by) : v,
      t.off ?? null,
    ]);
  }
  return { after, child, flows };
}

/** All numbers of something that is known before the world runs, or null. */
const known = (v: Num): number[] | null => {
  const x = fixed(v);
  return x === null ? null : [x].flat().map(Number);
};
/** Is this surely worth nothing? */
const worthless = (w: Num) => bounds(w)[1] <= 0;
/** How much each thing on the right gets for each unit that an arrow moves. Together they can't be worth more than what is on the left. That is the only law of conservation, and it leaves no way around it: out of nothing, which is worth nothing,
 *  come only things that are worth nothing; only places may let something of worth in from outside, and how much that can be at most is known before the world runs. */
function portions(a: Arrow, fail: Fail): Num[] {
  const worth = (s: Side): Num => {
      if (s.kind === "nothing") return ONE;
      const said = s.entry!.worth,
        w = typeof said === "function" ? said(s.word!) : said;
      return w.shape === 1 ? w : s.pick?.k ? element(w, s.pick) : s.pick?.by ? shifted(w, -s.pick.by) : w; // (food.next is worth what the next food is worth)
    },
    rest = a.to.filter((t) => t.share === null),
    name = (t: Side) => t.entry!.name,
    percent = (v: number) => `${+(100 * v).toPrecision(4)}%`;
  if (!a.from.length) {
    if (rest.length && a.to.length > 1)
      fail(
        "Out of nothing comes only what is said: with several things on the right, each needs a number in front.",
        a.at,
        "For example: -> 1 grass + 0.5 scent at 0.01",
      );
    const shares = a.to.map((t) => t.share ?? ONE),
      dear = a.to.find((t) => t.kind !== "nothing" && !worthless(worth(t)));
    if (dear && a.inside === "cell")
      fail(
        `A cell can't make \`${name(dear)}\` out of nothing, because it is worth something.`,
        a.at,
        `If it is only there to be sensed, say that it is worth nothing: has ${name(dear)} worth 0. Otherwise it has to be made of something (${name(dear) === "energy" ? "food" : "energy"} -> ${name(dear)} at ...), or come from outside, in \`place\`.`,
      );
    if (dear && a.amount) {
      const { amount } = a,
        all = a.to.reduce<Num>(
          (s, t, k) => (t.kind === "nothing" ? s : add(s, mul(amount, mul(positive(shares[k]), worth(t))))),
          ZERO,
        ),
        most = highest(all.shape > 1 ? sum(all) : all);
      if (most === null)
        return fail(
          `How much of \`${name(dear)}\` comes from outside depends on too much at once, so it can't be found out where that ends: ${TRIED} things that lie at places are the most, and fewer if the formula is long.`,
          a.muchAt ?? a.at,
          "Write it as several arrows, or let it depend on fewer things.",
        );
      if (most === Infinity)
        fail(
          `Nothing limits how much of \`${name(dear)}\` comes from outside.`,
          a.muchAt ?? a.at,
          `The more there is of something, the more comes. Say where that ends: 0.1 * grass * (1 - grass), or min(0.1 * grass, 0.02).`,
        );
      a.outside = Math.max(most, 0);
    }
    return shares;
  }
  if (rest.length > 1)
    fail(
      "Two things without a number: which of them gets how much?",
      rest[1].at,
      `Only one of them can get what is left over. For example: food -> energy + 40% waste`,
    );
  const into = a.from.reduce<Num>((s, f) => add(s, mul(f.share!, worth(f))), ZERO),
    said = a.to.reduce<Num>((s, t) => (t.share === null ? s : add(s, mul(positive(t.share), worth(t)))), ZERO),
    [x, y] = [known(into), known(said)],
    at = (v: number[], k: number) => v[v.length > 1 ? k : 0];
  if (worthless(into)) {
    const dear = a.to.find((t) => t.kind !== "nothing" && !worthless(worth(t)));
    if (dear)
      fail(
        `\`${name(a.from[0])}\` is worth nothing, so \`${name(dear)}\` can't be made of it.`,
        a.at,
        "What cells can make out of nothing can only be sensed, or fade away. If it is to feed somebody, it has to come from something itself.",
      );
  }
  if (x && y) {
    const over = Array.from({ length: Math.max(x.length, y.length) }, (_, k) => [at(x, k), at(y, k)]).filter(
      ([p, q]) => q > p * (1 + 1e-9),
    );
    if (over.length)
      fail(
        over[0][0] > 0
          ? `This arrow makes more than it takes: ${percent(Math.max(...over.map(([p, q]) => q / p)))} of what goes in.`
          : "This arrow makes more than it takes.",
        a.at,
        a.from.length > 1
          ? "Say how much of each comes out, for example: red + light -> 1 green + energy"
          : "What stands on the right can be 100% together at most. If one thing is worth more than another, say so where it is declared: has grass worth 2.5",
      );
  }
  const less = (x && y) || (x && bounds(said)[1] <= Math.min(...x) * (1 + 1e-6)) ? ONE : min(1, div(into, max(said, 1e-9))),
    over = positive(sub(into, mul(said, less)));
  return a.to.map((t) => {
    if (t.share !== null) return mul(positive(t.share), less);
    const w = worth(t);
    return worthless(w) ? ONE : bounds(w)[0] > 0 ? div(over, w) : where(calc(">", w, 0), div(over, max(w, 1e-9)), 1); // of what is worth nothing there is as much as has been moved
  });
}
type Finish = { (v: Num): Num; (v: XY): XY };
/** Replaces the names of flows by what really flowed. */
export function resolved(flows: Map<string, Num>, fail: (label: string) => never, wants: Rule["wants"] = []): Finish {
  const done = new Map<Num, Num>(),
    under: string[] = [];
  let deep = 0; // so many calculations build on one another in all of these together
  /** Works something out that has a name, and says so if it depends on itself. */
  const within = <T>(name: string, ends: Num[], f: () => T): T => {
    if (under.includes(name)) fail(under.slice(under.indexOf(name)).find((n) => !n.startsWith("wanted "))!);
    const more = Math.max(...ends.map((v) => v.depth));
    under.push(name);
    if ((deep += more) > DEEPEST) throw new TooDeep(name);
    const v = f();
    under.pop();
    deep -= more;
    return v;
  };
  const swap = (n: Num): Num | null => {
    if (n.op === "seen" || n.op === "told") {
      // What another cell or another square says about itself can depend on what flows there
      const its = rebuilt(n.data, swap, done),
        [a, b] = n.args.map((x) => rebuilt(x, swap, done));
      return its === n.data ? null : b ? told(new XY(a, b), its) : seen(a, its);
    }
    if (n.op === "wanted") {
      // What others want of a cell can depend on what flows there, too
      const theirs = wants.filter(([what]) => what === n.data).flatMap(([, ...of]) => of);
      within(`wanted ${n.data}`, theirs, () => theirs.forEach((v) => rebuilt(v, swap, done)));
      return null;
    }
    if (n.op !== "flow") return null;
    const v = flows.get(n.data)!;
    return within(n.data, [v], () => rebuilt(v, swap, done));
  };
  return ((v: Num | XY) =>
    v instanceof XY ? new XY(rebuilt(v.x, swap, done), rebuilt(v.y, swap, done)) : rebuilt(v, swap, done)) as Finish;
}
