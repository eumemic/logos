// Shows the page on this computer only, and prints what it reports. usage: node test/page/serve.ts [PORT]      then http://127.0.0.1:8000/
// Other websites that are open in a browser here can reach this address, too. So it answers only under its own name, hands out only the files of the page, takes reports only from the page itself, and prints them without control signs.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";

const PORT = Number(process.argv[2] ?? 8000),
  NAMES = [`127.0.0.1:${PORT}`, `localhost:${PORT}`],
  TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" },
  build = join(import.meta.dirname, "build.ts"),
  folder = join(import.meta.dirname, "../../out/page");
execFileSync(process.execPath, [build, folder, "--report", "/report"], { stdio: "inherit" });
const root = realpathSync(folder);

createServer((q, r) => {
  const end = (code: number) => void r.writeHead(code).end(),
    { host = "", origin = "" } = q.headers;
  if (!NAMES.includes(host)) return end(403);
  if (q.method === "POST") {
    if (q.url !== "/report" || !NAMES.some((n) => origin === `http://${n}`)) return end(403);
    let text = "";
    q.setEncoding("utf8");
    q.on("data", (part: string) => {
      text += part;
      if (text.length > 100_000) q.destroy();
    });
    q.on("end", () => {
      end(204);
      try {
        const { stage, card, browser, same, other, said } = JSON.parse(text),
          clean = (s: unknown) => String(s).replace(/[^\P{C}\n]/gu, " ");
        console.log(
          clean(
            [`${stage}: ${card}; ${browser}`, said, same === undefined ? "" : `${same} the same, ${other} different`]
              .filter(Boolean)
              .join("\n"),
          ),
        );
      } catch {
        console.log("something that is no report");
      }
    });
    return;
  }
  if (q.method !== "GET" && q.method !== "HEAD") return end(405);
  try {
    const path = decodeURIComponent(new URL(q.url ?? "/", `http://${host}`).pathname),
      file = realpathSync(join(root, path === "/" ? "index.html" : path));
    if (!file.startsWith(root + sep) || !(extname(file) in TYPES)) return end(404);
    r.writeHead(200, { "content-type": TYPES[extname(file)], "cache-control": "no-store" });
    r.end(q.method === "HEAD" ? undefined : readFileSync(file));
  } catch {
    end(404);
  }
}).listen(PORT, "127.0.0.1", () => console.log(`http://${NAMES[0]}/`));
