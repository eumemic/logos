// The laws under which the births of a state have happened, compiled: they say how genes were copied.
import type { Past } from "./births.ts";
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";

const known = new Map<string, Compiled>();
const asText = ({ laws, set = {}, side }: Pick<Past, "laws" | "set" | "side">) =>
  JSON.stringify([side, Object.entries(set).sort(([a], [b]) => (a < b ? -1 : 1)), laws]);
/** The laws of a past. `now`: those of the world that goes on from it; most often they are the same. */
export function compiledPast(past: Pick<Past, "laws" | "set" | "side">, now: Compiled): Compiled {
  const key = asText(past);
  if (now.about.still && key === asText(now)) return now;
  const old = known.get(key);
  if (old) return old;
  if (known.size > 2) known.clear(); // they can be large
  const { laws, set, side } = past,
    made = compile(laws, { set, side, still: true, memory: 1 }); // (nobody is going to live there, so it needs no places)
  known.set(key, made);
  return made;
}
