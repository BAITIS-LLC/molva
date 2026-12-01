import type { RenderManifest } from "./manifest";

/**
 * Chapters and captions of a render, as the Classroom player reads them:
 * seconds, not frames. Built from the manifest the MP4 was rendered from, so the
 * times are the video's own.
 */
export function playerSidecar(m: Pick<RenderManifest, "fps" | "chapters" | "subtitles">): {
  chapters: { title: string; atSec: number }[];
  captions: { startSec: number; endSec: number; text: string }[];
} {
  const sec = (frame: number) => Math.round((frame / m.fps) * 10) / 10;
  return {
    chapters: m.chapters.map((c) => ({ title: c.title, atSec: sec(c.frame) })),
    captions: m.subtitles.filter((s) => s.endFrame > s.startFrame && s.text.trim()).map((s) => ({ startSec: sec(s.startFrame), endSec: sec(s.endFrame), text: s.text })),
  };
}
