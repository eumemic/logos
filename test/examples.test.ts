// The README and the examples: everything in them has to work as it stands there. Needs a graphics card.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { compile, Mistakes } from "../src/compile.ts";
import * as logos from "../src/index.ts";
import * as forNode from "../src/node.ts";
import { resized, start } from "../src/start.ts";
import { read } from "../src/state.ts";

const ROOT = join(import.meta.dirname, ".."),
  text = (file: string) => readFileSync(join(ROOT, file), "utf8"),
  folder = mkdtempSync(join(tmpdir(), "logos-examples-")),
  README = text("README.md"),
  /** All examples of a language in it. */
  blocks = (language: string) =>
    [...README.matchAll(/^```(\w*)\n([^]*?)^```/gm)].filter((m) => m[1] === language).map((m) => m[2]),
  run = (args: string[], cwd = ROOT) =>
    new Promise<string>((done, fail) =>
      execFile(process.execPath, args, { cwd }, (e, out, err) => (e ? fail(new Error(`${args}: ${err}`)) : done(out))),
    ),
  /** For a program of its own: Logos comes from src/ under the names that somebody uses who has installed it, so that no test runs what was built some time ago. */
  names = `import { registerHooks } from "node:module";
    const from = ${JSON.stringify(pathToFileURL(join(ROOT, "src/")).href)},
      here = { "@eumemic/logos": "index.ts", "@eumemic/logos/node": "node.ts", "../dist/index.js": "index.ts" };
    registerHooks({ resolve: (name, context, next) => next(here[name] ? from + here[name] : name, context) });`,
  first = (program: string) => ["--import", `data:text/javascript,${encodeURIComponent(program)}`];

test("README: its laws, its program and its page are those in examples/", () => {
  assert.equal(blocks("")[0], text("examples/haste.logos"));
  assert.deepEqual(blocks("js"), [text("examples/run.mjs")]);
  assert.deepEqual(blocks("html"), [text("examples/page.html")]);
  // GitHub has room for so many signs in a line. What is wider is cut off there
  for (const line of ["", "sh", "js", "html"].flatMap(blocks).join("").split("\n")) assert.ok(line.length <= 104, line);
});
test("README: Logos says about the mistake in it what stands there", () => {
  const told = blocks("")
      .find((b) => b.startsWith("line "))!
      .trimEnd(),
    [, line, wrong] = told.match(/^line (\d+): .*\n(.*)\n/)!,
    laws = text("examples/haste.logos").split("\n");
  laws[Number(line) - 1] = wrong;
  assert.throws(
    () => compile(laws.join("\n")),
    (e: Error) => e instanceof Mistakes && (assert.equal(e.message, told), true),
  );
});
test("README: everybody gets the numbers that stand there", async () => {
  const rows = (all: string) => all.split("\n").filter((l) => /^ *(step|cells|grass|age|energy|haste) .*\d/.test(l)),
    numbers = (row: string) => row.trim().split(/\s+/).slice(0, 4), // the name, and the first three moments
    told = blocks("").find((b) => b.startsWith("step "))!,
    out = await run([join(ROOT, "src/cli.ts"), ...TRY, "--at", "100,600,2000", "--no-dark", "--out", folder]);
  assert.ok(rows(told).length === 6);
  assert.deepEqual(rows(told).map(numbers), rows(out).map(numbers));
});
const COMMANDS = blocks("sh").flatMap((b) => b.split("\n").filter((l) => l.startsWith("npx logos "))),
  /** The words of a command, as a shell takes them apart. */
  words = (command: string) => [...command.matchAll(/"([^"]*)"|\S+/g)].map((m) => m[1] ?? m[0]).slice(2),
  TRY = words(COMMANDS.find((c) => c.startsWith("npx logos try"))!).filter((w, k, all) => ![w, all[k - 1]].includes("--out"));
