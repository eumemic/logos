// Who comes from whom. What a cell inherits follows from its mother's genes, the step and the seed. So a state doesn't have to hold the genes of all cells: those of the first ones are enough, together with all births that lead to living cells. A card
// works out the others again (`copy` in texts.ts), birth after birth, to the last bit.
// Cells are counted: first those that were there at the beginning, then the others in the order in which they were born.
import { inOrder } from "./knobs.ts";
import type { Knobs } from "./knobs.ts";
import { hash } from "./math.ts";

/** Under what births have happened. A state can have several of these, one after the other, if somebody has changed the laws on the way. */
export interface Past {
  /** The version of Logos: it says how genes are copied. */
  logos: number;
  /** Those that come from here are bare: without remarks and authors, which have no say in this. */
  laws: string;
  /** Where the knobs stood; nothing if there are none. */
  knobs?: Knobs;
  /** How many squares that world had along each side: laws can speak of that, too. */
  side: number;
  seed: number;
  /** How many of the births have happened under this. */
  births: number;
}
/** All that says who living cells come from. */
export interface Births {
  /** The keys of the first cells. Their numbers are 0, 1, 2 ... */
  first: ArrayLike<number>;
  /** For each birth: the number of the mother, and in which step it was. The daughters' numbers go on after those of the first cells. */
  mother: ArrayLike<number>;
  step: ArrayLike<number>;
  /** The number of each living cell. */
  who: ArrayLike<number>;
  past: Past[];
}

/** So many of these a state can have. Each of them has to be compiled by whoever opens it. */
export const PASTS = 32;
/** What a card notes about each birth: the place of the mother, that of the daughter plus one (0 if there was no room), the mother's key, and the step. */
export const ENTRY = 4;
/** What the key of a daughter follows from, besides her mother's. */
const luckOf = (step: number, seed: number) => hash(step ^ hash(seed ^ 77)),
  keyFrom = (mother: number, luck: number) => Math.max(hash(hash(mother ^ luck) ^ 0x6b6579), 1);
/** The keys of all cells, by their numbers. */
export function keysOf({ first, mother, step, past }: Births): Uint32Array {
  const all = new Uint32Array(first.length + mother.length);
  all.set(first);
  let k = 0;
  for (const { seed, births } of past)
    for (let end = k + births, last = -1, luck = 0; k < end; k++) {
      if (step[k] !== last) luck = luckOf((last = step[k]), seed);
      all[first.length + k] = keyFrom(all[mother[k]], luck);
    }
  return all;
}

/** So many generations of births a state can hold: each can only be worked out after the one before, and that takes a while. After that, states hold genes again. */
export const GENERATIONS = 50_000;
/** How many generations there are, from the first cells to the last ones; one more than GENERATIONS if there are more. */
export function generationsIn({ first, mother }: Pick<Births, "first" | "mother">): number {
  const F = first.length,
    since = new Uint16Array(F + mother.length);
  let most = 0;
  for (let b = 0; b < mother.length && most <= GENERATIONS; b++) most = Math.max(most, (since[F + b] = since[mother[b]] + 1));
  return most;
}
/** Births that can be worked out at once: under which past, and what the card has to know of each (see ENTRY). */
export interface Round {
  past: number;
  births: Uint32Array<ArrayBuffer>;
}
const AT_ONCE = 4096;
/** In which order births can be worked out again, and where everybody lies then: the first cells at the places 0, 1, 2 ..., the living ones at `places`.
 *  A place is used again as soon as nobody needs the genes there any more. So there have to be only a few more places than there are living cells, however many have lived before: whoever is still needed stands for at least one living cell that
 *  isn't worked out yet, and for each of these there is only one. */
