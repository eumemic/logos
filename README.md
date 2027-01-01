# Logos

Logos is a language for worlds of artificial life: a short text says by which rules cells live, and a program lets the world run on a graphics card, so that you can watch what evolution makes of it.

![A creature with a large yellow head swims away from red hunters that come after it, and gets away in the end](https://raw.githubusercontent.com/eumemic/logos/HEAD/pictures/3305.webp)

_World 3342 ([live](https://logos.garden/3342/1055), [its laws](https://logos.garden/api/laws/3342/text)): red hunters follow the scent of grazers. The yellow cells of a grazer only swim. In the beginning hardly any grazer had them, and evolution has made an organ of them._

**[Logos Garden](https://logos.garden)** shows this world and many others live, in the browser, on your own graphics card. There you can turn the knobs of a world while it runs, and share what comes of it. You don't need to know how graphics cards are programmed, neither there nor here.

## A small world

A world is two things: its **laws**, a text that says by which rules everything lives, and a **state**, a file with everything that there is at one moment. Its ground is toroidal, a grid of squares that wraps around at its edges: what leaves on the right comes back on the left, and what leaves at the top comes back at the bottom. These laws are complete ([examples/haste.logos](examples/haste.logos)):

```
# Cells that eat grass, and pay for their haste.
place
  has grass                                           # on each square of the world there is some grass
  -> grass           at 3% * grass * (1 - grass)      # it grows out of itself, up to 1

cell
  has energy                                          # cells live on the squares, and have some energy
  inherits haste within 0 to 1                        # a gene: daughters get it, now and then changed

  each step
    grass -> energy    at 20% * max(grass - 0.02, 0)  # eats a fifth of the grass, but not its roots
    energy -> nothing  at 0.01 + 0.02 * haste         # living costs energy, and haste costs more
    speed = haste * jitter()                          # moves in any direction, the hastier the farther

  divides when energy > 1                             # mother and daughter get half of the energy each
  dies when energy = 0

show
  cells by haste                                      # slow ones are blue, then green, yellow and red
  places by grass
```

![The same world three times: at first rings of all colours, in the end nearly all of them are red](https://raw.githubusercontent.com/eumemic/logos/HEAD/pictures/haste.webp)

_After 500, 2,000 and 8,000 steps._

Nothing in these laws says that there should be rings, or that cells should become faster. Behind them the cells have eaten everything, so they can only go on where there still is grass. The fast ones get there first and have the most daughters. So on the average the haste rises from 0.5 to 0.8, although it costs energy.

## If something is wrong

Logos says what is wrong, in which line, and what one can write instead. For example if one takes energy away as in other languages:

```
line 12: `energy` is an amount, and amounts only change by arrows.
    energy = energy - 0.01
    ^^^^^^
  energy -> nothing at 0.01, or grass -> energy at 0.1 * grass
```

## First steps

You need [Node](https://nodejs.org) 22.18 or a later one, and a graphics card.

```sh
git clone https://github.com/eumemic/logos
cd logos
npm install
npx logos try examples/haste.logos examples/haste.start.json --side 256 --out out
```

`try` lets the world above live for 20,000 steps, on 256 x 256 squares. That takes a few seconds. Then it shows how much there was of everything on the average, at eight moments, and in the last column how much the cells differ in the end:

```
step                      100      600     2000     5000     8000    12000    16000    20000   spread
cells                   3,382      493   12,847    9,750   10,187    9,413    7,465   12,522
  grass                  0.63     0.46     0.25     0.39     0.52     0.21     0.23      0.3        –
  age                      17       25       34       28       26       33       38       30       22
  energy                 0.71     0.67     0.46     0.52     0.52     0.42      0.4      0.5     0.25
  haste                  0.67     0.53     0.71     0.89     0.88     0.83     0.83     0.83     0.16
```

You get the same numbers, whatever computer you have. `out/haste.png` shows the world at these moments. Now change something in `examples/haste.logos` and try it again. What if haste costs nothing? What if cells eat the roots, too?

What else the program can do:

```sh
npx logos check examples/haste.logos
npx logos run examples/haste.logos examples/haste.start.json 1000 out/later.safetensors
npx logos state out/later.safetensors
npx logos try worlds/3290.logos worlds/3290.start.json --side 256 --steps 2000 --set turns=20% --out out
npx logos change worlds/3290.logos --line "room = 4 => room = 3" --out out/mine.logos
npx logos --help
```

`check` only says whether laws are right, and what a state of their world needs. `run` lets a world live and writes down the state in which it is then; with `--picture FILE.png` it draws it, too. `state` says what is in a state, and `change` writes laws in which something is different. Some laws leave numbers open that are worth trying out, their knobs; the recipe says where they stand, and `--set` where they are to stand instead.

(`npx logos` finds this program in this folder, and in projects in which it is installed. Elsewhere say `npx @eumemic/logos`: the package that is just called `logos` on npm has nothing to do with this.)

## In your own programs

```sh
npm install @eumemic/logos
```

(npm may warn that install scripts aren't covered by `allowScripts`. Logos works all the same.)

In Node ([examples/run.mjs](examples/run.mjs), here: `node examples/run.mjs`):

```js
// Lets a world live on this computer's graphics card, and asks what evolution makes of a gene.
import { readFileSync, writeFileSync } from "node:fs";
import { compile, start, write } from "@eumemic/logos";
import { openHere, png } from "@eumemic/logos/node";

const laws = readFileSync(new URL("haste.logos", import.meta.url), "utf8"),
  compiled = compile(laws, { side: 256 }),
  state = start(compiled, { cells: 250, place: { grass: 0.1 }, cell: { energy: 0.5 } }),
  world = await openHere({ compiled, state, pictures: true });

for (let k = 0; k < 5; k++) {
  await world.go(1000);
  const { time, cells, lists } = await world.state(), // everything that is there now
    haste = lists["cell.haste"].data, // one number for each cell
    mean = haste.reduce((sum, h) => sum + h, 0) / cells;
  console.log(`step ${time}: ${cells} cells, haste ${mean.toFixed(2)}`);
}
writeFileSync("haste.png", png(await world.picture(800), 800, 800));
writeFileSync("haste.safetensors", write(await world.state())); // from here it can go on, anywhere
world.close();
```

In a page ([examples/page.html](examples/page.html), here: `node examples/serve.mjs`, and then open the address that it prints):

```html
<!doctype html>
<meta charset="utf-8" />
<title>Cells that eat grass</title>
<body style="margin: 0; background: black; color: white">
  <canvas width="1024" height="1024" style="width: 100vmin; height: 100vmin"></canvas>
</body>
<script type="module">
  import { compile, open, start } from "../dist/index.js"; // with a bundler: from "@eumemic/logos"

  const laws = await (await fetch("haste.logos")).text(),
    compiled = compile(laws, { side: 256 }),
    state = start(compiled, { cells: 250, place: { grass: 0.1 }, cell: { energy: 0.5 } }),
    adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) document.body.textContent = "This browser has no WebGPU.";
  else {
    const device = await adapter.requestDevice({ requiredLimits: compiled.about.needs }),
      format = navigator.gpu.getPreferredCanvasFormat(),
      context = document.querySelector("canvas").getContext("webgpu"),
      view = { width: 1024, height: 1024, x: 0.5, y: 0.5, zoom: 1 }, // all of the world
      world = await open({ device, compiled, state, format });
    context.configure({ device, format });
    for (;;) {
      world.step(4);
      world.draw({ target: context.getCurrentTexture().createView(), ...view });
      await device.queue.onSubmittedWorkDone(); // a slow card needs its time
      await new Promise(requestAnimationFrame);
    }
  }
</script>
```

The remarks in `dist/*.d.ts` say what all functions take and give. What else there is:

- `tryOut` (from `@eumemic/logos/node`) does what `logos try` does.
- `openSlowly` (from there, too) lets a small world live without a graphics card, for example in tests. It is slow, and the same comes out.
- `picture(compiled, state, { width: 1200, height: 900 })` draws a state without a graphics card, also on servers where no program may write another one.
- `compile(laws, { memory: 500e6 })`: the world takes so many bytes at most, for phones. It stays the same world.
- `compile(laws, state)`, or `compile(laws, recipe)`, for laws that have knobs: it takes from there how large the world is, and where they stand. `compiled.ranges` says between which numbers each can stand, and what it does.
- `await world.turn(compile(laws, { side, knobs: { ...state.knobs, NAME: 0.2 } }))` turns a knob while the world runs, for sliders. It goes on without a stop, and comes out as if it had been opened anew from its state.
- `const kept = world.keep()` keeps everything that is there, on the card, and `world.back(kept)` lets the world go on from there, as if nothing had happened since. Neither makes anybody wait. `await kept.there` says whether the card had room for it, and `kept.drop()` gives the memory back.
- `change(laws, { lines: [["OLD", "NEW"]] })` gives the same laws with something changed, and `differences(old, now)` says what is different between two texts.

For pages one doesn't need the package `webgpu`, which is large: `npm install --omit=optional` leaves it out. TypeScript before version 6 needs `@webgpu/types`; later ones know WebGPU by themselves.

## What it promises

- **The same everywhere.** The same laws and the same state make the same world on every device, bit by bit.
- **Nothing comes out of nothing.** Only arrows change amounts, no arrow makes more than it takes, and what comes from outside needs a limit. Laws that break this don't compile.
- **Fast on any size.** Cells know only what is near, and of others only sums, or a few single ones. So the time that a step takes grows with the number of cells, never with the number of their pairs. On an Apple M4 the small world above makes about 10,000 steps a second with 10,000 cells, and [mimics.logos](examples/mimics.logos) about 3,000 with 58,000.
- **What doesn't fit is refused.** Mistakes are told with their line and what to do about them; a state that doesn't belong to the laws isn't opened.

## Worlds of strangers

Laws can only say what happens in their world. They can't read a file, open a connection or reach anything else, and no name or remark in them gets into a program. States and recipes in JSON are only numbers. So you can open what others have made. Laws, states and recipes that would keep the compiler or a graphics card busy without an end are refused.

But **a recipe that ends in `.js`, `.mjs` or `.ts` is a program, and may do whatever you may do.** Only use your own ones. And a large world keeps a graphics card busy, whoever has made it: if your computer reacts slowly, close it.

## The guide

- [laws.md](guide/laws.md): the language
- [states.md](guide/states.md): what a state is, and how to make one
- [numbers.md](guide/numbers.md): why worlds are the same everywhere, and what that means for laws
- [advice.md](guide/advice.md): for those who write worlds

`worlds/` has 28 worlds, each with its laws (`NUMBER.logos`) and a recipe for a first state. The first line of the laws says what the world is about, and the numbers are those that they have on the site.

## How finished it is

This is version 0.3. The language can still change; [CHANGELOG.md](CHANGELOG.md) will say what is different. The tests let all worlds in `worlds/` live, and more than a hundred small ones, and compare what comes out with what came out before, to the last bit. So no change to Logos changes a world without anybody noticing.

It runs on Apple computers and phones; before the last change to its numbers it has also run on an NVIDIA card under Linux and on an Android phone ([numbers.md](guide/numbers.md)). Under Windows and Linux all tests pass on graphics cards made of software (Microsoft's and Mesa's); on a real card under Windows nobody has tried it yet.

If a law does something else than the guide says, or a message doesn't help, please [say so](https://github.com/eumemic/logos/issues). [CONTRIBUTING.md](CONTRIBUTING.md) says how Logos is made inside, and how to change it.
