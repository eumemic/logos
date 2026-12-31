# How to write laws

The laws of a world are a text. They say what lies at places, what cells have, inherit and remember, and by which rule they live. These are complete:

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

Laws say nothing about how a world begins: how large it is, what lies where, and what the first cells are like stands in a [state](states.md). The same laws hold for every state that fits to them.

Remarks begin with `#`. Blocks are made by indenting with spaces. A line that is indented further than the one before continues it.

`logos check FILE.logos` says what is wrong and in which line, and what a state of this world needs. (What the words mean is only looked at once every line can be read, so more may come after the first mistakes are gone.) What it calls a `note` is no mistake: these laws hold, but perhaps they say something else than was meant. More examples are in `worlds/`: 3290 (places with a law of their own: snow that melts and freezes), 3286 (hunters, shells and reefs), 3289 (a small net), 3291 (a soup of germs), 3267 (nests and carriers), 3266 (matter that is kept). [advice.md](advice.md) has numbers to begin with, and what others have learned while writing worlds.

## Two kinds of things: places and cells

The world is flat, made of squares, and wraps around at its edges. **Places** are its squares, **cells** live on them; many can be on the same square. Each has amounts, so much grass or so much energy, and a law that knows only what is near: nobody looks or reaches farther than 8 squares. All cells live by the same rule at the same time; what makes them differ is what they inherit.

You choose all names. The language knows nothing about food, energy or scent.

A world can do without one of the two. Without a part `cell` places change by themselves, as in worlds of chemistry, and nothing is worked out that would only be about cells. Without `place` cells have nothing but each other. And what cells don't do needn't be said: without `divides when` nobody is born, and without `dies when` nobody dies.

## Two kinds of statements: `=` and `->`

`x = ...` says what a number is.

`food -> energy at 0.1` says what becomes of an amount. **Only arrows change amounts, and nothing appears unless an arrow says so.** (Besides that, what lies at places can fade and spread, and a cell that divides gives half of everything away.)

```
food -> energy at 0.1 * food                    # a tenth of the food on my square becomes my energy
food -> energy + 40% waste at 0.1 * food        # 40% becomes waste. What stands without a number gets what is left over: 60%
stone -> 70% energy at 0.2 * stone              # 30% are lost
energy -> nothing at 0.01                       # what living costs
energy -> scent at 0.02                         # I put something down where I am
energy -> scent(-2 * unit(speed)) at 0.02       # two squares behind me
red + light -> 1 green + energy at 0.1 * red    # both are used up, one of each; what is left over after 1 green is energy
-> scent at 0.1                                 # out of nothing: it has nothing on its left. Cells can only do that with what is worth nothing
meal: food -> energy at 0.1 * food              # `meal` is how much it really was
ore -> load                                     # without `at`: everything
```

- **An arrow can't make more than it takes, and nothing is worth nothing.** So energy and matter can't come about by accident, nor on purpose: out of nothing cells can only make things that are declared as worth nothing (`has scent worth 0`), and of these nothing of worth can ever be made. They are there to be sensed. All that feeds anybody comes from outside, at places (`-> grass at 0.01` below `place`), and there it needs a limit.
- If one thing is worth more than another, say so where it is declared: `has food worth 2.5`. Without that everything is worth 1.
- All arrows of a step happen together at its end. Until then every amount is what it was at the beginning of the step, and so is all that is known of other cells. What is set with `=` is new at once: from the next line on `fear` is what it has been set to, and every formula that depends on it changes with it.
- Nobody gets more than there is, and in company everybody gets less: it is as if cells came to a square one after the other, and each took the same part of what is left. Ten that each want 10% leave 35%, and ten that each want 0.5 of 10 get 0.4. (`meal` says how much it really was.) What a cell has itself, and what it gets in this step, it pays out in the order in which its arrows are written.
- An arrow without `at` takes everything: of what a cell has also what it gets in this step, and at a place all but what its other arrows bring. So below `place` `heat -> nothing` and `-> heat at 5` leave 5.
- An amount below 0 counts as 0.
- What stands behind `at` is an amount, not a share: a tenth of the grass is `10% * grass`.

## Places

