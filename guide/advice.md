# Advice for those who write worlds

## Numbers to begin with

- A source gives 0.005 to 0.03 a step and square. Living costs 0.005 to 0.03. So a square feeds one cell, more or less: at most `source * squares / upkeep` cells can live.
- A cell takes 5% to 30% of what lies on its square. It divides at an energy of 1 to 3, and has less than that at the beginning.
- Signals are worth nothing: `has scent worth 0`. `fades 10%, spreads 40%` reaches one or two squares, `fades 1%, spreads 80%` about five, `fades 0.5%, spreads 300%` about twelve.
- Speeds of 0.1 to 1 square a step.
- On 512 x 512 squares, 1,000 to 10,000 cells at the beginning.

## Trying a world out

    logos try NAME.logos NAME.start.json --side 256 --steps 20000

It lets the world live and looks at it eight times. Below `step` and `cells` stands how much there was on the average of everything that the laws declare: of each amount on a square, of what cells have, inherit and remember, and in the last column how much cells differ in it. Look there first when something doesn't work (is there any grass?), and to see what evolution does: a gene that stays where it began, as far apart as at the beginning, doesn't matter to anybody.

Then the world lives once more without anything that comes from outside. There all have to die out, or they live on something that they make out of nothing. In the end it says PASSED, or FAILED and why. PASSED only means that the world works: that its cells live on what comes from outside, and neither die out nor stand at the limit of their room. Whether it is worth watching you have to see for yourself. The picture shows the eight moments, and below them four times a close look at where most cells are, 20 steps apart, so that one can see how things move.

`--side` makes a world of another size from the same recipe, with as many cells on a square as before: 5,000 cells on 512 x 512 squares become 1,250 on 256 x 256. `--at 500,1000,1500` looks at other moments, `--seed 2` begins otherwise, `--set upkeep=0.02` turns a knob.

To keep what has proved itself, write into the recipe where the knobs stand. Lines of the laws can be changed from outside, too:

    logos change NAME.logos --line "energy -> scent at 0.1 => energy -> scent at 0.2" > OTHER.logos

`--line` puts one line in the place of another. The old one has to be a whole line that is there only once; spaces and remarks don't count. Without a new one it is taken out. What comes out is a text like any other.

## How to say what can't be said at once

Nobody knows what is far away, and `met` is somebody on the same square. What is needed beyond that can be made of what there is.

**One number for the whole world.** What hops 8 squares in each step is the same everywhere before long. Put something down, and it tells all others how much of it there is:

```
place
  has heads  worth 0, spreads 50%
  heads -> heads(8, 0)  at 20% * heads
  heads -> heads(-8, 0) at 20% * heads
  heads -> heads(0, 8)  at 20% * heads
  heads -> heads(0, -8) at 20% * heads
```

If each cell gives it 1 once, there are `heads * side^2` cells. That is right to 1% after `side^2 / 80` steps: 50 with 64 squares along each side, 800 with 256, and 3,200 with 512.

**Farther than 8 squares.** Places add up what lies around them, and others add that up. This reaches 13 squares, and what is near counts more:

```
place
  around = sum(grass(there), there within 5) / 81
  far = sum(around(there), there within 8) / 197                      # places can do both in one step
```

Cells come before places in a step, so for them it has to be put down, and is one step old:

```
place
  has around  worth 0, fades 100%
  -> around at sum(grass(there), there within 4) / 49
cell
  remembers far
  each step
    far = sum(around(there), there within 8) / 197
```

If it has to be exact, each place can add up for others what lies on their far side, a sixth of the circle for each of six. World 3374 does so, and reaches 13 squares.

**An amount that is set, not changed.** Let it fade away and put down what is to be there: `has state worth 0, fades 100%`, and `-> state at next`. What was there before is `state(0, 0)`, on the own square, too. (`state -> nothing` and `-> state at next` do nearly the same. But then what was there is added and taken away again, and the last digit gets rounded.)

**One cell on each square, and neighbours that meet.** Split the world into pairs of squares that touch, in another way in each step, and let one of each pair go over to the other. Then `met` is the neighbour. Whoever meets nobody knows that the other square is empty, and that nobody else can want it:

```
place
  has column  worth 0, fades 100%                                    # cells can't know x and y, only what lies there
  has row     worth 0, fades 100%
  -> column at 1 + floor(x + side / 2)                               # (0: in the first step nobody knows it yet)
  -> row    at 1 + floor(y + side / 2)
cell
  remembers home direction                                           # the way back to my own square
  # Eight ways to split the world. All have to take the same one, so it is made of the time
  split(t) = floor(8 * mod(abs(sin(1.7 * mod(t, 99991) + 0.3)) * 7919, 1))
  across(t) = if split(t) < 2 then (1, 0) else if split(t) < 4 then (0, 1) else if split(t) < 6 then (1, 1) else (1, -1)
  visits(t, h) = column(h) > 0 and mod(if split(t) >= 2 and split(t) < 4 then row(h) else column(h), 2) = mod(split(t), 2)
  each step
    beside = if length(home) > 0.5 then (0, 0) else -1 * across(time)   # the other square of my pair, seen from where I am
    now = if time > 1 and not met and chance(20%) then beside else home      # which square is mine from now on: here some move to an empty one
    home = if visits(time + 1, now) then -1 * across(time + 1) else (0, 0)
    speed = now - home
```

