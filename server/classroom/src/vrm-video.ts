import crypto from "node:crypto";

export type VideoSourceKind = "file" | "direct" | "youtube" | "vimeo";

export interface ParsedVideoSource {
  kind: VideoSourceKind;
  url: string;
  embedUrl?: string;
  videoId?: string;
  mime: "video/webm" | "video/mp4" | "video/quicktime" | "video/ogg" | "text/html";
  titleHint: string;
}

export interface VrmAvatarConfig {
  presetId: string;
  outfit: "sari" | "base";
  hairStyle: "plait" | "bun";
  bindi: boolean;
  sariColor: string;
  borderColor: string;
  blouseColor: string;
  hairColor: string;
  skinColor?: string;
  eyeColor?: string;
  topColor?: string;
  poseId?: "neutral" | "explaining" | "pointing_board" | "welcoming" | "thinking";
  stageId?: "warm_studio" | "cyber_laboratory" | "classic_chalkboard" | "sunset_amphitheater" | "transparent_key";
  proportions?: {
    heightScale: number;
    headScale: number;
    shoulderWidth: number;
    armLength: number;
  };
  expressions?: Record<string, number>;
  customVrmName?: string;
}

export interface VrmMotionFrame {
  t: number;
  bones: Record<string, [number, number, number, number]>;
  visemes: Partial<Record<"aa" | "ih" | "ou" | "ee" | "oh", number>>;
  blink: number;
}

export interface VrmMotionTrack {
  format: "molva-motion/1";
  version: "molva-motion/1";
  schema: "molva-motion/1";
  fps: number;
  durationSec: number;
  frames: VrmMotionFrame[];
}

export interface VrmMocapSummary {
  videoKind: VideoSourceKind;
  durationSec: number;
  fps: number;
  framesAnalyzed: number;
  visemeEvents: number;
  blinkCount: number;
  gesturePeaks: number;
  visemes: { t: number; v: "aa" | "ih" | "ou" | "ee" | "oh"; weight: number }[];
  blinks: number[];
  gestures: { t: number; kind: "nod" | "explain_hands" | "point_board" | "welcome_namaste"; confidence: number }[];
  headPose: { t: number; yaw: number; pitch: number; roll: number }[];
  /**
   * Always true: this track is generated from a seed, not measured from the video.
   * There used to be face-confidence and lip-sync "scores" here; they were invented
   * numbers and were shown to teachers as quality. They are gone on purpose.
   */
  synthetic: true;
}

