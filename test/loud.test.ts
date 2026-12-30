// What could be misunderstood in silence. Laws mean what they say, or they are refused (wrong.test.ts), or there is a note.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, Mistakes } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import { check, hasBirths, mark, read, write } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything } from "./help.ts";
import { SIGNAL, world } from "./right.ts";
import type { Parts } from "./right.ts";

// --- others on other squares: each part of a sum is about those on its own square, and a formula can be looked at from anywhere
const MASS = "  mass = sum(other.energy)",
  SAME: Record<string, [one: Parts, other: Parts]> = {
    "a sum about two squares": [
      { step: "    fear = sum(other(1, 0).energy + other(2, 0).energy)" },
      { step: "    fear = sum(other(1, 0).energy) + sum(other(2, 0).energy)" },
    ],
    "a sum about several squares, with numbers of one's own": [
      { step: "    fear = sum(other(1, 0).energy - teeth * other(0, 2).age + 2 * other(0, 0).energy)" },
      { step: "    fear = sum(other(1, 0).energy) - sum(teeth * other(0, 2).age) + sum(2 * other.energy)" },
    ],
    "directions of others on two squares": [
      { step: "    speed = 0.1 * tanh(sum(other(1, 0).speed + other(-1, 0).speed))" },
      { step: "    speed = 0.1 * tanh(sum(other(1, 0).speed) + sum(other(-1, 0).speed))" },
    ],
    "just `other` beside another square: the same ones": [
      { step: "    fear = sum(other(1, 0).teeth * fit(skin, other.skin))" },
      { step: "    fear = sum(other(1, 0).teeth * fit(skin, other(1, 0).skin))" },
    ],
    "a formula about others, seen from another square": [
      { cell: MASS, step: "    fear = mass(1, 0) + mass(0, -2)" },
      { step: "    fear = sum(other(1, 0).energy) + sum(other(0, -2).energy)" },
    ],
    "the slope of a formula about others": [
      { cell: MASS, step: "    fear = slope(mass).x" },
      { step: "    fear = (sum(other(1, 0).energy) - sum(other(-1, 0).energy)) / 2" },
    ],
    "a formula about others, added up over squares": [
      { cell: MASS, step: "    fear = sum(mass(there), there within 1)" },
      { step: "    fear = sum(other(there).energy, there within 1)" },
    ],
  };
for (const [what, texts] of Object.entries(SAME))
  test(`${what}: it is the same as when everything is written out`, async () => {
    const marks: string[] = [];
    let state: State | undefined;
    for (const parts of texts) {
      const compiled = compile(world(parts), { side: 32 }),
        w = await openSlowly({ compiled, state: (state ??= anything(compiled, 700)), seed: 5 });
      w.step(3);
      marks.push(await mark(await w.state({ genes: true })));
    }
    assert.equal(marks[0], marks[1]);
  });

