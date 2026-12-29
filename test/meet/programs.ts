// A prototype, for measuring only: what does it cost if a cell can meet one particular other cell, and remember it? No law can say any of this yet: the programs of a world that has been compiled are changed here by hand.
//
// Meeting: all cells of a square draw lots (`ask`), a one-to-one hash of their keys that is another one in every step. Whoever has the highest and whoever has the lowest one meet. In a second pass the two say who they are, and put down what the other may
// know of them, because in `live` everybody changes at once. Everything new lies behind what `given` and `state` hold already: most cards offer eight buffers, and worlds with a soup use them all.
// Remembering: a cell keeps the place in memory of another one. When cells are sorted, places are translated; whoever has died has none any more.
import { compile } from "../../src/compile.ts";
import type { Compiled, CompileOptions } from "../../src/compile.ts";
import type { State } from "../../src/state.ts";

export interface Meeting {
  /** So many pairs can meet on a square in one step. */
  slots?: 1 | 2 | 4;
  /** Every cell can remember another one: its mother, or its last daughter. */
  friend?: boolean;
  /** So many numbers are known of the other one. */
  knows?: number;
  /** The first of them come from its genes, which don't change while it lives, so nobody has to put them down. */
  genes?: boolean;
  /** Something is taken from the other one, by a rule that only the taker can work out: so there has to be one more pass in which it says how much it wants. (Of a friend that can be said in `ask`.) */
  takes?: boolean;
  /** The numbers of the pairs lie in `given`, which is emptied after every step, on all squares. Without that they lie in `list`, and the cells themselves empty them, only where somebody is: the lots when they live, the places when they draw again. */
  emptied?: boolean;
  /** Is there a pass of its own in which they say who they are, or is that done in the second round of asking, if the world has one? */
  apart?: boolean;
  /** nothing: the world goes on as it would without all this, bit by bit, but no compiler can know that. share: the two share their energy, and the friend is followed. */
  does?: "nothing" | "share";
}

/** The memory that a cell needs for a friend: its place in memory, and its key in two halves (needed only where places are used again at once). */
const FRIEND = ["friend_at", "friend_low", "friend_high"];
/** Who has been met, for tests. */
const MET = ["met_low", "met_high"];

/** Puts lines behind the first one that contains `behind`, within the function `name`. */
export function put(code: string, name: string, behind: string, lines: string): string {
  const from = code.indexOf(`fn ${name}(`),
    at = code.indexOf(behind, from),
    end = code.indexOf("\n", at) + 1;
  if (from < 0 || at < 0) throw new Error(`There is no \`${behind}\` in ${name}.`);
  return code.slice(0, end) + lines + code.slice(end);
}

