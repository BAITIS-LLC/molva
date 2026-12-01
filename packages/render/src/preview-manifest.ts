import type { PresenterLook, RenderManifest } from "./manifest";
import { DEFAULT_PRESENTER_VRM } from "./placement-box";
import { FPS, HEIGHT, WIDTH } from "./timeline";
import type { VisemeEvent } from "./visemes";

/**
 * The manifest the Studio presenter screen hands to `<LessonVideo>`.
 * The MP4 render uses the same composition and the same percent rect.
 */
export function previewManifest(opts: {
  rect: { x: number; y: number; w: number; h: number } | null;
  look?: PresenterLook | undefined;
  vrm?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
  fps?: number | undefined;
  durationFrames?: number | undefined;
  presenterName?: string | undefined;
  visemes?: VisemeEvent[] | undefined;
}): RenderManifest {
  const width = opts.width ?? WIDTH;
  const height = opts.height ?? HEIGHT;
  const fps = opts.fps ?? FPS;
  const durationFrames = opts.durationFrames ?? fps * 2;
  const manifest: RenderManifest = {
    version: 1,
    fps,
    width,
    height,
    durationFrames,
    title: "Presenter",
    presenterName: opts.presenterName ?? "PRESENTER",
    segments: [
      {
        index: 0,
        beat: "Preview",
        line: 1,
        startFrame: 0,
        durationFrames,
        presenter: opts.rect ? "corner" : "off",
        presenterRect: opts.rect,
        screen: { kind: "text", args: "Presenter" },
      },
    ],
    subtitles: [],
    chapters: [],
    speechWindows: [[0, 1.5]],
    presenterVrm: opts.vrm ?? DEFAULT_PRESENTER_VRM,
  };
  if (opts.look) manifest.presenterLook = opts.look;
  if (opts.visemes && opts.visemes.length > 0) manifest.visemes = opts.visemes;
  return manifest;
}
