#!/usr/bin/env node
// The program `logos`: checks laws, makes first states, lets worlds live, and tries them out.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inspect, parseArgs } from "node:util";
import { change, differences } from "./change.ts";
import { compile, Mistakes } from "./compile.ts";
import type { Compiled } from "./compile.ts";
import { card, NoCard, openHere, startHere } from "./here.ts";
import { written } from "./knobs.ts";
import type { Range } from "./knobs.ts";
import { nearest } from "./parse.ts";
import { png } from "./png.ts";
import { resized } from "./start.ts";
import type { Recipe } from "./start.ts";
import { check as fits, isSide, mark, Misfits, read, SIDES, write } from "./state.ts";
import type { State } from "./state.ts";
import { tryOut } from "./try.ts";
import { VERSION } from "./version.ts";

if (!("groupBy" in Map)) {
  console.error(`Logos needs Node 22.18 or a later one, and this is ${process.versions.node}.`);
  process.exit(2);
}

/** Everything is printed through these two: names, remarks and messages can come from files of strangers, and none of the signs that a terminal would obey gets there. */
const seen = (text: string): string => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, "\ufffd"),
  print = (text: string): void => console.log(seen(text)),
  warn = (text: string): void => console.error(seen(text));

/** How each command is used, and what it does. */
const USAGE: Record<string, string> = {
    check: `logos check LAWS [RECIPE|STATE] [--side 512] [--set KNOB=VALUE] [--programs FOLDER]
    are the laws right? What can be said about them, and what does a state of this world need? With a recipe or a state: does it fit to them?`,
    start: `logos start LAWS RECIPE STATE [--side 512] [--seed 1] [--set KNOB=VALUE]
    makes a first state from a recipe (.json, or .js for one with functions). --set, here and below: a knob stands elsewhere than the recipe or the state says`,
    run: `logos run LAWS RECIPE|STATE STEPS [STATE] [--side 256] [--seed 1] [--set KNOB=VALUE] [--picture FILE.png] [--genes]
    lets a world live for so many steps, and writes down the state that it is in then. If cells have many genes, it holds births instead (guide/states.md); --genes: all genes in any case`,
    try: `logos try LAWS RECIPE|STATE [--steps 20000 | --at 100,500,2000] [--side 256] [--seed 1] [--set KNOB=VALUE] [--out FOLDER] [--no-dark] [--json]
    lets a world live and says what becomes of it, with pictures; for those who write laws. In another size than that of the recipe there are as many cells on a square as there`,
    state: `logos state STATE
    what is in a state?`,
    change: `logos change LAWS --line "OLD => NEW" [--out FILE]
    the same laws with something changed, as a whole new text. OLD is a whole line (spaces and remarks don't count) or several, and so is NEW; without NEW it is taken out`,
  },
  ALL = `${Object.values(USAGE).join("\n")}
logos --version

Laws are texts (.logos), states are files in the format safetensors. guide/ says how to write them.`,
  usage = (command = "") => (Object.hasOwn(USAGE, command) ? USAGE[command] : ALL),
  OPTIONS = {
    side: { type: "string" },
    seed: { type: "string" },
    steps: { type: "string" },
    at: { type: "string" },
    set: { type: "string", multiple: true },
    line: { type: "string", multiple: true },
    programs: { type: "string" },
    picture: { type: "string" },
    out: { type: "string" },
    "no-dark": { type: "boolean" },
    genes: { type: "boolean" },
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
    version: { type: "boolean", short: "v" },
  } as const;

class Wrong extends Error {}
const { values: said, positionals } = (() => {
    try {
      const all = process.argv.slice(2),
        args = all.flatMap((a, k) =>
          all[k - 1] === "--line" ? [] : a === "--line" && k + 1 < all.length ? `--line=${all[k + 1]}` : a,
        ); // a line can begin with an arrow, which looks like another option
      return parseArgs({ args, allowPositionals: true, options: OPTIONS });
    } catch (e) {
      const [why] = (e as Error).message.split(". "),
        near = nearest(why.match(/Unknown option '--([^']+)'/)?.[1] ?? "", Object.keys(OPTIONS));
      warn(`${why}${near ? `. Did you mean --${near}?` : ""}\n\n${usage(process.argv[2])}`);
      process.exit(2);
    }
  })(),
  command = positionals[0];

