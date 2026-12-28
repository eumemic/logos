// Does this computer's card make the same of all worlds as every other device?
import assert from "node:assert/strict";
import { test } from "node:test";
import { device } from "../../src/here.ts";
import { marks, worlds } from "../marks.ts";
import { suite } from "../suite.ts";

test("all worlds come out as marks.json says", async () => {
  const lines: string[] = [],
    { other } = await suite({ worlds, marks: marks(), device, say: (line) => lines.push(line) });
  assert.equal(other, 0, lines.filter((l) => !l.endsWith(": the same")).join("\n"));
});
