// Single other cells: whom one meets, whom one remembers, what is taken from them, and genes from two parents. (What laws about them mean, and that every card does the same, is proven for the texts in right.ts, closed.ts and cases/.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import type { CompileOptions } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import type { Recipe } from "../src/start.ts";
import { mark, Misfits, read, write } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything, lawsOf, WORLDS } from "./help.ts";
import { world } from "./right.ts";

/** Cells that do nothing but this. */
const still = (cell: string, step: string, more = "") => `
place
  has air
cell
  has energy
${cell}
  each step
${step}
  divides when ${more || "energy < 0"}
  dies when energy = 0
`;
const list = (state: State, name: string): number[] => Array.from(state.lists[`cell.${name}`].data);
async function after(laws: string, state: State, steps: number, how: CompileOptions = {}): Promise<State> {
  const w = await openSlowly({ compiled: compile(laws, { side: state.side, ...how }), state, seed: 5, races: true });
  w.step(steps);
  const out = await w.state({ genes: true });
  w.close();
  return out;
}
const begin = (laws: string, recipe: Partial<Recipe> & { cells: number }) =>
  start(compile(laws, { side: recipe.side ?? 32 }), { side: 32, ...recipe });

// --- meeting
const WHO = still(
  "  inherits name_ word changes 0%\n  remembers other_ word\n  remembers many",
  "    other_ = met.name_\n    many = others",
);
/** Cells with a name of their own each. */
const named = (cells: number, more = {}): State =>
  begin(WHO, { cells, cell: { energy: 1, name_: ({ number }) => number, ...more } });