/** A whole number that somebody has given, or the usual one. */
function whole<T>(name: string, text: string | undefined, usual: T): number | T {
  if (text === undefined) return usual;
  const v = Number(text.replaceAll("_", ""));
  if (!text.trim() || !Number.isInteger(v) || v < 0) throw new Wrong(`${name} should be a whole number, and is ${text}.`);
  return v;
}
/** An argument that has to be there. */
function given(k: number, what: string): string {
  return positionals[k] ?? fail(`${what} is missing.`);
}
function fail(why: string): never {
  throw new Wrong(`${why}\n\n${usage(command)}`);
}
/** How large the world is to be, if that has been said. */
function sideSaid(): number | null {
  const side = whole("--side", said.side, null);
  if (side !== null && !isSide(side)) throw new Wrong(`A world can have ${SIDES} squares along each side, and not ${side}.`);
  return side;
}
/** Writes a file, and makes the folder for it if there is none. */
function put(file: string, data: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}
const nameOf = (file: string) => basename(file, extname(file)),
  many = (n: number) => n.toLocaleString("en"),
  /** How large a world is, and how many live there. */
  inWords = ({ side, cells, lists }: State) =>
    `${"cell.place" in lists ? `${many(cells)} cells on ` : ""}${side} x ${side} squares`;
/** Where knobs are to stand, by --set. */
const setSaid = (): Record<string, string> =>
  Object.fromEntries(
    (said.set ?? []).map((s) => {
      const at = s.indexOf("=");
      if (at < 1) fail(`--set takes KNOB=VALUE, and here is ${s}.`);
      return [s.slice(0, at).trim(), s.slice(at + 1)];
    }),
  );

const isRecipe = (file: string) => [".json", ".js", ".mjs", ".ts"].includes(extname(file));
async function recipeIn(file: string): Promise<Recipe & { rest?: number }> {
  if (extname(file) !== ".json") {
    const { default: recipe } = await import(pathToFileURL(resolve(file)).href);
    return recipe ?? fail(`${file} should say what the first state is like: export default { side: 512, cells: 5000, ... }`);
  }
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw (e as NodeJS.ErrnoException).code ? e : new Wrong(`${file} isn't JSON: ${(e as Error).message}`);
  }
}
/** The state in a file, or the one that a recipe makes, with the knobs where they are to stand. */
async function stateFrom(laws: string, file: string, side: number | null, seed: number | null): Promise<State> {
  if (!isRecipe(file)) {
    if (side) throw new Wrong("How large a world is stands in its state. Only a recipe can be made for another size.");
    const state = read(readFileSync(file));
    return said.set
      ? { ...state, knobs: compile(laws, { side: state.side, knobs: { ...state.knobs, ...setSaid() } }).knobs }
      : state;
  }
  const recipe = await recipeIn(file);
  return startHere(laws, {
    ...(side ? resized(recipe, side) : recipe),
    ...(seed === null ? {} : { seed }),
    knobs: { ...recipe.knobs, ...setSaid() },
  });
}
/** Compiles laws to look at them: for a recipe or a state, if there is one, and otherwise with the knobs in the middle, but for those that are set. */
async function looked(laws: string, file: string | undefined, side: number | null): Promise<Compiled> {
  if (file && !isRecipe(file)) {
    const state = await stateFrom(laws, file, side, null);
    const compiled = compile(laws, state);
    fits(compiled, state);
    return compiled;
  }
  if (file) {
    const recipe = await recipeIn(file);
    return compile(laws, { side: side ?? recipe.side, knobs: { ...recipe.knobs, ...setSaid() } });
  }
  const compiled = compile(laws, { side: side ?? undefined });
  return said.set ? compile(laws, { side: side ?? undefined, knobs: { ...compiled.knobs, ...setSaid() } }) : compiled;
}

