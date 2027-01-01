# Changes

What is different for those who use Logos. If the same laws, state and seed come out differently than before, it is said here, and the version of the laws (`logos --version`) goes up. Only for a fault that no world at [logos.garden](https://logos.garden) depends on it doesn't: a new version refuses all states with births from the one before.

## Not released yet

- **A running world can go back:** `const kept = world.keep()` keeps what is there on the card, without a stop, and `world.back(kept)` lets the world go on from there, to the last bit, as often as one likes. `kept.there` says whether it is there: not if the card had no room for it, or the world none for all its cells. And `world.turn` says whether the world goes on with the new laws.
- `world.state()` gives back what was there when it was asked for, also if the world goes on meanwhile. Until now it could be a few steps later.
- A `world.turn` that is refused leaves an earlier one alone that is still being prepared. And whoever may change their mind until its programs are ready gives it a second argument: `world.turn(compiled, () => stillWanted)`.

## 0.3.1, December 2026

All worlds at [logos.garden](https://logos.garden) come out as before, to the last bit.

- **Laws with many rows, or with long ones, come out the same on Apple's cards as everywhere else.** If a cell or a place worked with more than about 64 numbers in rows at once, or with a row of more than 32, some of them could be 0 there: `tied[k]` was nobody although there was somebody. The cause is a fault of Apple's compiler (seen on an M4 with macOS 27.0). Programs go around it now, on Apple's cards and wherever a browser doesn't say whose card it is. With many long rows a step can take longer there, about a tenth in the worlds online that have them; for most laws it makes no difference. No world at logos.garden was hit.
- **Words count as numbers wherever numbers are asked for:** as senses of a net, `think with 4 units about signs, says push`, and in sums over others, `sum(other.door & 3)`. And `signs.next` and `signs.before` work for rows of words. Until now this was accepted, and then no card took the program.
- What is set below `dies when` is about whoever dies. Until now it was set for all other cells, too. (No world at logos.garden sets anything there.)
- `child.tied[2] = me` can stand below `child.tied = nobody`, and so with everything that is remembered: all of a row is set to one thing, and then one place to another.
- One place of a row that is written out, `m = [a, b, c]` and `m[0]`, takes no loop any more. Laws in which that happens often have much shorter programs (world 3388 a third of what they were) and start sooner.
- If nothing limits how much comes of something that fades by 100% in each step, the message says how to tell that it is only a mark: `has kind worth 0, fades 100%`.
- `logos check` has no note any more about cells that neither divide nor die, because whoever leaves out both means it.

## 0.3.0, December 2026

All worlds at [logos.garden](https://logos.garden) come out as before, to the last bit.

**30 of the 48 functions are now said in Logos itself.** The [guide](guide/laws.md) has their lines, and says which functions are the core of the language. A few things work now that were refused:

- **Whom another cell remembers:** `front.back` is another cell, and `front = front.front` hands a tie on. It is nobody if it is the cell itself that asks, or somebody more than 8 squares away from it.
- **Rows of cells:** `remembers tied[4] cell`. `tied.energy` is what each of them has, `sum(tie(tied))` adds up a function over all of them, `count(tied)` is how many there are, and `tied.energy -> energy at ...` takes from each.
- **An arrow to all squares around:** `water -> water(there) at 20% * max(level - level(there), 0), there within 1`. It stands for one arrow to each of them, up to 8 squares away, for places and for what cells give. What goes where is worked out only once, by the square that gives it. So eight arrows are one now, faster than before, and matter stays protected by `kept` where one had to add up by hand.
- **Places know in the same step what their neighbours work out:** `rich(1, 0)`, a formula looked at on another square, can depend on luck now, and can go through many squares itself, `sum(crowd(there), there within 2)`. Each square works it out once and tells all who ask. So neighbours know each other's luck, and places can look farther than 8 squares in one step, `crowd(8, 0)`. Lenia with a radius of 13 squares is 2.2 times as fast with that, and Flow-Lenia 4.7 times.
- **What isn't there needn't be said.** Laws can do without a part `cell`, if places change by themselves, or without `place`, and cells without `divides when`. Then nothing is worked out for it, and it takes no memory. (A recipe needs no `cells` then, and a state without places says in its head how large it is, `side`.) Ten worlds at logos.garden have a part `cell` that does nothing. Without it the same comes out of them, 1.2 to 4 times as fast.
- **Where a cell stands on its square:** `here` is the way there from the middle of it. So `there - here` leads from the cell to the middle of another square, `sum(other(1, 0).here)` tells where others stand, and `speed = (1, 0) - here` goes to the middle of the next square. Until now cells had to remember it themselves.
- **What goes to another square can depend on luck,** and on the words in a soup: `food -> food(1, 0) at floor(0.1 * food + random())`.
- **One place of a row can be set:** `habit[kind] = 1`, `tied[0] = met`, `child.tied[0] = me`.
- `(a, b)` can be made of two rows: a row of directions, as `direction(taste)` is one already.
- Functions can take a soup: `rest(s, w) = sum(s) - s[w]`.
- `near(r)`, `there within r` and `0..n` can use what a function gets, or a name of a number, as long as it is known.
- `sum(soup)` is all that is in a soup. It can be used at places, and so can `besides`.
- 0 beside a direction is none in sums, too: `way + 0`.

**Taken out: amounts with an angle,** `has nest[angle]`, and `heading`. Three plain amounts say the same: `has nest[3]`, and `-> nest at 0.1 * fit(skin, (0..2) / 3)`. How they are read stands in the [guide](guide/advice.md), under "A scent with a direction". No world at logos.garden had one.

And three things are refused that meant nothing, or something else than it seemed:

- `count(taste)`, for a row of numbers: that added them up. `count(taste > 0)` is right.
- `mix(speed, 1, 10%)`, between a direction and a number.
- `limit(v, w)` and `mix(v, w, u)` with a direction in the place of the last number.

Formulas in `place` are worked out only once while laws are read, however often others use them. Some laws that were refused because too much had to be worked out are fine now.

A world that runs takes over knobs (`world.turn`) also if it needs less room with them. Until now it had to be opened anew.

Two faults are cured. No world at logos.garden depends on them:

- In `ore -> metals[kind](1, 0)`, if `kind` is another one on each square, the square that got it said which of the metals it was. Now the one that gives it does.
- A formula means the same within a sum over others as anywhere else. With `crowd = sum(other.energy)` in `cell`, `sum(other.teeth / crowd)` was refused, and with a row it could be something else than meant. Until now that only worked with a name below `each step`.

The bits of words, `door & mask`, `|`, `<<` and `>>`, stand in the guide now.

## 0.2.1, December 2026

All worlds come out as before, to the last bit.

- `world.state()` stays small after somebody has turned a knob: it goes on holding births instead of all genes. Until now a world whose cells have large nets could take hundreds of megabytes from then on.
- A state has the knobs of the moment that it shows, also if somebody turns one before `world.state()` has given it back.

## 0.2.0, December 2026

**Laws no longer say where a knob stands. The state does.** So whoever turns a knob has another state of the same laws, and not other laws. All worlds come out as before, to the last bit, but texts, recipes and states of version 0.1 have to be changed:

- Laws only say between which numbers a knob can stand, and what it does: `knob upkeep from 0.002 to 0.1  # what living costs in a step`. A value there is refused, and the message says how to write it. `check` has a note for each knob of which nobody says what it does.
- A recipe has `"knobs": { "upkeep": 0.02 }`, or `"2%"`.
- States are files of version 2. They say where the knobs stand, and those of version 1 are refused. The seed belongs to the state now, so its mark depends on the seed and on the knobs, too: all marks are others than before. `plain(file)` leaves the seed in it.
- `compile(laws, state)` or `compile(laws, recipe)` takes the knobs from there; the option is called `knobs`, not `set` any more. In what comes out, `knobs` says where they stand, and `ranges` where they can, with their remarks. `change`, `differences` and `tryOut` know nothing of knobs any more.
- `logos check LAWS RECIPE`, or with a state, says whether the two fit together. `--set` is for `start`, too, and no longer for `change`.

What is new:

- `author Ada Lovelace` says who has written the laws. `compiled.authors` has the names.
- `mark(laws)` and `checksum(laws)`: 16 or 64 digits that are the same if two texts say the same to a world. Remarks, authors and needless spaces don't count. `bare(laws)` is what is left without them.
- A bracket that stands on a line of its own, by chance right below the end of a name, doesn't belong to that name any more.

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