test("two cells of each square meet, and each meets the one that meets it", async () => {
  const before = named(1500),
    now = await after(WHO, before, 1),
    [name, other, many, at] = ["name_", "other_", "many", "place"].map((of) => list(now, of)),
    square = (k: number) => 32 * Math.floor(at[2 * k + 1]) + Math.floor(at[2 * k]),
    pairs = new Map<number, number>();
  for (let k = 0; k < now.cells; k++) {
    if (!other[k]) continue;
    const it = name.indexOf(other[k]);
    assert.equal(other[it], name[k]);
    assert.notEqual(it, k);
    assert.equal(square(it), square(k));
    pairs.set(square(k), (pairs.get(square(k)) ?? 0) + 1);
  }
  for (let k = 0; k < now.cells; k++) assert.equal(pairs.get(square(k)) ?? 0, many[k] ? 2 : 0);
  assert.ok(new Set(many).size > 4, "crowds of all sizes");
});
test("two squares that look at each other meet, whoever is drawn on each of them, and only those", async () => {
  const laws = still(
      "  inherits name_ word changes 0%\n  remembers right word\n  remembers left word\n  remembers here word\n  remembers same word\n  remembers many",
      "    right = met(1, 0).name_\n    left = met(-1, 0).name_\n    here = met(energy - 1, 0).name_\n    same = met.name_\n    many = others(1, 0)",
    ),
    before = begin(laws, { cells: 1500, cell: { energy: 1, name_: ({ number }) => number } }),
    now = await after(laws, before, 1),
    [name, right, left, here, same, many, at] = ["name_", "right", "left", "here", "same", "many", "place"].map((of) =>
      list(now, of),
    ),
    square = (k: number, dx = 0) => 32 * Math.floor(at[2 * k + 1]) + ((Math.floor(at[2 * k]) + dx) % 32),
    crowds = Map.groupBy(name.keys(), (k) => square(k)),
    drawn = new Set<number>();
  assert.deepEqual(here, same, "no way is the own square");
  for (let k = 0; k < now.cells; k++) {
    if (!right[k]) continue;
    const it = name.indexOf(right[k]);
    assert.equal(left[it], name[k]);
    assert.equal(square(it), square(k, 1));
    assert.ok(!drawn.has(square(k)), "one for each square");
    drawn.add(square(k));
  }
  for (const [at, [one]] of crowds) assert.equal(drawn.has(at), many[one] > 0);
  assert.ok([...crowds.values()].some((all) => all.length > 4));
});
test("whom a cell meets is drawn anew in each step, and nobody is drawn more often than others", async () => {
  const laws = still(
      "  inherits name_ whole within 0 to 3 changes 0%\n  remembers times[4]",
      "    times = times + (if met and 0..3 = met.name_ then 1 else 0)",
    ),
    state = begin(laws, { cells: 4, cell: { energy: 1, name_: ({ number }) => number - 1, place: [5.5, 5.5] } }),
    now = await after(laws, state, 600),
    [name, times] = [list(now, "name_"), list(now, "times")];
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++) {
      const many = times[4 * a + name[b]];
      if (a === b) assert.equal(many, 0);
      else assert.ok(many > 70 && many < 130, `${many} of 600 times`); // (each of the 6 pairs in one of 6 steps)
    }
});
test("what a cell puts into a soup may be a word of the one it meets, and stays where nothing spreads", async () => {
  const laws = `
place
  has marks[word] worth 0
  has air
cell
  has energy
  inherits name_ word changes 0%
  remembers other_ word
  each step
    other_ = met.name_
    -> marks[met.name_] at 0.5
  divides when energy < 0
  dies when energy = 0
`,
    now = await after(laws, begin(laws, { cells: 1500, cell: { energy: 1, name_: ({ number }) => number } }), 1),
    [other, at] = [list(now, "other_"), list(now, "place")],
    [words, amounts] = ["words", "amounts"].map((of) => now.lists[`place.marks.${of}`].data);
  let met = 0;
  for (let k = 0; k < now.cells; k++) {
    if (!other[k]) continue;
    const from = 15 * (32 * Math.floor(at[2 * k + 1]) + Math.floor(at[2 * k])),
      place = words.subarray(from, from + 15).indexOf(other[k]);
    assert.ok(place >= 0, `${other[k]} isn't there`);
    assert.equal(amounts[from + place], 32768);
    met++;
  }
  assert.ok(met > 500);
  assert.equal(words.filter(Boolean).length, met);
});
test("two cells with the same key can't be told apart, so on their square nobody meets", async () => {
  const at = [1, 1, 1, 7, 7, 9, 9, 9, 20],
    state = named(at.length, {
      place: ({ number }: { number: number }) => [at[number - 1] + number / 10, 3.5],
      key: ({ number }: { number: number }) => [5, 5, 9, 7, 7, 3, 4, 11, 12][number - 1],
    }),
    now = await after(WHO, state, 1),
    [key, other] = [list(now, "key"), list(now, "other_")],
    of = (k: number) => other.filter((_, i) => key[i] === k).map(Boolean);
  assert.deepEqual([of(5), of(9), of(7), of(12)], [[false, false], [false], [false, false], [false]]);
  assert.equal([3, 4, 11].filter((k) => of(k)[0]).length, 2);
});

