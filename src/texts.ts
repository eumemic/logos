// The parts of the programs that are the same for all worlds, except for some numbers and names. wgsl.ts writes what follows from the laws of a world,
// and puts it in between.
//
// A backslash at the end of a line breaks it only here: in the program the line goes on.
import { FRESH, roundUp, TILE } from "./places.ts";

// ---------- what all programs begin with

/** The first lines of every program. Nothing that somebody has written in laws may stand in a program, not even in a remark: only names and numbers that the compiler gives. `none` is always 0, but no compiler can know that: exact.ts needs it. `tables`: how much of each substance fades and spreads, for waters with several substances. */
export const start = (tables: string): string => `// Written by Logos.
struct Settings { tick: u32, seed: u32, rate: f32, none: u32${tables} }
struct Cell { place: vec2f, speed: vec2f, energy: f32, age: u32, alive: u32, colour: u32 }
@group(0) @binding(0) var<uniform> p: Settings;
`;

/** The buffers, and how one calculates with places. `float`: of what water is an array, f32 or vec4f. `genes`: the buffer for genes, or nothing.
 *  What lies in `given` are 65,536ths, because only whole numbers can be added up by many at once. INV is what one of them is worth.
 *  The angle of (0, 0) is 0 here, where cards may say that it is no number at all. */
export const common = ({
  float,
  genes,
  side,
  cells,
  reach,
}: {
  float: string;
  genes: string;
  side: number;
  cells: number;
  reach: number;
}): string => `\
@group(0) @binding(1) var<storage, read_write> cells: array<Cell>;
@group(0) @binding(2) var<storage, read_write> state: array<f32>;            // what cells carry
@group(0) @binding(3) var<storage, read> water: array<${float}>;
@group(0) @binding(4) var<storage, read_write> next: array<${float}>;
@group(0) @binding(5) var<storage, read_write> given: array<atomic<i32>>;    \
// what cells give and take, what they want to take, and what they put down for each other
@group(0) @binding(6) var<storage, read_write> list: array<atomic<u32>>;     // the living cells, and the births of this step
${genes}
const R = ${side}u; const N = ${cells}u; const INV = 1.52587890625e-05;
fn hash(x: u32) -> u32 { let s = x * 747796405u + 2891336453u; \
let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn over(a: f32, b: f32) -> f32 { if (b != 0.0) { return a / b; } return select(select(-1e30, 1e30, a > 0.0), 0.0, a == 0.0); }
fn near(v: vec2f) -> vec2f { return clamp(v, vec2f(-${reach}.0), vec2f(${reach}.0)); }
fn square_of(v: vec2f) -> u32 { let q = vec2i(floor(v)) & vec2i(i32(R) - 1); return u32(q.y) * R + u32(q.x); }
fn inside(v: vec2f) -> vec2f { let q = v - floor(v / f32(R)) * f32(R); return select(q, vec2f(0.0), q >= vec2f(f32(R))); }
fn angle_of(y: f32, x: f32) -> f32 { if (x == 0.0 && y == 0.0) { return 0.0; } return atan2(y, x); }
`;

export const geneBuffer = (binding: number): string =>
  `@group(0) @binding(${binding}) var<storage, read_write> genes: array<u32>;`;

/** For looking between squares. `index`: which water it is, `at`: where it begins, `wide`: how many places a square has in it. */
export const look = ({ index, at, wide }: { index: number; at: number; wide: number }): string => {
  const of = (y: string, x: string) => `water[${at}u + (${y}.y * R + ${x}.x) * ${wide}u + e]`;
  return `/// How much of substance e there is at a place, from the four squares around it.
fn look_${index}(v: vec2f, e: u32) -> f32 {
  let g = v - 0.5; let c = vec2i(floor(g)); let t = g - floor(g); \
let a = vec2u(c & vec2i(i32(R) - 1)); let b = vec2u((c + 1) & vec2i(i32(R) - 1));
  return mix(mix(${of("a", "a")}, ${of("a", "b")}, t.x), mix(${of("b", "a")}, ${of("b", "b")}, t.x), t.y);
}`;
};

export const chance = `var<private> luck: u32;
fn chance(k: u32) -> f32 { return f32(hash(luck ^ (k * 0x9E3779B1u)) >> 8u) / 16777216.0; }`;

/** The colour of a cell, from three numbers. */
export const colour = (red: string, green: string, blue: string): string =>
  `pack4x8unorm(vec4f(clamp(vec3f(${red}, ${green}, ${blue}), vec3f(0.0), vec3f(1.0)), 0.0))`;

// ---------- taking from the water and giving to it

/** Puts a number down for others, at a place in `given`. */
export const putDown = ({ much, to }: { much: string; to: string }): string =>
  `atomicAdd(&given[${to}], i32(round(${much} * 65536.0)));`;
/** What all together have put down there. */
export const given = (at: string): string => `f32(atomicLoad(&given[${at}])) * INV`;

/** Which part of what is there a cell wants, as something that can be added up. If all cells came one after the other, each would take its part of what it
 *  finds, and in the end exp(-sum) would be left. It is rounded by chance, so that small parts are right on the average. `roll_` is a number from 0 to 1, the
 *  same one when a cell asks and when it gets something. */
export const eagerly = `/// Which part of what is there a cell wants, so that it can be added up: together they leave exp(-sum) of it.
fn eagerly(part_: f32, roll_: f32) -> u32 { return u32(min(-log(max(1.0 - part_, 1e-30)), 7.0) * 4096.0 + roll_); }
`;
/** Says that the cell wants this part of it. `limit`: a further condition. */
export const ask = ({ part, roll, to, limit }: { part: string; roll: string; to: string; limit: string }): string =>
  `{ let n = eagerly(${part}, ${roll}); if (n > 0u${limit}) { atomicAdd(&given[${to}], i32(n)); } }`;
/** What it gets: of all that is taken the share that it has in the sum. In whole 65,536ths, so that exactly this can be missing afterwards where it was.
 *  Two programs may round differently, so it isn't certain that its own wish is in the sum. Hence the max: without it something could be divided by nothing. */
export const taken = ({
  name,
  part,
  roll,
  luck,
  from,
  to,
}: {
  name: string;
  part: string;
  roll: string;
  luck: string;
  from: string;
  to: string;
}): string => `var ${name} = 0.0; { let n = eagerly(${part}, ${roll}); if (n > 0u) { \
let all = f32(max(atomicLoad(&given[${to}]), i32(n))); let have = water[${from}] * 65536.0; \
${name} = min(floor(have * (1.0 - exp(-all / 4096.0)) * f32(n) / all + ${luck}), floor(have)) * INV; } }`;

