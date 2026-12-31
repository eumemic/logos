// What can be written in a shorter way means the same as what one had to write without it. And what only the compiler knows how to do is worked out here once more, straight from the numbers of a state.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import type { State } from "../src/state.ts";
import { after, anything, different, SIDE } from "./help.ts";
import { world } from "./right.ts";
import type { Parts } from "./right.ts";

/** Two texts that lead to the same, number by number. */
function same(what: string, short: string, long: string): void {
  test(what, async () => {
    const [a, b] = [await after(short, [1, 25]), await after(long, [1, 25])];
    a.forEach((x, k) => assert.deepEqual(different(x, b[k]), [], `after ${x.time} steps`));
  });
}
/** Two texts of which come the same programs. */
function alike(what: string, short: Parts, long: Parts): void {
  test(what, () => assert.deepEqual(compile(world(short)).files, compile(world(long)).files));
}

alike(
  "names of places are only names, and those of its row count within its brackets",
  {
    place: "  has matter[red, green]\n  has light[green, red] worth 0",
    cell: "  inherits tools[3][green, red]",
    step: "    matter[red] -> energy at 0.1 * light[red] * tools[1][red]^2 * matter[red]\n    -> light[green] at 0.1",
  },
  {
    place: "  has matter[2]\n  has light[2] worth 0",
    cell: "  inherits tools[3][2]",
    step: "    matter[0] -> energy at 0.1 * light[1] * tools[1][1]^2 * matter[0]\n    -> light[0] at 0.1",
  },
);
alike(
  "a name of a world's own goes before a function that came later",
  { place: "  has near", cell: "  heading(v) = near(v)", step: "    near -> energy at 0.1 * near\n    fear = heading((1, 0))" },
  { place: "  has close", cell: "  f(v) = close(v)", step: "    close -> energy at 0.1 * close\n    fear = f((1, 0))" },
);
alike(
  "a name of a world's own goes before `here`, which came later",
  { cell: "  remembers here direction", step: "    here = speed\n    fear = here.x" },
  { cell: "  remembers seat direction", step: "    seat = speed\n    fear = seat.x" },
);
alike(
  "a row written out, of which single places are read",
  { step: "    three = [grass, 2 * energy, teeth]\n    three[1] = age\n    fear = three[0] + three[1] * three[2]" },
  { step: "    fear = grass + age * teeth" },
);
alike(
  "one place of a row, after all of it has been set to one thing",
  {
    cell: "  remembers tied[4] cell\n  remembers habit[4]",
    step: "    habit = 1\n    habit[2] = energy",
    divides: "    child.tied = nobody\n    child.tied[2] = me",
  },
  {
    cell: "  remembers tied[4] cell\n  remembers habit[4]",
    step: "    habit = if 0..3 = 2 then energy else 1",
    divides: "    child.tied = if 0..3 = 2 then me else nobody",
  },
);
// A formula or a function means the same within a sum over the others as anywhere else. Whoever isn't sure of that gives it a name first
for (const [what, cell, step, first, then_ = step] of [
  ["a number", "  crowd = sum(other.energy)", "fear = sum(other.teeth / (1 + crowd))", "crowd = sum(other.energy)"],
  ["a row", "  theirs = sum(other.taste)", "fear = sum(theirs * taste)", "theirs = sum(other.taste)"],
  [
    "a function",
    "  crowd(d) = sum(other(d).energy)",
    "fear = sum(other.teeth * crowd((1, 0)))",
    "crowd = sum(other(1, 0).energy)",
    "fear = sum(other.teeth * crowd)",
  ],
  [
    "functions of functions",
    "  half(d) = sum(other(d).energy) / 2\n  both(d) = half(d) + half(-1 * d)",
    "fear = sum(other.teeth * both((1, 0)))",
    "crowd = sum(other(1, 0).energy) / 2 + sum(other(-1, 0).energy) / 2",
    "fear = sum(other.teeth * crowd)",
  ],
  [
    "a number in an arrow",
    "  crowd = max(sum(other.energy), 0)",
    "other.energy -> energy at 0.1 * other.energy / (1 + crowd)",
    "crowd = max(sum(other.energy), 0)",
  ],
])
  alike(
    `what a formula adds up over the others, within another sum over them: ${what}`,
    { cell, step: `    ${step}` },
    {
      step: `    ${first}\n    ${then_}`,
    },
  );
