// Tries a world out: lets it live for a while, without a browser, and says what becomes of it and whether anything is wrong. For whoever writes laws and can't sit and watch.
import { compile } from "./compile.ts";
import type { Compiled } from "./compile.ts";
import { openHere } from "./here.ts";
import { sheet } from "./png.ts";
import { misfits } from "./state.ts";
import type { State } from "./state.ts";

/** What there is of something on the average: on a square, or in a cell. `spread`: how much cells differ in it. */
export interface Mean {
  name: string;
  mean: number;
  spread: number | null;
}
export interface Trial {
  passed: boolean;
  problems: string[];
  /** The world at a few moments. */
  life: { step: number; cells: number; numbers: Mean[] }[];
  /** The fewest and the most cells after the first twentieth of the steps, and when that was. */
  fewest: [cells: number, step: number];
  most: [cells: number, step: number];
  /** How many cells still live at the end if nothing comes from outside. */
  dark: number | null;
  /** Steps a second. */
  speed: number;
}
export interface TryOptions {
  laws: string;
  state: State;
  /** The moments at which it is looked at, in steps from the first state. */
  at: number[];
  seed?: number | null;
  /** Also let it live without anything that comes from outside. If cells still live then, they make something out of nothing. */
  dark?: boolean;
  /** Hears what happens. */
  say?: (line: string) => void;
  /** Gets the pictures as one PNG file: the world at all moments, and four times a close look at where most cells are in the end, 20 steps apart. */
  picture?: (file: Uint8Array) => void;
}

/** What there is of everything on the average. Of words: how many different ones there are. */
export function averages({ form }: Compiled, { lists, cells, side }: State): Mean[] {
  const out: Mean[] = [];
  for (const f of form) {
    const own = f.name.slice(f.name.indexOf(".") + 1),
      { data } = lists[f.name],
      places = f.name.startsWith("place."),
      many = places ? side ** 2 : cells;
    if (["place", "speed", "key", "kin"].includes(own) || /^net\d*\./.test(own) || !many) continue;
    if ("soup" in f.lies) {
      if (f.lies.of === "amounts")
        out.push({ name: own, mean: Array.from(data).reduce((a, b) => a + b, 0) / 65536 / many, spread: null });
      continue;
    }
    const row = data.length / many,
      /** The mean and the spread of the numbers at these places of a row. */
      of = (at: number[]): Omit<Mean, "name"> => {
        let mean = 0,
          spread = 0;
        for (const k of at) {
          let [sum, square] = [0, 0];
          for (let i = k; i < data.length; i += row) {
            sum += data[i];
            square += data[i] ** 2;
          }
          mean += sum / many;
          spread += Math.sqrt(Math.max(square / many - (sum / many) ** 2, 0));
        }
        return { mean: mean / (places ? 1 : at.length), spread: places ? null : spread / at.length };
      };
    if ("tie" in f.lies)
      out.push({ name: `${own} (somebody)`, mean: Array.from(data).filter(Boolean).length / many, spread: null });
    else if (f.kind === "U16") out.push({ name: `${own} (different ones)`, mean: new Set(data).size, spread: null });
    else if (row === 1) out.push({ name: own, ...of([0]) });
    else if (row <= 6) for (let k = 0; k < row; k++) out.push({ name: `${own}[${f.names?.[k] ?? k}]`, ...of([k]) });
    else out.push({ name: `${own} (${places ? "all" : "mean of"} ${row})`, ...of([...Array(row).keys()]) });
  }
  return out;
}
const short = (v: number | null | undefined): string =>
  v == null ? "–" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en") : String(+v.toPrecision(2));

/** What there is on the average at all moments, one line for each thing. */
function table(life: Trial["life"], cells: boolean): string[] {
  const names = [...new Set(life.flatMap((l) => l.numbers.map((m) => m.name)))],
    long = Math.max(20, ...names.map((n) => n.length + 2)),
    at = (l: Trial["life"][number] | undefined, name: string) => l?.numbers.find((m) => m.name === name),
    line = (name: string, all: string[]) => [name.padEnd(long), ...all.map((v) => v.padStart(8))].join(" ");
  return [
    line("step", [...life.map((l) => String(l.step)), "spread"]),
    ...(cells ? [line("cells", [...life.map((l) => short(l.cells)), ""])] : []),
    ...names.map((name) =>
      line(`  ${name}`, [
        ...life.map((l) => short(at(l, name)?.mean)),
        short(
          at(
            life.findLast((l) => at(l, name)),
            name,
          )?.spread,
        ),
      ]),
    ),
  ];
}
/** The middle of the part of the world, a fifth of its width, in which most cells are; as a view wants to have it: from 0 to 1. */
function crowd({ lists, side }: State): { x: number; y: number } {
  const data = lists["cell.place"]?.data ?? [],
    many = new Uint32Array(25),
    sums = new Float64Array(50);
  for (let i = 0; i < data.length; i += 2) {
    const [x, y] = [data[i] / side, data[i + 1] / side],
      k = 5 * Math.floor(5 * y) + Math.floor(5 * x);
    many[k]++;
    sums[2 * k] += x;
    sums[2 * k + 1] += y;
  }
  const k = many.indexOf(Math.max(...many)); // where they are on the average there
  return many[k] ? { x: sums[2 * k] / many[k], y: sums[2 * k + 1] / many[k] } : { x: 0.5, y: 0.5 };
}
/** Have there been as few cells as in the end before, after the first boom, and did they become ten times as many again? Then it is only a bad time. */
function cameBack(counted: [number, number][], last: number): boolean {
  const most = Math.max(...counted.map(([n]) => n)),
    later = counted.slice(counted.findIndex(([n]) => n >= 0.5 * most));
  return later.some(([n], k) => n <= 2 * last && later.slice(k).some(([m]) => m > 10 * n));
}