/** Gives something to a square, in whole numbers. `rounded`: how x becomes one, `limit`: a further condition. */
export const give = ({
  much,
  rounded,
  to,
  limit,
}: {
  much: string;
  rounded: string;
  to: string;
  limit: string;
}): string => `{ let x = (${much}) * 65536.0; let n = i32(${rounded}); \
if (n != 0${limit}) { atomicAdd(&given[${to}], n); } }`;

// ---------- the water

/** The same as `over`, for four numbers. */
export const overFour = `fn over_4(a: vec4f, b: vec4f) -> vec4f { \
return select(a / b, select(select(vec4f(-1e30), vec4f(1e30), a > vec4f(0.0)), vec4f(0.0), a == vec4f(0.0)), b == vec4f(0.0)); }`;

/** The number of a lane, if there are so many. In one direction there can't be more than 65,535 groups of 64, so what is more comes in the next row. */
const lane = (many: number): string => (many > 64 * 65535 ? "(id.x + id.y * 4194240u)" : "id.x");
/** Which square a lane does, or with which one it begins if it does four. */
const squareOf = ({ fours, squares }: { fours: boolean; squares: number }): string =>
  fours ? `${lane(squares / 4)} * 4u` : lane(squares);

/** What cells have given to four places in a row, and how one looks at four squares at once. */
export const inFours = `\
fn brought(k: u32) -> vec4f { return vec4f(vec4i(atomicLoad(&given[k]), atomicLoad(&given[k + 1u]), \
atomicLoad(&given[k + 2u]), atomicLoad(&given[k + 3u]))); }
/// Four squares in a row, in a list with one number for each square: their own numbers, and the sums of those at their sides and corners.
struct Around { own: vec4f, sides: vec4f, corners: vec4f }
fn around(o: u32, i: u32) -> Around {
  let x = i % R / 4u; let y = i / R; let l = (x + R / 4u - 1u) % (R / 4u); let r = (x + 1u) % (R / 4u); \
let up = (o + (y + R - 1u) % R * R) / 4u; let own = (o + y * R) / 4u; let down = (o + (y + 1u) % R * R) / 4u; \
let a = water[up + x]; let b = water[own + x]; let c = water[down + x];
  return Around(b, vec4f(water[own + l].w, b.xyz) + vec4f(b.yzw, water[own + r].x) + a + c, \
vec4f(water[up + l].w, a.xyz) + vec4f(a.yzw, water[up + r].x) + vec4f(water[down + l].w, c.xyz) + vec4f(c.yzw, water[down + r].x));
}
`;

/** `fours`: all waters have only one substance, so each lane does four squares. `lines`: what happens to each water. */
export const change = ({ fours, squares, lines }: { fours: boolean; squares: number; lines: string }): string => `
@compute @workgroup_size(64) fn change(@builtin(global_invocation_id) id: vec3u) {
  let i = ${squareOf({ fours, squares })}; if (i >= R * R) { return; }
${lines}
}
`;
export const spread = ({ fours, squares, lines }: { fours: boolean; squares: number; lines: string }): string => `
@compute @workgroup_size(64) fn spread(@builtin(global_invocation_id) id: vec3u) {
  let i = ${squareOf({ fours, squares })}; if (i >= R * R) { return; }
${fours ? "" : neighbours}${lines}
}
`;
/** A pass in which a lane does everything on a square. `luck`: what a square's luck comes from. */
const eachSquare = ({ name, squares, luck, lines }: { name: string; squares: number; luck: string; lines: string }): string => `
@compute @workgroup_size(64) fn ${name}(@builtin(global_invocation_id) id: vec3u) {
  let own = ${lane(squares)}; if (own >= R * R) { return; } let here = vec2f(f32(own % R), f32(own / R)) + 0.5; luck = ${luck};
  let x = here.x - f32(R / 2u); let y = here.y - f32(R / 2u);      // from the middle of the world
${lines}
}
`;
/** The same as `change`, if one thing depends on another; or `share`, in which squares work out what others need. */
export const law = ({ squares, lines, name = "change" }: { squares: number; lines: string; name?: string }): string =>
  eachSquare({ name, squares, luck: "hash(own ^ hash(p.tick ^ hash(p.seed)))", lines });
/** What a square puts down for others in the law of places, and how they read it. `place`: where in `given`. */
export const say = (place: string, x: string, kind: string): string =>
    `given[${place}] = ${{ f: `bitcast<i32>(select(${x}, 0.0, abs(${x}) < 1e-30))`, b: `select(0, 1, ${x})` }[kind] ?? `bitcast<i32>(${x})`};`,
  heard = (place: string, kind: string): string =>
    ({ f: `bitcast<f32>(given[${place}])`, b: `(given[${place}] != 0)` })[kind] ?? `bitcast<u32>(given[${place}])`;
/** A program in which nobody writes what somebody else reads in the same pass. There `given` can be a list like any other, which is quicker. */
export const calm = (program: string): string =>
  program.replace("given: array<atomic<i32>>", "given: array<i32>").replace(/atomicLoad\(&given\[([^\]]*)\]\)/g, "given[$1]");
const neighbours = `  let x = i % R; let l = (x + R - 1u) % R; let r = (x + 1u) % R; let own = i - x; \
let up = (own + R * R - R) % (R * R); let down = (own + R) % (R * R);
`;

/** What changes a water with several substances, four of them at a time. `law`: the lines that say what the light does.
 *  `n`: how many substances there are. In memory they take a multiple of four places (`wide`), and what is left over stays 0. */
export const changeRow = ({
  index,
  at,
  n,
  wide,
  law,
  given,
}: {
  index: number;
  at: number;
  n: number;
  wide: number;
  law: string;
  given: boolean;
}): string => `  for (var q = 0u; q < ${wide / 4}u; q++) {
    let was = water[${at / 4}u + i * ${wide / 4}u + q]; let k = ${at}u + i * ${wide}u + 4u * q; let e = vec4f(0.0, 1.0, 2.0, 3.0) + 4.0 * f32(q);
    var v = was - p.fade_${index}[q] * was${given ? " + brought(k) * INV" : ""};
${law}
    next[${at / 4}u + i * ${wide / 4}u + q] = ${n < wide ? `select(vec4f(0.0), max(v, vec4f(0.0)), e < vec4f(${n}.0))` : "max(v, vec4f(0.0))"};
  }`;

