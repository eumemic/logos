// The words of Logos that can be said with other words, in Logos. What stands here is what they mean, and most of them are nothing else: the compiler works out what stands here, as it does with a function that a world defines itself. All other words are the core of the language.
//
// A few have a shorter way besides (`f` in words.ts), which is faster, or takes more kinds of values. test/prelude.test.ts sees to it that the same comes out. What is wrong with the values that somebody gives them is said in words.ts, too.
//
// Names mean the words of the language here, whatever a world calls its own things. So nothing may stand here that worlds can name themselves (`later` and LATER in words.ts).
import { parse } from "./parse.ts";
import type { Expr } from "./parse.ts";

export const PRELUDE = `# Numbers
clamp(x, low, high) = min(max(x, low), high)
mix(a, b, t) = a + (b - a) * t
abs(x) = max(x, -x)
sign(x) = if x > 0 then 1 else if x < 0 then -1 else 0
round(x) = floor(x + 0.5)
sqrt(x) = x^0.5
sigmoid(x) = 1 / (1 + exp(-x))

# Rows
count(row) = sum(if row then 1 else 0)
share(row) = row / max(sum(row), 0.000000001)
softmax(row) = share(exp(row - max(row)))

# Directions
dot(v, w) = v.x * w.x + v.y * w.y
cross(v, w) = v.x * w.y - v.y * w.x
length(v) = sqrt(dot(v, v))
unit(v) = if length(v) > 0.000001 then v / max(length(v), 0.000001) else (0, 0)
limit(v, most) = v * min(1, most / max(length(v), 0.000000001))
direction(angle) = (cos(2 * pi * angle), sin(2 * pi * angle))
turned(v, angle) = (v.x * direction(angle).x - v.y * direction(angle).y, v.x * direction(angle).y + v.y * direction(angle).x)
fit(a, b) = 0.5 + 0.5 * cos(2 * pi * (a - b))

# What lies around
slope(grass, far) = ((smooth(grass(far, 0)) - smooth(grass(-far, 0))) / (2 * far), (smooth(grass(0, far)) - smooth(grass(0, -far))) / (2 * far))    # slope(grass) is slope(grass, 1)
toward(grass, far) = unit(slope(grass, far))    # toward(grass) is toward(grass, 1), and it finds what is a thousand times less steep, too. toward(front), to a single other cell, is core
near(r) = sum(others(there), there within r)
besides(soup, word) = sum(soup) - soup[word]    # or several words

# Luck
chance(p) = random() < p    # in a row each number has its own luck
bell() = sqrt(-2 * log(1 - random())) * cos(2 * pi * random())
jitter() = sqrt(-2 * log(1 - random())) * direction(random())

# Words of bits
bit(k) = 1 << k
without(word, bits) = word & xor(bits, 0xffff)
xor(a, b) = whole(a + b - 2 * (a & b))
lowest(word) = if word = 0 then 32 else ones(xor(word, whole(word - 1))) - 1
highest(word) = if word = 0 then 32 else count(word >= (1 << (0..15))) - 1
`;

/** What one of these words means. */
export interface Meaning {
  /** What it calls the values that it gets. */
  params: string[];
  value: Expr;
}
let known: Map<string, Meaning> | null = null;
/** All of them, by their names. */
export function meanings(): ReadonlyMap<string, Meaning> {
  if (known) return known;
  const { statements, mistakes } = parse(PRELUDE);
  if (mistakes.length) throw mistakes[0];
  return (known = new Map(
    statements.flatMap((s) => (s.t === "set" ? [[s.name, { params: (s.params ?? []).map((p) => p.name), value: s.value }]] : [])),
  ));
}
