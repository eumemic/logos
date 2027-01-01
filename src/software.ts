// A graphics card made of software: translates the programs of a world (WGSL) into JavaScript and runs them under the same run.ts, one lane after the other.
// It is slow, but every calculation in it is defined to the last bit: + - * round to the nearest f32, to the even one of two (Math.fround of a double does exactly that), and nothing is fused, reordered or flushed.
// So it says what a program with exact numbers (exact.ts) has to give, on any card. It is also strict where cards are lenient: reading or writing outside of a list, or packing a number that isn't exact, stops it.
import { TOKEN, LEVEL } from "./exact.ts";
import type { Compiled } from "./compile.ts";
import { open } from "./run.ts";
import type { World } from "./run.ts";
import type { State } from "./state.ts";

/** A type: its name in WGSL, "num" or "int" for a number that is written without one, or a list. */
type Type = string | List;
interface List {
  of: Type;
  /** How long it is, as text; null: as long as the memory that belongs to it. */
  n: string | null;
}
/** Something that has a value, in JavaScript. */
interface Value {
  t: Type;
  x: string;
  /** What it is worth, if that is known already. */
  c?: number;
  /** How something is put there; then it is also something that others can change. */
  set?: (value: string) => string;
  /** For atomics: the list, and the place in it. */
  list?: string;
  at?: string;
  /** In memory that is bound to the program: its name there, and at which word it begins. */
  mem?: [name: string, at: string];
}
interface Name {
  t: Type;
  c?: number;
  kind?: "bound" | "shared" | "own" | "constant";
}
interface Entry {
  size: number[];
  /** Which number of the lane each argument is. */
  takes: (string | undefined)[];
  /** Do its lanes wait for each other? */
  waits: boolean;
}
type Lane = Generator<unknown, unknown>;
/** A translated program, with everything that it keeps. */
interface Program {
  bind(binding: number, buffer: ArrayBuffer, from: number, bytes: number): void;
  entries: Record<string, (...args: unknown[]) => Lane | void>;
  /** A new group, a new pass (-1) or lane, and what a lane has for itself. */
  begin(): void;
  next(lane: number): void;
  fresh(): void;
  mine(): unknown[];
  restore(own: unknown[]): void;
}
interface Translated {
  text: string;
  entries: Record<string, Entry>;
  make(): Program;
}
/** How exactly it is to behave where cards may differ. */
export interface Way {
  way?: keyof typeof WAYS;
  /** Packs numbers even if they aren't exact. */
  loose?: boolean;
  /** Stops if two lanes use the same word in one pass and one of them writes it. */
  races?: boolean;
}

const VEC: Record<string, [of: string, many: number]> = {};
for (const n of [2, 3, 4])
  for (const [s, t] of [
    ["f", "f32"],
    ["u", "u32"],
    ["i", "i32"],
    ["b", "bool"],
  ])
    VEC[`vec${n}${s}`] = [t, n];
const vec = (n: number | string, t: Type): string => `vec${n}${t === "num" ? "f" : t === "int" ? "i" : String(t)[0]}`,
  ARRAYS: Record<string, string> = { f32: "Float32Array", u32: "Uint32Array", i32: "Int32Array" },
  arrayOf = (t: Type): string | undefined => (typeof t === "string" ? ARRAYS[t] : undefined),
  vecOf = (t: Type): [string, number] | undefined => (typeof t === "string" ? VEC[t] : undefined);

// ---------- what the translated programs call

