// marks.json: what comes out of all worlds after a few steps. It has to be the same on every device, and it only changes when Logos changes what laws mean.
// usage: node test/marks.ts          does this computer's card compute what stands there?
//        node test/marks.ts --note   writes down what this computer's card makes of them
import { readFileSync, writeFileSync } from "node:fs";
import { card, device } from "../src/here.ts";
import { lawsOf, recipeOf, WORLDS } from "./help.ts";
import { noted, suite } from "./suite.ts";
import type { Known } from "./suite.ts";

const FILE = `${import.meta.dirname}/marks.json`;
export const worlds: Known[] = await Promise.all(
  WORLDS.map(async (name) => ({ name, laws: lawsOf(name), recipe: await recipeOf(name) })),
);
export const marks = (): Record<string, string[]> => JSON.parse(readFileSync(FILE, "utf8"));

if (import.meta.main) {
  console.log((await card()).name);
  if (process.argv.includes("--note")) {
    writeFileSync(FILE, `${JSON.stringify(await noted(worlds, device), null, 2)}\n`);
    console.log(`${worlds.length} worlds are written down in ${FILE}`);
  } else {
    const { same, other } = await suite({ worlds, marks: marks(), device, say: console.log, pace: ["3290", "3281", "3287"] });
    console.log(`${same} the same, ${other} different`);
    process.exitCode = other ? 1 : 0;
  }
  process.exit();
}