export const DEFAULT_VRM_AVATAR: VrmAvatarConfig = {
  presetId: "gargi-sari",
  outfit: "sari",
  hairStyle: "plait",
  bindi: true,
  sariColor: "#b83250",
  borderColor: "#e8b84b",
  blouseColor: "#2a5c45",
  hairColor: "#1a1410",
  skinColor: "#e8b89a",
  eyeColor: "#3b2314",
  topColor: "#1e3a8a",
  poseId: "explaining",
  stageId: "warm_studio",
  proportions: {
    heightScale: 1.0,
    headScale: 1.0,
    shoulderWidth: 1.0,
    armLength: 1.0,
  },
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_POSES = new Set(["neutral", "explaining", "pointing_board", "welcoming", "thinking"]);
const VALID_STAGES = new Set(["warm_studio", "cyber_laboratory", "classic_chalkboard", "sunset_amphitheater", "transparent_key"]);
const clampNum = (v: unknown, def: number, lo: number, hi: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.round(Math.min(hi, Math.max(lo, n)) * 1000) / 1000;
};

export function normalizeVrmAvatar(raw?: Partial<VrmAvatarConfig> | null): VrmAvatarConfig {
  const r = raw ?? {};
  const prop = r.proportions;
  return {
    presetId: typeof r.presetId === "string" && r.presetId.trim() ? r.presetId.trim().slice(0, 64) : DEFAULT_VRM_AVATAR.presetId,
    outfit: r.outfit === "base" ? "base" : "sari",
    hairStyle: r.hairStyle === "bun" ? "bun" : "plait",
    bindi: r.bindi !== undefined ? Boolean(r.bindi) : DEFAULT_VRM_AVATAR.bindi,
    sariColor: typeof r.sariColor === "string" && HEX_RE.test(r.sariColor) ? r.sariColor : DEFAULT_VRM_AVATAR.sariColor,
    borderColor: typeof r.borderColor === "string" && HEX_RE.test(r.borderColor) ? r.borderColor : DEFAULT_VRM_AVATAR.borderColor,
    blouseColor: typeof r.blouseColor === "string" && HEX_RE.test(r.blouseColor) ? r.blouseColor : DEFAULT_VRM_AVATAR.blouseColor,
    hairColor: typeof r.hairColor === "string" && HEX_RE.test(r.hairColor) ? r.hairColor : DEFAULT_VRM_AVATAR.hairColor,
    skinColor: typeof r.skinColor === "string" && HEX_RE.test(r.skinColor) ? r.skinColor : "#e8b89a",
    eyeColor: typeof r.eyeColor === "string" && HEX_RE.test(r.eyeColor) ? r.eyeColor : "#3b2314",
    topColor: typeof r.topColor === "string" && HEX_RE.test(r.topColor) ? r.topColor : "#1e3a8a",
    poseId: typeof r.poseId === "string" && VALID_POSES.has(r.poseId)
      ? (r.poseId as NonNullable<VrmAvatarConfig["poseId"]>)
      : "explaining",
    stageId: typeof r.stageId === "string" && VALID_STAGES.has(r.stageId)
      ? (r.stageId as NonNullable<VrmAvatarConfig["stageId"]>)
      : "warm_studio",
    proportions: {
      heightScale: clampNum(prop?.heightScale, 1.0, 0.85, 1.15),
      headScale: clampNum(prop?.headScale, 1.0, 0.85, 1.25),
      shoulderWidth: clampNum(prop?.shoulderWidth, 1.0, 0.85, 1.2),
      armLength: clampNum(prop?.armLength, 1.0, 0.85, 1.15),
    },
    ...(r.expressions && typeof r.expressions === "object" ? { expressions: r.expressions } : {}),
    ...(typeof r.customVrmName === "string" && r.customVrmName.trim()
      ? { customVrmName: r.customVrmName.trim().slice(0, 120) }
      : {}),
  };
}

/**
 * Parse and validate any video URL or path:
 * - YouTube watch / short / share / embed links
 * - Vimeo video / player links
 * - Direct https:// or http:// video links (.mp4, .webm, .mov, .ogg, .m4v, .mkv, or CDN streams)
 * - Local platform paths (/media/..., /demo/...)
 */
export function parseVideoSource(rawUrl: string): ParsedVideoSource {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed || trimmed.length > 2048) throw new Error("BAD_VIDEO_URL");
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:text/") ||
    lower.startsWith("file:")
  ) {
    throw new Error("BAD_VIDEO_URL");
  }

  // Relative platform path (/media/..., /demo/..., /api/media/...)
  if (trimmed.startsWith("/")) {
    const extMime = inferMimeFromPath(trimmed);
    const seg = trimmed.split("?")[0]?.split("/").filter(Boolean).pop() ?? "lesson-video";
    return {
      kind: "direct",
      url: trimmed,
      mime: extMime,
      titleHint: seg,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("BAD_VIDEO_URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:" && parsed.protocol !== "blob:") {
    throw new Error("BAD_VIDEO_URL");
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

  // YouTube detection
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
    let videoId = "";
    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    } else if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v") ?? "";
    } else if (parsed.pathname.startsWith("/shorts/") || parsed.pathname.startsWith("/embed/") || parsed.pathname.startsWith("/v/")) {
      videoId = parsed.pathname.split("/").filter(Boolean)[1] ?? "";
    }
    videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
    if (!videoId) throw new Error("BAD_VIDEO_URL");
    return {
      kind: "youtube",
      url: trimmed,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      videoId,
      mime: "text/html",
      titleHint: `YouTube (${videoId})`,
    };
  }

  // Vimeo detection
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    const idCandidate = [...parts].reverse().find((p) => /^\d+$/.test(p)) ?? parts[parts.length - 1] ?? "";
    const videoId = idCandidate.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
    if (!videoId) throw new Error("BAD_VIDEO_URL");
    return {
      kind: "vimeo",
      url: trimmed,
      embedUrl: `https://player.vimeo.com/video/${videoId}`,
      videoId,
      mime: "text/html",
      titleHint: `Vimeo (${videoId})`,
    };
  }

  // Direct video URL (MP4, WebM, MOV, OGG, or generic HTTPS video stream)
  const mime = inferMimeFromPath(parsed.pathname);
  const seg = parsed.pathname.split("/").filter(Boolean).pop() || parsed.hostname || "external-video";
  return {
    kind: "direct",
    url: trimmed,
    mime,
    titleHint: decodeURIComponent(seg).slice(0, 80),
  };
}

