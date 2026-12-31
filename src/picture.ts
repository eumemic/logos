// A picture of a state, drawn by a processor: for whoever has no graphics card, like a server that wants to show what a link leads to. run.ts draws the same on a card.
import { Allowance, AT_ONCE, Columns, rowsOf, turn } from "./columns.ts";
import type { Source } from "./columns.ts";
import type { Compiled } from "./compile.ts";
import { need } from "./graph.ts";
import type { Gene, Num } from "./graph.ts";
import { heirs } from "./heirs.ts";
import { hash } from "./math.ts";
import { check, hasBirths } from "./state.ts";
import type { State } from "./state.ts";

export interface PictureOptions {
  /** How many points it has. */
  width: number;
  height: number;
  /** The middle of the picture: how far from the left and from the top of the world, from 0 to 1. */
  x?: number;
  y?: number;
  /** 1: the world fills the shorter side of the picture, 2: half of it. */
  zoom?: number;
  /** The seed with which the world runs, for laws whose colours depend on chance. */
  seed?: number;
  /** For servers that draw what others send: so much work it may take, in steps of which a processor does a hundred millions in a second or so, and so many bytes of memory. If it would take more, this throws a TooMuch before it begins with that. Usually it takes what it needs. */
  effort?: number;
  memory?: number;
}
/** A picture of a state: red, green, blue and 255 for each point, row by row. */
export function picture(compiled: Compiled, state: State, options: PictureOptions): Uint8Array<ArrayBuffer> {
  const { width, height, x = 0.5, y = 0.5, zoom = 1, seed = state.seed ?? 0, effort, memory } = options,
    { form, view, about } = compiled,
    allowance = new Allowance(effort, memory);
  check(compiled, state, { effort });
  const span = Math.min(width, height) * zoom, // so many points the world has along each side
    genes = need(view.cells).flatMap((n) => (n.op === "gene" ? [n.data as Gene] : [])),
    known = hasBirths(state) ? heirs(genes, state, allowance) : null,
    inherited = new Map(known ? genes.map((g) => [g, known.get(g.name)!]) : []),
    rate = new Float32Array(Uint32Array.of(about.settings[2]).buffer)[0],
    source: Source = { form, state, seed, inherited, rate, allowance, usual: new Map() },
    out = new Uint8ClampedArray(4 * width * height); // (whatever is put into it is rounded, and never above 255)
  /** Where on the ground a point of the picture lies, in squares. */
  const across = Float64Array.from({ length: width }, (_, k) => (x + (k + 0.5 - width / 2) / span) * state.side),
    down = Float64Array.from({ length: height }, (_, k) => (y + (k + 0.5 - height / 2) / span) * state.side);
  if (view.places) ground(view.places, source, across, down, span, out);
  else for (let k = 0; k < out.length; k += 4) out.set([4, 5, 8, 255], k);
  if (view.cells.length) cells(view.cells, source, { x, y, span, width, height, radius: about.radius }, out);
  return new Uint8Array(out.buffer);
}
/** What chance is drawn from when somebody looks at a cell with this key, or at the square with this number. */
const luckIn = ({ state, seed }: Source) => {
  const now = hash(state.time ^ hash(seed));
  return (who: number) => hash(who ^ now);
};

/** What lies at places: a colour for each square, and between them something in between. If several squares share a point, only every second is looked at, or every fourth. */
function ground(
  places: Num[],
  source: Source,
  across: Float64Array,
  down: Float64Array,
  span: number,
  out: Uint8ClampedArray,
): void {
  const { side, time } = source.state,
    columns = new Columns(places, source),
    luck = luckIn(source),
    t = turn(),
    step = Math.max(1, 2 ** Math.ceil(Math.log2(side / span))),
    many = side / step,
    /** The two nearest of them in this direction, and how close the second one is. */
    nearest = (v: number): [number, number, number] => {
      const at = v / step - 0.5,
        k = Math.floor(at);
      return [k & (many - 1), (k + 1) & (many - 1), at - k];
    },
    // Only those are worked out that are in the picture
    beside = Array.from(across, nearest),
    seen = [...new Set(beside.flatMap(([l, r]) => [l, r]))],
    place = new Map(seen.map((i, k) => [i, 3 * k])),
    sides = beside.map(([l, r, a]) => [place.get(l)!, place.get(r)!, a]),
    rows = new Map<number, Uint8ClampedArray>();
  source.allowance.work(columns.many * seen.length * new Set(Array.from(down, nearest).flatMap(([j, k]) => [j, k])).size);
  t.time.fill(time);
  const rowOf = (j: number): Uint8ClampedArray => {
    const old = rows.get(j);
    if (old) return old;
    const row = new Uint8ClampedArray(3 * seen.length);
    for (let from = 0; from < seen.length; from += AT_ONCE) {
      t.many = Math.min(AT_ONCE, seen.length - from);
      for (let q = 0; q < t.many; q++) {
        const [i, k] = [seen[from + q] * step, j * step],
          square = k * side + i;
        [t.who[q], t.x[q], t.y[q], t.luck[q]] = [square, i + 0.5, k + 0.5, luck(square)];
      }
      columns.work(t);
      places.forEach((n, c) => {
        const its = columns.of(n);
        for (let q = 0; q < t.many; q++) row[3 * (from + q) + c] = 255 * its[q];
      });
    }
    rows.set(j, row);
    return row;
  };
  for (let py = 0, to = 0; py < down.length; py++) {
    const [j, k, b] = nearest(down[py]),
      [above, below] = [rowOf(j), rowOf(k)];
    for (let px = 0; px < across.length; px++, to += 4) {
      const [l, r, a] = sides[px];
      for (let c = 0; c < 3; c++) {
        const u = above[l + c] * (1 - a) + above[r + c] * a,
          v = below[l + c] * (1 - a) + below[r + c] * a;
        out[to + c] = u * (1 - b) + v * b;
      }
      out[to + 3] = 255;
    }
  }
}