/** What changes a water with one substance, four squares at a time. `left`: what is left of it after fading, or nothing. `given`: whether there are cells that could have given something. */
export const changeOne = ({
  fours,
  at,
  left,
  law,
  given,
}: {
  fours: boolean;
  at: number;
  left: string | null;
  law: string;
  given: boolean;
}): string => `  ${fours ? "{" : "if (i % 4u == 0u) {"}
    var v = ${[...(left ? [left] : []), ...(given ? [`brought(${at}u + i) * INV`] : [])].join(" + ") || "vec4f(0.0)"};
${law}
    next[(${at}u + i) / 4u] = max(v, vec4f(0.0));
  }`;

/** How far four squares are from the middle of the world, for light that depends on the place. */
export const fromMiddle = `    let x = vec4f(0.5, 1.5, 2.5, 3.5) + f32(i % R) - f32(R / 2u); \
let y = vec4f(f32(i / R) + 0.5 - f32(R / 2u));      // from the middle of the world`;

export const spreadRow = ({ index, at, wide }: { index: number; at: number; wide: number }): string => {
  const of = (square: string) => `water[${at / 4}u + (${square}) * ${wide / 4}u + q]`;
  const sides = [of("own + l"), of("own + r"), of("up + x"), of("down + x")].join(" + ");
  const corners = [of("up + l"), of("up + r"), of("down + l"), of("down + r")].join(" + ");
  return `  for (var q = 0u; q < ${wide / 4}u; q++) {
    let v = ${of("i")}; let more = (4.0 * (${sides}) + (${corners}) - 20.0 * v) * 0.2;
    next[${at / 4}u + i * ${wide / 4}u + q] = max(v + p.spread_${index}[q] * more, vec4f(0.0));
  }`;
};

export const spreadOne = ({
  fours,
  at,
  spread,
}: {
  fours: boolean;
  at: number;
  spread: string;
}): string => `  ${fours ? "{" : "if (i % 4u == 0u) {"} let a = around(${at}u, i); \
next[(${at}u + i) / 4u] = max(a.own + ${spread} * (4.0 * a.sides + a.corners - 20.0 * a.own) * 0.2, vec4f(0.0)); }`;

// ---------- the soup

/** `places`: for how many words there is room on a square, `each`: how many numbers a square has.
 *  `wanted`, `table` and `more`: where in them the three parts begin that are only used during a step. */
export const soup = ({
  places,
  each,
  wanted,
  table,
  more,
}: {
  places: number;
  each: number;
  wanted: number;
  table: number;
  more: number;
}): string => `\
// --- the soup. All that belongs to a square lies side by side, ${each} numbers: what has happened there in this step \
(which rows of the table are in use, WISHED, and which rows of the second table); places for ${places} words,
// the used ones first (a word, and above it how much of it there is, in 65,536ths); how eagerly each of them is wanted; \
a table of what cells put in, in 4,096ths, in which all who put in the same word add up;
// and a second table for words whose row there has gone to another one: how much, and how much times the word, \
so that the word can be told from the two. (Only where two different words meet even there they are lost.)
@group(0) @binding(7) var<storage, read_write> soup: array<atomic<u32>>;
const EACH = ${each}u; const WISHED = 0x10000u; const WANTED = ${wanted}u; const TABLE = ${table}u; const MORE = ${more}u;
/// What is left at a place in the soup, if all together want what is there this eagerly. Rounded by chance, but for all who ask alike.
fn left_of(at: u32, e: u32, all: u32) -> u32 { \
return e - min(e, u32(f32(e) * (1.0 - exp(-f32(all) / 4096.0)) + f32(hash(at ^ hash(p.tick ^ p.seed)) >> 8u) / 16777216.0)); }
fn slot_of(word: u32) -> u32 { return ((word * 40503u) >> 12u) & 15u; }
fn other_of(word: u32) -> u32 { return ((word * 25717u) >> 13u) & 7u; }
fn much(s: u32, word: u32) -> f32 { var sum = 0u; for (var k = 1u; k <= ${places}u; k++) { \
let v = atomicLoad(&soup[s * EACH + k]); if (v == 0u) { break; } if ((v & 0xffffu) == word) { sum += v >> 16u; } } \
return f32(sum) * INV; }
fn remains(s: u32, word: u32) -> f32 {
  let at = s * EACH; var sum = 0u; for (var k = 1u; k <= ${places}u; k++) { \
let v = atomicLoad(&soup[at + k]); if (v == 0u) { break; } \
if ((v & 0xffffu) == word) { sum += left_of(at + k, v >> 16u, atomicLoad(&soup[at + WANTED + k])); } }
  let head = atomicLoad(&soup[at]); if (head != 0u) {
    let v = atomicLoad(&soup[at + TABLE + slot_of(word)]); if (v >> 16u == word) { sum += 16u * (v & 0xffffu); }
    if (head > 0x1ffffu) { let row = at + MORE + 2u * other_of(word); let n = atomicLoad(&soup[row]); \
if (atomicLoad(&soup[row + 1u]) == n * word) { sum += 16u * n; } }
  } return f32(sum) * INV;
}
`;

export const eager = `/// If a cell catches each molecule with this chance, how eagerly does it want them? \
Of several cells this can be added up: together they leave exp(-sum) of what there is, and each gets its share of the rest.
fn eager(chance_: f32) -> u32 { return u32(min(-log(max(1.0 - chance_, 1e-30)), 7.0) * 4096.0 + 0.5); }
`;

/** What cells do with the soup. */
export const soupCells = ({
  places,
}: {
  places: number;
}): string => `var<private> news: u32;      // what the cell has to report to its square
fn want(s: u32, word: u32, n: u32) { if (n == 0u) { return; } for (var k = 1u; k <= ${places}u; k++) { \
let v = atomicLoad(&soup[s * EACH + k]); if (v == 0u) { break; } \
if ((v & 0xffffu) == word) { atomicAdd(&soup[s * EACH + WANTED + k], n); news |= WISHED; } } }
fn scoop(s: u32, word: u32, n: u32) -> f32 { var sum = 0.0; if (n == 0u) { return 0.0; } for (var k = 1u; k <= ${places}u; k++) { \
let v = atomicLoad(&soup[s * EACH + k]); if (v == 0u) { break; } if ((v & 0xffffu) == word) { \
let all = f32(atomicLoad(&soup[s * EACH + WANTED + k])); sum += f32(v >> 16u) * (1.0 - exp(-all / 4096.0)) * f32(n) / all; } } \
return sum * INV; }
/// Says which word a cell will put in. Of words that want the same row of the table, the largest gets it.
fn announce(s: u32, word: u32) { if (word == 0u) { return; } let h = slot_of(word); \
atomicMax(&soup[s * EACH + TABLE + h], word << 16u); news |= 1u << h; }
fn pour(s: u32, word: u32, much: f32, luck_: f32) {
  let n = u32(max(much, 0.0) * 4096.0 + luck_); if (n == 0u || word == 0u) { return; } \
let at = s * EACH + TABLE + slot_of(word); if (atomicLoad(&soup[at]) >> 16u == word) { atomicAdd(&soup[at], n); return; }
  let h = other_of(word); let row = s * EACH + MORE + 2u * h; atomicAdd(&soup[row], n); atomicAdd(&soup[row + 1u], n * word); \
atomicOr(&soup[s * EACH], 0x20000u << h);
}
`;
/** A place in a list, without any compiler knowing which one it is: `none` is always 0 (see `start`). */
export const open = (place: string): string => `(${place}) | p.none`;
/** How much there is of everything in the soup but `known` words. */
export const strange = ({
  name,
  places,
  known,
}: {
  name: string;
  places: number;
  known: number;
}): string => `fn ${name}(s: u32, words: ptr<function, array<u32, ${known}>>) -> f32 {
  var sum = 0u; for (var k = 1u; k <= ${places}u; k++) { let v = atomicLoad(&soup[s * EACH + k]); if (v == 0u) { break; } \
var known = false; for (var e = 0u; e < ${known}u; e++) { if ((*words)[${open("e")}] == (v & 0xffffu)) { known = true; } } \
if (!known) { sum += v >> 16u; } } return f32(sum) * INV;
}
`;

