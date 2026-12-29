// Is the prototype right? (See programs.ts.)
// usage: node test/meet/proof.ts          on this computer's card
//        node test/meet/proof.ts soft     and then the same on the card that is made of software: slow, but it needs no other one
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { compile } from "../../src/compile.ts";
import type { Compiled } from "../../src/compile.ts";
import { device, openHere } from "../../src/here.ts";
import { openSlowly } from "../../src/software.ts";
import { start } from "../../src/start.ts";
import { mark } from "../../src/state.ts";
import type { State } from "../../src/state.ts";
import { first, lawsOf } from "../help.ts";
import { compileMeeting, ready } from "./programs.ts";

if (process.argv[2] === "soft") {
  // It stops if two lanes use the same word in one pass and one of them writes it
  const wanted = JSON.parse(readFileSync(`${process.env.STATES ?? tmpdir()}/proof.json`, "utf8"));
  for (const [what, its] of Object.entries(wanted)) {
    const at = what.indexOf(" "),
      laws = lawsOf(what.slice(0, at)),
      begin = await first(what.slice(0, at), compile(laws, { side: 64 }), 600),
      compiled = compileMeeting(laws, { side: 64 }, { ...JSON.parse(what.slice(at)), does: "share", notes: true }),
      w = await openSlowly({ compiled, state: ready(compiled, begin, true), seed: 7, races: true });
    w.step(20);
    const s = await w.state({ genes: true }),
      { ["cell.friend_at"]: _, ...lists } = s.lists;
    assert.equal(await mark({ ...s, lists }), its, what);
    console.log(`${what}: the same on a card made of software, and no two lanes get in each other's way`);
  }
  process.exit();
}
const d = await device();
/** What the world is like without what the prototype adds to it. */
const same = (state: State) => {
  const lists = Object.fromEntries(Object.entries(state.lists).filter(([name]) => !/^cell\.(friend|met)_/.test(name)));
  return mark({ ...state, lists });
};
async function after(compiled: Compiled, state: State, steps: number, goesOn = false): Promise<State> {
  const w = await openHere({ compiled, state: goesOn ? state : ready(compiled, state, true), seed: 7, on: d });
  await w.go(steps);
  const out = await w.state({ genes: true });
  assert.deepEqual(w.errors, []);
  w.close();
  return out;
}

// --- 1. a world in which all this is worked out, but has no effect, stays what it is
for (const name of ["3286", "3289", "3267", "3290"]) {
  const laws = lawsOf(name),
    plain = compile(laws, { side: 64 }),
    begin = await first(name, plain, 600),
    end = await after(plain, begin, 300),
    wanted = await same(end);
  assert.ok(end.cells > 500, `only ${end.cells} cells are left in ${name}`);
  for (const m of [
    { slots: 1, knows: 4 },
    { slots: 4, knows: 16, apart: true },
    { slots: 1, knows: 4, emptied: true },
    { slots: 2, knows: 4, genes: true, takes: true },
    { friend: true, knows: 4 },
    { friend: true, knows: 4, takes: true },
    { slots: 1, friend: true, knows: 16, takes: true },
  ] as const)
    assert.equal(
      await same(await after(compileMeeting(laws, { side: 64 }, m), begin, 300)),
      wanted,
      `${name} ${JSON.stringify(m)}`,
    );
}
console.log("without effect: the same worlds, bit by bit");

// --- 2. who meets whom
const laws = lawsOf("3286"),
  half = (list: ArrayLike<number>, high: ArrayLike<number>, k: number) => (list[k] | (high[k] << 16)) >>> 0;
for (const slots of [1, 2, 4] as const)
  for (const density of [0.3, 1, 3]) {
    const side = 128,
      compiled = compileMeeting(laws.replace("room = 1.5", "room = 6"), { side }, { slots, notes: true }),
      cells = Math.round(density * side ** 2),
      before = start(compiled, { cells, seed: 3, place: { grass: 0.5 }, cell: { energy: 0.6, shell: 0.1 } }),
      now = await after(compiled, before, 1),
      square = (s: State, k: number) =>
        Math.floor(s.lists["cell.place"].data[2 * k + 1]) * side + Math.floor(s.lists["cell.place"].data[2 * k]),
      where = new Map<number, number>(),
      keys = usualKeys(before),
      many = new Map<number, number>();
    keys.forEach((key, k) => {
      where.set(key, square(before, k));
      many.set(square(before, k), (many.get(square(before, k)) ?? 0) + 1);
    });
    const met = new Map<number, number>();
    for (let k = 0; k < now.cells; k++)
      if (now.lists["cell.age"].data[k] > 0) {
        const who = half(now.lists["cell.met_low"].data, now.lists["cell.met_high"].data, k);
        if (who) met.set(now.lists["cell.key"].data[k], who);
      }
    for (const [a, b] of met) {
      assert.notEqual(a, b);
      assert.equal(where.get(a), where.get(b), "they are on the same square");
      if (met.has(b)) assert.equal(met.get(b), a, "and meet each other");
    }
    if (slots === 1) {
      const pairs = new Map<number, number>();
      for (const [a, b] of met) if (a < b || !met.has(b)) pairs.set(where.get(a)!, (pairs.get(where.get(a)!) ?? 0) + 1);
      for (const [s, n] of many)
        assert.equal(pairs.get(s) ?? 0, n > 1 ? 1 : 0, "one pair on each square with more than one cell");
    }
    const r = density / slots,
      expected = 2 * ((1 - Math.exp(-r)) / r - Math.exp(-r));
    console.log(
      `${density} cells on a square, ${slots} pair${slots > 1 ? "s" : ""}: ${((100 * met.size) / now.cells).toFixed(1)}% meet somebody in a step (by chance it should be ${(100 * expected).toFixed(1)}%)`,
    );
  }