/** So many points all discs together may cover, some of them many times: more would take too long. If there is little time, half of it is for them. */
const COVERED = 60_000_000;
/** Every cell is a disc. */
function cells(
  colours: Num[],
  source: Source,
  { x, y, span, width, height, radius }: Record<"x" | "y" | "span" | "width" | "height" | "radius", number>,
  out: Uint8ClampedArray,
): void {
  const { form, state } = source,
    { side, time } = state,
    [{ all: at }, { all: keys }] = ["cell.place", "cell.key"].map((name) =>
      rowsOf(
        form.find((f) => f.name === name)!,
        source,
      ),
    ),
    luck = luckIn(source),
    r = Math.max((radius / side) * span, 0.9), // never so small that nobody sees it
    soft = Math.min(0.9, 1.5 / r),
    columns = new Columns(colours, source),
    t = turn(),
    // Where they are in the picture. The world goes on behind its edges, and each cell is only seen where it is closest to the middle
    [us, vs] = [new Float32Array(AT_ONCE), new Float32Array(AT_ONCE)];
  t.time.fill(time);
  const draw = () => {
    columns.work(t);
    const rgb = colours.map((n) => columns.of(n));
    for (let q = 0; q < t.many; q++) {
      const [red, green, blue] = rgb.map((c) => Math.round(255 * Math.min(Math.max(c[q], 0), 1))),
        [u, v] = [us[q], vs[q]],
        [left, right] = [Math.max(Math.ceil(u - r - 0.5), 0), Math.min(Math.ceil(u + r - 0.5), width)],
        [top, bottom] = [Math.max(Math.ceil(v - r - 0.5), 0), Math.min(Math.ceil(v + r - 0.5), height)];
      for (let py = top; py < bottom; py++)
        for (let px = left; px < right; px++) {
          const [dx, dy] = [(px + 0.5 - u) / r, (py + 0.5 - v) / r],
            far = dx * dx + dy * dy;
          if (far >= 1) continue;
          const edge = Math.max((Math.sqrt(far) - 1 + soft) / soft, 0),
            a = 1 - edge * edge * (3 - 2 * edge),
            light = 1.2 * (1 - 0.45 * far) * a,
            to = 4 * (py * width + px);
          out[to] = Math.min(red * light, 255) + out[to] * (1 - a);
          out[to + 1] = Math.min(green * light, 255) + out[to + 1] * (1 - a);
          out[to + 2] = Math.min(blue * light, 255) + out[to + 2] * (1 - a);
        }
    }
    t.many = 0;
  };
  const place = (k: number): [u: number, v: number] => {
      const [dx, dy] = [at[2 * k] / side - x, at[2 * k + 1] / side - y];
      return [width / 2 + (dx - Math.round(dx)) * span, height / 2 + (dy - Math.round(dy)) * span];
    },
    isSeen = ([u, v]: [number, number]) => !(u < -r || v < -r || u > width + r || v > height + r);
  // If they would cover too much, only the last ones are drawn: those lie on top of the others
  const { allowance } = source,
    most = Math.floor(Math.min(COVERED, allowance.effort / 2) / (Math.PI * r * r));
  let left = most,
    from = keys.length;
  while (from > 0 && left > 0) if (isSeen(place(--from))) left--;
  allowance.work(columns.many * (most - left));
  for (let k = from; k < keys.length; k++) {
    const [cx, cy] = [at[2 * k], at[2 * k + 1]],
      [u, v] = place(k);
    if (!isSeen([u, v])) continue;
    const q = t.many++;
    [t.who[q], t.x[q], t.y[q], t.luck[q], us[q], vs[q]] = [k, cx, cy, luck(keys[k]), u, v];
    if (t.many === AT_ONCE) draw();
  }
  draw();
}
