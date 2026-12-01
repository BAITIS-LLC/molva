/**
 * The lesson script editor.
 *
 * Two columns per row: what the presenter says, and what is on screen while they
 * say it. Everything else on this page is derived from those rows and shown as it
 * will be: the runtime against the 6–10 minute target, the chapters, the captions,
 * the lesson as it reads with the sound off, and what still has to be fixed.
 */
import { useEffect, useMemo, useState } from "react";
import {
  autoCaptions, autoChapters, canonicalize, DRAFT_KEY, draftDurationSec, draftFindings, emptyDraft, LESSON_RECIPES, lintLesson,
  MAX_DURATION_SEC, MAX_GAP_SEC, MIN_DURATION_SEC, normalizeDraft, packageFromDraft, publishedQuiz, recipeById, recipeTargetSec,
  ROW_VISUALS, rowAsset, draftAssets, rowsOf, speechSeconds, splitSpeech, timeline, toFountain,
  type DraftFinding, type DraftRow, type LessonDraft, type RowVisual,
} from "@saitory/lesson-format";
import { lessonStatements, scormManifest, zipBytes, type PackageInput, type QuizData } from "@saitory/lesson-package";
import { useI18n } from "@saitory/i18n/react";
import { PublishPanel } from "./PublishPanel";
import { attachFile, assetBlob, assetUrl, CLIP_TYPES, IMAGE_TYPES } from "./assets";
import { LessonPreview } from "./LessonPreview";

const LANGS = ["en", "ru", "hi", "ta", "bn", "mr", "ar"];

function loadDraft(lang: string): LessonDraft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) return normalizeDraft({ ...emptyDraft(lang), ...JSON.parse(raw) });
  } catch { /* private mode or old shape */ }
  return normalizeDraft(emptyDraft(lang));
}

