// Running worlds: steps, counting, room, chance, and what is said when something can't go on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import { hasBirths, mark } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything } from "./help.ts";
import { world } from "./right.ts";

test("one step after the other, or many at once: the same", async () => {
  const compiled = compile(world({ step: "    speed = 0.3 * jitter()" }), { side: 32 }),
    state = anything(compiled, 200),
    [a, b] = await Promise.all([1, 2].map(() => openSlowly({ compiled, state })));
  a.step(37);
  for (let k = 0; k < 37; k++) b.step(1);
  assert.deepEqual([a.time, b.time], [37, 37]);
  assert.equal(await mark(await a.state({ genes: true })), await mark(await b.state({ genes: true })));
  assert.equal(await a.count(), (await a.state({ genes: true })).cells);
});
test("there are never more cells than room, except for a few by chance", async () => {
  const compiled = compile(world({ top: "world\n  room = 0.5", place: "  -> grass at 1", step: "    grass -> energy" }), {
      side: 32,
    }),
    w = await openSlowly({ compiled, state: anything(compiled, 100) });
  let most = 0;
  for (let k = 0; k < 60; k++) {
    w.step(1);
    most = Math.max(most, await w.count());
  }
  assert.ok(
    most > 500 && most <= compiled.about.most,
    `${most} cells, room for ${compiled.about.room}, ${compiled.about.most} at most`,
  );
});
test("if births find no place in memory, that is said, not hidden", async () => {
  // All die after two steps, and leave places in memory that are only free after sorting
  const laws = `world
  room = 1
place
  has grass
  -> grass at 1
cell
  has energy
  each step
    grass -> energy
  divides when age = 0 or age = 1
    energy -> child.energy at 0.5 * energy
  dies when age > 0
`,
    compiled = compile(laws, { side: 32 }),
    w = await openSlowly({ compiled, state: start(compiled, { cells: 900, cell: { energy: 1 } }) });
  w.step(14);
  await assert.rejects(w.count(), /found no place in memory/);
  await assert.rejects(w.state({ genes: true }), /found no place in memory/);
});
test("without mutations genes stay as they are, whatever the laws say", async () => {
  const compiled = compile(world({ top: "world\n  mutation = 90%", cell: "  inherits often changes 90%" }), { side: 32 }),
    recipe = { cells: 100, cell: { energy: 3, teeth: 0.5, often: 0.25, door: 7, skin: 0.125 } },
    state = start(compiled, recipe),
    genes = ["cell.teeth", "cell.often", "cell.door", "cell.skin"];
  for (const mutations of [false, true]) {
    const w = await openSlowly({ compiled, state, mutations });
    w.step(4);
    const { lists, cells } = await w.state({ genes: true });
    assert.ok(cells > 200);
    for (const name of genes) assert.equal(new Set(lists[name].data).size === 1, !mutations, name);
  }
});
test("genes change as often as the laws say", async () => {
  // All energy goes to the daughter, who is born once, from the first cells
  const compiled = compile(
      world({
        top: "world\n  room = 8\n  mutation = 10% by 0.1",
        cell: "  inherits often changes 50%\n  inherits never changes 0%\n  inherits legs whole within 0 to 9\n  inherits lock word",
        divides: "    energy -> child.energy at 0",
      }),
      { side: 32 },
    ),
    first = { teeth: 0.5, often: 0.25, never: 0.75, legs: 5, lock: 0, door: 0, skin: 0.5 },
    w = await openSlowly({ compiled, state: start(compiled, { cells: 4000, cell: { energy: 1.5, ...first } }) });
  w.step(1);
  const { lists, cells } = await w.state({ genes: true }),
    age = lists["cell.age"].data,
    born = Array.from(age.keys()).filter((i) => age[i] === 0),
    changed = (name: string) =>
      born.filter((i) => lists[`cell.${name}`].data[i] !== first[name as keyof typeof first]).length / born.length,
    near = (name: string, share: number) =>
      assert.ok(Math.abs(changed(name) - share) < 0.03, `${name}: ${changed(name)}, not ${share}`);
  assert.equal(cells, 8000);
  assert.equal(born.length, 4000);
  near("teeth", 0.1);
  near("often", 0.5);
  near("never", 0);
  near("legs", 0.4); // whole numbers change four times as often, because they only go one step
  near("lock", 0.1);
  near("skin", 1); // angles drift
  for (const i of born) {
    assert.ok([4, 5, 6].includes(lists["cell.legs"].data[i]));
    const lock = lists["cell.lock"].data[i];
    assert.equal(lock & (lock - 1), 0); // one bit at most
    assert.ok(Math.abs(lists["cell.teeth"].data[i] - 0.5) <= 0.1);
  }
});
test("rows trade places in all genes that belong to them", async () => {
  const compiled = compile(
      world({
        top: "world\n  room = 8\n  mutation = 0%\n  swap = 50%",
        cell: "  inherits hunger[food]\n  inherits long[4]",
        divides: "    energy -> child.energy at 0",
      }),
      { side: 32 },
    ),
    w = await openSlowly({
      compiled,
      state: start(compiled, {
        cells: 2000,
        cell: { energy: 1.5, taste: [1, 2, 3, 4], hunger: [5, 6, 7, 8], long: [1, 2, 3, 4] },
      }),
    });
  w.step(1);
  const { lists, cells } = await w.state({ genes: true }),
    of = (name: string, i: number) => Array.from(lists[name].data.subarray(4 * i, 4 * i + 4));
  let traded = 0;
  for (let i = 0; i < cells; i++) {
    const taste = of("cell.taste", i);
    assert.deepEqual(of("cell.long", i), [1, 2, 3, 4]); // it has four numbers, too, but they belong to nothing
    assert.deepEqual(
      of("cell.hunger", i),
      taste.map((v) => v + 4),
    );
    assert.deepEqual([...taste].sort(), [1, 2, 3, 4]);
    const odd = taste.filter((v, k) => v !== k + 1).length;
    assert.ok(odd === 0 || odd === 2);
    if (odd) traded++;
  }
  assert.ok(Math.abs(traded / 2000 - 0.5) < 0.05, `${traded} of 2000`);
});
test("no pictures without a format", async () => {
  const compiled = compile(world({}), { side: 32 }),
    w = await openSlowly({ compiled, state: anything(compiled, 10) });
  assert.throws(() => w.draw({ target: {} as GPUTextureView, width: 1, height: 1, x: 0, y: 0, zoom: 1 }), /without a format/);
});
/** Laws compiled for so little memory that there are about so many places for cells. */
function tight(laws: string, places: number) {
  const { about } = compile(laws, { side: 32 });
  for (let memory = about.memory; ; memory -= 1000) {
    const small = compile(laws, { side: 32, memory });
    assert.ok(small.about.memory <= memory);
    if (small.about.cells <= places) return small;
  }
}
test("with less memory a world is the same, as long as its cells find room", async () => {
  const laws = world({ step: "    speed = 0.3 * jitter()\n    energy -> nothing at 0.02" }),
    usual = compile(laws, { side: 32 }),
    small = tight(laws, 1100),
    state = anything(usual, 100),
    marks: string[] = [];
  assert.ok(small.about.cells > 1000 && usual.about.cells > 2000);
  assert.equal(small.about.room, usual.about.room);
  for (const compiled of [usual, small]) {
    const w = await openSlowly({ compiled, state, seed: 3 });
    w.step(60);
    marks.push(await mark(await w.state({ genes: true })));
  }
  assert.equal(marks[0], marks[1]);
  assert.equal(compile(laws, { side: 32, memory: 1e9 }).about.cells, usual.about.cells);
});
test("if they don't, that is said", async () => {
  const laws = world({ step: "    grass -> energy", place: "  -> grass at 1" }),
    usual = compile(laws, { side: 32 }),
    small = tight(laws, 300),
    w = await openSlowly({ compiled: small, state: anything(usual, 100) });
  w.step(30);
  await assert.rejects(w.count(), /memory for [0-9,]+ cells of this world, and now there are more/);
  await assert.rejects(
    openSlowly({ compiled: small, state: anything(usual, small.about.cells + 1) }),
    /on this device there is memory for/,
  );
});

