// Sums over the squares around: sum(grass(there), there within 5), and arrows to all of them: grass -> grass(there) at 1% * grass, there within 1. They are the same as if every square were written out. (What they mean, and that every card does the same, is proven for the texts in right.ts.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import { mark } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything, lawsOf, WORLDS } from "./help.ts";
import type { Parts } from "./right.ts";
import { world } from "./right.ts";

/** Something for each square no farther away than this, one after the other, as one writes it without a sum. */
function all(far: number, what: (way: string) => string): string {
  const some = Array.from({ length: 17 }, (_, k) => k - 8);
  return `(${some.flatMap((y) => some.filter((x) => x * x + y * y <= far * far).map((x) => what(`(${x}, ${y})`))).join(" + ")})`;
}
const SAME: Record<string, [short: Parts, long: Parts]> = {
  "how many others are there": [
    { step: "    fear = sum(others(there), there within 2)" },
    { step: `    fear = ${all(2, (w) => `others${w}`)}` },
  ],
  "what lies there": [
    { step: "    fear = sum(grass(there), there within 2)" },
    { step: `    fear = ${all(2, (w) => `grass${w}`)}` },
  ],
  "weighed by how far away it is": [
    { step: "    fear = sum(exp(0 - length(there)) * grass(there), there within 3)" },
    { step: `    fear = ${all(3, (w) => `exp(0 - length(${w})) * grass${w}`)}` },
  ],
  "on one side only": [
    {
      step: "    ahead = direction(skin)\n    fear = sum(if cross(ahead, there) > 0 then others(there) else 0, there within 3)",
    },
    { step: `    ahead = direction(skin)\n    fear = ${all(3, (w) => `(if cross(ahead, ${w}) > 0 then others${w} else 0)`)}` },
  ],
  "a direction": [
    { step: "    speed = 0.1 * tanh(sum(there * grass(there), there within 2))" },
    { step: `    speed = 0.1 * tanh(${all(2, (w) => `${w} * grass${w}`)})` },
  ],
  "a row": [
    { step: "    grass -> energy at 0.01 * grass * sigmoid(sum(sum(food(there) * taste, there within 2)))" },
    { step: `    grass -> energy at 0.01 * grass * sigmoid(sum(${all(2, (w) => `food${w} * taste`)}))` },
  ],
  "what others have": [
    { step: "    fear = sum(other(there).energy, there within 2)" },
    { step: `    fear = ${all(2, (w) => `sum(other${w}.energy)`)}` },
  ],
  "the slope of it": [
    { cell: "  green = sum(grass(there), there within 2)", step: "    speed = 0.1 * toward(green)" },
    { cell: `  green = ${all(2, (w) => `grass${w}`)}`, step: "    speed = 0.1 * toward(green)" },
  ],
  "in the law of places": [
    { place: "  grass -> nothing at 0.01 * sum(max(1 - length(there) / 3, 0) * grass(there), there within 3)" },
    { place: `  grass -> nothing at 0.01 * ${all(3, (w) => `max(1 - length(${w}) / 3, 0) * grass${w}`)}` },
  ],
  "in what flows to other places": [
    { place: "  grass -> grass(0, 1) at 0.01 * grass * sum(grass(there), there within 1)" },
    { place: `  grass -> grass(0, 1) at 0.01 * grass * ${all(1, (w) => `grass${w}`)}` },
  ],
};
for (const [what, texts] of Object.entries(SAME))
  test(`a sum over the squares around is the same as all of them written out: ${what}`, async () => {
    const marks: string[] = [];
    let state: State | undefined;
    for (const parts of texts) {
      const compiled = compile(world(parts), { side: 32 }),
        w = await openSlowly({ compiled, state: (state ??= anything(compiled, 300)), seed: 5 });
      w.step(8);
      marks.push(await mark(await w.state({ genes: true })));
    }
    assert.equal(marks[0], marks[1]);
  });