/** `fade` and `stir`: how much of a word is lost in a step, and with which chance it goes over to the other square. */
export const stir = ({ places, fade, stir }: { places: number; fade: string; stir: string }): string => `\
var<private> luck: u32; var<private> put: array<array<u32, ${places}>, 2>; var<private> many: array<u32, 2>;
fn roll() -> f32 { luck = hash(luck); return f32(luck >> 8u) / 16777216.0; }
/// A word fades a little, and stays on its square or goes over to the other one. Equal words come together.
fn settle(q: u32, word: u32, e: u32) {
  if (e < 16u) { return; } let left = e - min(e, u32(f32(e) * ${fade} + roll())); if (left == 0u) { return; } \
let to_ = select(q, 1u - q, roll() < ${stir});
  for (var m = 0u; m < many[to_]; m++) { let w = put[to_][m]; \
if ((w & 0xffffu) == word && (w >> 16u) + left < 65536u) { put[to_][m] = w + (left << 16u); return; } } \
if (many[to_] < ${places}u) { put[to_][many[to_]] = (left << 16u) | word; many[to_]++; }
}
fn add(q: u32, word: u32, n: u32) { var e = 16u * min(n, 262140u); for (; e > 65535u; e -= 65535u) { settle(q, word, 65535u); } settle(q, word, e); }
/// Two neighbouring squares exchange some of what they hold: in turn it is the neighbour on the right, below, left and above. \
Before that, what cells have caught goes, and what they have put in comes.
@compute @workgroup_size(8, 16) fn stir(@builtin(global_invocation_id) id: vec3u) {
  let off = (p.tick & 3u) >> 1u; var a: vec2u; var b: vec2u; \
if ((p.tick & 1u) == 0u) { a = vec2u((id.x * 2u + off) % R, id.y); b = vec2u((a.x + 1u) % R, id.y); } \
else { a = vec2u(id.y, (id.x * 2u + off) % R); b = vec2u(id.y, (a.y + 1u) % R); }
  let sides = array<u32, 2>((a.y * R + a.x) * EACH, (b.y * R + b.x) * EACH); luck = hash(sides[0] ^ hash(p.tick * 7u + p.seed)); \
var had = array<u32, 2>(0u, 0u); many = array<u32, 2>(0u, 0u);
  for (var q = 0u; q < 2u; q++) {
    let s = sides[q]; let head = atomicLoad(&soup[s]);
    for (var k = 1u; k <= ${places}u; k++) {
      let v = atomicLoad(&soup[s + k]); if (v == 0u) { break; } had[q] = k; var e = v >> 16u;
      if ((head & WISHED) != 0u) { let all = atomicLoad(&soup[s + WANTED + k]); \
if (all != 0u) { atomicStore(&soup[s + WANTED + k], 0u); e = left_of(s + k, e, all); } }
      settle(q, v & 0xffffu, e);
    }
    if (head == 0u) { continue; } atomicStore(&soup[s], 0u);
    for (var f = head & 0xffffu; f != 0u; f &= f - 1u) { let at = s + TABLE + firstTrailingBit(f); \
let v = atomicLoad(&soup[at]); atomicStore(&soup[at], 0u); add(q, v >> 16u, v & 0xffffu); }
    for (var f = head >> 17u; f != 0u; f &= f - 1u) { let h = firstTrailingBit(f); let row = s + MORE + 2u * h; \
let n = atomicLoad(&soup[row]); let both = atomicLoad(&soup[row + 1u]); atomicStore(&soup[row], 0u); atomicStore(&soup[row + 1u], 0u); \
let word = both / max(n, 1u); if (word * n == both && other_of(word) == h) { add(q, word, n); } }
  }
  for (var q = 0u; q < 2u; q++) { for (var k = 0u; k < max(many[q], had[q]); k++) { \
atomicStore(&soup[sides[q] + 1u + k], select(0u, put[q][k], k < many[q])); } }
}
`;

// ---------- cells

/** How genes are read and written. `at`: where those of a cell begin: `genome` in most passes, and `born` for those of a new cell. `still`: whether cells stay where they are. Then the genes of 64 cells lie interleaved, one word of each after the other: so the lanes
 *  of a group, which all read the same word of their cells, find them side by side. */
export const readAlone = ({ words, still, looks }: { words: number; still: boolean; looks: string }): string => `
fn genome_of(i: u32) -> u32 { return ${still ? `(i - i % 64u) * ${words}u + i % 64u` : `i * ${words}u`}; }
fn any_word(at: u32, w: u32) -> u32 { return genes[at + w${still ? " * 64u" : ""}]; }
fn set_word(at: u32, w: u32, v: u32) { genes[at + w${still ? " * 64u" : ""}] = v; }
fn any_bits(at: u32, h: u32) -> u32 { return (any_word(at, h >> 1u) >> (16u * (h & 1u))) & 0xffffu; }
fn set_bits(at: u32, h: u32, v: u32) { let k = 16u * (h & 1u); \
set_word(at, h >> 1u, (any_word(at, h >> 1u) & (0xffff0000u >> k)) | ((v & 0xffffu) << k)); }
fn any_gene(at: u32, h: u32) -> f32 { let g = unpack2x16float(any_word(at, h >> 1u)); return select(g.x, g.y, (h & 1u) == 1u); }
fn set_gene(at: u32, h: u32, v: f32) { set_bits(at, h, pack2x16float(vec2f(v, 0.0)) & 0xffffu); }
/// An angle from 0 to 1. What would be rounded to 1 in a gene is a full turn, 0.
fn turn(x: f32) -> f32 { let t = fract(x); return select(t, 0.0, t >= 0.999755859375); }
${chance}
${looks}
`;

