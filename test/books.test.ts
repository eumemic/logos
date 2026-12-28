// Does the books: in worlds without sources and losses everything together has to stay the same, whatever cells do with it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import type { State } from "../src/state.ts";
import { anything } from "./help.ts";

/** A closed world, in which cells do this. */
const closed = (
  step: string,
  { place = "", divides = "", dies = "", when = "energy > 1e9", dead = "energy < -1", a = "", row = "", store = "" } = {},
) => `world
  room = 1.2
  mutation = 5% by 0.3
place
  has a${a}
  has b
  has row[5]${row}
${place}cell
  has energy
  has store${store}
  inherits p angle
  inherits q angle
  inherits g
  each step
    speed = 0.4 * jitter()
${step}
  divides when ${when}
${divides}  dies when ${dead}
${dies}`;
const books = (what: string, laws: string, worth: Record<string, number | number[]> = {}) =>
  test(`${what}: nothing is lost, and nothing comes out of nothing`, async () => {
    for (const [net, text] of [
      ["", laws],
      [", with a net", withNet(laws)],
    ]) {
      const compiled = compile(text, { side: 32 }),
        world = await openSlowly({ compiled, state: anything(compiled, 200), seed: 3 }),
        before = all(await world.state(), worth);
      world.step(60);
      const after = all(await world.state(), worth);
      // The amounts in memory have 24 bits, so their last digits get lost now and then, up as often as down
      assert.ok(Math.abs(after / before - 1) < 0.0005, `${before} at the beginning${net}, ${after} after 60 steps`);
    }
  });
const withNet = (laws: string) =>
  laws.replace(
    "    speed = 0.4 * jitter()\n",
    `    think with 6 units
      about a, b, row, energy, store, slope(a), 1
      says right, down, much_[3]
    speed = 0.4 * jitter() + 0.1 * tanh((right, down))
    store -> energy at 0.1 * sigmoid(much_[1]) * store
`,
  );
/** How much there is of everything together, each counted with its worth. */
function all({ lists }: State, worth: Record<string, number | number[]>): number {
  let sum = 0;
  for (const [name, { data }] of Object.entries(lists)) {
    const own = name.slice(name.indexOf(".") + 1);
    if (!["a", "b", "row", "energy", "store", "noise", "scents"].includes(own)) continue;
    const its = [worth[own] ?? 1].flat();
    data.forEach((v, k) => (sum += v * its[k % its.length]));
  }
  return sum;
}

books(
  "eating and giving",
  closed(
    "    a -> energy at 0.2 * a\n    energy -> 50% a + b at 0.1 * energy\n    b -> store at 0.3 * b\n    store -> a(1, 0) at 0.05 * store",
  ),
);
books("many want everything", closed("    a -> energy\n    energy -> a at 0.9 * energy"));
books(
  "rows",
  closed(
    "    row -> energy + 50% a at 0.2 * row\n    energy -> row at 0.1 * softmax((0..4) * g)\n    row[2] -> store at 0.1\n    store -> row[floor(5 * p)] at 0.05",
  ),
);
books(
  "two things together",
  closed(
    "    a + b -> 1 energy + store at 0.2 * a\n    row + b -> 1 row[1] + energy at 0.1 * row\n    energy -> 50% a + b at 0.3 * energy\n    store + energy -> 2 a at 0.1",
  ),
);
books(
  "from another square",
  closed(
    "    a(1.5 * unit(speed)) -> energy at 0.3 * a(1.5 * unit(speed))\n    row(0, 1) -> store at 0.2 * row(0, 1)\n    energy -> a at 0.2 * energy\n    store -> row[3] at 0.2 * store",
  ),
);
books("taking from others", closed("    other.energy -> energy at 40% * fit(p, other.q) * other.energy"));
books(
  "taking from others ahead",
  closed(
    "    other(1.4 * unit(speed)).energy -> 70% energy + a at 40% * fit(p, other.q) * other.energy\n    a -> energy at 0.2 * a",
  ),
);
books(
  "taking a fixed amount from others",
  closed("    other.energy -> energy at 0.3 * fit(p, other.q)\n    other.store -> store at 0.2"),
);
books(
  "dividing",
  closed("    a -> energy at 0.3 * a\n    energy -> a at 0.02 * energy", {
    when: "energy > 1.5 and chance(20%)",
    divides: "    energy -> child.store at 0.2\n",
  }),
);
books(
  "dying",
  closed("    a -> energy at 0.1 * a\n    energy -> a at 0.05 * energy", {
    when: "energy > 1.2 and chance(20%)",
    dead: "chance(1%)",
    dies: "    energy -> a\n    store -> 30% b + a\n",
  }),
);
books(
  "places by themselves",
  closed("    a -> energy at 0.1 * a\n    energy -> a at 0.1 * energy", {
    place: "  a -> b at 0.05 * a\n  b -> 50% a + row[1] at 0.1 * b\n  row -> a at 0.02 * row\n",
  }),
);
books(
  "wind and rivers",
  closed("    a -> energy at 0.1 * a\n    energy -> b at 0.1 * energy", {
    place:
      "  a -> a(1, 0) at 0.2 * a\n  row -> row(-2, 1) at 0.1 * row\n  b -> b(0, 1) at 0.2 * max(b - b(0, 1), 0)\n  b -> 50% a(0, -1) + row[2] at 0.05 * b\n",
  }),
);
books(
  "rows whose things have different worth",
  closed(
    "    row -> row.next at if 0..4 < 4 then 0.1 * row else 0\n    row[4] -> energy at 0.2 * row[4]\n    energy -> row at 0.05 * softmax((0..4) * g)\n    row -> row.before at if 0..4 > 0 then 0.05 * row else 0",
    { row: " worth [1, 2, 0.5, 4, 3]" },
  ),
  { row: [1, 2, 0.5, 4, 3] },
);
books(
  "signals",
  closed("    -> noise at 1\n    energy -> a + 40% noise at 0.1 * energy\n    a -> energy at 0.1 * a\n    -> scents at 0.3", {
    place: "  has noise worth 0, spreads 40%\n  has scents[3] worth 0, fades 10%\n",
  }),
  { noise: 0, scents: 0 },
);
books(
  "different worth",
  closed("    a -> store at 0.2 * a\n    store -> 30% energy + a at 0.1 * store\n    energy -> a at 0.05 * energy", {
    a: " worth 2.5",
    store: " worth 4",
  }),
  { a: 2.5, store: 4 },
);
