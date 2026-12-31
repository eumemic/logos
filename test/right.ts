// Small worlds, each with a few lines about something that the language can do. All of them have to be understood, to do what they mean, and to do the same on a card and on the processor.

/** A small world around a few lines: what stands in front, in `place`, in `cell`, in a step, below `divides when`, and what is to be seen. */
export interface Parts {
  top?: string;
  place?: string;
  cell?: string;
  step?: string;
  divides?: string;
  dies?: string;
  show?: string;
}
export const world = ({ top, place, cell, step, divides, dies = "energy = 0", show }: Parts): string =>
  [
    "# World 1. A test",
    top,
    "place",
    "  has grass fades 1%",
    "  has food[4]",
    "  has soup[word]  spreads 50%",
    "  -> grass at 0.01",
    place,
    "cell",
    "  has energy",
    "  inherits teeth",
    "  inherits skin angle",
    "  inherits door word",
    "  inherits taste[food]",
    "  remembers fear",
    cell,
    "  each step",
    "    grass -> energy at 0.1 * grass",
    step,
    "  divides when energy > 1",
    divides,
    `  dies when ${dies}`,
    show,
  ]
    .filter(Boolean)
    .join("\n") + "\n";

/** An amount that is worth nothing. */
export const SIGNAL = "  has scent worth 0, fades 10%";
/** A row of things that are worth more and more. */
export const DEAR = "  has things[3] worth [1, 2, 3]";

