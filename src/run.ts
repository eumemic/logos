// Runs a world on a graphics card, in a browser or wherever else there is WebGPU.
//
// A step: all cells live (first all say what they want and put down what others may see: ask, and ask_2, ask_3 ... if that depends on what others have put down; then live), those that are ready divide (split), words of a soup are stirred,
// time goes on by one, and the places change (change, spread). At the end nothing is left over that would have to be kept beside the state.
//
// One lane of the card does a whole cell. The cells lie one behind the other, new ones at the end, and every SORT steps they are sorted by where they are, so that those close to each other also lie close in memory: then a card has to fetch much
// less. Neither the order of cells nor when they are sorted changes anything in the world.
import { forApple } from "./apple.ts";
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";
import { ENTRY, Family, GENERATIONS, generationsIn } from "./births.ts";
import { compiledPast, noted } from "./past.ts";
import { roundUp } from "./places.ts";
import { birthsOf, check, fromCard, hasBirths, toCard } from "./state.ts";
import type { State } from "./state.ts";
import { VERSION } from "./version.ts";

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
/** Everything that is there at one moment, kept beside the world, on the card. */
export interface Kept {
  readonly time: number;
  /** The laws under which it goes on, with the knobs as they stand there. */
  readonly compiled: Compiled;
  /** So much memory it takes, on the card and beside it. What it takes beside it is known once `there` is. */
  readonly bytes: number;
  /** Whether it is there. Not if the card had no room for it, or if there were suddenly many more cells than room had been made for: then it is gone already, and the world runs on. Nor if the world had no room for all its cells any more: to that nobody wants to go back. */
  readonly there: Promise<boolean>;
  /** Gives back its memory. */
  drop(): void;
}
export interface World {
  /** How many steps the world has made. */
  readonly time: number;
  readonly seed: number;
  /** Lets the world go on. The card does it by itself: device.queue.onSubmittedWorkDone() says when it is done. */
  step(many: number): void;
  /** How many cells live. */
  count(): Promise<number>;
  /** Everything that is there now. If it can, the state holds births instead of the genes of all cells (births.ts), which makes it much smaller. `genes`: all genes in any case. */
  state(options?: { genes?: boolean }): Promise<State>;
  /** Only some lists of the state, by their names, and the cells in any order: for those who look often. That is no state that a world could go on from. */
  lists(names: string[]): Promise<Pick<State, "side" | "cells" | "time" | "lists">>;
  /** Goes on with other laws, or with knobs that stand elsewhere, from the step after the last one, as if it had been opened anew from its state; but the world runs on until the programs are ready, and nothing has to be copied. That works as long as places, cells and genes stay what they are. Otherwise this is refused, and nothing changes. Says whether it goes on with these: not if somebody has turned it again, or has put it back, before they were ready. `still`: is asked when they are ready; if it says no, nothing changes either. */
  turn(compiled: Compiled, still?: () => boolean): Promise<boolean>;
  /** Keeps what is there now, without making anybody wait. */
  keep(): Kept;
  /** The world goes on from there, as if nothing had happened since. Nobody has to wait for that either. As often as one likes, in any order; only to what this same world has kept. Whoever doesn't wait for `there` before that hears from `count` and `state` if it wasn't. */
  back(to: Kept): void;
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

/** So large the disc of a cell can be at most, in points from its middle to its edge, if so many cells are drawn: all discs together never cover more than four billion points. Otherwise very many cells at one place, seen from close by, would keep a card busy for a minute with a single picture. Whoever looks closer than that sees them smaller than they are. */
export const largestDisc = (cells: number): number => Math.sqrt(4e9 / Math.PI / Math.max(cells, 1));

/** The programs of a world, and how a step goes with them. */
interface Programs {
  files: Compiled["files"];
  /** Each pass of a step by its name. */
  P: Record<string, GPUComputePipeline>;
  /** Those in which cells say what they want. */
  asks: string[];
  /** Those in which squares tell each other something before places change. */
  shares: string[];
  rounds: number;
  /** Whether places change by a pass that looks at each square by itself. */
  law: boolean;
  /** How much of `given` has to be empty when a step begins (About). */
  empty?: number;
}
export async function open({ device, compiled, state, seed, mutations = true, format = null }: Options): Promise<World> {
  check(compiled, state);
  // Cells that are sorted now and then need all their genes. (No such state comes from here, but another version may have drawn the line elsewhere)
  if (hasBirths(state) && !compiled.about.still) state = await allGenes(device, compiled, state);
  const U = GPUBufferUsage,
    q = device.queue,
    { about } = compiled,
    n = about.cells,
    squares = about.side ** 2,
    luck = (seed ?? state.seed ?? Math.floor(2 ** 32 * Math.random())) >>> 0,
    its = device.adapterInfo,
    /** Whether it may be one of Apple's cards. (Firefox doesn't say whose it is, and Deno says 0) */
    apples =
      !its?.vendor || its.vendor === "0" || /apple/i.test([its.vendor, its.architecture, its.device, its.description].join(" ")),
    /** A program as this card gets it. */
    shader = (code: string) => device.createShaderModule({ code: apples ? forApple(code) : code });

  // --- memory
  const settingsOf = (its: Compiled) => {
    const all = Uint32Array.from(its.about.settings);
    all[1] = luck;
    if (!mutations) all[2] = 0xbf800000; // -1
    return all;
  };
  let settings = settingsOf(compiled);
  const STRIDE = 256 * Math.ceil(settings.byteLength / 256),
    buffer = (size: number, usage: number) => device.createBuffer({ size, usage }),
    inUse = U.STORAGE | U.COPY_DST | U.COPY_SRC,
    size = (name: string) => (name === "settings" ? (AHEAD + 1) * STRIDE : about.sizes[name]),
    B: Record<string, GPUBuffer> = Object.fromEntries(
      about.buffers.map((name) => [name, buffer(size(name), name === "settings" ? U.UNIFORM | U.COPY_DST : inUse)]),
    ),
    { still } = about,
    alive = "live" in about.passes, // are there cells?
    TWO = still ? [] : ["cells", "state", "genes"], // cells are sorted from one room into another, unless they stay where they are
    drawn = buffer(64, U.INDIRECT | inUse); // how many places are to be drawn, and how many groups of lanes the passes over cells and over births need (see `order` in texts.ts)
  for (const name of TWO) B[name + "_"] = buffer(size(name), inUse);
  let room: 0 | 1 = 0, // in which of the two rooms the cells are
    side: 0 | 1 = 0, // in which of the two waters is what lies at places now: `water` or `next`
    time = state.time,
    sent = 0; // goes up with everything that changes what lies there
  const cellsIn = (r: 0 | 1, name: string) => B[r && !still ? name + "_" : name],
    waterIn = (s: 0 | 1) => (s ? B.next : B.water);
  const arrival = toCard(compiled, state, luck);
  {
    const { cells, state: carried, genes, water, soup, at, top } = arrival,
      many = at.length;
    q.writeBuffer(B.cells, 0, cells);
    q.writeBuffer(B.state, 0, carried);
    q.writeBuffer(B.genes, 0, genes);
    q.writeBuffer(B.water, 0, water);
    q.writeBuffer(B.next, 0, water);
    if (soup) q.writeBuffer(B.soup, 0, soup);
    q.writeBuffer(B.list, 0, new Uint32Array([0, top, many, top, 0, 0, n - many]));
    if (still) {
      const free: number[] = []; // the lowest are at the end of the list, because that is where one begins to take them
      for (let p = n - 1; p >= 0; p--) if (p >= top || !cells[8 * p + 6]) free.push(p);
      q.writeBuffer(B.list, 4 * still.free, Uint32Array.from(free));
    }
    q.writeBuffer(drawn, 0, new Uint32Array([4, top, 0, 0, Math.ceil(top / 64), 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0]));
    // All of this lies on the card now. Whoever opens many worlds one after the other would run out of memory if each of them held on to it
    const none = new Uint32Array(0);
    Object.assign(arrival, { cells: none, state: new Float32Array(0), genes: none, water: new Float32Array(0), soup: null });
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
  const land = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: COMPUTE, storageTexture: { access: "write-only", format: "rgba8unorm" } }],
    }), // the picture of the ground
    plain = device.createPipelineLayout({ bindGroupLayouts: [living] }),
    forOrder = device.createPipelineLayout({ bindGroupLayouts: [sorting] }),
    forLand = device.createPipelineLayout({ bindGroupLayouts: [living, land] });
  /** The programs of laws, ready to run. What is the same as in those `before` isn't made again. */
  async function ready({ files, about }: Compiled, before?: Programs): Promise<Programs> {
    const modules: Record<string, GPUShaderModule> = {},
      P: Record<string, GPUComputePipeline> = {},
      old = (file: string) => before?.files[file] === files[file];
    for (const [name, code] of Object.entries(files)) {
      if (old(name)) continue;
      const module = (modules[name] = shader(code)),
        said = (await module.getCompilationInfo()).messages.find((x) => x.type === "error");
      if (said) throw new Error(`This card's compiler doesn't take the program ${name}: ${said.message} (line ${said.lineNum})`);
    }
    await Promise.all(
      Object.entries(about.passes).map(async ([entryPoint, file]) => {
        if (file === "view" && !format) return;
        P[entryPoint] = old(file)
          ? before!.P[entryPoint]
          : await device.createComputePipelineAsync({
              layout: file === "order" ? forOrder : entryPoint === "paint" ? forLand : plain,
              compute: { module: modules[file], entryPoint },
            });
      }),
    );
    return {
      ...{ files, P, rounds: about.rounds, law: about.passes.change === "law", empty: about.empty },
      asks: Array.from({ length: about.asks }, (_, k) => (k ? `ask_${k + 1}` : "ask")),
      shares: Object.keys(about.passes).filter((name) => name.startsWith("share")),
    };
  }
  let programs = await ready(compiled);

  // --- births: what cells inherit follows from them, so whoever wants to keep a state doesn't need all genes (births.ts)
  let family =
    still && about.births && mutations
      ? new Family(arrival.births, arrival.at, { logos: VERSION, ...noted(compiled), seed: luck }, n)
      : null; // (another one whenever the world goes back: what was noted before that is read later, and belongs to the one before)
  if (!family) state = { ...state, lists: {} }; // (nobody needs it any more)
  if (arrival.rounds.length) await workOut();
  /** Works out the genes of all cells again, birth after birth. */
  async function workOut(): Promise<void> {
    const longest = arrival.rounds.reduce((most, { births }) => Math.max(most, births.length), 0),
      pasts = await Promise.all(
        arrival.births.past.map(async (past) => {
          // Of this world its program only gets the genes, which lie as they do here. Settings and births have buffers of their own, because other laws may have put them elsewhere
          const { files, about: its } = compiledPast(past, compiled),
            values = Uint32Array.from(its.settings),
            log = 4 * its.still!.log,
            settings = buffer(values.byteLength, U.UNIFORM | U.COPY_DST),
            list = buffer(log + 4 * longest, U.STORAGE | U.COPY_DST),
            of = { settings, list, genes: B.genes },
            names = ["settings", "list", "genes"] as const,
            at = (name: string) => its.buffers.indexOf(name),
            layout = device.createBindGroupLayout({
              entries: names.map((name) => ({
                binding: at(name),
                visibility: COMPUTE,
                buffer: { type: name === "settings" ? "uniform" : "storage" },
              })),
            });
          if (its.words !== about.words) throw new Error("Under these laws cells have other genes.");
          values[1] = past.seed;
          q.writeBuffer(settings, 0, values);
          return {
            ...{ log, settings, list },
            pipeline: await device.createComputePipelineAsync({
              layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
              compute: { module: shader(files.births), entryPoint: "copy" },
            }),
            group: device.createBindGroup({
              layout,
              entries: names.map((name) => ({ binding: at(name), resource: { buffer: of[name] } })),
            }),
          };
        }),
      );
    for (const { past, births } of arrival.rounds) {
      const { log, list, pipeline, group } = pasts[past];
      q.writeBuffer(list, log, births);
      const enc = device.createCommandEncoder(),
        c = enc.beginComputePass();
      c.setPipeline(pipeline);
      c.setBindGroup(0, group);
      c.dispatchWorkgroups(births.length / ENTRY);
      c.end();
      q.submit([enc.finish()]);
    }
    for (const { settings, list } of pasts) for (const b of [settings, list]) b.destroy();
  }
  /** Buffers that notes of births are read with, until the next ones need them. */
  const pool: GPUBuffer[] = [],
    SPARE = 3;
  let closed = false,
    since = 0, // so many steps have gone since births were read
    reading: Promise<unknown> = Promise.resolve();
  /** What somebody has seen who looked how many cells there are: when that was (the step, and how much had been sent by then), how many lived and how many places were in use, by how much they become more with each step, and how many are born in one. */
  interface Look {
    time: number;
    sent: number;
    living: number;
    top: number;
    grows: number;
    born: number;
  }
  let last: Look = { time, sent, living: arrival.at.length, top: arrival.top, grows: 1, born: 0 };
  function looked(list: Uint32Array, { time, sent }: Pick<Look, "time" | "sent">, before = last): Look {
    const [, top, living, sorted] = list,
      steps = time - before.time,
      look = {
        ...{ time, sent, living, top },
        grows: steps > 0 && before.living ? Math.max((living / before.living) ** (1 / steps), 1) : before.grows,
        born: !still && time % SORT ? (top - sorted) / (time % SORT) : before.born, // (since they were sorted, new ones have only been added)
      };
    if (sent >= last.sent) last = look;
    return look;
  }
  /** For so many cells there has to be room in a copy. Only the card knows how many there are now, so this is what one can expect, and some more. */
  function expected(): number {
    const now = last.living * last.grows ** (time - last.time),
      top = still ? Math.max(last.top, now) : now + last.born * (time % SORT);
    return Math.min(n, Math.ceil(1.15 * top) + 2000);
  }
  /** Copies what the card has noted about births, behind all steps so far. Gives back what is to be done once that has been sent: to read it, one after the other. */
  function note(enc: GPUCommandEncoder): () => void {
    const { log, logs } = still!,
      head = about.row,
      b = pool.pop() ?? buffer(4 * (head + ENTRY * logs), U.MAP_READ | U.COPY_DST),
      steps = since,
      its = family!,
      now = { time, sent };
    enc.copyBufferToBuffer(B.list, 0, b, 0, 4 * head);
    enc.copyBufferToBuffer(B.list, 4 * log, b, 4 * head, 4 * ENTRY * logs);
    enc.clearBuffer(B.list, 4 * 7, 4); // the next ones begin at the front again
    since = 0;
    return () => {
      const there = b.mapAsync(GPUMapMode.READ);
      then(there, () => {
        const all = new Uint32Array(b.getMappedRange()),
          many = all[7];
        if (all[8] || many > logs) its.lost = true;
        if (!its.lost) its.take(all.subarray(head), many);
        // Whoever asks before it is time hears too little to wait longer from now on: perhaps nobody was born just then
        const often = Math.min(Math.max(Math.floor(logs / 2 / (many / Math.max(steps, 1) + 1)), 1), 64);
        its.often = steps < its.often ? Math.min(its.often, often) : often;
        looked(all, now);
        b.unmap();
        if (closed || pool.length >= SPARE) b.destroy();
        else pool.push(b);
      });
    };
  }
  /** Does something as soon as this is there and all that was asked for before is done. */
  function then<T>(there: Promise<T>, what: (x: T) => void): Promise<void> {
    const done = Promise.all([there, reading]).then(([x]) => what(x));
    reading = done.catch(() => {}); // somebody may have closed the world in the meantime
    return done;
  }

  // --- a step
  const watch = await stopwatch(device),
    onCells = Math.ceil(n / 64),
    onSquares = Math.ceil(squares / (about.fours ? 256 : 64)),
    rows = (many: number): [number, number] => [Math.min(many, 65535), Math.ceil(many / 65535)]; // more than 65,535 groups have to come in rows
  type Pass = GPUComputePassEncoder;
  const CELLS = 16,
    BIRTHS = 32, // where in `drawn` it stands how many groups they need
    EACH = 48; // and that each birth needs one of its own
  const go = (c: Pass, name: string, at: number, x: number, y = 1) => {
      c.setBindGroup(0, life[room][side], [at * STRIDE]);
      c.setPipeline(programs.P[name]);
      c.dispatchWorkgroups(x, y);
    },
    /** The same for as many cells, or births, as there are. In small worlds going through all places is quicker than asking how many are in use. */
    goOver = (c: Pass, name: string, at: number, what: number) => {
      if (onCells < 1000) return go(c, name, at, onCells);
      c.setBindGroup(0, life[room][side], [at * STRIDE]);
      c.setPipeline(programs.P[name]);
      c.dispatchWorkgroupsIndirect(drawn, what);
    },
    tidy = (c: Pass, name: string, at: number, x = 1) => {
      c.setBindGroup(0, order[room], [at * STRIDE]);
      c.setPipeline(programs.P[name]);
      c.dispatchWorkgroups(x);
    };
  /** `at`: which of the settings hold for the cells; for the places it is the next, because time has gone on. */
  function one(enc: GPUCommandEncoder, at: number) {
    if (alive) {
      watch.part(enc, "ask", (c) => programs.asks.forEach((ask) => goOver(c, ask, at, CELLS)));
      watch.part(enc, "live", (c) => goOver(c, "live", at, CELLS));
      watch.part(enc, "births", (c) => {
        tidy(c, "plan", at);
        goOver(c, "split", at, BIRTHS);
        if (still) {
          c.setPipeline(programs.P.copy);
          c.dispatchWorkgroupsIndirect(drawn, EACH);
        }
        tidy(c, "close", at);
      });
    }
    if (about.soup) watch.part(enc, "stir", (c) => go(c, "stir", at, about.side / 16, about.side / 16));
    if (alive && !still && (time + at + 1) % SORT === 0) {
      watch.rest();
      enc.clearBuffer(B.list, 4 * about.row, 4 * squares);
      watch.part(enc, "sort", (c) => {
        tidy(c, "count", at, onCells);
        tidy(c, "sums", at, Math.ceil(squares / 16384));
        tidy(c, "total", at);
        tidy(c, "places", at, Math.ceil(squares / 16384));
        tidy(c, "shift", at, onCells);
        if (programs.P.follow) tidy(c, "follow", at, onCells);
        tidy(c, "sorted", at);
      });
      room = room ? 0 : 1;
    }
    if (programs.shares.length)
      watch.part(enc, "share", (c) => programs.shares.forEach((share) => go(c, share, at + 1, ...rows(Math.ceil(squares / 64)))));
    if (programs.P.change)
      watch.part(enc, "places", (c) => {
        for (let s = 0; s <= programs.rounds; s++) {
          go(c, s ? "spread" : "change", at + 1, ...rows(!s && programs.law ? Math.ceil(squares / 64) : onSquares));
          side = side ? 0 : 1;
        }
      });
    if (programs.empty === 0) return; // (without cells nobody puts down anything that has to go)
    watch.rest();
    enc.clearBuffer(B.given, 0, programs.empty);
  }
  function step(many: number) {
    while (many > 0) {
      const enc = device.createCommandEncoder(),
        some = Math.min(many, AHEAD, family?.often ?? AHEAD);
      for (let k = 0; k <= some; k++) put(k, time + k);
      watch.begin();
      for (let k = 0; k < some; k++) {
        one(enc, k);
        watch.end(enc);
      }
      watch.rest();
      time += some;
      many -= some;
      since += some;
      sent++;
      const read = family && !family.lost && since >= family.often ? note(enc) : null;
      q.submit([enc.finish()]);
      read?.();
      watch.read();
    }
  }
  const put = (at: number, t: number) => {
    settings[0] = t;
    q.writeBuffer(B.settings, at * STRIDE, settings);
  };

  // --- what is there
  /** Copies these to where the processor can read them. Gives back what waits for that, once it has been sent. */
  function copied(enc: GPUCommandEncoder, all: [GPUBuffer, number][]): () => Promise<ArrayBuffer[]> {
    const to = all.map(([from, bytes]) => {
      const b = buffer(Math.max(bytes, 4), U.MAP_READ | U.COPY_DST);
      if (bytes) enc.copyBufferToBuffer(from, 0, b, 0, bytes);
      return b;
    });
    return () =>
      Promise.all(
        to.map(async (b, k) => {
          await b.mapAsync(GPUMapMode.READ);
          const out = b.getMappedRange().slice(0, all[k][1]);
          b.destroy();
          return out;
        }),
      );
  }
  async function fetched(all: [GPUBuffer, number][]): Promise<ArrayBuffer[]> {
    const enc = device.createCommandEncoder(),
      read = copied(enc, all);
    q.submit([enc.finish()]);
    return read();
  }
  /** Resolved once it is known that all was there to which the world has gone back. */
  let sure: Promise<unknown> = Promise.resolve();
  /** How many divide, how many places are in use, how many cells live ... (see `counting` in texts.ts). */
  async function counts(): Promise<Uint32Array> {
    const now = { time, sent },
      list = new Uint32Array((await fetched([[B.list, 24]]))[0]);
    looked(list, now);
    return right(list);
  }
  function right(all: Uint32Array): Uint32Array {
    if (all[5] && (still ? about.fits < about.most : n < 1.4 * about.room))
      throw new Error(
        `On this device there is memory for ${about.fits.toLocaleString("en")} cells of this world, and now there are more. So it can't go on here: from now on it would be another world.`,
      );
    if (all[5])
      throw new Error(
        `So many cells were born and died at once that ${all[5]} births found no place in memory. From there on this world isn't the same on every card. Laws under which cells live longer avoid that, or more \`room\`.`,
      );
    return all;
  }
  /** `end`: from which place on there are no cells. */
  const all = (names: ("cells" | "state" | "genes")[], end: number): [GPUBuffer, number][] => [
    ...names.map((name): [GPUBuffer, number] => [
      cellsIn(room, name),
      n && (about.sizes[name] / n) * (name === "genes" && still ? roundUp(end, 64) : end),
    ]),
    [waterIn(side), 4 * about.floats],
    ...(about.soup ? [[B.soup, about.sizes.soup] as [GPUBuffer, number]] : []),
  ];
  /** What lies there when somebody asks, whatever the world does in the meantime: up to where the cells end, for behind the last one lie others that have been there before, and they still look alive. Only the card knows where that is. So as many are fetched as one can expect, and if there are more, all of them once more (from a world that has gone on by then that is a later moment, and its `time` says so). */
  async function moment(names: ("cells" | "state" | "genes")[], places = true) {
    for (let most = expected(); ; most = n) {
      const now = { time, sent },
        [its, whole] = [compiled, sure], // (somebody may turn a knob)
        wanted = all(names, most).slice(0, places ? undefined : names.length),
        [head, ...got] = await fetched([[B.list, 24], ...wanted]),
        list = new Uint32Array(head);
      await whole;
      looked(list, now);
      const end = right(list)[1];
      if (end <= most) return { got, its, end, time: now.time };
    }
  }
  const inMemory = ([cells, carried, water, soup]: ArrayBuffer[], genes?: ArrayBuffer) => ({
    cells: new Uint32Array(cells),
    state: new Float32Array(carried),
    ...(genes ? { genes: new Uint32Array(genes) } : {}),
    water: new Float32Array(water),
    soup: soup ? new Uint32Array(soup) : null,
  });
  async function now({ genes = false }: { genes?: boolean } = {}): Promise<State> {
    if (family && !family.lost && !genes) {
      const enc = device.createCommandEncoder(),
        read = note(enc),
        parts = copied(enc, [[B.list, 24], ...all(["cells", "state"], n)]),
        [at, its, born, whole] = [time, compiled, family, sure]; // (somebody may turn a knob, or go back, before all of it is there)
      let made: State | null = null;
      q.submit([enc.finish()]);
      read();
      // Births that come later must not be taken over before this is done
      await then(Promise.all([parts(), whole]), ([[list, ...rest]]) => {
        const [, end] = right(new Uint32Array(list)); // (behind it there can be cells of a time from which the world has gone back)
        if (born.lost) return;
        made = fromCard(its, inMemory(rest), {
          ...{ end, time: at, seed: luck },
          since: { family: born, first: state, seed: luck },
        });
        if (generationsIn(birthsOf(made)) > GENERATIONS) [made, born.lost] = [null, true]; // from now on a state holds all genes
      });
      if (made) return made;
    }
    const { got, its, ...when } = await moment(["cells", "state", "genes"]),
      [cells, carried, genome, ...rest] = got;
    return fromCard(its, inMemory([cells, carried, ...rest], genome), { ...when, seed: luck });
  }

  async function some(names: string[]): Promise<State> {
    const form = compiled.form.filter((f) => names.includes(f.name)),
      where = (what: string[]) => form.some((f) => what.some((x) => x in f.lies));
    if (form.length < new Set(names).size) throw new Error(`One of these lists isn't in the laws: ${names.join(", ")}.`);
    const parts: ("cells" | "state" | "genes")[] = [
        "cells",
        ...(where(["carried", "tie", "net"]) ? (["state"] as const) : []),
        ...(where(["gene", "net"]) ? (["genes"] as const) : []),
      ],
      places = where(["water", "soup"]),
      { got, its: _, ...when } = await moment(parts, places),
      none = new ArrayBuffer(0),
      of = (name: "cells" | "state" | "genes") => (parts.includes(name) ? got[parts.indexOf(name)] : none);
    return fromCard(
      { ...compiled, form },
      inMemory([of("cells"), of("state"), ...(places ? got.slice(parts.length) : [none])], of("genes")),
      { ...when, seed: luck, unsorted: true },
    );
  }

  const painter = format ? await pictures(format) : null;
  /** Its picture: the ground in the colours of what lies there, and every cell as a disc. */
  async function pictures(format: GPUTextureFormat) {
    const eye = buffer(32, U.UNIFORM | U.COPY_DST),
      EYE =
        "struct Eye { at: vec2f, clip: vec2f, size: f32, soft: f32, span: f32 }; @group(0) @binding(0) var<uniform> eye: Eye;",
      discs = device.createShaderModule({
        code: `${EYE}
struct Cell { place: vec2f, speed: vec2f, energy: f32, age: u32, alive: u32, colour: u32 };
@group(0) @binding(1) var<storage, read> cells: array<Cell>;
@group(0) @binding(2) var<storage, read> drawn: array<u32>;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) tint: vec3f };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  let c = cells[i]; var o: Out; o.at = vec4f(9.0, 9.0, 9.0, 1.0); if (c.alive == 0u) { return o; }
  let uv = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; let d = c.place / ${about.side}.0 - eye.at;
  let size = min(eye.size, ${largestDisc(1)} / sqrt(f32(drawn[1])) / eye.span);
  o.at = vec4f((d - round(d) + uv * size) * eye.clip, 0.0, 1.0); o.uv = uv; o.tint = unpack4x8unorm(c.colour).rgb; return o; }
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
      cells = ways.map((r) => seen(pipe, [{ buffer: eye }, { buffer: cellsIn(r, "cells") }, { buffer: drawn }]));
    let ground: { back: GPURenderPipeline; onto: GPUBindGroup; seen: GPUBindGroup } | null = null;
    if (about.ground) {
      const texture = device.createTexture({
          size: [about.side, about.side],
          format: "rgba8unorm",
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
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
        back,
        onto: device.createBindGroup({ layout: land, entries: [{ binding: 0, resource: texture.createView() }] }),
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
        new Float32Array([x, y, (2 * span) / width, (-2 * span) / height, size, Math.min(0.9, 1.5 / (size * span)), span, 0]),
      );
      const c = enc.beginComputePass();
      c.setBindGroup(0, life[room][side], [0]);
      if (alive) {
        c.setPipeline(programs.P.tint);
        c.dispatchWorkgroups(onCells);
      }
      if (ground) {
        c.setPipeline(programs.P.paint);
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
      if (alive) {
        r.setPipeline(pipe);
        r.setBindGroup(0, cells[room]);
        r.drawIndirect(drawn, 0);
      }
      r.end();
      q.submit([enc.finish()]);
    };
  }

  let turns = 0; // whoever turns a world twice at once gets the last one
  async function turn(to: Compiled, still = () => true): Promise<boolean> {
    const other = different(compiled, to, B.given.size);
    if (other)
      throw new Error(
        `These laws can't take over a world that runs, because they change ${other}. Open a new one with them, from its state.`,
      );
    const mine = ++turns,
      next = await ready(to, programs);
    if (mine !== turns || !still()) return false;
    // The births so far have happened under other laws. If genes are copied in another way now, they are taken over before the next ones come; no step lies in between
    if (family && !family.lost && !copiesAlike(compiled, to)) {
      const now = { logos: VERSION, ...noted(to), seed: luck },
        its = family;
      noteNow();
      then(Promise.resolve(), () => its.turn(now));
    }
    goBy(to, next);
    return true;
  }
  /** Has all births so far noted, behind all steps so far. */
  function noteNow(): void {
    const enc = device.createCommandEncoder(),
      read = note(enc);
    q.submit([enc.finish()]);
    read();
  }
  /** From the next step on these laws hold. */
  function goBy(its: Compiled, next: Programs): void {
    if (programs.empty !== next.empty) {
      // What squares have told each other last is still there, where the others may look for something else
      const enc = device.createCommandEncoder();
      enc.clearBuffer(B.given);
      q.submit([enc.finish()]);
    }
    programs = next;
    settings = settingsOf(its);
    compiled = its;
  }

  // --- going back
  /** What the world needs to go on from something that it has kept. */
  interface Inside {
    /** What `lasting` says, for so many places; null once it has been dropped. */
    copies: GPUBuffer[] | null;
    places: number;
    /** What was known about how many cells there are. */
    look: Look;
    programs: Programs;
    family: Family | null;
    /** Whether everything could be copied, also if somebody has dropped it since. */
    whole: Promise<boolean>;
  }
  const inside = new WeakMap<Kept, Inside>(),
    copies = new Set<Kept>();
  /** Everything that lasts from one step to the next: in which buffer, from where on, and how many bytes. */
  const lasting = (places: number): [buffer: GPUBuffer, at: number, bytes: number][] => {
    const counts: [GPUBuffer, number, number][] = [
      [B.list, 0, 4 * about.row],
      ...(still ? [[B.list, 4 * still.free, 4 * n] as [GPUBuffer, number, number]] : []),
      [drawn, 0, drawn.size],
    ];
    for (const [b, bytes] of all(["cells", "state", "genes"], places)) if (bytes) counts.push([b, 0, bytes]);
    return counts;
  };
  function keep(): Kept {
    const places = expected(), // (if there are more, `there` says so)
      now = { time, sent },
      its = family,
      own = its && its.heir(),
      before = sure;
    // If the card has no room for this, nobody else has to hear of it. And nothing else may come to nothing with it, so it is sent by itself
    device.pushErrorScope("out-of-memory");
    device.pushErrorScope("validation");
    if (its && !its.lost) noteNow(); // (then the log on the card is empty)
    const born = own && then(Promise.resolve(), () => own.become(its!)),
      enc = device.createCommandEncoder(),
      what = lasting(places),
      made = what.map(([b, at, bytes]) => {
        const copy = buffer(bytes, U.COPY_SRC | U.COPY_DST);
        enc.copyBufferToBuffer(b, at, copy, 0, bytes);
        return copy;
      }),
      head = buffer(4 * about.row, U.MAP_READ | U.COPY_DST);
    enc.copyBufferToBuffer(B.list, 0, head, 0, head.size);
    q.submit([enc.finish()]);
    const said = Promise.all([device.popErrorScope(), device.popErrorScope()]),
      onCard = what.reduce((sum, [, , bytes]) => sum + bytes, 0),
      it: Inside = { copies: made, places, look: last, programs, family: own, whole: isWhole() };
    async function isWhole(): Promise<boolean> {
      try {
        if ((await said).some((error) => error)) return false;
        await head.mapAsync(GPUMapMode.READ);
        const list = new Uint32Array(head.getMappedRange()),
          lost = list[5]; // births that found no place
        it.look = looked(list, now, it.look);
        await Promise.all([born, before]);
        return it.look.top <= places && !lost;
      } catch {
        return false; // somebody has closed the world in the meantime, or it had gone back to something that wasn't there
      } finally {
        head.destroy();
      }
    }
    const kept: Kept = {
      ...{ time, compiled },
      get bytes() {
        return it.copies ? onCard + (own?.bytes ?? 0) : 0;
      },
      there: it.whole.then((whole) => {
        if (!whole) kept.drop();
        return it.copies !== null;
      }),
      drop() {
        it.copies?.forEach((b) => b.destroy());
        [it.copies, it.family] = [null, null];
        copies.delete(kept);
      },
    };
    inside.set(kept, it);
    copies.add(kept);
    return kept;
  }
  function back(to: Kept): void {
    const it = inside.get(to);
    if (!it) throw new Error("A world can only go back to what it has kept itself.");
    const { copies, places, look, whole, family: before } = it;
    if (!copies) throw new Error(`What was kept at step ${to.time} isn't there any more, so the world can't go back to it.`);
    const enc = device.createCommandEncoder();
    lasting(places).forEach(([b, at, bytes], k) => enc.copyBufferToBuffer(copies[k], 0, b, at, bytes));
    device.pushErrorScope("validation"); // (if the card had no room for it, `sure` says so)
    q.submit([enc.finish()]);
    device.popErrorScope().catch(() => {});
    goBy(to.compiled, it.programs);
    time = to.time;
    since = 0;
    sent++;
    turns++;
    last = { ...look, sent };
    sure = whole.then((whole) => {
      if (whole) return;
      throw new Error(
        `The world has gone back to what was kept at step ${to.time} before it was known whether that is there, and it isn't. So it can't go on from there, but it can still go back to something else.`,
      );
    });
    sure.catch(() => {}); // (whoever asks for something hears of it)
    if (!before) return;
    const now = (family = before.heir());
    then(Promise.resolve(), () => now.become(before));
  }

  return {
    get time() {
      return time;
    },
    seed: luck,
    step,
    turn,
    keep,
    back,
    async count() {
      const whole = sure,
        [, , living] = await counts();
      await whole;
      return living;
    },
    state: now,
    lists: some,
    draw(view) {
      if (!painter) throw new Error("This world was opened without a format for pictures.");
      painter(view);
    },
    get parts() {
      return watch.parts;
    },
    close() {
      closed = true;
      for (const kept of [...copies]) kept.drop();
      for (const b of [...Object.values(B), drawn, ...pool.splice(0)]) b.destroy();
    },
  };
}

