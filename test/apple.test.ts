// What Apple's cards get instead of the programs that all others get (src/apple.ts): the same, but in lists that may have no room in registers no place is known. (That the same comes out of it is what all other tests say on such a card, above all texts.test.ts.)
import assert from "node:assert/strict";
import { test } from "node:test";
import { forApple } from "../src/apple.ts";
import { compile } from "../src/compile.ts";
import { openSlowly } from "../src/software.ts";
import { mark } from "../src/state.ts";
import { anything, lawsOf, WORLDS } from "./help.ts";
import { RIGHT, world } from "./right.ts";

/** All places in these lists, as they stand in the program. */
const placesIn = (program: string, list: string): string[] =>
  program
    .split(new RegExp(`(?<![\\w.])${list.replace(/[()*]/g, "\\$&")}\\[`))
    .slice(1)
    .map((rest) => {
      let end = 0;
      for (let deep = 1; deep; end++) deep += Number(rest[end] === "[") - Number(rest[end] === "]");
      return rest.slice(0, end - 1);
    });

test("which places are hidden: those in lists of whole numbers, in long lists, and in all that come after many others", () => {
  const pass = (lists: string[]) =>
      `@compute @workgroup_size(64) fn live(@builtin(global_invocation_id) id: vec3u) {\n${lists
        .map((type, k) => `var row_${k}: array<${type}>;\nrow_${k}[e] = x;\nlet v${k} = row_${k}[min(u32(state[e]), 3u)];`)
        .join("\n")}\n}`,
    hidden = (...lists: string[]) =>
      lists.map((_, k) => {
        const [put, fetched] = placesIn(forApple(pass(lists)), `row_${k}`);
        assert.deepEqual(put === "e" ? fetched : fetched.replace(/^\((.*)\) \| p\.none$/, "$1"), "min(u32(state[e]), 3u)");
        return put === "(e) | p.none";
      });
  assert.deepEqual(hidden("f32, 4", "bool, 24", "u32, 4", "f32, 16"), [false, false, true, false]);
  assert.deepEqual(hidden("f32, 25", "f32, 8"), [true, false]);
  assert.deepEqual(hidden("f32, 24", "f32, 24", "f32, 1", "bool, 6"), [false, false, true, true]);
  assert.deepEqual(hidden("vec4f, 6", "vec2f, 12", "vec4f, 1"), [false, false, true]);
  assert.deepEqual(hidden("vec4f, 7", "vec2f, 13"), [true, true]);
  // Each function has registers of its own
  const two = forApple(`${pass(["f32, 24", "f32, 24"])}\n${pass(["f32, 24"])}`);
  assert.doesNotMatch(two, /p\.none/);
});
test("nothing else in a program is different, and the same comes out of it", async () => {
  let many = 0;
  for (const [name, laws] of [...RIGHT, ...WORLDS.map((name): [string, string] => [name, lawsOf(name)])])
    for (const code of Object.values(compile(laws, { side: 64 }).files)) {
      const other = forApple(code);
      if (other !== code) many++;
      // Without what has been put in it is what it was
      let back = "",
        from = 0;
      for (let at = other.indexOf(") | p.none]"); at >= 0; at = other.indexOf(") | p.none]", from)) {
        let begin = at;
        for (let deep = 1; deep;) deep += Number(other[--begin] === ")") - Number(other[begin] === "(");
        back += other.slice(from, begin) + other.slice(begin + 1, at);
        from = at + ") | p.none".length;
      }
      assert.equal(back + other.slice(from), code, name);
    }
  assert.ok(many > 10, String(many));
  for (const name of ["cells in a row, looked at in several ways", "several others in a row"]) {
    const compiled = compile(RIGHT.find(([n]) => n === name)![1], { side: 32 }),
      files = Object.fromEntries(Object.entries(compiled.files).map(([n, code]) => [n, forApple(code)])),
      marks: string[] = [];
    for (const its of [compiled, { ...compiled, files }]) {
      const w = await openSlowly({ compiled: its, state: anything(compiled, 200), seed: 3 });
      w.step(12);
      marks.push(await mark(await w.state({ genes: true })));
    }
    assert.notEqual(files.cells, compiled.files.cells);
    assert.equal(marks[0], marks[1], name);
  }
});
test("a browser that doesn't say whose card it is gets what Apple's cards get, and all others what they always got", async () => {
  const compiled = compile(world({ cell: "  remembers tied[4] cell", step: "    tied[1] = met" }), { side: 32 }),
    { device, wake } = await import("../src/software.ts"),
    { open } = await import("../src/run.ts");
  wake();
  for (const [adapterInfo, hidden] of [
    [{ vendor: "apple" }, true],
    [{ vendor: "" }, true],
    [undefined, true],
    [{ vendor: "0", description: "Apple M4 Pro" }, true],
    [{ vendor: "nvidia" }, false],
    [{ vendor: "qualcomm" }, false],
  ] as const) {
    const card = Object.assign(device(), { adapterInfo }) as GPUDevice,
      make = card.createShaderModule,
      given: string[] = [];
    card.createShaderModule = (one) => (given.push(one.code), make.call(card, one));
    await open({ device: card, compiled, state: anything(compiled, 50) });
    assert.equal(given.includes(compiled.files.cells), !hidden, JSON.stringify(adapterInfo));
    assert.equal(given.includes(forApple(compiled.files.cells)), hidden, JSON.stringify(adapterInfo));
  }
});
