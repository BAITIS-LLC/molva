import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { RenderManifest, ScreenSpec, SegmentSpec } from "../manifest";
import { musicVolumeAt } from "../timeline";
import {
  InfographicCard,
  InfographicFallback,
  resolveInfographic,
  type InfographicMap,
} from "@saitory/infographics";
import { quizPhase, resolveQuiz, type QuizData, type QuizMap } from "../quiz";
import type { GestureMark, VisemeEvent } from "../visemes";
import { serviceLabels, type ServiceLabels } from "../labels";
import { DEFAULT_PRESENTER_VRM } from "../placement-box";
import { parseScreenArgs } from "@saitory/lesson-format";
import { VrmPresenter } from "./VrmPresenter";

const C = {
  bg: "#141414",
  card: "#1C1C1E",
  border: "#2E2E2E",
  text: "#F3F4F6",
  dim: "#C7D2FE",
  muted: "#9CA3AF",
  accent: "#7A84FF",
  violet: "#A78CFF",
  green: "#35C89A",
  orange: "#F29A45",
  blue: "#3EB8ED",
};

const FONT =
  "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const card: React.CSSProperties = {
  position: "absolute",
  left: 90,
  top: 70,
  width: 860,
  height: 500,
  borderRadius: 20,
  background: C.card,
  border: `1px solid ${C.border}`,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  padding: 48,
  boxSizing: "border-box",
};

const label = (text: string, color = C.muted): React.ReactNode => (
  <div
    style={{
      fontFamily: FONT,
      fontSize: 15,
      letterSpacing: 2,
      textTransform: "uppercase",
      color,
      marginBottom: 18,
    }}
  >
    {text}
  </div>
);

const unquote = (s: string) => s.trim().replace(/^"|"$/g, "");

function QuizCard({
  data,
  rawArgs,
  frameInSegment,
  segDuration,
  copy,
}: {
  data: QuizData | null;
  rawArgs: string;
  frameInSegment: number;
  segDuration: number;
  copy: ServiceLabels;
}) {
  const phase = quizPhase(frameInSegment, segDuration);
  const q: QuizData = data ?? { question: unquote(rawArgs), options: [], correct: "", explanation: "" };
  return (
    <div style={card}>
      {label(copy.quiz, C.orange)}
      <div
        style={{
          fontFamily: FONT,
          fontSize: 34,
          fontWeight: 650,
          color: C.text,
          textAlign: "center",
          marginBottom: 30,
        }}
      >
        {q.question}
      </div>
      {q.options.map((o) => {
        const isCorrect = phase === "reveal" && o.id === q.correct;
        const dimmed = phase === "reveal" && !isCorrect;
        return (
          <div
            key={o.id}
            style={{
              width: 520,
              margin: "7px 0",
              padding: "13px 20px",
              borderRadius: 12,
              border: `1.5px solid ${isCorrect ? C.green : C.border}`,
              background: isCorrect ? "rgba(53,200,154,0.14)" : "transparent",
              opacity: dimmed ? 0.45 : 1,
              fontFamily: FONT,
              fontSize: 20,
              color: isCorrect ? C.green : C.dim,
              fontWeight: isCorrect ? 650 : 400,
            }}
          >
            {isCorrect ? "✓ " : ""}
            {o.text}
          </div>
        );
      })}
      {phase === "reveal" && q.explanation !== "" && (
        <div
          style={{
            marginTop: 26,
            width: 520,
            padding: "14px 20px",
            borderRadius: 12,
            background: "rgba(122,132,255,0.12)",
            border: `1px solid ${C.accent}`,
            fontFamily: FONT,
            fontSize: 18,
            lineHeight: 1.4,
            color: C.dim,
          }}
        >
          {q.explanation}
        </div>
      )}
      {phase === "question" && q.options.length > 0 && (
        <div style={{ marginTop: 26, fontFamily: FONT, fontSize: 16, color: C.muted }}>
          {copy.answer}
        </div>
      )}
    </div>
  );
}

