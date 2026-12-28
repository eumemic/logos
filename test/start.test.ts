// First states: do cells and places have what the recipe says?
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { start } from "../src/start.ts";
import type { Recipe } from "../src/start.ts";
import { mark, Misfits, misfits } from "../src/state.ts";
import { lawsOf, recipeOf, WORLDS } from "./help.ts";
import { world } from "./right.ts";

const laws = world({
    cell: "  inherits legs whole within 0 to 5\n  inherits narrow within 0 to 0.5\n  inherits wide_ within 2 to 8\n  remembers awake flag\n  remembers home direction\n  remembers guest word",
    step: "    think with 4 units about grass, taste says push\n    speed = push * direction(skin)",
  }),
  compiled = compile(laws, { side: 32 }),
  made = (recipe: Partial<Recipe> = {}) => start(compiled, { cells: 400, ...recipe, cell: { energy: 1, ...recipe.cell } }),
  range = (data: ArrayLike<number>) => [Math.min(...Array.from(data)), Math.max(...Array.from(data))];

test("the usual: places are empty, genes come by chance, cells remember nothing", () => {
  const { lists, cells, side, time, seed } = made();
  assert.deepEqual([cells, side, time, seed], [400, 32, 0, 1]);
  const [low, high] = range(lists["cell.teeth"].data);
  assert.ok(low >= -1 && low < -0.9 && high <= 1 && high > 0.9);
  assert.deepEqual([...new Set(lists["cell.legs"].data)].sort(), [0, 1, 2, 3, 4, 5]);
  assert.ok(range(lists["cell.narrow"].data)[0] >= 0 && range(lists["cell.narrow"].data)[1] <= 0.5);
  assert.ok(range(lists["cell.wide_"].data)[0] >= 2 && range(lists["cell.wide_"].data)[1] > 7);
  assert.ok(new Set(lists["cell.door"].data).size > 380);
  assert.ok(new Set(lists["cell.key"].data).size === 400);
  assert.ok(lists["cell.net.senses"].data.some((v) => v !== 0));
  for (const name of [
    "place.grass",
    "place.food",
    "cell.fear",
    "cell.awake",
    "cell.home",
    "cell.guest",
    "cell.net.units",
    "cell.speed",
  ])
    assert.ok(
      lists[name].data.every((v) => v === 0),
      name,
    );
});
test("numbers, rows, ranges and functions", () => {
  const { lists } = made({
    place: { grass: 0.5, food: ({ x, y }) => [x, y, 0, 1].map((v) => Math.max(v, 0)) },
    cell: {
      energy: { from: 1, to: 2 },
      taste: [1, 2, 3, 4],
      legs: { from: 2, to: 3 },
      awake: true,
      home: [3, -4],
      door: ({ random }) => 256 + Math.floor(4 * random()),
      guest: ({ cell }) => (cell.door as number) + 1,
    },
  });
  assert.ok(lists["place.grass"].data.every((v) => v === 0.5));
  assert.deepEqual(Array.from(lists["place.food"].data.slice(-4)), [15.5, 15.5, 0, 1]);
  assert.deepEqual(Array.from(lists["cell.taste"].data.slice(4, 8)), [1, 2, 3, 4]);
  assert.deepEqual([...new Set(lists["cell.legs"].data)].sort(), [2, 3]);
  assert.ok(lists["cell.awake"].data.every((v) => v === 1));
  assert.deepEqual(Array.from(lists["cell.home"].data.slice(0, 4)), [3, -4, 3, -4]);
  lists["cell.guest"].data.forEach((v, i) => assert.equal(v, lists["cell.door"].data[i] + 1));
  assert.ok(range(lists["cell.energy"].data)[0] >= 1 && range(lists["cell.energy"].data)[1] <= 2);
});
test("the same recipe makes the same state, another seed another one", async () => {
  assert.equal(await mark(made({ seed: 3 })), await mark(made({ seed: 3 })));
  assert.notEqual(await mark(made({ seed: 3 })), await mark(made({ seed: 4 })));
});
test("what is said about one list changes no other", () => {
  const a = made(),
    b = made({ cell: { fear: { from: 0, to: 1 } }, place: { grass: 1 } });
  assert.deepEqual(a.lists["cell.taste"], b.lists["cell.taste"]);
  assert.deepEqual(a.lists["cell.place"], b.lists["cell.place"]);
});
test("places from another state, but what the recipe says goes first", () => {
  const places = made({ place: { grass: 3, food: 2 } }),
    { lists } = start(compiled, { cells: 10, cell: { energy: 1 }, place: { food: 1 } }, places);
  assert.ok(lists["place.grass"].data.every((v) => v === 3));
  assert.ok(lists["place.food"].data.every((v) => v === 1));
});
for (const [what, recipe, words] of [
  ["a name that isn't in the laws", { cell: { enrgy: 1 } }, /`cell.enrgy` isn't in the laws/],
  ["a row that is too long", { cell: { taste: [1, 2] } }, /has 4 numbers for each cell, and here are 2/],
  ["a gene outside of its bounds", { cell: { legs: 9 } }, /within 0 to 5/],
  ["more cells than there is room for", { cells: 100000 }, /There are 100,000 cells/],
] as [string, Partial<Recipe>, RegExp][])
  test(`refused: ${what}`, () => {
    assert.throws(
      () => made(recipe),
      (e) => e instanceof Misfits && (assert.match(e.message, words), true),
    );
  });
test("refused: nothing about what cells live on", () => {
  assert.throws(() => start(compiled, { cells: 10 }), /How much `energy` do the first cells have/);
});
for (const name of WORLDS)
  test(`${name}: its recipe fits to its laws`, async () => {
    const recipe = await recipeOf(name),
      its = compile(lawsOf(name), { side: recipe.side });
    if ((recipe.side ?? 512) > 512) return assert.ok(its.about.room >= recipe.cells);
    assert.deepEqual(misfits(its, start(its, recipe)), []);
  });