export async function tryOut({ laws, state, at, seed, dark = true, say = () => {}, picture }: TryOptions): Promise<Trial> {
  const compiled = compile(laws, state),
    { about } = compiled,
    problems: string[] = [],
    life: Trial["life"] = [],
    counted: [cells: number, step: number][] = [],
    pictures: Uint8Array[] = [],
    SIZE = 384, // points of a picture
    CLOSE = 5, // how much larger the last four show the world
    steps = at.at(-1)!,
    world = await openHere({ compiled, state, seed, pictures: !!picture }),
    from = world.time,
    begun = performance.now();
  const step = () => world.time - from,
    ok = () => !world.errors.length,
    alive = compiled.form.some((f) => f.name === "cell.place"); // (a world can do without cells)
  let near = { x: 0.5, y: 0.5 };
  try {
    for (const moment of at) {
      // Between the moments cells are counted, too: a world may nearly die out and come back without one seeing it in the pictures
      while (step() < moment && ok()) {
        await world.go(Math.min(Math.ceil(steps / 200), moment - step()));
        if (alive) counted.push([await world.count(), step()]);
      }
      const now = await world.state({ genes: true }),
        lost = misfits(compiled, now);
      if (lost.length) problems.push(`after ${step()} steps this is no state any more: ${lost.join(" ")}`);
      life.push({ step: step(), cells: now.cells, numbers: averages(compiled, now) });
      near = crowd(now);
      if (picture) pictures.push(await world.picture(SIZE));
      if (!ok() || lost.length) break;
    }
  } catch (e) {
    problems.push((e as Error).message);
  }
  const speed = Math.round((1000 * step()) / (performance.now() - begun));
  if (picture && pictures.length) {
    for (let k = 0; k < 4 && ok(); k++) {
      if (k) await world.go(20);
      pictures.push(await world.picture(SIZE, SIZE, { ...near, zoom: CLOSE }));
    }
    picture(sheet(pictures, SIZE));
  }
  if (!ok()) problems.push(`the graphics card reports an error: ${world.errors[0]}`);
  world.close();
  table(life, alive).forEach(say);

  const cells = life.map((l) => l.cells),
    last = cells.at(-1) ?? 0,
    peak = Math.max(0, ...cells),
    after = Math.floor(steps / 20), // before that everything is in motion
    later = counted.filter(([, t]) => t > after),
    fewest = later.reduce((a, b) => (b[0] < a[0] ? b : a), later[0] ?? [0, 0]),
    most = later.reduce((a, b) => (b[0] > a[0] ? b : a), later[0] ?? [0, 0]),
    many = (n: number) => n.toLocaleString("en"),
    full = counted.filter(([n]) => n > 0.97 * about.room).length / Math.max(counted.length, 1);
  if (last)
    say(
      `after step ${after} there were ${many(fewest[0])} cells at least (step ${fewest[1]}) and ${many(most[0])} at most (step ${most[1]})`,
    );
  say(`${many(speed)} steps a second`);
  if (!alive) return { passed: !problems.length, problems, life, fewest: [0, 0], most: [0, 0], dark: null, speed };
  if (!last)
    problems.push(`nobody lives after ${steps} steps, the last died before step ${counted.find(([n]) => !n)?.[1] ?? steps}`);
  else if (last < 50) problems.push(`only ${last} cells live in the end, too few for evolution`);
  else if (last < 0.05 * peak && cameBack(counted, last)) say("few live just now, but as few as that have come back before");
  else if (last < 0.05 * peak) problems.push(`it is dying out: ${many(last)} cells are left of ${many(peak)}`);
  if (life.length >= 4 && cells.slice(-4).every((n) => n > 0.97 * about.room))
    problems.push(
      `it stands at the limit of its room (${many(last)} of ${many(about.room)} cells): nothing in the world itself limits life`,
    );
  else if (full > 0.02)
    say(
      `its room was full for ${Math.round(100 * full)}% of the time: then nobody can be born, whatever the laws say. Say a larger \`room\`, or let cells need more`,
    );

  // Without what comes from outside everybody has to die, sooner or later (unless nobody is ever born or dies here)
  let left: number | null = null;
  if (dark && last && !problems.length && counted.some(([n]) => n !== state.cells)) {
    const without = await openHere({
      compiled: compile(laws, { side: state.side, knobs: state.knobs, dark: true }),
      state,
      seed,
    });
    for (left = 1; left && without.time - from < steps;) {
      await without.go(Math.min(500, steps - (without.time - from)));
      left = await without.count();
    }
    say(
      left
        ? `without what comes from outside ${many(left)} cells still live after ${steps} steps`
        : `without what comes from outside all are dead after ${without.time - from} steps`,
    );
    without.close();
    if (left > 0.05 * last)
      problems.push(
        `without what comes from outside ${many(left)} cells still live after ${steps} steps, and ${many(last)} with it: they live on something that they make out of nothing, or on a very large stock`,
      );
  }
  return { passed: !problems.length, problems, life, fewest, most, dark: left, speed };
}
