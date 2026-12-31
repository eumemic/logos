// Reads the laws of a world and turns them into a tree. What the words mean, and whether they make sense together, is the business of laws.ts.
//
// Blocks are made by indenting. A line that is indented further than the one before continues it, unless that one opens a block (cell, each step, if ...).

/** Where something stands: its line, and from which sign to which, all counted from 0. */
export interface At {
  line: number;
  from: number;
  to: number;
}
/** What is wrong with a text. */
export class Mistake extends Error {
  at: At;
  hint: string;
  constructor(text: string, at: At, hint = "") {
    super(text);
    this.at = at;
    this.hint = hint;
  }
}

/** A table in which something is looked up by a name that somebody has written. Others have names already that every object of JavaScript has: `constructor`, for example. */
export const table = <T>(all: Record<string, T> = {}): Record<string, T> => Object.assign(Object.create(null), all);

/** Something that has a value. */
export type Expr = { at: At; inside?: boolean } & (
  | { t: "number"; v: number; bits: boolean; share: boolean; text: string }
  | { t: "truth"; v: boolean }
  | { t: "nothing" }
  | { t: "name"; name: string }
  | { t: "pair"; x: Expr; y: Expr }
  | { t: "minus" | "not"; a: Expr }
  | { t: "calc" | "compare" | "logic"; op: string; a: Expr; b: Expr }
  | { t: "between"; parts: Expr[]; ops: string[] }
  | { t: "power" | "range" | "within"; a: Expr; b: Expr }
  | { t: "if"; c: Expr; yes: Expr; no: Expr }
  | { t: "row"; items: Expr[] }
  | { t: "index"; of: Expr; k: Expr }
  /** A row in which this place gets another value. */
  | { t: "placed"; of: Expr; k: Expr; value: Expr }
  | { t: "dot"; of: Expr; name: string; nameAt: At }
  | { t: "call"; f: Expr; args: Expr[] }
);
/** What an arrow takes or makes: an amount, with how much of it in front, if that is said. */
export interface SideText {
  share: Expr | null;
  what: Expr;
  at: At;
}
/** A property that is said behind a name: fades 5%, within 0 to 8. */
export interface Prop {
  at: At;
  v?: Expr;
  to?: Expr;
}
export interface Declared {
  name: string;
  at: At;
  /** What stands in square brackets. A table has two of them: how many rows it has, and then what a row is. */
  size: Expr[] | null;
  rows?: Expr[];
}
export type Statement = { at: At } & (
  | { t: "knob"; name: string; nameAt: At; low: Expr; high: Expr }
  | { t: "author"; name: string }
  | { t: "world" | "place" | "cell" | "show"; block: Statement[] }
  | { t: "setting"; name: string; value: Expr; by: Expr | null }
  | { t: "cells" | "places" | "glow"; by: Expr[] }
  | { t: "has" | "inherits" | "remembers"; names: Declared[]; props: Record<string, Prop> }
  | { t: "each step"; block: Statement[] }
  | { t: "divides" | "dies"; when: Expr; block: Statement[] }
  | { t: "if" | "else"; c: Expr | null; block: Statement[] }
  | { t: "every"; n: Expr; block: Statement[] }
  | {
      t: "arrow";
      label: { name: string; at: At } | null;
      from: SideText[];
      to: SideText[];
      much: Expr | null;
      /** How far away the squares are to which it goes: there within 1.5. */
      within: Expr | null;
    }
  | { t: "set"; name: string; nameAt: At; params: { name: string; at: At }[] | null; value: Expr }
  | { t: "set other"; target: Expr; value: Expr }
  | { t: "deal"; share: Expr; who: Expr }
  | {
      t: "think";
      units: Expr;
      size: Expr | null;
      about: Expr[];
      gate: Expr | null;
      says: { name: string; at: At; many: Expr | null }[];
    }
);
/** The statement of this sort. */
export type Of<T extends Statement["t"], S = Statement> = S extends { t: infer U } ? (T extends U ? S : never) : never;

interface Token {
  /** "words": the name of an author, whatever signs are in it. */
  kind: "number" | "name" | "sign" | "words" | "end" | "broken";
  text: string;
  value?: number;
  bits?: boolean;
  at: At;
}
interface Line {
  indent: number;
  tokens: Token[];
  block: Line[];
}

const KEYWORDS = new Set([
  "if",
  "then",
  "else",
  "and",
  "or",
  "not",
  "at",
  "when",
  "nothing",
  "yes",
  "no",
  "true",
  "false",
  "has",
  "inherits",
  "remembers",
  "knob",
  "author",
]);
/** Habits from other languages, and what to write here. */
const FOREIGN: Record<string, string> = {
  "**": "Write ^ for powers: x^2.",
  "&&": "Write `and`.",
  "||": "Write `or`.",
  "+=": "Write it out: x = x + ... (Amounts are only changed by arrows.)",
  "-=": "Write it out: x = x - ... (Amounts are only changed by arrows.)",
  "*=": "Write it out: x = x * ...",
  "/=": "Write it out: x = x / ...",
  ";": "Each statement has a line of its own.",
  "{": "Blocks are made by indenting.",
  "}": "Blocks are made by indenting.",
  "?": "Write if a then b else c.",
  "=>": "A function is written as f(x) = ...",
  "//": "A remark begins with #.",
  "/*": "A remark begins with # and goes to the end of the line.",
};
const MOD = "What is left when a is divided by b is mod(a, b).";
const TOKEN =
  /(\s+)|(0x[0-9a-fA-F_]+|0b[01_]+)|(\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?%?|\.\d+(?:[eE][+-]?\d+)?%?)|([A-Za-z_]\w*)|(->|\.\.|<<|>>|<=|>=|==|!=|\*\*|&&|\|\||\+=|-=|\*=|\/=|=>|\/\/|\/\*|[-+*\/^&|~()[\],.:=<>;{}?!])|(.)/y;

