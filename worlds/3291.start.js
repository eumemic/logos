// Every cell has a lock of its own, and can eat a germ that differs from it in one of the lowest five bits.
export default {
  side: 512,
  cells: 120,
  rest: 200,
  cell: {
    energy: 0.6,
    lock: ({ random }) => Math.floor(32 * (1 + random())),
    eats: ({ cell, random }) => cell.lock ^ (1 << Math.floor(5 * random())),
  },
};
