/**
 * P-4 — submission artifacts (pilot UE): video recording, still images,
 * project by link or archive with a size cap. Bytes stay external (URI);
 * the platform stores metadata and auto-checks that required parts exist.
 */
export type ArtifactKind = "video" | "image" | "archive" | "link";

export interface Artifact {
  id: string;
  userId: string;
  kind: ArtifactKind;
  uri: string;          // external location (synthetic in dev)
  sizeBytes: number;    // declared by the client; enforced against limits
  mime?: string;
  uploadedAt: number;
}

export interface ArtifactStore {
  put(a: Artifact): void;
  byId(id: string): Artifact | undefined;
}

export function memArtifactStore(): ArtifactStore {
  const m = new Map<string, Artifact>();
  return { put: (a) => void m.set(a.id, a), byId: (id) => m.get(id) };
}

const uuid = () => crypto.randomUUID();

/** Per-kind size caps (bytes). Project archives get the biggest allowance. */
export const ARTIFACT_LIMITS: Record<ArtifactKind, number> = {
  video: 4 * 1024 ** 3,   // 4 GiB — a walkthrough recording
  image: 50 * 1024 ** 2,  // 50 MiB — stills
  archive: 5 * 1024 ** 3, // 5 GiB — UE project archive
  link: 0,                // links carry no bytes
};

export function uploadArtifact(
  as: ArtifactStore,
  userId: string,
  i: { kind: ArtifactKind; uri: string; sizeBytes?: number; mime?: string },
): Artifact {
  const size = i.sizeBytes ?? 0;
  if (size < 0) throw new Error("BAD_SIZE");
  const limit = ARTIFACT_LIMITS[i.kind];
  if (size > limit) throw new Error("OVERSIZE");
  const a: Artifact = {
    id: uuid(), userId, kind: i.kind, uri: i.uri, sizeBytes: size,
    ...(i.mime !== undefined ? { mime: i.mime } : {}), uploadedAt: Date.now(),
  };
  as.put(a);
  return a;
}

/** What a submission must contain — declared per gate (spec from the course). */
export interface SubmissionRequirements {
  video?: boolean;    // walkthrough recording required
  images?: number;    // at least N still images (e.g. 2 кадра)
  project?: boolean;  // project link or archive required
}

/** One attachment in a submission bundle: an artifact id OR an inline link. */
export interface SubmissionBundle {
  video?: string;          // artifactId (kind=video)
  images?: string[];       // artifactIds (kind=image)
  project?: string;        // artifactId (kind=archive|link) or direct URL
  note?: string;           // описание своих решений
}

/** Auto-check: required files present + every artifactId resolves, is owned, right kind. */
export function checkBundle(
  as: ArtifactStore,
  userId: string,
  req: SubmissionRequirements,
  bundle: SubmissionBundle,
): { artifactIds: string[]; missing: string[] } {
  const missing: string[] = [];
  const artifactIds: string[] = [];
  const take = (id: string, kind: ArtifactKind, missingKey: string) => {
    const a = as.byId(id);
    if (!a || a.userId !== userId || a.kind !== kind) { missing.push(missingKey); return; }
    artifactIds.push(id);
  };
  if (req.video) {
    if (!bundle.video) missing.push("video"); else take(bundle.video, "video", "video");
  }
  const imgs = bundle.images ?? [];
  if (req.images && imgs.length < req.images) missing.push("images");
  for (const id of imgs) take(id, "image", "image");
  if (req.project) {
    if (!bundle.project) missing.push("project");
    else if (!/^https?:\/\//.test(bundle.project)) {
      const a = as.byId(bundle.project);
      if (!a || a.userId !== userId || (a.kind !== "archive" && a.kind !== "link")) missing.push("project");
      else artifactIds.push(bundle.project);
    }
  }
  return { artifactIds, missing };
}
