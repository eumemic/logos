// Arrows. All arrows of a step happen together at its end: their amounts are worked out from what there was at its beginning. Nobody gets more than there is. If several cells want something from the
// same square, it is as if they came one after the other: each takes its part of what is left, and in the end all get the same for the same wish. What a cell has itself, and what it gets in this step, is paid out in the order in which the arrows are written.
//
// An arrow: { at, label, from: [side], to: [side], much: a Num or null (everything), guard: a Num that is true when it happens, or null }.
// A side: { kind: "own" (what the cell has, or in the law of a place what lies there), "water" (what lies at a place), "soup", "other", "child" or "nothing", entry (see world.js), pick: null, { k } (one of a row) or { by } (the next: 1, the one before: -1),
// off: how far away, or null (in the law of places only on the right side, and always the same few squares), word: which word of a soup, share: how much of it for each unit that the arrow moves; null on the right side: what is left over }.
import { add, calc, div, each, max, min, mul, node, num, shifted, sub, sum, where, whole, XY } from "./graph.ts";
import { fixed } from "./facts.js";
import { apart, bounds, depends, highest, rebuilt, TANGLED } from "./pairs.js";

const ZERO = num(0),
  ONE = num(1),
  HERE = [ZERO, ZERO],
  positive = (w) => (bounds(w)[0] >= 0 ? w : max(w, 0)),
  one = (v) => (v.shape > 1 ? sum(v) : v),
  only = (k, v) => (row) => where(calc("==", each(row), k), one(v), 0);
const constant = (v) => (v.constant ? Number(v.data) : null);
/** One number of a row, or the row itself. */
const element = (v, pick) =>
  !pick || pick.by
    ? v
    : pick.k.constant
      ? node("pick", [v], 1, v.kind, Number(pick.k.data))
      : sum(where(calc("==", each(v.shape), pick.k), v, 0));
const place = (off) => (off ? [off.x, off.y] : HERE);
/** Is the square so far away the cell's own? null: surely, false: surely not, otherwise a Num that is true or false. */
export function itself(off) {
  if (!off) return null;
  const [x, y] = [off.x, off.y].map((v) => (v.constant ? Number(v.data) : NaN));
  if (x === 0 && y === 0) return null;
  if (Number.isInteger(x) && Number.isInteger(y)) return false;
  return node("same", [off.x, off.y], 1, "b");
}
/** A number as it is rounded in sums over a square. Whoever takes and whoever loses have to count with the same one, or energy would come out of nothing. */
const grain = (v) => mul(calc("floor", add(mul(v, 65536), 0.5)), 1 / 65536);
/** My own part of a sum over a square, if that is my square. */
export const myPart = (v, off) => {
  const s = itself(off);
  return s === false ? ZERO : s ? where(s, grain(v), 0) : grain(v);
};

/** Something that a place works out, as the place so far away works it out for itself. */
const seenFrom = (v, off, fail) =>
  rebuilt(v, (n) => {
    const there = (args) => (args.length ? args : HERE).map((a, k) => add(a, off[k]));
    if (["here", "square", "look"].includes(n.op)) return node(n.op, there(n.args), n.shape, n.kind, n.data);
    if (n.op === "spot") return add(n, off[n.data === "x" ? 0 : 1]);
    if (["luck", "much", "strange"].includes(n.op))
      fail(
        n.op === "luck"
          ? "What goes to another square can't depend on luck."
          : "What goes to another square can't depend on words.",
      );
    return null;
  });

