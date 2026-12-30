// Large worlds only go over the places in memory that are in use, small ones over all. Both have to come to the same.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openHere } from "../src/here.ts";
import { resized, start } from "../src/start.ts";
import { mark } from "../src/state.ts";
import { lawsOf, recipeOf, withoutRest } from "./help.ts";

for (const name of ["3289"])
  test(`${name}: the same with much memory and with little`, async () => {
    const laws = lawsOf(name),
      recipe = withoutRest(resized(await recipeOf(name), 256)),
      usual = compile(laws, recipe),
      state = start(usual, recipe),
      marks: string[] = [],
      places: number[] = [];
    for (const memory of [undefined, usual.about.memory * 0.25]) {
      const compiled = compile(laws, { side: 256, knobs: recipe.knobs, memory }),
        w = await openHere({ compiled, state });
      await w.go(700);
      marks.push(await mark(await w.state({ genes: true })));
      places.push(compiled.about.cells / 64);
      assert.deepEqual(w.errors, []);
      w.close();
    }
    assert.equal(marks[0], marks[1]);
    assert.ok(places[0] >= 1000 && places[1] < 1000, String(places)); // the first goes one way, the second the other
  });
