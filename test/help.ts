// What the tests share: the worlds that come with this repository, small cases, and states to begin with.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { compile } from "../src/compile.ts";
import type { Compiled } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import type { Amount, Recipe } from "../src/start.ts";
import type { State } from "../src/state.ts";

const HERE = import.meta.dirname,
  named = (folder: string) =>
    readdirSync(folder)
      .filter((f) => f.endsWith(".logos"))
      .map((f) => f.slice(0, -6));
/** The numbers of all worlds in ../worlds. */
export const WORLDS = named(`${HERE}/../worlds`);
/** Small texts in ./cases, each about something else. */
export const CASES = named(`${HERE}/cases`);

/** What every device is to compute the same: all worlds, and a case with a large net, for which the compiler goes another way. */
export const TESTED = [...WORLDS, "large"];

/** The laws of a world or of a case. */
export const lawsOf = (name: string): string =>
  readFileSync(WORLDS.includes(name) ? `${HERE}/../worlds/${name}.logos` : `${HERE}/cases/${name}.logos`, "utf8");
/** How a world begins, as it is written beside its laws. */
export async function recipeOf(name: string): Promise<Recipe & { rest?: number }> {
  if (name === "large") return { side: 128, cells: 2000, seed: 1, place: { food: 1 }, cell: { energy: 0.6 } };
  const file = `${HERE}/../worlds/${name}.start`;
  return existsSync(`${file}.json`)
    ? JSON.parse(readFileSync(`${file}.json`, "utf8"))
    : (await import(pathToFileURL(`${file}.js`).href)).default;
}
/** Where the knobs stand in the recipe of a world, for `compile`. In the small texts they stand in the middle. */
export const knobsOf = async (name: string): Promise<Pick<Recipe, "knobs">> =>
  WORLDS.includes(name) ? { knobs: (await recipeOf(name)).knobs ?? {} } : {};
/** A first state in which there is some of everything, for any laws. */
export function anything(compiled: Compiled, cells: number, seed = 1): State {
  const place: Record<string, Amount> = {},
    cell: Record<string, Amount> = {};
  for (const { name, kind, lies } of compiled.form) {
    const own = name.slice(name.indexOf(".") + 1);
    if ("water" in lies) place[own] = { from: 0, to: 2 };
    if ("soup" in lies)
      place[own] =
        lies.of === "words"
          ? ({ random }) => Array.from({ length: lies.soup.places }, (_, k) => (k < 5 ? 1 + Math.floor(65535 * random()) : 0))
          : Array.from({ length: lies.soup.places }, (_, k) => (k < 5 ? 9000 : 0));
    if ("cell" in lies && lies.cell === "energy") cell[own] = { from: 0.2, to: 2 };
    if ("carried" in lies)
      cell[own] = kind === "BOOL" ? { from: 0, to: 2 } : kind === "U16" ? { from: 0, to: 65535 } : { from: 0, to: 1 };
    // Somebody or nobody, close by or far away, but never itself
    if ("tie" in lies)
      cell[own] = ({ random, number }) => {
        const one = Math.floor(random() * (cells + 1));
        return one === number ? 0 : one;
      };
  }
  const alive = compiled.form.some((f) => f.name === "cell.place");
  return start(compiled, { ...(alive ? { cells } : {}), seed, knobs: compiled.knobs, place, cell });
}
/** So large are the worlds of `after`. */
export const SIDE = 32;
/** What becomes of a world after so many steps, from a first state in which there is something of everything. */
export async function after(laws: string, steps: number[], cells = 300, change = (_: State): void => {}): Promise<State[]> {
  const compiled = compile(laws, { side: SIDE }),
    state = anything(compiled, cells),
    out: State[] = [];
  change(state);
  const w = await openSlowly({ compiled, state, seed: 7 });
  for (const step of steps) {
    w.step(step - w.time);
    out.push(await w.state({ genes: true }));
  }
  return out;
}
/** In which lists the numbers differ, whatever their shapes are. */
export const different = (a: State, b: State): string[] =>
  Object.keys(a.lists).filter((name) => {
    const [x, y] = [a.lists[name].data, b.lists[name].data];
    return x.length !== y.length || x.some((v, k) => v !== y[k]);
  });
/** A recipe for places that weren't left alone first. */
export const withoutRest = ({ rest: _, ...recipe }: Recipe & { rest?: number }): Recipe => recipe;
/** A first state for one of these. A world begins as it always does, but with many cells on little ground, so that much happens. */
export async function first(name: string, compiled: Compiled, cells: number): Promise<State> {
  const many = Math.min(cells, compiled.about.room);
  return WORLDS.includes(name)
    ? start(compiled, { ...withoutRest(await recipeOf(name)), side: compiled.side, cells: many })
    : anything(compiled, many);
}
/** With SHARE=2/3 only the second third of a list, so that a long test can be run in several parts at once. */
export function share<T>(all: T[]): T[] {
  const [k, n] = (process.env.SHARE ?? "1/1").split("/").map(Number);
  return all.filter((_, i) => i % n === k - 1);
}

/** For how long this program has been computing, in milliseconds. What other programs do at the same time doesn't count, so limits hold on a busy computer, too. On one that is SLOWER=4 times as slow as those for which the limits were made, it counts a quarter. */
export const busy = (): number => {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000 / Number(process.env.SLOWER ?? 1);
};
