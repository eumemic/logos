// Many small worlds side by side: is each of them as if it were alone? The first one to the last bit; in the others the places of cells are rounded a little otherwise, because they are larger numbers. And does nothing get from one to another?
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openHere } from "../src/here.ts";
import { mark } from "../src/state.ts";
import type { List, State } from "../src/state.ts";
import { anything, lawsOf } from "./help.ts";

/** The lists that say whom a cell remembers, in the texts that are used here. */
const TIES = ["cell.front", "cell.back", "cell.friend"];
/** Puts small worlds of the same laws side by side, row by row. */
export function beside(all: State[], across: number): State {
  const D = all[0].side,
    side = D * across,
    out: State = {
      side,
      cells: all.reduce((n, s) => n + s.cells, 0),
      time: all[0].time,
      seed: 1,
      knobs: all[0].knobs,
      lists: {},
    };
  for (const [name, first] of Object.entries(all[0].lists)) {
    const Numbers = first.data.constructor as new (n: number) => Float32Array<ArrayBuffer>,
      of = (s: State) => s.lists[name].data as Float32Array<ArrayBuffer>;
    if (name.startsWith("place.")) {
      const row = first.data.length / D ** 2,
        data = new Numbers(side ** 2 * row);
      all.forEach((s, k) => {
        for (let y = 0; y < D; y++)
          data.set(
            of(s).subarray(y * D * row, (y + 1) * D * row),
            ((Math.floor(k / across) * D + y) * side + (k % across) * D) * row,
          );
      });
      out.lists[name] = { ...first, shape: [side, side, ...first.shape.slice(2)], data };
    } else {
      const row = first.shape.slice(1).reduce((a, b) => a * b, 1),
        data = new Numbers(out.cells * row);
      let at = 0;
      all.forEach((s, k) => {
        data.set(of(s), at);
        if (name === "cell.place")
          for (let i = 0; i < s.cells; i++) {
            data[at + 2 * i] += (k % across) * D;
            data[at + 2 * i + 1] += Math.floor(k / across) * D;
          }
        if (TIES.includes(name)) for (let i = at; i < at + s.cells; i++) if (data[i]) data[i] += at;
        at += of(s).length;
      });
      out.lists[name] = { ...first, shape: [out.cells, ...first.shape.slice(1)], data };
    }
  }
  return out;
}
/** What is in one of them. */
export function dishOf(state: State, D: number, dx: number, dy: number): State {
  const { side } = state,
    at = state.lists["cell.place"]?.data ?? [], // (nobody has to live there)
    who = Array.from({ length: state.cells }, (_, i) => i).filter(
      (i) => Math.floor(at[2 * i] / D) === dx && Math.floor(at[2 * i + 1] / D) === dy,
    ),
    lists: Record<string, List> = {};
  for (const [name, l] of Object.entries(state.lists)) {
    const Numbers = l.data.constructor as new (n: number) => Float32Array<ArrayBuffer>,
      from = l.data as Float32Array<ArrayBuffer>;
    if (name.startsWith("place.")) {
      const row = from.length / side ** 2,
        data = new Numbers(D * D * row);
      for (let y = 0; y < D; y++) {
        const begin = ((dy * D + y) * side + dx * D) * row;
        data.set(from.subarray(begin, begin + D * row), y * D * row);
      }
      lists[name] = { ...l, shape: [D, D, ...l.shape.slice(2)], data };
    } else {
      const row = l.shape.slice(1).reduce((a, b) => a * b, 1),
        data = new Numbers(who.length * row);
      who.forEach((i, k) => data.set(from.subarray(i * row, (i + 1) * row), k * row));
      if (name === "cell.place") for (let i = 0; i < data.length; i++) data[i] -= (i % 2 ? dy : dx) * D;
      if (TIES.includes(name)) for (let i = 0; i < data.length; i++) data[i] = data[i] && who.indexOf(data[i] - 1) + 1;
      lists[name] = { ...l, shape: [who.length, ...l.shape.slice(1)], data };
    }
  }
  return { side: D, cells: who.length, time: state.time, seed: state.seed, knobs: state.knobs, lists };
}
const D = 32;
for (const name of [
  "genesnet",
  "trade2",
  "nets",
  "river",
  "around",
  "winds",
  "bite",
  "far",
  "law2",
  "large",
  "threads",
  "mouths",
  "turners",
  "field",
  "land",
  "dyes",
  "air",
  "birds",
  "3289",
  "3286",
  "3267",
])
  test(`${name}: a small world is the same alone and as one of 16 side by side`, async () => {
    const laws = lawsOf(name),
      alone = compile(laws, { side: D }),
      // Some cards take no more than 128 MB in one piece, and for the cells that live here less is enough
      many = compile(laws, { side: 4 * D, dish: D, memory: 1e8 }),
      first = Array.from({ length: 16 }, (_, k) => anything(alone, 40 + 5 * k, 1 + k)),
      a = await openHere({ compiled: alone, state: first[0], seed: 3 }),
      b = await openHere({ compiled: many, state: beside(first, 4), seed: 3 });
    // (not for long: there is room for so many cells in all of them together, so one that is full goes on otherwise)
    for (const steps of [1, 4]) {
      await a.go(steps);
      await b.go(steps);
      const [x, y] = [await a.state({ genes: true }), await b.state({ genes: true })];
      assert.deepEqual([a.errors, b.errors], [[], []]);
      assert.equal(await mark(dishOf(y, D, 0, 0)), await mark(x), `after ${b.time} steps`);
    }
    a.close();
    b.close();
  });
