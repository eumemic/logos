// The same as marks.ts with wgpu, the WebGPU of Firefox: another compiler for WGSL (Naga) than in Chrome and Node (Tint) or in Safari. Deno has wgpu inside.
// usage: deno run --no-check --allow-read --allow-env --allow-sys --unstable-webgpu test/deno.ts [WORLD ...]
import { readFileSync } from "node:fs";
import { compile } from "../src/compile.ts";
import { lawsOf, recipeOf, WORLDS } from "./help.ts";
import { alsoLarge, suite } from "./suite.ts";

const names = process.argv.slice(2).filter((n) => WORLDS.includes(n)),
  worlds = await Promise.all(
    (names.length ? names : WORLDS).map(async (name) => ({ name, laws: lawsOf(name), recipe: await recipeOf(name) })),
  ),
  marks = JSON.parse(readFileSync(`${import.meta.dirname}/marks.json`, "utf8")),
  adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }),
  needs: Record<string, number> = {};
if (!adapter) throw new Error("There is no graphics card here that wgpu can use.");
for (const { laws } of worlds)
  for (const [k, v] of Object.entries(compile(laws, { side: 512 }).about.needs)) needs[k] = Math.max(needs[k] ?? 0, v);
// One device for everything: on some computers a second one finds no memory, because wgpu doesn't give back that of the first
const device = await adapter.requestDevice({ requiredLimits: needs });
device.addEventListener("uncapturederror", (e) =>
  console.log("error:", (e as GPUUncapturedErrorEvent).error.message.slice(0, 500)),
);
device.destroy = () => undefined;
const { vendor, architecture, description } = adapter.info;
console.log("wgpu,", [vendor, architecture, description].filter(Boolean).join(", "));
const { same, other } = await suite({ worlds: alsoLarge(worlds), marks, device: async () => device, say: console.log });
console.log(`${same} the same, ${other} different`);
process.exit(other ? 1 : 0);
