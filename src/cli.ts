#!/usr/bin/env node
// The program `logos`: checks laws, makes first states, lets worlds live, and tries them out.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { change } from "./change.ts";
import { compile, Mistakes } from "./compile.ts";
import { card, openHere, startHere } from "./here.ts";
import { png } from "./png.ts";
import { resized } from "./start.ts";
import type { Recipe } from "./start.ts";
import { mark, Misfits, read, write } from "./state.ts";
import type { State } from "./state.ts";
import { tryOut } from "./try.ts";

const USAGE = `logos check LAWS [--side 512] [--set KNOB=VALUE] [--programs FOLDER]
    are the laws right? What can be said about them, and what does a state of this world need?
logos start LAWS RECIPE STATE [--side 512] [--seed 1]
    makes a first state from a recipe (.json, or .js for one with functions)
logos run LAWS STATE STEPS [STATE] [--seed 1] [--set KNOB=VALUE] [--picture FILE.png] [--genes]
    lets a world live for so many steps, and writes down the state that it is in then. If cells have many genes, it holds births instead (guide/states.md); --genes: all genes in any case
logos try LAWS RECIPE|STATE [--steps 20000 | --at 100,500,2000] [--side 256] [--seed 1] [--set KNOB=VALUE] [--out FOLDER] [--no-dark] [--json]
    lets a world live and says what becomes of it, with pictures; for those who write laws. In another size than that of the recipe there are as many cells on a square as there
logos state STATE
    what is in a state?
logos change LAWS [--set KNOB=VALUE] [--line "OLD => NEW"] [--out FILE]
    the same laws with something changed, as a whole new text. OLD is a whole line (spaces and remarks don't count) or several, and so is NEW; without NEW it is taken out

Laws are texts (.logos), states are files in the format safetensors. guide/ says how to write them.`;

class Wrong extends Error {}
const { values: said, positionals } = (() => {
  try {
    const all = process.argv.slice(2),
      args = all.flatMap((a, k) =>
        all[k - 1] === "--line" ? [] : a === "--line" && k + 1 < all.length ? `--line=${all[k + 1]}` : a,
      ); // a line can begin with an arrow, which looks like another option
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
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
      },
    });
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${USAGE}`);
    process.exit(2);
  }
})();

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
  throw new Wrong(`${why}\n\n${USAGE}`);
}
const nameOf = (file: string) => basename(file, extname(file)),
  many = (n: number) => n.toLocaleString("en"),
  set = Object.fromEntries((said.set ?? []).map((s) => [s.slice(0, Math.max(s.indexOf("="), 0)), s.slice(s.indexOf("=") + 1)]));

const isState = (file: string) => extname(file) === ".safetensors";
async function recipeIn(file: string): Promise<Recipe & { rest?: number }> {
  if (extname(file) !== ".json") return (await import(pathToFileURL(resolve(file)).href)).default;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Wrong(`${file} isn't JSON: ${(e as Error).message}`);
  }
}
/** The state in a file, or the one that a recipe makes. */
async function stateFrom(laws: string, file: string, side: number | null, seed: number | null): Promise<State> {
  if (isState(file)) {
    if (side) throw new Wrong("How large a world is stands in its state. Only a recipe can be made for another size.");
    return read(readFileSync(file));
  }
  const recipe = await recipeIn(file);
  return startHere(laws, { ...(side ? resized(recipe, side) : recipe), ...(seed === null ? {} : { seed }) });
}

