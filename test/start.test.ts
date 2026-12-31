// First states: do cells and places have what the recipe says?
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { start } from "../src/start.ts";
import type { Recipe } from "../src/start.ts";
import { mark, Misfits, misfits } from "../src/state.ts";
import { lawsOf, recipeOf, withoutRest, WORLDS } from "./help.ts";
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
  assert.notEqual(await mark(made({ seed: 3 })), await mark({ ...made({ seed: 4 }), seed: 3 }));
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
test("rows whose places have names, and rows with something in between", () => {
  const compiled = compile(world({ place: "  has matter[red, green, blue]", cell: "  inherits likes[matter]" }), { side: 32 }),
    { lists } = start(compiled, {
      cells: 100,
      place: { matter: { red: 0.5, blue: { from: 1, to: 2 } } },
      cell: { energy: 1, likes: { green: 1 }, taste: [0, { from: 1, to: 2 }, 0, 3] },
    }),
    of = (name: string, row: number, k: number) => Array.from(lists[name].data).filter((_, i) => i % row === k);
  assert.ok(of("place.matter", 3, 0).every((v) => v === 0.5) && of("place.matter", 3, 1).every((v) => v === 0));
  assert.ok(range(of("place.matter", 3, 2))[0] >= 1 && range(of("place.matter", 3, 2))[1] > 1.9);
  assert.deepEqual(Array.from(lists["cell.likes"].data.slice(3, 6)), [0, 1, 0]);
  assert.ok(of("cell.taste", 4, 1).every((v) => v >= 1 && v <= 2) && of("cell.taste", 4, 3).every((v) => v === 3));
});
/** Everybody inherits a table: two kinds, with a number for each of three things. */
const table = compile(world({ cell: "  inherits jobs[young, old][red, green, blue]\n  inherits plain[3][2]" }), { side: 32 }),
  tables = (cell: Record<string, unknown>) => start(table, { cells: 50, cell: { energy: 1, ...cell } as Recipe["cell"] }).lists;
test("tables: something for each of their rows, or the same for all", () => {
  const first = (name: string, cell: Record<string, unknown>) => {
    const { shape, data } = tables(cell)[name];
    assert.deepEqual(shape, name === "cell.jobs" ? [50, 2, 3] : [50, 3, 2]);
    return Array.from(data.slice(-6));
  };
  assert.deepEqual(first("cell.plain", { plain: 0.5 }), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(first("cell.plain", { plain: [[1, 2], [3, 4], 5] }), [1, 2, 3, 4, 5, 5]);
  assert.deepEqual(first("cell.plain", { plain: [1, 2, 3, 4, 5, 6] }), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(first("cell.jobs", { jobs: { red: 1, blue: 2 } }), [1, 0, 2, 1, 0, 2]);
  assert.deepEqual(first("cell.jobs", { jobs: [{ red: 1 }, [4, 5, 6]] }), [1, 0, 0, 4, 5, 6]);
  assert.deepEqual(first("cell.jobs", { jobs: { old: { blue: 1 } } }), [0, 0, 0, 0, 0, 1]);
  assert.deepEqual(
    first("cell.jobs", {
      jobs: () => [
        [1, 2, 3],
        [4, 5, 6],
      ],
    }),
    [1, 2, 3, 4, 5, 6],
  );
  const by = Array.from(tables({ jobs: [{ from: 1, to: 2 }, 0] })["cell.jobs"].data);
  assert.ok(by.every((v, k) => (k % 6 < 3 ? v >= 1 && v <= 2 : v === 0)) && new Set(by).size > 100);
  for (const [cell, words] of [
    [{ jobs: { purple: 1 } }, /`cell.jobs` has no row `purple`, only young, old/],
    [{ jobs: { old: { purple: 1 } } }, /`cell.jobs` has no place `purple`, only red, green, blue/],
    [{ plain: [1, 2, 3, 4] }, /`cell.plain` has 2 numbers for each row, and here are 4/],
    [{ plain: ["x", 1, 2] }, /`cell.plain` can be .*and here is "x"/],
  ] as [Record<string, unknown>, RegExp][])
    assert.throws(
      () => tables(cell),
      (e) => e instanceof Misfits && (assert.match(e.message, words), true),
    );
});
for (const [what, recipe, words] of [
  ["a name that isn't in the laws", { cell: { enrgy: 1 } }, /`cell.enrgy` isn't in the laws. Did you mean `cell.energy`/],
  [
    "names for a row that has none",
    { place: { food: { moss: 1 } } as any },
    /`place.food` can be a number, a row of 4 or {.*and here is {"moss":1}/,
  ],
  ["a text instead of a number", { place: { grass: "0.5" } as any }, /`place.grass` can be a number or {.*and here is "0.5"/],
  ["a number of cells that is none", { cells: 0.5 }, /`cells` should be a whole number, and is 0.5/],
  ["very many cells", { cells: 9e8 }, /There are 900,000,000 cells/],
  ["a seed that is none", { seed: "x" } as any, /`seed` should be a whole number .* and is "x"/],
  ["a seed that is too large", { seed: 2 ** 32 }, /`seed` should be a whole number/],
  ["another size than that of the laws", { side: 64 }, /with `side` 64, and the laws were compiled for 32/],
  ["places that are none", { place: [1] } as any, /`place` should be like/],
  ["something that a recipe doesn't have", { cels: 5 } as any, /has no `cels`.*Did you mean `cells`/],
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
  const stores = compile(lawsOf("stores"), { side: 32 }); // here that is a row
  assert.throws(() => start(stores, { cells: 10 }), /How much `store` do the first cells have/);
});
for (const name of WORLDS)
  test(`${name}: its recipe fits to its laws`, async () => {
    const recipe = await recipeOf(name),
      its = compile(lawsOf(name), recipe);
    if ((recipe.side ?? 512) > 512) return assert.ok(its.about.room >= (recipe.cells ?? 0));
    assert.deepEqual(misfits(its, start(its, withoutRest(recipe))), []);
  });
