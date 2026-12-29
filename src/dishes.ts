// Many small worlds side by side in one large one. Each of them, a dish, wraps around at its own edges, and nothing gets from one to another. One card does many small worlds at once much faster than one after the other, so this is how one makes thousands of trials.
//
// A dish is a square of D x D places. Whoever looks or goes over its edge comes in again on the other side of the same dish: of each coordinate only the part within the dish wraps, and `home`, where the dish begins, stays. In the programs that is a handful of lines. They are
// replaced here, and if one of them isn't there as expected, nothing is compiled.
const TURN = `const D = DISHu; var<private> home: vec2i;
/// So many places further on, around within a dish (or within the fourth part of one, for those who do four squares at once).
fn further(a: u32, by: u32, n: u32) -> u32 { return a - a % n + (a + by) % n; }
`;
const AT_HOME = "home = vec2i(pt.place) & vec2i(-i32(D)); let here = pt.place;";
/** What stands in a program, what comes instead of it, and in which programs it has to be. */
const LINES: [was: string, now: string][] = [
  ["let q = vec2i(floor(v)) & vec2i(i32(R) - 1);", "let q = (vec2i(floor(v)) & vec2i(i32(D) - 1)) + home;"],
  [
    "let q = v - floor(v / f32(R)) * f32(R); return select(q, vec2f(0.0), q >= vec2f(f32(R)));",
    // (whether it lies on the edge is asked last: a place just below it can be rounded up to it when `home` is added)
    "let q = v - floor(v / f32(D)) * f32(D) + vec2f(home); return select(q, vec2f(home), q >= vec2f(home) + f32(D));",
  ],
  [
    "let a = vec2u(c & vec2i(i32(R) - 1)); let b = vec2u((c + 1) & vec2i(i32(R) - 1));",
    "let a = vec2u((c & vec2i(i32(D) - 1)) + home); let b = vec2u(((c + 1) & vec2i(i32(D) - 1)) + home);",
  ],
  [
    "let l = (x + R / 4u - 1u) % (R / 4u); let r = (x + 1u) % (R / 4u);",
    "let l = further(x, D / 4u - 1u, D / 4u); let r = further(x, 1u, D / 4u);",
  ],
  ["let up = (o + (y + R - 1u) % R * R) / 4u;", "let up = (o + further(y, D - 1u, D) * R) / 4u;"],
  ["let down = (o + (y + 1u) % R * R) / 4u;", "let down = (o + further(y, 1u, D) * R) / 4u;"],
  [
    "let l = (x + R - 1u) % R; let r = (x + 1u) % R; let own = i - x; let up = (own + R * R - R) % (R * R); let down = (own + R) % (R * R);",
    "let l = further(x, D - 1u, D); let r = further(x, 1u, D); let own = i - x; let up = further(i / R, D - 1u, D) * R; let down = further(i / R, 1u, D) * R;",
  ],
  [
    "let here = vec2f(f32(own % R), f32(own / R)) + 0.5;",
    "home = vec2i(vec2u(own % R, own / R) / D * D); let here = vec2f(f32(own % R), f32(own / R)) + 0.5;",
  ],
  [
    "let x = here.x - f32(R / 2u); let y = here.y - f32(R / 2u);",
    "let x = here.x - f32(home.x) - f32(D / 2u); let y = here.y - f32(home.y) - f32(D / 2u);",
  ],
  ["f32(i % R) - f32(R / 2u);", "f32(i % R % D) - f32(D / 2u);"],
  ["f32(i / R) + 0.5 - f32(R / 2u)", "f32(i / R % D) + 0.5 - f32(D / 2u)"],
  ["b = vec2u((a.x + 1u) % R, id.y);", "b = vec2u(further(a.x, 1u, D), id.y);"],
  ["b = vec2u(id.y, (a.y + 1u) % R);", "b = vec2u(id.y, further(a.y, 1u, D));"],
  ["return d - floor(d / f32(R) + 0.5) * f32(R);", "return d - floor(d / f32(D) + 0.5) * f32(D);"],
  ["let here = pt.place;", AT_HOME],
  ["let here = vec2f(id.xy) + 0.5;", "home = vec2i(id.xy / D * D); let here = vec2f(id.xy) + 0.5;"],
];
/** All that still wraps around the whole world. */
const LEFT = /% R\b(?!\)?[,;]? *(?:f32|id\.y|% D))|i32\(R\) - 1|f32\(R\)/;

export const isDish = (dish: number, side: number): boolean => Number.isInteger(Math.log2(dish)) && dish >= 16 && dish <= side;
/** Turns the program of one large world into that of many dishes. */
export function inDishes(program: string, dish: number): string {
  const begins = program.indexOf("const R = ");
  if (begins < 0 || !program.includes("fn square_of(")) return program; // it doesn't look around
  const at = program.indexOf("\n", begins) + 1,
    before = program.slice(0, at) + TURN.replace("DISH", String(dish));
  let after = program.slice(at);
  for (const [was, now] of LINES) after = after.replaceAll(was, now);
  const left = after.split("\n").find((line) => LEFT.test(line.replace(/id\.x \* 2u \+ off\) % R|own % R|i % R/g, "")));
  if (left) throw new Error(`Here something still goes around the whole world and not around a dish: ${left.slice(0, 200)}`);
  return before + after;
}
