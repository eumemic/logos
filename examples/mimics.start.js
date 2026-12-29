// A recipe with a function: one of twenty first cells is a hunter
export default {
  side: 512,
  cells: 3000,
  place: { grass: 0.3 },
  cell: { energy: 0.5, hunter: ({ random }) => (random() < 0.05 ? 1 : 0) },
};