const PARTS: Record<string, Parts> = {
  // --- arrows
  "something kept, shared out": {
    place: "  has ore kept",
    cell: "  has load kept",
    step: "    ore -> (0.5 * sigmoid(taste[0])) load + ore at 0.1 * ore",
    dies: "energy = 0\n    load -> ore",
  },
  "a share and the rest": { step: "    grass -> energy + 40% food[1] at 0.1 * grass" },
  "a row": { step: "    food -> energy + 40% food.next at 0.1 * share(sigmoid(taste)) * food" },
  "two things used up together": { step: "    grass + food[0] -> 1 food[1] + energy at 0.1 * grass" },
  "out of a soup": { step: "    soup[door] -> 1 soup[without(door, bit(3))] + energy at 0.5 * soup[door]" },
  "a row of words as numbers": {
    cell: "  inherits doors[4] word",
    step: "    fear = 0.0001 * (sum(doors) + max(doors) + sum([doors[0], doors[3]])) + share(doors)[1] + softmax(doors)[2]",
  },
  "everything else in a soup, elsewhere": {
    step: "    energy -> soup[door] at 0.05\n    fear = besides(soup(1, 0), door) + 10 * besides(soup(2 * unit(speed)), [door, 5])\n    speed = 0.3 * toward(besides(soup, door))",
  },
  everything: { step: "    grass -> energy" },
  "a row out of one thing": { step: "    energy -> food at 0.01 * softmax(taste)" },
  "a label": { step: "    meal: food[0] -> energy at 0.1 * food[0]\n    fear = 0.9 * fear + meal" },
  "labels everywhere": {
    place:
      "  has heat fades 10%\n  burnt: food[3] -> 50% heat at 0.1 * food[3]\n  -> heat at min(0.2 * burnt, 0.1)\n  has mark worth 0",
    step: "    bite: other.energy -> energy at 0.1 * other.energy\n    food[0] -> energy at 0.1 * food[0] * max(1 - bite, 0)\n    if bite > 0.01\n      fear = 1",
    divides: "    cost: energy -> nothing at 0.1\n    child.fear = cost",
    dies: "energy = 0\n    rest: energy -> grass\n    -> mark at 0.1 * rest",
  },
  "something at another place": { step: "    energy -> grass(-2 * unit(speed)) at 0.01" },
  "different worth": { place: "  has honey worth 5", step: "    honey -> energy at 0.1 * honey" },
  "so much of each": { place: "  has smells[3] worth 0\n  -> food at 0.01", step: "    -> smells at 0.1 * sigmoid(teeth)" },
  // --- worth
  signals: {
    place: SIGNAL,
    step: "    -> scent at 0.1\n    energy -> scent at 0.01\n    scent -> nothing at 0.1 * scent",
    dies: "energy = 0\n    -> scent at 1",
    divides: "    -> scent at 1",
  },
  "a signal beside something of worth": { place: SIGNAL, step: "    grass -> energy + 40% scent at 0.1 * grass" },
  "grass that grows out of itself, up to a limit": {
    place:
      SIGNAL +
      "\n  has water fades 1%\n  -> water at 0.01\n  -> grass at 0.06 * max(grass, 0.01) * (1 - grass / 20)\n  -> food at 0.02 * water / (1 + water) * max(1 - sum(food), 0)\n  -> grass at min(0.1 * scent, 0.02)\n  -> scent at 5 * grass",
  },
  "the next thing in a row, which is worth more: there is less of it": {
    place: DEAR,
    step: "    things -> things.next at 0.1 * things",
  },
  "the one before, which is worth less": {
    place: DEAR,
    step: "    things -> things.before at 0.1 * things\n    things -> energy at 0.1 * things\n    energy -> things at 0.01 * [1, 2, 0]",
  },
  "a name that has to do with looks": {
    cell: "  remembers colour",
    step: "    colour = mix(colour, taste[0], 10%)",
    show: "show\n  cells by colour",
  },
  kept: {
    place: "  has lime kept",
    cell: "  has shell kept",
    step: "    lime -> shell at 0.1 * lime\n    shell -> lime at 0.01 * shell",
    dies: "energy = 0\n    shell -> lime",
  },
  // --- others
  "a bite": { step: "    other.energy -> 60% energy + grass at 0.1 * sigmoid(teeth) * fit(skin, other.skin) * other.energy" },
  "a bite ahead": { step: "    other(unit(speed)).energy -> energy at 0.1 * sigmoid(teeth) * other.energy" },
  sums: { step: "    fear = sum(other.energy) + others" },
  "others on several squares": {
    cell: "  mass = sum(other.energy)",
    step: "    fear = sum(other(1, 0).energy + teeth * other(0, 1).age - other(0, 0).energy) + mass(-1, 0) + slope(mass).y",
  },
  "a sum of rows": { step: "    fear = sum(sum(taste * other.taste))" },
  "few whole numbers": {
    cell: "  class = clamp(floor(4 * energy), 0, 3)",
    step: "    other.energy -> energy at if other.class < class then 0.1 * other.energy else 0",
  },
  "rows of mine and theirs": {
    step: "    other.energy -> energy at 0.1 * sum(sigmoid(taste) * sigmoid(other.taste)) * other.energy",
  },
  "how much others have taken from me": {
    step: "    other.energy -> energy at 0.1 * sigmoid(teeth) * other.energy\n    fear = mix(fear, lost(energy), 10%)\n    if lost(energy) > 0.01\n      energy -> food[1] at 0.5 * lost(energy)",
    dies: "energy = 0 or lost(energy) > 0.5",
  },
  "nobody takes anything from me": { step: "    fear = lost(energy)" },
  "a number for each of the others": {
    step: "    bites = 0.1 * fit(teeth, other.skin)\n    strong = bites * other.energy\n    prey: other.energy -> energy at strong\n    fear = sum(bites) + prey",
  },
  "a row from others": {
    cell: "  has store[red, blue, green]",
    step: "    food[0..2] -> store at 0.2 * food[0..2]\n    bite: other(unit(speed)).store -> 80% store + grass at 10% * fit(skin, other.skin) * other.store\n    other.store -> store.next at 0.02 * [1, 1, 0] * sigmoid(teeth)\n    other.store[blue] -> energy at 0.01\n    other.store[best(taste[0..2])] -> store[red] at 0.05 * sigmoid(other.teeth)\n    fear = sum(bite) + lost(store)[red] + sum(sum(taste[0..2] * other.store))",
    dies: "energy = 0 or sum(lost(store)) > 2",
  },
  "how many others are near": {
    cell: "  remembers way direction\n  close = near(1.5)",
    step: "    fear = near(2) - near(1) + close(2 * unit(speed)) / 8 + near(5) / 100\n    way = slope(near(2), 3)\n    speed = 0.3 * unit(way + jitter())",
  },
  // --- single other cells
  "the one that is met": {
    cell: "  remembers awake flag\n  remembers way direction\n  inherits legs whole within 0 to 5\n  wet = grass > 0.5\n  crowded = others + sum(other.energy)\n  strong(x_) = x_ * sigmoid(teeth)",
    step: "    awake = energy > 0.5\n    way = speed\n    if met and met.door = door and met.legs < legs\n      fear = 5\n    else if met.awake and not met.wet\n      fear = met.age + met.fear / 2 + met.energy + met.crowded / 10 + met.legs + (if met.door & 3 = 2 then 1 else 0)\n    else if met\n      fear = fit(skin, met.skin) + sum(taste * met.taste) + met.taste[2] + met.taste[floor(4 * skin)] + met.speed.x + met.way.y\n    speed = 0.3 * jitter() + 0.1 * toward(met)",
    dies: "energy = 0 or met.energy > 3",
  },
  "a cell that is remembered": {
    cell: "  remembers boss cell\n  remembers rival cell\n  rich = energy / (1 + others)\n  pull(who, far) = (distance(who) - far) * toward(who)\n  chief = if boss then boss else rival",
    step: "    if not boss\n      boss = met\n    else if boss.rich < 0.2 or chance(2%)\n      boss = nobody\n    if met and chance(30%)\n      rival = if met.teeth > teeth then met else nobody\n    fear = distance(boss) + chief.energy + (if rival then rival.age else 0) + boss.speed.y\n    speed = 0.3 * pull(boss, 1) - 0.1 * pull(rival, 0) + 0.2 * jitter()",
    show: "show\n  cells by if boss then (if rival then 1 else 0.6) else 0",
  },
  "something from the one that is met": {
    cell: "  has store[red, blue, green]\n  gives = 0.2 * sigmoid(teeth)",
    step: "    food[0..2] -> store at 0.2 * food[0..2]\n    meal: met.energy -> 60% energy + grass at met.gives * met.energy\n    met.store -> store at 10% * fit(skin, met.skin) * met.store\n    met.store[red] -> energy at 0.05\n    met.store[best(taste[0..2])] -> 50% store[blue] at 0.1 * met.store[green]\n    met.store[0..1] -> store[1..2] at 5% * met.store[0..1]\n    fear = meal + lost(energy) + sum(lost(store))",
    dies: "energy = 0 or lost(energy) > 0.5",
  },
  "something from all, from one, and from another one at once": {
    cell: "  remembers boss cell",
    step: "    if not boss\n      boss = met\n    other.energy -> energy at 30% * sigmoid(other.teeth) * other.energy\n    met.energy -> energy at 0.5\n    if boss and energy < 1\n      boss.energy -> energy at 40% * boss.energy\n    fear = lost(energy)",
  },
  "something from the one that is met, by what a third one is like": {
    cell: "  remembers boss cell",
    step: "    if not boss\n      boss = met\n    met.energy -> energy at 0.2 * boss.energy + 0.05 * sigmoid(boss.fear - met.fear) * distance(boss)\n    fear = lost(energy) + 0.1 * age",
  },
  "everything that one has": {
    cell: "  has hoard",
    step: "    grass -> hoard at 0.05 * grass\n    if teeth > met.teeth + 0.5\n      met.energy -> 80% energy\n      2 met.hoard -> 2 hoard\n    met.hoard -> grass at 0.01",
    dies: "energy = 0 or lost(energy) > 0.1\n    hoard -> grass",
  },
  "what others know of others": {
    cell: "  remembers boss cell\n  wealth = energy + 0.1 * boss.energy + sigmoid(met.fear)\n  tied = if boss then 1 else 0",
    step: "    if not boss\n      boss = met\n    other.energy -> energy at 0.05 * sigmoid(boss.wealth) * other.energy\n    boss.energy -> energy at 0.05 * met.wealth\n    grass -> energy at 0.01 * met.wealth * grass\n    fear = 0.5 * tanh(sum(other.tied) + boss.tied + sum(other.wealth))",
  },
  "a net that senses another one": {
    cell: "  remembers boss cell",
    step: "    if not boss\n      boss = met\n    think with 6 units\n      about boss.energy, distance(boss), toward(boss), boss.taste, met.age, energy, 1\n      says push, turn\n    speed = 0.3 * sigmoid(push) * toward(boss) + 0.1 * tanh(turn) * direction(skin)",
  },
  "daughters and mothers who know each other": {
    cell: "  remembers front cell\n  remembers back cell\n  remembers third cell",
    step: "    speed = 0.2 * (distance(front) - 1) * toward(front) + 0.1 * jitter()",
    divides:
      "    if not back\n      child.front = me\n      back = if chance(80%) then child else met\n    else\n      child.front = back\n      child.back = nobody\n    child.third = if met then met else me\n    child.fear = distance(front) + met.energy\n    child.teeth = mix(teeth, met.teeth, 50%)\n    away = -0.5 * toward(front) + 0.1 * jitter()",
    show: "show\n  cells by front",
  },
  "is there a daughter, or her mother": {
    cell: "  remembers front cell\n  remembers back cell",
    divides:
      "    front = if chance(50%) then child else (if chance(20%) then nobody else met)\n    back = if front then met else child\n    if not back\n      child.fear = 1\n    if child and me\n      child.front = if chance(50%) then me else nobody",
  },
  // --- sums over the squares around
  "how many others are around, and on which side": {
    top: "knob sees from 1 to 6",
    cell: "  crowd = others",
    step: "    ahead = direction(skin)\n    right = sum(if cross(ahead, there) > 0 then others(there) else 0, there within sees)\n    fear = 0.1 * right - 0.02 * sum(others(there), there within sees) + 0.3 * others(1, 0) + 0.1 * others(1.5 * ahead) + sum(crowd(there), there within 1)",
    divides: "    away = 0.5 * unit(sum(there * grass(there), there within 1))",
    dies: "energy = 0 or sum(grass(there), there within 1) > 19",
  },
  "what lies around, weighed by how far away it is": {
    place: `${SIGNAL}\n  near_(v) = exp(-v * v / 4)\n  smell = sum(near_(length(there)) * scent(there), there within 4.5)`,
    step: "    energy -> scent at 0.1 * energy\n    speed = 0.2 * tanh(slope(smell)) + 0.1 * tanh(sum(there * (grass(there) - grass), there within 2))\n    fear = sum((grass(there) - smell)^2, there within 2) / 13 + smooth(smell(0.5, 0))",
    show: "show\n  cells by sum(grass(there), there within 1)\n  places by smell",
  },
  "rows, thirds of angles, and what others have, around": {
    place: "  has nest[3] worth 0, fades 10%",
    cell: "  thirds(t) = fit(t, (0..2) / 3)",
    step: "    energy -> nest at 0.01 * thirds(skin)\n    all = sum(food(there) * taste, there within 2)\n    grass -> energy at 0.02 * sigmoid(sum(all)) * grass\n    fear = sum(other(there).energy, there within 2) + sum(fit(skin, other(there).skin) * length(there), there within 1) + sum(sum(nest(there) * thirds(skin)), there within 1) + sum(food(there)[floor(length(there))], there within 1)",
  },
  "places that look around": {
    place:
      "  has moss\n  lie = sum(max(1 - length(there) / 3, 0) * moss(there), there within 3)\n  grass -> moss at 0.01 * grass * sigmoid(lie - 4)\n  moss -> moss(1, 0) at 0.01 * moss * sigmoid(sum(there.x * grass(there), there within 2))\n  food -> 1 food at 0.01 * food * sum(food(there), there within 1) / 9",
  },
  "something taken by what is around, and by whom one meets": {
    cell: "  has hoard\n  view = sum(others(there), there within 2)",
    step: "    grass -> hoard at 0.02 * grass * sum(others(there), there within 1)\n    met.energy -> energy at 0.01 * max(met.view * sum(others(there) * met.energy, there within 1), 0)\n    other.energy -> energy at 0.002 * max(sum(others(there), there within 1), 0) * other.energy\n    think with 3 units about sum(others(there), there within 2), sum(food(there), there within 1) says push\n    fear = met.view + sum(other.view) + tanh(push)",
  },
  "genes from two parents": {
    top: "world\n  mutation = 20% by 0.5\n  swap = 5%",
    cell: "  inherits jobs[4][food] within -2 to 2\n  inherits legs whole within 0 to 5\n  inherits signs[3] word",
    step: "    fear = jobs[1][2] + legs + ones(signs[1])",
    divides: "    child inherits 50% from met\n    child.skin = 0.5 * skin",
  },
  "genes from one who is remembered, now and then": {
    cell: "  remembers mate cell",
    step: "    if met.teeth > mate.teeth\n      mate = met\n    think with 4 units about grass, mate.energy, 1 says push, tone[2]\n    speed = 0.3 * tanh(push) * direction(skin)\n    mate.energy -> energy at 20% * mate.energy",
    divides: "    if mate.energy > 0.2\n      child inherits sigmoid(mate.teeth) from mate\n    child.mate = nobody",
    dies: "energy = 0 or chance(1%)",
  },
  "names like those for single others": {
    cell: "  remembers met\n  distance(v) = length(v) / 2",
    step: "    nobody = 0.1 * grass\n    me: grass -> energy at nobody\n    met = mix(met, me + nobody, 10%)\n    fear = distance(speed) + met",
  },
  // --- calculating
  "a condition with everything": {
    step: "    if energy > 1 and not (grass < 0.1 or 0 < fear < 1)\n      speed = (0, 0)\n    else if grass = 0\n      speed = 0.1 * jitter()\n    else\n      fear = 1",
  },
  "everything a cell knows": {
    step: "    fear = tanh(age / 50) + others + time / 1000 + ones(door) + lowest(door) + highest(door) + speed.x + angle(speed) + mod(time, 7) + sign(teeth) + round(energy) + best(taste) + count(taste > 0) + max(taste) + min(taste)\n    speed = mix(speed, turned(toward(grass), 0.25), 10%) + limit(slope(sum(food), 3), 0.2) + (0.1, 0) * bell()",
  },
  "a function": {
    cell: "  nice(d) = sum(taste * food(d))",
    step: "    speed = (nice((1, 0)) - nice((-1, 0))) * direction(skin)",
  },
  "what a function can get": {
    place: "  has nest[3]  worth 0, fades 5%, spreads 40%\n  -> food[3] at min(0.001 * sum(soup), 0.02)",
    cell: "  close(r) = sum(others(there), there within r) - near(r - 1)\n  steps(n) = sum(0..n)\n  rest(s, w) = sum(s) - s[w]\n  odd(n, a) = sum(n(0, 1)) - sum(n * fit(a, (0..2) / 3))",
    step: "    energy -> soup[door] at 0.02\n    -> nest at 0.1 * fit(skin, (0..2) / 3)\n    far = 2\n    fear = close(far) + steps(3) + rest(soup, door) + rest(soup(1, 0), 5) / 10 + odd(nest, skin)",
  },
  "directions out of rows, and 0 beside a direction": {
    cell: "  remembers way direction",
    step: "    ways = (taste, taste.next) * food + (0, taste)\n    way = 0.1 * sum(ways) - 0 + mix(way, 0, 90%)\n    speed = limit(way, 1)",
  },
  "two amounts": { cell: "  has hunger", step: "    energy -> hunger at 0.01" },
  "a slope of something calculated": { step: "    speed = tanh(slope(sum(taste * food), 2))" },
  "a slope of what was worked out before": { step: "    all = sum(food)\n    speed = toward(all)" },
  "a formula at another place": { place: "  rich = grass / (1 + grass)", step: "    fear = rich(1, 0)" },
  "several others in a row": {
    cell: "  remembers tied[4] cell\n  remembers front cell\n  remembers habit[food]\n  remembers name word\n  has hoard\n  pull(who) = if who then 0.2 * (distance(who) - 1) * toward(who) else (0, 0)\n  first = if tied[0] then tied[0] else front\n  rich = energy > 1",
    step: "    tied = if distance(tied) > 2 + teeth then nobody else tied\n    if met and count(tied) < 4 and max(if tied.name = met.name then 1 else 0) = 0\n      tied[best(if tied then 0 else 1)] = met\n    front = tied[3 * skin]\n    habit[floor(4 * random())] = 1\n    habit[2] = habit[1] / 2\n    tied.energy -> energy at 2% * (if tied.rich then 1 else [1, 0.5, 0, 0.25]) * tied.energy\n    fear = sum(tied.first.energy) + sum(tied.age) / 100 + (if tied[1].rich then 1 else 0) + sum(habit) + sum(grass(there) * max(tied.energy - length(there) * tied.teeth), there within 1)\n    speed = limit(sum(pull(tied)), 1) + 0.1 * jitter()",
    divides:
      "    child.tied[1] = me\n    child.name = whole(65535 * random())\n    child.habit[0] = 5\n    if not tied[2]\n      tied[2] = child\n    tied[3] = if tied[0] then tied[0].first else child",
    dies: "energy = 0 or count(tied.rich) > 3",
  },
  // (On an M4 these found 0 where something had been put before, or in the third one would with half of the cure: see src/apple.ts)
  "long rows of whole numbers": {
    cell: "  remembers tied[40] cell\n  signs = xor(door, whole(0..47))",
    step: "    tied[mod(age, 40)] = met\n    fear = (if tied[40 * skin] then 1 else 0) + signs[48 * skin] / 65536",
    divides: "    child.fear = signs[48 * skin] / 65536",
  },
  "the next word in a row, and the one before": {
    cell: "  inherits signs[4] word\n  remembers doors[4] word",
    step: "    doors = signs.next\n    fear = ones(signs.before[2]) + sum(signs.next & 255) / 256 + best(doors.before) + (if signs.next[3] = 0 then 1 else 0)",
    divides: "    child.signs = xor(signs.before, 5)",
  },
  "short rows of cells beside others": {
    cell: "  inherits plan[16]\n  remembers tied[6] cell\n  remembers friends[16] cell",
    step: "    tied[mod(age, 6)] = met\n    friends[mod(age, 16)] = met\n    k = 16 * skin\n    fear = (plan + 1)[k] + (plan * 2)[k] + (plan * plan)[k] + (if friends[k] then 1 else 0) + (if tied[6 * skin] then 2 else 0)",
  },
  "cells in a row, looked at in several ways": {
    cell: "  remembers tied[16] cell\n  inherits signs[16] word\n  remembers habit[16]",
    step: "    tied[mod(age, 16)] = met\n    think with 8 units about grass, energy, (0..15) / 8, 1 says push, turn, tone[4]\n    fear = tanh(turn) + besides(soup(1, 0), signs) + (if tied[best(habit.before)] then 1 else 0) + sum(if tied then sin(tied.energy) / (1 + distance(tied)) else 0) + (if tied[1] then 1 else 0)",
  },
  "words as numbers, in a net and in a sum over others": {
    cell: "  inherits signs[4] word",
    step: "    think with 4 units about signs.next, door, grass, 1 says push\n    fear = tanh(push) + sum(other.signs.next[0] & 255) / 256 + sum(other.door & 3)",
  },
  // (What stands in such a row isn't known before the world runs, though a reader knows it. Otherwise powers would be worked out in another way, and -1 would be refused as a place)
  "numbers in a row that is written out": {
    step: "    m = [energy, 2, -1, 1.5]\n    fear = (teeth - 0.5) ^ m[1] + (if m[2] >= 0 then taste[m[2]] else 0) + exp([0.9, energy][0]) + taste[m[3]]\n    n = if 0..3 = 1 then m[0] else m\n    fear = fear + n[1] + mod([time + 0.3, energy][0], 7)",
  },
  "where on its square a cell stands": {
    place: SIGNAL,
    cell: "  remembers seat direction\n  remembers front cell\n  edge = max(abs(here.x), abs(here.y))\n  quarter = if 0..3 = 2 * floor(2 * here.y + 1) + floor(2 * here.x + 1) then 1 else 0\n  beyond = sum(other(1, 0).quarter)\n  beside(who) = if who then who.here - here else (0, 0)",
    step: "    energy -> grass(there) at 0.01 * max(1 - length(there - here), 0), there within 1.5\n    -> scent(there) at 0.1 * exp(-length(there - here)^2), there within 2\n    seat = here\n    fear = sum(beyond * taste) + sum(other.edge) + length(beside(met)) + length(beside(front)) + length(sum(other.here))\n    front = if front then front else met\n    speed = if chance(50%) then (1, 0) - here else 0.3 * jitter()",
    divides: "    child.seat = here\n    away = -1 * here",
    dies: "energy = 0 or energy < 0.1 * here.x",
    show: "show\n  cells by edge, angle(seat)",
  },
  "whom another one remembers": {
    cell: "  remembers front cell\n  remembers back cell\n  remembers boss cell\n  remembers awake flag\n  has hoard\n  nearest = if front then front else back\n  far = distance(front.front)",
    step: "    if front and front.back\n      boss = front.back\n    else\n      boss = boss.boss\n    if met.front and chance(50%)\n      back = met.nearest\n    front = if front.front.front.energy > 1 then front.front else (if met then met else front)\n    front.boss.energy -> energy at 5% * front.boss.energy\n    fear = 0.1 * boss.boss.teeth + front.far + distance(back.nearest) + (if boss.front.awake then 1 else 0)\n    awake = not back.back\n    energy -> hoard at 0.01\n    speed = 0.2 * toward(front.front) + 0.1 * jitter()",
    divides: "    child.front = me\n    child.back = if front.back then front.back else met.front\n    boss = back.boss",
    dies: "energy = 0 or boss.front and boss.front.energy > 3",
  },
  "taking from the one that is met, by whom that one remembers": {
    cell: "  remembers front cell\n  has hoard",
    step: "    met.energy -> energy at 5% * (if met.front then 1 + sigmoid(met.front.teeth) else 0.5) * met.energy\n    met.hoard -> hoard at 0.1 * sigmoid(front.teeth - met.front.front.teeth) * distance(met.front) / 8\n    energy -> hoard at 0.02\n    fear = lost(hoard)\n    if met and chance(30%)\n      front = met.front\n    speed = 0.3 * jitter()",
    divides: "    child.front = me",
  },
  "names like functions, and x": {
    cell: "  inherits angle angle",
    step: "    slope = 0.1 * grass\n    x = slope + angle\n    fear = x + angle(speed)",
  },
  "words and bits": {
    cell: "  remembers guest word",
    step: "    guest = xor(door, bit(16 * random())) & 0xff | door << 2\n    fear = ones(guest) + lowest(guest >> 4) / 16 + (if guest = door then 1 else 0)",
  },
  "shifted bits at places": {
    place:
      "  has seen[4] worth 0, fades 100%\n  -> seen at ones(((0..3) * 5 << 2 | 3) >> (0..3)) / 8 + (floor(7 * grass) & 3) / 8",
  },
  "whole results": {
    step: "    fear = (if (6 * age + 6) / 3 = 2 * age + 2 then 1 else 0) + mod(time, 3) + floor(time / 7) + sqrt((age + 3)^2) + 41 * age / 41",
  },
  "places in rows that depend on something, even where there are none": {
    step: "    k = 9 * random() - 2\n    energy -> food[k] at 0.1\n    food[k + 1] -> energy at 0.05\n    grass -> food[best(taste, 7)] at 0.01\n    fear = food[k] + taste[best(0 * taste, 7)]",
  },
  "large and small numbers as words": {
    step: "    fear = ones(1e12 * (energy + 1) & 0xffff) + ones(-5 * energy | 1) + (1e6 * age & 7)",
  },
  "rows within rows": {
    step: "    three = [taste[0], taste[floor(4 * random())], food[2]]\n    fear = sum(three.next - three.before) + max(taste * (0..3)) + (if count(taste > food) > 0 then 1 else 0)",
  },
  "the same names in several rows": {
    place: "  has matter[red, green]\n  has light[green, red]  worth 0, fades 10%",
    cell: "  has store[red, green]\n  inherits likes[matter]\n  inherits tools[4][green, red, blue]",
    step: "    matter[red] -> store[red] at 0.1 * sigmoid(likes[green]) * matter[red]\n    -> light[red] at 0.1 * light(1, 0)[green] + 0.01\n    fear = tools[2][red] - likes[red] + sum(other.store[green])",
  },
  // --- places
  "parts of rows": {
    place:
      "  has forms[5] kept, worth [4, 3, 2, 1, 0]\n  down: forms[0..3] -> 1 forms[1..4] at 1% * forms[0..3]\n  forms[[0, 2]] -> forms[4](1, 0) at 0.5% * down[1] * forms[[0, 2]]",
    cell: "  has load[3] kept",
    step: "    meal: forms[0..3] -> 1 forms[1..4] + energy at 0.1 * sigmoid(taste) * forms[0..3]\n    forms[2..4] -> load at 0.02 * forms[2..4]\n    load[1..2] -> forms[3..4] at 0.1 * load[1..2]\n    fear = sum(meal) + meal[2]",
    dies: "energy = 0\n    load -> forms[2..4]",
  },
  "time in whole numbers": {
    place: "  every 3 steps\n    -> food at 0.1\n  if mod(5 - time, 7) = 0\n    -> grass at 0.1",
    cell: "  remembers shift",
    step: "    shift = floor(16 * skin)\n    fear = mod(time, 7) + mod(2 * time + shift, 5)\n    if mod(time + shift, 16) = 0\n      energy -> grass at 0.01",
    divides: "    child.teeth = mod(time, 3)",
  },
  "divided by nothing": {
    place: "  none = max(grass - 100, 0)\n  -> food at 0.01 * min(1, 1 + none / none)",
    step: "    fear = none / none + teeth / none + sum(food / (none * food)) / 1e30",
  },
  "a scent with a direction": {
    place:
      "  has nest[3]  worth 0, fades 10%, spreads 40%\n  has wind[3]  worth 0, fades 2%\n  -> wind at 0.01 * sum(nest) * fit(0.25, (0..2) / 3)",
    cell: "  remembers way direction\n  thirds(t) = fit(t, (0..2) / 3)\n  points(n) = 4 / 3 * sum(n * direction((0..2) / 3))\n  like(t) = 4 / 3 * sum(nest * thirds(t)) - sum(nest) / 3",
    step: "    -> nest at 0.1 * thirds(skin)\n    energy -> 0.5 wind(1, 0) + grass at 0.01 * thirds(angle(speed))\n    fear = like(skin) + sum(nest(0, 1)) - sum(nest(unit(speed)) * thirds(skin + 0.5))\n    way = points(wind)\n    speed = 0.3 * tanh(slope(like(skin)) + way) + 0.05 * jitter()",
    show: "show\n  cells by like(skin)\n  places by sum(nest), sum(wind)",
  },
  "if at places": {
    place:
      "  has heat fades 10%, spreads 40%, worth 0.1\n  if food[0] > 1 and heat > 1\n    burning = 0.5 * food[0]\n    food[0] -> heat at burning\n  else if time = 7\n    -> heat at 3\n  every 100 steps\n    if chance(0.1%)\n      -> heat at 30",
  },
  "conditions about rows": {
    place: "  -> food at if food > 0.5 and not food > 1 or food = 0 then 0.01 else 0.001 * max(1 - food, 0)",
  },
  "laws of places": {
    place:
      "  has seeds spreads 10%\n  seeds -> grass at 0.01 * seeds\n  rich = 0.5 + 0.5 * sin(2 * pi * x / side)\n  -> seeds at 0.01 * rich",
  },
  "water that runs wherever it is lower": {
    place:
      "  has height kept\n  has water kept\n  level = height + water\n  water -> water(there) at 10% * max(level - level(there), 0), there within 1.5",
  },
  "a wind": {
    place: "  grass -> grass(1, 0) at 0.1 * grass\n  food[0] -> food[1](0, -2) at 0.1 * max(food[0] - smooth(grass), 0)",
  },
  "neighbours that know each other's luck": {
    place:
      "  lot = random()\n  lots = random(4)\n  lucky = chance(30%)\n  kind = whole(4 * random())\n  way = floor(3 * lots) - 1\n  trades(d) = lot + lot(d) < 0.5\n  grass -> grass(there) at if trades(there) then 5% * grass else 0, there within 1\n  food[0..2] -> food[1..3] at 10% * food[0..2] * lots(0, 1)[1..3]\n  if lucky(1, 0) and not lucky(0, -1)\n    grass -> food[kind(1, 0)] at 10% * grass\n  food[3] -> food[0] at 10% * food[3] * lot(way[0], way[1])",
  },
  "what squares work out for each other, one after the other": {
    place:
      "  one = sum(grass(there), there within 1)\n  two = sum(one(there), there within 1)\n  pull = sum(there * grass(there), there within 1.5)\n  push = pull(1, 0) - pull(0, 1)\n  rise(f) = f(1, 0) - f(-1, 0)\n  grass -> food[0] at 0.001 * grass * max(two(1, 0) - one(0, 1) + rise(one), 0)\n  food -> food(there) at 1% * food * min(one(there), 1), there within 1\n  food[1] -> food[2](1, 0) at 1% * food[1] * min(length(push), 1) * random()",
  },
  "farther than 8 squares": {
    place:
      "  crowd = sum(grass(there), there within 8)\n  edge = abs(grass(1, 0) - grass(-1, 0))\n  grass -> food[0] at 0.0001 * grass * (crowd(8, 0) + crowd(-8, 0))\n  food[0] -> grass at 10% * food[0] * min(edge(8, 0) + edge(0, -8), 1)",
  },
  "a wind with luck": {
    place: "  grass -> grass(1, 0) at 0.1 * random() * grass\n  food -> food(0, 1) at floor(food + random(4)) / 4",
  },
  "a wind that depends on words, and sorts": {
    place:
      "  kind = floor(mod(x, 4))\n  grass -> grass(1, 0) at 0.1 * grass * soup[5] / (1 + sum(soup))\n  grass -> food[kind](0, 1) at 0.1 * grass",
  },
  "an arrow to all squares around": {
    place:
      "  weight(d) = max(1 - 0.4 * length(d), 0) / 4\n  grass -> grass(there) at 2 * grass * weight(there), there within 1.5\n  gone: food -> food(there) at [1, 2, 3, 4] * food * weight(there), there within 1\n  grass -> food[0] at 0.1 * min(sum(gone), 1) * grass",
  },
  "an arrow to all squares around, after others": {
    place:
      "  rain = sum(grass(there), there within 1.5)\n  grass -> grass(1, 0) at 30% * grass\n  grass -> grass(there) at 3 * grass * grass(there) / max(rain, 0.01), there within 1.5\n  grass -> food[0] at 50% * grass\n  food[0] -> grass(there) at 10% * food[0] * exp(-length(there)), there within 4",
  },
  "everything shared out, and something out of nothing": {
    place: `${SIGNAL}\n  food -> food(there), there within 1.5\n  if chance(2%)\n    -> scent(there) at 0.1 * exp(-length(there)), there within 3`,
  },
  "to some of the squares around, by luck": {
    place:
      "  beside(d) = length(d) > 0 and d.x * d.y <= 0\n  some(much) = floor(much + random())\n  grass -> grass(there) at if beside(there) then some(2 * grass) / 9 else 0, there within 1.5\n  food -> food(there) at 0.1 * random(4) * food, there within 1",
  },
  "to the squares around, into this and that": {
    place: `${SIGNAL}\n  has nest[3] worth 0, fades 10%\n  kind = floor(mod(x, 4))\n  grass -> 25% food[kind](there) + 25% food[there.x + 1](there) + 25% food[0](0, 1) + grass at 10% * grass * (1 + there.y), there within 1\n  food[0..2] -> food[1..3](there) at 1% * food[0..2], there within 1\n  grass + food[3] -> 1 food[2](there) + grass at 1% * grass, there within 1\n  -> nest(there) at min(grass, 1) / 10 * fit(angle(there), (0..2) / 3), there within 1`,
  },
  "what cells give to all squares around": {
    place: SIGNAL,
    cell: "  has load[food]",
    step: "    food -> load at 10% * food\n    load -> food(there) at 20% * load / (1 + length(there)), there within 1.5\n    energy -> 50% grass(there) + food[1] at 0.01 * others(there) * energy, there within 2\n    grass -> food[2](there) at 5% * grass, there within 1\n    -> scent(2 * unit(speed) + there) at if chance(50%) then 0.1 else 0, there within 1\n    speed = 0.3 * toward(scent)",
    divides: "    energy -> grass(there) at 2% * energy, there within 1",
    dies: "energy = 0\n    load -> food(there), there within 1",
  },
  "water that runs downhill": {
    place:
      "  has height kept\n  has water kept\n  down(x_, y_) = 0.1 * max(height + water - height(x_, y_) - water(x_, y_), 0)\n  water -> water(1, 0) at down(1, 0)\n  water -> water(-1, 0) at down(-1, 0)",
  },
  "an angle that is remembered": { cell: "  remembers coat angle", step: "    coat = 0.5", show: "show\n  cells by coat" },
  "rows whose places are exchanged": { top: "world\n  swap = 2%", cell: "  inherits hunger[food] within -4 to 1" },
  "tables whose columns or rows trade places": {
    top: "world\n  swap = 20%",
    cell: "  inherits hunger[3][food] within -4 to 1\n  inherits digests[food][2]\n  inherits turns_[food][food]",
    step: "    food -> energy at 0.1 * sigmoid(hunger[2] + digests[3][1] * turns_[1]) * food",
  },
  // --- genes, memory, division
  "a table of genes": {
    cell: "  inherits jobs[4][red, blue, swim, bite] within -2 to 2 by 1.5\n  inherits signs[young, old][3] word\n  remembers kind\n  work = softmax(3 * jobs[kind])",
    step: "    food[red] -> energy at 0.1 * work[red] * food[red]\n    other.energy -> energy at 0.1 * work[bite] * max(1 - other.work[bite], 0) * other.energy\n    if chance(5%)\n      kind = 5 * random() - 0.5\n    fear = jobs[floor(4 * skin)][swim] + ones(signs[old][kind]) + sum(other.jobs[floor(other.kind)][blue])",
    show: "show\n  cells by jobs[kind][bite]",
  },
  "all kinds of genes": {
    cell: "  inherits legs whole within 0 to 5\n  inherits a within 0 to 1\n  inherits b by 0.1\n  inherits c changes 1%\n  inherits d[3] angle\n  inherits e[food] word changes 2%",
    step: "    fear = legs + a + b + c + d[1] + ones(e[2])",
  },
  "all kinds of memory": {
    cell: "  remembers awake flag\n  remembers home direction\n  remembers guest word\n  remembers habit[food]\n  remembers way angle\n  remembers doors[3] word",
    step: "    awake = energy > 1\n    home = home + speed\n    guest = door\n    habit = mix(habit, food, 1%)\n    way = if awake then 0.5 else way\n    doors = [door, doors[0], guest]",
  },
  "a daughter": {
    divides:
      "    energy -> child.energy at 0.3 * energy\n    child.fear = 1\n    child.door = xor(door, bit(2))\n    fear = 0\n    away = 2 * direction(skin)",
  },
  "angles close to a full turn": {
    cell: "  inherits way angle changes 0%",
    step: "    energy -> food[floor(4 * way)] at 0.1",
    divides: "    child.way = 0.9999 + 0.0002 * random()\n    child.skin = -0.00001",
  },
  "a daughter's genes, set": {
    top: "world\n  mutation = 0%",
    cell: "  inherits legs whole within 0 to 5",
    divides:
      "    child.legs = legs + 9 * random()\n    child.teeth = 2 * teeth\n    child.skin = if chance(50%) then skin + 0.5 else skin",
  },
  "nothing changes but what the laws say": {
    top: "world\n  mutation = 0%",
    cell: "  inherits often changes 90%",
    divides: "    child.taste = taste.next",
  },
  // --- nets
  "a net": {
    step: "    think with 8 units\n      about grass, slope(grass), taste, energy, 1\n      says turn, push, tone[food]\n    speed = sigmoid(push) * direction(turn)\n    fear = best(tone)",
  },
  "a net now and then": {
    step: "    every 2 steps\n      think with 4 units about grass, energy says push\n    speed = push * direction(skin)",
  },
};
/** All of them: what it is about, and its text. */
export const RIGHT = Object.entries(PARTS).map(([what, parts]): [string, string] => [what, world(parts)]);
