// The palette offered everywhere an opportunity's colour band is picked.
//
// Retuned to a single tonal family (all Open Color shade 7, so every swatch
// sits at roughly the same perceived lightness and chroma). The old set mixed
// a near-black slate with a bright amber and a mid pink, which is why the
// board read as a pile of unrelated stickers rather than a colour-coded
// schedule — the colours weren't wrong individually, they were wrong together.
//
// Twelve, laid out as a 6×2 grid, so the picker is a tidy block instead of a
// ragged row.
export const OPPORTUNITY_COLORS: string[] = [
  "#4263eb", // indigo — default
  "#1c7ed6", // blue
  "#1098ad", // cyan
  "#0ca678", // teal
  "#37b24d", // green
  "#74b816", // lime
  "#f59f00", // yellow
  "#f76707", // orange
  "#f03e3e", // red
  "#d6336c", // pink
  "#ae3ec9", // grape
  "#495057", // slate
];

export const DEFAULT_OPPORTUNITY_COLOR = OPPORTUNITY_COLORS[0];