test("when two substances trade places, whatever belongs to them goes along, in nets, too", async () => {
  const laws = `world
  room = 4
  mutation = 0%
  swap = 50%
place
  has matter[4]
  has stone[3]
cell
  has energy
  inherits taste[matter]
  inherits other_[stone]
  inherits holds[14]
  remembers open[matter]
  remembers push
  each step
    think with 5 units about matter, energy, slope(matter), sum(other_ * stone + taste[0]) through holds >= 0
      says open[matter], push
  divides when age = 1
  dies when energy < 0
`,
    MANY = 120,
    /** The genes of cell i, a row for each list. If a and b trade places, from which place comes what stands at k? */
    genesOf = ({ lists }: State, i: number, [a, b] = [0, 0]) => {
      const other = (k: number) => (k === a ? b : k === b ? a : k),
        sense = (k: number) => (k < 4 ? other(k) : k > 4 && k < 13 ? 5 + 2 * other((k - 5) >> 1) + ((k - 5) & 1) : k),
        said = (r: number) => (r < 4 ? other(r) : r),
        row = (name: string, many: number, from = (k: number) => k) =>
          Array.from({ length: many }, (_, k) => lists[name].data[i * many + from(k)]);
      return JSON.stringify([
        row("cell.taste", 4, other),
        row("cell.other_", 3),
        row("cell.holds", 14, sense),
        row("cell.net.senses", 5 * 14, (k) => k - (k % 14) + sense(k % 14)),
        row("cell.net.loops", 25),
        row("cell.net.says", 5 * 5, (k) => 5 * said(Math.floor(k / 5)) + (k % 5)),
        row("cell.net.bias", 5, said),
      ]);
    },
    marks: string[] = [];
  for (const still of [false, true]) {
    const compiled = compile(laws, { side: 32, still }),
      w = await openSlowly({ compiled, state: start(compiled, { cells: MANY, cell: { energy: 1 } }) }),
      first = await w.state({ genes: true }); // as the card has it, with genes rounded
    w.step(1);
    const now = await w.state({ genes: true }),
      mothers = new Set(Array.from({ length: MANY }, (_, i) => genesOf(first, i))),
      traded = new Set(
        [0, 1, 2, 3].flatMap((a) =>
          [0, 1, 2, 3].filter((b) => b > a).flatMap((b) => Array.from({ length: MANY }, (_, i) => genesOf(first, i, [a, b]))),
        ),
      );
    let same = 0,
      other = 0;
    for (let i = 0; i < now.cells; i++) {
      const its = genesOf(now, i);
      if (mothers.has(its)) same++;
      else if (traded.has(its)) other++;
      else assert.fail(`the genes of cell ${i} are neither those of a mother nor those with two substances exchanged`);
    }
    assert.equal(now.cells, 2 * MANY);
    assert.ok(other > 0.35 * MANY && other < 0.65 * MANY, `${other} of ${MANY}`);
    assert.equal(same + other, 2 * MANY);
    marks.push(await mark(now));
  }
  assert.equal(marks[0], marks[1]);
});