```
place
  has grass                                     # an amount on every square
  has stone      fades 0.02%                    # so much of it is gone after a step
  has scent      worth 0, fades 10%, spreads 40%      # only there to be sensed, so cells can make it out of nothing. So much of it goes over to the squares around in a step (up to 400%)
  has food[4]    fades 1%, spreads 24%          # a row of four: food[0] to food[3]
  has matter[red, green, blue]  kept            # a row whose places have names, matter[red]; `kept`: it only moves, nothing of it fades or gets lost
  has soup[word] fades 0.1%, spreads 50%        # very many different things: each is a word of 16 bits
  rich = 0.5 + 0.5 * sin(2 * pi * x / side)     # a formula. x and y: how far from the middle of the world, in squares
  -> grass          at 0.01 * rich * (1 - grass)      # what comes from outside. It needs a limit: 0.1 * grass alone would grow for ever
  -> food           at 0.01                     # so much of each food
  scraps -> grass   at 0.01 * scraps            # places can change things by themselves, too
  if stone > 1                                  # and decide
    stone -> scraps at 0.1 * stone
  scent -> scent(1, 0)  at 20% * scent          # and pass something on to another square: a wind from the left
  scraps -> scraps(there)  at 1% * scraps, there within 1.5      # or to all squares around
```

**To all squares around**, for places and for cells: `water -> water(there) at 20% * max(level - level(there), 0), there within 1` is a river, with `level = height + water`. It stands for one arrow to each square that is no farther away than that, the own one among them. `there` is the way to it, so each can get something else: `energy -> scent(there) at 0.01 / (1 + length(there)), there within 3`. If all of them together want more than there is, each gets the same part of what it wants, and without `at` everything is shared out evenly. `random()` in it draws anew for each of them.

**What the neighbours work out.** A formula can be looked at on other squares, too: `rich(1, 0)` is what it gives on the next square to the right, from what lay there when the step began. If that takes long, each square works it out only once and tells all who ask, in the same step. So a formula can go through many squares and be looked at from many others: with `crowd = sum(grass(there), there within 8)` places see 16 squares far, by `crowd(8, 0)`, and `sum(crowd(there), there within 2)` is no trouble. And neighbours know each other's luck: with `lot = random()` both of them know whether `lot + lot(1, 0) < 0.3`. (Cells can look at formulas elsewhere, too, but not at what a place draws by lot.)

A thing that fades by 1% and gets 0.01 in every step gathers up to 1. What spreads by more than 80% does so in several rounds, and some of it comes back: with `spreads 100%` 29% stay on the square.

## Cells

```
cell
  has energy                                    # amounts: only arrows change them. The first one is what most cells live on
  has shell
  inherits teeth                                # a number; now and then it changes when it is copied, by up to 0.3, more often by little than by much (see `mutation`)
  inherits greed within 0 to 0.1 by 0.02        # it can't leave these bounds (without them: -8 to 8), and changes by up to so much. Small numbers need a small `by`, or they jump from one end to the other
  inherits taste[food]                          # one for each food
  inherits jobs[4][swim, bite]                  # a table: here a row for each of four kinds. jobs[kind] is a row, and jobs[kind][bite] a number in it
  inherits skin angle                           # 0 to 1, a full turn, and 1 is 0 again; it drifts slowly
  inherits kind whole within 0 to 5             # whole numbers, which change by one
  inherits door word                            # 16 bits; now and then one of them changes
  inherits climbs whole within 0 to 1 changes 0.01%      # how often it changes when it is copied, if not like the others
  remembers fear                                # a number that is set with `=` and kept from step to step
  remembers awake flag                          # yes or no
  remembers home direction                      # two numbers, home.x and home.y
  remembers guest word                          # 16 bits
  remembers coat angle                          # a number like any other; only `show` treats it as an angle
  remembers front cell                          # one particular other cell
  hunter = sigmoid(4 * teeth)                   # a formula: can be used everywhere in `cell` and `show`
  nice(d) = sum(taste * food(d))                # a function. What it gets can be anything, also what lies at places: rich(g) = g + g(1, 0)

  each step
    ...
  divides when energy > 1 and shell > 0.5
  dies when energy = 0
```

**What a cell knows:** what lies on its own square (`grass`), what lies elsewhere (`grass(1, 0)`: one square to the right; `grass(2 * unit(speed))`: two ahead), what it has, inherits and remembers, its `speed` and `age`, where on its square it stands (`here`), how many `others` are on its square, or on another one (`others(1, 0)`), and how many are `near(2)`, within two squares, sums over those on its square (`sum(other.energy)`), and how much they have taken from it (`lost(energy)`).

