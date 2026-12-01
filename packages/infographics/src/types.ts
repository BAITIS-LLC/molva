/**
 * Infographic data — the «данные» a `[SCREEN infographic <variant> <name>]`
 * directive points at. Variants: chart / scheme / steps, one visual language.
 */

export interface ChartData {
  type: "chart";
  title: string;
  /** Bar values in display order. */
  series: { label: string; value: number }[];
  /** Optional unit suffix on values (e.g. "%", "nm"). */
  unit?: string;
}

export interface SchemeData {
  type: "scheme";
  title: string;
  nodes: { id: string; label: string }[];
  /** Directed edges as [fromId, toId] pairs; layout is left→right. */
  edges: [string, string][];
}

export interface StepsData {
  type: "steps";
  title: string;
  steps: { label: string; desc?: string }[];
}

export type Infographic = ChartData | SchemeData | StepsData;

/** `name → data` map loaded from a `<lesson>.graphics.json` sidecar. */
export type InfographicMap = Record<string, Infographic>;

/**
 * Directive args are `<variant> <name>` — e.g. `scheme sunlight_scatter`.
 * Variant must match the resolved entry's type; a mismatch resolves to
 * undefined so the caller can show the placeholder.
 */
export function parseInfographicRef(args: string): { variant: string; name: string } | null {
  const m = /^([A-Za-z][A-Za-z-]*)\s+(.+)$/.exec(args.trim());
  if (!m) return null;
  return { variant: m[1]!.toLowerCase(), name: m[2]!.trim() };
}

export function resolveInfographic(
  args: string,
  map: InfographicMap,
): Infographic | undefined {
  const ref = parseInfographicRef(args);
  if (!ref) return undefined;
  const data = map[ref.name];
  if (!data || data.type !== ref.variant) return undefined;
  return data;
}