alike(
  "a formula about each of the others, used by another one, and with a name of its own",
  {
    cell: "  bites = 10% * fit(skin, other.skin)\n  twice = 2 * bites",
    step: "    more = twice + bites\n    fear = sum(twice) + sum(more)",
  },
  {
    step: "    fear = sum(2 * (10% * fit(skin, other.skin))) + sum(2 * (10% * fit(skin, other.skin)) + 10% * fit(skin, other.skin))",
  },
);
/** A world with a gene for each kind of cell, as a table or in one long row. */
const table = (jobs: string, row: string, one: string, theirs: string) =>
  world({
    top: "world\n  mutation = 30% by 0.3",
    cell: `  inherits jobs${jobs} within -2 to 2 by 0.5\n  inherits born whole within 0 to 3\n  remembers now\n  kind = floor(clamp(now, 0, 3))\n  work = softmax(3 * ${row})`,
    step: `    food -> energy at 0.2 * work * food\n    now = if chance(20%) then 4 * random() else now\n    fear = ${one} + sum(${theirs})`,
  });
same(
  "a table of genes is one long row, also when it is copied with mistakes",
  table("[4][4]", "jobs[kind]", "jobs[born][3]", "other.jobs[other.born][1]"),
  table("[16]", "jobs[4 * kind + (0..3)]", "jobs[4 * born + 3]", "other.jobs[4 * other.born + 1]"),
);
same(
  "an arrow between parts of rows is one arrow for each place, in cells and at places",
  world({
    place: "  has forms[5] kept, worth [4, 3, 2, 1, 0]\n  forms[0..3] -> 1 forms[1..4] at 1% * forms[0..3]",
    step: "    meal: forms[0..3] -> 1 forms[1..4] + energy at 0.2 * sigmoid(taste) * forms[0..3]\n    fear = meal[1]",
  }),
  world({
    place: `  has forms[5] kept, worth [4, 3, 2, 1, 0]\n${[0, 1, 2, 3].map((k) => `  forms[${k}] -> 1 forms[${k + 1}] at 1% * forms[${k}]`).join("\n")}`,
    step: `${[0, 1, 2, 3].map((k) => `    meal${k}: forms[${k}] -> 1 forms[${k + 1}] + energy at 0.2 * sigmoid(taste[${k}]) * forms[${k}]`).join("\n")}\n    fear = meal1`,
  }),
);
test("a row from others is an arrow for each of its places", async () => {
  // Two stores in a row, or each with a name of its own
  const laws = (has: string, step: string) =>
      world({ cell: `  has ${has}`, step, dies: "energy < -1" }).replace("    grass -> energy at 0.1 * grass\n", ""),
    short = laws(
      "store[red, blue]",
      "    bite: other(unit(speed)).store -> 80% store + grass at 0.1 * fit(skin, other.skin) * [0.5, 1] * other.store\n    other.store[red] -> store[blue] at 0.02 * sigmoid(teeth) * other.store[red]\n    fear = bite[red] + 2 * lost(store)[blue] + sum(sum([1, 3] * taste[0..1] * other.store))",
    ),
    long = laws(
      "red, blue",
      "    bite: other(unit(speed)).red -> 80% red + grass at 0.1 * fit(skin, other.skin) * 0.5 * other.red\n    other(unit(speed)).blue -> 80% blue + grass at 0.1 * fit(skin, other.skin) * 1 * other.blue\n    other.red -> blue at 0.02 * sigmoid(teeth) * other.red\n    fear = bite + 2 * lost(blue) + sum(1 * taste[0] * other.red + 3 * taste[1] * other.blue)",
    ),
    store = anything(compile(short, { side: SIDE }), 300).lists["cell.store"].data,
    steps = [1, 25],
    [a, b] = [
      await after(short, steps),
      await after(long, steps, 300, ({ lists }) => {
        lists["cell.red"].data.forEach((_, i, all) => (all[i] = store[2 * i]));
        lists["cell.blue"].data.forEach((_, i, all) => (all[i] = store[2 * i + 1]));
      }),
    ];
  a.forEach(({ lists, time }, k) => {
    const other = b[k].lists,
      half = (e: number) => lists["cell.store"].data.filter((_, i) => i % 2 === e);
    assert.deepEqual([half(0), half(1)], [other["cell.red"].data, other["cell.blue"].data], `after ${time} steps`);
    assert.deepEqual(lists["cell.fear"].data, other["cell.fear"].data);
  });
});

// --- straight from the numbers of a state

/** The square so far from the one on which a cell is, as a whole number, and the cells by their keys. */
const squareOf = ({ lists }: State, i: number, dx = 0, dy = 0): [number, number] => {
    const { data } = lists["cell.place"],
      wrap = (v: number) => ((Math.floor(v) % SIDE) + SIDE) % SIDE;
    return [wrap(data[2 * i] + dx), wrap(data[2 * i + 1] + dy)];
  },
  byKey = ({ lists }: State) => new Map(Array.from(lists["cell.key"].data, (key, i) => [key, i])),
  TURN = 2 * Math.PI;
