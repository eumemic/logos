// From the laws of a world to programs for the graphics card. Works in a page, in Node and wherever else JavaScript runs.
import { Mistake } from "./parse.ts";
import { fault, Mistakes, read, tooDeep, tooMuch } from "./laws.ts";
import type { Knobs, Range } from "./knobs.ts";
import type { Read } from "./laws.ts";
import { isDish } from "./dishes.ts";
import { write } from "./wgsl.ts";
import type { WorldRule } from "./wgsl.ts";
import { finished, TooDeep, TooMuch } from "./graph.ts";
import type { Carried, Gene, Net, Water } from "./graph.ts";
import { isSide, Misfits, SIDES } from "./state.ts";
import type { Field } from "./state.ts";
import type { Still } from "./texts.ts";
export { Mistakes };

/** What run.ts has to know about a world. */
export interface About {
  /** What the card has to offer. */
  needs: Record<string, number>;
  /** How many bytes it takes there. */
  memory: number;
  side: number;
  /** How many squares it takes until one is back where one began: `side`, or less if this are many small worlds side by side (dishes.ts). */
  dish: number;
  /** For how many cells there is room, how many there can be at most (a few more, by chance), and how many places there are for them in memory. */
  room: number;
  most: number;
  cells: number;
  /** For how many cells there is memory. */
  fits: number;
  /** If cells stay where they are, because they have many genes: where it stands which places are free, and what births there were. Otherwise they are sorted now and then. */
  still?: Still;
  /** Whether the genes of a new cell follow from those of its mother, so that births say enough about them (births.ts). */
  births: boolean;
  /** How many words of 32 bits the genes of a cell take, and how many numbers it carries. */
  words: number;
  state: number;
  /** In how many rounds amounts spread. */
  rounds: number;
  /** In how many rounds cells say what they want. */
  asks: number;
  /** So many statements a card goes through in a step if there are as many cells as there can be. */
  work: number;
  /** Bytes. */
  sizes: Record<string, number>;
  buffers: string[];
  /** In which file each pass is. */
  passes: Record<string, string>;
  row: number;
  fours: boolean;
  ground: boolean;
  radius: number;
  settings: number[];
  floats: number;
  soup?: { places: number; each: number };
  /** So many bytes of `given` have to be empty when a step begins, if not all: what squares tell each other is written anew in any case. */
  empty?: number;
}
/** Where the parts of a net lie among the genes (`connectionAt` in wgsl.ts finds a single one). */
export interface NetPlaces {
  /** Where its genes begin and end, and where those of what it says begin. */
  from: number;
  end: number;
  out: number;
  /** How many each unit has, and each number that it says; and at which of these the bias lies. */
  wide: number;
  each: number;
  bias: number;
  /** How many numbers it says in all, and which ones they are. */
  many: number;
  outputs: { name: string; first: number; many: number }[];
}
/** Where everything lies in memory. */
export interface Places {
  waters: Map<Water, { at: number; wide: number; index: number }>;
  genes: Map<Gene | Net, number>;
  carried: Map<Carried | Net, number>;
  nets: Map<Net, NetPlaces>;
}
/** Something that the laws declare. */
export interface Thing {
  name: string;
  what: "place" | "amount" | "gene" | "memory";
  n: number;
  word: boolean;
  parts: string[];
}
export interface Compiled {
  name: string;
  /** What this was compiled from. */
  laws: string;
  side: number;
  /** Where the knobs stand, and where they can. */
  knobs: Knobs;
  ranges: Record<string, Range>;
  /** The programs, in WGSL. */
  files: Record<string, string>;
  about: About;
  /** Which lists a state of this world has. */
  form: Field[];
  places: Places;
  /** How it looks: three numbers each for the colours of cells and of places. */
  view: WorldRule["view"];
  /** What may be a slip. */
  notes: string[];
  /** The first lines of the text. */
  remarks: string[];
  /** Who has written the laws, as they say themselves. */
  authors: string[];
  things: Thing[];
  /** Lines about what lies at its places. */
  facts(): string[];
}
export interface CompileOptions {
  name?: string;
  /** How many squares the world has along each side: a power of 2. */
  side?: number;
  /** Where the knobs stand: 0.02, or "2%". All of them have to be there, and nothing else. A state says it, and so does a recipe; so for a world that is to run it is `compile(laws, state)`. Without this they stand in the middle, which is good enough for looking at laws. */
  knobs?: Record<string, number | string>;
  /** Without the sources of the places. */
  dark?: boolean;
  /** So many bytes it may take on the card. Then there are fewer places for cells than the laws have room for. That changes nothing in the world, unless it gets more cells than that: then it can't go on on this device, and says so. */
  memory?: number;
  /** For tests: true keeps cells where they are, which is usual only if they have very many genes. It changes nothing in a world. */
  still?: boolean;
  /** Many small worlds side by side instead of one large one: each has so many squares along each side (a power of 2 from 16 on), and wraps around by itself. `side` in laws is that of a dish then, and x and y begin in its middle. For trials: a state doesn't say so, and `room` is for all together. */
  dish?: number;
  /** So much work it may take to compile this, in steps of which a processor does a hundred millions in a second or so; more is refused. Usually 100 millions, and the worlds that there are need 5 at most. For servers that others send laws to. */
  effort?: number;
}

/** Whatever goes wrong while a world is written is told like any other mistake, with the line that it is about, if one knows that. */
function mistakeIn(e: unknown, spots: Read["spots"] = {}): Mistake {
  if (e instanceof TooDeep) return tooDeep(spots.deepest);
  if (e instanceof TooMuch) return tooMuch();
  // What the writer can't do (yet)
  const why = (e as Error).message,
    about = /those who know it/.test(why)
      ? "known"
      : /for the squares around/.test(why)
        ? "told"
        : /squares around/.test(why)
          ? "around"
          : /net|units/i.test(why)
            ? "net"
            : /soup/i.test(why)
              ? "soup"
              : /room|side/i.test(why)
                ? "room"
                : null,
    gap = /^This can't be used here|^A row of|^A number in this world/.test(why);
  return (about && spots[about]) || gap
    ? new Mistake(
        why,
        (about && spots[about]) ?? { line: 0, from: 0, to: 1 },
        gap ? "This is a gap in the compiler, not your mistake. Write it in another way." : "",
      )
    : fault(e);
}
/** Compiles laws for a world of this size, or throws Mistakes; Misfits if there are no worlds of this size, or if the knobs can't stand like this. */
export function compile(
  text: string,
  { name = "world", side = 512, dark = false, knobs, memory, still, dish = side, effort }: CompileOptions = {},
): Compiled {
  if (!isSide(side)) throw new Misfits([`A world can have ${SIDES} squares along each side, and not ${side}.`]);
  if (!isDish(dish, side)) throw new Error(`A dish has 16, 32, 64 ... squares along each side, up to ${side}, and not ${dish}.`);
  let its: Read | null = null,
    written: Pick<Compiled, "files" | "about" | "places">;
  try {
    its = read(text, { side, dark, knobs, dish, effort });
    written = write({ ...its.world, memory, still, dish });
  } catch (e) {
    if (e instanceof Mistakes || e instanceof Misfits) throw e;
    throw new Mistakes([mistakeIn(e, its?.spots)], text, "");
  } finally {
    finished();
  }
  const { world, spots: _, ...rest } = its;
  return { name, laws: text, side, ...written, view: world.view, ...rest };
}
