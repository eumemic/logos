// States that hold births instead of the genes of all cells: are the genes that come of them the same, to the last bit? How much memory does that take? And is refused what can't be right?
import assert from "node:assert/strict";
import { test } from "node:test";
import { keysOf, plan } from "../src/births.ts";
import type { Births } from "../src/births.ts";
import { compile } from "../src/compile.ts";
import type { Compiled } from "../src/compile.ts";
import { openHere } from "../src/here.ts";
import { check, hasBirths, mark, misfits, read, write } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything, lawsOf } from "./help.ts";
import { world } from "./right.ts";

const kept = (laws: string, side = 32) => compile(laws, { side, still: true }), // (small worlds only do this if one wants it)
  asFile = (state: State) => read(write(state)),
  /** The genes of all cells, as this card works them out. */
  genesOf = async (compiled: Compiled, state: State) => {
    const w = await openHere({ compiled, state, seed: 1 }),
      whole = await w.state({ genes: true });
    assert.deepEqual(w.errors, []);
    w.close();
    return mark(whole);
  };

for (const name of ["genes", "genesnet", "trade2", "soupnet", "large"])
  test(`${name}: births say enough about all genes, also if somebody changes laws and seed on the way`, async () => {
    const laws = lawsOf(name),
      compiled = [laws, laws.replace(/mutation = .*/, "mutation = 30% by 0.5")].map((l) => kept(l)),
      seeds = [1, 9],
      states: State[] = [anything(compiled[0], 100)];
    for (const k of [0, 1]) {
      const w = await openHere({ compiled: compiled[k], state: states[k], seed: seeds[k] });
      await w.go(k ? 40 : 8); // (after a while these small worlds are full, and nobody is born any more)
      states.push(asFile(await w.state()));
      assert.ok(hasBirths(states[k + 1]));
      assert.equal(await genesOf(compiled[k], states[k + 1]), await mark(await w.state({ genes: true })));
      w.close();
    }
    if (name !== "soupnet") assert.equal(states[2].past!.length, 2); // (there nobody is born any more under the second laws)
  });