A daughter gets the empty square in the same way, `child.home` with it. If a few on each square don't matter, `others` says in one word how full it is.

**Others where they really are.** Of others a cell only knows sums over a square, and a square is coarse. If each says in which quarter of its square it stands, others are known to a quarter of a square, and what is done to them can depend on how far away they are:

```
cell
  quarter = if 0..3 = 2 * floor(2 * here.y + 1) + floor(2 * here.x + 1) then 1 else 0      # a row, with a 1 for the quarter in which it stands
  to_x(d) = d.x + (mod(0..3, 2) - 0.5) / 2 - here.x                                        # how far it is from me to the middles of the quarters of another square
  to_y(d) = d.y + (floor((0..3) / 2) - 0.5) / 2 - here.y
  seen(d) = if to_x(d)^2 + to_y(d)^2 <= 5^2 then sum(other(d).quarter) else 0
  each step
    crowd = sum(sum(seen(there), there within 6))                                          # so many are no more than 5 squares away
```

With `0..15`, `mod(0..15, 4)` and so on it is sixteen parts of a square.

**A scent with a direction.** Three amounts say where all of it points that lies on a square, however much that is: how much of it fits to no turn, to a third of one, and to two thirds. So a trail can say which way they went who have left it, and whoever smells only of its skin is known to its own kind:

```
place
  has trail[3]  worth 0, fades 5%, spreads 40%
cell
  inherits skin angle
  thirds(t) = fit(t, (0..2) / 3)
  points = 4 / 3 * sum(trail * direction((0..2) / 3))                # where all of it together points: the longer, the more there is and the more it agrees
  like(t) = 4 / 3 * sum(trail * thirds(t)) - sum(trail) / 3          # how much of it there is that fits to an angle, each counted with `fit`
  each step
    -> trail at 0.1 * thirds(angle(speed))
    speed = 0.3 * unit(points + 0.2 * jitter())
```

`2 / 3 * sum(trail)` is all of it. With `-> trail at 0.1 * thirds(skin)` cells leave the smell of their kind instead, and `toward(like(skin))` leads to where more of it is.

## What others have learned

- Worlds in which cells need each other die out at the beginning. More first cells help, or a little for those who are alone: `clamp(scent, 0.05, 1)`.
- What begins rarely (a fire, a plague, a new kind) makes large patterns, what begins often makes an even mixture.
- What grows out of itself (`-> grass at 0.01 * grass * (1 - grass)`) comes back slowly where it has been eaten, so cells have to move on; what falls evenly from the sky lets them stay.
- Few cells meet: where one is on a square on the average, half of them meet somebody (`met`) in a step, and of a crowd of ten only two. So a rate for each meeting is far less for each step, and what many do at once is said with `other`.
- Genes gather at their bounds, because what a mistake would carry beyond them ends there. If many stand exactly at 0 or at the top, give them more room, and see whether they go on.
- If a kind wins everywhere, let it pay for what makes it strong, or let the rare have it better.
- What pays if neighbours do something else makes an even mixture; what pays if they do the same makes countries with borders.
- Groups only form where a lone cell can hardly live. Endless straight fronts break up where the land has barren patches.
- Most worlds that fail die within the first 1,000 steps: the first cells eat everything bare at once. Fewer of them help, and food that can't be eaten to the last bit: `max(grass - 0.05, 0)`.
- A landscape made of waves has to fit into every side that you want to use, or it gets a seam: `sin(2 * pi * x / 128)` fits into 128, 256, 512 and so on.
- 20,000 steps are the beginning. Let a good world live for 100,000: does it still change?

## What makes a world worth watching

Something new keeps happening. One can tell things apart: different kinds, a skin and a core. The whole look of the world changes, more than once. Dull are an even carpet, a uniform swarm, chaos that looks like a fluid, and bodies that just stand there, however beautiful.

- **Few and simple laws.** All that is complex should come about by itself.
- **No law may know who is related to whom,** or what a body is.
- **What drives change:** matter that is finite and goes in circles, living off others (biting, stealing, living on waste), something that lasts longer than those who made it, prices that make it impossible to be good at everything, crowding that lets the rare win.
- If a world needs more energy, let more come from outside.