export function plan(births: Births, room: number): { rounds: Round[]; places: Uint32Array } {
  const { first, mother, who, step, past } = births,
    F = first.length,
    all = F + mother.length,
    keys = keysOf(births),
    under = new Uint16Array(mother.length),
    // For each number: how many daughters aren't worked out yet, and one more if the cell lives
    wanted = new Uint32Array(all),
    place = new Uint32Array(all),
    // The daughters of number n are listed from begins[n] to begins[n + 1]
    begins = new Uint32Array(all + 1),
    daughters = new Uint32Array(mother.length),
    free: number[] = [],
    ready: number[] = [],
    rounds: Round[] = [];
  if (F > room) throw new Error(`There are ${F} first cells, and only ${room} places.`);
  let k = 0;
  past.forEach(({ births }, p) => under.fill(p, k, (k += births)));
  for (let b = 0; b < mother.length; b++) begins[mother[b] + 1]++;
  for (let n = 0; n < all; n++) {
    wanted[n] = begins[n + 1];
    begins[n + 1] += begins[n];
  }
  const next = begins.slice();
  for (let b = 0; b < mother.length; b++) daughters[next[mother[b]]++] = b;
  for (let i = 0; i < who.length; i++) wanted[who[i]]++;
  const known = (n: number) => {
    for (let d = begins[n]; d < begins[n + 1]; d++) ready.push(daughters[d]);
  };
  for (let p = room - 1; p >= F; p--) free.push(p); // the lowest are used first
  for (let f = 0; f < F; f++) {
    place[f] = f;
    if (wanted[f]) known(f);
    else free.push(f);
  }
  for (let at = 0; at < ready.length;) {
    const now = ready.slice(at, at + Math.min(AT_ONCE, free.length));
    if (!now.length) throw new Error(`These ${who.length} cells can't be worked out again in ${room} places.`);
    at += now.length;
    now.sort((a, b) => under[a] - under[b] || a - b);
    for (let from = 0, to; from < now.length; from = to) {
      const p = under[now[from]];
      for (to = from; to < now.length && under[now[to]] === p;) to++;
      const some = new Uint32Array(ENTRY * (to - from));
      for (let j = from; j < to; j++) {
        const b = now[j],
          m = mother[b];
        place[F + b] = free.pop()!;
        some.set([place[m], place[F + b] + 1, keys[m], step[b]], ENTRY * (j - from));
      }
      rounds.push({ past: p, births: some });
    }
    for (const b of now) {
      const m = mother[b];
      if (--wanted[m] === 0) free.push(place[m]);
      known(F + b);
    }
  }
  return { rounds, places: Uint32Array.from(who, (n) => place[n]) };
}

