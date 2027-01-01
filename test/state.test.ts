// States: written and read again they are the same, and what doesn't fit is refused, loudly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { check, half, isPlain, mark, Misfits, misfits, plain, read, wide, write } from "../src/state.ts";
import type { List, State } from "../src/state.ts";
import { openHere } from "../src/here.ts";
import { bare } from "../src/parse.ts";
import { anything, lawsOf, busy } from "./help.ts";

const LAWS = `knob bright from 0.001 to 0.1  # how fast grass grows
knob cools from 1% to 100%  # how much
place
  has grass
  has ore[3] kept
  has soup[word] holds 7
  -> grass at bright
  grass -> nothing at 0.01 * cools * grass
cell
  has energy
  has load[2]
  inherits teeth within -2 to 2
  inherits coat angle
  inherits legs whole within 0 to 6
  inherits door word
  remembers fear
  remembers awake flag
  remembers guest word
  remembers home direction
  each step
    grass -> energy at 0.1 * grass
    think with 3 units about grass, energy says turn, push[2]
    speed = push[0] * direction(turn) + 0.1 * jitter()
    fear = teeth + coat + legs + ones(door) + ones(guest) + sum(load) + length(home) + soup[door] + sum(ore)
    awake = energy > 1
  divides when energy > 1
  dies when energy = 0
`;
const KNOBS = { bright: 0.02, cools: 0.3 },
  compiled = compile(LAWS, { side: 32, knobs: KNOBS }),
  some = () => anything(compiled, 50);

test("numbers of 16 bits: there and back, all of them", () => {
  for (let h = 0; h < 65536; h++) if (!Number.isNaN(wide(h))) assert.equal(half(wide(h)), h);
  assert.ok(Number.isNaN(wide(half(NaN))));
  assert.equal(half(65519), half(65504));
  assert.equal(wide(half(65520)), Infinity);
  assert.equal(wide(half(1 + 2 ** -11)), 1); // of two that are equally near, the even one
  assert.equal(wide(half(1 + 3 * 2 ** -11)), 1 + 2 ** -9);
});
test("a file is the same after reading and writing", () => {
  const file = write(some());
  assert.deepEqual(write(read(file)), file);
  assert.deepEqual(read(file.buffer), read(file));
  assert.deepEqual(read(Buffer.concat([Buffer.from("abc"), file]).subarray(3)), read(file)); // as Node reads files
});
test("a file begins as the format safetensors wants it, and each list where its numbers may begin", () => {
  const file = write(some()),
    long = new DataView(file.buffer).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(file.subarray(8, 8 + long)));
  assert.equal(long % 8, 0);
  let at = 0;
  for (const [name, l] of Object.entries(head) as [string, any][]) {
    if (name === "__metadata__") continue;
    const bytes = ({ F32: 4, U32: 4, F16: 2, U16: 2, I16: 2, BOOL: 1 } as Record<string, number>)[l.dtype];
    assert.equal(l.data_offsets[0], at, name);
    assert.equal(at % bytes, 0, name);
    at = l.data_offsets[1];
  }
  assert.equal(8 + long + at, file.length);
  assert.deepEqual(head.__metadata__, { logos: "2", time: "0", seed: "1", knobs: '{"bright":0.02,"cools":0.3}' });
});
test("a world goes on from a state as if nothing had happened", async () => {
  const a = await openSlowly({ compiled, state: some(), seed: 4 });
  a.step(21); // cells have been sorted since then
  const file = write(await a.state()),
    b = await openSlowly({ compiled, state: read(file) });
  assert.deepEqual([b.time, b.seed], [21, 4]);
  assert.deepEqual(write(await b.state()), file);
  a.step(20);
  b.step(20);
  assert.equal(await mark(await a.state()), await mark(await b.state()));
});
test("the order of the cells makes no difference", async () => {
  const state = some(),
    turned: State = {
      ...state,
      lists: Object.fromEntries(
        Object.entries(state.lists).map(([name, l]): [string, List] => {
          if (!name.startsWith("cell.")) return [name, l];
          const row = l.data.length / state.cells,
            data = l.data.slice();
          for (let i = 0; i < state.cells; i++) data.set(l.data.subarray(i * row, (i + 1) * row), (state.cells - 1 - i) * row);
          return [name, { ...l, data }];
        }),
      ),
    },
    worlds = await Promise.all([state, turned].map((state) => openSlowly({ compiled, state, seed: 4 })));
  for (const w of worlds) w.step(20);
  const [a, b] = await Promise.all(worlds.map(async (w) => mark(await w.state())));
  assert.equal(a, b);
});
test("another seed makes another world, the same one the same", async () => {
  const marks = [];
  for (const seed of [4, 4, 5]) {
    const w = await openSlowly({ compiled, state: some(), seed });
    w.step(5);
    marks.push(await mark({ ...(await w.state()), seed: 0 }));
  }
  assert.equal(marks[0], marks[1]);
  assert.notEqual(marks[0], marks[2]);
});
test("the mark of a state depends on every bit, and on all else that says how it goes on", async () => {
  const a = await mark(some());
  assert.match(a, /^[0-9a-f]{16}$/);
  const { bright, cools } = KNOBS;
  assert.equal(await mark({ ...some(), knobs: { cools, bright } }), a, "in whatever order knobs are said");
  for (const other of [{ seed: 99 }, { seed: null }, { time: 1 }, { knobs: { ...KNOBS, cools: 0.31 } }])
    assert.notEqual(await mark({ ...some(), ...other }), a, JSON.stringify(other));
  const b = some();
  b.lists["place.grass"].data[17] += 2 ** -20;
  assert.notEqual(await mark(b), a);
});
/** A file as another program might write it: these lists in this order, and no spaces behind the head. */
function foreign(
  lists: [name: string, dtype: string, shape: number[], raw: Uint8Array][],
  about: Record<string, string> = {},
): Uint8Array<ArrayBuffer> {
  let at = 0;
  const head = Object.fromEntries(
      lists.map(([name, dtype, shape, raw]) => [name, { shape, dtype, data_offsets: [at, (at += raw.length)] }]),
    ),
    text = new TextEncoder().encode(JSON.stringify({ __metadata__: about, ...head })),
    out = new Uint8Array(8 + text.length + at);
  new DataView(out.buffer).setUint32(0, text.length, true);
  out.set(text, 8);
  lists.reduce((to, [, , , raw]) => (out.set(raw, to), to + raw.length), 8 + text.length);
  return out;
}
/** The lists of a state for `foreign`. */
const partsOf = (state: State) =>
  Object.entries(state.lists).map(([name, l]): [string, string, number[], Uint8Array] => {
    const file = write({ ...state, lists: { [name]: l } });
    return [name, l.kind, l.shape, file.subarray(8 + new DataView(file.buffer).getUint32(0, true))];
  });