/** What cells can know of single others. `known`: from where on in the list it stands what they have put down for that, `each` numbers for each cell. `seats` and `wants`: where in `given` it stands who meets whom, and how much is wanted of each cell, of so many (`wanted`) amounts.
 *  `state`: how many numbers a cell carries. `ties`: whether cells remember others, `meets`: whether they meet. `gone`: where among its numbers a cell says that it has died in this step, or -1 if nobody asks.
 *  Two cells of a square meet, the one with the highest lot and the one with the lowest. Their lots are their keys, shuffled in another way in every step. If two have the same one, nobody could say on every card alike which of the two it is, so then nobody meets there. */
export const singles = ({
  known,
  each,
  seats,
  wants,
  wanted,
  state,
  ties,
  meets,
  gone,
}: {
  known: number;
  each: number;
  seats: number;
  wants: number;
  wanted: number;
  state: number;
  ties: unknown[];
  meets: boolean;
  gone: number;
}): string => `\
// --- single other cells: w is the place of one in memory plus one, or 0 if there is nobody. Behind everything else in the list stands what others may know of a cell
fn around(d: f32) -> f32 { return d - floor(d / f32(R) + 0.5) * f32(R); }
fn noted(x: f32) -> u32 { return bitcast<u32>(select(x, 0.0, abs(x) < 1e-30)); }
fn told(w: u32, k: u32) -> u32 { if (w == 0u) { return 0u; } return atomicLoad(&list[${known}u + (w - 1u) * ${each}u + k]); }
fn their_gene(w: u32, h: u32) -> f32 { if (w == 0u) { return 0.0; } return any_gene(genome_of(w - 1u), h); }
fn their_bits(w: u32, h: u32) -> u32 { if (w == 0u) { return 0u; } return any_bits(genome_of(w - 1u), h); }
fn their_state(w: u32, k: u32) -> f32 { if (w == 0u) { return 0.0; } return state[(w - 1u) * ${state}u + k]; }
${
  wanted
    ? `fn their_want(w: u32, k: u32) -> f32 { if (w == 0u) { return 0.0; } return ${given(`${wants}u + (w - 1u) * ${wanted}u + k`)}; }
`
    : ""
}${
  ties.length
    ? `/// Whom a cell remembers from now on: nobody any more, if that one is more than 8 squares away or has died. (Who has just been born, or comes from a state, is marked: in the place of somebody who has died a new cell can lie.)
fn tended(f: u32, here: vec2f) -> f32 { if (f == 0u) { return 0.0; } let w = f & ${FRESH - 1}u; let it = cells[w - 1u]; \
let x = around(it.place.x - here.x); let y = around(it.place.y - here.y); if (x * x + y * y > 64.0 || (f < ${FRESH}u && (it.alive == 0u || it.age == 0u))) { return 0.0; } return f32(w); }
`
    : ""
}${
  meets
    ? `fn lot_of(key: u32) -> i32 { return i32(hash(key ^ hash(p.tick ^ hash(p.seed ^ 0x6d6574u))) >> 1u); }
fn draw(own: u32, key: u32) { let lot = lot_of(key); atomicMax(&given[${seats}u + own * 4u], lot); atomicMax(&given[${seats}u + own * 4u + 1u], 2147483647 - lot); }
/// Whoever has the highest lot or the lowest one, but not both, says who it is. If two say so at the same place, one can see that.
fn claim(own: u32, key: u32, i: u32) { let seat = ${seats}u + own * 4u; let lot = lot_of(key); let highest = atomicLoad(&given[seat]) == lot; let lowest = atomicLoad(&given[seat + 1u]) == 2147483647 - lot; \
if (highest != lowest) { atomicAdd(&given[seat + select(3u, 2u, highest)], i32(0x1000000u + i)); } }
fn met_by(own: u32, i: u32) -> u32 { let seat = ${seats}u + own * 4u; let a = u32(atomicLoad(&given[seat + 2u])); let b = u32(atomicLoad(&given[seat + 3u])); \
if (a >> 24u != 1u || b >> 24u != 1u) { return 0u; } if (a == 0x1000000u + i) { return b - 0xffffffu; } if (b == 0x1000000u + i) { return a - 0xffffffu; } return 0u; }
`
    : ""
}${
  gone >= 0
    ? `/// The same cell, unless it has died in this step.
fn lives_on(w: u32) -> u32 { if (told(w, ${gone}u) != 0u) { return 0u; } return w; }
fn dealt(k: u32) -> f32 { return f32(hash(hash(luck ^ 0x6465616cu) ^ (k * 0x9E3779B1u)) >> 8u) / 16777216.0; }
/// From whom a daughter has the part k of her genes: from her mother, or in so many cases from the other one.
fn parent(genome: u32, other: u32, share: f32, k: u32) -> u32 { if (other != 0u && dealt(k) < share) { return genome_of(other - 1u); } return genome; }
`
    : ""
}`;

/** For nets: their genes are read two at a time. */
export const genePair = `fn gene_pair(at: u32, w: u32) -> vec2f { return unpack2x16float(any_word(at, w)); }
`;
/** Adds to s what four units of a net hear of two numbers, x and y, or four of the numbers that it says. Their genes lie side by side (see places.ts), and what goes in has to be fetched only once for all four. */
const hear = (from: string): string =>
  `let both_ = ${from}; let a = gene_pair(genome, at); let b = gene_pair(genome, at + 1u); let c = gene_pair(genome, at + 2u); let d = gene_pair(genome, at + 3u); \
at += 4u; s += vec4f(a.x, b.x, c.x, d.x) * both_.x + vec4f(a.y, b.y, c.y, d.y) * both_.y;`;
/** A net, for one lane: it goes through its units, and then through all that the net says. `said`: how that is called, `many`: how many numbers it is.
 *  `feed`: the lines that put what it senses into in_. `own`: where in `state` its units keep what they have said last, `remember`: whether they do so now.
 *  `units`: how many of them a cell has, `most`: how many there can be. The rest says where its genes lie, in pairs.
 *  Units and what they say are worked out and stored in fours. (Stored one by one, some of them were 0 on Apple's cards when a net was large: a fault of their compiler. test/cases/large.logos is there to notice that.) */
