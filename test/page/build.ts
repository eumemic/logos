// Puts the page together, in out/page or another folder: any server for plain files can show it (WebGPU wants https, or this computer itself).
// usage: node test/page/build.ts [FOLDER] [--report ADDRESS]      then for example: python3 -m http.server -d out/page 8000
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { lawsOf, recipeOf, TESTED } from "../help.ts";
import { marks } from "../marks.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { report: { type: "string" } } }),
  root = join(import.meta.dirname, "../.."),
  to = positionals[0] ?? join(root, "out/page");
rmSync(join(to, "test"), { recursive: true, force: true });
rmSync(join(to, "src"), { recursive: true, force: true });
mkdirSync(join(to, "worlds"), { recursive: true });
execFileSync(join(root, "node_modules/.bin/tsc"), ["-p", join(root, "test/page/tsconfig.json"), "--outDir", to], {
  stdio: "inherit",
});
const worlds = await Promise.all(
    TESTED.map(async (name) => {
      const file = `worlds/${name}.start.js`,
        program = existsSync(join(root, file));
      if (program) copyFileSync(join(root, file), join(to, file));
      return { name, laws: lawsOf(name), recipe: program ? file : await recipeOf(name) };
    }),
  ),
  data = JSON.stringify({ worlds, marks: marks() }),
  programs = ["suite", "parts", "page/page"].map((f) => readFileSync(join(to, "test", `${f}.js`), "utf8")),
  version = createHash("sha256")
    .update([data, ...programs, readFileSync(join(to, "src/exact.js"), "utf8")].join())
    .digest("hex")
    .slice(0, 12);
writeFileSync(join(to, "worlds.json"), data);
writeFileSync(
  join(to, "index.html"),
  readFileSync(join(root, "test/page/index.html"), "utf8")
    .replace('data-report=""', `data-report="${values.report ?? ""}"`)
    .replace('data-version="here"', `data-version="${version}"`),
);
console.log(`${to}, version ${version}`);