test("a file as Logos writes it, and the mark of a file", async () => {
  const state = some(),
    file = write(state),
    other = foreign(partsOf(state).reverse(), { seed: "1", knobs: '{ "cools": 3e-1, "bright": 0.020 }' });
  assert.equal(plain(file), file);
  assert.deepEqual(plain(other), file);
  assert.deepEqual([file, other].map(isPlain), [true, false]);
  assert.equal(await mark(other), await mark(state));
});
test("where the knobs stand is read again as it was, to the last bit, and has to fit to the laws", () => {
  for (const cools of [0.1 + 0.2, 1 / 3, 5e-324, 0.07 / 100, 1])
    assert.equal(read(write({ ...some(), knobs: { ...KNOBS, cools } })).knobs.cools, cools);
  const said = (knobs: Record<string, number>) => misfits(compiled, { ...some(), knobs });
  assert.deepEqual(said(KNOBS), []);
  assert.deepEqual(said({ bright: 0.02 }), ["Where does the knob `cools` stand? It goes from 1% to 100%: how much"]);
  assert.deepEqual(said({ ...KNOBS, cools: 2 }), ["The knob `cools` stands at 200%, and it goes from 1% to 100%."]);
  assert.deepEqual(said({ ...KNOBS, cool: 2 }), ["The laws have no knob `cool`. Did you mean `cools`?"]);
  assert.deepEqual(said({ ...KNOBS, cools: 0.5 }), [
    "The laws were compiled with `cools` at 30%, and in this state it stands at 50%. compile(laws, state) takes it from there.",
  ]);
  assert.deepEqual(
    misfits(compile(LAWS, { ...some(), knobs: { ...KNOBS, cools: 0.5 } }), { ...some(), knobs: { ...KNOBS, cools: 0.5 } }),
    [],
  );
});
test("a state of version 1 is refused, because it doesn't say where the knobs stand", () => {
  assert.throws(
    () => read(foreign(partsOf(some()), { logos: "1" })),
    /it has version 1 of this format, and I know version 2, in which/,
  );
});
test("laws that say the same to a world have the same mark", async () => {
  const a = await mark(LAWS);
  assert.match(a, /^[0-9a-f]{16}$/);
  const same = [
    `# Something\nauthor Ada\nauthor Charles\n\n${LAWS}`,
    LAWS.replaceAll("\n", "   # so it is\n"),
    LAWS.replaceAll("\n", "\r\n"),
    LAWS.replaceAll(" = ", "   =  ").replaceAll("  ", "    "),
    LAWS.replace("  has grass\n", "\n\n  has grass\n\n"),
    LAWS.replace("+ soup[door]", "\n      + soup[door]"),
    bare(LAWS),
  ];
  for (const text of same) {
    assert.equal(await mark(text), a, text);
    assert.deepEqual(compile(text, { side: 32 }).files, compile(LAWS, { side: 32 }).files);
  }
  assert.equal(bare(bare(LAWS)), bare(LAWS));
  for (const [old, now] of [
    ["0.1 * grass", "0.2 * grass"],
    ["has load[2]", "has load[3]"],
    ["to 0.1 ", "to 0.2 "],
    ["fear = teeth", "fear = 0 + teeth"],
  ]) {
    assert.ok(LAWS.includes(old), old);
    assert.notEqual(await mark(LAWS.replace(old, now)), a, now);
  }
});
test("reading lazily gives the same", () => {
  const file = write(some()),
    lazy = read(file, { lazy: true });
  assert.deepEqual(misfits(compiled, lazy), []);
  assert.deepEqual(write(lazy), file);
});
test("without a seed any will do", async () => {
  const w = await openSlowly({ compiled, state: { ...some(), seed: null } });
  assert.ok(Number.isInteger(w.seed));
  assert.equal((await w.state()).seed, w.seed);
});
test("what may be left out", async () => {
  const state = some();
  for (const name of ["cell.speed", "cell.age", "cell.key", "cell.kin", "cell.net.units"]) delete state.lists[name];
  assert.deepEqual(misfits(compiled, state), []);
  const w = await openSlowly({ compiled, state }),
    full = check(compiled, await w.state()),
    keys = full.lists["cell.key"].data;
  assert.equal(new Set(keys).size, 50);
  assert.ok(full.lists["cell.age"].data.every((v) => v === 0));
  assert.ok(new Set(full.lists["cell.kin"].data).size > 40);
});
test("a world without cells", async () => {
  const w = await openSlowly({ compiled, state: anything(compiled, 0) });
  w.step(3);
  assert.equal(await w.count(), 0);
  const back = read(write(await w.state()));
  assert.deepEqual([back.cells, back.side, back.time], [0, 32, 3]);
  assert.deepEqual(misfits(compiled, back), []);
});
test("an angle of 1 is one of 0", async () => {
  const state = some();
  state.lists["cell.coat"].data.fill(1);
  const w = await openSlowly({ compiled, state });
  assert.ok((await w.state()).lists["cell.coat"].data.every((v) => v === 0));
});