/** Which part of what is there a wish is. Most wishes are written as such a part (10% * grass), then nothing has to be divided. */
function part(wish, have) {
  const of = (v) => {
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
/** Lets all arrows happen. c: { rule: where takes, gifts, totals ... are written down, start: Map(entry -> what there is), fail(text, at, hint) }. Gives back what there is afterwards, what a daughter gets, and how much really flowed for each label. */
export function settle(arrows, { rule, start, fail, waters = true }) {
  const after = new Map(start),
    child = new Map(),
    flows = new Map(),
    events = new Map(),
    wishes = new Map(),
    arrivals = []; // in the law of places: what goes to other squares, and so comes from others
  for (const a of arrows) a.amount = a.much === null ? null : a.guard ? where(a.guard, a.much, 0) : a.much;

  // --- 1. what cells on a square take from each other
  const total = (v, off) => {
      rule.totals.push([v, off]);
      const k = rule.totals.length - 1;
      return (at) => node("total", place(at), 1, "f", k);
    },
    hunts = arrows.filter((a) => a.from.some((f) => f.kind === "other")),
    prey = new Map();
  for (const a of hunts) {
    if (a.from.length > 1) fail("Only one thing can be taken from others in one arrow.", a.at, "Write an arrow for each.");
    const f = a.from[0];
    if (a.amount === null)
      fail(
        `How much is taken from the others?`,
        a.at,
        `For example: other.${f.entry.name} -> ${f.entry.name} at 10% * bites * other.${f.entry.name}`,
      );
    if (a.amount.shape > 1) fail("What is taken from others has to be a single number.", a.muchAt ?? a.at);
    const p = apart(mul(a.amount, f.share));
    if (!p) fail("This amount can't be worked out.", a.muchAt ?? a.at, TANGLED);
    if (p.length > 24) fail("This amount depends on too many properties of the others at once.", a.muchAt ?? a.at, TANGLED);
    if (bounds(a.amount)[0] < 0)
      fail(
        "This amount can be below 0, and then it would flow the other way.",
        a.muchAt ?? a.at,
        "Make sure that no factor can: fit(teeth, other.skin) lies between 0 and 1, sigmoid(taste) too, max(taste, 0) is never below 0. (A maximum of something that depends on both sides can't be added up.)",
      );
    const all = p.map(([x]) => {
      const t = total(x, f.off);
      return sub(t(null), myPart(x, f.off));
    });
    a.pairs = p; // what all others want: everybody else's sum, without my own part
    const lost = p.reduce((s, [, y], r) => add(s, mul(y, all[r])), ZERO);
    if (!prey.has(f.entry)) prey.set(f.entry, []);
    prey.get(f.entry).push([a, lost]);
  }
  for (const [entry, list] of prey) {
    const have = start.get(entry),
      lost = positive(list.reduce((s, [, l]) => add(s, l), ZERO)),
      part = min(1, div(have, max(lost, 1e-9))); // nobody loses more than it has
    after.set(entry, max(sub(have, mul(lost, part)), 0));
    flows.set(`lost ${entry.name}`, mul(lost, part));
    for (const [a] of list) {
      const { off } = a.from[0];
      const got = a.pairs.reduce((s, [x, y]) => {
        const v = mul(y, part),
          t = total(v, null);
        return add(s, mul(grain(x), sub(t(off), myPart(v, off))));
      }, ZERO);
      events.set(a, div(positive(got), a.from[0].share));
    }
  }

  // --- 2. what cells want from places: one wish for each thing, of all arrows together
  for (const a of arrows) {
    if (events.has(a)) continue;
    const outside = a.from.filter((f) => f.kind === "water" || f.kind === "soup");
    a.got = new Map();
    let w = a.amount === null ? null : positive(a.amount);
    if (!outside.length) continue;
    for (const f of a.from)
      if (f.kind === "own") {
        const have = div(element(start.get(f.entry), f.pick), f.share);
        w = w === null ? have : min(w, have);
      } // nobody takes more than it can use
    for (const f of outside) {
      if (f.kind === "soup") {
        const have = node("much", [f.word, ...place(f.off)], f.word.shape, "f", f.entry.soup),
          eager = w === null ? ONE : part(mul(w, f.share), have),
          chance = a.guard ? where(a.guard, eager, 0) : eager;
        const got = node("scoop", [whole(f.word), min(chance, 1), ...(f.off ? place(f.off) : [])], 1, "f", f.entry.soup);
        rule.scoops.push(got);
        a.got.set(f, got);
        continue;
      }
      const key = `${f.entry.name} ${f.off ? `${f.off.x.id} ${f.off.y.id}` : ""}`,
        there = element(node("square", place(f.off), f.entry.n, "f", f.entry.water), f.pick),
        v =
          w === null
            ? a.guard
              ? where(a.guard, 1, 0)
              : ONE
            : part(f.entry.n === 1 ? one(mul(w, f.share)) : mul(w, f.share), there);
      if (!wishes.has(key)) wishes.set(key, { entry: f.entry, off: f.off, all: [] });
      wishes.get(key).all.push({ a, f, v: f.entry.n > 1 && f.pick?.k ? only(f.pick.k, v)(f.entry.n) : v });
    }
  }
  for (const { entry, off, all } of wishes.values()) {
    const wish = all.reduce((s, x) => add(s, x.v), ZERO),
      chance = min(wish, 1),
      got = node("caught", [chance, ...(off ? place(off) : [])], entry.n, "f", [entry.water, 1, 1]);
    rule.takes.push(got);
    for (const { a, f, v } of all)
      a.got.set(f, element(all.length === 1 ? got : mul(got, div(v, max(wish, 1e-12))), f.pick?.k ? f.pick : null));
  }

  // --- 3. what really happens, one arrow after the other
  const within = (w, there) =>
    w === null
      ? there
      : w.shape > 1 && there.shape === 1
        ? mul(w, min(1, div(there, max(sum(w), 1e-12))))
        : bounds(w)[1] <= bounds(there)[0]
          ? w
          : min(w, there); // a row of amounts out of a single thing: all get less if it doesn't suffice
  const change = (map, side, v, sign) => {
    const { entry, pick } = side,
      was = map.get(entry) ?? ZERO,
      op = sign > 0 ? add : sub;
    let d = v;
    if (entry.n > 1) d = pick?.k ? only(pick.k, v)(entry.n) : pick?.by ? shifted(v, pick.by) : v;
    else d = one(v);
    map.set(entry, op(was, d));
  };
  // What comes in counts first, in whichever order the arrows are written. If a cell paid before it ate, it could never pay more than it had, and a crumb a step would keep it alive for ever
  const comesIn = (a) => a.from.every((f) => f.kind !== "own");
  for (const a of [...arrows.filter(comesIn), ...arrows.filter((a) => !comesIn(a))]) {
    let e = events.get(a) ?? null;
    if (e === null) {
      const own = a.from.filter((f) => f.kind === "own"),
        wish = a.amount === null ? null : positive(a.amount),
        sources = [...[...a.got].map(([f, got]) => div(got, f.share)), ...own.map((f) => null)];
      if (a.got.size === 1 && !(wish?.shape > 1 && sources[0].shape === 1)) e = sources.shift();
      else e = wish; // (what is got is never more than the wish)
      sources.filter(Boolean).forEach((there) => {
        e = within(e, there);
      });
      for (const f of own) {
        const there = div(element(after.get(f.entry), f.pick), f.share);
        e = e === null && a.guard ? where(a.guard, there, 0) : within(e, there);
      }
      if (e === null)
        fail("How much? Here the amount is missing.", a.at, "An arrow with nothing on its left needs one: -> grass at 0.01");
      for (const f of own) {
        const have = after.get(f.entry),
          alone = own.length === 1 && !a.got.size && wish?.shape > 1;
        change(after, f, mul(e, f.share), -1);
        // A row paid out of a single amount: if it wants all there is, exactly 0 has to be left, or `energy = 0` would never be true
        if (e.shape > 1 && f.entry.n === 1)
          after.set(f.entry, max(alone ? sub(have, mul(one(wish), f.share)) : after.get(f.entry), 0));
      }
      if (a.got.size && a.from.length + (a.got.size === 1 && sources.length) > 1)
        for (const [f, got] of a.got) {
          const used = mul(e, f.share);
          give(f, sub(got, got.shape === 1 ? one(used) : used), a);
        } // what lacks its other half goes back
    }
    if (a.label) flows.set(a.label, e);
    portions(a, fail).forEach((v, k) => {
      const t = a.to[k];
      if (t.kind !== "nothing") give(t, mul(e, v), a);
    });
  }
  for (const [t, v, a] of arrivals) {
    const back = place(t.off).map((x) => num(-Number(x.data)));
    change(
      after,
      t,
      seenFrom(v, back, (text) => fail(text, a.muchAt ?? a.at)),
      1,
    );
  }
  function give(t, v, a) {
    if (t.kind === "child") return change(child, t, v, 1);
    if (constant(v) === 0) return;
    if (t.kind === "own" && t.off) return arrivals.push([t, v, a]);
    if (t.kind === "own") return change(after, t, v, 1);
    if (t.kind === "soup") {
      if (v.shape > 1) v = sum(v);
      rule.pours.push([t.entry.soup, whole(t.word), v]);
      return;
    }
    const { entry, pick } = t;
    if (entry.n > 1 && !pick && v.shape === 1)
      fail(
        `${entry.name} is a row of ${entry.n}. Which of them gets it?`,
        t.at,
        `For example ${entry.name}[0], or an amount that is a row itself: ... at 0.1 * share(row)`,
      );
    rule.gives.push([
      entry.water,
      entry.n === 1 ? one(v) : pick?.k ? only(pick.k, v)(entry.n) : pick?.by ? shifted(v, pick.by) : v,
      t.off,
    ]);
  }
  return { after, child, flows, wishes: rule.takes };
}

/** All numbers of something that is known before the world runs, or null. */
const known = (v) => {
  const x = fixed(v);
  return x === null ? null : [x].flat().map(Number);
};
/** Is this surely worth nothing? */
const worthless = (w) => bounds(w)[1] <= 0;
/** How much each thing on the right gets for each unit that an arrow moves. Together they can't be worth more than what is on the left. That is the only law of conservation, and it leaves no way around it: out of nothing, which is worth nothing,
 *  come only things that are worth nothing; only places may let something of worth in from outside, and how much that can be at most is known before the world runs. */
function portions(a, fail) {
  const worth = (s) => {
      if (s.kind === "nothing") return ONE;
      const w = s.word ? s.entry.worth(s.word) : s.entry.worth;
      return w.shape === 1 ? w : s.pick?.k ? element(w, s.pick) : s.pick?.by ? shifted(w, -s.pick.by) : w; // (food.next is worth what the next food is worth)
    },
    rest = a.to.filter((t) => t.share === null),
    name = (t) => t.entry.name,
    percent = (v) => `${+(100 * v).toPrecision(4)}%`;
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
      const all = a.to.reduce(
          (s, t, k) => (t.kind === "nothing" ? s : add(s, mul(a.amount, mul(positive(shares[k]), worth(t))))),
          ZERO,
        ),
        most = highest(all.shape > 1 ? sum(all) : all);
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
  const into = a.from.reduce((s, f) => add(s, mul(f.share, worth(f))), ZERO),
    said = a.to.filter((t) => t.share !== null).reduce((s, t) => add(s, mul(positive(t.share), worth(t))), ZERO),
    [x, y] = [known(into), known(said)],
    at = (v, k) => v[v.length > 1 ? k : 0];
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
/** Replaces the names of flows by what really flowed. */
export function resolved(flows, fail) {
  const done = new Map(),
    under = [];
  const swap = (n) => {
    if (n.op !== "flow") return null;
    if (under.includes(n.data)) fail(n.data);
    under.push(n.data);
    const v = rebuilt(flows.get(n.data), swap, done);
    under.pop();
    return v;
  };
  return (v) => (v instanceof XY ? new XY(rebuilt(v.x, swap, done), rebuilt(v.y, swap, done)) : rebuilt(v, swap, done));
}
export { depends };
