// Does everything still come out as it did? Here all worlds; the small texts are in texts.test.ts, so that both can be done at once.
// If a mark is new or different, `node test/marks.ts --note` proves the text again and writes it down.
import assert from "node:assert/strict";
import { test } from "node:test";
import { marks, news } from "./marks.ts";

test("all worlds come out as marks.json says", async () => {
  assert.deepEqual(await news(marks(), "worlds"), []);
});