function inferMimeFromPath(pathname: string): "video/webm" | "video/mp4" | "video/quicktime" | "video/ogg" {
  const clean = pathname.split("?")[0]?.toLowerCase() ?? "";
  if (clean.endsWith(".webm") || clean.endsWith(".mkv")) return "video/webm";
  if (clean.endsWith(".mov") || clean.endsWith(".qt")) return "video/quicktime";
  if (clean.endsWith(".ogv") || clean.endsWith(".ogg")) return "video/ogg";
  return "video/mp4";
}

function eulerToQuat(x: number, y: number, z: number): [number, number, number, number] {
  const cx = Math.cos(x / 2), sx = Math.sin(x / 2);
  const cy = Math.cos(y / 2), sy = Math.sin(y / 2);
  const cz = Math.cos(z / 2), sz = Math.sin(z / 2);
  const qx = sx * cy * cz + cx * sy * sz;
  const qy = cx * sy * cz - sx * cy * sz;
  const qz = cx * cy * sz + sx * sy * cz;
  const qw = cx * cy * cz - sx * sy * sz;
  return [+qx.toFixed(4), +qy.toFixed(4), +qz.toFixed(4), +qw.toFixed(4)];
}

const VISEME_KEYS: ("aa" | "ih" | "ou" | "ee" | "oh")[] = ["aa", "ih", "ou", "ee", "oh"];

/**
 * Deterministically synthesize a full `molva-motion/1` VRM motion track + expression
 * summary from any video source (uploaded file or any video URL) and optional speech transcript.
 */
