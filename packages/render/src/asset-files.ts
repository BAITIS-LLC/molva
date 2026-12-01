/**
 * The pictures and clips a script names, found on disk for the MP4 render.
 * Node only: this file is not part of the browser bundle.
 *
 * The script names a file by the SHA-256 of its bytes. The files sit next to
 * the script in `<lesson>.assets/`, each called `<sha256>.<ext>` — the layout
 * Studio's export writes. A file whose bytes do not match its name is refused:
 * the render must show what the author attached, or the labelled placeholder,
 * never something else.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseScreenArgs, type LessonDoc } from "@saitory/lesson-format";

export const ASSET_MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", webm: "video/webm", mp4: "video/mp4",
};

/** Hashes of every file the script shows, once each, in script order. */
export function assetRefs(doc: LessonDoc): string[] {
  const out: string[] = [];
  for (const b of doc.beats) for (const d of b.directives) {
    if (d.kind !== "image" && d.kind !== "demo") continue;
    const { asset } = parseScreenArgs(d.args);
    if (asset && !out.includes(asset)) out.push(asset);
  }
  return out;
}

export interface ResolvedAssets {
  /** hash → what the composition loads (a path under the Remotion public dir) */
  assets: Record<string, { src: string; mime: string }>;
  missing: string[];
  /** files whose bytes are not what their name says */
  mismatched: string[];
}

/** Copy the named files into `<publicDir>/lesson-assets/` and report what could not be used. */
export function resolveAssets(refs: readonly string[], assetsDir: string, publicDir: string): ResolvedAssets {
  const out: ResolvedAssets = { assets: {}, missing: [], mismatched: [] };
  const names = existsSync(assetsDir) ? readdirSync(assetsDir) : [];
  for (const hash of refs) {
    const name = names.find((n) => n.startsWith(`${hash}.`) && ASSET_MIME[n.slice(hash.length + 1).toLowerCase()]);
    if (!name) { out.missing.push(hash); continue; }
    const from = join(assetsDir, name);
    if (createHash("sha256").update(readFileSync(from)).digest("hex") !== hash) { out.mismatched.push(name); continue; }
    const dir = join(publicDir, "lesson-assets");
    mkdirSync(dir, { recursive: true });
    copyFileSync(from, join(dir, name));
    out.assets[hash] = { src: `lesson-assets/${name}`, mime: ASSET_MIME[name.slice(hash.length + 1).toLowerCase()]! };
  }
  return out;
}
