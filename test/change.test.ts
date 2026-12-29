// Laws in which something is different, and what is different between two of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { change, differences } from "../src/change.ts";
import type { Change, Differences } from "../src/change.ts";
import { compile } from "../src/compile.ts";
import { Misfits } from "../src/state.ts";
import { lawsOf, WORLDS } from "./help.ts";

const LAWS = `# Grazers
#
# They graze.
knob drift  = 40%   from 0 to 200%    # how much of it moves on
knob upkeep =0.02 from 0.001 to 0.1

place
  has grass  spreads drift
  has scent  worth 0
      fades 1%, spreads 40%
  -> grass   at 0.01 * (1 - grass)    # it grows

cell
  has energy
  remembers fear

  each step
    if fear > 1
      speed = (0, 0)
      # nobody is afraid for long
      fear = 0
    else
      fear = 0
    grass -> energy     at 0.1 * grass   # it eats

    energy -> nothing   at upkeep
  divides when energy > 1
  dies when energy = 0
`;
/** What becomes of LAWS: with these lines instead of those. All else has to stay as it is, to the last space. */
const becomes = (what: Change, ...lines: [old: string, now: string][]) => {
  let text = LAWS;
  for (const [old, now] of lines) {
    assert.equal(text.split(old).length, 2, old);
    text = text.replace(old, now);
  }
  assert.equal(change(LAWS, what), text);
};
/** This is refused, and these words say why. */
const refused = (what: Change, words: string) =>
  assert.throws(
    () => change(LAWS, what),
    (e) => {
      assert.ok(e instanceof Misfits);
      assert.ok(e.message.includes(words), `it said: ${e.message}\nwanted: ${words}`);
      return true;
    },
  );

test("a knob: only its value changes, and it is written as somebody has said it", () => {
  becomes({ set: { drift: "10%", upkeep: 0.05 } }, ["= 40%   from", "= 10%   from"], ["=0.02 from", "=0.05 from"]);
  refused({ set: { drif: 0.1 } }, "There is no knob `drif`. Did you mean `drift`?");
  refused({ set: { bright: 0.1 } }, "There is no knob `bright`, only drift, upkeep.");
  refused({ set: { drift: "201%" } }, "`drift` goes from 0 to 200%, and 201% lies outside.");
  refused({ set: { drift: "0.1 from 0 to 9 #" } }, "`drift` needs a number like 40%, and is `0.1 from 0 to 9 #`.");
  refused({ set: { drift: "a lot", upkeep: 7 } }, "\n`upkeep` goes from 0.001 to 0.1");
});
test("a line: spaces and remarks don't count, and the new one stands as far in as the old one", () => {
  const now = "    grass -> energy at 0.2 * grass\n";
  for (const old of [
    "grass->energy at 0.1*grass",
    "    grass  ->  energy at 0.1 * grass  # as before",
    "\ngrass -> energy at 0.1 * grass\n",
  ])
    for (const by of ["", "        "])
      becomes({ lines: [[old, `${by}grass -> energy at 0.2 * grass`]] }, [
        "    grass -> energy     at 0.1 * grass   # it eats\n",
        now,
      ]);
  becomes({ lines: [["remembers fear", ""]] }, ["  remembers fear\n", ""]);
  becomes({ lines: [["fades 1%, spreads 40%", "fades 2%"]] }, ["      fades 1%, spreads 40%", "      fades 2%"]);
  becomes({ lines: [["# Grazers", "# Grazers that drift"]] }, ["# Grazers\n", "# Grazers that drift\n"]);
  assert.equal(
    change(LAWS.replaceAll("\n", "\r\n"), { set: { drift: 1 }, lines: [["remembers fear", "remembers awe\nhas load"]] }).match(
      /[^\r]\n/,
    ),
    null,
  );
});
test("several lines: those that are in both stay with their remarks, and what isn't mentioned stays, too", () => {
  becomes(
    {
      lines: [
        ["grass -> energy at 0.1 * grass", "grass -> energy at 0.1 * grass\nif energy > 2\n  energy -> scent at 0.1  # it calls"],
      ],
    },
    ["# it eats\n", "# it eats\n    if energy > 2\n      energy -> scent at 0.1  # it calls\n"],
  );
  becomes({ lines: [["speed = (0, 0)\nfear = 0", "speed = (0, 0)\nfear = 0.5"]] }, [
    "for long\n      fear = 0\n",
    "for long\n      fear = 0.5\n",
  ]);
  becomes({ lines: [["else\n  fear = 0", "fear = 0"]] }, ["    else\n      fear = 0\n", "    fear = 0\n"]);
  becomes({ lines: [["  dies when energy = 0", "    fear -> nothing at 1\n  dies when energy = 0\nshow\n  cells by fear"]] }, [
    "  dies when energy = 0\n",
    "    fear -> nothing at 1\n  dies when energy = 0\nshow\n  cells by fear\n",
  ]);
});
test("a line that can't be found, or not for certain", () => {
  refused(
    { lines: [["grass -> energy", "x"]] },
    "There is no line `grass -> energy`. Line 24 is `grass -> energy     at 0.1 * grass   # it eats`. Only whole lines can be changed.",
  );
  refused(
    { lines: [["fear = 0", "fear = 1"]] },
    "`fear = 0` stands there 2 times: in line 21, 23. Take a line before or behind it along",
  );
  refused({ lines: [["remembers fear\nhas energy", "x"]] }, "each of these lines is there, but not one after the other");
  refused({ lines: [["", "has load"]] }, "To put in something new, say behind which line");
  refused(
    { lines: [["each step\nif fear > 1", "each step\nif fear > 2"]] },
    "Indent `each step` and what follows it as in the laws",
  );
  refused({ set: { drift: 1 }, lines: [["knob drift = 40% from 0 to 200%", ""]] }, "Line 4 is in two of the changes");
});

