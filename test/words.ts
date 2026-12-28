// The list of all words of the language, for the guide. node test/words.ts puts it into guide/laws.md.
import { readFileSync, writeFileSync } from "node:fs";
import { functions, values } from "../src/words.ts";

const FILE = `${import.meta.dirname}/../guide/laws.md`,
  [FROM, TO] = ["<!-- words -->", "<!-- end of words -->"];
const row = (...cells: string[]) => `| ${cells.map((c) => c.replaceAll("|", "\\|")).join(" | ")} |`;
/** The guide with this list in it. */
export function guide(): string {
  const text = readFileSync(FILE, "utf8"),
    [from, to] = [text.indexOf(FROM), text.indexOf(TO)];
  if (from < 0 || to < from) throw new Error(`guide/laws.md has no ${FROM}`);
  return [
    text.slice(0, from) + FROM,
    ...["| Function | |", "| --- | --- |", ...Object.values(functions).map((f) => row(`\`${f.like}\``, f.says)), ""],
    ...["| Always there | |", "| --- | --- |", ...Object.entries(values).map(([name, says]) => row(`\`${name}\``, says))],
    text.slice(to),
  ].join("\n");
}
if (import.meta.main) writeFileSync(FILE, guide());
