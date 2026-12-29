// Laws in which something is different: other values for knobs, and other lines. What comes out is a whole text again, which knows nothing of the one before. And the other way round: what is different between two texts.
// Both look at texts line by line. They may come from strangers, so nothing here takes much longer if they are odd.
import { nearest, tokens } from "./parse.ts";
import { Misfits } from "./state.ts";

export interface Change {
  /** Other values for knobs, as they are to be written there: { drift: "10%" } */
  set?: Record<string, number | string>;
  /** Lines, one or several, and what is to stand there instead (nothing: they are taken out). */
  lines?: [old: string, now: string][];
}
export interface Differences {
  /** Knobs that stand at another value, as it is written. */
  knobs: { name: string; old: string; now: string }[];
  /** Lines that are gone, and those that stand there instead, without their remarks. `at`: from which line on, in the old text and in the new one (counted from 0). */
  lines: { old: string[]; now: string[]; at: [number, number] }[];
}

// ---------- lines

const split = (line: string): [code: string, remark: string] => {
    const at = line.indexOf("#");
    return at < 0 ? [line.trimEnd(), ""] : [line.slice(0, at).trimEnd(), line.slice(at).trim()];
  },
  isCode = (line: string): boolean => split(line)[0] !== "",
  indent = (line: string): number => line.length - line.trimStart().length,
  indented = (line: string, by: number): string => (line.trim() ? " ".repeat(Math.max(by, 0)) + line.trimStart() : ""),
  /** A text as lines, without empty ones around it. */
  linesOf = (text: string): string[] => {
    const all = text.trimEnd().split("\n"),
      first = all.findIndex((l) => l.trim());
    return first < 0 ? [] : all.slice(first);
  };
/** Some lines as a message quotes them. */
const quoted = (lines: string[]): string => {
  const [first, more] = [lines[0].trim(), lines.length > 1 ? " and what follows it" : ""];
  return `\`${first.length > 120 ? `${first.slice(0, 120)} …` : first}\`${more}`;
};
const tokensIn = (line: string) => {
  try {
    return tokens(line, 0);
  } catch {
    return []; // it can't stand in any laws
  }
};
/** What a line says: two that differ only in spaces, or in the remark behind them, say the same. If there is nothing but a remark, it is that. */
const says = (line: string): string =>
  tokensIn(line)
    .map((t) => t.text)
    .join(" ") || line.trim().replace(/\s+/g, " ");
/** A knob, as it is written: its name, its value and its bounds, and what stands before and behind the value. */
type Knob = Record<"name" | "value" | "low" | "high" | "before" | "behind", string>;
/** The knob in this line, or null if there is none. */
function knobIn(line: string): Knob | null {
  const all = tokensIn(line),
    texts = all.map((t) => t.text),
    [from, to] = [texts.indexOf("from"), texts.indexOf("to")],
    part = (a: number, b: number) => line.slice(all[a].at.from, all[b - 1].at.to);
  if (texts[0] !== "knob" || texts[2] !== "=" || from < 4 || to < from + 2 || to === all.length - 1) return null;
  return {
    ...{ name: texts[1], value: part(3, from), low: part(from + 1, to), high: part(to + 1, all.length) },
    ...{ before: line.slice(0, all[3].at.from), behind: line.slice(all[from - 1].at.to) },
  };
}
/** What a number is that is written as in laws: 0.1, 10%, -2e-3. NaN if it is anything else. */
const valueOf = (said: string): number =>
  /^[-+]?(\d[\d_]*(\.\d+)?|\.\d+)(e[-+]?\d+)?%?$/i.test(said)
    ? Number(said.replace(/[_%]/g, "")) / (said.endsWith("%") ? 100 : 1)
    : NaN;

/** Which of these are the same, one after the other and as many as possible: [place in a, place in b]. */
function alike(a: string[], b: string[]): [number, number][] {
  const short = Math.min(a.length, b.length),
    out: [number, number][] = [];
  let from = 0,
    end = 0;
  for (; from < short && a[from] === b[from]; from++) out.push([from, from]);
  while (end < short - from && a.at(-1 - end) === b.at(-1 - end)) end++;
  const n = a.length - from - end,
    wide = b.length - from - end + 1;
  // In very long texts that have little in common nobody looks for more
  if (n * wide < 1e7) {
    const best = new Uint16Array((n + 1) * wide); // how many there are from here on
    for (let i = n - 1; i >= 0; i--)
      for (let j = wide - 2; j >= 0; j--)
        best[i * wide + j] =
          a[from + i] === b[from + j]
            ? best[(i + 1) * wide + j + 1] + 1
            : Math.max(best[(i + 1) * wide + j], best[i * wide + j + 1]);
    for (let i = 0, j = 0; i < n && j < wide - 1;)
      if (a[from + i] === b[from + j]) out.push([from + i++, from + j++]);
      else if (best[(i + 1) * wide + j] >= best[i * wide + j + 1]) i++;
      else j++;
  }
  for (; end > 0; end--) out.push([a.length - end, b.length - end]);
  return out;
}