**Sums over the squares around**, for cells and for places: `sum(grass(there), there within 5)` adds up what lies on all squares that are no more than 5 away, the own one among them. `there` is the way to the one whose turn it is, so squares can count differently: `exp(-length(there)) * grass(there)`, `if cross(speed, there) > 0 then others(there) else 0`, or `there * grass(there)`, which points to where more is. How far has to be known before, 8 at most. It takes time: within 2 there are 13 squares, within 5 there are 81, within 8 there are 197.

**Where a cell stands** it only knows from the middle of its own square: `here` is the way from there, (0.5, 0) at the right edge. So `there - here` is the way from the cell itself to the middle of another square, and `energy -> scent(there) at 0.01 * exp(-length(there - here)^2), there within 3` puts something down around where it really is, not around its square. `front.here` and `sum(other(1, 0).here)` say the same of others, each on its own square. And `speed = (1, 0) - here` goes to the middle of the next square: that is how cells stay on a grid.

**Rows** are calculated as a whole: `taste * food` multiplies place by place, `sum(taste * food)` adds up. `0..3` is the row 0, 1, 2, 3, and `[0.1, 0.5, 2]` one that you write out: `-> scent at 0.1 * fit(skin, (0..3) / 4)` puts down something of each of four scents. `if 0..3 = kind then 1 else 0` is 1 at the place of my kind. A place that depends on something, `food[kind]`, is made a whole number that lies in the row. `food.next` is the same row one place further, `food.before` one place back: `food -> food.next at 10% * food` makes food 1 out of food 0, food 2 out of food 1, and what the last one gives is lost.

What a cell remembers as a row is set as a whole, `habit = 0`, or in one place, `habit[kind] = 1`.

Two rows in round brackets are a row of directions: `sum(taste * ([1, 0, -1, 0], [0, 1, 0, -1]))`.

The names of places belong to their row: with `has food[red, blue]` and `has store[red, blue]` there are `food[red]` and `store[red]`. Without such a row in front, as in `work[red]` with `work = share(taste)`, a name can only be used if it is the same place in all rows. `food[0..2]` is a part of a row, and an arrow between parts stands for one arrow for each place: `food[0..2] -> 90% food[1..3] + energy at 0.1 * food[0..2]`.

**Moving:** `speed = 0.3 * toward(grass)`: a direction, in squares a step. It is kept until something else is said.

**Dividing:** everything a cell has is halved, the daughter remembers what her mother does, inherits her genes with small mistakes, and begins half a square away. What is to be different stands below, indented:

```
  divides when energy > 1
    energy -> child.energy at 30% * energy      # she gets less
    child.way = random()                        # she remembers something else
    away = 2 * direction(way)                   # she begins somewhere else
```

A gene can be set in the same way, `child.teeth = 0.5 * teeth`, and is then copied without mistakes. Without `child.` it is about the mother: `fear = 0` is new for her, and her daughter remembers what was before.

**Dying:** what a cell still has is lost, unless arrows below say where it goes: `shell -> stone`.

## What happens in a step

1. Two of each square meet. All cells look at the world as it is, and live: what stands below `each step` is worked out, and all arrows happen together. Then `dies when` is asked, with the amounts that a cell has now.
2. Those that go on living move by their `speed` and are one step older.
3. `divides when` is asked, where they are now. New cells can't do anything before the next step.
4. `time` goes on by one. (So at places it is 1 in the first step, and never 0.)
5. Places change: what cells have taken is gone, and of what is left so much fades as is said; what cells have given is added; then the arrows in `place` happen, all together; then things spread. (By its name alone a place sees what lies on it by then, so of something that `fades 100%` only what cells have just given. What lies on other squares, `grass(1, 0)`, and what sums over the squares around add up, the own one included, is what lay there when the step began. So are formulas on other squares.)

## Others

Of all others on a square a cell only knows sums. (A single one it can know better, see below.) They can take from each other, too:

```
other.energy -> energy + 40% scraps   at 10% * bites * fit(teeth, other.skin) * other.energy
other(ahead).energy -> energy         at 10% * bites * other.energy        # with ahead = 1.5 * unit(speed)
other.store -> store                   at 10% * other.store                 # a row: so much of each of its places
crowd = sum(other.energy)
```

