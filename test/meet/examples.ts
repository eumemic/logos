// Three small worlds in which cells hold on to one particular other cell, have daughters with it, or swallow it. The language has no words for that yet. So the laws speak of numbers that a cell remembers (`to_front`), and lines that are added to the programs
// by hand put there what those have to hold.
// usage: node test/meet/examples.ts [threads | parents | mouths] [--steps 3000] [--side 64] [--soft]
import { compile } from "../../src/compile.ts";
import type { Compiled } from "../../src/compile.ts";
import { start } from "../../src/start.ts";
import type { State } from "../../src/state.ts";
import { compileMeeting, put } from "./programs.ts";

const arg = (name: string, usual: number) => {
    const at = process.argv.indexOf(name);
    return at < 0 ? usual : Number(process.argv[at + 1]);
  },
  STEPS = arg("--steps", 3000),
  SIDE = arg("--side", 64),
  SOFT = process.argv.includes("--soft");
const { openHere } = SOFT ? { openHere: null } : await import("../../src/here.ts"),
  { openSlowly } = await import("../../src/software.ts");

/** Where in `state` it stands what a cell carries. */
const at = (c: Compiled, name: string, who = "i") => `state[${who} * ${c.about.state}u + ${placeOf(c, name)}u]`,
  placeOf = (c: Compiled, name: string) => [...c.places.carried].find(([p]) => p.name === name)![1];
async function lives(compiled: Compiled, state: State, moments: number[], see: (s: State) => string): Promise<void> {
  const world = SOFT ? await openSlowly({ compiled, state, seed: 5 }) : await openHere!({ compiled, state, seed: 5 });
  for (const m of moments) {
    while (world.time < m) {
      world.step(Math.min(48, m - world.time));
      await world.count();
    }
    const s = await world.state({ genes: true });
    console.log(`  step ${String(m).padStart(6)}: ${String(s.cells).padStart(6)} cells   ${s.cells ? see(s) : ""}`);
    if (!s.cells) break;
  }
  world.close();
}
const list = (s: State, name: string) => s.lists[`cell.${name}`].data,
  mean = (all: number[]) => all.reduce((s, x) => s + x, 0) / Math.max(all.length, 1),
  MOMENTS = [0.05, 0.25, 0.5, 1].map((x) => Math.round(x * STEPS));

