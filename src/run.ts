// Runs a world on a graphics card, in a browser or wherever else there is WebGPU.
//
// A step: all cells live (first all say what they want and put down what others may see: ask, and ask_2, ask_3 ... if that depends on what others have put down; then live), those that are ready divide (split), words of a soup are stirred,
// time goes on by one, and the places change (change, spread). At the end nothing is left over that would have to be kept beside the state.
//
// One lane of the card does a whole cell. The cells lie one behind the other, new ones at the end, and every SORT steps they are sorted by where they are, so that those close to each other also lie close in memory: then a card has to fetch much
// less. Neither the order of cells nor when they are sorted changes anything in the world.
import type { Compiled } from "./compile.ts";
import { roundUp } from "./places.ts";
import { check, fromCard, toCard } from "./state.ts";
import type { State } from "./state.ts";

const SORT = 16,
  AHEAD = 16; // so many steps go to the card at once

export interface View {
  target: GPUTextureView;
  width: number;
  height: number;
  /** The middle of the picture: how far from the left and from the top of the world, from 0 to 1. */
  x: number;
  y: number;
  /** 1: the world fills the picture, 2: half of it. */
  zoom: number;
}
export interface World {
  /** How many steps the world has made. */
  readonly time: number;
  readonly seed: number;
  /** Lets the world go on. The card does it by itself: device.queue.onSubmittedWorkDone() says when it is done. */
  step(many: number): void;
  /** How many cells live. */
  count(): Promise<number>;
  /** Everything that is there now. */
  state(): Promise<State>;
  /** Draws the world. Only if it was opened with a `format`. */
  draw(view: View): void;
  /** How many milliseconds each part of a step takes on the average, if the card can tell. */
  readonly parts: Record<string, number>;
  /** Gives back the memory. */
  close(): void;
}
export interface Options {
  device: GPUDevice;
  compiled: Compiled;
  state: State;
  /** What all chance is drawn from; if it is missing, that of the state, or any. */
  seed?: number | null;
  /** false: genes are copied without mistakes, whatever the laws say about them. */
  mutations?: boolean;
  /** The format of the pictures that it is to draw, if any. */
  format?: GPUTextureFormat | null;
}