`other.x` is what each of the others has, inherits or remembers, `other.speed`, `other.age` and `other.here` too. How much is taken can depend on both sides as long as it can be added up: products and sums, angles (`fit(a, b)`: 1 if they are the same, 0 if opposite; `fit(a, b)^4` is choosier), rows (`sum(teeth * other.smell)`), and comparisons of few whole numbers (`if other.kind < kind then ...`). A maximum or an absolute value of something that depends on both can't, and no factor may be below 0. Nobody loses more than it has, and what one loses the others get.

`other(1, 0).x` is what those have who are one square to the right, and beside it just `other` stands for the same ones. A number for each of the others can have a name, too: `bites = 10% * fit(teeth, other.skin)`, and then `other.energy -> energy at bites * other.energy`, or `sum(bites)`. `lost(energy)` says how much the others have taken from me. Nobody can give something to a single other cell, only put it down for all, or let the other one take it.

## One particular other cell

In every step two cells of each square meet, drawn by lot: `met` is the one that I meet, if any. And a cell can remember others, each under a name of its own:

```
cell
  remembers front cell                            # one other cell, or nobody
  remembers back cell
  remembers mark word
  tie(who) = 0.3 * (distance(who) - 1) * toward(who)      # toward it, if it is more than one square away, or away from it

  each step
    if met and met.mark = mark                    # all is known of it: what it has, inherits and remembers, and its formulas
      met.energy -> energy at 10% * met.energy    # and what it has can be taken
    speed = tie(front) + tie(back)

  divides when energy > 1 and not back
    child.front = me                              # mother and daughter hold on to each other
    back = child
    child inherits 50% from met                   # so many of her genes come from there, the others from her mother
```

With `front = met` a cell holds on to somebody else, and with `front = nobody` it lets go. (It also does if it meets nobody, so ask `if met` before.) It is only one cell, so amounts and conditions can be anything here. All that is known of it is as it was at the beginning of the step, and 0 if there is nobody: `met.energy < 1` is true for all who are alone, `met and met.energy < 1` isn't. If several take from the same one, each gets its share; an arrow without `at` takes everything. Whoever has died or is more than 8 squares away is forgotten. Of a crowd only two meet in a step, so for what many do at once there is `other`.

Whom that one remembers is known, too: `front.back` is another cell, and `front = front.front` hands a tie on. It is nobody if it is the cell itself that asks, or somebody more than 8 squares away from it. So `if front.back` asks whether there is a third one.

Whoever holds on to several remembers a row of them, `remembers tied[4] cell`. That is a row like any other: `tied[0]` is one of them, `tied.energy` what each of them has, and what is said of one cell can be said of all at once, `sum(tie(tied))`. `count(tied)` is how many there are. An arrow takes from each of them: `tied.energy -> energy at 5% * tied.energy`.

```
    tied = if distance(tied) > 2 then nobody else tied              # lets go of those who are too far away
    if met and count(tied) < 4
      tied[best(if tied then 0 else 1)] = met                       # the first free place
```

`child inherits` deals out whole genes, of a table each row by itself, of a net each unit with all that it hears; mistakes happen as always. From somebody who has died in this step nothing is inherited.

## Decisions

```
    if energy < 0.3 and scent > 0.5
      speed = 0.4 * toward(scent)
    else if awake
      food -> energy at 0.1 * food
    else
      speed = (0, 0)

    every 10 steps                              # each cell at its own time
      home = mix(home, (0, 0), 10%)

    pull = if hungry then 1 else -1             # inside of a calculation
```

Below `place`, `every 10 steps` comes for all squares at once. Cells that are to do something together ask `if mod(time, 10) = 0`.

`and`, `or`, `not`, `<`, `<=`, `=` (or `==`), `!=`, `yes`, `no`. True counts as 1 where a number is wanted. Powers are written `x^2`. For the bits of words there are `door & mask`, `door | mask`, `door << 2` and `door >> 2`.

## A small net that decides

```
    think with 8 units
      about grass(left), grass(right), slope(scent), energy, 1
      says turn, push, tone[4]
    speed = 0.5 * sigmoid(push) * direction(way)
```

`about`: anything the cell knows; numbers, rows, directions. `says`: names for what comes out; these are plain numbers without bounds, so squeeze them: `sigmoid(push)`, `tanh(turn)`, `softmax(tone)`. The weights are inherited without being mentioned. The units keep their values from step to step, so a net remembers. Give it a constant 1 as one of its senses. For directions let it say how strongly it wants to go somewhere: `speed = 0.3 * tanh(to_grass * toward(grass) + to_scent * toward(scent))`. Where numbers differ by powers of ten, their logarithm is easier to sense: `log(0.01 + scent)`.