// --- remembering
const CHAIN = still(
  "  remembers front cell\n  remembers far\n  remembers has_ flag",
  "    far = distance(front)\n    has_ = front\n    speed = (if age < 1 then 0 else 1) * direction(0)",
);
test("a recipe can say whom cells remember", () => {
  const { lists } = begin(CHAIN, { cells: 5, cell: { energy: 1, front: ({ number }) => number - 1 } });
  assert.deepEqual([...lists["cell.front"].data], [0, 1, 2, 3, 4]);
  assert.deepEqual([...begin(CHAIN, { cells: 3, cell: { energy: 1 } }).lists["cell.front"].data], [0, 0, 0]);
});
test("whoever is more than 8 squares away is forgotten, around the edges, too", async () => {
  const x = [1, 9, 9.5, 31, 23, 22.5],
    state = begin(CHAIN, {
      cells: 6,
      cell: {
        energy: 1,
        front: ({ number }) => (number > 1 ? 1 : 2),
        place: ({ number }) => [x[number - 1], 4],
      } as Recipe["cell"],
    }),
    now = await after(CHAIN, state, 1),
    has = new Map(list(now, "place").flatMap((v, k) => (k % 2 ? [] : [[v, list(now, "far")[k / 2]]])));
  assert.deepEqual(
    x.map((v) => has.get(v)),
    [8, 8, 0, 2, 0, 0],
  );
});
test("whom another one remembers is known, but for oneself and for whoever is too far away", async () => {
  const laws = still(
      "  remembers front cell\n  remembers third cell\n  remembers fourth cell\n  remembers rich\n  heart = if front.energy > 1.5 then front else nobody",
      "    third = front.front\n    fourth = front.front.front\n    rich = front.front.energy + 10 * front.heart.energy",
    ),
    MANY = 400,
    before = begin(laws, {
      cells: MANY,
      cell: {
        energy: { from: 1, to: 2 },
        // Most hold on to one of the next cells in the list; they lie in lines, so some of these are near and some aren't
        front: ({ number, random }) =>
          random() < 0.1 ? 0 : ((number - 1 + (random() < 0.5 ? 1 : -1) * (1 + Math.floor(7 * random())) + MANY) % MANY) + 1,
        place: ({ number, random }) => [(1.3 * number) % 32, (2 * Math.floor((1.3 * number) / 32) + random()) % 32],
      } as Recipe["cell"],
    }),
    now = await after(laws, before, 1),
    [front, energy, at] = ["front", "energy", "place"].map((name) => list(before, name)),
    order = list(now, "key").map((key) => list(before, "key").indexOf(key)), // which cell of the first state it is
    back = new Map(order.map((k, i) => [k, i + 1])),
    round = (d: number) => d - 32 * Math.round(d / 32),
    far = (a: number, b: number) => Math.hypot(round(at[2 * a] - at[2 * b]), round(at[2 * a + 1] - at[2 * b + 1])),
    /** Whom this one remembers when the step begins. Counted from 0, or -1. */
    holds = (k: number) => (k < 0 || !front[k] || front[k] - 1 === k || far(k, front[k] - 1) > 8 ? -1 : front[k] - 1),
    seen = (me: number, it: number) => (it < 0 || it === me || far(me, it) > 8 ? -1 : it);
  let [some, me, away] = [0, 0, 0];
  order.forEach((k, i) => {
    const third = seen(k, holds(holds(k))),
      fourth = seen(k, holds(third)),
      heart = holds(k) < 0 ? -1 : seen(k, energy[holds(holds(k))] > 1.5 ? holds(holds(k)) : -1);
    assert.equal(list(now, "third")[i], back.get(third) ?? 0);
    assert.equal(list(now, "fourth")[i], back.get(fourth) ?? 0);
    assert.ok(Math.abs(list(now, "rich")[i] - (energy[third] ?? 0) - 10 * (energy[heart] ?? 0)) < 1e-5);
    if (third >= 0) some++;
    else if (holds(holds(k)) === k) me++;
    else if (holds(holds(k)) >= 0) away++;
  });
  assert.ok(
    some > 100 && me > 3 && away > 20,
    `${some} know a third one, ${me} are remembered themselves, ${away} are too far away`,
  );
});
test("whoever dies is forgotten, also if somebody is born in its place at once", async () => {
  const laws = still(
      "  remembers front cell\n  inherits old whole within 0 to 1 changes 0%\n  inherits teeth[3] changes 0%",
      "    if old = 1 and age = 2\n      energy -> nothing",
      "age = 3 and old = 0\n    child.old = 0",
    ),
    state = begin(laws, {
      cells: 600,
      cell: {
        energy: 1,
        old: ({ number }) => number % 2,
        front: ({ number }) => (number % 2 ? 0 : number - 1),
        place: ({ number }) => [5 + (number % 7), 5],
      } as Recipe["cell"],
    });
  for (const still of [false, true])
    for (const [steps, tied] of [
      [2, 300],
      [3, 0],
      [4, 0],
    ]) {
      const now = await after(laws, state, steps, { still }),
        front = list(now, "front").filter(Boolean);
      assert.equal(front.length, tied, `after ${steps} steps`);
      if (steps === 4) assert.ok(now.cells > 300, "somebody is born");
    }
});
test("a mother and her daughter know each other from the beginning, and later nobody else is taken for one of them", async () => {
  const laws = still(
      "  remembers mother cell\n  remembers child_ cell\n  remembers name_\n  remembers hers\n  remembers its",
      "    if age < 1\n      name_ = floor(1e6 * random())\n    if age = 1\n      hers = mother.name_\n    if hers > 0 and mother and mother.name_ != hers\n      its = its + 1\n    energy -> nothing at (if chance(20%) then 1 else 0) * energy\n    air -> energy at 0.2 * air",
      "energy > 0.2 and age > 1 and not child_\n    child.mother = me\n    child.child_ = nobody\n    child.hers = 0\n    child_ = child",
    ).replace("  has air\n", "  has air\n  -> air at 0.3 * max(1 - air, 0)\n"),
    state = begin(laws, { cells: 800, place: { air: 1 }, cell: { energy: 1 } }),
    marks = new Set<string>();
  for (const still of [false, true]) {
    const now = await after(laws, state, 60, { still });
    assert.ok(now.cells > 200 && list(now, "mother").filter(Boolean).length > 40, `${now.cells} cells`);
    assert.equal(Math.max(...list(now, "its")), 0);
    marks.add(await mark(now));
  }
  assert.equal(marks.size, 1);
});
/** Laws with all of it: ties, meetings, bites, daughters, genes from two. */
const ALL = lawsOf("threads")
  .replace(
    "  each step\n",
    "  inherits skin angle\n  each step\n    met.energy -> energy at 5% * fit(skin, met.skin) * met.energy\n",
  )
  .replace("    back = child\n", "    back = child\n    child inherits 50% from met\n");
