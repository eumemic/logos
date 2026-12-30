// What cells have inherited, if a state holds births instead (births.ts): some of their genes, worked out again on a processor, birth after birth. A card does the same with all of them (`copy` in texts.ts, `Copying` in wgsl.ts), to the last bit. Here a number may differ in its last digit, which is good enough for looking at cells.
import { Allowance, AT_ONCE, chance, Columns, turn, worthOf } from "./columns.ts";
import type { Rows, Source, Turn } from "./columns.ts";
import { ENTRY, plan } from "./births.ts";
import { finished, Gene, need, Net, paid, Water } from "./graph.ts";
import type { Num } from "./graph.ts";
import { hash } from "./math.ts";
import { read } from "./laws.ts";
import type { Read } from "./laws.ts";
import { birthsOf, half, Misfits } from "./state.ts";
import type { State } from "./state.ts";
import type { WorldRule } from "./wgsl.ts";

/** A number as it is kept as a gene: with 16 bits. */
const kept = (v: number): number => (Math.abs(v) < 2 ** -14 ? 0 : half(v));
/** What says how a gene of a daughter comes about, besides her mother's: what the laws set it to, or by how much it changes when it is copied. */
const decides = ({ splits, size }: WorldRule, gene: Gene): Num | null =>
  splits.child.get(gene.name) ?? (gene.kind === "number" && gene.size === null ? size : null);
const genesIn = (ends: Num[]): Gene[] => need(ends).flatMap((n) => (n.op === "gene" ? [n.data as Gene] : []));

/** These genes of all cells that live in a state with births. (Whoever hasn't checked the state gets Misfits if its births lead nowhere) */
export function heirs(wanted: Gene[], state: State, allowance = new Allowance()): Map<string, Rows> {
  const births = birthsOf(state),
    { first, mother, who, past } = births;
  allowance.take(64 * mother.length); // (what `plan` writes down of each birth)
  const // Places are used again as soon as nobody needs the genes there any more, as on a card. So this takes room for the living, however many have lived before
    room = who.length + Math.min(SPARE, mother.length + 1),
    { rounds, places } = plan(births, room),
    known = new Map<string, Read>(),
    // The laws under which births have happened; most often they are the same for all
    under = past.map(({ laws, side, knobs = {} }) => {
      const key = JSON.stringify([laws, side, knobs]),
        old = known.get(key);
      if (old) return old;
      try {
        const its = read(laws, { side, knobs, effort: allowance.effort });
        allowance.work(paid());
        known.set(key, its);
        return its;
      } catch (e) {
        if (paid() > allowance.effort) allowance.work(paid()); // then it isn't these laws that are wrong, but there is no time left for them
        throw e;
      } finally {
        finished();
      }
    }),
    names = new Set(wanted.map((g) => g.name)),
    taken = rounds.reduce((sum, r) => sum + r.births.length / ENTRY, 0),
    told = past.reduce((sum, p) => sum + p.births, 0);
  if (taken !== mother.length || told !== mother.length)
    throw new Misfits([
      `There are ${mother.length} births, \`past\` speaks of ${told}, and ${taken} have a mother who was there.`,
    ]);
  // Whatever decides about these genes is needed, too
  for (let before = 0; before < names.size;) {
    before = names.size;
    for (const { world } of known.values())
      for (const part of world.parts) {
        const by = part instanceof Gene && names.has(part.name) ? decides(world, part) : null;
        if (by) for (const g of genesIn([by])) names.add(g.name);
      }
  }
  // Those of the first cells stand there, and lie at the first places
  const genes = new Map<string, Rows & { all: Uint16Array }>();
  for (const name of names) {
    const { kind, data, bits } = state.lists[`first.${name}`],
      row = data.length / (first.length || 1);
    allowance.take(2 * room * row);
    allowance.work(6 * mother.length * row);
    const all = new Uint16Array(room * row);
    if (bits) all.set(bits);
    else for (let k = 0; k < data.length; k++) all[k] = kind === "U16" ? data[k] : kept(data[k]);
    genes.set(name, { all, row, worth: kind === "U16" ? null : worthOf(), at: places });
  }
  const bear = under.map((its, p) => birth(its, state, genes, allowance, past[p].births)),
    t = turn(),
    daughters = new Uint32Array(AT_ONCE);
  for (const { past: p, births: some } of rounds) {
    const now = hash(past[p].seed ^ 77);
    for (let from = 0; from < some.length; from += ENTRY * AT_ONCE) {
      const part = some.subarray(from, from + ENTRY * AT_ONCE);
      t.many = part.length / ENTRY;
      for (let q = 0; q < t.many; q++) {
        const [place, hers, key, step] = part.subarray(ENTRY * q, ENTRY * (q + 1));
        [t.who[q], daughters[q], t.time[q], t.luck[q]] = [place, hers - 1, step, hash(key ^ hash(step ^ now))];
      }
      bear[p](t, daughters);
    }
  }
  return genes;
}
/** So many more places than living cells: that many births are worked out at once, at most. */
const SPARE = 4096;

