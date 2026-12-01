/** Opaque plate behind the presenter mesh. The still-parity test measures this colour. */
export const PRESENTER_PLATE = "#E11D48";

/** Public-folder path of the bundled neutral VRM. The file itself is not modified. */
export const DEFAULT_PRESENTER_VRM = "presenter/animebase_v4_neutral.vrm";

export interface PixelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Percent rect (origin top-left) → pixel box in a frame of `width`×`height`.
 * Rounded the same way CSS percentage layout rounds used border edges.
 */
export function presenterPixelBox(
  rect: { x: number; y: number; w: number; h: number },
  width: number,
  height: number,
): PixelBox {
  const x = Math.round((rect.x / 100) * width);
  const y = Math.round((rect.y / 100) * height);
  const right = Math.round(((rect.x + rect.w) / 100) * width);
  const bottom = Math.round(((rect.y + rect.h) / 100) * height);
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
}