// Two cells can have the same key, and so the same lot. Then nobody can say which of the two it is, and nobody meets anybody on their square
{
  const compiled = compileMeeting(laws, { side: 32 }, { slots: 1, notes: true }),
    before = start(compiled, { cells: 9, seed: 3, place: { grass: 0.5 }, cell: { energy: 0.6, shell: 0.1 } });
  before.lists["cell.key"].data.set([5, 5, 9, 7, 7, 3, 4, 11, 12]);
  before.lists["cell.place"].data.set([1, 1, 1, 7, 7, 9, 9, 9, 20].flatMap((x, k) => [x + 0.1 * k, 3.5]));
  const now = await after(compiled, before, 1),
    met = [...now.lists["cell.key"].data].map((key, k) => [
      key,
      half(now.lists["cell.met_low"].data, now.lists["cell.met_high"].data, k),
    ]),
    of = (key: number) => met.filter(([k]) => k === key).map(([, who]) => who);
  assert.deepEqual([of(5), of(9), of(7), of(12)], [[0, 0], [0], [0, 0], [0]]);
  assert.equal([3, 4, 11].filter((k) => of(k)[0]).length, 2);
  console.log("two with the same key: nobody meets them");
}

// --- 3. it has an effect, and nothing depends on where cells lie in memory: whether they are sorted, or stay where they are and places are used again at once
const STATES = process.env.STATES ?? tmpdir(),
  wanted: Record<string, string> = {};
for (const name of ["3267", "3289"]) {
  const laws = lawsOf(name),
    plain = compile(laws, { side: 64 }),
    begin = await first(name, plain, 600);
  for (const m of [
    { slots: 1, knows: 4 },
    { friend: true, knows: 4 },
    { slots: 2, friend: true, knows: 3 },
  ] as const) {
    const [sorted, still] = [false, true].map((still) =>
        compileMeeting(laws, { side: 64, still }, { ...m, does: "share", notes: true }),
      ),
      STEPS = 400,
      a = await after(sorted, begin, STEPS),
      b = await after(still, begin, STEPS),
      without = (s: State) => {
        const { ["cell.friend_at"]: _, ...lists } = s.lists;
        return mark({ ...s, lists });
      };
    assert.ok(a.cells > 500, `only ${a.cells} cells are left in ${name}`);
    assert.equal(await without(a), await without(b), `${name} ${JSON.stringify(m)}`);
    assert.notEqual(await same(a), await same(await after(plain, begin, STEPS)), "and it has an effect");
    if ("friend" in m) {
      const key = a.lists["cell.key"].data,
        alive = new Set(key),
        low = a.lists["cell.friend_low"].data,
        high = a.lists["cell.friend_high"].data,
        at = a.lists["cell.friend_at"].data;
      let [some, dead] = [0, 0];
      for (let k = 0; k < a.cells; k++)
        if (at[k]) {
          some++;
          if (!alive.has(half(low, high, k))) dead++;
        }
      console.log(
        `${name}: ${a.cells} cells after ${STEPS} steps, ${some} remember somebody, of these ${dead} somebody who has just died`,
      );
    }
    wanted[`${name} ${JSON.stringify(m)}`] = await without(await after(sorted, begin, 20));
  }
}
writeFileSync(`${STATES}/proof.json`, JSON.stringify(wanted));
console.log("sorted or not: the same worlds");
// --- 4. a state can say who remembers whom: by the number that the friend has in the file. A world that is put down in between goes on in the same way
{
  const laws = lawsOf("3267"),
    begin = await first("3267", compile(laws, { side: 64 }), 600);
  for (const still of [false, true]) {
    const compiled = compileMeeting(laws, { side: 64, still }, { slots: 1, friend: true, knows: 4, does: "share", notes: true }),
      whole = await after(compiled, begin, 400),
      part = await after(compiled, begin, 200),
      row = new Map([...part.lists["cell.key"].data].map((key, k) => [key, k + 1])),
      its = part.lists["cell.friend_at"].data;
    let tied = 0;
    for (let k = 0; k < part.cells; k++) {
      if (its[k]) its[k] = row.get(half(part.lists["cell.friend_low"].data, part.lists["cell.friend_high"].data, k)) ?? 0;
      if (its[k]) tied++;
    }
    const later = await after(compiled, part, 200, true),
      without = (s: State) => {
        const { ["cell.friend_at"]: _, ...lists } = s.lists;
        return mark({ ...s, lists });
      };
    assert.equal(await without(later), await without(whole));
    console.log(`put down after 200 steps with ${tied} ties, and gone on: the same world`);
  }
}
/** The keys that cells get if a state doesn't say any. */
function usualKeys(state: State): number[] {
  const data = state.lists["cell.key"]?.data;
  if (data) return [...data];
  throw new Error("This state has no keys.");
}
process.exit();
