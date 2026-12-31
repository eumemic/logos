// Does a device compute the same as all others? For the page (page/) and for computers without a browser (marks.ts). marks.json says what comes out, for all worlds.
// If something is different, the device finds out by itself what it is: its processor works out the same (software.ts), and the two are compared number by number.
import { compile } from "../src/compile.ts";
import type { Compiled } from "../src/compile.ts";
import { open } from "../src/run.ts";
import * as software from "../src/software.ts";
import { resized, start } from "../src/start.ts";
import type { Amount, Recipe } from "../src/start.ts";
import { mark } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { different, PARTS } from "./parts.ts";

/** After so many steps the states are compared. */
export const STEPS = [1, 10, 100, 300];
const SIDE = 128;
export interface Known {
  name: string;
  laws: string;
  recipe: Recipe;
  /** How large it is to be; if nobody says, 128 squares along each side, which is quick. */
  side?: number;
}
/** Large worlds are run in another way (run.ts, goOver), so a few of them are there in full size, too. */
export const alsoLarge = (worlds: Known[]): Known[] => [
  ...worlds,
  ...worlds
    .filter((w) => ["3290", "3291", "3281"].includes(w.name))
    .map((w) => ({ ...w, name: `${w.name} in full size`, side: 512 })),
];
/** The first state for the test: as the recipe says, but with something of everything at places, so that much happens at once. */
function first(compiled: Compiled, recipe: Recipe): State {
  const place: Record<string, Amount> = { ...recipe.place };
  for (const { name, lies } of compiled.form) if ("water" in lies) place[name.slice(6)] ??= { from: 0, to: 1 };
  const { side } = compiled,
    { cells, seed, knobs, cell } = resized(recipe, side);
  return start(compiled, { seed, knobs, cell, side, cells: Math.min(Math.max(cells ?? 0, 2000), compiled.about.room), place });
}
/** In which lists two states differ, and where first. */
export function apart(a: State, b: State): string[] {
  const out = a.cells === b.cells ? [] : [`${a.cells} cells, and should be ${b.cells}`];
  for (const [name, { data }] of Object.entries(a.lists)) {
    const other = b.lists[name].data,
      odd = data.findIndex((v, k) => v !== other[k]);
    if (odd >= 0) out.push(`${name}, number ${odd}: ${data[odd]}, and should be ${other[odd]}`);
  }
  return out;
}

/** What should come out in this version of Logos: { "3290": [after 1 step, after 10 ...] }. */
export interface Marks {
  version: number;
  worlds: Record<string, string[]>;
  /** The same for the small texts, which only Node looks at (marks.ts). */
  texts: Record<string, string[]>;
}
export interface Suite {
  worlds: Known[];
  marks: Marks;
  /** A new device each time. */
  device: () => Promise<GPUDevice>;
  /** Hears the results, line by line, and what is going on just now. */
  say: (line: string) => void;
  now?: (what: string) => void;
  /** Worlds whose speed is to be measured. */
  pace?: string[];
}
/** How many results are the same, and how many aren't. */
export async function suite({
  worlds,
  marks,
  device,
  say,
  now = () => {},
  pace = [],
}: Suite): Promise<{ same: number; other: number }> {
  let same = 0,
    other = 0;
  const wait = (d: GPUDevice) => d.queue.onSubmittedWorkDone(),
    opened = async ({ laws, recipe, side = SIDE }: Known) => {
      const d = await device(),
        compiled = compile(laws, { side, knobs: recipe.knobs ?? {} }),
        state = first(compiled, recipe),
        world = await open({ device: d, compiled, state, seed: 1 });
      return {
        ...{ world, compiled, state },
        async go(many: number) {
          for (; many > 0; many -= 20) {
            world.step(Math.min(many, 20));
            await wait(d);
          }
        },
        close: () => d.destroy(),
      };
    };
  now("Checking the basic operations…");
  const card = await device(),
    processor = software.device({ loose: true });
  for (const name of Object.keys(PARTS)) {
    const odd = await different(name, card, processor);
    if (odd.length) other++;
    else same++;
    odd.forEach(say);
  }
  card.destroy();
  say(`operations: ${same} the same, ${other} different`);
  for (const [k, one] of worlds.entries()) {
    now(`Checking world ${one.name}, ${k + 1} of ${worlds.length}…`);
    const w = await opened(one);
    let odd: number | null = null; // the first step after which something is different
    for (const [k, step] of STEPS.entries()) {
      await w.go(step - w.world.time);
      const got = await mark(await w.world.state({ genes: true })),
        right = marks.worlds[one.name]?.[k];
      if (got === right) same++;
      else {
        other++;
        odd ??= step;
        say(`${one.name} after ${step} steps: ${got}, and should be ${right}`);
      }
    }
    w.close();
    if (odd === null) say(`${one.name}: the same`);
    else if (odd <= 10 && !one.side) {
      now(`World ${one.name} is different. Finding out why…`);
      const again = await opened(one),
        slow = await software.openSlowly({ compiled: again.compiled, state: again.state, seed: 1 });
      for (let step = 1, found = false; step <= odd && !found; step++) {
        await again.go(1);
        slow.step(1);
        const lines = apart(await again.world.state({ genes: true }), await slow.state({ genes: true }));
        found = lines.length > 0;
        if (found) say(`${one.name}, step ${step}: ${lines.join("; ")}`);
        else if (step === odd) say(`${one.name}: this time it was the same as on the processor`);
      }
      again.close();
    }
  }
  for (const one of worlds.filter((w) => pace.includes(w.name))) {
    now(`Measuring how fast world ${one.name} is…`);
    const w = await opened(one),
      speeds: number[] = [];
    await w.go(300);
    for (let k = 0; k < 3; k++) {
      const from = performance.now();
      await w.go(600);
      speeds.push(Math.round(6e5 / (performance.now() - from)));
    }
    w.close();
    say(`${one.name}: ${speeds.join(", ")} steps a second`);
  }
  return { same, other };
}
/** What should come out, as this device has it: after all these steps. */
export async function noted(worlds: Known[], device: Suite["device"], steps = STEPS): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const { name, laws, recipe, side = SIDE } of worlds) {
    const compiled = compile(laws, { side, knobs: recipe.knobs ?? {} }),
      d = await device(),
      world = await open({ device: d, compiled, state: first(compiled, recipe), seed: 1 });
    out[name] = [];
    for (const step of steps) {
      world.step(step - world.time);
      out[name].push(await mark(await world.state({ genes: true })));
    }
    d.destroy();
  }
  return out;
}