function ScreenCard({
  spec,
  frameInSegment,
  segDuration,
  infographics,
  quizzes,
  lang,
  assets,
}: {
  spec: ScreenSpec;
  frameInSegment: number;
  segDuration: number;
  infographics: InfographicMap | undefined;
  quizzes: QuizMap | undefined;
  lang?: string | undefined;
  assets?: RenderManifest["assets"];
}) {
  const { fps } = useVideoConfig();
  const copy = serviceLabels(lang);
  const parts = spec.args.split(/\s+/);
  // A picture or a recording row may name a file. When the file is at hand it fills the
  // card, with the row's words as a caption; when it is not, the labelled placeholder stays.
  if (spec.kind === "image" || spec.kind === "demo") {
    const { asset, text } = parseScreenArgs(spec.args);
    const file = asset ? assets?.[asset] : undefined;
    if (file) {
      // the Studio preview hands over object URLs; the MP4 render, paths under the public dir
      const src = /^(blob:|data:|https?:|\/)/.test(file.src) ? file.src : staticFile(file.src);
      const fit: React.CSSProperties = { width: "100%", height: text ? "88%" : "100%", objectFit: "contain", borderRadius: 12 };
      return (
        <div style={{ ...card, padding: 20, background: "#101012" }}>
          {file.mime.startsWith("video/") ? <OffthreadVideo src={src} muted style={fit} /> : <Img src={src} style={fit} />}
          {text && <div style={{ marginTop: 10, fontFamily: FONT, fontSize: 22, color: C.muted, textAlign: "center" }}>{text}</div>}
        </div>
      );
    }
    // no file: show the description without the `asset:` token
    spec = { ...spec, args: text };
  }
  switch (spec.kind) {
    case "text":
      return (
        <div style={card}>
          {label(copy.onScreen)}
          <div
            style={{
              fontFamily: FONT,
              fontSize: 40,
              fontWeight: 650,
              color: C.text,
              textAlign: "center",
              lineHeight: 1.3,
            }}
          >
            {unquote(spec.args)}
          </div>
        </div>
      );
    case "image":
      return (
        <div style={card}>
          {label(copy.image)}
          <div
            style={{
              width: 560,
              height: 300,
              borderRadius: 14,
              border: `2px dashed ${C.accent}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: C.dim,
              fontFamily: FONT,
              fontSize: 22,
            }}
          >
            🖼 {unquote(spec.args)}
          </div>
        </div>
      );
    case "infographic": {
      const data = resolveInfographic(spec.args, infographics ?? {});
      return (
        <div style={card}>
          {data ? (
            <InfographicCard data={data} />
          ) : (
            <>
              {label(copy.infographic, C.violet)}
              <InfographicFallback args={spec.args} />
            </>
          )}
        </div>
      );
    }
    case "demo":
    case "ai-demo": {
      const progress = Math.min(1, frameInSegment / Math.max(1, segDuration - 1));
      return (
        <div style={{ ...card, background: "#101012" }}>
          {label(spec.kind === "ai-demo" ? copy.aiDemo : copy.demo, C.green)}
          <div
            style={{
              width: 90,
              height: 90,
              borderRadius: "50%",
              border: `3px solid ${C.green}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 0,
                height: 0,
                borderLeft: "30px solid " + C.green,
                borderTop: "18px solid transparent",
                borderBottom: "18px solid transparent",
                marginLeft: 8,
              }}
            />
          </div>
          <div
            style={{
              marginTop: 40,
              width: 560,
              height: 8,
              borderRadius: 4,
              background: C.border,
            }}
          >
            <div
              style={{
                width: 560 * progress,
                height: 8,
                borderRadius: 4,
                background: C.green,
              }}
            />
          </div>
          <div style={{ marginTop: 16, fontFamily: FONT, fontSize: 18, color: C.muted }}>
            {unquote(spec.args)} · {Math.round((progress * segDuration) / fps)}s
          </div>
        </div>
      );
    }
    case "quiz": {
      const quiz = resolveQuiz(spec.args, quizzes ?? {});
      return (
        <QuizCard
          data={quiz}
          rawArgs={spec.args}
          frameInSegment={frameInSegment}
          segDuration={segDuration}
          copy={copy}
        />
      );
    }
    default:
      return (
        <div style={card}>
          {label(spec.kind)}
          <div style={{ fontFamily: FONT, fontSize: 28, color: C.text }}>
            {unquote(spec.args)}
          </div>
        </div>
      );
  }
}

function TitleCard({ title, beat }: { title: string; beat: string }) {
  return (
    <div style={{ ...card, background: "transparent", border: "none" }}>
      <div style={{ fontFamily: FONT, fontSize: 22, color: C.accent, marginBottom: 14 }}>
        {beat}
      </div>
      <div
        style={{
          fontFamily: FONT,
          fontSize: 52,
          fontWeight: 700,
          color: C.text,
          textAlign: "center",
        }}
      >
        {title}
      </div>
    </div>
  );
}

function presenterSrc(src: string | undefined): string {
  const path = src && src.length > 0 ? src : DEFAULT_PRESENTER_VRM;
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("/")) return path;
  return staticFile(path);
}