// (with fewer steps, because cards made of software are slow)
test("README: its commands do something, one after the other", async () => {
  assert.ok(COMMANDS.length > 5);
  for (const command of COMMANDS) {
    const args = words(command).map((w) => (w.startsWith("out") ? join(folder, w) : w === "1000" ? "50" : w)),
      out = await run([join(ROOT, "src/cli.ts"), ...args, ...(args[0] === "try" ? ["--steps", "100", "--no-dark"] : [])]);
    assert.ok(out.length > 20, `${command} said only: ${out}`);
  }
  assert.equal(read(readFileSync(join(folder, "out/later.safetensors"))).time, 50);
});
test("README: what it links to and what it names is there", () => {
  for (const [, to] of README.matchAll(/\]\((?!https?:)([^)#]+)\)/g)) assert.ok(existsSync(join(ROOT, to)), to);
  const functions = { ...logos, ...forNode };
  for (const [, name] of README.matchAll(/`(\w+)(?=\(|` \(from| lets a small world)/g))
    assert.equal(typeof functions[name as keyof typeof functions], "function", name);
  assert.match(README, new RegExp(`has ${readdirSync(join(ROOT, "worlds")).filter((f) => f.endsWith(".logos")).length} worlds`));
});

for (const file of readdirSync(join(ROOT, "examples")).filter((f) => extname(f) === ".logos"))
  test(`examples/${file}: right laws, with a first state`, async () => {
    const name = join(ROOT, "examples", file.slice(0, -6)),
      recipe = existsSync(`${name}.start.json`)
        ? JSON.parse(readFileSync(`${name}.start.json`, "utf8"))
        : (await import(pathToFileURL(`${name}.start.js`).href)).default,
      small = resized(recipe, 64),
      compiled = compile(text(`examples/${file}`), small);
    assert.deepEqual(compiled.notes, []);
    assert.ok(start(compiled, small).cells > 0);
  });
test("examples/run.mjs", async () => {
  // With fewer steps
  const program = text("examples/run.mjs"),
    short = program.replace("world.go(1000)", "world.go(20)");
  assert.notEqual(program, short);
  writeFileSync(join(folder, "run.mjs"), short);
  copyFileSync(join(ROOT, "examples/haste.logos"), join(folder, "haste.logos"));
  const out = await run([...first(names), "run.mjs"], folder);
  assert.match(out, /^step 20: [1-9]\d* cells, haste 0\.\d\d\n/);
  assert.equal(out.trim().split("\n").length, 5);
  assert.deepEqual([...readFileSync(join(folder, "haste.png")).subarray(1, 4)], [80, 78, 71]);
  assert.equal(read(readFileSync(join(folder, "haste.safetensors"))).time, 100);
});
test("examples/page.html: draws, in a page that is as strict as those of browsers", async () => {
  const [, script] = text("examples/page.html").match(/<script type="module">\n([^]*)<\/script>/)!,
    // What a page has and Node hasn't. A canvas that nobody has configured can't be drawn on; after three pictures it is looked at
    page = `${names}
      import { readFileSync } from "node:fs";
      import { create, globals } from ${JSON.stringify(import.meta.resolve("webgpu"))};
      Object.assign(globalThis, globals);
      let how = null, picture = null, pictures = 0;
      const context = {
          configure: (o) => (how = o),
          getCurrentTexture() {
            if (!how) throw new Error("context is not configured");
            const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
            return (picture = how.device.createTexture({ size: [1024, 1024], format: how.format, usage }));
          },
        },
        canvas = { width: 1024, height: 1024, getContext: (kind) => (kind === "webgpu" ? context : null) },
        gpu = create([]);
      const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true });
      define("navigator", { gpu: { requestAdapter: (o) => gpu.requestAdapter(o), getPreferredCanvasFormat: () => "bgra8unorm" } });
      define("document", { querySelector: (q) => (q === "canvas" ? canvas : null), body: {} });
      define("fetch", async (file) => ({ text: async () => readFileSync(${JSON.stringify(join(ROOT, "examples"))} + "/" + file, "utf8") }));
      define("requestAnimationFrame", async (next) => {
        if (++pictures < 3) return setTimeout(next, 0);
        const { device } = how, to = device.createBuffer({ size: 4 * 1024 * 1024, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), c = device.createCommandEncoder();
        c.copyTextureToBuffer({ texture: picture }, { buffer: to, bytesPerRow: 4096 }, [1024, 1024]);
        device.queue.submit([c.finish()]);
        await to.mapAsync(GPUMapMode.READ);
        const colours = new Set(new Uint32Array(to.getMappedRange()));
        console.log(colours.size + " colours");
        process.exit(0);
      });`;
  writeFileSync(join(folder, "page.mjs"), script);
  const out = await run([...first(page), "page.mjs"], folder);
  assert.ok(Number(out.match(/^(\d+) colours/)?.[1]) > 20, out);
});
test("examples/serve.mjs: hands out the page and what it needs, and nothing else", async (t) => {
  const server = spawn(process.execPath, [join(ROOT, "examples/serve.mjs"), "0"], { stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => server.kill());
  const address = String(await new Promise((said) => server.stdout.once("data", said))).trim(),
    status = async (path: string) => (await fetch(new URL(path, address))).status;
  assert.equal(await (await fetch(address)).text(), text("examples/page.html"));
  assert.equal((await fetch(new URL("/", address))).url, address);
  assert.deepEqual(await Promise.all(["haste.logos", "/worlds/3290.logos"].map(status)), [200, 200]);
  assert.deepEqual(await Promise.all(["/package.json", "/.git/config", "/dist/..%2fpackage.json"].map(status)), [404, 404, 404]);
});