export const net = ({
  said,
  many,
  when,
  feed,
  senses,
  wide,
  most,
  units,
  own,
  remember,
  at,
  out,
  each,
  bias,
}: {
  said: string;
  many: number;
  when: string;
  feed: string;
  senses: number;
  wide: number;
  most: number;
  units: string;
  own: string;
  remember: boolean;
  at: number;
  out: number;
  each: number;
  bias: number;
}): string => `\
  var ${said}: array<vec4f, ${roundUp(many, TILE) / TILE}>; if (${when}) { var in_: array<vec2f, ${wide}>; var out_: array<vec4f, ${roundUp(most, TILE) / TILE}>;
${feed}
    let units = ${units}; for (var u = 0u; u < units; u++) { let k = ${senses}u + u; in_[k >> 1u][k & 1u] = state[${own} + u]; } \
let pairs = (${senses}u + units + 1u) / 2u; let half = (units + 1u) / 2u;
    for (var u = 0u; u < ${most}u; u += ${TILE}u) { var s = vec4f(0.0); if (u < units) { var at = ${at}u + u * ${wide}u; for (var k = 0u; k < pairs; k++) { ${hear("in_[k]")} } } \
let h = select(vec4f(0.0), tanh(clamp(s, vec4f(-16.0), vec4f(16.0))), vec4u(u) + vec4u(0u, 1u, 2u, 3u) < vec4u(units)); out_[u / ${TILE}u] = h;${
  remember ? ` for (var j = 0u; j < min(${TILE}u, ${most}u - u); j++) { state[${own} + u + j] = h[j]; }` : ""
} }
    for (var r = 0u; r < ${many}u; r += ${TILE}u) { var at = ${out}u + r * ${each}u; let e_ = at + ${TILE * bias}u; \
var s = vec4f(gene_pair(genome, e_).x, gene_pair(genome, e_ + 1u).x, gene_pair(genome, e_ + 2u).x, gene_pair(genome, e_ + 3u).x); for (var k = 0u; k < half; k++) { \
let o = out_[k >> 1u]; ${hear("select(o.xy, o.zw, (k & 1u) == 1u)")} } ${said}[r / ${TILE}u] = s; }
  }`;
/** Where the connections of a net lie. They are counted row by row, first those of the units, then those of what it says; in memory four rows lie side by side. `placed_`: where the connection e lies, `counted_`: which one lies at a place, or a very large
 *  number if none does. */
export const inTiles = `\
fn tiled(r: u32, k: u32, wide: u32) -> u32 { return (r - r % ${TILE}u) * wide + (k >> 1u) * ${2 * TILE}u + (r % ${TILE}u) * 2u + (k & 1u); }
fn row_in_tiles(p: u32, wide: u32) -> u32 { return p / (${TILE}u * wide) * ${TILE}u + (p % ${2 * TILE}u) / 2u; }
fn place_in_row(p: u32, wide: u32) -> u32 { return (p % (${TILE}u * wide)) / ${2 * TILE}u * 2u + (p & 1u); }`;
export const inNet = ({
  name,
  units,
  wide,
  many,
  each,
  out,
}: {
  name: string;
  units: number;
  wide: number;
  many: number;
  each: number;
  out: number;
}): string => `\
fn placed_${name}(e: u32) -> u32 { if (e < ${units * wide}u) { return tiled(e / ${wide}u, e % ${wide}u, ${wide}u); } let f = e - ${units * wide}u; return ${out}u + tiled(f / ${each}u, f % ${each}u, ${each}u); }
fn counted_${name}(p: u32) -> u32 { if (p < ${out}u) { let r = row_in_tiles(p, ${wide}u); return select(0xffffffffu, r * ${wide}u + place_in_row(p, ${wide}u), r < ${units}u); } \
let q = p - ${out}u; let r = row_in_tiles(q, ${each}u); return select(0xffffffffu, ${units * wide}u + r * ${each}u + place_in_row(q, ${each}u), r < ${many}u); }`;

/** A pass over all cells, in which each lane works on one of them. */
export const passAlone = ({
  name,
  lines,
}: {
  name: string;
  lines: string;
}): string => `@compute @workgroup_size(64) fn ${name}(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= atomicLoad(&list[1])) { return; } var pt = cells[i]; if (pt.alive == 0u) { return; } let genome = genome_of(i); \
let here = pt.place; let own = square_of(here); luck = hash(pt.alive ^ hash(p.tick ^ hash(p.seed)));
${lines}
}
`;

/** Behind `live`. `row`: where in `list` it stands who divides. */
export const whoDivides = ({ lines, when, row }: { lines: string; when: string; row: number }): string => `
  { let here = pt.place; let own = square_of(here); luck = hash(pt.alive ^ hash(p.tick ^ hash(p.seed ^ 77u)));      // does it divide, where it is now?
${lines}
    if (${when}) { atomicStore(&list[${row}u + atomicAdd(&list[0], 1u)], i); } }`;

/** If cells stay where they are, two more things stand in `list`: which places are free (list[6] says how many), and what is known about the births of the last steps, four numbers for each (see ENTRY in births.ts). Those of this step begin at the number
 *  that list[7] says. `logs`: so many births fit in there, beside those of the present step. If there were more, before somebody has read them, list[8] is 1. */
export interface Still {
  free: number;
  log: number;
  logs: number;
}
/** So many places stay empty: whoever works out genes again needs a few more places than there are cells (see births.ts). */
export const SPARE = 64;
/** A cell has died: its place is free. */
export const leave = ({ free }: Still): string => `atomicStore(&list[${free}u + atomicAdd(&list[6], 1u)], i); `;

/** `row`: where in `list` it stands who divides. `lines`: what has to be known, `away`: how far from its mother the new cell begins, `gets`: what both get. */
export const splitAlone = ({
  row,
  words,
  state,
  still,
  lines,
  away,
  gets,
}: {
  row: number;
  words: number;
  state: number;
  still: Still | null;
  lines: string;
  away: string;
  gets: string;
}): string => `\
/// A cell divides. ${still ? "The new one takes a place that is free." : "The new one comes behind all others, until they are sorted the next time."}
@compute @workgroup_size(64) fn split(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= atomicLoad(&list[0])) { return; } let i = atomicLoad(&list[${row}u + id.x]); var pt = cells[i]; let genome = genome_of(i); \
let here = pt.place; let own = square_of(here); luck = hash(pt.alive ^ hash(p.tick ^ hash(p.seed ^ 77u)));${
  still ? ` let entry = ${still.log}u + 4u * (atomicLoad(&list[7]) + id.x); atomicStore(&list[entry + 1u], 0u);` : ""
}
${lines}
  if (chance(9000u) * f32(atomicLoad(&list[0])) >= f32(atomicLoad(&list[4]))) { return; }      // when there isn't room for all, luck decides
${
  still
    ? `  let free = atomicSub(&list[6], 1u); if (free <= ${SPARE}u || free > N || id.x > 65534u) { atomicAdd(&list[6], 1u); atomicAdd(&list[5], 1u); return; }
  let child = atomicLoad(&list[${still.free}u + free - 1u]); atomicMax(&list[1], child + 1u); \