test("sums that go through the same squares do so together, short ones aren't loops, and what is the same for all squares is worked out before", () => {
  const { files } = compile(
      world({
        step: "    mean = sum(others(there), there within 5) / 81\n    fear = mean + sum(there.x * others(there), there within 5) + sum(others(there), there within 2) + sum(exp(energy) * (others(there) - mean)^2, there within 5)",
      }),
      { side: 32 },
    ),
    live = files.cells.slice(files.cells.indexOf("fn live"), files.cells.indexOf("fn split")),
    loops = live.split("for (var s = 0u;");
  assert.equal(loops.length - 1, 2); // the last sum has to wait for the mean
  assert.ok(loops[1].includes("exp1(min(") && !loops[2].split("\n}")[0].includes("exp1("));
  assert.equal(live.split("square_of(").length - 1, 1 + 12 + 2 + 1); // where one is, twelve squares written out, one for each loop, and where one has gone
});
/** What lies on one's own square was once mixed up with what lies at (1, 1), because both had the same number in the graph. */
test("what a cell eats on its own square has nothing to do with what else it looks at", async () => {
  let state: State | undefined;
  const energies: string[] = [];
  for (const way of ["(1, 1)", "(1, 2)", "(3, 3)"]) {
    const compiled = compile(world({ step: `    fear = grass${way}` }), { side: 32 }),
      w = await openSlowly({ compiled, state: (state ??= anything(compiled, 300)), seed: 5 });
    w.step(3);
    energies.push(String((await w.state({ genes: true })).lists["cell.energy"].data));
  }
  assert.equal(energies[1], energies[0]);
  assert.equal(energies[2], energies[0]);
});

// --- arrows to all of them
/** Places on which nobody lives. */
const land = (place: string): string => `place\n${place}\ncell\n  has energy\n  divides when no\n  dies when no\n`;
/** What lies there after some steps. `first`: how much of each lies on a square (counted from 0) in the beginning, 0 if nobody says it. */
async function later(
  place: string,
  first: Record<string, (square: number) => number | number[]>,
  { steps = 1, seed = 5 } = {},
): Promise<Record<string, number[]>> {
  const compiled = compile(land(place), { side: 32 }),
    recipe = Object.fromEntries(Object.entries(first).map(([k, f]) => [k, ({ number }: { number: number }) => f(number - 1)])),
    w = await openSlowly({ compiled, state: start(compiled, { side: 32, cells: 0, place: recipe }), seed, races: true });
  w.step(steps);
  return Object.fromEntries(Object.entries((await w.state()).lists).map(([k, { data }]) => [k.slice(6), Array.from(data)]));
}
const at = (x: number, y: number): number => 32 * y + x,
  sum = (all: number[]): number => all.reduce((a, b) => a + b, 0),
  /** Whole numbers that lie there without any order. */
  heap = (q: number): number => (q * 7919) % 200;