const HELP = `
const F = Math.fround, fb = new Float32Array(1), ub = new Uint32Array(fb.buffer), ib = new Int32Array(fb.buffer);
const f2u = (x) => { fb[0] = x; return ub[0]; }, f2i = (x) => { fb[0] = x; return ib[0]; }, u2f = (x) => { ub[0] = x; return fb[0]; };
const ix = (i, n) => { if (!(i >= 0 && i < n)) throw new RangeError("place " + i + " of " + n); return i; };
const un = (f) => (a) => Array.isArray(a) ? a.map(f) : f(a);
const each = (f) => (a, b) => Array.isArray(a) ? (Array.isArray(b) ? a.map((x, i) => f(x, b[i])) : a.map((x) => f(x, b))) : Array.isArray(b) ? b.map((y) => f(a, y)) : f(a, b);
const addf = each((a, b) => F(a + b)), subf = each((a, b) => F(a - b)), mulf = each((a, b) => F(a * b)), divf = each((a, b) => F(a / b));
const addu = each((a, b) => (a + b) >>> 0), subu = each((a, b) => (a - b) >>> 0), mulu = each((a, b) => Math.imul(a, b) >>> 0), divu = each((a, b) => b ? Math.floor(a / b) : a), modu = each((a, b) => b ? a % b : 0);
const addi = each((a, b) => (a + b) | 0), subi = each((a, b) => (a - b) | 0), muli = each((a, b) => Math.imul(a, b)), divi = each((a, b) => b ? Math.trunc(a / b) | 0 : a), modi = each((a, b) => b ? (a % b) | 0 : 0);
const andu = each((a, b) => (a & b) >>> 0), oru = each((a, b) => (a | b) >>> 0), xoru = each((a, b) => (a ^ b) >>> 0), shlu = each((a, b) => (a << (b & 31)) >>> 0), shru = each((a, b) => a >>> (b & 31));
const andi = each((a, b) => a & b), ori = each((a, b) => a | b), xori = each((a, b) => a ^ b), shli = each((a, b) => a << (b & 31)), shri = each((a, b) => a >> (b & 31));
const andb = each((a, b) => a && b), orb = each((a, b) => a || b);
const lt = each((a, b) => a < b), le = each((a, b) => a <= b), gt = each((a, b) => a > b), ge = each((a, b) => a >= b), eq = each((a, b) => a === b), ne = each((a, b) => a !== b);
const neg = un((a) => -a), not = un((a) => !a), invu = un((a) => ~a >>> 0), invi = un((a) => ~a);
const toF = un(F), toU = un((x) => x > 0 ? Math.min(Math.trunc(x), 4294967040) : 0), toI = un((x) => x !== x ? 0 : Math.max(-2147483648, Math.min(2147483520, Math.trunc(x))) | 0), i2u = un((x) => x >>> 0), u2i = un((x) => x | 0);
const F2U = un(f2u), F2I = un(f2i), U2F = un(u2f), I2F = un((x) => u2f(x >>> 0));
const min = each(Math.min), max = each(Math.max), clamp = (x, a, b) => min(max(x, a), b), abs = un(Math.abs), floor = un(Math.floor), ceil = un(Math.ceil), trunc = un(Math.trunc);
const round = un((x) => { const f = Math.floor(x), d = x - f, r = d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1; return r === 0 && x < 0 ? -0 : r; });
const lib = (f) => un((x) => F(f(x))), exp = lib(Math.exp), exp2 = lib((x) => 2 ** x), log = lib(Math.log), sin = lib(Math.sin), cos = lib(Math.cos), tanh = lib(Math.tanh), sqrt = lib(Math.sqrt), fract = lib((x) => x - Math.floor(x)), atan2 = each((a, b) => F(Math.atan2(a, b)));
const mix = (a, b, t) => addf(mulf(a, subf(1, t)), mulf(b, t));
const select = (a, b, c) => Array.isArray(c) ? c.map((q, i) => q ? (Array.isArray(b) ? b[i] : b) : Array.isArray(a) ? a[i] : a) : c ? b : a;
const all = (v) => Array.isArray(v) ? v.every(Boolean) : v, any = (v) => Array.isArray(v) ? v.some(Boolean) : v;
const countOneBits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; }, firstTrailingBit = (x) => x ? 31 - Math.clz32(x & -x) : 4294967295, firstLeadingBit = (x) => x ? 31 - Math.clz32(x) : 4294967295;
const half = (h) => { const s = h & 32768 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return s * (e === 31 ? (m ? NaN : Infinity) : e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); };
const unpack2x16float = (x) => [half(x & 65535), half(x >>> 16)];
const toHalf = (x) => { if (x === 0) return Object.is(x, -0) ? 32768 : 0; const a = Math.abs(x), s = x < 0 ? 32768 : 0, e = Math.floor(Math.log2(a)), h = e < -14 ? a / 2 ** -24 : ((e + 15) << 10) + (a / 2 ** e - 1) * 1024; if (LOOSE) return s | Math.round(h); if (!Number.isInteger(h) || a > 65504) throw new RangeError(x + " doesn't fit into 16 bits exactly"); return s | h; };
const pack2x16float = (v) => (toHalf(v[0]) | (toHalf(v[1]) << 16)) >>> 0;
const splat = (n, x) => Array(n).fill(x), pick = (v, at) => at.map((k) => v[k]);
const load = (a, i, n, s) => { const o = ix(i, a.length / s) * s, v = Array(n); for (let k = 0; k < n; k++) v[k] = a[o + k]; return v; }, store = (a, i, n, s, v) => { const o = ix(i, a.length / s) * s; for (let k = 0; k < n; k++) a[o + k] = v[k]; };
let pass = 0, lane = 0, shadows = new WeakMap();
const shadow = (a) => { let s = shadows.get(a.buffer); if (!s) shadows.set(a.buffer, (s = { r: new Float64Array(a.buffer.byteLength >> 2), w: new Float64Array(a.buffer.byteLength >> 2) })); return s; };
const clash = (what, i) => { throw new Error("lanes meet: " + what + " word " + i); };
const rd = (a, i, n) => { const s = shadow(a), k = (a.byteOffset >> 2) + i, me = pass * 134217728 + lane, w = s.w[k]; if (w !== me && Math.floor(w / 134217728) === pass) clash("one reads what another has written, " + n, i); const r = s.r[k]; s.r[k] = r !== me && Math.floor(r / 134217728) === pass ? pass * 134217728 + 134217727 : me; return a[i]; };
const wr = (a, i, v, n) => { const s = shadow(a), k = (a.byteOffset >> 2) + i, me = pass * 134217728 + lane; for (const x of [s.w[k], s.r[k]]) if (x !== me && Math.floor(x / 134217728) === pass) clash("one writes what another uses, " + n, i); s.w[k] = me; a[i] = v; };
const atomicLoad = (a, i) => a[ix(i, a.length)], atomicStore = (a, i, v) => { a[ix(i, a.length)] = v; };
const at_ = (f) => (a, i, v) => { const old = a[ix(i, a.length)]; a[i] = f(old, v); return old; };
const atomicAdd = at_((a, b) => a + b), atomicSub = at_((a, b) => a - b), atomicMax = at_(Math.max), atomicMin = at_(Math.min), atomicOr = at_((a, b) => a | b), atomicAnd = at_((a, b) => a & b), atomicXor = at_((a, b) => a ^ b), atomicExchange = at_((a, b) => b);
const copy = (v) => v === null || typeof v !== "object" ? v : ArrayBuffer.isView(v) ? v.slice() : Array.isArray(v) ? v.map(copy) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
`;

