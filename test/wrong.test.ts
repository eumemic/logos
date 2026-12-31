// What is wrong has to be refused, with a message that says what it is, for the right line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, Mistakes } from "../src/compile.ts";
import { Misfits } from "../src/state.ts";
import { DEAR, SIGNAL, world } from "./right.ts";
import type { Parts } from "./right.ts";
import { busy } from "./help.ts";

/** What is said against a text, or null if it is understood. */
function said(text: string): Mistakes | null {
  try {
    compile(text, { side: 64 });
    return null;
  } catch (e) {
    if (e instanceof Mistakes) return e;
    throw e;
  }
}
/** This has to be refused, with a message in which these words are, for the line that contains `at`. */
function wrong(what: string, parts: Parts, words: string, at?: string): void {
  test(what, () => {
    const text = world(parts),
      e = said(text);
    assert.ok(e, "it was understood");
    assert.ok(e.message.includes(words), `it said: ${e.message}\nwanted: ${words}`);
    if (!at) return;
    const line = text.split("\n").findIndex((l) => l.includes(at));
    assert.ok(
      e.list.some((m) => m.at.line === line),
      `it spoke about another line than ${line + 1}: ${e.message}`,
    );
  });
}
/** One mistake gives one message, not more for all that depends on it. */
function once(what: string, parts: Parts, words: string): void {
  test(what, () => {
    const e = said(world(parts));
    assert.ok(e, "it was understood");
    assert.equal(e.list.length, 1, e.message);
    assert.ok(e.message.includes(words), `it said: ${e.message}\nwanted: ${words}`);
  });
}

// --- arrows
once(
  "a mistake in an arrow with a name",
  { step: "    meal: food[0] -> enrgy at 0.1\n    fed = 2 * meal\n    fear = fed" },
  "Did you mean `energy`?",
);
once(
  "a mistake in a number that others use",
  { step: "    fed = 2 * tast[0]\n    more = fed + 1\n    fear = more" },
  "Did you mean `taste`?",
);
wrong("more than there was", { step: "    grass -> 70% energy + 40% food[0] at 0.1" }, "makes more than it takes: 110%", "70%");
wrong("two rests", { step: "    grass -> energy + food[0] at 0.1" }, "Two things without a number", "food[0] at");
wrong("a share too many for two", { step: "    grass + food[0] -> 3 energy at 0.1" }, "makes more than it takes", "3 energy");
wrong("a row without a place", { step: "    energy -> food at 0.1" }, "which of them", "-> food");
for (const much of ["-0.01", "-0.1 * grass", "min(teeth, 0) - 1"])
  wrong(
    `an arrow at ${much}`,
    { step: `    grass -> energy at ${much}` },
    "This amount is never above 0, so nothing ever flows",
    `at ${much}`,
  );
wrong("a gene", { step: "    teeth -> energy at 0.1" }, "`teeth` is inherited", "teeth ->");
wrong("a memory", { step: "    fear -> energy at 0.1" }, "remembers", "fear ->");
wrong("a number", { step: "    x = 3\n    x -> energy at 0.1" }, "is a number", "x ->");
wrong("two letters that have changed places", { step: "    garss -> energy at 0.1" }, "Did you mean `grass`?", "garss ->");
wrong("a misspelt amount", { step: "    gras -> energy at 0.1" }, "Did you mean `grass`?", "gras ->");
wrong("no amount", { step: "    -> food[1]" }, "How much", "-> food[1]");
wrong("a direction", { step: "    grass -> energy at speed" }, "this is a direction", "at speed");
wrong("a soup as a whole", { step: "    soup -> energy at 0.1" }, "which one", "soup ->");
wrong(
  "many words at once",
  { cell: "  inherits fits[4] word", step: "    soup[fits] -> energy at 0.1" },
  "One word at a time",
  "soup[fits]",
);
wrong("a formula", { cell: "  hungry = energy < 1", step: "    hungry -> energy at 0.1" }, "`hungry` is a formula", "hungry ->");
wrong(
  "a wish that depends on a catch",
  { step: "    meal: food[0] -> energy at 0.1 * food[0]\n    food[1] -> energy at meal" },
  "How much is taken can't depend on `meal`",
  "meal: food[0]",
);
wrong("nothing on the left", { step: "    nothing -> grass at 0.1" }, "has nothing on its left", "nothing ->");
wrong("a calculation on the right", { step: "    grass -> 0.5 * energy at 0.1" }, "This is a number, not an amount", "0.5 *");
wrong("a share of nothing in particular", { step: "    grass -> energy at 10%" }, "10% of what?", "at 10%");

// --- nothing of worth comes out of nothing, except from outside, at places, and with a limit
const WORTH = "because it is worth something";
wrong("food that a cell makes", { step: "    -> food[1] at 0.1" }, WORTH, "-> food[1]");
wrong("energy that a cell makes", { step: "    -> energy at 0.2 * grass" }, WORTH, "-> energy at 0.2");
wrong(
  "what is left of prey becomes more than it was",
  { step: "    prey: other.energy -> 60% energy + grass at 0.1 * other.energy\n    -> grass at 0.6 * prey" },
  WORTH,
  "-> grass at 0.6",
);
wrong("a body that leaves more than it cost", { dies: "energy = 0\n    -> grass at 0.2" }, WORTH, "-> grass at 0.2");
wrong("a birth that makes something", { divides: "    -> child.energy at 0.2" }, WORTH, "-> child.energy");
wrong(
  "energy out of a signal",
  { place: SIGNAL, step: "    -> scent at 0.1\n    scent -> energy at 0.1 * scent" },
  "is worth nothing, so",
  "scent -> energy",
);
wrong(
  "energy out of a signal, together with something else",
  { place: SIGNAL, step: "    scent + grass -> 2 energy at 0.1" },
  "makes more than it takes",
  "scent + grass",
);
wrong("grass without a limit", { place: "  -> grass at 0.1 * grass" }, "Nothing limits how much of `grass`", "0.1 * grass");
wrong(
  "grass that cells can call up with a signal",
  { place: SIGNAL + "\n  -> grass at 0.1 * scent" },
  "Nothing limits",
  "0.1 * scent",
);
wrong(
  "a mark that is set anew from what lies on other squares, and isn't said to be worth nothing",
  { place: "  has kind fades 100%\n  -> kind at if grass > 0.5 then kind(1, 0) else kind" },
  "has kind worth 0, fades 100%",
  "-> kind at",
);
wrong("grass that comes ever faster", { place: "  -> grass at 0.00001 * time" }, "Nothing limits", "* time");
wrong(
  "as much of the next thing in a row, which is worth more",
  { place: DEAR, step: "    things -> 1 things.next at 0.1 * things" },
  "more than it takes: 200%",
  "things.next",
);
wrong(
  "one of a row that is worth more",
  { place: DEAR, step: "    things[0] -> 1 things[2] at 0.1" },
  "more than it takes: 300%",
  "things[2]",
);
wrong("something that is worth less than nothing", { place: "  has debt worth -1" }, "less than nothing", "has debt");