test("a number of a row can change by numbers of a shorter one", async () => {
  const laws = world({
      place:
        "  has pair[2]  worth 0\n  has three[3]  worth 0\n  -> three[0] at min(0.1 * pair[0] + 0.2 * pair[1], 0.1)\n  if three[1] = 0\n    pair[0] -> nothing at 50% * pair[0]",
    }),
    compiled = compile(laws, { side: SIDE }),
    w = await openSlowly({ compiled, state: start(compiled, { cells: 0, place: { pair: [0.25, 0.125] } }), seed: 7 });
  w.step(2);
  const { lists } = await w.state(),
    [pair, three] = ["pair", "three"].map((name) => lists[`place.${name}`].data);
  assert.deepEqual([...pair.subarray(0, 2)], [0.0625, 0.125]);
  assert.ok(Math.abs(three[0] - (0.1 * 0.25 + 0.1 * 0.125 + 2 * 0.2 * 0.125)) < 1e-7);
  assert.deepEqual([...three.subarray(1, 3)], [0, 0]);
});
test("best() gives back whatever is asked for if nothing in a row is above 0", async () => {
  const none = ["", ", 5", ", -1", ", 0.5", ", fear - 2", ", teeth"],
    laws = world({
      cell: `  remembers found[${none.length}]\n  remembers there_[${none.length}]\n  remembers teeth_`,
      step: `    fear = 0\n    teeth_ = teeth\n    found = [${none.map((other) => `best(0 * taste${other})`).join(", ")}]\n    there_ = [${none.map((other) => `best((if 0..3 = 2 then 1 else 0)${other})`).join(", ")}]`,
    }),
    [now] = await after(laws, [2]),
    [found, there, teeth] = ["found", "there_", "teeth_"].map((name) => now.lists[`cell.${name}`].data);
  for (let i = 0; i < now.cells; i++) {
    if (!now.lists["cell.age"].data[i]) continue; // it has only just been born
    assert.deepEqual([...found.subarray(6 * i, 6 * i + 6)], [0, 5, -1, 0.5, -2, teeth[i]]);
    assert.deepEqual([...there.subarray(6 * i, 6 * i + 6)], [2, 2, 2, 2, 2, 2]);
  }
});
test("how many others are near: counted one by one", async () => {
  const laws = world({
      cell: "  remembers seen[4]\n  remembers up direction\n  ahead = 3 * direction(skin)\n  close = near(2)",
      step: "    seen = [near(1.5), close, close(ahead), near(8)]\n    up = slope(near(1))\n    speed = 0.5 * jitter()",
    }),
    [before, now] = await after(laws, [6, 7], 500),
    at = byKey(now),
    all = Array.from({ length: before.cells }, (_, i) => squareOf(before, i)),
    apart = (d: number) => Math.min(Math.abs(d), SIDE - Math.abs(d)),
    count = ([x, y]: [number, number], far: number, me: number) =>
      all.filter(([p, q], i) => i !== me && apart(p - x) ** 2 + apart(q - y) ** 2 <= far ** 2).length;
  let looked = 0;
  for (let i = 0; i < before.cells; i++) {
    const j = at.get(before.lists["cell.key"].data[i]);
    if (j === undefined) continue; // it has died
    const angle = TURN * before.lists["cell.skin"].data[i],
      ahead = squareOf(before, i, 3 * Math.cos(angle), 3 * Math.sin(angle)),
      side = (dx: number, dy: number) => count(squareOf(before, i, dx, dy), 1, i),
      right = [count(all[i], 1.5, i), count(all[i], 2, i), count(ahead, 2, i), count(all[i], 8, i)];
    assert.deepEqual([...now.lists["cell.seen"].data.subarray(4 * j, 4 * j + 4)], right);
    const up = [side(1, 0) - side(-1, 0), side(0, 1) - side(0, -1)].map((v) => v / 2 + 0); // (+ 0: no -0)
    assert.deepEqual(
      [...now.lists["cell.up"].data.subarray(2 * j, 2 * j + 2)].map((v) => v + 0),
      up,
    );
    looked++;
  }
  assert.ok(looked > 400);
});
test("a scent with a direction, as the guide says it: all of it, how much of it fits to an angle, and where it points", async () => {
  const laws = world({
      place: "  has nest[3]  worth 0, fades 100%\n  -> nest at 0.2 * fit(0.3, (0..2) / 3)",
      cell: "  inherits loud within 0 to 1\n  remembers seen[4]\n  remembers way direction\n  thirds(t) = fit(t, (0..2) / 3)\n  points = 4 / 3 * sum(nest * direction((0..2) / 3))\n  like(t) = 4 / 3 * sum(nest * thirds(t)) - sum(nest) / 3",
      step: "    -> nest at loud * thirds(skin)\n    energy -> grass at 0.01\n    -> nest(1, 0) at 0.005 * thirds(2 * skin)\n    seen = [like(skin), 4 / 3 * sum(nest(0, -1) * thirds(0.25)) - sum(nest(0, -1)) / 3, 2 / 3 * sum(nest), 2 / 3 * sum(nest(1, 1))]\n    way = points\n    speed = 0.5 * jitter()",
      dies: "energy < -1",
    }),
    [first, before, now] = await after(laws, [0, 1, 2], 1500),
    at = byKey(now),
    /** Everything that lies there after the first step: how much it is, and which angle it has. */
    lies = new Map<string, [much: number, angle: number][]>(),
    put = (square: [number, number], much: number, angle: number) => {
      const key = String(square);
      if (!lies.has(key)) lies.set(key, [[0.2, 0.3]]);
      lies.get(key)!.push([much, angle]);
    };
  for (let i = 0; i < first.cells; i++) {
    const skin = first.lists["cell.skin"].data[i];
    put(squareOf(first, i), first.lists["cell.loud"].data[i], skin);
    put(squareOf(first, i, 1, 0), 0.005, 2 * skin);
  }
  const on = (square: [number, number], f: (angle: number) => number) =>
    (lies.get(String(square)) ?? [[0.2, 0.3] as const]).reduce((sum, [much, angle]) => sum + much * f(angle), 0);
  for (let i = 0; i < before.cells; i++) {
    const j = at.get(before.lists["cell.key"].data[i])!,
      skin = before.lists["cell.skin"].data[i],
      here = squareOf(before, i),
      fit = (to: number) => (angle: number) => 0.5 + 0.5 * Math.cos(TURN * (angle - to)),
      right = [
        on(here, fit(skin)),
        on(squareOf(before, i, 0, -1), fit(0.25)),
        on(here, () => 1),
        on(squareOf(before, i, 1, 1), () => 1),
        on(here, (angle) => Math.cos(TURN * angle)),
        on(here, (angle) => Math.sin(TURN * angle)),
      ],
      got = [...now.lists["cell.seen"].data.subarray(4 * j, 4 * j + 4), ...now.lists["cell.way"].data.subarray(2 * j, 2 * j + 2)];
    right.forEach((v, k) => assert.ok(Math.abs(v - got[k]) < 1e-3, `number ${k} is ${got[k]}, and should be ${v}`));
  }
});
test("two things trade places in all rows of a table, and in all other rows that have one for each", async () => {
  const laws = world({
      top: "world\n  mutation = 0%\n  swap = 50%",
      cell: "  inherits hunger[3][food]\n  inherits digests[food][2]\n  inherits plain[2][4]",
      step: "    food -> energy at 0.3 * food\n    speed = 0.5 * jitter()",
      dies: "energy = 0 or chance(2%)",
    }),
    many = { "cell.taste": 4, "cell.hunger": 12, "cell.digests": 8, "cell.plain": 8 },
    [now] = await after(laws, [60], 300, ({ lists, cells }) => {
      for (const [name, n] of Object.entries(many))
        for (let i = 0; i < cells; i++) for (let k = 0; k < n; k++) lists[name].data[i * n + k] = k / 4;
    });
  let moved = 0;
  for (let i = 0; i < now.cells; i++) {
    const of = (name: keyof typeof many) =>
        Array.from(now.lists[name].data.subarray(i * many[name], (i + 1) * many[name]), (v) => 4 * v),
      order = of("cell.taste");
    assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
    assert.deepEqual(
      of("cell.hunger"),
      [0, 1, 2].flatMap((row) => order.map((k) => 4 * row + k)),
    );
    assert.deepEqual(
      of("cell.digests"),
      order.flatMap((k) => [2 * k, 2 * k + 1]),
    );
    assert.deepEqual(of("cell.plain"), [0, 1, 2, 3, 4, 5, 6, 7]);
    if (order.some((k, e) => k !== e)) moved++;
  }
  assert.ok(moved > 0.3 * now.cells, `${moved} of ${now.cells}`);
});
test("what is set below `dies when` is about whoever dies, and about nobody else", async () => {
  const [now] = await after(world({ step: "    fear = 0.25", dies: "energy = 0\n    fear = 7" }), [3], 40);
  assert.ok(now.cells > 0);
  assert.deepEqual([...new Set(now.lists["cell.fear"].data)], [0.25]);
});