/** A line without its remark, and the remark: it goes from the first # to the end of the line, whatever signs are in it. */
export function split(line: string): [code: string, remark: string] {
  const at = line.indexOf("#");
  return at < 0 ? [line, ""] : [line.slice(0, at), line.slice(at)];
}
/** `author`, and whatever stands behind it up to a remark. Such a line begins at the very left. */
const AUTHOR = /^author(?!\w)\s*/;
/** Cuts one line into tokens. */
export function tokens(text: string, line: number): Token[] {
  const out: Token[] = [],
    [code] = split(text),
    [before] = AUTHOR.exec(code) ?? [],
    who = before === undefined ? "" : code.slice(before.length).trimEnd();
  if (before !== undefined)
    return [
      { kind: "name", text: "author", at: { line, from: 0, to: 6 } },
      ...(who ? [{ kind: "words" as const, text: who, at: { line, from: before.length, to: before.length + who.length } }] : []),
    ];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < code.length) {
    const from = TOKEN.lastIndex,
      m = TOKEN.exec(code)!,
      at = { line, from, to: TOKEN.lastIndex };
    if (m[1]) continue;
    if (m[6])
      throw new Mistake(
        `This sign has no meaning here: ${m[6]}`,
        at,
        m[6] === '"' || m[6] === "'"
          ? "There are no texts in this language; remarks begin with #."
          : m[6] === "@"
            ? "Remarks begin with #."
            : m[6] === "%"
              ? `${MOD} As a sign for shares it stands right behind a number: 5%.`
              : "",
      );
    if (m[5] in FOREIGN || m[5] === "!") throw new Mistake(`This language has no ${m[5]}`, at, FOREIGN[m[5]] ?? "Write `not`.");
    const text_ = m[0];
    if (m[2]) out.push({ kind: "number", text: text_, value: Number(text_.replaceAll("_", "")), bits: true, at });
    else if (m[3]) {
      const share = text_.endsWith("%"),
        v = Number(text_.replaceAll("_", "").replace("%", ""));
      out.push({ kind: "number", text: text_, value: share ? v / 100 : v, at });
    } else out.push({ kind: m[4] ? "name" : "sign", text: text_, at });
  }
  return out;
}

const OPEN_END = new Set([
  "+",
  "-",
  "*",
  "/",
  "^",
  "&",
  "|",
  "<",
  ">",
  "<=",
  ">=",
  "=",
  "==",
  "!=",
  ",",
  "->",
  "(",
  "[",
  "and",
  "or",
  "not",
  "then",
  "else",
  "at",
  "..",
  "<<",
  ">>",
]);
/** The one of these words that is nearly the same, if there is one. */
export function nearest(word: string, words: string[]): string | null {
  const most = Math.min(Math.max(1, Math.floor(word.length / 3)), word.length - 1); // so many letters can be different
  if (word.length > 60) return null; // nobody writes that, and comparing takes long
  const far = (a: string, b: string) => {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j),
      before = row;
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1); // two letters that have changed places
      }
      [before, row] = [row, next];
    }
    return row[b.length];
  };
  const [best] = words
    .filter((w) => Math.abs(w.length - word.length) <= most)
    .map((w): [number, string] => [far(word.toLowerCase(), w.toLowerCase()), w])
    .sort((a, b) => a[0] - b[0]);
  return best && best[0] <= most ? best[1] : null;
}
/** Does this line begin a block? */
function opens(t: Token[]): boolean {
  const words = t.map((x) => x.text),
    [a, b] = words;
  if (["world", "place", "cell", "show"].includes(a)) return words.length === 1 || words[1] === ":";
  return (a === "each" && b === "step") || a === "every" || a === "if" || a === "else" || a === "divides" || a === "dies";
}
const TABS = "Indent with spaces, not with tabs.";
/** So many brackets or blocks can lie within one another, and so many parts of one calculation can build on one another. Whoever reads them calls himself for each, and no device may run out of room there. */
const NESTED = 100,
  PARTS = 200;
