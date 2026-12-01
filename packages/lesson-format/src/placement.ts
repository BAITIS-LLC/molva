/**
 * Where the lesson presenter sits in a 16:9 frame.
 * Coordinates are percentages of the frame, origin at the top-left.
 * `full` / `corner` / `off` stay valid so old scripts render as before.
 */
export interface PresenterRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PresenterLayout =
  | "corner"
  | "corner-br"
  | "corner-bl"
  | "corner-tr"
  | "corner-tl"
  | "side-left"
  | "side-right"
  | "full"
  | "circle"
  | "hidden"
  | "off"
  | "custom";

export interface PresenterPlacement {
  layout: PresenterLayout;
  rect: PresenterRect | null;
  crop?: string;
}

export interface SafeAreas {
  titleSafe: PresenterRect;
  captions: PresenterRect;
  infographic: PresenterRect;
}

const PRESETS: Record<string, PresenterRect | null> = {
  corner: { x: 76, y: 52, w: 20, h: 28 },
  "corner-br": { x: 76, y: 52, w: 20, h: 28 },
  "corner-bl": { x: 4, y: 52, w: 20, h: 28 },
  "corner-tr": { x: 76, y: 6, w: 20, h: 28 },
  "corner-tl": { x: 4, y: 6, w: 20, h: 28 },
  "side-left": { x: 2, y: 16, w: 26, h: 62 },
  "side-right": { x: 72, y: 16, w: 26, h: 62 },
  full: { x: 28, y: 16, w: 44, h: 62 },
  circle: { x: 78, y: 6, w: 16, h: 28 },
  hidden: null,
  off: null,
};

export function presetPlacement(layout: string): PresenterPlacement | null {
  if (!(layout in PRESETS)) return null;
  const key = layout as keyof typeof PRESETS;
  return { layout: key as PresenterLayout, rect: PRESETS[key] ? { ...PRESETS[key]! } : null };
}

function clampRect(r: PresenterRect): PresenterRect {
  const w = Math.min(100, Math.max(4, r.w));
  const h = Math.min(100, Math.max(4, r.h));
  return {
    x: Math.min(100 - w, Math.max(0, r.x)),
    y: Math.min(100 - h, Math.max(0, r.y)),
    w,
    h,
  };
}

/** `[SCREEN presenter …]` args. Old `full|corner|off` and `x= y= w= h=`. */
export function parsePresenterArgs(raw: string): PresenterPlacement | null {
  const text = raw.trim();
  if (!text) return null;
  const preset = presetPlacement(text.toLowerCase());
  if (preset && !text.includes("=")) return preset;
  const nums: Record<string, number> = {};
  let crop: string | undefined;
  let layout: PresenterLayout = "custom";
  for (const token of text.split(/\s+/)) {
    const [k, v] = token.split("=");
    if (!k || v === undefined) {
      const named = presetPlacement(token.toLowerCase());
      if (named) layout = named.layout;
      else return null;
      continue;
    }
    if (k === "crop") { crop = v; continue; }
    if (k === "layout") {
      const named = presetPlacement(v.toLowerCase());
      if (!named) return null;
      layout = named.layout;
      continue;
    }
    const n = Number(v);
    if (!["x", "y", "w", "h"].includes(k) || !Number.isFinite(n)) return null;
    nums[k] = n;
  }
  if (layout !== "custom" && nums.x === undefined) {
    const named = presetPlacement(layout);
    return named ? { ...named, ...(crop ? { crop } : {}) } : null;
  }
  if ([nums.x, nums.y, nums.w, nums.h].some((n) => n === undefined)) return null;
  return { layout, rect: clampRect({ x: nums.x!, y: nums.y!, w: nums.w!, h: nums.h! }), ...(crop ? { crop } : {}) };
}

export function safeAreas(captionLines: number): SafeAreas {
  const lines = Math.max(1, captionLines);
  const captionH = 8 + lines * 5;
  return {
    titleSafe: { x: 5, y: 5, w: 90, h: 90 },
    captions: { x: 8, y: 100 - captionH, w: 84, h: captionH },
    infographic: { x: 6, y: 8, w: 62, h: 58 },
  };
}

export function intersectionArea(a: PresenterRect, b: PresenterRect): number {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

export function overlapWarnings(placement: PresenterPlacement, captionLines = 2): string[] {
  if (!placement.rect) return [];
  const zones = safeAreas(captionLines);
  const out: string[] = [];
  if (intersectionArea(placement.rect, zones.captions) > 0) out.push("presenter overlaps captions");
  if (intersectionArea(placement.rect, zones.infographic) > 8) out.push("presenter overlaps infographic");
  return out;
}

/** Pull a rect toward a zone edge when it is within threshold percent. */
export function snapRect(rect: PresenterRect, zones: PresenterRect[], threshold = 1.5): PresenterRect {
  let { x, y } = rect;
  for (const z of zones) {
    if (Math.abs(x - z.x) <= threshold) x = z.x;
    if (Math.abs(x + rect.w - (z.x + z.w)) <= threshold) x = z.x + z.w - rect.w;
    if (Math.abs(y - z.y) <= threshold) y = z.y;
    if (Math.abs(y + rect.h - (z.y + z.h)) <= threshold) y = z.y + z.h - rect.h;
  }
  return clampRect({ ...rect, x, y });
}

/** Default corner sits above a two-line caption band. */
export function defaultCornerClearsCaptions(): boolean {
  const corner = presetPlacement("corner")!;
  return intersectionArea(corner.rect!, safeAreas(2).captions) === 0;
}
