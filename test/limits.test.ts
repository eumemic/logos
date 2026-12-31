// How large laws may be. Whoever compiles those of others must not run out of memory with them, nor out of room for calls: so everything here happens in a thread that has only half as much of that as usual, and little memory.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { compile } from "../src/compile.ts";
import type { Parts } from "./right.ts";
import { world } from "./right.ts";
import { busy } from "./help.ts";

/** What becomes of laws: "fine", or the number of the line in which something is wrong, and what. */
type Said = { line: number; text: string } | "fine";
const compileThere = `
  const { parentPort, workerData } = require("node:worker_threads");
  import(workerData.compile).then(({ compile }) => {
    parentPort.postMessage(workerData.laws.map((laws) => {
      try {
        compile(laws, { side: 64 });
        return "fine";
      } catch (e) {
        return e.list ? { line: e.list[0].at.line, text: e.list[0].message } : { line: -1, text: String(e) };
      }
    }));
  });`;
const tried = (laws: string[]): Promise<Said[]> =>
  new Promise((done, fail) => {
    const thread = new Worker(compileThere, {
      eval: true,
      workerData: { compile: new URL("../src/compile.ts", import.meta.url).href, laws },
      resourceLimits: { stackSizeMb: 0.7, maxOldGenerationSizeMb: 64 }, // (0.2 of these 0.7 are kept back)
    });
    const late = setTimeout(() => {
      fail(new Error("It doesn't come to an end."));
      void thread.terminate();
    }, 20_000);
    thread
      .on("message", done)
      .on("error", fail)
      .on("exit", () => clearTimeout(late));
  });
const lines = (many: number, line: (k: number) => string): string => Array.from({ length: many }, (_, k) => line(k)).join("\n");

/** Names of which each has two ways to the one before. */
const ways = (many: number, none = "nobody"): string =>
  lines(many, (k) => `    a${k + 1} = if energy > ${k + 1} then a${k} else (if energy > ${k}.5 then a${k} else ${none})`);