const WORLDS: Record<string, () => Promise<void>> = {
  /** Mother and daughter stay tied, and only the last cell of a thread divides. */
  async threads() {
    const laws = (pull: number) => `
place
  has food  spreads 10%
  -> food   at 0.006 * (1 - food)
cell
  has energy
  remembers front_at
  remembers back_at
  remembers to_front direction
  remembers to_back direction
  tie(v) = v - unit(v)
  each step
    food -> energy     at 20% * food
    energy -> nothing  at 0.012
    speed = ${pull} * (tie(to_front) + tie(to_back)) + 0.1 * jitter()
  divides when energy > 1 and back_at = 0
  dies when energy = 0
`;
    for (const [pull, share] of [
      [0.3, 10],
      [0.3, 0],
      [0, 0],
    ]) {
      const made = compile(laws(pull), { side: SIDE }),
        c = threads(made, share),
        begin = start(made, { cells: Math.round(SIDE ** 2 / 100), seed: 1, place: { food: 0.5 }, cell: { energy: 0.6 } });
      console.log(`threads, pull ${pull}, and each takes ${share}% of what its neighbours have`);
      await lives(c, begin, MOMENTS, (s) => {
        const n = s.cells,
          to = list(s, "to_front"),
          has = list(s, "front_at"),
          back = list(s, "back_at"),
          far: number[] = [];
        for (let k = 0; k < n; k++) if (has[k]) far.push(Math.hypot(to[2 * k], to[2 * k + 1]));
        const heads = n - far.length;
        let ends = 0;
        for (let k = 0; k < n; k++) if (!back[k]) ends++;
        return `${far.length} are tied to the one before them, on the average ${mean(far).toFixed(2)} squares away (at most ${Math.max(0, ...far).toFixed(1)}); ${heads} heads, so ${(n / heads).toFixed(1)} cells in a thread`;
      });
    }
  },
  /** Each gene of a daughter comes from her mother or from the one whom her mother has met. */
  async parents() {
    const laws = `
place
  has grass  spreads 10%
  -> grass   at 0.01 * (1 - grass)
cell
  has energy
  inherits one within 0 to 1 changes 0%
  inherits two within 0 to 1 changes 0%
  remembers met_at
  each step
    grass -> energy    at 25% * grass
    energy -> nothing  at 0.012
    speed = 0.3 * jitter()
  divides when energy > 1 and met_at > 0
  dies when energy = 0
`,
      made = compile(laws, { side: SIDE }),
      cells = Math.round(SIDE ** 2 / 20),
      begin = start(made, { cells, seed: 1, place: { grass: 0.5 }, cell: { energy: 0.6 } });
    // At the beginning there are two kinds: both genes are 0, or both are 1
    for (const name of ["one", "two"]) for (let k = 0; k < cells; k++) (list(begin, name) as Float32Array)[k] = k % 2;
    for (const both of [true, false]) {
      const met = compileMeeting(laws, { side: SIDE }, { slots: 1, knows: 1 }),
        code = put(
          put(
            put(met.files.cells, "live", "luck = hash(", `${at(met, "met_at")} = 0.0;\n`),
            "live",
            "let met = met_by(",
            `${at(met, "met_at")} = f32(met);\n`,
          ),
          "split",
          "cells[child] = c;",
          both
            ? `{ let father = genome_of(u32(${at(met, "met_at")}) - 1u); for (var h = 0u; h < ${2 * met.about.words}u; h++) { if (chance(20000u + h) < 0.5) { set_bits(born, h, any_bits(father, h)); } } }\n`
            : "",
        );
      console.log(both ? "genes from two parents" : "genes from the mother alone");
      await lives({ ...met, files: { ...met.files, cells: code } }, begin, MOMENTS, (s) => {
        const [one, two] = [list(s, "one"), list(s, "two")];
        let mixed = 0;
        for (let k = 0; k < s.cells; k++) if (one[k] !== two[k]) mixed++;
        const p = mean([...one]),
          q = mean([...two]);
        return `${((100 * mixed) / s.cells).toFixed(0)}% have one gene of each kind (if genes were dealt out by chance: ${(100 * (p * (1 - q) + q * (1 - p))).toFixed(0)}%)`;
      });
    }
  },
  /** Whoever has the larger mouth swallows the one it meets, with everything that it has. */
  async mouths() {
    const laws = `
place
  has grass  spreads 10%
  has scent  worth 0, fades 5%, spreads 80%
  -> grass   at 0.06 * max(grass, 0.01) * (1 - grass)
cell
  has energy
  inherits mouth within 0 to 1
  inherits to_grass, to_scent
  remembers eaten
  each step
    grass -> energy    at 25% * (1 - mouth)^1.5 * grass
    energy -> nothing  at 0.012
    -> scent           at 0.1
    speed = 0.5 * unit(to_grass * toward(grass) + to_scent * toward(scent) + jitter())
  divides when energy > 1
  dies when energy = 0 or eaten > 0
`,
      made = compile(laws, { side: SIDE }),
      begin = start(made, {
        ...{ cells: Math.round(SIDE ** 2 / 10), seed: 1, place: { grass: 0.5 } },
        cell: { energy: 0.6, mouth: { from: 0, to: 0.3 }, eaten: 0 },
      }),
      met = compileMeeting(laws, { side: SIDE }, { slots: 1, knows: 1 }),
      { about } = met,
      k = [...met.places.genes].find(([g]) => g.name === "mouth")![1],
      cells = put(
        met.files.cells,
        "live",
        "let met = met_by(",
        `{ let his = any_gene(genome_of(j), ${k}u); let mine = any_gene(genome, ${k}u);
if (mine > his + 0.2) { pt.energy = S1(pt.energy + S1(0.8 * state[${about.cells * about.state}u + j])); } if (his > mine + 0.2) { ${at(met, "eaten")} = 1.0; } }\n`,
      );
    console.log("mouths");
    await lives({ ...met, files: { ...met.files, cells } }, begin, MOMENTS, (s) => {
      const mouth = [...list(s, "mouth")];
      return `mouths ${mean(mouth).toFixed(2)} wide on the average, ${((100 * mouth.filter((m) => m > 0.5).length) / s.cells).toFixed(0)}% wider than 0.5`;
    });
  },
};
/** Every cell remembers two others, front and back. `share`: percent of their energy that it takes from each in a step. */
function threads(made: Compiled, share: number): Compiled {
  const { about } = made,
    { cells: N, state: S, side: R } = about,
    SEEN = N * S,
    WANTS = about.sizes.given / 4,
    TO = about.sizes.list / 4;
  let { cells, order } = made.files;
  const taken = (energy: string) => `floor(${energy} * ${(655.36 * share).toFixed(3)}) * 1.52587890625e-05`,
    check = (ref: string) =>
      `{ let f = u32(${at(made, ref)}); if (f != 0u) { let d = cells[f - 1u].place - pt.place; let w = abs(d - round(d / ${R}.0) * ${R}.0); if (cells[f - 1u].alive == 0u || max(w.x, w.y) > 8.0) { ${at(made, ref)} = 0.0; }${
        share ? ` else { atomicAdd(&given[${WANTS}u + f - 1u], i32(floor(${taken("cells[f - 1u].energy")} * 65536.0))); }` : ""
      } } }\n`;
  cells = put(
    cells,
    "ask",
    "luck = hash(",
    `${check("front_at")}${check("back_at")}state[${SEEN}u + i * 3u] = pt.place.x; state[${SEEN}u + i * 3u + 1u] = pt.place.y; state[${SEEN}u + i * 3u + 2u] = pt.energy;\n`,
  );
  const way = (ref: string, to: string) =>
    `{ let f = u32(${at(made, ref)}); var d = vec2f(0.0); if (f != 0u) { d = vec2f(state[${SEEN}u + (f - 1u) * 3u], state[${SEEN}u + (f - 1u) * 3u + 1u]) - pt.place; d = d - round(d / ${R}.0) * ${R}.0; } ${at(made, `${to}__x`)} = d.x; ${at(made, `${to}__y`)} = d.y;${
      share ? ` if (f != 0u) { got += ${taken(`state[${SEEN}u + (f - 1u) * 3u + 2u]`)}; }` : ""
    } }\n`;
  cells = put(
    cells,
    "live",
    "luck = hash(",
    `var got = 0.0;\n${way("front_at", "to_front")}${way("back_at", "to_back")}${
      share
        ? `pt.energy = S1(S1(pt.energy - min(f32(atomicLoad(&given[${WANTS}u + i])) * 1.52587890625e-05, pt.energy)) + got);\n`
        : ""
    }`,
  );
  cells = put(
    cells,
    "split",
    "cells[child] = c;",
    `${at(made, "front_at", "child")} = f32(i + 1u); ${at(made, "back_at")} = f32(child + 1u);\n`,
  );
  const dead = /if \(\(\(i >= atomicLoad\(&list\[1\]\)\) \|\| \(cells\[i\]\.alive == 0u\)\)\) \{\s*return;\s*\}/;
  order = order.replace(
    dead,
    `if (i >= atomicLoad(&list[1])) { return; } if (cells[i].alive == 0u) { atomicStore(&list[${TO}u + i], 0u); return; }`,
  );
  order = put(order, "shift", "cells_[j] = cells[i];", `atomicStore(&list[${TO}u + i], j + 1u);\n`);
  const follow = (ref: string) => {
    const k = placeOf(made, ref);
    return `{ let at = id.x * ${S}u + ${k}u; let f = u32(state_[at]); if (f != 0u) { state_[at] = f32(atomicLoad(&list[${TO}u + f - 1u])); } }`;
  };
  order += `
@compute @workgroup_size(64) fn follow(@builtin(global_invocation_id) id: vec3u) { if (id.x >= atomicLoad(&list[3])) { return; } ${follow("front_at")} ${follow("back_at")} }
`;
  return {
    ...made,
    files: { ...made.files, cells, order },
    about: {
      ...about,
      passes: { ...about.passes, follow: "order" },
      sizes: {
        ...about.sizes,
        state: about.sizes.state + 12 * N,
        given: about.sizes.given + 4 * N,
        list: about.sizes.list + 4 * N,
      },
    },
  };
}
const wanted = process.argv.slice(2).filter((a) => a in WORLDS);
for (const name of wanted.length ? wanted : Object.keys(WORLDS)) await WORLDS[name]();
process.exit();
