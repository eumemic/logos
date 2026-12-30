// Laws, recipes and states can come from strangers. Whatever stands in them: whoever compiles, reads or draws them gets an answer soon, needs little memory for it, and is told what is wrong as with any other mistake (Mistakes or Misfits), never by something that breaks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GENERATIONS, keysOf } from "../src/births.ts";
import { compile } from "../src/compile.ts";
import type { Compiled } from "../src/compile.ts";
import { TooMuch } from "../src/graph.ts";
import { Mistakes } from "../src/laws.ts";
import { picture } from "../src/picture.ts";
import { openSlowly } from "../src/software.ts";
import { start } from "../src/start.ts";
import type { Recipe } from "../src/start.ts";
import { check, isPlain, Misfits, plain, read, write } from "../src/state.ts";
import type { List, State } from "../src/state.ts";
import { VERSION } from "../src/version.ts";
import { world } from "./right.ts";
import { busy } from "./help.ts";

const lines = (many: number, line: (k: number) => string): string => Array.from({ length: many }, (_, k) => line(k)).join("\n");
/** Formulas of which each uses the one before twice, for other numbers. */
const doubles = (many: number, first: string, name = "h"): string =>
  `  ${name}0(k) = ${first}\n${lines(many, (k) => `  ${name}${k + 1}(k) = ${name}${k}(k) + ${name}${k}(k + ${2 ** k})`)}`;
/** What somebody is told: the first mistake, "" if there is none. Anything else than Mistakes and Misfits is an error. */
const told = (f: () => unknown): string => {
  try {
    f();
    return "";
  } catch (e) {
    if (e instanceof Mistakes) {
      for (const { cause } of e.list) assert.equal(cause, undefined, `the compiler has a fault: ${(cause as Error)?.stack}`);
      return e.list[0].message;
    }
    if (e instanceof Misfits) return e.list[0];
    throw e;
  }
};
/** This may take so many milliseconds at most, of a processor. */
const soon = <T>(most: number, f: () => T): T => {
  const from = busy(),
    out = f(),
    took = busy() - from;
  assert.ok(took < most, `${Math.round(took)} ms`);
  return out;
};
const tried = (laws: string, side = 64) => told(() => compile(laws, { side }));

// ---------- laws

const TOO_MUCH = /^Too much has to be worked out/;
test("formulas that double fill nobody's memory", () => {
  const laws = (n: number) => world({ cell: doubles(n, "sin(teeth * k)"), step: `    fear = h${n}(1)` });
  assert.equal(tried(laws(9)), "");
  for (const n of [14, 20, 60])
    assert.match(
      soon(3000, () => tried(laws(n))),
      TOO_MUCH,
    );
});
/** Something that takes a card long to work out for a single cell or square: so many sums over 197 squares of 128 numbers. */
const sums = (many: number): string =>
  Array.from({ length: many }, (_, k) => `sum(sum(mud(there) * ${k + 1}.5, there within 8))`).join(" + ");