// --- arrows without `at`
/** What lies on a square after one, two and three steps, if there has been 1 of everything, and what the cell there has. */
async function after(parts: Parts, names: string[]): Promise<Record<string, number[]>> {
  const compiled = compile(world({ dies: "energy < 0", ...parts }), { side: 32 }),
    lists = Object.fromEntries(compiled.form.map((f) => [f.name, f])),
    of = (where: string) => Object.fromEntries(names.filter((n) => lists[`${where}.${n}`]).map((n): [string, number] => [n, 1])),
    w = await openSlowly({
      compiled,
      state: start(compiled, { side: 32, cells: 1, seed: 1, place: of("place"), cell: { energy: 0.5, ...of("cell") } }),
      seed: 1,
    }),
    out: Record<string, number[]> = {};
  for (let k = 0; k < 3; k++) {
    w.step(1);
    const { lists } = await w.state();
    for (const n of names) {
      const { data, shape } = lists[`place.${n}`] ?? lists[`cell.${n}`],
        row = shape.length > 2 ? shape[2] : 1,
        at = `place.${n}` in lists ? 100 * row : 0;
      (out[n] ??= []).push(...[...data.slice(at, at + row)].map((v) => +Number(v).toFixed(5)));
    }
  }
  return out;
}
test("at places an arrow without `at` takes all but what other arrows bring, in whichever order they are written", async () => {
  const place = `  has a worth 0
  has b worth 0
  has c worth 0
  has d worth 0
  has e worth 0
  has f[3] worth 0
  has g worth 0
  has h worth 0
  a -> nothing
  -> a at 5
  -> b at mod(3 * b, 7)
  b -> nothing
  c -> d at 0.25 * c
  c -> nothing
  -> c at 4
  d -> e(1, 0)
  if time > 1
    f -> nothing
    -> f[1] at 2 + f[0]
  -> g at 3
  g -> h at 2.5
  g -> nothing`;
  assert.deepEqual(await after({ place }, [..."abcdefgh"]), {
    a: [5, 5, 5],
    b: [3, 2, 6],
    c: [4, 4, 4], // a quarter goes to d, and the rest away
    d: [0.25, 1, 1],
    e: [2, 2.25, 3.25],
    f: [...[1, 1, 1], ...[0, 3, 0], ...[0, 2, 0]],
    g: [1.5, 2, 2.5], // two and a half go to h: first what was there, and the rest out of the three that come
    h: [3.5, 6, 8.5],
  });
});
test("a cell gives away everything that it has by then, also what comes in", async () => {
  const cell = "  has load worth 0\n  has store worth 0";
  assert.deepEqual(await after({ cell, step: "    -> load at 5\n    load -> store" }, ["load", "store"]), {
    load: [0, 0, 0],
    store: [7, 12, 17],
  });
  assert.deepEqual(await after({ cell, step: "    -> load at 5\n    load -> store at load" }, ["load", "store"]), {
    load: [5, 5, 5],
    store: [2, 7, 12],
  });
});