function PresenterLayer({
  mode,
  rect,
  name,
  vrmUrl,
  look,
  plate,
  speaking,
  visemes,
  blinks,
  gestures,
}: {
  mode: SegmentSpec["presenter"];
  rect?: { x: number; y: number; w: number; h: number } | null | undefined;
  name: string;
  vrmUrl: string;
  look?: RenderManifest["presenterLook"] | undefined;
  plate: string;
  speaking: boolean;
  visemes: VisemeEvent[];
  blinks: number[];
  gestures: GestureMark[];
}) {
  const { width, height } = useVideoConfig();
  if (mode === "off" || rect === null) return null;
  const box = rect ?? (mode === "full"
    ? { x: 28, y: 16, w: 44, h: 62 }
    : { x: (1280 - 48 - 210) / 1280 * 100, y: (720 - 168 - 160) / 720 * 100, w: 210 / 1280 * 100, h: 160 / 720 * 100 });
  const pxW = Math.max(2, (box.w / 100) * width);
  const pxH = Math.max(2, (box.h / 100) * height);
  return (
    <div
      data-testid="presenter-rect"
      style={{
        position: "absolute",
        left: `${box.x}%`,
        top: `${box.y}%`,
        width: `${box.w}%`,
        height: `${box.h}%`,
        background: plate,
        overflow: "hidden",
        outline: speaking ? `2px solid ${C.accent}` : undefined,
        outlineOffset: -2,
      }}
    >
      <VrmPresenter
        url={vrmUrl}
        width={pxW}
        height={pxH}
        look={look}
        visemes={visemes}
        blinks={blinks}
        gestures={gestures}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 4,
          textAlign: "center",
          fontFamily: FONT,
          fontSize: 15,
          color: C.dim,
        }}
      >
        {name}
      </div>
    </div>
  );
}

function Subtitles({ cues }: { cues: RenderManifest["subtitles"] }) {
  const frame = useCurrentFrame();
  const cue = cues.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!cue) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 28,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          maxWidth: 900,
          padding: "10px 22px",
          borderRadius: 12,
          background: "rgba(10,10,12,0.82)",
          fontFamily: FONT,
          fontSize: 24,
          color: C.text,
          textAlign: "center",
        }}
      >
        {cue.text}
      </div>
    </div>
  );
}

function ChapterBadge({ chapters }: { chapters: RenderManifest["chapters"] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const active = chapters.find(
    (c) => frame >= c.frame && frame < c.frame + Math.round(1.6 * fps),
  );
  if (!active) return null;
  const opacity = interpolate(
    frame,
    [active.frame, active.frame + 8, active.frame + Math.round(1.3 * fps), active.frame + Math.round(1.6 * fps)],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        top: 30,
        opacity,
        padding: "8px 18px",
        borderRadius: 10,
        background: C.accent,
        fontFamily: FONT,
        fontSize: 18,
        fontWeight: 600,
        color: "#0B0B0F",
      }}
    >
      {active.title}
    </div>
  );
}

export const LessonVideo: React.FC<{ manifest: RenderManifest }> = ({ manifest }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const seg = manifest.segments.find(
    (s) => frame >= s.startFrame && frame < s.startFrame + s.durationFrames,
  );
  const speaking = manifest.speechWindows.some(([a, b]) => t >= a && t < b);
  const segFade = seg
    ? interpolate(frame - seg.startFrame, [0, 8], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 1;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(900px 600px at 70% 20%, #1B1B2A 0%, ${C.bg} 60%)`,
      }}
    >
      {seg && (
        <div style={{ opacity: segFade }}>
          {seg.screen ? (
            <ScreenCard
              spec={seg.screen}
              frameInSegment={frame - seg.startFrame}
              segDuration={seg.durationFrames}
              infographics={manifest.infographics}
              quizzes={manifest.quizzes}
              lang={manifest.lang}
              assets={manifest.assets}
            />
          ) : (
            <TitleCard title={manifest.title} beat={seg.beat} />
          )}
          <PresenterLayer
            mode={seg.presenter}
            rect={seg.presenterRect}
            name={manifest.presenterName}
            vrmUrl={presenterSrc(manifest.presenterVrm)}
            look={manifest.presenterLook}
            plate={manifest.presenterPlate ?? C.card}
            speaking={speaking}
            visemes={manifest.visemes ?? []}
            blinks={manifest.blinks ?? []}
            gestures={manifest.gestures ?? []}
          />
        </div>
      )}
      <ChapterBadge chapters={manifest.chapters} />
      <Subtitles cues={manifest.subtitles} />
      {manifest.music && (
        <Audio
          src={staticFile(manifest.music.src)}
          volume={(f) =>
            musicVolumeAt(
              f / fps,
              manifest.speechWindows,
              manifest.music!.baseVolume,
              manifest.music!.duckVolume,
            )
          }
        />
      )}
      {manifest.narration && <Audio src={staticFile(manifest.narration.src)} />}
    </AbsoluteFill>
  );
};