test("texts from strangers don't take long", () => {
  const some = (n: number, what = "a = 1") => `${what}\n`.repeat(n),
    long = " ".repeat(60_000),
    quick = (what: string, text: string, how: Change, words: RegExp) => {
      const begun = performance.now(),
        memory = process.memoryUsage().arrayBuffers + process.memoryUsage().heapUsed;
      assert.throws(() => change(text, how), words, what);
      assert.ok(performance.now() - begun < 500, `${what}: ${Math.round(performance.now() - begun)} ms`);
      assert.ok(process.memoryUsage().arrayBuffers + process.memoryUsage().heapUsed - memory < 60e6, `${what}: memory`);
    };
  quick("equal lines", some(20_000), { lines: [[some(10_000), "b"]] }, /stands there 10001 times: in line 1, 2, 3, 4, 5 \.\.\./);
  quick("nearly equal lines", some(20_000), { lines: [[`${some(10_000)}b`, "b"]] }, /There is no line `b`/);
  quick("the same mistake again and again", some(20_000), { lines: Array(20_000).fill(["b", ""]) }, /There is no line `b`/);
  quick(
    "two changes of one line",
    `${some(20_000)}b`,
    { lines: Array(20_000).fill(["b", ""]) },
    /Line 20001 is in two of the changes/,
  );
  quick(
    "many knobs that there aren't",
    LAWS,
    { set: Object.fromEntries([...Array(50_000).keys()].map((k) => [`b${k}`, 1])) },
    /no knob `b0`/,
  );
  quick(
    "spaces",
    `knob a = 1 from 0${long}\n${long}to 2`,
    { set: { a: 1 }, lines: [[`x${long}y`, long]] },
    /There is no knob `a`/,
  );
  const begun = performance.now(),
    { lines } = differences(some(20_000), some(20_000, "b = 1"));
  assert.deepEqual([lines[0].old.length, lines[0].now.length], [20_000, 20_000]);
  assert.ok(performance.now() - begun < 500);
});
test("nothing hides behind a remark: it goes to the end of the line, for the compiler, too", () => {
  for (const sign of ["\r", "\u2028", "\u2029"]) {
    const other = LAWS.replace("# it eats", `# it eats${sign}+ 0.5`);
    assert.deepEqual(compile(other, { side: 64 }).files, compile(LAWS, { side: 64 }).files);
    assert.deepEqual(differences(LAWS, other), { knobs: [], lines: [] });
  }
});

test("what is different: knobs, and lines without their spaces and remarks", () => {
  const now = LAWS.replace("40%   from", "0.3 from")
    .replace("=0.02 from", "= 2% from")
    .replace("# it eats", "# it grazes")
    .replace("  has energy\n", "  has energy\n  has load   # it carries\n")
    .replace("      # nobody is afraid for long\n      fear = 0\n", "      fear =  0.5\n");
  assert.deepEqual(differences(LAWS, now), {
    knobs: [{ name: "drift", old: "40%", now: "0.3" }],
    lines: [
      { old: [], now: ["  has load"], at: [14, 14] },
      { old: ["      fear = 0"], now: ["      fear =  0.5"], at: [20, 20] },
    ],
  } satisfies Differences);
  const { lines } = differences(LAWS, LAWS.replace("    else\n      fear = 0\n", "    fear = 0\n"));
  assert.deepEqual(lines, [{ old: ["    else", "      fear = 0"], now: ["    fear = 0"], at: [21, 21] }], "in another block");
});
/** What was found, as changes of the old laws: from the last one to the first, each with as many lines around it as it takes to say where it belongs. */
function again(old: string, { knobs, lines }: Differences): string {
  let laws = change(old, { set: Object.fromEntries(knobs.map(({ name, now }) => [name, now])) });
  const deep = (l: string) => l.match(/^ */)![0].length;
  for (const {
    old: gone,
    now,
    at: [at],
  } of lines.toReversed()) {
    const code = laws.split("\n").flatMap((l, k) => (/^\s*[^\s#]/.test(l) ? [{ l, before: k < at }] : [])),
      first = code.filter((c) => c.before).length,
      all = code.map((c) => c.l);
    for (let k = 1; ; k++) {
      const before = all.slice(Math.max(first - k, 0), first),
        behind = all.slice(first + gone.length, first + gone.length + k),
        from = [...before, ...gone, ...behind];
      if (now.length && !from.some((l) => deep(l) === deep(now[0]))) continue;
      try {
        laws = change(laws, { lines: [[from.join("\n"), [...before, ...now, ...behind].join("\n")]] });
        break;
      } catch (e) {
        if (k > all.length) throw e;
      }
    }
  }
  return laws;
}
test("whoever changes what is different gets laws that say the same", () => {
  WORLDS.forEach((name, k) => {
    const [old, now] = [lawsOf(name), lawsOf(WORLDS[(k + 1) % WORLDS.length])],
      made = again(old, differences(old, now));
    assert.deepEqual(differences(made, now), { knobs: [], lines: [] }, name);
    assert.deepEqual(compile(made, { side: 64 }).files, compile(now, { side: 64 }).files, name);
  });
});