// --- what is kept
wrong("kept and lost", { place: "  has lime kept", step: "    lime -> energy at 0.1" }, "may get lost", "lime -> energy");
wrong(
  "kept, and lost at death",
  { place: "  has lime kept", cell: "  has shell kept", step: "    lime -> shell at 0.1" },
  "When a cell dies",
  "dies when",
);
wrong("kept, and fading", { place: "  has lime kept, fades 1%" }, "can't fade", "lime kept");

// --- others
wrong("one of the others", { step: "    fear = other.energy" }, "stands for many cells", "fear = other");
wrong(
  "something that can't be added up",
  { step: "    other.energy -> energy at 0.1 * sigmoid(energy - other.energy)" },
  "can't be worked out",
  "sigmoid(",
);
const TWO = "  clan = floor(clamp(fear, 0, 15))\n  tribe = floor(clamp(teeth, 0, 15))";
wrong(
  "marks of which there are too many",
  { step: "    other.energy -> energy at if other.door = door then 0.1 else 0" },
  "energy -> purse[mark]",
  "other.door",
);
wrong(
  "marks of which there are too many, in a sum",
  { cell: "  many = floor(clamp(fear, 0, 99))", step: "    fear = sum(if other.many = many then 1 else 0)" },
  "17 of them at most",
  "other.many",
);
wrong(
  "two marks at once",
  { cell: TWO, step: "    other.energy -> energy at if other.clan = clan and other.tribe = tribe then 0.1 else 0" },
  "It takes 144 sums",
  "other.clan",
);
wrong("a bite below zero", { step: "    other.energy -> energy at teeth * other.energy" }, "can be below 0", "at teeth");
wrong(
  "giving to others",
  { step: "    energy -> other.energy at 0.1" },
  "can't give anything to single others",
  "other.energy at",
);
wrong("others at a place", { step: "    fear = sum(other.grass)" }, "lies at places", "other.grass");
wrong("a number of this step", { step: "    x = 2 * energy\n    fear = sum(other.x)" }, "worked out in this step", "other.x");
wrong("others when dividing", { divides: "    child.fear = others" }, "only counted while a cell lives", "child.fear");
wrong("how much others have taken, too late", { divides: "    child.fear = lost(energy)" }, "is only known below", "child.fear");
wrong(
  "a number for each of the others, used alone",
  { step: "    bites = 0.1 * other.teeth\n    fear = bites" },
  "stands for many numbers",
  "fear = bites",
);
once(
  "a speed that depends on each of the others",
  { step: "    crowd = other.energy\n    speed = crowd * jitter()" },
  "`crowd` depends on the others, so it stands for many numbers",
);
wrong(
  "where a daughter begins depends on each of the others",
  { divides: "    away = other.energy * jitter()" },
  "stands for many cells",
  "away =",
);
once(
  "a mistake in a number for each of the others",
  { step: "    bites = 0.1 * fit(tooth, other.skin)\n    fear = sum(bites)" },
  "There is no `tooth`",
);
for (const [what, step, words, at] of [
  [
    "others on two squares, multiplied",
    "fear = sum(other(1, 0).energy * other(2, 0).energy)",
    "This speaks of others on several squares at once",
    "fear =",
  ],
  [
    "others somewhere else and just others, added",
    "fear = sum(other(1, 0).energy + other.energy)",
    "On which square are those that are just called `other`",
    "fear =",
  ],
  [
    "others somewhere else in one case, and just others in the other",
    "fear = sum(if energy > 1 then other(1, 0).energy else other.energy)",
    "On which square are those that are just called `other`",
    "fear =",
  ],
  [
    "a bite that depends on others on another square",
    "other(1, 0).energy -> energy at 0.1 * other(2, 0).energy",
    "can't depend on others on another square",
    "other(2, 0)",
  ],
])
  wrong(what, { step: `    ${step}` }, words, at);
for (const [what, step, words] of [
  ["a chance of 50", "if chance(50)\n      fear = 1", "In 50 of 100 cases: chance(50%)"],
  ["a chance of 0", "if chance(0)\n      fear = 1", "This is never true"],
  ["a chance below 0", "fear = if chance(-10%) then 1 else 0", "This is never true"],
  ["a number that is too large", "fear = min(1e40 * energy, 1)", "Numbers go up to 3e38"],
  ["numbers that get too large together", "fear = 1e30 * 1e30 * energy", "Numbers go up to 3e38"],
  ["a second number behind a row", "fear = sum(taste, 2)", "sum is used like this"],
  ["a row of four and a half", "fear = sum(random(4.5))", "random(4) is a row of 4"],
  ["a bit that a word doesn't have", "fear = ones(bit(20))", "the places 0 to 15"],
  ["bounds in the wrong order", "fear = clamp(energy, 2, 1)", "Nothing lies between 2 and 1"],
  ["rows of different lengths", "fear = sum(clamp(taste, 0, [1, 2, 3]))", "`taste` has 4 numbers, `[1, 2, 3]` has 3"],
  ["a direction out of rows of different lengths", "speed = sum((taste, [1, 2]))", "`taste` has 4 numbers, `[1, 2]` has 2"],
  [
    "how many there are of numbers",
    "fear = count(taste)",
    "for how many of a row something is true, and this is a row of 4 numbers",
  ],
  ["something between a direction and a number", "speed = mix(speed, 1, 10%)", "A direction and a number can't be"],
  ["divided by 0", "fear = energy / 0", "divided by 0"],
  ["divided by the way to one's own square", "fear = sum(grass(there) / length(there), there within 2)", "On one's own square"],
  [
    "divided by the way to another square",
    "fear = sum(1 / length(there - (1, 0)) * grass(there), there within 2)",
    "On the square (1, 0)",
  ],
])
  wrong(what, { step: `    ${step}` }, words, step.split("\n")[0]);
wrong("a gene that changes too often", { cell: "  inherits a changes 500%" }, "between 0% and 100%", "inherits a");
for (const [what, parts] of Object.entries({
  "from a cell": { step: "    fear = wet" },
  "in a slope": { place: "\n  -> grass at 0.1 * sigmoid(slope(wet).x)" },
  "through another formula": { cell: "  dry = 1 - wet", step: "    fear = dry" },
  "on the ground": { show: "show\n  places by wet(1, 0)" },
} as Record<string, Parts>))
  wrong(
    `what a place has drawn by lot, asked for ${what}`,
    { ...parts, place: `  wet = grass + random()${parts.place ?? ""}` },
    /cell|formula/.test(what) ? "What a place draws by lot, no cell knows" : "What another place draws by lot, nobody knows here",
    "wet = ",
  );
for (const [what, arrow] of [
  ["the next one", "ore -> ore.next at 0.1 * ore"],
  ["the one before", "ore -> ore.before at 0.1 * ore"],
  ["everything", "ore -> ore.next"],
])
  wrong(
    `something kept, passed on in its row: ${what}`,
    { place: `  has ore[3] kept\n  ${arrow}` },
    "is kept, and what ore[",
    "ore ->",
  );
wrong("a mean of all others", { step: "    fear = mean(other.energy)" }, "max(others, 1)", "mean");
wrong("the largest of the others", { step: "    fear = max(other.energy)" }, "one by one", "max(other");

