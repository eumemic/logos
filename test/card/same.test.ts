// Does this computer's card compute exactly what the processor does, for all worlds and all small texts? On the processor every calculation is defined to the last bit (software.ts), so this says whether the card is right.
// And does it draw them without complaining?
import assert from "node:assert/strict";
import { test } from "node:test";
import v8 from "node:v8";
import { compile } from "../../src/compile.ts";
import { openHere } from "../../src/here.ts";
import { openSlowly } from "../../src/software.ts";
import { mark } from "../../src/state.ts";
import { ALL, first, share, WORLDS } from "../help.ts";
import { apart } from "../suite.ts";

v8.setFlagsFromString("--max-optimized-bytecode-size=10000000"); // or the longest programs stay slow on the processor

for (const [name, text] of share(ALL))
  test(`${name}: the card computes the same as the processor`, async () => {
    const side = WORLDS.includes(name) ? 64 : 32,
      compiled = compile(text, { side }),
      state = await first(name, compiled, side ** 2 / 4),
      card = await openHere({ compiled, state, seed: 7, pictures: true }),
      processor = await openSlowly({ compiled, state, seed: 7, races: true });
    for (const many of [1, 2, 7, 20]) {
      await card.go(many);
      processor.step(many);
      const [a, b] = [await card.state(), await processor.state()];
      if ((await mark(a)) !== (await mark(b))) assert.deepEqual(apart(a, b), [], `after ${a.time} steps`);
    }
    const picture = await card.picture(64);
    assert.ok(
      picture.some((v, k) => k % 4 < 3 && v > 0),
      "the picture is black",
    );
    assert.deepEqual(card.errors, []);
    card.close();
  });