// The same for lists whose length is known, which is much faster: addf4vs is a list of four plus one number
const FAST = [2, 3, 4]
  .map((n) => {
    const row = (f: (k: number) => string) => `[${Array.from({ length: n }, (_, k) => f(k)).join(", ")}]`,
      out: string[] = [];
    for (const [name, f] of Object.entries({
      addf: "F(a + b)",
      subf: "F(a - b)",
      mulf: "F(a * b)",
      divf: "F(a / b)",
      addu: "(a + b) >>> 0",
      subu: "(a - b) >>> 0",
      mulu: "Math.imul(a, b) >>> 0",
      oru: "(a | b) >>> 0",
      andu: "(a & b) >>> 0",
      xoru: "(a ^ b) >>> 0",
      shlu: "(a << (b & 31)) >>> 0",
      shru: "a >>> (b & 31)",
      addi: "(a + b) | 0",
      subi: "(a - b) | 0",
      muli: "Math.imul(a, b)",
      andi: "a & b",
      shli: "a << (b & 31)",
      shri: "a >> (b & 31)",
      lt: "a < b",
      le: "a <= b",
      gt: "a > b",
      ge: "a >= b",
      eq: "a === b",
      ne: "a !== b",
      min: "Math.min(a, b)",
      max: "Math.max(a, b)",
    }))
      for (const [kind, x, y] of [
        ["vv", 1, 1],
        ["vs", 1, 0],
        ["sv", 0, 1],
      ] as const)
        out.push(
          `const ${name}${n}${kind} = (a, b) => ${row((k) => f.replace(/\ba\b/g, x ? `a[${k}]` : "a").replace(/\bb\b/g, y ? `b[${k}]` : "b"))};`,
        );
    return out.join("\n");
  })
  .join("\n");

// ---------- the translator

const LETTERS: Record<string, string> = { f32: "f", num: "f", u32: "u", i32: "i", int: "i", bool: "b" };

