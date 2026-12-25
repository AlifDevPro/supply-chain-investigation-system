/** Icon colors. Decorative identity only: every colored icon sits next to a text label. */
export type Hue = "blue" | "green" | "amber" | "violet" | "rose" | "teal" | "orange";

export const HUE_TEXT: Record<Hue, string> = {
  blue: "text-hue-blue",
  green: "text-hue-green",
  amber: "text-hue-amber",
  violet: "text-hue-violet",
  rose: "text-hue-rose",
  teal: "text-hue-teal",
  orange: "text-hue-orange",
};

/** Tinted circle or tile behind an icon. */
export const HUE_TILE: Record<Hue, string> = {
  blue: "bg-hue-blue-bg text-hue-blue",
  green: "bg-hue-green-bg text-hue-green",
  amber: "bg-hue-amber-bg text-hue-amber",
  violet: "bg-hue-violet-bg text-hue-violet",
  rose: "bg-hue-rose-bg text-hue-rose",
  teal: "bg-hue-teal-bg text-hue-teal",
  orange: "bg-hue-orange-bg text-hue-orange",
};
