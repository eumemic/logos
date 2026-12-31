# States

A state is everything that a world needs to go on from one moment: what there is at places and in cells, where the knobs of its laws stand, the time, and the seed from which all chance is drawn. **The same laws and the same state make the same world, on every device, bit by bit.** How a world begins is a state like any other: there is nothing else that a world would begin with.

A state is a file in the format [safetensors](https://github.com/huggingface/safetensors): a short head, and then plain lists of numbers. There are readers and writers for it in many languages, so you can look into a state, change it or make one with whatever you like.

Which lists there have to be follows from the laws. `logos check` tells:

```
$ logos check 3290.logos
a state of this world has these lists:
  place.snow     F32   side x side       at least 0
  place.water    F32   side x side       at least 0
  place.heat     F32   side x side       at least 0
  cell.place     F32   cells x 2         from 0 to below side
  cell.speed     F32   cells x 2         may be left out
  cell.age       U32   cells             may be left out
  cell.key       U32   cells             at least 1, may be left out
  cell.kin       F16   cells             0 to 1, may be left out
  cell.energy    F32   cells             at least 0
  cell.pace      F16   cells             0 to 2
  ...
```

`side` is how many squares the world has along each side, a power of 2 from 32 to 4096, and `cells` how many cells there are. Both follow from the lists themselves: a state with 256 x 256 squares is a world of that size. A world without cells has no lists `cell.…`, and one without places none that would say how large it is, so its head does (`side`, below).

## The lists

| List                                     | Numbers                                 |                                                                                                                           |
| ---------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `place.NAME`                             | F32, side x side (x n)                  | what lies on each square: first all squares of the uppermost row. For a row like `food[4]` its n numbers lie side by side. |
| `place.SOUP.words`, `place.SOUP.amounts` | U16, side x side x 7, 15 or 31          | the words on each square, and how much there is of each, in 65,536ths. The used places come first                         |
| `cell.place`                             | F32, cells x 2                          | where each cell is, in squares from the left and from the top                                                             |
| `cell.speed`                             | F32, cells x 2                          | where it goes, in squares a step                                                                                          |
| `cell.age`                               | U32, cells                              | how many steps it has lived                                                                                               |
| `cell.key`                               | U32, cells                              | what its luck is drawn from, from 1 on                                                                                    |
| `cell.kin`                               | F16, cells                              | an angle by which relatives look alike                                                                                    |
| `cell.NAME` of what it `has`             | F32, cells (x n)                        |                                                                                                                           |
| `cell.NAME` of what it `inherits`        | F16, cells (x n), or x rows x n         | a `word` is U16, a `whole` number I16. An angle of 1 is the same as 0                                                     |
| `cell.NAME` of what it `remembers`       | F32, cells (x n)                        | a `word` is U16, a `flag` BOOL, a `direction` F32 with x and y, a `cell` U32: its number in this file from 1 on, 0 is nobody |
| `cell.net.units`                         | F32, cells x units                      | what the units of a net have said last                                                                                    |
| `cell.net.senses`, `.loops`              | F16, cells x units x senses, or x units | how strongly each unit hears each sense, and each unit                                                                    |
| `cell.net.says`, `.bias`                 | F16, cells x outputs x units, or x 1    | how each output is made of the units, and what is added to it. A second net is called `net2`                              |

In the head, `__metadata__` can say a few things, as texts: `logos` (the version of this format: `"2"`), `time` (how many steps the world has made), `seed` (what all chance is drawn from) and `knobs` (where the knobs of the laws stand, as JSON: `{"turns":0.1,"deep":4}`); and, only if there is no list `place.…`, `side`. Without `time` it is 0. Without `seed` any will do, and whoever lets the world live can choose one. All knobs that the laws have need to be there, within their ranges, and no others.

`cell.speed`, `cell.age`, `cell.key`, `cell.kin` and `cell.net.units` may be left out: then cells stand still, are new, and keys and kin are drawn from the seed. So may whom they remember: then it is nobody. Everything else has to be there.

## If cells have many genes

The genes of all cells can take very much: in a world with a large net each cell has thousands of them, and ten thousands of cells make hundreds of megabytes. But what a cell inherits follows from its mother's genes, the step and the seed. So the states that Logos writes of such worlds hold births instead (from 128 genes on, and if genes come from nothing but the mother's genes and chance). Whoever opens one doesn't notice: the graphics card works out all genes again, in less than a second.

| list                                 |                                 |                                                                                                                                                                                             |
| ------------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `first.size`, `first.net.senses` ... | as `cell.size` ..., first x ... | the genes of those cells from which all others come                                                                                                                                         |
| `first.key`                          | U32, first                      | their keys                                                                                                                                                                                  |
| `birth.mother`, `birth.step`         | U32, births                     | all births that lead to living cells: who was the mother, and in which step it was. The first cells have the numbers 0, 1, 2 ..., and the others go on from there in the order of this list |
| `cell.birth`                         | U32, cells                      | which number each living cell has                                                                                                                                                           |

