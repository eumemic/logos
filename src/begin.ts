// Makes a first state on a graphics card, for recipes in which places are left alone for a while before the first cells come (`rest`).
import type { Compiled } from "./compile.ts";
import { open } from "./run.ts";
import { start } from "./start.ts";
import type { Recipe } from "./start.ts";
import type { State } from "./state.ts";

/** A first state. Without `rest` it needs no graphics card, and `start` does the same. */
export async function begin(
  device: GPUDevice,
  compiled: Compiled,
  { rest = 0, ...recipe }: Recipe & { rest?: number },
): Promise<State> {
  if (!rest) return start(compiled, recipe);
  const bare = start(compiled, { ...recipe, cells: 0, cell: {}, place: {} }),
    world = await open({ device, compiled, state: bare, seed: recipe.seed ?? 1 });
  for (let left = rest; left > 0; left -= 48) {
    world.step(Math.min(48, left));
    await device.queue.onSubmittedWorkDone();
  }
  const places = await world.state();
  world.close();
  return start(compiled, recipe, places);
}
