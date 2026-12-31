// The guide: every example in it has to be right, and it has to know all words.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import * as logos from "../src/index.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import type { Recipe } from "../src/start.ts";
import { functions } from "../src/words.ts";
import { lawsOf, recipeOf } from "./help.ts";
import { guide } from "./words.ts";

const read = (name: string) => readFileSync(`${import.meta.dirname}/../guide/${name}.md`, "utf8"),
  /** All examples in this language. */
  blocks = (text: string, language = "") =>
    [...text.matchAll(/^```(\w*)\n([^]*?)^```/gm)].filter((m) => m[1] === language).map((m) => m[2].trimEnd());

test("the guide knows all words (if not: node test/words.ts)", () => {
  assert.ok(read("laws") === guide(), "the list in guide/laws.md is another one");
  for (const [name, f] of Object.entries(functions)) assert.ok(f.like.startsWith(name) && f.says, name);
});

// What an example leaves out stands around it here
const PLACE = Object.fromEntries(
    ["grass", "food[4]", "scent worth 0", "heat", "stone", "scraps", "waste", "red", "light", "green", "ore", "spring"].map(
      (d) => [d.match(/^\w+/)![0], `  has ${d}`],
    ),
  ),
  CELL: Record<string, string> = {
    energy: "  has energy",
    shell: "  has shell",
    load: "  has load",
    store: "  has store[2]",
    teeth: "  inherits teeth",
    skin: "  inherits skin angle",
    taste: "  inherits taste[food]",
    way: "  remembers way",
    home: "  remembers home direction",
    tied: "  remembers tied[4] cell",
    awake: "  remembers awake flag",
    ready: "  remembers ready",
    bites: "  bites = sigmoid(teeth)",
    ahead: "  ahead = 1.5 * unit(speed)",
    hungry: "  hungry = energy < 0.5",
    left: "  left = turned(unit(speed), -0.1)",
    right: "  right = turned(unit(speed), 0.1)",
  },
  STEP = "    grass -> energy at 0.1 * grass",
  DIES = "  dies when energy = 0",
  END = `  divides when energy > 1\n${DIES}`;
