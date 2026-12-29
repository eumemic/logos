// Lets a world live on this computer's graphics card, and asks what evolution makes of a gene.
import { readFileSync, writeFileSync } from "node:fs";
import { compile, start, write } from "@eumemic/logos";
import { openHere, png } from "@eumemic/logos/node";

const laws = readFileSync(new URL("haste.logos", import.meta.url), "utf8"),
  compiled = compile(laws, { side: 256 }),
  state = start(compiled, { cells: 250, place: { grass: 0.1 }, cell: { energy: 0.5 } }),
  world = await openHere({ compiled, state, pictures: true });

for (let k = 0; k < 5; k++) {
  await world.go(1000);
  const { time, cells, lists } = await world.state(), // everything that is there now
    haste = lists["cell.haste"].data, // one number for each cell
    mean = haste.reduce((sum, h) => sum + h, 0) / cells;
  console.log(`step ${time}: ${cells} cells, haste ${mean.toFixed(2)}`);
}
writeFileSync("haste.png", png(await world.picture(800), 800, 800));
writeFileSync("haste.safetensors", write(await world.state())); // from here it can go on, anywhere
world.close();