test("an arrow to all squares around is one arrow for each of them", async () => {
  const some = (far: number, what: (x: number, y: number) => string) =>
      all(far, (way) => way)
        .slice(1, -1)
        .split(" + ")
        .map((way) => what(...(way.slice(1, -1).split(", ").map(Number) as [number, number])))
        .join("\n"),
    has = "  has ore\n  has rocks[3]\n  has mud",
    first = { ore: heap, rocks: (q: number) => [heap(q), heap(q + 1), heap(q + 2)], mud: heap },
    short = await later(
      `${has}
  ore -> ore(there) at floor(ore * (2 + there.x) / 40), there within 1.5
  rocks -> rocks(there) at floor(rocks * [1, 2, 3] / 99), there within 2
  mud -> 50% ore(there) + rocks[1](there) at 2 * floor(mud * ore(there) / 5000), there within 1`,
      first,
      { steps: 6 },
    ),
    long = await later(
      `${has}
${some(1.5, (x, y) => `  ore -> ore(${x}, ${y}) at floor(ore * ${2 + x} / 40)`)}
${some(2, (x, y) => `  rocks -> rocks(${x}, ${y}) at floor(rocks * [1, 2, 3] / 99)`)}
${some(1, (x, y) => `  mud -> 50% ore(${x}, ${y}) + rocks[1](${x}, ${y}) at 2 * floor(mud * ore(${x}, ${y}) / 5000)`)}`,
      first,
      { steps: 6 },
    );
  assert.deepEqual(short, long);
  assert.equal(
    sum([...short.ore, ...short.rocks, ...short.mud]),
    sum([...Array(1024).keys()].map((q) => 3 * heap(q) + heap(q + 1) + heap(q + 2))),
  );
});
test("if all squares around together want more than there is, each gets the same part of what it wants", async () => {
  const { ore, gas, mud } = await later(
      "  has ore\n  has gas\n  has mud[2]\n  ore -> ore(there) at 1 + there.x, there within 1\n  gas -> gas(there), there within 1.5\n  mud[0] -> mud[1](there) at 1 + there.x, there within 1",
      {
        ore: (q) => (q === at(10, 10) ? 2 : 0),
        gas: (q) => (q === at(20, 20) ? 9 : 0),
        mud: (q) => [q === at(5, 5) ? 100 : 0, 0],
      },
    ),
    round = (v: number) => Number(v.toFixed(5)),
    cross = (all: number[], x: number, y: number) =>
      [at(x, y - 1), at(x - 1, y), at(x, y), at(x + 1, y), at(x, y + 1)].map((q) => round(all[q]));
  assert.deepEqual(cross(ore, 10, 10), [0.4, 0, 0.4, 0.8, 0.4]);
  assert.equal(round(sum(ore)), 2);
  assert.deepEqual(
    [19, 20, 21].flatMap((y) => [19, 20, 21].map((x) => round(gas[at(x, y)]))),
    Array(9).fill(1),
  );
  const [stays, comes] = [0, 1].map((e) => mud.filter((_, k) => k % 2 === e));
  assert.deepEqual(cross(comes, 5, 5), [1, 0, 1, 2, 1]); // there was enough
  assert.equal(stays[at(5, 5)], 95);
});
test("each of the squares around has luck of its own", async () => {
  const from = Array.from({ length: 64 }, (_, k) => at(4 * (k % 8), 4 * Math.floor(k / 8))),
    { dew } = await later("  has dew\n  dew -> dew(there) at floor(0.5 + random()), there within 1", {
      dew: (q) => (from.includes(q) ? 10 : 0),
    }),
    beside = (q: number) => [1, 31, 32, 992].map((by) => dew[(q + by) % 1024]);
  assert.ok(new Set(from.map((q) => beside(q).join(""))).size > 10, "most of the sixteen ways come about");
  assert.ok(Math.abs(sum(from.flatMap(beside)) / 256 - 0.5) < 0.1);
  assert.equal(sum(dew), 640);
});
test("which place of a row gets something, the square says that gives it", async () => {
  for (const arrow of [
    "ore -> metals[kind](1, 0) at ore",
    "ore -> metals[kind](there) at if there.x = 1 then ore else 0, there within 1",
  ]) {
    const { metals } = await later(`  has ore\n  has metals[4]\n  kind = floor(mod(x + 16, 4))\n  ${arrow}`, {
      ore: (q) => (q === at(2, 7) ? 1 : 0),
    });
    assert.deepEqual(metals.slice(4 * at(3, 7), 4 * at(4, 7)), [0, 0, 1, 0], arrow);
  }
});
test("what goes to the squares around is worked out once, by the square that gives it, and nobody else pays for that", () => {
  const { files, about } = compile(land("  has ore\n  ore -> ore(there) at 1% * ore * exp(-ore), there within 1.5"), {
      side: 32,
    }),
    [share, change] = ["share", "change"].map((pass) => files.law.split(`fn ${pass}(`)[1].split(/\n}\n(?:@|fn )/)[0]);
  assert.equal(about.passes.share, "law");
  assert.equal(share.split("exp1(").length - 1, 1);
  assert.ok(!change.includes("exp1("));
  for (const name of WORLDS) assert.ok(!("share" in compile(lawsOf(name), { side: 64 }).about.passes), name);
});