/** Signs that are no part of a text, but tell a terminal to do something; and those that let a line look different from what it says. A tab is told by itself. */
export const UNSEEN = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/;
/** Puts lines together that belong together, and sorts them into blocks: [{ indent, tokens, block: [...] }]. */
function lines(text: string, mistakes: Mistake[]): Line[] {
  const out: Line[] = [];
  let open = 0,
    tabs = false;
  text.split("\n").forEach((raw, line) => {
    const lead = raw.match(/^[ \t]*/)![0];
    let t: Token[];
    if (lead.includes("\t") && raw.trim() && !tabs) mistakes.push(new Mistake(TABS, { line, from: 0, to: lead.length }));
    if (lead.includes("\t") && raw.trim()) tabs = true;
    const unseen = UNSEEN.exec(raw.replace(/\r$/, "")); // (with that lines end under Windows)
    if (unseen)
      mistakes.push(
        new Mistake(
          `Here stands a sign that nobody sees (U+${unseen[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}).`,
          { line, from: unseen.index, to: unseen.index + 1 },
          "Take it out. Such signs could make the window of whoever prints these laws do something else.",
        ),
      );
    try {
      t = tokens(raw, line);
    } catch (e) {
      if (!(e instanceof Mistake)) throw e;
      mistakes.push(e);
      t = [{ kind: "broken", text: "", at: e.at }];
    }
    if (!t.length) return;
    const last = out.at(-1),
      indent = lead.replaceAll("\t", "    ").length,
      hangs =
        last &&
        ((open > 0 && (indent > last.indent || ")]".includes(t[0].text || "?"))) ||
          (OPEN_END.has(last.tokens.at(-1)!.text) && last.tokens.length > 1 && indent > last.indent) ||
          (indent > last.indent && !opens(last.tokens)));
    if (hangs) for (const x of t) last.tokens.push(x);
    else out.push({ indent, tokens: t, block: [] });
    if (!hangs) open = 0;
    for (const x of t) if (x.kind === "sign") open += "([".includes(x.text) ? 1 : ")]".includes(x.text) ? -1 : 0;
    if (open < 0) open = 0;
  });
  // How far a tab goes nobody can say, so what belongs to what isn't known either. Whatever else could be said would only confuse
  if (tabs) {
    mistakes.splice(0, mistakes.length, ...mistakes.filter((m) => m.message === TABS));
    return [];
  }
  const root: Line = { indent: -1, tokens: [], block: [] },
    path = [root];
  for (const l of out) {
    while (path.at(-1)!.indent >= l.indent) path.pop();
    if (path.length > NESTED) {
      mistakes.push(new Mistake(`Too many blocks lie within one another: ${NESTED} are the most.`, l.tokens[0].at));
      return [];
    }
    const parent = path.at(-1)!,
      first = parent.block[0];
    if (first && first.indent !== l.indent)
      mistakes.push(
        new Mistake("This line is indented neither like the others of its block nor like those around it.", l.tokens[0].at),
      );
    parent.block.push(l);
    path.push(l);
  }
  return root.block;
}

const areGlued = (a: Token, b: Token): boolean => a.at.line === b.at.line && a.at.to === b.at.from;
/** Reads the tokens of one line, one after the other. */
class Reader {
  t: Token[];
  k: number;
  end: Token;
  /** So many things lie around what is being read. */
  nested = 0;
  constructor(line: Line) {
    this.t = line.tokens;
    this.k = 0;
    const last = this.t.at(-1)!.at;
    this.end = { kind: "end", text: "", at: { line: last.line, from: last.to, to: last.to + 1 } };
    if (this.t.some((x) => x.kind === "broken")) throw new Skip();
  }
  get now() {
    return this.t[this.k] ?? this.end;
  }
  get next() {
    return this.t[this.k + 1] ?? this.end;
  }
  /** Whether nothing stands between this one and the one before. */
  get glued() {
    return areGlued(this.t[this.k - 1], this.now);
  }
  get over() {
    return this.k >= this.t.length;
  }
  is(...texts: string[]): boolean {
    return this.now.kind !== "number" && this.now.kind !== "end" && texts.includes(this.now.text);
  }
  take(...texts: string[]): Token | null {
    if (!this.is(...texts)) return null;
    return this.t[this.k++];
  }
  want(text: string, why = ""): Token {
    return (
      this.take(text) ??
      this.fail(
        `Here I expected ${/^\w+$/.test(text) ? `\`${text}\`` : text}${this.over ? ", but the line ends" : `, not ${this.now.text}`}.`,
        why,
      )
    );
  }
  name(what: string): Token {
    if (this.now.kind !== "name" || KEYWORDS.has(this.now.text))
      this.fail(
        `Here I expected ${what}${this.over ? ", but the line ends" : `, not ${this.now.text}`}.`,
        KEYWORDS.has(this.now.text) ? `\`${this.now.text}\` is a word of the language and can't be a name.` : "",
      );
    return this.t[this.k++];
  }
  fail(text: string, hint = "", at = this.now.at): never {
    throw new Mistake(text, at, hint);
  }
  /** Reads something that lies within something else. */
  inner(read: (r: Reader) => Expr): Expr {
    if (++this.nested > NESTED)
      this.fail(
        `Too much lies within one another here: ${NESTED} brackets are the most.`,
        "Give a part of it a name of its own.",
      );
    const out = read(this);
    this.nested--;
    return out;
  }
  done(what = ""): void {
    this.take(":");
    if (this.over) return;
    if (this.k > 0 && this.now.at.line > this.t[this.k - 1].at.line)
      this.fail(
        "This line is indented further than the one before, so it continues that one.",
        "If it is to stand by itself, indent it like the other lines of its block.",
      );
    this.fail(`I don't understand the rest of this line, from \`${this.now.text}\` on.`, what);
  }
}
class Skip extends Error {} // the line is broken, and that has been said already
const span = (a: At, b: At): At =>
  a.line === b.line ? { line: a.line, from: a.from, to: b.to } : { ...a, to: Math.max(a.to, a.from + 1) };

