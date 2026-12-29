// The last stage of the compiler: turns a program for the graphics card (WGSL) into one that computes the same on every card, bit by bit.
//
// WGSL allows cards to differ, and each of these ways is closed off here:
// - They may work out a * b + c at once, with one rounding instead of two, and may add in another order. So every result passes through
//   S(x) = x with its bits or-ed with p.none. That is always 0, but no compiler can know it, so it has to round there. (Not xor: S(S(x)) would be x xor 0
//   xor 0, compilers see that this is x whatever the 0 is, and the protection is gone.)
// - Division, sqrt, exp, log, sin, cos, tanh and atan2 are only accurate to a few last digits. So here are our own, made of + - * and bits.
// - Numbers below 2^-126 may become 0, or not. So P(x), for products, is S(x), but 0 below 1e-30. Then sums and differences can't get that small either. The
//   sign of a 0 may be anything, too; what is stored is always +0.
// - Whole numbers above 2^24 may be rounded either way when they become f32. So they are put together from two halves, with one rounding of our kind.
// - pack2x16float may round up or down. So numbers are rounded to 11 bits before.
// - In a net, what comes in keeps 12 bits. Times a gene, which has 11, that is exact, so there no product has to be protected.
// What remains is an assumption: that every card rounds + and * to the nearest number, to the even one of two. WGSL doesn't promise it, IEEE and Direct3D do.
// software.ts says what a program has to give then, and checks that nothing else is assumed.

/** A type as WGSL calls it, "num" and "int" for numbers that have none yet, and { of } for arrays. */
type Type = any;
/** Part of a program that has a value. */
interface Part {
  /** As text. */
  x: string;
  t: Type;
  /** The number, if it is known: `c` if it has a point, `whole` if not. */
  c?: number;
  whole?: number;
  /** "gene" or "in": a factor in a net. The product of two such is exact. */
  net?: string;
  /** It has 24 bits at most. */
  small?: boolean;
}
type Known = Omit<Part, "x">;

const FLOATS: Record<string, number> = { f32: 1, vec2f: 2, vec3f: 3, vec4f: 4 },
  VEC: Record<string, [string, number]> = {
    vec2f: ["f32", 2],
    vec3f: ["f32", 3],
    vec4f: ["f32", 4],
    vec2u: ["u32", 2],
    vec3u: ["u32", 3],
    vec4u: ["u32", 4],
    vec2i: ["i32", 2],
    vec3i: ["i32", 3],
    vec4i: ["i32", 4],
  },
  isFloat = (t: Type) => t in FLOATS || t === "num";

// ---------- our own functions, for one number and for several at once

