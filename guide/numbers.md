# Numbers

A world is the same on every device, bit by bit. That is not how graphics cards work by themselves: they may round differently, calculate in another order or in two steps at once, drop very small numbers, and their division, roots and sines differ in the last digits. After a few hundred steps, two cards would show different worlds.

So the last stage of the compiler (`src/exact.ts`) rewrites every program such that only one result is possible. It assumes one thing of a card: that a single `+` or `*` of two numbers with 32 bits is rounded to the nearest one, and of two that are equally near to the even one. All cards do that. Everything else is made of it:

- Every result goes through a step that no compiler can see through, so nothing is fused or reordered.
- What comes out of a product is 0 if it is smaller than 1e-30.
- Division, roots, `exp`, `log`, `sin`, `cos`, `tanh` and angles are our own, made of `+`, `*` and bits.

That makes worlds up to 18% slower, most of them by a few percent.

One more thing is only for Apple's cards, and for browsers that don't say whose card it is: Apple's compiler can lose numbers in long rows, so there programs are changed once more (`src/apple.ts`). The same comes out of them.

## What that means for laws

- Numbers have 24 bits, about seven digits: `0.1 + 0.2 = 0.3` may be false. They go up to 3e38, and what gets larger isn't the same on every card.
- `time` is such a number, too. From step 16,777,216 on it is only right to 2 steps, later to 4 and 8. `every 100 steps` and `mod(time, 100)` count in whole numbers and stay right, so for something that goes on for long write `sin(2 * pi * mod(time, 5000) / 5000)`.
- Whole results are exact: `6 / 3 = 2`, `mod(9, 3) = 0`, `sqrt(49) = 7`. (Up to 4095 for divisors and roots; beyond that the last digit can be off.)
- 0 / 0 is 0, and anything else divided by 0 is 1e30 or -1e30. The root of a negative number is 0, and `log` of 0 is -69. `exp(x)` stays the same from x = 60 on.
- Genes have 11 bits: 0.3 becomes 0.30005. They lie within -8 and 8, or the bounds that you give, and those below 0.00006 are 0. An angle is never 1: that is a full turn, 0.
- Words have 16 bits. `door << 2` loses what goes beyond them.
- What moves between cells and places does so in 65,536ths. Traces that are smaller get lost, except for what is `kept`: that is rounded up or down by chance, so nothing is lost on the average. On a square no more than 32,767 of one thing can move in a step, and a single cell that takes everything there is leaves a thousandth of it. What a cell wants is counted in 4,096ths of what lies there, rounded by chance: of 30,000 a wish for 0.03 is nothing in 996 of 1,000 steps and 7.3 in the others. That is right on the average, and not from step to step.
- What is `kept` stays the same to within rounding, which is some billionths of what lies on a square in each step. In a world that hardly changes the errors can all go the same way: then the whole grows or shrinks by a few thousandths in millions of steps. What comes from outside adds up exactly if it is made of few bits: 1/128 or 45/8192, not 0.0055.
- All things of a world spread in the same number of rounds, one for each 80% of what spreads most. So `spreads 40%` leaves 60% on a square, and 65% if something else spreads 100%.
- `random()` has 24 bits, and is never 1: `floor(4 * random())` is 0, 1, 2 or 3.
- All chance comes from the seed, the time, and the `key` of a cell or the number of a square, not from the order in which things are worked out. So it makes no difference in which order the cells of a state are written.
- A formula with luck in it (`ready = chance(5%)`) is the same wherever a cell uses it in `each step` and `dies when`, and drawn anew in `divides when`.

## What takes time

- What stands in an `if` is worked out for every cell, and thrown away where it doesn't apply. So something costly that a cell only does now and then costs as much as if it did it in every step. Only what stands below `divides when` is worked out for those alone who divide. In world 3348 whoever has two long texts to compare has a daughter for that, who dies at once, and so a step takes a fifth of the time.
- In a sum over the squares around, what depends on nothing but `there` is worked out once and for all: `exp(-length(there))` takes no time. With `floor`, `round`, `mod` or `angle` in it that isn't so, and the same sum has taken nine times as long: `cross((1, 0), there) >= 0` says which half of the circle it is just as well as an angle does.

## Where that has been tested

`test/marks.json` holds what comes out of all worlds in this repository after 1, 10, 100 and 300 steps. The same comes out on an Apple M4 with three different compilers (Chrome's, Safari's and wgpu's), on an iPhone, and on a card made of software, in which every calculation is defined to the last bit (`src/software.ts`). A Pixel 10a and an NVIDIA A5000 agreed with them in the version before this one, which had another division.

`npm test` says whether your own card computes the same as all others. `npm run page` shows a page that does the same in any browser.
