// Makes a first state for a world, for the usual case: cells at random places, with genes by chance. No law knows about this; whoever wants something else makes a state in another way.
import type { Compiled } from "./compile.ts";
import { nearest } from "./parse.ts";
import { otherKnobs } from "./knobs.ts";
import { hash } from "./math.ts";
import { check, empty, Misfits, shaped, size } from "./state.ts";
import type { Field, List, State } from "./state.ts";

/** One number: always the same, or by chance anything in between. */
type Part = number | boolean | { from: number; to: number };
type Row = Part | Part[] | { [place: string]: Part };
/** What somebody can say about a list: one number for all; a row, with one for each of its places, or by their names, if they have some; for a table one of these for each of its rows; or a function (then it is no JSON any more). */
export type Amount = Row | Row[] | { [row: string]: Row } | ((one: One) => number | boolean | number[] | number[][]);
/** What such a function gets: whose turn it is. */
export interface One {
  /** A number from 0 to 1, each time another one. */
  random: () => number;
  /** For places: how far right of the middle of the world and below it, in squares. */
  x: number;
  y: number;
  side: number;
  /** For cells: the how manyth it is, counted from 1 (so one can remember another one: `front: ({ number }) => number - 1`; 0 is nobody), and what has been said before about it, by the names of the laws. */
  number: number;
  cell: Record<string, number | number[]>;
}
export interface Recipe {
  /** How many squares the world has along each side: a power of 2. */
  side?: number;
  /** How many cells there are. (In a world without cells it can be left out.) */
  cells?: number;
  /** What the first state is drawn from, and all chance in the world after that. */
  seed?: number;
  /** Where the knobs of the laws stand: { "upkeep": 0.02 }, or "2%". */
  knobs?: Record<string, number | string>;
  /** How much there is of what lies at places. What isn't mentioned is 0. */
  place?: Record<string, Amount>;
  /** What the first cells have, inherit and remember. Amounts and memories that aren't mentioned are 0; genes lie between -1 and 1, or within their bounds. */
  cell?: Record<string, Amount>;
}

/** The same recipe for a world of another size: with as many cells on a square as before. */
export function resized<T extends Recipe>(recipe: T, side: number): T {
  if (!recipe.cells) return { ...recipe, side };
  const cells = Math.max(Math.round((recipe.cells * side ** 2) / (recipe.side ?? 512) ** 2), Math.min(recipe.cells, 20));
  return { ...recipe, side, cells };
}

/** Luck that depends on the seed, the name of a list, the place in it and how often somebody has asked, and on nothing else: a number from 0 to 1. */
function drawer(seed: number, name: string): (place: number, time: number) => number {
  let base = hash((seed ^ 0x73746172) >>> 0);
  for (const c of name) base = hash((base ^ c.charCodeAt(0)) >>> 0);
  return (place, time) => {
    const luck = hash((hash(place) ^ base) >>> 0);
    return (hash((luck ^ Math.imul(time, 0x9e3779b1)) >>> 0) >>> 8) / 2 ** 24;
  };
}
/** What genes and nets begin with, if nothing is said about them. */
function byChance(f: Field): Amount {
  const { lies } = f;
  if ("net" in lies && lies.of !== "units") {
    const most = lies.of === "senses" || lies.of === "loops" ? 2 / Math.sqrt((lies.net.senses + lies.net.units) / 2) : 0.7;
    return { from: -most, to: most };
  }
  if (!("gene" in lies)) return 0;
  const { low, high, kind } = lies.gene;
  if (kind === "bits") return { from: 0, to: 65535 };
  if (kind === "count" || kind === "angle") return { from: low, to: high };
  return Math.max(low, -1) < Math.min(high, 1) ? { from: Math.max(low, -1), to: Math.min(high, 1) } : { from: low, to: high };
}
const WHOLE = ["U16", "I16", "U32"];
const isRange = (v: unknown): v is { from: number; to: number } =>
    typeof v === "object" &&
    v !== null &&
    Object.keys(v).length === 2 &&
    "from" in v &&
    "to" in v &&
    isNumber(v.from) &&
    isNumber(v.to),
  isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v),
  isPart = (v: unknown): v is Part => isNumber(v) || typeof v === "boolean" || isRange(v);
