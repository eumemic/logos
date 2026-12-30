// Worlds without a browser: opens them on this computer's graphics card, with Google's own WebGPU for Node.
import { begin } from "./begin.ts";
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";
import { open } from "./run.ts";
import type { World } from "./run.ts";
import { start } from "./start.ts";
import type { Recipe } from "./start.ts";
import type { State } from "./state.ts";

let gpu: Promise<GPU> | null = null,
  adapter: GPUAdapter | null = null;
/** No world can run here: there is no card, or nothing that gets at it. */
export class NoCard extends Error {}
/** Loads the package webgpu. It is large, and only worlds that run on a card here need it: laws, first states, pictures and pages do without. So it can be left out, and nobody asks for it before a card is wanted. */
async function wake(): Promise<GPU> {
  const { create, globals } = await import("webgpu").catch((e: NodeJS.ErrnoException) => {
    throw new NoCard(
      e.code === "ERR_MODULE_NOT_FOUND"
        ? "To run worlds here, Logos needs the package webgpu, and that isn't installed: npm install webgpu"
        : `The package webgpu can't be loaded on this computer (${process.platform}, ${process.arch}): ${e.message.split("\n")[0]}`,
    );
  });
  Object.assign(globalThis, globals);
  return create([
    // On NVIDIA cards under Linux, checking every indirect call takes ten times as long as the steps themselves. (Whoever changes programs there should let it check: CHECKED=1)
    ...(process.platform === "linux" && !process.env.CHECKED ? ["enable-dawn-features=skip_validation"] : []),
    // One of several cards: a part of its name
    ...(process.env.CARD ? [`adapter=${process.env.CARD}`] : []),
  ]);
}
const WANTED = [
  "maxStorageBuffersPerShaderStage",
  "maxStorageBufferBindingSize",
  "maxBufferSize",
  "maxComputeWorkgroupStorageSize",
  "maxComputeInvocationsPerWorkgroup",
  "maxComputeWorkgroupSizeX",
] as const;

/** This computer's graphics card. */
export async function card(): Promise<{ adapter: GPUAdapter; name: string }> {
  // What it makes has to be kept: without that the card goes away
  gpu ??= wake();
  adapter = await (await gpu).requestAdapter({ powerPreference: "high-performance" }).catch((e: Error) => {
    throw new NoCard(e.message); // there is none of this name, and it says which ones there are
  });
  if (!adapter)
    throw new NoCard(
      "There is no graphics card here that WebGPU can use. Under Linux it needs a driver for Vulkan. Without a card, small worlds can live on the processor: openSlowly in @eumemic/logos/node.",
    );
  const { vendor, architecture, description } = adapter.info;
  return { adapter, name: [vendor, architecture, description].filter(Boolean).join(", ") };
}
export async function device(needs: Record<string, number> = {}): Promise<GPUDevice> {
  const { adapter } = await card();
  for (const [k, v] of Object.entries(needs)) {
    const has = adapter.limits[k as (typeof WANTED)[number]];
    if (has < v) throw new NoCard(`This card offers ${k} of ${has}, and the world needs ${v}.`);
  }
  return adapter.requestDevice({
    requiredLimits: Object.fromEntries(WANTED.map((k) => [k, adapter.limits[k]])),
    requiredFeatures: adapter.features.has("timestamp-query") ? ["timestamp-query"] : [],
  });
}

export interface NodeWorld extends World {
  /** Goes so many steps on and waits until they are done. */
  go(many: number): Promise<void>;
  /** The world as a picture: width x height points, 4 bytes each. */
  picture(width?: number, height?: number, view?: { x: number; y: number; zoom: number }): Promise<Uint8Array>;
  /** What the card has said against it. */
  errors: string[];
}
export interface NodeOptions {
  compiled: Compiled;
  state: State;
  seed?: number | null;
  mutations?: boolean;
  /** Is it to draw pictures? */
  pictures?: boolean;
  /** A card that is open already, for many worlds one after the other. It stays open when the world is closed. */
  on?: GPUDevice;
}
/** Opens a world on this computer's card. */
export async function openHere({
  compiled,
  state,
  seed = null,
  mutations = true,
  pictures = false,
  on,
}: NodeOptions): Promise<NodeWorld> {
  const d = on ?? (await device(compiled.about.needs)),
    errors: string[] = [];
  d.onuncapturederror = (e) => {
    if (errors.length < 5) errors.push(e.error.message.slice(0, 500));
  };
  const world = await open({ device: d, compiled, state, seed, mutations, format: pictures ? "rgba8unorm" : null });
  return Object.assign(Object.create(world, { time: { get: () => world.time }, parts: { get: () => world.parts } }) as World, {
    errors,
    async go(many: number) {
      // In pieces, so that the card is never asked for too much at once
      for (; many > 0; many -= 48) {
        world.step(Math.min(48, many));
        await d.queue.onSubmittedWorkDone();
      }
    },
    async picture(width = 512, height = width, view = { x: 0.5, y: 0.5, zoom: 1 }) {
      const texture = d.createTexture({
          size: [width, height],
          format: "rgba8unorm",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        }),
        row = Math.ceil((4 * width) / 256) * 256,
        to = d.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      world.draw({ target: texture.createView(), width, height, ...view });
      const enc = d.createCommandEncoder();
      enc.copyTextureToBuffer({ texture }, { buffer: to, bytesPerRow: row }, [width, height]);
      d.queue.submit([enc.finish()]);
      await to.mapAsync(GPUMapMode.READ);
      const a = new Uint8Array(to.getMappedRange()),
        out = new Uint8Array(4 * width * height);
      for (let y = 0; y < height; y++) out.set(a.subarray(y * row, y * row + 4 * width), 4 * width * y);
      to.destroy();
      texture.destroy();
      return out;
    },
    close() {
      world.close();
      d.onuncapturederror = null;
      if (!on) d.destroy();
    },
  }) as NodeWorld;
}

/** Makes a first state. With `rest`, places are alone for so many steps before the first cells come. */
export async function startHere(laws: string, recipe: Recipe & { rest?: number }, name = "world"): Promise<State> {
  const compiled = compile(laws, { name, side: recipe.side, knobs: recipe.knobs ?? {} });
  const { rest, ...own } = recipe;
  if (!rest) return start(compiled, own);
  const d = await device(compiled.about.needs);
  try {
    return await begin(d, compiled, recipe);
  } finally {
    d.destroy();
  }
}
