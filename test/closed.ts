// Closed worlds: they have no sources and no losses, so everything together has to stay the same, whatever cells do with it (proofs.ts looks at that). Each is there twice, the second time with a net that decides.
import type { State } from "../src/state.ts";

export interface Closed {
  laws: string;
  /** How much one of each thing counts, if not 1. */
  worth: Record<string, number | number[]>;
}
export const CLOSED: Record<string, Closed> = {};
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
function add(what: string, laws: string, worth: Closed["worth"] = {}): void {
  CLOSED[`closed: ${what}`] = { laws, worth };
  CLOSED[`closed: ${what}, with a net`] = { laws: withNet(laws), worth };
}
/** How much there is of everything together, each counted with its worth. */
export function all({ lists }: State, worth: Record<string, number | number[]>): number {
  let sum = 0;
  for (const [name, { data }] of Object.entries(lists)) {
    const own = name.slice(name.indexOf(".") + 1);
    if (!["a", "b", "row", "energy", "store", "store_", "noise", "scents"].includes(own)) continue;
    const its = [worth[own] ?? 1].flat();
    data.forEach((v, k) => (sum += v * its[k % its.length]));
  }
  return sum;
}

add(
  "eating and giving",
  closed(
    "    a -> energy at 0.2 * a\n    energy -> 50% a + b at 0.1 * energy\n    b -> store at 0.3 * b\n    store -> a(1, 0) at 0.05 * store",
  ),
);
add("many want everything", closed("    a -> energy\n    energy -> a at 0.9 * energy"));
add(
  "rows",
  closed(
    "    row -> energy + 50% a at 0.2 * row\n    energy -> row at 0.1 * softmax((0..4) * g)\n    row[2] -> store at 0.1\n    store -> row[floor(5 * p)] at 0.05",
  ),
);
add(
  "two things together",
  closed(
    "    a + b -> 1 energy + store at 0.2 * a\n    row + b -> 1 row[1] + energy at 0.1 * row\n    energy -> 50% a + b at 0.3 * energy\n    store + energy -> 2 a at 0.1",
  ),
);
add(
  "from another square",
  closed(
    "    a(1.5 * unit(speed)) -> energy at 0.3 * a(1.5 * unit(speed))\n    row(0, 1) -> store at 0.2 * row(0, 1)\n    energy -> a at 0.2 * energy\n    store -> row[3] at 0.2 * store",
  ),
);
add("taking from others", closed("    other.energy -> energy at 40% * fit(p, other.q) * other.energy"));
add(
  "dividing by nothing",
  closed(
    "    none = max(a - 100, 0) / max(b - 100, 0)\n    energy -> a at 0.1 * none\n    a -> energy at 0.1 * none\n    other.energy -> energy at none * other.energy\n    met.store -> store at none\n    store -> b(1, 0) at 0.1 * store",
    { place: "  a -> b at max(a - 100, 0) / max(b - 100, 0)\n" },
  ),
);
add(
  "taking from others ahead",
  closed(
    "    other(1.4 * unit(speed)).energy -> 70% energy + a at 40% * fit(p, other.q) * other.energy\n    a -> energy at 0.2 * a",
  ),
);
add(
  "taking a fixed amount from others",
  closed("    other.energy -> energy at 0.3 * fit(p, other.q)\n    other.store -> store at 0.2"),
);
add(
  "taking rows from others",
  closed(
    "    other.store -> store at 40% * fit(p, other.q) * other.store\n    other(1.4 * unit(speed)).store -> 70% energy + a at 0.1\n    other.store[floor(3 * p)] -> store[0] at 0.1\n    a -> store at 0.1 * share(sigmoid(g * (0..2)))",
    { store: "[3]" },
  ),
);
add(
  "taking from the one that is met",
  closed(
    "    met.energy -> 70% energy + a at 40% * fit(p, met.q) * met.energy\n    met.store -> store at 2 * sigmoid(g)\n    a -> energy at 0.2 * a\n    energy -> store at 0.1 * energy",
  ),
);
add(
  "taking everything from one, and something from all others",
  closed(
    "    if not friend\n      friend = met\n    if g > friend.g\n      friend.energy -> energy\n    met.energy -> 50% energy + b at 0.5\n    other.energy -> energy at 40% * fit(p, other.q) * other.energy\n    friend.store -> store at 40% * friend.store\n    other(1.4 * unit(speed)).store[1] -> store[0] at 0.1\n    a -> store at 0.1 * share(sigmoid(g * (0..2)))",
    { store: "[3]\n  remembers friend cell" },
  ),
);
add(
  "taking from the one that is met, by what only the taker can tell",
  closed(
    "    friend = if met and chance(50%) then met else friend\n    think with 3 units about met.energy, distance(met), friend.g, g says greed\n    met.energy -> 70% energy + a at 40% * sigmoid(greed + friend.g + b(toward(met)) - met.g + lost(store)) * met.energy\n    met.store -> store at 10% * sigmoid(sum(other(unit(toward(met))).g) - random()) * met.store\n    a -> energy at 0.2 * a",
    { store: "\n  remembers friend cell" },
  ),
);
add(
  "to all squares around",
  closed(
    "    a -> energy at 0.2 * a\n    energy -> a(there) at 0.1 * energy / (1 + length(there)), there within 1.5\n    energy -> store at 0.05 * energy\n    store -> 50% b(there) + row[2](there) at 0.3 * (1 + others(there)), there within 1",
    {
      place:
        "  a -> a(there) at 3 * a * max(b - b(there), 0), there within 1\n  row -> row(there), there within 1.5\n  b -> 25% a(there) + b at 0.2 * b * random(), there within 1\n",
    },
  ),
);
add(
  "between parts of rows",
  closed(
    "    row[0..3] -> 1 row[1..4] + energy at 0.1 * row[0..3]\n    row[4] + energy -> row[0] at 0.1 * row[4]\n    row[1..2] -> store at 0.01",
    {
      row: " worth [5, 4, 3, 2, 1]",
      place: "  row[0..3] -> 1 row[4] + a at 1% * row[0..3]\n",
    },
  ),
  { row: [5, 4, 3, 2, 1] },
);
add(
  "dividing",
  closed("    a -> energy at 0.3 * a\n    energy -> a at 0.02 * energy", {
    when: "energy > 1.5 and chance(20%)",
    divides: "    energy -> child.store at 0.2\n",
  }),
);
add(
  "dying",
  closed("    a -> energy at 0.1 * a\n    energy -> a at 0.05 * energy", {
    when: "energy > 1.2 and chance(20%)",
    dead: "chance(1%)",
    dies: "    energy -> a\n    store -> 30% b + a\n",
  }),
);
add(
  "places by themselves",
  closed("    a -> energy at 0.1 * a\n    energy -> a at 0.1 * energy", {
    place: "  a -> b at 0.05 * a\n  b -> 50% a + row[1] at 0.1 * b\n  row -> a at 0.02 * row\n",
  }),
);
add(
  "everything at places",
  closed("    a -> energy at 0.1 * a\n    energy -> a at 0.1 * energy\n    energy -> row[4] at 0.1", {
    place:
      "  b -> a at 0.3 * b\n  a -> 50% row[1] + b(1, 0) at 0.2 * a\n  if b > a\n    a -> store_\n    row -> store_ at row\n  store_ -> b(0, 2)\n  has store_\n",
  }),
);
add(
  "wind and rivers",
  closed("    a -> energy at 0.1 * a\n    energy -> b at 0.1 * energy", {
    place:
      "  a -> a(1, 0) at 0.2 * a\n  row -> row(-2, 1) at 0.1 * row\n  b -> b(0, 1) at 0.2 * max(b - b(0, 1), 0)\n  b -> 50% a(0, -1) + row[2] at 0.05 * b\n",
  }),
);
add(
  "borders, and hills that know where they are",
  closed("    a -> energy at 0.1 * a\n    energy -> b at 0.1 * energy", {
    place:
      "  low = abs(x + y) / side\n  a -> a(1, 0) at if x < side / 2 - 1 then 0.2 * a else 0\n  a -> a(-3, 2) at (0.5 + y / side) * 0.05 * a\n  row -> row(0, -1) at 0.1 * max(low - low(0, -1), 0) * row\n  b -> b(0, 1) at if y > 1 - side / 2 then 0.1 * b else 0\n",
  }),
);
add(
  "rows whose things have different worth",
  closed(
    "    row -> row.next at if 0..4 < 4 then 0.1 * row else 0\n    row[4] -> energy at 0.2 * row[4]\n    energy -> row at 0.05 * softmax((0..4) * g)\n    row -> row.before at if 0..4 > 0 then 0.05 * row else 0",
    { row: " worth [1, 2, 0.5, 4, 3]" },
  ),
  { row: [1, 2, 0.5, 4, 3] },
);
add(
  "signals",
  closed("    -> noise at 1\n    energy -> a + 40% noise at 0.1 * energy\n    a -> energy at 0.1 * a\n    -> scents at 0.3", {
    place: "  has noise worth 0, spreads 40%\n  has scents[3] worth 0, fades 10%\n",
  }),
  { noise: 0, scents: 0 },
);
add(
  "different worth",
  closed("    a -> store at 0.2 * a\n    store -> 30% energy + a at 0.1 * store\n    energy -> a at 0.05 * energy", {
    a: " worth 2.5",
    store: " worth 4",
  }),
  { a: 2.5, store: 4 },
);
