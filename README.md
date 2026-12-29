# Logos

A language for worlds of artificial life, and the program that runs them on graphics cards.

A world is two things: its **laws**, a short text that says by which rules everything lives, and a **state**, a file with everything that there is at one moment. Logos turns the laws into programs for a graphics card (WebGPU), so a world with hundreds of thousands of cells runs in a browser, on a phone or on a server, thousands of steps a second.

```
# Hunters and grazers, from one kind of cell.
place
  has grass
  has scent  worth 0, fades 5%, spreads 80%
  -> grass   at 0.06 * max(grass, 0.01) * (1 - grass)

cell
  has energy
  inherits teeth within 0 to 1
  inherits to_grass, to_scent

  each step
    grass -> energy             at 25% * (1 - teeth)^1.5 * grass
    other.energy -> 80% energy  at 40% * teeth^1.5 * other.energy
    energy -> nothing           at 0.012
    -> scent                    at 0.1
    speed = 0.5 * unit(to_grass * toward(grass) + to_scent * toward(scent) + jitter())

  divides when energy > 1
  dies when energy = 0

show
  cells by teeth
  places by grass, scent / 4
```

What it promises:

- **The same everywhere.** The same laws, the same state and the same seed make the same world on every device, bit by bit.
- **Nothing comes out of nothing.** Only arrows change amounts, no arrow makes more than it takes, and what comes from outside needs a limit. Laws that break this don't compile.
- **Fast on any size.** Cells know only what is near, and of others only sums, or a few single ones. So the time that a step takes grows with the number of cells, never with the number of their pairs.
- **What doesn't fit is refused.** Mistakes are told with their line and what to do about them; a state that doesn't belong to the laws isn't opened.

## How to use it

```
npm install && npm run build

npx logos check worlds/3290.logos
npx logos try   worlds/3290.logos worlds/3290.start.json --side 256
npx logos start worlds/3290.logos worlds/3290.start.json first.safetensors
npx logos run   worlds/3290.logos first.safetensors 1000 later.safetensors --picture later.png
npx logos change worlds/3290.logos --set turns=20% --out mine.logos
```

In a page or in another program:

```js
import { compile, open, start } from "logos";

const adapter = await navigator.gpu.requestAdapter(),
  compiled = compile(laws, { side: 512 }),
  device = await adapter.requestDevice({ requiredLimits: compiled.about.needs }),
  state = start(compiled, { cells: 5000, cell: { energy: 0.6 } }),
  world = await open({ device, compiled, state, format: navigator.gpu.getPreferredCanvasFormat() });
world.step(16);
world.draw({ target: context.getCurrentTexture().createView(), width, height, x: 0.5, y: 0.5, zoom: 1 });
```

`logos/node` has the same for Node: `openHere` finds the graphics card, `tryOut` lets a world live and says what becomes of it, `openSlowly` needs no graphics card at all. `picture(compiled, state, { width: 1200, height: 900 })` doesn't, either, and also works on servers where no program may write another one: it draws a state in about half a second. With `compile(laws, { memory: 500e6 })` a world takes so many bytes at most, for phones; it stays the same world. `change(laws, { set: { turns: "20%" }, lines: [["OLD", "NEW"]] })` gives the same laws with something changed, and `differences(old, now)` says what is different between two texts.

## The guide

- [laws.md](guide/laws.md): the language
- [states.md](guide/states.md): what a state is, and how to make one
- [numbers.md](guide/numbers.md): why worlds are the same everywhere, and what that means for laws
- [advice.md](guide/advice.md): for those who write worlds

`worlds/` has 28 worlds, each with its laws (`NAME.logos`) and a recipe for a first state.

## Inside

A text goes through these files, in this order:

|             |                                                                                                                                                                                                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parse.ts`  | the text as a tree, and all mistakes in how it is written                                                                                                                                                                                                                               |
| `laws.ts`   | what it means. The rule is gone through once, with stand-ins for numbers; what comes out is a graph (`graph.ts`). `flows.ts`: arrows, `pairs.ts`: what cells do to each other as sums, `words.ts`: all functions, `look.ts`: colours, `facts.ts`: what can be said before a world lives |
| `wgsl.ts`   | programs for the card from the graph, with the parts in `texts.ts`                                                                                                                                                                                                                      |
| `exact.ts`  | the same programs with exact numbers                                                                                                                                                                                                                                                    |
| `run.ts`    | runs them, `state.ts` puts states in and takes them out                                                                                                                                                                                                                                 |
| `births.ts` | who comes from whom: with that a state needs only the genes of the first cells, and the card works out the others again                                                                                                                                                                 |

`npm test` takes some seconds and needs a graphics card. It runs all worlds and more than a hundred small texts, and compares what comes out with `test/marks.json`, to the last bit. As long as that stays the same, everything that was ever proven about a text still holds. Only what is new or different has to be proven: `node test/marks.ts --note` does that and writes it down. It works out steps a second time straight from the laws (`test/meaning.ts`), without any of the programs, compares the card with one made of software (`src/software.ts`), where every calculation is defined to the last bit, and does the books of closed worlds. `npm run prove` proves all texts again. `node test/speed.ts LAWS.logos OTHER.logos STATE.safetensors` measures how much longer a step takes under other laws. `npm run check` checks types and formatting.