wrong(
  "a row out of a single amount of others",
  { step: "    other.energy -> energy at 0.1 * taste" },
  "a single number",
  "* taste",
);
wrong("how many are near, too far away", { step: "    fear = near(9)" }, "Nobody looks farther than 8 squares", "near(9)");
wrong("how many are near, depending on something", { step: "    fear = near(fear)" }, "before the world runs", "near(fear)");
wrong(
  "how many are near, depending on what a function gets",
  { cell: "  close(r) = near(r)", step: "    fear = close(fear)" },
  "How far has to be known before the world runs",
  "close(r) = near(r)",
);
wrong("how many are near when dividing", { divides: "    child.fear = near(2)" }, "only counted while a cell lives", "near(2)");

// --- single other cells
const BOSS = "  remembers boss cell",
  TIED = "  remembers tied[4] cell";
for (const [what, parts, words, at] of [
  [
    "whom a cell meets, at places",
    { place: "  -> grass at if met then 0.1 else 0" },
    "A place knows nothing about the cells",
    "met",
  ],
  ["whom one meets, before the world runs", { top: "knob a from 0 to met" }, "`met` isn't known before the world runs", "met"],
  [
    "whom another one remembers, as a number",
    { cell: BOSS, step: "    fear = met.boss" },
    "`fear` is a number, and this is a cell",
    "met.boss",
  ],
  [
    "whom all others remember",
    { cell: BOSS, step: "    fear = sum(if other.boss then 1 else 0)" },
    "Whom each of the others remembers is a cell",
    "other",
  ],
  [
    "two cells compared",
    { cell: BOSS, step: "    if met = boss\n      fear = 1" },
    "remembers mark word, and then met.mark = mark",
    "met =",
  ],
  [
    "a cell compared with nobody",
    { cell: BOSS, step: "    fear = if boss = nobody then 1 else 0" },
    "`if not front` if there is none",
    "nobody",
  ],
  ["a cell where a number is wanted", { cell: BOSS, step: "    fear = 1 + boss" }, "a number, and this is a cell", "1 + boss"],
  [
    "a cell as a sense of a net",
    { cell: BOSS, step: "    think with 2 units about boss, 1 says a" },
    "for example boss.energy",
    "think",
  ],
  ["a cell in a memory for numbers", { step: "    fear = met" }, "To remember a cell: remembers fear cell", "fear = met"],
  ["a number in a memory for a cell", { cell: BOSS, step: "    boss = 3" }, "`boss` is a cell, and this is a number", "boss = 3"],
  [
    "a cell in one case, a number in the other",
    { cell: BOSS, step: "    boss = if energy > 1 then met else 0" },
    "In one case this is a cell",
    "else 0",
  ],
  ["a gift to the one that is met", { step: "    energy -> met.energy at 0.1" }, "The other one can take it", "-> met"],
  ["something set for another one", { step: "    met.fear = 1" }, "go through the same lines: fear = met.fear", "met.fear ="],
  ["an amount set for another one", { step: "    met.energy = 1" }, "met.energy -> energy at 10%", "met.energy ="],
  ["a gene set for another one", { step: "    met.teeth = 1" }, "child.teeth = met.teeth", "met.teeth ="],
  ["an arrow that moves a cell", { step: "    met -> energy at 1" }, "met.energy -> energy at 10% * met.energy", "met ->"],
  ["something inherited, taken from one", { step: "    met.teeth -> energy at 1" }, "`teeth` is inherited", "met.teeth"],
  [
    "how much is taken from one depends on what one gets",
    { step: "    meal: grass -> energy at 0.1 * grass\n    met.energy -> energy at 0.1 * max(meal, 0) * met.energy" },
    "How much a cell wants to take can't depend on what it gets",
    "max(meal",
  ],
  [
    "something taken when dividing",
    { divides: "    met.energy -> energy at 1" },
    "a cell can only give away what it has",
    "met.energy",
  ],
  ["what one takes can be below 0", { step: "    met.energy -> energy at met.fear" }, "can be below 0", "met.fear"],
  ["what lies at places, of a cell", { step: "    fear = met.grass" }, "lies at places, others don't have it", "met.grass"],
  [
    "what another one is just working out",
    { step: "    meal = 1\n    fear = met.meal" },
    "is worked out in this step",
    "met.meal",
  ],
  [
    "what another one has just lost",
    { cell: "  hurt = lost(energy)", step: "    fear = met.hurt" },
    "How much others have taken",
    "hurt =",
  ],
  ["a misspelt amount of another one", { step: "    fear = met.enrgy" }, "Did you mean `energy`?", "enrgy"],
  [
    "a table of another one, without its row",
    { cell: "  inherits jobs[4][3]", step: "    fear = sum(met.jobs)" },
    "which one?",
    "met.jobs",
  ],
  [
    "more numbers of others than all can put down",
    { cell: "  remembers long[100]", step: "    fear = sum(met.long)" },
    "64 numbers at most",
    "met.long",
  ],
  ["itself", { cell: BOSS, divides: "    boss = me" }, "A cell can't remember itself", "boss = me"],
  [
    "a daughter who remembers herself",
    { cell: BOSS, divides: "    child.boss = child" },
    "A cell can't remember itself",
    "child.boss",
  ],
  ["me, while a cell lives", { cell: BOSS, step: "    boss = me" }, "`me` only has a meaning below `divides when`", "boss = me"],
  [
    "what a daughter is like",
    { cell: BOSS, divides: "    boss = child\n    fear = boss.energy" },
    "Nothing is known of the daughter yet",
    "boss.energy",
  ],
  [
    "a place that a row of cells doesn't have",
    { cell: TIED, step: "    tied[7] = met" },
    "`tied` has the places 0 to 3, not 7",
    "tied[7]",
  ],
  [
    "a number in a row of cells",
    { cell: TIED, step: "    tied[0] = 5" },
    "`tied` is a row of 4 cells, and this is a number",
    "= 5",
  ],
  [
    "a row of cells for one",
    { cell: BOSS + "\n" + TIED, step: "    boss = tied" },
    "`boss` is a cell, and this is a row of 4 cells",
    "= tied",
  ],
  ["a row of each of a row of cells", { cell: TIED, step: "    fear = sum(tied.taste)" }, "a row in a row", "tied.taste"],
  [
    "a row from each of a row of cells",
    { cell: TIED + "\n  has store[2]", step: "    tied.store -> store at 0.1" },
    "a row in a row",
    "tied.store",
  ],
  ["one place of an amount, set", { step: "    food[0] = 1" }, "amounts only change by arrows", "food[0] ="],
  ["one place of a single number, set", { step: "    fear[0] = 1" }, "`fear` is no row", "fear[0]"],
  [
    "one place of a daughter's genes, set",
    { divides: "    child.taste[0] = 1" },
    "`child.taste` can only be set as a whole",
    "child.taste[0]",
  ],
  ["a cell and a flag", { cell: "  remembers boss cell flag" }, "one of these: flag or cell", "boss"],
  [
    "how far away something is that is no cell",
    { step: "    fear = distance(speed)" },
    "is for a single other cell, and this is a direction",
    "speed)",
  ],
  ["how far two directions are apart", { step: "    fear = distance(speed, (1, 0))" }, "length(v - w)", "distance"],
  [
    "what one knows of others, to look at",
    { cell: BOSS, show: "show\n  cells by distance(boss)" },
    "only known while it lives",
    "distance",
  ],
  [
    "genes from another cell, while a cell lives",
    { step: "    child inherits 50% from met" },
    "only below `divides when`",
    "child",
  ],
  ["genes from something else", { divides: "    child inherits 50% from energy" }, "Here should be another cell", "child"],
  ["genes from the mother", { divides: "    child inherits 50% from me" }, "from her mother anyway", "child"],
  [
    "genes from two others",
    { cell: BOSS, divides: "    child inherits 50% from met\n    child inherits 20% from boss" },
    "from her mother and one other cell",
    "20%",
  ],
  ["how many genes isn't said", { divides: "    child inherits from met" }, "child inherits 50% from met", "child"],
  ["a single gene from another cell", { divides: "    child inherits teeth from met" }, "child.teeth = met.teeth", "child"],
] as [string, Parts, string, string][])
  wrong(what, parts, words, at);

