// 8 preset muted swatches offered everywhere an opportunity's color band is
// picked. Kept in one place so the grid's inline picker and the "New
// opportunity" dialog stay in sync.
//
// Each swatch carries a human-readable `name` alongside its `hex` value —
// the pickers show the name (in the accessible label / tooltip) instead of
// a raw hex code, since "Navy" means something to a staffer and "#2c3e50"
// doesn't.
export type OpportunityColor = { name: string; hex: string };

export const OPPORTUNITY_COLORS: OpportunityColor[] = [
  { name: "Navy", hex: "#2c3e50" }, // muted deep navy (default — matches the site accent)
  { name: "Midnight", hex: "#10203a" }, // deep navy (darker variant, distinct from the accent)
  { name: "Indigo", hex: "#3b5bdb" },
  { name: "Purple", hex: "#9c36b5" },
  { name: "Green", hex: "#2f9e44" },
  { name: "Blue", hex: "#1971c2" },
  { name: "Pink", hex: "#e64980" },
  { name: "Slate", hex: "#495057" },
];
