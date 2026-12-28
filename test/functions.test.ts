// How accurate are our own functions? They are compared with JavaScript's, which have more digits.
import assert from "node:assert/strict";
import { test } from "node:test";
import { device, wake } from "../src/software.ts";
import { worked } from "./parts.ts";

wake();
const processor = device({ loose: true });
/** The greatest error of something for x from low to high: relative to the result, or as it is where results go through 0. */
async function worst(wgsl: string, low: number, high: number, right: (x: number) => number, relative: boolean): Promise<number> {
  const many = 16384,
    from = Float32Array.from({ length: 2 * many }, (_, k) => low + ((high - low) * (k >> 1)) / many),
    out = new Float32Array((await worked(processor, wgsl, from)).buffer);
  let most = 0;
  out.forEach((v, k) => {
    const w = right(from[2 * k]);
    most = Math.max(most, relative ? Math.abs(v / w - 1) : Math.abs(v - w));
  });
  return most;
}
for (const [wgsl, low, high, right, relative, most] of [
  ["1.0 / a", 0.001, 30, (x) => 1 / x, true, 6.1e-8],
  ["a / 7.0", 0.001, 30, (x) => x / 7, true, 6e-8],
  ["sqrt(a)", 0.001, 50, Math.sqrt, true, 6e-8],
  ["exp2(a)", -20, 20, (x) => 2 ** x, true, 2e-7],
  ["exp(a)", -20, 20, Math.exp, true, 2e-6],
  ["log(a)", 0.001, 30, Math.log, false, 5e-7],
  ["sin(a)", -10, 10, Math.sin, false, 3e-7],
  ["sin(a)", -100, 100, Math.sin, false, 4e-6],
  ["cos(a)", -10, 10, Math.cos, false, 5e-7],
  ["tanh(a)", -10, 10, Math.tanh, false, 3e-7],
  ["atan2(a, 1.0)", -10, 10, Math.atan, false, 3e-7],
] as [string, number, number, (x: number) => number, boolean, number][])
  test(`${wgsl}, for a from ${low} to ${high}: wrong by less than ${most}`, async () => {
    const e = await worst(wgsl, low, high, right, relative);
    assert.ok(e < most, `the greatest error is ${e}`);
  });
test("whole results are exact", async () => {
  const pairs = new Float32Array(2 * 32768);
  for (let k = 0; k < 32768; k++) pairs.set([1 + (k % 181), 1 + Math.floor(k / 181) * 22], 2 * k); // up to 181 and up to 3961
  const of = async (wgsl: string) => new Float32Array((await worked(processor, wgsl, pairs)).buffer);
  (await of("a * b / b")).forEach((v, k) => assert.equal(v, pairs[2 * k]));
  (await of("sqrt(b * b)")).forEach((v, k) => assert.equal(v, pairs[2 * k + 1]));
  (await of("floor(b * 3.0 / 3.0)")).forEach((v, k) => assert.equal(v, pairs[2 * k + 1]));
});
