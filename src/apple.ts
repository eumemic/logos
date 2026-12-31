// Apple's compiler for its graphics cards loses numbers in the lists that a pass has for itself. Here programs are changed so that this can't happen. run.ts does it for those cards only; all others get programs as they are written, and the same comes out of both.
//
// `var a: array<u32, 48>; a[3] = 77u; b = a[k];` gives 0 for k = 3 on an M4 with macOS 27.0, also in Metal's own language. The compiler behaves as if a place in a list that it knows were never the same as one that it doesn't know: what is put at the one isn't found at the other,
// or is fetched too early. (In loops that it writes out it knows all places.) So here it knows none: each is or-ed with p.none, which is always 0, but no compiler can know that (exact.ts needs it, too). It has to be all places of a list. If only some are hidden, more goes wrong than before.
//
// That only happens to lists that have no room in registers. They get it in the order in which they are declared, as long as all together have 64 numbers at most, and none that has more than 32. Hiding costs time, so lists that surely have room stay as they are, unless they are lists of whole
// numbers: with those it goes wrong most easily.

/** So many numbers a list may have, and so many it may have together with all before it, to have room in registers for sure: a quarter less than what has been measured. */
const ONE = 24,
  ALL = 48;
/** How many numbers there are in one place of a list. (Of flags several share one, but here each counts.) */
const WIDE: Record<string, number> = { vec2f: 2, vec3f: 4, vec4f: 4 };
/** Where a function begins. */
const FUNCTION = /\n(?=(?:@\w+(?:\([^)]*\))? )*fn )/;

/** The same program, for Apple's cards. */
export function forApple(program: string): string {
  return program.split(FUNCTION).map(inFunction).join("\n");
}
function inFunction(text: string): string {
  // (What a function gets from another one is a list of words, for what is in a soup besides them)
  const hidden = new Set(["(*words)"]);
  let sum = 0;
  for (const [, name, kind, many] of text.matchAll(/\bvar (\w+): array<(\w+), ?(\d+)u?>/g)) {
    const size = Number(many) * (WIDE[kind] ?? 1);
    sum += size;
    if (kind === "u32" || size > ONE || sum > ALL) hidden.add(name);
  }
  return hide(text, hidden);
}
/** Hides all places in these lists. */
function hide(text: string, lists: Set<string>): string {
  // (Without looking back in the pattern itself: Safari can do that only since 16.4, and a pattern that a browser can't read ends the whole page)
  const name = /(?:\w+|\(\*\w+\))(?=\[)/g;
  let out = "",
    from = 0;
  for (let m = name.exec(text); m; m = name.exec(text)) {
    if (!lists.has(m[0]) || text[m.index - 1] === ".") continue;
    const begin = m.index + m[0].length + 1;
    let end = begin;
    for (let deep = 1; deep; end++) deep += Number(text[end] === "[") - Number(text[end] === "]");
    out += `${text.slice(from, begin)}(${hide(text.slice(begin, end - 1), lists)}) | p.none`;
    from = name.lastIndex = end - 1;
  }
  return out + text.slice(from);
}