/** What is declared in a text. */
const declared = (text: string) => [
  ...[...text.matchAll(/^\s*(?:has|inherits|remembers) (.*)$/gm)].flatMap((m) =>
    m[1]
      .split("#")[0]
      .replace(/\[(\w+)\]/g, "")
      .split(/[,[]/)
      .map((n) => n.trim().match(/^\w+/)?.[0]),
  ),
  ...[...text.matchAll(/^\s*(bites|ahead|hungry|left|right) = /gm)].map((m) => m[1]),
];
const indented = (text: string, by: string) => text.replace(/^(?=.*\S)/gm, by);
/** An example with everything around it that it needs to be a world. */
function whole(example: string): string {
  const first = example.trim().split(/\s+/)[0],
    row = !/food (?:->|at)|\* food$/m.test(example), // is food a row in it?
    needs = (list: Record<string, string>) =>
      Object.entries(list)
        .filter(([name]) => !declared(example).includes(name) && (row || name !== "taste"))
        .map(([name, line]) => (name === "food" && !row ? "  has food" : line))
        .join("\n"),
    place = `place\n${needs(PLACE)}\n  -> grass at 0.01`,
    cell = (step: string, end = END) => `cell\n${needs(CELL)}\n  each step\n${STEP}\n${step}\n${end}`,
    more = (text: string, part: string, list: Record<string, string>) =>
      text.replace(new RegExp(`^${part}$`, "m"), `${part}\n${needs(list)}`);
  switch (first) {
    case "#":
      return example;
    case "world":
      return `${example}\n${place}\n${cell("")}`;
    case "place":
      return /^cell$/m.test(example)
        ? `${more(more(example, "place", PLACE), "cell", CELL)}\n${/^ {2}divides when/m.test(example) ? DIES : END}`
        : `${more(example, "place", PLACE)}\n${cell("")}`;
    case "cell":
      return `${place}\n${more(example, "cell", CELL).replace(/^\s*\.\.\.$/m, STEP)}`;
    case "divides":
      return `${place}\n${cell("", `${example}\n  dies when energy = 0`)}`;
  }
  return `${place}\n${cell(indented(example.replace(/^ {4}/gm, ""), "    "))}`;
}
// (What the functions made of others mean is no example: their names are taken)
for (const example of blocks(read("laws").split("<!-- words -->")[0]))
  test(`laws.md: ${example.trim().split("\n")[0]} ...`, () => {
    const text = whole(example);
    try {
      compile(text, { side: 64 });
    } catch (e) {
      assert.fail(`${(e as Error).message}\n--- in\n${text}`);
    }
  });
test("laws.md has examples", () => assert.ok(blocks(read("laws")).length >= 10));

const RECIPES = blocks(read("advice"));
for (const example of RECIPES)
  test(`advice.md: ${example.match(/(?:has|^ {2})\s*(\w+)/m)![1]} ...`, () => void compile(whole(example), { side: 64 }));
/** A world of 64 x 64 squares with nothing but this in it. */
const alone = async (example: string, recipe: Omit<Recipe, "seed">) => {
  const cell = example.includes("\ncell\n") ? "" : "\ncell",
    compiled = compile(`${example.trimEnd()}${cell}\n  has energy\n  divides when no\n  dies when no\n`, { side: 64 });
  return openSlowly({ compiled, state: start(compiled, { side: 64, seed: 1, ...recipe }), seed: 2 });
};
test("advice.md: what hops 8 squares in each step is soon the same everywhere", async () => {
  const w = await alone(RECIPES[0], {
    cells: 1,
    cell: { energy: 1 },
    place: { heads: ({ x, y }) => Number(Math.abs(x) < 6 && Math.abs(y) < 6) },
  });
  w.step(50);
  const all = (await w.state()).lists["place.heads"].data as Float32Array,
    mean = all.reduce((a, b) => a + b) / all.length;
  assert.ok(Math.abs(mean * 64 ** 2 - 144) < 0.01);
  for (const v of all) assert.ok(Math.abs(v / mean - 1) < 0.02);
});
test("advice.md: places and cells that look farther than 8 squares see the same, cells a step later", async () => {
  const [places, cells] = RECIPES.filter((r) => r.includes("sum(around(there), there within 8)")),
    text = `place
  has grass
  has seen worth 0, fades 100%
${places
  .replace(/^place\n/, "")
  .replaceAll("around", "ring")
  .replace("far =", "wide =")
  .replace("within 5) / 81", "within 4) / 49")}
  -> seen at wide
${cells.replace(/^place\n/, "")}
  has energy
  divides when no
  dies when no
`,
    compiled = compile(text, { side: 64 }),
    w = await openSlowly({
      compiled,
      state: start(compiled, { side: 64, seed: 1, cells: 50, cell: { energy: 1 }, place: { grass: { from: 0, to: 1 } } }),
      seed: 2,
    });
  w.step(3); // (nothing changes the grass)
  const { lists, cells: many } = await w.state();
  for (let i = 0; i < many; i++) {
    const [x, y] = [0, 1].map((k) => Math.floor(lists["cell.place"].data[2 * i + k]));
    assert.ok(Math.abs(lists["cell.far"].data[i] - lists["place.seen"].data[64 * y + x]) < 1e-5);
  }
});
test("advice.md: an amount that is set keeps every digit", async () => {
  assert.ok(read("advice").includes("`has state worth 0, fades 100%`, and `-> state at next`"));
  const compiled = compile(
      "place\n  has state worth 0, fades 100%\n  has other worth 0\n  -> state at min(state(0, 0), 9)\n  other -> nothing\n  -> other at min(other, 9)\ncell\n  has energy\n  divides when no\n  dies when no\n",
      { side: 32 },
    ),
    some = Array.from({ length: 1024 }, (_, k) => Math.fround(((k * 7919) % 1009) / 1009)),
    lies = ({ number }: { number: number }) => some[number - 1],
    w = await openSlowly({
      compiled,
      state: start(compiled, { side: 32, seed: 1, cells: 0, place: { state: lies, other: lies } }),
      seed: 1,
    });
  w.step(20);
  assert.deepEqual(Array.from((await w.state()).lists["place.state"].data), some);
});
test("advice.md: with pairs of squares there is never more than one cell on a square", async () => {
  const some = Array.from({ length: 64 ** 2 }, (_, k) => k).filter((k) => (k * 7919) % 10 < 4),
    w = await alone(
      RECIPES.find((r) => r.includes("has column"))!,
      {
        cells: some.length,
        cell: {
          energy: 1,
          place: ({ number }) => [(some[number - 1] % 64) + 0.5, Math.floor(some[number - 1] / 64) + 0.5],
        } as Recipe["cell"],
      },
    ),
    wrap = (v: number) => ((Math.floor(v) % 64) + 64) % 64,
    homes = async () => {
      const { lists, cells } = await w.state(),
        [at, home] = ["place", "home"].map((name) => lists[`cell.${name}`].data);
      return Array.from({ length: cells }, (_, i) => wrap(at[2 * i + 1] + home[2 * i + 1]) * 64 + wrap(at[2 * i] + home[2 * i]));
    };
  let moved = 0;
  for (let step = 0, before = new Set(await homes()); step < 40; step++) {
    w.step(1);
    const now = await homes(),
      squares = new Set(now);
    assert.equal(squares.size, some.length, `step ${step + 1}`);
    moved += now.filter((q) => !before.has(q)).length;
    before = squares;
  }
  assert.ok(moved > 40 * 0.05 * some.length, `${moved} have moved to an empty square`);
});

test("states.md: the lists of world 3290", () => {
  const { form } = compile(lawsOf("3290"), { side: 64 }),
    [told] = blocks(read("states")),
    lines = told.split("\n").filter((l) => /^ {2}(place|cell)\./.test(l));
  assert.ok(lines.length > 8);
  lines.forEach((line, k) => {
    const [name, kind] = line.trim().split(/\s+/);
    assert.deepEqual([name, kind], [form[k].name, form[k].kind]);
    assert.ok(line.includes(form[k].shape.join(" x ")), line);
    assert.equal(line.includes("may be left out"), form[k].usual !== undefined, line);
  });
});
test("states.md: the recipe is that of world 3290", async () => {
  const recipe = JSON.parse(blocks(read("states"), "json")[0]);
  assert.deepEqual({ ...recipe, seed: undefined }, { ...(await recipeOf("3290")), seed: undefined });
  start(compile(lawsOf("3290"), recipe), recipe);
});
test("states.md: what a program imports is there", () => {
  const [example] = blocks(read("states"), "js"),
    names = example.match(/import \{ (.*?) \} from "@eumemic\/logos"/)![1].split(", ");
  for (const name of names) assert.equal(typeof logos[name as keyof typeof logos], "function", name);
});
