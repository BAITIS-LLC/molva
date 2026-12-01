/**
 * R-4 regional presenter presets — a school or region picks how the
 * lesson presenter looks and behaves (clothing coverage, gesture energy,
 * background). Presets are data only: the render and the avatar package
 * consume the spec fields; the server stores the chosen preset id on the
 * course. Everything synthetic — no real-person likeness.
 */
export type GestureSet = "full" | "reduced";

export interface PresenterSpec {
  name: string;
  skin: string;
  hairColor: string;
  hairStyle: "short" | "bun" | "mohawk" | "bangs" | "none";
  accessory: "none" | "glasses" | "cap" | "star-pin" | "headphones";
  palette: string;
}

export interface PresenterPreset {
  id: string;
  name: string;
  spec: PresenterSpec;
  /** "full" = all [GESTURE] marks animate; "reduced" = subdued moves. */
  gestures: GestureSet;
  /** Named scene backdrop drawn behind the presenter. */
  background: "studio" | "classroom" | "library";
  /** Conservative-coverage flag for regions/schools that require it. */
  coverage: "standard" | "conservative";
  /** Optional head covering rendered on the presenter figure. */
  headCover: "none" | "scarf";
}

export const PRESENTER_PRESETS: readonly PresenterPreset[] = [
  {
    id: "neutral",
    name: "Нейтральный ведущий",
    spec: { name: "Ари", skin: "#F2C99B", hairColor: "#4A2F1B", hairStyle: "short", accessory: "none", palette: "#7A84FF" },
    gestures: "full", background: "studio", coverage: "standard", headCover: "none",
  },
  {
    id: "school-formal",
    name: "Строгий школьный",
    spec: { name: "Анна Полевая", skin: "#E8B98C", hairColor: "#2B2B2B", hairStyle: "bun", accessory: "none", palette: "#2E4A6B" },
    gestures: "reduced", background: "classroom", coverage: "standard", headCover: "none",
  },
  {
    id: "mena-conservative",
    name: "Сдержанный: закрытая одежда и платок",
    spec: { name: "Лейла", skin: "#E5B28A", hairColor: "#3B2A1E", hairStyle: "bun", accessory: "none", palette: "#4E6E5D" },
    gestures: "reduced", background: "library", coverage: "conservative", headCover: "scarf",
  },
] as const;

export function presetById(id: string): PresenterPreset | undefined {
  return PRESENTER_PRESETS.find((p) => p.id === id);
}

/** Region default: conservative preset where the norm requires it. */
export function regionDefaultPreset(region: string): PresenterPreset {
  return presetById(region === "mena" ? "mena-conservative" : "neutral")!;
}
