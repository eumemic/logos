// marks.json: what comes out of all worlds after a few steps. It has to be the same on every device, and it only changes when Logos changes what laws mean.
// usage: node test/marks.ts          does this computer's card compute what stands there?
//        node test/marks.ts --note   writes down what this computer's card makes of them
import { readFileSync, writeFileSync } from "node:fs";
import { card, device } from "../src/here.ts";
import { VERSION } from "../src/version.ts";
import { lawsOf, recipeOf, TESTED } from "./help.ts";
import { alsoLarge, noted, suite } from "./suite.ts";
import type { Known, Marks } from "./suite.ts";

const FILE = `${import.meta.dirname}/marks.json`;
export const worlds: Known[] = alsoLarge(
  await Promise.all(TESTED.map(async (name) => ({ name, laws: lawsOf(name), recipe: await recipeOf(name) }))),
);
export const marks = (): Marks => JSON.parse(readFileSync(FILE, "utf8"));

if (import.meta.main) {
  console.log((await card()).name);
  if (process.argv.includes("--note")) {
    const old = marks(),
      now = { version: VERSION, worlds: await noted(worlds, device) },
      other = Object.keys(old.worlds).filter((n) => now.worlds[n] && String(old.worlds[n]) !== String(now.worlds[n]));
    if (other.length && old.version === VERSION) {
      console.log(
        `${other.join(", ")} come out differently. If that is meant, laws have another meaning now: raise VERSION in src/version.ts first.`,
      );
      process.exit(1);
    }
    writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
    console.log(`${worlds.length} worlds are written down in ${FILE}`);
  } else {
    const { same, other } = await suite({ worlds, marks: marks(), device, say: console.log, pace: ["3290", "3281", "3287"] });
    console.log(`${same} the same, ${other} different`);
    process.exitCode = other ? 1 : 0;
  }
  process.exit();
}