const functions = (T: string): string => {
  const n = FLOATS[T],
    U = n === 1 ? "u32" : `vec${n}u`,
    I = n === 1 ? "i32" : `vec${n}i`,
    c = (v: string) => (n === 1 ? v : `${T}(${v})`),
    u = (v: string | number) => (n === 1 ? `${v}u` : `${U}(${v}u)`),
    i = (v: string | number) => (n === 1 ? `${v}` : `${I}(${v})`),
    horner = (x: string, list: string[]) => list.slice(1).reduce((s, k) => `S${n}(S${n}(${s} * ${x}) + ${c(k)})`, c(list[0]));
  return `
fn S${n}(x: ${T}) -> ${T} { return bitcast<${T}>(bitcast<${U}>(x) | ${n === 1 ? "p.none" : `${U}(p.none)`}); }
fn P${n}(x: ${T}) -> ${T} { let y = S${n}(x); return select(y, ${c("0.0")}, abs(y) < ${c("1e-30")}); }
fn B${n}(x: ${T}) -> ${T} { return select(bitcast<${T}>(bitcast<${U}>(x) & ${u("0xfffff000")}), ${c("0.0")}, abs(x) < ${c("1e-20")}); }
fn K${n}(x: ${T}) -> ${T} { return select(x, ${c("0.0")}, abs(x) < ${c("1e-30")}); }
fn H${n}(x: ${T}) -> ${T} { return bitcast<${T}>(bitcast<${U}>(x) & ${u("0xfffff000")}); }
fn div${n}(a_: ${T}, b: ${T}) -> ${T} { let tiny = abs(a_) < ${c("1e-10")}; let a = select(a_, a_ * ${c("1099511627776.0")}, tiny); let u = bitcast<${U}>(b);
  var y = bitcast<${T}>((${u("0x7EF311C3")} - (u & ${u("0x7fffffff")})) | (u & ${u("0x80000000")})); y = S${n}(y * S${n}(${c("2.00128007")} - S${n}(b * y))); y = S${n}(y * S${n}(${c("2.00000095")} - S${n}(b * y)));
  let h = H${n}(S${n}(a * y)); let k = H${n}(b); let r = S${n}(S${n}(a - h * k) - h * S${n}(b - k)); return P${n}(S${n}(h + S${n}(r * y)) * select(${c("1.0")}, ${c("9.094947e-13")}, tiny)); }
fn by${n}(x: ${T}, k: ${T}, y: ${T}) -> ${T} { let h = H${n}(S${n}(x * y)); return P${n}(h + S${n}(S${n}(x - h * k) * y)); }
fn sqrt${n}(x_: ${T}) -> ${T} { let tiny = x_ < ${c("1e-10")}; let x = S${n}(max(x_, ${c("1e-30")}) * select(${c("1.0")}, ${c("1099511627776.0")}, tiny)); let g = x * ${c("0.5")};
  var y = bitcast<${T}>(${u("0x5f3759df")} - (bitcast<${U}>(x) >> ${u(1)})); y = S${n}(y * S${n}(${c("1.5")} - S${n}(g * S${n}(y * y)))); y = S${n}(y * S${n}(${c("1.5")} - S${n}(g * S${n}(y * y))));
  let s = S${n}(x * y); let h = H${n}(s); let l = S${n}(s - h); let r = S${n}(S${n}(S${n}(x - h * h) - ${c("2.0")} * h * l) - l * l);
  return select(S${n}(S${n}(s + S${n}(r * (${c("0.5")} * y))) * select(${c("1.0")}, ${c("9.536743e-07")}, tiny)), ${c("0.0")}, x_ < ${c("1e-30")}); }
fn exp2_${n}(x_: ${T}) -> ${T} { let x = clamp(x_, ${c("-99.0")}, ${c("120.0")}); let k = round(x); let f = S${n}(x - k);
  let v = ${horner("f", ["0.000154750922", "0.00134003116", "0.00961800846", "0.0555032764", "0.240226513", "0.693147206", "1.0"])};
  return S${n}(v * bitcast<${T}>((${I}(k) + ${i(127)}) << ${u(23)})); }
fn exp${n}(x: ${T}) -> ${T} { return exp2_${n}(S${n}(x * ${c("1.44269504")})); }
fn log${n}(x: ${T}) -> ${T} { let u = bitcast<${U}>(x) - ${u("0x3f3504f3")}; let e = ${T}(bitcast<${I}>(u) >> ${u(23)}); let m = S${n}(bitcast<${T}>((u & ${u("0x7fffff")}) + ${u("0x3f3504f3")}) - ${c("1.0")});
  let q = S${n}(S${n}(S${n}(m * m) * m) * ${horner("m", ["-0.0763112383", "0.128548976", "-0.132079083", "0.141900107", "-0.16616521", "0.200016158", "-0.250010596", "0.333333283"])});
  return S${n}(S${n}(e * ${c("0.693147181")}) + S${n}(m + S${n}(q - S${n}(S${n}(m * m) * ${c("0.5")})))); }
fn wave${n}(r_: ${T}, k: ${T}) -> ${T} { let r = r_; let q = S${n}(r * r);
  let v = S${n}(r + S${n}(S${n}(r * q) * ${horner("q", ["2.60005363e-06", "-0.000198066146", "0.00833301728", "-0.166666571"])}));
  return bitcast<${T}>(bitcast<${U}>(v) ^ (bitcast<${U}>(${I}(k)) << ${u(31)})); }
fn sin${n}(x: ${T}) -> ${T} { let k = round(S${n}(x * ${c("0.318309886")})); return wave${n}(S${n}(S${n}(x - S${n}(k * ${c("3.140625")})) - S${n}(k * ${c("0.000967653590")})), k); }
fn cos${n}(x: ${T}) -> ${T} { let k = round(S${n}(S${n}(x * ${c("0.318309886")}) + ${c("0.5")})); let h = S${n}(k - ${c("0.5")}); return wave${n}(S${n}(S${n}(x - S${n}(h * ${c("3.140625")})) - S${n}(h * ${c("0.000967653590")})), k); }
fn tanh${n}(x_: ${T}) -> ${T} { let x = clamp(x_, ${c("-7.90531111")}, ${c("7.90531111")}); let q = S${n}(x * x);
  let a = S${n}(x * ${horner("q", ["-2.76076847742355e-16", "2.00018790482477e-13", "-8.60467152213735e-11", "5.12229709037114e-08", "1.48572235717979e-05", "6.37261928875436e-04", "4.89352455891786e-03"])});
  return clamp(div${n}(a, ${horner("q", ["1.19825839466702e-06", "1.18534705686654e-04", "2.26843463243900e-03", "4.89352518554385e-03"])}), ${c("-1.0")}, ${c("1.0")}); }
fn fract${n}(x: ${T}) -> ${T} { return S${n}(x - floor(x)); }
fn atan2_${n}(y: ${T}, x: ${T}) -> ${T} { let a = abs(x); let b = abs(y); let t = div${n}(min(a, b), max(max(a, b), ${c("1e-30")})); let q = S${n}(t * t);
  let v = S${n}(t * ${horner("q", ["0.0026221562", "-0.0151321695", "0.041121237", "-0.073666505", "0.105739043", "-0.141859676", "0.199903956", "-0.33332987", "1.0"])});
  let w = select(v, S${n}(${c("1.57079633")} - v), b > a); let z = select(w, S${n}(${c("3.14159265")} - w), x < ${c("0.0")}); return select(z, -z, y < ${c("0.0")}); }
fn whole${n}(x: ${I}) -> ${T} { return S${n}(${T}(x >> ${u(12)}) * ${c("4096.0")} + ${T}(x & ${i(4095)})); }
fn wholeu${n}(x: ${U}) -> ${T} { return S${n}(${T}(x >> ${u(12)}) * ${c("4096.0")} + ${T}(x & ${u(4095)})); }`;
};
// A gene has 11 bits. pack2x16float may round up or down, so the number is rounded before that; what is smaller than 2^-14 becomes 0
const GENE = `
fn gene1(x: f32) -> f32 { let r = bitcast<f32>((bitcast<u32>(x) + 0x1000u) & 0xffffe000u); return select(r, 0.0, abs(r) < 0.00006103515625); }
fn gene2(x: vec2f) -> vec2f { return vec2f(gene1(x.x), gene1(x.y)); }`;
export const library = [..."124"].map((n) => functions(n === "1" ? "f32" : `vec${n}f`)).join("") + GENE;

