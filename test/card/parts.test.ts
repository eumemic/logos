// Do the smallest parts of programs, each by itself, give the same on this computer's card as on the processor?
import assert from "node:assert/strict";
import { test } from "node:test";
import { device } from "../../src/here.ts";
import * as software from "../../src/software.ts";
import { different, PARTS } from "../parts.ts";

const card = await device(),
  processor = software.device({ loose: true });
for (const name of Object.keys(PARTS))
  test(`${name}: the same on the card and on the processor`, async () => {
    assert.deepEqual(await different(name, card, processor), []);
  });
test("end", () => card.destroy());