These come instead of `cell.size` and all other lists of genes. In `__metadata__` stands `past`: a list, as JSON, of `{ "logos": 1, "laws": "...", "knobs": { ... }, "side": 512, "seed": 1, "births": 1000 }`, for all laws, knobs and seeds under which these births have happened, one after the other, 32 at most (behind more than that, and if some cell comes from more than 50,000 generations, a state holds all genes again). So such a file can stand by itself, also if somebody has changed the laws on the way. Nothing may stand in these lists that doesn't lead to a living cell. One can go on under other laws as long as cells inherit the same, within the same bounds or wider ones.

If you want to look at genes or change them: `logos run LAWS STATE 0 ALL --genes` writes a state with all of them, and `world.state({ genes: true })` does the same in a program. Every world takes such a state, too.

## What doesn't fit is refused

A state is checked against the laws before a world begins. If a list is missing, if there is one that the laws don't know, if numbers have another kind or shape, lie outside of their bounds or are no numbers at all, or if there are more cells than there can be, the world isn't opened, and all that is wrong is told at once. Nothing is guessed, and nothing is left out silently.

So you can go on from the same state with changed laws, as long as the lists and the knobs stay the same: with other arrows, other conditions, other constants. If the laws declare something new, the state needs a list for it first, or a place for the new knob; it is up to you what stands there.

## Making a state

For the usual case, cells at random places with genes by chance, there is a helper. A recipe says how many there are, what they have, and where the knobs stand. (For a world without cells leave out `cells` and `cell`. `logos check LAWS` lists all knobs, and with `RECIPE` behind it whether anything is missing.)

```json
{
  "side": 512,
  "cells": 5000,
  "seed": 1,
  "knobs": { "falls": 0.002, "deep": 4, "warmth": 14, "cools": "12%", "turns": "10%", "spring": 0.4, "apart": 64 },
  "place": { "snow": 2 },
  "cell": { "energy": 0.6, "pace": { "from": 0, "to": 2 } }
}
```

    logos start 3290.logos 3290.start.json first.safetensors

An amount can be a number, `{ "from": ..., "to": ... }` for anything in between by chance, or a row of these; if the places of a row have names, `matter[red, green, blue]`, it can be `{ "red": 1, "blue": 0.5 }`, too. For a table it is one of these for each of its rows: `[[1, 0], [0, 1]]`. If the recipe is a program (`.js`, with `export default`; it may do whatever you may do, so only use your own ones), an amount can also be a function that gets `random()`, for places `x`, `y` and `side`, for cells the `number` of this one, from 1 on, and what has been said about this `cell` before. So `front: ({ number }) => number - 1` makes a chain of all cells. What isn't mentioned is 0; genes lie between -1 and 1, or within their bounds. `"rest": 300` lets the places alone for so many steps before the first cells come.

The helper is only a helper. In Python, for example (mind the kinds: without `np.float32` numpy makes numbers of 64 bits, which a state doesn't have):

```python
import json
import numpy as np
from safetensors.numpy import load_file, save_file

side, cells = 256, 1000
luck = np.random.default_rng(1)
state = {
    "place.snow": np.full((side, side), 2, np.float32),
    "place.water": np.zeros((side, side), np.float32),
    "place.heat": np.zeros((side, side), np.float32),
    "cell.place": (side * luck.random((cells, 2), np.float32)) % side,
    "cell.energy": np.full(cells, 0.6, np.float32),
    "cell.pace": luck.uniform(0, 2, cells).astype(np.float16),
}
for name in ["to_heat", "to_water", "to_snow"]:
    state[f"cell.{name}"] = luck.uniform(-1, 1, cells).astype(np.float16)
knobs = {"falls": 0.002, "deep": 4, "warmth": 14, "cools": 0.12, "turns": 0.1, "spring": 0.4, "apart": 64}
save_file(state, "first.safetensors", {"seed": "1", "knobs": json.dumps(knobs)})

later = load_file("later.safetensors")
print(later["cell.pace"].mean())
```

And in a program:

```js
import { check, compile, mark, open, read, start, write } from "@eumemic/logos";

const compiled = compile(laws, recipe), // the recipe says how large the world is, and where the knobs stand
  state = start(compiled, recipe);
check(compiled, state); // throws Misfits with a `list` of all that is wrong

const world = await open({ device, compiled, state });
world.step(1000);
const file = write(await world.state());

const later = read(file); // and so it goes on, today or in a year
world.close();
await open({ device, compiled: compile(laws, later), state: later });
```

## Its mark

Two states that are equal make the same file, byte by byte: cells are written in the order of their keys. `mark(state)`, or `logos state FILE`, gives 16 digits that depend on every bit of it, on the knobs and on the seed. If two devices let the same world live and their marks agree, everything in it does.
