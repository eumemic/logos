// The laws under which the births of a state have happened: they say how genes were copied.
import type { Past } from "./births.ts";
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";
import { finished, paid, TooMuch } from "./graph.ts";
import { inOrder } from "./knobs.ts";
import { read } from "./laws.ts";
import { bare } from "./parse.ts";
import { isInherited } from "./state.ts";
import type { Field } from "./state.ts";
import { birthsSayAll } from "./wgsl.ts";

type Text = Pick<Past, "laws" | "knobs" | "side">;
const asText = ({ laws, knobs = {}, side }: Text) => JSON.stringify([side, inOrder(knobs), laws]);
/** What births note of the laws under which they happen. */
export const noted = ({ laws, knobs, side }: Compiled): Text => ({
  laws: bare(laws),
  ...(Object.keys(knobs).length ? { knobs } : {}),
  side,
});

const known = new Map<string, Compiled>();
/** The laws of a past, compiled, for a card. `now`: those of the world that goes on from it; most often they are the same. */
export function compiledPast(past: Text, now: Compiled): Compiled {
  const key = asText(past);
  if (now.about.still && key === asText(noted(now))) return now;
  const old = known.get(key);
  if (old) return old;
  if (known.size > 2) known.clear(); // they can be large
  const { laws, knobs = {}, side } = past,
    made = compile(laws, { knobs, side, still: true, memory: 1 }); // (nobody is going to live there, so it needs no places)
  known.set(key, made);
  return made;
}

/** What a gene was, or is: as what it is kept, how many numbers it has, and within which bounds they lie. */
type Was = Pick<Field, "kind" | "shape" | "low" | "high">;
/** Everything that cells inherit, by its name. */
export const genesOf = (form: Field[]): Map<string, Was> =>
  new Map(form.filter(isInherited).map(({ name, kind, shape, low, high }) => [name, { kind, shape, low, high }]));
/** What one has to know about them to say whether they fit: what cells have inherited there, and whether births say enough about it. (Nothing else is remembered of laws: what reading them makes is large, and there can be many) */
export interface Before {
  genes: Map<string, Was>;
  births: boolean;
}
const seen = new Map<string, Before>();
/** The same, without any programs. `effort`: so much work it may take, as in `compile`; if that isn't enough, it throws a TooMuch. Says how much it was. */
export function lookedAt(past: Text, now: Compiled, effort: number): Before & { work: number } {
  const key = asText(past);
  if (now.about.still && key === asText(noted(now))) return { genes: genesOf(now.form), births: now.about.births, work: 0 };
  const old = seen.get(key);
  if (old) return { ...old, work: 0 };
  if (seen.size > 99) seen.clear();
  try {
    const { laws, knobs = {}, side } = past,
      { world, form } = read(laws, { knobs, side, effort }),
      its = { genes: genesOf(form), births: birthsSayAll(world) };
    seen.set(key, its);
    return { ...its, work: paid() };
  } catch (e) {
    if (paid() > effort) throw new TooMuch("There is no time to look at these laws.");
    throw e;
  } finally {
    finished();
  }
}