// --- rows: their names, parts of them, tables
const ROWS = "  has matter[red, green]\n  has light[green, red, blue] worth 0";
wrong(
  "a name that means two places",
  { place: ROWS, step: "    fear = taste[red]" },
  "place 0 in `matter` and place 1 in `light`",
  "taste[red]",
);
wrong("the same name twice in a row", { place: "  has matter[red, red]" }, "two places called `red`", "matter[red, red]");
wrong(
  "rows whose names stand in another order",
  { place: "  has matter[red, green]", cell: "  has store[green, red]", step: "    matter -> store at 0.1 * matter" },
  "another place in `store` than in `matter`",
  "-> store",
);
wrong(
  "parts of different length",
  { step: "    food[0..1] -> food[1..3] at 0.1" },
  "has 2 places, and `food[1..3]` has 3",
  "food[1..3]",
);
wrong(
  "a part of a row, and an amount for all of it",
  { step: "    food[0..1] -> energy at 0.1 * food" },
  "has 2 places, and `0.1 * food` has 4 numbers",
  "food[0..1] ->",
);
wrong(
  "a part of a row that depends on something",
  { step: "    food[(0..1) * floor(teeth)] -> energy at 0.1" },
  "has to be known before the world runs",
  "food[(0..1)",
);
wrong("a part that isn't there", { step: "    food[2..4] -> energy at 0.1" }, "has the places 0 to 3", "food[2..4]");
wrong("the same place twice", { step: "    food[[1, 1]] -> energy at 0.1" }, "only once", "food[[1, 1]]");
wrong("the next one of a part", { step: "    food[0..1] -> food[0..1].next at 0.1" }, "belong to whole rows", ".next");
const JOBS = "  inherits jobs[4][red, blue]";
wrong("a table without a row", { cell: JOBS, step: "    fear = sum(jobs)" }, "is a table with 4 rows: which one?", "sum(jobs)");
wrong("a row that isn't there", { cell: JOBS, step: "    fear = jobs[4][red]" }, "has the rows 0 to 3, not 4", "jobs[4][red]");
wrong("a table that is remembered", { cell: "  remembers seen[2][3]" }, "Only what cells inherit can be a table", "seen[2][3]");
wrong("three pairs of brackets", { cell: "  inherits jobs[4][3][2]" }, "rows and columns", "jobs[4][3][2]");
wrong("a table that is set", { cell: JOBS, divides: "    child.jobs = 1" }, "always copied", "child.jobs");
wrong("one for each of a table", { cell: `${JOBS}\n  inherits likes[jobs]` }, "`jobs` is no row", "likes[jobs]");
wrong(
  "a table of somebody else, seen by me",
  { cell: JOBS, step: "    fear = sum(other.jobs[teeth][red])" },
  "added up",
  "other.jobs",
);

// --- angles that amounts don't have
wrong("an amount with an angle, in brackets", { place: "  has nest[angle] worth 0" }, "has nest[3] worth 0", "nest[angle]");
wrong("where something points", { step: "    speed = heading(grass)" }, "`angle(speed)` says which way", "heading(");
wrong("an amount of a cell with an angle", { cell: "  has nest[angle]" }, "remembers nest angle", "nest[angle]");
wrong("a gene in brackets", { cell: "  inherits fur[angle]" }, "inherits skin angle", "fur[angle]");

// --- calculating
wrong("a number instead of a condition", { step: "    if energy\n      fear = 1" }, "Here should be a condition", "if energy");
wrong("a condition instead of a direction", { step: "    speed = energy > 1" }, "Speed is a direction", "speed =");
wrong(
  "a number that is remembered, as a condition",
  { cell: "  remembers poor", dies: "energy = 0 or poor" },
  "remembers poor flag",
  "dies when",
);
wrong(
  "rows of different length",
  { cell: "  inherits nose[3]", step: "    fear = sum(nose * taste)" },
  "`nose` has 3 numbers, `taste` has 4",
  "nose *",
);
wrong(
  "only in one case",
  { step: "    if energy > 1\n      x = 1\n    fear = x" },
  "only has a value in one of the cases",
  "fear = x",
);
wrong(
  "a function that is another one from case to case",
  { step: "    f(x) = x\n    if energy > 1\n      f(x) = 2 * x\n    fear = f(1)" },
  "from case to case",
);
wrong("too far", { step: "    fear = grass(0, 9)" }, "farther than 8 squares", "(0, 9)");
wrong("no such place in a row", { step: "    fear = food[4]" }, "has the places 0 to 3", "= food[4]");
wrong("changing an amount", { step: "    energy = energy - 0.1" }, "only change by arrows", "energy =");
wrong("changing a gene", { step: "    teeth = 1" }, "`teeth` is inherited", "teeth =");
wrong("a function without brackets", { step: "    fear = sigmoid" }, "is a function: sigmoid(x)", "= sigmoid");
wrong("a slope of nothing", { step: "    speed = toward(energy)" }, "the same everywhere", "toward(");
wrong("two directions multiplied", { step: "    speed = speed * speed" }, "dot(v, w)", "speed *");
wrong("a direction and a number", { step: "    speed = speed + 1" }, "can't be added", "+ 1");
wrong("a circle", { cell: "  a = b\n  b = a", step: "    fear = a" }, "depends on itself");
wrong(
  "a number that is worked out further down",
  { step: "    fear = 2 * cost\n    cost = 0.1" },
  "`cost` is only worked out further down, in line 17",
  "2 * cost",
);
wrong(
  "how much an arrow has moved, before it is there",
  { step: "    fear = meal\n    meal: food[0] -> energy at 0.1" },
  "`meal` is only worked out further down",
  "fear = meal",
);
wrong("a number that begins with itself", { step: "    n = n + 1\n    fear = n" }, "remembers n", "n = n + 1");
wrong(
  "a number of the other case",
  { step: "    if energy > 1\n      x = 1\n    else\n      fear = x" },
  "only has a value in one of the cases, in line",
  "fear = x",
);
wrong(
  "a formula that uses what is worked out in a step",
  { cell: "  total = 2 * cost", step: "    fear = total\n    cost = 0.1" },
  "a formula outside of it doesn't know it",
  "total = 2",
);
wrong(
  "a number of a step, later",
  { step: "    cost = 0.1", divides: "    child.fear = cost" },
  "isn't known here any more",
  "child.fear",
);
wrong("unknown", { step: "    fear = hungr" }, "There is no `hungr`", "hungr");
wrong("a taken name", { cell: "  sum = 3", step: "    fear = 1" }, "function of the language", "sum = 3");
wrong("a name twice", { cell: "  remembers teeth" }, "already something called `teeth`", "remembers teeth");
wrong("a function of another language", { step: "    speed = 0.1 * normalize(slope(grass))" }, "unit(v)", "normalize");
wrong("an index", { step: "    -> food[k] at 0.1" }, "0..3", "food[k]");
wrong(
  "a place in a row with names",
  { place: "  has matter[red, green]", step: "    matter.red -> energy at 0.1" },
  "matter[red]",
  "matter.red",
);
wrong(
  "a place in a row with names, in a number",
  { place: "  has matter[red, green]", step: "    fear = matter.red" },
  "matter[red]",
  "matter.red",
);
once("a line that is indented too far", { step: "    fear = 0\n      teeth2 = 1" }, "continues that one");
once("tabs", { step: "\tfear = 0\n\tfear = 1" }, "not with tabs");
once("tabs only here and there", { step: "    fear = 0\n\tteeth2 = 1\n  fear = 0 0" }, "not with tabs");

