// exp, log, sin, cos and tanh for the compiler. JavaScript leaves it open how accurate its own are, so two browsers could work out constants that differ in the last digit, and write programs that differ. Here they are made of + - * / only, which are
// defined to the last bit.
const f = new Float64Array(1),
  u = new Uint32Array(f.buffer), // [low, high]: all computers with a graphics card store the low half first
  LN2 = Math.LN2,
  LN2_HIGH = 0.69314718036912381649, // its first digits, so that k times this is exact
  LN2_LOW = 1.90821492927058770002e-10,
  // pi / 2 in three parts, for the same reason
  HALF_PI = 1.57079632679489661923,
  [P1, P2, P3] = [1.57079632673412561417, 6.0771005063039659766e-11, 2.02226624879595063154e-21];

/** 2 to the power of a whole number. */
export function twoTo(k: number): number {
  if (k > 1023) return Infinity;
  if (k < -1022) return 0;
  u[0] = 0;
  u[1] = (k + 1023) << 20;
  return f[0];
}
/** The sum of c[0] + c[1] x + c[2] x^2 + ..., from the back. */
const series = (x: number, c: number[]) => c.reduceRight((s, v) => s * x + v, 0),
  over = (n: number) => Array.from({ length: n }).reduce<number[]>((all, _, k) => [...all, k ? all[k - 1] / k : 1], []), // 1, 1, 1/2, 1/6, 1/24 ...
  FACTORIALS = over(24);

/** e^x - 1 for small x. */
const small = (x: number) => x * series(x, FACTORIALS.slice(1, 18));
export function exp(x: number): number {
  if (!(x > -745)) return x !== x ? NaN : 0;
  if (x > 709.7) return Infinity;
  const k = Math.floor(x / LN2 + 0.5),
    r = x - k * LN2_HIGH - k * LN2_LOW,
    v = 1 + small(r);
  return k < -1000 ? v * twoTo(k + 200) * twoTo(-200) : v * twoTo(k);
}
export const exp2 = (x: number): number => (Number.isInteger(x) && Math.abs(x) < 1023 ? twoTo(x) : exp(x * LN2));
export function log(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  if (x === Infinity) return x;
  let more = 0;
  if (x < 1e-300) {
    x *= twoTo(100);
    more = -100;
  }
  f[0] = x;
  let k = (u[1] >>> 20) - 1023 + more;
  u[1] = (u[1] & 0xfffff) | 0x3ff00000;
  let m = f[0]; // x = m * 2^k
  if (m > Math.SQRT2) {
    m /= 2;
    k++;
  }
  const s = (m - 1) / (m + 1);
  return (
    k * LN2_HIGH +
    (2 *
      s *
      series(
        s * s,
        Array.from({ length: 14 }, (_, n) => 1 / (2 * n + 1)),
      ) +
      k * LN2_LOW)
  );
}
const SIN = Array.from({ length: 10 }, (_, k) => (k % 2 ? -1 : 1) * FACTORIALS[2 * k + 1]),
  COS = Array.from({ length: 10 }, (_, k) => (k % 2 ? -1 : 1) * FACTORIALS[2 * k]);
/** sin(x + quarters * pi / 2) */
function wave(x: number, quarters: number): number {
  if (!Number.isFinite(x)) return NaN;
  const k = Math.floor(x / HALF_PI + 0.5),
    r = x - k * P1 - k * P2 - k * P3,
    q = (((k + quarters) % 4) + 4) % 4,
    v = q % 2 ? series(r * r, COS) : r * series(r * r, SIN);
  return q > 1 ? -v : v;
}
export const sin = (x: number): number => wave(x, 0);
export const cos = (x: number): number => wave(x, 1);
export function tanh(x: number): number {
  if (x < 0) return -tanh(-x);
  if (x > 22) return 1;
  const e = x < 0.17 ? small(2 * x) : exp(2 * x) - 1;
  return e / (e + 2);
}
export const sigmoid = (x: number): number => 1 / (1 + exp(-x));

/** The same numbers by chance as on the card. */
export const hash = (x: number): number => {
  const s = (Math.imul(x, 747796405) + 2891336453) >>> 0,
    w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
