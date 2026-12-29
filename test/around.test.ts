// Sums over the squares around: sum(grass(there), there within 5). They are the same as if every square were written out, to the last bit. (What they mean, and that every card does the same, is proven for the texts in right.ts.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { mark } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything } from "./help.ts";
import type { Parts } from "./right.ts";
import { world } from "./right.ts";

/** Something for each square no farther away than this, one after the other, as one writes it without a sum. */
function all(far: number, what: (way: string) => string): string {
  const some = Array.from({ length: 17 }, (_, k) => k - 8);
  return `(${some.flatMap((y) => some.filter((x) => x * x + y * y <= far * far).map((x) => what(`(${x}, ${y})`))).join(" + ")})`;
}
const SAME: Record<string, [short: Parts, long: Parts]> = {
  "how many others are there": [
    { step: "    fear = sum(others(there), there within 2)" },
    { step: `    fear = ${all(2, (w) => `others${w}`)}` },
  ],
  "what lies there": [
    { step: "    fear = sum(grass(there), there within 2)" },
    { step: `    fear = ${all(2, (w) => `grass${w}`)}` },
  ],
  "weighed by how far away it is": [
    { step: "    fear = sum(exp(0 - length(there)) * grass(there), there within 3)" },
    { step: `    fear = ${all(3, (w) => `exp(0 - length(${w})) * grass${w}`)}` },
  ],
  "on one side only": [
    {
      step: "    ahead = direction(skin)\n    fear = sum(if cross(ahead, there) > 0 then others(there) else 0, there within 3)",
    },
    { step: `    ahead = direction(skin)\n    fear = ${all(3, (w) => `(if cross(ahead, ${w}) > 0 then others${w} else 0)`)}` },
  ],
  "a direction": [
    { step: "    speed = 0.1 * tanh(sum(there * grass(there), there within 2))" },
    { step: `    speed = 0.1 * tanh(${all(2, (w) => `${w} * grass${w}`)})` },
  ],
  "a row": [
    { step: "    grass -> energy at 0.01 * grass * sigmoid(sum(sum(food(there) * taste, there within 2)))" },
    { step: `    grass -> energy at 0.01 * grass * sigmoid(sum(${all(2, (w) => `food${w} * taste`)}))` },
  ],
  "what others have": [
    { step: "    fear = sum(other(there).energy, there within 2)" },
    { step: `    fear = ${all(2, (w) => `sum(other${w}.energy)`)}` },
  ],
  "the slope of it": [
    { cell: "  green = sum(grass(there), there within 2)", step: "    speed = 0.1 * toward(green)" },
    { cell: `  green = ${all(2, (w) => `grass${w}`)}`, step: "    speed = 0.1 * toward(green)" },
  ],
  "in the law of places": [
    { place: "  grass -> nothing at 0.01 * sum(max(1 - length(there) / 3, 0) * grass(there), there within 3)" },
    { place: `  grass -> nothing at 0.01 * ${all(3, (w) => `max(1 - length(${w}) / 3, 0) * grass${w}`)}` },
  ],
  "in what flows to other places": [
    { place: "  grass -> grass(0, 1) at 0.01 * grass * sum(grass(there), there within 1)" },
    { place: `  grass -> grass(0, 1) at 0.01 * grass * ${all(1, (w) => `grass${w}`)}` },
  ],
};
for (const [what, texts] of Object.entries(SAME))
  test(`a sum over the squares around is the same as all of them written out: ${what}`, async () => {
    const marks: string[] = [];
    let state: State | undefined;
    for (const parts of texts) {
      const compiled = compile(world(parts), { side: 32 }),
        w = await openSlowly({ compiled, state: (state ??= anything(compiled, 300)), seed: 5 });
      w.step(8);
      marks.push(await mark(await w.state({ genes: true })));
    }
    assert.equal(marks[0], marks[1]);
  });
test("sums that go through the same squares do so together, short ones aren't loops, and what is the same for all squares is worked out before", () => {
  const { files } = compile(
      world({
        step: "    mean = sum(others(there), there within 5) / 81\n    fear = mean + sum(there.x * others(there), there within 5) + sum(others(there), there within 2) + sum(exp(energy) * (others(there) - mean)^2, there within 5)",
      }),
      { side: 32 },
    ),
    live = files.cells.slice(files.cells.indexOf("fn live"), files.cells.indexOf("fn split")),
    loops = live.split("for (var s = 0u;");
  assert.equal(loops.length - 1, 2); // the last sum has to wait for the mean
  assert.ok(loops[1].includes("exp1(min(") && !loops[2].split("\n}")[0].includes("exp1("));
  assert.equal(live.split("square_of(").length - 1, 1 + 12 + 2 + 1); // where one is, twelve squares written out, one for each loop, and where one has gone
});
/** What lies on one's own square was once mixed up with what lies at (1, 1), because both had the same number in the graph. */
test("what a cell eats on its own square has nothing to do with what else it looks at", async () => {
  let state: State | undefined;
  const energies: string[] = [];
  for (const way of ["(1, 1)", "(1, 2)", "(3, 3)"]) {
    const compiled = compile(world({ step: `    fear = grass${way}` }), { side: 32 }),
      w = await openSlowly({ compiled, state: (state ??= anything(compiled, 300)), seed: 5 });
    w.step(3);
    energies.push(String((await w.state({ genes: true })).lists["cell.energy"].data));
  }
  assert.equal(energies[1], energies[0]);
  assert.equal(energies[2], energies[0]);
});