// ---------- other numbers while a world runs

const KNOBS = `knob gone  from 0% to 50%
knob flows from 0% to 400%
knob eats  from 0 to 1
knob pace  from 0 to 1
knob odd   from 0% to 50%
knob most  from 1 to 8
`,
  STAND = { gone: "3%", flows: "100%", eats: 0.1, pace: 0.3, odd: "2%", most: 4 },
  KNOBBED = `${KNOBS}
world
  mutation = odd by 0.1
place
  has grass  fades gone
  has smell  worth 0, fades 10%, spreads flows
  has soup[word]
  -> grass at 0.05
cell
  has energy
  inherits taste
  inherits door word
  remembers fear
  each step
    grass -> energy at eats * grass
    energy -> nothing at 0.01
    -> smell at 0.1 * taste^2
    fear = fear * (1 - eats) + smell
    speed = pace * tanh(taste * slope(smell)) + 0.1 * jitter()
  divides when energy > 1
  dies when energy = 0
show
  cells by eats * taste
  places by smell / most
`;
for (const still of [false, true])
  test(`turned while it runs, a world goes on as one that is opened from its state${still ? ", if cells stay where they are, too" : ""}`, async () => {
    const laws = (other: Record<string, string>) => compile(KNOBBED, { side: 32, still, knobs: { ...STAND, ...other } }),
      begins = laws({}),
      w = await openSlowly({ compiled: begins, state: anything(begins, 150), seed: 5 });
    w.step(21);
    // One after the other: what fades, how far something spreads (in more rounds), what cells do, and how often genes change
    for (const set of [{ gone: "20%" }, { flows: "400%" }, { eats: "0.4", pace: "0.9" }, { odd: "50%" }, {}]) {
      const other = laws(set as Record<string, string>),
        state = await w.state();
      await assert.rejects(openSlowly({ compiled: other, state, seed: 5 }), /The laws were compiled with `/);
      const right = await openSlowly({ compiled: other, state: { ...state, knobs: other.knobs }, seed: 5 });
      await w.turn(other);
      const turned = await w.state();
      assert.deepEqual(turned.knobs, other.knobs);
      assert.equal(hasBirths(turned), still);
      for (const many of [1, 18]) {
        w.step(many);
        right.step(many);
        const [a, b] = [await w.state({ genes: true }), await right.state({ genes: true })];
        assert.ok(a.cells > 100);
        assert.equal(await mark(a), await mark(b), `${JSON.stringify(set)}, ${many} steps later`);
      }
    }
  });
test("whoever moves a slider through many places leaves only those under which somebody was born", async () => {
  const laws = (odd: number) => compile(KNOBBED, { side: 32, still: true, knobs: { ...STAND, odd } }),
    w = await openSlowly({ compiled: laws(0.1), state: anything(laws(0.1), 150), seed: 5 });
  w.step(20);
  for (let k = 0; k < 60; k++) await w.turn(laws(0.1 + k / 200));
  w.step(20);
  const state = await w.state(),
    all = await w.state({ genes: true });
  assert.deepEqual([hasBirths(state), state.past!.length, state.past!.at(-1)!.knobs!.odd], [true, 2, 0.1 + 59 / 200]);
  const again = await openSlowly({ compiled: compile(KNOBBED, { ...state, still: true }), state });
  assert.equal(await mark(await again.state({ genes: true })), await mark(all));
});
test("knobs that have no say in how genes are copied leave births as they are, also if they stand in the settings", async () => {
  const many = KNOBBED.replace("  has soup", "  has scents[9]  fades gone, spreads flows\n  has soup"),
    laws = (gone: number) => compile(many, { side: 32, still: true, knobs: { ...STAND, gone } }),
    w = await openSlowly({ compiled: laws(0.1), state: anything(laws(0.1), 150), seed: 5 });
  assert.notDeepEqual(laws(0.1).about.settings, laws(0.2).about.settings);
  assert.doesNotMatch(laws(0.1).files.births.replace(/^struct Settings.*$/m, ""), /\bp\.(?!seed|rate|none)/);
  for (let k = 0; k < 40; k++) {
    w.step(5);
    await w.turn(laws(0.1 + k / 100));
  }
  const state = await w.state(),
    again = await openSlowly({ compiled: compile(many, { ...state, still: true }), state });
  assert.deepEqual([hasBirths(state), state.past!.length], [true, 1]);
  assert.ok(state.lists["birth.mother"].data.length > 20);
  assert.equal(await mark(await again.state({ genes: true })), await mark(await w.state({ genes: true })));
});
test("a state has the knobs of the moment that it shows, also if somebody turns one before it is there", async () => {
  for (const still of [false, true]) {
    const laws = (pace: number) => compile(KNOBBED, { side: 32, still, knobs: { ...STAND, pace } }),
      w = await openSlowly({ compiled: laws(0.1), state: anything(laws(0.1), 100), seed: 5 });
    w.step(5);
    const before = w.state(),
      turned = w.turn(laws(0.9)).then(() => w.step(5));
    assert.deepEqual([(await before).knobs.pace, (await before).time], [0.1, 5]);
    await turned;
    assert.deepEqual([(await w.state()).knobs.pace, (await w.state()).time], [0.9, 10]);
  }
});
test("a world runs on while others are made ready for it, and gets the last ones", async () => {
  const laws = (pace: number) => compile(KNOBBED, { side: 32, knobs: { ...STAND, pace } }),
    state = anything(laws(0), 100),
    [w, right] = await Promise.all([1, 2].map(() => openSlowly({ compiled: laws(0), state, seed: 5 }))),
    turns = [0.2, 0.4, 0.9].map((pace) => w.turn(laws(pace)));
  w.step(3);
  await Promise.all(turns);
  right.step(3);
  await right.turn(laws(0.9));
  for (const x of [w, right]) x.step(5);
  assert.equal(await mark(await w.state()), await mark(await right.state()));
});
test("laws that need another place for something can't take over a world that runs, and it stays as it is", async () => {
  const knobs = STAND,
    compiled = compile(KNOBBED, { side: 32, knobs }),
    state = anything(compiled, 100),
    [w, right] = await Promise.all([1, 2].map(() => openSlowly({ compiled, state, seed: 5 })));
  for (const [other, why] of [
    [compile(KNOBBED, { side: 64, knobs }), /how large the world is/],
    [compile(KNOBBED.replace("  remembers fear", "  remembers fear\n  remembers joy"), { side: 32, knobs }), /what there is/],
    [compile(KNOBBED.replace("inherits taste", "inherits taste within 0 to 1"), { side: 32, knobs }), /in which bounds/],
    [compile(KNOBBED.replace("  mutation", "  room = 3\n  mutation"), { side: 32, knobs }), /how much room/],
  ] as const)
    await assert.rejects(w.turn(other), why);
  for (const x of [w, right]) x.step(5);
  assert.equal(await mark(await w.state()), await mark(await right.state()));
});