atomicStore(&list[entry], i); atomicStore(&list[entry + 1u], child + 1u); atomicStore(&list[entry + 2u], pt.alive); atomicStore(&list[entry + 3u], p.tick);`
    : `  let child = atomicAdd(&list[1], 1u); if (child >= N) { atomicAdd(&list[5], 1u); return; }`
}
  atomicAdd(&list[2], 1u); let born = genome_of(child); \
var c = pt; c.place = inside(pt.place + near(vec2f(${away}))); c.age = 0u; c.alive = max(hash(luck ^ 0x6b6579u), 1u); \
for (var g = 0u; g < ${state}u; g++) { state[child * ${state}u + g] = state[i * ${state}u + g]; }${
  still ? "" : ` for (var g = 0u; g < ${words}u; g++) { set_word(born, g, any_word(genome, g)); }`
}
${gets}
  cells[i] = pt; cells[child] = c;
}
`;
/** Copies the genes of new cells if cells stay where they are, because then they are many: 256 lanes do one cell, each of them so many words. All that it has to know about a birth stands in the log, so the same births can happen again later (births.ts).
 *  `lines`: what has to be known of the mother, `gene`: what becomes of the gene h (its bits are in b, as the mother has them). */
export const copy = ({ words, still, lines, gene }: { words: number; still: Still; lines: string; gene: string }): string => `\
/// The genes of the new cells, with some mistakes.
@compute @workgroup_size(256) fn copy(@builtin(global_invocation_id) id: vec3u) {
  let entry = ${still.log}u + 4u * (atomicLoad(&list[7]) + (id.x >> 8u)); let child = atomicLoad(&list[entry + 1u]); if (child == 0u) { return; } \
let genome = genome_of(atomicLoad(&list[entry])); let born = genome_of(child - 1u); let when = atomicLoad(&list[entry + 3u]); \
luck = hash(atomicLoad(&list[entry + 2u]) ^ hash(when ^ hash(p.seed ^ 77u)));
${lines}
  for (var w = id.x & 255u; w < ${words}u; w += 256u) { var both = 0u; for (var half_ = 0u; half_ < 2u; half_++) { let h = 2u * w + half_; var b = any_bits(genome, h);
${gene}
    both |= b << (16u * half_); } set_word(born, w, both); }
}
`;

/** Which two substances (a_ and b_) trade places in the genes of a new cell, if they do: r_ says so. `among`: how many substances there are. */
export const trades = (
  among: number,
): string => `    let r_ = chance(690u); let a_ = u32(chance(691u) * ${among}.0) % ${among}u; \
let b_ = (a_ + 1u + u32(chance(692u) * ${Math.max(among - 1, 1)}.0)) % ${among}u;      // two substances trade places`;
/** Where in the genes of a net those of its senses and of what it says lie that belong to one substance each. `e`: how many genes from the beginning of the net. `out`: from where on that is said, `wide` and `each`: how many genes a unit has, and a
 *  number that is said; `senses`: where rows of senses begin, and in how many steps they go on; `says`: where rows begin that are said. A row has a number for each of the `among` substances. */
export const movedInNet = ({
  name,
  among,
  out,
  wide,
  each,
  senses,
  says,
}: {
  name: string;
  among: number;
  out: number;
  wide: number;
  each: number;
  senses: [at: number, step: number][];
  says: number[];
}): string => {
  const row = (x: string, at: number, step: number) =>
    `if (${x} >= ${at}u && ${x} < ${at + among * step}u) { let k = (${x} - ${at}u) / ${step}u; return x + (other_place(k, a, b) - k) * ${step}u; }`;
  return `/// From where a sense comes when the substances a and b trade places, and a gene of the net: whatever belongs to a substance goes along.
fn moved_sense_${name}(x: u32, a: u32, b: u32) -> u32 { ${senses.map(([at, step]) => row("x", at, step)).join(" ")} return x; }
fn moved_${name}(x: u32, a: u32, b: u32) -> u32 { if (x < ${out}u) { let c = x % ${wide}u; return x - c + moved_sense_${name}(c, a, b); } \
${says.map((at) => row("x", at, each)).join(" ")} return x; }`;
};
export const otherPlace = `fn other_place(e: u32, a: u32, b: u32) -> u32 { return select(select(e, a, e == b), b, e == a); }`;
/** From which place of its mother's genes one comes. `swap`: how often two substances trade places, `moved`: where it comes from then. */
export const traded = (swap: string, moved: string): string => `select(e, ${moved}, r_ < ${swap})`;