/** Keeps track of births while a world runs. */
export class Family {
  /** How many cells there were at the beginning. */
  private first: Uint32Array;
  /** The births, `born` of them; behind these there can be room for more. */
  private mother: Int32Array;
  private step: Uint32Array;
  private born: number;
  private past: Past[];
  /** Who lives at each place, or has lived there last; -1: nobody yet. */
  private at: Int32Array;
  /** From so many births on those are forgotten that lead to nobody. */
  private many = 200_000;
  /** Has a birth been missed, or have laws been changed too often? Then only the genes themselves can say what cells inherit. */
  lost = false;
  /** After so many steps the card has to be asked again which births there were, before it has no room for more of them. */
  often = 16;
  /** `before`: what is known already about the cells that are there at the beginning. `places`: where they lie. `room`: how many places there are. */
  constructor(before: Births, places: ArrayLike<number>, now: Omit<Past, "births">, room: number) {
    this.first = Uint32Array.from(before.first);
    this.mother = Int32Array.from(before.mother);
    this.step = Uint32Array.from(before.step);
    this.born = before.mother.length;
    this.past = before.past.map((p) => ({ ...p }));
    this.at = new Int32Array(room).fill(-1);
    for (let i = 0; i < places.length; i++) this.at[places[i]] = before.who[i];
    const last = this.past.at(-1);
    if (!last || !isSame(last, now)) this.past.push({ ...now, births: 0 });
    if (this.past.length > PASTS) this.lost = true;
  }
  /** A new one that is to `become` this one, as soon as everything is known here that has happened so far. Until then it knows nobody, only how often the card has to be asked. */
  heir(): Family {
    const nobody: Births = { first: [], mother: [], step: [], who: [], past: [] },
      heir = new Family(nobody, [], { logos: 0, laws: "", side: 0, seed: 0 }, 0);
    [heir.lost, heir.often] = [this.lost, this.often];
    return heir;
  }
  /** Forgets everything and takes over what another one knows at this moment. Whatever becomes of one of them later, the other has no part in it. */
  become(other: Family): void {
    [this.lost, this.often] = [other.lost, other.often];
    if (other.lost) return;
    other.tidy(); // (so that it takes no more memory than it has to)
    const { first, mother, step, born, past, at, many } = other;
    this.first = first; // (nobody ever changes these)
    this.mother = mother.slice(0, born);
    this.step = step.slice(0, born);
    this.past = past.map((p) => ({ ...p }));
    this.at = at.slice();
    [this.born, this.many] = [born, many];
  }
  /** So much memory it takes. */
  get bytes(): number {
    return this.mother.byteLength + this.step.byteLength + this.at.byteLength;
  }
  /** From now on births happen under other laws, or with knobs that stand elsewhere. */
  turn(now: Omit<Past, "births">): void {
    // Whoever moves a slider goes through many places, and under some of them nobody was born
    while (this.past.length && !this.past.at(-1)!.births) this.past.pop();
    const last = this.past.at(-1);
    if (!last || !isSame(last, now)) this.past.push({ ...now, births: 0 });
    if (this.past.length > PASTS) this.lost = true;
  }
  /** Takes over what the card has noted: `many` births, in the order of their steps. */
  take(log: Uint32Array, many: number): void {
    const before = this.born,
      F = this.first.length;
    if (before + many > this.mother.length) {
      const room = Math.max(2 * before, before + many),
        [mother, step] = [new Int32Array(room), new Uint32Array(room)];
      mother.set(this.mother.subarray(0, before));
      step.set(this.step.subarray(0, before));
      [this.mother, this.step] = [mother, step];
    }
    const { at, mother, step } = this;
    for (let k = 0; k < many; k++) {
      const child = log[ENTRY * k + 1];
      if (!child) continue;
      mother[this.born] = at[log[ENTRY * k]];
      step[this.born] = log[ENTRY * k + 3];
      at[child - 1] = F + this.born++;
    }
    this.past.at(-1)!.births += this.born - before;
    if (this.born > this.many) this.tidy();
  }
  /** Which numbers are needed for these: they themselves, and all whom they come from. */
  private needed(who: Iterable<number>): Uint8Array {
    const { mother, born } = this,
      F = this.first.length,
      need = new Uint8Array(F + born);
    for (let n of who)
      while (n >= 0 && !need[n]) {
        need[n] = 1;
        n = n < F ? -1 : mother[n - F];
      }
    return need;
  }
  /** Forgets births that lead to nobody. */
  private tidy(): void {
    const { at, mother, step, born } = this,
      F = this.first.length,
      need = this.needed(at),
      now = new Int32Array(F + born);
    let kept = 0,
      k = 0;
    for (let f = 0; f < F; f++) now[f] = f;
    for (const p of this.past) {
      const before = kept;
      for (const end = k + p.births; k < end; k++) {
        if (!need[F + k]) continue;
        mother[kept] = now[mother[k]];
        step[kept] = step[k];
        now[F + k] = F + kept++;
      }
      p.births = kept - before;
    }
    this.born = kept;
    for (let i = 0; i < at.length; i++) if (at[i] >= 0) at[i] = now[at[i]];
    this.many = Math.max(200_000, 2 * kept);
  }
  /** Who the cells at these places come from, and nothing else. `from`: which of the first cells are among them. The same state always gives the same: the first cells keep their order, births are sorted by their steps, and those of the same step by their mothers. */
  of(places: ArrayLike<number>): Births & { from: number[] } {
    const { at, mother, step, born } = this,
      F = this.first.length,
      living = Array.from(places, (p) => at[p]),
      need = this.needed(living),
      now = new Int32Array(F + born).fill(-1),
      from: number[] = [],
      mothers: number[] = [],
      steps: number[] = [],
      past: Past[] = [];
    for (let f = 0; f < F; f++) if (need[f]) now[f] = from.push(f) - 1;
    let k = 0;
    for (const p of this.past) {
      const before = mothers.length;
      for (const end = k + p.births; k < end;) {
        const some: number[] = [];
        for (const s = step[k]; k < end && step[k] === s; k++) if (need[F + k]) some.push(k);
        some.sort((a, b) => now[mother[a]] - now[mother[b]]); // (in one step a cell has one daughter at most)
        for (const b of some) {
          now[F + b] = from.length + mothers.length;
          mothers.push(now[mother[b]]);
          steps.push(step[b]);
        }
      }
      if (mothers.length > before) past.push({ ...p, births: mothers.length - before });
    }
    return {
      from,
      first: Uint32Array.from(from, (f) => this.first[f]),
      mother: Uint32Array.from(mothers),
      step: Uint32Array.from(steps),
      who: Uint32Array.from(living, (n) => now[n]),
      past,
    };
  }
}
const isSame = (a: Omit<Past, "births">, b: Omit<Past, "births">): boolean =>
  a.logos === b.logos &&
  a.laws === b.laws &&
  a.side === b.side &&
  a.seed === b.seed &&
  JSON.stringify(inOrder(a.knobs ?? {})) === JSON.stringify(inOrder(b.knobs ?? {}));