// --- places
wrong("a glow of cells", { show: "show\n  glow by others" }, "show what lies at places", "glow by");
wrong("a ground of cells", { show: "show\n  places by fear" }, "belongs to cells", "places by");
wrong("words out of nowhere", { place: "  -> soup[0xffff] at 0.01" }, "Places can't make or use up words", "0xffff");
wrong(
  "a place that takes from another",
  { place: "  grass(1, 0) -> grass at 0.1 * grass" },
  "but not take it from there",
  "grass(1, 0)",
);
wrong("a wind from anywhere", { place: "  grass -> grass(toward(food[0])) at 0.1 * grass" }, "before the world runs", "(toward");
wrong(
  "a way without a sum",
  { step: "    fear = length(there)" },
  "`there` is only known in a sum over the squares around",
  "there",
);
wrong("where a place stands on its square", { place: "  -> grass at 0.01 * max(here.x, 0)" }, "Only cells have `here`", "here.x");
wrong(
  "where a cell stands, for how much its genes change",
  { top: "world\n  mutation = 5% by length(here)" },
  "`here` isn't known here",
  "mutation",
);
wrong("where in the world a cell is", { step: "    fear = x" }, "where on its square it stands: `here`", "= x");
wrong("where a daughter is to stand", { divides: "    child.here = (0, 0)" }, "said by `away`", "child.here");
wrong("how fast a daughter is to go", { divides: "    child.speed = (0, 0)" }, "can't be set", "child.speed");
wrong(
  "where others stand, if a step has another `here`",
  { step: "    here = 1\n    fear = sum(other.here)" },
  "the others are just doing the same",
  "other.here",
);
wrong(
  "an arrow to squares around that doesn't say how far",
  { place: "  grass -> grass(there) at 1% * grass" },
  "water -> water(there) at 10% * water, there within 1.5",
  "grass(there)",
);
wrong(
  "an arrow with squares around to which nothing goes",
  { place: "  grass -> grass(1, 0) at 1% * grass, there within 1" },
  "Nothing here goes to the squares around",
  "there within 1",
);
wrong(
  "something else behind the amount of an arrow",
  { step: "    energy -> grass at 0.1, grass > 1" },
  "Behind the amount only the squares can stand to which an arrow goes",
  "grass > 1",
);
wrong(
  "an arrow to squares around that makes something else on each",
  { place: "  grass -> (10% * length(there)) food[0](there) + grass at 1% * grass, there within 1" },
  "made in the same way for all squares",
  "length(there)",
);
wrong(
  "a bite given to all squares around",
  { step: "    met.energy -> grass(there) at 0.1, there within 1" },
  "Take it first, and give it away with a second arrow",
  "met.energy ->",
);
wrong(
  "an arrow to squares around that divides by 0 on the own one",
  { place: "  grass -> grass(there) at 1% * grass / length(there), there within 1" },
  "On one's own square this divides by 0",
  "/ length(there)",
);
wrong(
  "too many squares around for too many things",
  { place: "  food -> food(there) at 0.1% * food * (9 + there.x + 17 * there.y), there within 8" },
  "Each square would have to write down",
  "food(there)",
);
wrong(
  "a sum over squares that doesn't say how far",
  { step: "    fear = sum(grass(there))" },
  "`there` is only known in a sum over the squares around",
  "there",
);
wrong(
  "a sum of the same for all squares",
  { step: "    fear = sum(grass, there within 3)" },
  "`grass` is the same for each of these squares",
  "sum(grass, there",
);
wrong(
  "squares too far away",
  { step: "    fear = sum(grass(there), there within 9)" },
  "Nobody looks farther than 8 squares",
  "9",
);
wrong(
  "squares farther away than one may look",
  { step: "    fear = sum(grass(there + (1, 0)), there within 8)" },
  "Nobody looks or reaches farther than 8 squares, and this is 9",
  "grass(there + (1, 0))",
);
wrong(
  "squares as far as nobody knows before",
  { step: "    fear = sum(grass(there), there within energy)" },
  "`energy` isn't known before the world runs",
  "within energy",
);
wrong(
  "the highest of all squares",
  { step: "    fear = max(grass(there), there within 3)" },
  "Only sum() goes through the squares around",
  "max(grass(there), there within 3)",
);
wrong(
  "a sum that begins with something else",
  { step: "    fear = sum(grass(there), grass within 3)" },
  "sum() goes through the squares around like this",
  "sum(grass(there), grass within 3)",
);
wrong(
  "squares around squares",
  { step: "    fear = sum(sum(grass(there), there within 2) * grass(there), there within 2)" },
  "This would go through the squares around each of the squares around",
  "sum(grass(there), there within 2)",
);
wrong(
  "squares around squares, by a formula",
  { cell: "  green(way) = sum(grass(there + way), there within 1)", step: "    fear = sum(green(there), there within 2)" },
  "This would go through the squares around each of the squares around",
);
wrong(
  "squares around squares, by a name",
  { step: "    green = sum(grass(there), there within 1)\n    fear = sum(green(there), there within 2)" },
  "This would go through the squares around each of the squares around",
);
wrong("a way in a way", { step: "    fear = sum(there(1, 0), there within 2)" }, "`there` doesn't lie at places", "there(1, 0)");
wrong(
  "others, to places",
  { place: "  -> grass at 0.01 * max(others(1, 0), 0)" },
  "Others are only counted while a cell lives",
  "others(1, 0)",
);
wrong(
  "a row of directions, to remember",
  { cell: "  inherits likes[2]\n  remembers going direction", step: "    going = likes * (1, 0)" },
  "`going` is a direction, and this is a row of 2 directions",
  "likes * (1, 0)",
);
wrong(
  "a row of directions, to go",
  { cell: "  inherits likes[2]", step: "    speed = likes * (1, 0)" },
  "Speed is a direction, and this is a row of 2 directions",
  "likes * (1, 0)",
);
wrong(
  "a row of directions, for a daughter",
  {
    cell: "  inherits likes[2]\n  remembers going direction",
    divides: "    child.going = likes * (1, 0)\n    away = likes * (1, 0)",
  },
  "`going` is a direction, and this is a row of 2 directions",
  "likes * (1, 0)",
);
wrong(
  "how much one takes from a cell, by how much others take from oneself in the same way",
  { cell: "  remembers boss cell", step: "    boss.energy -> energy at 0.1 * sigmoid(lost(energy))" },
  "How much is taken from others can't depend on `lost(energy)`, if that depends on it as well",
  "0.1 * sigmoid(lost(energy))",
);
wrong(
  "the same around a corner",
  {
    cell: "  remembers boss cell\n  has hoard",
    step: "    fear = lost(hoard)\n    boss.energy -> energy at 0.1 * sigmoid(fear)\n    met.hoard -> hoard at 0.1 * sigmoid(lost(energy))",
  },
  "if that depends on it as well",
);
wrong(
  "a name inside of if with the luck of another place",
  { place: "  if grass > 1\n    lot = random()\n    grass -> food[0] at 0.1 * lot(1, 0)" },
  "Others can look at it if it is a formula of the place",
  "lot(1, 0)",
);
wrong(
  "luck of places, between squares",
  { place: "  lot = random()\n  grass -> food[0] at 0.1 * smooth(lot(0.5, 0) * grass)" },
  "What another place draws by lot, nobody knows here",
  "lot = random()",
);
wrong(
  "asking another place for something too far away",
  { place: "  crowd = sum(grass(there), there within 8)\n  grass -> food[0] at 1% * crowd(9, 0)" },
  "crowd = sum(grass(there), there within 8), and then crowd(8, 0)",
  "crowd(9, 0)",
);
wrong("a place that knows cells", { place: "  -> food[0] at 0.01 * energy" }, "knows nothing about the cells", "energy");
wrong("a cell that knows where it is", { step: "    fear = x" }, "doesn't know where", "fear = x");
wrong("a misspelt property", { place: "  has honey spread 4%" }, "Did you mean `spreads`?", "honey");
wrong("an amount with an angle", { place: "  has honey angle" }, "has honey[3] worth 0", "honey angle");
wrong("an amount with a direction", { place: "  has honey direction" }, "has honey[3] worth 0", "honey direction");
wrong("an amount that is a word", { cell: "  has guest word" }, "remembers guest word", "guest word");
wrong("fading too much", { place: "  has honey fades 200%" }, "between 0% and 100%", "honey");