/** Keeps count of the cells. `row`: where in `list` it stands who divides. */
export const counting = ({
  cells,
  room,
  row,
  still,
}: {
  cells: number;
  room: number;
  row: number;
  still: Still | null;
}): string => `\
@group(0) @binding(1) var<storage, read_write> list: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read_write> drawn: array<u32>;             // for the picture: how many places are to be looked at
const N = ${cells}u; const ROOM = ${room}u; const ROW = ${row}u;
// The list: how many cells divide in this step, how many places are in use, how many cells live, how many there are after sorting, \
for how many more there is room, how many births have failed because all places were in use (that should never happen); if cells stay where they are (see Still), how many places are free, where the births of this step begin in the log, and whether some were lost; \
and from ROW on who divides.
// And how many groups of 64 lanes the passes over cells need (from drawn[4] on), and that over births (from drawn[8] on): so nobody goes through places that are empty. From drawn[12] on: a group for each birth.
fn lead(top: u32) { atomicStore(&list[0], 0u); atomicStore(&list[1], top); drawn[0] = 4u; drawn[1] = top; drawn[2] = 0u; drawn[3] = 0u; drawn[4] = (top + 63u) / 64u; drawn[5] = 1u; drawn[6] = 1u; }
@compute @workgroup_size(1) fn plan() { ${
  still ? `if (atomicLoad(&list[7]) > ${still.logs}u) { atomicStore(&list[7], 0u); atomicStore(&list[8], 1u); } ` : ""
}atomicStore(&list[4], ROOM - min(atomicLoad(&list[2]), ROOM)); drawn[8] = (atomicLoad(&list[0]) + 63u) / 64u; drawn[9] = 1u; drawn[10] = 1u; \
drawn[12] = min(atomicLoad(&list[0]), 65535u); drawn[13] = 1u; drawn[14] = 1u; }
@compute @workgroup_size(1) fn close() { ${still ? "atomicAdd(&list[7], min(atomicLoad(&list[0]), 65535u)); " : ""}lead(min(atomicLoad(&list[1]), N)); }
`;
/** Sorts the cells, behind what counts them. While they are sorted it stands from ROW on how many there are on each square. `blocks`: where the sums of these are. `ties`: where among what a cell carries it stands whom it remembers, `moved`: from where on in the list one finds out where everybody has gone. */
export const sorting = ({
  side,
  blocks,
  state,
  words,
  ties,
  moved,
}: {
  side: number;
  blocks: number;
  state: number;
  words: number;
  ties: number[];
  moved: number;
}): string => `
@group(0) @binding(3) var<storage, read_write> cells: array<Cell>;
@group(0) @binding(4) var<storage, read_write> state: array<f32>;
@group(0) @binding(5) var<storage, read_write> genes: array<u32>;
@group(0) @binding(6) var<storage, read_write> cells_: array<Cell>;           \
// the same once more: from time to time the cells move from one to the other
@group(0) @binding(7) var<storage, read_write> state_: array<f32>;
@group(0) @binding(8) var<storage, read_write> genes_: array<u32>;
const R = ${side}u; const BLOCKS = ${blocks}u;
// Now and then the cells are sorted by where they are, so that those that are close to each other also lie close in memory: \
then a card has to fetch much less. For this the cells on each square are counted.
fn rank(v: vec2f) -> u32 { let q = vec2u(v) & vec2u(R - 1u); \
return ((q.y >> 3u) * (R >> 3u) + (q.x >> 3u)) * 64u + (q.y & 7u) * 8u + (q.x & 7u); }
@compute @workgroup_size(64) fn count(@builtin(global_invocation_id) id: vec3u) { \
if (id.x < atomicLoad(&list[1]) && cells[id.x].alive != 0u) { atomicAdd(&list[ROW + rank(cells[id.x].place)], 1u); } }
@compute @workgroup_size(64) fn sums(@builtin(global_invocation_id) id: vec3u) { if (id.x * 256u >= R * R) { return; } \
var s = 0u; for (var k = 0u; k < 256u; k++) { s += atomicLoad(&list[ROW + id.x * 256u + k]); } atomicStore(&list[BLOCKS + id.x], s); }
var<workgroup> part: array<u32, 64>;
@compute @workgroup_size(64) fn total(@builtin(local_invocation_index) l: u32) {
  let own = max(R * R / 16384u, 1u); let from_ = l * own; let to_ = min(from_ + own, R * R / 256u); \
var s = 0u; for (var b = from_; b < to_; b++) { s += atomicLoad(&list[BLOCKS + b]); } part[l] = s; workgroupBarrier();
  s = 0u; for (var j = 0u; j < l; j++) { s += part[j]; } for (var b = from_; b < to_; b++) { \
let n = atomicLoad(&list[BLOCKS + b]); atomicStore(&list[BLOCKS + b], s); s += n; } if (l == 63u) { atomicStore(&list[3], s); }
}
@compute @workgroup_size(64) fn places(@builtin(global_invocation_id) id: vec3u) { if (id.x * 256u >= R * R) { return; } \
var s = atomicLoad(&list[BLOCKS + id.x]); for (var k = 0u; k < 256u; k++) { let at = ROW + id.x * 256u + k; \
let n = atomicLoad(&list[at]); atomicStore(&list[at], s); s += n; } }
@compute @workgroup_size(64) fn shift(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= atomicLoad(&list[1])${ties.length ? `) { return; } if (cells[i].alive == 0u) { atomicStore(&list[${moved}u + i], 0u); return; }` : " || cells[i].alive == 0u) { return; }"} \
let j = atomicAdd(&list[ROW + rank(cells[i].place)], 1u); cells_[j] = cells[i];${ties.length ? ` atomicStore(&list[${moved}u + i], j + 1u);` : ""}
  for (var k = 0u; k < ${state}u; k++) { state_[j * ${state}u + k] = state[i * ${state}u + k]; } \
for (var k = 0u; k < ${words}u; k++) { genes_[j * ${words}u + k] = genes[i * ${words}u + k]; }
}
@compute @workgroup_size(1) fn sorted() { lead(atomicLoad(&list[3])); }
${
  ties.length
    ? `/// Whoever remembers a cell finds it where it lies now, and nobody if it has died.
fn found(f: f32) -> f32 { let w = u32(f); if (w == 0u) { return 0.0; } let now = atomicLoad(&list[${moved}u + (w & ${FRESH - 1}u) - 1u]); if (now == 0u) { return 0.0; } return f32(now | (w & ${FRESH}u)); }
@compute @workgroup_size(64) fn follow(@builtin(global_invocation_id) id: vec3u) { if (id.x >= atomicLoad(&list[3])) { return; } ${ties
        .map((k) => `state_[id.x * ${state}u + ${k}u] = found(state_[id.x * ${state}u + ${k}u]);`)
        .join(" ")} }
`
    : ""
}`;

// ---------- how it looks

/** The colours of all cells. */
export const tint = ({ lines, colour }: { lines: string; colour: string }): string => `\
/// The colours of the cells. They have no effect on anything, and are only worked out when somebody looks.
@compute @workgroup_size(64) fn tint(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= atomicLoad(&list[1])) { return; } let pt = cells[i]; if (pt.alive == 0u) { return; } let genome = genome_of(i); \
let here = pt.place; let own = square_of(here); luck = hash(pt.alive ^ hash(p.tick ^ hash(p.seed)));
${lines}
  cells[i].colour = ${colour};
}
`;

/** The colours of places. `lines`: what has to be calculated, `red`, `green` and `blue`: what comes out, one point for each square. */
export const paint = ({
  lines,
  red,
  green,
  blue,
}: {
  lines: string;
  red: string;
  green: string;
  blue: string;
}): string => `@group(1) @binding(0) var picture: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(16, 16) fn paint(@builtin(global_invocation_id) id: vec3u) {
  let own = id.y * R + id.x; let here = vec2f(id.xy) + 0.5; luck = hash(own ^ hash(p.tick ^ hash(p.seed)));
${lines}
  let grain = fract(sin(dot(vec2f(id.xy), vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;      // so that faint shades have no steps
  textureStore(picture, id.xy, vec4f(vec3f(${red}, ${green}, ${blue}) + grain / 255.0, 1.0));
}
`;