/** With so little memory that there are only places for so many cells. */
function tight(laws: string, places: number, how: CompileOptions): CompileOptions {
  let { memory } = compile(laws, { side: 32, ...how }).about;
  while (compile(laws, { side: 32, ...how, memory }).about.cells > places) memory -= 2000;
  return { ...how, memory };
}
test("a world that is put down on the way goes on in the same way, whatever memory it has and however its cells lie there", async () => {
  const state = start(compile(ALL, { side: 32 }), { side: 32, cells: 60, seed: 2, place: { food: 0.8 }, cell: { energy: 0.8 } }),
    whole = await mark(await after(ALL, state, 90)),
    ways = [{}, { still: true }, tight(ALL, 1200, {}), tight(ALL, 700, { still: true })];
  for (const [k, a] of ways.entries()) {
    const half = read(write(await after(ALL, state, 41, a))),
      b = ways[(k + 1) % 4];
    assert.ok(list(half, "front").filter(Boolean).length > 50);
    assert.equal(await mark(await after(ALL, half, 49, b)), whole, JSON.stringify([a, b]));
  }
});
test("in which order cells lie in a state makes no difference, if their numbers go along", async () => {
  const state = await after(
      ALL,
      start(compile(ALL, { side: 32 }), { side: 32, cells: 60, seed: 2, place: { food: 0.8 }, cell: { energy: 0.8 } }),
      20,
    ),
    n = state.cells,
    turned: State = {
      ...state,
      lists: Object.fromEntries(
        Object.entries(state.lists).map(([name, l]) => {
          if (!name.startsWith("cell.")) return [name, l];
          const row = l.data.length / n,
            data = l.data.slice();
          for (let i = 0; i < n; i++) data.set(l.data.subarray(i * row, (i + 1) * row), (n - 1 - i) * row);
          if (["cell.front", "cell.back"].includes(name)) for (let i = 0; i < n; i++) data[i] = data[i] && n + 1 - data[i];
          return [name, { ...l, data }];
        }),
      ),
    };
  assert.equal(await mark(await after(ALL, turned, 30)), await mark(await after(ALL, state, 30)));
});
test("refused: whoever remembers itself, or somebody who isn't there", () => {
  const compiled = compile(CHAIN, { side: 32 }),
    refuses = (front: number[], words: RegExp) =>
      assert.throws(
        () => start(compiled, { side: 32, cells: 3, cell: { energy: 1, front: ({ number }) => front[number - 1] } }),
        (e) => e instanceof Misfits && words.test(e.message),
      );
  refuses([0, 2, 0], /`cell.front`: cell 1 remembers itself/);
  refuses([0, 0, 4], /`cell.front`: cell 2 remembers the cell with the number 4, and there are 3/);
});