// ---------- reading

export const TOKEN =
  /\s+|\/\/[^\n]*|((?:0x[0-9a-fA-F]+[ui]?)|(?:\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)[uifh]?|[A-Za-z_]\w*|<<=|>>=|->|&&|\|\||==|!=|<=|>=|<<|>>|\+\+|--|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|[-+*\/%&|^~!<>=(){}\[\],;:.@])/gy;
export const LEVEL: Record<string, number> = {
  "||": 1,
  "&&": 2,
  "|": 3,
  "^": 4,
  "&": 5,
  "==": 6,
  "!=": 6,
  "<": 7,
  ">": 7,
  "<=": 7,
  ">=": 7,
  "<<": 8,
  ">>": 8,
  "+": 9,
  "-": 9,
  "*": 10,
  "/": 10,
  "%": 10,
};

/** The same program with exact numbers. */
export function strict(code: string): string {
  const t: string[] = [];
  for (const m of code.matchAll(TOKEN)) if (m[1]) t.push(m[1]);
  if (code.replace(TOKEN, "").trim()) throw new Error(`unknown sign in ${code.replace(TOKEN, "").trim().slice(0, 40)}`);
  let k = 0;
  const structs: Record<string, Record<string, Type>> = {},
    fns: Record<string, Type> = {},
    globals: Record<string, Known> = {};
  let scope = [globals];
  const find = (n: string): Known | null => {
      for (let j = scope.length - 1; j >= 0; j--) if (Object.hasOwn(scope[j], n)) return scope[j][n];
      return null;
    },
    fail = (s: string): never => {
      throw new Error(`${s} at: ${t.slice(Math.max(0, k - 12), k + 8).join(" ")}`);
    },
    eat = (x: string): string => (t[k] === x ? t[k++] : fail(`${x} expected`)),
    has = (x: string): boolean => t[k] === x && (k++, true);
  /** A type as text, and what it is made of: arrays are { of }. */
  const type = (): { text: string; t: Type } => {
    const name = t[k++];
    if (t[k] !== "<") return { text: name, t: name };
    if (name === "array" || name === "atomic" || name === "ptr") {
      eat("<");
      if (name === "ptr") {
        const space = t[k++];
        eat(",");
        const of = type();
        close();
        return { text: `ptr<${space}, ${of.text}>`, t: of.t };
      }
      const of = type();
      let size = "";
      if (has(",")) size = `, ${expr(8.5).x}`;
      close();
      return name === "atomic" ? { text: `atomic<${of.text}>`, t: of.t } : { text: `array<${of.text}${size}>`, t: { of: of.t } };
    }
    eat("<");
    const of = type();
    close();
    const d = name.match(/^vec([234])$/);
    if (d) return { text: `${name}<${of.text}>`, t: `vec${d[1]}${of.t[0]}` };
    return { text: `${name}<${of.text}>`, t: name };
  };
  const close = () => {
    if (t[k] === ">>") t.splice(k, 1, ">", ">");
    eat(">");
  };
  const S = (t_: Type, x: string) => `S${FLOATS[t_] ?? 1}(${x})`,
    P = (t_: Type, x: string) => `P${FLOATS[t_] ?? 1}(${x})`,
    wide = (a: Type, b: Type): Type => (a === "num" ? b : b === "num" ? a : FLOATS[a] > FLOATS[b] ? a : b),
    as = (a: Part, to: Type) => (FLOATS[to] > 1 && !(FLOATS[a.t] > 1) ? `${to}(${a.x})` : a.x),
    /** 1, 2, 4, 8 ...: times these a number stays exact, and gets no smaller. */
    power = (c?: number) =>
      c !== undefined &&
      Math.abs(c) <= 2 ** 52 &&
      [Math.abs(c)].some((v) => v >= 1 && Number.isInteger(v) && (BigInt(v) & (BigInt(v) - 1n)) === 0n);
  /** Does it have 12 bits at most? */
  const short = (c: number) => (new Uint32Array(Float32Array.of(c).buffer)[0] & 0xfff) === 0;
  const binary = (a: Part, op: string, b: Part): Part => {
    if (["==", "!=", "<", ">", "<=", ">="].includes(op))
      return { x: `(${a.x} ${op} ${b.x})`, t: a.t in VEC || b.t in VEC ? "boolvec" : "bool" };
    if (["||", "&&"].includes(op)) return { x: `(${a.x} ${op} ${b.x})`, t: "bool" };
    const plain: Part = {
      x: `(${a.x} ${op} ${b.x})`,
      t:
        isFloat(a.t) || isFloat(b.t)
          ? wide(a.t, b.t)
          : a.t in VEC
            ? a.t
            : b.t === "int"
              ? a.t
              : a.t === "int"
                ? b.t
                : b.t in VEC
                  ? b.t
                  : a.t,
    };
    if (!isFloat(plain.t)) return op === ">>" && b.whole !== undefined && b.whole >= 8 ? { ...plain, small: true } : plain;
    if (a.c !== undefined && b.c !== undefined)
      return { ...plain, c: op === "+" ? a.c + b.c : op === "-" ? a.c - b.c : op === "*" ? a.c * b.c : a.c / b.c };
    const T = plain.t === "num" ? "f32" : plain.t;
    if (op === "*") {
      if (a.net && b.net) return plain;
      if (a.c === 1) return b;
      if (b.c === 1) return a;
      if (power(a.c) || power(b.c)) return plain;
      return { x: P(T, plain.x), t: T };
    }
    if (op === "/") {
      if (b.c !== undefined && (power(b.c) || power(1 / b.c)))
        return binary(a, "*", { x: number(1 / b.c), t: "num", c: Math.fround(1 / b.c) });
      if (b.c !== undefined && Math.abs(b.c) >= 1 && short(b.c))
        return {
          x: `by${FLOATS[T]}(${as(a, T)}, ${as({ x: number(b.c), t: "num" }, T)}, ${as({ x: number(1 / b.c), t: "num" }, T)})`,
          t: T,
        };
      return { x: `div${FLOATS[T]}(${as(a, T)}, ${as(b, T)})`, t: T };
    }
    if (op === "%") fail("% of numbers that aren't whole");
    return { x: S(T, plain.x), t: T };
  };
  const number = (v: number) => {
    const s = String(Math.fround(v));
    return /[.e]/.test(s) ? s : `${s}.0`;
  };
  const FN1: Record<string, string> = {
    exp: "exp",
    exp2: "exp2_",
    log: "log",
    sin: "sin",
    cos: "cos",
    tanh: "tanh",
    sqrt: "sqrt",
    fract: "fract",
  };
  const call = (name: string, args: Part[]): Part => {
    const plain = `${name}(${args.map((a) => a.x).join(", ")})`,
      T = args.reduce<Type>((s, a) => (isFloat(a.t) ? (s ? wide(s, a.t) : a.t) : s), null),
      F = T === "num" ? "f32" : T;
    if (Object.hasOwn(fns, name)) return { x: plain, t: fns[name], net: name === "gene_pair" ? "genes" : undefined };
    if (Object.hasOwn(structs, name)) return { x: plain, t: name };
    if (FN1[name]) return { x: `${FN1[name]}${FLOATS[F]}(${args[0].x})`, t: F };
    if (name === "atan2") return { x: `atan2_${FLOATS[F]}(${as(args[0], F)}, ${as(args[1], F)})`, t: F };
    if (name === "mix") return binary(args[0], "+", binary(args[2], "*", binary(args[1], "-", args[0])));
    if (
      [
        "exp",
        "exp2",
        "log",
        "sin",
        "cos",
        "tanh",
        "sqrt",
        "fract",
        "atan2",
        "floor",
        "ceil",
        "round",
        "abs",
        "min",
        "max",
        "clamp",
        "trunc",
      ].includes(name)
    )
      return { x: plain, t: T ? F : args[0].t === "int" ? (args[1]?.t ?? "int") : args[0].t };
    if (name === "select") return { x: plain, t: T ? F : args[0].t === "int" ? args[1].t : args[0].t };
    if (name === "f32") {
      if (args[0].t === "i32") return { x: `whole1(${args[0].x})`, t: "f32" };
      if (args[0].t === "u32" && !args[0].small && args[0].whole === undefined) return { x: `wholeu1(${args[0].x})`, t: "f32" };
      return { x: plain, t: "f32", c: args[0].whole };
    }
    if (name === "vec4f" && args.length === 1 && args[0].t === "vec4i") return { x: `whole4(${args[0].x})`, t: "vec4f" };
    if (name in VEC || ["u32", "i32", "bool"].includes(name))
      return { x: plain, t: name, net: args.length && args.every((a) => a.net === "gene") ? "gene" : undefined };
    if (name === "unpack2x16float") return { x: plain, t: "vec2f" };
    if (name === "pack2x16float") return { x: `${name}(gene2(${args[0].x}))`, t: "u32" };
    if (name.startsWith("atomic") || name === "workgroupUniformLoad") return { x: plain, t: args[0].t };
    if (["countOneBits", "firstTrailingBit", "firstLeadingBit"].includes(name)) return { x: plain, t: "u32" };
    if (["workgroupBarrier", "storageBarrier", "textureStore"].includes(name)) return { x: plain, t: "void" };
    if (["all", "any"].includes(name)) return { x: plain, t: "bool" };
    return fail(`I don't know ${name}`);
  };
  const list = (end: string): Part[] => {
    const out: Part[] = [];
    while (!has(end)) {
      out.push(expr());
      if (t[k] !== end) eat(",");
    }
    return out;
  };
  const primary = (): Part => {
    let a: Part;
    const w = t[k++];
    if (w === "(") {
      a = expr();
      eat(")");
      a = { ...a, x: `(${a.x})` };
    } else if (/^[\d.]/.test(w)) {
      const float = !/^0x/.test(w) && /[.ef]/.test(w);
      a = float
        ? { x: w, t: "num", c: parseFloat(w) }
        : { x: w, t: w.endsWith("u") ? "u32" : w.endsWith("i") ? "i32" : "int", whole: parseInt(w) };
    } else if (w === "true" || w === "false") a = { x: w, t: "bool" };
    else if (w === "bitcast") {
      eat("<");
      const to = type();
      close();
      eat("(");
      const [b] = list(")");
      a = { x: `bitcast<${to.text}>(${b.x})`, t: to.t };
    } else if (/^vec[234]$/.test(w) && t[k] === "<") {
      k--;
      const y = type();
      eat("(");
      a = {
        x: `${y.text}(${list(")")
          .map((b) => b.x)
          .join(", ")})`,
        t: y.t,
      };
    } else if (w === "array") {
      k--;
      const y = type();
      eat("(");
      a = {
        x: `${y.text}(${list(")")
          .map((b) => b.x)
          .join(", ")})`,
        t: y.t,
      };
    } else if (t[k] === "(") {
      k++;
      a = call(w, list(")"));
    } else {
      const v: Known = find(w) ?? fail(`I don't know ${w}`);
      a = { x: w, t: v.t, c: v.c, whole: v.whole, net: v.net };
    }
    for (;;) {
      if (has("[")) {
        const at = expr();
        eat("]");
        a = { x: `${a.x}[${at.x}]`, t: a.t.of ?? VEC[a.t]?.[0] ?? fail(`${a.x} is no list`), net: a.net };
      } else if (has(".")) {
        const f = t[k++];
        if (typeof a.t === "string" && a.t in VEC)
          a = {
            x: `${a.x}.${f}`,
            t: f.length === 1 ? VEC[a.t][0] : `vec${f.length}${VEC[a.t][0][0]}`,
            net: a.net === "genes" ? "gene" : a.net === "in" ? "in" : undefined,
          };
        else a = { x: `${a.x}.${f}`, t: (structs[a.t] ?? fail(`${a.x} has no parts`))[f] ?? fail(`no part ${f}`) };
      } else return a;
    }
  };
  const unary = (): Part => {
    if (has("-")) {
      const a = unary();
      return { ...a, x: `(-${a.x})`, c: a.c === undefined ? undefined : -a.c };
    }
    for (const op of ["!", "~", "&", "*"])
      if (has(op)) {
        const a = unary();
        return { ...a, x: `${op}${a.x}` };
      }
    return primary();
  };
  const expr = (from = 0): Part => {
    let a = unary();
    while (LEVEL[t[k]] > from) {
      const op = t[k++];
      a = binary(a, op, expr(LEVEL[op]));
    }
    return a;
  };
  /** Which numbers go into a net, by the names that texts.ts gives them. */
  const NET = /^(in_|out_|both_)/;
  const stored = (left: Part, right: Part) => {
    if (NET.test(left.x)) return `B${FLOATS[right.t] ?? 1}(${right.x})`;
    if (isFloat(right.t) && (/^(next|state|cells)\b/.test(left.x) || /\.(place|speed|energy)$/.test(left.x)))
      return `K${FLOATS[right.t] ?? 1}(${right.x})`;
    return right.x;
  };
  const simple = () => {
    if (["let", "var", "const"].includes(t[k])) {
      let word = t[k++];
      if (has("<")) {
        word += "<";
        while (!has(">")) word += t[k++];
        word += ">";
      }
      const name = t[k++],
        y = has(":") ? type() : null,
        v = has("=") ? expr() : null;
      scope.at(-1)![name] = {
        t: y?.t ?? ({ num: "f32", int: "i32" } as Record<string, Type>)[v!.t] ?? v!.t,
        net: NET.test(name) ? "in" : v?.net === "genes" ? "genes" : undefined,
        c: word === "const" ? v?.c : undefined,
        whole: word === "const" ? v?.whole : undefined,
      };
      return `${word} ${name}${y ? `: ${y.text}` : ""}${v ? ` = ${v.x}` : ""}`;
    }
    const a = unary(),
      op = t[k];
    if (["++", "--"].includes(op)) return (k++, `${a.x}${op}`);
    if (op === "=") return (k++, `${a.x} = ${stored(a, expr())}`);
    if (/^[-+*\/%&|^]=$|^(<<|>>)=$/.test(op)) {
      k++;
      const b = expr();
      if (!isFloat(a.t)) return `${a.x} ${op} ${b.x}`;
      return `${a.x} = ${stored(a, binary({ x: a.x, t: a.t }, op.slice(0, -1), b))}`;
    }
    return a.x;
  };
  const block = () => {
    eat("{");
    scope.push({});
    let s = "{\n";
    while (!has("}")) s += statement() + "\n";
    scope.pop();
    return s + "}";
  };
  const statement = () => {
    if (t[k] === "{") return block();
    if (has(";")) return "";
    if (has("if")) {
      let s = `if ${expr().x} ${block()}`;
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
    if (has("while")) return `while ${expr().x} ${block()}`;
    if (has("loop")) return `loop ${block()}`;
    if (has("switch")) {
      let s = `switch ${expr().x} {\n`;
      eat("{");
      while (!has("}")) {
        if (has("default")) s += "default";
        else {
          eat("case");
          const of = [];
          do of.push(has("default") ? "default" : expr().x);
          while (has(","));
          s += `case ${of.join(", ")}`;
        }
        has(":");
        s += `: ${block()}\n`;
      }
      return s + "}";
    }
    if (has("return")) {
      const s = t[k] === ";" ? "return;" : `return ${expr().x};`;
      eat(";");
      return s;
    }
    if (["break", "continue", "discard"].includes(t[k])) {
      const s = t[k++];
      eat(";");
      return `${s};`;
    }
    const s = simple();
    eat(";");
    return `${s};`;
  };
  const attributes = () => {
    let s = "";
    while (has("@")) {
      s += `@${t[k++]}`;
      if (has("(")) {
        s += "(";
        while (!has(")")) s += t[k++];
        s += ")";
      }
      s += " ";
    }
    return s;
  };
  // Functions are known before they are declared
  for (let j = 0; j < t.length; j++)
    if (t[j] === "fn") {
      let d = 0,
        e = j + 2;
      do {
        if (t[e] === "(") d++;
        if (t[e] === ")") d--;
        e++;
      } while (d);
      fns[t[j + 1]] = t[e] === "->" ? t[e + 1] : "void";
    }
  const out = [];
  while (k < t.length) {
    if (has(";")) continue;
    const at = attributes();
    if (has("struct")) {
      const name = t[k++],
        parts: Record<string, Type> = (structs[name] = {}),
        s: string[] = [];
      eat("{");
      while (!has("}")) {
        const b = attributes(),
          n = t[k++];
        eat(":");
        const y = type();
        parts[n] = y.t;
        s.push(`${b}${n}: ${y.text}`);
        has(",");
      }
      out.push(`struct ${name} { ${s.join(", ")} }`);
    } else if (has("fn")) {
      const name = t[k++],
        s = [];
      scope = [globals, {}];
      eat("(");
      while (!has(")")) {
        const b = attributes(),
          n = t[k++];
        eat(":");
        const y = type();
        scope[1][n] = { t: y.t };
        s.push(`${b}${n}: ${y.text}`);
        has(",");
      }
      let back = "";
      if (has("->")) {
        const b = attributes();
        back = ` -> ${b}${type().text}`;
      }
      out.push(`${at}fn ${name}(${s.join(", ")})${back} ${block()}`);
      scope = [globals];
    } else if (["var", "const"].includes(t[k])) {
      const s = simple();
      eat(";");
      out.push(`${at}${s};`);
    } else fail("something new");
  }
  return out.join("\n") + (/\bp: ?Settings/.test(out.join("\n")) ? library : "");
}
