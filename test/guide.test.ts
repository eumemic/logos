// The guide: every example in it has to be right, and it has to know all words.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import * as logos from "../src/index.ts";
import { start } from "../src/start.ts";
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
for (const example of blocks(read("laws")))
  test(`laws.md: ${example.trim().split("\n")[0]} ...`, () => {
    const text = whole(example);
    try {
      compile(text, { side: 64 });
    } catch (e) {
      assert.fail(`${(e as Error).message}\n--- in\n${text}`);
    }
  });
test("laws.md has examples", () => assert.ok(blocks(read("laws")).length >= 10));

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
  start(compile(lawsOf("3290"), { side: 512 }), recipe);
});
test("states.md: what a program imports is there", () => {
  const [example] = blocks(read("states"), "js"),
    names = example.match(/import \{ (.*?) \} from "logos"/)![1].split(", ");
  for (const name of names) assert.equal(typeof logos[name as keyof typeof logos], "function", name);
});
test("README.md: its laws are right, and nothing in them is left over", () => {
  const [laws] = blocks(readFileSync(`${import.meta.dirname}/../README.md`, "utf8"));
  assert.deepEqual(compile(laws, { side: 64 }).notes, []);
});