/** After this change a state has to be refused, and this has to be said. */
function refused(what: string, change: (lists: Record<string, any>, state: State) => void, words: RegExp) {
  test(`refused: ${what}`, async () => {
    const state = some();
    change(state.lists, state);
    assert.throws(
      () => check(compiled, state),
      (e) => e instanceof Misfits && words.test(e.message) && (assert.equal(e.list.length, 1, e.message), true),
    );
    await assert.rejects(openSlowly({ compiled, state }), Misfits);
    // Read lazily from a file it is just as wrong
    if (Object.values(state.lists).every((l) => l.data.length === l.shape.reduce((a, b) => a * b, 1)))
      assert.deepEqual(misfits(compiled, read(write(state), { lazy: true })), misfits(compiled, read(write(state))));
  });
}
const resized = (l: List, shape: number[]) => ({
  ...l,
  shape,
  data: l.data.slice(
    0,
    shape.reduce((a, b) => a * b, 1),
  ),
});
refused("a list is missing", (l) => delete l["cell.load"], /`cell.load` is missing: F32, cells x 2/);
refused("a list too many", (l) => (l["cell.luck"] = l["cell.fear"]), /`cell.luck` isn't in the laws/);
refused(
  "another name",
  (l) => {
    l["cell.laod"] = l["cell.load"];
  },
  /`cell.laod` isn't in the laws/,
);
refused("another shape", (l) => (l["cell.load"] = resized(l["cell.load"], [50, 1])), /should be F32, 50 x 2, and is F32, 50 x 1/);
refused(
  "another kind of numbers",
  (l) => (l["cell.door"] = { ...l["cell.door"], kind: "I16", data: new Int16Array(50) }),
  /`cell.door` should be U16, 50, and is I16, 50/,
);
refused(
  "less than nothing",
  (l) => (l["place.ore"].data[3 * 33 + 1] = -1),
  /`place.ore` can't be below 0, and the square 1, 1 has -1/,
);
refused("no number", (l) => (l["cell.energy"].data[7] = NaN), /`cell.energy` can't be below 0, and cell 7 has NaN/);
refused("an endless amount", (l) => (l["cell.energy"].data[7] = Infinity), /cell 7 has Infinity/);
refused("no number in a memory", (l) => (l["cell.fear"].data[7] = NaN), /`cell.fear` has to be a number, and cell 7 has NaN/);
refused(
  "a gene outside of its bounds",
  (l) => l["cell.teeth"].data.fill(3, 4, 6),
  /within -2 to 2, and cell 4 has 3 \(2 such numbers\)/,
);
refused("a cell outside of the world", (l) => (l["cell.place"].data[2] = 32), /from 0 to below 32, and cell 1 has 32/);
refused(
  "something between true and false",
  (l) => (l["cell.awake"].data[3] = 7),
  /`cell.awake` has to be true or false, 1 or 0, and cell 3 has the number 7/,
);
refused(
  "a gene that is no number",
  (l) => (l["cell.coat"].data[3] = NaN),
  /`cell.coat` has to lie within 0 to 1, and cell 3 has NaN/,
);
refused("a cell without a key", (l) => (l["cell.key"].data[2] = 0), /`cell.key` can't be below 1/);

test("refused: a world of another size", () => {
  const other = compile(LAWS, { side: 64 });
  assert.match(misfits(other, some())[0], /32 squares along each side, and the laws were compiled for 64/);
  assert.match(misfits(other, { ...some(), side: 100 })[0], /100 squares along each side, and a world can have 32, 64, /);
});
test("refused: more cells than there is room for", () => {
  const small = compile(`world\n  room = 0.02\n${LAWS}`, { side: 32 });
  assert.match(misfits(small, some()).join("\n"), /There are 50 cells, and .* room for 20/);
});
test("refused: a state of other laws, with everything that is wrong", () => {
  const other = compile(
      LAWS.replace("has load[2]", "has coal[2]")
        .replace("legs whole", "arms whole")
        .replaceAll("legs", "arms")
        .replace("sum(load)", "sum(coal)"),
      some(),
    ),
    wrong = misfits(other, some());
  assert.equal(wrong.length, 4, wrong.join("\n"));
});

/** A file that somebody has damaged. */
function broken(what: string, change: (file: Uint8Array, head: any) => Uint8Array | object, words: RegExp) {
  test(`refused: a file ${what}`, () => {
    const file = write(some()),
      long = new DataView(file.buffer).getUint32(0, true),
      out = change(file, JSON.parse(new TextDecoder().decode(file.subarray(8, 8 + long))));
    let bytes = out as Uint8Array;
    if (!(out instanceof Uint8Array)) {
      const text = new TextEncoder().encode(typeof out === "string" ? out : JSON.stringify(out));
      bytes = new Uint8Array(8 + text.length + file.length - 8 - long);
      new DataView(bytes.buffer).setUint32(0, text.length, true);
      bytes.set(text, 8);
      bytes.set(file.subarray(8 + long), 8 + text.length);
    }
    assert.throws(
      () => read(bytes),
      (e) => e instanceof Misfits && (assert.match(e.message, words), true),
    );
  });
}
broken("that is empty", () => new Uint8Array(0), /too short/);
broken("of something else", () => new TextEncoder().encode("GIF89a and more of this kind"), /begins with the length of its head/);
broken("that ends too early", (file) => file.slice(0, -10), /bytes, and the file has/);
broken("with a head that is no JSON", () => "{ no" as any, /isn't JSON/);
broken("whose head is a list", () => [], /has no lists/);
broken(
  "of a later version",
  (_, head) => ((head.__metadata__.logos = "3"), head),
  /version 3 of this format, and I know version 2\.$/,
);
broken("with a shape that is no shape", (_, head) => ((head["cell.fear"].shape = [-1]), head), /its shape or its place/);
broken(
  "with a shape that doesn't fit its numbers",
  (_, head) => ((head["cell.fear"].shape = [2 ** 40]), head),
  /bytes, and the file has/,
);
broken(
  "with places that lie outside",
  (_, head) => ((head["cell.fear"].data_offsets = [1e9, 1e9 + 200]), head),
  /bytes, and the file has/,
);
broken("with a time that is none", (_, head) => ((head.__metadata__.time = "soon"), head), /time is soon/);
broken("with a list that is nothing", (_, head) => ((head["cell.fear"] = null), head), /its shape or its place/);
test("refused: numbers of an unknown kind, as numpy makes them, together with all else that is wrong", () => {
  const lists = partsOf(some()).filter(([name]) => name !== "cell.teeth" && name !== "cell.fear"),
    knobs = JSON.stringify(KNOBS),
    state = read(foreign([...lists, ["cell.fear", "F64", [50], new Uint8Array(400)]], { knobs }));
  assert.deepEqual(misfits(compiled, state), [
    "`cell.teeth` is missing: F16, cells.",
    "`cell.fear` should be F32, 50, and is F64, 50.",
  ]);
  assert.throws(() => write(state), /`cell.fear` has the kind F64, and a state knows only F32/);
});
test("refused: lists that share their numbers, so that a small file would hold large ones", () => {
  const raw = new Uint8Array(4096),
    file = foreign([["place.a", "F32", [32, 32], raw]]),
    long = new DataView(file.buffer).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(file.subarray(8, 8 + long)));
  for (let k = 0; k < 100; k++) head[`place.b${k}`] = head["place.a"];
  const text = new TextEncoder().encode(JSON.stringify(head)),
    odd = new Uint8Array(8 + text.length + raw.length);
  new DataView(odd.buffer).setUint32(0, text.length, true);
  odd.set(text, 8);
  for (const lazy of [false, true]) {
    const from = busy();
    assert.throws(() => read(odd, { lazy }), /one behind the other/);
    assert.ok(busy() - from < 200);
  }
  assert.throws(() => read(new Uint8Array([...file, 0, 0, 0, 0])), /nothing behind them/);
  assert.throws(
    () => read(foreign(Array.from({ length: 2001 }, (_, k) => [`place.x${k}`, "F32", [0], new Uint8Array(0)]))),
    /more than 2,000 lists/,
  );
});
test("checking a state that is read lazily takes no longer than otherwise", () => {
  const large = compile(LAWS, { side: 256 }),
    file = write(anything(large, 5000)),
    time = (lazy: boolean) => {
      const from = busy();
      assert.deepEqual(misfits(large, read(file, { lazy })), []);
      return busy() - from;
    };
  time(false);
  assert.ok(time(true) < 5 * time(false) + 50);
});
test("some lists of a running world are the same as in its whole state", async () => {
  const compiled = compile(lawsOf("genesnet"), { side: 32 }),
    w = await openHere({ compiled, state: anything(compiled, 100), seed: 1 });
  await w.go(20);
  const all = await w.state({ genes: true }),
    names = compiled.form.map((f) => f.name),
    /** The rows of a list, so that their order doesn't matter: cells may come in any. */
    rows = (s: { lists: State["lists"]; cells: number }, name: string) => {
      const { data } = s.lists[name],
        n = name.startsWith("place.") ? 1 : s.cells,
        row = data.length / n;
      return Array.from({ length: n }, (_, i) => data.slice(i * row, (i + 1) * row).join(" ")).sort();
    };
  for (const some of [
    ["cell.place"],
    ["cell.key", names.find((n) => /legs/.test(n))!],
    names.filter((n) => n.startsWith("place.")),
    names,
  ]) {
    const got = await w.lists(some);
    assert.deepEqual(Object.keys(got.lists).sort(), [...some].sort());
    assert.equal(got.cells, all.cells);
    for (const name of some) assert.deepEqual(rows(got, name), rows(all, name), name);
  }
  await assert.rejects(w.lists(["cell.nothing"]), /isn't in the laws/);
  w.close();
});
test("who asks while the world goes on gets what was there then, and nobody who has died comes back", async () => {
  // Fewer and fewer cells live here. Those who are gone still lie in memory behind the others
  const compiled = compile(
      `place
  has grass
cell
  has energy
  each step
    energy -> nothing at 0.02
    speed = 0.3 * jitter()
  divides when energy > 9
  dies when energy = 0
`,
      { side: 32 },
    ),
    state = anything(compiled, 300),
    [goes, waits] = await Promise.all([1, 2].map(() => openSlowly({ compiled, state })));
  goes.step(30);
  for (let k = 0; k < 3; k++) {
    const when = goes.time,
      asked = [goes.state(), goes.lists(["cell.place"])] as const;
    goes.step(20);
    const [all, some] = await Promise.all(asked);
    assert.deepEqual([all.time, some.time], [when, when]);
    waits.step(all.time - waits.time);
    const right = await waits.state();
    assert.ok(right.cells > 0 && right.cells < 300);
    assert.deepEqual([all.cells, some.cells], [right.cells, right.cells]);
    assert.equal(await mark(all), await mark(right));
  }
});
