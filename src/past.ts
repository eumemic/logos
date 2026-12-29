// The laws under which the births of a state have happened, compiled: they say how genes were copied.
import type { Past } from "./births.ts";
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";

const known = new Map<string, Compiled>();
const asText = (set: Past["set"] = {}) => JSON.stringify(Object.entries(set).sort(([a], [b]) => (a < b ? -1 : 1)));
/** The laws of a past. `now`: those of the world that goes on from it; most often they are the same. */
export function compiledPast({ laws, set }: Pick<Past, "laws" | "set">, now: Compiled): Compiled {
  if (now.about.still && laws === now.laws && asText(set) === asText(now.set)) return now;
  const key = `${asText(set)}\n${laws}`,
    old = known.get(key);
  if (old) return old;
  if (known.size > 20) known.clear();
  const made = compile(laws, { side: 32, set, still: true }); // (how genes are copied doesn't depend on the size)
  known.set(key, made);
  return made;
}
