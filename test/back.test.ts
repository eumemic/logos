// Going back: a world that goes on from something that it has kept comes out as one that has never been anywhere else, to the last bit, births included. And if something can't be kept, it runs on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/compile.ts";
import type { Compiled } from "../src/compile.ts";
import { device as thisCard, openHere } from "../src/here.ts";
import { open } from "../src/run.ts";
import type { Kept, World } from "../src/run.ts";
import { device as software, openSlowly, wake } from "../src/software.ts";
import { start } from "../src/start.ts";
import { hasBirths, mark, write } from "../src/state.ts";
import type { State } from "../src/state.ts";
import { anything, first, knobsOf, lawsOf, WORLDS } from "./help.ts";

type Opens = (o: { compiled: Compiled; state: State; seed?: number }) => Promise<World & { errors?: string[] }>;
/** Without a card, and with one. */
const WAYS: [where: string, opens: Opens][] = [
  ["on the processor", openSlowly],
  ["on the card", openHere],
];
const KNOBS = `knob gone  from 0% to 50%
knob flows from 0% to 400%
knob eats  from 0 to 1
knob pace  from 0 to 1
knob odd   from 0% to 50%
`,
  STAND = { gone: "3%", flows: "100%", eats: 0.1, pace: 0.3, odd: "2%" },
  LAWS = `${KNOBS}
world
  mutation = odd by 0.1
place
  has grass  fades gone
  has smell  worth 0, fades 10%, spreads flows
  has soup[word]
  -> grass at 0.05
cell
  has energy
  inherits taste
  inherits door word
  remembers fear
  remembers friend cell
  each step
    grass -> energy at eats * grass
    energy -> nothing at 0.01
    -> smell at 0.1 * taste^2
    fear = fear * (1 - eats) + smell + 0.1 * friend.energy
    friend = met
    speed = pace * tanh(taste * slope(smell)) + 0.1 * jitter()
  divides when energy > 1
  dies when energy < 0.05
`;
const lawsWith = (other: Record<string, string | number> = {}, still = false, text = LAWS, side = 32) =>
    compile(text, { side, still, knobs: { ...STAND, ...other } }),
  same = async (a: World, b: World, when = "") => {
    const [x, y] = await Promise.all([a.state(), b.state()]);
    assert.ok(x.cells > 20, `only ${x.cells} cells ${when}`);
    assert.equal(x.time, y.time, when);
    assert.deepEqual(x.knobs, y.knobs, when);
    assert.deepEqual(Object.keys(x.lists), Object.keys(y.lists), when);
    assert.ok(Buffer.from(write(x)).equals(Buffer.from(write(y))), `another world ${when}`);
    assert.equal(await mark(await a.state({ genes: true })), await mark(await b.state({ genes: true })), when);
  },
  over = (...worlds: (World & { errors?: string[] })[]) => {
    for (const w of worlds) {
      assert.deepEqual(w.errors ?? [], []);
      w.close();
    }
  };

for (const [where, opens] of WAYS)
  for (const still of [false, true])
    test(`what somebody asks for is what was there then, wherever the world has gone since (${where}, cells ${still ? "stay where they are" : "are sorted"})`, async () => {
      const compiled = lawsWith({}, still),
        state = anything(compiled, 80),
        [w, right] = [await opens({ compiled, state, seed: 5 }), await opens({ compiled, state, seed: 5 })];
      w.step(20);
      const kept = w.keep();
      w.step(21);
      right.step(41);
      const asked = [w.state(), w.state({ genes: true }), w.lists(["cell.energy"])] as const;
      w.back(kept);
      w.step(3);
      const [births, genes, some] = await Promise.all(asked);
      assert.deepEqual([births.time, genes.time, some.time, w.time], [41, 41, 41, 23]);
      assert.equal(await mark(births), await mark(await right.state()));
      assert.equal(await mark(genes), await mark(await right.state({ genes: true })));
      assert.equal(some.cells, births.cells);
      // A turn that is refused leaves the one alone that is still being prepared
      const turns = w.turn(lawsWith({ eats: 0.3 }, still));
      await assert.rejects(w.turn(lawsWith({ eats: 0.9 }, still, LAWS, 64)), /how large the world is/);
      assert.equal(await turns, true);
      over(w, right);
    });
