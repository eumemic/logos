# Contributing to Logos

**If something is wrong,** please [open an issue](https://github.com/eumemic/logos/issues). If a law does something else than the guide says, there is a form for it. If a message didn't help you, say what you wrote, what you wanted, and what Logos said.

**If you want to change something:** small things, such as messages, the guide or mistakes, are welcome as they are. If it is something new, above all a new word in the language, please open an issue first, so that you don't do the work for nothing.

**What you give** to this repository, code and worlds, you give under its licence ([MIT](LICENSE)), so for everybody's use.

```sh
git clone https://github.com/eumemic/logos
cd logos
npm install
npm run check         # types and formatting; npm run format puts the formatting right
npm test              # all tests, about 20 seconds; needs a graphics card
npm run build         # makes dist/ from src/
```

`npx logos` runs what is in `dist/`. While you work, `node src/cli.ts` does the same without building.

## Inside

A text goes through these files, in this order:

| | |
| --- | --- |
| `parse.ts` | the text as a tree, and all mistakes in how it is written |
| `laws.ts` | what it means. The rule is gone through once, with stand-ins for numbers; what comes out is a graph (`graph.ts`). `flows.ts`: arrows, `pairs.ts`: what cells do to each other as sums, `words.ts`: all functions, `look.ts`: colours, `facts.ts`: what can be said before a world lives |
| `wgsl.ts` | programs for the card from the graph, with the parts in `texts.ts` that are the same for all worlds |
| `exact.ts` | the same programs with exact numbers |
| `apple.ts` | the same programs for Apple's cards, whose compiler has a fault |
| `run.ts` | runs them, in a page as in Node. `state.ts` puts states in and takes them out |
| `births.ts` | who comes from whom: with that a state needs only the genes of the first cells, and the card works out the others again |

Around them: `start.ts` makes first states from recipes, `here.ts` finds this computer's card, `try.ts` is `logos try`, `cli.ts` the program, `software.ts` a graphics card made of software, `picture.ts` draws a state without a card, `change.ts` changes texts of laws. `index.ts` and `node.ts` are what others can import. Each file says at its top what it does.

Where to begin:

- A message is wrong or missing: search for its words in `src/`; the habits from other languages are the list `FOREIGN` in `parse.ts`. Its test goes into `test/wrong.test.ts`.
- A new function: `words.ts`, a small text that uses it into `test/right.ts`, then `node test/words.ts` puts it into the guide.
- A mistake in what a world does: a small text that shows it into `test/right.ts` or `test/cases/`, then see below.

## Words

Some words mean something particular in the source:

| | |
| --- | --- |
| water | whatever lies at places, except soups: grass, scent, stone. (Class `Water`) |
| soup | very many possible things at places, each a word of 16 bits: `has soup[word]` |
| substance | one place of a row that lies at places: `food[2]` |
| gene | what a cell inherits |
| carried | what a cell has or remembers, as opposed to its genes |
| energy | the first amount that a cell `has`, whatever its name is in the laws. It lies beside its place and speed, everything else that is carried in a list of its own |
| tie | another cell that a cell remembers: `remembers front cell` |
| rule, `Num` | the calculation for one cell or one square, as a graph. A `Num` is a number in it that is only known while the world runs |
| pass | one run over all cells or all squares. In a step: `ask` (what does everybody want?), `live`, `split` (births), `change` and `spread` (places) |
| lane | what WebGPU calls an invocation: one of the many that work at the same time. One lane does one cell |
| wish | how much of something a cell wants to take. What it gets is known when all have asked |
| luck | random numbers. They come from the seed, the step, and the key of a cell or the number of a square, never from the order in which things are worked out |
| kin | an angle that daughters inherit almost unchanged, so that relatives look alike |
| room, most, fits | for how many cells the laws have room; how many there can be by chance; for how many this card has memory |
| form | the lists that a state of a world has to have. `lies` says where their numbers are on the card |
| still | cells with many genes (128 or more) keep their places in memory; all others are sorted every 16 steps by where they are |
| births, past | instead of all genes, a state can hold the births that lead to its cells, and under which laws they happened |
| dish | one of many small worlds side by side in one large one, for thousands of trials at once |
| mark | the first 16 digits of a state's checksum. `test/marks.json` holds those that have to come out |
| closed world, the books | a world in which nothing comes from outside and nothing is lost, so all of it together has to stay the same |

## The tests

`npm test` runs all worlds and more than a hundred small texts, and compares what comes out with `test/marks.json`, to the last bit. As long as that stays the same, everything that was ever proven about a text still holds. Only what is new or different has to be proven: `node test/marks.ts --note` does that and writes it down. It works out steps a second time straight from the laws (`test/meaning.ts`), without any of the programs, compares the card with one made of software (`src/software.ts`), where every calculation is defined to the last bit, and does the books of closed worlds. If a change is meant to change what laws mean, `VERSION` in `src/version.ts` goes up by one, and CHANGELOG.md says what is different.

- `npm run prove` proves all texts again, about a second for each.
- `node test/speed.ts LAWS.logos OTHER.logos STATE.safetensors` measures how much longer a step takes under other laws.
- `npm run page` shows a page that finds out whether a browser and its card compute the same as all others; `test/deno.ts` does so for Deno.
- Under Linux the card doesn't check some calls, because that takes much time on NVIDIA cards. If you change programs there, use `CHECKED=1 npm test`.
- If a computer has several cards, `CARD=NAME` chooses one of them, by a part of its name, for the tests as for `logos`. With `CARD=none` it says which ones there are.
- `npm run test:no-card` runs those that need no graphics card, which is more than half of them.
