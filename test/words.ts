// The list of all words of the language, for the guide. node test/words.ts puts it into guide/laws.md.
import { readFileSync, writeFileSync } from "node:fs";
import { meanings, PRELUDE } from "../src/prelude.ts";
import { functions, values } from "../src/words.ts";

const FILE = `${import.meta.dirname}/../guide/laws.md`,
  [FROM, TO] = ["<!-- words -->", "<!-- end of words -->"];
const row = (...cells: string[]) => `| ${cells.map((c) => c.replaceAll("|", "\\|")).join(" | ")} |`;
/** The guide with this list in it. */
export function guide(): string {
  const text = readFileSync(FILE, "utf8"),
    [from, to] = [text.indexOf(FROM), text.indexOf(TO)];
  if (from < 0 || to < from) throw new Error(`guide/laws.md has no ${FROM}`);
  const said = meanings(),
    table = (head: string, all: [string, string][]) => [
      `| ${head} | |`,
      "| --- | --- |",
      ...all.map(([like, says]) => row(`\`${like}\``, says)),
      "",
    ],
    some = (core: boolean) =>
      Object.entries(functions)
        .filter(([name]) => said.has(name) !== core)
        .map(([, f]): [string, string] => [f.like, f.says]);
  return [
    text.slice(0, from) + FROM,
    ...table("Always there", Object.entries(values)),
    ...table("Core functions", some(true)),
    ...table("Functions made of others", some(false)),
    "This is what the functions made of others mean, in Logos. Whoever wants one that is a little different takes its line and gives it another name.",
    "",
    "```",
    PRELUDE.trimEnd(),
    "```",
    text.slice(to),
  ].join("\n");
}
if (import.meta.main) writeFileSync(FILE, guide());
