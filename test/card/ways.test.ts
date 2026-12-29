// Large worlds only go over the places in memory that are in use, small ones over all. Both have to come to the same.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../../src/compile.ts";
import { openHere } from "../../src/here.ts";
import { resized, start } from "../../src/start.ts";
import { mark } from "../../src/state.ts";
import { first, lawsOf, recipeOf, share, withoutRest } from "../help.ts";

for (const name of ["3288", "3289"])
  test(`${name}: the same with much memory and with little`, async () => {
    const laws = lawsOf(name),
      usual = compile(laws, { side: 256 }),
      state = start(usual, withoutRest(resized(await recipeOf(name), 256))),
      marks: string[] = [],
      places: number[] = [];
    for (const memory of [undefined, usual.about.memory * 0.25]) {
      const compiled = compile(laws, { side: 256, memory }),
        w = await openHere({ compiled, state });
      await w.go(700);
      marks.push(await mark(await w.state()));
      places.push(compiled.about.cells / 64);
      assert.deepEqual(w.errors, []);
      w.close();
    }
    assert.equal(marks[0], marks[1]);
    assert.ok(places[0] >= 1000 && places[1] < 1000, String(places)); // the first goes one way, the second the other
  });

// Cells with very many genes keep their places in memory, others are sorted now and then
for (const name of share(["3270", "3289", "3291"]))
  test(`${name}: the same whether cells stay where they are or are sorted`, async () => {
    const laws = lawsOf(name),
      marks: string[] = [];
    for (const still of [false, true]) {
      const compiled = compile(laws, { side: 128, still }),
        w = await openHere({ compiled, state: await first(name, compiled, 4000), seed: 1 });
      await w.go(700);
      marks.push(await mark(await w.state()));
      assert.deepEqual(w.errors, []);
      w.close();
    }
    assert.equal(marks[0], marks[1]);
  });
