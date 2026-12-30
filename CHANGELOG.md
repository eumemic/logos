# Changes

What is different for those who use Logos. If the same laws, state and seed come out differently than before, it is said here, and the version of the laws (`logos --version`) goes up. Only for a fault that no world at [logos.garden](https://logos.garden) depends on it doesn't: a new version refuses all states with births from the one before.

## 0.1.1, December 2026

Three faults are cured. Laws that met them come out differently now, though the version of the laws is still 1: all 137 worlds that have been posted at logos.garden come out as before, to the last bit.

- An arrow in `place` to a neighbouring square whose amount depends on `x` or `y` took a wrong position for squares beyond the edge, so matter came out of nothing there, or got lost.
- A soup without `spreads` spread by 50% a step. It stays where it is now, like everything else.
- `best(row, other)` gave 4294967296 for `best(row, -1)` if nothing in the row is above 0, and cut off what is behind the point. It gives back any number now.

Two kinds of laws that were refused with "The compiler has a fault here" are accepted: those that put a word into a soup which depends on whom the cell meets, and those that change one number of a row at places by numbers of a row with another length.

The guide says more about [what happens in a step](guide/laws.md), [how well what is `kept` is kept](guide/numbers.md), and what takes time.

## 0.1.0, December 2026

The first version that others can use: the language ([guide](guide/laws.md)), the program `logos`, the library for pages and for Node, and 28 worlds. Version 1 of the laws, version 1 of states. On npm it is called `@eumemic/logos`.

Whoever has installed it from GitHub before 30 December 2026 finds something new in it. All worlds stay the same; it is for those who open what strangers have made:

- Laws that would need very much memory or time are refused with a message, instead of keeping the compiler or the graphics card busy ([how much there can be](guide/laws.md)). None of the worlds that there are comes near these limits. `compile(laws, { effort })` allows less than usual, for servers that others send laws to, `check(compiled, state, { effort })` for the laws under which the births of a state have happened, and `picture(compiled, state, { effort, memory })` for pictures.
- Laws with signs that nobody sees (control characters, and those that turn the direction of writing) are refused. They could make a terminal do something, or let a line look different from what it says.
- Everything that can go wrong with laws, recipes and states is told as `Mistakes` or `Misfits`. If the compiler itself has a fault, the message says so.
- A name can be a word that JavaScript uses itself, such as `constructor`.
- A state holds births for 50,000 generations at most, and all genes from then on.
- Pictures of very many cells, seen from close by, no longer take seconds or minutes. `picture` only draws those that lie on top, and on a graphics card discs get no larger than `largestDisc(cells)`.
- `about.work`: so many statements a card goes through in a step of a full world, at most.