/** How daughters get these genes under these laws. Their mothers are those whose turn it is; `daughters`: the places where they come to lie. */
function birth(
  { world, form }: Read,
  state: State,
  genes: Map<string, Rows & { all: Uint16Array }>,
  allowance: Allowance,
  many: number,
): (t: Turn, daughters: Uint32Array) => void {
  const all = world.parts.filter((p): p is Gene | Net => p instanceof Gene || p instanceof Net),
    ours = all.filter((g): g is Gene => g instanceof Gene && genes.has(g.name)),
    // Each gene that is copied has chance of its own, by its place among all of them: nets, then rows, then single ones
    copied = [
      ...all.filter((g) => g instanceof Net),
      ...all.filter((g) => g instanceof Gene && g.n > 1),
      ...all.filter((g) => g instanceof Gene && g.n === 1),
    ].filter((g) => !world.splits.child.has(g.name)),
    ends = ours.flatMap((g) => decides(world, g) ?? []),
    // (here a cell is called by its place)
    inherited = new Map(ours.map((g): [Gene, Rows] => [g, { ...genes.get(g.name)!, at: undefined }])),
    source: Source = { form, rate: world.rate, state, seed: 0, inherited, allowance, usual: new Map() },
    columns = new Columns(ends, source),
    // Now and then two substances trade places in all genes that have a number for each
    among = Math.max(...world.waters.map((w) => (w instanceof Water && !w.turns ? w.n : 1))),
    swap = copied.some((g) => g instanceof Net || g.of || g.rowsOf) ? world.swap : 0,
    ways = ours.map((g) => {
      const { all: its, row } = genes.get(g.name)!,
        by = decides(world, g),
        k = copied.indexOf(g);
      return k < 0
        ? { g, its, row, set: by!, k, moved: null, by }
        : { g, its, row, set: null, k, moved: swap ? trading(g, among, world) : null, by };
    });
  allowance.work(columns.many * many);
  return (t, daughters) => {
    columns.work(t);
    for (const { g, its, row, set, k, moved, by } of ways) {
      const values = by && columns.of(by),
        bits = g.kind === "bits",
        rate = g.rate ?? (g.kind === "count" ? 4 * world.rate : world.rate),
        worth = worthOf();
      for (let q = 0; q < t.many; q++) {
        const luck = t.luck[q],
          mothers = t.who[q] * row,
          hers = daughters[q] * row;
        if (set) {
          for (let e = 0; e < row; e++) {
            const v = values![(set.shape > 1 ? e * AT_ONCE : 0) + q];
            its[hers + e] = bits ? v : kept(v);
          }
          continue;
        }
        const trades = moved && chance(luck, 690) < swap,
          a = trades ? Math.floor(chance(luck, 691) * among) % among : 0,
          b = trades ? (a + 1 + Math.floor(chance(luck, 692) * Math.max(among - 1, 1))) % among : 0;
        for (let e = 0; e < row; e++) {
          const old = its[mothers + (trades ? moved(e, a, b) : e)],
            roll = (j: number) => chance(luck, 700 + 5 * k + j + 1024 * e);
          let now = old;
          if (g.kind === "angle") {
            if (g.rate === null ? world.rate > 0 : roll(0) < rate) {
              const v = worth[old] + (roll(1) - 0.5) * 0.02 + (roll(2) < (g.jump ?? 0.002) ? roll(3) : 0),
                part = v - Math.floor(v);
              now = kept(part >= 1 - 2 ** -12 ? 0 : part);
            }
          } else if (roll(0) < rate) {
            if (bits) now = old ^ (1 << Math.floor(16 * roll(1)));
            else {
              const more = g.kind === "count" ? (roll(1) < 0.5 ? 1 : -1) : (roll(1) + roll(2) - 1) * (g.size ?? values![q]);
              now = kept(Math.min(Math.max(worth[old] + more, g.low), g.high));
            }
          }
          its[hers + e] = now;
        }
      }
    }
  };
}
/** From where the number e of a gene comes if the substances a and b trade places; or null, if it has nothing to do with them. */
function trading(g: Gene, among: number, { lives }: WorldRule): ((e: number, a: number, b: number) => number) | null {
  const other = (e: number, a: number, b: number) => (e === a ? b : e === b ? a : e),
    rows = g.rowsOf && g.n / g.row === among,
    columns = g.of && g.row === among;
  if (rows || columns)
    return (e, a, b) => {
      const [r, c] = [Math.floor(e / g.row), e % g.row];
      return (rows ? other(r, a, b) : r) * g.row + (columns ? other(c, a, b) : c);
    };
  // Which senses reach a net: those of a substance go along with it
  const net = lives.rule.nets.find((n) => (n.data[0] as Net).held === g);
  if (!net) return null;
  const rowsIn = net.args.slice(1),
    senses = (net.data[1] as [number, boolean][])
      .map(([at, paired]) => ({ at, step: paired ? 2 : 1, many: rowsIn.splice(0, paired ? 2 : 1)[0].shape }))
      .filter((s) => s.many === among);
  return (e, a, b) => {
    const its = senses.find(({ at, step }) => e >= at && e < at + among * step);
    if (!its) return e;
    const k = Math.floor((e - its.at) / its.step);
    return e + (other(k, a, b) - k) * its.step;
  };
}