export function compileMeeting(laws: string, options: CompileOptions, meeting: Meeting & { notes?: boolean }): Compiled {
  const { slots, friend, knows = 1, genes, takes, apart, emptied, does = "nothing", notes } = meeting,
    more = [...(friend ? FRIEND.slice(0, options.still || notes ? 3 : 1) : []), ...(notes && slots ? MET : [])],
    text = more.length
      ? laws.replace(/^( +)each step/m, (line, by) => `${more.map((n) => `${by}remembers ${n}\n`).join("")}${line}`)
      : laws,
    made = compile(text, options),
    { about, places } = made,
    { side, cells: N, state: S, sizes } = about,
    squares = side ** 2,
    files = { ...made.files },
    passes = { ...about.passes },
    own = (name: string) => [...places.carried].find(([part]) => part.name === name)![1],
    keyed = friend && more.includes("friend_low");
  let { asks } = about,
    given = sizes.given / 4;
  const LUCK = "luck = hash(";

  // --- where everything lies
  // For each pair four numbers: the highest lot, the lowest one (as its distance from the highest that there can be), and the places of the two
  let list = sizes.list / 4;
  const SEATS = emptied ? given : list;
  if (slots && emptied) given += 4 * slots * squares;
  if (slots && !emptied) list += 4 * slots * squares;
  const seats = emptied ? "given" : "list",
    word = emptied ? "i32" : "u32",
    MOST = emptied ? "2147483647" : "0xffffffffu",
    HALF = emptied ? "lot >> 1u" : "lot";
  const WANTS = given; // what is wanted of each cell
  if (takes) given += N;
  const SEEN = N * S; // what others may know of each cell
  const known = [
      "pt.energy",
      "pt.place.x",
      "pt.place.y",
      "pt.speed.x",
      "pt.speed.y",
      ...Array.from({ length: S }, (_, k) => `state[i * ${S}u + ${k}u]`),
    ],
    inherited = Array.from({ length: 2 * about.words }, (_, k) => k),
    // (for tests also who it is)
    down = genes
      ? []
      : [
          ...Array.from({ length: knows }, (_, k) => known[k % known.length]),
          ...(notes ? ["f32(pt.alive & 0xffffu)", "f32(pt.alive >> 16u)"] : []),
        ],
    K = down.length,
    putDown = down.map((what, k) => `state[${SEEN}u + i * ${K}u + ${k}u] = ${what};\n`).join(""),
    /** Everything that is known of the cell j, mixed into one word: so no compiler can leave out any of it. */
    hear = genes
      ? inherited
          .concat(inherited, inherited, inherited)
          .slice(0, knows)
          .map((h, k) => `heard ^= any_bits(genome_of(j), ${h}u) * ${2 * k + 1}u;\n`)
          .join("")
      : down.map((_, k) => `heard ^= bitcast<u32>(state[${SEEN}u + j * ${K}u + ${k}u]) * ${2 * k + 1}u;\n`).join("");

  // --- what all passes need
  let common = "";
  if (slots) {
    common += `
/// The lot that a cell draws: another one for every cell and every step.
fn lot_of(key: u32) -> u32 { return hash(key ^ hash(p.tick ^ hash(p.seed ^ 1835364724u))); }
fn seat_of(square: u32, lot: u32) -> u32 { return ${SEATS}u + (square * ${slots}u + (lot & ${slots - 1}u)) * 4u; }
/// The place of the cell that this one meets, plus one, or 0. Whoever has the highest lot is the first of a pair, whoever has the lowest is the second. If two cells have the same lot (they can have the same key), nobody meets anybody there.
fn met_by(key: u32, square: u32, i: u32) -> u32 {
  let seat = seat_of(square, lot_of(key));
  let a = u32(atomicLoad(&${seats}[seat + 2u])); let b = u32(atomicLoad(&${seats}[seat + 3u]));
  if ((a >> 24u) != 1u || (b >> 24u) != 1u) { return 0u; }
  if ((a & 0xffffffu) == i) { return (b & 0xffffffu) + 1u; }
  if ((b & 0xffffffu) == i) { return (a & 0xffffffu) + 1u; }
  return 0u;
}
`;
  }
  let cells = files.cells;

  // --- first round: lots are drawn, and friends looked after
  let first = "";
  if (slots)
    first += `{ let lot = lot_of(pt.alive); let seat = seat_of(own, lot); let mine = ${word}(${HALF});
atomicMax(&${seats}[seat], mine); atomicMax(&${seats}[seat + 1u], ${MOST} - mine);${
      emptied ? "" : ` atomicStore(&${seats}[seat + 2u], 0u); atomicStore(&${seats}[seat + 3u], 0u);`
    } }
`;
  if (friend) {
    const F = own("friend_at"),
      alive = keyed
        ? `cells[f - 1u].alive != (u32(state[i * ${S}u + ${own("friend_low")}u]) | (u32(state[i * ${S}u + ${own("friend_high")}u]) << 16u))`
        : `cells[f - 1u].alive == 0u`;
    first += `{ let f = u32(state[i * ${S}u + ${F}u]); var gone = f == 0u; if (f != 0u) { gone = ${alive}; }
if (gone) { state[i * ${S}u + ${F}u] = 0.0;${
      keyed ? ` state[i * ${S}u + ${own("friend_low")}u] = 0.0; state[i * ${S}u + ${own("friend_high")}u] = 0.0;` : ""
    } }${
      takes
        ? ` else { let n = i32(min(max(cells[f - 1u].energy, 0.0), 1.0) * 655.36); atomicAdd(&given[${WANTS}u + f - 1u], n); }`
        : ""
    } }
${putDown}`;
  }
  cells = put(cells, "ask", LUCK, first);

  // --- second round: they say who they are
  if (slots) {
    const say = `let lot = lot_of(key); let seat = seat_of(square, lot); let mine = ${word}(${HALF});
let first = atomicLoad(&${seats}[seat]) == mine; let last = atomicLoad(&${seats}[seat + 1u]) == ${MOST} - mine;
if (first != last) { atomicAdd(&${seats}[seat + select(3u, 2u, first)], ${word}(16777216u + i));
${friend ? "" : putDown}}
`;
    if (!apart && asks > 1) cells = put(cells, "ask_2", LUCK, `{ let key = pt.alive; let square = own;\n${say}}\n`);
    else {
      const name = `ask_${++asks}`;
      passes[name] = "cells";
      cells += `
@compute @workgroup_size(64) fn ${name}(@builtin(global_invocation_id) id: vec3u) {
let i = id.x; if (i >= atomicLoad(&list[1])) { return; } let pt = cells[i]; let key = pt.alive; if (key == 0u) { return; }
let square = square_of(pt.place); let genome = genome_of(i);
${say}}
`;
    }
    if (takes) {
      const name = `ask_${++asks}`;
      passes[name] = "cells";
      cells += `
/// They say how much they want of each other.
@compute @workgroup_size(64) fn ${name}(@builtin(global_invocation_id) id: vec3u) {
let i = id.x; if (i >= atomicLoad(&list[1])) { return; } let key = cells[i].alive; if (key == 0u) { return; }
let m = met_by(key, square_of(cells[i].place), i); if (m == 0u) { return; } let j = m - 1u; var heard = 0u;
${hear}
let n = i32(min(max(${genes ? "cells[j].energy" : `state[${SEEN}u + j * ${K}u]`}, 0.0), 1.0) * 655.36) ^ i32(heard & p.none);
atomicAdd(&given[${WANTS}u + j], n);
}
`;
    }
  }

  // --- they live
  const energyOf = (who: string) => `state[${SEEN}u + ${who} * ${K}u]`,
    /** What two cells hand over to each other: a tenth of the difference, the same number for both. */
    shared = (j: string) =>
      `let more = ${energyOf(j)} - pt.energy; let half_ = floor(abs(more) * 6553.6) * 1.52587890625e-05; pt.energy = S1(pt.energy + select(-half_, half_, more > 0.0));`;
  let lives = "";
  if (slots) {
    lives += `let met = met_by(pt.alive, own, i);${
      emptied
        ? ""
        : ` { let seat = seat_of(own, lot_of(pt.alive)); atomicStore(&list[seat], 0u); atomicStore(&list[seat + 1u], 0u); }`
    } if (met != 0u) { let j = met - 1u; var heard = 0u;
${hear}${takes ? `heard ^= u32(atomicLoad(&given[${WANTS}u + i])) + 3u * u32(atomicLoad(&given[${WANTS}u + j]));\n` : ""}pt.energy = bitcast<f32>(bitcast<u32>(pt.energy) ^ (heard & p.none));
${does === "share" ? shared("j") : ""}
}
`;
    if (notes)
      lives += MET.map(
        (
          name,
          k,
        ) => `state[i * ${S}u + ${own(name)}u] = 0.0; if (met != 0u) { state[i * ${S}u + ${own(name)}u] = state[${SEEN}u + (met - 1u) * ${K}u + ${knows + k}u]; }
`,
      ).join("");
  }
  if (friend) {
    const F = own("friend_at");
    lives += `let pal = u32(state[i * ${S}u + ${F}u]); if (pal != 0u) { let j = pal - 1u; var heard = 0u;
${hear}${takes ? `heard ^= 3u * u32(atomicLoad(&given[${WANTS}u + j]));\n` : ""}pt.energy = bitcast<f32>(bitcast<u32>(pt.energy) ^ (heard & p.none));
${does === "share" ? `let more = ${energyOf("j")} - pt.energy; pt.energy = S1(pt.energy + clamp(more, -0.001, 0.001));` : ""} }
${takes ? `pt.energy = bitcast<f32>(bitcast<u32>(pt.energy) ^ (u32(atomicLoad(&given[${WANTS}u + i])) & p.none));\n` : ""}`;
  }
  cells = put(cells, "live", LUCK, lives);

  // --- they are born, and the places of friends are translated when cells are sorted
  if (friend) {
    const F = own("friend_at"),
      key = (who: string, of: string) =>
        keyed
          ? ` state[${who} * ${S}u + ${own("friend_low")}u] = f32(${of} & 0xffffu); state[${who} * ${S}u + ${own("friend_high")}u] = f32(${of} >> 16u);`
          : "";
    cells = put(
      cells,
      "split",
      "cells[child] = c;",
      `state[child * ${S}u + ${F}u] = f32(i + 1u);${key("child", "pt.alive")} state[i * ${S}u + ${F}u] = f32(child + 1u);${key("i", "c.alive")}\n`,
    );
    if (!about.still) {
      const TO = list,
        dead = /if \(\(\(i >= atomicLoad\(&list\[1\]\)\) \|\| \(cells\[i\]\.alive == 0u\)\)\) \{\s*return;\s*\}/;
      let order = files.order;
      if (!dead.test(order)) throw new Error("`shift` looks different now.");
      order = order.replace(
        dead,
        `if (i >= atomicLoad(&list[1])) { return; } if (cells[i].alive == 0u) { atomicStore(&list[${TO}u + i], 0u); return; }`,
      );
      order = put(order, "shift", "cells_[j] = cells[i];", `atomicStore(&list[${TO}u + i], j + 1u);\n`);
      order += `
/// Whoever remembers a cell finds it at its new place, and nowhere if it has died.
@compute @workgroup_size(64) fn follow(@builtin(global_invocation_id) id: vec3u) {
  let at = id.x * ${S}u + ${F}u; if (id.x >= atomicLoad(&list[3])) { return; }
  let f = u32(state_[at]); if (f != 0u) { state_[at] = f32(atomicLoad(&list[${TO}u + f - 1u])); }
}
`;
      files.order = order;
      passes.follow = "order";
      list += N;
    }
  }
  files.cells = cells + common;
  const larger: Record<string, number> = {
    ...sizes,
    given: 4 * given,
    state: sizes.state + 4 * N * K,
    list: 4 * list,
  };
  const extra = Object.keys(larger).reduce((sum, k) => sum + larger[k] - sizes[k], 0) + (about.still ? 0 : 4 * N * K);
  return { ...made, files, about: { ...about, asks, passes, sizes: larger, memory: about.memory + extra } };
}