/** Whether genes are copied in the same way under both, although other knobs may stand elsewhere: then it makes no difference under which of them somebody was born. (Of the settings, the program for that reads only the seed and how often genes change, not how things fade and spread.) */
const copiesAlike = (a: Compiled, b: Compiled): boolean => {
  const RATE = 2;
  return a.files.births === b.files.births && a.about.settings[RATE] === b.about.settings[RATE];
};
/** What these laws lay out in memory in another way, or null if they are the same up to numbers. `given`: so much room there is for what is only needed within a step. If they need less of it, that is no difference. */
function different(a: Compiled, b: Compiled, given: number): string | null {
  const same = (what: (c: Compiled) => unknown) => JSON.stringify(what(a)) === JSON.stringify(what(b));
  if (!same(({ side, about: { dish } }) => [side, dish])) return "how large the world is";
  if (!same(({ form }) => form.map(({ lies: _, ...f }) => f)))
    return "what there is at places, in cells or in genes, or in which bounds";
  if (!same(({ about: { room, cells, sizes } }) => [room, cells, { ...sizes, given: 0 }]) || b.about.sizes.given > given)
    return "how much room there is";
  return same(({ places: { waters, genes, carried, nets }, about }) => {
    const { buffers, still, births, words, state, row, fours, ground, soup, settings } = about;
    return [
      ...[waters, genes, carried, nets].map((all: Map<unknown, unknown>) => [...all.values()]),
      ...[buffers, still, births, words, state, row, fours, ground, soup, settings.length],
    ];
  })
    ? null
    : "what a step needs in memory";
}
/** The same state with the genes of all cells: a card works them out. */
async function allGenes(device: GPUDevice, { laws, knobs, side }: Compiled, state: State): Promise<State> {
  const world = await open({ device, compiled: compile(laws, { knobs, side, still: true }), state }),
    whole = await world.state({ genes: true });
  world.close();
  return whole;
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
