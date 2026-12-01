# ADR-LESSON-EDITOR — the lesson script editor, publishing, and the presenter profile

Status: implemented, November 2026. Scope: `packages/lesson-format`, `apps/studio`,
the lesson routes of `server/classroom`, the Classroom player.

## What was wrong

The lesson rules in `checks.ts` were sound: one objective, a visual change at least
every 10 seconds, 6–10 minutes, understandable with the sound off. The editor could not
produce a lesson that met them, and hid that it could not.

| Defect | Effect |
|---|---|
| One "says" box and one "on screen" box per beat | A real beat is 30–120 s of speech over one picture: every lesson fails the pacing rule by construction |
| Empty cells were written as `…` and a missing objective as "One clear goal" | The sound-off and objective checks could never fire |
| Quiz: only the question was editable; answers stayed `["", ""]` | Published quizzes had blank answers |
| One chapter at 0 s, one caption at 0–4 s, runtime fixed at 480 s | None of it matched the script |
| Publish needed a pasted teacher token, made a new signing key and a new course each time | A teacher could not publish twice, or into their own course |
| A "sidecar" call rewrote the manifest after signing and kept the old signature | The stored package no longer matched what was signed |
| The player never showed captions | "Works with the sound off" was not true for learners |

## Decisions

**A beat is a list of rows.** A row is one visual state and the speech over it
(`DraftRow { says, onScreen, visual }`). Saved single-row drafts open as rows with
their text; legacy drafts keep linting as before.

**Everything derivable is derived** (`studio-draft.ts`): `timeline`, `autoChapters`
(one per beat), `autoCaptions` (the says column, in chunks of at most two lines),
`autoScreens` (the on-screen column, timed), `draftDurationSec`. The author edits the
script; the rest follows. This is the README's "one source of truth".

**Checks name the place to fix** (`draftFindings`): errors block publishing (no title,
no objective, an empty beat, a quiz without answers or a key); warnings are broken
lesson rules (a line with nothing on screen, a row longer than 10 s); hints are
heuristics. The objective is followed through: its content words should come back in
the recap and in a quiz question — a hint, because it is a word match.

**Recipes, not new templates** (`LESSON_RECIPES`): explain one idea, show a technique in
a tool, take apart a professional work, fix a flawed example, teach how to critique.
All are the same six beats in the same order, so the template check is unchanged; a
recipe changes what each beat is for and how long it should take.

**The signed package is the truth.** Chapters, captions, slides, quiz and runtime travel
inside the signed manifest; the server reads them from it. Studio no longer calls the
sidecar route. The author's key is created once and kept in IndexedDB with a
non-extractable private half; registering the same key again is a no-op.

**A lesson goes into a course.** `POST /courses/:id/lessons` appends one lesson and
leaves the others untouched (`publishCourse` replaces the whole list). Publishing again
from the same draft updates the lesson in place, runtime included.

**The player follows the script before there is a video.** With captions it shows a CC
toggle (on by default, remembered). With no video attached it shows the on-screen
column as slides, labelled as such.

**The presenter profile is saved whole and once.** `PresenterLook` gained the palette
(`appearance`) and the expert material colours (`slots`); a malformed look is refused
rather than saved in part. Studio creates the profile once and updates it afterwards,
with a name, and can point a course at it; the player places the presenter where the
teacher put it.

**The video changes when the script says so.** The renderer used to show one picture per
beat — the last `[SCREEN]` — for the whole beat, so the "visual change every 10 seconds"
rule was checked on the script and absent from the video. `buildTimeline` now makes one
segment per picture (`beatShots`): a visual directive is on screen for the speech that
follows it, until the next one; speech before the first belongs to the first; stacked
directives with no speech between them still mean "the last one wins". A beat with one
picture is one segment, exactly as before. Segments carry `beatIndex`; per-beat data
(speech, chapters) is keyed by it.

**Preview in the editor.** The Editor tab plays the script in the same Remotion composition
the MP4 is rendered from, with the presenter as saved on the presenter tab. It has no
sound (the voice is synthesised by the renderer), which makes it a sound-off check.

**Pictures and clips are part of the script.** A picture or a recording row can carry a
file (`DraftRow.asset`). The file is named by the SHA-256 of its bytes everywhere it
travels: in the script (`[SCREEN image asset:<sha256> "caption"]`), in the signed
manifest's `screens`, and on the server (`lesson-assets.ts`). So the picture a learner
sees is the one the author signed for, and the same file is stored once.

- In Studio the bytes stay in IndexedDB until publishing (a draft in localStorage has no
  room for them); publishing uploads them before the package.
- The server accepts PNG, JPEG, WebP, GIF (8 MB) and WebM, MP4 (60 MB), decided by magic
  bytes, never by name. SVG is refused: it can carry script. At most 60 files a lesson.
- The player gets a signed, expiring URL per slide and per learner — an `<img>` cannot send
  an Authorization header. A slide whose file is missing stays a text slide.
- The preview draws the file in the render composition. A row that describes a picture
  without attaching one gets a hint, not an error.

**One bundle from Studio to the renderer.** Export downloads `lesson-bundle.zip`:
`lesson.fountain`, `lesson.quiz.json`, `lesson.assets/<sha256>.<ext>` and the SCORM and
xAPI descriptors. The renderer looks for `<lesson>.assets/` next to the script, copies
the files the script names into its public directory and maps them in `manifest.assets`.
A file whose bytes do not match its name is refused and reported; a missing one renders
as the labelled placeholder. `RENDER_BROWSER` and `RENDER_GL` let the renderer use an
installed Chrome and a software GL (containers, CI).

**After the render, the video's own timings.** The script estimates time at 150 words a
minute; a rendered video is timed by its real speech. The renderer writes `sidecar.json`
next to the MP4 — chapters and captions in seconds, at the render's timings — and the
Teacher cabinet takes it in Lesson videos, next to the video. The player draws caption
text over slides by default; over an attached video it does not, because a rendered
lesson carries its captions in the picture (the learner can still switch them on).

**No invented numbers.** "Avatar from a video or URL" generates motion from a seed; it
does not analyse the video. The face-confidence and lip-sync percentages it reported were
made up and were shown to teachers as quality. They are removed; the motion is labelled
"generated".

## Not done

- **Video.** Studio still does not render or upload a video: rendering is a
  command-line step (`packages/render/scripts/render.ts`) on the exported bundle, and
  the MP4 is attached in the Teacher cabinet.
- **Unused files are not deleted** when a row stops using them.
- **Two steps after rendering.** The MP4 and `sidecar.json` are uploaded by hand in the
  Teacher cabinet. A video uploaded without the sidecar keeps the script's estimated
  chapter times.
- **The sidecar route still rewrites a stored manifest** without a new signature (it did
  before this work). Publishing from Studio no longer uses it; the post-render timings do.
- **Gestures.** `[GESTURE point]` and `[GESTURE wave]` parse, and the bone poses exist in
  `presenter3d`, but only `nod` is applied in the render.
- **Lip-sync for Indic scripts**: visemes are guessed from Latin and Cyrillic letters.
- **Recipe texts** are English only.
- The avatar recorder's "from a video" still produces generated motion; it is now
  labelled, not fixed.
- Remotion's licence is not permissive (a company licence above three employees).