// --- genes from two parents
test("half of the genes come from each parent, of a table each row as a whole", async () => {
  const laws = still(
      "  inherits one[3] within 0 to 1 changes 0%\n  inherits two[4][3] within 0 to 1 changes 0%\n  inherits three within 0 to 1 changes 0%\n  inherits kind whole within 0 to 1 changes 0%",
      "    speed = (0, 0)",
      "age = 1 and kind = 0 and met\n    child inherits 50% from met\n    child.kind = 1",
    ),
    // Two on each square: with one of them all genes are 0, with the other one 1
    state = begin(laws, {
      cells: 1000,
      cell: {
        ...{ energy: 1, kind: ({ number }) => number % 2 },
        ...Object.fromEntries(
          [3, 12, 1].map((n, k) => [
            ["one", "two", "three"][k],
            ({ number }: { number: number }) => (n > 1 ? Array(n).fill(number % 2) : number % 2),
          ]),
        ),
        place: ({ number }) => [Math.floor((number - 1) / 2) % 32, Math.floor((number - 1) / 64)].map((v) => v + 0.5),
      } as Recipe["cell"],
    });
  for (const still of [false, true]) {
    const now = await after(laws, state, 1, { still }),
      age = list(now, "age"),
      [one, two, three] = ["one", "two", "three"].map((name) => list(now, name)),
      units: number[][] = [];
    for (let k = 0; k < now.cells; k++)
      if (!age[k]) {
        const rows = [
          one.slice(3 * k, 3 * k + 3),
          ...[0, 1, 2, 3].map((r) => two.slice(12 * k + 3 * r, 12 * k + 3 * r + 3)),
          [three[k]],
        ];
        for (const row of rows)
          assert.ok(
            row.every((v) => v === row[0]),
            "a row goes as a whole",
          );
        units.push(rows.map((row) => row[0]));
      }
    assert.equal(units.length, 500);
    for (let u = 0; u < 6; u++) {
      const share = units.filter((all) => all[u]).length / 500;
      assert.ok(Math.abs(share - 0.5) < 0.1, `part ${u}: ${share}`);
      if (u) assert.ok(Math.abs(units.filter((all) => all[u] === all[0]).length / 500 - 0.5) < 0.1, "each by itself");
    }
  }
});
test("whoever has just died passes nothing on", async () => {
  const laws = still(
      "  inherits one within 0 to 1 changes 0%\n  remembers bitten",
      "    if one = 0 and age = 1\n      met.energy -> nothing",
      "age = 2 and one = 0\n    child inherits 100% from met",
    ),
    state = begin(laws, {
      cells: 200,
      cell: {
        energy: 1,
        one: ({ number }) => number % 2,
        place: ({ number }) => [Math.floor((number - 1) / 2) % 32, Math.floor((number - 1) / 64)].map((v) => v + 0.5),
      } as Recipe["cell"],
    });
  for (const still of [false, true]) {
    const now = await after(laws, state, 2, { still });
    assert.deepEqual([now.cells, Math.max(...list(now, "one"))], [200, 0]);
  }
});
test("with two parents births don't say enough, so states hold all genes", async () => {
  const text = (more: string) =>
      still("  inherits one[100], two[100]", "    speed = 0.1 * jitter()", `energy > 0.5 and chance(5%)${more}`),
    [alone, both] = ["", "\n    child inherits 50% from met"].map((more) => compile(text(more), { side: 32 }));
  assert.ok(alone.about.still && both.about.still);
  assert.deepEqual([alone.about.births, both.about.births], [true, false]);
  const w = await openSlowly({ compiled: both, state: anything(both, 200), seed: 1 });
  w.step(20);
  assert.ok("cell.one" in (await w.state()).lists);
});

// --- what it costs
test("whoever has nothing to do with it pays nothing, and nobody needs more buffers for it", () => {
  for (const name of WORLDS) {
    const { files, about } = compile(lawsOf(name), { side: 64 });
    for (const code of Object.values(files)) assert.ok(!/fn (told|met_by|tended|follow|parent)\(/.test(code), name);
    assert.ok(!("follow" in about.passes));
  }
  const { about } = compile(world({ cell: "  remembers boss cell", step: "    boss = met\n    fear = met.energy + boss.fear" }), {
    side: 64,
  });
  assert.equal(about.needs.maxStorageBuffersPerShaderStage, 8);
});