test("the same state is the same file, whether one has saved on the way or not", async () => {
  const compiled = kept(lawsOf("genesnet")),
    files: Uint8Array[] = [];
  for (const stops of [[40], [17, 23]]) {
    let state = anything(compiled, 200);
    for (const steps of stops) {
      const w = await openHere({ compiled, state, seed: 1 });
      await w.go(steps);
      state = asFile(await w.state());
      w.close();
    }
    files.push(write(state));
  }
  assert.deepEqual(files[0], files[1]);
});
test("a world goes on while its state is read, and the state is that of the moment at which somebody has asked", async () => {
  const compiled = kept(lawsOf("genesnet")),
    state = anything(compiled, 200),
    [a, b] = await Promise.all([1, 2].map(() => openHere({ compiled, state, seed: 1 })));
  a.step(30);
  b.step(30);
  const asked = a.state();
  a.step(30);
  assert.deepEqual(write(await asked), write(await b.state()));
});
/** A family tree by chance: births, step by step, of cells that die now and then. */
function tree(luck: () => number, first: number, steps: number): Births {
  const mother: number[] = [],
    step: number[] = [];
  let living = Array.from({ length: first }, (_, i) => i);
  for (let t = 0; t < steps; t++) {
    living = living.filter(() => luck() < 0.93 || living.length < 3);
    for (const m of [...living])
      if (luck() < 0.08) {
        living.push(first + mother.push(m) - 1);
        step.push(t);
      }
  }
  return {
    first: living
      .map((_, i) => i + 1)
      .concat(Array(first).fill(7))
      .slice(0, first),
    mother,
    step,
    who: living,
    past: [{ logos: 1, laws: "", seed: 3, births: mother.length }],
  };
}
test("births can be worked out with one more place than there are living cells", () => {
  let seed = 1;
  const luck = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 60; k++) {
    const births = needed(tree(luck, 1 + Math.floor(60 * luck()), 100)),
      room = Math.max(births.who.length + 1, births.first.length + 1),
      { rounds, places } = plan(births, room),
      keys = keysOf(births),
      lies: (number | null)[] = Array(room).fill(null); // whose genes there are at each place, by the key
    births.first.forEach((_, f) => (lies[f] = f));
    let many = 0;
    for (const { births: some } of rounds) {
      const before = [...lies];
      for (let b = 0; b < some.length; b += 4) {
        const [from, to, key, step] = some.subarray(b, b + 4),
          m = before[from]!;
        assert.equal(keys[m], key);
        const child = births.mother.findIndex((x, i) => x === m && births.step[i] === step);
        assert.ok(child >= 0);
        lies[to - 1] = births.first.length + child;
        many++;
      }
    }
    assert.equal(many, births.mother.length);
    births.who.forEach((n, i) => assert.equal(lies[places[i]], n));
  }
});
/** Only those births that lead to living cells, as they stand in a state. */
function needed({
  first,
  mother,
  step,
  who,
  past,
}: Births): { [k in "first" | "mother" | "step" | "who"]: number[] } & Pick<Births, "past"> {
  const F = first.length,
    need = new Set<number>();
  for (let n of Array.from(who)) for (; n >= 0 && !need.has(n); n = n < F ? -1 : mother[n - F]) need.add(n);
  const all = [...need].sort((a, b) => a - b),
    now = new Map(all.map((n, k) => [n, k])),
    born = all.filter((n) => n >= F);
  return {
    first: all.filter((n) => n < F).map((n) => first[n]),
    mother: born.map((n) => now.get(mother[n - F])!),
    step: born.map((n) => step[n - F]),
    who: Array.from(who, (n) => now.get(n)!),
    past: past.map((p) => ({ ...p, births: born.length })),
  };
}
test("a state with births opens with no more memory than its cells need", async () => {
  const laws = lawsOf("large"),
    usual = kept(laws),
    w = await openHere({ compiled: usual, state: anything(usual, 300), seed: 1 });
  await w.go(200);
  const state = asFile(await w.state()),
    genes = await mark(await w.state({ genes: true }));
  w.close();
  let small = usual;
  for (let memory = usual.about.memory; small.about.fits >= state.cells + 64; memory -= 20_000)
    small = compile(laws, { side: 32, memory });
  assert.ok(
    small.about.fits < usual.about.fits && small.about.cells <= state.cells + 128,
    `${small.about.cells} places for ${state.cells} cells`,
  );
  assert.equal(await genesOf(small, state), genes);
});
test("if laws set genes: births only say enough if these come from genes and chance", async () => {
  for (const [divides, births] of [
    ["    child.teeth = -teeth + 0.1 * random()\n    child.taste = taste.next\n    child.door = without(door, 1)", true],
    ["    child.teeth = energy", false],
    ["    child.teeth = fear", false],
    ["    child.teeth = grass", false],
  ] as const) {
    const compiled = kept(world({ divides, step: "    fear = energy" }));
    assert.equal(compiled.about.births, births, divides);
    const w = await openHere({ compiled, state: anything(compiled, 200), seed: 1 });
    await w.go(40);
    const state = asFile(await w.state());
    assert.equal(hasBirths(state), births);
    assert.equal(await genesOf(compiled, state), await mark(await w.state({ genes: true })));
    w.close();
  }
});
test("if there were more births than the card could note down, the state holds all genes", async () => {
  const compiled = kept(lawsOf("genes")),
    { about } = compiled,
    w = await openHere({
      compiled: { ...compiled, about: { ...about, still: { ...about.still!, logs: 5 } } },
      state: anything(compiled, 200),
      seed: 1,
    });
  await w.go(40);
  assert.ok(!hasBirths(check(compiled, await w.state())));
  w.close();
});
test("births that can't be right are refused", async () => {
  const laws = lawsOf("genesnet"),
    compiled = kept(laws),
    w = await openHere({ compiled, state: anything(compiled, 60), seed: 1 });
  await w.go(40);
  const right = asFile(await w.state()),
    said = (change: (s: State) => void, other = compiled) => {
      const state = structuredClone(right);
      change(state);
      return misfits(other, state).join("\n");
    },
    list = (s: State, name: string) => s.lists[name].data;
  assert.equal(
    said(() => {}),
    "",
  );
  assert.match(
    said((s) => (list(s, "birth.mother")[3] = 1e6)),
    /has a mother who wasn't born yet/,
  );
  assert.match(
    said((s) => (list(s, "cell.birth")[1] = list(s, "cell.birth")[0])),
    /another cell is that already/,
  );
  assert.match(
    said((s) => (list(s, "birth.step")[2] += 1)),
    /The births don't lead to these cells/,
  );
  assert.match(
    said((s) => (list(s, "first.key")[0] += 1)),
    /The births don't lead to these cells/,
  );
  assert.match(
    said((s) => (s.past![0].seed = 5)),
    /The births don't lead to these cells/,
  );
  assert.match(
    said((s) => (s.past![0].births -= 1)),
    /and `past` speaks of/,
  );
  assert.match(
    said((s) => (s.past![0].logos = 99)),
    /are for version 99 of Logos/,
  );
  assert.match(
    said((s) => (s.past![0].laws = "place\n  has")),
    /The laws under which births have happened are wrong/,
  );
  assert.match(
    said((s) => delete s.lists["first.usual"]),
    /`first.usual` is missing: F16, first/,
  );
  assert.match(
    said((s) => (list(s, "first.legs")[0] = 77)),
    /`first.legs` has to lie within 0 to 5/,
  );
  // Other laws are fine as long as cells inherit the same, within the same bounds or wider ones. In which order that stands in the laws makes no difference
  const with_ = (a: string, b: string) => kept(laws.replace(a, b));
  assert.equal(
    said(() => {}, with_("legs whole within 0 to 5", "legs whole within 0 to 9")),
    "",
  );
  assert.equal(
    said(
      () => {},
      with_(
        "  inherits often changes 30%\n  inherits never changes 0% by 0.5\n",
        "  inherits never changes 0% by 0.5\n  inherits often changes 30%\n",
      ),
    ),
    "",
  );
  assert.match(
    said(() => {}, with_("legs whole within 0 to 5", "legs whole within 0 to 4")),
    /has to lie within 0 to 4/,
  );
  assert.match(
    said(() => {}, with_("row[4]", "row[5]")),
    /`first.row` should be F16, \d+ x 5/,
  );
});
test("genes keep their places if somebody only puts the laws in another order", async () => {
  const laws = lawsOf("genesnet"),
    lines = laws.split("\n"),
    from = lines.findIndex((l) => l.startsWith("  inherits")),
    to = lines.findLastIndex((l) => l.startsWith("  inherits")) + 1,
    turned = [...lines.slice(0, from), ...lines.slice(from, to).reverse(), ...lines.slice(to)].join("\n"),
    w = await openHere({ compiled: kept(laws), state: anything(kept(laws), 200), seed: 1 });
  await w.go(40);
  const state = asFile(await w.state());
  assert.equal(await genesOf(kept(turned), state), await mark(await w.state({ genes: true })));
  w.close();
});
