// Pictures: the first row of a state is at the top, and both cells and ground are where they belong.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../../src/compile.ts";
import { openHere } from "../../src/here.ts";
import { start } from "../../src/start.ts";

const SIZE = 64;
/** How bright each quarter of a picture is: left and right at the top, then at the bottom. */
function quarters(points: Uint8Array): number[] {
  const out = [0, 0, 0, 0];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      for (let c = 0; c < 3; c++) out[2 * Number(y >= SIZE / 2) + Number(x >= SIZE / 2)] += points[4 * (y * SIZE + x) + c];
  return out;
}
const laws = (show: string) => `place
  has grass
  -> grass at 0.001
cell
  has energy
  each step
    grass -> energy at 0.001
  divides when energy > 9
  dies when energy = 0
show
  ${show}
`;
/** Only the quarter at the top right has cells, or grass. */
for (const [what, recipe] of [
  [
    "cells",
    { cells: 200, cell: { energy: 1, place: ({ random }: { random: () => number }) => [32 + 31 * random(), 31 * random()] } },
  ],
  ["ground", { cells: 0, place: { grass: ({ x, y }: { x: number; y: number }) => (x > 0 && y < 0 ? 5 : 0) } }],
] as [string, Parameters<typeof start>[1]][])
  test(`${what}: right and up in a state is right and up in the picture`, async () => {
    const compiled = compile(laws("cells by energy\n  places by grass"), { side: 64 }),
      world = await openHere({ compiled, state: start(compiled, recipe), pictures: true }),
      whole = quarters(await world.picture(SIZE)),
      // The same quarter, as large as the picture
      close = quarters(await world.picture(SIZE, SIZE, { x: 0.75, y: 0.25, zoom: 2 })),
      other = quarters(await world.picture(SIZE, SIZE, { x: 0.75, y: 0.75, zoom: 2 }));
    assert.equal(whole.indexOf(Math.max(...whole)), 1, `it is brightest at ${whole}`);
    assert.ok(Math.min(...close) > 1.5 * Math.max(...other), `${close} there, ${other} below`);
    assert.deepEqual(world.errors, []);
    world.close();
  });