function download(name: string, data: string | Uint8Array, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, "0")}`;

export function Editor() {
  const { t, locale } = useI18n();
  const T = (k: string, p?: Record<string, string | number>) => t(`studio.ed.${k}`, p);
  const uiLang = locale.startsWith("ru") ? "ru" : "en";
  const [draft, setDraft] = useState<LessonDraft>(() => loadDraft(uiLang));
  const [note, setNote] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);
  useEffect(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* ignore */ } }, [draft]);

  const script = useMemo(() => toFountain(draft), [draft]);
  const linted = useMemo(() => lintLesson(script), [script]);
  const findings = useMemo(() => draftFindings(draft), [draft]);
  const tl = useMemo(() => timeline(draft), [draft]);
  const recipe = recipeById(draft.recipe);
  const blockers = findings.filter((f) => f.severity === "error");

  const setRows = (bi: number, rows: DraftRow[]) =>
    setDraft((d) => ({ ...d, beats: d.beats.map((b, n) => (n === bi ? { ...b, rows: rows.length ? rows : [{ says: "", onScreen: "" }] } : b)) }));
  const patchRow = (bi: number, ri: number, patch: Partial<DraftRow>) => setRows(bi, rowsOf(draft.beats[bi]!).map((r, n) => (n === ri ? { ...r, ...patch } : r)));
  const moveRow = (bi: number, ri: number, by: number) => {
    const rows = [...rowsOf(draft.beats[bi]!)], to = ri + by;
    if (to < 0 || to >= rows.length) return;
    [rows[ri], rows[to]] = [rows[to]!, rows[ri]!];
    setRows(bi, rows);
  };
  const splitRow = (bi: number, ri: number) => {
    const rows = rowsOf(draft.beats[bi]!), r = rows[ri]!;
    const parts = splitSpeech(r.says);
    // the first piece keeps the picture; the new rows wait for theirs — that is the point of splitting
    setRows(bi, [...rows.slice(0, ri), ...parts.map((says, n) => (n === 0 ? { ...r, says } : { says, onScreen: "" })), ...rows.slice(ri + 1)]);
  };
  const startNew = (recipeId: string) => { setDraft({ ...normalizeDraft(emptyDraft(uiLang)), recipe: recipeId }); setConfirmNew(false); setNote(""); try { localStorage.removeItem("saitory-studio-published"); } catch { /* ignore */ } };

  /**
   * One archive with everything the MP4 renderer reads, laid out the way it looks for it:
   * lesson.fountain, lesson.quiz.json and lesson.assets/<sha256>.<ext>. The SCORM and xAPI
   * descriptors ride along.
   */
  const exportAll = async () => {
    const pkg = packageFromDraft(draft, "pkg://studio");
    const quizzes: Record<string, QuizData> = Object.fromEntries(publishedQuiz(draft).map((q) => [q.id, {
      question: q.prompt, options: q.options.map((text, n) => ({ id: String(n), text })), correct: String(q.correct), explanation: "",
    }]));
    const fps = 30, durationFrames = fps * draftDurationSec(draft);
    const input: PackageInput = {
      title: draft.title || "Lesson", lang: draft.lang, fps, width: 1280, height: 720, durationFrames,
      chapters: autoChapters(draft).map((c) => ({ frame: c.atSec * fps, title: c.title })),
      quizzes, quizOrder: Object.keys(quizzes),
    };
    const enc = new TextEncoder();
    const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/webm": "webm", "video/mp4": "mp4" };
    const entries = [
      { name: "lesson.fountain", data: enc.encode(script) },
      { name: "lesson.quiz.json", data: enc.encode(JSON.stringify(quizzes, null, 2)) },
      { name: "sidecar.json", data: enc.encode(JSON.stringify({ chapters: autoChapters(draft), captions: autoCaptions(draft), quiz: pkg.manifest.quiz }, null, 2)) },
      { name: "statements.json", data: enc.encode(JSON.stringify(lessonStatements({ name: "Author", mbox: "mailto:author@example.com" }, input, {}), null, 2)) },
      { name: "imsmanifest.xml", data: enc.encode(scormManifest(input)) },
      { name: "render-manifest.json", data: enc.encode(canonicalize({ ...pkg, script, fps, durationFrames })) },
      { name: "README.txt", data: enc.encode("Render the video from the repository root:\n\n  npm run render -w packages/render -- <this folder>/lesson.fountain out/lesson.mp4\n\nlesson.assets/ holds the pictures and clips the script names, each called by the SHA-256 of its bytes.\n") },
    ];
    const missing: string[] = [];
    for (const a of draftAssets(draft)) {
      const blob = await assetBlob(a.id);
      if (!blob || !EXT[a.mime]) { missing.push(a.name); continue; }
      entries.push({ name: `lesson.assets/${a.id}.${EXT[a.mime]}`, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    download("lesson-bundle.zip", zipBytes(entries), "application/zip");
    setNote(missing.length ? T("exportMissing", { names: missing.join(", ") }) : t("studio.editor.exported"));
  };

  const total = tl.totalSec, target = recipeTargetSec(recipe);
  const inRange = total >= MIN_DURATION_SEC && total <= MAX_DURATION_SEC;
  // The row-level rules are reported above with the row to open. These are the rules about the script as a whole.
  const lintOnly = linted.findings.filter((f) => f.code === "LESSON_SCREEN_SYNTAX" || f.code === "LESSON_WEIGHT_HEAVY" || f.code === "LESSON_TEMPLATE_ORDER" || (f.code === "LESSON_DURATION_RANGE" && total > 0));
  const board = draft.beats.flatMap((b, bi) => rowsOf(b).map((r, ri) => ({ bi, ri, r, at: tl.rows.find((x) => x.beat === bi && x.row === ri)?.startSec ?? 0 }))).filter((x) => x.r.onScreen.trim() || rowAsset(x.r));

  // object URLs of the attached files, by hash: for the thumbnails, the board and the preview
  const fileIds = draftAssets(draft).map((a) => a.id).join(",");
  const [files, setFiles] = useState<Record<string, { src: string; mime: string }>>({});
  useEffect(() => {
    let live = true;
    void Promise.all(draftAssets(draft).map(async (a) => [a.id, await assetUrl(a.id), a.mime] as const)).then((rows) => {
      if (live) setFiles(Object.fromEntries(rows.filter((r) => r[1]).map(([id, src, mime]) => [id, { src: src!, mime }])));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileIds]);
  const [fileNote, setFileNote] = useState<{ at: string; text: string } | null>(null);
  const attach = async (bi: number, ri: number, kind: "image" | "demo", file: File | undefined) => {
    if (!file) return;
    const out = await attachFile(file, kind);
    if ("error" in out) { setFileNote({ at: `${bi}-${ri}`, text: T(`fileErr.${out.error}`) }); return; }
    setFileNote(null);
    patchRow(bi, ri, { asset: out });
  };
  const group = (sev: DraftFinding["severity"]) => findings.filter((f) => f.severity === sev);
  const jump = (f: DraftFinding) => {
    const id = f.question !== undefined ? "ed-quiz" : f.beat !== undefined ? `ed-beat-${f.beat}` : "ed-top";
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return <div className="ed" data-testid="lesson-editor">
    <section className="ed-card" id="ed-top">
      <div className="ed-head">
        <p className="ed-lead">{T("lead")}</p>
        {confirmNew
          ? <span className="ed-confirm">{T("newConfirm")} {LESSON_RECIPES.map((r) => <button key={r.id} type="button" className="ghost" onClick={() => startNew(r.id)}>{r.title}</button>)}
            <button type="button" className="ghost" onClick={() => setConfirmNew(false)}>{T("cancel")}</button></span>
          : <button type="button" className="ghost" onClick={() => setConfirmNew(true)} data-testid="ed-new">{T("new")}</button>}
      </div>
      <div className="ed-meta">
        <label className="ed-field">{T("title")}
          <input value={draft.title} maxLength={200} data-testid="ed-title" onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="ed-field ed-wide">{T("objective")} <span className="ed-help">{T("objectiveHelp")}</span>
          <input value={draft.objective} placeholder={T("objectivePh")} data-testid="ed-objective" onChange={(e) => setDraft({ ...draft, objective: e.target.value })} /></label>
        <label className="ed-field ed-narrow">{T("lang")}
          <select value={LANGS.includes(draft.lang) ? draft.lang : "en"} onChange={(e) => setDraft({ ...draft, lang: e.target.value })}>{LANGS.map((l) => <option key={l}>{l}</option>)}</select></label>
        <label className="ed-field">{T("recipe")}
          <select value={recipe.id} data-testid="ed-recipe" onChange={(e) => setDraft({ ...draft, recipe: e.target.value })}>{LESSON_RECIPES.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
      </div>
      <p className="ed-help">{recipe.forWhat}</p>

      <div className={`ed-meter ${total === 0 ? "" : inRange ? "ok" : "off"}`} role="img" aria-label={T("meterAria", { time: clock(total) })}>
        <div className="ed-meter-track">
          <span className="ed-meter-zone" style={{ left: `${(MIN_DURATION_SEC / 720) * 100}%`, width: `${((MAX_DURATION_SEC - MIN_DURATION_SEC) / 720) * 100}%` }} />
          <span className="ed-meter-fill" style={{ width: `${Math.min(100, (total / 720) * 100)}%` }} />
        </div>
        <p><b data-testid="ed-total">{clock(total)}</b> {T("meterOf")} · {total === 0 ? T("meterEmpty") : total < MIN_DURATION_SEC ? T("meterShort", { more: clock(MIN_DURATION_SEC - total) }) : total > MAX_DURATION_SEC ? T("meterLong", { over: clock(total - MAX_DURATION_SEC) }) : T("meterOk")}
          <span className="ed-help"> · {T("meterPlan", { time: clock(target) })}</span></p>
      </div>
    </section>

    {draft.beats.map((b, bi) => {
      const rb = recipe.beats[bi], tb = tl.beats[bi]!;
      const rows = rowsOf(b);
      return <section key={bi} className="ed-card ed-beat" id={`ed-beat-${bi}`} data-testid={`ed-beat-${bi}`}>
        <header className="ed-beat-head">
          <h3><span className="ed-num">{bi + 1}</span>{b.name}</h3>
          <span className={`ed-time ${rb && tb.words > 0 && Math.abs(tb.endSec - tb.startSec - rb.targetSec) > rb.targetSec * 0.5 ? "off" : ""}`}>
            {clock(tb.endSec - tb.startSec)}{rb ? ` / ~${clock(rb.targetSec)}` : ""} · {T("startsAt", { at: clock(tb.startSec) })}</span>
        </header>
        {rb && <div className="ed-guide"><p><b>{T("guideSay")}</b> {rb.say}</p><p><b>{T("guideShow")}</b> {rb.show}</p></div>}
        <div className="ed-rows">
          <div className="ed-row ed-row-head" aria-hidden><span /><span>{t("studio.editor.says")}</span><span>{t("studio.editor.onScreen")}</span><span /></div>
          {rows.map((r, ri) => {
            const sec = speechSeconds(r.says), long = sec > MAX_GAP_SEC, bare = !!r.says.trim() && !r.onScreen.trim() && !rowAsset(r);
            return <div key={ri} className={`ed-row ${long || bare ? "warn" : ""}`}>
              <span className={`ed-row-time ${long ? "off" : ""}`} title={T("rowTime")}>{sec ? `${Math.round(sec)}s` : "—"}</span>
              <div>
                <textarea rows={3} value={r.says} aria-label={`${b.name} ${ri + 1}: ${t("studio.editor.says")}`} data-testid={`ed-says-${bi}-${ri}`} onChange={(e) => patchRow(bi, ri, { says: e.target.value })} />
                {long && <p className="ed-warn">{T("rowLong", { sec: Math.round(sec), max: MAX_GAP_SEC })} <button type="button" className="link" data-testid={`ed-split-${bi}-${ri}`} onClick={() => splitRow(bi, ri)}>{T("rowSplit", { n: splitSpeech(r.says).length })}</button></p>}
              </div>
              <div>
                <div className="ed-visual" role="group" aria-label={T("visual")}>
                  {ROW_VISUALS.map((v) => <button key={v} type="button" className={`chip ${(r.visual ?? "text") === v ? "sel" : ""}`} aria-pressed={(r.visual ?? "text") === v} onClick={() => patchRow(bi, ri, { visual: v as RowVisual })}>{T(`visual.${v}`)}</button>)}
                </div>
                <textarea rows={2} value={r.onScreen} placeholder={T(`visualPh.${r.visual ?? "text"}`)} aria-label={`${b.name} ${ri + 1}: ${t("studio.editor.onScreen")}`} data-testid={`ed-screen-${bi}-${ri}`} onChange={(e) => patchRow(bi, ri, { onScreen: e.target.value })} />
                {(r.visual === "image" || r.visual === "demo") && (() => {
                  const a = rowAsset(r), f = a ? files[a.id] : undefined;
                  return <div className="ed-file">
                    {a && f && (f.mime.startsWith("video/") ? <video src={f.src} muted playsInline controls className="ed-thumb" /> : <img src={f.src} alt={r.onScreen || a.name} className="ed-thumb" />)}
                    {a && !f && <span className="ed-warn">{T("fileGone", { name: a.name })}</span>}
                    <label className="ed-file-pick">
                      <input type="file" accept={(r.visual === "image" ? IMAGE_TYPES : [...CLIP_TYPES, ...IMAGE_TYPES]).join(",")} data-testid={`ed-file-${bi}-${ri}`}
                        onChange={(e) => { void attach(bi, ri, r.visual as "image" | "demo", e.target.files?.[0]); e.target.value = ""; }} />
                      <span>{a ? T("fileReplace") : T(r.visual === "image" ? "fileImage" : "fileClip")}</span>
                    </label>
                    {a && <><span className="ed-help">{a.name}</span><button type="button" className="link" onClick={() => setRows(bi, rows.map((x, n) => { if (n !== ri) return x; const { asset: _gone, ...rest } = x; return rest; }))}>{T("fileRemove")}</button></>}
                    {fileNote?.at === `${bi}-${ri}` && <span className="ed-warn" role="alert">{fileNote.text}</span>}
                  </div>;
                })()}
                {bare && <p className="ed-warn">{T("rowBare")}</p>}
              </div>
              <div className="ed-row-actions">
                <button type="button" className="ghost" disabled={ri === 0} aria-label={T("rowUp")} title={T("rowUp")} onClick={() => moveRow(bi, ri, -1)}>↑</button>
                <button type="button" className="ghost" disabled={ri === rows.length - 1} aria-label={T("rowDown")} title={T("rowDown")} onClick={() => moveRow(bi, ri, 1)}>↓</button>
                <button type="button" className="ghost" aria-label={T("rowRemove")} title={T("rowRemove")} onClick={() => setRows(bi, rows.filter((_, n) => n !== ri))}>×</button>
              </div>
            </div>;
          })}
        </div>
        <button type="button" className="ghost" data-testid={`ed-add-${bi}`} onClick={() => setRows(bi, [...rows, { says: "", onScreen: "" }])}>+ {T("rowAdd")}</button>
      </section>;
    })}

    <section className="ed-card" id="ed-quiz" data-testid="ed-quiz">
      <h3>{t("studio.editor.quiz")}</h3>
      <p className="ed-help">{T("quizLead")}</p>
      {draft.quiz.map((q, qi) => {
        const setQ = (patch: Partial<typeof q>) => setDraft({ ...draft, quiz: draft.quiz.map((x, n) => (n === qi ? { ...x, ...patch } : x)) });
        return <fieldset key={qi} className="ed-question">
          <legend>{T("question", { n: qi + 1 })}</legend>
          <input value={q.prompt} placeholder={T("questionPh")} aria-label={T("question", { n: qi + 1 })} data-testid={`ed-q-${qi}`} onChange={(e) => setQ({ prompt: e.target.value })} />
          {q.options.map((o, oi) => <label key={oi} className="ed-option">
            <input type="radio" name={`ed-correct-${qi}`} checked={q.correct === oi} aria-label={T("correct")} title={T("correct")} onChange={() => setQ({ correct: oi })} />
            <input value={o} placeholder={T("answer", { n: oi + 1 })} aria-label={T("answer", { n: oi + 1 })} data-testid={`ed-q-${qi}-o-${oi}`} onChange={(e) => setQ({ options: q.options.map((x, n) => (n === oi ? e.target.value : x)) })} />
            {q.options.length > 2 && <button type="button" className="ghost" aria-label={T("rowRemove")} onClick={() => setQ({ options: q.options.filter((_, n) => n !== oi), correct: q.correct === oi ? 0 : q.correct > oi ? q.correct - 1 : q.correct })}>×</button>}
          </label>)}
          <div className="ed-inline">
            {q.options.length < 5 && <button type="button" className="ghost" onClick={() => setQ({ options: [...q.options, ""] })}>+ {T("answerAdd")}</button>}
            {draft.quiz.length > 1 && <button type="button" className="ghost" onClick={() => setDraft({ ...draft, quiz: draft.quiz.filter((_, n) => n !== qi) })}>{T("questionRemove")}</button>}
            <span className="ed-help">{T("correctHelp")}</span>
          </div>
        </fieldset>;
      })}
      <button type="button" className="ghost" data-testid="ed-add-question" onClick={() => setDraft({ ...draft, quiz: [...draft.quiz, { prompt: "", options: ["", ""], correct: 0 }] })}>+ {T("questionAdd")}</button>
    </section>

    <section className="ed-card">
      <h3>{T("boardH")}</h3>
      <p className="ed-help">{T("boardLead")}</p>
      {board.length === 0 ? <p className="ed-help">{T("boardEmpty")}</p> : <ol className="ed-board" data-testid="ed-board">
        {board.map((x) => <li key={`${x.bi}-${x.ri}`} className={`v-${x.r.visual ?? "text"}`}>
          <small>{clock(x.at)} · {draft.beats[x.bi]!.name} · {T(`visual.${x.r.visual ?? "text"}`)}</small>
          {(() => { const a = rowAsset(x.r), f = a ? files[a.id] : undefined; return f && !f.mime.startsWith("video/") ? <img src={f.src} alt="" className="ed-board-img" /> : a ? <em className="ed-help">{a.name}</em> : null; })()}
          <span>{x.r.onScreen}</span>
        </li>)}
      </ol>}
    </section>

    <LessonPreview doc={linted.doc} hasSpeech={total > 0} assets={files} />

    <section className="ed-card" data-testid="ed-checks">
      <h3>{t("studio.editor.checks")}</h3>
      {findings.length + lintOnly.length === 0 && <p className="ed-ok">{T("checksNone")}</p>}
      {(["error", "warning", "hint"] as const).map((sev) => group(sev).length > 0 && <div key={sev} className={`ed-findings sev-${sev}`}>
        <h4>{T(`sev.${sev}`)} <span className="ed-count">{group(sev).length}</span></h4>
        <ul>{group(sev).map((f, i) => <li key={i}><button type="button" className="link" onClick={() => jump(f)}>
          {f.beat !== undefined ? `${draft.beats[f.beat]!.name}${f.row !== undefined ? ` · ${f.row + 1}` : ""}: ` : f.question !== undefined ? `${T("question", { n: f.question + 1 })}: ` : ""}{f.message}</button></li>)}</ul>
      </div>)}
      {lintOnly.length > 0 && <div className="ed-findings sev-warning"><h4>{T("sev.script")}</h4><ul>{lintOnly.map((f, i) => <li key={i}>{f.message}</li>)}</ul></div>}
      <p className="ed-help" data-testid="ed-derived">{T("derived", { chapters: autoChapters(draft).length, captions: autoCaptions(draft).length, time: clock(total) })}</p>
      <div className="ed-inline">
        <button type="button" className="ghost" data-testid="ed-export" onClick={() => void exportAll()}>{t("studio.editor.export")}</button>
        {note && <span className="ed-help">{note}</span>}
      </div>
    </section>

    <PublishPanel draft={draft} blockers={blockers} />
  </div>;
}