/** What has been said about a list, with the names of places in a row replaced: Part, Part[] or a function; or why that isn't possible. `row`: how many numbers each cell or square has, or each row of a table. */
function understood(
  f: Field,
  said: unknown,
  row: number,
): { how: Part | Part[] | Extract<Amount, Function> } | { wrong: string } {
  if (typeof said === "function") return { how: said as Extract<Amount, Function> };
  const gene = "gene" in f.lies ? f.lies.gene : null,
    rows = gene && gene.n > gene.row ? gene.n / gene.row : 0,
    whole = rows > 0 && row > gene!.row, // it is about a table with all its rows
    keys = typeof said === "object" && said !== null && !Array.isArray(said) && !isRange(said) ? Object.keys(said) : null,
    byRow = whole && !!f.rows && !!keys && !keys.some((k) => f.names?.includes(k)),
    names = (byRow ? f.rows : f.names) ?? [];
  if (keys && names.length && (byRow || !whole)) {
    const odd = keys.find((k) => !names.includes(k)),
      near = odd && nearest(odd, names);
    if (odd)
      return {
        wrong: `\`${f.name}\` has no ${byRow ? "row" : "place"} \`${odd}\`, only ${names.join(", ")}.${near ? ` Did you mean \`${near}\`?` : ""}`,
      };
    said = names.map((k) => (said as Record<string, unknown>)[k] ?? 0);
  }
  if (isPart(said)) return { how: said };
  if (whole && !(Array.isArray(said) && (said.length === row || said.some((x) => typeof x === "function")))) {
    // Something for each row, or the same for all of them
    const all = (Array.isArray(said) && said.length === rows ? said : Array(rows).fill(said)).map((x) =>
        understood(f, x, gene!.row),
      ),
      how: Part[] = [];
    for (const one of all) {
      if ("wrong" in one) return one;
      how.push(...(Array.isArray(one.how) ? one.how : Array<Part>(gene!.row).fill(one.how as Part)));
    }
    return { how };
  }
  if (Array.isArray(said) && said.length !== row)
    return {
      wrong: `\`${f.name}\` has ${row} number${row === 1 ? "" : "s"} for each ${rows ? "row" : f.name.startsWith("place.") ? "square" : "cell"}, and here are ${said.length}.`,
    };
  if (Array.isArray(said) && said.every(isPart)) return { how: said };
  const ways = [
    "a number",
    ...(whole ? [`${rows} rows of ${gene!.row}`] : row > 1 ? [`a row of ${row}`] : []),
    ...(names.length ? [`{ "${names[0]}": 1 }`] : []),
    `{ "from": 0, "to": 1 }`,
  ];
  return {
    wrong: `\`${f.name}\` can be ${ways.slice(0, -1).join(", ")} or ${ways.at(-1)}, and here is ${JSON.stringify(said)}.`,
  };
}

