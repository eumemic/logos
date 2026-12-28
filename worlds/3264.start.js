// The first cells have one to sixteen enzymes. Each takes one bit off a molecule that has this bit, and lacks up to two others.
const all = 0xffff,
  bit = (random) => 1 << Math.floor(16 * random());

export default {
  side: 1024,
  cells: 120000,
  rest: 5000,
  place: { heat: 12 },
  cell: {
    energy: 1.8,
    takes({ random }) {
      const many = 1 + Math.floor(16 * random());
      return Array.from({ length: 16 }, (_, k) => (k < many ? bit(random) : 0));
    },
    fits({ cell, random }) {
      const missing = () => (random() < 0.6 ? bit(random) : 0);
      return cell.takes.map((takes) => (takes ? all & ~(takes | missing() | missing()) : 0));
    },
    job: ({ cell, random }) => Math.floor(cell.takes.filter(Boolean).length * random()),
  },
};