test("nobody keeps a card busy for seconds with one step: all passes count, with everything that they call, for as many cells as there can be", () => {
  const cell = (many: number) => world({ place: "  has mud[128]", step: `    fear = ${sums(many)}` }),
    place = (many: number) => world({ place: `  has mud[128]\n  -> food[0] at 0.01 * (1 - food[0]) * tanh(${sums(many)})` }),
    // Cells that know of others what these know of others: a pass for each
    passes = (many: number) =>
      world({
        place: "  has mud[128]",
        cell: `  m0 = ${sums(3)}\n${lines(many, (k) => `  m${k + 1} = sum(other.m${k}) * 0.001`)}`,
        step: `    fear = m${many}`,
      }),
    // The same sum, but behind a function that is called: words in a soup are looked up one by one
    called = (many: number) =>
      world({
        step: `    fear = ${Array.from({ length: many }, (_, k) => `sum(sum(soup(there)[(0..127) + ${k + 1}]), there within 8)`).join(" + ")}`,
      });
  for (const laws of [cell, place, passes, called]) {
    assert.equal(
      soon(3000, () => tried(laws(1), 256)),
      "",
      String(laws),
    );
    assert.match(
      soon(3000, () => tried(laws(60), 512)),
      TOO_MUCH,
      String(laws),
    );
  }
  // On little ground there is time for more
  assert.equal(tried(cell(30), 32), "");
  assert.match(tried(cell(30), 1024), TOO_MUCH);
});
test("the same goes for what one sees", () => {
  const show = (much: string) => world({ place: "  has mud[128]", show: `show\n  cells by ${much}\n  places by ${much}` });
  assert.equal(tried(show("sum(grass(there), there within 8)")), "");
  assert.match(
    soon(3000, () => tried(show(sums(90)))),
    TOO_MUCH,
  );
});
test("what comes from outside may depend on six things, but nobody tries out for minutes where it ends", () => {
  const things = [..."abcdef"],
    wave = (long: number) => Array.from({ length: long }).reduce<string>((s, _, k) => `sin(${s} * ${things[k % 6]})`, "a"),
    limited = things.map((x) => `max(${x} * (1 - ${x}), 0)`).join(" * "),
    laws = (long: number, arrows = 1) =>
      world({
        place: `  has a, b, c, d, e, f\n  m = ${limited}\n${lines(arrows, (k) => `  -> ${things[k % 6]} at 0.1 * m * (${k + 2} + ${wave(long)})`)}`,
      });
  assert.equal(
    soon(2000, () => tried(laws(3))),
    "",
  );
  assert.match(
    soon(2000, () => tried(laws(60))),
    /^How much of `a` comes from outside depends on too much at once/,
  );
  // Many arrows of which each could be tried out by itself
  assert.match(
    soon(3000, () => tried(laws(3, 200))),
    TOO_MUCH,
  );
});
test("small laws don't make large programs, and nothing is worked out again and again before the world begins", () => {
  // Each amount at places has a law of its own, and all of them are long
  const lights = (many: number) =>
      `place\n  has grass\n${lines(many, (k) => `  has a${k} fades 1%`)}\n${doubles(10, "sin(x * k + time)")}\n  if x < 9999\n    q = 0.001 * sigmoid(h10(1))\n${lines(many, (k) => `    -> a${k} at q`)}\n  -> grass at 0.01 * (1 - grass)\ncell\n  has energy\n  each step\n    grass -> energy at 0.1 * grass\n  divides when energy > 1\n  dies when energy = 0\n`,
    // What a unit is worth is known before, but has to be worked out for each arrow
    shares = (many: number) =>
      world({
        place: "  has mud[128]",
        cell: `  has load[128]\n${doubles(11, "sin((0..127) * k)")}`,
        step: `    q = 0.001 * sigmoid(h11(1))\n${lines(many, (k) => `    mud -> q load at 0.0001${k} * mud`)}`,
      });
  for (const laws of [lights, shares]) {
    assert.equal(
      soon(3000, () => tried(laws(1))),
      "",
      String(laws),
    );
    assert.match(
      soon(3000, () => tried(laws(400))),
      TOO_MUCH,
      String(laws),
    );
  }
  // A server that takes laws from everybody can allow less
  assert.match(
    told(() => compile(lights(5), { side: 64, effort: 1e6 })),
    TOO_MUCH,
  );
});
test("what will lie at places is only looked at for a while, however much there is to work out", () => {
  const compiled = compile(
    `place\n  has a[8]\n${doubles(9, "sin(a * k + time)")}\n  -> a at min(max(h9(1), 0), 1)\n  a -> nothing at 0.5 * a\ncell\n  has energy\n  each step\n    a[0] -> energy at 0.1\n  divides when energy > 1\n  dies when energy = 0\n`,
    { side: 512 },
  );
  soon(6000, () => compiled.facts());
});
test("names that every object of JavaScript has are names like all others", () => {
  const NAMES = ["constructor", "toString", "hasOwnProperty", "__proto__", "valueOf"],
    AT: ((n: string) => string)[] = [
      (n) => world({ step: `    a = ${n}` }),
      (n) => world({ step: `    a = ${n}(energy)` }),
      (n) => world({ step: `    a = energy.${n}` }),
      (n) => world({ step: `    a = sum(other.${n})` }),
      (n) => world({ divides: `    child.${n} = 1` }),
      (n) => world({ place: `  has mud ${n} 5%` }),
      (n) => world({ cell: `  inherits claws ${n}` }),
      (n) => world({ show: `show\n  ${n} by energy` }),
      (n) => world({ top: `world\n  ${n} = 1` }),
      (n) => `${world({})}\n${n}\n  has x\n`,
    ];
  for (const n of NAMES) {
    for (const laws of AT) assert.notEqual(tried(laws(n)), "", laws(n));
    assert.match(
      told(() => compile(world({}), { side: 64, knobs: JSON.parse(`{"${n}": 1}`) })),
      /have no knobs, so/,
    );
    // Whoever declares them can use them
    const own = [
      world({ place: `  has ${n}[3]`, step: `    ${n}[1] -> energy at 0.1` }),
      world({ cell: `  inherits ${n}`, step: `    fear = ${n}` }),
      world({ cell: `  remembers ${n}`, step: `    ${n} = energy` }),
      world({ cell: `  ${n}(x) = energy * x`, step: `    fear = ${n}(2)` }),
      world({ step: `    ${n}: grass -> energy at 0.1\n    fear = ${n}` }),
      world({ top: `knob ${n} from 0 to 2`, step: `    fear = ${n}` }),
    ];
    for (const laws of own) assert.equal(tried(laws), "", laws);
    // A knob of this name stands where a state says
    const compiled = compile(own.at(-1)!, { side: 32, knobs: JSON.parse(`{"${n}": 1.5}`) }),
      state = start(compiled, { cells: 1, cell: { energy: 1 }, knobs: JSON.parse(`{"${n}": 1.5}`) });
    assert.deepEqual(Object.entries(read(write(state)).knobs), [[n, 1.5]]);
    assert.equal(
      told(() => check(compiled, read(write(state)))),
      "",
    );
  }
});
test("signs that nobody sees are refused: they could make a window do something, or let a line look different", () => {
  for (const sign of ["\u001b[2J", "\u0007", "\u0000", "\u009b", "\u202e", "\u2066", "\u2028", "\r"])
    assert.match(tried(world({ step: `    fear = 1 # ${sign} nothing` })), /^Here stands a sign that nobody sees \(U\+/);
  assert.equal(tried(world({ step: "    fear = 1 # Größe, 大きさ, 🌍" }).replaceAll("\n", "\r\n")), "");
});
test("thousands of knobs that there aren't take no time, and are not all told", () => {
  const knobs = Object.fromEntries(Array.from({ length: 20_000 }, (_, k) => [`unknown${k}`, 1])),
    A = world({ top: "knob a from 0 to 2", step: "    fear = a" });
  for (const laws of [world({}), A])
    soon(3000, () => {
      try {
        compile(laws, { side: 64, knobs });
        assert.fail();
      } catch (e) {
        assert.ok(e instanceof Misfits && e.list.length < 100 && e.message.length < 20_000);
      }
    });
  assert.match(
    told(() => compile(A, { side: 64, knobs: { a: " ".repeat(100_000) + "x" } })),
    /should stand at a number/,
  );
});

// ---------- recipes and states

const LAWS = world({}),
  compiled = compile(LAWS, { side: 32 }),
  word = (k: number): string => {
    let x = k * 7919 + 5;
    return Array.from({ length: 50 }, () => String.fromCharCode(97 + ((x = (x * 48271 + 11) % 2147483647) % 26))).join("");
  };
test("many names that there aren't, in a recipe and in a state, against many that there are: nobody compares them all", () => {
  const many = compile(world({ cell: `  has ${Array.from({ length: 500 }, (_, k) => word(k)).join(", ")}` }), { side: 32 }),
    odd = Array.from({ length: 1500 }, (_, k) => word(k + 5000));
  const recipe = { side: 32, cells: 1, cell: Object.fromEntries(odd.map((n) => [n, 1])) } as unknown as Recipe;
  assert.match(
    soon(3000, () => told(() => start(many, recipe))),
    /isn't in the laws|There is no/,
  );
  const empty: List = { kind: "F32", shape: [0], data: new Float32Array(0) },
    state = start(compiled, { side: 32, cells: 0 });
  for (const n of odd) state.lists[`cell.${n}`] = empty;
  const file = write(state);
  assert.match(
    soon(4000, () => told(() => check(many, read(file)))),
    /isn't in the laws|is missing/,
  );
});
test("whatever stands in the head of a file, it is read or refused", () => {
  const good = `"place.grass":{"dtype":"F32","shape":[32,32],"data_offsets":[0,4096]}`,
    entry = (dtype: string, shape = "[0]", ends = "[4096,4096]") => `{"dtype":${dtype},"shape":${shape},"data_offsets":${ends}}`,
    heads = [
      ...[
        "null",
        "5",
        `"x"`,
        `[1]`,
        `{"logos":{"toString":1}}`,
        `{"logos":["1"]}`,
        `{"time":{}}`,
        `{"time":{"valueOf":1}}`,
        `{"past":null}`,
        ...["null", "5", "{}", `"{"`, `"[1]"`, `"null"`, `"{\\"a\\":\\"1\\"}"`, `"{\\"a\\":null}"`, `"{\\"a\\":1e999}"`].map(
          (v) => `{"knobs":${v}}`,
        ),
      ].map((v) => `{"__metadata__":${v},${good}}`),
      ...[`{"toString":1}`, `"constructor"`, `"__proto__"`, "null", `["F32"]`, "7"].map((v) => `{"x":${entry(v)},${good}}`),
      ...["null", "3", `"F32"`, "[]", "{}"].map((v) => `{"x":${v},${good}}`),
      ...["__proto__", "constructor", "toString"].map((n) => `{"${n}":${entry(`"F32"`)},${good}}`),
      ...[`[]`, `[9007199254740991,0]`, `[${Array(50_000).fill(1)}]`, `[-1]`, `[1e400]`].map(
        (v) => `{"x":${entry(`"F32"`, v)},${good}}`,
      ),
      ...[`[4096,0]`, `[0,4e9]`, `[0,4096]`, `[4096]`, `null`].map((v) => `{"x":${entry(`"F32"`, "[0]", v)},${good}}`),
      `{"x":${"[".repeat(200_000)}${"]".repeat(200_000)}}`,
      "[".repeat(200_000),
      `"x"`,
      "",
    ];
  soon(5000, () => {
    for (const head of heads) {
      const text = new TextEncoder().encode(head),
        file = new Uint8Array(8 + text.length + 4096);
      new DataView(file.buffer).setUint32(0, text.length, true);
      file.set(text, 8);
      for (const f of [() => check(compiled, read(file, { lazy: true })), () => plain(file), () => isPlain(file)])
        assert.equal(typeof told(f), "string", head.slice(0, 200));
    }
  });
});
/** One cell whose mothers are so many generations. */
function chain(long: number): State {
  const past = [{ logos: VERSION, laws: LAWS, side: 32, seed: 1, births: long }],
    whole = (data: Uint32Array): List => ({ kind: "U32", shape: [data.length], data: Uint32Array.from(data) }),
    first = Uint32Array.of(7),
    mother = Uint32Array.from({ length: long }, (_, b) => b),
    keys = keysOf({ first, mother, step: mother, who: new Uint32Array(0), past }),
    { lists } = start(compiled, { side: 32, cells: 1, cell: { energy: 0.5 } }),
    needed = compiled.form.filter((f) => "gene" in f.lies || f.usual === undefined);
  return {
    ...{ side: 32, cells: 1, time: long, seed: 1, knobs: {}, past },
    lists: {
      ...Object.fromEntries(needed.map((f) => ["gene" in f.lies ? f.name.replace("cell.", "first.") : f.name, lists[f.name]])),
      "cell.key": whole(Uint32Array.of(keys[long])),
      "cell.birth": whole(Uint32Array.of(long)),
      "first.key": whole(first),
      "first.kin": { kind: "F16", shape: [1], data: Float32Array.of(0.5) },
      "birth.mother": whole(mother),
      "birth.step": whole(mother),
    },
  };
}
test("genes that follow from very many generations are refused, before anybody works them out", () => {
  const drawn = (long: number) => told(() => picture(compiled, chain(long), { width: 64, height: 64 }));
  assert.equal(
    soon(8000, () => drawn(GENERATIONS)),
    "",
  );
  assert.match(
    soon(3000, () => drawn(GENERATIONS + 1)),
    /generations, and 50,000 are the most/,
  );
});
/** Cells of which each is a daughter of the first one, born under laws of its own. `cells`: how many of them live. */
function daughters(laws: string, before: (k: number) => string, cells: number, pasts: number, side = 32): State {
  const c = compile(laws, { side }),
    each = cells / pasts,
    past = Array.from({ length: pasts }, (_, k) => ({ logos: VERSION, laws: before(k), side, seed: 1, births: each })),
    whole = (data: Uint32Array): List => ({ kind: "U32", shape: [data.length], data: Uint32Array.from(data) }),
    first = Uint32Array.of(7),
    mother = new Uint32Array(cells),
    step = Uint32Array.from({ length: cells }, (_, b) => b),
    keys = keysOf({ first, mother, step, who: new Uint32Array(0), past }),
    lists: Record<string, List> = {};
  for (const f of c.form) {
    const gene = "gene" in f.lies;
    if (!gene && f.usual !== undefined) continue;
    const shape = f.shape.map((n) => (n === "side" ? side : n === "cells" ? (gene ? 1 : cells) : (n as number))),
      data = new Float32Array(shape.reduce((a, b) => a * b, 1)).fill(0.5);
    lists[gene ? f.name.replace("cell.", "first.") : f.name] = {
      kind: f.kind,
      shape,
      data: f.kind === "U16" ? new Uint16Array(data) : data,
    };
  }
  return {
    ...{ side, cells, time: cells, seed: 1, knobs: {}, past },
    lists: {
      ...lists,
      "first.key": whole(first),
      "first.kin": { kind: "F16", shape: [1], data: Float32Array.of(0.5) },
      "birth.mother": whole(mother),
      "birth.step": whole(step),
      "cell.birth": whole(Uint32Array.from({ length: cells }, (_, k) => k + 1)),
      "cell.key": whole(keys.slice(1)),
    },
  };
}
test("the laws under which births have happened are read, too, but all of them together may take no longer than those of one world", () => {
  const laws = world({ step: "    speed = (teeth, 0)" }),
    before = (long: number) => (k: number) =>
      world({ cell: doubles(long, `sin(teeth * k + ${k})`), step: `    speed = (h${long}(1), 0)` }),
    now = compile(laws, { side: 32 });
  assert.equal(
    soon(3000, () => told(() => check(now, daughters(laws, before(3), 32, 32)))),
    "",
  );
  assert.match(
    soon(4000, () => told(() => check(now, daughters(laws, before(11), 32, 32)))),
    /^Its births have happened under 32 laws, and all together take too long to read\. Let the state hold all genes instead/,
  );
});
test("whoever draws what strangers send can say how much that may take, and hears of it before it is too late", () => {
  const draw = (laws: string, state: (c: Compiled) => State, side: number) => {
    const c = compile(laws, { side }),
      its = state(c),
      before = process.memoryUsage().arrayBuffers;
    let said = "drawn";
    soon(1500, () => {
      try {
        picture(c, its, { width: 1200, height: 900, effort: 40e6, memory: 40e6 });
      } catch (e) {
        if (!(e instanceof TooMuch)) throw e;
        said = e.message;
      }
    });
    assert.ok(process.memoryUsage().arrayBuffers - before < 150e6);
    return said;
  };
  const many = (cells: number) => (c: Compiled) => start(c, { side: c.side, cells, cell: { energy: 0.5 } }),
    // Colours that depend on a gene out of a large table, which has to be worked out for each cell
    table = world({ top: "world\n  room = 42", cell: "  inherits claws[32][128]", show: "show\n  cells by claws[0][0]" }),
    // Lists that somebody has left out, and that have to be made for the picture
    names = Array.from({ length: 100 }, (_, k) => `f${k}`),
    ties = world({
      top: "world\n  room = 42",
      cell: `${names.map((x) => `  remembers ${x} cell`).join("\n")}\n  s = ${names.map((x) => `(if ${x} then 1 else 0)`).join(" + ")}`,
      step: names.map((x) => `    ${x} = met`).join("\n"),
      show: "show\n  cells by s",
    }),
    without = (cells: number) => (c: Compiled) => {
      const state = many(cells)(c);
      for (const x of names) delete state.lists[`cell.${x}`];
      return state;
    },
    // Colours of places that take long to work out, on much ground
    ground = (long: number) =>
      world({ show: `show\n  places by h${long}(1)`, cell: "" }).replace(
        "  -> grass at",
        `${doubles(long, "sin(grass * k)")}\n  -> grass at`,
      );
  assert.equal(
    draw(table, () => daughters(table, () => table, 100, 1, 64), 64),
    "drawn",
  );
  assert.match(
    draw(table, () => daughters(table, () => table, 20_000, 1, 64), 64),
    /too much memory|too long/,
  );
  assert.equal(draw(ties, without(2000), 128), "drawn");
  assert.match(draw(ties, without(200_000), 128), /too much memory/);
  assert.equal(draw(ground(3), many(10), 512), "drawn");
  assert.match(draw(ground(9), many(10), 1024), /too long/);
  // Nobody lives there, and nobody was ever born: also then there is an end
  const nobody = ground(9)
      .replace("  inherits teeth\n", "  inherits teeth\n  inherits claws[2][128]\n")
      .replace("places by", "cells by claws[0][0]\n  places by"),
    empty = (): State => {
      const none = daughters(nobody, () => nobody, 0, 1, 1024),
        no = (l: List): List => ({ ...l, shape: [0, ...l.shape.slice(1)], data: l.data.slice(0, 0) });
      for (const [name, l] of Object.entries(none.lists)) if (name.startsWith("first.")) none.lists[name] = no(l);
      return none;
    };
  assert.match(draw(nobody, empty, 1024), /too long/);
  // What lies in a soup is compared with every word that somebody asks for
  const soup = world({ show: "show\n  places by besides(soup, (0..127) + 1)" });
  assert.match(draw(soup, many(10), 1024), /too long/);
});
test("a state whose lists begin where no number may is read as well, and copied only once", () => {
  const state = start(compiled, { side: 32, cells: 20, cell: { energy: 0.5 } }),
    file = write(state),
    long = new DataView(file.buffer).getUint32(0, true),
    odd = new Uint8Array(file.length + 1); // everything behind the head lies one byte farther
  odd.set(file.subarray(0, 8 + long));
  new DataView(odd.buffer).setUint32(0, long + 1, true);
  odd[8 + long] = 32;
  odd.set(file.subarray(8 + long), 9 + long);
  const its = read(odd, { lazy: true });
  check(compiled, its);
  assert.equal(its.lists["cell.energy"].data.buffer, its.lists["cell.energy"].data.buffer);
  assert.deepEqual(write(its), file);
});
test("cells that inherit very much cost a card something, too, when they divide", () => {
  const genes = (many: number) => world({ cell: lines(many, (k) => `  inherits a${k}`), divides: "", step: "" });
  assert.equal(tried(genes(200), 512), "");
  assert.match(tried(genes(3000), 1024), TOO_MUCH);
});
test("a picture of very many large discs, all at one place, is drawn soon", () => {
  const full = compile(world({ top: "world\n  room = 60" }), { side: 32 }),
    state = start(full, { side: 32, cells: 60_000, cell: { energy: 0.5 }, place: {} });
  (state.lists["cell.place"].data as Float32Array).fill(16);
  soon(8000, () => picture(full, state, { width: 1200, height: 900, x: 0.5, y: 0.5, zoom: 8 }));
});
test("cells that pour very much into a soup keep nobody busy", async () => {
  // Of words that want the same place only the largest gets it; the other one goes a way on which there can be very much of it at once
  const pours = Array.from({ length: 24 }, (_, k) => `    energy -> soup[${k + 1}] at 6e4`).join("\n"),
    soup = compile(world({ step: pours }), { side: 32 }),
    a = await openSlowly({ compiled: soup, state: start(soup, { side: 32, cells: 200, cell: { energy: 1e9 } }) }),
    from = busy();
  a.step(4);
  await a.state();
  assert.ok(busy() - from < 3000, `${busy() - from} ms`);
});
