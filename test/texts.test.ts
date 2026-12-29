// Do all small texts still come out as they did (see marks.test.ts)? Each is about something that the language can do.
import assert from "node:assert/strict";
import { test } from "node:test";
import { marks, marksOf, news, TEXTS } from "./marks.ts";

test("all small texts come out as marks.json says", async () => {
  assert.deepEqual(await news(marks(), "texts"), []);
});
// Cells with very many genes keep their places in memory, others are sorted now and then. That is the business of the compiler, and no world may depend on it
test("it makes no difference whether cells keep their places in memory", async () => {
  for (const name of ["genes", "genesnet", "trade2", "tables", "soupnet", "bite"])
    for (const still of [false, true])
      assert.deepEqual(await marksOf(TEXTS.get(name)!, { still }), marks().texts[name], `${name}, ${still ? "kept" : "sorted"}`);
});
