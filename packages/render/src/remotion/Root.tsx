import React from "react";
import { Composition } from "remotion";
import type { RenderManifest } from "../manifest";
import { FPS, HEIGHT, WIDTH } from "../timeline";
import { LessonVideo } from "./LessonVideo";

const EMPTY: RenderManifest = {
  version: 1,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
  durationFrames: 1,
  title: "",
  presenterName: "PRESENTER",
  segments: [],
  subtitles: [],
  chapters: [],
  speechWindows: [],
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="LessonVideo"
    component={LessonVideo}
    durationInFrames={1}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    defaultProps={{ manifest: EMPTY }}
    calculateMetadata={({ props }) => {
      const m = (props as { manifest?: RenderManifest }).manifest ?? EMPTY;
      return {
        durationInFrames: m.durationFrames,
        fps: m.fps,
        width: m.width,
        height: m.height,
      };
    }}
  />
);