A net has 32 units at most, and all nets of a cell together 16,000 connections: units * (senses + units + outputs). Mind the memory: each takes 2 bytes in every cell. From about 1,000 on it also takes much more time, and fewer cells fit on a phone. If the cell needs what the net says later on, for example when it divides, let it remember it: `remembers ready`, and then `says ready`.

## Soups: very many different things

```
place
  has soup[word]  fades 0.1%, spreads 50%, worth ones(word)      # each word of 16 bits is a thing of its own; here a word is worth as much as it has bits
cell
  inherits door word
  each step
    soup[door] -> 1 soup[without(door, bit(3))] + energy   at 20% * soup[door]      # one bit is taken off, and its worth is mine
    energy -> soup[door]                                   at 0.01
```

On a square there is room for 15 different words (or `holds 7`, `holds 31`), and what doesn't fit any more is lost. The word 0 is none. `soup[door]` is how much there is of one word, and `sum(soup)` of all together. An arrow takes or makes one word at a time. Only cells can make and use up words, places can't; what comes from outside needs an amount of its own. What has just been put in fades, too, so with `fades 100%` there is never anything. Below `place` a soup is seen as it is once all have taken and put in, and it has spread.

## Who belongs together

Two who meet can ask each other: `if met.mark = mark`. And those who belong together can have a word of their own, and put something down under it that nobody else finds:

```
place
  has purse[word]  fades 0.1%, spreads 50%
cell
  inherits mark word changes 0.1%
  each step
    energy -> purse[mark]    at 10% * energy              # everybody pays in
    purse[mark] -> energy    at 50% * purse[mark]         # and takes out, but only under the own mark
```

So a family shares what it has, and even those who can't eat live as well as the others. If there are 17 marks at most, one can also compare them: `if other.clan = clan then ...`.

## Walls

Nothing is solid by itself. Something becomes a wall if everybody minds it:

```
place
  has stone
  has food                                                # without `spreads`, which goes through everything
  open = if stone > 0.5 then 0 else 1
  food -> food(there) at 10% * open(there) * food, there within 1
cell
  each step
    aim = limit(jitter(), 0.9)                            # shorter than the wall is thick
    speed = if stone(aim) > 0.5 then (0, 0) else aim
  divides when energy > 1
    away = (0, 0)                                         # or a daughter could begin behind it
```

## Settings

```
world
  room = 1.5                                    # for how many cells there is room, on a square on the average
  mutation = 5% by 0.3                          # how often a gene changes when it is copied, and by how much
  swap = 2%                                     # in so many daughters two places of a row trade places, in all genes that have one for each (taste[food], greed[food], jobs[4][food]) together, and in nets: what they sense of them, and what they say about them
```

All of them can be left out, and `world` with them; then `room` is 1.5 (0.4 in a world with nets), `mutation` as it stands here, and nothing trades places. Where there is no more room, luck decides who can have a daughter. A good world never gets that far.

## Knobs, and who has written the laws

`knob upkeep from 0.002 to 0.1   # what living costs in a step` leaves a number open. Laws only say between which numbers a knob can stand, and what it does. Where it stands belongs to the [state](states.md), like all else in which two worlds with the same laws can differ; in a recipe that is `"knobs": { "upkeep": 0.02 }`, or `"2%"`. So knobs can be turned while a world runs, by a search or by a slider on a page, and the laws stay the same.

Every other number is a constant: it stands in the laws, and whoever changes it writes other laws. So make a knob only of what is worth turning, and say behind it what it does. Whoever sees the slider sees nothing else.

`author Ada Lovelace`, at the very left, says who has written the laws, one name on each line. It changes nothing in the world. Whoever makes laws out of others leaves the names that are there, and adds their own.

Remarks, authors and needless spaces don't count when two texts are compared: they are the same laws if they say the same to a world, and then they have the same `mark(laws)`, 16 digits that `logos check` tells, too.

## How much there can be

Laws are refused if there is no end to them in practice:

