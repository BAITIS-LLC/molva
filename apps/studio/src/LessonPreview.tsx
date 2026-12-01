/**
 * The lesson as it will render, from the script in the editor.
 *
 * It is the same Remotion composition the MP4 render uses, fed with the timeline
 * built from the script: one segment per picture, captions from the says column,
 * the presenter where and how the presenter tab left them. There is no sound: the
 * voice is synthesised by the renderer, not in the browser — which makes this a
 * true "sound off" check.
 *
 * Mounted only on request: it loads three.js and the presenter model.
 */
import { useMemo, useState } from "react";
import { Player } from "@remotion/player";
import type { LessonDoc } from "@saitory/lesson-format";
import { buildTimeline } from "@saitory/render/src/timeline";
import { LessonVideo } from "@saitory/render/src/remotion/LessonVideo";
import type { RenderManifest } from "@saitory/render/src/manifest";
import { useI18n } from "@saitory/i18n/react";

const PRESENTER_KEY = "saitory-presenter-editor";

/** The presenter as saved on the presenter tab: placement and palette. */
function savedPresenter(): { rect: { x: number; y: number; w: number; h: number } | null | undefined; look: RenderManifest["presenterLook"] } {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESENTER_KEY) ?? "null") as { placement?: { layout?: string; rect?: { x: number; y: number; w: number; h: number } | null }; look?: Record<string, unknown> } | null;
    if (!raw) return { rect: undefined, look: undefined };
    const l = raw.look as { skin?: string; hair?: string; eyes?: string; outfit?: string; accessory?: string; slots?: Record<string, string> } | undefined;
    return {
      rect: raw.placement ? raw.placement.rect ?? null : undefined,
      look: l?.skin && l.hair && l.eyes && l.outfit && l.accessory ? { skin: l.skin, hair: l.hair, eyes: l.eyes, outfit: l.outfit, accessory: l.accessory, slots: l.slots ?? {} } : undefined,
    };
  } catch { return { rect: undefined, look: undefined }; }
}

export function previewManifestFor(doc: LessonDoc, assets: RenderManifest["assets"] = {}, presenter = savedPresenter()): RenderManifest {
  const m = buildTimeline(doc);
  // the script may place the presenter per beat; where it does not, the presenter tab's placement applies
  const segments = presenter.rect === undefined ? m.segments
    : m.segments.map((s) => ({ ...s, presenter: presenter.rect ? ("corner" as const) : ("off" as const), presenterRect: presenter.rect ?? null }));
  return { ...m, segments, assets, presenterVrm: `${import.meta.env.BASE_URL}presenter/animebase_v4_neutral.vrm`, ...(presenter.look ? { presenterLook: presenter.look } : {}) };
}

export function LessonPreview({ doc, hasSpeech, assets }: { doc: LessonDoc; hasSpeech: boolean; assets?: RenderManifest["assets"] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const manifest = useMemo(() => (open ? previewManifestFor(doc, assets) : null), [doc, open, assets]);
  return <section className="ed-card" data-testid="ed-preview">
    <h3>{t("studio.ed.previewH")}</h3>
    <p className="ed-help">{t("studio.ed.previewLead")}</p>
    {!open
      ? <button type="button" className="ghost" disabled={!hasSpeech} data-testid="ed-preview-open" onClick={() => setOpen(true)}>{t("studio.ed.previewOpen")}</button>
      : manifest && manifest.durationFrames > 0 && <>
        <div className="ed-preview-frame" data-testid="ed-preview-player">
          <Player component={LessonVideo} inputProps={{ manifest }} durationInFrames={manifest.durationFrames} fps={manifest.fps}
            compositionWidth={manifest.width} compositionHeight={manifest.height} style={{ width: "100%", height: "100%" }} controls clickToPlay
            initialFrame={Math.min(12, manifest.durationFrames - 1)} />
        </div>
        <p className="ed-help" data-testid="ed-preview-meta">{t("studio.ed.previewMeta", { segments: manifest.segments.length, cues: manifest.subtitles.length })}
          {" "}<button type="button" className="link" onClick={() => setOpen(false)}>{t("studio.ed.previewClose")}</button></p>
      </>}
    {!hasSpeech && <p className="ed-help">{t("studio.ed.previewEmpty")}</p>}
  </section>;
}
