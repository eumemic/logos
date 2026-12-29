// How much slower does a world get if its cells can meet, or remember, one particular other cell? All variants go on from the same state, in turn, and do exactly the same (test/meet/proof.ts says so); so whatever time one takes longer is what it costs.
// usage: node test/meet/speed.ts WORLD SIDE [VARIANT ...]      WORLD: 3286, 3316 ...; states lie in $STATES
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { compile } from "../../src/compile.ts";
import { device, openHere, startHere } from "../../src/here.ts";
import { resized } from "../../src/start.ts";
import { read, write } from "../../src/state.ts";
import type { State } from "../../src/state.ts";
import { lawsOf, recipeOf, WORLDS } from "../help.ts";
import { compileMeeting, ready } from "./programs.ts";
import type { Meeting } from "./programs.ts";

const STATES = process.env.STATES ?? "/tmp/side-meet",
  LAWS = process.env.LAWS ?? `${process.env.HOME}/code/life/search/show`,
  OTHERS: Record<string, { laws: string; states: Record<number, string> }> = {
    3316: { laws: "hunt7", states: { 256: "hunt7", 512: "hunt7-large" } },
    3313: { laws: "single", states: { 256: "single-near", 512: "single-a" } },
    3314: { laws: "dense", states: { 256: "dense2" } },
  };
const VARIANTS: Record<string, Meeting | null> = {
  without: null,
  again: null, // the same once more: so much is noise
  "meet 1": { slots: 1, knows: 1 },
  "meet 4": { slots: 1, knows: 4 },
  "meet 16": { slots: 1, knows: 16 },
  "meet 4 genes": { slots: 1, knows: 4, genes: true },
  "meet 16 genes": { slots: 1, knows: 16, genes: true },
  "meet 4 apart": { slots: 1, knows: 4, apart: true },
  "meet 4 emptied": { slots: 1, knows: 4, emptied: true },
  "2 slots": { slots: 2, knows: 4 },
  "4 slots": { slots: 4, knows: 4 },
  "meet and take": { slots: 1, knows: 4, takes: true },
  "friend 1": { friend: true, knows: 1 },
  "friend 4": { friend: true, knows: 4 },
  "friend 16": { friend: true, knows: 16 },
  "friend 4 genes": { friend: true, knows: 4, genes: true },
  "friend and take": { friend: true, knows: 4, takes: true },
  all: { slots: 1, friend: true, knows: 4, takes: true },
};

/** Laws and a state in which the world has settled. */
export async function world(name: string, side: number): Promise<{ laws: string; state: State }> {
  const other = OTHERS[name];
  if (other)
    return {
      laws: readFileSync(`${LAWS}/${other.laws}.logos`, "utf8"),
      state: read(readFileSync(`${STATES}/${other.states[side]}.safetensors`)),
    };
  const laws = lawsOf(name),
    file = `${STATES}/${name}-${side}.safetensors`;
  if (!WORLDS.includes(name)) throw new Error(`${name}?`);
  if (!existsSync(file)) {
    const compiled = compile(laws, { side }),
      w = await openHere({ compiled, state: await startHere(laws, resized(await recipeOf(name), side)) });
    await w.go(4000);
    writeFileSync(file, write(await w.state()));
    w.close();
  }
  return { laws, state: read(readFileSync(file)) };
}

if (import.meta.main) {
  const [name, side_, ...wanted] = process.argv.slice(2),
    side = Number(side_),
    { laws, state } = await world(name, side),
    names = wanted.length ? ["without", ...wanted] : Object.keys(VARIANTS),
    ROUNDS = Number(process.env.ROUNDS ?? 48),
    memory = 400e6,
    d = await device();
  const open = (v: string) => {
    const meeting = VARIANTS[v],
      compiled = meeting ? compileMeeting(laws, { side, memory }, meeting) : compile(laws, { side, memory });
    return openHere({ compiled, state: ready(compiled, state, true), seed: 7, on: d });
  };
  const fewer = names.filter((v) => v !== "without"),
    { cells } = state,
    steps = Number(process.env.STEPS ?? 48);
  console.log(
    `${name}, ${side} x ${side}, ${cells} cells (${(cells / side ** 2).toFixed(2)} on a square); ${ROUNDS} times ${steps} steps each`,
  );
  const line = (v: string, speed: number, [low, middle, high]: number[], parts: Record<string, number>, bytes: number) =>
    console.log(
      `${v.padEnd(16)} ${speed.toFixed(0).padStart(6)} steps/s ${
        v === "without"
          ? "".padStart(24)
          : `${(100 * middle).toFixed(1).padStart(6)}% (${(100 * low).toFixed(1).padStart(5)} to ${(100 * high).toFixed(1).padStart(5)})`
      }   ${(bytes / 1e6).toFixed(0).padStart(4)} MB   ${Object.entries(parts)
        .map(([k, ms]) => `${k} ${(1000 * ms).toFixed(0)}`)
        .join(", ")} µs`,
    );
  // Each variant against the world without it, in turn, so that both see the same card
  for (const v of fewer) {
    const [a, b] = [await open("without"), await open(v)],
      time = { a: [] as number[], b: [] as number[] };
    for (const w of [a, b]) await w.go(48);
    for (let r = 0; r < ROUNDS; r++)
      for (const which of r % 2 ? (["b", "a"] as const) : (["a", "b"] as const)) {
        const began = performance.now();
        await (which === "a" ? a : b).go(steps);
        time[which].push(performance.now() - began);
      }
    const ratios = time.b.map((t, k) => t / time.a[k] - 1).sort((x, y) => x - y),
      at = (x: number) => ratios[Math.round(x * (ratios.length - 1))],
      // The middle one, and between which two it lies in 95 of 100 cases
      off = 0.98 / Math.sqrt(ratios.length),
      slower = [at(0.5 - off), at(0.5), at(0.5 + off)],
      middle = (all: number[]) => [...all].sort((x, y) => x - y)[all.length >> 1];
    if (a.errors.length || b.errors.length) throw new Error([...a.errors, ...b.errors][0]);
    const [ca, cb] = [await a.count(), await b.count()];
    if (ca !== cb) throw new Error(`${v} isn't the same world: ${cb} cells instead of ${ca}.`);
    if (v === fewer[0])
      line("without", (1000 * steps) / middle(time.a), [], a.parts, compile(laws, { side, memory }).about.memory);
    line(
      v,
      (1000 * steps) / middle(time.b),
      slower,
      b.parts,
      VARIANTS[v] ? compileMeeting(laws, { side, memory }, VARIANTS[v]!).about.memory : 0,
    );
    a.close();
    b.close();
  }
  d.destroy();
  process.exit();
}