export async function open({ device, compiled, state, seed, mutations = true, format = null }: Options): Promise<World> {
  check(compiled, state);
  const U = GPUBufferUsage,
    q = device.queue,
    { about, files } = compiled,
    n = about.cells,
    squares = about.side ** 2,
    luck = (seed ?? state.seed ?? Math.floor(2 ** 32 * Math.random())) >>> 0;

  // --- memory
  const settings = Uint32Array.from(about.settings),
    STRIDE = 256 * Math.ceil(settings.byteLength / 256);
  settings[1] = luck;
  if (!mutations) settings[2] = 0xbf800000; // -1
  const buffer = (size: number, usage: number) => device.createBuffer({ size, usage }),
    inUse = U.STORAGE | U.COPY_DST | U.COPY_SRC,
    size = (name: string) => (name === "settings" ? (AHEAD + 1) * STRIDE : about.sizes[name]),
    B: Record<string, GPUBuffer> = Object.fromEntries(
      about.buffers.map((name) => [name, buffer(size(name), name === "settings" ? U.UNIFORM | U.COPY_DST : inUse)]),
    ),
    { still } = about,
    TWO = still ? [] : ["cells", "state", "genes"], // cells are sorted from one room into another, unless they stay where they are
    drawn = buffer(64, U.INDIRECT | U.COPY_DST | U.STORAGE); // how many places are to be drawn, and how many groups of lanes the passes over cells and over births need (see `order` in texts.ts)
  for (const name of TWO) B[name + "_"] = buffer(size(name), inUse);
  let room: 0 | 1 = 0, // in which of the two rooms the cells are
    side: 0 | 1 = 0, // in which of the two waters is what lies at places now: `water` or `next`
    time = state.time,
    sent = 0;
  const cellsIn = (r: 0 | 1, name: string) => B[r && !still ? name + "_" : name],
    waterIn = (s: 0 | 1) => (s ? B.next : B.water);
  {
    const m = toCard(compiled, state, luck);
    q.writeBuffer(B.cells, 0, m.cells);
    q.writeBuffer(B.state, 0, m.state);
    q.writeBuffer(B.genes, 0, m.genes);
    q.writeBuffer(B.water, 0, m.water);
    q.writeBuffer(B.next, 0, m.water);
    if (m.soup) q.writeBuffer(B.soup, 0, m.soup);
    const many = state.cells;
    q.writeBuffer(B.list, 0, new Uint32Array([0, many, many, 0, 0, 0, n - many]));
    if (still)
      q.writeBuffer(
        B.list,
        4 * still.free,
        Uint32Array.from({ length: n - many }, (_, k) => n - 1 - k),
      ); // those at the end of the list are used first
    q.writeBuffer(drawn, 0, new Uint32Array([4, many, 0, 0, Math.ceil(many / 64), 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0]));
  }

  // --- programs
  const COMPUTE = GPUShaderStage.COMPUTE,
    bindings = (names: string[]) =>
      device.createBindGroupLayout({
        entries: names.map((name, binding) => ({
          binding,
          visibility: COMPUTE,
          buffer:
            name === "settings"
              ? { type: "uniform" as const, hasDynamicOffset: true }
              : { type: name === "water" ? ("read-only-storage" as const) : ("storage" as const) },
        })),
      }),
    bound = (layout: GPUBindGroupLayout, buffers: GPUBuffer[]) =>
      device.createBindGroup({
        layout,
        entries: buffers.map((buffer, binding) => ({
          binding,
          resource: buffer === B.settings ? { buffer, size: settings.byteLength } : { buffer },
        })),
      }),
    living = bindings(about.buffers),
    sorting = bindings(["settings", "list", "drawn", ...TWO, ...TWO]),
    ways = [0, 1] as const;
  /** All buffers in their places, for each room and each of the two waters. */
  const life = ways.map((r) =>
      ways.map((s) =>
        bound(
          living,
          about.buffers.map((name) =>
            TWO.includes(name)
              ? cellsIn(r, name)
              : name === "water"
                ? waterIn(s)
                : name === "next"
                  ? waterIn(s ? 0 : 1)
                  : B[name],
          ),
        ),
      ),
    ),
    order = ways.map((r) =>
      bound(sorting, [B.settings, B.list, drawn, ...TWO.map((x) => cellsIn(r, x)), ...TWO.map((x) => cellsIn(r ? 0 : 1, x))]),
    );
  const modules: Record<string, GPUShaderModule> = {};
  for (const [name, code] of Object.entries(files)) {
    const module = (modules[name] = device.createShaderModule({ code })),
      said = (await module.getCompilationInfo()).messages.find((x) => x.type === "error");
    if (said) throw new Error(`This card's compiler doesn't take the program ${name}: ${said.message} (line ${said.lineNum})`);
  }
  const P: Record<string, GPUComputePipeline> = {},
    plain = device.createPipelineLayout({ bindGroupLayouts: [living] }),
    forOrder = device.createPipelineLayout({ bindGroupLayouts: [sorting] });
  await Promise.all(
    Object.entries(about.passes).map(async ([entryPoint, file]) => {
      if (file === "view") return;
      P[entryPoint] = await device.createComputePipelineAsync({
        layout: file === "order" ? forOrder : plain,
        compute: { module: modules[file], entryPoint },
      });
    }),
  );

  // --- a step
  const watch = await stopwatch(device),
    asks = Array.from({ length: about.asks }, (_, k) => (k ? `ask_${k + 1}` : "ask")),
    onCells = Math.ceil(n / 64),
    onSquares = Math.ceil(squares / (about.fours ? 256 : 64)),
    rows = (many: number): [number, number] => [Math.min(many, 65535), Math.ceil(many / 65535)]; // more than 65,535 groups have to come in rows
  type Pass = GPUComputePassEncoder;
  const CELLS = 16,
    BIRTHS = 32, // where in `drawn` it stands how many groups they need
    EACH = 48; // and that each birth needs one of its own
  const go = (c: Pass, name: string, at: number, x: number, y = 1) => {
      c.setBindGroup(0, life[room][side], [at * STRIDE]);
      c.setPipeline(P[name]);
      c.dispatchWorkgroups(x, y);
    },
    /** The same for as many cells, or births, as there are. In small worlds going through all places is quicker than asking how many are in use. */
    goOver = (c: Pass, name: string, at: number, what: number) => {
      if (onCells < 1000) return go(c, name, at, onCells);
      c.setBindGroup(0, life[room][side], [at * STRIDE]);
      c.setPipeline(P[name]);
      c.dispatchWorkgroupsIndirect(drawn, what);
    },
    tidy = (c: Pass, name: string, at: number, x = 1) => {
      c.setBindGroup(0, order[room], [at * STRIDE]);
      c.setPipeline(P[name]);
      c.dispatchWorkgroups(x);
    };
  /** `at`: which of the settings hold for the cells; for the places it is the next, because time has gone on. */
  function one(enc: GPUCommandEncoder, at: number) {
    watch.part(enc, "ask", (c) => asks.forEach((ask) => goOver(c, ask, at, CELLS)));
    watch.part(enc, "live", (c) => goOver(c, "live", at, CELLS));
    watch.part(enc, "births", (c) => {
      tidy(c, "plan", at);
      goOver(c, "split", at, BIRTHS);
      if (still) {
        c.setPipeline(P.copy);
        c.dispatchWorkgroupsIndirect(drawn, EACH);
      }
      tidy(c, "close", at);
    });
    if (about.soup) watch.part(enc, "stir", (c) => go(c, "stir", at, about.side / 16, about.side / 16));
    if (!still && (time + at + 1) % SORT === 0) {
      watch.rest();
      enc.clearBuffer(B.list, 4 * about.row, 4 * squares);
      watch.part(enc, "sort", (c) => {
        tidy(c, "count", at, onCells);
        tidy(c, "sums", at, Math.ceil(squares / 16384));
        tidy(c, "total", at);
        tidy(c, "places", at, Math.ceil(squares / 16384));
        tidy(c, "shift", at, onCells);
        tidy(c, "sorted", at);
      });
      room = room ? 0 : 1;
    }
    watch.part(enc, "places", (c) => {
      for (let s = 0; s <= about.rounds; s++) {
        go(
          c,
          s ? "spread" : "change",
          at + 1,
          ...rows(!s && about.passes.change === "law" ? Math.ceil(squares / 64) : onSquares),
        );
        side = side ? 0 : 1;
      }
    });
    watch.rest();
    enc.clearBuffer(B.given);
  }
  function step(many: number) {
    while (many > 0) {
      const enc = device.createCommandEncoder(),
        some = Math.min(many, AHEAD);
      for (let k = 0; k <= some; k++) put(k, time + k);
      watch.begin();
      for (let k = 0; k < some; k++) {
        one(enc, k);
        watch.end(enc);
      }
      time += some;
      many -= some;
      sent++;
      q.submit([enc.finish()]);
      watch.read();
    }
  }
  const put = (at: number, t: number) => {
    settings[0] = t;
    q.writeBuffer(B.settings, at * STRIDE, settings);
  };

  // --- what is there
  async function fetched(all: [GPUBuffer, number][]): Promise<ArrayBuffer[]> {
    const enc = device.createCommandEncoder(),
      to = all.map(([from, bytes]) => {
        const b = buffer(Math.max(bytes, 4), U.MAP_READ | U.COPY_DST);
        if (bytes) enc.copyBufferToBuffer(from, 0, b, 0, bytes);
        return b;
      });
    q.submit([enc.finish()]);
    return Promise.all(
      to.map(async (b, k) => {
        await b.mapAsync(GPUMapMode.READ);
        const out = b.getMappedRange().slice(0, all[k][1]);
        b.destroy();
        return out;
      }),
    );
  }
  /** How many divide, how many places are in use, how many cells live ... (see `order` in texts.ts). */
  async function counts() {
    const all = new Uint32Array((await fetched([[B.list, 24]]))[0]);
    if (all[5] && n < (still ? about.most : 1.4 * about.room))
      throw new Error(
        `On this device there is memory for ${n.toLocaleString("en")} cells of this world, and now there are more. So it can't go on here: from now on it would be another world.`,
      );
    if (all[5])
      throw new Error(
        `So many cells were born and died at once that ${all[5]} births found no place in memory. From there on this world isn't the same on every card. Laws under which cells live longer avoid that, or more \`room\`.`,
      );
    return all;
  }
  async function now(): Promise<State> {
    const before = sent;
    let end = (await counts())[1];
    if (sent !== before) end = n; // the world has gone on in the meantime, so all places have to be looked at
    const at = time,
      lies = (name: string): [GPUBuffer, number] => [cellsIn(room, name), (about.sizes[name] / n) * end];
    const [cells, carried, genes, water, soup] = await fetched([
      lies("cells"),
      lies("state"),
      still ? [B.genes, 4 * about.words * roundUp(end, 64)] : lies("genes"),
      [waterIn(side), about.sizes.water],
      ...(about.soup ? [[B.soup, about.sizes.soup] as [GPUBuffer, number]] : []),
    ]);
    return fromCard(
      compiled,
      {
        cells: new Uint32Array(cells),
        state: new Float32Array(carried),
        genes: new Uint32Array(genes),
        water: new Float32Array(water),
        soup: soup ? new Uint32Array(soup) : null,
      },
      { end, time: at, seed: luck },
    );
  }

  const painter = format ? await pictures(format) : null;
  /** Its picture: the ground in the colours of what lies there, and every cell as a disc. */
  async function pictures(format: GPUTextureFormat) {
    const tint = await device.createComputePipelineAsync({
        layout: plain,
        compute: { module: modules.view, entryPoint: "tint" },
      }),
      eye = buffer(32, U.UNIFORM | U.COPY_DST),
      EYE = "struct Eye { at: vec2f, clip: vec2f, size: f32, soft: f32 }; @group(0) @binding(0) var<uniform> eye: Eye;",
      discs = device.createShaderModule({
        code: `${EYE}
struct Cell { place: vec2f, speed: vec2f, energy: f32, age: u32, alive: u32, colour: u32 };
@group(0) @binding(1) var<storage, read> cells: array<Cell>;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) tint: vec3f };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  let c = cells[i]; var o: Out; o.at = vec4f(9.0, 9.0, 9.0, 1.0); if (c.alive == 0u) { return o; }
  let uv = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; let d = c.place / ${about.side}.0 - eye.at;
  o.at = vec4f((d - round(d) + uv * eye.size) * eye.clip, 0.0, 1.0); o.uv = uv; o.tint = unpack4x8unorm(c.colour).rgb; return o; }
@fragment fn fs(o: Out) -> @location(0) vec4f {
  let r = length(o.uv); let a = 1.0 - smoothstep(1.0 - eye.soft, 1.0, r); return vec4f(o.tint * 1.2 * (1.0 - 0.45 * r * r) * a, a); }`,
      }),
      over = { srcFactor: "one", dstFactor: "one-minus-src-alpha" } as const,
      pipe = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: discs, entryPoint: "vs" },
        fragment: { module: discs, entryPoint: "fs", targets: [{ format, blend: { color: over, alpha: over } }] },
        primitive: { topology: "triangle-strip" },
      }),
      seen = (p: GPURenderPipeline, resources: GPUBindingResource[]) =>
        device.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: resources.map((resource, binding) => ({ binding, resource })),
        }),
      cells = ways.map((r) => seen(pipe, [{ buffer: eye }, { buffer: cellsIn(r, "cells") }]));
    let ground: { paint: GPUComputePipeline; back: GPURenderPipeline; onto: GPUBindGroup; seen: GPUBindGroup } | null = null;
    if (about.ground) {
      const texture = device.createTexture({
          size: [about.side, about.side],
          format: "rgba8unorm",
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        }),
        its = device.createBindGroupLayout({
          entries: [{ binding: 0, visibility: COMPUTE, storageTexture: { access: "write-only", format: "rgba8unorm" } }],
        }),
        module = device.createShaderModule({
          code: `${EYE} @group(0) @binding(1) var picture: texture_2d<f32>; @group(0) @binding(2) var smooth_: sampler;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) v: u32) -> Out {
  let c = vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0; let d = eye.at + c / eye.clip; return Out(vec4f(c, 0.0, 1.0), d); }
@fragment fn fs(o: Out) -> @location(0) vec4f { return vec4f(textureSampleLevel(picture, smooth_, o.uv, 0.0).rgb, 1.0); }`,
        }),
        back = await device.createRenderPipelineAsync({
          layout: "auto",
          vertex: { module, entryPoint: "vs" },
          fragment: { module, entryPoint: "fs", targets: [{ format }] },
        }),
        sampler = device.createSampler({
          magFilter: "linear",
          minFilter: "linear",
          addressModeU: "repeat",
          addressModeV: "repeat",
        });
      ground = {
        paint: await device.createComputePipelineAsync({
          layout: device.createPipelineLayout({ bindGroupLayouts: [living, its] }),
          compute: { module: modules.view, entryPoint: "paint" },
        }),
        back,
        onto: device.createBindGroup({ layout: its, entries: [{ binding: 0, resource: texture.createView() }] }),
        seen: seen(back, [{ buffer: eye }, texture.createView(), sampler]),
      };
    }
    return ({ target, width, height, x, y, zoom }: View) => {
      const span = Math.min(width, height) * zoom,
        size = Math.max(about.radius / about.side, 0.9 / span),
        enc = device.createCommandEncoder();
      put(0, time);
      q.writeBuffer(
        eye,
        0,
        new Float32Array([x, y, (2 * span) / width, (-2 * span) / height, size, Math.min(0.9, 1.5 / (size * span)), 0, 0]),
      );
      const c = enc.beginComputePass();
      c.setBindGroup(0, life[room][side], [0]);
      c.setPipeline(tint);
      c.dispatchWorkgroups(onCells);
      if (ground) {
        c.setPipeline(ground.paint);
        c.setBindGroup(1, ground.onto);
        c.dispatchWorkgroups(about.side / 16, about.side / 16);
      }
      c.end();
      const r = enc.beginRenderPass({
        colorAttachments: [{ view: target, clearValue: [0.016, 0.018, 0.03, 1], loadOp: "clear", storeOp: "store" }],
      });
      if (ground) {
        r.setPipeline(ground.back);
        r.setBindGroup(0, ground.seen);
        r.draw(3);
      }
      r.setPipeline(pipe);
      r.setBindGroup(0, cells[room]);
      r.drawIndirect(drawn, 0);
      r.end();
      q.submit([enc.finish()]);
    };
  }

  return {
    get time() {
      return time;
    },
    seed: luck,
    step,
    count: async () => (await counts())[2],
    state: now,
    draw(view) {
      if (!painter) throw new Error("This world was opened without a format for pictures.");
      painter(view);
    },
    get parts() {
      return watch.parts;
    },
    close() {
      for (const b of [...Object.values(B), drawn]) b.destroy();
    },
  };
}