const COMMANDS: Record<string, () => Promise<boolean | void>> = {
  async check() {
    const file = given(1, "The file with the laws"),
      compiled = compile(readFileSync(file, "utf8"), { side: whole("--side", said.side, 512), set }),
      { about, form, notes, files } = compiled;
    for (const n of notes) console.log(`note: ${n}`);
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
    console.log(
      `${nameOf(file)}: with ${about.side} x ${about.side} squares there is room for ${many(about.room)} cells, ${Math.round(about.memory / 1e6)} MB in all. A cell inherits ${many(genes)} number${genes === 1 ? "" : "s"}, and has or remembers ${others}`,
    );
    for (const f of compiled.facts()) console.log(`  ${f}`);
    console.log("a state of this world has these lists:");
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
      console.log(
        `  ${f.name.padEnd(long)}  ${f.kind.padEnd(4)}  ${f.shape.join(" x ").padEnd(16)}  ${[range, f.usual === undefined ? "" : "may be left out"].filter(Boolean).join(", ")}`.trimEnd(),
      );
    }
    if (!said.programs) return;
    mkdirSync(said.programs, { recursive: true });
    for (const [name, code] of Object.entries(files)) writeFileSync(join(said.programs, `${name}.wgsl`), code);
  },
  async start() {
    const laws = readFileSync(given(1, "The file with the laws"), "utf8"),
      recipe = given(2, "The recipe"),
      to = given(3, "The file for the state"),
      state = await stateFrom(laws, recipe, whole("--side", said.side, null), whole("--seed", said.seed, null));
    writeFileSync(to, write(state));
    console.log(`${to}: ${many(state.cells)} cells on ${state.side} x ${state.side} squares, ${await mark(state)}`);
  },
  async run() {
    const file = given(1, "The file with the laws"),
      state = read(readFileSync(given(2, "The state"))),
      steps = whole("STEPS", given(3, "How many steps"), 0),
      to = positionals[4],
      compiled = compile(readFileSync(file, "utf8"), { side: state.side, set });
    if (!to && !said.picture) fail("Where should the state go? Or --picture FILE.png");
    const world = await openHere({ compiled, state, seed: whole("--seed", said.seed, null), pictures: !!said.picture });
    await world.go(steps);
    const now = await world.state({ genes: said.genes });
    if (said.picture) writeFileSync(said.picture, png(await world.picture(1024), 1024, 1024));
    if (world.errors.length) throw new Error(`The graphics card reports an error: ${world.errors[0]}`);
    if (to) writeFileSync(to, write(now));
    console.log(`step ${now.time}: ${many(now.cells)} cells, ${await mark(now)}`);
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
      side = whole("--side", said.side, null),
      seed = whole("--seed", said.seed, null),
      say = said.json ? () => {} : (line: string) => console.log(line),
      compiled = compile(laws, { side: side ?? undefined, set }), // for mistakes and notes, before anything else is done
      out = said.out ?? mkdtempSync(join(tmpdir(), "logos-")),
      picture = join(out, `${nameOf(file)}.png`);
    if (!at.every((s, k) => s > (at[k - 1] ?? 0))) throw new Wrong("--at takes growing numbers of steps: 100,500,2000");
    compiled.notes.forEach((n) => say(`note: ${n}`));
    const state = await stateFrom(laws, from, side, seed);
    mkdirSync(out, { recursive: true });
    say(`${(await card()).name}; ${state.side} x ${state.side} squares, ${many(state.cells)} cells at the beginning`);
    for (const [knob, v] of Object.entries(set)) say(`${knob} is set to ${v}`);
    const trial = await tryOut({
      ...{ laws, state, at, seed, set, say, dark: !said["no-dark"] },
      picture: (file) => writeFileSync(picture, file),
    });
    if (said.json) console.log(JSON.stringify({ ...trial, notes: compiled.notes, picture }));
    else {
      console.log(`pictures: ${picture}`);
      console.log(trial.passed ? "PASSED" : `FAILED: ${trial.problems.join("; ")}`);
    }
    return trial.passed;
  },
  async state() {
    const file = given(1, "The state"),
      state = read(readFileSync(file)),
      names = Object.keys(state.lists).sort(),
      long = Math.max(...names.map((n) => n.length));
    console.log(
      `${many(state.cells)} cells on ${state.side} x ${state.side} squares, step ${state.time}, ${state.seed === null ? "no seed" : `seed ${state.seed}`}, ${await mark(state)}`,
    );
    if (state.past)
      console.log(
        `  instead of the genes of all cells: ${many(state.lists["birth.mother"].data.length)} births, from ${many(state.lists["first.key"].data.length)} first cells on, under ${state.past.length} kind(s) of laws`,
      );
    for (const name of names) {
      const { kind, shape, data } = state.lists[name];
      let [low, high] = [Infinity, -Infinity];
      for (const v of data) [low, high] = [Math.min(low, v), Math.max(high, v)];
      console.log(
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
    if (!said.set && !lines.length) fail('What is to be changed? --set KNOB=VALUE, or --line "OLD => NEW"');
    const laws = change(readFileSync(file, "utf8"), { set, lines });
    for (const n of compile(laws).notes) console.error(`note: ${n}`);
    if (said.out) writeFileSync(said.out, laws);
    else await new Promise((done) => process.stdout.write(laws, done));
  },
};
const command = positionals[0];
if (said.help || !command || !(command in COMMANDS)) {
  console.log(USAGE);
  process.exit(said.help ? 0 : 2);
}
try {
  process.exit((await COMMANDS[command]()) === false ? 1 : 0);
} catch (e) {
  // What is wrong with laws or states is no fault of this program, so nobody has to see where in it that was found
  const theirs =
    e instanceof Mistakes || e instanceof Misfits || e instanceof Wrong || (e as NodeJS.ErrnoException).code === "ENOENT";
  console.error(theirs ? (e as Error).message : e);
  process.exit(e instanceof Wrong ? 2 : 1);
}
