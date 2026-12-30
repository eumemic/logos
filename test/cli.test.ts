// The program `logos`, as somebody uses it. Needs a graphics card.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { read, write } from "../src/state.ts";
import { VERSION } from "../src/version.ts";

const ROOT = join(import.meta.dirname, ".."),
  folder = mkdtempSync(join(tmpdir(), "logos-test-")),
  at = (name: string) => join(folder, name),
  LAWS = join(ROOT, "worlds/3290.logos"),
  RECIPE = join(ROOT, "worlds/3290.start.json");
writeFileSync(at("odd.json"), JSON.stringify({ side: 300, cells: 10, cell: { energy: 1 } }));
writeFileSync(at("empty.mjs"), "export const side = 64;\n");
/** Runs it. Gives back what it says, and with which number it ends. */
const node = (...args: string[]) =>
    new Promise<{ code: number; out: string; err: string }>((done) => {
      execFile(process.execPath, args, { maxBuffer: 1e8 }, (e, out, err) => done({ code: e ? Number(e.code) : 0, out, err }));
    }),
  logos = (...args: string[]) => node(join(ROOT, "src/cli.ts"), ...args);

test("check: what a state needs, and the programs", async () => {
  const { code, out } = await logos("check", LAWS, "--programs", at("programs"));
  assert.equal(code, 0);
  assert.match(out, /cell\.pace +F16 +cells +0 to 2/);
  assert.ok(existsSync(at("programs/cells.wgsl")));
});
test("check: where the knobs stand, in the middle, by --set, in a recipe, and in a state", async () => {
  const says = async (...args: string[]) => {
    const { code, out, err } = await logos("check", LAWS, ...args);
    assert.deepEqual([code, err], [0, ""]);
    assert.match(out, /^3290, [0-9a-f]{16}, by eumemic: with /m);
    return out.match(/^ {2}turns +=.*$/m)![0];
  };
  assert.match(await says(), /= 25\.5% +from 1% to 50% +# the share of the water/);
  assert.match(await says("--set", "turns=20%"), /= 20% /);
  assert.match(await says(RECIPE), /= 10% /);
  assert.match(await says(RECIPE, "--set", "turns=0.3"), /= 30% /);
  assert.equal((await logos("start", LAWS, RECIPE, at("set.safetensors"), "--side", "64", "--set", "turns=11%")).code, 0);
  assert.match(await says(at("set.safetensors")), /= 11% /);
  assert.match((await logos("state", at("set.safetensors"))).out, /its knobs: apart = 64, .*, turns = 0\.11, warmth = 14/);
  const other = await logos("run", LAWS, at("set.safetensors"), "0", at("later.safetensors"), "--set", "turns=12%");
  assert.equal(other.code, 0, other.err);
  assert.equal(read(readFileSync(at("later.safetensors"))).knobs.turns, 0.12);
  writeFileSync(at("short.json"), readFileSync(RECIPE, "utf8").replace(/"turns": .*/, ""));
  for (const command of ["check", "start"]) {
    const { code, err } = await logos(command, LAWS, at("short.json"), at("none.safetensors"));
    assert.equal(code, 1);
    assert.match(err, /^Where does the knob `turns` stand\? It goes from 1% to 50%: the share of the water/);
  }
});
test("check: mistakes are told, and end with 1", async () => {
  writeFileSync(at("bad.logos"), readFileSync(LAWS, "utf8").replace("dies when energy", "dies when enrgy"));
  const { code, err } = await logos("check", at("bad.logos"));
  assert.equal(code, 1);
  assert.match(err, /line \d+: There is no `enrgy`/);
  assert.ok(!/ {4}at /.test(err), "nobody has to see where in the program that was found");
});
test("nothing that stands in files gets to the terminal as something that it would obey", async () => {
  const sign = "\u001b]0;gone\u0007",
    empty = { kind: "F32" as const, shape: [0], data: new Float32Array(0) },
    state = {
      side: 32,
      cells: 0,
      time: 0,
      seed: 1,
      knobs: {},
      lists: { "cell.place": { ...empty, shape: [0, 2] }, [`cell.${sign}`]: empty },
    };
  writeFileSync(at("sign.safetensors"), write(state));
  writeFileSync(at("sign.logos"), readFileSync(LAWS, "utf8").replace("place", `# ${sign}\nplace`));
  writeFileSync(at("sign.json"), `{ "side": 64, "cells": ${sign} }`);
  const all = [
    ["state", at("sign.safetensors")],
    ["check", at("sign.logos")],
    ["start", LAWS, at("sign.json"), at("sign.out")],
    [`check${sign}`, LAWS],
  ];
  for (const { code, out, err } of await Promise.all(all.map((args) => logos(...args)))) {
    assert.notEqual(code, 0);
    assert.ok(err.length > 20 && !/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(out + err), JSON.stringify(out + err));
  }
});
test("--version, and how one command is used", async () => {
  const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.deepEqual(await logos("--version"), { code: 0, out: `logos ${version}, version ${VERSION} of the laws\n`, err: "" });
  const { code, out } = await logos("run", "--help");
  assert.equal(code, 0);
  assert.ok(out.startsWith("logos run LAWS") && !out.includes("logos check"), out);
});
test("change: writes the new laws, if they are right", async () => {
  const laws = readFileSync(LAWS, "utf8").replace("room = 4", "room = 3"),
    died = ["--line", "dies when energy < 0.03 => dies when energy < 0.02"],
    a = await logos("change", LAWS, "--line", "room = 4 => room = 3", ...died);
  assert.deepEqual(a, { code: 0, out: laws.replace("energy < 0.03", "energy < 0.02"), err: "" });
  const told = await logos("change", LAWS, "--line", "room = 4 => room = 3", "--out", at("other.logos"));
  assert.deepEqual(told, { code: 0, out: `${at("other.logos")}:\n  - room = 4\n  + room = 3\n`, err: "" });
  assert.equal(readFileSync(at("other.logos"), "utf8"), laws);
  const { code, err } = await logos("change", LAWS, "--line", "has water spreads 20% =>", "--out", at("dry.logos"));
  assert.equal(code, 1);
  assert.match(err, /line \d+: There is no `water`/);
  assert.ok(!existsSync(at("dry.logos")));
});
test("a world that is run in two parts is the same as in one", async () => {
  const marks: string[] = [],
    run = async (...args: string[]) => {
      const { code, out, err } = await logos("run", LAWS, ...args);
      assert.equal(code, 0, err);
      marks.push(out.match(/[0-9a-f]{16}/)![0]);
    };
  assert.equal((await logos("start", LAWS, RECIPE, at("first.safetensors"), "--side", "64")).code, 0);
  await run(at("first.safetensors"), "300", at("a.safetensors"), "--picture", at("a.png"));
  await run(at("first.safetensors"), "100", at("b.safetensors"));
  await run(at("b.safetensors"), "200", at("c.safetensors"));
  assert.equal(marks[0], marks[2]);
  assert.deepEqual(readFileSync(at("a.safetensors")), readFileSync(at("c.safetensors")));
  assert.equal(read(readFileSync(at("a.safetensors"))).time, 300);
  assert.deepEqual([...readFileSync(at("a.png")).subarray(1, 4)], [80, 78, 71]);
  assert.match((await logos("state", at("a.safetensors"))).out, new RegExp(`64 x 64 squares, step 300, seed 1, ${marks[0]}`));
});
test("run: takes a recipe, too, and the world is the same as from the state that `start` makes of it", async () => {
  await logos("start", LAWS, RECIPE, at("begun.safetensors"), "--side", "64", "--seed", "3");
  const a = await logos("run", LAWS, at("begun.safetensors"), "50", at("one.safetensors")),
    b = await logos("run", LAWS, RECIPE, "50", at("new/folder/two.safetensors"), "--side", "64", "--seed", "3");
  assert.deepEqual([a.code, b.code], [0, 0], a.err + b.err);
  assert.deepEqual(readFileSync(at("one.safetensors")), readFileSync(at("new/folder/two.safetensors")));
});
test("without the package webgpu laws are checked and first states made, and worlds say what they need", async () => {
  // It is here, so it has to be hidden
  const hidden = `import { registerHooks } from "node:module";
      registerHooks({ resolve(name, context, next) {
        if (name === "webgpu") throw Object.assign(new Error("Cannot find package 'webgpu'"), { code: "ERR_MODULE_NOT_FOUND" });
        return next(name, context);
      } });`,
    bare = (...args: string[]) =>
      node("--import", `data:text/javascript,${encodeURIComponent(hidden)}`, join(ROOT, "src/cli.ts"), ...args);
  assert.equal((await bare("check", LAWS)).code, 0);
  assert.equal((await bare("start", LAWS, RECIPE, at("bare.safetensors"), "--side", "64")).code, 0);
  const { code, err } = await bare("run", LAWS, at("bare.safetensors"), "10", at("no.safetensors"));
  assert.equal(code, 1);
  assert.match(err, /^To run worlds here, Logos needs the package webgpu, and that isn't installed: npm install webgpu\n$/);
});
test("a state of another world is refused", async () => {
  await logos("start", LAWS, RECIPE, at("other.safetensors"), "--side", "64");
  const { code, err } = await logos("run", join(ROOT, "worlds/3291.logos"), at("other.safetensors"), "10", at("no.safetensors"));
  assert.equal(code, 1);
  assert.match(err, /The laws have no knob `falls`/);
  assert.ok(!existsSync(at("no.safetensors")));
});
test("try: a world that lives passes", async () => {
  const { code, out } = await logos(
      "try",
      join(ROOT, "worlds/3281.logos"),
      join(ROOT, "worlds/3281.start.json"),
      ...["--side", "128", "--steps", "1500", "--out", folder, "--json"],
    ),
    trial = JSON.parse(out);
  assert.equal(code, 0, out);
  assert.equal(trial.passed, true);
  assert.deepEqual([trial.life.length, trial.life.at(-1).step], [8, 1500]);
  assert.equal(trial.dark, 0);
  assert.ok(existsSync(trial.picture));
});
test("try: a world in which nobody can live fails", async () => {
  writeFileSync(at("hungry.logos"), readFileSync(LAWS, "utf8").replace(/dies when .*/, "dies when age > 20"));
  const { code, out } = await logos("try", at("hungry.logos"), RECIPE, "--side", "64", "--steps", "200", "--out", folder);
  assert.equal(code, 1);
  assert.match(out, /FAILED: nobody lives after 200 steps, the last died before step \d+/);
});
for (const [what, args, words] of [
  ["no command", [], /logos check LAWS/],
  ["a command that there isn't", ["fly"], /^There is no command `fly`\. The commands are check, start, run, try, state, change/],
  ["a command with a slip", ["chekc", LAWS], /There is no command `chekc`\. Did you mean `check`\?/],
  ["an option that there isn't", ["check", LAWS, "--fast"], /^Unknown option '--fast'\n\nlogos check LAWS/],
  ["an option with a slip", ["check", LAWS, "--sides", "64"], /Unknown option '--sides'\. Did you mean --side\?/],
  ["nothing about how long", ["run", LAWS, RECIPE], /The number of steps is missing\.\n\nlogos run LAWS/],
  ["nothing about where the state goes", ["run", LAWS, RECIPE, "10"], /Where should the state go\?/],
  ["a state that is none", ["run", LAWS, LAWS, "10", at("none.safetensors")], /This is no state/],
  ["a size that no world has", ["check", LAWS, "--side", "300"], /^A world can have 32, 64, .* and not 300\.$/m],
  [
    "a recipe for a size that no world has",
    ["start", LAWS, at("odd.json"), at("none.safetensors")],
    /^A world can have 32, 64, .* and not 300\.$/m,
  ],
  [
    "a recipe that says nothing",
    ["start", LAWS, at("empty.mjs"), at("none.safetensors")],
    /empty\.mjs should say what the first state is like/,
  ],
  ["a file that there isn't", ["check", "nowhere.logos"], /no such file/],
  ["a side that is no number", ["check", LAWS, "--side", "big"], /--side should be a whole number, and is big/],
  ["a knob that there isn't", ["check", LAWS, "--set", "turn=1"], /The laws have no knob `turn`\. Did you mean `turns`\?/],
  [
    "a knob that stands outside",
    ["check", LAWS, "--set", "turns=3"],
    /The knob `turns` stands at 300%, and it goes from 1% to 50%/,
  ],
  ["a knob without a value", ["check", LAWS, "--set", "turns"], /--set takes KNOB=VALUE, and here is turns/],
  ["a knob in a change of laws", ["change", LAWS, "--set", "turns=1"], /Where a knob stands isn't said by laws/],
  ["nothing to change", ["change", LAWS], /What is to be changed/],
  ["a line without a new one", ["change", LAWS, "--line", "has water"], /--line takes "OLD => NEW"/],
  [
    "a line that begins with an arrow",
    ["change", LAWS, "--line", "-> snow at 1 =>"],
    /There is no line `-> snow at 1`. Line 23 is/,
  ],
] as [string, string[], RegExp][])
  test(`${what}: that is said`, async () => {
    const { code, out, err } = await logos(...args);
    assert.notEqual(code, 0);
    assert.match(out + err, words);
    assert.ok(!/^ {4}at /m.test(err), err);
  });
