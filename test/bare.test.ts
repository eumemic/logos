// What isn't there needn't be said: a world can do without cells, or without anything at places, and cells can do without dividing and dying. Then it is as if there were something that does nothing, but nobody pays for that. (That programs do what such laws mean, and that every card does the same, is proven for the texts in cases/.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { Mistakes } from "../src/laws.ts";
import { openSlowly } from "../src/software.ts";
import { resized, start } from "../src/start.ts";
import { isPlain, mark, Misfits, misfits, read, write } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything, lawsOf, SIDE } from "./help.ts";

const LAND = ["land", "dyes", "tide"], // nobody lives there
  AIR = ["air", "birds", "dancers"], // nothing lies there
  IDLE = "\ncell\n  has nothing_at_all\n  divides when no\n  dies when no\n",
  EMPTY = "place\n  has nothing_here\n",
  small = (laws: string) => compile(laws, { side: SIDE }),
  /** The same with a part that does nothing. */
  full = (name: string) => (LAND.includes(name) ? lawsOf(name).trimEnd() + IDLE : EMPTY + lawsOf(name));
/** Only some lists of a state. */
const only = (state: State, part: "place." | "cell."): State["lists"] =>
  Object.fromEntries(Object.entries(state.lists).filter(([name]) => name.startsWith(part)));
/** What is wrong with it, or null. */
const refused = (f: () => unknown): string | null => {
  try {
    f();
    return null;
  } catch (e) {
    if (e instanceof Mistakes || e instanceof Misfits) return e.message;
    throw e;
  }
};

for (const name of [...LAND, ...AIR])
  test(`${name}: what isn't there makes no difference`, async () => {
    const part = LAND.includes(name) ? "place." : "cell.",
      other = small(full(name)),
      some = anything(other, 200),
      bare = small(lawsOf(name)),
      w = await openSlowly({ compiled: other, state: some, seed: 5 }),
      v = await openSlowly({
        compiled: bare,
        state: { ...some, cells: part === "cell." ? 200 : 0, lists: only(some, part) },
        seed: 5,
        races: true,
      });
    for (const many of [1, 20]) {
      w.step(many);
      v.step(many);
      const [a, b] = [await w.state({ genes: true }), await v.state({ genes: true })];
      assert.deepEqual(Object.keys(b.lists).sort(), Object.keys(only(a, part)).sort());
      for (const [list, { data }] of Object.entries(b.lists))
        assert.deepEqual(data, a.lists[list].data, `${list} after ${a.time} steps`);
    }
  });
test("nobody pays for what isn't there", () => {
  for (const name of [...LAND, ...AIR]) {
    const [bare, other] = [small(lawsOf(name)), small(full(name))],
      { passes, memory, room } = bare.about,
      gone = LAND.includes(name)
        ? ["ask", "live", "split", "plan", "close", "count", "sorted", "tint"]
        : ["change", "spread", "paint"];
    for (const pass of gone) assert.ok(pass in other.about.passes && !(pass in passes), `${name}: ${pass}`);
    assert.ok(memory < other.about.memory, name);
    assert.equal(!!room, AIR.includes(name));
    assert.ok(bare.form.every((f) => f.name.startsWith(LAND.includes(name) ? "place." : "cell.")));
  }
});
test("where there are no cells, it makes no difference how much memory there is, and how cells would lie in it", () => {
  for (const name of LAND) {
    const usual = small(lawsOf(name));
    for (const how of [{ memory: 1000 }, { still: true }, { still: false }]) {
      const { files, about } = compile(lawsOf(name), { side: SIDE, ...how });
      assert.deepEqual([files, about], [usual.files, usual.about]);
    }
  }
});
test("cells that never divide or die: nothing has to be said about that, unless they do only one of the two", () => {
  const WAY = "cell\n  remembers way\n  each step\n    way = way + 0.1\n",
    { notes, ...bare } = small(WAY),
    other = small(`${WAY}  divides when no\n  dies when no\n`),
    [divide, die] = ["Cells never divide here: there is no `divides when`.", "Cells never die here: there is no `dies when`."];
  assert.deepEqual(bare.files, other.files);
  assert.deepEqual(notes, []);
  assert.deepEqual(small(`${WAY}  dies when way > 9\n`).notes, [divide]);
  assert.deepEqual(small(`${WAY}  divides when way > 9\n`).notes, [die]);
});

