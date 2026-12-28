// Runs the test (suite.ts) in a browser. If the page has a `data-report`, it tells that address what came of it, so that nobody has to copy anything.
// ?worlds=3290,3281: only these. ?pace=: doesn't measure how fast worlds are.
import { alsoLarge, suite } from "../suite.ts";
import type { Known, Marks } from "../suite.ts";

const { report = "", version = "" } = document.documentElement.dataset,
  asked = new URLSearchParams(location.search),
  $ = (id: string) => document.getElementById(id)!,
  list = (name: string, all: string[]) => (asked.has(name) ? asked.get(name)!.split(",").filter(Boolean) : all),
  visit = crypto.randomUUID?.() ?? String(Math.random()).slice(2),
  lines: string[] = [];
let card = "";
function say(line: string) {
  lines.push(line);
  $("out").textContent += `${line}\n`;
}
const now = (what: string) => ($("now").textContent = what);
/** Tells the server, up to three times if it doesn't get through. */
async function tell(stage: string, more: Record<string, unknown> = {}): Promise<boolean> {
  const { userAgent: browser } = navigator,
    size = [screen.width, screen.height, devicePixelRatio],
    body = JSON.stringify({ visit, what: "exact", version, stage, browser, card, screen: size, ...more });
  for (let k = 0; k < 3; k++) {
    const r = await fetch(report, { method: "POST", body, keepalive: body.length < 60000 }).catch(() => null);
    if (r?.ok) return true;
    await new Promise((next) => setTimeout(next, 1500));
  }
  return false;
}
async function adapter(): Promise<GPUAdapter> {
  const a = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!a) throw new Error("this browser has no WebGPU");
  const { vendor, architecture, device, description } = a.info ?? {};
  card ||= [...new Set([vendor, architecture, device, description])].filter(Boolean).join(", ") || "unknown card";
  return a;
}
const NEEDS = [
  "maxStorageBuffersPerShaderStage",
  "maxStorageBufferBindingSize",
  "maxBufferSize",
  "maxComputeWorkgroupStorageSize",
  "maxComputeInvocationsPerWorkgroup",
  "maxComputeWorkgroupSizeX",
] as const;
async function device(): Promise<GPUDevice> {
  const a = await adapter(),
    d = await a.requestDevice({ requiredLimits: Object.fromEntries(NEEDS.map((k) => [k, a.limits[k]])) });
  d.lost.then((l) => l.reason !== "destroyed" && say(`the card was lost: ${l.message}`));
  d.onuncapturederror = (e) => say(`error: ${e.error.message.slice(0, 600)}`);
  return d;
}

let end: string,
  result: { same: number; other: number } | null = null,
  minutes = 0;
const said = () => {
    const all = lines.join("\n");
    return all.length > 14000 ? `${all.slice(0, 14000)} …` : all;
  },
  // If it takes long, or never ends, one wants to know where it stands
  still = setInterval(() => {
    if (report && ++minutes <= 5) tell("running", { said: `${said()}\n${$("now").textContent}` });
  }, 60_000);
if (report) $("sent").textContent += " The result is sent by itself. It says what kind of device this is, and nothing about you.";
try {
  navigator.wakeLock?.request("screen").catch(() => {}); // so that a phone doesn't fall asleep over it
  await adapter();
  say(card);
  if (report) tell("begun");
  const { worlds, marks } = await fetch("worlds.json").then(
      (r) =>
        r.json() as Promise<{
          worlds: (Omit<Known, "recipe"> & { recipe: Known["recipe"] | string })[];
          marks: Marks;
        }>,
    ),
    known = await Promise.all(
      worlds.map(async (w) => ({
        ...w,
        recipe: typeof w.recipe === "string" ? (await import(new URL(w.recipe, location.href).href)).default : w.recipe, // recipes with functions are programs
      })),
    ),
    some = list(
      "worlds",
      known.map((w) => w.name),
    );
  result = await suite({
    worlds: alsoLarge(known.filter((w) => some.includes(w.name))),
    ...{ marks, device, say, now, pace: list("pace", ["3290", "3281", "3287"]) },
  });
  end = result.other
    ? `Done. ${result.other} of ${result.same + result.other} results are different.`
    : `Done. All ${result.same} results are the same as everywhere else.`;
} catch (e) {
  const { message, stack = "" } = e as Error;
  say(`stopped: ${message} ${stack.slice(0, 600)}`);
  end = `It stopped: ${message}.`;
}
clearInterval(still);
say(end);
now(end);
if (report) {
  now(`${end} Sending…`);
  const sent = await tell(result ? "done" : "stopped", { ...result, said: said() });
  now(end);
  $("sent").textContent = sent
    ? "The result has been sent. You can close this page."
    : "The result couldn't be sent. Please reload this page when you are online again.";
}
