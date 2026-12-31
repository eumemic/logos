// marks.json: checksums of what comes out of all texts after a few steps, on every device, to the last bit. They only change when Logos changes what laws mean.
// So they are the test that finds nearly every mistake, and a quick one: as long as they stay the same, everything that has ever been proven about these texts still holds (proofs.ts). Only a text whose marks are new has to be proven again, and --note does that.
// usage: node test/marks.ts          does this computer's card compute what stands there?
//        node test/marks.ts --note   writes down what is new or different, once it is proven. With names behind it only these are looked at
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { compile } from "../src/compile.ts";
import { device, openHere } from "../src/here.ts";
import { mark } from "../src/state.ts";
import { VERSION } from "../src/version.ts";
import { CLOSED } from "./closed.ts";
import { anything, CASES, lawsOf, recipeOf, TESTED } from "./help.ts";
import { RIGHT } from "./right.ts";
import { alsoLarge, noted, STEPS as WORLD_STEPS } from "./suite.ts";
import type { Known, Marks } from "./suite.ts";

const FILE = `${import.meta.dirname}/marks.json`,
  STEPS = [1, 30], // (after 16 cells are sorted)
  LATE = WORLD_STEPS.slice(-1);
/** All worlds, in the size in which every device looks at them. */
export const worlds: Known[] = alsoLarge(
  await Promise.all(TESTED.map(async (name) => ({ name, laws: lawsOf(name), recipe: await recipeOf(name) }))),
);
/** All small texts: each about something that the language can do. */
export const TEXTS = new Map<string, string>([
  ...CASES.filter((name) => !TESTED.includes(name)).map((name): [string, string] => [name, lawsOf(name)]),
  ...RIGHT,
  ...Object.entries(CLOSED).map(([name, { laws }]): [string, string] => [name, laws]),
]);
export const marks = (): Marks => JSON.parse(readFileSync(FILE, "utf8"));

/** Does something with all of these, a few at a time. */
export async function each<T>(
  all: T[],
  what: (one: T) => Promise<void>,
  atOnce = Math.min(8, availableParallelism()),
): Promise<void> {
  const left = [...all];
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let one = left.shift(); one !== undefined; one = left.shift()) await what(one);
    }),
  );
}
/** What comes out of a small text on this computer's card. `still`: whether cells keep their places in memory; no world may depend on that. */
export async function marksOf(
  laws: string,
  { still, steps = STEPS }: { still?: boolean; steps?: number[] } = {},
): Promise<string[]> {
  const compiled = compile(laws, { side: 32, still }),
    w = await openHere({ compiled, state: anything(compiled, 256), seed: 7 }),
    out: string[] = [];
  for (const step of steps) {
    await w.go(step - w.time);
    out.push(await mark(await w.state({ genes: true })));
  }
  if (w.errors.length) throw new Error(w.errors[0]);
  w.close();
  return out;
}
/** Which texts come out differently from what is written down, or are new. Only the last mark of each is looked at: whatever is different once stays so. `only`: not all, but these. */
export async function news(old: Marks, which: "worlds" | "texts" | "all" = "all", only: string[] = []): Promise<string[]> {
  const found: string[] = [],
    all = [...(which === "texts" ? [] : worlds), ...(which === "worlds" ? [] : TEXTS)],
    wanted = all.filter((one) => !only.length || only.includes(Array.isArray(one) ? one[0] : one.name));
  await each(wanted, async (one) => {
    const [name, last, now] = Array.isArray(one)
      ? [one[0], old.texts?.[one[0]]?.at(-1), await marksOf(one[1], { steps: STEPS.slice(-1) })]
      : [one.name, old.worlds[one.name]?.at(-1), (await noted([one], device, LATE))[one.name]];
    if (now[0] !== last) found.push(name);
  });
  return found;
}

if (import.meta.main) {
  const began = performance.now(),
    old = marks(),
    only = process.argv.slice(2).filter((a) => !a.startsWith("--")),
    other = await news(old, "all", only),
    seconds = () => `${((performance.now() - began) / 1000).toFixed(1)} s`;
  if (!other.length) console.log(`all ${only.length || worlds.length + TEXTS.size} texts come out as they should, ${seconds()}`);
  else if (!process.argv.includes("--note")) {
    console.log(`${other.length} come out differently, or are new: ${other.join("; ")}`);
    process.exitCode = 1;
  } else {
    const changed = other.filter((name) => old.worlds[name] ?? old.texts?.[name]);
    if (changed.length && old.version === VERSION) {
      console.log(
        `Laws have another meaning now, in ${changed.join("; ")}. If that is meant, raise VERSION in src/version.ts first.`,
      );
      process.exit(1);
    }
    const { prove } = await import("./proofs.ts"), // (only here: it needs this file, too)
      all: Marks = { version: VERSION, worlds: { ...old.worlds }, texts: { ...old.texts } };
    for (const name of other) {
      const known = worlds.find((w) => w.name === name);
      if (!known?.side) await prove(name, known?.laws ?? TEXTS.get(name)!); // (of worlds in full size the small one is proven)
      if (known) Object.assign(all.worlds, await noted([known], device));
      else all.texts[name] = await marksOf(TEXTS.get(name)!);
      console.log(`${name}: proven`);
    }
    // In order, and without those that aren't there any more
    const sorted = (marks: Record<string, string[]>, there: Iterable<string>) =>
      Object.fromEntries([...there].sort().map((name) => [name, marks[name]]));
    all.worlds = sorted(
      all.worlds,
      worlds.map((w) => w.name),
    );
    all.texts = sorted(all.texts, TEXTS.keys());
    // Each text on a line, as prettier wants it
    writeFileSync(
      FILE,
      `${JSON.stringify(all, null, 2).replace(/\[\s+([^\]]*?)\s+\]/g, (_, row: string) => `[${row.replace(/\s+/g, " ")}]`)}\n`,
    );
    console.log(`${other.length} are written down, ${seconds()}`);
  }
  process.exit();
}