// --- genes, memory, division, nets
wrong("a whole number without bounds", { cell: "  inherits legs whole" }, "From where to where", "legs");
wrong("bounds of a word", { cell: "  inherits lock word within 64 to 127" }, "A word has 16 bits", "lock");
wrong("a word that is drawn from a range", { cell: "  inherits lock from 0 to 1" }, "within", "lock");
wrong("eating while dividing", { divides: "    grass -> energy at 0.7" }, "can only give away what it has", "at 0.7");
wrong("a daughter's amount set", { divides: "    child.energy = 1" }, "only change by arrows", "child.energy =");
wrong("a daughter in a step", { step: "    child.fear = 1" }, "only below `divides when`", "child.fear");
wrong(
  "a flag that is set to a number",
  { cell: "  remembers awake flag", step: "    awake = 2" },
  "Here should be a condition",
  "awake = 2",
);
for (const [line, name] of [
  ["remembers key", "key"],
  ["remembers birth", "birth"],
  ["inherits birth", "birth"],
  ["has birth", "birth"],
])
  wrong(`a name that states use: ${line}`, { cell: `  ${line}` }, `Every cell has a \`${name}\` already`, line);
wrong("too many units", { step: "    think with 64 units about grass says push" }, "1 to 32 units", "64");
wrong(
  "too many connections",
  {
    step: "    think with 32 units about (0..127) * grass, (0..127) * energy says push\n    think with 32 units about (0..127) * grass, (0..127) * energy says pull\n    fear = push + pull",
  },
  "16000 are the most",
  "think with",
);
wrong(
  "an output with a taken name",
  { step: "    think with 4 units about grass says teeth" },
  "already something called `teeth`",
  "says teeth",
);
wrong("a net that says nothing", { step: "    think with 4 units about grass" }, "says turn, push", "think");

// --- what belongs to a state and not to laws
for (const [line, words] of [
  ["side = 256", "in its state"],
  ["small = 128", "in its state"],
  ["first = 1000", "in the state"],
  ["rest = 100", "makes the first state"],
])
  wrong(`the setting ${line}`, { top: `world\n  ${line}` }, words, line);
wrong("how much there is at the beginning", { place: "  has honey starts 1" }, "state", "honey");
wrong("what cells have at the beginning", { cell: "  has load starts 1" }, "state", "load");
wrong("what cells remember at the beginning", { cell: "  remembers home starts (0, 0)" }, "state", "home");

// --- habits from other languages
for (const [line, words] of [
  ["fear = teeth ** 2", "^ for powers"],
  ["fear += 1", "Write it out"],
  ["if energy > 1 && fear > 1", "Write `and`"],
  ["for k in 0..3", "no `for`"],
  ["fear = energy > 1 ? 1 : 0", "if a then b else c"],
  ["fear = max(1, 2", "Brackets have to be closed"],
  ["let x = 3", "no `let`"],
  ["fear = age mod 2", "mod(a, b)"],
  ["fear = (3 mod 2)", "mod(a, b)"],
  ["fear = age % 2", "mod(a, b)"],
  ["fear = 1 // much", "A remark begins with #"],
  ["fear = 1 /* much */", "A remark begins with #"],
])
  wrong(`the habit ${line}`, { step: `    ${line}` }, words, line);

// --- knobs
wrong("a knob that goes to no number", { top: "knob a from 0 to 1 / 0" }, "is no number", "knob a");
wrong("a knob that goes nowhere", { top: "knob a from 1 to 1" }, "from a smaller number to a larger one", "knob a");
wrong("a knob that goes backwards", { top: "knob a from 5% to 1%" }, "from a smaller number to a larger one", "knob a");
wrong("a knob without a range", { top: "knob a" }, "says between which numbers it can stand", "knob a");
for (const [value, like] of [
  ["0.02", '"knobs": { "a": 0.02 }'],
  ["2%", '"knobs": { "a": "2%" }'],
])
  wrong(
    `a knob with a value, as in version 0.1: ${value}`,
    { top: `knob a = ${value} from 0 to 1   # how much` },
    `Write it like this: knob a from 0 to 1. And in the recipe for a state: ${like}`,
    "knob a",
  );