// --- expressions
const LEVELS = [["or"], ["and"]],
  COMPARE = ["<", "<=", ">", ">=", "=", "==", "!="],
  BINARY = [["|"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/"]];
/** Any expression. With `term` one without + and - at the top, as on the right side of an arrow, where + separates what comes out. */
const expression = (r: Reader, term = false): Expr => r.inner(r.is("if") ? choice : term ? product : either);
const product = (r: Reader): Expr => binary(r, 4),
  either = (r: Reader): Expr => logic(r, 0),
  negated = (r: Reader): Expr => logic(r, LEVELS.length);
function choice(r: Reader): Expr {
  const a = r.take("if")!,
    c = expression(r);
  r.want("then", "An if inside of a calculation needs all three: if a then b else c.");
  const yes = expression(r);
  r.want("else", "Inside of a calculation there has to be a value for both cases: if a then b else c.");
  const no = expression(r);
  return { t: "if", c, yes, no, at: span(a.at, no.at) };
}
function logic(r: Reader, k: number): Expr {
  if (k === LEVELS.length) {
    if (r.is("not")) {
      const n = r.take("not")!,
        a = r.inner(negated);
      return { t: "not", a, at: span(n.at, a.at) };
    }
    return comparison(r);
  }
  let a = logic(r, k + 1);
  while (r.is(...LEVELS[k])) {
    const op = r.take(...LEVELS[k])!.text,
      b = r.is("if") ? expression(r) : logic(r, k + 1);
    a = { t: "logic", op, a, b, at: span(a.at, b.at) };
  }
  return a;
}
function comparison(r: Reader): Expr {
  const parts = [range(r)],
    ops: string[] = [];
  while (r.is(...COMPARE)) {
    const op = r.take(...COMPARE)!.text;
    ops.push(op === "=" ? "==" : op);
    parts.push(range(r));
  }
  const [a, b] = parts,
    at = span(a.at, parts.at(-1)!.at);
  if (!ops.length) return a;
  if (ops.length === 1) return { t: "compare", op: ops[0], a, b, at };
  return { t: "between", parts, ops, at }; // 0 < x < 1. (No part may be in the tree twice, or there would be twice as many ways through it with each of these that lies in another one)
}
function range(r: Reader): Expr {
  const a = binary(r, 0);
  if (!r.is("..")) return a;
  r.take("..");
  const b = binary(r, 0);
  return { t: "range", a, b, at: span(a.at, b.at) };
}
function binary(r: Reader, k: number): Expr {
  if (k === BINARY.length) return signed(r);
  let a = binary(r, k + 1);
  while (r.is(...BINARY[k])) {
    const op = r.take(...BINARY[k])!.text,
      b = r.is("if") ? expression(r) : binary(r, k + 1);
    a = { t: "calc", op, a, b, at: span(a.at, b.at) };
  }
  return a;
}
function signed(r: Reader): Expr {
  if (r.is("-", "+")) {
    const s = r.take("-", "+")!,
      a = r.inner(signed);
    return s.text === "+" ? a : { t: "minus", a, at: span(s.at, a.at) };
  }
  return power(r);
}
function power(r: Reader): Expr {
  const a = after(r);
  if (!r.is("^")) return a;
  r.take("^");
  const b = r.inner(signed);
  return { t: "power", a, b, at: span(a.at, b.at) };
}
function after(r: Reader): Expr {
  let a = primary(r);
  for (;;) {
    if (r.is("mod")) r.fail("`mod` stands in front of its two numbers.", MOD); // (no amount can have that name)
    if (r.is("(") && a.t === "index" && r.glued) {
      const [args, end] = list(r, "(", ")"),
        at = span(a.at, end);
      a = { ...a, of: { t: "call", f: a.of, args, at }, at };
    } else if (r.is("(") && ["name", "dot", "call"].includes(a.t) && r.glued) {
      const [args, end] = list(r, "(", ")");
      a = { t: "call", f: a, args, at: span(a.at, end) };
    } // the bracket has to stand right behind the name: `slag (1 - x)` isn't a call
    else if (r.is("[") && r.glued) {
      const [args, end] = list(r, "[", "]");
      if (args.length !== 1) r.fail("One place in a row at a time: food[2].", "", span(a.at, end));
      a = { t: "index", of: a, k: args[0], at: span(a.at, end) };
    } else if (r.is(".") && r.next.kind === "name") {
      r.take(".");
      const n = r.t[r.k++];
      a = { t: "dot", of: a, name: n.text, at: span(a.at, n.at), nameAt: n.at };
    } else return a;
  }
}
/** What stands between two brackets, separated by commas. */
function list(r: Reader, open: string, close: string): [Expr[], At] {
  r.want(open);
  const out: Expr[] = [];
  while (!r.is(close)) {
    const a = expression(r),
      b = r.now.text === "within" && r.now.kind === "name" && r.take("within") ? expression(r) : null; // sum(grass(there), there within 5)
    out.push(b ? { t: "within", a, b, at: span(a.at, b.at) } : a);
    if (!r.take(",")) break;
  }
  const end = r.want(close, "Brackets have to be closed.").at;
  return [out, end];
}
function primary(r: Reader): Expr {
  const x = r.now;
  if (x.kind === "number") {
    r.k++;
    return { t: "number", v: x.value!, bits: !!x.bits, share: x.text.endsWith("%"), text: x.text, at: x.at };
  }
  if (r.take("yes", "true")) return { t: "truth", v: true, at: x.at };
  if (r.take("no", "false")) return { t: "truth", v: false, at: x.at };
  if (r.take("nothing")) return { t: "nothing", at: x.at };
  if (r.is("(")) {
    const [items, end] = list(r, "(", ")"),
      at = span(x.at, end);
    if (items.length === 1) return { ...items[0], at, inside: true };
    if (items.length === 2) return { t: "pair", x: items[0], y: items[1], at };
    r.fail(
      items.length
        ? "In round brackets there is one number, or two that make a direction: (x, y)."
        : "There is nothing between these brackets.",
      items.length > 2 ? "A row of numbers has square brackets: [1, 2, 3]." : "",
      at,
    );
  }
  if (r.is("[")) {
    const [items, end] = list(r, "[", "]");
    if (items.length < 2) r.fail("A row has at least two numbers.", "", span(x.at, end));
    return { t: "row", items, at: span(x.at, end) };
  }
  if (r.is("if")) return expression(r);
  if (r.is("not")) return r.inner(negated);
  if (x.kind === "name" && !KEYWORDS.has(x.text)) {
    r.k++;
    return { t: "name", name: x.text, at: x.at };
  }
  return r.fail(
    r.over ? "The line ends too early: here should be a value." : `Here should be a value, not ${x.text}.`,
    x.text === "->"
      ? "An arrow is a statement of its own: food -> energy at 0.1 * food"
      : x.text === "at"
        ? "`at` says how much an arrow moves."
        : "",
  );
}

// --- statements
const formula = (r: Reader, body: string): Of<"set"> => {
  // name = ...   or   name(a, b) = ...
  const n = r.name("a name"),
    params: Token[] = [];
  if (r.is("(")) {
    r.take("(");
    while (!r.is(")")) {
      params.push(r.name("the name of what the function gets"));
      if (!r.take(",")) break;
    }
    r.want(")");
  }
  const isFunction = r.t[r.k - 1].text === ")";
  r.want("=", body);
  const value = expression(r);
  r.done();
  return {
    t: "set",
    name: n.text,
    nameAt: n.at,
    params: isFunction ? params.map((p) => ({ name: p.text, at: p.at })) : null,
    value,
    at: span(n.at, value.at),
  };
};
function side(r: Reader, whole: boolean): SideText[] {
  const out: SideText[] = [];
  do {
    const from = r.now.at,
      a = expression(r, true);
    if (r.now.kind === "name" && !KEYWORDS.has(r.now.text)) {
      const what = after(r);
      out.push({ share: a, what, at: span(from, what.at) });
    } else if (r.is("nothing")) {
      const what = primary(r);
      out.push({ share: a, what, at: span(from, what.at) });
    } else {
      if (!["name", "index", "dot", "call", "nothing"].includes(a.t) || a.inside)
        r.fail(
          `An arrow leads from one amount to another. This is a number, not an amount.`,
          a.t === "calc"
            ? `Write how much there is of each in front of its name: ${whole ? "food -> 60% energy + 40% waste" : "2 water + light -> sugar"}. How much is moved stands behind \`at\`.`
            : "How much is moved stands behind `at`: food -> energy at 0.1 * food",
          a.at,
        );
      out.push({ share: null, what: a, at: a.at });
    }
  } while (r.take("+"));
  return out;
}
/** An arrow to all squares around. */
export const ALL_AROUND = "water -> water(there) at 10% * water, there within 1.5";
function arrow(r: Reader, label: { name: string; at: At } | null): Of<"arrow"> {
  const start = r.now.at,
    from = r.is("->") ? [] : side(r, false);
  r.want("->");
  const to = side(r, true);
  let much: Expr | null = null;
  if (r.take("at")) much = expression(r);
  if (much?.t === "number" && much.share)
    r.fail(
      `${much.text} of what?`,
      `${much.text} * grass is a share of what lies there, and ${much.v} without the % a fixed amount.`,
      much.at,
    );
  let within: Expr | null = null;
  if (r.take(",")) {
    if (r.now.text !== "there" || r.next.text !== "within")
      r.fail("Behind the amount only the squares can stand to which an arrow goes.", ALL_AROUND);
    r.k += 2;
    within = expression(r);
  }
  const at = span(start, (within ?? much ?? to.at(-1)!).at);
  r.done("How much an arrow moves stands behind `at`, at the end: food -> energy + 40% waste at 0.1 * food");
  return { t: "arrow", label, from, to, much, within, at };
}
/** Names with what is said about them: has food[4] fades 1%, spreads 5% */
function declaration(r: Reader, verb: "has" | "inherits" | "remembers", properties: Record<string, Property>): Of<"has"> {
  const start = r.k++,
    names: Declared[] = [];
  do {
    const n = r.name("the name of what it " + verb),
      d: Declared = { name: n.text, at: n.at, size: null };
    while (r.is("[")) {
      const [items, end] = list(r, "[", "]");
      if (!items.length) r.fail("How many? For example food[4], or taste[food]: one for each food.", "", span(n.at, end));
      if (d.rows) r.fail("Nothing has more than rows and columns: jobs[4][3].", "", span(n.at, end));
      if (d.size) d.rows = d.size;
      d.size = items;
      d.at = span(n.at, end);
    }
    names.push(d);
  } while (r.take(","));
  const props: Record<string, Prop> = table();
  while (!r.over) {
    const w = r.now;
    if (w.kind !== "name" || !(w.text in properties)) {
      const near = nearest(w.text, Object.keys(properties));
      if (w.text in BEGINNING) r.fail(`Laws don't say \`${w.text}\`.`, BEGINNING[w.text]);
      if (verb === "has" && w.text in MANY)
        r.fail(
          `\`${names[0].name}\` is an amount, not ${MANY[w.text]}.`,
          properties === AMOUNT
            ? w.text === "word"
              ? `At places very many amounts can lie, each with a word of its own: has ${names[0].name}[word]`
              : `Three of them say as much: has ${names[0].name}[3] worth 0. How stands in guide/advice.md, under "A scent with a direction".`
            : `If a cell is to have ${MANY[w.text]}, it inherits or remembers it: remembers ${names[0].name} ${w.text}`,
        );
      r.fail(
        `I don't understand \`${w.text}\` here.${near ? ` Did you mean \`${near}\`?` : ""}`,
        !near && properties === MEMORY && w.text in GENE
          ? `What a cell remembers can be any number, so it needs no bounds.`
          : `Behind a name there can be: ${Object.values(properties)
              .map((v) => v.like)
              .join(", ")}.`,
      );
    }
    r.k++;
    if (w.text in props) r.fail(`\`${w.text}\` is said twice.`, "", w.at);
    props[w.text] = { at: w.at, ...properties[w.text].read?.(r) };
    r.take(",");
  }
  return { t: verb, names, props, at: r.t[start].at };
}
/** What can be said behind a name: how it is read, and an example. */
interface Property {
  read?: (r: Reader) => { v: Expr; to?: Expr };
  like: string;
}
const one = (r: Reader) => {
    const v = expression(r);
    return { v };
  },
  span2 = (r: Reader) => {
    const v = expression(r);
    r.want("to", "From where to where: from -1 to 1.");
    return { v, to: expression(r) };
  };
const AMOUNT: Record<string, Property> = table({
  fades: { read: one, like: "fades 5%" },
  spreads: { read: one, like: "spreads 10%" },
  worth: { read: one, like: "worth 2" },
  kept: { like: "kept" },
  holds: { read: one, like: "holds 15" },
});
const OWN: Record<string, Property> = table({ worth: AMOUNT.worth, kept: AMOUNT.kept }),
  MEMORY: Record<string, Property> = table({
    word: { like: "word" },
    angle: { like: "angle" },
    flag: { like: "flag" },
    direction: { like: "direction" },
    cell: { like: "cell" },
  });
const GENE: Record<string, Property> = table({
  angle: { like: "angle" },
  word: { like: "word" },
  whole: { like: "whole" },
  within: { read: span2, like: "within 0 to 8" },
  by: { read: one, like: "by 0.4" },
  changes: { read: one, like: "changes 0.1%" },
});
/** What there is at the beginning isn't the laws' business. */
const BEGINNING: Record<string, string> = table({
  starts:
    "How much of something there is at the beginning, and what the first cells are like, stands in the state from which a world goes on, not in its laws.",
  from: "Between which numbers a gene lies in the first cells stands in the state from which a world goes on, not in its laws. Which bounds it can never leave is said with `within 0 to 8`.",
});

/** What no amount is. */
const MANY: Record<string, string> = table({ word: "a word", angle: "an angle", direction: "a direction" });

const HELP = {
  top: "Laws consist of remarks (#), the names of those who have written them (author NAME), knobs (knob bright from 0.001 to 0.1), formulas (x = ...), and the parts `world`, `place`, `cell` and `show`.",
  world: "In `world` stand settings: room = 4, mutation = 5% by 0.3",
  place:
    "In `place` a line is `has NAME ...`, an arrow (-> grass at 0.01), a formula (x = ...), or `if ...` with arrows below it.",
  law: "Here a line is an arrow (leaves -> heat at 0.5 * leaves), a calculation (x = ...), or `if ...`.",
  cell: "In `cell` a line begins with `has`, `inherits`, `remembers`, `each step`, `divides when` or `dies when`, or is a formula (x = ...).",
  show: "In `show` there are three lines at most: `cells by skin`, `places by grass, scent` and `glow by heat`. They only say what is worth looking at, and change nothing in the world.",
  step: "Here a line is a calculation (x = ...), an arrow (food -> energy at 0.1 * food), `if ...`, `every 2 steps`, or `think with 8 units ...`",
};
/** So long the name of an author can be. */
const NAME = 80;
/** Until version 0.2 knobs had their values in the laws. Whoever still writes one there is told where it belongs. */
function withValue(r: Reader, name: string): never {
  const all = r.t.slice(r.k + 1),
    ends = all.findIndex((x) => x.text === "from"),
    said = (some: Token[]) => some.map((x) => x.text).join(" "),
    [value, rest] = ends < 0 ? [said(all), "from ... to ..."] : [said(all.slice(0, ends)), said(all.slice(ends))];
  return r.fail(
    "Laws only say between which numbers a knob can stand. Where it stands belongs to the state.",
    `Write it like this: knob ${name} ${rest}. And in the recipe for a state: "knobs": { "${name}": ${/^[\d.e+-]+$/i.test(value) ? value : `"${value}"`} }`,
  );
}
/** One line of a block, with what is indented below it. */
type Where = keyof typeof HELP;
function statement(line: Line, where: Where, mistakes: Mistake[]): Statement {
  const r = new Reader(line),
    [a, b] = [r.now.text, r.next.text],
    inside = (kind: Where) => block(line.block, kind, mistakes),
    first = r.now.at,
    deep = where === "step" || where === "law",
    place = where === "place" || where === "law",
    within = deep || place || where === "cell",
    body = place ? "law" : "step";
  const alone = (s: Statement): Statement => {
    if (line.block.length && !mistakes.some((m) => m.at.line === line.tokens[0].at.line))
      mistakes.push(new Mistake("Nothing can be indented below this line.", line.block[0].tokens[0].at));
    return s;
  };
  if (where === "top") {
    if (a === "knob") {
      r.k++;
      const n = r.name("the name of the knob");
      if (r.is("=")) withValue(r, n.text);
      r.want("from", "A knob says between which numbers it can stand: knob bright from 0.001 to 0.1");
      const { v: low, to: high } = span2(r);
      r.done();
      return alone({ t: "knob", name: n.text, nameAt: n.at, low, high, at: span(first, high.at) });
    }
    if (a === "author") {
      r.k++;
      const { kind, text, at } = r.now,
        like = "One name on each line: author Ada Lovelace";
      if (kind !== "words") r.fail("Whose name?", like, first);
      r.k++;
      if (/^[=(]/.test(text)) r.fail("`author` is a word of the language, take another name.", like, first);
      if (!/[\p{L}\p{N}]/u.test(text)) r.fail("In this name there is no letter.", like, at);
      if ([...text].length > NAME) r.fail(`A name has ${NAME} letters at most, and this one has ${[...text].length}.`, like, at);
      r.done(like);
      return alone({ t: "author", name: text, at: span(first, at) });
    }
    if ((a === "world" || a === "place" || a === "cell" || a === "show") && (r.t.length === 1 || b === ":")) {
      if (!line.block.length) mistakes.push(new Mistake(`There is nothing in this part.`, first, HELP[a]));
      return { t: a, block: inside(a), at: first };
    }
  }
  if (where === "world") {
    const n = r.name("a setting");
    r.want("=", HELP.world);
    const value = expression(r);
    const by = r.take("by") ? expression(r) : null;
    r.done(HELP.world);
    return alone({ t: "setting", name: n.text, value, by, at: n.at });
  }
  if (where === "show") {
    if (a !== "cells" && a !== "places" && a !== "glow") return r.fail("I don't understand this line.", HELP.show);
    r.k++;
    if (r.now.text !== "by") r.want("by", HELP.show);
    r.k++;
    const by: Expr[] = [];
    do by.push(expression(r));
    while (r.take(","));
    r.done(HELP.show);
    return alone({ t: a, by, at: first });
  }
  if (a === "has" && (where === "place" || where === "cell")) {
    const d = declaration(r, "has", where === "place" ? AMOUNT : OWN);
    return alone(d);
  }
  if (where === "cell") {
    if (a === "inherits") return alone(declaration(r, "inherits", GENE));
    if (a === "remembers") return alone(declaration(r, "remembers", MEMORY));
    if (a === "each" && b === "step") {
      r.k += 2;
      r.done();
      return { t: "each step", block: inside("step"), at: first };
    }
    if (a === "divides" || a === "dies") {
      r.k++;
      r.want("when", `Say when: ${a} when ${a === "dies" ? "energy = 0" : "energy > 1"}`);
      const c = expression(r);
      r.done();
      return { t: a, when: c, block: inside("step"), at: first };
    }
  }
  if ((within && a === "if") || ((deep || place) && a === "else")) {
    let c: Expr | null = null;
    if (a === "else") {
      r.k++;
      if (r.is("if")) {
        r.k++;
        c = expression(r);
      }
    } else {
      r.k++;
      c = expression(r);
      if (r.is("then"))
        r.fail(
          "As a statement, `if` has no `then`: what is to happen stands in the lines below, indented.",
          "Inside of a calculation it is: x = if a then b else c",
        );
    }
    r.done();
    if (where === "cell") r.fail("What a cell does stands below `each step`.", "", first);
    if (!line.block.length) r.fail(`What is to happen? It stands in the lines below, indented.`, "", first);
    return { t: a as "if" | "else", c, block: inside(body), at: first };
  }
  if ((deep || place) && a === "every") {
    r.k++;
    const n = expression(r);
    r.take("steps", "step");
    r.done();
    return { t: "every", n, block: inside(body), at: first };
  }
  if (where === "step" && a === "think") return alone(think(r));
  if (where === "step" && a === "child" && b === "inherits") {
    r.k += 2;
    const like = "child inherits 50% from met";
    if (r.is("from")) r.fail("How many of her genes?", like);
    const share = expression(r);
    r.want("from", like);
    const who = expression(r);
    r.done(like);
    return alone({ t: "deal", share, who, at: span(first, who.at) });
  }
  if (a === "elif") r.fail("This language has no `elif`.", "Write `else if`.");
  if (
    ["for", "while", "def", "return", "let", "var", "const", "fn", "class", "import", "lambda"].includes(a) &&
    b !== "=" &&
    b !== "("
  )
    r.fail(
      `This language has no \`${a}\`.`,
      a === "for" || a === "while" ? "Calculate with whole rows at once: sum(taste * food)." : HELP[where],
    );
  if (where !== "top" && r.t.some((x) => x.text === "->" && x.kind === "sign")) {
    let label: { name: string; at: At } | null = null;
    if (r.now.kind === "name" && b === ":") {
      label = { name: a, at: first };
      r.k += 2;
    }
    return alone(arrow(r, label));
  }
  if (r.now.kind === "name" && (b === "." || b === "[") && deep && !KEYWORDS.has(a)) {
    // child.fear = 0, or one place of a row: habit[2] = 1, child.tied[0] = me
    let target = after(r);
    r.want("=", b === "[" ? HELP[where] : "");
    let value = expression(r);
    r.done();
    const at = span(first, value.at);
    if (target.t === "index") {
      value = { t: "placed", of: target.of, k: target.k, value, at: value.at };
      target = target.of;
    }
    return alone(
      target.t === "name"
        ? { t: "set", name: target.name, nameAt: target.at, params: null, value, at }
        : { t: "set other", target, value, at },
    );
  }
  if (r.now.kind === "name" && (b === "=" || b === "(") && !KEYWORDS.has(a)) return alone(formula(r, HELP[where]));
  if (["colour", "color"].includes(a)) r.fail("Which colours there are is not the world's business.", HELP.show);
  return r.fail(
    where === "top" && ["has", "inherits", "remembers", "each", "divides", "dies"].includes(a)
      ? `\`${a}\` belongs into the part \`cell\`, indented.`
      : "I don't understand this line.",
    HELP[where],
    span(first, r.t.at(-1)!.at),
  );
}
/** think with 8 units about a, b, c says turn, push, tone[4] */
function think(r: Reader): Of<"think"> {
  const first = r.now.at,
    like = "think with 8 units about grass, slope(grass), energy says turn, push";
  r.k++;
  r.want("with", like);
  let size: Expr | null = null,
    n = expression(r);
  if (r.now.text === "of") {
    r.k++;
    size = n;
    n = expression(r);
  }
  if (!["units", "unit"].includes(r.now.text)) r.want("units", like);
  r.k++;
  r.take(",");
  if (r.now.text !== "about") r.want("about", like);
  r.k++;
  const about: Expr[] = [];
  let gate: Expr | null = null;
  do about.push(expression(r));
  while (r.take(",") && !["says", "through"].includes(r.now.text));
  if (r.now.text === "through") {
    r.k++;
    gate = expression(r);
  }
  if (r.now.text !== "says") r.want("says", "At the end stands what comes out: says turn, push");
  r.k++;
  const says: Of<"think">["says"] = [];
  do {
    const n = r.name("the name of what comes out");
    const many = r.is("[") ? list(r, "[", "]")[0][0] : null;
    says.push({ name: n.text, at: n.at, many });
  } while (r.take(","));
  r.done(like);
  return { t: "think", units: n, size, about, gate, says, at: first };
}
/** How many parts of a statement build on one another, without what stands below it. */
function depthOf(s: Statement): number {
  let most = 0;
  const left: [part: unknown, depth: number][] = [[s, 0]];
  for (let next = left.pop(); next; next = left.pop()) {
    const [part, depth] = next;
    most = Math.max(most, depth);
    if (part && typeof part === "object")
      for (const [name, x] of Object.entries(part))
        if (name !== "block" && typeof x === "object") left.push([x, depth + ("t" in part ? 1 : 0)]);
  }
  return most;
}
function block(all: Line[], kind: Where, mistakes: Mistake[]): Statement[] {
  return all.flatMap((l) => {
    try {
      const s = statement(l, kind, mistakes);
      if (depthOf(s) > PARTS)
        throw new Mistake(
          `This is too long for one calculation: ${PARTS} parts that build on one another are the most.`,
          s.at,
          "Give some of them together a name of their own.",
        );
      return [s];
    } catch (e) {
      if (e instanceof Skip) return [];
      if (!(e instanceof Mistake)) throw e;
      mistakes.push(e);
      return [];
    }
  });
}

/** The tree of a text. remarks: the first lines that begin with #, behind the names of authors or before them. */
export function parse(text: string): { statements: Statement[]; mistakes: Mistake[]; remarks: string[] } {
  text = text.replaceAll("\r\n", "\n");
  const mistakes: Mistake[] = [],
    statements = block(lines(text, mistakes), "top", mistakes),
    remarks: string[] = [];
  for (const l of text.split("\n")) {
    if (l.startsWith("#")) remarks.push(l.replace(/^#\s?/, ""));
    else if (remarks.length || (l.trim() && !AUTHOR.test(l))) break;
  }
  return { statements, mistakes, remarks };
}
/** What a text says to a world: one statement on each line, without remarks, authors and needless spaces. That is a text of the same laws. */
export function bare(text: string): string {
  const out: string[] = [],
    /** Only a bracket right behind a name, or behind another bracket, says something else there than behind a space. */
    belongs = (a: Token, b: Token) =>
      ["(", "["].includes(b.text) &&
      ((a.kind === "name" && !KEYWORDS.has(a.text)) || [")", "]"].includes(a.text)) &&
      areGlued(a, b),
    put = (depth: number) => (l: Line) => {
      if (l.tokens[0].text === "author") return;
      out.push(
        l.tokens.reduce((line, t, k, all) => line + (k && !belongs(all[k - 1], t) ? " " : "") + t.text, "  ".repeat(depth)),
      );
      l.block.forEach(put(depth + 1));
    };
  lines(text.replaceAll("\r\n", "\n"), []).forEach(put(0));
  return `${out.join("\n")}\n`;
}
/** All mistakes as text, each with the line in which it is. */
export function told(mistakes: Mistake[], text: string, file = ""): string {
  const lines = text.split("\n");
  return [...mistakes]
    .sort((a, b) => a.at.line - b.at.line || a.at.from - b.at.from)
    .map((m) => {
      const l = lines[m.at.line] ?? "",
        cut = l.length - l.trimStart().length,
        mark = Math.max(Math.min(m.at.to, l.length || 1) - m.at.from, 1);
      return `${file}line ${m.at.line + 1}: ${m.message}\n    ${l.trimStart()}\n    ${" ".repeat(Math.max(m.at.from - cut, 0))}${"^".repeat(mark)}${m.hint ? `\n  ${m.hint}` : ""}`;
    })
    .join("\n");
}