for (const [where, opens] of WAYS)
  for (const still of [false, true]) {
    const named = (what: string) => `${what} (${where}, cells ${still ? "stay where they are" : "are sorted"})`;
    test(named("from wherever a world goes on, it comes out as before"), async () => {
      const compiled = lawsWith({}, still),
        state = anything(compiled, 80),
        w = await opens({ compiled, state, seed: 5 }),
        kept: Kept[] = [];
      for (const time of [0, 9, 35]) {
        w.step(time - w.time);
        kept.push(w.keep());
      }
      w.step(10);
      assert.deepEqual(await Promise.all(kept.map(({ there }) => there)), [true, true, true]);
      // Backwards and forwards, and twice to the same. What is right says a world that has never kept anything
      for (const [k, many] of [
        [1, 0],
        [2, 3],
        [0, 2],
        [0, 20],
        [1, 30],
      ]) {
        const { time } = kept[k],
          right = await opens({ compiled, state, seed: 5 });
        w.back(kept[k]);
        assert.equal(w.time, time);
        w.step(many);
        right.step(time + many);
        await same(w, right, `from ${time}, ${many} steps later`);
        over(right);
      }
      over(w);
    });
    test(named("whoever goes back has the knobs of that time again"), async () => {
      const begins = lawsWith({}, still),
        state = anything(begins, 150),
        [w, right] = await Promise.all([1, 2].map(() => opens({ compiled: begins, state, seed: 5 }))),
        others: Record<string, string>[] = [{ gone: "20%" }, { flows: "400%" }, { eats: "0.4", pace: "0.9" }, { odd: "50%" }],
        turns = others.map((other) => lawsWith(other, still)),
        kept = [w.keep()];
      for (const other of turns) {
        w.step(7);
        assert.equal(await w.turn(other), true);
        w.step(5);
        kept.push(w.keep());
      }
      w.step(5);
      // The same once more, but with a look at what comes of each
      for (const [k, other] of [null, ...turns].entries()) {
        if (other) {
          right.step(7);
          await right.turn(other);
          right.step(5);
        }
        w.back(kept[k]);
        assert.equal(kept[k].compiled, other ?? begins);
        await same(w, right, `after ${k} turns`);
      }
      w.back(kept[2]);
      w.step(7);
      await w.turn(turns[2]);
      w.step(5);
      w.back(kept[4]);
      for (const x of [w, right]) x.step(20);
      await same(w, right, "at the end");
      over(w, right);
    });
    test(named("nobody has to wait for anything"), async () => {
      const compiled = lawsWith({}, still),
        state = anything(compiled, 80),
        [w, right] = await Promise.all([1, 2].map(() => opens({ compiled, state, seed: 5 })));
      w.step(70);
      const a = w.keep();
      w.step(40);
      const b = w.keep();
      w.step(33);
      w.back(a);
      const asked = w.state();
      w.step(20);
      w.back(b);
      w.back(a);
      w.step(25);
      right.step(70);
      if (still) await same({ ...right, state: async (o) => (o?.genes ? right.state(o) : asked) }, right, "after 70 steps"); // (others give a state of a later moment)
      right.step(25);
      await Promise.all([asked, same(w, right, "after 95 steps")]);
      right.step(15);
      w.back(b);
      await same(w, right, "after 110 steps");
      assert.deepEqual(await Promise.all([a.there, b.there]), [true, true]);
      over(w, right);
    });
    test(named("a turn that isn't ready when the world goes back comes to nothing"), async () => {
      const begins = lawsWith({}, still),
        state = anything(begins, 150),
        [w, right] = await Promise.all([1, 2].map(() => opens({ compiled: begins, state, seed: 5 })));
      w.step(5);
      const kept = w.keep(),
        turns = [0.5, 0.8].map((pace) => w.turn(lawsWith({ pace }, still)));
      w.back(kept);
      assert.deepEqual(await Promise.all(turns), [false, false]);
      assert.deepEqual(await Promise.all([0.5, 0.8].map((pace) => w.turn(lawsWith({ pace }, still)))), [false, true]);
      // Nor does one that nobody wants any more once it is ready
      const before = await w.state({ genes: true });
      assert.equal(await w.turn(lawsWith({ pace: 0.2 }, still), () => false), false);
      assert.deepEqual((await w.state({ genes: true })).knobs, before.knobs);
      w.back(kept);
      w.step(10);
      right.step(15);
      await same(w, right);
      over(w, right);
    });
    test(named("the same in a world with very many places, where the card says how many are in use"), async () => {
      const compiled = lawsWith({}, still, LAWS.replace("world\n", "world\n  room = 17\n"), 64),
        state = anything(compiled, 80),
        [w, right] = await Promise.all([1, 2].map(() => opens({ compiled, state, seed: 5 })));
      assert.ok(compiled.about.cells > 64_000);
      const begin = w.keep();
      w.step(25);
      const kept = w.keep();
      w.step(20);
      assert.ok((await kept.there) && kept.bytes < compiled.about.memory / 4, `${kept.bytes} of ${compiled.about.memory}`);
      w.back(begin);
      w.step(20);
      right.step(20);
      await same(w, right, "after 20 steps");
      w.back(kept);
      w.step(9);
      right.step(14);
      await same(w, right, "after 34 steps");
      over(w, right);
    });
  }

