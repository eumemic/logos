// Reads the laws of a world and turns them into a tree. What the words mean, and whether they make sense together, is the business of laws.js.
//
// Blocks are made by indenting. A line that is indented further than the one before continues it, unless that one opens a block (cell, each step, if ...).

/** What is wrong with a text: `line` and `from` (counted from 0), `to`: where the marked piece ends. */
export class Mistake extends Error {
  constructor(text, at, hint = "") {
    super(text);
    this.at = at;
    this.hint = hint;
  }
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
]);
/** Habits from other languages, and what to write here. */
const FOREIGN = {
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
};
const TOKEN =
  /(\s+)|(#.*)|(0x[0-9a-fA-F_]+|0b[01_]+)|(\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?%?|\.\d+(?:[eE][+-]?\d+)?%?)|([A-Za-z_]\w*)|(->|\.\.|<<|>>|<=|>=|==|!=|\*\*|&&|\|\||\+=|-=|\*=|\/=|=>|[-+*\/^&|~()[\],.:=<>;{}?!])|(.)/y;

/** Cuts one line into tokens: { kind: "number", "name", "sign" or "end", text, value, at }. */
function tokens(text, line) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const from = TOKEN.lastIndex,
      m = TOKEN.exec(text),
      at = { line, from, to: TOKEN.lastIndex };
    if (m[1] || m[2]) continue;
    if (m[7])
      throw new Mistake(
        `This sign has no meaning here: ${m[7]}`,
        at,
        m[7] === '"' || m[7] === "'"
          ? "There are no texts in this language; remarks begin with #."
          : m[7] === "@"
            ? "Remarks begin with #."
            : "",
      );
    if (m[6] in FOREIGN || m[6] === "!") throw new Mistake(`This language has no ${m[6]}`, at, FOREIGN[m[6]] ?? "Write `not`.");
    const text_ = m[0];
    if (m[3]) out.push({ kind: "number", text: text_, value: Number(text_.replaceAll("_", "")), bits: true, at });
    else if (m[4]) {
      const share = text_.endsWith("%"),
        v = Number(text_.replaceAll("_", "").replace("%", ""));
      out.push({ kind: "number", text: text_, value: share ? v / 100 : v, at });
    } else out.push({ kind: m[5] ? "name" : "sign", text: text_, at });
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
export function nearest(word, words) {
  const far = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
      row = next;
    }
    return row[b.length];
  };
  const all = words.map((w) => [far(word.toLowerCase(), w.toLowerCase()), w]).sort((a, b) => a[0] - b[0])[0];
  return all && all[0] <= Math.max(1, Math.floor(word.length / 3)) && all[0] < word.length ? all[1] : null;
}
/** Does this line begin a block? */
function opens(t) {
  const words = t.map((x) => x.text),
    [a, b] = words;
  if (["world", "place", "cell", "show"].includes(a)) return words.length === 1 || words[1] === ":";
  return (
    (a === "each" && b === "step") ||
    a === "every" ||
    a === "if" ||
    a === "else" ||
    a === "divides" ||
    a === "dies" ||
    (a === "when" && false)
  );
}
/** Puts lines together that belong together, and sorts them into blocks: [{ indent, tokens, block: [...] }]. */
function lines(text, mistakes) {
  const out = [];
  let open = 0,
    tabs = false;
  text.split("\n").forEach((raw, line) => {
    const lead = raw.match(/^[ \t]*/)[0];
    let t;
    if (lead.includes("\t") && raw.trim() && !tabs)
      mistakes.push(new Mistake("Indent with spaces, not with tabs.", { line, from: 0, to: lead.length }));
    if (lead.includes("\t") && raw.trim()) tabs = true;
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
          (OPEN_END.has(last.tokens.at(-1).text) && last.tokens.length > 1 && indent > last.indent) ||
          (indent > last.indent && !opens(last.tokens)));
    if (hangs) last.tokens.push(...t);
    else out.push({ indent, tokens: t, block: [] });
    if (!hangs) open = 0;
    for (const x of t) if (x.kind === "sign") open += "([".includes(x.text) ? 1 : ")]".includes(x.text) ? -1 : 0;
    if (open < 0) open = 0;
  });
  const root = { indent: -1, block: [] },
    path = [root];
  for (const l of out) {
    while (path.at(-1).indent >= l.indent) path.pop();
    const parent = path.at(-1),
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

/** Reads the tokens of one line, one after the other. */
class Reader {
  constructor(line) {
    this.t = line.tokens;
    this.k = 0;
    this.line = line;
    const last = this.t.at(-1).at;
    this.end = { kind: "end", text: "", at: { line: last.line, from: last.to, to: last.to + 1 } };
    if (this.t.some((x) => x.kind === "broken")) throw new Skip();
  }
  get now() {
    return this.t[this.k] ?? this.end;
  }
  get next() {
    return this.t[this.k + 1] ?? this.end;
  }
  get over() {
    return this.k >= this.t.length;
  }
  is(...texts) {
    return this.now.kind !== "number" && this.now.kind !== "end" && texts.includes(this.now.text);
  }
  take(...texts) {
    if (!this.is(...texts)) return null;
    return this.t[this.k++];
  }
  want(text, why = "") {
    return (
      this.take(text) ??
      this.fail(
        `Here I expected ${/^\w+$/.test(text) ? `\`${text}\`` : text}${this.over ? ", but the line ends" : `, not ${this.now.text}`}.`,
        why,
      )
    );
  }
  name(what) {
    if (this.now.kind !== "name" || KEYWORDS.has(this.now.text))
      this.fail(
        `Here I expected ${what}${this.over ? ", but the line ends" : `, not ${this.now.text}`}.`,
        KEYWORDS.has(this.now.text) ? `\`${this.now.text}\` is a word of the language and can't be a name.` : "",
      );
    return this.t[this.k++];
  }
  fail(text, hint = "", at = this.now.at) {
    throw new Mistake(text, at, hint);
  }
  done(what = "") {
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
const span = (a, b) => (a.line === b.line ? { line: a.line, from: a.from, to: b.to } : { ...a, to: Math.max(a.to, a.from + 1) });

// --- expressions. Each node: { t: what it is, at: where it stands, ... }
const LEVELS = [["or"], ["and"]],
  COMPARE = ["<", "<=", ">", ">=", "=", "==", "!="],
  BINARY = [["|"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/"]];
/** Any expression. With `term` one without + and - at the top, as on the right side of an arrow, where + separates what comes out. */
function expression(r, term = false) {
  if (r.is("if")) {
    const a = r.take("if"),
      c = expression(r);
    r.want("then", "An if inside of a calculation needs all three: if a then b else c.");
    const yes = expression(r);
    r.want("else", "Inside of a calculation there has to be a value for both cases: if a then b else c.");
    const no = expression(r);
    return { t: "if", c, yes, no, at: span(a.at, no.at) };
  }
  return term ? binary(r, 4) : logic(r, 0);
}
function logic(r, k) {
  if (k === LEVELS.length) {
    if (r.is("not")) {
      const n = r.take("not"),
        a = logic(r, k);
      return { t: "not", a, at: span(n.at, a.at) };
    }
    return comparison(r);
  }
  let a = logic(r, k + 1);
  while (r.is(...LEVELS[k])) {
    const op = r.take(...LEVELS[k]).text,
      b = r.is("if") ? expression(r) : logic(r, k + 1);
    a = { t: "logic", op, a, b, at: span(a.at, b.at) };
  }
  return a;
}
function comparison(r) {
  let a = range(r),
    all = null;
  while (r.is(...COMPARE)) {
    const op = r.take(...COMPARE).text,
      b = range(r),
      one = { t: "compare", op: op === "=" ? "==" : op, a, b, at: span(a.at, b.at) };
    all = all ? { t: "logic", op: "and", a: all, b: one, at: span(all.at, b.at) } : one;
    a = b;
  }
  return all ?? a; // 0 < x < 1 is fine, too
}
function range(r) {
  const a = binary(r, 0);
  if (!r.is("..")) return a;
  r.take("..");
  const b = binary(r, 0);
  return { t: "range", a, b, at: span(a.at, b.at) };
}
function binary(r, k) {
  if (k === BINARY.length) return signed(r);
  let a = binary(r, k + 1);
  while (r.is(...BINARY[k])) {
    const op = r.take(...BINARY[k]).text,
      b = r.is("if") ? expression(r) : binary(r, k + 1);
    a = { t: "calc", op, a, b, at: span(a.at, b.at) };
  }
  return a;
}
function signed(r) {
  if (r.is("-", "+")) {
    const s = r.take("-", "+"),
      a = signed(r);
    return s.text === "+" ? a : { t: "minus", a, at: span(s.at, a.at) };
  }
  return power(r);
}
function power(r) {
  const a = after(r);
  if (!r.is("^")) return a;
  r.take("^");
  const b = signed(r);
  return { t: "power", a, b, at: span(a.at, b.at) };
}
function after(r) {
  let a = primary(r);
  for (;;) {
    if (r.is("(") && a.t === "index" && r.now.at.from === r.t[r.k - 1].at.to) {
      const [args, end] = list(r, "(", ")"),
        at = span(a.at, end);
      a = { ...a, of: { t: "call", f: a.of, args, at }, at };
    } else if (r.is("(") && ["name", "dot", "call"].includes(a.t) && r.now.at.from === r.t[r.k - 1].at.to) {
      const [args, end] = list(r, "(", ")");
      a = { t: "call", f: a, args, at: span(a.at, end) };
    } // the bracket has to stand right behind the name: `slag (1 - x)` isn't a call
    else if (r.is("[") && r.now.at.from === r.t[r.k - 1].at.to) {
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
function list(r, open, close) {
  r.want(open);
  const out = [];
  while (!r.is(close)) {
    out.push(expression(r));
    if (!r.take(",")) break;
  }
  const end = r.want(close, "Brackets have to be closed.").at;
  return [out, end];
}
function primary(r) {
  const x = r.now;
  if (x.kind === "number") {
    r.k++;
    return { t: "number", v: x.value, bits: !!x.bits, share: x.text.endsWith("%"), text: x.text, at: x.at };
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
  if (r.is("not")) return logic(r, LEVELS.length);
  if (x.kind === "name" && !KEYWORDS.has(x.text)) {
    r.k++;
    return { t: "name", name: x.text, at: x.at };
  }
  r.fail(
    r.over ? "The line ends too early: here should be a value." : `Here should be a value, not ${x.text}.`,
    { "->": "An arrow is a statement of its own: food -> energy at 0.1 * food", at: "`at` says how much an arrow moves." }[
      x.text
    ] ?? "",
  );
}

// --- statements
const formula = (r, body) => {
  // name = ...   or   name(a, b) = ...
  const n = r.name("a name"),
    params = [];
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
/** What an arrow takes or makes: an amount, with how much of it in front, if that is said. */
function side(r, whole) {
  const out = [];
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
function arrow(r, label) {
  const start = r.now.at,
    from = r.is("->") ? [] : side(r, false);
  r.want("->");
  const to = side(r, true);
  let much = null;
  if (r.take("at")) much = expression(r);
  if (much?.t === "number" && much.share)
    r.fail(
      `${much.text} of what?`,
      `${much.text} * grass is a share of what lies there, and ${much.v} without the % a fixed amount.`,
      much.at,
    );
  const at = span(start, (much ?? to.at(-1)).at);
  r.done("How much an arrow moves stands behind `at`, at the end: food -> energy + 40% waste at 0.1 * food");
  return { t: "arrow", label, from, to, much, at };
}
/** Names with what is said about them: has food[4] fades 1%, spreads 5% */
function declaration(r, verb, properties) {
  const start = r.k++,
    names = [];
  do {
    const n = r.name("the name of what it " + verb),
      d = { name: n.text, at: n.at, size: null };
    if (r.is("[")) {
      const [items, end] = list(r, "[", "]");
      if (!items.length) r.fail("How many? For example food[4], or taste[food]: one for each food.", "", span(n.at, end));
      d.size = items;
      d.at = span(n.at, end);
    }
    names.push(d);
  } while (r.take(","));
  const props = {};
  while (!r.over) {
    const w = r.now;
    if (w.kind !== "name" || !(w.text in properties)) {
      const near = nearest(w.text, Object.keys(properties));
      if (w.text in BEGINNING) r.fail(`Laws don't say \`${w.text}\`.`, BEGINNING[w.text]);
      r.fail(
        `I don't understand \`${w.text}\` here.${near ? ` Did you mean \`${near}\`?` : ""}`,
        !near && properties === MEMORY && w.text in GENE
          ? `What a cell remembers can be any number, so it needs no bounds.`
          : `Behind a name there can be: ${Object.entries(properties)
              .map(([k, v]) => v.like ?? k)
              .join(", ")}.`,
      );
    }
    r.k++;
    if (props[w.text]) r.fail(`\`${w.text}\` is said twice.`, "", w.at);
    props[w.text] = { at: w.at, ...properties[w.text].read?.(r) };
    r.take(",");
  }
  return { t: verb, names, props, at: r.t[start].at };
}
const one = (r) => {
    const v = expression(r);
    return { v };
  },
  span2 = (r) => {
    const v = expression(r);
    r.want("to", "From where to where: from -1 to 1.");
    return { v, to: expression(r) };
  };
const AMOUNT = {
  fades: { read: one, like: "fades 5%" },
  spreads: { read: one, like: "spreads 10%" },
  worth: { read: one, like: "worth 2" },
  kept: { like: "kept" },
  holds: { read: one, like: "holds 15" },
};
const OWN = { worth: AMOUNT.worth, kept: AMOUNT.kept },
  MEMORY = { word: { like: "word" }, angle: { like: "angle" }, flag: { like: "flag" }, direction: { like: "direction" } };
const GENE = {
  angle: { like: "angle" },
  word: { like: "word" },
  whole: { like: "whole" },
  within: { read: span2, like: "within 0 to 8" },
  by: { read: one, like: "by 0.4" },
  changes: { read: one, like: "changes 0.1%" },
};
/** What there is at the beginning isn't the laws' business. */
const BEGINNING = {
  starts:
    "How much of something there is at the beginning, and what the first cells are like, stands in the state from which a world goes on, not in its laws.",
  from: "Between which numbers a gene lies in the first cells stands in the state from which a world goes on, not in its laws. Which bounds it can never leave is said with `within 0 to 8`.",
};

const HELP = {
  top: "Laws consist of remarks (#), knobs (knob bright = 0.01 from 0.001 to 0.1), formulas (x = ...), and the parts `world`, `place`, `cell` and `show`.",
  world: "In `world` stand settings: room = 4, mutation = 5% by 0.3",
  place:
    "In `place` a line is `has NAME ...`, an arrow (-> grass at 0.01), a formula (x = ...), or `if ...` with arrows below it.",
  law: "Here a line is an arrow (leaves -> heat at 0.5 * leaves), a calculation (x = ...), or `if ...`.",
  cell: "In `cell` a line begins with `has`, `inherits`, `remembers`, `each step`, `divides when` or `dies when`, or is a formula (x = ...).",
  show: "In `show` there are three lines at most: `cells by skin`, `places by grass, scent` and `glow by heat`. They only say what is worth looking at, and change nothing in the world.",
  step: "Here a line is a calculation (x = ...), an arrow (food -> energy at 0.1 * food), `if ...`, `every 2 steps`, or `think with 8 units ...`",
};
/** One line of a block, with what is indented below it. */
function statement(line, where, mistakes) {
  const r = new Reader(line),
    [a, b] = [r.now.text, r.next.text],
    inside = (kind) => block(line, kind, mistakes),
    first = r.now.at,
    deep = where === "step" || where === "law",
    place = where === "place" || where === "law",
    within = deep || place || where === "cell",
    body = place ? "law" : "step";
  const alone = (s) => {
    if (line.block.length && !mistakes.some((m) => m.at.line === line.tokens[0].at.line))
      mistakes.push(new Mistake("Nothing can be indented below this line.", line.block[0].tokens[0].at));
    return s;
  };
  if (where === "top") {
    if (a === "knob") {
      r.k++;
      const n = r.name("the name of the knob");
      r.want("=");
      const v = expression(r);
      r.want("from", "A knob says between which values it makes sense: knob bright = 0.01 from 0.001 to 0.1");
      const { v: low, to: high } = span2(r);
      r.done();
      return alone({ t: "knob", name: n.text, nameAt: n.at, value: v, low, high, at: span(first, high.at) });
    }
    if (["world", "place", "cell", "show"].includes(a) && (r.t.length === 1 || b === ":")) {
      if (!line.block.length) mistakes.push(new Mistake(`There is nothing in this part.`, first, HELP[a]));
      return { t: a, block: inside(a), at: first };
    }
  }
  if (where === "world") {
    const n = r.name("a setting");
    r.want("=", HELP.world);
    const value = expression(r);
    let by = null;
    if (r.take("by")) by = expression(r);
    r.done(HELP.world);
    return alone({ t: "setting", name: n.text, value, by, at: n.at });
  }
  if (where === "show") {
    if (!["cells", "places", "glow"].includes(a)) r.fail("I don't understand this line.", HELP.show);
    r.k++;
    if (r.now.text !== "by") r.want("by", HELP.show);
    r.k++;
    const by = [];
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
    let c = null;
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
    return { t: a, c, block: inside(body), at: first };
  }
  if ((deep || place) && a === "every") {
    r.k++;
    const n = expression(r);
    r.take("steps", "step");
    r.done();
    return { t: "every", n, block: inside(body), at: first };
  }
  if (where === "step" && a === "think") return alone(think(r));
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
    let label = null;
    if (r.now.kind === "name" && b === ":") {
      label = { name: a, at: first };
      r.k += 2;
    }
    return alone(arrow(r, label));
  }
  if (r.now.kind === "name" && b === "." && deep) {
    const target = after(r);
    r.want("=");
    const value = expression(r);
    r.done();
    return alone({ t: "set other", target, value, at: span(first, value.at) });
  }
  if (r.now.kind === "name" && (b === "=" || b === "(") && !KEYWORDS.has(a)) return alone(formula(r, HELP[where]));
  if (["colour", "color"].includes(a)) r.fail("Which colours there are is not the world's business.", HELP.show);
  r.fail(
    where === "top" && ["has", "inherits", "remembers", "each", "divides", "dies"].includes(a)
      ? `\`${a}\` belongs into the part \`cell\`, indented.`
      : "I don't understand this line.",
    HELP[where],
    span(first, r.t.at(-1).at),
  );
}
/** think with 8 units about a, b, c says turn, push, tone[4] */
function think(r) {
  const first = r.now.at,
    like = "think with 8 units about grass, slope(grass), energy says turn, push";
  r.k++;
  r.want("with", like);
  let size = null,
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
  const about = [];
  let gate = null;
  do about.push(expression(r));
  while (r.take(",") && !["says", "through"].includes(r.now.text));
  if (r.now.text === "through") {
    r.k++;
    gate = expression(r);
  }
  if (r.now.text !== "says") r.want("says", "At the end stands what comes out: says turn, push");
  r.k++;
  const says = [];
  do {
    const n = r.name("the name of what comes out");
    let many = null;
    if (r.is("[")) {
      const [items] = list(r, "[", "]");
      many = items[0];
    }
    says.push({ name: n.text, at: n.at, many });
  } while (r.take(","));
  r.done(like);
  return { t: "think", units: n, size, about, gate, says, at: first };
}
function block(line, kind, mistakes) {
  return (line.block ?? line).flatMap((l) => {
    try {
      return [statement(l, kind, mistakes)];
    } catch (e) {
      if (e instanceof Skip) return [];
      if (!(e instanceof Mistake)) throw e;
      mistakes.push(e);
      return [];
    }
  });
}

/** The tree of a text: { statements, mistakes, remarks: the first lines that begin with # }. */
export function parse(text) {
  text = text.replaceAll("\r\n", "\n");
  const mistakes = [],
    statements = block({ block: lines(text, mistakes) }, "top", mistakes),
    remarks = [];
  for (const l of text.split("\n")) {
    if (!l.startsWith("#")) {
      if (l.trim()) break;
      if (remarks.length) break;
      continue;
    }
    remarks.push(l.replace(/^#\s?/, ""));
  }
  return { statements, mistakes, remarks };
}
/** All mistakes as text, each with the line in which it is. */
export function told(mistakes, text, file = "") {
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