// --- notes
/** What `logos check` notes about laws, beside what isn't used. In `{...}` stands a part of a line, and for that its number. */
const NOTES: Record<string, [parts: Parts, note: string | null]> = {
  "a formula that is something else further down": [
    {
      cell: "  remembers partner cell\n  tied = if partner then yes else no",
      step: "    parts_ = tied and chance(10%)\n    if met and not parts_\n      partner = met\n    if tied\n      fear = 1",
    },
    "line {if tied}: `tied` isn't what it was in line {parts_ =} any more, because line {partner = met} has set `partner`. If that isn't meant, set `partner` further down.",
  ],
  "a function that is something else further down, through another formula": [
    {
      cell: "  bold = fear > 1\n  eats(k) = if bold then k else 0",
      step: "    grass -> energy at eats(0.1)\n    fear = fear + 0.1\n    food[0] -> energy at eats(0.2)",
    },
    "line {eats(0.2)}: `eats` isn't what it was in line {eats(0.1)} any more, because line {fear = } has set `fear`. If that isn't meant, set `fear` further down.",
  ],
  "a formula about what a net says": [
    {
      cell: "  remembers push\n  effort = sigmoid(push)",
      step: "    energy -> nothing at 0.01 * effort\n    think with 4 units\n      about grass, 1\n      says push\n    speed = effort * direction(skin)",
    },
    "line {speed =}: `effort` isn't what it was in line {* effort} any more, because line {says push} has set `push`. If that isn't meant, set `push` further down.",
  ],
  "the speed": [
    {
      cell: "  ahead = unit(speed)",
      step: "    here_ = grass(ahead)\n    speed = 0.3 * jitter()\n    fear = here_ - grass(ahead)",
    },
    "line {fear =}: `ahead` isn't what it was in line {here_ =} any more, because line {speed =} has set `speed`. If that isn't meant, set `speed` further down.",
  ],
  "a formula that is only used once something is set": [
    { cell: "  scared = fear > 1", step: "    fear = fear + 0.1\n    if scared\n      speed = jitter()" },
    null,
  ],
  "a formula in the line that sets what it depends on": [
    {
      cell: "  remembers way angle\n  ahead = direction(way)",
      step: "    way = angle(ahead + 0.1 * jitter())\n    speed = 0.3 * ahead",
    },
    null,
  ],
  "a formula in cases that never come together": [
    {
      cell: "  remembers partner cell\n  tied = if partner then yes else no",
      step: "    if met\n      partner = met\n      if tied\n        fear = 1\n    else if tied\n      fear = 2",
    },
    null,
  ],
  "a formula after an `if`, which there is what it was in the case that held": [
    {
      cell: "  remembers partner cell\n  tied = if partner then yes else no",
      step: "    if met\n      partner = met\n      if tied\n        fear = 1\n    if tied\n      fear = 2",
    },
    null,
  ],
  "a number that is new here and old there": [
    { cell: "  remembers lot", step: "    lot = random()\n    wins = met and lot > met.lot\n    if wins\n      fear = 1" },
    "line {wins = met}: here `lot` is new, because line {lot = random()} has set it, and `met.lot` is what it was at the beginning of the step. If both cells are to find the same, set `lot` further down.",
  ],
  "a formula that is new here and old there": [
    {
      cell: "  remembers partner cell\n  tied = if partner then yes else no",
      step: "    if chance(1%)\n      partner = nobody\n    if met and not tied and not met.tied\n      partner = met",
    },
    "line {not met.tied}: here `tied` is new, because line {partner = nobody} has set `partner`, and `met.tied` is what it was at the beginning of the step. If both cells are to find the same, set `partner` further down.",
  ],
  "of the others on a square, too": [
    { cell: "  remembers lot", step: "    lot = random()\n    fear = sum(fit(lot, other.lot))" },
    "line {fear =}: here `lot` is new, because line {lot = random()} has set it, and `other.lot` is what it was at the beginning of the step. If both cells are to find the same, set `lot` further down.",
  ],
  "two numbers from the same time": [
    { cell: "  remembers lot", step: "    if met and lot > met.lot\n      fear = 1\n    lot = random()" },
    null,
  ],
  "an arrow without `at` before something comes in": [
    { place: SIGNAL, cell: "  has load worth 0", step: "    load -> scent\n    -> load at 0.1" },
    "line {load -> scent}: this arrow has no `at`, so it takes all `load`, also what comes in line {-> load at}: in a cell, what comes in counts first. If that is to stay, say how much goes: at load",
  ],
  "an arrow without `at` after something has come in": [
    { place: SIGNAL, cell: "  has load worth 0", step: "    -> load at 0.1\n    load -> scent" },
    null,
  ],
  "an arrow without `at` in another case": [
    { place: SIGNAL, cell: "  has load worth 0", step: "    if fear > 1\n      load -> scent\n    else\n      -> load at 0.1" },
    null,
  ],
  "a condition that never holds": [
    { dies: "energy < 0" },
    "line {dies when}: `energy < 0` is never true. `energy` is never below 0: to ask whether nothing is left, write energy = 0.",
  ],
  "a condition that always holds": [
    { step: "    x = random() < 50\n    if x\n      fear = 1" },
    "line {random()}: `random() < 50` is always true.",
  ],
  "the time at places, which is never 0 there": [
    { place: "  if time = 0\n    -> grass at 1" },
    "line {time = 0}: `time = 0` is never true. At places `time` is 1 in the first step.",
  ],
  "a condition that a knob decides": [
    { top: "knob need from -1 to 1  # how much", cell: "  much = 2 * need", step: "    if energy >= much\n      fear = 1" },
    null,
  ],
  "a condition within a function, which others use in another way": [
    { cell: "  above(a, b) = if a > b then 1 else 0", step: "    fear = above(energy, -1) + above(energy, 1)" },
    null,
  ],
  "a name that nobody uses": [
    { step: "    sped = 0.3 * toward(grass)" },
    "line {sped}: `sped` is never used. Did you mean `speed`?",
  ],
  "a name that is only given below an `if`, and used there": [{ step: "    if energy > 1\n      x = 1\n      fear = x" }, null],
  "what a net says, and nobody uses": [
    { step: "    think with 4 units\n      about grass\n      says push" },
    "line {says push}: `push` is never used.",
  ],
  "something that a dying cell sets": [
    { dies: "energy = 0\n    fear = 1" },
    "line {fear = 1}: whoever dies forgets `fear`, so this changes nothing.",
  ],
  "something that a dying cell sets and gives away": [
    { place: SIGNAL, dies: "energy = 0\n    fear = 0.5 * fear\n    -> scent at sigmoid(fear)" },
    null,
  ],
  "a way that is too long": [
    { step: "    speed = 20 * toward(grass)" },
    "line {speed =}: `20 * toward(grass)` ends after 8 squares: nobody looks, reaches or goes farther.",
  ],
  "angles in degrees": [
    { step: "    speed = 0.3 * direction(90)" },
    "line {speed =}: angles go from 0 to 1 for a full turn, so 90 is more than one. A quarter is 0.25.",
  ],
  "a half turn back": [{ step: "    speed = 0.3 * turned(speed, -0.5)" }, null],
  "a knob of which nobody says what it does": [
    { top: "knob toll from 0 to 1", step: "    energy -> nothing at toll * energy" },
    "line {knob toll}: what does the knob `toll` do? Say it behind it, for whoever turns it: # how fast food comes back",
  ],
  "an amount below 0 that a knob has made": [
    { top: "knob toll from -1 to 0  # how much", step: "    energy -> nothing at toll * energy" },
    "line {at toll}: this amount is never above 0, so nothing ever flows.",
  ],
};
for (const [what, [parts, note]] of Object.entries(NOTES))
  test(`${note ? "there is a note" : "there is no note"}: ${what}`, () => {
    const text = world(parts),
      lines = text.split("\n"),
      notes = compile(text, { side: 64 }).notes.filter((n) => !/`(teeth|skin|door|taste|fear)` is never used\.$/.test(n));
    assert.deepEqual(
      notes,
      note ? [note.replace(/\{([^}]*)\}/g, (_, part) => String(1 + lines.findIndex((l) => l.includes(part))))] : [],
    );
  });