/** What every protected result passes through, S(x). Cards may do either of the first two with numbers below 2^-126, and have any sign at a 0; the outcome has to be the same with all three. */
const WAYS = {
  keep: "x",
  flush: "x < 1.1754943508222875e-38 && x > -1.1754943508222875e-38 ? 0 : x",
  minus: "x === 0 ? -0 : x",
};
export function translate(code: string, { way = "keep", loose = false, races = false }: Way = {}): Translated {
  const t: string[] = [];
  for (const m of code.matchAll(TOKEN)) if (m[1]) t.push(m[1]);
  let k = 0;
  const structs: Record<string, [name: string, type: Type][]> = {},
    fns: Record<string, { takes: Type[]; gives: Type; waits: boolean }> = {},
    globals: Record<string, Name> = {},
    bound: [binding: number, name: string][] = [],
    shared: string[] = [],
    own: [name: string, first: string][] = [],
    entries: Record<string, Entry> = {};
  let scope = [globals],
    temps = 0;
  const fail: (text: string) => never = (s) => {
    throw new Error(`${s} at: ${t.slice(Math.max(0, k - 14), k + 8).join(" ")}`);
  };
  const eat = (x: string) => (t[k] === x ? t[k++] : fail(`${x} expected`)),
    has = (x: string) => t[k] === x && (k++, true),
    find = (n: string): Name | null => {
      for (let j = scope.length - 1; j >= 0; j--) if (Object.hasOwn(scope[j], n)) return scope[j][n];
      return null;
    },
    close = () => {
      if (t[k] === ">>") t.splice(k, 1, ">", ">");
      eat(">");
    },
    type = (): Type => {
      const name = t[k++];
      if (name === "array") {
        eat("<");
        const of = type(),
          n = has(",") ? expr(8.5).x : null;
        close();
        return { of, n };
      }
      if (name === "atomic") {
        eat("<");
        const of = type();
        close();
        return of;
      }
      if (name === "ptr") {
        eat("<");
        k++;
        eat(",");
        const of = type();
        close();
        return of;
      }
      if (t[k] === "<" && /^vec[234]$/.test(name)) {
        eat("<");
        const of = type();
        close();
        return vec(name[3], of);
      }
      return name;
    },
    partsOf = (y: Type) => (typeof y === "string" ? structs[y] : undefined),
    composite = (y: Type) => typeof y === "object" || y in VEC || y in structs,
    base = (y: Type) => vecOf(y)?.[0] ?? y,
    letter = (y: Type): string => LETTERS[String(base(y))] ?? fail("this is no number"),
    size = (y: Type) => vecOf(y)?.[1] ?? 1,
    /** How many words a type takes in memory, and at which multiples it begins. */
    lay = (y: Type): [words: number, multiple: number] => {
      if (typeof y === "object") {
        const [s, a] = lay(y.of),
          step = Math.ceil(s / a) * a;
        return [step * Number(y.n), a];
      }
      if (y in structs) {
        let at = 0,
          most = 1;
        for (const [, z] of structs[y]) {
          const [s, a] = lay(z);
          at = Math.ceil(at / a) * a + s;
          most = Math.max(most, a);
        }
        return [Math.ceil(at / most) * most, most];
      }
      const n = size(y);
      return [n, n === 3 ? 4 : n];
    },
    offsets = (y: Type) => {
      let at = 0;
      return (partsOf(y) ?? fail("this has no parts")).map(([n, z]): [name: string, type: Type, at: number] => {
        const [s, a] = lay(z);
        at = Math.ceil(at / a) * a;
        const o = at;
        at += s;
        return [n, z, o];
      });
    },
    zero = (y: Type): string => {
      if (typeof y === "object")
        return arrayOf(y.of) ? `new ${arrayOf(y.of)}(${y.n})` : `Array.from({ length: ${y.n} }, () => ${zero(y.of)})`;
      if (y in structs) return `{ ${structs[y].map(([n, z]) => `${n}: ${zero(z)}`).join(", ")} }`;
      if (y in VEC)
        return `[${Array(size(y))
          .fill(base(y) === "bool" ? "false" : "0")
          .join(", ")}]`;
      return y === "bool" ? "false" : "0";
    },
    /** As a value of this type: numbers without one become what is needed. */
    as = (e: Value, y: Type): string => {
      if (e.t === "num" && base(y) === "f32") return e.c !== undefined ? String(Math.fround(e.c)) : `F(${e.x})`;
      return e.set && composite(e.t) ? `copy(${e.x})` : e.x; // a list that somebody else holds
    };
  /** Of which type something is that is made of these two. */
  const both = (a: Type, b: Type): Type =>
      a === "num" || a === "int" ? b : b === "num" || b === "int" ? a : size(a) >= size(b) ? a : b,
    fast = (name: string, n: number, a: Type, b: Type) => `${name}${n}${size(a) > 1 ? "v" : "s"}${size(b) > 1 ? "v" : "s"}`;
  const NAMES: Record<string, string> = {
    "+": "add",
    "-": "sub",
    "*": "mul",
    "/": "div",
    "%": "mod",
    "&": "and",
    "|": "or",
    "^": "xor",
    "<<": "shl",
    ">>": "shr",
    "<": "lt",
    "<=": "le",
    ">": "gt",
    ">=": "ge",
    "==": "eq",
    "!=": "ne",
  };
  const binary = (a: Value, op: string, b: Value): Value => {
    if (op === "&&" || op === "||") return { x: `(${a.x} ${op} ${b.x})`, t: "bool" };
    const shift = op === "<<" || op === ">>",
      y = shift ? a.t : both(a.t, b.t),
      wide = Math.max(size(a.t), size(b.t)),
      l = as(a, y),
      r = as(b, y);
    if (["<", "<=", ">", ">=", "==", "!="].includes(op))
      return wide > 1
        ? { x: `${fast(NAMES[op], wide, a.t, b.t)}(${l}, ${r})`, t: vec(wide, "bool") }
        : { x: `(${l} ${op === "==" ? "===" : op === "!=" ? "!==" : op} ${r})`, t: "bool" };
    if (y === "num" || y === "int") {
      if (a.c === undefined || b.c === undefined) return fail("numbers without a type");
      const c =
        op === "+"
          ? a.c + b.c
          : op === "-"
            ? a.c - b.c
            : op === "*"
              ? a.c * b.c
              : op === "/"
                ? y === "int"
                  ? Math.trunc(a.c / b.c)
                  : a.c / b.c
                : fail(`${op} of numbers without a type`);
      return { x: String(c), t: a.t === "num" || b.t === "num" ? "num" : "int", c };
    }
    if (base(y) === "bool")
      return wide > 1
        ? { x: `${NAMES[op]}b(${l}, ${r})`, t: vec(wide, "bool") }
        : { x: `(${l} ${op} ${r} ? true : false)`, t: "bool" };
    const w = letter(y),
      t_ = wide > 1 ? vec(wide, base(y)) : y;
    if (wide > 1)
      return {
        x: `${"/%|^".includes(op) && w !== "f" ? NAMES[op] + w : fast(NAMES[op] + w, wide, a.t, b.t)}(${l}, ${r})`,
        t: t_,
      };
    if (w === "f") return { x: `F(${l} ${op} ${r})`, t: y };
    if (op === "*") return { x: w === "u" ? `(Math.imul(${l}, ${r}) >>> 0)` : `Math.imul(${l}, ${r})`, t: y };
    if (op === "/" || op === "%") return { x: `${NAMES[op]}${w}(${l}, ${r})`, t: y };
    if (shift)
      return {
        x:
          op === "<<"
            ? w === "u"
              ? `((${l} << (${r} & 31)) >>> 0)`
              : `(${l} << (${r} & 31))`
            : `(${l} ${w === "u" ? ">>>" : ">>"} (${r} & 31))`,
        t: y,
      };
    return { x: w === "u" ? `((${l} ${op} ${r}) >>> 0)` : `((${l} ${op} ${r}) | 0)`, t: y };
  };
  const SAME = [
    "min",
    "max",
    "clamp",
    "abs",
    "floor",
    "ceil",
    "trunc",
    "round",
    "exp",
    "exp2",
    "log",
    "sin",
    "cos",
    "tanh",
    "sqrt",
    "fract",
    "atan2",
    "mix",
  ];
  const convert = (e: Value, to: Type): string => {
    const from = letter(e.t),
      w = letter(to);
    if (e.t === "num" || e.t === "int") return w === "f" ? `F(${e.x})` : w === "u" ? `(${e.x} >>> 0)` : `(${e.x} | 0)`;
    if (from === "b") return `(${e.x} ? 1 : 0)`;
    if (from === w) return e.x;
    return w === "f" ? `toF(${e.x})` : from === "f" ? `to${w.toUpperCase()}(${e.x})` : w === "u" ? `i2u(${e.x})` : `u2i(${e.x})`;
  };
  const call = (name: string, a: Value[]): Value => {
    if (Object.hasOwn(fns, name)) {
      const f = fns[name],
        x = `${name}$(${a.map((e, j) => (f.takes[j] !== undefined ? as({ ...e, set: undefined }, f.takes[j]) : e.x)).join(", ")})`;
      return { x: f.waits ? `(yield* ${x})` : x, t: f.gives };
    }
    if (Object.hasOwn(structs, name))
      return { x: a.length ? `{ ${structs[name].map(([n, y], j) => `${n}: ${as(a[j], y)}`).join(", ")} }` : zero(name), t: name };
    if (name in VEC) {
      const [b, n] = VEC[name];
      if (!a.length) return { x: zero(name), t: name };
      if (a.length === 1)
        return {
          x:
            size(a[0].t) > 1
              ? convert({ ...a[0], x: a[0].set ? `copy(${a[0].x})` : a[0].x }, name)
              : `splat(${n}, ${as(a[0], b)})`,
          t: name,
        };
      return { x: `[${a.map((e) => (size(e.t) > 1 ? `...${e.x}` : as(e, b))).join(", ")}]`, t: name };
    }
    if (["f32", "u32", "i32"].includes(name)) return { x: convert(a[0], name), t: name };
    if (name === "bool") return { x: `(${a[0].x} !== 0)`, t: "bool" };
    if (name.startsWith("atomic")) return { x: `${name}(${a[0].list}, ${a[0].at}${a[1] ? `, ${a[1].x}` : ""})`, t: a[0].t };
    if (name === "workgroupBarrier" || name === "storageBarrier") return { x: "yield", t: "void" };
    if (["all", "any"].includes(name)) return { x: `${name}(${a[0].x})`, t: "bool" };
    if (["countOneBits", "firstTrailingBit", "firstLeadingBit", "pack2x16float"].includes(name))
      return { x: `${name}(${a[0].x})`, t: "u32" };
    if (name === "unpack2x16float") return { x: `${name}(${a[0].x})`, t: "vec2f" };
    const y = (name === "select" ? a.slice(0, 2) : a).map((e) => e.t).reduce(both);
    if (name === "select") return { x: `select(${as(a[0], y)}, ${as(a[1], y)}, ${a[2].x})`, t: y };
    if (SAME.includes(name)) {
      if (y === "num" && ["round", "floor", "min", "max", "abs"].includes(name))
        return { x: `${name}(${a.map((e) => e.x).join(", ")})`, t: "f32" };
      if (y === "num" || y === "int") fail(`${name} of numbers without a type`);
      if ((name === "min" || name === "max") && size(y) > 1)
        return { x: `${fast(name, size(y), a[0].t, a[1].t)}(${as(a[0], y)}, ${as(a[1], y)})`, t: y };
      return { x: `${name}(${a.map((e) => as(e, y)).join(", ")})`, t: y };
    }
    return fail(`I don't know ${name}`);
  };
  const list = (end: string): Value[] => {
    const out: Value[] = [];
    while (!has(end)) {
      out.push(expr());
      if (t[k] !== end) eat(",");
    }
    return out;
  };
  /** Something in memory that is bound to the program: words from `at` on in the views name$f, name$u and name$i. */
  const inMemory = (name: string, y: Type, at: string): Value => {
    if (composite(y) && at.includes("atomic")) fail("the place would be worked out several times");
    if (typeof y === "object") return { t: y, mem: [name, at], x: "" };
    if (y in structs)
      return {
        t: y,
        mem: [name, at],
        x: `{ ${offsets(y)
          .map(([n, z, o]) => `${n}: ${inMemory(name, z, `${at} + ${o}`).x}`)
          .join(", ")} }`,
        set: (v) => {
          const v_ = `v_${temps++}`;
          return `{ const ${v_} = ${v}; ${offsets(y)
            .map(([n, z, o]) => inMemory(name, z, `${at} + ${o}`).set!(`${v_}.${n}`))
            .join("; ")}; }`;
        },
      };
    const w = letter(y),
      view = `${name}$${w}`,
      n = size(y);
    const get = (i: string) => (races ? `rd(${view}, ${i}, "${name}")` : `${view}[${i}]`),
      put = (i: string, v: string) => (races ? `wr(${view}, ${i}, ${v}, "${name}")` : `${view}[${i}] = ${v}`);
    if (n === 1) return { t: y, x: get(at), list: view, at, set: (v) => put(at, v) };
    return {
      t: y,
      mem: [name, at],
      x: `[${Array.from({ length: n }, (_, j) => get(`${at} + ${j}`)).join(", ")}]`,
      set: (v) => {
        const v_ = `v_${temps++}`;
        return `{ const ${v_} = ${v}; ${Array.from({ length: n }, (_, j) => put(`${at} + ${j}`, `${v_}[${j}]`)).join("; ")}; }`;
      },
    };
  };
  const primary = (): Value => {
    let a: Value;
    const w = t[k++];
    if (w === "(") {
      a = expr();
      eat(")");
    } else if (/^[\d.]/.test(w)) {
      const f = !/^0x/.test(w) && /[.ef]/.test(w),
        c = f ? parseFloat(w) : parseInt(w);
      a = f
        ? { x: String(c), t: w.endsWith("f") ? "f32" : "num", c }
        : { x: String(c), t: w.endsWith("u") ? "u32" : w.endsWith("i") ? "i32" : "int", c };
    } else if (w === "true" || w === "false") a = { x: w, t: "bool" };
    else if (w === "bitcast") {
      eat("<");
      const to = type();
      close();
      eat("(");
      const [e] = list(")"),
        from = letter(e.t),
        g = letter(to);
      a = {
        x:
          from === g
            ? e.x
            : from === "f"
              ? `F2${g.toUpperCase()}(${as(e, "f32")})`
              : g === "f"
                ? `${from.toUpperCase()}2F(${e.x})`
                : g === "u"
                  ? `i2u(${e.x})`
                  : `u2i(${e.x})`,
        t: to,
      };
    } else if (/^vec[234]$/.test(w) && t[k] === "<") {
      k--;
      const y = type();
      eat("(");
      a = call(String(y), list(")"));
    } else if (w === "array") {
      k--;
      const y = type();
      if (typeof y === "string") return fail("a list expected");
      eat("(");
      const v = list(")")
        .map((e) => as(e, y.of))
        .join(", ");
      a = { x: !v ? zero(y) : arrayOf(y.of) ? `${arrayOf(y.of)}.of(${v})` : `[${v}]`, t: y };
    } else if (has("(")) a = call(w, list(")"));
    else {
      const v = find(w) ?? fail(`I don't know ${w}`);
      if (v.kind === "bound") a = { t: v.t, mem: [w, "0"], x: "" };
      else if (v.kind === "shared" && !composite(v.t))
        a = { t: v.t, x: `${w}$[0]`, list: `${w}$`, at: "0", set: (e) => `${w}$[0] = ${e}` };
      else a = { t: v.t, x: `${w}$`, set: (e) => `${w}$ = ${e}`, c: v.c };
    }
    for (;;) {
      if (has("[")) {
        const at = expr();
        eat("]");
        if (typeof a.t === "object" && a.mem) {
          const [s, al] = lay(a.t.of),
            step = Math.ceil(s / al) * al,
            [name, from] = a.mem;
          a = inMemory(
            name,
            a.t.of,
            from === "0" && a.t.n === null
              ? step === 1
                ? `ix(${at.x}, ${name}$u.length)`
                : `ix(${at.x}, ${name}$u.length / ${step}) * ${step}`
              : `${from} + ix(${at.x}, ${a.t.n}) * ${step}`,
          );
        } else if (typeof a.t === "object") {
          const x = `${a.x}[ix(${at.x}, ${a.t.n})]`;
          a = { t: a.t.of, x, list: a.x, at: `ix(${at.x}, ${a.t.n})`, set: (e) => `${x} = ${e}` };
        } else {
          const x = `${a.x}[ix(${at.x}, ${size(a.t)})]`;
          a = { t: base(a.t), x, set: (e) => `${x} = ${e}` };
        }
      } else if (has(".")) {
        const f = t[k++];
        if (vecOf(a.t)) {
          const js = [...f].map((c) => "xyzw".indexOf(c));
          if (js.includes(-1)) fail(`no part ${f}`);
          if (js.length > 1) a = { t: vec(js.length, base(a.t)), x: `pick(${a.x}, [${js.join(", ")}])` };
          else if (a.mem) a = inMemory(a.mem[0], base(a.t), `${a.mem[1]} + ${js[0]}`);
          else {
            const x = `${a.x}[${js[0]}]`;
            a = { t: base(a.t), x, set: (e) => `${x} = ${e}` };
          }
        } else {
          const part = offsets(a.t).find(([n]) => n === f) ?? fail(`no part ${f}`);
          if (a.mem) a = inMemory(a.mem[0], part[1], `${a.mem[1]} + ${part[2]}`);
          else {
            const x = `${a.x}.${f}`;
            a = { t: part[1], x, set: (e) => `${x} = ${e}` };
          }
        }
      } else return a;
    }
  };
  const unary = (): Value => {
    if (has("-")) {
      const a = unary();
      return {
        t: a.t,
        c: a.c === undefined ? undefined : -a.c,
        x: size(a.t) > 1 ? `neg(${a.x})` : a.t === "i32" ? `(-${a.x} | 0)` : `(-${a.x})`,
      };
    }
    if (has("!")) {
      const a = unary();
      return { t: a.t, x: size(a.t) > 1 ? `not(${a.x})` : `(!${a.x})` };
    }
    if (has("~")) {
      const a = unary();
      return { t: a.t, x: `inv${letter(a.t)}(${a.x})` };
    }
    if (has("&") || has("*")) return unary();
    return primary();
  };
  const expr = (from = 0): Value => {
    let a = unary();
    while (LEVEL[t[k]] > from) {
      const op = t[k++];
      a = binary(a, op, expr(LEVEL[op]));
    }
    return a;
  };
  const settled = (y: Type): Type => (y === "num" ? "f32" : y === "int" ? "i32" : y);
  const simple = (): string => {
    if (["let", "var", "const"].includes(t[k])) {
      const word = t[k++];
      let where = "";
      if (has("<")) while (!has(">")) where += t[k++];
      const name = t[k++],
        y = has(":") ? type() : null,
        v = has("=") ? expr() : null,
        t_ = y ?? (!v ? fail("a type expected") : word === "const" ? v.t : settled(v.t)),
        first = v ? as(v, t_) : zero(t_),
        known = word === "const" ? v?.c : undefined;
      if (scope.length > 1) {
        const text = `${word === "var" ? "let" : "const"} ${name}$ = ${first}`;
        scope.at(-1)![name] = { t: t_, c: known };
        return text;
      }
      const kind =
        where.startsWith("storage") || where === "uniform"
          ? "bound"
          : where === "workgroup"
            ? "shared"
            : where === "private"
              ? "own"
              : "constant";
      globals[name] = { t: t_, c: known, kind };
      if (kind === "bound") {
        bound.push([binding ?? fail("a binding expected"), name]);
        return `let ${name}$f, ${name}$u, ${name}$i`;
      }
      if (kind === "constant") return `const ${name}$ = ${first}`;
      if (kind === "shared") shared.push(`${name}$ = ${composite(t_) ? first : `new ${arrayOf(t_)}(1)`}`);
      else own.push([name, first]);
      return `let ${name}$`;
    }
    const a = unary(),
      op = t[k],
      set = (v: string) => (a.set ?? fail("this can't be set"))(v);
    if (op === "++" || op === "--") {
      k++;
      return set(binary({ x: a.x, t: a.t }, op[0], { x: "1", t: "int", c: 1 }).x);
    }
    if (op === "=") {
      k++;
      return set(as(expr(), a.t));
    }
    if (/^([-+*\/%&|^]|<<|>>)=$/.test(op)) {
      k++;
      return set(binary({ x: a.x, t: a.t }, op.slice(0, -1), expr()).x);
    }
    return a.x;
  };
  const block = (): string => {
    eat("{");
    scope.push({});
    let s = "{\n";
    while (!has("}")) s += statement() + "\n";
    scope.pop();
    return s + "}";
  };
  const statement = (): string => {
    if (t[k] === "{") return block();
    if (has(";")) return "";
    if (has("if")) {
      let s = `if (${expr().x}) ${block()}`;
      if (has("else")) s += ` else ${t[k] === "if" ? statement() : block()}`;
      return s;
    }
    if (has("for")) {
      eat("(");
      scope.push({});
      const a = t[k] === ";" ? "" : simple();
      eat(";");
      const b = t[k] === ";" ? "" : expr().x;
      eat(";");
      const c = t[k] === ")" ? "" : simple();
      eat(")");
      const s = `for (${a}; ${b}; ${c}) ${block()}`;
      scope.pop();
      return s;
    }
    if (has("return")) {
      const s = t[k] === ";" ? "return;" : `return ${as(expr(), gives)};`;
      eat(";");
      return s;
    }
    if (["break", "continue"].includes(t[k])) {
      const s = t[k++];
      eat(";");
      return `${s};`;
    }
    const s = simple();
    eat(";");
    return `${s};`;
  };
  let binding: number | null = null, // of what is declared next
    gives: Type = "void"; // what the function gives back that is read just now
  const attributes = () => {
    const out: Record<string, string[]> = {};
    while (has("@")) {
      const all = (out[t[k++]] = [] as string[]);
      if (has("(")) while (!has(")")) if (!has(",")) all.push(t[k++]);
    }
    return out;
  };
  // Structs and functions are known before they are declared, and so is which functions wait for other lanes
  const heads = () => {
    const bodies: Record<string, Set<string>> = {};
    for (let j = 0; j < t.length; j++) {
      if (t[j] === "struct") {
        k = j + 1;
        const name = t[k++];
        structs[name] = [];
        eat("{");
        while (!has("}")) {
          attributes();
          const n = t[k++];
          eat(":");
          structs[name].push([n, type()]);
          has(",");
        }
      }
    }
    // The lengths of lists can be names of constants
    for (let j = 0, d = 0; j < t.length; j++) {
      if (t[j] === "{") d++;
      if (t[j] === "}") d--;
      if (!d && t[j] === "const" && t[j + 2] === "=" && t[j + 4] === ";" && /^\d/.test(t[j + 3]))
        globals[t[j + 1]] = { t: t[j + 3].endsWith("u") ? "u32" : "int", c: parseInt(t[j + 3]), kind: "constant" };
    }
    for (let j = 0; j < t.length; j++)
      if (t[j] === "fn") {
        k = j + 1;
        const name = t[k++],
          takes: Type[] = [];
        eat("(");
        while (!has(")")) {
          attributes();
          k++;
          eat(":");
          takes.push(type());
          has(",");
        }
        let back: Type = "void";
        if (has("->")) {
          attributes();
          back = type();
        }
        fns[name] = { takes, gives: back, waits: false };
        let d = 0;
        const from = k;
        do {
          if (t[k] === "{") d++;
          if (t[k] === "}") d--;
          k++;
        } while (d);
        bodies[name] = new Set(t.slice(from, k));
      }
    for (let more = true; more;) {
      more = false;
      for (const [n, b] of Object.entries(bodies))
        if (
          !fns[n].waits &&
          (b.has("workgroupBarrier") || b.has("storageBarrier") || Object.keys(fns).some((f) => fns[f].waits && b.has(f)))
        )
          more = fns[n].waits = true;
    }
    k = 0;
  };
  heads();
  const out: string[] = [];
  while (k < t.length) {
    if (has(";")) continue;
    const a = attributes();
    if (has("struct")) {
      while (t[k] !== "}") k++;
      k++;
    } else if (has("fn")) {
      const name = t[k++],
        names: [name: string, builtin: string | undefined][] = [];
      scope = [globals, {}];
      eat("(");
      while (!has(")")) {
        const b = attributes(),
          n = t[k++];
        eat(":");
        scope[1][n] = { t: type() };
        names.push([n, b.builtin?.[0]]);
        has(",");
      }
      if (has("->")) {
        attributes();
        type();
      }
      gives = fns[name].gives;
      const body = block();
      scope = [globals];
      if (/^[SP][124]$/.test(name)) {
        const n = +name[1];
        out.push(
          `const ${name}_ = (x) => { if (x - x !== 0) throw new RangeError("a result is " + x); return ${name[0] === "S" ? WAYS[way] : `x < F(1e-30) && x > -F(1e-30) ? ${way === "minus" ? "-0" : "0"} : x`}; };`,
          `const ${name}$ = ${n === 1 ? `${name}_` : `(v) => [${Array.from({ length: n }, (_, k) => `${name}_(v[${k}])`).join(", ")}]`};`,
        );
      } else out.push(`function${fns[name].waits ? "*" : ""} ${name}$(${names.map(([n]) => `${n}$`).join(", ")}) ${body}`);
      if (a.compute)
        entries[name] = {
          size: [...a.workgroup_size.map(Number), 1, 1].slice(0, 3),
          takes: names.map(([, b]) => b),
          waits: fns[name].waits,
        };
    } else {
      binding = a.binding ? Number(a.binding[0]) : null;
      const s = simple();
      eat(";");
      out.push(`${s};`);
    }
  }
  const text = `"use strict"; const LOOSE = ${loose};${HELP}\n${FAST}\n${out.join("\n")}
return {
  bind(b, buffer, from, bytes) { switch (b) { ${bound.map(([b, n]) => `case ${b}: ${n}$f = new Float32Array(buffer, from, bytes >> 2); ${n}$u = new Uint32Array(buffer, from, bytes >> 2); ${n}$i = new Int32Array(buffer, from, bytes >> 2); break;`).join(" ")} } },
  entries: { ${Object.entries(entries)
    .map(([n, e]) => `${n}: ${n}$`)
    .join(", ")} },
  begin() { ${shared.join("; ")} },
  next(l) { if (l < 0) { pass++; lane = 0; } else lane = l; },
  fresh() { ${own.map(([n, v]) => `${n}$ = ${v}`).join("; ")} },
  mine() { return [${own.map(([n]) => `${n}$`).join(", ")}]; },
  restore(v) { ${own.map(([n], j) => `${n}$ = v[${j}]`).join("; ")} },
};`;
  return { text, entries, make: new Function(text) as () => Program };
}
/** One dispatch: all groups one after the other, and in each group all lanes; those that wait for each other go on in turn. */
function dispatch(program: Program, entry: Entry, name: string, many: [number, number, number]) {
  const f = program.entries[name],
    [sx, sy, sz] = entry.size;
  let number = 0; // of the lane, among all in this pass
  program.next(-1);
  for (let z = 0; z < many[2]; z++)
    for (let y = 0; y < many[1]; y++)
      for (let x = 0; x < many[0]; x++) {
        program.begin();
        const lanes: [lane: Lane, own: unknown[]][] = [];
        for (let l = 0; l < sx * sy * sz; l++) {
          const lx = l % sx,
            ly = Math.floor(l / sx) % sy,
            lz = Math.floor(l / (sx * sy)),
            a = entry.takes.map((b) =>
              b === "global_invocation_id"
                ? [x * sx + lx, y * sy + ly, z * sz + lz]
                : b === "local_invocation_index"
                  ? l
                  : b === "workgroup_id"
                    ? [x, y, z]
                    : b === "num_workgroups"
                      ? many
                      : b === "local_invocation_id"
                        ? [lx, ly, lz]
                        : null,
            );
          program.fresh();
          program.next(entry.waits ? x + many[0] * (y + many[1] * z) : number++); // lanes that wait for each other count as one
          if (entry.waits) lanes.push([f(...a) as Lane, program.mine()]);
          else f(...a);
        }
        while (lanes.length) {
          let done = 0;
          for (const lane of lanes) {
            program.restore(lane[1]);
            if (lane[0].next().done) done++;
            lane[1] = program.mine();
          }
          if (!done) continue;
          if (done < lanes.length) throw new Error(`${name}: some lanes have ended while others still wait`);
          break;
        }
      }
}

