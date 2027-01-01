// Logos: worlds of artificial life as laws and states.
export { begin } from "./begin.ts";
export { change, differences } from "./change.ts";
export type { Change, Differences } from "./change.ts";
export { compile, Mistakes } from "./compile.ts";
export type { About, Compiled, CompileOptions, Thing } from "./compile.ts";
export { asNumber, written } from "./knobs.ts";
export type { Knobs, Range } from "./knobs.ts";
export { bare } from "./parse.ts";
export { bytesOf, check, checksum, isPlain, isSide, mark, Misfits, misfits, plain, read, write } from "./state.ts";
export type { Field, Kind, List, State } from "./state.ts";
export { picture } from "./picture.ts";
export type { PictureOptions } from "./picture.ts";
export { TooMuch } from "./graph.ts";
export { largestDisc, open } from "./run.ts";
export type { Kept, Options, View, World } from "./run.ts";
export { resized, start } from "./start.ts";
export type { Amount, One, Recipe } from "./start.ts";
export { VERSION } from "./version.ts";
