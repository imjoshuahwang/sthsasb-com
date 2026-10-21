// 8 swatches offered everywhere an event's colour is picked. Each one is a
// Daisy token reference (defined in globals.css), so there is no raw colour in
// this file and the swatches always match the theme. The stored value is the
// `var(--token)` string; older rows that still hold a hex render unchanged
// because it is only ever used as a CSS background-color.
export type OpportunityColor = { name: string; value: string };

export const OPPORTUNITY_COLORS: OpportunityColor[] = [
  { name: "Meadow", value: "var(--primary)" },
  { name: "Forest", value: "var(--forest)" },
  { name: "Deep meadow", value: "var(--meadow-light)" },
  { name: "Daisy", value: "var(--daisy)" },
  { name: "Saints", value: "var(--saints)" },
  { name: "Brick", value: "var(--destructive)" },
  { name: "Stone", value: "var(--chart-3)" },
  { name: "Mist", value: "var(--chart-4)" },
];

export const DEFAULT_OPPORTUNITY_COLOR = OPPORTUNITY_COLORS[0].value;
