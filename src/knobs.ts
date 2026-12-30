// Knobs are numbers that laws leave open. Laws say between which numbers one can stand, and what it does; where it stands belongs to a state.
import { nearest } from "./parse.ts";

/** Where knobs stand, by their names. */
export type Knobs = Record<string, number>;
/** Between which numbers a knob can stand. */
export interface Range {
  low: number;
  high: number;
  /** What its remark says about it, or nothing. */
  about: string;
  /** Whether the laws write it as a share: from 4% to 20%. */
  share: boolean;
}

/** What somebody has said as a number: 0.02, "0.02" or "2%". NaN if it is none. */
export const asNumber = (v: unknown): number => {
  const text = String(v).trim(),
    [, digits, percent] = (text.length < 60 && /^([-+.\de]+)\s*(%?)$/i.exec(text)) || [];
  return digits === undefined ? NaN : Number(digits) / (percent ? 100 : 1);
};
/** The other way round, as laws write it. */
export const written = (v: number, { share }: Pick<Range, "share">): string =>
  share ? `${+(100 * v).toPrecision(12)}%` : String(+v.toPrecision(12));

/** Where a knob stands as long as nobody has said it: in the middle; at a whole number if it goes from one to another, because it may say how many of something there are. */
export function middle(low: number, high: number): number {
  const half = (low + high) / 2,
    whole = Math.floor(half);
  return Number.isInteger(low) && Number.isInteger(high) && (whole !== 0 || low < 0) ? whole : half;
}

/** So much that is wrong is told at once. */
const MANY = 40;
/** What is wrong with where knobs are said to stand: each has to stand somewhere within its range, and there are no others. */
export function wrongKnobs(ranges: Record<string, Range>, said: Record<string, unknown>): string[] {
  const wrong: string[] = [],
    all = Object.keys(ranges);
  for (const [name, range] of Object.entries(ranges)) {
    const { low, high, about } = range,
      goes = `t goes from ${written(low, range)} to ${written(high, range)}`,
      v = Object.hasOwn(said, name) ? asNumber(said[name]) : null;
    if (v === null) wrong.push(`Where does the knob \`${name}\` stand? I${goes}${about ? `: ${about}` : "."}`);
    else if (!Number.isFinite(v)) wrong.push(`The knob \`${name}\` should stand at a number, and i${goes}.`);
    else if (!(low <= v && v <= high)) wrong.push(`The knob \`${name}\` stands at ${written(v, range)}, and i${goes}.`);
    if (wrong.length > MANY) return wrong;
  }
  const others = Object.keys(said);
  if (!all.length && others.length)
    return [
      `These laws have no knobs, so \`${others[0].slice(0, 60)}\`${others.length > 1 ? ` and ${(others.length - 1).toLocaleString("en")} more` : ""} can't stand anywhere.`,
    ];
  for (const name of others) {
    if (Object.hasOwn(ranges, name)) continue;
    const near = wrong.length < 10 && nearest(name, all);
    wrong.push(
      `The laws have no knob \`${name.slice(0, 60)}\`${near ? `. Did you mean \`${near}\`?` : `, only ${all.slice(0, MANY).join(", ")}${all.length > MANY ? " ..." : ""}.`}`,
    );
    if (wrong.length > MANY) break;
  }
  return wrong;
}
/** What is wrong with them if laws have been compiled already: then they also have to stand where they stood there. `from`: where they come from. */
export function otherKnobs(
  { knobs, ranges }: { knobs: Knobs; ranges: Record<string, Range> },
  said: Record<string, unknown>,
  from: "state" | "recipe",
): string[] {
  const wrong = wrongKnobs(ranges, said),
    odd = Object.keys(ranges).filter((name) => asNumber(said[name]) !== knobs[name]);
  if (wrong.length || !odd.length) return wrong;
  const stood = odd.slice(0, 5).map((name) => `\`${name}\` at ${written(knobs[name], ranges[name])}`),
    [here, them] =
      odd.length > 1
        ? ["they stand elsewhere", "them"]
        : [`it stands at ${written(asNumber(said[odd[0]]), ranges[odd[0]])}`, "it"];
  return [
    `The laws were compiled with ${stood.join(", ")}${odd.length > 5 ? " ..." : ""}, and in this ${from} ${here}. compile(laws, ${from}) takes ${them} from there.`,
  ];
}

/** The same in an order that says nothing: that of their names. */
export const inOrder = (knobs: Knobs): Knobs => Object.fromEntries(Object.entries(knobs).sort(([a], [b]) => (a < b ? -1 : 1)));
