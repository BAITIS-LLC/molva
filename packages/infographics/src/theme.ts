/** Same scene as the lesson player. Day aliases --night-sky to the light surface. */
/** CSS variables with hex fallbacks so Remotion (no app stylesheet) still paints the cards. */
export const THEME = {
  bg: "var(--night-sky, #0B0A1F)",
  card: "var(--night-sky, #0B0A1F)",
  border: "var(--hairline, #33306A)",
  text: "var(--on-night, #F3F1FF)",
  dim: "var(--on-night-muted, #A9A6CC)",
  muted: "var(--on-night-muted, #A9A6CC)",
  accent: "var(--mor, #3EC6CF)",
  violet: "var(--rani, #C2337E)",
  green: "var(--success, #1F8A4C)",
  orange: "var(--genda, #E8B84B)",
  blue: "var(--mor-bright, #3EC6CF)",
  font: "var(--sans, Mukta), system-ui, sans-serif",
} as const;
