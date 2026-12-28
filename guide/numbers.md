# Numbers

A world is the same on every device, bit by bit. That is not how graphics cards work by themselves: they may round differently, calculate in another order or in two steps at once, drop very small numbers, and their division, roots and sines differ in the last digits. After a few hundred steps, two cards would show different worlds.

So the last stage of the compiler (`src/exact.ts`) rewrites every program such that only one result is possible. It assumes one thing of a card: that a single `+` or `*` of two numbers with 32 bits is rounded to the nearest one, and of two that are equally near to the even one. All cards do that. Everything else is made of it:

- Every result goes through a step that no compiler can see through, so nothing is fused or reordered.
- What comes out of a product is 0 if it is smaller than 1e-30.
- Division, roots, `exp`, `log`, `sin`, `cos`, `tanh` and angles are our own, made of `+`, `*` and bits.

That makes worlds up to 18% slower, most of them by a few percent.

## What that means for laws

- Numbers have 24 bits, about seven digits: `0.1 + 0.2 = 0.3` may be false.
- Whole results are exact: `6 / 3 = 2`, `mod(9, 3) = 0`, `sqrt(49) = 7`. (Up to 4095 for divisors and roots; beyond that the last digit can be off.)
- Dividing by 0 gives 1e30 or -1e30, the root of a negative number is 0, and `log` of 0 is -69. There is no infinity, and nothing that is no number.
- Genes have 11 bits: 0.3 becomes 0.30005. They lie within -8 and 8, or the bounds that you give, and those below 0.00006 are 0. An angle is never 1: that is a full turn, 0.
- Words have 16 bits. `door << 2` loses what goes beyond them.
- What moves between cells and places does so in 65,536ths. Traces that are smaller get lost, except for what is `kept`: that is rounded up or down by chance, so nothing is lost on the average. On a square no more than 32,767 of one thing can move in a step.
- `random()` has 24 bits, and is never 1: `floor(4 * random())` is 0, 1, 2 or 3.
- All chance comes from the seed, the time, and the `key` of a cell or the number of a square, not from the order in which things are worked out. So it makes no difference in which order the cells of a state are written.

## Where that has been tested

`test/marks.json` holds what comes out of all worlds in this repository after 1, 10, 100 and 300 steps. The same comes out on an Apple M4 with three different compilers (Chrome's, Safari's and wgpu's), on an iPhone, and on a card made of software, in which every calculation is defined to the last bit (`src/software.ts`). A Pixel 10a and an NVIDIA A5000 agreed with them in the version before this one, which had another division.

`npm run test:card` compares your own card with the one made of software. `npm run page` shows a page that does the same in any browser.