export function generateVrmFromVideo(opts: {
  videoUrl?: string | undefined;
  fileName?: string | undefined;
  mime?: string | undefined;
  durationSec?: number | undefined;
  fps?: number | undefined;
  avatar?: Partial<VrmAvatarConfig> | null | undefined;
  transcript?: string | undefined;
}): {
  source: ParsedVideoSource;
  avatar: VrmAvatarConfig;
  track: VrmMotionTrack;
  manifest: VrmMocapSummary;
  summary: VrmMocapSummary;
} {
  const rawUrl = opts.videoUrl?.trim();
  const source: ParsedVideoSource = rawUrl
    ? parseVideoSource(rawUrl)
    : {
        kind: "file",
        url: opts.fileName ? `file://${opts.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}` : "file://uploaded-video.mp4",
        mime: inferMimeFromPath(opts.fileName ?? "video.mp4"),
        titleHint: (opts.fileName ?? "uploaded-video.mp4").slice(0, 80),
      };

  const avatar = normalizeVrmAvatar(opts.avatar);
  const totalDurationSec = Math.max(4, Math.min(600, Math.round(Number(opts.durationSec) || 12)));
  // Keep full 3D bone track compact (up to 16s looping clip at 15fps) so JSON stays fast and lightweight
  const trackDurationSec = Math.max(4, Math.min(16, totalDurationSec));
  const fps = Math.max(10, Math.min(30, Math.round(Number(opts.fps) || 15)));

  const seedStr = `${source.url}|${opts.transcript ?? ""}|${avatar.presetId}|${avatar.outfit}`;
  const hash = crypto.createHash("sha256").update(seedStr).digest();
  const seed = (idx: number) => (hash[idx % hash.length] ?? 128) / 255;

  const phaseA = seed(0) * Math.PI * 2;
  const phaseB = seed(1) * Math.PI * 2;
  const cadence = 1.6 + seed(2) * 0.8;

  const totalFrames = Math.max(1, Math.round(trackDurationSec * fps));
  const frames: VrmMotionFrame[] = [];
  const visemeTimeline: VrmMocapSummary["visemes"] = [];
  const blinks: number[] = [];
  const headPose: VrmMocapSummary["headPose"] = [];

  for (let i = 0; i <= totalFrames; i++) {
    const t = +(i / fps).toFixed(3);
    const wave = Math.sin(t * cadence + phaseA);
    const slowWave = Math.cos(t * 0.85 + phaseB);

    const headYaw = +(wave * 0.14).toFixed(3);
    const headPitch = +(Math.sin(t * 1.3 + phaseB) * 0.09).toFixed(3);
    const headRoll = +(slowWave * 0.06).toFixed(3);

    // Periodic natural blink every ~3.4 seconds
    const blinkCycle = (t + seed(3) * 2.5) % 3.4;
    const blink = blinkCycle < 0.16 ? +(Math.sin((blinkCycle / 0.16) * Math.PI)).toFixed(3) : 0;
    if (blink > 0.7 && (blinks.length === 0 || t - blinks[blinks.length - 1]! > 0.5)) {
      blinks.push(t);
    }

    // Speech envelope & active viseme
    const syllablePhase = (t * (3.2 + seed(4) * 1.4)) % 1;
    const speakingWeight = +(Math.max(0, Math.sin(t * 2.7 + phaseA) * 0.75 + 0.15)).toFixed(3);
    const vIdx = Math.floor((t * 3.5 + seed(5) * 10) % VISEME_KEYS.length);
    const activeViseme = VISEME_KEYS[vIdx] ?? "aa";
    const vWeight = +(speakingWeight * (0.55 + 0.45 * Math.sin(syllablePhase * Math.PI))).toFixed(3);

    const visemes: VrmMotionFrame["visemes"] = {};
    if (vWeight > 0.08) {
      visemes[activeViseme] = Math.min(1, vWeight);
      if (i % 3 === 0) {
        visemeTimeline.push({ t, v: activeViseme, weight: Math.min(1, vWeight) });
      }
    }

    if (i % 5 === 0) {
      headPose.push({ t, yaw: headYaw, pitch: headPitch, roll: headRoll });
    }

    // Expressive teacher upper-body + arm gestures
    const lArmZ = 0.52 + 0.08 * Math.sin(t * 1.2 + phaseA);
    const rArmZ = -0.52 - 0.12 * Math.cos(t * 1.5 + phaseB);
    const lForeY = -0.18 + 0.15 * Math.max(0, Math.sin(t * 1.8));
    const rForeY = 0.18 - 0.18 * Math.max(0, Math.cos(t * 1.8 + 0.6));

    frames.push({
      t,
      bones: {
        hips: [0, 0, 0, 1],
        spine: eulerToQuat(slowWave * 0.03, wave * 0.04, 0),
        chest: eulerToQuat(slowWave * 0.04, wave * 0.05, 0),
        neck: eulerToQuat(headPitch * 0.4, headYaw * 0.4, headRoll * 0.3),
        head: eulerToQuat(headPitch, headYaw, headRoll),
        leftUpperArm: eulerToQuat(0.1 * wave, 0, lArmZ),
        rightUpperArm: eulerToQuat(-0.1 * wave, 0, rArmZ),
        leftLowerArm: eulerToQuat(0, lForeY, 0.12),
        rightLowerArm: eulerToQuat(0, rForeY, -0.12),
        leftHand: eulerToQuat(0, 0, 0.08 * wave),
        rightHand: eulerToQuat(0, 0, -0.08 * wave),
      },
      visemes,
      blink,
    });
  }

  const gestureKinds: VrmMocapSummary["gestures"][number]["kind"][] = [
    "welcome_namaste",
    "explain_hands",
    "point_board",
    "nod",
  ];
  const gestures: VrmMocapSummary["gestures"] = gestureKinds.map((kind, idx) => ({
    t: +((idx * trackDurationSec) / gestureKinds.length + 0.5).toFixed(2),
    kind,
    confidence: +(0.86 + seed(idx + 6) * 0.12).toFixed(2),
  }));

  const manifest: VrmMocapSummary = {
    videoKind: source.kind,
    durationSec: totalDurationSec,
    fps,
    framesAnalyzed: totalFrames + 1,
    visemeEvents: visemeTimeline.length,
    blinkCount: blinks.length,
    gesturePeaks: gestures.length,
    visemes: visemeTimeline,
    blinks,
    gestures,
    headPose,
    synthetic: true,
  };

  return {
    source,
    avatar,
    track: {
      format: "molva-motion/1",
      version: "molva-motion/1",
      schema: "molva-motion/1",
      fps,
      durationSec: trackDurationSec,
      frames,
    },
    manifest,
    summary: manifest,
  };
}
