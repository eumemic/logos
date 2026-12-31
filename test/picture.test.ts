// Pictures: the first row of a state is at the top, and both cells and ground are where they belong. And a processor alone draws the same as a card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import type { Compiled } from "../src/compile.ts";
import { heirs } from "../src/heirs.ts";
import { openHere } from "../src/here.ts";
import { picture } from "../src/picture.ts";
import { start } from "../src/start.ts";
import { Misfits, read, write } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { first, knobsOf, lawsOf, WORLDS } from "./help.ts";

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

/** Draws this with the card and without it. Rounding makes one or two of 255; and a disc may end one point sooner or later, so of 10,000 numbers one may be farther off. */
async function drawnTwice(compiled: Compiled, state: State): Promise<void> {
  const size = { width: 300, height: 200 },
    view = { x: 0.4, y: 0.7, zoom: 1.7 },
    world = await openHere({ compiled, state, seed: 7, pictures: true }),
    card = await world.picture(size.width, size.height, view),
    own = picture(compiled, state, { ...size, ...view, seed: 7 }),
    off = own.filter((v, k) => Math.abs(v - card[k]) > 2).length;
  assert.deepEqual(world.errors, []);
  world.close();
  assert.equal(own.length, card.length);
  assert.ok(new Set(own).size > 20, "there is something in it");
  assert.ok(off <= own.length / 10_000, `${off} of ${own.length} numbers are different`);
}
/** As a server reads it from a file. */
const filed = (state: State) => read(write(state), { lazy: true });
for (const name of [...WORLDS, "tide", "air"])
  test(`${name}: a processor draws what a card draws`, async () => {
    const compiled = compile(lawsOf(name), { side: 128, ...(await knobsOf(name)) });
    await drawnTwice(compiled, filed(await first(name, compiled, 2000)));
  });

const LOOKS = {
  "nothing but cells by kinship": "cells by kin",
  "a direction, and chance": "cells by speed, random()\n  places by if chance(20%) then grass else 0, crumbs",
  "words, and what lies there of one": "cells by door, 4 * soup[door]\n  places by besides(soup, 5) / 4\n  glow by smooth(grass)",
  "what lies around": "cells by slope(grass)\n  places by slope(grass, 2).x, grass(1, -1), crumbs(-2, 0)",
  "a row, and somebody else": "cells by taste, friend\n  places by crumbs, 3 * nest[0]",
  "several others": "cells by count(friends) / 3, friends\n  places by crumbs, sum(soup) / 9",
  "rows, moved and chosen":
    "cells by crumbs.next * softmax(taste), best(taste, 2) = 2\n  places by crumbs[best(crumbs)], max(crumbs)",
  "the squares around":
    "cells by sum(grass(there) * there.x, there within 3)\n  places by sum(grass(there), there within 2) / 9, sum(crumbs(there), there within 1.5)",
  "bits and age": "cells by xor(door, whole(age)), age > 20\n  glow by lowest(whole(8 * grass)) / 32",
};
/** Cells with genes of all sorts, which trade places, and are set when a cell divides. */
const allSorts = (show: string) => `world
  mutation = 20% by 0.2 + 0.1 * abs(care)
  swap = 30%
place
  has grass
  has crumbs[4]  fades 1%, spreads 20%
  has nest[3]  worth 0, fades 5%, spreads 40%
  has soup[word]  fades 1%, worth 0
  -> grass  at 0.005
  -> crumbs at 0.001
cell
  has energy
  inherits taste[crumbs]
  inherits table[3][crumbs]
  inherits care
  inherits hue angle
  inherits steps whole within 0 to 9
  inherits door word
  inherits luck_ within 0 to 1
  remembers friend cell
  remembers friends[3] cell
  each step
    grass -> energy   at 0.2 * grass
    crumbs -> energy  at 0.1 * crumbs * share(sigmoid(taste))
    energy -> nothing at 0.01
    -> nest           at 0.1 * fit(hue, (0..2) / 3)
    -> soup[door]     at 0.1
    friend = if friend then friend else met
    if met and chance(20%)
      friends[floor(3 * random())] = met
    speed = 0.3 * jitter()
  divides when energy > 0.6
    child.luck_ = mix(luck_, random(), 50%)
  dies when energy = 0 or age > 200
show
  ${show}
`;
for (const [what, show] of Object.entries(LOOKS))
  test(`a processor draws what a card draws: ${what}`, async () => {
    const compiled = compile(allSorts(show), { side: 64 }),
      world = await openHere({
        compiled,
        state: start(compiled, { cells: 300, place: { grass: 0.5 }, cell: { energy: 0.5, door: { from: 1, to: 65535 } } }),
        seed: 3,
      });
    await world.go(60);
    const state = await world.state();
    world.close();
    await drawnTwice(compiled, filed(state));
  });