// ---------- the device, as far as run.ts needs it

interface Memory {
  size: number;
  data: ArrayBuffer;
}
interface Module {
  code: string;
  js?: Translated;
  program?: Program;
}
interface Pipeline {
  name: string;
  module: Module;
}
interface Layout {
  entries: GPUBindGroupLayoutEntry[];
}
interface Group {
  layout: Layout;
  entries: { binding: number; resource: { buffer: Memory; offset?: number; size?: number } }[];
}
/** The same as a real one, for everything that is calculated. It draws nothing. */
export function device(way: Way = {}): GPUDevice {
  const buffer = ({ size }: { size: number }) => {
      const data = new ArrayBuffer(Math.ceil(size / 4) * 4);
      return { size, data, destroy() {}, unmap() {}, mapAsync: async () => {}, getMappedRange: () => data };
    },
    bytes = (b: Memory, from = 0, size = b.size - from) => new Uint8Array(b.data, from, size),
    encoder = () => {
      const jobs: (() => void)[] = [];
      return {
        clearBuffer: (b: Memory, from?: number, size?: number) => jobs.push(() => bytes(b, from, size).fill(0)),
        copyBufferToBuffer: (a: Memory, from: number, b: Memory, to: number, size: number) =>
          jobs.push(() => bytes(b, to, size).set(bytes(a, from, size))),
        beginComputePass: () => {
          let pipe: Pipeline, group: Group, offsets: number[];
          return {
            setPipeline(p: Pipeline) {
              pipe = p;
            },
            setBindGroup(_: number, g: Group, o: number[] = []) {
              group = g;
              offsets = o;
            },
            dispatchWorkgroups(x: number, y = 1, z = 1) {
              run(() => [x, y, z]);
            },
            /** How many groups there are says a buffer, once it is their turn. */
            dispatchWorkgroupsIndirect(b: Memory, at: number) {
              run(() => [...new Uint32Array(b.data, at, 3)] as [number, number, number]);
            },
            end() {},
          };
          function run(many: () => [number, number, number]) {
            const [p, g, o] = [pipe, group, offsets];
            jobs.push(() => {
              const js = (p.module.js ??= translate(p.module.code, way)),
                program = (p.module.program ??= js.make());
              let moved = 0;
              for (const { binding, resource } of g.entries) {
                const layout = g.layout.entries.find((l) => l.binding === binding),
                  from = (resource.offset ?? 0) + (layout?.buffer?.hasDynamicOffset ? o[moved++] : 0);
                program.bind(binding, resource.buffer.data, from, resource.size ?? resource.buffer.size - from);
              }
              dispatch(program, js.entries[p.name], p.name, many());
            });
          }
        },
        finish: () => jobs,
      };
    };
  return {
    features: new Set(),
    limits: {},
    adapterInfo: { vendor: "software" },
    queue: {
      writeBuffer(b: Memory, at: number, data: ArrayBufferView) {
        bytes(b, at, data.byteLength).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      },
      submit: (all: (() => void)[][]) => all.forEach((jobs) => jobs.forEach((job) => job())),
      onSubmittedWorkDone: async () => {},
    },
    createBuffer: buffer,
    createShaderModule: ({ code }: { code: string }) => ({ code, getCompilationInfo: async () => ({ messages: [] }) }),
    createComputePipelineAsync: async ({ compute }: { compute: { module: Module; entryPoint: string } }) => ({
      name: compute.entryPoint,
      module: compute.module,
    }),
    createCommandEncoder: encoder,
    // Whatever goes wrong here stops the program
    pushErrorScope() {},
    popErrorScope: async () => null,
    createBindGroupLayout: (l: Layout) => l,
    createPipelineLayout: (l: unknown) => l,
    createBindGroup: (g: Group) => g,
    destroy() {},
  } as unknown as GPUDevice;
}
/** What programs for real cards are told with, so that run.ts can be used where there is no WebGPU at all. */
const NUMBERS = {
  GPUBufferUsage: { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
  GPUShaderStage: { COMPUTE: 4 },
  GPUMapMode: { READ: 1 },
};
/** Gives those numbers to programs that find none. */
export function wake(): void {
  for (const [name, numbers] of Object.entries(NUMBERS)) (globalThis as any)[name] ??= numbers;
}
/** Opens a world on the processor. Slow, and the same as on every card. */
export async function openSlowly({
  compiled,
  state,
  seed = null,
  mutations = true,
  ...way
}: { compiled: Compiled; state: State; seed?: number | null; mutations?: boolean } & Way): Promise<World> {
  wake();
  return open({ device: device(way), compiled, state, seed, mutations });
}