test("births that were lost later are there again for whoever goes back before that", async () => {
  // Nobody keeps account of births under more than 32 different laws, and this world has gone through 30 already
  const begins = lawsWith({}, true),
    before = await openSlowly({ compiled: begins, state: anything(begins, 80), seed: 5 });
  before.step(20);
  const some = await before.state(),
    [past] = some.past!,
    state = { ...some, past: Array.from({ length: 30 }, (_, k) => ({ ...past, births: k ? 1 : past.births - 29 })) },
    [w, right] = await Promise.all([1, 2].map(() => openSlowly({ compiled: begins, state, seed: 5 })));
  w.step(5);
  const kept = w.keep();
  for (const odd of [0.1, 0.2, 0.3]) {
    await w.turn(lawsWith({ odd }, true));
    w.step(6);
  }
  assert.ok(!hasBirths(await w.state()));
  const lost = w.keep();
  w.back(kept);
  w.step(10);
  right.step(15);
  assert.ok(hasBirths(await w.state()));
  await same(w, right);
  w.back(lost);
  assert.ok(!hasBirths(await w.state()));
  w.back(kept);
  assert.ok(hasBirths(await w.state()));
});
test("the card notes births down as often after going back as before", async () => {
  // So little room for them that some would be lost if somebody asked too seldom, or if anything were left over there
  const its = lawsWith({}, true),
    compiled = { ...its, about: { ...its.about, still: { ...its.about.still!, logs: 500 } } },
    state = anything(compiled, 80),
    [w, right] = await Promise.all([1, 2].map(() => openSlowly({ compiled, state, seed: 5 })));
  const steps = async (x: World, many: number) => {
    for (let k = 0; k < many; k += 3) {
      x.step(3);
      await x.count();
    }
  };
  await steps(w, 30);
  await steps(right, 30);
  const kept = w.keep();
  for (let k = 0; k < 6; k++) {
    await steps(w, 9);
    w.back(kept);
  }
  await steps(w, 21);
  await steps(right, 21);
  assert.ok(hasBirths(await right.state()));
  await same(w, right);
});
/** Laws under which there are soon many more cells than before. */
const MORE = `world
  room = 4
place
  has grass
cell
  has energy
  inherits taste
  each step
    speed = 0.3 * jitter()
  divides when age = 3
  dies when age > 30
`;
for (const [where, opens] of WAYS)
  for (const still of [false, true])
    test(`if there are suddenly many more cells, nothing is kept, and the world runs on (${where}, ${still})`, async () => {
      const compiled = compile(MORE, { side: 64, still }),
        state = start(compiled, { cells: 1000, cell: { energy: 1 } }),
        [w, right] = await Promise.all([1, 2].map(() => opens({ compiled, state, seed: 5 })));
      w.step(2);
      const few = w.keep();
      w.step(12);
      const none = w.keep();
      w.step(1);
      assert.deepEqual([await few.there, await none.there, none.bytes], [true, false, 0]);
      assert.throws(() => w.back(none), /What was kept at step 14 isn't there any more/);
      right.step(15);
      await same(w, right, "after 15 steps");
      // Now it is known how many there are
      const many = w.keep();
      w.step(3);
      assert.equal(await many.there, true);
      // Whoever doesn't wait until it is known whether something is there hears of it, and can go back to something else
      w.back(few);
      w.step(12);
      const early = w.keep();
      w.step(1);
      w.back(early);
      w.step(1);
      const after = w.keep();
      for (const asks of [() => w.count(), () => w.state(), () => w.state({ genes: true }), () => w.lists(["cell.age"])])
        await assert.rejects(asks(), /gone back to what was kept at step 14 before it was known whether that is there/);
      assert.deepEqual([await early.there, await after.there], [false, false]);
      w.back(many);
      await same(w, right, "gone back to 15");
      over(w, right);
    });
for (const [where, opens] of WAYS)
  for (const still of [false, true])
    test(`what is kept of a world that has no room for all its cells any more is no good (${where}, ${still})`, async () => {
      const laws = MORE.replace("room = 4", "room = 1").replace("age = 3", "age > 1"),
        // On a device with just enough memory for some of them
        compiled = Array.from({ length: 100 }, (_, k) => compile(laws, { side: 64, still, memory: 3e5 + 2e4 * k })).find(
          ({ about }) => about.fits > 2500,
        )!,
        w = await opens({ compiled, state: start(compiled, { cells: 1000, cell: { energy: 1 } }), seed: 5 });
      assert.ok(compiled.about.fits < 4000);
      w.step(1);
      const good = w.keep();
      w.step(8);
      await assert.rejects(w.count(), /there is memory for/);
      const bad = w.keep();
      assert.deepEqual([await good.there, await bad.there], [true, false]);
      w.back(good);
      assert.equal(await w.count(), 1000);
      over(w);
    });
/** Watches a device: which buffers it has, and what goes wrong there without anybody having asked. As soon as it is `full`, whatever it makes is good for nothing, and so is everything that uses that, as the standard has it. */
function watched(d: GPUDevice, real: boolean) {
  const made = new Map<GPUBuffer, number>(),
    bad = new WeakSet<object>(),
    scopes: { filter: string; error: unknown }[] = [],
    its = { full: false, errors: [] as string[], memory: () => [...made.values()].reduce((sum, size) => sum + size, 0) },
    createBuffer = d.createBuffer.bind(d),
    createCommandEncoder = d.createCommandEncoder.bind(d),
    submit = d.queue.submit.bind(d.queue),
    wrong = (filter: string) => {
      const scope = scopes.findLast((s) => s.filter === filter);
      if (!scope) its.errors.push(filter);
      else scope.error ??= { message: filter };
    };
  d.createBuffer = (o) => {
    const b = createBuffer(real && its.full ? { ...o, size: 2 ** 50 } : o), // (no card has that much)
      destroy = b.destroy.bind(b);
    made.set(b, o.size);
    b.destroy = () => (made.delete(b), destroy());
    if (its.full && !real) {
      wrong("out-of-memory");
      bad.add(b);
      b.mapAsync = async () => (wrong("validation"), Promise.reject(new Error("There is nothing to be read.")));
    }
    return b;
  };
  if (real) d.onuncapturederror = (e) => its.errors.push(e.error.message);
  else
    Object.assign(d, {
      pushErrorScope: (filter: string) => scopes.push({ filter, error: null }),
      popErrorScope: async () => scopes.pop()!.error,
      createCommandEncoder() {
        const enc = createCommandEncoder(),
          { copyBufferToBuffer, finish } = enc as any;
        let good = true;
        return Object.assign(enc, {
          copyBufferToBuffer(...a: [GPUBuffer, number, GPUBuffer, number, number]) {
            if (bad.has(a[0]) || bad.has(a[2])) good = false;
            else copyBufferToBuffer(...a);
          },
          finish() {
            const jobs = finish();
            if (!good) bad.add(jobs);
            return jobs;
          },
        });
      },
    });
  if (!real)
    d.queue.submit = (all) => {
      if ([...all].some((jobs) => bad.has(jobs))) wrong("validation");
      else submit(all);
    };
  return its;
}
for (const real of [false, true])
  for (const still of [false, true])
    test(`if the card has no room, nothing is kept, and the world runs on (${real ? "on the card" : "on the processor"}, ${still})`, async () => {
      wake();
      const compiled = lawsWith({}, still),
        state = anything(compiled, 80),
        device = real ? await thisCard(compiled.about.needs) : software(),
        its = watched(device, real),
        w = await open({ device, compiled, state, seed: 5 }),
        right = await openSlowly({ compiled, state, seed: 5 });
      for (const x of [w, right]) x.step(20);
      await w.state();
      const memory = its.memory(),
        good = w.keep();
      assert.equal(await good.there, true);
      assert.ok(good.bytes >= its.memory() - memory && good.bytes < compiled.about.memory);
      its.full = true;
      const none = w.keep();
      w.step(3);
      its.full = false;
      assert.deepEqual([await none.there, none.bytes], [false, 0]);
      assert.throws(() => w.back(none), /isn't there any more/);
      right.step(3);
      await same(w, right, "after 23 steps");
      // And if somebody goes back before that is known
      its.full = true;
      const early = w.keep();
      its.full = false;
      w.step(1);
      w.back(early);
      w.step(1);
      await assert.rejects(w.state(), /before it was known whether that is there/);
      w.back(good);
      w.step(3);
      await same(w, right, "gone back to 20");
      // Everything is given back
      good.drop();
      good.drop();
      assert.equal(good.bytes, 0);
      assert.throws(() => w.back(good), /What was kept at step 20 isn't there any more/);
      const last = [w.keep(), w.keep()];
      assert.deepEqual(await Promise.all(last.map(({ there }) => there)), [true, true]);
      assert.ok(its.memory() > memory);
      last[0].drop();
      w.close();
      assert.deepEqual([last[1].bytes, its.errors], [0, []]);
      assert.throws(() => w.back(last[1]), /isn't there any more/);
      assert.throws(() => right.back(last[1]), /only go back to what it has kept itself/);
      if (real) device.destroy();
    });
test("worlds as they are online go on as before, and look as before", { skip: !WORLDS.length }, async () => {
  const on = await thisCard({});
  for (const name of WORLDS) {
    const compiled = compile(lawsOf(name), { side: 128, ...(await knobsOf(name)) }),
      w = await openHere({ compiled, state: await first(name, compiled, 3000), seed: 5, pictures: true, on });
    w.step(90);
    await w.count(); // (many of them have far more cells now than at the beginning)
    const kept = w.keep(),
      looks = await w.picture(128);
    w.step(21);
    const right = await mark(await w.state());
    w.step(200);
    assert.ok(await kept.there, name);
    w.back(kept);
    assert.deepEqual(await w.picture(128), looks, name);
    w.step(21);
    assert.equal(await mark(await w.state()), right, name);
    assert.deepEqual(w.errors, [], name);
    w.close();
  }
  on.destroy();
});
