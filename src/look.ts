// How things look. A world only says what is worth looking at (`show`), or nothing at all; which colours that gets is decided here, for all worlds alike. Nothing in here has an effect on what happens in a world.
import { add, calc, clamp, div, each, max, min, mix, mul, node, num, sub, sum, where, XY } from "./graph.ts";
import type { Num, Value } from "./graph.ts";
import { bounds } from "./pairs.ts";

/** Something that is worth looking at. */
export interface Seen {
  value: Num | XY;
  /** Is it an angle, or a word of bits? */
  angle: boolean;
  word: boolean;
}
/** Three numbers from 0 to 1: red, green and blue. */
export type Colour = Num[];

const TURN = 2 * Math.PI,
  wave = (t: Value, c: number): Num => add(0.5, mul(0.5, calc("cos", mul(TURN, sub(t, c / 3))))); // around the circle of colours; c: red, green or blue
const RAMP = [
  [0.3, 0.4, 1],
  [0.15, 0.75, 0.85],
  [0.4, 0.85, 0.3],
  [1, 0.85, 0.2],
  [1, 0.3, 0.2],
]; // from little to much: blue, cyan, green, yellow, red
const ramp = (t: Value, c: number): Num => {
  const u = mul(clamp(t, 0, 1), RAMP.length - 1);
  return RAMP.slice(1).reduce<Num>((v, stop, k) => mix(v, stop[c], clamp(sub(u, k), 0, 1)), num(RAMP[0][c]));
};
/** A number as something between 0 and 1. */
const squeezed = (v: Num): Num => {
  const [a, b] = bounds(v);
  return Number.isFinite(a) && Number.isFinite(b) && b > a && b - a < 10
    ? div(sub(v, a), b - a)
    : a >= 0
      ? div(v, add(v, 1))
      : calc("sigmoid", v);
};
/** The colour of one thing that is worth looking at: { value, angle: is it an angle, word: is it a word of bits }. */
function colour({ value: v, angle, word }: Seen, c: number): Num {
  if (v instanceof XY) {
    const n = calc("sqrt", add(mul(v.x, v.x), mul(v.y, v.y))),
      t = div(calc("atan2", v.y, v.x), TURN);
    return mul(wave(t, c), add(0.35, mul(0.65, min(mul(2, n), 1))));
  }
  if (v.kind === "b") {
    if (v.shape === 1) return where(v, [1, 0.75, 0.25][c], [0.3, 0.5, 0.9][c]);
    v = where(v, 1, 0);
  }
  if (word || v.kind === "i")
    return add(
      0.12,
      mul(
        0.176,
        node("real", [node("ones", [calc("&", v, node("const", [], null, "i", [0x001f, 0x03e0, 0x7c00][c]))], null, "i")]),
      ),
    ); // words that differ in one bit look nearly alike
  if (v.shape > 1) {
    const w = bounds(v)[0] >= 0 ? mul(mul(v, v), v) : calc("exp", mul(4, v)),
      all = max(sum(w), 1e-12);
    return mix(0.35, div(sum(mul(w, wave(div(each(v.shape), v.shape), c))), all), clamp(mul(sum(w), 1e6), 0, 1));
  } // a row: each of its places has a colour, and they are mixed, the largest above all
  return angle ? wave(v, c) : ramp(squeezed(v), c);
}
/** by: what is worth looking at: the first gives the colour, a second one makes it paler. has: { now, usual } of the first amount: who has little is darker. */
export function cellColour(by: Seen[], has?: { now: Num; usual: number }): Colour {
  const bright = has ? add(0.5, mul(0.5, clamp(div(has.now, has.usual || 1), 0, 1))) : num(1),
    second = by[1]?.value,
    pale =
      second && !(second instanceof XY) && second.shape === 1
        ? mul(0.55, second.kind === "b" ? where(second, 1, 0) : clamp(squeezed(second), 0, 1))
        : null;
  return [0, 1, 2].map((c) => {
    const v = colour(by[0], c);
    return mul(pale ? mix(v, 1, pale) : v, bright);
  });
}
const GROUND = [
  [0.05, 0.15, 0.06],
  [0.24, 0.14, 0.06],
  [0.06, 0.09, 0.24],
  [0.15, 0.06, 0.2],
]; // green, brown, blue, violet
/** What lies at places, darker than any cell. glows: what shines, from dark red over orange to white. */
export function placeColour(all: Num[], glows: Num | null = null): Colour {
  const shine = (c: number): Num => {
    if (!glows) return num(0);
    const v = max(glows, 0),
      t = div(v, add(v, 1.5));
    return clamp(add(mul([2.6, 1.8, 1.9][c], t), [0, -0.28, -1.1][c]), 0, 1);
  };
  const some = all.slice(0, 4).map((v) => (v.kind === "b" ? where(v, 1, 0) : max(v, 0)));
  return [0, 1, 2].map((c) =>
    some.reduce<Num>(
      (s, v, k) =>
        add(
          s,
          v.shape > 1
            ? div(mul(0.4, sum(mul(v, wave(add(div(each(v.shape), v.shape), 0.33), c)))), add(sum(v), 0.3))
            : mul(GROUND[k][c], div(mul(1.7, v), add(v, 1))),
        ),
      add([0.01, 0.012, 0.02][c], shine(c)),
    ),
  );
}