test("nobody has to read thousands of notes", () => {
  const { notes } = compile(world({ step: Array.from({ length: 3000 }, (_, k) => `    a${k} = ${k}`).join("\n") }), { side: 64 });
  assert.equal(notes.length, 41);
  assert.match(notes[40], /^\.\.\. and 2,9\d\d more/);
});
// Not refused, although something like it is
for (const [what, parts] of Object.entries({
  "a chance that a knob makes 0": { top: "knob often from -1 to 1  # how often", step: "    if chance(often)\n      fear = 1" },
  "one's own square left out": {
    step: "    fear = sum(if length(there) > 0 and grass(there) > 0 then grass(there) / length(there) else 0, there within 2)",
  },
  "divided by the way, but never more than 1": {
    step: "    fear = sum(min(1 / length(there), 1) * grass(there), there within 2)",
  },
  "0 / 0 on one's own square": { step: "    speed = 0.1 * tanh(sum(there / length(there) * grass(there), there within 2))" },
  "one's own luck, looked at from elsewhere": {
    cell: "  keen = grass * random()",
    step: "    speed = 0.1 * toward(keen)\n    fear = keen(1, 0)",
  },
  "something kept, passed on in its row up to the last place": {
    place:
      "  has ore[3] kept\n  ore -> ore.next at if 0..2 < 2 then 0.1 * ore else 0\n  ore[1..2] -> ore[0..1] at 0.1 * ore[1..2]",
  },
} as Record<string, Parts>))
  test(`that is right: ${what}`, () => assert.ok(compile(world(parts), { side: 32 })));