/** Refuses a recipe that is none, before anything is made of it. */
function checkRecipe(recipe: Recipe, compiled: Compiled): void {
  const { side, cells, seed, knobs = {}, place, cell, ...more } = recipe,
    { about } = compiled,
    wrong: string[] = [],
    shown = (v: unknown) => JSON.stringify(v) ?? String(v),
    isWhole = (v: unknown, most: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most,
    KNOWN = ["side", "cells", "seed", "knobs", "place", "cell"];
  for (const k of Object.keys(more)) {
    const near = wrong.length < 10 && nearest(k, KNOWN);
    wrong.push(`A recipe has no \`${k}\`, only ${KNOWN.join(", ")} and rest.${near ? ` Did you mean \`${near}\`?` : ""}`);
  }
  if (side !== about.side)
    wrong.push(`The recipe is for a world with \`side\` ${shown(side)}, and the laws were compiled for ${about.side}.`);
  const alive = compiled.form.some((f) => f.name === "cell.place");
  if (cells === undefined ? alive : !isWhole(cells, 1e9))
    wrong.push(`How many cells? \`cells\` should be a whole number, and is ${shown(cells)}.`);
  else if (cells && !alive) wrong.push("Under these laws there are no cells: they have no part `cell`.");
  else if (cells && cells > about.most)
    wrong.push(
      `There are ${cells.toLocaleString("en")} cells, and in a world of this size the laws have room for ${about.room.toLocaleString("en")}.`,
    );
  if (!isWhole(seed, 2 ** 32 - 1))
    wrong.push(`\`seed\` should be a whole number from 0 to 4,294,967,295, and is ${shown(seed)}.`);
  const isObject = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
  for (const [name, v] of Object.entries({ knobs, place, cell }))
    if (!isObject(v)) wrong.push(`\`${name}\` should be like { "NAME": 1 }, and is ${shown(v)}.`);
  if (isObject(knobs)) wrong.push(...otherKnobs(compiled, knobs, "recipe"));
  if (wrong.length) throw new Misfits(wrong);
}
/** A first state. The laws have to be compiled for where the knobs stand in the recipe: compile(laws, recipe). `places`: a state from which comes what lies at places, as far as the recipe says nothing about it; for example that of a world without cells, after a while. */
export function start(
  compiled: Compiled,
  { side = compiled.side, cells: many, seed = 1, knobs = {}, place = {}, cell = {}, ...more }: Recipe,
  places: State | null = null,
): State {
  const { form, about } = compiled;
  checkRecipe({ side, cells: many, seed, knobs, place, cell, ...more }, compiled);
  const cells = many ?? 0,
    state: State = { side: about.side, cells, time: 0, seed, knobs: { ...compiled.knobs }, lists: {} },
    wrong: string[] = [];
  const says: Record<string, Amount> = {
    ...Object.fromEntries(Object.entries(place).map(([k, v]) => [`place.${k}`, v])),
    ...Object.fromEntries(Object.entries(cell).map(([k, v]) => [`cell.${k}`, v])),
  };
  const hint = (name: string) => {
    const near =
      wrong.length < 10 && // (whoever has more of them wrong isn't helped by that, and comparing takes long)
      nearest(
        name,
        form.map((f) => f.name),
      );
    return near ? ` Did you mean \`${near}\`?` : "";
  };
  for (const name of Object.keys(says))
    if (!form.some((f) => f.name === name)) wrong.push(`\`${name}\` isn't in the laws.${hint(name)}`);
  const first = form.find(
    (f) => ("cell" in f.lies && f.lies.cell === "energy") || ("carried" in f.lies && f.lies.carried.amount),
  );
  if (cells > 0 && first && says[first.name] === undefined)
    wrong.push(
      `How much \`${first.name.slice(5)}\` do the first cells have? For example "cell": { "${first.name.slice(5)}": 0.6 }`,
    );
  // Where cells are, what their luck is drawn from and who their relatives are
  const usually: Record<string, Amount> = {
      "cell.place": { from: 0, to: about.side },
      "cell.key": ({ random }) => Math.floor(random() * 65536) * 65536 + Math.floor(random() * 65536) || 1,
      "cell.kin": { from: 0, to: 1 },
    },
    isPlace = (f: Field) => f.name.startsWith("place."),
    todo = form.map((f) => {
      const row = size(shaped(f.shape, state).slice(isPlace(f) ? 2 : 1)),
        what = understood(f, says[f.name] ?? usually[f.name] ?? byChance(f), row);
      if ("wrong" in what) wrong.push(what.wrong);
      return { f, row, how: "how" in what ? what.how : 0 };
    });
  if (wrong.length) throw new Misfits(wrong);
  /** What has been said about cells so far: the name of a list, and what it says about one of them. */
  const said: [name: string, of: (cell: number) => number | number[]][] = [],
    known = (i: number) => Object.fromEntries(said.map(([name, of]) => [name, of(i)]));
  for (const { f, row, how } of todo) {
    const old: List | undefined = places?.lists[f.name];
    if (says[f.name] === undefined && isPlace(f) && old) {
      state.lists[f.name] = old;
      continue;
    }
    const shape = shaped(f.shape, state),
      many = isPlace(f) ? about.side ** 2 : cells,
      data = empty(f.kind, many * row),
      luck = drawer(seed, f.name),
      whole = WHOLE.includes(f.kind);
    state.lists[f.name] = { kind: f.kind, shape, data };
    if (typeof how === "number" || typeof how === "boolean") data.fill(whole ? Math.floor(Number(how)) : Number(how));
    for (let i = 0; i < many && typeof how === "object"; i++)
      for (let k = 0, asked = 0; k < row; k++) {
        const part = Array.isArray(how) ? how[k] : how,
          x = typeof part === "object" ? part.from + (part.to - part.from + (whole ? 1 : 0)) * luck(i, ++asked) : Number(part);
        data[i * row + k] = whole ? Math.floor(x) : x;
      }
    const one = (i: number) => (row === 1 ? data[i] : Array.from(data.subarray(i * row, (i + 1) * row)));
    for (let i = 0; i < many && typeof how === "function"; i++) {
      let asked = 0;
      const told = how({
        random: () => luck(i, ++asked),
        x: (i % about.side) + 0.5 - about.side / 2,
        y: Math.floor(i / about.side) + 0.5 - about.side / 2,
        side: about.side,
        number: i + 1,
        cell: isPlace(f) ? {} : known(i),
      });
      const v = Array.isArray(told) ? told.flat() : told;
      if (Array.isArray(v) && v.length !== row) throw new Misfits([(understood(f, v, row) as { wrong: string }).wrong]);
      for (let k = 0; k < row; k++) {
        const x = Number(Array.isArray(v) ? v[k] : v);
        data[i * row + k] = whole ? Math.floor(x) : x;
      }
    }
    if (!isPlace(f)) said.push([f.name.slice(5), one]);
  }
  return check(compiled, state);
}