/** While a world runs, the card times one step in half a second, each part by itself, if it can do that. For this the step is made in more passes than usual; nothing else is different. */
async function stopwatch(device: GPUDevice) {
  const EVERY = 500,
    MOST = 8,
    spent: Record<string, [number, number]> = {};
  let set: GPUQuerySet | null = null,
    buffer: GPUBuffer | null = null,
    names: string[] | null = null, // of the parts, while a step is timed
    pass: GPUComputePassEncoder | null = null, // the one that all parts of a step share, while none is timed
    told: GPUBuffer | null = null,
    due = 0;
  if (device.features.has("timestamp-query")) {
    set = device.createQuerySet({ type: "timestamp", count: 2 * MOST });
    buffer = device.createBuffer({ size: 16 * MOST, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  }
  let asked: string[] = [];
  return {
    begin() {
      if (!set || told || performance.now() < due) return;
      names = [];
      due = performance.now() + EVERY;
    },
    /** A part of a step. All parts share a pass, unless they are timed. */
    part(enc: GPUCommandEncoder, name: string, what: (c: GPUComputePassEncoder) => void) {
      if (!names) return what((pass ??= enc.beginComputePass()));
      const k = names.push(name) - 1,
        own = enc.beginComputePass({
          timestampWrites: { querySet: set!, beginningOfPassWriteIndex: 2 * k, endOfPassWriteIndex: 2 * k + 1 },
        });
      what(own);
      own.end();
    },
    /** Before something is done that isn't a calculation. */
    rest() {
      pass?.end();
      pass = null;
    },
    /** The timed step is over. */
    end(enc: GPUCommandEncoder) {
      if (!names) return;
      asked = names;
      names = null;
      told = device.createBuffer({ size: 16 * asked.length, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      enc.resolveQuerySet(set!, 0, 2 * asked.length, buffer!, 0);
      enc.copyBufferToBuffer(buffer!, 0, told, 0, told.size);
    },
    /** Fetches the times, once the card has them. */
    read() {
      const from = told;
      if (!from || from.mapState !== "unmapped") return;
      from
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const v = new BigUint64Array(from.getMappedRange());
          asked.forEach((name, k) => {
            const start = k && v[2 * k - 1] > v[2 * k] ? v[2 * k - 1] : v[2 * k], // some cards say that a pass has begun while it still waits for the one before it
              ms = Number(v[2 * k + 1] - start) / 1e6;
            if (!(ms >= 0 && ms < 5000)) return;
            const s = (spent[name] ??= [0, 0]);
            s[0] += ms;
            s[1]++;
          });
        })
        .catch(() => {})
        .finally(() => {
          from.destroy();
          told = null;
        });
    },
    get parts() {
      return Object.fromEntries(Object.entries(spent).map(([k, [ms, n]]) => [k, ms / n]));
    },
  };
}