test("nothing gets from one dish to another", async () => {
  const laws = lawsOf("genesnet"),
    alone = compile(laws, { side: D }),
    empty = anything(alone, 1, 1),
    nobody: State = {
      ...empty,
      cells: 0,
      lists: Object.fromEntries(
        Object.entries(empty.lists).map(([n, l]) => [
          n,
          n.startsWith("place.")
            ? { ...l, data: l.data.map(() => 0) as typeof l.data }
            : { ...l, shape: [0, ...l.shape.slice(1)], data: l.data.slice(0, 0) as typeof l.data },
        ]),
      ),
    },
    w = await openHere({
      compiled: compile(laws, { side: 4 * D, dish: D }),
      state: beside(
        Array.from({ length: 16 }, (_, k) => (k === 5 ? anything(alone, 200, 1) : nobody)),
        4,
      ),
      seed: 1,
    }),
    same = compile(laws, { side: D }),
    v = await openHere({ compiled: same, state: nobody, seed: 1 });
  await w.go(60);
  await v.go(60);
  const all = await w.state({ genes: true }),
    left = await mark(await v.state({ genes: true }));
  assert.ok(dishOf(all, D, 1, 1).cells > 20);
  for (let k = 0; k < 16; k++) if (k !== 5) assert.equal(await mark(dishOf(all, D, k % 4, Math.floor(k / 4))), left, `dish ${k}`);
  w.close();
  v.close();
});
test("a cell that goes over the edge by a hair stays in its dish", async () => {
  const laws = `
world
  room = 4
place
  has grass
cell
  has energy
  each step
    grass -> energy at 1% * grass
    speed = 0.0000019073486328125 * direction(0.5)
  divides when energy > 2
  dies when energy < 0
show
  cells by energy
  places by grass
`,
    w = await openHere({
      compiled: compile(laws, { side: 4 * D, dish: D }),
      state: {
        ...{ side: 4 * D, cells: 3, time: 0, seed: 1, knobs: {} },
        // Exactly on the left edges of the second, third and first dish. A step to the left ends just below the right edges of the same dishes
        lists: {
          "place.grass": { kind: "F32", shape: [4 * D, 4 * D], data: new Float32Array(16 * D * D).fill(1) },
          "cell.place": { kind: "F32", shape: [3, 2], data: Float32Array.of(D, 5, 2 * D, 5, 0, 5) },
          "cell.energy": { kind: "F32", shape: [3], data: new Float32Array(3).fill(1) },
        },
      } as State,
      seed: 1,
    });
  await w.go(1);
  const { data } = (await w.state()).lists["cell.place"];
  assert.deepEqual(w.errors, []);
  assert.deepEqual([0, 1, 2].map((i) => Math.floor(data[2 * i] / D)).sort(), [0, 1, 2], `cells are at ${[...data]}`);
  w.close();
});