- if a compiler would need more than about a second for them, or more than 200,000 expressions, 50,000 different calculations or 600,000 characters of programs come of them. That happens when formulas use other formulas again and again, because these are worked out anew each time;
- if more than 1,000 calculations need each other one after the other;
- if each square had to write down more than 256 numbers for the squares around it. An arrow of places to all of them, `there within 1.5`, takes one for each square to which something else goes, and for each place of a row. A formula that others look at takes one, too, or one for each place of a row, if it goes through many squares or depends on luck. If such formulas look at each other's in turn, `crowd` at `rich(1, 0)`, and `rich` at `level(1, 0)`, they may do so 16 times over;
- if a graphics card would have to go through more than 500 billion statements in one step, with as many cells as there is room for. A sum over the 197 squares of `near(8)` counts for each of them, and each cell counts. So on little ground there can be more for each cell than on much. For one cell or one point of what `show` says it may be 50,000.

Most of the worlds that there are stay far below: on 512 x 512 squares they need less than 40 milliseconds, 260,000 characters and 90 billion statements. The largest one needs 450 billion.

## What is worth looking at

`show` has nothing to do with the laws of a world. It only says what one should see; which colours that gets isn't said. `cells by hunter` (now: blue is little, then green, yellow, red), `cells by skin, hunter` (an angle goes around all colours; a second thing makes cells paler), `cells by speed`. `places by grass, stone` is the ground below them, and `glow by heat` something that shines; both are bright where there is about 1 of it. Take a share of it if it is too bright: `places by grass / 4`. In the pictures that Logos draws itself, the first of the places is green, the second brown, the third blue and the fourth violet; in a row each place has a colour of its own, from all around the circle. Without it, or with `cells by kin`, cells are coloured by kinship: relatives look alike.

## Words

<!-- words -->
| Always there | |
| --- | --- |
| `speed` | how a cell moves: a direction, squares a step (at most 8); it is kept until something else is said |
| `age` | how many steps a cell has lived |
| `others` | how many other cells are on the same square; others(1, 0): on the one to the right; near(2): within 2 squares |
| `time` | how many steps the world has made |
| `side` | how many squares the world has along each side |
| `x` | in `place`: how far right of the middle of the world, in squares |
| `y` | in `place`: how far below the middle, in squares |
| `pi` | 3.14159 |
| `mutation` | how often a gene changes when it is copied (0 in a run without mutations) |
| `met` | the one other cell that a cell meets in this step, if any |
| `nobody` | no cell: front = nobody |
| `me` | the cell itself, for a daughter who is to remember her mother: child.front = me |
| `there` | in a sum over the squares around, and in an arrow to all of them: the way to the one whose turn it is; sum(grass(there), there within 5) |
| `here` | where on its square a cell stands: the way there from the middle of it, from (-0.5, -0.5) to (0.5, 0.5); so `there - here` is the way from the cell to the middle of another square |

| Core functions | |
| --- | --- |
| `min(a, b, ...)` | the smallest; of a single row its smallest number |
| `max(a, b, ...)` | the largest; of a single row its largest number |
| `exp(x)` | e to the power of x |
| `log(x)` | the natural logarithm |
| `sin(x)` | x in radians |
| `cos(x)` | x in radians |
| `tanh(x)` | from -1 to 1, for any x; of a direction: the same direction, never longer than 1 |
| `floor(x)` | the next whole number below |
| `mod(a, b)` | what is left when a is divided by b |
| `sum(row)` | all numbers of a row together; sum(other.energy): of all other cells on the square; sum(grass(there), there within 5): over the squares around |
| `best(row)` | the place of the largest number in a row; best(row, 5): 5 if none is above 0 (without that, 0) |
| `angle(v)` | the angle of a direction, from 0 to 1 |
| `distance(front)` | how far away a single other cell is, in squares; 0 if there is nobody. (Between two directions it is length(v - w).) |
| `smooth(grass)` | what lies at places, worked out from the four nearest squares instead of only one; slope and toward do that by themselves |
| `random()` | a number from 0 to 1, each time another one; random(4): a row of 4 |
| `whole(x)` | x as a word of bits, what is behind the point is cut off |
| `ones(word)` | how many of its bits are set |
| `lost(energy)` | how much of it others have taken from the cell in this step |