/** The same state with what the prototype adds to cells. Nobody has met anybody yet. `friends`: every cell remembers the nearest one, if there is one no more than two squares away. */
export function ready(compiled: Compiled, state: State, friends = false): State {
  const lists = { ...state.lists },
    n = state.cells,
    { side } = state;
  for (const name of [...FRIEND, ...MET].map((x) => `cell.${x}`))
    if (compiled.form.some((f) => f.name === name)) lists[name] = { kind: "F32", shape: [n], data: new Float32Array(n) };
  if (friends && lists["cell.friend_at"]) {
    const place = state.lists["cell.place"].data,
      key = state.lists["cell.key"].data,
      on = new Map<number, number[]>(),
      wrap = (v: number) => ((v % side) + side) % side,
      apart = (a: number, b: number) => Math.min(Math.abs(a - b), side - Math.abs(a - b));
    for (let i = 0; i < n; i++) {
      const s = Math.floor(place[2 * i + 1]) * side + Math.floor(place[2 * i]);
      if (!on.has(s)) on.set(s, []);
      on.get(s)!.push(i);
    }
    for (let i = 0; i < n; i++) {
      const [x, y] = [place[2 * i], place[2 * i + 1]];
      let [best, far] = [-1, 4];
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          for (const j of on.get(wrap(Math.floor(y) + dy) * side + wrap(Math.floor(x) + dx)) ?? []) {
            const d = apart(place[2 * j], x) ** 2 + apart(place[2 * j + 1], y) ** 2;
            if (j !== i && d < far) [best, far] = [j, d];
          }
      lists["cell.friend_at"].data[i] = best + 1; // cells lie in memory as they come in the state
      if (best >= 0 && lists["cell.friend_low"]) {
        lists["cell.friend_low"].data[i] = key[best] & 0xffff;
        lists["cell.friend_high"].data[i] = key[best] >>> 16;
      }
    }
  }
  return { ...state, lists };
}