/** Where these laws let a knob stand. */
const KNOBS = world({ top: "knob a from 0 to 1  # how fast food comes back\nknob b from 4% to 20%", step: "    fear = a + b" }),
  stand = (knobs: Record<string, unknown>) => () => compile(KNOBS, { side: 64, knobs: knobs as Record<string, number> });
for (const [knobs, words, ...more] of [
  [{ a: 0.02, b: "5%" }, null],
  [{ a: "2%", b: 0.2 }, null],
  [{ a: 0.5 }, "Where does the knob `b` stand? It goes from 4% to 20%."],
  [{ b: 0.1 }, "Where does the knob `a` stand? It goes from 0 to 1: how fast food comes back"],
  [{ a: "", b: 0.1 }, "The knob `a` should stand at a number, and it goes from 0 to 1."],
  [{ a: "fast", b: 0.1 }, "The knob `a` should stand at a number"],
  [{ a: 2, b: 0.1 }, "The knob `a` stands at 2, and it goes from 0 to 1."],
  [{ a: 1, b: 0.3 }, "The knob `b` stands at 30%, and it goes from 4% to 20%."],
  [{ a: 1, b: 0.1, c: 1 }, "The laws have no knob `c`, only a, b."],
  [{ a: 1, bb: 0.1 }, "Where does the knob `b` stand?", "The laws have no knob `bb`. Did you mean `b`?"],
] as [Record<string, unknown>, ...(string | null)[]][])
  test(`knobs that stand like this: ${JSON.stringify(knobs)}`, () => {
    if (!words) return assert.deepEqual({ ...stand(knobs)().knobs }, { a: 0.02, b: knobs.b === 0.2 ? 0.2 : 0.05 });
    const all = [words, ...more];
    assert.throws(
      stand(knobs),
      (e) => e instanceof Misfits && String(e.list.map((l, k) => l.startsWith(all[k]!))) === String(all.map(() => true)),
    );
  });
test("knobs of which nobody has said where they stand are in the middle, at whole numbers if they go from one to another", () => {
  const { knobs, ranges } = compile(
    world({ top: "knob a from 0 to 1\nknob b from 1 to 8 # so many\nknob c from -1 to 1\nknob d from 4% to 12%" }),
    { side: 64 },
  );
  assert.deepEqual({ ...knobs }, { a: 0.5, b: 4, c: 0, d: 0.08 });
  // What is worked out first has a say in the rounding: so it has to be the same whether somebody says it or not
  const text = world({ top: "knob a from -1 to 0.5", step: "    grass -> energy at 30% * grass" });
  assert.deepEqual(compile(text, { side: 64 }).files, compile(text, { side: 64, knobs: { a: -0.25 } }).files);
  assert.deepEqual({ ...ranges.b }, { low: 1, high: 8, about: "so many", share: false });
  assert.deepEqual({ ...ranges.d }, { low: 0.04, high: 0.12, about: "", share: true });
});