| Functions made of others | |
| --- | --- |
| `clamp(x, low, high)` | x, but not below low and not above high |
| `mix(a, b, t)` | a if t is 0, b if t is 1, and in between; numbers or directions |
| `abs(x)` | x without its sign |
| `sqrt(x)` | the square root, 0 for x below 0 |
| `sigmoid(x)` | from 0 to 1, for any x; 0.5 at 0 |
| `round(x)` | the nearest whole number |
| `sign(x)` | 1, -1 or 0 |
| `count(taste > 0)` | for how many of a row it is true |
| `share(row)` | each number as a share of all together |
| `softmax(row)` | shares that are 1 together, the larger the larger a number is |
| `length(v)` | how long a direction is |
| `limit(v, most)` | the same direction, but not longer than most |
| `unit(v)` | the same direction with the length 1 (or none, if it has none) |
| `dot(v, w)` | how far one goes along the other; dot(v, v) is the length squared |
| `cross(v, w)` | above 0 if w lies to the one side of v, below if to the other |
| `direction(angle)` | of length 1; angles go from 0 to 1 for a full turn |
| `turned(v, angle)` | a direction, turned by an angle (0.25: a quarter) |
| `slope(grass)` | the direction in which there is more of it, the longer the steeper; for anything that depends on places. slope(grass, 3) compares places 3 squares away |
| `toward(grass)` | the same with the length 1; toward(front): the direction in which a single other cell is |
| `chance(10%)` | true in so many cases |
| `bell()` | a random number around 0, mostly between -1 and 1 (normally distributed) |
| `jitter()` | a random direction, mostly shorter than 2 |
| `fit(a, b)` | how well two angles fit: 1 if they are the same, 0 if they are opposite |
| `lowest(word)` | the place of the lowest bit that is set (0 to 15; 32 if there is none) |
| `highest(word)` | the place of the highest bit that is set (32 if there is none) |
| `bit(k)` | the word in which only the bit at place k is set (0 to 15) |
| `xor(word, word)` | the bits in which two words differ; xor(w, bit(k)) turns one over |
| `without(word, bits)` | a word without these bits |
| `near(2)` | how many other cells there are on one's own square and on those around it that are no farther away than 2 (8 at most) |
| `besides(soup, words)` | how much there is of everything in a soup except these words; besides(soup(1, 0), words): one square to the right |

This is what the functions made of others mean, in Logos. Whoever wants one that is a little different takes its line and gives it another name.

```
# Numbers
clamp(x, low, high) = min(max(x, low), high)
mix(a, b, t) = a + (b - a) * t
abs(x) = max(x, -x)
sign(x) = if x > 0 then 1 else if x < 0 then -1 else 0
round(x) = floor(x + 0.5)
sqrt(x) = x^0.5
sigmoid(x) = 1 / (1 + exp(-x))

# Rows
count(row) = sum(if row then 1 else 0)
share(row) = row / max(sum(row), 0.000000001)
softmax(row) = share(exp(row - max(row)))

# Directions
dot(v, w) = v.x * w.x + v.y * w.y
cross(v, w) = v.x * w.y - v.y * w.x
length(v) = sqrt(dot(v, v))
unit(v) = if length(v) > 0.000001 then v / max(length(v), 0.000001) else (0, 0)
limit(v, most) = v * min(1, most / max(length(v), 0.000000001))
direction(angle) = (cos(2 * pi * angle), sin(2 * pi * angle))
turned(v, angle) = (v.x * direction(angle).x - v.y * direction(angle).y, v.x * direction(angle).y + v.y * direction(angle).x)
fit(a, b) = 0.5 + 0.5 * cos(2 * pi * (a - b))

# What lies around
slope(grass, far) = ((smooth(grass(far, 0)) - smooth(grass(-far, 0))) / (2 * far), (smooth(grass(0, far)) - smooth(grass(0, -far))) / (2 * far))    # slope(grass) is slope(grass, 1)
toward(grass, far) = unit(slope(grass, far))    # toward(grass) is toward(grass, 1), and it finds what is a thousand times less steep, too. toward(front), to a single other cell, is core
near(r) = sum(others(there), there within r)
besides(soup, word) = sum(soup) - soup[word]    # or several words

# Luck
chance(p) = random() < p    # in a row each number has its own luck
bell() = sqrt(-2 * log(1 - random())) * cos(2 * pi * random())
jitter() = sqrt(-2 * log(1 - random())) * direction(random())

# Words of bits
bit(k) = 1 << k
without(word, bits) = word & xor(bits, 0xffff)
xor(a, b) = whole(a + b - 2 * (a & b))
lowest(word) = if word = 0 then 32 else ones(xor(word, whole(word - 1))) - 1
highest(word) = if word = 0 then 32 else count(word >= (1 << (0..15))) - 1
```
<!-- end of words -->