test("a processor draws cells whose genes follow from births", async () => {
  const compiled = compile(allSorts("cells by hue + steps / 9 + luck_ + sum(taste * table[1]), care"), { side: 64, still: true }),
    world = await openHere({
      compiled,
      state: start(compiled, { cells: 100, place: { grass: 1 }, cell: { energy: 0.5 } }),
      seed: 3,
    });
  await world.go(150);
  const births = filed(await world.state()),
    all = await world.state({ genes: true });
  world.close();
  assert.ok(births.lists["birth.mother"].data.length > 500);
  const genes = compiled.form.flatMap((f) => ("gene" in f.lies ? [f.lies.gene] : []));
  for (const [name, { all: own, row, worth, at }] of heirs(genes, births)) {
    const card = all.lists[`cell.${name}`].data,
      off = Array.from(card).filter((v, k) => {
        const x = own[at![Math.floor(k / row)] * row + (k % row)];
        return Math.abs((worth ? worth[x] : x) - v) > 0.01;
      }).length;
    assert.equal(off, 0, `${name}: ${off} of ${card.length} numbers are different`);
  }
  const [a, b] = [births, filed(all)].map((state) => picture(compiled, state, { width: 300, height: 200, zoom: 2 }));
  assert.ok(new Set(a).size > 20);
  assert.ok(a.every((v, k) => Math.abs(v - b[k]) < 3));
});
test("a state that nobody has checked is refused, and births that lead nowhere", () => {
  const laws = allSorts("cells by hue"),
    compiled = compile(laws, { side: 64, still: true }),
    one = start(compiled, { cells: 1, cell: { energy: 1 } }),
    genes = compiled.form.flatMap((f) => ("gene" in f.lies ? [f.lies.gene] : [])),
    numbers = (data: number[]) => ({ kind: "U32" as const, shape: [data.length], data: Uint32Array.from(data) }),
    /** One cell, and from whom it comes. */
    line = (mother: number[], births = mother.length): State => ({
      ...one,
      lists: {
        ...Object.fromEntries(
          Object.entries(one.lists).map(([name, l]) => [
            genes.some((g) => name === `cell.${g.name}`) ? name.replace("cell.", "first.") : name,
            l,
          ]),
        ),
        ...{ "first.key": numbers([5]), "birth.mother": numbers(mother), "birth.step": numbers(mother.map((_, k) => k)) },
        "cell.birth": numbers([mother.length]),
      },
      past: [{ logos: 1, laws, side: 64, seed: 3, births }],
    });
  const size = { width: 64, height: 48 };
  assert.throws(() => picture(compiled, { ...one, lists: { ...one.lists, "cell.energy": numbers([1]) } }, size), Misfits);
  // The second daughter is her own grandmother
  assert.throws(() => picture(compiled, line([2, 1]), size), Misfits);
  assert.throws(() => heirs(genes, line([2, 1])), Misfits);
  assert.throws(() => heirs(genes, line([0, 1], 3)), Misfits);
  // However many have lived before: there is only room for the living, and for those who are being worked out
  for (const { all, row } of heirs(genes, line([...Array(20_000).keys()])).values()) assert.ok(all.length <= 5000 * row);
});
