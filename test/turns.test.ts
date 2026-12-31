// Knobs that somebody turns while a world runs: it goes on as one that is opened from its state with the knobs where they stand now.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { hasBirths, mark } from "../src/state.ts";
import { anything } from "./help.ts";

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
test("knobs can change how much squares tell each other, as long as there is room for it", async () => {
  const laws = (far: number, luck: number) =>
      compile(
        `knob far  from 0 to 3
knob luck from 0 to 1
place
  has ore
  has food[3]
  ore -> ore(there) at 1% * ore * (9 + there.x), there within far
  food -> food(there) at luck * random(3) * food / 20, there within 1.5
  food[0] -> food[1] at 1% * food[0]
cell
  has energy
  each step
    food -> energy at 10% * food
    other.energy -> energy at luck * other.energy / 10
    energy -> ore at 0.05
  divides when energy > 1
  dies when energy = 0
`,
        { side: 32, knobs: { far, luck } },
      ),
    begins = laws(2, 0.5),
    w = await openSlowly({ compiled: begins, state: anything(begins, 100), seed: 5 });
  w.step(5);
  // Fewer squares, nobody bites and nothing depends on luck, and all of it again
  for (const [far, luck] of [
    [1, 0.5],
    [2, 0],
    [1, 0],
    [2, 0.5],
  ]) {
    const other = laws(far, luck),
      right = await openSlowly({ compiled: other, state: { ...(await w.state()), knobs: other.knobs }, seed: 5 });
    assert.ok(other.about.sizes.given <= begins.about.sizes.given);
    await w.turn(other);
    for (const x of [w, right]) x.step(6);
    assert.equal(await mark(await w.state()), await mark(await right.state()), `${far}, ${luck}`);
  }
  await assert.rejects(w.turn(laws(3, 0.5)), /how much room/);
});