// --- authors
wrong("an author without a name", { top: "author" }, "Whose name?", "author");
wrong("an author with a remark for a name", { top: "author   # me" }, "Whose name?", "author");
wrong("an author without a letter", { top: "author ..." }, "there is no letter", "author");
wrong("an author with a very long name", { top: `author ${"x".repeat(81)}` }, "80 letters at most", "author");
wrong("something called author", { top: "author = 3" }, "`author` is a word of the language", "author");
wrong("two authors on one line", { top: "author Ada\n  and Charles" }, "it continues that one", "and Charles");
test("authors can have any names, and change nothing", () => {
  const names = ["Zoë O'Neill", "大きさ", 'R2-D2 <r2@d2> "the short one"', "author", "1", "from 0 to 1"],
    laws = world({ top: `# Something\n${names.map((n) => `author ${n}  # ${n}`).join("\n")}` }),
    { authors, remarks, files } = compile(laws, { side: 64 });
  assert.deepEqual(authors, names);
  assert.equal(remarks.at(-1), "Something");
  assert.deepEqual(files, compile(world({}), { side: 64 }).files);
  assert.deepEqual(compile(`author Ada\n${laws}`, { side: 64 }).remarks, remarks, "also if a name stands before them");
});

// --- whole texts
test("several mistakes at once", () => {
  const e = said(world({ step: "    fear = hungr\n    speed = 1\n    gras -> energy at 1" }));
  assert.equal(e?.list.length, 3, e?.message);
});
test("only a soup at places: a message with its line", () => {
  const text =
      "place\n  has soup[word]\ncell\n  has energy\n  each step\n    soup[3] -> energy at 0.1\n  divides when energy > 2\n  dies when energy = 0\n",
    e = said(text);
  assert.equal(e?.list[0].at.line, 1, e?.message);
});
/** Lines that each use the one before twice, or call it twice: whoever goes through all of it takes twice as long with each line. */
const twice = (n: number, indent: string, first: string, more = (a: string) => `${a} + ${a}`) =>
    [`a0 = ${first}`, ...Array.from({ length: n }, (_, k) => `a${k + 1} = ${more(`a${k}`)}`)].map((l) => indent + l).join("\n"),
  calls = (n: number) =>
    ["  f0(v) = v", ...Array.from({ length: n }, (_, k) => `  f${k + 1}(v) = f${k}(v) + f${k}(v + 1)`)].join("\n");
for (const [what, parts, words] of [
  ["formulas", { cell: twice(60, "  ", "energy"), step: "    fear = a60" }, /Too much has to be worked out/],
  ["formulas of places, each worked out only once", { place: `${twice(60, "  ", "x")}\n  -> grass at tanh(a60)` }, null],
  ["functions", { place: `${calls(60)}\n  -> grass at tanh(f60(x))` }, /Too much has to be worked out/],
  ["names in a step", { step: `${twice(60, "    ", "energy")}\n    fear = a60` }, null],
  [
    "conditions about others",
    { step: `${twice(60, "    ", "floor(teeth)")}\n    fear = sum(if floor(other.teeth) < a60 then 1 else 0)` },
    null,
  ],
  [
    "whole numbers of others",
    {
      cell: twice(10, "  ", "floor(clamp(teeth, 0, 1))"),
      step: "    fear = sum(if floor(clamp(other.teeth, 0, 7)) < a10 then other.a10 else 0)",
    },
    null,
  ],
  ["sums of others", { step: `${twice(60, "    ", "other.energy * teeth")}\n    fear = sum(a60)` }, /./],
  [
    "products of others",
    { step: `${twice(60, "    ", "1 + teeth * other.teeth", (a) => `${a} * ${a}`)}\n    fear = sum(a60)` },
    /./,
  ],
  [
    "a wish",
    { step: `${twice(60, "    ", "0.1 * grass", (a) => `min(${a}, ${a} + 0.01 * grass)`)}\n    grass -> energy at a60` },
    null,
  ],
  [
    "rows",
    { place: `${twice(60, "  ", "food", (a) => `if 0..3 = 1 then ${a} else 0.5 * ${a}`)}\n  food -> grass at 0.001 * a60` },
    null,
  ],
  [
    "how many others are near many places",
    {
      cell: "  crowd = near(7.9)",
      step: Array.from({ length: 2000 }, (_, k) => `    fear = crowd(${k / 1e6}, 0)`).join("\n"),
    },
    /Too much has to be worked out/,
  ],
  [
    "how many others are near, again and again",
    { step: Array.from({ length: 2000 }, () => "    fear = near(8)").join("\n") },
    null,
  ],
  [
    "parts of long rows",
    {
      place: "  has forms[128]",
      step: Array.from({ length: 300 }, (_, k) => `    forms[0..126] -> 1 forms[1..127] at 0.0001 * ${k} * forms[0..126]`).join(
        "\n",
      ),
    },
    /Too much has to be worked out/,
  ],
  [
    "long rows from others",
    {
      cell: "  has store[128]\n  clan = floor(clamp(fear, 0, 15))",
      step: Array.from(
        { length: 300 },
        (_, k) => `    other.store -> store at (if other.clan = clan then 0.0001 else 0) * ${k} * other.store`,
      ).join("\n"),
    },
    /Too much has to be worked out/,
  ],
  [
    "cells that are one of two, again and again",
    {
      cell: twice(60, "  ", "met", (a) => `if energy > 1 then ${a} else ${a}`),
      step: "    speed = toward(a60)\n    a60.energy -> energy at 0.1",
    },
    /Too much has to be worked out/,
  ],
  [
    "what others know of others who know others",
    {
      cell: `  remembers boss cell\n${twice(40, "  ", "energy", (a) => `${a} + boss.${a}`)}`,
      step: "    fear = met.a40",
    },
    /Too much has to be worked out/,
  ],
  [
    "long rows from one",
    {
      cell: "  has store[64]",
      step: Array.from({ length: 3000 }, (_, k) => `    met.store -> store at 0.0001 * ${k} * met.store`).join("\n"),
    },
    /Too much has to be worked out/,
  ],
  [
    "what a row from one, or from all others, takes long to work out",
    {
      cell: "  has store[64]\n  has hoard[64]",
      step: [
        "    a0 = store",
        ...Array.from({ length: 400 }, (_, k) => `    a${k + 1} = a${k} * 0.999 + 0.0001`),
        ...Array.from(
          { length: 300 },
          (_, k) => `    met.store -> store at 0.0001 * ${k} * a400\n    other.hoard -> hoard at 0.0001 * a400`,
        ),
      ].join("\n"),
    },
    /Too much has to be worked out/,
  ],
  [
    "many numbers for the one that is met",
    {
      cell: "  has store[60]",
      step: Array.from({ length: 5 }, (_, k) => `    met.store -> store at 0.001 * (energy + ${k}) * sigmoid(store + ${k})`).join(
        "\n",
      ),
    },
    /Each cell would have to put down/,
  ],
  [
    "what says who it is, or how much, and takes long to work out",
    {
      cell: "  remembers boss cell",
      step: [
        ...Array.from(
          { length: 50 },
          (_, k) => `    a${k} = ${Array.from({ length: 40 }, (_, e) => `sigmoid(energy * ${40 * k + e})`).join(" + ")}`,
        ),
        `    long = ${Array.from({ length: 50 }, (_, k) => `a${k}`).join(" + ")}`,
        "    if long > 3\n      boss = met",
        ...Array.from({ length: 3000 }, (_, k) => `    c${k} = ${k} * boss.energy`),
        ...Array.from({ length: 300 }, (_, k) => `    boss.energy -> energy at 0.0001 * sigmoid(${k} + long) * boss.energy`),
      ].join("\n"),
    },
    /Too much has to be worked out/,
  ],
  [
    "sums over all squares around",
    {
      step: Array.from(
        { length: 3000 },
        (_, k) => `    a${k} = sum(exp(-${k} * length(there)) * grass(there), there within 8)`,
      ).join("\n"),
    },
    /Too much has to be worked out/,
  ],
  [
    "sums with something else for each square",
    {
      step:
        Array.from({ length: 300 }, (_, k) => `    a${k} = sum(exp(-${k} * length(there)) * grass(there), there within 8)`).join(
          "\n",
        ) + `\n    fear = ${Array.from({ length: 150 }, (_, k) => `a${k}`).join(" + ")}`,
    },
    /numbers for sums over the squares around, and 15,000 are the most/,
  ],
  [
    "many bites at one",
    { step: Array.from({ length: 400 }, (_, k) => `    met.energy -> energy at 0.0001 * ${k} * met.energy`).join("\n") },
    null,
  ],
  [
    "thousands of names that there aren't",
    { step: Array.from({ length: 3000 }, (_, k) => `    fear = nmae${k} + tset${k}`).join("\n") },
    /There is no `nmae0`/,
  ],
  [
    "thousands of names",
    { step: Array.from({ length: 2000 }, (_, k) => `    name${k} = ${k} * energy`).join("\n") + "\n    fear = nam77" },
    /There is no `nam77`/,
  ],
  [
    "a formula used thousands of times, before and after something is set, and conditions that double",
    {
      cell: "  remembers partner cell\n  tied = if partner then yes else no",
      step: `    c0 = tied and fear > 1\n${Array.from({ length: 60 }, (_, k) => `    c${k + 1} = c${k} and c${k}`).join("\n")}\n    if c60\n      partner = met\n${Array.from({ length: 2000 }, (_, k) => `    a${k} = if tied then ${k} else fear`).join("\n")}`,
    },
    null,
  ],
  [
    "what is left of time, thousands of times over",
    {
      step: `    t0 = time\n${Array.from({ length: 900 }, (_, k) => `    t${k + 1} = t${k} + ${k} * age`).join("\n")}\n${Array.from({ length: 3000 }, (_, k) => `    m${k} = mod(t900, ${k + 2})`).join("\n")}`,
    },
    /Too much has to be worked out/,
  ],
  [
    "comparisons that are always true, of much that builds on one another",
    {
      step: `    a0 = energy\n${Array.from({ length: 900 }, (_, k) => `    a${k + 1} = a${k} + 1`).join("\n")}\n${Array.from({ length: 3000 }, (_, k) => `    b${k} = if a900 > ${-k - 1} then 1 else 0`).join("\n")}`,
    },
    null,
  ],
  [
    "thousands of arrows",
    { step: Array.from({ length: 1500 }, (_, k) => `    grass -> energy at 0.0001 * grass * ${k}`).join("\n") },
    /Too much builds on one another here/,
  ],
] as [string, Parts, RegExp | null][])
  test(`${what}: nobody can keep the compiler busy with them`, () => {
    const from = busy(),
      e = said(world(parts)),
      ms = busy() - from;
    assert.ok(ms < 3000, `it took ${Math.round(ms)} ms`);
    if (words) {
      assert.match(e?.message ?? "it was understood", words);
      assert.ok(e!.list.length <= 40);
    } else assert.equal(e, null, e?.message.slice(0, 500));
  });
test("nothing that is written in laws gets into a program", () => {
  const odd = "Zq9 */ fn evil",
    { files } = compile(`# ${odd}\n` + world({ cell: "  remembers strangename", step: "    strangename = 1 # Zq9" }), {
      side: 64,
    });
  for (const code of Object.values(files)) assert.ok(!/Zq9|strangename/.test(code));
});