// --- states and recipes
test("a state without places says itself how large it is", async () => {
  const compiled = small(lawsOf("air")),
    state = anything(compiled, 50),
    file = write(state),
    back = read(file),
    head = new TextDecoder().decode(file.subarray(8, 8 + new DataView(file.buffer).getUint32(0, true)));
  assert.deepEqual([back.side, back.cells], [SIDE, 50]);
  assert.equal(await mark(back), await mark(state));
  assert.ok(isPlain(file));
  assert.equal(JSON.parse(head).__metadata__.side, "32");
  // Where something lies at places, one sees it by that, and it isn't said twice
  assert.doesNotMatch(new TextDecoder("latin1").decode(write(anything(small(lawsOf("land")), 0)).subarray(0, 300)), /"side"/);
  for (const [side, why] of [
    [64, /This state has 64 squares along each side, and the laws were compiled for 32/],
    [33, /33 squares along each side, and a world can have/],
    [0, /no squares along each side/],
  ] as const)
    assert.match(misfits(compiled, read(write({ ...state, side }))).join("\n"), why);
});
test("a state fits to laws with cells or to laws without, not to both", () => {
  const [land, with_] = [small(lawsOf("land")), small(full("land"))],
    state = anything(with_, 30);
  assert.match(
    misfits(land, state).join("\n"),
    /^This state has 30 cells, and under these laws there are none\.\n`cell.place` isn't in/,
  );
  assert.match(misfits(with_, anything(land, 0)).join("\n"), /`cell.place` is missing/);
  assert.deepEqual(misfits(land, { ...state, cells: 0, lists: only(state, "place.") }), []);
});
test("a recipe needn't speak of what isn't there", () => {
  const land = small(lawsOf("land")),
    state = start(land, { side: SIDE, place: { grass: 1 } });
  assert.deepEqual([state.cells, Object.keys(state.lists)], [0, ["place.grass", "place.snow", "place.trail"]]);
  assert.equal(start(land, { cells: 0 }).cells, 0);
  assert.match(
    refused(() => start(land, { cells: 5 }))!,
    /there are no cells: they have no part `cell`/,
  );
  assert.match(
    refused(() => start(land, { cell: { energy: 1 } }))!,
    /`cell.energy` isn't in the laws/,
  );
  assert.match(
    refused(() => start(small(lawsOf("air")), { cell: { energy: 1 } }))!,
    /How many cells\?/,
  );
  assert.match(
    refused(() => start(small(lawsOf("air")), { cells: 5, cell: { energy: 1 }, place: { grass: 1 } }))!,
    /`place.grass`/,
  );
  assert.deepEqual(resized({ place: { grass: 1 } }, 64), { place: { grass: 1 }, side: 64 });
});
test("a knob is turned while places change by themselves", async () => {
  const laws = `knob flows from 0% to 400%
knob rains from 0 to 1
place
  has water  spreads flows
  has mud
  deep = sum(water(there), there within 3)
  -> water at rains * random()
  water -> mud at 1% * water * min(deep(1, 0), 1)
`,
    made = (flows: number, rains: number) => compile(laws, { side: SIDE, knobs: { flows, rains } }),
    first = made(0.5, 0.1),
    w = await openSlowly({ compiled: first, state: anything(first, 0), seed: 5 });
  w.step(5);
  for (const other of [made(3.5, 0.1), made(0.2, 0.9)]) {
    const right = await openSlowly({ compiled: other, state: { ...(await w.state()), knobs: other.knobs }, seed: 5 });
    await w.turn(other);
    for (const x of [w, right]) x.step(7);
    assert.equal(await mark(await w.state()), await mark(await right.state()));
  }
});

// --- what is said
for (const [what, laws, words] of [
  ["nothing at all", "world\n  room = 1\n", "neither places nor cells"],
  ["how cells look, where there are none", "place\n  has grass\nshow\n  cells by kin\n", "This world has no cells."],
  ["how the ground looks, where nothing lies", "cell\n  remembers way\nshow\n  places by 1\n", "This world has no places."],
  ["something of cells", "place\n  has grass\n  -> grass at 0.1 * energy\n", "There is no `energy`"],
  ["something that lies at places", "cell\n  remembers way\n  each step\n    way = grass\n", "There is no `grass`"],
])
  test(`refused: ${what}`, () => assert.ok(refused(() => small(laws))?.includes(words), refused(() => small(laws)) ?? "taken"));
test("a setting for cells means nothing where there are none", () => {
  const { notes } = small("world\n  room = 1\n  swap = 1%\nplace\n  has grass\n  -> grass at 0.01 * (1 - grass)\n");
  assert.deepEqual(notes, [
    "line 2: `room` is about cells, and this world has none.",
    "line 3: `swap` is about cells, and this world has none.",
  ]);
});