const COMMANDS: Record<string, () => Promise<boolean | void>> = {
  async check() {
    const file = given(1, "The file with the laws"),
      from = positionals[2] as string | undefined,
      laws = readFileSync(file, "utf8"),
      compiled = await looked(laws, from, sideSaid()),
      { about, form, notes, files, knobs, ranges, authors } = compiled;
    for (const n of notes) print(`note: ${n}`);
    // How many numbers of each kind a cell has, without what every cell has
    const numbers = (what: (f: (typeof form)[number]) => boolean) =>
        form.filter(what).reduce((sum, f) => sum + f.shape.slice(1).reduce<number>((a, n) => a * Number(n), 1), 0),
      genes = numbers((f) => ("gene" in f.lies && f.name !== "cell.kin") || ("net" in f.lies && f.lies.of !== "units")),
      others = numbers(
        (f) =>
          "carried" in f.lies ||
          "tie" in f.lies ||
          ("cell" in f.lies && f.lies.cell === "energy") ||
          ("net" in f.lies && f.lies.of === "units"),
      );
    print(
      `${nameOf(file)}, ${await mark(laws)}${authors.length ? `, by ${authors.join(", ")}` : ""}: ${
        form.some((f) => f.name === "cell.place")
          ? `with ${about.side} x ${about.side} squares there is room for ${many(about.room)} cells, ${Math.round(about.memory / 1e6)} MB in all. A cell inherits ${many(genes)} number${genes === 1 ? "" : "s"}, and has or remembers ${others}`
          : `a world without cells, ${Math.round(about.memory / 1e6)} MB with ${about.side} x ${about.side} squares`
      }`,
    );
    for (const f of compiled.facts()) print(`  ${f}`);
    const names = Object.keys(ranges),
      wide = Math.max(...names.map((n) => n.length)),
      goes = ({ low, high, ...its }: Range) => `from ${written(low, its)} to ${written(high, its)}`,
      far = Math.max(...names.map((n) => goes(ranges[n]).length));
    if (names.length)
      print(
        from
          ? "its knobs:"
          : "a state of this world says where these knobs stand (here they stand in the middle, unless they are set):",
      );
    for (const n of names) {
      const its = ranges[n];
      print(
        `  ${n.padEnd(wide)} = ${written(knobs[n], its).padEnd(8)}  ${goes(its).padEnd(far)}  ${its.about && `# ${its.about}`}`.trimEnd(),
      );
    }
    print("a state of this world has these lists:");
    const long = Math.max(...form.map((f) => f.name.length));
    for (const f of form) {
      const range =
        f.below === "side"
          ? "from 0 to below side"
          : f.upTo
            ? "one of the cells, counted from 1, or 0 for nobody"
            : f.high !== undefined
              ? `${f.low} to ${f.high}`
              : f.low !== undefined
                ? `at least ${f.low}`
                : "";
      print(
        `  ${f.name.padEnd(long)}  ${f.kind.padEnd(4)}  ${f.shape.join(" x ").padEnd(16)}  ${[range, f.usual === undefined ? "" : "may be left out"].filter(Boolean).join(", ")}`.trimEnd(),
      );
    }
    if (!said.programs) return;
    for (const [name, code] of Object.entries(files)) put(join(said.programs, `${name}.wgsl`), code);
  },
  async start() {
    const laws = readFileSync(given(1, "The file with the laws"), "utf8"),
      recipe = given(2, "The recipe"),
      to = given(3, "The file for the state"),
      state = await stateFrom(laws, recipe, sideSaid(), whole("--seed", said.seed, null));
    put(to, write(state));
    print(`${to}: ${inWords(state)}, ${await mark(state)}`);
  },
  async run() {
    const laws = readFileSync(given(1, "The file with the laws"), "utf8"),
      from = given(2, "The recipe or the state"),
      steps = whole("STEPS", given(3, "The number of steps"), 0),
      to = positionals[4],
      seed = whole("--seed", said.seed, null);
    if (!to && !said.picture) fail("Where should the state go? Or --picture FILE.png");
    const state = await stateFrom(laws, from, sideSaid(), seed),
      compiled = compile(laws, state),
      world = await openHere({ compiled, state, seed, pictures: !!said.picture });
    await world.go(steps);
    const now = await world.state({ genes: said.genes });
    if (said.picture) put(said.picture, png(await world.picture(1024), 1024, 1024));
    if (world.errors.length) throw new Error(`The graphics card reports an error: ${world.errors[0]}`);
    if (to) put(to, write(now));
    print(`step ${now.time}: ${"cell.place" in now.lists ? `${many(now.cells)} cells, ` : ""}${await mark(now)}`);
    world.close();
  },
  async try() {
    const file = given(1, "The file with the laws"),
      laws = readFileSync(file, "utf8"),
      from = given(2, "The recipe or the state"),
      steps = whole("--steps", said.steps, 20000),
      at =
        said.at?.split(",").map((t) => whole("--at", t, 0)) ??
        [0.005, 0.03, 0.1, 0.25, 0.4, 0.6, 0.8, 1].map((x) => Math.ceil(x * steps)),
      side = sideSaid(),
      seed = whole("--seed", said.seed, null),
      say = said.json ? () => {} : (line: string) => print(line),
      out = said.out ?? mkdtempSync(join(tmpdir(), "logos-")),
      picture = join(out, `${nameOf(file)}.png`);
    if (!at.every((s, k) => s > (at[k - 1] ?? 0))) throw new Wrong("--at takes growing numbers of steps: 100,500,2000");
    const state = await stateFrom(laws, from, side, seed),
      { notes } = compile(laws, state);
    notes.forEach((n) => say(`note: ${n}`));
    say(`${(await card()).name}; at the beginning ${inWords(state)}`);
    for (const [knob, v] of Object.entries(setSaid())) say(`${knob} stands at ${v}`);
    const trial = await tryOut({
      ...{ laws, state, at, seed, say, dark: !said["no-dark"] },
      picture: (file) => put(picture, file),
    });
    if (said.json) print(JSON.stringify({ ...trial, notes, picture }));
    else {
      print(`pictures: ${picture}`);
      print(trial.passed ? "PASSED" : `FAILED: ${trial.problems.join("; ")}`);
    }
    return trial.passed;
  },
  async state() {
    const file = given(1, "The state"),
      state = read(readFileSync(file)),
      names = Object.keys(state.lists).sort(),
      long = Math.max(...names.map((n) => n.length));
    print(
      `${inWords(state)}, step ${state.time}, ${state.seed === null ? "no seed" : `seed ${state.seed}`}, ${await mark(state)}`,
    );
    const knobs = Object.entries(state.knobs);
    if (knobs.length) print(`  its knobs: ${knobs.map(([name, v]) => `${name} = ${v}`).join(", ")}`);
    if (state.past)
      print(
        `  instead of the genes of all cells: ${many(state.lists["birth.mother"].data.length)} births, from ${many(state.lists["first.key"].data.length)} first cells on, under ${state.past.length} kind(s) of laws`,
      );
    for (const name of names) {
      const { kind, shape, data } = state.lists[name];
      let [low, high] = [Infinity, -Infinity];
      for (const v of data) [low, high] = [Math.min(low, v), Math.max(high, v)];
      print(
        `  ${name.padEnd(long)}  ${kind.padEnd(4)}  ${shape.join(" x ").padEnd(16)}  ${data.length ? `${+low.toPrecision(4)} to ${+high.toPrecision(4)}` : ""}`.trimEnd(),
      );
    }
  },
  async change() {
    const file = given(1, "The file with the laws"),
      lines = (said.line ?? []).map((l): [string, string] => {
        const at = l.indexOf("=>"); // there is no such sign in laws
        if (at < 0) throw new Wrong(`--line takes "OLD => NEW", and there is no => in ${l}`);
        return [l.slice(0, at), l.slice(at + 2).replace(/^ /, "")];
      });
    if (said.set)
      throw new Wrong(
        "Where a knob stands isn't said by laws, but by a state or a recipe. `logos run LAWS STATE 0 OTHER --set KNOB=VALUE` writes a state in which it stands elsewhere.",
      );
    if (!lines.length) fail('What is to be changed? --line "OLD => NEW"');
    const old = readFileSync(file, "utf8"),
      laws = change(old, { lines });
    for (const n of compile(laws).notes) warn(`note: ${n}`);
    if (!said.out) return void (await new Promise((done) => process.stdout.write(laws, done)));
    put(said.out, laws);
    print(`${said.out}:`);
    for (const l of differences(old, laws).lines) {
      for (const line of l.old) print(`  - ${line.trim()}`);
      for (const line of l.now) print(`  + ${line.trim()}`);
    }
  },
};
if (said.version) {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  print(`logos ${version}, version ${VERSION} of the laws`);
  process.exit(0);
}
if (said.help || !command) {
  print(usage(command));
  process.exit(said.help ? 0 : 2);
}
try {
  if (!Object.hasOwn(COMMANDS, command)) {
    const near = nearest(command, Object.keys(COMMANDS));
    throw new Wrong(
      `There is no command \`${command}\`.${near ? ` Did you mean \`${near}\`?` : ""} The commands are ${Object.keys(COMMANDS).join(", ")}; logos --help says what they do.`,
    );
  }
  process.exit((await COMMANDS[command]()) === false ? 1 : 0);
} catch (e) {
  // What is wrong with laws or states is no fault of this program, and neither is a computer without a card, so nobody has to see where in it that was found
  const theirs = [Mistakes, Misfits, Wrong, NoCard].some((c) => e instanceof c) || (e as NodeJS.ErrnoException).code === "ENOENT";
  warn(theirs ? (e as Error).message : inspect(e));
  process.exit(e instanceof Wrong ? 2 : 1);
}
