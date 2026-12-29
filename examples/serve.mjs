// Shows page.html on this computer: browsers let pages load modules and use graphics cards only if they come from a server.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.argv[2] ?? 8000),
  root = fileURLToPath(new URL("..", import.meta.url)),
  open = ["dist", "examples", "worlds"].map((folder) => resolve(root, folder) + sep), // nothing else is handed out
  TYPES = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json",
    ".logos": "text/plain",
  };

const server = createServer(async (request, response) => {
  if (request.url === "/") return response.writeHead(302, { location: "/examples/page.html" }).end();
  try {
    const { host = "" } = request.headers,
      file = resolve(root, `.${decodeURIComponent(new URL(request.url, "http://here").pathname)}`);
    if (!["127.0.0.1", "localhost"].includes(host.split(":")[0]) || !open.some((folder) => file.startsWith(folder))) throw 0;
    response.writeHead(200, { "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8` });
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${server.address().port}/examples/page.html`));