// --- time
test("time is counted right after step 16,777,216, when numbers of 24 bits can't tell one step from the next any more", async () => {
  const parts: Parts = {
      place: "  has odd worth 0\n  has fifth worth 0\n  if mod(time, 2) = 1\n    -> odd at 1\n  every 5 steps\n    -> fifth at 1",
      cell: "  remembers a\n  remembers b\n  remembers shift\n  hour = mod(time, 7)",
      step: "    a = a + hour\n    if mod(3 - 2 * time + shift, 9) = 0\n      b = b + 1",
      divides: "    child.teeth = mod(time, 3)",
    },
    count = (from: number, is: (t: number) => number) =>
      Array.from({ length: 40 }, (_, k) => is(from + k)).reduce((s, x) => s + x, 0);
  for (const time of [0, 2 ** 24 - 20, 2 ** 24 + 1, 2 ** 31 + 5]) {
    const compiled = compile(world({ dies: "energy < 0", ...parts }), { side: 32 }),
      state = { ...start(compiled, { side: 32, cells: 1, seed: 1, cell: { energy: 0.5, shift: 4 } }), time },
      w = await openSlowly({ compiled, state, seed: 1 });
    w.step(40);
    const { lists } = await w.state(),
      of = (name: string) => Number(lists[name].data[0]);
    assert.equal(
      of("place.odd"),
      count(time + 1, (t) => t % 2),
    ); // (at places the first step is the next one)
    assert.equal(
      of("place.fifth"),
      count(time + 1, (t) => Number(t % 5 === 0)),
    );
    assert.equal(
      of("cell.a"),
      count(time, (t) => t % 7),
    );
    assert.equal(
      of("cell.b"),
      count(time, (t) => Number((((7 - 2 * t) % 9) + 9) % 9 === 0)),
    );
  }
});
test("nothing divided by nothing is nothing, and never makes an amount", async () => {
  const cell = "  has load worth 0\n  remembers a\n  remembers b\n  remembers c\n  none = max(grass - 100, 0)",
    { a, b, c, load, dirt } = await after(
      {
        place: "  has dirt worth 0\n  gone = max(grass - 100, 0)\n  dirt -> nothing at 0.5 * gone / gone",
        cell,
        step: "    a = none / none\n    b = energy / none\n    c = -energy / none\n    energy -> load at 0.1 * none / none",
      },
      ["a", "b", "c", "load", "dirt"],
    );
  assert.deepEqual([a[0], b[0], c[0]], [0, Math.fround(1e30), -Math.fround(1e30)]);
  assert.deepEqual([load[2], dirt[2]], [1, 1]); // (had energy come out of nothing, the cell would have divided, and its load with it)
});

// --- names
test("whatever name is accepted, a state keeps it apart from the lists that all states have", async () => {
  const laws = (name: string, k: number) =>
      world({
        place: k === 0 ? `  has ${name}` : "",
        cell: ["", `  has ${name}`, `  inherits ${name}`, `  remembers ${name}`][k],
      }),
    isAccepted = (name: string, k: number) => {
      try {
        return !!compile(laws(name, k), { side: 32 });
      } catch (e) {
        if (e instanceof Mistakes) return false;
        throw e;
      }
    },
    /** Lets a world live, and go on from its own state, once with all genes in it and once with births instead. */
    live = async (text: string): Promise<State[]> => {
      const states: State[] = [];
      for (const still of [false, true]) {
        const compiled = compile(text, { side: 32, still }),
          first = start(compiled, { side: 32, cells: 40, seed: 1, place: { grass: 1 }, cell: { energy: 0.95 } }),
          w = await openSlowly({ compiled, state: check(compiled, read(write(first))), seed: 5 });
        w.step(4);
        const state = read(write(await w.state())),
          again = await openSlowly({ compiled, state: check(compiled, state), seed: 5 });
        for (const x of [w, again]) x.step(2);
        assert.equal(await mark(await again.state({ genes: true })), await mark(await w.state({ genes: true })));
        assert.equal(hasBirths(state), still);
        states.push(state);
      }
      return states;
    },
    all = await live(
      world({
        step: "    think with 4 units about grass, 1 says push, tone[2]\n    speed = 0.1 * tanh(push) * direction(tone[1])",
      }),
    ),
    names = [...new Set(all.flatMap(({ lists }) => Object.keys(lists)).flatMap((name) => name.split(".")))];
  for (const name of ["birth", "mother", "key", "units", "words"]) assert.ok(names.includes(name), name);
  for (const k of [0, 1, 2, 3]) {
    const some = names.filter((name) => isAccepted(name, k));
    assert.ok(some.length > 5);
    await live(
      world(
        k === 0
          ? { place: some.map((n) => `  has ${n}`).join("\n") }
          : { cell: some.map((n) => `  ${["", "has", "inherits", "remembers"][k]} ${n}`).join("\n") },
      ),
    );
  }
});