/** Something that builds on itself again and again: laws for so many times, how often that may be at least, and what is said if it is too much, at which line of them. */
const AGAIN: [what: string, laws: (many: number) => Parts, enough: number, said: RegExp, at: RegExp][] = [
  [
    "lines of which each needs the one before",
    (n) => ({ step: `    a0 = energy\n${lines(n, (k) => `    a${k + 1} = a${k} * 1.01 + ${k}`)}` }),
    400,
    /^Too much builds on one another/,
    /a501 = /,
  ],
  [
    "something that is remembered, and set again and again",
    (n) => ({ step: lines(n, (k) => `    fear = fear * 1.01 + ${k}`) }),
    400,
    /^Too much builds on one another/,
    /\+ 500$/,
  ],
  [
    "nets that listen to nets",
    (n) => ({ step: `    n0 = energy\n${lines(n, (k) => `    think with 1 units about n${k}, 1 says n${k + 1}`)}` }),
    100,
    /^Too much builds on one another/,
    /think with/,
  ],
  [
    "cases",
    (n) => ({
      step: `    if energy > 0\n      fear = 0\n${lines(n, (k) => `    else if energy > ${k}\n      fear = ${k}`)}`,
    }),
    300,
    /^Too much builds on one another/,
    /else if/,
  ],
  [
    "arrows from the same amount",
    (n) => ({ step: lines(n, (k) => `    grass -> energy at 0.0001 * grass * ${k}`) }),
    300,
    /^Too much builds on one another/,
    /grass -> energy/,
  ],
  [
    "arrows from others",
    (n) => ({ step: lines(n, (k) => `    other.energy -> energy at 0.0001 * ${k} * other.energy`) }),
    300,
    /^Too much builds on one another/,
    /other.energy -> energy/,
  ],
  [
    "arrows that need what the one before has moved",
    (n) => ({
      cell: lines(n, (k) => `  has s${k}`),
      step: `    b0: grass -> energy at 0.1 * grass\n${lines(n, (k) => `    b${k + 1}: s${k} -> energy at 0.1 * b${k}`)}`,
    }),
    50,
    /^Too much builds on one another/,
    /-> energy/,
  ],
  [
    "formulas that use formulas",
    (n) => ({ cell: `  a0 = energy\n${lines(n, (k) => `  a${k + 1} = a${k} * 1.01 + ${k}`)}`, step: `    fear = a${n}` }),
    100,
    /^Too much lies within one another/,
    /a\d+ = a\d+/,
  ],
  [
    "long sums",
    (n) => ({ step: `    fear = ${Array.from({ length: n }, (_, k) => `energy * ${k}`).join(" + ")}` }),
    150,
    /^This is too long for one calculation/,
    /fear = /,
  ],
  [
    "brackets",
    (n) => ({ step: `    fear = ${"(".repeat(n)}energy${" + 1)".repeat(n)}` }),
    90,
    /^Too much lies within one another/,
    /fear = /,
  ],
  ["signs", (n) => ({ step: `    fear = ${"-".repeat(n)}energy` }), 90, /^Too much lies within one another/, /fear = /],
  [
    "cases inside of a calculation",
    (n) => ({ step: `    fear = ${Array.from({ length: n }, (_, k) => `if energy > ${k} then ${k} else `).join("")}0` }),
    90,
    /^Too much lies within one another/,
    /fear = /,
  ],
  [
    "formulas that are only other names for a cell",
    (n) => ({ cell: `  a0 = met\n${lines(n, (k) => `  a${k + 1} = a${k}`)}`, step: `    speed = toward(a${n})` }),
    100,
    /^Too much lies within one another/,
    /a\d+ = a\d+/,
  ],
  [
    "functions that hand on a cell",
    (n) => ({ cell: `  a0(x) = x\n${lines(n, (k) => `  a${k + 1}(x) = a${k}(x)`)}`, step: `    speed = toward(a${n}(met))` }),
    100,
    /^Too much lies within one another/,
    /a\d+\(x\) = a\d+/,
  ],
  [
    "formulas that name a cell in one case",
    (n) => ({
      cell: `  a0 = met\n${lines(n, (k) => `  a${k + 1} = if energy > ${k} then a${k} else nobody`)}`,
      step: `    a${n}.energy -> energy at 0.1`,
    }),
    100,
    /^Too much lies within one another/,
    /a\d+ = if/,
  ],
  // With each of these there are twice as many ways through a text or a graph, so nobody may follow them all
  [
    "a number between two others, again and again",
    (n) => ({ step: `    fear = if ${"(0 < ".repeat(n)}energy${" < 2)".repeat(n)} then sum(other.energy) else 0` }),
    90,
    /^Too much lies within one another/,
    /fear = /,
  ],
  [
    "one of two cells, for a mother",
    (n) => ({
      cell: "  remembers front cell",
      divides: `    a0 = if energy > 0.1 then met else front\n${ways(n)}\n    front = a${n}`,
    }),
    200,
    /^Too much builds on one another/,
    /a\d+ = if/,
  ],
  [
    "her daughter or somebody else",
    (n) => ({
      cell: "  remembers front cell",
      divides: `    a0 = if energy > 0.1 then child else front\n${ways(n)}\n    front = a${n}`,
    }),
    200,
    /^Too much builds on one another/,
    /a\d+ = if/,
  ],
  [
    "one of two numbers, for a daughter",
    (n) => ({ divides: `    a0 = 1\n${ways(n, "0")}\n    child.fear = a${n}` }),
    200,
    /^Too much builds on one another/,
    /a\d+ = if/,
  ],
  [
    "one of two cells, from which something is taken",
    (n) => ({
      cell: "  remembers front cell",
      step: `    a0 = if energy > 0.1 then met else front\n${ways(n)}\n    a${n}.energy -> energy at 0.1 * a${n}.energy`,
    }),
    200,
    /^Too much builds on one another/,
    /a\d+ = if/,
  ],
  [
    "blocks",
    (n) => ({ step: `${lines(n, (k) => `${"  ".repeat(k + 2)}if energy > ${k}`)}\n${"  ".repeat(n + 2)}fear = 1` }),
    90,
    /^Too many blocks lie within one another/,
    /if energy > \d+$/,
  ],
];
test("a long function that many formulas use, and formulas that ask each other again and again, don't keep the compiler busy", () => {
  /** So many parts, in brackets within brackets. */
  const wide = (parts: string[]): string =>
      parts.length <= 100
        ? parts.join(" + ")
        : wide(
            Array.from(
              { length: Math.ceil(parts.length / 100) },
              (_, k) => `(${parts.slice(100 * k, 100 * k + 100).join(" + ")})`,
            ),
          ),
    row = (many: number, of: (k: number) => string) => Array.from({ length: many }, (_, k) => of(k)),
    laws = (place: string) => `place\n  has a\n${place}\ncell\n  has energy\n  divides when no\n  dies when no\n`,
    big = `  big(${row(12, (k) => `p${k}`).join(", ")}) = ${wide(row(8000, (k) => `p${k % 12}`))}`,
    call = `big(${Array(12).fill("a").join(", ")})`;
  for (const [text, why] of [
    [
      `${big}\n${row(1500, (k) => `  f${k} = ${call}`).join("\n")}\n  all_ = ${wide(row(1500, (k) => `f${k}`))}\n  a -> nothing at 1% * all_(1, 0)`,
      /Too much has to be worked out/,
    ],
    [`${big}\n  f = ${wide(row(1500, () => call))}\n  a -> nothing at 1% * f(1, 0)`, /Too much has to be worked out/],
    [
      `  f0 = a\n${row(80, (k) => `  f${k + 1} = f${k}(5, 0) + f${k}(-5, 0)`).join("\n")}\n  a -> nothing at 1% * min(f80(1, 0), 1)`,
      /80 times over, and 16 are the most/,
    ],
  ] as const) {
    const from = busy();
    assert.throws(() => compile(laws(text), { side: 64 }), why);
    const ms = busy() - from;
    assert.ok(ms < 3000, `it took ${Math.round(ms)} ms`);
  }
});
test("what builds on itself again and again is refused, with its line, and until then it needs no more than half of the room", async () => {
  const laws = AGAIN.flatMap(([, laws, enough]) => [enough, 3000].map((n) => world(laws(n)))),
    said = await tried(laws);
  AGAIN.forEach(([what, , enough, text, at], k) => {
    const [few, many] = said.slice(2 * k);
    assert.equal(few, "fine", `${what}, ${enough} times: ${JSON.stringify(few)}`);
    assert.ok(many !== "fine", what);
    assert.match(many.text, text, what);
    assert.match(laws[2 * k + 1].split("\n")[many.line], at, what);
  });
});
test("thousands of names need little memory", async () => {
  const names = (n: number, value: (k: number) => string) => world({ step: lines(n, (k) => `    a${k} = ${value(k)}`) }),
    cases = world({ step: lines(2000, (k) => `    if energy > ${k}\n      a${k} = ${k}`) });
  assert.deepEqual(await tried([names(4000, () => "energy"), names(4000, (k) => `energy * ${k} + fear`), cases]), [
    "fine",
    "fine",
    "fine",
  ]);
});
test("nobody looks for long for a name like one that is far too long", async () => {
  const from = busy(),
    [said] = await tried([world({ cell: `  remembers ${"b".repeat(30_000)}`, step: `    fear = ${"a".repeat(30_000)}` })]);
  assert.match((said as { text: string }).text, /^There is no `aaaa/);
  assert.ok(busy() - from < 3000);
});
