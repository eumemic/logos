// How much longer does a step take under other laws? Two worlds go on from the same state, in turn, so that both see the same card.
// usage: node test/speed.ts LAWS.logos OTHER.logos STATE.safetensors [--rounds 40] [--steps 48]      (what a state doesn't have, but the other laws ask for, is 0)
import { readFileSync } from "node:fs";
import { compile } from "../src/compile.ts";
import { device, openHere } from "../src/here.ts";
import { empty, read, shaped, size } from "../src/state.ts";
import type { State } from "../src/state.ts";

const number = (name: string, usual: number) => {
    const at = process.argv.indexOf(name);
    return at < 0 ? usual : Number(process.argv[at + 1]);
  },
  [a, b, from] = process.argv.slice(2),
  [rounds, steps] = [number("--rounds", 40), number("--steps", 48)],
  state = read(readFileSync(from)),
  card = await device();
const worlds = await Promise.all(
  [a, b].map((file) => {
    const compiled = compile(readFileSync(file, "utf8"), { side: state.side, knobs: state.knobs, memory: 400e6 }),
      own: State = { ...state, lists: {} };
    for (const { name, kind, shape } of compiled.form) {
      const s = shaped(shape, state);
      own.lists[name] = state.lists[name] ?? { kind, shape: s, data: empty(kind, size(s)) };
    }
    return openHere({ compiled, state: own, seed: 7, on: card });
  }),
);
const time: number[][] = [[], []];
for (const w of worlds) await w.go(48);
for (let r = 0; r < rounds; r++)
  for (const k of r % 2 ? [1, 0] : [0, 1]) {
    const began = performance.now();
    await worlds[k].go(steps);
    time[k].push((performance.now() - began) / steps);
  }
const middle = (all: number[]) => all.sort((x, y) => x - y)[all.length >> 1],
  ratios = time[1].map((t, k) => t / time[0][k] - 1),
  // Between these two lies the true middle in 95 of 100 cases
  [low, high] = [-1, 1].map(
    (s) => ratios.toSorted((x, y) => x - y)[Math.round((0.5 + (s * 0.98) / Math.sqrt(rounds)) * (rounds - 1))],
  ),
  percent = (x: number) => `${(100 * x).toFixed(1)}%`,
  cells = await Promise.all(worlds.map((w) => w.count()));
console.log(
  `${state.side} x ${state.side}, ${cells.join(" and ")} cells: ${(1000 / middle([...time[0]])).toFixed(0)} steps a second, and ${(1000 / middle([...time[1]])).toFixed(0)}. A step takes ${percent(middle(ratios))} longer (${percent(low)} to ${percent(high)})`,
);
for (const w of worlds) if (w.errors.length) throw new Error(w.errors[0]);
process.exit();
