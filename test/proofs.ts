// What is proven about a text, before its marks are written down (marks.ts). That takes about a second for each:
// - Its programs do what the laws mean: meaning.ts works out a few steps straight from the laws, without knowing anything of the programs.
// - This computer's card computes exactly what the processor does, on which every calculation is defined to the last bit (software.ts). And it draws a picture without complaining.
// - If it is a closed world, nothing gets lost, and nothing comes out of nothing.
// usage: node test/proofs.ts [NAME ...]      all, or some: only needed if one of these proofs has changed itself
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import v8 from "node:v8";
import { compile } from "../src/compile.ts";
import { openHere } from "../src/here.ts";
import { read } from "../src/laws.ts";
import { openSlowly } from "../src/software.ts";
import { check, mark } from "../src/state.ts";
import { all, CLOSED } from "./closed.ts";
import { anything, first, knobsOf, lawsOf, share, WORLDS } from "./help.ts";
import { differences, moment, Step } from "./meaning.ts";
import { apart } from "./suite.ts";

v8.setFlagsFromString("--max-optimized-bytecode-size=10000000"); // or the longest programs stay slow on the processor

export async function prove(name: string, laws: string): Promise<void> {
  await meaning(name, laws);
  await card(name, laws);
  if (CLOSED[name]) await books(name);
}
async function meaning(name: string, laws: string): Promise<void> {
  const knobs = await knobsOf(name),
    compiled = compile(laws, { side: 32, ...knobs }),
    // What laws.ts gives are objects, and they have to be the same ones for the laws and for the state
    { world, form } = read(laws, { side: 32, ...knobs }),
    programs = await openSlowly({ compiled, state: await first(name, compiled, 400), seed: 5, mutations: false });
  for (const many of [0, 1, 5]) {
    programs.step(many);
    const before = check(compiled, await programs.state({ genes: true })), // what comes out of a world has to be a state of it
      step = new Step(world, moment(form, before));
    programs.step(1);
    const after = moment(form, await programs.state({ genes: true })),
      meant = step.go(after.soup),
      odd = differences(meant, after);
    assert.deepEqual(odd, [], `${name}, step ${meant.time}: the programs don't do what the laws mean`);
  }
}
async function card(name: string, laws: string): Promise<void> {
  const side = WORLDS.includes(name) ? 64 : 32,
    compiled = compile(laws, { side, ...(await knobsOf(name)) }),
    state = await first(name, compiled, side ** 2 / 4),
    here = await openHere({ compiled, state, seed: 7, pictures: true }),
    processor = await openSlowly({ compiled, state, seed: 7, races: true });
  for (const many of [1, 2, 7, 20]) {
    await here.go(many);
    processor.step(many);
    const [a, b] = [await here.state({ genes: true }), await processor.state({ genes: true })];
    if ((await mark(a)) !== (await mark(b)))
      assert.deepEqual(apart(a, b), [], `${name}, after ${a.time} steps: the card computes something else than the processor`);
  }
  const picture = await here.picture(64);
  assert.ok(
    picture.some((v, k) => k % 4 < 3 && v > 0),
    `${name}: the picture is black`,
  );
  assert.deepEqual(here.errors, []);
  here.close();
}
async function books(name: string): Promise<void> {
  const { laws, worth } = CLOSED[name],
    compiled = compile(laws, { side: 32 }),
    world = await openSlowly({ compiled, state: anything(compiled, 200), seed: 3 }),
    before = all(await world.state({ genes: true }), worth);
  world.step(60);
  const after = all(await world.state({ genes: true }), worth);
  // The amounts in memory have 24 bits, so their last digits get lost now and then, up as often as down
  assert.ok(Math.abs(after / before - 1) < 0.0005, `${name}: ${before} at the beginning, ${after} after 60 steps`);
}

if (import.meta.main) {
  const { TEXTS } = await import("./marks.ts"),
    wanted = process.argv.slice(2),
    known = [...WORLDS.map((name): [string, string] => [name, lawsOf(name)]), ...TEXTS].filter(
      ([n]) => !wanted.length || wanted.includes(n),
    ),
    PARTS = 5;
  if (process.env.SHARE || known.length < PARTS) {
    for (const [name, laws] of share(known)) await prove(name, laws);
    process.exit();
  }
  // In a few processes at once, because all of this happens on the processor
  const began = performance.now(),
    ends = await Promise.all(
      Array.from(
        { length: PARTS },
        (_, k) =>
          new Promise<number>((end) =>
            spawn(process.execPath, [import.meta.filename], {
              stdio: "inherit",
              env: { ...process.env, SHARE: `${k + 1}/${PARTS}` },
            }).on("exit", (code) => end(code ?? 1)),
          ),
      ),
    ),
    bad = ends.filter(Boolean).length;
  console.log(
    bad ? "Not everything is proven." : `${known.length} texts are proven, ${((performance.now() - began) / 1000).toFixed(0)} s`,
  );
  process.exit(bad ? 1 : 0);
}