// ---------- a change

/** So many mistakes are told at once. */
const MANY = 20;

/** Which lines have to be found if somebody looks for these: remarks with a line of their own only count if there is nothing else. */
const counting = (old: string[]) => (old.some(isCode) ? isCode : (line: string) => line.trim() !== "");
/** Where they stand in a text: for each place the numbers of its lines. */
function places(text: string[], said: string[], old: string[]): number[][] {
  const counts = counting(old),
    there = [...text.keys()].filter((k) => counts(text[k])),
    all = old.filter(counts).map(says);
  return there.flatMap((_, at) => (all.every((l, k) => said[there[at + k]] === l) ? [there.slice(at, at + all.length)] : []));
}
/** Why there is no such place. */
function missing(text: string[], said: string[], old: string[]): string {
  const known = new Set(said),
    odd = old.filter(counting(old)).find((l) => !known.has(says(l)));
  if (odd === undefined)
    return `${quoted(old)} doesn't stand like this in the laws: each of these lines is there, but not one after the other.`;
  // Which line has most names in common with it?
  const names = (l: string): string[] => l.match(/[a-z_]\w*/gi) ?? [],
    mine = names(says(odd)).slice(0, 50),
    alikeness = said.map((l) => {
      const its = names(l),
        long = its.length;
      for (const n of mine) if (its.includes(n)) its.splice(its.indexOf(n), 1);
      const both = long - its.length;
      return both && both >= mine.length / 2 ? both / mine.length + both / long : 0;
    }),
    near = alikeness.indexOf(Math.max(...alikeness));
  return `There is no line ${quoted([odd])}.${alikeness[near] ? ` Line ${near + 1} is ${quoted([text[near]])}.` : ""} Only whole lines can be changed.`;
}
/** What stands instead of these lines of a text if `old` becomes `now`; or null if it isn't clear how far the new ones are to be indented. Lines that are in both stay as they are, and so does everything between them that isn't mentioned. */
function replaced(text: string[], said: string[], there: number[], old: string[], now: string[]): Map<number, string[]> | null {
  const given = old.filter(counting(old)).map(indent),
    deep = there.map((k) => indent(text[k])),
    fresh = now.filter((l) => l.trim()).map(indent),
    // Whoever has indented the new lines like the old ones means that they belong as much further in as these. Whoever has written them by themselves means that the first one belongs where the old ones are
    like = (fresh.some((n) => n < fresh[0]) ? fresh : fresh.slice(0, 1)).some((n) => given.includes(n)),
    by = like ? deep[0] - given[0] : given.every((n) => n === given[0]) ? deep[0] - fresh[0] : NaN;
  if (now.length && (Number.isNaN(by) || deep.some((n, k) => n - given[k] !== deep[0] - given[0]))) return null;
  const end = text[there[0]].endsWith("\r") ? "\r" : "",
    written = (l: string) => indented(l.trimEnd(), indent(l) + by) + end,
    found = new Set(there),
    mentioned = new Set([...old, ...now].filter((l) => !isCode(l)).map(says)),
    mine = [...text.keys()]
      .slice(there[0], there.at(-1)! + 1)
      .filter((k) => found.has(k) || (!isCode(text[k]) && mentioned.has(said[k]))),
    both = alike(
      mine.map((k) => said[k]),
      now.map(says),
    ),
    out = new Map<number, string[]>();
  let [i, j] = [0, 0],
    front: string[] = [];
  for (const [a, b] of [...both, [mine.length, now.length]]) {
    const gone = mine.slice(i, a),
      come = now.slice(j, b).map(written);
    // What comes stands where something goes, or else behind the line before it
    gone.forEach((k, n) => out.set(k, n ? [] : come));
    if (!gone.length && i) out.get(mine[i - 1])!.push(...come);
    else if (!gone.length) front = come;
    if (a < mine.length) {
      const its = text[mine[a]],
        remark = split(now[b])[1],
        same = !remark || remark === split(its)[1];
      out.set(mine[a], [...front, same ? indented(its, indent(now[b]) + by) : written(now[b])]);
      front = [];
    }
    [i, j] = [a + 1, b + 1];
  }
  return out;
}

