// The laws under which the births of a state have happened: they say how genes were copied.
import type { Past } from "./births.ts";
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";
import { finished, paid } from "./graph.ts";
import { read } from "./laws.ts";
import type { Field } from "./state.ts";
import { birthsSayAll } from "./wgsl.ts";

type Text = Pick<Past, "laws" | "set" | "side">;
const asText = ({ laws, set = {}, side }: Text) =>
  JSON.stringify([side, Object.entries(set).sort(([a], [b]) => (a < b ? -1 : 1)), laws]);

const known = new Map<string, Compiled>();
/** The laws of a past, compiled, for a card. `now`: those of the world that goes on from it; most often they are the same. */
export function compiledPast(past: Text, now: Compiled): Compiled {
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

/** What one has to know about them to say whether they fit: which lists a state had, and whether births say enough about genes. */
export interface Before {
  form: Field[];
  births: boolean;
}
const seen = new Map<string, Before>();
/** The same, without any programs. `effort`: so much work it may take, as in `compile`. Says how much it was. */
export function lookedAt(past: Text, now: Compiled, effort: number): Before & { work: number } {
  const key = asText(past);
  if (now.about.still && key === asText(now)) return { form: now.form, births: now.about.births, work: 0 };
  const old = seen.get(key);
  if (old) return { ...old, work: 0 };
  if (seen.size > 99) seen.clear();
  try {
    const { laws, set, side } = past,
      { world, form } = read(laws, { set, side, effort }),
      its = { form, births: birthsSayAll(world) };
    seen.set(key, its);
    return { ...its, work: paid() };
  } finally {
    finished();
  }
}
