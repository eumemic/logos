// Do the programs do what the laws mean? For each world and each small text a few steps are worked out twice: by the compiled programs, on the processor, and by meaning.ts, which knows nothing of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { read } from "../src/laws.ts";
import { openSlowly } from "../src/software.ts";
import { check } from "../src/state.ts";
import { ALL, first, share } from "./help.ts";
import { differences, moment, Step } from "./meaning.ts";

for (const [name, text] of share(ALL))
  test(`${name}: programs do what the laws mean`, async () => {
    const compiled = compile(text, { side: 32 }),
      // What laws.ts gives are objects, and they have to be the same ones for the laws and for the state
      { world, form } = read(text, { side: 32 }),
      programs = await openSlowly({ compiled, state: await first(name, compiled, 400), seed: 5, mutations: false });
    for (const many of [0, 1, 5]) {
      programs.step(many);
      const before = check(compiled, await programs.state()), // what comes out of a world has to be a state of it
        step = new Step(world, moment(form, before)),
        meant = step.go();
      programs.step(1);
      const made = moment(form, await programs.state());
      assert.deepEqual(
        differences(meant, made),
        [],
        `step ${meant.time}: ${meant.cells.length} cells, ${step.born} of them just born`,
      );
    }
  });