/** The laws with this change. What it doesn't mention stays as it is, to the last space. Throws Misfits if it doesn't fit to them; whether the new laws are right is for `compile` to say. */
export function change(laws: string, { set = {}, lines = [] }: Change): string {
  const text = laws.split("\n"),
    said = text.map(says),
    knobs = new Map<string, Knob & { line: number }>(),
    instead = new Map<number, string[]>(),
    wrong = new Set<string>(),
    put = (line: number, now: string[]) =>
      instead.has(line) ? wrong.add(`Line ${line + 1} is in two of the changes. Make one of them.`) : instead.set(line, now);
  text.forEach((l, line) => {
    const knob = knobIn(l);
    if (knob) knobs.set(knob.name, { ...knob, line });
  });
  for (const [name, value] of Object.entries(set)) {
    const knob = knobs.get(name),
      now = String(value).trim(),
      v = valueOf(now);
    if (!knob) {
      const all = [...knobs.keys()],
        near = name.length < 60 && nearest(name, all);
      wrong.add(
        `There is no knob ${quoted([name])}${near ? `. Did you mean \`${near}\`?` : `, only ${all.join(", ") || "none at all"}.`}`,
      );
    } else if (Number.isNaN(v)) wrong.add(`\`${name}\` needs a number like ${knob.value}, and is ${quoted([now])}.`);
    else if (v < valueOf(knob.low) || v > valueOf(knob.high))
      wrong.add(`\`${name}\` goes from ${knob.low} to ${knob.high}, and ${now} lies outside.`);
    else put(knob.line, [knob.before + now + knob.behind]);
    if (wrong.size > MANY) break;
  }
  for (const [before, after] of lines) {
    const [old, now] = [linesOf(before), linesOf(after)],
      there = old.length ? places(text, said, old) : [],
      its = there.length === 1 ? replaced(text, said, there[0], old, now) : null;
    if (its) for (const [line, what] of its) put(line, what);
    else if (!old.length)
      wrong.add(
        "It isn't said which lines are to be changed. To put in something new, say behind which line: this line on the left side, and on the right side the same line with the new ones below it.",
      );
    else if (!there.length) wrong.add(missing(text, said, old));
    else if (there.length > 1) {
      const some = there.slice(0, 5).map(([k]) => k + 1);
      wrong.add(
        `${quoted(old)} stands there ${there.length} times: in line ${some.join(", ")}${there.length > 5 ? " ..." : ""}. Take a line before or behind it along, on both sides, so that it is clear which one is meant.`,
      );
    } else wrong.add(`Indent ${quoted(old)} as in the laws, on both sides, so that it is clear where the new lines belong.`);
    if (wrong.size > MANY) break;
  }
  if (wrong.size) throw new Misfits([...wrong]);
  return text.flatMap((l, line) => instead.get(line) ?? [l]).join("\n");
}

// ---------- differences

/** The lines of a text that say something, each with how deep in the blocks it is: elsewhere the same line says something else. A knob says the same at any value. */
function spoken(laws: string) {
  const outer: number[] = [];
  return laws.split("\n").flatMap((l, at) => {
    if (!isCode(l)) return [];
    while (outer.length && outer.at(-1)! >= indent(l)) outer.pop();
    outer.push(indent(l));
    const knob = knobIn(l);
    return [{ at, knob, text: split(l)[0], says: `${outer.length} ${says(knob ? `${knob.before} ${knob.behind}` : l)}` }];
  });
}
/** What is different between two texts, for people to read: spaces and remarks don't count. */
export function differences(old: string, now: string): Differences {
  const [a, b] = [spoken(old), spoken(now)],
    both = alike(
      a.map((l) => l.says),
      b.map((l) => l.says),
    ),
    out: Differences = { knobs: [], lines: [] };
  let [i, j] = [0, 0];
  for (const [m, n] of [...both, [a.length, b.length]]) {
    if (m > i || n > j)
      out.lines.push({
        old: a.slice(i, m).map((l) => l.text),
        now: b.slice(j, n).map((l) => l.text),
        at: [m > i ? a[i].at : (a[i - 1]?.at ?? -1) + 1, n > j ? b[j].at : (b[j - 1]?.at ?? -1) + 1],
      });
    const [from, to] = [a[m]?.knob, b[n]?.knob];
    if (from && to && from.value !== to.value && valueOf(from.value) !== valueOf(to.value))
      out.knobs.push({ name: from.name, old: from.value, now: to.value });
    [i, j] = [m + 1, n + 1];
  }
  return out;
}
