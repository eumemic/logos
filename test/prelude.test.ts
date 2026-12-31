// The words that are said with others in prelude.ts mean what stands there: a world that uses one of them is the same world with a function of its own that says the same.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { tokens } from "../src/parse.ts";
import { meanings, PRELUDE } from "../src/prelude.ts";
import type { State } from "../src/state.ts";
import { functions, LATER, values } from "../src/words.ts";
import { after, different } from "./help.ts";
import { world } from "./right.ts";

/** The same words as functions of a world: `mix_` for `mix`. */
const OWN = PRELUDE.split("\n")
  .filter((l) => /^\w+\(/.test(l))
  .map((l) => l.replace("(", "_("));
/** How each of them is tried. Where one has more to say than its meaning gets, both ways to write it. */
const USES: Record<string, (string | [word: string, own: string])[]> = {
  clamp: ["clamp(teeth, -1, skin)", "sum(clamp(taste, 0, [1, 2, 3, 0.5]) * (0..3))"],
  mix: ["mix(teeth, skin, 30%)", "mix(speed, (1, 0), skin).x", "mix(speed, 0, skin).y", "sum(mix(taste, food, 0.1))"],
  abs: ["abs(teeth)", "sum(abs(taste - 1))"],
  sign: ["sign(teeth)", "sum(sign(floor(taste)))"],
  round: ["round(teeth)", "round(door)"],
  sqrt: ["sqrt(teeth)", "sqrt(door)"],
  sigmoid: ["sigmoid(teeth)", "sigmoid(7 * teeth)"], // (below -60 the short way gives 0 instead of 1e-26)
  count: ["count(taste > food)"],
  share: ["sum(share(food) * (0..3))", "sum(share(taste) * (0..3))"],
  softmax: ["sum(softmax(taste) * (0..3))", "sum(softmax(10 * taste) * (0..3))"],
  dot: ["dot(speed, (teeth, skin))"],
  cross: ["cross(speed, (teeth, skin))"],
  length: ["length((teeth, skin))"],
  unit: ["unit((teeth, skin)).x", "unit((floor(skin), 0)).y"],
  limit: ["limit((teeth, skin), 2).x", "limit((teeth, skin), energy).y"],
  direction: ["direction(teeth).x", "sum(direction(taste).y)"],
  turned: ["turned((teeth, skin), skin).x", "sum(turned((1, 0.5), taste).y)"],
  fit: ["fit(skin, teeth)", "sum(fit(skin, (0..3) / 4) * taste)"],
  slope: [
    ["slope(grass).x", "slope_(grass, 1).x"],
    ["slope(grass + food[1], 3).y", "slope_(grass + food[1], 3).y"],
  ],
  toward: [
    ["toward(food[1]).x", "toward_(food[1], 1).x"], // (what slopes less than a millionth is even for `unit`, but not for `toward`)
    ["toward(grass + food[1], 2).y", "toward_(grass + food[1], 2).y"],
  ],
  near: ["near(2)", "near(4.5)"],
  besides: ["besides(soup, door)", "besides(soup(1, 0), 5)"], // (of several words: sum(soup[words]))
  chance: ["if chance(30%) then 1 else 0"], // (of a row each number draws a lot of its own)
  bell: ["bell()"],
  jitter: ["jitter().x", "length(jitter())"],
  bit: ["ones(xor(door, bit(5))) + bit(floor(15 * skin)) / 65536"],
  without: ["without(door, bit(3)) / 65536", "without(door, 0x0ff0) / 65536"],
  xor: ["xor(door, 0x0ff0) / 65536"],
  lowest: ["lowest(door)", "lowest(door & 0xc000)"],
  highest: ["highest(door)", "highest(door & 3)"],
};
const ways = (uses: (typeof USES)[string], name: string) =>
    uses.map((use) => (typeof use === "string" ? [use, use.replaceAll(`${name}(`, `${name}_(`)] : use)),
  top = OWN.join("\n");
/** These have a shorter way that isn't the same program. */
const SHORTER = ["near", "besides", ...Object.keys(USES).filter((name) => functions[name].f || name === "toward")];

test("all of them are tried here", () => assert.deepEqual([...meanings().keys()].sort(), Object.keys(USES).sort()));
for (const [name, uses] of Object.entries(USES))
  if (!SHORTER.includes(name))
    for (const [word, own] of ways(uses, name))
      test(word, () => {
        const [a, b] = [word, own].map((x) => world({ top, step: `    fear = ${x}` }));
        assert.notEqual(a, b);
        assert.deepEqual(compile(a).files, compile(b).files);
      });
test("those with a shorter way give the same numbers", async (t) => {
  // Each of them is a place in a row, so all are tried in the same two worlds. (Cells put down words, so that there is something to be found)
  const all = SHORTER.flatMap((name) => ways(USES[name], name)),
    laws = (k: 0 | 1) =>
      world({
        top,
        cell: `  remembers tried[${all.length}]`,
        step: `    energy -> soup[door] at 0.02 * skin\n    tried = [${all.map((w) => w[k]).join(", ")}]`,
      }),
    [a, b] = await Promise.all([laws(0), laws(1)].map((text) => after(text, [1, 25])));
  for (const [k, [word]] of all.entries())
    await t.test(word, () =>
      a.forEach((state, s) => {
        const [x, y] = [state, b[s]].map(({ lists }) => lists["cell.tried"].data.filter((_, i) => i % all.length === k));
        assert.deepEqual(x, y, `after ${state.time} steps`);
        assert.ok(!s || new Set(x).size > 1, "they are all the same");
      }),
    );
  assert.deepEqual(
    a.map((state, s) => different(state, b[s])),
    [[], []],
  );
});

test("they are said in words that no world can name itself", () => {
  const all = OWN.flatMap((line, k) => {
    const [name] = line.split("_("),
      { params } = meanings().get(name)!;
    return tokens(line, k)
      .filter((t) => t.kind === "name")
      .map((t) => t.text)
      .filter((word) => ![`${name}_`, "x", "y", ...params].includes(word));
  });
  // `there` is what a sum gives, whatever else there is
  for (const word of new Set(all))
    assert.ok(
      ["if", "then", "else", "within", "there"].includes(word) ||
        (functions[word] ? !functions[word].later : word in values && !LATER.includes(word)),
      word,
    );
});
test("a world can call its own things as they call theirs", async () => {
  const laws = (row: string, x: string, v: string, soup: string, turning: string) =>
    world({
      place: `  has ${turning}[angle] worth 0, fades 10%, spreads 40%`,
      cell: `  inherits ${row}[food]\n  inherits ${x}\n  remembers ${v} direction`,
      step: [
        `    ${v} = limit(turned(mix(${v}, speed, 0.1), 0.1) + direction(${x}), 3)`,
        `    ${soup} = length(unit(${v})) + dot(${v}, speed) + cross(${v}, speed) + fit(skin, ${x})`,
        `    fear = clamp(round(sum(share(${row}))), 0, 5) + count(${row} > 0) + sqrt(sign(${x})) + bell() + ${soup} + sum(${turning})`,
      ].join("\n"),
    });
  // How something is called has a say in what the first cells are like, so all of them begin like the first ones here
  let first: State["lists"][string]["data"][] | null = null;
  /** All numbers after a few steps, whatever they are called. */
  const numbers = async (names: Parameters<typeof laws>) => {
      const [{ lists }] = await after(laws(...names), [3], 300, (state) => {
        first ??= Object.values(state.lists).map((l) => l.data.slice());
        Object.values(state.lists).forEach(({ data }, k) => data.set(first![k]));
      });
      return Object.values(lists).map((l) => l.data);
    },
    usual = await numbers(["genes", "tail", "going", "all", "nest"]);
  for (const names of [
    ["row", "far", "v", "most", "w"],
    ["low", "p", "w", "bits", "row"],
    ["word", "a", "b", "t", "k"],
    ["angle", "r", "x", "far", "v"],
  ] as Parameters<typeof laws>[])
    assert.deepEqual(await numbers(names), usual, names.join(", "));
});
