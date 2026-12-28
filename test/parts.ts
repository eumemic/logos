// The smallest parts of programs, each by itself: for many pairs of numbers a and b, what does a card make of them? If two devices differ in a world, this says in what.
import { strict } from "../src/exact.ts";

/** Name: what is calculated from a and b, and from which numbers. any: of all sizes from 2^-40 to 2^40, near: from -8 to 8, above: from 0 to 8. */
export const PARTS: Record<string, [wgsl: string, inputs: keyof typeof INPUTS]> = {
  plus: ["a + b", "any"],
  minus: ["a - b", "any"],
  times: ["a * b", "any"],
  "times, plus": ["a * b + 1.0", "near"],
  "times, plus times": ["a * a + b * b", "near"],
  "times 4096, plus": ["a * 4096.0 + b", "near"],
  "a sum of three": ["a + b + 0.1", "near"],
  floor: ["floor(a)", "near"],
  round: ["round(a)", "near"],
  "round, halves": ["round(floor(a) + 0.5)", "near"],
  "minus floor": ["a - floor(a)", "near"],
  fract: ["fract(a)", "near"],
  "min and max": ["min(a, 0.5) + max(b, 0.25)", "near"],
  mix: ["mix(a, b, 0.3)", "near"],
  "to whole and back": ["f32(i32(a * 1000.0))", "near"],
  "to a word and back": ["f32(u32(a * 100000.0))", "above"],
  "whole to number": ["f32(bitcast<i32>(a))", "any"],
  "word to number": ["f32(bitcast<u32>(a))", "any"],
  "words and bits": ["f32(((bitcast<u32>(a) >> 3u) ^ (bitcast<u32>(b) << 5u)) * 747796405u)", "any"],
  "to 16 bits and back": ["unpack2x16float(pack2x16float(vec2f(a, b))).y", "near"],
  "times tiny": ["a * 1e-20", "any"],
  "tiny times 65536": ["a * 1e-20 * 65536.0", "any"],
  "1 / a": ["1.0 / a", "any"],
  "a / b": ["a / b", "near"],
  "tiny / b": ["a * 1e-12 / b", "near"],
  "a / 3": ["a / 3.0", "near"],
  "a / 0.3": ["a / 0.3", "near"],
  "a / 41, whole": ["floor(a * 1000.0) * 41.0 / 41.0", "near"],
  sqrt: ["sqrt(abs(a))", "any"],
  exp2: ["exp2(a)", "near"],
  exp: ["exp(a)", "near"],
  sigmoid: ["1.0 / (1.0 + exp(-a))", "near"],
  log: ["log(abs(a))", "any"],
  sin: ["sin(a)", "near"],
  cos: ["cos(a)", "near"],
  tanh: ["tanh(a)", "near"],
  atan2: ["atan2(a, b)", "near"],
  "atan2, small": ["atan2(a * 0.0001, b)", "near"],
  "four at once": ["(tanh(vec4f(a, b, a, b)) * vec4f(b, a, a, b) / vec4f(a, a, b, b)).z", "near"],
};
/** For so many pairs. */
export const MANY = 65536;
const INPUTS = {
  any: (next: () => number) => (next() & 1 ? -1 : 1) * (1 + next() / 2 ** 32) * 2 ** ((next() % 80) - 40),
  near: (next: () => number) => next() / 2 ** 28 - 8,
  above: (next: () => number) => next() / 2 ** 29,
};
/** The pairs, one after the other. */
export function inputs(kind: keyof typeof INPUTS): Float32Array<ArrayBuffer> {
  let h = 1;
  const next = () => ((h = (Math.imul(h, 747796405) + 2891336453) >>> 0) ^ (h >>> 15)) >>> 0;
  return Float32Array.from({ length: 2 * MANY }, () => INPUTS[kind](next));
}
/** What a device makes of something, as bits. */
export async function worked(device: GPUDevice, wgsl: string, from: Float32Array<ArrayBuffer>): Promise<Uint32Array> {
  const U = GPUBufferUsage,
    many = from.length / 2,
    layout = device.createBindGroupLayout({
      entries: (["uniform", "storage", "storage"] as const).map((type, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type },
      })),
    }),
    code = strict(`struct Settings { tick: u32, seed: u32, rate: f32, none: u32 }
@group(0) @binding(0) var<uniform> p: Settings;
@group(0) @binding(1) var<storage, read_write> x: array<f32>;
@group(0) @binding(2) var<storage, read_write> y: array<u32>;
@compute @workgroup_size(64) fn go(@builtin(global_invocation_id) id: vec3u) {
  let a = x[2u * id.x]; let b = x[2u * id.x + 1u]; let c = ${wgsl}; y[id.x] = bitcast<u32>(c);
}`),
    pipe = await device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: device.createShaderModule({ code }), entryPoint: "go" },
    }),
    buffer = (size: number, usage: number) => device.createBuffer({ size, usage }),
    settings = buffer(16, U.UNIFORM | U.COPY_DST),
    x = buffer(8 * many, U.STORAGE | U.COPY_DST),
    y = buffer(4 * many, U.STORAGE | U.COPY_SRC),
    out = buffer(4 * many, U.COPY_DST | U.MAP_READ);
  device.queue.writeBuffer(settings, 0, new Uint32Array(4));
  device.queue.writeBuffer(x, 0, from);
  const enc = device.createCommandEncoder(),
    c = enc.beginComputePass();
  c.setPipeline(pipe);
  c.setBindGroup(
    0,
    device.createBindGroup({ layout, entries: [settings, x, y].map((buffer, binding) => ({ binding, resource: { buffer } })) }),
  );
  c.dispatchWorkgroups(many / 64);
  c.end();
  enc.copyBufferToBuffer(y, 0, out, 0, 4 * many);
  device.queue.submit([enc.finish()]);
  await out.mapAsync(GPUMapMode.READ);
  const bits = new Uint32Array(out.getMappedRange().slice(0));
  for (const b of [settings, x, y, out]) b.destroy();
  return bits;
}
const view = new DataView(new ArrayBuffer(4)),
  number = (bits: number) => (view.setUint32(0, bits), view.getFloat32(0));
/** What is different between two devices in one of the parts: lines, with a few examples. The sign of a 0 may be anything here: whatever is stored in a world gets none. */
export async function different(name: string, a: GPUDevice, b: GPUDevice): Promise<string[]> {
  const [wgsl, kind] = PARTS[name],
    from = inputs(kind),
    [x, y] = await Promise.all([worked(a, wgsl, from), worked(b, wgsl, from)]),
    odd = [...x.keys()].filter((k) => x[k] !== y[k] && number(x[k]) !== number(y[k]));
  if (!odd.length) return [];
  return [
    `${name}: ${odd.length} of ${MANY} are different`,
    ...odd.slice(0, 4).map((k) => `  a = ${from[2 * k]}, b = ${from[2 * k + 1]}: ${number(x[k])}, and should be ${number(y[k])}`),
  ];
}