// --- what squares work out for each other
/** The square so far from this one. */
const from = (q: number, x: number, y: number): number => at((q + x + 32) % 32, (Math.floor(q / 32) + y + 32) % 32);
test("what a square draws by lot, the others know in the same step", async () => {
  const { mine, hers, all } = await later(
    "  has mine worth 0\n  has hers worth 0\n  has all worth 0\n  lot = random()\n  -> mine at lot\n  -> hers at lot(1, 0)\n  -> all at sum(lot(there), there within 1)",
    {},
  );
  assert.ok(new Set(mine).size > 1000);
  mine.forEach((lot, q) => {
    assert.equal(hers[q], mine[from(q, 1, 0)]);
    assert.ok(
      Math.abs(all[q] - (lot + mine[from(q, 1, 0)] + mine[from(q, -1, 0)] + mine[from(q, 0, 1)] + mine[from(q, 0, -1)])) < 1e-5,
    );
  });
});
test("places look farther than 8 squares if they ask each other", async () => {
  const { far, cheap } = await later(
      "  has ore\n  has far worth 0\n  has cheap worth 0\n  crowd = sum(ore(there), there within 8)\n  edge = ore(1, 0) + ore(-1, 0)\n  -> far at min(crowd(8, 0), 9)\n  -> cheap at min(edge(8, 0), 9)",
      { ore: (q) => (q === at(20, 9) ? 1 : 0) },
    ),
    seen = (all: number[]) => all.flatMap((v, q) => (v ? [`${(q % 32) + 8 - 20} ${Math.floor(q / 32) - 9}`] : [])).sort(),
    some = Array.from({ length: 17 }, (_, k) => k - 8);
  assert.deepEqual(seen(far), some.flatMap((y) => some.filter((x) => x * x + y * y <= 64).map((x) => `${x} ${y}`)).sort());
  assert.deepEqual(seen(cheap), ["-1 0", "1 0"]);
});
test("a square says how it was when the step began, like all that lies elsewhere, whatever cells have done since", async () => {
  const laws = world({
      place:
        "  has cheap worth 0, fades 100%\n  has dear worth 0, fades 100%\n  rich = grass / (1 + grass)\n  richer = grass / (1 + grass) + 0 * random()\n  -> cheap at rich(1, 0)\n  -> dear at richer(1, 0)",
    }),
    compiled = compile(laws, { side: 32 }),
    w = await openSlowly({ compiled, state: anything(compiled, 600), seed: 5 });
  assert.ok("share" in compiled.about.passes);
  w.step(3);
  const { lists } = await w.state();
  assert.deepEqual(lists["place.dear"].data, lists["place.cheap"].data);
});
test("what many squares ask for is worked out once, in as many rounds as it takes", () => {
  const { files, about } = compile(
      land(
        "  has ore\n  has c worth 0\n  crowd = sum(exp(-ore(there)), there within 5)\n  steep = crowd(1, 0) - crowd(-1, 0)\n  both = sum(steep(there), there within 2)\n  -> c at min(abs(both(1, 0)), 1)\n  c -> nothing",
      ),
      { side: 32 },
    ),
    passes = Object.keys(about.passes).filter((name) => name.startsWith("share"));
  assert.deepEqual(passes, ["share", "share_2", "share_3"]);
  const [first, ...rest] = [...passes, "change"].map((pass) => files.law.split(`fn ${pass}(`)[1].split(/\n}\n(?:@|fn )/)[0]);
  assert.ok(first.includes("exp1("));
  for (const pass of rest) assert.ok(!pass.includes("exp1("));
});

// --- where on its square a cell stands
test("a cell knows where on its square it stands, exactly, and can go to the middle of a square", async () => {
  const compiled = compile(
      world({
        cell: "  remembers seat direction\n  remembers mean direction\n  remembers met_ direction\n  remembers hers direction",
        step: "    seat = here\n    mean = sum(other.here)\n    met_ = if met then met.here - here else (0, 0)\n    hers = distance(met) * toward(met)\n    speed = (1, 0) - here",
      }).replace("divides when energy > 1", "divides when no"),
      { side: 32 },
    ),
    first = anything(compiled, 600),
    w = await openSlowly({ compiled, state: first, seed: 5 }),
    pairs = (all: ArrayLike<number>) => Array.from({ length: all.length / 2 }, (_, k) => [all[2 * k], all[2 * k + 1]]),
    inSquare = (all: number[][]) => all.map(([x, y]) => [x - Math.floor(x) - 0.5, y - Math.floor(y) - 0.5]);
  w.step(1);
  const now = (await w.state({ genes: true })).lists,
    keys = Array.from(first.lists["cell.key"].data),
    before = pairs(first.lists["cell.place"].data),
    was = Array.from(now["cell.key"].data, (key) => keys.indexOf(key)),
    seats = inSquare(before);
  assert.deepEqual(
    pairs(now["cell.seat"].data),
    was.map((k) => seats[k]),
  );
  pairs(now["cell.place"].data).forEach(([x, y], k) => {
    const [a, b] = before[was[k]];
    assert.deepEqual([x, y], [(Math.floor(a) + 1.5) % 32, Math.floor(b) + 0.5]);
  });
  const squareOf = ([x, y]: number[]) => 32 * Math.floor(y) + Math.floor(x);
  pairs(now["cell.mean"].data).forEach((mean, k) => {
    const others = before.flatMap((at, j) => (j !== was[k] && squareOf(at) === squareOf(before[was[k]]) ? [seats[j]] : []));
    for (const axis of [0, 1]) assert.ok(Math.abs(mean[axis] - sum(others.map((o) => o[axis]))) < 1e-4);
  });
  // Two that meet are on the same square: so the way from one to the other is the difference of their places on it
  const [ways, hers] = ["cell.met_", "cell.hers"].map((name) => pairs(now[name].data));
  assert.ok(ways.filter(([x]) => x).length > 100);
  ways.forEach((way, k) => {
    for (const axis of [0, 1]) assert.ok(Math.abs(way[axis] - hers[k][axis]) < 1e-5);
  });
});
